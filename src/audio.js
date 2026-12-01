// all sounds are synthesized, no audio files to load

export class Sfx {
  constructor() {
    this.ctx = null;
    this.out = null;
    this.lx = 0;
    this.lz = 0;
    this.fx = 0;
    this.fz = -1;
    this.noiseBuf = null;
    this.volume = 0.8;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.out = this.ctx.createGain();
      this.out.gain.value = this.volume;
      this.out.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 0.5;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  listener(pos, fwd) {
    this.lx = pos.x;
    this.lz = pos.z;
    const l = Math.hypot(fwd.x, fwd.z) || 1;
    this.fx = fwd.x / l;
    this.fz = fwd.z / l;
  }

  tone(dest, type, f0, f1, t, dur, vol) {
    const c = this.ctx;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  noise(dest, t, dur, vol, type, freq) {
    const c = this.ctx;
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(dest);
    s.start(t);
    s.stop(t + dur + 0.02);
  }

  play(name, pos) {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    let vol = 1, pan = 0;
    if (pos) {
      const dx = pos[0] - this.lx, dz = pos[2] - this.lz;
      const d = Math.hypot(dx, dz);
      vol = Math.min(1, 1.6 / (1 + d * 0.45));
      if (d > 0.3) pan = Math.max(-1, Math.min(1, ((dx * -this.fz + dz * this.fx) / d) * 0.75));
    }
    const g = c.createGain();
    g.gain.value = vol;
    const p = c.createStereoPanner ? c.createStereoPanner() : null;
    if (p) {
      p.pan.value = pan;
      g.connect(p).connect(this.out);
    } else g.connect(this.out);
    const t = c.currentTime + 0.005;
    switch (name) {
      case 'beep': this.tone(g, 'square', 1850, 1850, t, 0.09, 0.09); break;
      case 'pop': this.tone(g, 'sine', 500, 950, t, 0.07, 0.25); break;
      case 'grab': this.tone(g, 'sine', 280, 420, t, 0.05, 0.14); break;
      case 'drop': this.tone(g, 'sine', 240, 140, t, 0.06, 0.12); break;
      case 'thud':
        this.tone(g, 'sine', 150, 50, t, 0.18, 0.5);
        this.noise(g, t, 0.08, 0.25, 'lowpass', 500);
        break;
      case 'cash':
        this.noise(g, t, 0.05, 0.2, 'highpass', 5000);
        this.tone(g, 'triangle', 1568, 1568, t + 0.02, 0.09, 0.25);
        this.tone(g, 'triangle', 2093, 2093, t + 0.09, 0.35, 0.25);
        break;
      case 'bell':
        this.tone(g, 'sine', 1319, 1319, t, 0.7, 0.18);
        this.tone(g, 'sine', 1047, 1047, t + 0.2, 0.8, 0.18);
        break;
      case 'click': this.tone(g, 'square', 1400, 1200, t, 0.025, 0.06); break;
      case 'err': this.tone(g, 'sawtooth', 190, 140, t, 0.2, 0.12); break;
      case 'buy':
        this.tone(g, 'triangle', 880, 880, t, 0.08, 0.15);
        this.tone(g, 'triangle', 1320, 1320, t + 0.07, 0.12, 0.15);
        break;
      case 'level':
        [523, 659, 784, 1047].forEach((f, i) => this.tone(g, 'triangle', f, f, t + i * 0.09, 0.22, 0.2));
        break;
      case 'trash':
        this.noise(g, t, 0.25, 0.3, 'bandpass', 900);
        this.tone(g, 'sine', 110, 60, t, 0.12, 0.3);
        break;
      case 'open':
        this.tone(g, 'sine', 784, 784, t, 0.25, 0.2);
        this.tone(g, 'sine', 1047, 1047, t + 0.12, 0.4, 0.2);
        break;
      case 'close':
        this.tone(g, 'sine', 1047, 1047, t, 0.25, 0.2);
        this.tone(g, 'sine', 784, 784, t + 0.12, 0.4, 0.2);
        break;
      case 'build':
        for (let i = 0; i < 3; i++) {
          this.noise(g, t + i * 0.16, 0.06, 0.4, 'lowpass', 1200);
          this.tone(g, 'square', 160, 90, t + i * 0.16, 0.05, 0.12);
        }
        break;
      case 'angry': this.tone(g, 'sawtooth', 230, 150, t, 0.3, 0.1); break;
      case 'join':
        this.tone(g, 'sine', 660, 990, t, 0.18, 0.15);
        break;
    }
  }
}
