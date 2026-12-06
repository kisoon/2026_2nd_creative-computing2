// picopaint — canvas plumbing, pixel drawing, history, overlay

import { C, state } from './state.js';
import { getPatternData, patternStyle } from './patterns.js';
import { hexToRgb } from './color.js';

export const main = document.getElementById('main');
export const overlay = document.getElementById('overlay');
export const mctx = main.getContext('2d', { willReadFrequently: true });
export const octx = overlay.getContext('2d');

mctx.imageSmoothingEnabled = false;
octx.imageSmoothingEnabled = false;

const HISTORY_LIMIT = 30;
let history = [];
let hIndex = -1;

/* ------------------------------------------------------------------ */
/* history                                                             */
/* ------------------------------------------------------------------ */

function snapshot() {
  return mctx.getImageData(0, 0, C.WIDTH, C.HEIGHT);
}

export function pushHistory() {
  history = history.slice(0, hIndex + 1);
  history.push(snapshot());
  if (history.length > HISTORY_LIMIT) history.shift();
  hIndex = history.length - 1;
}

export function undo() {
  if (hIndex <= 0) return;
  hIndex -= 1;
  mctx.putImageData(history[hIndex], 0, 0);
  state.selection = null;
  state.moving = null;
  state.preview = null;
  invalidate();
}

export function redo() {
  if (hIndex >= history.length - 1) return;
  hIndex += 1;
  mctx.putImageData(history[hIndex], 0, 0);
  state.selection = null;
  state.moving = null;
  state.preview = null;
  invalidate();
}

/* ------------------------------------------------------------------ */
/* setup                                                               */
/* ------------------------------------------------------------------ */

export function initCanvas() {
  mctx.fillStyle = C.BG;
  mctx.fillRect(0, 0, C.WIDTH, C.HEIGHT);
  history = [snapshot()];
  hIndex = 0;
  startLoop();
}

export function invalidate() {
  state.dirty = true;
}

export function clearCanvas() {
  mctx.fillStyle = state.bg;
  mctx.fillRect(0, 0, C.WIDTH, C.HEIGHT);
  state.selection = null;
  state.marquee = null;
  state.moving = null;
  state.preview = null;
  state.drawing = false;
  pushHistory();
  invalidate();
}

/* ------------------------------------------------------------------ */
/* coordinates                                                         */
/* ------------------------------------------------------------------ */

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export function toPoint(ev) {
  const r = main.getBoundingClientRect();
  const x = Math.floor((ev.clientX - r.left) * (C.WIDTH / r.width));
  const y = Math.floor((ev.clientY - r.top) * (C.HEIGHT / r.height));
  return {
    x: clamp(x, 0, C.WIDTH - 1),
    y: clamp(y, 0, C.HEIGHT - 1),
  };
}

/* ------------------------------------------------------------------ */
/* pixel drawing primitives                                            */
/* ------------------------------------------------------------------ */

function stamp(ctx, x, y, size) {
  if (size <= 1) {
    ctx.fillRect(x, y, 1, 1);
    return;
  }
  const o = Math.floor((size - 1) / 2);
  ctx.fillRect(x - o, y - o, size, size);
}

/** Bresenham line drawn with square pixels — no anti-aliasing. */
export function drawLine(ctx, x0, y0, x1, y1, size = 1, color = '#000') {
  ctx.fillStyle = color;

  x0 = Math.round(x0);
  y0 = Math.round(y0);
  x1 = Math.round(x1);
  y1 = Math.round(y1);

  const dx = Math.abs(x1 - x0);
  const sx = x0 < x1 ? 1 : -1;
  const dy = -Math.abs(y1 - y0);
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;

  for (;;) {
    stamp(ctx, x0, y0, size);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x0 += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y0 += sy;
    }
  }
}

export function drawRectOutline(ctx, left, top, right, bottom, size, color) {
  drawLine(ctx, left, top, right, top, size, color);
  drawLine(ctx, right, top, right, bottom, size, color);
  drawLine(ctx, right, bottom, left, bottom, size, color);
  drawLine(ctx, left, bottom, left, top, size, color);
}

export function fillRectPattern(ctx, left, top, width, height, key) {
  ctx.fillStyle = patternStyle(ctx, key, state.fg, state.bg);
  ctx.fillRect(left, top, width, height);
}

