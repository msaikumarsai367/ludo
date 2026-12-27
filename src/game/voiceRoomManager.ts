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
  relayActive: boolean;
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
  usingRelay: boolean;
  reconnectAttempts: number;
  reconnectTimer: number | null;
  lastStatsLevel: number;
}

/**
 * STUN + public TURN relay ICE servers so mobile-to-mobile WebRTC voice works
 * reliably across 4G/5G carrier symmetric NATs, Wi-Fi-to-mobile, and strict routers.
 */
const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun.relay.metered.ca:80' },
    {
      urls: [
        'turn:openrelay.metered.ca:80',
        'turn:openrelay.metered.ca:443',
        'turn:openrelay.metered.ca:443?transport=tcp',
        'turns:openrelay.metered.ca:443?transport=tcp',
      ],
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
  ],
  iceCandidatePoolSize: 6,
  bundlePolicy: 'max-bundle',
  rtcpMuxPolicy: 'require',
};

function makeSignalId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${Date.now().toString(36)}-${rand}`;
}

/**
 * Tune Opus SDP parameters for crisp, low-latency mobile voice clarity
 * with in-band forward error correction (FEC) against packet loss.
 */
function tuneOpusClaritySdp(sdp: string | undefined): string | undefined {
  if (!sdp) return sdp;
  const lines = sdp.split('\r\n');
  let opusPayload: string | null = null;
  for (const line of lines) {
    const match = line.match(/^a=rtpmap:(\d+)\s+opus\/48000/i);
    if (match) {
      opusPayload = match[1];
      break;
    }
  }
  if (!opusPayload) return sdp;

  const targetParams =
    'minptime=10;useinbandfec=1;usedtx=1;stereo=0;maxaveragebitrate=48000';
  let fmtpFound = false;
  const updated = lines.map((line) => {
    if (line.startsWith(`a=fmtp:${opusPayload} `)) {
      fmtpFound = true;
      const base = line.replace(/\s*$/, '');
      const hasFec = base.includes('useinbandfec=');
      if (hasFec) {
        return base
          .replace(/useinbandfec=\d+/g, 'useinbandfec=1')
          .replace(/stereo=\d+/g, 'stereo=0')
          + (base.includes('maxaveragebitrate=') ? '' : ';maxaveragebitrate=48000')
          + (base.includes('minptime=') ? '' : ';minptime=10')
          + (base.includes('usedtx=') ? '' : ';usedtx=1');
      }
      return `${base};${targetParams}`;
    }
    return line;
  });

  if (!fmtpFound) {
    const idx = updated.findIndex((l) => l.startsWith(`a=rtpmap:${opusPayload} `));
    if (idx !== -1) {
      updated.splice(idx + 1, 0, `a=fmtp:${opusPayload} ${targetParams}`);
    }
  }
  return updated.join('\r\n');
}

/**
 * Full-mesh real-time peer-to-peer WebRTC voice chat over Firestore signaling.
 * Uses STUN + TURN relays, Opus FEC clarity tuning, non-hijacking getStats()
 * speaking detection, and mobile-safe audio playback so every member in the
 * room — including the host — hears everyone else clearly on phones.
 */
class VoiceRoomManager {
  private roomCode: string | null = null;
  private myUid: string | null = null;
  private localStream: MediaStream | null = null;
  private peers = new Map<string, PeerEntry>();
  private unsubSignals: Unsubscribe | null = null;
  private memberUids: string[] = [];
  private outputVolume = 1.0;
  private audioBlocked = false;
  private lastError = '';
  private listeners = new Set<(snap: VoiceRoomSnapshot) => void>();
  private audioContainer: HTMLDivElement | null = null;
  private statsTimer: number | null = null;
  private unlockBound = false;

  private handleGlobalGesture = () => {
    this.unlockAudio();
  };

  private handleVisibility = () => {
    if (document.visibilityState !== 'visible') return;
    this.unlockAudio();
    // Auto-recover any peer that dropped while the phone screen dimmed or switched apps
    if (!this.myUid) return;
    for (const [peerUid, entry] of this.peers.entries()) {
      const s = entry.pc.connectionState;
      if ((s === 'disconnected' || s === 'failed') && this.myUid > peerUid) {
        this.createAndSendOffer(peerUid, entry, true).catch(() => {});
      }
    }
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
    document.addEventListener('visibilitychange', this.handleVisibility);
  }

  private unbindGlobalUnlock() {
    if (!this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = false;
    window.removeEventListener('pointerdown', this.handleGlobalGesture);
    window.removeEventListener('touchstart', this.handleGlobalGesture);
    window.removeEventListener('keydown', this.handleGlobalGesture);
    document.removeEventListener('visibilitychange', this.handleVisibility);
  }

  /**
   * Keep hidden audio elements mounted & rendered (never display:none, which can
   * throttle or silence WebRTC audio playback on iOS Safari and Android Chrome).
   */
  private ensureAudioContainer(): HTMLDivElement | null {
    if (typeof document === 'undefined') return null;
    if (this.audioContainer && document.body.contains(this.audioContainer)) {
      return this.audioContainer;
    }
    const el = document.createElement('div');
    el.setAttribute('aria-hidden', 'true');
    el.style.position = 'fixed';
    el.style.left = '-2px';
    el.style.bottom = '-2px';
    el.style.width = '1px';
    el.style.height = '1px';
    el.style.opacity = '0.01';
    el.style.overflow = 'hidden';
    el.style.pointerEvents = 'none';
    document.body.appendChild(el);
    this.audioContainer = el;
    return el;
  }

  /**
   * Poll WebRTC inbound-rtp stats for real remote speaking levels & TURN relay
   * status WITHOUT attaching a second AudioContext (avoids iOS/Android hijacking).
   */
  private startStatsMonitor() {
    if (this.statsTimer !== null || typeof window === 'undefined') return;
    this.statsTimer = window.setInterval(() => {
      for (const entry of this.peers.values()) {
        if (entry.pc.connectionState !== 'connected' && entry.pc.connectionState !== 'connecting') {
          if (entry.speaking) {
            entry.speaking = false;
            this.emit();
          }
          continue;
        }
        entry.pc
          .getStats()
          .then((reports) => {
            let audioLevel = 0;
            let relay = false;
            let activePairId: string | null = null;
            reports.forEach((r) => {
              if (r.type === 'inbound-rtp' && (r as RTCInboundRtpStreamStats).kind === 'audio') {
                const lvl = (r as { audioLevel?: number }).audioLevel;
                if (typeof lvl === 'number' && lvl > audioLevel) {
                  audioLevel = lvl;
                }
              } else if (r.type === 'transport') {
                activePairId = (r as { selectedCandidatePairId?: string }).selectedCandidatePairId ?? activePairId;
              }
            });
            if (activePairId) {
              const pair = reports.get(activePairId) as { localCandidateId?: string; remoteCandidateId?: string } | undefined;
              const localCand = pair?.localCandidateId ? (reports.get(pair.localCandidateId) as { candidateType?: string } | undefined) : undefined;
              const remoteCand = pair?.remoteCandidateId ? (reports.get(pair.remoteCandidateId) as { candidateType?: string } | undefined) : undefined;
              if (localCand?.candidateType === 'relay' || remoteCand?.candidateType === 'relay') {
                relay = true;
              }
            }
            const nextSpeaking = !entry.muted && audioLevel > 0.025;
            const changed = nextSpeaking !== entry.speaking || relay !== entry.usingRelay;
            entry.lastStatsLevel = audioLevel;
            entry.speaking = nextSpeaking;
            entry.usingRelay = relay;
            if (changed) this.emit();
          })
          .catch(() => {});
      }
    }, 280);
  }

  private stopStatsMonitor() {
    if (this.statsTimer !== null) {
      window.clearInterval(this.statsTimer);
      this.statsTimer = null;
    }
  }

  getSnapshot(): VoiceRoomSnapshot {
    const remoteUids = Array.from(new Set(this.memberUids.filter((u) => u && u !== this.myUid)));
    const connectedPeerUids: string[] = [];
    const speakingPeerUids: string[] = [];
    const peerStates: Record<string, PeerVoiceState> = {};
    let anyConnecting = false;
    let relayActive = false;

    for (const [uid, entry] of this.peers.entries()) {
      const s = entry.pc.connectionState;
      const ice = entry.pc.iceConnectionState;
      if (s === 'connected' || ice === 'connected' || ice === 'completed') {
        connectedPeerUids.push(uid);
        peerStates[uid] = 'connected';
        if (entry.usingRelay) relayActive = true;
      } else if (s === 'failed' || s === 'closed' || ice === 'failed') {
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
      relayActive,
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

      let needsRenegotiate = false;

      if (audioTransceiver) {
        if (audioTrack && audioTransceiver.direction !== 'sendrecv') {
          audioTransceiver.direction = 'sendrecv';
          needsRenegotiate = true;
        }
        audioTransceiver.sender.replaceTrack(audioTrack).catch(() => {});
      } else if (audioTrack && stream) {
        entry.pc.addTrack(audioTrack, stream);
        needsRenegotiate = true;
      }

      if (needsRenegotiate && entry.pc.signalingState === 'stable') {
        this.createAndSendOffer(peerUid, entry, false).catch(() => {});
      }
    }
    this.emit();
  }

  joinRoom(roomCode: string, myUid: string, memberUids: string[]) {
    this.bindGlobalUnlock();
    this.startStatsMonitor();

    if (this.roomCode !== roomCode || this.myUid !== myUid) {
      this.leaveRoom(false);
      this.roomCode = roomCode;
      this.myUid = myUid;
      this.lastError = '';
      this.audioBlocked = false;
      this.bindGlobalUnlock();
      this.startStatsMonitor();
      this.listenSignals(roomCode, myUid);
    }
    this.updateMembers(memberUids);
  }

  updateMembers(memberUids: string[]) {
    this.memberUids = Array.from(new Set(memberUids.filter(Boolean)));
    if (!this.roomCode || !this.myUid) return;

    const remoteSet = new Set(this.memberUids.filter((u) => u !== this.myUid));

    for (const uid of Array.from(this.peers.keys())) {
      if (!remoteSet.has(uid)) {
        this.closePeer(uid);
      }
    }

    for (const peerUid of remoteSet) {
      if (!this.peers.has(peerUid)) {
        const entry = this.createPeer(peerUid);
        // Deterministic initial offerer avoids glare when two players join together
        if (this.myUid > peerUid) {
          this.createAndSendOffer(peerUid, entry, false).catch((err) => {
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
    audioEl.preload = 'auto';
    audioEl.setAttribute('playsinline', 'true');
    audioEl.setAttribute('webkit-playsinline', 'true');
    audioEl.muted = false;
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
      usingRelay: false,
      reconnectAttempts: 0,
      reconnectTimer: null,
      lastStatsLevel: 0,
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
      if (audioEl.srcObject !== stream) {
        audioEl.srcObject = stream;
      }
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
      this.emit();
    };

    pc.onicecandidate = (event) => {
      if (event.candidate && this.roomCode && this.myUid) {
        this.sendSignal(peerUid, 'ice', JSON.stringify(event.candidate.toJSON())).catch(() => {});
      }
    };

    const handleStateChange = () => {
      const state = pc.connectionState;
      const ice = pc.iceConnectionState;
      if (state === 'connected' || ice === 'connected' || ice === 'completed') {
        entry.reconnectAttempts = 0;
        if (entry.reconnectTimer !== null) {
          window.clearTimeout(entry.reconnectTimer);
          entry.reconnectTimer = null;
        }
        // Try resuming audio once connected in case mobile held playback paused
        if (audioEl.srcObject && audioEl.paused) {
          audioEl.play().catch(() => {
            this.audioBlocked = true;
          });
        }
      } else if (state === 'disconnected' || state === 'failed' || ice === 'failed') {
        if (entry.reconnectAttempts < 6 && entry.reconnectTimer === null) {
          const delay = state === 'failed' || ice === 'failed' ? 700 : 2200;
          entry.reconnectTimer = window.setTimeout(() => {
            entry.reconnectTimer = null;
            if (!this.peers.has(peerUid) || !this.myUid) return;
            if (pc.connectionState === 'connected') return;
            entry.reconnectAttempts += 1;
            if (this.myUid > peerUid || entry.reconnectAttempts >= 3) {
              this.createAndSendOffer(peerUid, entry, true).catch(() => {});
            }
          }, delay);
        }
      }
      this.emit();
    };

    pc.onconnectionstatechange = handleStateChange;
    pc.oniceconnectionstatechange = handleStateChange;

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
      const tunedOffer: RTCSessionDescriptionInit = {
        type: offer.type,
        sdp: tuneOpusClaritySdp(offer.sdp),
      };
      await entry.pc.setLocalDescription(tunedOffer);
      await this.sendSignal(peerUid, 'offer', JSON.stringify(entry.pc.localDescription));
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
      const audioTransceiver = entry.pc
        .getTransceivers()
        .find((t) => t.receiver?.track?.kind === 'audio' || t.sender?.track?.kind === 'audio');
      if (audioTransceiver) {
        audioTransceiver.direction = 'sendrecv';
        if (audioTrack) {
          await audioTransceiver.sender.replaceTrack(audioTrack).catch(() => {});
        }
      } else if (audioTrack && this.localStream) {
        entry.pc.addTrack(audioTrack, this.localStream);
      }

      const answer = await entry.pc.createAnswer();
      const tunedAnswer: RTCSessionDescriptionInit = {
        type: answer.type,
        sdp: tuneOpusClaritySdp(answer.sdp),
      };
      await entry.pc.setLocalDescription(tunedAnswer);
      await this.sendSignal(fromUid, 'answer', JSON.stringify(entry.pc.localDescription));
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
      this.createAndSendOffer(peerUid, entry, true).catch(() => {});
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
    this.stopStatsMonitor();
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
