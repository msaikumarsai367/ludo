import type { VoiceSettings } from './types';

export type MicStatus = 'idle' | 'live' | 'denied' | 'fallback';

function describeMicError(err: unknown): string {
  const name = (err as { name?: string })?.name ?? '';
  const msg = (err as { message?: string })?.message ?? '';

  if (typeof window !== 'undefined' && !window.isSecureContext) {
    return 'Microphone requires a secure HTTPS link.';
  }
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Microphone permission denied — allow Mic in browser/app settings.';
  }
  if (name === 'SecurityError') {
    return 'Microphone blocked by this viewer — open the app directly in Chrome or Safari.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Microphone is busy in another app or call — close it and tap Enable Mic.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No microphone device found on this phone.';
  }
  if (name === 'OverconstrainedError') {
    return 'Phone mic rejected audio settings — tap Enable Mic to retry.';
  }
  if (msg) {
    return `Mic error: ${msg.slice(0, 80)}`;
  }
  return 'Could not start microphone — open in Chrome or Safari and try again.';
}

async function acquireMobileSafeMicStream(settings: VoiceSettings): Promise<MediaStream> {
  const idealRate = settings.clarity === 'hd' ? 48000 : 16000;
  const attempts: MediaStreamConstraints[] = [
    {
      audio: {
        echoCancellation: settings.echoCancellation,
        noiseSuppression: settings.noiseSuppression,
        autoGainControl: settings.autoGain,
        channelCount: { ideal: 1 },
        sampleRate: { ideal: idealRate },
      },
      video: false,
    },
    {
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: false,
    },
    {
      audio: true,
      video: false,
    },
  ];

  let lastErr: unknown;
  for (const constraints of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      lastErr = err;
      const name = (err as { name?: string })?.name ?? '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
        throw err;
      }
    }
  }
  throw lastErr ?? new Error('Microphone unavailable');
}

class VoiceEngine {
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private rafId: number | null = null;
  private status: MicStatus = 'idle';
  private lastError = '';
  private muted = false;
  private level = 0;
  private startPromise: Promise<MicStatus> | null = null;
  private listeners = new Set<(level: number, status: MicStatus, error: string) => void>();
  private streamListeners = new Set<(stream: MediaStream | null) => void>();

  subscribe(fn: (level: number, status: MicStatus, error: string) => void) {
    this.listeners.add(fn);
    fn(this.level, this.status, this.lastError);
    return () => {
      this.listeners.delete(fn);
    };
  }

  subscribeStream(fn: (stream: MediaStream | null) => void) {
    this.streamListeners.add(fn);
    fn(this.stream);
    return () => {
      this.streamListeners.delete(fn);
    };
  }

  private emit(level: number) {
    this.level = level;
    for (const fn of this.listeners) {
      fn(level, this.status, this.lastError);
    }
  }

  private emitStream() {
    for (const fn of this.streamListeners) {
      fn(this.stream);
    }
  }

  getStatus(): MicStatus {
    return this.status;
  }

  getLastError(): string {
    return this.lastError;
  }

