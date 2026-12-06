import { DOC, state, emit } from "./state.js";

export const viewportEl = document.getElementById("canvas-viewport");
export const stageEl = document.getElementById("canvas-stage");
export const docCanvas = document.getElementById("doc-canvas");
export const overlayCanvas = document.getElementById("overlay-canvas");

export const docCtx = docCanvas.getContext("2d", { willReadFrequently: true });
export const overlayCtx = overlayCanvas.getContext("2d");

docCanvas.width = DOC.width;
docCanvas.height = DOC.height;
overlayCanvas.width = DOC.width;
overlayCanvas.height = DOC.height;

docCtx.imageSmoothingEnabled = false;
overlayCtx.imageSmoothingEnabled = false;
docCtx.fillStyle = "#fff";
docCtx.fillRect(0, 0, DOC.width, DOC.height);

const ZOOM_LEVELS = [1, 2, 4, 8];

let previewDrawer = null;
let rafId = 0;
let antsTimer = 0;

function updateStageSize() {
  stageEl.style.width = `${Math.round(DOC.width * state.zoom)}px`;
  stageEl.style.height = `${Math.round(DOC.height * state.zoom)}px`;
}

function startAnts() {
  if (antsTimer) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  antsTimer = window.setInterval(requestOverlayRender, 120);
}

function stopAnts() {
  if (!antsTimer) return;
  window.clearInterval(antsTimer);
  antsTimer = 0;
}

export function drawSelection(ctx, sel, now = performance.now()) {
  const x = sel.x + 0.5;
  const y = sel.y + 0.5;
  const w = Math.max(0, sel.w - 1);
  const h = Math.max(0, sel.h - 1);

  ctx.save();
  ctx.lineWidth = 1;

  ctx.setLineDash([]);
  ctx.strokeStyle = "#fff";
  ctx.strokeRect(x, y, w, h);

  ctx.setLineDash([4, 4]);
  ctx.lineDashOffset = -((now / 120) | 0) % 8;
  ctx.strokeStyle = "#000";
  ctx.strokeRect(x, y, w, h);

  ctx.restore();
}

function drawOverlay() {
  rafId = 0;
  overlayCtx.clearRect(0, 0, DOC.width, DOC.height);

  const now = performance.now();
  if (previewDrawer) {
    previewDrawer(overlayCtx, now);
  }
  if (state.selection) {
    drawSelection(overlayCtx, state.selection, now);
  }
}

export function requestOverlayRender() {
  if (!rafId) {
    rafId = requestAnimationFrame(drawOverlay);
  }
}

export function setPreview(drawer) {
  previewDrawer = drawer;
  requestOverlayRender();
}

export function clearPreview() {
  if (previewDrawer) {
    previewDrawer = null;
    requestOverlayRender();
  }
}

export function setSelection(sel) {
  const hadSelection = Boolean(state.selection);
  state.selection = sel;

  if (sel && !hadSelection) {
    startAnts();
  } else if (!sel) {
    stopAnts();
  }

  requestOverlayRender();
  emit("selection");
}

export function clearSelection() {
  if (state.selection) setSelection(null);
}

export function binarize() {
  const image = docCtx.getImageData(0, 0, DOC.width, DOC.height);
  const data = image.data;

  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3];
    const luma = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
    const value = alpha >= 128 && luma < 128 ? 0 : 255;

    data[i] = value;
    data[i + 1] = value;
    data[i + 2] = value;
    data[i + 3] = 255;
  }

  docCtx.putImageData(image, 0, 0);
}

export function clearDocument() {
  docCtx.save();
  docCtx.fillStyle = "#fff";
  docCtx.fillRect(0, 0, DOC.width, DOC.height);
  docCtx.restore();
}

export function eventToDoc(event) {
  const rect = docCanvas.getBoundingClientRect();
  if (!rect.width || !rect.height) {
    return {
      x: 0,
      y: 0,
      clientX: event.clientX,
      clientY: event.clientY,
      inside: false,
    };
  }

  const rawX = ((event.clientX - rect.left) / rect.width) * DOC.width;
  const rawY = ((event.clientY - rect.top) / rect.height) * DOC.height;
  const inside =
    rawX >= 0 && rawX < DOC.width && rawY >= 0 && rawY < DOC.height;

  return {
    x: Math.min(DOC.width - 1, Math.max(0, Math.floor(rawX))),
    y: Math.min(DOC.height - 1, Math.max(0, Math.floor(rawY))),
    clientX: event.clientX,
    clientY: event.clientY,
    inside,
  };
}

export function updateCursor(toolId, grabbing = false) {
  stageEl.style.cursor =
    toolId === "hand" ? (grabbing ? "grabbing" : "grab") : "crosshair";
}

export function setZoom(zoom) {
  const next = Math.min(8, Math.max(1, zoom));
  if (next === state.zoom) {
    updateStageSize();
    return;
  }

  const viewportRect = viewportEl.getBoundingClientRect();
  const oldRect = stageEl.getBoundingClientRect();
  const focusX = oldRect.width
    ? (viewportRect.left + viewportRect.width / 2 - oldRect.left) /
      oldRect.width
    : 0.5;
  const focusY = oldRect.height
    ? (viewportRect.top + viewportRect.height / 2 - oldRect.top) /
      oldRect.height
    : 0.5;

  state.zoom = next;
  updateStageSize();

  const newRect = stageEl.getBoundingClientRect();
  const centerX = viewportRect.left + viewportRect.width / 2;
  const centerY = viewportRect.top + viewportRect.height / 2;

  viewportEl.scrollLeft += newRect.left + focusX * newRect.width - centerX;
  viewportEl.scrollTop += newRect.top + focusY * newRect.height - centerY;

  emit("zoom");
}

export function zoomIn() {
  const next = ZOOM_LEVELS.find((level) => level > state.zoom);
  setZoom(next || ZOOM_LEVELS[ZOOM_LEVELS.length - 1]);
}

export function zoomOut() {
  const candidates = ZOOM_LEVELS.filter((level) => level < state.zoom);
  setZoom(candidates.length ? candidates[candidates.length - 1] : 1);
}

export function actualSize() {
  setZoom(1);
}

export function fitToViewport() {
  const style = getComputedStyle(viewportEl);
  const padX =
    parseFloat(style.paddingLeft || "0") + parseFloat(style.paddingRight || "0");
  const padY =
    parseFloat(style.paddingTop || "0") + parseFloat(style.paddingBottom || "0");
  const availableW = viewportEl.clientWidth - padX;
  const availableH = viewportEl.clientHeight - padY;
  const fit = Math.floor(
    Math.min(availableW / DOC.width, availableH / DOC.height)
  );

  setZoom(Math.max(1, Math.min(8, fit)));
}

export function exportPNG() {
  binarize();

  docCanvas.toBlob((blob) => {
    if (!blob) return;

    const now = new Date();
    const pad = (value) => String(value).padStart(2, "0");
    const stamp =
      `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
      `-${pad(now.getHours())}${pad(now.getMinutes())}`;
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = `macpaint-jr-${stamp}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();

    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }, "image/png");
}

export function panBy(dx, dy) {
  viewportEl.scrollLeft -= dx;
  viewportEl.scrollTop -= dy;
}

export function initCanvas() {
  updateStageSize();
  updateCursor(state.tool);
  requestOverlayRender();
}
