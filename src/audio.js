// Procedural Web Audio synthesizer for Kyoto in SF

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  _tone({ type = "sine", f0 = 440, f1 = 440, dur = 0.12, gain = 0.12, delay = 0 }) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, now);
    if (f1 !== f0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), now + dur);
    }
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gain, now + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(env);
    env.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  jump() {
    this._tone({ type: "triangle", f0: 260, f1: 520, dur: 0.14, gain: 0.12 });
  }

  doubleJump() {
    this._tone({ type: "triangle", f0: 380, f1: 760, dur: 0.15, gain: 0.12 });
  }

  bark() {
    // Two-tone playful Golden Retriever woof
    this._tone({ type: "sawtooth", f0: 340, f1: 210, dur: 0.08, gain: 0.07 });
    this._tone({ type: "sawtooth", f0: 420, f1: 250, dur: 0.11, gain: 0.08, delay: 0.09 });
  }

  throwBall() {
    this._tone({ type: "sine", f0: 300, f1: 660, dur: 0.1, gain: 0.1 });
  }

  tennisBall() {
    this._tone({ type: "sine", f0: 560, f1: 880, dur: 0.11, gain: 0.11 });
  }

  sourdough() {
    this._tone({ type: "triangle", f0: 440, f1: 554, dur: 0.1, gain: 0.11 });
    this._tone({ type: "triangle", f0: 659, f1: 880, dur: 0.16, gain: 0.11, delay: 0.07 });
  }

  cableCarBell() {
    // Classic SF cable car ding-ding!
    this._tone({ type: "sine", f0: 1318, f1: 1318, dur: 0.2, gain: 0.13 });
    this._tone({ type: "sine", f0: 1568, f1: 1568, dur: 0.28, gain: 0.13, delay: 0.11 });
  }

  zoomies() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this._tone({ type: "triangle", f0: n, f1: n * 1.04, dur: 0.14, gain: 0.12, delay: idx * 0.065 });
    });
  }

  hurt() {
    this._tone({ type: "sawtooth", f0: 210, f1: 85, dur: 0.22, gain: 0.12 });
  }

  victory() {
    const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    chord.forEach((n, idx) => {
      this._tone({ type: "triangle", f0: n, f1: n, dur: 0.28, gain: 0.11, delay: idx * 0.09 });
    });
  }

  switchChar(toKyoto) {
    this._tone({ type: "triangle", f0: toKyoto ? 520 : 420, f1: toKyoto ? 780 : 620, dur: 0.09, gain: 0.1 });
    if (toKyoto) {
      setTimeout(() => this.bark(), 70);
    }
  }
}
