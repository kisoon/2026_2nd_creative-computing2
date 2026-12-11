'use strict';

/* 외부 오디오 파일 없이 Web Audio로 만드는 레트로 BGM/SFX */
const GameAudio = (() => {
  let ctx = null;
  let master = null;
  let enabled = true;
  let bgmTimer = null;
  let bgmStep = 0;

  function init() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.75;
      master.connect(ctx.destination);
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    } catch (error) {
      ctx = null;
    }
    return ctx;
  }

  function tone(freq, dur, type = 'square', vol = 0.05, when = 0) {
    if (!enabled) return;
    if (!init()) return;
    const t0 = ctx.currentTime + Math.max(0, when);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.max(0.05, dur));
    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + Math.max(0.07, dur) + 0.03);
  }

  function thud(freq, dur, vol, when = 0) {
    if (!enabled) return;
    if (!init()) return;
    const t0 = ctx.currentTime + Math.max(0, when);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(32, freq * 0.32), t0 + dur);
    gain.gain.setValueAtTime(Math.max(0.0002, vol), t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  let noiseBuffer = null;

  function getNoiseBuffer() {
    if (!ctx) return null;
    if (noiseBuffer) return noiseBuffer;
    const length = Math.floor(ctx.sampleRate * 0.5);
    noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    return noiseBuffer;
  }

  function noise(dur, vol, when = 0, filterFreq = 7000, filterType = 'highpass') {
    if (!enabled) return;
    if (!init()) return;
    const buffer = getNoiseBuffer();
    if (!buffer) return;
    const t0 = ctx.currentTime + Math.max(0, when);
    const src = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    src.buffer = buffer;
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, t0);
    gain.gain.setValueAtTime(Math.max(0.0002, vol), t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(t0);
    src.stop(t0 + dur + 0.03);
  }

  function notes(list) {
    list.forEach((note) => tone(...note));
  }

  function sfx(name) {
    if (!enabled) return;
    switch (name) {
      case 'click':
        tone(660, 0.035, 'square', 0.025);
        break;
      case 'start':
        notes([
          [523, 0.09, 'square', 0.045, 0],
          [659, 0.09, 'square', 0.045, 0.09],
          [784, 0.12, 'square', 0.045, 0.18],
          [1047, 0.18, 'square', 0.04, 0.3]
        ]);
        break;
      case 'roll':
        notes([
          [300, 0.04, 'square', 0.035, 0],
          [340, 0.04, 'square', 0.035, 0.06],
          [380, 0.04, 'square', 0.035, 0.12],
          [420, 0.04, 'square', 0.035, 0.18],
          [180, 0.12, 'triangle', 0.06, 0.28]
        ]);
        break;
      case 'land-normal':
        notes([[520, 0.07, 'square', 0.04, 0], [660, 0.07, 'square', 0.035, 0.07]]);
        break;
      case 'land-luck':
        notes([[660, 0.08, 'square', 0.04, 0], [784, 0.08, 'square', 0.04, 0.08], [988, 0.14, 'square', 0.04, 0.16]]);
        break;
      case 'land-bad':
        thud(110, 0.22, 0.1, 0);
        noise(0.12, 0.06, 0, 900, 'lowpass');
        thud(70, 0.28, 0.08, 0.1);
        notes([[220, 0.13, 'sawtooth', 0.035, 0], [180, 0.2, 'sawtooth', 0.03, 0.13]]);
        break;
      case 'impact':
        thud(140, 0.28, 0.16, 0);
        noise(0.2, 0.1, 0, 950, 'lowpass');
        thud(85, 0.4, 0.14, 0.13);
        noise(0.16, 0.07, 0.13, 600, 'lowpass');
        break;
      case 'land-quiz':
        notes([[440, 0.08, 'square', 0.04, 0], [660, 0.08, 'square', 0.04, 0.1], [880, 0.12, 'square', 0.04, 0.2]]);
        break;
      case 'quiz-good':
        notes([[784, 0.08, 'square', 0.045, 0], [988, 0.08, 'square', 0.045, 0.08], [1175, 0.16, 'square', 0.04, 0.16]]);
        break;
      case 'quiz-bad':
        notes([[300, 0.12, 'sawtooth', 0.04, 0], [200, 0.18, 'sawtooth', 0.04, 0.12]]);
        break;
      case 'catch':
        thud(115, 0.26, 0.14, 0);
        noise(0.16, 0.08, 0, 700, 'lowpass');
        notes([[400, 0.08, 'square', 0.045, 0.05], [320, 0.08, 'square', 0.045, 0.13], [240, 0.1, 'square', 0.045, 0.21], [160, 0.2, 'triangle', 0.055, 0.31]]);
        break;
      case 'common':
        notes([[523, 0.08, 'triangle', 0.045, 0], [659, 0.08, 'triangle', 0.045, 0.08], [784, 0.12, 'triangle', 0.04, 0.16]]);
        break;
      case 'goal':
        notes([[523, 0.1, 'square', 0.05, 0], [659, 0.1, 'square', 0.05, 0.1], [784, 0.12, 'square', 0.05, 0.2], [1047, 0.2, 'square', 0.045, 0.32]]);
        break;
      case 'goal-fail':
        notes([[400, 0.12, 'sawtooth', 0.045, 0], [350, 0.12, 'sawtooth', 0.045, 0.12], [300, 0.12, 'sawtooth', 0.045, 0.24], [240, 0.22, 'triangle', 0.05, 0.36]]);
        break;
      case 'win':
        notes([
          [523, 0.12, 'square', 0.05, 0],
          [659, 0.12, 'square', 0.05, 0.12],
          [784, 0.12, 'square', 0.05, 0.24],
          [1047, 0.28, 'square', 0.05, 0.36],
          [784, 0.12, 'square', 0.05, 0.66],
          [1047, 0.36, 'square', 0.05, 0.78]
        ]);
        break;
      case 'fail':
        notes([[392, 0.18, 'triangle', 0.05, 0], [370, 0.18, 'triangle', 0.05, 0.18], [349, 0.18, 'triangle', 0.05, 0.36], [330, 0.32, 'triangle', 0.05, 0.54]]);
        break;
      case 'heart':
        notes([[880, 0.08, 'sine', 0.05, 0], [1175, 0.12, 'sine', 0.045, 0.08]]);
        break;
      default:
        break;
    }
  }

  /* 128스텝(약 30초) A/B 칩튠 루프 */
  const melodyA = [
    523, 659, 784, 659, 523, 587, 659, 0,
    440, 523, 659, 523, 440, 494, 523, 0,
    349, 440, 523, 440, 349, 392, 440, 0,
    392, 494, 587, 494, 392, 440, 494, 0,
    523, 659, 784, 880, 784, 659, 587, 0,
    330, 392, 494, 392, 330, 349, 392, 0,
    349, 440, 523, 587, 523, 440, 392, 0,
    392, 494, 587, 698, 587, 494, 440, 0
  ];

  const melodyB = [
    440, 523, 659, 880, 659, 523, 494, 0,
    349, 440, 523, 698, 523, 440, 392, 0,
    523, 659, 784, 1047, 784, 659, 587, 0,
    392, 494, 587, 784, 587, 494, 440, 0,
    440, 523, 659, 523, 440, 523, 659, 0,
    349, 440, 523, 440, 349, 440, 523, 0,
    392, 494, 587, 494, 392, 494, 587, 0,
    523, 587, 659, 784, 659, 587, 523, 0
  ];

  const melody = melodyA.concat(melodyB);
  const bassRoots = [
    130.81, 110, 87.31, 98, 130.81, 82.41, 87.31, 98,
    110, 87.31, 130.81, 98, 110, 87.31, 98, 130.81
  ];

  function startBGM() {
    if (!enabled) return;
    if (!init()) return;
    if (bgmTimer) return;
    bgmStep = 0;
    bgmTimer = setInterval(() => {
      if (!enabled || !ctx) return;
      const step = bgmStep;
      const index = step % melody.length;
      const note = melody[index];

      if (note) {
        tone(note, 0.18, 'square', 0.02, 0);
      }

      const section = Math.floor(index / 8);
      if (step % 4 === 0) {
        tone(bassRoots[section], 0.42, 'triangle', 0.035, 0);
      }

      // 아주 작은 하이햇으로 리듬 변화
      if (step % 2 === 1) {
        noise(0.03, 0.008, 0, 7000, 'highpass');
      }

      // 가끔 하이 스파클을 넣어 반복감 완화
      if (index % 16 === 8 && Math.random() < 0.35) {
        tone(note ? note * 2 : 880, 0.08, 'sine', 0.012, 0);
      }

      bgmStep += 1;
    }, 240);
  }

  function stopBGM() {
    if (bgmTimer) {
      clearInterval(bgmTimer);
      bgmTimer = null;
    }
  }

  function toggle() {
    enabled = !enabled;
    if (!enabled) stopBGM();
    return enabled;
  }

  function isEnabled() {
    return enabled;
  }

  return { init, startBGM, stopBGM, sfx, toggle, isEnabled };
})();
