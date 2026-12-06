import { state, TOOLS, emit } from "./state.js";
import { tools } from "./tools/index.js";
import { history } from "./history.js";
import { eventToDoc, stageEl, updateCursor } from "./canvas.js";
import { isCameraActive } from "./camera.js";
import * as actions from "./actions.js";

let activePointerId = null;
let activeTool = null;
let spaceHeld = false;
let toolBeforeSpace = null;
let restoreAfterStroke = null;

function pointFrom(event) {
  const point = eventToDoc(event);
  point.shift = event.shiftKey;
  point.alt = event.altKey;
  return point;
}

function syncPointer(point) {
  state.pointer.x = point.x;
  state.pointer.y = point.y;
  state.pointer.inside = point.inside;
  state.pointer.shift = point.shift;
  state.pointer.alt = point.alt;
}

function releaseCapture() {
  if (
    activePointerId !== null &&
    stageEl.hasPointerCapture &&
    stageEl.hasPointerCapture(activePointerId)
  ) {
    stageEl.releasePointerCapture(activePointerId);
  }
}

function endStrokeWithPoint(point) {
  if (!activeTool) {
    activePointerId = null;
    state.pointer.active = false;
    return;
  }

  activeTool.onUp?.(point);

  if (state.dirty) {
    history.commit();
  } else {
    history.cancel();
  }

  state.dirty = false;
  state.pointer.active = false;

  releaseCapture();
  activePointerId = null;
  activeTool = null;

  updateCursor(state.tool);
  emit("pointer");

  if (restoreAfterStroke) {
    const toolId = restoreAfterStroke;
    restoreAfterStroke = null;
    actions.selectTool(toolId);
  }
}

function cancelActiveStroke() {
  if (!state.pointer.active) return;

  if (activeTool) {
    activeTool.onCancel?.();
  }

  if (state.dirty) {
    history.commit();
  } else {
    history.cancel();
  }

  state.dirty = false;
  state.pointer.active = false;

  releaseCapture();
  activePointerId = null;
  activeTool = null;

  updateCursor(state.tool);
  emit("pointer");
}

function onPointerDown(event) {
  if (activePointerId !== null) return;
  if (event.pointerType === "mouse" && event.button !== 0) return;
  if (event.isPrimary === false) return;

  if (isCameraActive()) {
    event.preventDefault();
    return;
  }

  event.preventDefault();

  activePointerId = event.pointerId;
  try {
    stageEl.setPointerCapture?.(event.pointerId);
  } catch {
    // 합성 이벤트나 캡처가 지원되지 않는 환경에서도 그리기는 계속한다.
  }

  const point = pointFrom(event);
  const tool = tools[state.tool] || tools.pen;

  activeTool = tool;
  state.pointer.active = true;
  state.pointer.startX = point.x;
  state.pointer.startY = point.y;
  syncPointer(point);

  state.dirty = false;
  if (state.tool !== "hand") {
    history.begin();
  }

  updateCursor(state.tool, true);
  tool.onDown?.(point);
  emit("pointer");
}

function onPointerMove(event) {
  const mainPoint = pointFrom(event);

  if (activePointerId === event.pointerId && activeTool) {
    event.preventDefault();

    const coalesced =
      typeof event.getCoalescedEvents === "function"
        ? event.getCoalescedEvents()
        : [];
    const points = coalesced.length ? coalesced : [event];

    for (const sample of points) {
      activeTool.onMove?.(pointFrom(sample));
    }

    syncPointer(mainPoint);
    emit("pointer");
    return;
  }

  syncPointer(mainPoint);
  emit("pointer");
}

function onPointerUp(event) {
  if (event.pointerId !== activePointerId) return;

  event.preventDefault();

  const point = pointFrom(event);
  syncPointer(point);
  endStrokeWithPoint(point);
}

function onPointerCancel(event) {
  if (event.pointerId !== activePointerId) return;

  cancelActiveStroke();
}

