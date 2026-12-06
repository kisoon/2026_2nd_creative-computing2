import { W, H, state, pushUndo, popUndo } from './state.js';
import {
  toCanvasPoint,
  clearCanvas,
  pixelLine,
  drawShape,
  rectFromPoints,
  drawMarquee,
  drawEraserCursor,
} from './render.js';

const ERASER_SIZE = 8;
const KEY_TO_TOOL = {
  t: 'text',
  v: 'select',
  p: 'pen',
  e: 'eraser',
  l: 'line',
  r: 'rect',
  o: 'oval',
};

let baseCanvas;
let baseCtx;
let overlayCanvas;
let overlayCtx;
let frame;
let textLayer;
let onToolChange = () => {};

export function initTools(options) {
  baseCanvas = options.baseCanvas;
  baseCtx = options.baseCtx;
  overlayCanvas = options.overlayCanvas;
  overlayCtx = options.overlayCtx;
  frame = options.frame;
  textLayer = options.textLayer;
  onToolChange = options.onToolChange || onToolChange;

  baseCanvas.addEventListener('pointerdown', onPointerDown);
  baseCanvas.addEventListener('pointermove', onPointerMove);
  baseCanvas.addEventListener('pointerup', onPointerUp);
  baseCanvas.addEventListener('pointercancel', onPointerCancel);
  baseCanvas.addEventListener('pointerleave', onPointerLeave);

  document.addEventListener('pointerdown', onDocumentPointerDown, true);
  document.addEventListener('keydown', onKeyDown);

  renderOverlay();
}

/* ---------- 그리기 보조 ---------- */

function stampEraser(x, y) {
  baseCtx.fillStyle = '#fff';
  baseCtx.fillRect(x - ERASER_SIZE / 2, y - ERASER_SIZE / 2, ERASER_SIZE, ERASER_SIZE);
}

function insideSelection(p) {
  const s = state.selection;
  if (!s) return false;
  return p.x >= s.x && p.x < s.x + s.w && p.y >= s.y && p.y < s.y + s.h;
}