  getStream(): MediaStream | null {
    return this.stream;
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.stream) {
      for (const track of this.stream.getAudioTracks()) {
        track.enabled = !muted;
      }
    }
    this.emit(muted ? 0 : this.level);
  }

  async checkPermissionState(): Promise<'granted' | 'denied' | 'prompt' | 'unknown'> {
    try {
      if (navigator.permissions?.query) {
        const res = await navigator.permissions.query({ name: 'microphone' as PermissionName });
        return res.state;
      }
    } catch {
      // Safari / older WebViews may not support microphone permission query
    }
    return 'unknown';
  }

  /**
   * Watch for the user changing Microphone from Blocked -> Allow in phone/browser settings
   * and notify the app immediately so the mic can auto-start when they return.
   */
  watchPermissionChange(onGranted: () => void): () => void {
    let active = true;
    let statusObj: PermissionStatus | null = null;
    const handleChange = () => {
      if (active && statusObj?.state === 'granted') {
        this.lastError = '';
        if (this.status === 'denied') this.status = 'idle';
        this.emit(this.level);
        onGranted();
      }
    };
    const handleVisible = () => {
      if (!active || document.visibilityState !== 'visible') return;
      this.checkPermissionState()
        .then((state) => {
          if (active && state === 'granted' && this.status !== 'live') {
            this.lastError = '';
            if (this.status === 'denied') this.status = 'idle';
            this.emit(this.level);
            onGranted();
          }
        })
        .catch(() => {});
    };

    try {
      if (navigator.permissions?.query) {
        navigator.permissions
          .query({ name: 'microphone' as PermissionName })
          .then((res) => {
            if (!active) return;
            statusObj = res;
            res.addEventListener('change', handleChange);
          })
          .catch(() => {});
      }
    } catch {
      // ignore unsupported browsers
    }

    document.addEventListener('visibilitychange', handleVisible);
    return () => {
      active = false;
      statusObj?.removeEventListener('change', handleChange);
      document.removeEventListener('visibilitychange', handleVisible);
    };
  }

  private attachAnalyser(stream: MediaStream) {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      if (this.audioCtx) {
        this.audioCtx.close().catch(() => {});
        this.audioCtx = null;
      }

      const ctx = new AudioCtx();
      this.audioCtx = ctx;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.7;
      src.connect(analyser);
      this.analyser = analyser;

      const data = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      const tick = () => {
        if (!this.analyser) return;
        this.analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          sum += data[i];
        }
        const avg = sum / data.length;
        const normalized = this.muted ? 0 : Math.min(1, avg / 65);
        this.emit(normalized);
        this.rafId = window.requestAnimationFrame(tick);
      };
      if (this.rafId !== null) window.cancelAnimationFrame(this.rafId);
      tick();
    } catch {
      // Real WebRTC mic stream still works even if AudioContext level meter fails
    }
  }

  async start(settings: VoiceSettings): Promise<MicStatus> {
    if (this.startPromise) {
      return await this.startPromise;
    }

    if (this.stream && this.stream.getAudioTracks().some((t) => t.readyState === 'live')) {
      for (const track of this.stream.getAudioTracks()) {
        track.enabled = !this.muted;
        try {
          await track.applyConstraints({
            echoCancellation: settings.echoCancellation,
            noiseSuppression: settings.noiseSuppression,
            autoGainControl: settings.autoGain,
          });
        } catch {
          // Ignore unsupported constraint updates on mobile hardware
        }
      }
      if (this.audioCtx?.state === 'suspended') {
        await this.audioCtx.resume().catch(() => {});
      }
      this.status = 'live';
      this.lastError = '';
      this.emitStream();
      this.emit(this.level);
      return 'live';
    }

    this.startPromise = this.acquireInternal(settings).finally(() => {
      this.startPromise = null;
    });
    return await this.startPromise;
  }

  private async acquireInternal(settings: VoiceSettings): Promise<MicStatus> {
    this.stop();

    const canCapture =
      typeof navigator !== 'undefined' &&
      !!navigator.mediaDevices &&
      typeof navigator.mediaDevices.getUserMedia === 'function';

    if (!canCapture) {
      this.status = 'fallback';
      this.lastError =
        typeof window !== 'undefined' && !window.isSecureContext
          ? 'Open this app using HTTPS to enable microphone.'
          : 'This browser/in-app view does not allow mic access. Open LudoVox in Chrome or Safari.';
      this.emit(0);
      this.emitStream();
      return 'fallback';
    }

    try {
      const stream = await acquireMobileSafeMicStream(settings);

      for (const track of stream.getAudioTracks()) {
        track.enabled = !this.muted;
        track.onended = () => {
          if (this.stream === stream) {
            this.status = 'idle';
            this.lastError = 'Microphone paused by device — tap Enable Mic to turn it back on.';
            this.stream = null;
            this.emitStream();
            this.emit(0);
          }
        };
      }

      this.stream = stream;
      this.status = 'live';
      this.lastError = '';
      this.emitStream();
      this.attachAnalyser(stream);
      this.emit(0.08);
      return 'live';
    } catch (err) {
      const name = (err as { name?: string })?.name ?? '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
        this.status = 'denied';
        const permState = await this.checkPermissionState();
        const inIframe = typeof window !== 'undefined' && window.self !== window.top;
        if (inIframe && permState !== 'denied') {
          this.lastError =
            'This app viewer blocks microphones — copy link and open directly in Chrome or Safari.';
        } else {
          this.lastError =
            'Mic is blocked for this site. Tap the lock/settings icon in Chrome (or Phone Settings → Apps → Chrome → Permissions → Microphone → Allow).';
        }
      } else {
        this.status = 'fallback';
        this.lastError = describeMicError(err);
      }
      console.warn('Microphone capture failed:', name, err);
      this.emit(0);
      this.emitStream();
      return this.status;
    }
  }

  stop() {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => {
        t.onended = null;
        t.stop();
      });
      this.stream = null;
      this.emitStream();
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.analyser = null;
    this.status = 'idle';
    this.emit(0);
  }
}

export const voiceEngine = new VoiceEngine();
