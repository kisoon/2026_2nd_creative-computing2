// PicoPaint - render the palette-indexed buffer into the paper canvas
// and draw transient previews (selection, shapes) on the overlay canvas.

import { W, H, state } from './state.js';
import { PALETTE_RGB } from './palette.js';

let paper = null;
let overlay = null;
let paperCtx = null;
let overlayCtx = null;
let imageData = null;

let dirty = null;
let frame = 0;
let overlayDrawer = null;

export function init(paperCanvas, overlayCanvas) {
  paper = paperCanvas;
  overlay = overlayCanvas;
  paperCtx = paper.getContext('2d', { alpha: false });
  overlayCtx = overlay.getContext('2d');
  imageData = paperCtx.createImageData(W, H);

  // Start fully opaque white.
  const data = imageData.data;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 255;
    data[i + 1] = 255;
    data[i + 2] = 255;
    data[i + 3] = 255;
  }
}

export function setOverlayDrawer(drawer) {
  overlayDrawer = drawer;
}

function convertRegion(x, y, w, h) {
  const data = imageData.data;
  for (let yy = y; yy < y + h; yy++) {
    let index = yy * W + x;
    let p = index * 4;
    for (let xx = 0; xx < w; xx++, index++, p += 4) {
      const color = PALETTE_RGB[state.buffer[index]] ?? PALETTE_RGB[0];
      data[p] = color[0];
      data[p + 1] = color[1];
      data[p + 2] = color[2];
      data[p + 3] = 255;
    }
  }
}

export function requestRender() {
  if (frame) return;
  frame = requestAnimationFrame(flush);
}

function flush() {
  frame = 0;

  if (dirty) {
    convertRegion(dirty.x, dirty.y, dirty.w, dirty.h);
    paperCtx.putImageData(
      imageData,
      0,
      0,
      dirty.x,
      dirty.y,
      dirty.w,
      dirty.h,
    );
    dirty = null;
  }

  overlayCtx.clearRect(0, 0, W, H);
  if (overlayDrawer) overlayDrawer(overlayCtx);
}

export function markDirty(x, y, w, h) {
  if (w <= 0 || h <= 0) return;

  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(W, Math.ceil(x + w));
  const y1 = Math.min(H, Math.ceil(y + h));

  if (x1 <= x0 || y1 <= y0) return;

  if (!dirty) {
    dirty = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  } else {
    const right = Math.max(dirty.x + dirty.w, x1);
    const bottom = Math.max(dirty.y + dirty.h, y1);
    dirty.x = Math.min(dirty.x, x0);
    dirty.y = Math.min(dirty.y, y0);
    dirty.w = right - dirty.x;
    dirty.h = bottom - dirty.y;
  }

  requestRender();
}

export function drawAll() {
  convertRegion(0, 0, W, H);
  paperCtx.putImageData(imageData, 0, 0);
  requestRender();
}
