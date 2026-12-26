import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase';

export type VoiceConnectionState = 'idle' | 'connecting' | 'connected' | 'mic_needed' | 'error';

export interface VoiceRoomSnapshot {
  state: VoiceConnectionState;
  connectedPeerUids: string[];
  totalRemotePeers: number;
  error: string;
}

interface PeerEntry {
  pc: RTCPeerConnection;
  audioEl: HTMLAudioElement;
  pendingIce: RTCIceCandidateInit[];
  remoteDescSet: boolean;
  muted: boolean;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

function makeSignalId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${Date.now().toString(36)}-${rand}`;
}

/**
 * Real peer-to-peer WebRTC voice chat over Firestore signaling.
 * Allows all human players seated in an online Ludo room to hear each other live.
 */
class VoiceRoomManager {
  private roomCode: string | null = null;
  private myUid: string | null = null;
  private localStream: MediaStream | null = null;
  private peers = new Map<string, PeerEntry>();
  private unsubSignals: Unsubscribe | null = null;
  private memberUids: string[] = [];
  private outputVolume = 0.85;
  private lastError = '';
  private listeners = new Set<(snap: VoiceRoomSnapshot) => void>();
  private audioContainer: HTMLDivElement | null = null;

  subscribe(fn: (snap: VoiceRoomSnapshot) => void) {
    this.listeners.add(fn);
    fn(this.getSnapshot());
    return () => {
      this.listeners.delete(fn);
    };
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

  getSnapshot(): VoiceRoomSnapshot {
    const remoteUids = this.memberUids.filter((u) => u && u !== this.myUid);
    const connectedPeerUids: string[] = [];
    let anyConnecting = false;
    for (const [uid, entry] of this.peers.entries()) {
      const s = entry.pc.connectionState;
      if (s === 'connected') connectedPeerUids.push(uid);
      else if (s === 'new' || s === 'connecting') anyConnecting = true;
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
      totalRemotePeers: remoteUids.length,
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
  }

  unlockAudio() {
    for (const entry of this.peers.values()) {
      if (entry.audioEl.srcObject && entry.audioEl.paused) {
        entry.audioEl.play().catch(() => {});
      }
    }
  }

  attachLocalStream(stream: MediaStream | null) {
    this.localStream = stream;
    if (!stream) {
      this.emit();
      return;
    }
    const [audioTrack] = stream.getAudioTracks();
    if (!audioTrack) {
      this.emit();
      return;
    }
    for (const [peerUid, entry] of this.peers.entries()) {
      const audioTransceiver = entry.pc
        .getTransceivers()
        .find((t) => t.receiver?.track?.kind === 'audio' || t.sender?.track?.kind === 'audio');
      if (audioTransceiver) {
        if (audioTransceiver.direction === 'recvonly') {
          audioTransceiver.direction = 'sendrecv';
        }
        audioTransceiver.sender.replaceTrack(audioTrack).catch(() => {});
      } else {
        entry.pc.addTrack(audioTrack, stream);
        if (this.myUid && this.myUid > peerUid) {
          this.createAndSendOffer(peerUid, entry).catch(() => {});
        }
      }
    }
    this.emit();
  }

  joinRoom(roomCode: string, myUid: string, memberUids: string[]) {
    if (this.roomCode !== roomCode || this.myUid !== myUid) {
      this.leaveRoom();
      this.roomCode = roomCode;
      this.myUid = myUid;
      this.lastError = '';
      this.listenSignals(roomCode, myUid);
    }
    this.updateMembers(memberUids);
  }

  updateMembers(memberUids: string[]) {
    this.memberUids = memberUids.filter(Boolean);
    if (!this.roomCode || !this.myUid) return;

    const remoteSet = new Set(this.memberUids.filter((u) => u !== this.myUid));

    // Drop departed peers
    for (const uid of Array.from(this.peers.keys())) {
      if (!remoteSet.has(uid)) {
        this.closePeer(uid);
      }
    }

    // Create peer connections for newly joined friends
    for (const peerUid of remoteSet) {
      if (!this.peers.has(peerUid)) {
        const entry = this.createPeer(peerUid);
        // Deterministic offerer avoids SDP offer glare between two phones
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
    audioEl.volume = this.outputVolume;
    const container = this.ensureAudioContainer();
    if (container) container.appendChild(audioEl);

    const entry: PeerEntry = {
      pc,
      audioEl,
      pendingIce: [],
      remoteDescSet: false,
      muted: false,
    };
    this.peers.set(peerUid, entry);

    // Always attach local mic tracks if already live
    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        pc.addTrack(track, this.localStream);
      }
    }

    // Play remote friend's voice as soon as track arrives
    pc.ontrack = (event) => {
      const [remoteStream] = event.streams;
      if (remoteStream) {
        audioEl.srcObject = remoteStream;
      } else {
        const fallback = new MediaStream([event.track]);
        audioEl.srcObject = fallback;
      }
      audioEl.muted = entry.muted;
      audioEl.volume = this.outputVolume;
      audioEl.play().catch(() => {
        // Mobile Safari/Chrome may wait for next user tap -> unlockAudio()
      });
      this.emit();
    };

    pc.onicecandidate = (event) => {
      if (event.candidate && this.roomCode && this.myUid) {
        this.sendSignal(peerUid, 'ice', JSON.stringify(event.candidate.toJSON())).catch(() => {});
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') {
        if (this.myUid && this.myUid > peerUid) {
          this.createAndSendOffer(peerUid, entry, true).catch(() => {});
        }
      }
      this.emit();
    };

    return entry;
  }

  private async createAndSendOffer(peerUid: string, entry: PeerEntry, iceRestart = false) {
    // Ensure audio transceiver exists even before local mic permission is granted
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
        snapshot.docChanges().forEach((change) => {
          if (change.type !== 'added') return;
          const data = change.doc.data() as {
            fromUid?: string;
            type?: 'offer' | 'answer' | 'ice' | 'leave';
            payload?: string;
          };
          const signalRef = change.doc.ref;
          this.handleSignal(data)
            .catch((err) => console.warn('Voice signal error:', err))
            .finally(() => {
              deleteDoc(signalRef).catch(() => {});
            });
        });
      },
      (err) => {
        console.warn('Voice signaling listener error:', err);
        this.lastError = 'Voice connection blocked — check room rules.';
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

    if (data.type === 'offer' && data.payload) {
      const offer = JSON.parse(data.payload) as RTCSessionDescriptionInit;
      if (entry.pc.signalingState !== 'stable') {
        await entry.pc.setLocalDescription({ type: 'rollback' }).catch(() => {});
      }
      await entry.pc.setRemoteDescription(new RTCSessionDescription(offer));
      entry.remoteDescSet = true;
      await this.flushPendingIce(entry);

      if (this.localStream) {
        const [audioTrack] = this.localStream.getAudioTracks();
        if (audioTrack) {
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

  private closePeer(uid: string) {
    const entry = this.peers.get(uid);
    if (!entry) return;
    try {
      entry.pc.close();
    } catch {
      // ignore
    }
    entry.audioEl.srcObject = null;
    entry.audioEl.remove();
    this.peers.delete(uid);
  }

  leaveRoom() {
    if (this.unsubSignals) {
      this.unsubSignals();
      this.unsubSignals = null;
    }
    for (const uid of Array.from(this.peers.keys())) {
      this.closePeer(uid);
    }
    this.roomCode = null;
    this.myUid = null;
    this.memberUids = [];
    this.lastError = '';
    this.emit();
  }
}

export const voiceRoomManager = new VoiceRoomManager();
