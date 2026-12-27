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
  receivingAudio: boolean;
  statusDetail: string;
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
  bytesReceived: number;
  lastBytesReceived: number;
  receivingAudio: boolean;
  reconnectAttempts: number;
  reconnectTimer: number | null;
  retryOfferTimer: number | null;
}

/**
 * STUN + public TURN relay ICE servers so mobile-to-mobile WebRTC voice works
 * reliably across 4G/5G carrier symmetric NATs, Wi-Fi-to-mobile, and strict routers.
 */
const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:openrelay.metered.ca:80' },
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
  iceCandidatePoolSize: 4,
  bundlePolicy: 'max-bundle',
  rtcpMuxPolicy: 'require',
};

function makeSignalId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${Date.now().toString(36)}-${rand}`;
}

/**
 * Apply speech bitrate tuning safely via RTCRtpSender.setParameters() AFTER
 * negotiation — never mutate SDP before setLocalDescription (which breaks mobile Chrome/Safari).
 */
function tuneSenderBitrateSafe(pc: RTCPeerConnection) {
  try {
    for (const sender of pc.getSenders()) {
      if (sender.track?.kind !== 'audio') continue;
      const params = sender.getParameters();
      if (!params.encodings || params.encodings.length === 0) {
        params.encodings = [{}];
      }
      params.encodings[0].maxBitrate = 48000;
      sender.setParameters(params).catch(() => {});
    }
  } catch {
    // Optional optimization only
  }
}

/**
 * Full-mesh real-time peer-to-peer WebRTC voice chat over Firestore signaling.
 * Uses clean unmodified SDP, STUN + TURN relays, currentDirection renegotiation,
 * heartbeat offer retry, non-hijacking getStats() speaking detection, and
 * mobile-safe audio unlocking so EVERY member (including host) hears everyone live.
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
  private unlockAudioCtx: AudioContext | null = null;
  private statsTimer: number | null = null;
  private unlockBound = false;

  private handleGlobalGesture = () => {
    this.unlockAudio();
  };

  private handleVisibility = () => {
    if (document.visibilityState !== 'visible') return;
    this.unlockAudio();
    if (!this.myUid) return;
    for (const [peerUid, entry] of this.peers.entries()) {
      const s = entry.pc.connectionState;
      const ice = entry.pc.iceConnectionState;
      if (s === 'disconnected' || s === 'failed' || ice === 'failed' || ice === 'disconnected') {
        entry.reconnectAttempts = 0;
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
   * Unlock mobile audio session proactively on ANY tap/gesture, even before
   * remote tracks arrive, by resuming a tiny silent Web Audio buffer + playing any paused <audio>.
   */
  unlockAudio() {
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (Ctx) {
        if (!this.unlockAudioCtx) {
          this.unlockAudioCtx = new Ctx();
        }
        if (this.unlockAudioCtx.state === 'suspended') {
          this.unlockAudioCtx.resume().catch(() => {});
        }
        const buf = this.unlockAudioCtx.createBuffer(1, 1, 22050);
        const src = this.unlockAudioCtx.createBufferSource();
        src.buffer = buf;
        src.connect(this.unlockAudioCtx.destination);
        src.start(0);
      }
    } catch {
      // ignore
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

  private startStatsMonitor() {
    if (this.statsTimer !== null || typeof window === 'undefined') return;
    this.statsTimer = window.setInterval(() => {
      for (const entry of this.peers.values()) {
        const s = entry.pc.connectionState;
        const ice = entry.pc.iceConnectionState;
        if (s !== 'connected' && s !== 'connecting' && ice !== 'connected' && ice !== 'completed') {
          if (entry.speaking || entry.receivingAudio) {
            entry.speaking = false;
            entry.receivingAudio = false;
            this.emit();
          }
          continue;
        }
        entry.pc
          .getStats()
          .then((reports) => {
            let audioLevel = 0;
            let bytesNow = 0;
            let relay = false;
            let activePairId: string | null = null;
            reports.forEach((r) => {
              if (r.type === 'inbound-rtp' && (r as RTCInboundRtpStreamStats).kind === 'audio') {
                const stats = r as RTCInboundRtpStreamStats & { audioLevel?: number };
                if (typeof stats.audioLevel === 'number' && stats.audioLevel > audioLevel) {
                  audioLevel = stats.audioLevel;
                }
                if (typeof stats.bytesReceived === 'number') {
                  bytesNow += stats.bytesReceived;
                }
              } else if (r.type === 'transport') {
                activePairId =
                  (r as { selectedCandidatePairId?: string }).selectedCandidatePairId ?? activePairId;
              }
            });
            if (activePairId) {
              const pair = reports.get(activePairId) as
                | { localCandidateId?: string; remoteCandidateId?: string }
                | undefined;
              const localCand = pair?.localCandidateId
                ? (reports.get(pair.localCandidateId) as { candidateType?: string } | undefined)
                : undefined;
              const remoteCand = pair?.remoteCandidateId
                ? (reports.get(pair.remoteCandidateId) as { candidateType?: string } | undefined)
                : undefined;
              if (localCand?.candidateType === 'relay' || remoteCand?.candidateType === 'relay') {
                relay = true;
              }
            }

            const deltaBytes = bytesNow - entry.lastBytesReceived;
            const receivingNow = bytesNow > 0 && deltaBytes >= 0;
            entry.lastBytesReceived = entry.bytesReceived;
            entry.bytesReceived = bytesNow;

            const nextSpeaking = !entry.muted && audioLevel > 0.02;
            const changed =
              nextSpeaking !== entry.speaking ||
              relay !== entry.usingRelay ||
              receivingNow !== entry.receivingAudio;
            entry.speaking = nextSpeaking;
            entry.usingRelay = relay;
            entry.receivingAudio = receivingNow;
            if (changed) this.emit();
          })
          .catch(() => {});
      }
    }, 320);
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
    let receivingAudio = false;

    for (const [uid, entry] of this.peers.entries()) {
      const s = entry.pc.connectionState;
      const ice = entry.pc.iceConnectionState;
      if (s === 'connected' || ice === 'connected' || ice === 'completed') {
        connectedPeerUids.push(uid);
        peerStates[uid] = 'connected';
        if (entry.usingRelay) relayActive = true;
        if (entry.receivingAudio) receivingAudio = true;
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
    let statusDetail = 'Voice idle';

    if (this.roomCode && this.myUid) {
      if (this.lastError) {
        state = 'error';
        statusDetail = this.lastError;
      } else if (this.audioBlocked) {
        state = 'connected';
        statusDetail = 'Tap to unmute speaker playback';
      } else if (connectedPeerUids.length > 0) {
        state = 'connected';
        statusDetail = `Live (${connectedPeerUids.length}/${remoteUids.length || connectedPeerUids.length}) · ${
          relayActive ? 'Relay HD' : 'Direct HD'
        }${receivingAudio ? ' · Audio flowing' : ''}`;
      } else if (remoteUids.length > 0 && !this.localStream) {
        state = 'mic_needed';
        statusDetail = 'Enable mic to speak with friends';
      } else if (remoteUids.length > 0 || anyConnecting) {
        state = 'connecting';
        statusDetail = `Connecting voice to ${remoteUids.length} friend${remoteUids.length === 1 ? '' : 's'}...`;
      } else {
        state = this.localStream ? 'connected' : 'idle';
        statusDetail = this.localStream ? 'Mic ready — waiting for friends' : 'Waiting for friends to join';
      }
    }

    return {
      state,
      connectedPeerUids,
      speakingPeerUids,
      peerStates,
      totalRemotePeers: remoteUids.length,
      audioBlocked: this.audioBlocked,
      relayActive,
      receivingAudio,
      statusDetail,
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

  attachLocalStream(stream: MediaStream | null) {
    this.localStream = stream;
    const audioTrack = stream?.getAudioTracks()[0] ?? null;

    for (const [peerUid, entry] of this.peers.entries()) {
      const audioTransceiver = entry.pc
        .getTransceivers()
        .find((t) => t.receiver?.track?.kind === 'audio' || t.sender?.track?.kind === 'audio');

      let needsRenegotiate = false;

      if (audioTransceiver) {
        const hadTrack = !!audioTransceiver.sender.track;
        if (audioTrack && audioTransceiver.direction !== 'sendrecv') {
          audioTransceiver.direction = 'sendrecv';
          needsRenegotiate = true;
        }
        if (
          audioTrack &&
          audioTransceiver.currentDirection &&
          audioTransceiver.currentDirection !== 'sendrecv'
        ) {
          needsRenegotiate = true;
        }
        audioTransceiver.sender
          .replaceTrack(audioTrack)
          .then(() => {
            if (audioTrack) tuneSenderBitrateSafe(entry.pc);
          })
          .catch(() => {
            if (audioTrack) {
              this.createAndSendOffer(peerUid, entry, false).catch(() => {});
            }
          });
        if (audioTrack && !hadTrack && entry.pc.signalingState === 'stable') {
          needsRenegotiate = true;
        }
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
        // Safety heartbeat: if still not connected after 4.5s (slow mobile join), send an offer
        entry.retryOfferTimer = window.setTimeout(() => {
          entry.retryOfferTimer = null;
          if (!this.peers.has(peerUid) || !this.myUid) return;
          const s = entry.pc.connectionState;
          const ice = entry.pc.iceConnectionState;
          if (s !== 'connected' && ice !== 'connected' && ice !== 'completed') {
            this.createAndSendOffer(peerUid, entry, true).catch(() => {});
          }
        }, 4500);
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
      bytesReceived: 0,
      lastBytesReceived: 0,
      receivingAudio: false,
      reconnectAttempts: 0,
      reconnectTimer: null,
      retryOfferTimer: null,
    };
    this.peers.set(peerUid, entry);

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
        this.lastError = '';
        if (entry.reconnectTimer !== null) {
          window.clearTimeout(entry.reconnectTimer);
          entry.reconnectTimer = null;
        }
        if (entry.retryOfferTimer !== null) {
          window.clearTimeout(entry.retryOfferTimer);
          entry.retryOfferTimer = null;
        }
        tuneSenderBitrateSafe(pc);
        if (audioEl.srcObject && audioEl.paused) {
          audioEl.play().catch(() => {
            this.audioBlocked = true;
          });
        }
      } else if (state === 'disconnected' || state === 'failed' || ice === 'failed') {
        if (entry.reconnectAttempts < 6 && entry.reconnectTimer === null) {
          const delay = state === 'failed' || ice === 'failed' ? 750 : 2200;
          entry.reconnectTimer = window.setTimeout(() => {
            entry.reconnectTimer = null;
            if (!this.peers.has(peerUid) || !this.myUid) return;
            if (pc.connectionState === 'connected') return;
            entry.reconnectAttempts += 1;
            this.createAndSendOffer(peerUid, entry, true).catch(() => {});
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
      const localAudio = this.localStream?.getAudioTracks()[0] ?? null;
      const audioTransceiver = entry.pc
        .getTransceivers()
        .find((t) => t.receiver?.track?.kind === 'audio' || t.sender?.track?.kind === 'audio');
      if (audioTransceiver) {
        audioTransceiver.direction = 'sendrecv';
        if (localAudio) {
          await audioTransceiver.sender.replaceTrack(localAudio).catch(() => {});
        }
      } else if (localAudio && this.localStream) {
        entry.pc.addTrack(localAudio, this.localStream);
      } else {
        entry.pc.addTransceiver('audio', { direction: 'sendrecv' });
      }

      const offer = await entry.pc.createOffer({
        offerToReceiveAudio: true,
        iceRestart,
      });
      await entry.pc.setLocalDescription(offer);
      if (entry.pc.localDescription) {
        await this.sendSignal(peerUid, 'offer', JSON.stringify(entry.pc.localDescription));
      }
    } catch (err) {
      const msg = (err as { message?: string })?.message ?? 'Offer failed';
      console.warn('Voice offer error:', err);
      this.lastError = `Voice setup error: ${msg.slice(0, 70)}`;
      this.emit();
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
    try {
      await setDoc(ref, {
        fromUid: this.myUid,
        toUid,
        type,
        payload: payload.slice(0, 15900),
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      console.warn('Voice signal write failed:', err);
      if (type !== 'ice') {
        this.lastError = 'Could not send voice signal — check internet connection.';
        this.emit();
      }
    }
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
        this.lastError = 'Voice signaling blocked — check room login.';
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
      await entry.pc.setLocalDescription(answer);
      if (entry.pc.localDescription) {
        await this.sendSignal(fromUid, 'answer', JSON.stringify(entry.pc.localDescription));
      }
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
      let candidate: RTCIceCandidateInit | null = null;
      try {
        candidate = JSON.parse(data.payload) as RTCIceCandidateInit;
      } catch {
        return;
      }
      if (!candidate || !candidate.candidate) return;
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
      if (cand && cand.candidate) {
        await entry.pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
      }
    }
  }

  reconnectAll() {
    if (!this.myUid) return;
    this.lastError = '';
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
    if (entry.retryOfferTimer !== null) {
      window.clearTimeout(entry.retryOfferTimer);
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
