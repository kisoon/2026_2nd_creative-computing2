// PicoPaint - tools and their pointer state machines

import { W, H, state } from './state.js';
import { getPattern } from './patterns.js';
import { colorAt, colorHex } from './palette.js';
import * as bitmap from './bitmap.js';
import * as history from './history.js';
import * as renderer from './renderer.js';

export const TOOLS = [
  { id: 'select', name: '선택', key: 'v' },
  { id: 'hand', name: '손', key: 'h' },
  { id: 'bucket', name: '페인트', key: 'g' },
  { id: 'pen', name: '펜', key: 'p' },
  { id: 'eraser', name: '지우개', key: 'e' },
  { id: 'spray', name: '스프레이', key: 's' },
  { id: 'line', name: '선', key: 'l' },
  { id: 'rect', name: '사각형', key: 'r' },
  { id: 'ellipse', name: '타원', key: 'o' },
  { id: 'text', name: '타자', key: 't' },
];

const SHAPES = new Set(['line', 'rect', 'ellipse']);

const CURSORS = {
  select: 'crosshair',
  hand: 'grab',
  bucket: 'pointer',
  pen: 'crosshair',
  eraser: 'crosshair',
  spray: 'crosshair',
  line: 'crosshair',
  rect: 'crosshair',
  ellipse: 'crosshair',
  text: 'text',
};

let drag = null;
let previewPixels = null;
let sprayTimer = 0;

function stopSpray() {
  if (sprayTimer) {
    window.clearInterval(sprayTimer);
    sprayTimer = 0;
  }
}

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function clampPoint(point) {
  return {
    x: clamp(Math.floor(point.x), 0, W - 1),
    y: clamp(Math.floor(point.y), 0, H - 1),
  };
}

function inside(rect, point) {
  return (
    point.x >= rect.x &&
    point.y >= rect.y &&
    point.x < rect.x + rect.w &&
    point.y < rect.y + rect.h
  );
}

export function getCursor() {
  if (drag && drag.kind === 'hand') return 'grabbing';
  return CURSORS[state.tool] ?? 'crosshair';
}

export function isDragging() {
  return drag !== null;
}

export function setTool(id) {
  if (drag) cancelActive();
  if (TOOLS.some((tool) => tool.id === id)) {
    state.tool = id;
  }
}

export function clearSelection() {
  if (drag && drag.kind === 'move') cancelActive();
  state.selection = null;
  renderer.requestRender();
}

export function reset() {
  stopSpray();
  drag = null;
  previewPixels = null;
  state.selection = null;
}

// ---------------------------------------------------------------------------
// Pointer entry points
// ---------------------------------------------------------------------------

export function pointerDown(point, event, viewport) {
  const pt = clampPoint(point);
  const tool = state.tool;

  if (tool === 'hand') {
    drag = {
      kind: 'hand',
      clientX: event.clientX,
      clientY: event.clientY,
      scrollLeft: viewport.scrollLeft,
      scrollTop: viewport.scrollTop,
      viewport,
    };
    return;
  }

  if (tool === 'select') {
    if (state.selection && inside(state.selection, pt)) {
      const original = { ...state.selection };
      history.begin();

      const pixels = bitmap.copyRegion(
        state.buffer,
        W,
        H,
        original.x,
        original.y,
        original.w,
        original.h,
      );
      bitmap.clearRegion(
        state.buffer,
        W,
        H,
        original.x,
        original.y,
        original.w,
        original.h,
      );
      renderer.markDirty(original.x, original.y, original.w, original.h);

      drag = {
        kind: 'move',
        start: pt,
        original,
        floating: { ...original, pixels },
      };
      state.selection = null;
      renderer.requestRender();
    } else {
      state.selection = null;
      drag = {
        kind: 'marquee',
        start: pt,
        current: pt,
        shift: Boolean(event.shiftKey),
      };
      renderer.requestRender();
    }
    return;
  }

  if (tool === 'bucket') {
    history.begin();
    const rect = bitmap.floodFill(
      state.buffer,
      W,
      H,
      pt.x,
      pt.y,
      getPattern(state.patternId),
      state.ink,
    );
    const changed = history.commit();
    if (changed && rect) {
      renderer.markDirty(rect.x, rect.y, rect.w, rect.h);
    }
    return;
  }

  if (tool === 'pen' || tool === 'eraser') {
    history.begin();
    drag = { kind: 'brush', tool, last: pt };
    paintSegment(pt, pt, tool);
    return;
  }

  if (tool === 'spray') {
    history.begin();
    drag = { kind: 'spray', last: pt };
    sprayAt(pt);
    sprayTimer = window.setInterval(() => {
      if (!drag || drag.kind !== 'spray') {
        stopSpray();
        return;
      }
      sprayAt(drag.last);
    }, 45);
    return;
  }

  if (SHAPES.has(tool)) {
    history.begin();
    drag = {
      kind: 'shape',
      tool,
      start: pt,
      current: pt,
      shift: Boolean(event.shiftKey),
    };
    updateShapePreview();
  }
}

