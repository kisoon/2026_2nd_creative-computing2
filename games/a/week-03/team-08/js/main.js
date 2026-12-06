// PicoPaint — bootstrap, UI wiring, menus, pointer input, keyboard shortcuts.

import {
  W,
  H,
  state,
  dom,
  initDom,
  checkpoint,
  undo,
  redo,
  canUndo,
  canRedo,
  clearHistory,
  historyDepth,
} from './state.js';
import { PATTERNS, patternDataURL } from './patterns.js';
import { tools, clearOverlay, redrawSelection } from './tools.js';
import { invert } from './filters.js';
import { createWebcamBrush } from './webcam.js';

initDom();

const helpDialog = document.getElementById('helpDialog');
const shapeFillInput = document.getElementById('shapeFill');
const sizeLabel = document.getElementById('sizeLabel');
const brushSizeInput = document.getElementById('brushSize');
const sizeValue = document.getElementById('sizeValue');

let pointerId = null;
let pointerActive = false;

/* ── patterns ────────────────────────────────────────────── */

for (const pattern of PATTERNS) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'swatch';
  button.dataset.pattern = pattern.id;
  button.title = pattern.label;
  button.setAttribute('aria-label', `패턴: ${pattern.label}`);
  button.setAttribute('aria-pressed', String(pattern.id === state.patternId));
  button.style.backgroundImage = `url(${patternDataURL(pattern.id)})`;
  button.addEventListener('click', () => {
    state.patternId = pattern.id;
    updatePatternUI();
  });
  dom.patterns.appendChild(button);
}

function updatePatternUI() {
  document.querySelectorAll('.swatch').forEach((button) => {
    button.setAttribute(
      'aria-pressed',
      String(button.dataset.pattern === state.patternId)
    );
  });
}

/* ── tool switching ──────────────────────────────────────── */

function setTool(name, shape) {
  tools[state.tool]?.cancel?.();

  state.tool = name;
  if (shape) state.shape = shape;

  if (name !== 'select') {
    state.selection = null;
    state.float = null;
  }

  clearOverlay();
  if (name === 'select') redrawSelection();

  dom.overlay.style.cursor = tools[name]?.cursor || 'crosshair';
  updateToolUI();
  updateSizeUI();
}

function updateToolUI() {
  document.querySelectorAll('[data-tool]').forEach((button) => {
    button.setAttribute(
      'aria-pressed',
      String(button.dataset.tool === state.tool)
    );
  });
  document.querySelectorAll('[data-shape]').forEach((button) => {
    button.setAttribute(
      'aria-pressed',
      String(
        state.tool === 'shape' && button.dataset.shape === state.shape
      )
    );
  });
}

document.querySelectorAll('[data-tool]').forEach((button) => {
  button.addEventListener('click', () => setTool(button.dataset.tool));
});

document.querySelectorAll('[data-shape]').forEach((button) => {
  button.addEventListener('click', () =>
    setTool('shape', button.dataset.shape)
  );
});

shapeFillInput.addEventListener('change', () => {
  state.shapeFill = shapeFillInput.checked;
});

/* ── brush / eraser size ─────────────────────────────────── */

function activeBrushSize() {
  return state.tool === 'eraser' ? state.eraserSize : state.penSize;
}

function setActiveBrushSize(size) {
  const next = Math.max(1, Math.min(100, Math.round(size)));
  if (state.tool === 'eraser') state.eraserSize = next;
  else state.penSize = next;
  updateSizeUI();
}

function updateSizeUI() {
  const size = activeBrushSize();
  const eraser = state.tool === 'eraser';

  brushSizeInput.value = String(size);
  brushSizeInput.setAttribute(
    'aria-label',
    eraser ? '지우개 크기 1~100픽셀' : '브러시 크기 1~100픽셀'
  );
  sizeValue.textContent = `${size}px`;
  if (sizeLabel) sizeLabel.textContent = eraser ? '지우개' : '브러시';
}

brushSizeInput.addEventListener('input', () => {
  setActiveBrushSize(Number(brushSizeInput.value));
});

