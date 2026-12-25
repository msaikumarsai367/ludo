class SoundManager {
  private ctx: AudioContext | null = null;
  public enabled = true;
  public volume = 0.85;

  setVolume(pct: number) {
    this.volume = Math.max(0, Math.min(1, pct / 100));
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled || this.volume <= 0.001) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainVal = 0.08,
    delay = 0,
    endFreq?: number
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const scaled = Math.max(0.001, gainVal * this.volume);

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(scaled, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  diceRoll() {
    const freqs = [240, 310, 270, 360, 420];
    freqs.forEach((f, i) => {
      this.playTone(f + Math.random() * 60, 0.045, 'triangle', 0.065, i * 0.045);
    });
  }

  tokenStep(hopIndex = 0) {
    // Ascending soft wooden tap as the coin hops box by box
    const base = 440 + Math.min(hopIndex, 6) * 52;
    this.playTone(base, 0.075, 'sine', 0.08, 0, base + 120);
  }

  exitYard() {
    this.playTone(440, 0.1, 'triangle', 0.085, 0);
    this.playTone(660, 0.14, 'triangle', 0.085, 0.07);
  }

  capture() {
    this.playTone(320, 0.12, 'sawtooth', 0.06, 0, 140);
    this.playTone(540, 0.16, 'triangle', 0.085, 0.08, 760);
  }

  safeStar() {
    this.playTone(587.33, 0.12, 'sine', 0.075, 0);
    this.playTone(880, 0.18, 'sine', 0.07, 0.08);
  }

  homeFinish() {
    this.playTone(523.25, 0.12, 'triangle', 0.085, 0);
    this.playTone(659.25, 0.12, 'triangle', 0.085, 0.09);
    this.playTone(783.99, 0.22, 'triangle', 0.095, 0.18);
  }

  winFanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this.playTone(n, 0.26, 'triangle', 0.095, i * 0.11);
    });
  }

  click(high = false) {
    this.playTone(high ? 620 : 420, 0.05, 'sine', 0.045);
  }

  micToggle(on: boolean) {
    if (on) {
      this.playTone(480, 0.06, 'sine', 0.05, 0, 680);
    } else {
      this.playTone(520, 0.06, 'sine', 0.05, 0, 320);
    }
  }
}

export const sound = new SoundManager();
