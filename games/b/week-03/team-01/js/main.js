// PicoPaint - bootstrap, pointer routing, menus and export

import { W, H, state } from './state.js';
import { colorIndex, PALETTE_RGB } from './palette.js';
import * as renderer from './renderer.js';
import * as tools from './tools.js';
import * as history from './history.js';
import * as ui from './ui.js';

const paper = document.getElementById('paper');
const overlay = document.getElementById('overlay');
const stage = document.getElementById('stage');
const viewport = document.getElementById('viewport');

let activePointer = null;

function toPoint(event) {
  const rect = paper.getBoundingClientRect();
  return {
    x: Math.floor(((event.clientX - rect.left) / rect.width) * W),
    y: Math.floor(((event.clientY - rect.top) / rect.height) * H),
  };
}

function clampedPoint(point) {
  return {
    x: Math.max(0, Math.min(W - 1, point.x)),
    y: Math.max(0, Math.min(H - 1, point.y)),
  };
}

function selectTool(id) {
  tools.setTool(id);
  paper.style.cursor = tools.getCursor();
  ui.refreshUI();
  ui.refreshStatus();
}

function selectPattern(id) {
  state.patternId = id;
  ui.refreshUI();
}

function selectColor(id) {
  state.ink = colorIndex(id);
  ui.refreshUI();
}

function selectSize(size) {
  state.brushSize = size;
  ui.refreshUI();
}

function insertText(point, text, size) {
  tools.insertText(point, text, size);
  ui.refreshUI();
  ui.refreshStatus();
}

function undo() {
  tools.cancelActive();
  if (history.undo()) {
    tools.reset();
    state.selection = null;
    renderer.drawAll();
  }
  ui.refreshUI();
  ui.refreshStatus();
}

function redo() {
  tools.cancelActive();
  if (history.redo()) {
    tools.reset();
    state.selection = null;
    renderer.drawAll();
  }
  ui.refreshUI();
  ui.refreshStatus();
}

function deselect() {
  tools.clearSelection();
  ui.refreshUI();
}

function deleteSelection() {
  if (tools.deleteSelection()) {
    ui.refreshUI();
  }
}

function applyZoom(zoom) {
  state.zoom = zoom === 2 ? 2 : 1;
  stage.style.width = `${W * state.zoom}px`;
  stage.style.height = `${H * state.zoom}px`;
  ui.refreshUI();
  ui.refreshStatus();
}

function newDocument() {
  if (
    state.dirty &&
    !window.confirm('저장하지 않은 그림이 있습니다. 새로 만들까요?')
  ) {
    return;
  }

  tools.cancelActive();
  state.buffer.fill(0);
  history.reset();
  tools.reset();
  state.selection = null;
  state.dirty = false;
  renderer.drawAll();
  viewport.scrollTo(0, 0);
  ui.refreshUI();
  ui.refreshStatus();
}

function timestamp() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return (
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
    `-${pad(now.getHours())}${pad(now.getMinutes())}`
  );
}

