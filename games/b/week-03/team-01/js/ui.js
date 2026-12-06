// PicoPaint - palettes, menus, dialogs and status bar

import { state, BRUSH_SIZES } from './state.js';
import { PATTERNS } from './patterns.js';
import { COLORS, colorAt } from './palette.js';
import { TOOLS } from './tools.js';
import { canUndo, canRedo } from './history.js';

const PATTERN_BY_ID = new Map(PATTERNS.map((pattern) => [pattern.id, pattern]));

const ICONS = {
  select:
    '<rect x="2.5" y="2.5" width="11" height="11" stroke-dasharray="2 2"/><rect x="1.4" y="1.4" width="2" height="2" fill="currentColor" stroke="none"/><rect x="12.6" y="1.4" width="2" height="2" fill="currentColor" stroke="none"/><rect x="1.4" y="12.6" width="2" height="2" fill="currentColor" stroke="none"/><rect x="12.6" y="12.6" width="2" height="2" fill="currentColor" stroke="none"/>',
  hand:
    '<path d="M6 8.5V5a1 1 0 0 1 2 0v3"/><path d="M8 8V3.5a1 1 0 0 1 2 0V8"/><path d="M10 8V4.5a1 1 0 0 1 2 0V8"/><path d="M12 8V6.5a1 1 0 0 1 2 0V11c0 2.2-1.8 4-4 4H9c-1.2 0-2.2-.6-2.9-1.7L4 10a1 1 0 0 1 1.6-1.2L7 10.5"/>',
  bucket:
    '<path d="M2.7 6.4 8 1.9l5.3 5.2-4.1 4.1a1.7 1.7 0 0 1-2.4 0L2.7 7.5V6.4Z"/><path d="M12.8 10.4c1 1.1 1.7 1.9 1.7 2.7a1.7 1.7 0 1 1-3.4 0c0-.8.7-1.6 1.7-2.7Z"/><path d="M4.7 8h6"/>',
  pen:
    '<path d="M2.8 13.2 4 10l7.6-7.6 2 2L6 12l-3.2 1.2Z"/><path d="m10.4 3.6 2 2"/>',
  eraser:
    '<path d="m3.2 10.7 5.6-5.6a1.2 1.2 0 0 1 1.7 0l2.4 2.4a1.2 1.2 0 0 1 0 1.7l-4 3.9H5.2l-2-2a1.2 1.2 0 0 1 0-1.7Z"/><path d="m7.7 6.2 3.9 3.9"/><path d="M4 14.5h9"/>',
  spray:
    '<path d="M5 6h5v8H5z"/><path d="M7 6V3.5h2V6"/><circle cx="12.4" cy="3" r=".8" fill="currentColor" stroke="none"/><circle cx="14" cy="5" r=".8" fill="currentColor" stroke="none"/><circle cx="12.4" cy="7" r=".8" fill="currentColor" stroke="none"/><circle cx="14" cy="9" r=".8" fill="currentColor" stroke="none"/><circle cx="12.4" cy="11" r=".8" fill="currentColor" stroke="none"/>',
  line:
    '<path d="M3 13 13 3"/><rect x="1.8" y="11.8" width="2.4" height="2.4" fill="currentColor" stroke="none"/><rect x="11.8" y="1.8" width="2.4" height="2.4" fill="currentColor" stroke="none"/>',
  rect: '<rect x="3.5" y="3.5" width="9" height="9"/>',
  ellipse: '<ellipse cx="8" cy="8" rx="5.5" ry="4.5"/>',
  text: '<path d="M3 3h10M8 3v10M5.5 13h5"/>',
};

let handlers = null;
let toolsEl = null;
let patternsEl = null;
let colorsEl = null;
let sizesEl = null;
let statusTool = null;
let statusCoords = null;
let statusZoom = null;
let lastPoint = null;
let helpDialog = null;
let aboutDialog = null;
let textDialog = null;
let textInput = null;
let textSize = null;
let pendingTextPoint = null;

function svgIcon(id) {
  return `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">${ICONS[id]}</svg>`;
}

