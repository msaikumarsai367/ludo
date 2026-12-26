import type { VoiceSettings } from './types';

export type MicStatus = 'idle' | 'live' | 'denied' | 'fallback';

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
  }

  async start(settings: VoiceSettings): Promise<MicStatus> {
    // Reuse existing live stream cleanly when only updating mute/volume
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
          // Ignore unsupported constraint updates
        }
      }
      if (this.audioCtx?.state === 'suspended') {
        await this.audioCtx.resume().catch(() => {});
      }
      return this.status;
    }

    this.stop();

    const canCapture =
      typeof navigator !== 'undefined' &&
      !!navigator.mediaDevices &&
      typeof navigator.mediaDevices.getUserMedia === 'function';

    if (canCapture) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: settings.echoCancellation,
            noiseSuppression: settings.noiseSuppression,
            autoGainControl: settings.autoGain,
            channelCount: 1,
            sampleRate: settings.clarity === 'hd' ? 48000 : 16000,
          },
          video: false,
        });

        for (const track of stream.getAudioTracks()) {
          track.enabled = !this.muted;
        }

        this.stream = stream;
        this.emitStream();

        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          this.audioCtx = new AudioCtx({
            sampleRate: settings.clarity === 'hd' ? 48000 : 16000,
          });
          if (this.audioCtx.state === 'suspended') {
            await this.audioCtx.resume().catch(() => {});
          }
          const src = this.audioCtx.createMediaStreamSource(stream);
          const analyser = this.audioCtx.createAnalyser();
          analyser.fftSize = 256;
          analyser.smoothingTimeConstant = 0.72;
          src.connect(analyser);
          this.analyser = analyser;

          const data = new Uint8Array(analyser.frequencyBinCount);
          const tick = () => {
            if (!this.analyser) return;
            this.analyser.getByteFrequencyData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i++) {
              sum += data[i];
            }
            const avg = sum / data.length;
            const normalized = this.muted ? 0 : Math.min(1, avg / 85);
            this.emit(normalized);
            this.rafId = window.requestAnimationFrame(tick);
          };
          this.status = 'live';
          tick();
          return 'live';
        }

        this.status = 'live';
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
    this.emit(0.14);
    this.simInterval = window.setInterval(() => {
      const wave = this.muted ? 0 : 0.1 + Math.random() * 0.35;
      this.emit(wave);
    }, 180);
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