function stepBrushSize(direction, largeStep) {
  const step = largeStep ? 10 : 1;
  setActiveBrushSize(activeBrushSize() + direction * step);
}

/* ── pointer input ───────────────────────────────────────── */

function pointFromEvent(event) {
  const rect = dom.overlay.getBoundingClientRect();
  const x = Math.floor(((event.clientX - rect.left) * W) / rect.width);
  const y = Math.floor(((event.clientY - rect.top) * H) / rect.height);
  return {
    x: Math.max(0, Math.min(W - 1, x)),
    y: Math.max(0, Math.min(H - 1, y)),
  };
}

dom.overlay.addEventListener('pointerdown', (event) => {
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  closeMenus();
  event.preventDefault();

  pointerId = event.pointerId;
  pointerActive = true;
  try {
    dom.overlay.setPointerCapture(event.pointerId);
  } catch {
    /* capture is best-effort */
  }

  tools[state.tool]?.down?.(pointFromEvent(event), event);
});

dom.overlay.addEventListener('pointermove', (event) => {
  const p = pointFromEvent(event);
  if (pointerActive && event.pointerId === pointerId) {
    tools[state.tool]?.move?.(p, event);
  } else {
    tools[state.tool]?.hover?.(p, event);
  }
});

function endPointer(event) {
  if (event.pointerId !== pointerId) return;
  const p = pointFromEvent(event);
  pointerActive = false;
  pointerId = null;
  tools[state.tool]?.up?.(p, event);
}

dom.overlay.addEventListener('pointerup', endPointer);

dom.overlay.addEventListener('pointercancel', (event) => {
  if (pointerId !== null && event.pointerId !== pointerId) return;
  pointerActive = false;
  pointerId = null;
  tools[state.tool]?.cancel?.();
});

dom.overlay.addEventListener('pointerleave', () => {
  if (!pointerActive && state.tool === 'liquify') clearOverlay();
});

/* ── menus ───────────────────────────────────────────────── */

function closeMenus() {
  document.querySelectorAll('.menu.open').forEach((menu) => {
    menu.classList.remove('open');
    menu
      .querySelector('.menu-trigger')
      .setAttribute('aria-expanded', 'false');
  });
}

document.querySelectorAll('.menu-trigger').forEach((trigger) => {
  trigger.addEventListener('click', (event) => {
    event.stopPropagation();
    const menu = trigger.parentElement;
    const wasOpen = menu.classList.contains('open');
    closeMenus();
    if (wasOpen) return;

    menu.classList.add('open');
    trigger.setAttribute('aria-expanded', 'true');
    updateActionState();
  });
});

document.addEventListener('pointerdown', (event) => {
  if (!event.target.closest('.menu')) closeMenus();
});

document.querySelectorAll('[data-action]').forEach((button) => {
  button.addEventListener('click', () => {
    const action = button.dataset.action;
    closeMenus();
    handleAction(action);
  });
});

function updateActionState() {
  document.querySelectorAll('[data-action="undo"]').forEach((button) => {
    button.disabled = !canUndo();
  });
  document.querySelectorAll('[data-action="redo"]').forEach((button) => {
    button.disabled = !canRedo();
  });
  document.querySelectorAll('[data-action="deselect"]').forEach((button) => {
    button.disabled = !state.selection;
  });
  document
    .querySelectorAll('[data-action="delete-selection"]')
    .forEach((button) => {
      button.disabled = !state.selection;
    });
}

window.addEventListener('picopaint:history', updateActionState);

function handleAction(action) {
  switch (action) {
    case 'new':
      newDocument();
      break;
    case 'export':
      exportPNG();
      break;
    case 'undo':
      doUndo();
      break;
    case 'redo':
      doRedo();
      break;
    case 'deselect':
      deselect();
      break;
    case 'delete-selection':
      deleteSelection();
      break;
    case 'clear':
      clearAll();
      break;
    case 'invert':
      checkpoint();
      invert(dom.baseCtx);
      break;
    case 'liquify':
      setTool('liquify');
      break;
    case 'help':
      helpDialog.showModal();
      break;
    default:
      break;
  }
}

/* ── actions ─────────────────────────────────────────────── */