function exportPNG() {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(W, H);
  const data = image.data;

  for (let i = 0, p = 0; i < state.buffer.length; i++, p += 4) {
    const color = PALETTE_RGB[state.buffer[i]] ?? PALETTE_RGB[0];
    data[p] = color[0];
    data[p + 1] = color[1];
    data[p + 2] = color[2];
    data[p + 3] = 255;
  }

  ctx.putImageData(image, 0, 0);

  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `picopaint-${timestamp()}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, 'image/png');
}

function runAction(action) {
  switch (action) {
    case 'new':
      newDocument();
      break;
    case 'export':
      exportPNG();
      break;
    case 'undo':
      undo();
      break;
    case 'redo':
      redo();
      break;
    case 'deselect':
      deselect();
      break;
    case 'delete-selection':
      deleteSelection();
      break;
    case 'help':
      ui.openDialog('help');
      break;
    case 'about':
      ui.openDialog('about');
      break;
    default:
      break;
  }
}

// ---------------------------------------------------------------------------
// Pointer events
// ---------------------------------------------------------------------------

function onPointerDown(event) {
  if (event.button !== 0 || activePointer !== null) return;
  if (document.querySelector('dialog[open]')) return;

  ui.closeMenus();

  if (state.tool === 'text') {
    ui.openTextDialog(clampedPoint(toPoint(event)));
    event.preventDefault();
    return;
  }

  activePointer = event.pointerId;
  try {
    paper.setPointerCapture(event.pointerId);
  } catch {
    // Synthetic pointers and some touch environments cannot be captured.
  }

  const point = toPoint(event);
  tools.pointerDown(point, event, viewport);
  ui.setCoords(clampedPoint(point));
  paper.style.cursor = tools.getCursor();

  event.preventDefault();
}

function onPointerMove(event) {
  const point = toPoint(event);
  ui.setCoords(clampedPoint(point));

  if (activePointer === null || event.pointerId !== activePointer) return;

  const events =
    typeof event.getCoalescedEvents === 'function'
      ? event.getCoalescedEvents()
      : [];

  if (events.length) {
    for (const coalesced of events) {
      tools.pointerMove(toPoint(coalesced), coalesced, viewport);
    }
  } else {
    tools.pointerMove(point, event, viewport);
  }

  paper.style.cursor = tools.getCursor();
  event.preventDefault();
}

function onPointerUp(event) {
  if (event.pointerId !== activePointer) return;

  const point = toPoint(event);
  tools.pointerUp(point, event, viewport);
  ui.setCoords(clampedPoint(point));

  activePointer = null;
  paper.style.cursor = tools.getCursor();
  ui.refreshUI();
  ui.refreshStatus();

  event.preventDefault();
}

function onPointerCancel(event) {
  if (event.pointerId !== activePointer) return;

  tools.cancelActive();
  activePointer = null;
  paper.style.cursor = tools.getCursor();
  ui.refreshUI();
  event.preventDefault();
}

function onLostPointerCapture(event) {
  if (event.pointerId !== activePointer) return;

  tools.cancelActive();
  activePointer = null;
  paper.style.cursor = tools.getCursor();
  ui.refreshUI();
}

// ---------------------------------------------------------------------------
// Keyboard shortcuts
// ---------------------------------------------------------------------------

function isTypingTarget(target) {
  if (!target) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

function onKeyDown(event) {
  if (document.querySelector('dialog[open]')) return;

  const key = event.key;
  const lower = key.toLowerCase();
  const modifier = event.metaKey || event.ctrlKey;

  if (modifier && lower === 'z') {
    event.preventDefault();
    if (event.shiftKey) redo();
    else undo();
    return;
  }

  if (key === 'Escape') {
    if (ui.isMenuOpen()) {
      ui.closeMenus();
      return;
    }
    if (tools.isDragging()) {
      tools.cancelActive();
      activePointer = null;
      paper.style.cursor = tools.getCursor();
      ui.refreshUI();
    } else {
      deselect();
    }
    return;
  }

  if (key === 'Delete' || key === 'Backspace') {
    if (state.selection) {
      event.preventDefault();
      deleteSelection();
    }
    return;
  }

  if (modifier || event.altKey || isTypingTarget(event.target)) return;
  if (ui.isMenuOpen()) return;

  const tool = tools.TOOLS.find((item) => item.key === lower);
  if (tool) {
    event.preventDefault();
    selectTool(tool.id);
    return;
  }

  if (/^[0-9]$/.test(key)) {
    event.preventDefault();
    const index = key === '0' ? 9 : Number(key) - 1;
    const pattern = ui.patternAt(index);
    if (pattern) selectPattern(pattern.id);
  }
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

renderer.init(paper, overlay);
renderer.setOverlayDrawer(tools.drawOverlay);

ui.initUI({
  selectTool,
  selectPattern,
  selectColor,
  selectSize,
  insertText,
  setZoom: applyZoom,
  runAction,
  undo,
  redo,
  newDocument,
  exportPNG,
  deselect,
  deleteSelection,
});

applyZoom(1);
renderer.drawAll();
paper.style.cursor = tools.getCursor();

paper.addEventListener('pointerdown', onPointerDown);
paper.addEventListener('pointermove', onPointerMove);
paper.addEventListener('pointerup', onPointerUp);
paper.addEventListener('pointercancel', onPointerCancel);
paper.addEventListener('lostpointercapture', onLostPointerCapture);
paper.addEventListener('pointerleave', () => {
  if (activePointer === null) ui.clearCoords();
});
paper.addEventListener('contextmenu', (event) => event.preventDefault());

window.addEventListener('keydown', onKeyDown);
window.addEventListener('blur', () => {
  if (activePointer === null) return;
  tools.cancelActive();
  activePointer = null;
  paper.style.cursor = tools.getCursor();
  ui.refreshUI();
});