function onPointerLeave() {
  if (activePointerId !== null) return;

  state.pointer.inside = false;
  emit("pointer");
}

function isTypingTarget(target) {
  return (
    target instanceof HTMLElement &&
    (target.tagName === "INPUT" ||
      target.tagName === "TEXTAREA" ||
      target.tagName === "SELECT" ||
      target.isContentEditable)
  );
}

function onKeyDown(event) {
  if (isTypingTarget(event.target)) return;

  const modal = document.getElementById("about-modal");
  if (modal && !modal.hidden) return;

  if (isCameraActive()) {
    if (event.key === "Escape") {
      event.preventDefault();
      actions.cancelCamera();
      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      actions.commitCamera();
      return;
    }
  }

  const mod = event.metaKey || event.ctrlKey;

  if (event.key === "Escape") {
    if (state.pointer.active) {
      event.preventDefault();
      cancelActiveStroke();
      return;
    }

    if (state.selection) {
      event.preventDefault();
      actions.deselect();
      return;
    }
  }

  if (mod) {
    const key = event.key.toLowerCase();
    const handled =
      key === "z" ||
      key === "y" ||
      event.key === "=" ||
      event.key === "+" ||
      event.key === "-" ||
      event.key === "0";

    if (!handled) return;
    event.preventDefault();

    if (state.pointer.active) return;

    if (key === "z") {
      if (event.shiftKey) actions.redo();
      else actions.undo();
      return;
    }

    if (key === "y") {
      actions.redo();
      return;
    }

    if (event.key === "=" || event.key === "+") {
      actions.zoomIn();
      return;
    }

    if (event.key === "-") {
      actions.zoomOut();
      return;
    }

    if (event.key === "0") {
      actions.actualSize();
    }

    return;
  }

  if (event.altKey) return;

  if (event.code === "Space") {
    event.preventDefault();

    if (event.repeat || state.pointer.active) return;

    if (!spaceHeld) {
      spaceHeld = true;
      toolBeforeSpace = state.tool;

      if (state.tool !== "hand") {
        actions.selectTool("hand");
      }
    }
    return;
  }

  if (state.pointer.active) return;

  if (event.key.toLowerCase() === "c") {
    event.preventDefault();
    actions.toggleCamera();
    return;
  }

  if (event.key === "Delete" || event.key === "Backspace") {
    if (state.selection) {
      event.preventDefault();
      actions.deleteSelection();
    }
    return;
  }

  if (/^[1-8]$/.test(event.key)) {
    event.preventDefault();
    actions.selectSize(Number(event.key) - 1);
    return;
  }

  if (/^[a-zA-Z]$/.test(event.key)) {
    const tool = TOOLS.find(
      (item) => item.key === event.key.toUpperCase()
    );

    if (tool) {
      event.preventDefault();
      actions.selectTool(tool.id);
    }
  }
}

function onKeyUp(event) {
  if (isTypingTarget(event.target)) return;
  if (event.code !== "Space" || !spaceHeld) return;

  event.preventDefault();
  spaceHeld = false;

  if (state.pointer.active) {
    restoreAfterStroke = toolBeforeSpace;
    toolBeforeSpace = null;
    return;
  }

  const target =
    toolBeforeSpace && toolBeforeSpace !== "hand" ? toolBeforeSpace : null;

  toolBeforeSpace = null;

  if (state.tool === "hand" && target) {
    actions.selectTool(target);
  }
}

function onWindowBlur() {
  if (state.pointer.active) {
    cancelActiveStroke();
  }
}

export function initInput() {
  stageEl.addEventListener("pointerdown", onPointerDown);
  stageEl.addEventListener("pointermove", onPointerMove);
  stageEl.addEventListener("pointerup", onPointerUp);
  stageEl.addEventListener("pointercancel", onPointerCancel);
  stageEl.addEventListener("pointerleave", onPointerLeave);
  stageEl.addEventListener("contextmenu", (event) => event.preventDefault());

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onWindowBlur);
}