export function drawEllipseOutline(ctx, x0, y0, x1, y1, size, color) {
  const left = Math.min(x0, x1);
  const right = Math.max(x0, x1);
  const top = Math.min(y0, y1);
  const bottom = Math.max(y0, y1);
  const cx = (left + right) / 2;
  const cy = (top + bottom) / 2;
  const rx = (right - left) / 2;
  const ry = (bottom - top) / 2;

  ctx.fillStyle = color;

  if (rx < 0.6 || ry < 0.6) {
    drawLine(ctx, left, top, right, bottom, size, color);
    return;
  }

  const plot = (x, y) => stamp(ctx, Math.round(x), Math.round(y), size);

  const rx2 = rx * rx;
  const ry2 = ry * ry;
  let x = 0;
  let y = ry;
  let dx = 2 * ry2 * x;
  let dy = 2 * rx2 * y;
  let d1 = ry2 - rx2 * ry + 0.25 * rx2;

  while (dx < dy) {
    plot(cx + x, cy + y);
    plot(cx - x, cy + y);
    plot(cx + x, cy - y);
    plot(cx - x, cy - y);

    if (d1 < 0) {
      x += 1;
      dx += 2 * ry2;
      d1 += dx + ry2;
    } else {
      x += 1;
      y -= 1;
      dx += 2 * ry2;
      dy -= 2 * rx2;
      d1 += dx - dy + ry2;
    }
  }

  let d2 = ry2 * (x + 0.5) * (x + 0.5) + rx2 * (y - 1) * (y - 1) - rx2 * ry2;

  while (y >= 0) {
    plot(cx + x, cy + y);
    plot(cx - x, cy + y);
    plot(cx + x, cy - y);
    plot(cx - x, cy - y);

    if (d2 > 0) {
      y -= 1;
      dy -= 2 * rx2;
      d2 += rx2 - dy;
    } else {
      y -= 1;
      x += 1;
      dx += 2 * ry2;
      dy -= 2 * rx2;
      d2 += dx - dy + rx2;
    }
  }
}

export function fillEllipsePattern(ctx, x0, y0, x1, y1, key) {
  const left = Math.min(x0, x1);
  const right = Math.max(x0, x1);
  const top = Math.min(y0, y1);
  const bottom = Math.max(y0, y1);
  const cx = (left + right) / 2;
  const cy = (top + bottom) / 2;
  const rx = (right - left) / 2;
  const ry = (bottom - top) / 2;

  if (rx < 0.5 || ry < 0.5) return;

  ctx.fillStyle = patternStyle(ctx, key, state.fg, state.bg);

  for (let y = top; y <= bottom; y++) {
    const dy = (y - cy) / ry;
    if (Math.abs(dy) > 1) continue;
    const dx = rx * Math.sqrt(Math.max(0, 1 - dy * dy));
    const xa = Math.ceil(cx - dx);
    const xb = Math.floor(cx + dx);
    if (xb >= xa) ctx.fillRect(xa, y, xb - xa + 1, 1);
  }
}

/** Draw a whole shape (used by tool commit and overlay preview). */
export function drawShape(ctx, type, x0, y0, x1, y1, opts = {}) {
  const size = opts.size || 1;
  const color = opts.color || state.fg;
  const key = opts.pattern || 'gray50';

  if (type === 'line') {
    drawLine(ctx, x0, y0, x1, y1, size, color);
    return;
  }

  const left = Math.min(x0, x1);
  const right = Math.max(x0, x1);
  const top = Math.min(y0, y1);
  const bottom = Math.max(y0, y1);

  if (type === 'rect') {
    if (opts.fill) {
      fillRectPattern(ctx, left, top, right - left + 1, bottom - top + 1, key);
    }
    drawRectOutline(ctx, left, top, right, bottom, size, color);
    return;
  }

  if (type === 'oval') {
    if (opts.fill) {
      fillEllipsePattern(ctx, left, top, right, bottom, key);
    }
    drawEllipseOutline(ctx, left, top, right, bottom, size, color);
  }
}

/* ------------------------------------------------------------------ */
/* flood fill                                                          */
/* ------------------------------------------------------------------ */

