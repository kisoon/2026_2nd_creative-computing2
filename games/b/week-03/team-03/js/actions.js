import { state, emit } from "./state.js";
import { history } from "./history.js";
import {
  startCamera,
  stopCamera,
  cancelCamera as cancelCameraSession,
  isCameraActive,
} from "./camera.js";
import {
  docCtx,
  clearDocument,
  clearSelection,
  setZoom,
  zoomIn as canvasZoomIn,
  zoomOut as canvasZoomOut,
  actualSize as canvasActualSize,
  fitToViewport as canvasFitToViewport,
  exportPNG,
  updateCursor,
  clearPreview,
  requestOverlayRender,
} from "./canvas.js";

function finishCameraForAction() {
  if (isCameraActive()) stopCamera(true);
}

export function selectTool(toolId) {
  if (state.pointer.active) return;

  finishCameraForAction();

  if (state.tool !== toolId) {
    state.tool = toolId;
    emit("tool");
  }

  updateCursor(toolId);
  clearPreview();
  requestOverlayRender();
}

export function selectSize(index) {
  if (index < 0 || index > 7 || state.sizeIndex === index) return;

  state.sizeIndex = index;
  emit("size");
}

export function undo() {
  if (state.pointer.active) return;

  if (isCameraActive()) {
    cancelCameraSession();
    return;
  }

  history.cancel();
  if (!history.undo()) return;

  clearPreview();
  clearSelection();
}

export function redo() {
  if (state.pointer.active) return;

  if (isCameraActive()) {
    cancelCameraSession();
    return;
  }

  history.cancel();
  if (!history.redo()) return;

  clearPreview();
  clearSelection();
}

export function deselect() {
  if (state.pointer.active) return;
  finishCameraForAction();
  clearSelection();
}

export function deleteSelection() {
  if (state.pointer.active || !state.selection) return;

  finishCameraForAction();

  const sel = state.selection;
  history.begin();
  docCtx.save();
  docCtx.fillStyle = "#fff";
  docCtx.fillRect(sel.x, sel.y, sel.w, sel.h);
  docCtx.restore();
  state.dirty = true;
  history.commit();
  state.dirty = false;

  requestOverlayRender();
}

export function clearCanvas() {
  if (state.pointer.active) return;

  finishCameraForAction();
  if (history.canUndo && !window.confirm("캔버스를 모두 지울까요?")) return;

  history.begin();
  clearDocument();
  state.dirty = true;
  history.commit();
  state.dirty = false;

  clearSelection();
}

export function newDocument() {
  if (state.pointer.active) return;

  finishCameraForAction();

  if (
    (history.canUndo || state.selection) &&
    !window.confirm("새 문서를 시작할까요? 현재 그림은 사라집니다.")
  ) {
    return;
  }

  history.clear();
  clearDocument();
  clearSelection();
  clearPreview();
  setZoom(1);
  state.dirty = false;
  emit("tool");
  requestOverlayRender();
}

export function exportImage() {
  finishCameraForAction();
  exportPNG();
}

export function toggleCamera() {
  if (state.pointer.active) return;

  if (isCameraActive()) {
    stopCamera(true);
  } else {
    startCamera();
  }
}

export function commitCamera() {
  if (isCameraActive()) {
    stopCamera(true);
  }
}

export function cancelCamera() {
  if (isCameraActive()) {
    cancelCameraSession();
  }
}

export function zoomIn() {
  canvasZoomIn();
}

export function zoomOut() {
  canvasZoomOut();
}

export function actualSize() {
  canvasActualSize();
}

export function fit() {
  canvasFitToViewport();
}
