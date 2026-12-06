// picopaint — entry point

import { C, state, TOOL_LIST } from './state.js';
import {
  initCanvas,
  main,
  mctx,
  toPoint,
  invalidate,
  pushHistory,
  undo,
  redo,
  clearCanvas,
  copySelection,
  pasteClipboard,
  deleteSelection,
} from './canvas.js';
import { initUI, syncUI, selectTool, setCoords, cyclePattern } from './ui.js';
import { getTool } from './tools/index.js';
import { toggleAudio, resetVoices } from './audio.js';
import { toggleCamera } from './camera.js';

initCanvas();
initUI();
initMenus();
bindPointer();
bindKeys();
bindFileInput();
bindSensors();

/* ------------------------------------------------------------------ */
/* pointer input                                                       */
/* ------------------------------------------------------------------ */

function bindPointer() {
  const board = document.getElementById('board');
  let activeTool = null;

  board.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    board.setPointerCapture(e.pointerId);
    state.pointer = toPoint(e);
    state.pointer.inside = true;
    activeTool = getTool(state.tool);
    activeTool.down?.(state.pointer, e);
    invalidate();
  });

  board.addEventListener('pointermove', (e) => {
    const pt = toPoint(e);
    pt.inside = true;
    state.pointer = pt;
    setCoords(pt.x, pt.y);
    activeTool?.move?.(pt, e);
  });

  board.addEventListener('pointerenter', () => {
    state.pointer.inside = true;
  });

  board.addEventListener('pointerleave', () => {
    state.pointer.inside = false;
  });

  board.addEventListener('contextmenu', (e) => {
    e.preventDefault();
  });

  const finish = (e) => {
    if (!activeTool) return;
    activeTool.up?.(toPoint(e), e);
    activeTool = null;
    if (board.hasPointerCapture(e.pointerId)) {
      board.releasePointerCapture(e.pointerId);
    }
    invalidate();
  };

  board.addEventListener('pointerup', finish);
  board.addEventListener('pointercancel', finish);
}

/* ------------------------------------------------------------------ */
/* keyboard                                                            */
/* ------------------------------------------------------------------ */

function cancelInteraction() {
  if (state.moving) {
    if (state.moving.moved) {
      mctx.drawImage(
        state.moving.canvas,
        state.moving.origin.x,
        state.moving.origin.y,
      );
    }
    state.moving = null;
  }

  state.selection = null;
  state.marquee = null;
  state.preview = null;
  state.drawing = false;
  invalidate();
}

function bindKeys() {
  document.addEventListener('keydown', (e) => {
    const el = document.activeElement;
    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;

    const mod = e.metaKey || e.ctrlKey;

    if (mod && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
      return;
    }

    if (mod && e.key.toLowerCase() === 'c') {
      if (copySelection()) e.preventDefault();
      return;
    }

    if (mod && e.key.toLowerCase() === 'v') {
      if (pasteClipboard()) e.preventDefault();
      return;
    }

    if (mod && (e.key === 'Delete' || e.key === 'Backspace')) {
      e.preventDefault();
      clearCanvas();
      return;
    }

    if (mod) return;

    if (e.key === 'Escape') {
      cancelInteraction();
      return;
    }

    if (e.key === 'Backspace' || e.key === 'Delete') {
      if (deleteSelection()) e.preventDefault();
      return;
    }

    if (/^[1-4]$/.test(e.key)) {
      state.lineWidth = Number(e.key);
      syncUI();
      return;
    }

    if (e.key === '[') {
      cyclePattern(-1);
      return;
    }

    if (e.key === ']') {
      cyclePattern(1);
      return;
    }

    const key = e.key.toLowerCase();
    const tool = TOOL_LIST.find((t) => t.key.toLowerCase() === key);
    if (tool) {
      selectTool(tool.id);
    }
  });
}

/* ------------------------------------------------------------------ */
/* menus                                                               */
/* ------------------------------------------------------------------ */

function closeMenus() {
  document.querySelectorAll('.menu.open').forEach((m) => m.classList.remove('open'));
}

function initMenus() {
  document.querySelectorAll('.menu > button').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const menu = btn.parentElement;
      const wasOpen = menu.classList.contains('open');
      closeMenus();
      if (!wasOpen) menu.classList.add('open');
    });
  });

  document.addEventListener('click', closeMenus);

  document.querySelectorAll('[data-action]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      closeMenus();
      runAction(btn.dataset.action);
    });
  });
}

function runAction(action) {
  switch (action) {
    case 'new':
      if (confirm('Start a new picture? Unsaved changes will be lost.')) {
        clearCanvas();
      }
      break;
    case 'clear':
      clearCanvas();
      break;
    case 'undo':
      undo();
      break;
    case 'redo':
      redo();
      break;
    case 'copy':
      copySelection();
      break;
    case 'paste':
      pasteClipboard();
      break;
    case 'save-png':
      savePNG();
      break;
    case 'save-json':
      saveJSON();
      break;
    case 'open-json':
      document.getElementById('fileInput').click();
      break;
    default:
      break;
  }
}

/* ------------------------------------------------------------------ */
/* sensors                                                             */
/* ------------------------------------------------------------------ */

function bindSensors() {
  document.getElementById('micToggle')?.addEventListener('click', () => {
    toggleAudio();
  });

  document.getElementById('voiceReset')?.addEventListener('click', () => {
    resetVoices();
  });

  document.getElementById('camToggle')?.addEventListener('click', () => {
    toggleCamera();
  });
}

/* ------------------------------------------------------------------ */
/* save / load                                                         */
/* ------------------------------------------------------------------ */

function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function savePNG() {
  const a = document.createElement('a');
  a.href = main.toDataURL('image/png');
  a.download = 'picopaint.png';
  a.click();
}

function saveJSON() {
  const doc = {
    app: 'picopaint',
    version: 1,
    width: C.WIDTH,
    height: C.HEIGHT,
    image: main.toDataURL('image/png'),
  };
  downloadBlob(
    'picopaint.json',
    new Blob([JSON.stringify(doc)], { type: 'application/json' }),
  );
}

function bindFileInput() {  const input = document.getElementById('fileInput');

  input.addEventListener('change', async () => {
    const file = input.files && input.files[0];
    input.value = '';
    if (!file) return;

    try {
      const doc = JSON.parse(await file.text());
      if (!doc || !doc.image) throw new Error('missing image');

      const img = new Image();
      img.onload = () => {
        mctx.fillStyle = C.BG;
        mctx.fillRect(0, 0, C.WIDTH, C.HEIGHT);
        mctx.imageSmoothingEnabled = false;
        mctx.drawImage(img, 0, 0, C.WIDTH, C.HEIGHT);
        state.selection = null;
        state.preview = null;
        state.moving = null;
        pushHistory();
        invalidate();
      };
      img.src = doc.image;
    } catch (err) {
      alert('Invalid picopaint file.');
    }
  });
}