export function floodFill(sx, sy, key) {
  const W = C.WIDTH;
  const H = C.HEIGHT;

  const img = mctx.getImageData(0, 0, W, H);
  const d = img.data;
  const si = (sy * W + sx) * 4;
  const tr = d[si];
  const tg = d[si + 1];
  const tb = d[si + 2];
  const ta = d[si + 3];

  const ink = hexToRgb(state.fg);
  const paper = hexToRgb(state.bg);

  // one-colour patterns that would not change the target area
  if (key === 'white' && tr === paper.r && tg === paper.g && tb === paper.b) return false;
  if (key === 'black' && tr === ink.r && tg === ink.g && tb === ink.b) return false;

  const tile = getPatternData(key);
  const visited = new Uint8Array(W * H);
  const stack = [sx, sy];
  let changed = false;

  const matches = (p) => {
    const i = p * 4;
    return d[i] === tr && d[i + 1] === tg && d[i + 2] === tb && d[i + 3] === ta;
  };

  while (stack.length) {
    const py = stack.pop();
    const px = stack.pop();

    if (visited[py * W + px] || !matches(py * W + px)) continue;

    let left = px;
    while (left > 0 && !visited[py * W + left - 1] && matches(py * W + left - 1)) left -= 1;

    let right = px;
    while (right < W - 1 && !visited[py * W + right + 1] && matches(py * W + right + 1)) right += 1;

    for (let x = left; x <= right; x++) {
      visited[py * W + x] = 1;
      const on = tile[(py & 7) * 8 + (x & 7)];
      const c = on ? ink : paper;
      const i = (py * W + x) * 4;
      if (d[i] !== c.r || d[i + 1] !== c.g || d[i + 2] !== c.b) changed = true;
      d[i] = c.r;
      d[i + 1] = c.g;
      d[i + 2] = c.b;
      d[i + 3] = 255;
    }

    for (const ny of [py - 1, py + 1]) {
      if (ny < 0 || ny >= H) continue;
      let inRun = false;
      for (let x = left; x <= right; x++) {
        const p = ny * W + x;
        const ok = !visited[p] && matches(p);
        if (ok && !inRun) {
          stack.push(x, ny);
          inRun = true;
        } else if (!ok) {
          inRun = false;
        }
      }
    }
  }

  if (changed) {
    mctx.putImageData(img, 0, 0);
    invalidate();
  }
  return changed;
}

/* ------------------------------------------------------------------ */
/* selection clipboard                                                 */
/* ------------------------------------------------------------------ */

export function copySelection() {
  const s = state.selection;
  if (!s || s.w < 1 || s.h < 1) return false;
  state.clipboard = mctx.getImageData(s.x, s.y, s.w, s.h);
  return true;
}

export function pasteClipboard() {
  const clip = state.clipboard;
  if (!clip) return false;

  const maxX = C.WIDTH - clip.width;
  const maxY = C.HEIGHT - clip.height;
  const sx = state.selection ? state.selection.x : 16;
  const sy = state.selection ? state.selection.y : 16;
  const x = clamp(Math.round(sx) + 8, 0, maxX);
  const y = clamp(Math.round(sy) + 8, 0, maxY);

  mctx.putImageData(clip, x, y);
  state.selection = { x, y, w: clip.width, h: clip.height };
  pushHistory();
  invalidate();
  return true;
}

export function deleteSelection() {
  const s = state.selection;
  if (!s) return false;
  mctx.fillStyle = state.bg;
  mctx.fillRect(s.x, s.y, s.w, s.h);
  state.selection = null;
  pushHistory();
  invalidate();
  return true;
}

/** Current stroke width: audio volume takes over while the mic is active. */
export function effectiveWidth() {
  return state.audio.enabled ? state.audio.width : state.lineWidth;
}

/** Spritz pixels in a disc — used by the blow-to-spray sensor input. */
export function sprayAt(cx, cy, color, radius, count) {
  if (radius < 1) return;
  mctx.fillStyle = color;
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = Math.sqrt(Math.random()) * radius;
    const x = Math.round(cx + Math.cos(angle) * dist);
    const y = Math.round(cy + Math.sin(angle) * dist);
    if (x < 0 || y < 0 || x >= C.WIDTH || y >= C.HEIGHT) continue;
    mctx.fillRect(x, y, 1, 1);
  }
}

/**
 * Push existing ink along a motion vector inside a disc (camera hand wipe).
 * Ink is advected forward while the trailing side is refilled with the
 * background colour, so strokes smear and get wiped away.
 */
