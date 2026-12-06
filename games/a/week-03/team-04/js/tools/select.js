// picopaint — marquee selection / move tool

import { C, state } from '../state.js';
import { mctx, pushHistory, invalidate } from '../canvas.js';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function inside(pt, r) {
  return pt.x >= r.x && pt.x < r.x + r.w && pt.y >= r.y && pt.y < r.y + r.h;
}

function normalize(x0, y0, x1, y1) {
  return {
    x: Math.min(x0, x1),
    y: Math.min(y0, y1),
    w: Math.abs(x1 - x0) + 1,
    h: Math.abs(y1 - y0) + 1,
  };
}

export default {
  cursor: 'crosshair',

  down(pt) {
    const sel = state.selection;

    if (sel && inside(pt, sel)) {
      const data = mctx.getImageData(sel.x, sel.y, sel.w, sel.h);
      const canvas = document.createElement('canvas');
      canvas.width = sel.w;
      canvas.height = sel.h;
      canvas.getContext('2d').putImageData(data, 0, 0);

      state.moving = {
        canvas,
        x: sel.x,
        y: sel.y,
        offX: pt.x - sel.x,
        offY: pt.y - sel.y,
        moved: false,
        origin: { ...sel },
      };
      state.drawing = true;
      invalidate();
      return;
    }

    state.selection = null;
    state.marquee = { x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y };
    state.drawing = true;
    invalidate();
  },

  move(pt) {
    if (state.moving) {
      const m = state.moving;

      if (!m.moved) {
        mctx.fillStyle = state.bg;
        mctx.fillRect(m.origin.x, m.origin.y, m.origin.w, m.origin.h);        m.moved = true;
      }

      m.x = clamp(Math.round(pt.x - m.offX), 0, C.WIDTH - m.canvas.width);
      m.y = clamp(Math.round(pt.y - m.offY), 0, C.HEIGHT - m.canvas.height);
      invalidate();
      return;
    }

    if (state.marquee) {
      state.marquee.x1 = pt.x;
      state.marquee.y1 = pt.y;
      invalidate();
    }
  },

  up() {
    if (state.moving) {
      const m = state.moving;

      if (m.moved) {
        mctx.drawImage(m.canvas, m.x, m.y);
        state.selection = { x: m.x, y: m.y, w: m.canvas.width, h: m.canvas.height };
        pushHistory();
      }

      state.moving = null;
      state.drawing = false;
      invalidate();
      return;
    }

    if (state.marquee) {
      const r = normalize(
        state.marquee.x0,
        state.marquee.y0,
        state.marquee.x1,
        state.marquee.y1,
      );
      state.marquee = null;
      state.drawing = false;
      state.selection = r.w > 2 && r.h > 2 ? r : null;
      invalidate();
    }
  },
};
