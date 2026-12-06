// picopaint — microphone input:
//   loudness -> brush width
//   voice timbre -> colour (auto voice profiles)
//   blowing   -> spray

import { state } from './state.js';
import { sprayAt, pushHistory, invalidate } from './canvas.js';
import { VOICE_COLORS, setFg } from './color.js';

const FFT_SIZE = 2048;
const MAX_VOICES = VOICE_COLORS.length;
const FEATURE_WEIGHTS = [1.15, 1.0, 0.55, 0.6];

let audioCtx = null;
let analyser = null;
let source = null;
let stream = null;
let timer = null;
let timeData = null;
let freqData = null;

let profiles = [];
let candidate = null;
let candidateFrames = 0;
let lastVoicedAt = 0;
let smoothLevel = 0;
let smoothFeatures = null;
let activeVoice = -1;
let lastAppliedVoice = -2;

let blowFrames = 0;
let blowing = false;

export function isAudioOn() {
  return Boolean(stream);
}

/* ------------------------------------------------------------------ */
/* voice profiles                                                      */
/* ------------------------------------------------------------------ */

function distance(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const d = (a[i] - b[i]) * FEATURE_WEIGHTS[i];
    sum += d * d;
  }
  return Math.sqrt(sum);
}

function nearestProfile(features) {
  let index = -1;
  let best = Infinity;
  profiles.forEach((p, i) => {
    const d = distance(features, p.features);
    if (d < best) {
      best = d;
      index = i;
    }
  });
  return { index, dist: best };
}

function addProfile(features) {
  if (profiles.length >= MAX_VOICES) return -1;
  profiles.push({ features: features.slice() });
  return profiles.length - 1;
}

function setActiveVoice(index) {
  activeVoice = index;
  state.audio.voiceIndex = index;
  if (index < 0) return;

  const color = VOICE_COLORS[index];
  state.audio.color = color;

  if (lastAppliedVoice !== index) {
    lastAppliedVoice = index;
    setFg(color, 'voice');
  }
}

/* ------------------------------------------------------------------ */
/* audio analysis                                                      */
/* ------------------------------------------------------------------ */

function tick() {
  if (!analyser) return;

  analyser.getFloatTimeDomainData(timeData);
  analyser.getByteFrequencyData(freqData);

  const sampleRate = audioCtx.sampleRate;
  const binHz = sampleRate / FFT_SIZE;

  let sumSq = 0;
  let zc = 0;
  let prev = 0;
  for (let i = 0; i < timeData.length; i++) {
    const v = timeData[i];
    sumSq += v * v;
    if (i > 0 && (v >= 0) !== (prev >= 0)) zc++;
    prev = v;
  }
  const rms = Math.sqrt(sumSq / timeData.length);
  const zcr = zc / timeData.length;

  let low = 0;
  let mid = 0;
  let high = 0;
  let total = 0;
  let centroid = 0;
  let logSum = 0;
  let linSum = 0;
  let bins = 0;

  const maxBin = Math.min(freqData.length, Math.ceil(8000 / binHz));
  for (let i = 1; i < maxBin; i++) {
    const hz = i * binHz;
    const m = freqData[i] / 255;
    if (hz >= 80 && hz < 400) low += m;
    else if (hz >= 400 && hz < 2000) mid += m;
    else if (hz >= 2000) high += m;

    if (hz >= 80) {
      total += m;
      centroid += hz * m;
      logSum += Math.log(m + 0.001);
      linSum += m;
      bins++;
    }
  }

  const energy = low + mid + high + 1e-6;
  const highRatio = high / energy;
  const centroidHz = total > 0 ? centroid / total : 0;
  const flatness = bins ? Math.exp(logSum / bins) / (linSum / bins + 1e-6) : 0;

  // ---- loudness -> brush width -----------------------------------
  const gated = rms < 0.008 ? 0 : rms;
  const level = Math.max(0, Math.min(1, Math.sqrt(gated * 3.2)));
  smoothLevel = smoothLevel * 0.55 + level * 0.45;
  const width = Math.max(1, Math.min(16, Math.round(1 + smoothLevel * 17)));

  state.audio.level = smoothLevel;
  state.audio.width = width;

  // ---- blow detection --------------------------------------------
  const blowNow = rms > 0.015 && highRatio > 0.25 && flatness > 0.22 && zcr > 0.12;
  blowFrames = blowNow ? blowFrames + 1 : 0;
  const blow = blowFrames >= 2;
  state.audio.blow = blow ? Math.max(0.15, Math.min(1, smoothLevel * 1.2)) : 0;

  if (blow && state.pointer.inside) {
    if (!blowing) {
      pushHistory();
      blowing = true;
    }
    const radius = 14 + state.audio.blow * 52;
    const count = Math.round(6 + state.audio.blow * 34);
    sprayAt(state.pointer.x, state.pointer.y, state.fg, radius, count);
    invalidate();
  } else {
    blowing = false;
  }

  // ---- voice timbre -> colour ------------------------------------
  const voiced = !blow && rms > 0.012 && zcr < 0.35;
  const nowMs = performance.now();

  if (voiced) {
    lastVoicedAt = nowMs;
    const features = [
      low / energy,
      high / energy,
      Math.min(1, centroidHz / 8000),
      Math.min(1, zcr * 2),
    ];

    if (smoothFeatures) {
      smoothFeatures = smoothFeatures.map((v, i) => v * 0.82 + features[i] * 0.18);
    } else {
      smoothFeatures = features;
    }

    const match = nearestProfile(smoothFeatures);

    if (match.index >= 0 && match.dist < 0.15) {
      const p = profiles[match.index];
      p.features = p.features.map((v, i) => v * 0.985 + smoothFeatures[i] * 0.015);
      setActiveVoice(match.index);
      candidate = null;
      candidateFrames = 0;
    } else {
      if (!candidate) candidate = smoothFeatures.slice();
      else candidate = candidate.map((v, i) => v * 0.85 + smoothFeatures[i] * 0.15);
      candidateFrames += 1;

      if (candidateFrames > 4 && profiles.length < MAX_VOICES) {
        const idx = addProfile(candidate);
        candidate = null;
        candidateFrames = 0;
        if (idx >= 0) setActiveVoice(idx);
      } else if (profiles.length && match.dist < 0.3) {
        setActiveVoice(match.index);
      }
    }
  } else if (nowMs - lastVoicedAt > 900) {
    candidate = null;
    candidateFrames = 0;
  }

  // ---- panel ------------------------------------------------------
  const voiceLabel = activeVoice >= 0 ? String.fromCharCode(65 + activeVoice) : '–';
  state.audio.info = `vol ${Math.round(smoothLevel * 100)}% · width ${width} · voice ${voiceLabel}${blow ? ' · BLOW' : ''}`;
  updatePanel();
}

