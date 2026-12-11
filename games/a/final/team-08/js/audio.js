/* Simple synthesized workshop sounds. No external audio files. */
const Sound = {
  ctx: null,
  master: null,
  noiseBuf: null,
  lastCarve: 0,
  lastSand: 0,
  lastClash: 0,
  spin: null,

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(this.ctx.destination);

    const len = Math.floor(this.ctx.sampleRate * 1.2);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
  },

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  },

  burst({ dur = 0.12, freq = 1600, q = 0.9, gain = 0.2, type = 'bandpass', decay = 0.06, attack = 0.004 }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = 0.8 + Math.random() * 0.5;

    const filt = this.ctx.createBiquadFilter();
    filt.type = type;
    filt.frequency.value = freq;
    filt.Q.value = q;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    src.connect(filt);
    filt.connect(g);
    g.connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.02);
  },

  tone({ freq = 440, dur = 0.2, gain = 0.12, type = 'sine', slide = 0, delay = 0 }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  },

  click() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (t - (this._clickT || 0) < 0.05) return;
    this._clickT = t;
    this.tone({ freq: 760, dur: 0.06, gain: 0.05, type: 'triangle', slide: 0.7 });
  },

  carve(tool) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastCarve < 0.075) return;
    this.lastCarve = now;
    // scissors gesture -> fine chisel scrape
    this.burst({ dur: 0.09, freq: 2500 + Math.random() * 900, q: 2.2, gain: 0.16 });
    this.tone({ freq: 1200 + Math.random() * 500, dur: 0.05, gain: 0.02, type: 'triangle' });
  },

  hammer() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - (this.lastHammer || 0) < 0.2) return;
    this.lastHammer = now;
    this.burst({ dur: 0.18, freq: 280, q: 0.6, gain: 0.34, type: 'lowpass' });
    this.tone({ freq: 120, dur: 0.22, gain: 0.14, type: 'square', slide: 0.45 });
    this.tone({ freq: 340, dur: 0.09, gain: 0.05, type: 'triangle', slide: 0.7 });
  },

  toolSwap() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - (this.lastSwap || 0) < 0.15) return;
    this.lastSwap = now;
    this.tone({ freq: 520, dur: 0.07, gain: 0.03, type: 'triangle', slide: 1.15 });
  },

  sand() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastSand < 0.13) return;
    this.lastSand = now;
    this.burst({ dur: 0.24, freq: 3600 + Math.random() * 1600, q: 0.5, gain: 0.1, type: 'highpass', decay: 0.15 });
  },

  clash() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastClash < 0.09) return;
    this.lastClash = now;
    this.burst({ dur: 0.16, freq: 420, q: 0.7, gain: 0.32, type: 'lowpass' });
    this.tone({ freq: 150, dur: 0.2, gain: 0.1, type: 'square', slide: 0.4 });
  },

  topple() {
    this.tone({ freq: 220, dur: 0.7, gain: 0.1, type: 'sawtooth', slide: 0.35 });
    this.burst({ dur: 0.5, freq: 300, q: 0.6, gain: 0.2, type: 'lowpass' });
  },

  win() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.tone({ freq: f, dur: 0.5, gain: 0.07, type: 'triangle', delay: i * 0.11 });
    });
  },

  startSpin() {
    if (!this.ctx || this.spin) return;
    const osc = this.ctx.createOscillator();
    const filt = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.value = 58;
    filt.type = 'lowpass';
    filt.frequency.value = 260;
    gain.gain.value = 0.0;
    osc.connect(filt);
    filt.connect(gain);
    gain.connect(this.master);
    osc.start();
    this.spin = { osc, gain, filt };
  },

  spinLevel(v) {
    if (!this.spin) return;
    const t = this.ctx.currentTime;
    this.spin.gain.gain.setTargetAtTime(0.008 + v * 0.045, t, 0.2);
    this.spin.osc.frequency.setTargetAtTime(46 + v * 46, t, 0.2);
  },

  stopSpin() {
    if (!this.spin) return;
    try {
      const t = this.ctx.currentTime;
      this.spin.gain.gain.setTargetAtTime(0, t, 0.15);
      const osc = this.spin.osc;
      setTimeout(() => { try { osc.stop(); } catch (e) {} }, 700);
    } catch (e) {}
    this.spin = null;
  }
};
