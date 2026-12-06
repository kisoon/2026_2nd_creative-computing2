// picopaint — line / rectangle / oval tools

import { state } from '../state.js';
import { mctx, drawShape, pushHistory, invalidate, effectiveWidth } from '../canvas.js';

function constrain(type, start, pt, shift) {
  let x1 = pt.x;
  let y1 = pt.y;
  if (!shift) return { x1, y1 };

  const dx = x1 - start.x;
  const dy = y1 - start.y;

  if (type === 'line') {
    const len = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    const snap = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
    return {
      x1: Math.round(start.x + Math.cos(snap) * len),
      y1: Math.round(start.y + Math.sin(snap) * len),
    };
  }

  const m = Math.max(Math.abs(dx), Math.abs(dy));
  return {
    x1: start.x + Math.sign(dx) * m,
    y1: start.y + Math.sign(dy) * m,
  };
}

export function createShapeTool(type) {
  return {
    cursor: 'crosshair',

    down(pt) {
      state.drawing = true;
      state.start = pt;
      state.preview = { type, x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y };
      invalidate();
    },

    move(pt, ev) {
      if (!state.drawing) return;
      const c = constrain(type, state.start, pt, ev.ctrlKey);
      state.preview = { type, x0: state.start.x, y0: state.start.y, x1: c.x1, y1: c.y1 };
      invalidate();
    },

    up(pt, ev) {
      if (!state.drawing) return;
      const c = constrain(type, state.start, pt, ev.ctrlKey);
      state.preview = null;
      state.drawing = false;
      drawShape(mctx, type, state.start.x, state.start.y, c.x1, c.y1, {
        size: effectiveWidth(),
        fill: state.fill,
        pattern: state.pattern,
        color: state.fg,
      });
      pushHistory();
      invalidate();
    },
  };
}
