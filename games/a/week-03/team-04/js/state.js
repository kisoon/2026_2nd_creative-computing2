// picopaint — shared application state

export const C = {
  WIDTH: 576,
  HEIGHT: 720,
  BG: '#ffffff',
  FG: '#000000',
};

export const state = {
  tool: 'pen',
  pattern: 'gray50',
  lineWidth: 1,
  fill: false,

  fg: '#000000',
  bg: '#ffffff',

  drawing: false,
  start: { x: 0, y: 0 },
  last: { x: 0, y: 0 },

  pointer: { x: 0, y: 0, inside: false },

  selection: null,   // { x, y, w, h }
  marquee: null,     // { x0, y0, x1, y1 } while dragging a new selection
  moving: null,      // { canvas, x, y, offX, offY, moved, origin }
  preview: null,     // { type, x0, y0, x1, y1 }
  clipboard: null,   // ImageData
  pan: null,         // { sx, sy, left, top }

  audio: {
    enabled: false,
    status: 'off',   // 'off' | 'starting' | 'on' | 'error'
    level: 0,        // 0..1 smoothed loudness
    width: 1,        // 1..16, driven by volume
    blow: 0,         // 0..1 blow intensity
    voiceIndex: -1,
    color: null,
    info: '',
  },

  camera: {
    enabled: false,
    status: 'off',   // 'off' | 'starting' | 'on' | 'error'
    hand: null,      // { x, y, r } in canvas coordinates
    wiping: false,
  },

  dirty: true,
};

export const TOOL_LIST = [
  { id: 'select', label: 'Select', key: 'V' },
  { id: 'hand', label: 'Hand', key: 'H' },
  { id: 'bucket', label: 'Paint Bucket', key: 'G' },
  { id: 'pen', label: 'Pen', key: 'P' },
  { id: 'eraser', label: 'Eraser', key: 'E' },
  { id: 'line', label: 'Line', key: 'L' },
  { id: 'rect', label: 'Rectangle', key: 'R' },
  { id: 'oval', label: 'Oval', key: 'O' },
];
