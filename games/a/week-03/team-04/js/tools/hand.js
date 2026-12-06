// picopaint — hand (pan) tool

import { state } from '../state.js';

export default {
  cursor: 'grab',

  down(pt, ev) {
    const viewport = document.getElementById('viewport');
    state.pan = {
      sx: ev.clientX,
      sy: ev.clientY,
      left: viewport.scrollLeft,
      top: viewport.scrollTop,
    };
    document.getElementById('board').style.cursor = 'grabbing';
  },

  move(pt, ev) {
    if (!state.pan) return;
    const viewport = document.getElementById('viewport');
    viewport.scrollLeft = state.pan.left - (ev.clientX - state.pan.sx);
    viewport.scrollTop = state.pan.top - (ev.clientY - state.pan.sy);
  },

  up() {
    state.pan = null;
    document.getElementById('board').style.cursor = 'grab';
  },
};
