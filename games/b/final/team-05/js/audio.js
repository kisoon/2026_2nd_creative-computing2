// WebAudio만 사용하는 초경량 효과음. 외부 오디오 파일 없음.
const Sfx = (() => {
  let ctx = null;

  function ac() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function tone(freq, dur, type, vol, slideTo) {
    const c = ac();
    if (!c) return;
    const t0 = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol || 0.07, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  function arp(notes, step, dur, type, vol) {
    notes.forEach((f, i) => {
      setTimeout(() => tone(f, dur, type, vol), i * step);
    });
  }

  return {
    ensure() { ac(); },
    throwCake() { tone(520, 0.12, 'triangle', 0.05, 250); },
    hit() { tone(190, 0.12, 'square', 0.07, 90); },
    miss() { tone(140, 0.16, 'sine', 0.045, 70); },
    candy() { tone(880, 0.09, 'sine', 0.06, 1320); },
    burst() { tone(120, 0.38, 'sawtooth', 0.09, 40); tone(640, 0.22, 'square', 0.045, 300); },
    count() { tone(320, 0.07, 'square', 0.04); },
    tugTick() { tone(640, 0.04, 'square', 0.025); },
    growl() { tone(90, 0.5, 'sawtooth', 0.07, 150); },
    dash() { tone(300, 0.22, 'sawtooth', 0.06, 90); },
    caught() { tone(240, 0.55, 'sawtooth', 0.09, 55); },
    escape() { arp([440, 660, 880], 90, 0.16, 'sine', 0.06); },
    climax() { arp([523, 659, 784], 130, 0.2, 'triangle', 0.05); },
    win() { arp([523, 659, 784, 1046], 170, 0.34, 'sine', 0.06); },
    lose() { arp([392, 330, 262, 196], 190, 0.3, 'sine', 0.06); }
  };
})();
