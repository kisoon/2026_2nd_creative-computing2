// PicoPaint - global constants and application state

export const W = 576;
export const H = 720;

// Experimental brush sizes for the prototype.
export const BRUSH_SIZES = [1, 3, 6, 10];

export const state = {
  tool: 'pen',                  // active tool id from tools.js
  patternId: 'black',           // active fill pattern id from patterns.js
  ink: 1,                       // palette index (1 = black)
  brushSize: 1,                 // 1 | 3 | 6 | 10
  buffer: new Uint8Array(W * H), // palette index per pixel (0 = white/paper)
  selection: null,              // { x, y, w, h } | null
  zoom: 1,                      // 1 | 2
  dirty: false,                 // unsaved changes
  history: {
    past: [],
    future: [],
    limit: 30,
  },
};