function clampRectToCanvas(rect) {
  const x0 = Math.max(0, rect.x);
  const y0 = Math.max(0, rect.y);
  const x1 = Math.min(W, rect.x + rect.w);
  const y1 = Math.min(H, rect.y + rect.h);
  return {
    x: x0,
    y: y0,
    w: Math.max(0, x1 - x0),
    h: Math.max(0, y1 - y0),
  };
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function capturePointer(pointerId) {
  try {
    baseCanvas.setPointerCapture(pointerId);
  } catch {
    // 합성 이벤트 등 활성 포인터가 없는 환경에서는 캡처를 건너뛴다.
  }
}

function releasePointer(pointerId) {
  try {
    if (baseCanvas.hasPointerCapture(pointerId)) {
      baseCanvas.releasePointerCapture(pointerId);
    }
  } catch {
    // 캡처가 없으면 무시한다.
  }
}

/* ---------- 오버레이 렌더링 ---------- */

export function renderOverlay() {
  if (!overlayCtx) return;
  clearCanvas(overlayCtx);

  const drag = state.drag;

  if (drag?.type === 'shape') {
    drawShape(overlayCtx, drag.tool, drag.start, drag.current, state.pattern, drag.shift);
  } else if (drag?.type === 'marquee') {
    drawMarquee(overlayCtx, rectFromPoints(drag.start, drag.current));
  } else if (drag?.type === 'moveSel') {
    overlayCtx.putImageData(drag.img, drag.pos.x, drag.pos.y);
    drawMarquee(overlayCtx, {
      x: drag.pos.x,
      y: drag.pos.y,
      w: drag.img.width,
      h: drag.img.height,
    });
  } else if (state.selection) {
    drawMarquee(overlayCtx, state.selection);
  }

  if (state.tool === 'eraser' && state.hovering && !drag) {
    drawEraserCursor(overlayCtx, state.pointer);
  }
}

/* ---------- 포인터 ---------- */

function onPointerDown(event) {
  if (event.button !== 0) return;

  const p = toCanvasPoint(event, baseCanvas);
  state.pointer = p;
  state.hovering = true;

  if (state.tool === 'text') {
    event.preventDefault();
    if (state.textSession) commitText();
    startText(p);
    return;
  }

  event.preventDefault();
  capturePointer(event.pointerId);

  if (state.tool === 'select') {
    startSelectionGesture(p, event);
    return;
  }

  if (state.tool === 'pen') {
    pushUndo(baseCtx);
    baseCtx.fillStyle = '#000';
    baseCtx.fillRect(p.x, p.y, 1, 1);
    state.drag = { type: 'pen', last: p, id: event.pointerId };
    return;
  }

  if (state.tool === 'eraser') {
    pushUndo(baseCtx);
    stampEraser(p.x, p.y);
    state.drag = { type: 'eraser', last: p, id: event.pointerId };
    renderOverlay();
    return;
  }

  // 선 / 사각형 / 타원: 미리보기만 그리고, 놓을 때 커밋한다.
  state.drag = {
    type: 'shape',
    tool: state.tool,
    start: p,
    current: p,
    shift: event.shiftKey,
    id: event.pointerId,
  };
  renderOverlay();
}

function startSelectionGesture(p, event) {
  if (state.selection && insideSelection(p)) {
    const sel = state.selection;
    pushUndo(baseCtx);

    const img = baseCtx.getImageData(sel.x, sel.y, sel.w, sel.h);
    baseCtx.fillStyle = '#fff';
    baseCtx.fillRect(sel.x, sel.y, sel.w, sel.h);

    state.drag = {
      type: 'moveSel',
      img,
      orig: { ...sel },
      pos: { x: sel.x, y: sel.y },
      offset: { x: p.x - sel.x, y: p.y - sel.y },
      id: event.pointerId,
    };
  } else {
    state.selection = null;
    state.drag = {
      type: 'marquee',
      start: p,
      current: p,
      id: event.pointerId,
    };
  }

  frame.classList.remove('can-move');
  renderOverlay();
}

function onPointerMove(event) {
  const p = toCanvasPoint(event, baseCanvas);
  state.pointer = p;
  state.hovering = true;

  const drag = state.drag;

  if (!drag) {
    updateHoverCursor(p);
    if (state.tool === 'eraser') renderOverlay();
    return;
  }

  if (drag.type === 'pen') {
    pixelLine(drag.last.x, drag.last.y, p.x, p.y, (x, y) => {
      baseCtx.fillRect(x, y, 1, 1);
    });
    drag.last = p;
    return;
  }

  if (drag.type === 'eraser') {
    pixelLine(drag.last.x, drag.last.y, p.x, p.y, stampEraser);
    drag.last = p;
    renderOverlay();
    return;
  }

  if (drag.type === 'shape') {
    drag.current = p;
    drag.shift = event.shiftKey;
    renderOverlay();
    return;
  }

  if (drag.type === 'marquee') {
    drag.current = p;
    renderOverlay();
    return;
  }

  if (drag.type === 'moveSel') {
    drag.pos = {
      x: clamp(p.x - drag.offset.x, 0, W - drag.img.width),
      y: clamp(p.y - drag.offset.y, 0, H - drag.img.height),
    };
    renderOverlay();
  }
}

function onPointerUp(event) {
  const drag = state.drag;
  if (!drag) return;

  const p = toCanvasPoint(event, baseCanvas);
  state.pointer = p;

  if (drag.id !== undefined) releasePointer(drag.id);

  if (drag.type === 'shape') {
    pushUndo(baseCtx);
    drawShape(baseCtx, drag.tool, drag.start, p, state.pattern, event.shiftKey);
    state.drag = null;
    renderOverlay();
  } else if (drag.type === 'marquee') {
    const rect = clampRectToCanvas(rectFromPoints(drag.start, p));
    state.selection = rect.w >= 2 && rect.h >= 2 ? rect : null;
    state.drag = null;
    renderOverlay();
  } else if (drag.type === 'moveSel') {
    baseCtx.putImageData(drag.img, drag.pos.x, drag.pos.y);
    state.selection = {
      x: drag.pos.x,
      y: drag.pos.y,
      w: drag.img.width,
      h: drag.img.height,
    };
    state.drag = null;
    renderOverlay();
  } else {
    // 펜 / 지우개
    state.drag = null;
    renderOverlay();
  }

  updateHoverCursor(p);
}

function onPointerCancel() {
  cancelDrag();
}

function onPointerLeave() {
  if (state.drag) return;
  state.hovering = false;
  frame.classList.remove('can-move');
  renderOverlay();
}

function updateHoverCursor(p) {
  if (!frame) return;
  if (state.tool === 'select' && !state.drag) {
    frame.classList.toggle('can-move', !!state.selection && insideSelection(p));
  } else {
    frame.classList.remove('can-move');
  }
}

function cancelDrag() {
  const drag = state.drag;
  if (!drag) return;

  if (drag.type === 'pen' || drag.type === 'eraser') {
    popUndo(baseCtx);
  } else if (drag.type === 'moveSel') {
    popUndo(baseCtx);
    state.selection = drag.orig;
  }

  state.drag = null;
  renderOverlay();
}

/* ---------- 선택 삭제 / 실행 취소 ---------- */

export function deleteSelection() {
  const s = state.selection;
  if (!s) return;

  pushUndo(baseCtx);
  baseCtx.fillStyle = '#fff';
  baseCtx.fillRect(s.x, s.y, s.w, s.h);
  renderOverlay();
}

export function undoLast() {
  if (!popUndo(baseCtx)) return false;
  state.drag = null;
  state.selection = null;
  renderOverlay();
  return true;
}

/* ---------- 텍스트 ---------- */

function startText(p) {
  if (state.textSession) commitText();

  const rect = baseCanvas.getBoundingClientRect();
  const scale = rect.width / W;

  const textarea = document.createElement('textarea');
  textarea.className = 'text-input';
  textarea.rows = 1;
  textarea.wrap = 'off';
  textarea.spellcheck = false;
  textarea.autocomplete = 'off';
  textarea.style.left = `${p.x * scale}px`;
  textarea.style.top = `${p.y * scale}px`;
  textarea.style.width = `${Math.max(32, (W - p.x) * scale)}px`;
  textarea.style.height = `${14 * scale}px`;
  textarea.style.fontSize = `${12 * scale}px`;
  textarea.style.lineHeight = `${14 * scale}px`;

  state.textSession = { x: p.x, y: p.y, el: textarea, scale };

  textLayer.appendChild(textarea);

  textarea.addEventListener('input', () => {
    const lines = textarea.value.split('\n').length;
    textarea.style.height = `${Math.max(1, lines) * 14 * scale}px`;
  });

  textarea.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      cancelText();
      return;
    }
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      commitText();
    }
  });

  textarea.addEventListener('blur', () => {
    if (state.textSession) commitText();
  });

  textarea.focus();
}