export function pointerMove(point, event) {
  if (!drag) return;

  const pt = clampPoint(point);

  switch (drag.kind) {
    case 'hand': {
      const dx = event.clientX - drag.clientX;
      const dy = event.clientY - drag.clientY;
      drag.viewport.scrollLeft = drag.scrollLeft - dx;
      drag.viewport.scrollTop = drag.scrollTop - dy;
      break;
    }

    case 'brush': {
      paintSegment(drag.last, pt, drag.tool);
      drag.last = pt;
      break;
    }

    case 'spray': {
      drag.last = pt;
      sprayAt(pt);
      break;
    }

    case 'shape': {
      drag.current = pt;
      drag.shift = Boolean(event.shiftKey);
      updateShapePreview();
      break;
    }

    case 'marquee': {
      drag.current = pt;
      drag.shift = Boolean(event.shiftKey);
      renderer.requestRender();
      break;
    }

    case 'move': {
      const floating = drag.floating;
      const x = drag.original.x + (pt.x - drag.start.x);
      const y = drag.original.y + (pt.y - drag.start.y);
      floating.x = clamp(x, 0, W - floating.w);
      floating.y = clamp(y, 0, H - floating.h);
      renderer.requestRender();
      break;
    }

    default:
      break;
  }
}

export function pointerUp(point, event) {
  if (!drag) return;

  const pt = clampPoint(point);

  switch (drag.kind) {
    case 'hand':
      drag = null;
      break;

    case 'brush':
      history.commit();
      drag = null;
      renderer.requestRender();
      break;

    case 'spray':
      stopSpray();
      history.commit();
      drag = null;
      renderer.requestRender();
      break;

    case 'shape': {
      const result = buildShape(
        drag.tool,
        drag.start,
        pt,
        Boolean(event.shiftKey),
      );
      commitShape(result.pixels);
      history.commit();
      drag = null;
      previewPixels = null;
      renderer.requestRender();
      break;
    }

    case 'marquee': {
      const rect = marqueeRect(drag.start, pt, Boolean(event.shiftKey));
      state.selection = rect.w >= 2 && rect.h >= 2 ? rect : null;
      drag = null;
      renderer.requestRender();
      break;
    }

    case 'move': {
      const floating = drag.floating;
      bitmap.stampRegion(
        state.buffer,
        W,
        H,
        floating.pixels,
        floating.w,
        floating.h,
        floating.x,
        floating.y,
      );
      renderer.markDirty(floating.x, floating.y, floating.w, floating.h);
      state.selection = {
        x: floating.x,
        y: floating.y,
        w: floating.w,
        h: floating.h,
      };
      history.commit();
      drag = null;
      renderer.requestRender();
      break;
    }

    default:
      drag = null;
  }
}

export function cancelActive() {
  if (!drag) return;

  stopSpray();
  if (drag.kind === 'move') {
    state.selection = drag.original;
  }

  history.cancel();
  drag = null;
  previewPixels = null;
  renderer.drawAll();
  renderer.requestRender();
}

