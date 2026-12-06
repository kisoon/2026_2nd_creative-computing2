import { TOOLS, SIZES, state, on } from "./state.js";
import { history } from "./history.js";
import { isCameraActive, isCameraStarting } from "./camera.js";
import * as actions from "./actions.js";

const toolGrid = document.getElementById("tool-grid");
const sizeGrid = document.getElementById("size-grid");
const cameraButton = document.getElementById("camera-button");
const cameraBar = document.getElementById("camera-bar");
const cameraLiveLabel = document.getElementById("camera-live-label");
const statusCoords = document.getElementById("status-coords");
const statusTool = document.getElementById("status-tool");
const statusZoom = document.getElementById("status-zoom");
const toast = document.getElementById("toast");
const modal = document.getElementById("about-modal");

const ICONS = {
  select: '<rect x="3" y="3" width="18" height="18" stroke-dasharray="3 2"/>',
  hand:
    '<path d="M18 11V6a2 2 0 0 0-4 0v5"/>' +
    '<path d="M14 10V4a2 2 0 0 0-4 0v2"/>' +
    '<path d="M10 10.5V6a2 2 0 0 0-4 0v8"/>' +
    '<path d="m7 15-1.8-1.8a2 2 0 0 0-2.8 2.8L7 20.6a6 6 0 0 0 4.2 1.7H14a6 6 0 0 0 6-6v-5a2 2 0 0 0-4 0"/>',
  bucket:
    '<path d="m19 11-8-8-8.6 8.6a2 2 0 0 0 0 2.8l5.2 5.2c.8.8 2 .8 2.8 0L19 11Z"/>' +
    '<path d="m5 2 5 5"/>' +
    '<path d="M2 13h15"/>' +
    '<path d="M22 20a2 2 0 1 1-4 0c0-1.6 1.7-2.4 2-4 .3 1.6 2 2.4 2 4Z"/>',
  pen:
    '<path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>' +
    '<path d="m15 5 4 4"/>',
  brush:
    '<path d="m9.06 11.9 8.07-8.06a2.85 2.85 0 1 1 4.03 4.03l-8.06 8.08"/>' +
    '<path d="M7.07 14.94c-1.66 0-3 1.35-3 3.02 0 1.33-2.5 1.52-2 2.02 1.08 1.1 2.49 2.02 4 2.02 2.2 0 4-1.8 4-4.04a3.01 3.01 0 0 0-3-3.02z"/>',
  eraser:
    '<path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/>' +
    '<path d="M22 21H7"/>' +
    '<path d="m5 11 9 9"/>',
  line:
    '<path d="M4 20 20 4"/>' +
    '<circle cx="4" cy="20" r="1.6" fill="currentColor"/>' +
    '<circle cx="20" cy="4" r="1.6" fill="currentColor"/>',
  rect: '<rect x="3" y="5" width="18" height="14"/>',
  ellipse: '<ellipse cx="12" cy="12" rx="9" ry="7"/>',
  roundRect: '<rect x="3" y="5" width="18" height="14" rx="4"/>',
};

const ACTION_MAP = {
  new: actions.newDocument,
  export: actions.exportImage,
  undo: actions.undo,
  redo: actions.redo,
  deselect: actions.deselect,
  clear: actions.clearCanvas,
  "zoom-in": actions.zoomIn,
  "zoom-out": actions.zoomOut,
  "actual-size": actions.actualSize,
  fit: actions.fit,
  "camera-toggle": actions.toggleCamera,
  "camera-commit": actions.commitCamera,
  "camera-cancel": actions.cancelCamera,
};

let coordFrame = 0;
let toastTimer = 0;

function buildTools() {
  for (const tool of TOOLS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "tool-button";
    button.dataset.tool = tool.id;
    button.title = `${tool.name} (${tool.key})`;
    button.setAttribute("aria-label", `${tool.name} 도구, 단축키 ${tool.key}`);
    button.setAttribute("aria-pressed", "false");
    button.innerHTML =
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" ' +
      'stroke="currentColor" stroke-width="1.8" stroke-linecap="round" ' +
      `stroke-linejoin="round" aria-hidden="true">${ICONS[tool.id]}</svg>`;

    button.addEventListener("click", () => actions.selectTool(tool.id));
    toolGrid.appendChild(button);
  }
}

function buildSizes() {
  for (let index = 0; index < SIZES.length; index += 1) {
    const size = SIZES[index];
    const button = document.createElement("button");
    const dot = document.createElement("span");
    const visible = Math.max(3, Math.min(16, size));

    button.type = "button";
    button.className = "size-button";
    button.dataset.size = String(index);
    button.title = `${size}px`;
    button.setAttribute("aria-label", `두께 ${index + 1}, ${size}픽셀`);
    button.setAttribute("aria-pressed", "false");

    dot.className = "size-dot";
    dot.style.width = `${visible}px`;
    dot.style.height = `${visible}px`;

    button.appendChild(dot);
    button.addEventListener("click", () => actions.selectSize(index));
    sizeGrid.appendChild(button);
  }
}

