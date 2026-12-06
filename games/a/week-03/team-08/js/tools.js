// PicoPaint — tool implementations.
// Every tool shares: { cursor, down(p, e), move(p, e), up(p, e), hover(p), cancel() }

import {
  W,
  H,
  state,
  dom,
  checkpoint,
  restoreCheckpoint,
} from './state.js';
import {
  clamp,
  drawThickLine,
  drawShape,
  floodFill,
} from './raster.js';

/* ── overlay / selection helpers ─────────────────────────── */

export function clearOverlay() {
  dom.overlayCtx.clearRect(0, 0, W, H);
}

function drawDashedRect(ctx, x, y, w, h) {
  const rw = Math.max(0, w - 1);
  const rh = Math.max(0, h - 1);
  ctx.save();
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = '#000';
  ctx.strokeRect(x + 0.5, y + 0.5, rw, rh);
  ctx.lineDashOffset = 4;
  ctx.strokeStyle = '#fff';
  ctx.strokeRect(x + 0.5, y + 0.5, rw, rh);
  ctx.restore();
}

export function redrawSelection() {
  clearOverlay();
  if (state.float) {
    const f = state.float;
    dom.overlayCtx.drawImage(f.canvas, f.x, f.y);
    drawDashedRect(dom.overlayCtx, f.x, f.y, f.w, f.h);
  } else if (state.selection) {
    const s = state.selection;
    drawDashedRect(dom.overlayCtx, s.x, s.y, s.w, s.h);
  }
}

function pointInRect(p, r) {
  return (
    p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h
  );
}

function normRect(a, b) {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(b.x - a.x) + 1,
    h: Math.abs(b.y - a.y) + 1,
  };
}

/* ── pen ─────────────────────────────────────────────────── */

let penLast = null;
let penActive = false;

const pen = {
  cursor: 'crosshair',
  down(p) {
    penActive = true;
    penLast = p;
    checkpoint();
    drawThickLine(dom.baseCtx, p.x, p.y, p.x, p.y, state.penSize, '#000');
  },
  move(p) {
    if (!penActive || !penLast) return;
    drawThickLine(
      dom.baseCtx,
      penLast.x,
      penLast.y,
      p.x,
      p.y,
      state.penSize,
      '#000'
    );
    penLast = p;
  },
  up() {
    penActive = false;
    penLast = null;
  },
  cancel() {
    if (penActive) {
      penActive = false;
      restoreCheckpoint();
    }
    penLast = null;
  },
};

/* ── eraser ──────────────────────────────────────────────── */

let eraserLast = null;
let eraserActive = false;

function eraseStamp(p) {
  const size = state.eraserSize;
  const half = size >> 1;
  dom.baseCtx.fillStyle = '#fff';
  dom.baseCtx.fillRect(p.x - half, p.y - half, size, size);
}

const eraser = {
  cursor: 'crosshair',
  down(p) {
    eraserActive = true;
    eraserLast = p;
    checkpoint();
    eraseStamp(p);
  },
  move(p) {
    if (!eraserActive || !eraserLast) return;
    drawThickLine(
      dom.baseCtx,
      eraserLast.x,
      eraserLast.y,
      p.x,
      p.y,
      state.eraserSize,
      '#fff'
    );
    eraserLast = p;
  },
  up() {
    eraserActive = false;
    eraserLast = null;
  },
  cancel() {
    if (eraserActive) {
      eraserActive = false;
      restoreCheckpoint();
    }
    eraserLast = null;
  },
};

/* ── paint bucket ────────────────────────────────────────── */

const bucket = {
  cursor: 'crosshair',
  down(p) {
    clearOverlay();
    floodFill(dom.baseCtx, p.x, p.y, state.patternId, checkpoint);
  },
};

/* ── shapes ──────────────────────────────────────────────── */

let shapeStart = null;

function constrainShape(a, b, shift) {
  if (!shift) return b;

  const dx = b.x - a.x;
  const dy = b.y - a.y;

  if (state.shape === 'line') {
    const len = Math.hypot(dx, dy);
    if (len === 0) return b;
    const step = Math.PI / 4;
    const angle = Math.round(Math.atan2(dy, dx) / step) * step;
    return {
      x: clamp(Math.round(a.x + Math.cos(angle) * len), 0, W - 1),
      y: clamp(Math.round(a.y + Math.sin(angle) * len), 0, H - 1),
    };
  }

  const size = Math.max(Math.abs(dx), Math.abs(dy));
  const sx = dx < 0 ? -1 : 1;
  const sy = dy < 0 ? -1 : 1;
  return {
    x: clamp(a.x + sx * size, 0, W - 1),
    y: clamp(a.y + sy * size, 0, H - 1),
  };
}

