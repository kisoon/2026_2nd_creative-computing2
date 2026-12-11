/* Web Audio based sound design + speech synthesis. No audio assets required. */
(function () {
  const MG = (window.MG = window.MG || {});

  let ctx = null;
  let master = null;
  let enabled = true;
  let ambient = null;

  function init() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = enabled ? 0.9 : 0.0001;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function setEnabled(value) {
    enabled = !!value;
    if (init() && master) {
      master.gain.setTargetAtTime(enabled ? 0.9 : 0.0001, ctx.currentTime, 0.05);
    }
    if (!enabled) {
      stopVoice();
    }
  }

  function beep(freq, dur, type, vol, slideTo, delay) {
    if (!init() || !enabled) return;
    const duration = dur || 0.15;
    const t0 = ctx.currentTime + (delay || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + duration);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol || 0.12, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.06);
  }

  function chord(freqs, dur, vol, delay) {
    freqs.forEach((freq, i) => {
      beep(freq, dur, 'sine', vol, null, (delay || 0) + i * 0.06);
    });
  }

  const SOUNDS = {
    start: function () { chord([392, 523, 659], 0.75, 0.08); },
    tick: function () { beep(880, 0.06, 'sine', 0.05); },
    away: function () { beep(523, 0.14, 'sine', 0.045); beep(784, 0.18, 'sine', 0.035, null, 0.07); },
    warn: function () { beep(740, 0.09, 'square', 0.055); beep(740, 0.09, 'square', 0.055, null, 0.19); },
    look: function () {
      beep(220, 0.35, 'sawtooth', 0.07, 90);
      beep(110, 0.55, 'sine', 0.06, 70, 0.05);
    },
    collect: function () { chord([523, 659, 784, 1046], 0.55, 0.065); },
    lose: function () {
      beep(330, 0.45, 'sawtooth', 0.075, 70);
      beep(160, 0.6, 'triangle', 0.07, 50, 0.1);
    },
    caught: function () {
      beep(150, 0.35, 'square', 0.09, 60);
      beep(90, 0.6, 'sawtooth', 0.08, 40, 0.12);
    },
    finish: function () { chord([523, 659, 784, 1046], 1.1, 0.065); },
    choice: function () { beep(392, 0.4, 'sine', 0.06); beep(523, 0.45, 'sine', 0.055, null, 0.13); },
    true: function () { chord([523, 659, 784, 1046, 1318], 1.7, 0.055); },
    normal: function () { chord([392, 494, 587], 1.5, 0.055); },
    bad: function () {
      beep(196, 1.2, 'sine', 0.075, 98);
      beep(147, 1.5, 'sine', 0.055, 73, 0.2);
    },
    pause: function () { beep(330, 0.12, 'sine', 0.04); },
  };

  function play(name) {
    if (!enabled) return;
    const fn = SOUNDS[name];
    if (fn) fn();
  }

  function startAmbient() {
    if (!init() || ambient) return;
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    gain.connect(master);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 0.6;
    filter.connect(gain);

    const o1 = ctx.createOscillator();
    o1.type = 'sine';
    o1.frequency.value = 98;
    const o2 = ctx.createOscillator();
    o2.type = 'triangle';
    o2.frequency.value = 147;
    const o3 = ctx.createOscillator();
    o3.type = 'sine';
    o3.frequency.value = 196;
    o3.detune.value = 6;

    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.08;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 130;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    [o1, o2, o3].forEach((o) => o.connect(filter));
    [o1, o2, o3, lfo].forEach((o) => o.start());
    gain.gain.setTargetAtTime(0.035, ctx.currentTime, 1.4);
    ambient = { nodes: [o1, o2, o3, lfo], gain: gain };
  }

  function stopAmbient() {
    if (!ambient || !ctx) return;
    const current = ambient;
    ambient = null;
    current.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.35);
    setTimeout(() => {
      current.nodes.forEach((node) => {
        try { node.stop(); } catch (e) { /* already stopped */ }
      });
      try { current.gain.disconnect(); } catch (e) { /* noop */ }
    }, 1000);
  }

  function speak(text) {
    if (!enabled || !('speechSynthesis' in window)) return;
    try {
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'ko-KR';
      utter.rate = 0.9;
      utter.pitch = 0.85;
      utter.volume = 0.9;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utter);
    } catch (e) { /* speech is optional */ }
  }

  function stopVoice() {
    if ('speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch (e) { /* noop */ }
    }
  }

  MG.Audio = {
    init: init,
    setEnabled: setEnabled,
    isEnabled: function () { return enabled; },
    play: play,
    speak: speak,
    startAmbient: startAmbient,
    stopAmbient: stopAmbient,
    stopVoice: stopVoice,
    getContext: function () { return ctx || init(); },
  };
})();
