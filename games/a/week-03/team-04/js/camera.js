// picopaint — camera input:
//   detects a moving hand (frame differencing on a tiny canvas)
//   maps it onto the canvas and pushes/smears existing ink away.

import { C, state } from './state.js';
import { smearInk, pushHistory, invalidate } from './canvas.js';

const WORK_W = 96;
const WORK_H = 72;
const PREVIEW_W = 192;
const PREVIEW_H = 144;
const MOTION_THRESHOLD = 26;
const MIN_MOTION = 18;

const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

let stream = null;
let video = null;
let work = null;
let wctx = null;
let preview = null;
let pctx = null;
let timer = null;
let prevLuma = null;
let prevHand = null;
let lastSeen = 0;
let lastWipe = 0;

export function isCameraOn() {
  return Boolean(stream);
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function tick() {
  if (!video || video.readyState < 2 || !work) return;

  // mirrored frame at low resolution
  wctx.save();
  wctx.translate(WORK_W, 0);
  wctx.scale(-1, 1);
  wctx.drawImage(video, 0, 0, WORK_W, WORK_H);
  wctx.restore();

  const img = wctx.getImageData(0, 0, WORK_W, WORK_H);
  const data = img.data;
  const luma = new Uint8Array(WORK_W * WORK_H);

  for (let i = 0; i < luma.length; i++) {
    luma[i] = (data[i * 4] * 77 + data[i * 4 + 1] * 150 + data[i * 4 + 2] * 29) >> 8;
  }

  let count = 0;
  let sumX = 0;
  let sumY = 0;
  let minX = WORK_W;
  let minY = WORK_H;
  let maxX = 0;
  let maxY = 0;

  if (prevLuma) {
    for (let y = 1; y < WORK_H - 1; y++) {
      for (let x = 1; x < WORK_W - 1; x++) {
        const i = y * WORK_W + x;
        const diff = Math.abs(luma[i] - prevLuma[i]);
        if (diff > MOTION_THRESHOLD) {
          count++;
          sumX += x;
          sumY += y;
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }
  }
  prevLuma = luma;

  const now = performance.now();
  let hand = null;

  if (count >= MIN_MOTION) {
    const nx = sumX / count / WORK_W;
    const ny = sumY / count / WORK_H;
    const hx = nx * C.WIDTH;
    const hy = ny * C.HEIGHT;
    const radius = clamp(18 + Math.sqrt(count) * 2.4, 20, 74);

    hand = { x: hx, y: hy, r: radius };
    lastSeen = now;

    if (prevHand) {
      const dx = hx - prevHand.x;
      const dy = hy - prevHand.y;
      const speed = Math.hypot(dx, dy);

      if (speed > 2.5) {
        if (!state.camera.wiping) {
          pushHistory();
          state.camera.wiping = true;
        }
        smearInk(hx, hy, dx, dy, radius);
        lastWipe = now;
      }
    }

    prevHand = { x: hx, y: hy };
  } else if (now - lastSeen > 450) {
    prevHand = null;
    if (state.camera.wiping && now - lastWipe > 450) {
      state.camera.wiping = false;
    }
  }

  state.camera.hand = hand && now - lastSeen < 450 ? hand : null;
  invalidate();

  drawPreview(minX, minY, maxX, maxY, count);
}

function drawPreview(minX, minY, maxX, maxY, count) {
  if (!preview) return;

  pctx.drawImage(work, 0, 0, PREVIEW_W, PREVIEW_H);
  const img = pctx.getImageData(0, 0, PREVIEW_W, PREVIEW_H);
  const d = img.data;

  for (let y = 0; y < PREVIEW_H; y++) {
    for (let x = 0; x < PREVIEW_W; x++) {
      const i = (y * PREVIEW_W + x) * 4;
      const lum = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
      const threshold = ((BAYER[y & 3][x & 3] + 0.5) / 16) * 255;
      const v = lum > threshold ? 255 : 0;
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
      d[i + 3] = 255;
    }
  }

  pctx.putImageData(img, 0, 0);

  if (count >= MIN_MOTION) {
    const sx = (minX / WORK_W) * PREVIEW_W;
    const sy = (minY / WORK_H) * PREVIEW_H;
    const sw = ((maxX - minX) / WORK_W) * PREVIEW_W;
    const sh = ((maxY - minY) / WORK_H) * PREVIEW_H;

    pctx.save();
    pctx.lineWidth = 1;
    pctx.strokeStyle = '#ffffff';
    pctx.strokeRect(sx - 0.5, sy - 0.5, sw + 2, sh + 2);
    pctx.strokeStyle = '#000000';
    pctx.setLineDash([3, 2]);
    pctx.strokeRect(sx, sy, sw + 1, sh + 1);
    pctx.restore();
  }
}

function resetPanel() {
  const status = document.getElementById('camStatus');
  if (status) status.textContent = state.camera.status === 'on' ? 'hand tracking' : 'camera off';
}

export async function toggleCamera() {
  if (stream) {
    stopCamera();
    return;
  }

  const btn = document.getElementById('camToggle');

  try {
    state.camera.status = 'starting';
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'CAMERA…';
    }

    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
    });

    video = document.getElementById('camVideo');
    preview = document.getElementById('camPreview');
    if (!video || !preview) throw new Error('camera elements missing');

    video.srcObject = stream;
    await video.play();

    work = document.createElement('canvas');
    work.width = WORK_W;
    work.height = WORK_H;
    wctx = work.getContext('2d', { willReadFrequently: true });
    pctx = preview.getContext('2d');

    prevLuma = null;
    prevHand = null;
    lastSeen = 0;
    lastWipe = 0;

    state.camera.enabled = true;
    state.camera.status = 'on';
    state.camera.wiping = false;

    timer = setInterval(tick, 50);

    if (btn) {
      btn.disabled = false;
      btn.textContent = 'CAMERA ON';
      btn.classList.add('on');
    }
    resetPanel();
  } catch (err) {
    console.warn('picopaint: camera unavailable', err);
    stopCamera();
    state.camera.status = 'error';
    const status = document.getElementById('camStatus');
    if (status) status.textContent = 'camera blocked';
  }
}

export function stopCamera() {
  if (timer) clearInterval(timer);
  timer = null;

  if (stream) {
    stream.getTracks().forEach((t) => t.stop());
    stream = null;
  }

  if (video) {
    video.srcObject = null;
    video = null;
  }

  state.camera.enabled = false;
  state.camera.hand = null;
  state.camera.wiping = false;
  state.camera.status = 'off';

  if (preview && pctx) {
    pctx.fillStyle = '#ffffff';
    pctx.fillRect(0, 0, PREVIEW_W, PREVIEW_H);
  }

  const btn = document.getElementById('camToggle');
  if (btn) {
    btn.disabled = false;
    btn.textContent = 'CAMERA OFF';
    btn.classList.remove('on');
  }
  resetPanel();
  invalidate();
}