// ---------------------------------------------------------------------------
// Drawing helpers
// ---------------------------------------------------------------------------

function paintSegment(a, b, tool) {
  const eraser = tool === 'eraser';
  const size = eraser ? 8 : state.brushSize;
  const value = eraser ? 0 : state.ink;

  bitmap.plotLine(a.x, a.y, b.x, b.y, (x, y) => {
    bitmap.stampSquare(state.buffer, W, H, x, y, size, value);
  });

  const pad = Math.ceil(size / 2) + 1;
  renderer.markDirty(
    Math.min(a.x, b.x) - pad,
    Math.min(a.y, b.y) - pad,
    Math.abs(a.x - b.x) + 1 + pad * 2,
    Math.abs(a.y - b.y) + 1 + pad * 2,
  );
}

function sprayAt(point) {
  const size = state.brushSize;
  const radius = 5 + size * 2;
  const count = 4 + size * 2;

  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const distance = Math.sqrt(Math.random()) * radius;
    const x = Math.round(point.x + Math.cos(angle) * distance);
    const y = Math.round(point.y + Math.sin(angle) * distance);

    if (bitmap.inBounds(x, y, W, H)) {
      state.buffer[y * W + x] = state.ink;
    }
  }

  renderer.markDirty(
    point.x - radius - 1,
    point.y - radius - 1,
    radius * 2 + 3,
    radius * 2 + 3,
  );
}

function constrainEnd(tool, start, end, shift) {
  let x = end.x;
  let y = end.y;

  if (shift) {
    if (tool === 'line') {
      const dx = x - start.x;
      const dy = y - start.y;
      if (dx !== 0 || dy !== 0) {
        const length = Math.hypot(dx, dy);
        const angle = Math.atan2(dy, dx);
        const step = Math.PI / 4;
        const snapped = Math.round(angle / step) * step;
        x = Math.round(start.x + Math.cos(snapped) * length);
        y = Math.round(start.y + Math.sin(snapped) * length);
      }
    } else {
      const dx = x - start.x;
      const dy = y - start.y;
      const size = Math.max(Math.abs(dx), Math.abs(dy));
      x = start.x + (dx < 0 ? -size : size);
      y = start.y + (dy < 0 ? -size : size);
    }
  }

  return clampPoint({ x, y });
}

function buildShape(tool, start, end, shift) {
  const target = constrainEnd(tool, start, end, shift);
  const pixels = [];

  const plot = (x, y) => {
    if (bitmap.inBounds(x, y, W, H)) pixels.push([x, y]);
  };

  if (tool === 'line') {
    bitmap.plotLine(start.x, start.y, target.x, target.y, plot);
  } else if (tool === 'rect') {
    bitmap.plotRect(start.x, start.y, target.x, target.y, plot);
  } else if (tool === 'ellipse') {
    bitmap.plotEllipseRect(start.x, start.y, target.x, target.y, plot);
  }

  return { pixels, end: target };
}

function updateShapePreview() {
  previewPixels = buildShape(
    drag.tool,
    drag.start,
    drag.current,
    drag.shift,
  ).pixels;
  renderer.requestRender();
}

function commitShape(pixels) {
  if (!pixels.length) return;

  const size = state.brushSize;
  const value = state.ink;
  let minX = W;
  let minY = H;
  let maxX = 0;
  let maxY = 0;

  for (const [x, y] of pixels) {
    bitmap.stampSquare(state.buffer, W, H, x, y, size, value);
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }

  const pad = Math.ceil(size / 2) + 1;
  renderer.markDirty(
    minX - pad,
    minY - pad,
    maxX - minX + 1 + pad * 2,
    maxY - minY + 1 + pad * 2,
  );
}

