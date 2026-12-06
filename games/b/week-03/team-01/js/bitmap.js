// PicoPaint - raster operations on the palette-indexed pixel buffer

import { patternValue } from './patterns.js';

export function inBounds(x, y, w, h) {
  return x >= 0 && y >= 0 && x < w && y < h;
}

// Bresenham line, calls plot(x, y) for every pixel.
export function plotLine(x0, y0, x1, y1, plot) {
  let x = x0;
  let y = y0;
  const dx = Math.abs(x1 - x0);
  const sx = x0 < x1 ? 1 : -1;
  const dy = -Math.abs(y1 - y0);
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;

  for (;;) {
    plot(x, y);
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

export function plotRect(x0, y0, x1, y1, plot) {
  const left = Math.min(x0, x1);
  const right = Math.max(x0, x1);
  const top = Math.min(y0, y1);
  const bottom = Math.max(y0, y1);

  plotLine(left, top, right, top, plot);
  plotLine(right, top, right, bottom, plot);
  plotLine(right, bottom, left, bottom, plot);
  plotLine(left, bottom, left, top, plot);
}

// Zingl's Bresenham ellipse inside the bounding rectangle.
export function plotEllipseRect(x0, y0, x1, y1, plot) {
  const left = Math.min(x0, x1);
  const right = Math.max(x0, x1);
  const top = Math.min(y0, y1);
  const bottom = Math.max(y0, y1);

  const a = right - left;
  const b = bottom - top;

  if (a === 0 && b === 0) {
    plot(left, top);
    return;
  }
  if (a === 0 || b === 0) {
    plotLine(left, top, right, bottom, plot);
    return;
  }

  const b1 = b & 1;
  let dx = 4 * (1 - a) * b * b;
  let dy = 4 * (b1 + 1) * a * a;
  let err = dx + dy + b1 * a * a;

  let xL = left;
  let xR = right;
  let yT = top;
  let yB = bottom;

  yT += Math.floor((b + 1) / 2);
  yB = yT - b1;

  const a8 = 8 * a * a;
  const b8 = 8 * b * b;

  do {
    plot(xR, yT);
    plot(xL, yT);
    plot(xL, yB);
    plot(xR, yB);

    const e2 = 2 * err;
    if (e2 <= dy) {
      yT += 1;
      yB -= 1;
      dy += a8;
      err += dy;
    }
    if (e2 >= dx || 2 * err > dy) {
      xL += 1;
      xR -= 1;
      dx += b8;
      err += dx;
    }
  } while (xL <= xR);

  // Finish the flat tips of very wide / tall ellipses.
  while (yT - yB < b) {
    plot(xL - 1, yT);
    plot(xR + 1, yT);
    yT += 1;
    plot(xL - 1, yB);
    plot(xR + 1, yB);
    yB -= 1;
  }
}

// 4-way flood fill. Returns the changed bounding box, or null.
// A separate visited mask is required because the pattern value can equal
// the original pixel value (otherwise this loops forever).
export function floodFill(buffer, w, h, sx, sy, pattern, ink = 1) {
  if (sx < 0 || sy < 0 || sx >= w || sy >= h) return null;

  const target = buffer[sy * w + sx];
  const visited = new Uint8Array(w * h);
  const stack = [sx, sy];

  let minX = sx;
  let minY = sy;
  let maxX = sx;
  let maxY = sy;

  while (stack.length) {
    const y = stack.pop();
    const x = stack.pop();

    if (x < 0 || y < 0 || x >= w || y >= h) continue;

    const index = y * w + x;
    if (visited[index] || buffer[index] !== target) continue;

    visited[index] = 1;
    buffer[index] = patternValue(pattern, x, y) ? ink : 0;

    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;

    stack.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1);
  }

  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

export function stampSquare(buffer, w, h, cx, cy, size, value) {
  const half = Math.floor(size / 2);
  const startX = Math.max(0, cx - half);
  const startY = Math.max(0, cy - half);
  const endX = Math.min(w - 1, cx - half + size - 1);
  const endY = Math.min(h - 1, cy - half + size - 1);

  for (let y = startY; y <= endY; y++) {
    const row = y * w;
    for (let x = startX; x <= endX; x++) {
      buffer[row + x] = value;
    }
  }
}

export function copyRegion(buffer, w, h, x, y, rw, rh) {
  const out = new Uint8Array(rw * rh);

  for (let row = 0; row < rh; row++) {
    const sy = y + row;
    if (sy < 0 || sy >= h) continue;
    for (let col = 0; col < rw; col++) {
      const sx = x + col;
      if (sx < 0 || sx >= w) continue;
      out[row * rw + col] = buffer[sy * w + sx];
    }
  }

  return out;
}

export function clearRegion(buffer, w, h, x, y, rw, rh) {
  const startX = Math.max(0, x);
  const startY = Math.max(0, y);
  const endX = Math.min(w, x + rw);
  const endY = Math.min(h, y + rh);

  for (let yy = startY; yy < endY; yy++) {
    const row = yy * w;
    for (let xx = startX; xx < endX; xx++) {
      buffer[row + xx] = 0;
    }
  }
}

export function stampRegion(buffer, w, h, pixels, rw, rh, dx, dy) {
  for (let row = 0; row < rh; row++) {
    const ty = dy + row;
    if (ty < 0 || ty >= h) continue;
    for (let col = 0; col < rw; col++) {
      const tx = dx + col;
      if (tx < 0 || tx >= w) continue;
      buffer[ty * w + tx] = pixels[row * rw + col];
    }
  }
}
