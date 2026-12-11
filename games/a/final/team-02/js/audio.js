import { clamp, lerp } from './utils.js';

/**
 * 외부 사운드 에셋 없이 WebAudio로 합성하는 앰비언스.
 * 바람 · 저음 드론 · 심장박동 · 밀랍 타는 소리.
 */
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.started = false;
    this.muted = false;
    this.heartT = 0;
    this.crackleT = 0;
    this.noiseBuf = null;
  }

  start() {
    if (this.started) {
      this.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;

    const ctx = new AC();
    this.ctx = ctx;

    this.master = ctx.createGain();
    this.master.gain.value = 0.65;
    this.master.connect(ctx.destination);

    // 노이즈 버퍼
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 2), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;

    // 바람
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = buf;
    windSrc.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 400;
    this.windFilter.Q.value = 0.7;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.025;
    windSrc.connect(this.windFilter).connect(this.windGain).connect(this.master);
    windSrc.start();

    // 드론
    this.droneGain = ctx.createGain();
    this.droneGain.gain.value = 0.02;
    this.droneGain.connect(this.master);

    const o1 = ctx.createOscillator();
    o1.type = 'sine';
    o1.frequency.value = 55;
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = 82.4;
    const g2 = ctx.createGain();
    g2.gain.value = 0.45;
    o1.connect(this.droneGain);
    o2.connect(g2).connect(this.droneGain);
    o1.start();
    o2.start();

    this.started = true;
    this.resume();
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.65;
  }

  flap(amp = 1) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 620 + Math.random() * 380;
    f.Q.value = 1.1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.09 * amp, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + 0.32);
  }

  clap() {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    for (let k = 0; k < 2; k++) {
      const t = t0 + k * 0.055;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1050 + Math.random() * 350;
      f.Q.value = 0.9;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.12, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      src.connect(f).connect(g).connect(this.master);
      src.start(t, Math.random());
      src.stop(t + 0.11);
    }
  }

  thump(vol) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const layers = [
      [52, 1],
      [92, 0.35],
    ];
    for (const [freq, mix] of layers) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq, t);
      o.frequency.exponentialRampToValueAtTime(freq * 0.72, t + 0.2);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol * mix, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
      o.connect(g).connect(this.master);
      o.start(t);
      o.stop(t + 0.28);
    }
  }

  crackle(vol) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 2400;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + 0.14);
  }

  crash() {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(2400, t);
    f.frequency.exponentialRampToValueAtTime(160, t + 1.2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + 1.5);

    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(180, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 1.6);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(0.07, t + 0.05);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 1.7);
    o.connect(og).connect(this.master);
    o.start(t);
    o.stop(t + 1.8);
  }

  freedom() {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    [392, 523.25, 659.25].forEach((freq, i) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq;
      const g = ctx.createGain();
      const start = t + i * 0.35;
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(0.055, start + 0.6);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 2.6);
      o.connect(g).connect(this.master);
      o.start(start);
      o.stop(start + 2.8);
    });
  }

  update(game, dt) {
    if (!this.ctx) return;
    const f = clamp(game.altitude / 1000, 0, 1);

    if (this.windFilter) {
      this.windFilter.frequency.value = 240 + 950 * f + Math.abs(game.rate) * 30;
    }
    if (this.windGain) {
      this.windGain.gain.value = 0.02 + 0.1 * f;
    }
    if (this.droneGain) {
      this.droneGain.gain.value = 0.02 + 0.1 * f;
    }

    const durability = Math.min(game.wings[0], game.wings[1]) / 100;
    const intensity = clamp(f * 1.35 + (1 - durability) * 0.55, 0, 1.5);

    this.heartT -= dt;
    if (this.heartT <= 0 && !this.muted) {
      this.heartT = lerp(1.25, 0.38, clamp(intensity, 0, 1));
      this.thump(0.045 + 0.11 * clamp(intensity, 0, 1));
    }

    this.crackleT -= dt;
    if (this.crackleT <= 0) {
      this.crackleT = lerp(3.0, 0.28, f) * (0.5 + Math.random());
      if (f > 0.5) this.crackle(0.02 + 0.05 * f);
    }
  }

  handleEvent(ev) {
    if (!ev) return;
    if (ev.type === 'flap') this.flap(ev.amp);
    else if (ev.type === 'crash') this.crash();
    else if (ev.type === 'freedom') this.freedom();
  }
}
