// picopaint — 8x8 dithering patterns (two-colour: fg ink on bg paper)

import { hexToRgb } from './color.js';

const DEFS = [
  { key: 'white',      name: 'Blank',        fn: () => false },
  { key: 'gray25',     name: 'Dither 25%',   fn: (x, y) => x % 2 === 0 && y % 2 === 0 },
  { key: 'gray50',     name: 'Dither 50%',   fn: (x, y) => (x + y) % 2 === 0 },
  { key: 'gray75',     name: 'Dither 75%',   fn: (x, y) => !(x % 2 === 0 && y % 2 === 0) },
  { key: 'black',      name: 'Solid',        fn: () => true },
  { key: 'horizontal', name: 'Horizontal',   fn: (x, y) => y % 4 === 0 },
  { key: 'vertical',   name: 'Vertical',     fn: (x, y) => x % 4 === 0 },
  { key: 'diagDown',   name: 'Diagonal \\',  fn: (x, y) => (x + y) % 4 === 0 },
  { key: 'diagUp',     name: 'Diagonal /',   fn: (x, y) => ((x - y) % 4 + 4) % 4 === 0 },
  { key: 'cross',      name: 'Cross-hatch',  fn: (x, y) => (x + y) % 4 === 0 || ((x - y) % 4 + 4) % 4 === 0 },
];

export const PATTERNS = DEFS.map((d) => ({ key: d.key, name: d.name }));

const dataCache = new Map();
const tileCache = new Map();
const styleCache = new Map();

/** Uint8Array(64), 1 = ink (fg), 0 = paper (bg). */
export function getPatternData(key) {
  if (!dataCache.has(key)) {
    const def = DEFS.find((d) => d.key === key) || DEFS[0];
    const data = new Uint8Array(64);
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        data[y * 8 + x] = def.fn(x, y) ? 1 : 0;
      }
    }
    dataCache.set(key, data);
  }
  return dataCache.get(key);
}

/** 8x8 canvas tile painted with the given ink/paper colours. */
export function getPatternTile(key, fg = '#000000', bg = '#ffffff') {
  const cacheKey = `${key}|${fg}|${bg}`;
  if (!tileCache.has(cacheKey)) {
    const canvas = document.createElement('canvas');
    canvas.width = 8;
    canvas.height = 8;
    const ctx = canvas.getContext('2d');
    const data = getPatternData(key);
    const ink = hexToRgb(fg);
    const paper = hexToRgb(bg);
    const img = ctx.createImageData(8, 8);
    for (let i = 0; i < 64; i++) {
      const c = data[i] ? ink : paper;
      img.data[i * 4] = c.r;
      img.data[i * 4 + 1] = c.g;
      img.data[i * 4 + 2] = c.b;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    tileCache.set(cacheKey, canvas);
  }
  return tileCache.get(cacheKey);
}

/** CanvasPattern for the given key and colours, created lazily. */
export function patternStyle(ctx, key, fg = '#000000', bg = '#ffffff') {
  const cacheKey = `${key}|${fg}|${bg}`;
  if (!styleCache.has(cacheKey)) {
    styleCache.set(cacheKey, ctx.createPattern(getPatternTile(key, fg, bg), 'repeat'));
  }
  return styleCache.get(cacheKey);
}
