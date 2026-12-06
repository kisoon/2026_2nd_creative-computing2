/* ============================================================
   Picopaint ♡ — vanilla JS drawing app
   ------------------------------------------------------------
   1. Constants / patterns / colors
   2. State
   3. DOM
   4. Pattern tiles
   5. Drawing primitives
   6. Selection helpers
   7. Marching-ants overlay
   8. UI rendering
   9. Events
  10. Init
   ============================================================ */

'use strict';

/* ---------------------------------------------------------- *
 * 1. Constants
 * ---------------------------------------------------------- */

const BOARD_W = 640;
const BOARD_H = 480;
const UNDO_LIMIT = 20;

/* Brush diameters per size slot, and matching eraser diameters. */
const SIZES = [
  { px: 1,  eraser: 10, dot: 3 },
  { px: 2,  eraser: 14, dot: 5 },
  { px: 4,  eraser: 20, dot: 8 },
  { px: 7,  eraser: 28, dot: 11 },
  { px: 11, eraser: 38, dot: 14 },
];
const STAMP_SIZES = [14, 18, 24, 32, 42];
const DEFAULT_SIZE = 2;

/* --- Geometric 8×8 patterns --------------------------------- */

const GEOMETRIC_DEFS = [
  ['solid',      'Solid Black',  () => true],
  ['white',      'Solid White',  () => false],
  ['gray25',     '25% Gray',     (x, y) => x % 2 === 0 && y % 2 === 0],
  ['checker',    '50% Checker',  (x, y) => (x + y) % 2 === 0],
  ['gray75',     '75% Gray',     (x, y) => !(x % 2 === 1 && y % 2 === 1)],
  ['horizontal', 'Horizontal',   (x, y) => y % 2 === 0],
  ['vertical',   'Vertical',     (x, y) => x % 2 === 0],
  ['diag-down',  'Diagonal \\',  (x, y) => (x - y + 8) % 4 === 0],
  ['diag-up',    'Diagonal /',   (x, y) => (x + y) % 4 === 0],
  ['crosshatch', 'Crosshatch',   (x, y) => x % 4 === 0 || y % 4 === 0],
];

function geometricRows(fn) {
  const rows = [];
  for (let y = 0; y < 8; y++) {
    let row = '';
    for (let x = 0; x < 8; x++) row += fn(x, y) ? '1' : '0';
    rows.push(row);
  }
  return rows;
}

/* --- Sticker motifs, rasterised to 16×16 1-bit tiles -------- */