/* ------------------------------------------------------------------ */
/* panel                                                               */
/* ------------------------------------------------------------------ */

function volEl(id) {
  return document.getElementById(id);
}

function ensureVoiceSlots() {
  const wrap = volEl('voiceSlots');
  if (!wrap) return;
  if (wrap.childElementCount === VOICE_COLORS.length) return;
  wrap.innerHTML = '';
  VOICE_COLORS.forEach((color, i) => {
    const slot = document.createElement('span');
    slot.className = 'voice-slot';
    slot.style.background = color;
    slot.title = `Voice ${String.fromCharCode(65 + i)}`;
    wrap.appendChild(slot);
  });
}

function updatePanel() {
  const fill = volEl('levelFill');
  if (fill) fill.style.width = `${Math.round(state.audio.level * 100)}%`;

  const blowLamp = volEl('blowLamp');
  if (blowLamp) blowLamp.classList.toggle('active', state.audio.blow > 0.05);

  const slots = volEl('voiceSlots');
  if (slots) {
    [...slots.children].forEach((el, i) => el.classList.toggle('active', i === activeVoice));
  }

  const micLamp = volEl('micLamp');
  if (micLamp) micLamp.classList.toggle('active', state.audio.enabled);

  const info = volEl('audioInfo');
  if (info) info.textContent = state.audio.info;
}

/* ------------------------------------------------------------------ */
/* lifecycle                                                           */
/* ------------------------------------------------------------------ */

export async function toggleAudio() {
  if (stream) {
    stopAudio();
    return;
  }

  const btn = volEl('micToggle');

  try {
    state.audio.status = 'starting';
    state.audio.info = 'requesting microphone…';
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'MIC…';
    }

    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });

    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') await audioCtx.resume();

    source = audioCtx.createMediaStreamSource(stream);
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = FFT_SIZE;
    analyser.smoothingTimeConstant = 0.35;
    source.connect(analyser);

    timeData = new Float32Array(analyser.fftSize);
    freqData = new Uint8Array(analyser.frequencyBinCount);

    profiles = [];
    candidate = null;
    candidateFrames = 0;
    smoothLevel = 0;
    smoothFeatures = null;
    activeVoice = -1;
    lastAppliedVoice = -2;
    blowFrames = 0;
    blowing = false;

    state.audio.enabled = true;
    state.audio.status = 'on';
    state.audio.voiceIndex = -1;

    ensureVoiceSlots();
    updatePanel();
    timer = setInterval(tick, 33);

    if (btn) {
      btn.disabled = false;
      btn.textContent = 'MIC ON';
      btn.classList.add('on');
    }
  } catch (err) {
    console.warn('picopaint: microphone unavailable', err);
    stopAudio();
    state.audio.status = 'error';
    state.audio.info = 'microphone blocked';
    updatePanel();
  }
}

export function stopAudio() {
  if (timer) clearInterval(timer);
  timer = null;

  if (stream) {
    stream.getTracks().forEach((t) => t.stop());
    stream = null;
  }

  if (source) {
    try {
      source.disconnect();
    } catch (err) {
      /* already disconnected */
    }
    source = null;
  }

  if (audioCtx) {
    audioCtx.close().catch(() => {});
    audioCtx = null;
  }

  analyser = null;
  timeData = null;
  freqData = null;

  state.audio.enabled = false;
  state.audio.status = 'off';
  state.audio.level = 0;
  state.audio.width = 1;
  state.audio.blow = 0;
  state.audio.voiceIndex = -1;
  state.audio.info = 'microphone off';

  const btn = volEl('micToggle');
  if (btn) {
    btn.disabled = false;
    btn.textContent = 'MIC OFF';
    btn.classList.remove('on');
  }

  updatePanel();
}

export function resetVoices() {
  profiles = [];
  candidate = null;
  candidateFrames = 0;
  activeVoice = -1;
  lastAppliedVoice = -2;
  state.audio.voiceIndex = -1;
  state.audio.color = null;
  updatePanel();
}
