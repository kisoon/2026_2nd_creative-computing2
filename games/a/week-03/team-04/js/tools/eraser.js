// picopaint — eraser tool

import { state } from '../state.js';
import { mctx, drawLine, pushHistory, invalidate, effectiveWidth } from '../canvas.js';

function size() {
  return Math.max(2, effectiveWidth() * 3);
}

export default {
  cursor: 'cell',

  down(pt) {
    state.drawing = true;
    state.last = pt;
    drawLine(mctx, pt.x, pt.y, pt.x, pt.y, size(), state.bg);
    invalidate();
  },

  move(pt) {
    if (!state.drawing) return;
    drawLine(mctx, state.last.x, state.last.y, pt.x, pt.y, size(), state.bg);
    state.last = pt;
    invalidate();
  },

  up() {
    if (!state.drawing) return;
    state.drawing = false;
    pushHistory();
  },
};
