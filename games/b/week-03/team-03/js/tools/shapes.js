import { SIZES, state, markDirty } from "../state.js";
import { docCtx, setPreview, clearPreview } from "../canvas.js";

const BLACK = "#000";

function currentSize() {
  return SIZES[state.sizeIndex];
}

function rectOf(a, b) {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(b.x - a.x),
    h: Math.abs(b.y - a.y),
  };
}

function constrainPoint(start, point, toolId, shift) {
  if (!shift) return { x: point.x, y: point.y };

  if (toolId === "line") {
    const dx = point.x - start.x;
    const dy = point.y - start.y;
    const length = Math.hypot(dx, dy);

    if (!length) return { x: point.x, y: point.y };

    const step = Math.PI / 4;
    const angle = Math.round(Math.atan2(dy, dx) / step) * step;

    return {
      x: Math.round(start.x + Math.cos(angle) * length),
      y: Math.round(start.y + Math.sin(angle) * length),
    };
  }

  const dx = point.x - start.x;
  const dy = point.y - start.y;
  const side = Math.max(Math.abs(dx), Math.abs(dy));

  return {
    x: start.x + (dx < 0 ? -side : side),
    y: start.y + (dy < 0 ? -side : side),
  };
}

function strokeStyle(ctx, size) {
  ctx.save();
  ctx.strokeStyle = BLACK;
  ctx.lineWidth = Math.max(1, Math.round(size));
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
}

function drawLine(ctx, start, end, size) {
  strokeStyle(ctx, size);
  ctx.beginPath();
  ctx.moveTo(start.x + 0.5, start.y + 0.5);
  ctx.lineTo(end.x + 0.5, end.y + 0.5);
  ctx.stroke();
  ctx.restore();
}

function drawRect(ctx, start, end, size) {
  const r = rectOf(start, end);
  strokeStyle(ctx, size);
  ctx.beginPath();
  ctx.rect(r.x + 0.5, r.y + 0.5, r.w, r.h);
  ctx.stroke();
  ctx.restore();
}

function drawEllipse(ctx, start, end, size) {
  const r = rectOf(start, end);
  strokeStyle(ctx, size);
  ctx.beginPath();
  ctx.ellipse(
    r.x + r.w / 2 + 0.5,
    r.y + r.h / 2 + 0.5,
    Math.max(0.5, r.w / 2),
    Math.max(0.5, r.h / 2),
    0,
    0,
    Math.PI * 2
  );
  ctx.stroke();
  ctx.restore();
}

function roundRectPath(ctx, x, y, w, h, radius) {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));

  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

function drawRoundRect(ctx, start, end, size) {
  const r = rectOf(start, end);
  strokeStyle(ctx, size);

  ctx.save();
  ctx.translate(0.5, 0.5);
  ctx.beginPath();
  roundRectPath(ctx, r.x, r.y, r.w, r.h, 8);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

const DRAWERS = {
  line: drawLine,
  rect: drawRect,
  ellipse: drawEllipse,
  roundRect: drawRoundRect,
};

function createShapeTool(toolId) {
  let start = null;
  let end = null;

  const draw = DRAWERS[toolId];

  function renderPreview() {
    if (!start || !end) return;
    const size = currentSize();
    setPreview((ctx) => {
      draw(ctx, start, end, size);
    });
  }

  return {
    id: toolId,

    onDown(p) {
      start = { x: p.x, y: p.y };
      end = { x: p.x, y: p.y };
      renderPreview();
    },

    onMove(p) {
      if (!start) return;
      end = constrainPoint(start, p, toolId, p.shift);
      renderPreview();
    },

    onUp(p) {
      if (!start) return;

      end = constrainPoint(start, p, toolId, p.shift);
      const distance = Math.hypot(end.x - start.x, end.y - start.y);

      clearPreview();

      if (distance >= 2) {
        draw(docCtx, start, end, currentSize());
        markDirty();
      }

      start = null;
      end = null;
    },

    onCancel() {
      start = null;
      end = null;
      clearPreview();
    },
  };
}

export const line = createShapeTool("line");
export const rect = createShapeTool("rect");
export const ellipse = createShapeTool("ellipse");
export const roundRect = createShapeTool("roundRect");