export function smearInk(cx, cy, dx, dy, radius) {
  const len = Math.hypot(dx, dy);
  if (len < 1.5 || radius < 2) return false;

  const pad = 2;
  const x0 = Math.max(0, Math.floor(cx - radius - pad));
  const y0 = Math.max(0, Math.floor(cy - radius - pad));
  const x1 = Math.min(C.WIDTH - 1, Math.ceil(cx + radius + pad));
  const y1 = Math.min(C.HEIGHT - 1, Math.ceil(cy + radius + pad));
  if (x1 < x0 || y1 < y0) return false;

  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const img = mctx.getImageData(x0, y0, w, h);
  const data = img.data;
  const src = new Uint8ClampedArray(data);

  const paper = hexToRgb(state.bg);
  const ux = dx / len;
  const uy = dy / len;
  const shift = Math.min(14, Math.max(2, Math.round(len * 1.1)));
  const offX = -ux * shift;
  const offY = -uy * shift;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = x0 + x;
      const py = y0 + y;
      const dist = Math.hypot(px - cx, py - cy);
      if (dist > radius) continue;

      const t = dist / radius;
      let sx = Math.round(x + offX * (1 - 0.35 * t));
      let sy = Math.round(y + offY * (1 - 0.35 * t));
      const i = (y * w + x) * 4;

      if (sx < 0 || sy < 0 || sx >= w || sy >= h || (t > 0.75 && Math.random() < (t - 0.75) * 2.6)) {
        data[i] = paper.r;
        data[i + 1] = paper.g;
        data[i + 2] = paper.b;
        data[i + 3] = 255;
        continue;
      }

      const j = (sy * w + sx) * 4;
      data[i] = src[j];
      data[i + 1] = src[j + 1];
      data[i + 2] = src[j + 2];
      data[i + 3] = 255;
    }
  }

  mctx.putImageData(img, x0, y0);
  invalidate();
  return true;
}

/* ------------------------------------------------------------------ */
/* overlay rendering                                                   */
/* ------------------------------------------------------------------ */

function drawAnts(rect, t) {
  if (rect.w < 1 || rect.h < 1) return;

  const x = rect.x + 0.5;
  const y = rect.y + 0.5;
  const w = Math.max(1, rect.w - 1);
  const h = Math.max(1, rect.h - 1);
  const phase = (t / 40) % 8;

  octx.save();
  octx.lineWidth = 1;

  octx.setLineDash([4, 4]);
  octx.lineDashOffset = -phase;
  octx.strokeStyle = '#ffffff';
  octx.strokeRect(x, y, w, h);

  octx.lineDashOffset = 4 - phase;
  octx.strokeStyle = '#000000';
  octx.strokeRect(x, y, w, h);

  octx.restore();
}

function normalizeRect(x0, y0, x1, y1) {
  return {
    x: Math.min(x0, x1),
    y: Math.min(y0, y1),
    w: Math.abs(x1 - x0) + 1,
    h: Math.abs(y1 - y0) + 1,
  };
}

function drawOverlay(t) {
  octx.clearRect(0, 0, C.WIDTH, C.HEIGHT);

  const m = state.moving;
  if (m && m.moved) {
    octx.drawImage(m.canvas, m.x, m.y);
  }

  if (state.preview) {
    const p = state.preview;
    drawShape(octx, p.type, p.x0, p.y0, p.x1, p.y1, {
      size: effectiveWidth(),
      fill: state.fill,
      pattern: state.pattern,
      color: state.fg,
    });
  }

  let rect = null;

  if (m && m.moved) {
    rect = { x: m.x, y: m.y, w: m.canvas.width, h: m.canvas.height };
  } else if (state.selection) {
    rect = state.selection;
  } else if (state.marquee) {
    rect = normalizeRect(
      state.marquee.x0,
      state.marquee.y0,
      state.marquee.x1,
      state.marquee.y1,
    );
  }

  if (rect) drawAnts(rect, t);

  if (state.camera.hand) {
    drawHand(state.camera.hand, t);
  }
}

function drawHand(hand, t) {
  const { x, y, r } = hand;
  const phase = (t / 30) % 6;

  octx.save();
  octx.lineWidth = 1;
  octx.setLineDash([3, 3]);
  octx.lineDashOffset = -phase;
  octx.strokeStyle = '#ffffff';
  octx.beginPath();
  octx.arc(x + 0.5, y + 0.5, r + 1, 0, Math.PI * 2);
  octx.stroke();

  octx.lineDashOffset = 3 - phase;
  octx.strokeStyle = '#000000';
  octx.beginPath();
  octx.arc(x, y, r, 0, Math.PI * 2);
  octx.stroke();

  octx.setLineDash([]);
  octx.beginPath();
  octx.moveTo(x - 4, y);
  octx.lineTo(x + 4, y);
  octx.moveTo(x, y - 4);
  octx.lineTo(x, y + 4);
  octx.stroke();
  octx.restore();
}

function startLoop() {
  const loop = (t) => {
    if (state.dirty || state.selection || state.marquee || state.camera.hand) {
      drawOverlay(t);
      state.dirty = false;
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