export function initUI(api) {
  handlers = api;
  toolsEl = document.getElementById('tools');
  patternsEl = document.getElementById('patterns');
  colorsEl = document.getElementById('colors');
  sizesEl = document.getElementById('sizes');
  statusTool = document.getElementById('status-tool');
  statusCoords = document.getElementById('status-coords');
  statusZoom = document.getElementById('status-zoom');

  buildTools();
  buildColors();
  buildSizes();
  buildPatterns();
  wireMenus();
  wireDialogs();
  refreshUI();
  refreshStatus();
}

function buildTools() {
  for (const tool of TOOLS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tool-button';
    button.dataset.tool = tool.id;
    button.title = `${tool.name} (${tool.key.toUpperCase()})`;
    button.setAttribute('aria-label', tool.name);
    button.setAttribute('aria-pressed', 'false');
    button.innerHTML = svgIcon(tool.id);
    button.addEventListener('click', () => handlers.selectTool(tool.id));
    toolsEl.appendChild(button);
  }
}

function buildColors() {
  for (const color of COLORS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'color-button';
    button.dataset.color = color.id;
    button.title = color.name;
    button.style.backgroundColor = color.hex;
    button.setAttribute('role', 'radio');
    button.setAttribute('aria-checked', 'false');
    button.setAttribute('aria-label', `${color.name} 색`);
    button.addEventListener('click', () => handlers.selectColor(color.id));
    colorsEl.appendChild(button);
  }
}

function buildSizes() {
  for (const size of BRUSH_SIZES) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'size-button';
    button.dataset.size = String(size);
    button.title = `${size}px`;
    button.textContent = String(size);
    button.setAttribute('role', 'radio');
    button.setAttribute('aria-checked', 'false');
    button.setAttribute('aria-label', `${size}픽셀 굵기`);
    button.addEventListener('click', () => handlers.selectSize(size));
    sizesEl.appendChild(button);
  }
}

function paintPatternSwatch(button, pattern) {
  const canvas = button.querySelector('canvas');
  if (!canvas) return;

  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(8, 8);
  const [r, g, b] = colorAt(state.ink).rgb;

  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const index = (y * 8 + x) * 4;
      const on = pattern.bits[y][x];
      image.data[index] = on ? r : 255;
      image.data[index + 1] = on ? g : 255;
      image.data[index + 2] = on ? b : 255;
      image.data[index + 3] = 255;
    }
  }

  ctx.putImageData(image, 0, 0);
}

function buildPatterns() {
  for (const pattern of PATTERNS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pattern-button';
    button.dataset.pattern = pattern.id;
    button.title = pattern.name;
    button.setAttribute('role', 'radio');
    button.setAttribute('aria-checked', 'false');
    button.setAttribute('aria-label', `${pattern.name} 패턴`);

    const canvas = document.createElement('canvas');
    canvas.width = 8;
    canvas.height = 8;
    button.appendChild(canvas);
    paintPatternSwatch(button, pattern);
    button.addEventListener('click', () => handlers.selectPattern(pattern.id));
    patternsEl.appendChild(button);
  }
}

export function closeMenus() {
  document.querySelectorAll('[data-menu].open').forEach((menu) => {
    menu.classList.remove('open');
    const button = menu.querySelector('.menu-button');
    if (button) button.setAttribute('aria-expanded', 'false');
  });
}

export function isMenuOpen() {
  return Boolean(document.querySelector('[data-menu].open'));
}

function openMenu(menu, focusFirst) {
  closeMenus();
  menu.classList.add('open');
  const button = menu.querySelector('.menu-button');
  if (button) button.setAttribute('aria-expanded', 'true');
  if (focusFirst) {
    const first = menu.querySelector('.menu-popup button:not(:disabled)');
    if (first) first.focus();
  }
}

