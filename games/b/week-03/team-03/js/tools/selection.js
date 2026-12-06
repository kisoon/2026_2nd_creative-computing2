import { DOC, state, markDirty, markClean } from "../state.js";
import {
  docCanvas,
  docCtx,
  setSelection,
  clearSelection,
  setPreview,
  clearPreview,
  requestOverlayRender,
} from "../canvas.js";

let mode = "idle";
let startPoint = null;
let dragStart = null;
let priorSelection = null;
let originalRect = null;
let lifted = false;
let floatCanvas = null;

function insideSelection(p, sel) {
  return (
    p.x >= sel.x &&
    p.x < sel.x + sel.w &&
    p.y >= sel.y &&
    p.y < sel.y + sel.h
  );
}

function marqueeRect(start, end, shift) {
  let dx = end.x - start.x;
  let dy = end.y - start.y;

  if (shift) {
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    dx = dx < 0 ? -side : side;
    dy = dy < 0 ? -side : side;
  }

  return {
    x: Math.min(start.x, start.x + dx),
    y: Math.min(start.y, start.y + dy),
    w: Math.abs(dx) + 1,
    h: Math.abs(dy) + 1,
  };
}

function clampRect(rect) {
  const left = Math.max(0, rect.x);
  const top = Math.max(0, rect.y);
  const right = Math.min(DOC.width, rect.x + rect.w);
  const bottom = Math.min(DOC.height, rect.y + rect.h);

  if (right <= left || bottom <= top) return null;

  return {
    x: left,
    y: top,
    w: right - left,
    h: bottom - top,
  };
}

function reset() {
  mode = "idle";
  startPoint = null;
  dragStart = null;
  priorSelection = null;
  originalRect = null;
  lifted = false;
  floatCanvas = null;
}

function liftSelection() {
  const { x, y, w, h } = originalRect;

  floatCanvas = document.createElement("canvas");
  floatCanvas.width = w;
  floatCanvas.height = h;

  const ctx = floatCanvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(docCanvas, x, y, w, h, 0, 0, w, h);

  docCtx.save();
  docCtx.fillStyle = "#fff";
  docCtx.fillRect(x, y, w, h);
  docCtx.restore();

  lifted = true;
  markDirty();

  setPreview((overlay) => {
    if (lifted && state.selection && floatCanvas) {
      overlay.drawImage(floatCanvas, state.selection.x, state.selection.y);
    }
  });

  requestOverlayRender();
}

export const selection = {
  id: "select",

  onDown(p) {
    priorSelection = state.selection ? { ...state.selection } : null;

    if (state.selection && insideSelection(p, state.selection)) {
      mode = "moving";
      originalRect = { ...state.selection };
      dragStart = { x: p.x, y: p.y };
      startPoint = null;
      lifted = false;
      floatCanvas = null;
      return;
    }

    mode = "marquee";
    startPoint = { x: p.x, y: p.y };
    originalRect = null;
    lifted = false;
    floatCanvas = null;
    setSelection({ x: p.x, y: p.y, w: 1, h: 1 });
  },

  onMove(p) {
    if (mode === "marquee" && startPoint) {
      setSelection(marqueeRect(startPoint, p, p.shift));
      return;
    }

    if (mode !== "moving" || !originalRect) return;

    const dx = p.x - dragStart.x;
    const dy = p.y - dragStart.y;

    if (!lifted && Math.hypot(dx, dy) >= 2) {
      liftSelection();
    }

    if (!lifted) return;

    setSelection({
      x: originalRect.x + dx,
      y: originalRect.y + dy,
      w: originalRect.w,
      h: originalRect.h,
    });
  },

  onUp(p) {
    if (mode === "marquee" && startPoint) {
      const rect = clampRect(marqueeRect(startPoint, p, p.shift));
      clearPreview();

      if (!rect || rect.w < 2 || rect.h < 2) {
        clearSelection();
      } else {
        setSelection(rect);
      }

      reset();
      return;
    }

    if (mode === "moving") {
      if (lifted && state.selection && floatCanvas) {
        docCtx.drawImage(floatCanvas, state.selection.x, state.selection.y);
        markDirty();
      }

      clearPreview();
      reset();
    }
  },

  onCancel() {
    clearPreview();

    if (mode === "moving" && lifted && floatCanvas && originalRect) {
      docCtx.drawImage(floatCanvas, originalRect.x, originalRect.y);
      setSelection({ ...originalRect });
      markClean();
    } else if (mode === "marquee") {
      setSelection(priorSelection);
      markClean();
    }

    reset();
  },
};
