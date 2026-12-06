import { SIZES, state, markDirty } from "../state.js";
import { docCtx } from "../canvas.js";

const BLACK = "#000";
const WHITE = "#fff";

function currentSize() {
  return SIZES[state.sizeIndex];
}

function stampRound(ctx, x, y, diameter, color) {
  const d = Math.max(1, Math.round(diameter));
  ctx.fillStyle = color;

  if (d === 1) {
    ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
    return;
  }

  ctx.beginPath();
  ctx.arc(x + 0.5, y + 0.5, d / 2, 0, Math.PI * 2);
  ctx.fill();
}

function strokeSegment(ctx, from, to, width, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(1, Math.round(width));
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(from.x + 0.5, from.y + 0.5);
  ctx.lineTo(to.x + 0.5, to.y + 0.5);
  ctx.stroke();
  ctx.restore();
}

function snapDirection(from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);

  if (!length) return { x: to.x, y: to.y };

  const step = Math.PI / 4;
  const angle = Math.round(Math.atan2(dy, dx) / step) * step;

  return {
    x: Math.round(from.x + Math.cos(angle) * length),
    y: Math.round(from.y + Math.sin(angle) * length),
  };
}

/* ---------- 펜 ---------- */

let penLast = null;

function penPoint(p) {
  return p.shift && penLast ? snapDirection(penLast, p) : { x: p.x, y: p.y };
}

export const pen = {
  id: "pen",

  onDown(p) {
    const size = currentSize();
    penLast = { x: p.x, y: p.y };
    stampRound(docCtx, p.x, p.y, size, BLACK);
    markDirty();
  },

  onMove(p) {
    if (!penLast) return;

    const point = penPoint(p);
    if (point.x === penLast.x && point.y === penLast.y) return;

    strokeSegment(docCtx, penLast, point, currentSize(), BLACK);
    penLast = point;
  },

  onUp() {
    penLast = null;
  },

  onCancel() {
    penLast = null;
  },
};

/* ---------- 붓 ---------- */

let brushLast = null;

function brushTo(p) {
  if (!brushLast) return;

  const size = currentSize();
  const spacing = Math.max(1, size / 4);
  const dx = p.x - brushLast.x;
  const dy = p.y - brushLast.y;
  const distance = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.round(distance / spacing));

  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    stampRound(
      docCtx,
      brushLast.x + dx * t,
      brushLast.y + dy * t,
      size,
      BLACK
    );
  }

  brushLast = { x: p.x, y: p.y };
}

export const brush = {
  id: "brush",

  onDown(p) {
    brushLast = { x: p.x, y: p.y };
    stampRound(docCtx, p.x, p.y, currentSize(), BLACK);
    markDirty();
  },

  onMove(p) {
    brushTo(p);
  },

  onUp() {
    brushLast = null;
  },

  onCancel() {
    brushLast = null;
  },
};

/* ---------- 지우개 ---------- */

let eraserLast = null;

function stampSquare(ctx, x, y, diameter, color) {
  const d = Math.max(1, Math.round(diameter));
  const offset = Math.floor(d / 2);

  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x) - offset, Math.round(y) - offset, d, d);
}

function eraseTo(p) {
  if (!eraserLast) return;

  const size = currentSize();
  const spacing = Math.max(1, size / 4);
  const dx = p.x - eraserLast.x;
  const dy = p.y - eraserLast.y;
  const distance = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.round(distance / spacing));

  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    stampSquare(
      docCtx,
      eraserLast.x + dx * t,
      eraserLast.y + dy * t,
      size,
      WHITE
    );
  }

  eraserLast = { x: p.x, y: p.y };
}

export const eraser = {
  id: "eraser",

  onDown(p) {
    eraserLast = { x: p.x, y: p.y };
    stampSquare(docCtx, p.x, p.y, currentSize(), WHITE);
    markDirty();
  },

  onMove(p) {
    eraseTo(p);
  },

  onUp() {
    eraserLast = null;
  },

  onCancel() {
    eraserLast = null;
  },
};