function marqueeRect(start, current, shift) {
  let dx = current.x - start.x;
  let dy = current.y - start.y;

  if (shift) {
    const size = Math.max(Math.abs(dx), Math.abs(dy));
    dx = dx < 0 ? -size : size;
    dy = dy < 0 ? -size : size;
  }

  const end = clampPoint({ x: start.x + dx, y: start.y + dy });
  const x = Math.min(start.x, end.x);
  const y = Math.min(start.y, end.y);

  return {
    x,
    y,
    w: Math.abs(end.x - start.x) + 1,
    h: Math.abs(end.y - start.y) + 1,
  };
}

export function deleteSelection() {
  if (!state.selection) return false;

  const rect = state.selection;
  history.begin();
  bitmap.clearRegion(state.buffer, W, H, rect.x, rect.y, rect.w, rect.h);
  const changed = history.commit();
  renderer.markDirty(rect.x, rect.y, rect.w, rect.h);
  renderer.requestRender();
  return changed;
}

export function insertText(point, text, size = 24) {
  const content = String(text ?? '').replace(/\r/g, '');
  if (!content.trim()) return false;

  const fontSize = Number(size) || 24;
  const offscreen = document.createElement('canvas');
  offscreen.width = W;
  offscreen.height = H;

  const ctx = offscreen.getContext('2d');
  ctx.font = `${fontSize}px "Courier New", "Apple SD Gothic Neo", monospace`;
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#000';

  const lines = content.split('\n');
  const lineHeight = Math.round(fontSize * 1.3);
  const widths = lines.map((line) => ctx.measureText(line).width);
  const width = Math.min(W, Math.ceil(Math.max(...widths)) + 2);
  const height = Math.min(H, lineHeight * lines.length + 4);

  if (width < 1 || height < 1) return false;

  lines.forEach((line, index) => {
    ctx.fillText(line, 0, index * lineHeight);
  });

  const data = ctx.getImageData(0, 0, width, height).data;
  history.begin();
  let painted = 0;

  for (let y = 0; y < height; y++) {
    const ty = point.y + y;
    if (ty < 0 || ty >= H) continue;

    for (let x = 0; x < width; x++) {
      const tx = point.x + x;
      if (tx < 0 || tx >= W) continue;

      if (data[(y * width + x) * 4 + 3] > 110) {
        state.buffer[ty * W + tx] = state.ink;
        painted++;
      }
    }
  }

  const changed = history.commit();
  if (changed) {
    renderer.markDirty(point.x, point.y, width, height);
  }
  renderer.requestRender();
  return changed || painted > 0;
}

// ---------------------------------------------------------------------------
// Overlay
// ---------------------------------------------------------------------------

function drawDashedRect(ctx, rect) {
  ctx.save();
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 3]);
  ctx.strokeRect(rect.x - 0.5, rect.y - 0.5, rect.w, rect.h);
  ctx.restore();
}

export function drawOverlay(ctx) {
  ctx.save();
  ctx.imageSmoothingEnabled = false;

  if (drag && drag.kind === 'marquee') {
    drawDashedRect(ctx, marqueeRect(drag.start, drag.current, drag.shift));
  } else if (state.selection) {
    drawDashedRect(ctx, state.selection);
  }

  if (previewPixels) {
    const size = state.brushSize;
    const half = Math.floor(size / 2);
    ctx.fillStyle = colorHex(state.ink);
    for (const [x, y] of previewPixels) {
      ctx.fillRect(x - half, y - half, size, size);
    }
  }

  if (drag && drag.kind === 'move') {
    const floating = drag.floating;

    // Opaque move preview: white background then the lifted pixels.
    ctx.fillStyle = '#fff';
    ctx.fillRect(floating.x, floating.y, floating.w, floating.h);

    for (let row = 0; row < floating.h; row++) {
      for (let col = 0; col < floating.w; col++) {
        const value = floating.pixels[row * floating.w + col];
        if (value) {
          ctx.fillStyle = colorAt(value).hex;
          ctx.fillRect(floating.x + col, floating.y + row, 1, 1);
        }
      }
    }

    drawDashedRect(ctx, {
      x: floating.x,
      y: floating.y,
      w: floating.w,
      h: floating.h,
    });
  }

  ctx.restore();
}
