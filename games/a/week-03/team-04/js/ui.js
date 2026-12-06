// picopaint — toolbar / palette UI

import { state, TOOL_LIST } from './state.js';
import { PATTERNS, getPatternTile } from './patterns.js';
import { PALETTE, VOICE_COLORS, setFg } from './color.js';
import { getTool } from './tools/index.js';
import { invalidate, clearCanvas } from './canvas.js';

const ICONS = {
  select: `<svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="2.5" y="2.5" width="11" height="11" stroke-dasharray="2 2"/></svg>`,
  hand: `<svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8V4.8a1 1 0 0 1 2 0V8"/><path d="M7 7.5V3.6a1 1 0 0 1 2 0V8"/><path d="M9 7.8V4.4a1 1 0 0 1 2 0v5.3c0 2.6-1.7 4.3-4.2 4.3-1.7 0-3.1-.9-3.9-2.3L1.8 9.5a1.05 1.05 0 0 1 1.8-1.1L5 9.6"/></svg>`,
  bucket: `<svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"><path d="M3.2 6.4 7.6 2l5.1 5.1-4.4 4.4z"/><path d="M12.9 9.6c.8 1 1.3 1.8 1.3 2.3a1.3 1.3 0 0 1-2.6 0c0-.5.5-1.3 1.3-2.3z"/></svg>`,
  pen: `<svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"><path d="M2.5 13.5 12 4l-1.5-1.5L2.5 12z"/><path d="M8.8 4.7l2.5 2.5"/></svg>`,
  eraser: `<svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"><path d="M2.5 10.5 8.5 4.5l4 4-4.5 4.5H5z"/><path d="M2 13.5h12"/></svg>`,
  line: `<svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M2.5 13.5 13.5 2.5"/></svg>`,
  rect: `<svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="2.5" y="3.5" width="11" height="9"/></svg>`,
  oval: `<svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2"><ellipse cx="8" cy="8" rx="5.5" ry="4.5"/></svg>`,
};

const patternCanvases = new Map();

export function initUI() {
  const toolbar = document.getElementById('toolbar');

  TOOL_LIST.forEach((t) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tool';
    btn.dataset.tool = t.id;
    btn.title = `${t.label} (${t.key})`;
    btn.innerHTML = ICONS[t.id] || '';
    btn.addEventListener('click', () => selectTool(t.id));
    toolbar.appendChild(btn);
  });

  const widths = document.getElementById('lineWidths');
  [1, 2, 3, 4].forEach((n) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wbtn';
    btn.dataset.width = String(n);
    btn.title = `Line width ${n}`;
    btn.innerHTML = `<span class="bar" style="height:${n}px"></span>`;
    btn.addEventListener('click', () => {
      state.lineWidth = n;
      syncUI();
    });
    widths.appendChild(btn);
  });

  const patterns = document.getElementById('patterns');
  PATTERNS.forEach((p) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'swatch';
    btn.dataset.pattern = p.key;
    btn.title = p.name;

    const canvas = document.createElement('canvas');
    canvas.width = 8;
    canvas.height = 8;
    patternCanvases.set(p.key, canvas);
    canvas.getContext('2d').drawImage(getPatternTile(p.key, state.fg, state.bg), 0, 0);
    btn.appendChild(canvas);

    btn.addEventListener('click', () => {
      state.pattern = p.key;
      syncUI();
      invalidate();
    });
    patterns.appendChild(btn);
  });

  const colors = document.getElementById('colors');
  PALETTE.forEach((c) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'color-swatch';
    btn.dataset.color = c.hex;
    btn.title = c.name;
    btn.style.background = c.hex;
    btn.addEventListener('click', () => {
      setFg(c.hex, 'palette');
      syncUI();
      invalidate();
    });
    colors.appendChild(btn);
  });

  document.getElementById('fillToggle').addEventListener('click', () => {
    state.fill = !state.fill;
    syncUI();
  });

  const voices = document.getElementById('voiceSlots');
  VOICE_COLORS.forEach((color, i) => {
    const slot = document.createElement('span');
    slot.className = 'voice-slot';
    slot.style.background = color;
    slot.title = `Voice ${String.fromCharCode(65 + i)}`;
    voices.appendChild(slot);
  });

  document.getElementById('clearBtn').addEventListener('click', () => {
    clearCanvas();
  });

  document.addEventListener('picopaint:color', () => {
    refreshPatternTiles();
    syncUI();
    invalidate();
  });

  syncUI();
}

function refreshPatternTiles() {
  patternCanvases.forEach((canvas, key) => {
    const g = canvas.getContext('2d');
    g.clearRect(0, 0, 8, 8);
    g.drawImage(getPatternTile(key, state.fg, state.bg), 0, 0);
  });
}

/**
 * Switch tools. Leaving the marquee tool drops the selection, matching
 * MacPaint's "click elsewhere to commit" behavior.
 */
export function selectTool(id) {
  if (id !== 'select' && !state.moving && !state.drawing) {
    state.selection = null;
    state.marquee = null;
  }
  state.tool = id;
  syncUI();
  invalidate();
}

export function syncUI() {
  document.querySelectorAll('[data-tool]').forEach((el) => {
    el.classList.toggle('active', el.dataset.tool === state.tool);
  });

  document.querySelectorAll('[data-pattern]').forEach((el) => {
    el.classList.toggle('active', el.dataset.pattern === state.pattern);
  });

  document.querySelectorAll('[data-width]').forEach((el) => {
    el.classList.toggle('active', Number(el.dataset.width) === state.lineWidth);
  });

  document.querySelectorAll('[data-color]').forEach((el) => {
    el.classList.toggle('active', el.dataset.color === state.fg);
  });

  document.getElementById('fillToggle').classList.toggle('active', state.fill);

  const board = document.getElementById('board');
  board.style.cursor = getTool(state.tool).cursor || 'default';
}

export function setCoords(x, y) {
  document.getElementById('coords').textContent = `${x}, ${y}`;
}

export function cyclePattern(dir) {
  const i = PATTERNS.findIndex((p) => p.key === state.pattern);
  const next = (i + dir + PATTERNS.length) % PATTERNS.length;
  state.pattern = PATTERNS[next].key;
  syncUI();
  invalidate();
}