function newDocument() {
  if (
    historyDepth() > 0 &&
    !window.confirm('새로 그리시겠습니까? 현재 그림이 사라집니다.')
  ) {
    return;
  }

  state.selection = null;
  state.float = null;
  clearOverlay();

  dom.baseCtx.fillStyle = '#fff';
  dom.baseCtx.fillRect(0, 0, W, H);
  clearHistory();
}

function exportPNG() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const name =
    `picopaint-${now.getFullYear()}${pad(now.getMonth() + 1)}` +
    `${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}.png`;

  const link = document.createElement('a');
  link.download = name;
  link.href = dom.baseCanvas.toDataURL('image/png');
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function doUndo() {
  if (pointerActive || !canUndo()) return;
  state.float = null;
  state.selection = null;
  clearOverlay();
  undo();
}

function doRedo() {
  if (pointerActive || !canRedo()) return;
  state.float = null;
  state.selection = null;
  clearOverlay();
  redo();
}

function deselect() {
  state.float = null;
  state.selection = null;
  clearOverlay();
}

function deleteSelection() {
  if (!state.selection) return;
  checkpoint();
  const s = state.selection;
  dom.baseCtx.fillStyle = '#fff';
  dom.baseCtx.fillRect(s.x, s.y, s.w, s.h);
  redrawSelection();
}

function clearAll() {
  checkpoint();
  state.selection = null;
  state.float = null;
  clearOverlay();
  dom.baseCtx.fillStyle = '#fff';
  dom.baseCtx.fillRect(0, 0, W, H);
}

/* ── keyboard ────────────────────────────────────────────── */

window.addEventListener('keydown', (event) => {
  const target = event.target;
  if (
    target instanceof Element &&
    target.closest('input, textarea, select, dialog')
  ) {
    return;
  }

  const mod = event.metaKey || event.ctrlKey;
  const key = event.key.toLowerCase();

  if (mod && key === 'z') {
    event.preventDefault();
    if (event.shiftKey) doRedo();
    else doUndo();
    return;
  }

  if (mod && key === 's') {
    event.preventDefault();
    exportPNG();
    return;
  }

  if (mod || event.altKey) return;

  if (event.key === 'Escape') {
    closeMenus();
    if (pointerActive) {
      tools[state.tool]?.cancel?.();
      pointerActive = false;
      pointerId = null;
      return;
    }
    if (state.selection) {
      deselect();
      return;
    }
    if (state.tool === 'liquify' || state.tool === 'shape') {
      setTool('pen');
    }
    return;
  }

  if (event.key === 'Delete' || event.key === 'Backspace') {
    if (state.selection) {
      event.preventDefault();
      deleteSelection();
    }
    return;
  }

  const toolKeys = {
    v: 'select',
    h: 'hand',
    b: 'bucket',
    p: 'pen',
    e: 'eraser',
    f: 'liquify',
  };
  if (toolKeys[key]) {
    event.preventDefault();
    setTool(toolKeys[key]);
    return;
  }

  if (
    key === '[' ||
    key === ']' ||
    event.code === 'BracketLeft' ||
    event.code === 'BracketRight'
  ) {
    event.preventDefault();
    const increase =
      key === ']' ||
      key === '}' ||
      event.code === 'BracketRight';
    stepBrushSize(increase ? 1 : -1, event.shiftKey);
    return;
  }

  const shapeKeys = {
    l: 'line',
    r: 'rect',
    o: 'oval',
    u: 'roundrect',
  };
  if (shapeKeys[key]) {
    event.preventDefault();
    setTool('shape', shapeKeys[key]);
    return;
  }

  if (key === '?') {
    event.preventDefault();
    helpDialog.showModal();
  }
});

/* ── init ────────────────────────────────────────────────── */

updateToolUI();
updatePatternUI();
updateSizeUI();
updateActionState();
dom.overlay.style.cursor = tools[state.tool].cursor;

createWebcamBrush({
  onActivate: () => setTool('pen'),
});

// Keep the cursor correct when a menu/dialog closes without a pointer move.
window.addEventListener('focus', () => {
  if (!pointerActive) dom.overlay.style.cursor = tools[state.tool].cursor;
});
