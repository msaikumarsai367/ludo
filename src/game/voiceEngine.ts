import type { VoiceSettings } from './types';

export type MicStatus = 'idle' | 'live' | 'fallback';

class VoiceEngine {
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private rafId: number | null = null;
  private simInterval: number | null = null;
  private status: MicStatus = 'idle';
  private listeners = new Set<(level: number, status: MicStatus) => void>();

  subscribe(fn: (level: number, status: MicStatus) => void) {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private emit(level: number) {
    for (const fn of this.listeners) {
      fn(level, this.status);
    }
  }

  getStatus(): MicStatus {
    return this.status;
  }

  async start(settings: VoiceSettings): Promise<MicStatus> {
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

        this.stream = stream;
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          this.audioCtx = new AudioCtx({
            sampleRate: settings.clarity === 'hd' ? 48000 : 16000,
          });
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
            const normalized = Math.min(1, avg / 90);
            this.emit(normalized);
            this.rafId = window.requestAnimationFrame(tick);
          };
          this.status = 'live';
          tick();
          return 'live';
        }
      } catch {
        // Permission denied or iframe mic unavailable — gracefully show preview level meter
      }
    }

    this.status = 'fallback';
    this.emit(0.18);
    this.simInterval = window.setInterval(() => {
      const wave = 0.14 + Math.random() * 0.42;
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
