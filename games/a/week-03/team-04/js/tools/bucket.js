// picopaint — paint bucket tool

import { state } from '../state.js';
import { floodFill, pushHistory } from '../canvas.js';

export default {
  cursor: 'crosshair',

  down(pt) {
    if (floodFill(pt.x, pt.y, state.pattern)) {
      pushHistory();
    }
  },

  move() {},
  up() {},
};