const shape = {
  cursor: 'crosshair',
  down(p) {
    shapeStart = p;
    clearOverlay();
  },
  move(p, e) {
    if (!shapeStart) return;
    const end = constrainShape(shapeStart, p, e.shiftKey);
    clearOverlay();
    drawShape(
      dom.overlayCtx,
      state.shape,
      shapeStart.x,
      shapeStart.y,
      end.x,
      end.y,
      state.shapeFill,
      state.patternId
    );
  },
  up(p, e) {
    if (!shapeStart) return;
    const start = shapeStart;
    const end = constrainShape(start, p, e.shiftKey);
    shapeStart = null;
    clearOverlay();
    checkpoint();
    drawShape(
      dom.baseCtx,
      state.shape,
      start.x,
      start.y,
      end.x,
      end.y,
      state.shapeFill,
      state.patternId
    );
  },
  cancel() {
    shapeStart = null;
    clearOverlay();
  },
};

/* ── rectangular selection ───────────────────────────────── */

let selMode = null; // 'marquee' | 'pending' | 'move'
let selOrigin = null;
let selBaseRect = null;
let selMoved = false;
let selFloatOrigin = null;

function liftSelection(rect) {
  const c = document.createElement('canvas');
  c.width = rect.w;
  c.height = rect.h;
  const cc = c.getContext('2d');
  cc.imageSmoothingEnabled = false;
  cc.drawImage(
    dom.baseCanvas,
    rect.x,
    rect.y,
    rect.w,
    rect.h,
    0,
    0,
    rect.w,
    rect.h
  );
  dom.baseCtx.fillStyle = '#fff';
  dom.baseCtx.fillRect(rect.x, rect.y, rect.w, rect.h);
  state.float = { canvas: c, x: rect.x, y: rect.y, w: rect.w, h: rect.h };
  selFloatOrigin = { x: rect.x, y: rect.y };
}

function moveFloat(origin, p) {
  state.float.x = selFloatOrigin.x + (p.x - origin.x);
  state.float.y = selFloatOrigin.y + (p.y - origin.y);
  redrawSelection();
}

const select = {
  cursor: 'crosshair',
  down(p) {
    clearOverlay();
    if (state.selection && pointInRect(p, state.selection)) {
      selMode = 'pending';
      selOrigin = p;
      selBaseRect = { ...state.selection };
    } else {
      state.selection = null;
      selMode = 'marquee';
      selOrigin = p;
      selMoved = false;
    }
  },
  move(p) {
    if (!selMode) return;

    if (selMode === 'marquee') {
      if (p.x !== selOrigin.x || p.y !== selOrigin.y) selMoved = true;
      state.selection = normRect(selOrigin, p);
      redrawSelection();
      return;
    }

    if (selMode === 'pending') {
      if (p.x === selOrigin.x && p.y === selOrigin.y) return;
      checkpoint();
      liftSelection(selBaseRect);
      selMode = 'move';
      moveFloat(selOrigin, p);
      return;
    }

    if (selMode === 'move' && state.float) {
      moveFloat(selOrigin, p);
    }
  },
  up(p) {
    if (!selMode) return;

    if (selMode === 'marquee') {
      if (!selMoved) {
        state.selection = null;
      } else {
        state.selection = normRect(selOrigin, p);
      }
      redrawSelection();
    } else if (selMode === 'move' && state.float) {
      const f = state.float;
      dom.baseCtx.drawImage(f.canvas, f.x, f.y);
      state.selection = { x: f.x, y: f.y, w: f.w, h: f.h };
      state.float = null;
      redrawSelection();
    } else {
      redrawSelection();
    }

    selMode = null;
    selOrigin = null;
    selBaseRect = null;
    selFloatOrigin = null;
  },
  cancel() {
    if (selMode === 'move') {
      restoreCheckpoint();
      if (selBaseRect) state.selection = { ...selBaseRect };
    }
    state.float = null;
    selMode = null;
    selOrigin = null;
    selBaseRect = null;
    selFloatOrigin = null;
    redrawSelection();
  },
};

/* ── hand (pan the scrollable stage) ─────────────────────── */

