// PicoPaint - experimental 8-color palette for the prototype.
// The pixel buffer stores an index into this palette (0 = white/paper).

export const COLORS = [
  { id: 'white', name: '흰색', hex: '#ffffff', rgb: [255, 255, 255] },
  { id: 'black', name: '검정', hex: '#000000', rgb: [0, 0, 0] },
  { id: 'red', name: '빨강', hex: '#d62828', rgb: [214, 40, 40] },
  { id: 'orange', name: '주황', hex: '#f77f00', rgb: [247, 127, 0] },
  { id: 'yellow', name: '노랑', hex: '#f4d000', rgb: [244, 208, 0] },
  { id: 'green', name: '초록', hex: '#2a9d3f', rgb: [42, 157, 63] },
  { id: 'blue', name: '파랑', hex: '#2457c5', rgb: [36, 87, 197] },
  { id: 'purple', name: '보라', hex: '#7b3fb5', rgb: [123, 63, 181] },
];

export const WHITE = 0;
export const BLACK = 1;

export const PALETTE_RGB = COLORS.map((color) => color.rgb);

const BY_ID = new Map(COLORS.map((color, index) => [color.id, index]));

export function colorIndex(id) {
  return BY_ID.get(id) ?? BLACK;
}

export function colorAt(index) {
  return COLORS[index] ?? COLORS[WHITE];
}

export function colorHex(index) {
  return colorAt(index).hex;
}
