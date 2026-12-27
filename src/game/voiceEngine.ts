import type { VoiceSettings } from './types';

export type MicStatus = 'idle' | 'live' | 'denied' | 'fallback';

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
      // Do not retry if the user explicitly blocked mic permission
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
  private simInterval: number | null = null;
  private status: MicStatus = 'idle';
  private muted = false;
  private listeners = new Set<(level: number, status: MicStatus) => void>();
  private streamListeners = new Set<(stream: MediaStream | null) => void>();

  subscribe(fn: (level: number, status: MicStatus) => void) {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  subscribeStream(fn: (stream: MediaStream | null) => void) {
    this.streamListeners.add(fn);
    return () => {
      this.streamListeners.delete(fn);
    };
  }

  private emit(level: number) {
    for (const fn of this.listeners) {
      fn(level, this.status);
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
    if (muted) this.emit(0);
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

  async start(settings: VoiceSettings): Promise<MicStatus> {
    // Reuse existing live stream cleanly when only updating settings/mute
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
      this.emitStream();
      return 'live';
    }

    this.stop();

    const canCapture =
      typeof navigator !== 'undefined' &&
      !!navigator.mediaDevices &&
      typeof navigator.mediaDevices.getUserMedia === 'function';

    if (canCapture) {
      try {
        const stream = await acquireMobileSafeMicStream(settings);

        for (const track of stream.getAudioTracks()) {
          track.enabled = !this.muted;
        }

        this.stream = stream;
        this.status = 'live';
        this.emitStream();

        // Use default hardware sample rate so mobile Safari / Android Chrome never mute or throw
        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          if (AudioCtx) {
            this.audioCtx = new AudioCtx();
            if (this.audioCtx.state === 'suspended') {
              this.audioCtx.resume().catch(() => {});
            }
            const src = this.audioCtx.createMediaStreamSource(stream);
            const analyser = this.audioCtx.createAnalyser();
            analyser.fftSize = 256;
            analyser.smoothingTimeConstant = 0.72;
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
              const normalized = this.muted ? 0 : Math.min(1, avg / 70);
              this.emit(normalized);
              this.rafId = window.requestAnimationFrame(tick);
            };
            tick();
            return 'live';
          }
        } catch {
          // Real WebRTC mic stream still works even without local level meter
        }

        this.emit(0.15);
        return 'live';
      } catch (err) {
        const name = (err as { name?: string })?.name ?? '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
          this.status = 'denied';
          this.emit(0);
          this.emitStream();
          return 'denied';
        }
        console.warn('Microphone capture unavailable:', err);
      }
    }

    this.status = 'fallback';
    this.emit(0.08);
    this.simInterval = window.setInterval(() => {
      const wave = this.muted ? 0 : 0.08 + Math.random() * 0.25;
      this.emit(wave);
    }, 220);
    return 'fallback';
  }

  stop() {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.simInterval !== null) {
      window.clearInterval(this.simInterval);
      this.simInterval = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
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