let handStart = null;

const hand = {
  cursor: 'grab',
  down(p, e) {
    handStart = {
      left: dom.stage.scrollLeft,
      top: dom.stage.scrollTop,
      x: e.clientX,
      y: e.clientY,
    };
    dom.overlay.style.cursor = 'grabbing';
  },
  move(p, e) {
    if (!handStart) return;
    dom.stage.scrollLeft = handStart.left - (e.clientX - handStart.x);
    dom.stage.scrollTop = handStart.top - (e.clientY - handStart.y);
  },
  up() {
    handStart = null;
    dom.overlay.style.cursor = 'grab';
  },
  cancel() {
    handStart = null;
    dom.overlay.style.cursor = 'grab';
  },
};

/* ── liquefy (push / smudge approximation) ───────────────── */

const LIQUIFY_RADIUS = 20;
const LIQUIFY_STRENGTH = 0.5;

let liqPrev = null;
let liqActive = false;

const smudgeCanvas = document.createElement('canvas');
smudgeCanvas.width = LIQUIFY_RADIUS * 2;
smudgeCanvas.height = LIQUIFY_RADIUS * 2;
const smudgeCtx = smudgeCanvas.getContext('2d');
smudgeCtx.imageSmoothingEnabled = false;

// Hard-edged (binary alpha) circular mask. Canvas clipping would antialias the
// edge and leave gray pixels, which breaks the 1-bit rule.
const smudgeMask = document.createElement('canvas');
smudgeMask.width = LIQUIFY_RADIUS * 2;
smudgeMask.height = LIQUIFY_RADIUS * 2;
{
  const mctx = smudgeMask.getContext('2d');
  const img = mctx.createImageData(smudgeMask.width, smudgeMask.height);
  const r = LIQUIFY_RADIUS;
  for (let y = 0; y < smudgeMask.height; y += 1) {
    for (let x = 0; x < smudgeMask.width; x += 1) {
      const dx = x + 0.5 - r;
      const dy = y + 0.5 - r;
      if (dx * dx + dy * dy <= r * r) {
        const i = (y * smudgeMask.width + x) * 4;
        img.data[i] = 255;
        img.data[i + 1] = 255;
        img.data[i + 2] = 255;
        img.data[i + 3] = 255;
      }
    }
  }
  mctx.putImageData(img, 0, 0);
}

function drawLiquifyCursor(p) {
  const ctx = dom.overlayCtx;
  ctx.save();
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(p.x + 0.5, p.y + 0.5, LIQUIFY_RADIUS, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function smudge(from, dx, dy) {
  const r = LIQUIFY_RADIUS;
  const d = r * 2;

  smudgeCtx.globalCompositeOperation = 'source-over';
  smudgeCtx.clearRect(0, 0, d, d);
  smudgeCtx.drawImage(dom.baseCanvas, from.x - r, from.y - r, d, d, 0, 0, d, d);
  smudgeCtx.globalCompositeOperation = 'destination-in';
  smudgeCtx.drawImage(smudgeMask, 0, 0);
  smudgeCtx.globalCompositeOperation = 'source-over';

  dom.baseCtx.drawImage(
    smudgeCanvas,
    Math.round(from.x - r + dx * LIQUIFY_STRENGTH),
    Math.round(from.y - r + dy * LIQUIFY_STRENGTH)
  );
}

const liquify = {
  cursor: 'none',
  down(p) {
    liqPrev = p;
    liqActive = false;
    clearOverlay();
    drawLiquifyCursor(p);
  },
  move(p) {
    if (!liqPrev) return;
    const dx = p.x - liqPrev.x;
    const dy = p.y - liqPrev.y;
    if (dx !== 0 || dy !== 0) {
      if (!liqActive) {
        checkpoint();
        liqActive = true;
      }
      smudge(liqPrev, dx, dy);
      liqPrev = p;
    }
    clearOverlay();
    drawLiquifyCursor(p);
  },
  hover(p) {
    if (liqPrev) return;
    clearOverlay();
    drawLiquifyCursor(p);
  },
  up() {
    liqPrev = null;
    liqActive = false;
    clearOverlay();
  },
  cancel() {
    if (liqActive) {
      liqActive = false;
      restoreCheckpoint();
    }
    liqPrev = null;
    clearOverlay();
  },
};

export const tools = {
  select,
  hand,
  bucket,
  pen,
  eraser,
  shape,
  liquify,
};