function updateCoordinates() {
  if (!state.pointer.inside && !state.pointer.active) {
    statusCoords.textContent = "x: —  y: —";
    return;
  }

  const x = String(state.pointer.x).padStart(3, "0");
  const y = String(state.pointer.y).padStart(3, "0");
  statusCoords.textContent = `x: ${x}  y: ${y}`;
}

function scheduleCoordinates() {
  if (coordFrame) return;

  coordFrame = requestAnimationFrame(() => {
    coordFrame = 0;
    updateCoordinates();
  });
}

function refresh() {
  const currentTool = TOOLS.find((tool) => tool.id === state.tool);
  const toolButtons = toolGrid.querySelectorAll(".tool-button");

  for (const button of toolButtons) {
    const active = button.dataset.tool === state.tool;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  }

  const sizeButtons = sizeGrid.querySelectorAll(".size-button");
  for (const button of sizeButtons) {
    const active = Number(button.dataset.size) === state.sizeIndex;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  }

  const cameraActive = isCameraActive();
  const cameraStarting = isCameraStarting();

  cameraButton.classList.toggle("active", cameraActive);
  cameraButton.setAttribute("aria-pressed", String(cameraActive));
  cameraBar.hidden = !cameraActive;
  cameraLiveLabel.textContent = cameraStarting
    ? "CAMERA 연결 중"
    : "CAMERA LIVE";

  const cameraCommitButton = cameraBar.querySelector(
    '[data-action="camera-commit"]'
  );
  if (cameraCommitButton) cameraCommitButton.disabled = cameraStarting;

  if (cameraActive) {
    statusTool.textContent = `카메라 · ${cameraStarting ? "연결 중" : "LIVE"}`;
  } else if (currentTool) {
    statusTool.textContent = `${currentTool.name} · ${SIZES[state.sizeIndex]}px`;
  }
  statusZoom.textContent = `${Math.round(state.zoom * 100)}%`;

  const undoButton = document.querySelector('[data-action="undo"]');
  const redoButton = document.querySelector('[data-action="redo"]');
  const deselectButton = document.querySelector('[data-action="deselect"]');

  if (undoButton) undoButton.disabled = !history.canUndo;
  if (redoButton) redoButton.disabled = !history.canRedo;
  if (deselectButton) deselectButton.disabled = !state.selection;

  updateCoordinates();
}

function showToast(message) {
  if (!message) return;

  toast.textContent = message;
  toast.hidden = false;

  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast.hidden = true;
  }, 3000);
}

function closeMenus(except = null) {
  const menus = document.querySelectorAll("[data-menu]");

  for (const menu of menus) {
    if (menu === except) continue;

    menu.classList.remove("open");
    const trigger = menu.querySelector(".menu-trigger");
    if (trigger) trigger.setAttribute("aria-expanded", "false");
  }
}

function setupMenus() {
  const menus = document.querySelectorAll("[data-menu]");

  for (const menu of menus) {
    const trigger = menu.querySelector(".menu-trigger");
    if (!trigger) continue;

    trigger.addEventListener("click", (event) => {
      event.stopPropagation();
      const willOpen = !menu.classList.contains("open");

      closeMenus(menu);
      menu.classList.toggle("open", willOpen);
      trigger.setAttribute("aria-expanded", String(willOpen));
    });
  }

  document.addEventListener("click", (event) => {
    if (!event.target.closest("[data-menu]")) {
      closeMenus();
    }
  });

  document.querySelectorAll("[data-action]").forEach((button) => {
    button.addEventListener("click", () => {
      const action = button.dataset.action;
      closeMenus();

      if (action === "about") {
        openAbout();
        return;
      }

      const handler = ACTION_MAP[action];
      if (handler) handler();
    });
  });
}

function openAbout() {
  closeMenus();
  modal.hidden = false;

  const closeButton = modal.querySelector("[data-modal-close]");
  if (closeButton) closeButton.focus();
}

function closeAbout() {
  modal.hidden = true;
}

function setupModal() {
  modal.addEventListener("click", (event) => {
    if (event.target === modal) closeAbout();
  });

  modal.querySelectorAll("[data-modal-close]").forEach((button) => {
    button.addEventListener("click", closeAbout);
  });

  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Escape") return;

      if (!modal.hidden) {
        event.preventDefault();
        event.stopPropagation();
        closeAbout();
        return;
      }

      if (document.querySelector(".menu.open")) {
        event.preventDefault();
        event.stopPropagation();
        closeMenus();
      }
    },
    true
  );
}

export function initUI() {
  buildTools();
  buildSizes();
  setupMenus();
  setupModal();

  on((type, detail) => {
    if (type === "pointer") {
      scheduleCoordinates();
    } else if (type === "notice") {
      showToast(detail?.message);
    } else {
      refresh();
    }
  });

  refresh();
}
