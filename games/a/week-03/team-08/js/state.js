// PicoPaint — document size, shared UI state, DOM handles, undo history.

export const W = 640;
export const H = 480;

const MAX_HISTORY = 16;

export const dom = {};

export const state = {
  tool: 'pen', // select | hand | bucket | pen | eraser | shape | liquify
  shape: 'rect', // line | rect | oval | roundrect
  shapeFill: false,
  patternId: 'black',
  penSize: 1,
  eraserSize: 16,
  selection: null, // { x, y, w, h } — inclusive pixel rect
  float: null, // { canvas, x, y, w, h } lifted selection while moving
};

function notifyHistory() {
  window.dispatchEvent(new CustomEvent('picopaint:history'));
}

const past = [];
const future = [];

export function initDom() {
  dom.baseCanvas = document.getElementById('base');
  dom.overlayCanvas = document.getElementById('overlay');
  dom.overlay = dom.overlayCanvas;
  dom.stage = document.getElementById('stage');
  dom.paper = document.getElementById('paper');
  dom.patterns = document.getElementById('patterns');

  dom.baseCtx = dom.baseCanvas.getContext('2d', { willReadFrequently: true });
  dom.overlayCtx = dom.overlayCanvas.getContext('2d');

  for (const ctx of [dom.baseCtx, dom.overlayCtx]) {
    ctx.imageSmoothingEnabled = false;
  }

  dom.baseCtx.fillStyle = '#fff';
  dom.baseCtx.fillRect(0, 0, W, H);
}

/* ── history ─────────────────────────────────────────────── */

// Call immediately before mutating the base canvas, once per user action.
export function checkpoint() {
  past.push(dom.baseCtx.getImageData(0, 0, W, H));
  if (past.length > MAX_HISTORY) past.shift();
  future.length = 0;
  notifyHistory();
}

// Undo without creating a redo step (used when a gesture is cancelled).
export function restoreCheckpoint() {
  const img = past.pop();
  if (img) dom.baseCtx.putImageData(img, 0, 0);
  notifyHistory();
}

export function undo() {
  if (past.length === 0) return false;
  future.push(dom.baseCtx.getImageData(0, 0, W, H));
  dom.baseCtx.putImageData(past.pop(), 0, 0);
  notifyHistory();
  return true;
}

export function redo() {
  if (future.length === 0) return false;
  past.push(dom.baseCtx.getImageData(0, 0, W, H));
  dom.baseCtx.putImageData(future.pop(), 0, 0);
  notifyHistory();
  return true;
}

export function canUndo() {
  return past.length > 0;
}

export function canRedo() {
  return future.length > 0;
}

export function historyDepth() {
  return past.length + future.length;
}

export function clearHistory() {
  past.length = 0;
  future.length = 0;
  notifyHistory();
}
