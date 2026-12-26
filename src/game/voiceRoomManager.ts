import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase';

export type VoiceConnectionState = 'idle' | 'connecting' | 'connected' | 'mic_needed' | 'error';
export type PeerVoiceState = 'connecting' | 'connected' | 'failed';

export interface VoiceRoomSnapshot {
  state: VoiceConnectionState;
  connectedPeerUids: string[];
  speakingPeerUids: string[];
  peerStates: Record<string, PeerVoiceState>;
  totalRemotePeers: number;
  audioBlocked: boolean;
  error: string;
}

interface PeerEntry {
  pc: RTCPeerConnection;
  audioEl: HTMLAudioElement;
  pendingIce: RTCIceCandidateInit[];
  remoteDescSet: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  muted: boolean;
  speaking: boolean;
  reconnectAttempts: number;
  reconnectTimer: number | null;
  analyser: AnalyserNode | null;
  sourceNode: MediaStreamAudioSourceNode | null;
  levelData: Uint8Array<ArrayBuffer> | null;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun4.l.google.com:19302' },
  ],
  iceCandidatePoolSize: 4,
};

function makeSignalId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${Date.now().toString(36)}-${rand}`;
}

/**
 * Full-mesh real-time peer-to-peer WebRTC voice chat over Firestore signaling.
 * Every human member seated in an online room — including the host — connects
 * symmetrically so all members can hear and speak to each other live.
 */
class VoiceRoomManager {
  private roomCode: string | null = null;
  private myUid: string | null = null;
  private localStream: MediaStream | null = null;
  private peers = new Map<string, PeerEntry>();
  private unsubSignals: Unsubscribe | null = null;
  private memberUids: string[] = [];
  private outputVolume = 0.85;
  private audioBlocked = false;
  private lastError = '';
  private listeners = new Set<(snap: VoiceRoomSnapshot) => void>();
  private audioContainer: HTMLDivElement | null = null;
  private analyserCtx: AudioContext | null = null;
  private speakingTimer: number | null = null;
  private unlockBound = false;

  private handleGlobalGesture = () => {
    this.unlockAudio();
  };

  subscribe(fn: (snap: VoiceRoomSnapshot) => void) {
    this.listeners.add(fn);
    fn(this.getSnapshot());
    return () => {
      this.listeners.delete(fn);
    };
  }

  private bindGlobalUnlock() {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;
    window.addEventListener('pointerdown', this.handleGlobalGesture, { passive: true });
    window.addEventListener('touchstart', this.handleGlobalGesture, { passive: true });
    window.addEventListener('keydown', this.handleGlobalGesture, { passive: true });
  }

  private unbindGlobalUnlock() {
    if (!this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = false;
    window.removeEventListener('pointerdown', this.handleGlobalGesture);
    window.removeEventListener('touchstart', this.handleGlobalGesture);
    window.removeEventListener('keydown', this.handleGlobalGesture);
  }

  private ensureAudioContainer(): HTMLDivElement | null {
    if (typeof document === 'undefined') return null;
    if (this.audioContainer && document.body.contains(this.audioContainer)) {
      return this.audioContainer;
    }
    const el = document.createElement('div');
    el.setAttribute('aria-hidden', 'true');
    el.style.display = 'none';
    document.body.appendChild(el);
    this.audioContainer = el;
    return el;
  }

  private ensureAnalyserContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.analyserCtx) {
      if (this.analyserCtx.state === 'suspended') {
        this.analyserCtx.resume().catch(() => {});
      }
      return this.analyserCtx;
    }
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    try {
      this.analyserCtx = new Ctx();
      return this.analyserCtx;
    } catch {
      return null;
    }
  }

  private startSpeakingMonitor() {
    if (this.speakingTimer !== null || typeof window === 'undefined') return;
    this.speakingTimer = window.setInterval(() => {
      let changed = false;
      for (const entry of this.peers.values()) {
        if (!entry.analyser || !entry.levelData || entry.muted) {
          if (entry.speaking) {
            entry.speaking = false;
            changed = true;
          }
          continue;
        }
        entry.analyser.getByteFrequencyData(entry.levelData);
        let sum = 0;
        for (let i = 0; i < entry.levelData.length; i++) {
          sum += entry.levelData[i];
        }
        const avg = sum / entry.levelData.length;
        const nextSpeaking = avg > 14;
        if (nextSpeaking !== entry.speaking) {
          entry.speaking = nextSpeaking;
          changed = true;
        }
      }
      if (changed) this.emit();
    }, 180);
  }

  private stopSpeakingMonitor() {
    if (this.speakingTimer !== null) {
      window.clearInterval(this.speakingTimer);
      this.speakingTimer = null;
    }
    if (this.analyserCtx) {
      this.analyserCtx.close().catch(() => {});
      this.analyserCtx = null;
    }
  }

  getSnapshot(): VoiceRoomSnapshot {
    const remoteUids = Array.from(new Set(this.memberUids.filter((u) => u && u !== this.myUid)));
    const connectedPeerUids: string[] = [];
    const speakingPeerUids: string[] = [];
    const peerStates: Record<string, PeerVoiceState> = {};
    let anyConnecting = false;

    for (const [uid, entry] of this.peers.entries()) {
      const s = entry.pc.connectionState;
      if (s === 'connected') {
        connectedPeerUids.push(uid);
        peerStates[uid] = 'connected';
      } else if (s === 'failed' || s === 'closed') {
        peerStates[uid] = 'failed';
      } else {
        peerStates[uid] = 'connecting';
        anyConnecting = true;
      }
      if (entry.speaking && !entry.muted) {
        speakingPeerUids.push(uid);
      }
    }

    let state: VoiceConnectionState = 'idle';
    if (this.roomCode && this.myUid) {
      if (this.lastError) state = 'error';
      else if (connectedPeerUids.length > 0) state = 'connected';
      else if (remoteUids.length > 0 && !this.localStream) state = 'mic_needed';
      else if (remoteUids.length > 0 || anyConnecting) state = 'connecting';
      else state = this.localStream ? 'connected' : 'idle';
    }

    return {
      state,
      connectedPeerUids,
      speakingPeerUids,
      peerStates,
      totalRemotePeers: remoteUids.length,
      audioBlocked: this.audioBlocked,
      error: this.lastError,
    };
  }

  private emit() {
    const snap = this.getSnapshot();
    for (const fn of this.listeners) {
      fn(snap);
    }
  }

  setOutputVolume(volumePct: number) {
    this.outputVolume = Math.max(0, Math.min(1, volumePct / 100));
    for (const entry of this.peers.values()) {
      entry.audioEl.volume = this.outputVolume;
    }
  }

  setPeerMuted(uid: string, muted: boolean) {
    const entry = this.peers.get(uid);
    if (!entry) return;
    entry.muted = muted;
    entry.audioEl.muted = muted;
    if (muted) entry.speaking = false;
    this.emit();
  }

  unlockAudio() {
    if (this.analyserCtx?.state === 'suspended') {
      this.analyserCtx.resume().catch(() => {});
    }
    let stillBlocked = false;
    const promises: Promise<void>[] = [];
    for (const entry of this.peers.values()) {
      if (entry.audioEl.srcObject) {
        entry.audioEl.muted = entry.muted;
        entry.audioEl.volume = this.outputVolume;
        if (entry.audioEl.paused) {
          promises.push(
            entry.audioEl.play().catch(() => {
              stillBlocked = true;
            })
          );
        }
      }
    }
    if (promises.length > 0) {
      Promise.all(promises).finally(() => {
        if (this.audioBlocked !== stillBlocked) {
          this.audioBlocked = stillBlocked;
          this.emit();
        }
      });
    } else if (this.audioBlocked) {
      this.audioBlocked = false;
      this.emit();
    }
  }

  attachLocalStream(stream: MediaStream | null) {
    this.localStream = stream;
    const audioTrack = stream?.getAudioTracks()[0] ?? null;

    for (const [peerUid, entry] of this.peers.entries()) {
      const audioTransceiver = entry.pc
        .getTransceivers()
        .find((t) => t.receiver?.track?.kind === 'audio' || t.sender?.track?.kind === 'audio');

      if (audioTransceiver) {
        if (audioTrack && audioTransceiver.direction === 'recvonly') {
          audioTransceiver.direction = 'sendrecv';
        }
        audioTransceiver.sender.replaceTrack(audioTrack).catch(() => {});
      } else if (audioTrack && stream) {
        entry.pc.addTrack(audioTrack, stream);
        if (this.myUid && this.myUid > peerUid) {
          this.createAndSendOffer(peerUid, entry).catch(() => {});
        }
      }
    }
    this.emit();
  }

  joinRoom(roomCode: string, myUid: string, memberUids: string[]) {
    this.bindGlobalUnlock();
    this.startSpeakingMonitor();

    if (this.roomCode !== roomCode || this.myUid !== myUid) {
      this.leaveRoom(false);
      this.roomCode = roomCode;
      this.myUid = myUid;
      this.lastError = '';
      this.audioBlocked = false;
      this.bindGlobalUnlock();
      this.startSpeakingMonitor();
      this.listenSignals(roomCode, myUid);
    }
    this.updateMembers(memberUids);
  }

  updateMembers(memberUids: string[]) {
    this.memberUids = Array.from(new Set(memberUids.filter(Boolean)));
    if (!this.roomCode || !this.myUid) return;

    const remoteSet = new Set(this.memberUids.filter((u) => u !== this.myUid));

    // Close departed peers cleanly
    for (const uid of Array.from(this.peers.keys())) {
      if (!remoteSet.has(uid)) {
        this.closePeer(uid);
      }
    }

    // Ensure a direct peer connection exists for EVERY other member (including host!)
    for (const peerUid of remoteSet) {
      if (!this.peers.has(peerUid)) {
        const entry = this.createPeer(peerUid);
        // Deterministic initial offerer avoids glare when two players join together
        if (this.myUid > peerUid) {
          this.createAndSendOffer(peerUid, entry).catch((err) => {
            console.warn('Voice offer failed:', err);
          });
        }
      }
    }

    this.emit();
  }

  private createPeer(peerUid: string): PeerEntry {
    const pc = new RTCPeerConnection(RTC_CONFIG);
    const audioEl = document.createElement('audio');
    audioEl.autoplay = true;
    audioEl.setAttribute('playsinline', 'true');
    audioEl.setAttribute('webkit-playsinline', 'true');
    audioEl.volume = this.outputVolume;
    const container = this.ensureAudioContainer();
    if (container) container.appendChild(audioEl);

    const entry: PeerEntry = {
      pc,
      audioEl,
      pendingIce: [],
      remoteDescSet: false,
      makingOffer: false,
      ignoreOffer: false,
      muted: false,
      speaking: false,
      reconnectAttempts: 0,
      reconnectTimer: null,
      analyser: null,
      sourceNode: null,
      levelData: null,
    };
    this.peers.set(peerUid, entry);

    // Pre-create sendrecv audio transceiver so both peers can hear & talk immediately
    const localAudio = this.localStream?.getAudioTracks()[0] ?? null;
    if (localAudio && this.localStream) {
      pc.addTrack(localAudio, this.localStream);
    } else {
      pc.addTransceiver('audio', { direction: 'sendrecv' });
    }

    pc.ontrack = (event) => {
      const stream = event.streams[0] ?? new MediaStream([event.track]);
      audioEl.srcObject = stream;
      audioEl.muted = entry.muted;
      audioEl.volume = this.outputVolume;
      audioEl
        .play()
        .then(() => {
          if (this.audioBlocked) {
            this.audioBlocked = false;
            this.emit();
          }
        })
        .catch(() => {
          this.audioBlocked = true;
          this.emit();
        });

      // Attach remote speaking analyser
      const ctx = this.ensureAnalyserContext();
      if (ctx) {
        try {
          entry.sourceNode?.disconnect();
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 128;
          analyser.smoothingTimeConstant = 0.7;
          src.connect(analyser);
          entry.sourceNode = src;
          entry.analyser = analyser;
          entry.levelData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
        } catch {
          // Audio element playback still works even if Web Audio analyser isn't allowed
        }
      }
      this.emit();
    };

    pc.onicecandidate = (event) => {
      if (event.candidate && this.roomCode && this.myUid) {
        this.sendSignal(peerUid, 'ice', JSON.stringify(event.candidate.toJSON())).catch(() => {});
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        entry.reconnectAttempts = 0;
        if (entry.reconnectTimer !== null) {
          window.clearTimeout(entry.reconnectTimer);
          entry.reconnectTimer = null;
        }
      } else if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
        if (entry.reconnectAttempts < 4 && entry.reconnectTimer === null) {
          const delay = pc.connectionState === 'failed' ? 600 : 2200;
          entry.reconnectTimer = window.setTimeout(() => {
            entry.reconnectTimer = null;
            if (!this.peers.has(peerUid) || !this.myUid) return;
            if (pc.connectionState === 'connected') return;
            entry.reconnectAttempts += 1;
            if (this.myUid > peerUid) {
              this.createAndSendOffer(peerUid, entry, true).catch(() => {});
            }
          }, delay);
        }
      }
      this.emit();
    };

    return entry;
  }

  private async createAndSendOffer(peerUid: string, entry: PeerEntry, iceRestart = false) {
    if (entry.makingOffer) return;
    entry.makingOffer = true;
    try {
      const hasAudioTransceiver = entry.pc
        .getTransceivers()
        .some((t) => t.receiver?.track?.kind === 'audio' || t.sender?.track?.kind === 'audio');
      if (!hasAudioTransceiver) {
        entry.pc.addTransceiver('audio', { direction: 'sendrecv' });
      }
      const offer = await entry.pc.createOffer({
        offerToReceiveAudio: true,
        iceRestart,
      });
      await entry.pc.setLocalDescription(offer);
      await this.sendSignal(peerUid, 'offer', JSON.stringify(offer));
    } finally {
      entry.makingOffer = false;
    }
  }

  private async sendSignal(
    toUid: string,
    type: 'offer' | 'answer' | 'ice' | 'leave',
    payload: string
  ) {
    if (!this.roomCode || !this.myUid || toUid === this.myUid) return;
    const signalId = makeSignalId();
    const ref = doc(db, 'rooms', this.roomCode, 'voiceSignals', signalId);
    await setDoc(ref, {
      fromUid: this.myUid,
      toUid,
      type,
      payload: payload.slice(0, 15900),
      createdAt: serverTimestamp(),
    });
  }

  private listenSignals(roomCode: string, myUid: string) {
    const colRef = collection(db, 'rooms', roomCode, 'voiceSignals');
    const q = query(colRef, where('toUid', '==', myUid));

    this.unsubSignals = onSnapshot(
      q,
      (snapshot) => {
        const nowMs = Date.now();
        snapshot.docChanges().forEach((change) => {
          if (change.type !== 'added') return;
          const data = change.doc.data() as {
            fromUid?: string;
            type?: 'offer' | 'answer' | 'ice' | 'leave';
            payload?: string;
            createdAt?: Timestamp | null;
          };
          const signalRef = change.doc.ref;
          const createdMs = data.createdAt?.toMillis?.();
          if (createdMs && nowMs - createdMs > 90000) {
            deleteDoc(signalRef).catch(() => {});
            return;
          }
          this.handleSignal(data)
            .catch((err) => console.warn('Voice signal error:', err))
            .finally(() => {
              deleteDoc(signalRef).catch(() => {});
            });
        });
      },
      (err) => {
        console.warn('Voice signaling listener error:', err);
        this.lastError = 'Voice connection blocked — check room access.';
        this.emit();
      }
    );
  }

  private async handleSignal(data: {
    fromUid?: string;
    type?: 'offer' | 'answer' | 'ice' | 'leave';
    payload?: string;
  }) {
    const fromUid = data.fromUid;
    if (!fromUid || !this.myUid || fromUid === this.myUid || !data.type) return;

    if (data.type === 'leave') {
      this.closePeer(fromUid);
      // If peer rejoins quickly, wait for member update or next offer
      this.emit();
      return;
    }

    let entry = this.peers.get(fromUid);
    if (!entry) {
      entry = this.createPeer(fromUid);
    }

    const polite = this.myUid < fromUid;

    if (data.type === 'offer' && data.payload) {
      const offer = JSON.parse(data.payload) as RTCSessionDescriptionInit;
      const offerCollision = entry.makingOffer || entry.pc.signalingState !== 'stable';
      entry.ignoreOffer = !polite && offerCollision;
      if (entry.ignoreOffer) return;

      if (offerCollision) {
        await entry.pc.setLocalDescription({ type: 'rollback' }).catch(() => {});
      }

      await entry.pc.setRemoteDescription(new RTCSessionDescription(offer));
      entry.remoteDescSet = true;
      await this.flushPendingIce(entry);

      const audioTrack = this.localStream?.getAudioTracks()[0] ?? null;
      if (audioTrack && this.localStream) {
        const audioTransceiver = entry.pc
          .getTransceivers()
          .find((t) => t.receiver?.track?.kind === 'audio' || t.sender?.track?.kind === 'audio');
        if (audioTransceiver) {
          if (audioTransceiver.direction === 'recvonly') {
            audioTransceiver.direction = 'sendrecv';
          }
          await audioTransceiver.sender.replaceTrack(audioTrack).catch(() => {});
        } else {
          entry.pc.addTrack(audioTrack, this.localStream);
        }
      }

      const answer = await entry.pc.createAnswer();
      await entry.pc.setLocalDescription(answer);
      await this.sendSignal(fromUid, 'answer', JSON.stringify(answer));
      this.emit();
    } else if (data.type === 'answer' && data.payload) {
      const answer = JSON.parse(data.payload) as RTCSessionDescriptionInit;
      if (entry.pc.signalingState === 'have-local-offer') {
        await entry.pc.setRemoteDescription(new RTCSessionDescription(answer));
        entry.remoteDescSet = true;
        await this.flushPendingIce(entry);
      }
      this.emit();
    } else if (data.type === 'ice' && data.payload) {
      if (entry.ignoreOffer) return;
      const candidate = JSON.parse(data.payload) as RTCIceCandidateInit;
      if (entry.remoteDescSet) {
        await entry.pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
      } else {
        entry.pendingIce.push(candidate);
      }
    }
  }

  private async flushPendingIce(entry: PeerEntry) {
    while (entry.pendingIce.length > 0) {
      const cand = entry.pendingIce.shift();
      if (cand) {
        await entry.pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
      }
    }
  }

  reconnectAll() {
    if (!this.myUid) return;
    for (const [peerUid, entry] of this.peers.entries()) {
      entry.reconnectAttempts = 0;
      if (this.myUid > peerUid) {
        this.createAndSendOffer(peerUid, entry, true).catch(() => {});
      }
    }
    this.unlockAudio();
    this.emit();
  }

  private closePeer(uid: string) {
    const entry = this.peers.get(uid);
    if (!entry) return;
    if (entry.reconnectTimer !== null) {
      window.clearTimeout(entry.reconnectTimer);
    }
    try {
      entry.sourceNode?.disconnect();
    } catch {
      // ignore
    }
    try {
      entry.pc.close();
    } catch {
      // ignore
    }
    entry.audioEl.srcObject = null;
    entry.audioEl.remove();
    this.peers.delete(uid);
  }

  leaveRoom(sendBye = true) {
    if (sendBye && this.roomCode && this.myUid) {
      for (const peerUid of this.peers.keys()) {
        this.sendSignal(peerUid, 'leave', '{}').catch(() => {});
      }
    }
    if (this.unsubSignals) {
      this.unsubSignals();
      this.unsubSignals = null;
    }
    for (const uid of Array.from(this.peers.keys())) {
      this.closePeer(uid);
    }
    this.stopSpeakingMonitor();
    this.unbindGlobalUnlock();
    this.roomCode = null;
    this.myUid = null;
    this.memberUids = [];
    this.audioBlocked = false;
    this.lastError = '';
    this.emit();
  }
}

export const voiceRoomManager = new VoiceRoomManager();
