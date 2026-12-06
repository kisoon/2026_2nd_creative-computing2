// PicoPaint — aliased (1-bit) rasterizers and flood fill.
// No ctx.arc / ctx.ellipse / stroke on curves: every art pixel stays black or white.

import { W, H } from './state.js';
import { patternBlack } from './patterns.js';

export function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function bresenham(x0, y0, x1, y1, cb) {
  let x = x0;
  let y = y0;
  const dx = Math.abs(x1 - x0);
  const sx = x0 < x1 ? 1 : -1;
  const dy = -Math.abs(y1 - y0);
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;

  for (;;) {
    cb(x, y);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}

export function dot(ctx, x, y, color = '#000') {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, 1, 1);
}

export function drawLine(ctx, x0, y0, x1, y1, color = '#000') {
  ctx.fillStyle = color;
  bresenham(x0, y0, x1, y1, (x, y) => {
    ctx.fillRect(x, y, 1, 1);
  });
}

export function drawThickLine(ctx, x0, y0, x1, y1, size, color = '#000') {
  const half = size >> 1;
  ctx.fillStyle = color;
  bresenham(x0, y0, x1, y1, (x, y) => {
    ctx.fillRect(x - half, y - half, size, size);
  });
}

/* ── flood fill ──────────────────────────────────────────── */

export function floodFill(ctx, sx, sy, patternId, beforeChange) {
  sx = clamp(Math.round(sx), 0, W - 1);
  sy = clamp(Math.round(sy), 0, H - 1);

  const img = ctx.getImageData(0, 0, W, H);
  const data = img.data;
  const start = sy * W + sx;
  const s4 = start * 4;

  const tr = data[s4];
  const tg = data[s4 + 1];
  const tb = data[s4 + 2];
  const ta = data[s4 + 3];

  const visited = new Uint8Array(W * H);
  const stack = [start];
  const region = [];
  visited[start] = 1;

  const matches = (i) => {
    const j = i * 4;
    return (
      data[j] === tr &&
      data[j + 1] === tg &&
      data[j + 2] === tb &&
      data[j + 3] === ta
    );
  };

  while (stack.length > 0) {
    const i = stack.pop();
    region.push(i);
    const x = i % W;
    const y = (i - x) / W;

    if (x > 0) {
      const n = i - 1;
      if (!visited[n] && matches(n)) {
        visited[n] = 1;
        stack.push(n);
      }
    }
    if (x < W - 1) {
      const n = i + 1;
      if (!visited[n] && matches(n)) {
        visited[n] = 1;
        stack.push(n);
      }
    }
    if (y > 0) {
      const n = i - W;
      if (!visited[n] && matches(n)) {
        visited[n] = 1;
        stack.push(n);
      }
    }
    if (y < H - 1) {
      const n = i + W;
      if (!visited[n] && matches(n)) {
        visited[n] = 1;
        stack.push(n);
      }
    }
  }

  // Only register an undo step when the fill actually changes something.
  let changed = false;
  for (const i of region) {
    const x = i % W;
    const y = (i - x) / W;
    const v = patternBlack(patternId, x, y) ? 0 : 255;
    if (data[i * 4] !== v) {
      changed = true;
      break;
    }
  }
  if (!changed) return false;

  beforeChange();

  for (const i of region) {
    const x = i % W;
    const y = (i - x) / W;
    const v = patternBlack(patternId, x, y) ? 0 : 255;
    const j = i * 4;
    data[j] = v;
    data[j + 1] = v;
    data[j + 2] = v;
    data[j + 3] = 255;
  }

  ctx.putImageData(img, 0, 0);
  return true;
}

/* ── shapes ──────────────────────────────────────────────── */

function shapeMask(kind, x0, y0, x1, y1) {
  const x = Math.min(x0, x1);
  const y = Math.min(y0, y1);
  const w = Math.abs(x1 - x0) + 1;
  const h = Math.abs(y1 - y0) + 1;
  const mask = new Uint8Array(w * h);

  if (kind === 'oval' || kind === 'ellipse') {
    const cx = x + w / 2;
    const cy = y + h / 2;
    const rx = w / 2;
    const ry = h / 2;
    for (let ly = 0; ly < h; ly += 1) {
      const ny = (y + ly + 0.5 - cy) / ry;
      for (let lx = 0; lx < w; lx += 1) {
        const nx = (x + lx + 0.5 - cx) / rx;
        if (nx * nx + ny * ny <= 1) mask[ly * w + lx] = 1;
      }
    }
  } else if (kind === 'roundrect') {
    const r = Math.min(4, Math.floor(w / 2), Math.floor(h / 2));
    for (let ly = 0; ly < h; ly += 1) {
      const py = y + ly + 0.5;
      for (let lx = 0; lx < w; lx += 1) {
        const px = x + lx + 0.5;
        const cx = px < x + r ? x + r : px > x + w - r ? x + w - r : px;
        const cy = py < y + r ? y + r : py > y + h - r ? y + h - r : py;
        const dx = px - cx;
        const dy = py - cy;
        if (dx * dx + dy * dy <= r * r) mask[ly * w + lx] = 1;
      }
    }
  } else {
    // rect (and fallback)
    mask.fill(1);
  }

  return { x, y, w, h, mask };
}

function isBoundary(mask, w, h, lx, ly) {
  if (!mask[ly * w + lx]) return false;
  const at = (px, py) =>
    px >= 0 && py >= 0 && px < w && py < h ? mask[py * w + px] : 0;
  return (
    !at(lx - 1, ly) ||
    !at(lx + 1, ly) ||
    !at(lx, ly - 1) ||
    !at(lx, ly + 1)
  );
}

let shapeCanvas = null;

function shapeCtx(w, h) {
  if (!shapeCanvas) shapeCanvas = document.createElement('canvas');
  if (shapeCanvas.width !== w || shapeCanvas.height !== h) {
    shapeCanvas.width = w;
    shapeCanvas.height = h;
  }
  const ctx = shapeCanvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  return ctx;
}

// Draws on any 2D context. Filled shapes use the active pattern; otherwise a 1px outline.
export function drawShape(ctx, kind, x0, y0, x1, y1, fill, patternId) {
  if (kind === 'line') {
    drawLine(ctx, x0, y0, x1, y1, '#000');
    return;
  }

  const m = shapeMask(kind, x0, y0, x1, y1);
  const tctx = shapeCtx(m.w, m.h);
  const img = tctx.createImageData(m.w, m.h);
  const data = img.data;

  for (let ly = 0; ly < m.h; ly += 1) {
    for (let lx = 0; lx < m.w; lx += 1) {
      const solid = m.mask[ly * m.w + lx] === 1;
      if (!solid) continue;
      if (!fill && !isBoundary(m.mask, m.w, m.h, lx, ly)) continue;

      const black = fill
        ? patternBlack(patternId, m.x + lx, m.y + ly)
        : true;
      const v = black ? 0 : 255;
      const i = (ly * m.w + lx) * 4;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
  }

  tctx.putImageData(img, 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(shapeCanvas, m.x, m.y);
  ctx.restore();
}