export function commitText() {
  const session = state.textSession;
  if (!session) return;

  state.textSession = null;
  const value = session.el.value;
  session.el.remove();

  if (!value) {
    renderOverlay();
    return;
  }

  pushUndo(baseCtx);
  baseCtx.save();
  baseCtx.fillStyle = '#000';
  baseCtx.textBaseline = 'top';
  baseCtx.font = '12px "Chicago", "Geneva", "Monaco", "Menlo", monospace';

  value.split('\n').forEach((line, index) => {
    if (line) baseCtx.fillText(line, session.x, session.y + index * 14);
  });

  baseCtx.restore();
  renderOverlay();
}

export function cancelText() {
  const session = state.textSession;
  if (!session) return;
  state.textSession = null;
  session.el.remove();
  renderOverlay();
}

function onDocumentPointerDown(event) {
  if (!state.textSession) return;
  if (event.target === state.textSession.el) return;
  commitText();
}

/* ---------- 키보드 ---------- */

function onKeyDown(event) {
  const tag = document.activeElement?.tagName;
  const typing = !!state.textSession || tag === 'TEXTAREA' || tag === 'INPUT';
  if (typing) return;

  const mod = event.metaKey || event.ctrlKey;

  if (mod && event.key.toLowerCase() === 'z') {
    event.preventDefault();
    if (state.drag) {
      cancelDrag();
    } else {
      undoLast();
    }
    return;
  }

  if (mod || event.altKey) return;

  if (event.key === 'Escape') {
    if (state.drag) {
      cancelDrag();
    } else if (state.selection) {
      state.selection = null;
      renderOverlay();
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

  const tool = KEY_TO_TOOL[event.key.toLowerCase()];
  if (tool && !state.drag) {
    event.preventDefault();
    onToolChange(tool);
  }
}
