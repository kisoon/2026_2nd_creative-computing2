// picopaint — pen tool

import { state } from '../state.js';
import { mctx, drawLine, pushHistory, invalidate, effectiveWidth } from '../canvas.js';

export default {
  cursor: 'crosshair',

  down(pt) {
    state.drawing = true;
    state.last = pt;
    drawLine(mctx, pt.x, pt.y, pt.x, pt.y, effectiveWidth(), state.fg);
    invalidate();
  },

  move(pt) {
    if (!state.drawing) return;
    drawLine(mctx, state.last.x, state.last.y, pt.x, pt.y, effectiveWidth(), state.fg);
    state.last = pt;
    invalidate();
  },

  up() {
    if (!state.drawing) return;
    state.drawing = false;
    pushHistory();
  },
};