function roundRectPath(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function starPath(g, cx, cy, outer, inner, points) {
  g.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
}

/* A twinkly 4-point sparkle with concave sides. */
function sparklePath(g, cx, cy, r) {
  g.beginPath();
  g.moveTo(cx, cy - r);
  g.quadraticCurveTo(cx + r * 0.16, cy - r * 0.16, cx + r, cy);
  g.quadraticCurveTo(cx + r * 0.16, cy + r * 0.16, cx, cy + r);
  g.quadraticCurveTo(cx - r * 0.16, cy + r * 0.16, cx - r, cy);
  g.quadraticCurveTo(cx - r * 0.16, cy - r * 0.16, cx, cy - r);
  g.closePath();
}

const MOTIF_DEFS = [
  {
    id: 'heart',
    name: 'Sparkly Heart',
    draw(g) {
      g.beginPath();
      g.moveTo(8, 14.2);
      g.bezierCurveTo(1.6, 9.7, 0.9, 5.9, 3.0, 3.8);
      g.bezierCurveTo(5.1, 1.7, 7.2, 2.9, 8, 5);
      g.bezierCurveTo(8.8, 2.9, 10.9, 1.7, 13.0, 3.8);
      g.bezierCurveTo(15.1, 5.9, 14.4, 9.7, 8, 14.2);
      g.fill();
    },
  },
  {
    id: 'star',
    name: 'Star',
    draw(g) {
      starPath(g, 8, 8.4, 7.1, 3.1, 5);
      g.fill();
    },
  },
  {
    id: 'sparkle',
    name: 'Twinkle',
    draw(g) {
      sparklePath(g, 6.8, 9.2, 6.1);
      g.fill();
      sparklePath(g, 13.0, 3.4, 2.7);
      g.fill();
      g.fillRect(2.4, 2.2, 1.4, 1.4);
    },
  },
  {
    id: 'camera',
    name: 'Camera',
    draw(g) {
      roundRectPath(g, 1.3, 4.7, 13.4, 9.1, 2.2);
      g.fill();
      g.fillRect(3.4, 2.5, 3.4, 2.6);
      g.fillStyle = '#ffffff';
      g.fillRect(11.2, 6.1, 1.9, 1.5);
      g.beginPath();
      g.arc(8.4, 9.3, 3.25, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#000000';
      g.beginPath();
      g.arc(8.4, 9.3, 2.05, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(9.1, 8.6, 0.6, 0, Math.PI * 2);
      g.fill();
    },
  },
  {
    id: 'cherry',
    name: 'Cherry',
    draw(g) {
      g.lineWidth = 1.15;
      g.strokeStyle = '#000000';
      g.beginPath();
      g.moveTo(5.4, 9.7);
      g.quadraticCurveTo(6.0, 5.0, 9.4, 2.5);
      g.stroke();
      g.beginPath();
      g.moveTo(10.9, 10.4);
      g.quadraticCurveTo(10.7, 6.2, 9.4, 2.5);
      g.stroke();
      g.beginPath();
      g.arc(5.0, 11.5, 2.7, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.arc(11.0, 12.1, 2.7, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.ellipse(11.5, 3.0, 2.0, 0.9, -0.55, 0, Math.PI * 2);
      g.fill();
    },
  },
  {
    id: 'ribbon',
    name: 'Ribbon',
    draw(g) {
      g.beginPath();
      g.moveTo(7.6, 7.3);
      g.lineTo(1.5, 3.6);
      g.lineTo(1.5, 11.8);
      g.closePath();
      g.fill();
      g.beginPath();
      g.moveTo(8.4, 7.3);
      g.lineTo(14.5, 3.6);
      g.lineTo(14.5, 11.8);
      g.closePath();
      g.fill();
      g.beginPath();
      g.moveTo(7.2, 9.2);
      g.lineTo(4.4, 14.2);
      g.lineTo(7.3, 13.1);
      g.closePath();
      g.fill();
      g.beginPath();
      g.moveTo(8.8, 9.2);
      g.lineTo(11.6, 14.2);
      g.lineTo(8.7, 13.1);
      g.closePath();
      g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(8, 7.9, 1.6, 0, Math.PI * 2);
      g.fill();
    },
  },
  {
    id: 'clover',
    name: 'Clover',
    draw(g) {
      [[8, 5], [5, 8], [11, 8], [8, 10.6]].forEach(([cx, cy]) => {
        g.beginPath();
        g.arc(cx, cy, 2.9, 0, Math.PI * 2);
        g.fill();
      });
      g.lineWidth = 1.15;
      g.strokeStyle = '#000000';
      g.beginPath();
      g.moveTo(8, 12);
      g.quadraticCurveTo(8.2, 13.9, 6.6, 15);
      g.stroke();
    },
  },
  {
    id: 'sakura',
    name: 'Sakura',
    draw(g) {
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
        g.beginPath();
        g.arc(8 + Math.cos(a) * 3.5, 8 + Math.sin(a) * 3.5, 3.0, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(8, 8, 1.7, 0, Math.PI * 2);
      g.fill();
    },
  },
  {
    id: 'note',
    name: 'Music Note',
    draw(g) {
      g.beginPath();
      g.ellipse(5.2, 12.2, 2.8, 2.1, -0.35, 0, Math.PI * 2);
      g.fill();
      g.fillRect(7.2, 3.0, 1.3, 9.3);
      g.beginPath();
      g.moveTo(8.5, 3.1);
      g.quadraticCurveTo(12.6, 4.0, 12.9, 8.3);
      g.quadraticCurveTo(11.7, 5.9, 8.5, 5.7);
      g.closePath();
      g.fill();
    },
  },
  {
    id: 'crown',
    name: 'Crown',
    draw(g) {
      g.beginPath();
      g.moveTo(1.8, 11.6);
      g.lineTo(2.7, 4.5);
      g.lineTo(6.0, 7.5);
      g.lineTo(8.0, 3.1);
      g.lineTo(10.0, 7.5);
      g.lineTo(13.3, 4.5);
      g.lineTo(14.2, 11.6);
      g.closePath();
      g.fill();
      g.fillRect(3.0, 12.4, 10.0, 1.9);
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(8, 8.6, 1.0, 0, Math.PI * 2);
      g.fill();
    },
  },
];

function rasterizeMotif(drawFn) {
  const size = 16;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;

  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, size, size);
  g.fillStyle = '#000000';
  g.strokeStyle = '#000000';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  drawFn(g);

  const data = g.getImageData(0, 0, size, size).data;
  const rows = [];
  for (let y = 0; y < size; y++) {
    let row = '';
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const luminance = (data[i] + data[i + 1] + data[i + 2]) / 3;
      row += luminance < 128 ? '1' : '0';
    }
    rows.push(row);
  }
  return rows;
}

const PATTERNS = [
  ...GEOMETRIC_DEFS.map(([id, name, fn]) => ({
    id, name, tile: 8, rows: geometricRows(fn),
  })),
  ...MOTIF_DEFS.map((motif) => ({
    id: motif.id, name: motif.name, tile: 16, rows: rasterizeMotif(motif.draw),
  })),
];

const PATTERN_BY_ID = new Map(PATTERNS.map((p) => [p.id, p]));

/* --- Purikura palette --------------------------------------- */

const COLORS = [
  { hex: '#000000', name: 'Black' },
  { hex: '#ffffff', name: 'White' },
  { hex: '#ff5ca8', name: 'Hot Pink' },
  { hex: '#ff8fc7', name: 'Sakura' },
  { hex: '#ffd1e8', name: 'Baby Pink' },
  { hex: '#ff5c5c', name: 'Coral' },
  { hex: '#ff9a3c', name: 'Orange' },
  { hex: '#ffcf4d', name: 'Gold' },
  { hex: '#ffe27a', name: 'Butter' },
  { hex: '#c8f08f', name: 'Matcha' },
  { hex: '#5fd98a', name: 'Mint' },
  { hex: '#2fbf9b', name: 'Emerald' },
  { hex: '#7fe3d4', name: 'Aqua' },
  { hex: '#8ed4ff', name: 'Sky' },
  { hex: '#5aa9ff', name: 'Blue' },
  { hex: '#3d6bff', name: 'Royal' },
  { hex: '#a99cff', name: 'Lavender' },
  { hex: '#c9a7ff', name: 'Grape' },
  { hex: '#e0b3ff', name: 'Lilac' },
  { hex: '#b06bd4', name: 'Purple' },
  { hex: '#7a4a3a', name: 'Brown' },
  { hex: '#8a7a86', name: 'Gray' },
  { hex: '#fff0f5', name: 'Cream' },
  { hex: '#ffb3d9', name: 'Cotton' },
];

const TOOL_NAMES = {
  select: 'Select',
  hand: 'Hand',
  paint: 'Paint',
  pen: 'Pen',
  eraser: 'Eraser',
  stamp: 'Stamp',
};

/* ---------------------------------------------------------- *
 * 2. State
 * ---------------------------------------------------------- */

const state = {
  tool: 'pen',
  color: '#ff5ca8',
  patternId: 'solid',
  sizeIndex: DEFAULT_SIZE,
  selection: null,
  undoStack: [],
};

let drag = null;
let floating = null;
let baseSnapshot = null;
let floatPos = null;
let antsOffset = 0;

/* ---------------------------------------------------------- *
 * 3. DOM
 * ---------------------------------------------------------- */

const board = document.getElementById('board');
const overlay = document.getElementById('overlay');
const viewport = document.getElementById('viewport');
const patternGrid = document.getElementById('patternGrid');
const colorGrid = document.getElementById('colorGrid');
const toolGrid = document.getElementById('toolGrid');
const sizeGroup = document.getElementById('sizeGroup');
const customColor = document.getElementById('customColor');
const brushPreview = document.getElementById('brushPreview');

const statusTool = document.getElementById('statusTool');
const statusSize = document.getElementById('statusSize');
const statusPattern = document.getElementById('statusPattern');
const statusColor = document.getElementById('statusColor');
const statusSwatch = document.getElementById('statusSwatch');

const ctx = board.getContext('2d', { willReadFrequently: true });
const octx = overlay.getContext('2d');
ctx.imageSmoothingEnabled = false;

/* ---------------------------------------------------------- *
 * 4. Pattern tiles
 * ---------------------------------------------------------- */

const tileCache = new Map();

function getTile(pattern, color) {
  const key = pattern.id + '|' + color;
  const cached = tileCache.get(key);
  if (cached) return cached;

  const tile = document.createElement('canvas');
  tile.width = pattern.tile;
  tile.height = pattern.tile;

  const tctx = tile.getContext('2d');
  tctx.fillStyle = '#ffffff';
  tctx.fillRect(0, 0, pattern.tile, pattern.tile);
  tctx.fillStyle = color;

  for (let y = 0; y < pattern.tile; y++) {
    for (let x = 0; x < pattern.tile; x++) {
      if (pattern.rows[y][x] === '1') tctx.fillRect(x, y, 1, 1);
    }
  }

  tileCache.set(key, tile);
  return tile;
}

function currentPattern() {
  return PATTERN_BY_ID.get(state.patternId);
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/* ---------------------------------------------------------- *
 * 5. Drawing primitives
 * ---------------------------------------------------------- */

function pushUndo() {
  state.undoStack.push(ctx.getImageData(0, 0, BOARD_W, BOARD_H));
  if (state.undoStack.length > UNDO_LIMIT) state.undoStack.shift();
}

function undo() {
  const snapshot = state.undoStack.pop();
  if (!snapshot) return;
  ctx.putImageData(snapshot, 0, 0);
  drawOverlay();
}

function bresenham(x0, y0, x1, y1, visit) {
  let dx = Math.abs(x1 - x0);
  let sx = x0 < x1 ? 1 : -1;
  let dy = -Math.abs(y1 - y0);
  let sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;

  for (;;) {
    visit(x0, y0);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}

function stampDot(x, y, diameter, color) {
  ctx.fillStyle = color;

  if (diameter <= 1) {
    ctx.fillRect(x, y, 1, 1);
    return;
  }

  ctx.beginPath();
  ctx.arc(x + 0.5, y + 0.5, diameter / 2, 0, Math.PI * 2);
  ctx.fill();
}

/* Pen is always a solid brush; patterns belong to fill + stamp. */
function plotPenPixel(x, y) {
  if (x < 0 || y < 0 || x >= BOARD_W || y >= BOARD_H) return;
  stampDot(x, y, SIZES[state.sizeIndex].px, state.color);
}

function drawPenLine(a, b) {
  bresenham(a.x, a.y, b.x, b.y, plotPenPixel);
}

function erasePoint(x, y) {
  stampDot(x, y, SIZES[state.sizeIndex].eraser, '#ffffff');
}

function drawEraseLine(a, b) {
  bresenham(a.x, a.y, b.x, b.y, erasePoint);
}

/* Stamp tool: presses the selected pattern into the page as a sticker. */
function stampAt(x, y) {
  const size = STAMP_SIZES[state.sizeIndex];
  const tile = getTile(currentPattern(), state.color);
  const left = Math.round(x - size / 2);
  const top = Math.round(y - size / 2);
  ctx.drawImage(tile, left, top, size, size);
}

function stampSpacing() {
  return STAMP_SIZES[state.sizeIndex] * 0.78;
}

/* Places stamps along a drag segment, keeping an even rhythm. */
function stampSegment(a, b) {
  const spacing = stampSpacing();
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const distance = Math.hypot(dx, dy);
  if (distance === 0) return;

  let travelled = 0;

  while (drag.stampLeftover + (distance - travelled) >= spacing) {
    const need = spacing - drag.stampLeftover;
    travelled += need;
    drag.stampLeftover = 0;

    const t = travelled / distance;
    stampAt(a.x + dx * t, a.y + dy * t);
  }

  drag.stampLeftover += distance - travelled;
}

function floodFill(startX, startY) {
  if (startX < 0 || startY < 0 || startX >= BOARD_W || startY >= BOARD_H) return;

  const image = ctx.getImageData(0, 0, BOARD_W, BOARD_H);
  const data = image.data;
  const start = (startY * BOARD_W + startX) * 4;

  const target = [data[start], data[start + 1], data[start + 2], data[start + 3]];
  const ink = hexToRgb(state.color);
  const white = [255, 255, 255];
  const pattern = currentPattern();
  const rows = pattern.rows;
  const tile = pattern.tile;

  const visited = new Uint8Array(BOARD_W * BOARD_H);
  const stack = [startY * BOARD_W + startX];

  const matches = (o) =>
    data[o] === target[0] &&
    data[o + 1] === target[1] &&
    data[o + 2] === target[2] &&
    data[o + 3] === target[3];

  while (stack.length) {
    const index = stack.pop();
    if (visited[index]) continue;
    visited[index] = 1;

    const x = index % BOARD_W;
    const y = (index / BOARD_W) | 0;
    const offset = index * 4;

    if (!matches(offset)) continue;

    const rgb = rows[y % tile][x % tile] === '1' ? ink : white;
    data[offset] = rgb[0];
    data[offset + 1] = rgb[1];
    data[offset + 2] = rgb[2];
    data[offset + 3] = 255;

    if (x > 0) stack.push(index - 1);
    if (x < BOARD_W - 1) stack.push(index + 1);
    if (y > 0) stack.push(index - BOARD_W);
    if (y < BOARD_H - 1) stack.push(index + BOARD_W);
  }

  ctx.putImageData(image, 0, 0);
}

/* ---------------------------------------------------------- *
 * 6. Selection helpers
 * ---------------------------------------------------------- */

function makeRect(a, b) {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(a.x - b.x),
    h: Math.abs(a.y - b.y),
  };
}

function pointInRect(p, r) {
  return !!r && p.x >= r.x && p.y >= r.y && p.x <= r.x + r.w && p.y <= r.y + r.h;
}

function clearSelection() {
  state.selection = null;
  drawOverlay();
}

function deleteSelection() {
  const sel = state.selection;
  if (!sel) return;
  pushUndo();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(sel.x, sel.y, sel.w, sel.h);
  drawOverlay();
}

function startMove(p) {
  const sel = state.selection;
  const w = Math.max(1, Math.round(sel.w));
  const h = Math.max(1, Math.round(sel.h));

  pushUndo();

  floating = document.createElement('canvas');
  floating.width = w;
  floating.height = h;
  const fctx = floating.getContext('2d');
  fctx.imageSmoothingEnabled = false;
  fctx.drawImage(board, sel.x, sel.y, sel.w, sel.h, 0, 0, w, h);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(sel.x, sel.y, sel.w, sel.h);
  baseSnapshot = ctx.getImageData(0, 0, BOARD_W, BOARD_H);

  floatPos = { x: Math.round(sel.x), y: Math.round(sel.y) };
  drag = { mode: 'move', start: p, origin: { ...sel } };
}

function updateMove(p) {
  const dx = p.x - drag.start.x;
  const dy = p.y - drag.start.y;
  const nx = Math.round(drag.origin.x + dx);
  const ny = Math.round(drag.origin.y + dy);

  if (nx === floatPos.x && ny === floatPos.y) return;
  floatPos = { x: nx, y: ny };

  ctx.putImageData(baseSnapshot, 0, 0);
  ctx.drawImage(floating, nx, ny);

  state.selection = { x: nx, y: ny, w: drag.origin.w, h: drag.origin.h };
  drawOverlay();
}

/* ---------------------------------------------------------- *
 * 7. Marching-ants overlay
 * ---------------------------------------------------------- */

function drawOverlay() {
  octx.clearRect(0, 0, BOARD_W, BOARD_H);

  const sel = state.selection;
  if (!sel) return;

  const x = Math.round(sel.x) + 0.5;
  const y = Math.round(sel.y) + 0.5;
  const w = Math.round(sel.w);
  const h = Math.round(sel.h);
  if (w <= 0 || h <= 0) return;

  octx.save();
  octx.lineWidth = 1;

  octx.strokeStyle = '#ff5ca8';
  octx.setLineDash([]);
  octx.strokeRect(x, y, w, h);

  octx.strokeStyle = '#ffffff';
  octx.setLineDash([4, 4]);
  octx.lineDashOffset = -antsOffset;
  octx.strokeRect(x, y, w, h);

  octx.restore();
}

function antsLoop() {
  if (state.selection) {
    antsOffset = (antsOffset + 0.35) % 8;
    drawOverlay();
  }
  requestAnimationFrame(antsLoop);
}

/* ---------------------------------------------------------- *
 * 8. UI rendering
 * ---------------------------------------------------------- */

function hideBrushPreview() {
  brushPreview.style.display = 'none';
}

function brushDiameter() {
  if (state.tool === 'stamp') return STAMP_SIZES[state.sizeIndex];
  if (state.tool === 'eraser') return SIZES[state.sizeIndex].eraser;
  return SIZES[state.sizeIndex].px;
}

function showsBrushPreview() {
  return state.tool === 'pen' || state.tool === 'eraser' || state.tool === 'stamp';
}

function updateBrushPreview(e) {
  if (!showsBrushPreview()) {
    hideBrushPreview();
    return;
  }

  const rect = board.getBoundingClientRect();
  const scale = rect.width / BOARD_W;
  const shown = Math.max(5, brushDiameter() * scale);

  brushPreview.style.width = shown + 'px';
  brushPreview.style.height = shown + 'px';
  brushPreview.style.left = (e.clientX - rect.left) + 'px';
  brushPreview.style.top = (e.clientY - rect.top) + 'px';
  brushPreview.style.display = 'block';
  brushPreview.classList.toggle('eraser', state.tool === 'eraser');
  brushPreview.classList.toggle('stamp', state.tool === 'stamp');
}

function updateCursor() {
  board.style.cursor = '';
  board.className = 'board cursor-' + state.tool;
  if (!showsBrushPreview()) hideBrushPreview();
}

function updateStatus() {
  statusTool.textContent = TOOL_NAMES[state.tool];
  statusSize.textContent = brushDiameter() + 'px';
  statusPattern.textContent = currentPattern().name;
  statusColor.textContent = state.color.toUpperCase();
  statusSwatch.style.background = state.color;
}

function setTool(tool) {
  if (!TOOL_NAMES[tool]) return;

  if (drag && drag.mode === 'hand') board.classList.remove('dragging');
  drag = null;

  state.tool = tool;

  toolGrid.querySelectorAll('.tool[data-tool]').forEach((btn) => {
    const active = btn.dataset.tool === tool;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  });

  updateCursor();
  updateStatus();
}

function setColor(hex) {
  state.color = hex.toLowerCase();

  colorGrid.querySelectorAll('.color-btn').forEach((btn) => {
    const active = btn.dataset.color === state.color;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  });

  updateStatus();
}

function setPattern(id) {
  if (!PATTERN_BY_ID.has(id)) return;
  state.patternId = id;

  patternGrid.querySelectorAll('.pattern-btn').forEach((btn) => {
    const active = btn.dataset.pattern === id;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  });

  updateStatus();
}

function setSize(index) {
  if (index < 0 || index >= SIZES.length) return;
  state.sizeIndex = index;

  sizeGroup.querySelectorAll('.size-btn').forEach((btn, i) => {
    const active = i === index;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  });

  updateStatus();
}

function buildPatternPalette() {
  PATTERNS.forEach((pattern) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pattern-btn';
    btn.dataset.pattern = pattern.id;
    btn.title = pattern.name;
    btn.setAttribute('aria-label', pattern.name);
    btn.setAttribute('aria-pressed', 'false');

    const preview = document.createElement('canvas');
    preview.width = pattern.tile;
    preview.height = pattern.tile;
    preview.getContext('2d').drawImage(getTile(pattern, '#000000'), 0, 0);

    btn.appendChild(preview);
    patternGrid.appendChild(btn);
  });
}

function buildColorPalette() {
  COLORS.forEach((color, index) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'color-btn';
    btn.dataset.color = color.hex;
    btn.title = color.name + (index < 10 ? ' (' + ((index + 1) % 10) + ')' : '');
    btn.setAttribute('aria-label', color.name);
    btn.setAttribute('aria-pressed', 'false');
    btn.style.background = color.hex;
    colorGrid.appendChild(btn);
  });
}

function buildSizePalette() {
  SIZES.forEach((size, index) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'size-btn';
    btn.title = size.px + 'px 브러시' + (index === DEFAULT_SIZE ? ' (기본)' : '');
    btn.setAttribute('aria-label', size.px + 'px');
    btn.setAttribute('aria-pressed', 'false');

    const dot = document.createElement('span');
    dot.className = 'size-dot';
    dot.style.width = size.dot + 'px';
    dot.style.height = size.dot + 'px';

    btn.appendChild(dot);
    sizeGroup.appendChild(btn);
  });
}

/* ---------------------------------------------------------- *
 * 9. Events
 * ---------------------------------------------------------- */

function getPoint(e) {
  const rect = board.getBoundingClientRect();
  return {
    x: Math.floor((e.clientX - rect.left) * (BOARD_W / rect.width)),
    y: Math.floor((e.clientY - rect.top) * (BOARD_H / rect.height)),
  };
}

function onPointerDown(e) {
  if (e.button !== 0) return;

  const p = getPoint(e);
  board.setPointerCapture(e.pointerId);

  if (state.tool === 'hand') {
    drag = { mode: 'hand', lastX: e.clientX, lastY: e.clientY };
    board.classList.add('dragging');
    return;
  }

  if (state.tool === 'select') {
    if (state.selection && pointInRect(p, state.selection)) {
      startMove(p);
    } else {
      state.selection = null;
      drag = { mode: 'select', start: p, current: p };
    }
    drawOverlay();
    return;
  }

  if (state.tool === 'paint') {
    pushUndo();
    floodFill(p.x, p.y);
    return;
  }

  if (state.tool === 'pen' || state.tool === 'eraser') {
    pushUndo();
    drag = { mode: 'draw', last: p };
    if (state.tool === 'pen') plotPenPixel(p.x, p.y);
    else erasePoint(p.x, p.y);
    return;
  }

  if (state.tool === 'stamp') {
    pushUndo();
    drag = { mode: 'stamp', last: p, stampLeftover: 0 };
    stampAt(p.x, p.y);
  }
}

function onPointerMove(e) {
  updateBrushPreview(e);

  if (!drag) {
    if (state.tool === 'select' && state.selection) {
      const p = getPoint(e);
      board.style.cursor = pointInRect(p, state.selection) ? 'move' : 'crosshair';
    }
    return;
  }

  const p = getPoint(e);

  if (drag.mode === 'draw') {
    if (p.x === drag.last.x && p.y === drag.last.y) return;
    if (state.tool === 'pen') drawPenLine(drag.last, p);
    else drawEraseLine(drag.last, p);
    drag.last = p;
    return;
  }

  if (drag.mode === 'select') {
    drag.current = p;
    state.selection = makeRect(drag.start, p);
    drawOverlay();
    return;
  }

  if (drag.mode === 'stamp') {
    if (p.x === drag.last.x && p.y === drag.last.y) return;
    stampSegment(drag.last, p);
    drag.last = p;
    return;
  }

  if (drag.mode === 'move') {
    updateMove(p);
    return;
  }

  if (drag.mode === 'hand') {
    viewport.scrollLeft -= e.clientX - drag.lastX;
    viewport.scrollTop -= e.clientY - drag.lastY;
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
  }
}

function onPointerUp() {
  if (!drag) return;

  if (drag.mode === 'select') {
    const sel = state.selection;
    if (!sel || sel.w < 3 || sel.h < 3) state.selection = null;
    drawOverlay();
  }

  if (drag.mode === 'hand') board.classList.remove('dragging');

  if (drag.mode === 'move') {
    floating = null;
    baseSnapshot = null;
    floatPos = null;
  }

  drag = null;
}

function onKeyDown(e) {
  const key = e.key;
  const lower = key.toLowerCase();
  const mod = e.metaKey || e.ctrlKey;

  if (mod && lower === 'z') {
    e.preventDefault();
    undo();
    return;
  }

  if (mod || e.altKey) return;

  if (lower === 'v') setTool('select');
  else if (lower === 'h') setTool('hand');
  else if (lower === 'g') setTool('paint');
  else if (lower === 'p') setTool('pen');
  else if (lower === 'e') setTool('eraser');
  else if (lower === 's') setTool('stamp');
  else if (key >= '0' && key <= '9') {
    const index = key === '0' ? 9 : Number(key) - 1;
    if (COLORS[index]) setColor(COLORS[index].hex);
  } else if (key === '[') {
    setSize(Math.max(0, state.sizeIndex - 1));
  } else if (key === ']') {
    setSize(Math.min(SIZES.length - 1, state.sizeIndex + 1));
  } else if (key === 'Escape') {
    clearSelection();
  } else if (key === 'Delete' || key === 'Backspace') {
    if (state.selection) {
      e.preventDefault();
      deleteSelection();
    }
  }
}

toolGrid.addEventListener('click', (e) => {
  const btn = e.target.closest('.tool[data-tool]');
  if (btn) setTool(btn.dataset.tool);
});

patternGrid.addEventListener('click', (e) => {
  const btn = e.target.closest('.pattern-btn');
  if (btn) setPattern(btn.dataset.pattern);
});

colorGrid.addEventListener('click', (e) => {
  const btn = e.target.closest('.color-btn');
  if (btn) setColor(btn.dataset.color);
});

sizeGroup.addEventListener('click', (e) => {
  const btn = e.target.closest('.size-btn');
  if (!btn) return;
  setSize(Array.from(sizeGroup.children).indexOf(btn));
});

customColor.addEventListener('input', (e) => setColor(e.target.value));

board.addEventListener('pointerdown', onPointerDown);
board.addEventListener('pointermove', onPointerMove);
board.addEventListener('pointerup', onPointerUp);
board.addEventListener('pointercancel', onPointerUp);
board.addEventListener('pointerenter', updateBrushPreview);
board.addEventListener('pointerleave', hideBrushPreview);
window.addEventListener('keydown', onKeyDown);

/* ---------------------------------------------------------- *
 * 10. Init
 * ---------------------------------------------------------- */

buildPatternPalette();
buildColorPalette();
buildSizePalette();

ctx.fillStyle = '#ffffff';
ctx.fillRect(0, 0, BOARD_W, BOARD_H);

setTool('pen');
setColor('#ff5ca8');
setPattern('solid');
setSize(DEFAULT_SIZE);
drawOverlay();
requestAnimationFrame(antsLoop);
