// picopaint — colour handling

import { state } from './state.js';

export const PALETTE = [
  { name: 'Black', hex: '#000000' },
  { name: 'White', hex: '#ffffff' },
  { name: 'Red', hex: '#ff3b30' },
  { name: 'Orange', hex: '#ff9500' },
  { name: 'Green', hex: '#34c759' },
  { name: 'Blue', hex: '#007aff' },
];

/** Colours assigned to detected voices, in order. */
export const VOICE_COLORS = ['#ff3b30', '#ff9500', '#34c759', '#007aff'];

export function normalizeHex(hex) {
  if (typeof hex !== 'string') return '#000000';
  let h = hex.trim().toLowerCase();
  if (h[0] === '#') h = h.slice(1);
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}$/.test(h)) return '#000000';
  return `#${h}`;
}

export function hexToRgb(hex) {
  const h = normalizeHex(hex).slice(1);
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16),
  };
}

export function rgbToHex(r, g, b) {
  const to = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

function emitColors(source) {
  document.dispatchEvent(new CustomEvent('picopaint:color', {
    detail: { fg: state.fg, bg: state.bg, source },
  }));
}

export function setFg(hex, source = 'manual') {
  const next = normalizeHex(hex);
  if (state.fg === next) return;
  state.fg = next;
  emitColors(source);
}

export function setBg(hex, source = 'manual') {
  const next = normalizeHex(hex);
  if (state.bg === next) return;
  state.bg = next;
  emitColors(source);
}