function wireMenus() {
  document.querySelectorAll('[data-menu]').forEach((menu) => {
    const button = menu.querySelector('.menu-button');
    const popup = menu.querySelector('.menu-popup');

    button.addEventListener('click', (event) => {
      event.stopPropagation();
      if (menu.classList.contains('open')) {
        closeMenus();
      } else {
        openMenu(menu, false);
      }
    });

    button.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openMenu(menu, true);
      }
    });

    popup.addEventListener('keydown', (event) => {
      const items = Array.from(
        popup.querySelectorAll('button:not(:disabled)'),
      );
      const index = items.indexOf(document.activeElement);

      if (event.key === 'ArrowDown') {
        event.preventDefault();
        items[(index + 1) % items.length]?.focus();
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        items[(index - 1 + items.length) % items.length]?.focus();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        closeMenus();
        button.focus();
      } else if (event.key === 'Tab') {
        closeMenus();
      }
    });

    popup.querySelectorAll('[data-action]').forEach((item) => {
      item.addEventListener('click', () => {
        const action = item.dataset.action;
        closeMenus();
        handlers.runAction(action);
      });
    });

    popup.querySelectorAll('[data-zoom]').forEach((item) => {
      item.addEventListener('click', () => {
        closeMenus();
        handlers.setZoom(Number(item.dataset.zoom));
      });
    });
  });

  document.addEventListener('click', (event) => {
    if (!event.target.closest('[data-menu]')) closeMenus();
  });
}

function wireDialogs() {
  helpDialog = document.getElementById('help-dialog');
  aboutDialog = document.getElementById('about-dialog');
  textDialog = document.getElementById('text-dialog');
  textInput = document.getElementById('text-input');
  textSize = document.getElementById('text-size');
  const textForm = document.getElementById('text-form');

  document.querySelectorAll('[data-close-dialog]').forEach((button) => {
    button.addEventListener('click', () => {
      const dialog = button.closest('dialog');
      if (dialog) dialog.close();
    });
  });

  textForm?.addEventListener('submit', (event) => {
    event.preventDefault();
    const value = textInput.value;
    if (!value.trim() || !pendingTextPoint) {
      textInput.focus();
      return;
    }

    handlers.insertText(
      pendingTextPoint,
      value,
      Number(textSize.value) || 24,
    );
    pendingTextPoint = null;
    textDialog.close();
  });

  textInput?.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      textForm.requestSubmit();
    }
  });
}

export function openTextDialog(point) {
  if (!textDialog) return;
  pendingTextPoint = { x: point.x, y: point.y };
  textInput.value = '';
  textDialog.showModal();
  textInput.focus();
}

export function refreshUI() {
  document.querySelectorAll('.tool-button').forEach((button) => {
    const active = button.dataset.tool === state.tool;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });

  document.querySelectorAll('.color-button').forEach((button) => {
    const active = button.dataset.color === colorAt(state.ink).id;
    button.classList.toggle('active', active);
    button.setAttribute('aria-checked', String(active));
  });

  document.querySelectorAll('.size-button').forEach((button) => {
    const active = Number(button.dataset.size) === state.brushSize;
    button.classList.toggle('active', active);
    button.setAttribute('aria-checked', String(active));
  });

  document.querySelectorAll('.pattern-button').forEach((button) => {
    const active = button.dataset.pattern === state.patternId;
    button.classList.toggle('active', active);
    button.setAttribute('aria-checked', String(active));

    const pattern = PATTERN_BY_ID.get(button.dataset.pattern);
    if (pattern) paintPatternSwatch(button, pattern);
  });

  document
    .querySelectorAll('[data-action="undo"]')
    .forEach((item) => (item.disabled = !canUndo()));
  document
    .querySelectorAll('[data-action="redo"]')
    .forEach((item) => (item.disabled = !canRedo()));
  document
    .querySelectorAll('[data-action="deselect"]')
    .forEach((item) => (item.disabled = !state.selection));
  document
    .querySelectorAll('[data-action="delete-selection"]')
    .forEach((item) => (item.disabled = !state.selection));
}

export function openDialog(id) {
  const dialog = id === 'about' ? aboutDialog : helpDialog;
  if (dialog) dialog.showModal();
}

export function patternAt(index) {
  return PATTERNS[index] ?? null;
}

export function setCoords(point) {
  lastPoint = point;
  refreshStatus();
}

export function clearCoords() {
  lastPoint = null;
  refreshStatus();
}

export function refreshStatus() {
  if (!statusTool) return;

  const tool = TOOLS.find((item) => item.id === state.tool);
  statusTool.textContent = tool ? tool.name : state.tool;

  if (lastPoint) {
    statusCoords.textContent = `${lastPoint.x}, ${lastPoint.y}`;
  } else {
    statusCoords.textContent = '—, —';
  }

  statusZoom.textContent = `${state.zoom * 100}%`;
}
