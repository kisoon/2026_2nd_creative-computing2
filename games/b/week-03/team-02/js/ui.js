import { COLORS, TOOL_LABELS, getColorName } from "./state.js";
import {
  FILL_OPTIONS,
  getFillName,
  getFillOption,
  renderFillSwatch,
} from "./patterns.js";

let actionHandler = null;
let toastTimer = 0;

/**
 * 정적 크롬(메뉴·팔레트·다이얼로그)을 연결한다.
 * 실제 동작은 main.js가 넘겨주는 onAction(action, value)으로 위임한다.
 */
export function initUI({ onAction }) {
  actionHandler = onAction;

  buildColorPalette();
  buildFillPalette();
  bindMenus();
  bindPalette();
  bindDialogs();
}

/* ── 색상 / 채우기 팔레트 ──────────────────────────────── */

function buildColorPalette() {
  const grid = document.getElementById("colorGrid");
  grid.replaceChildren();

  for (const color of COLORS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "color-swatch";
    button.dataset.color = color.value;
    button.style.setProperty("--swatch", color.value);
    button.style.setProperty("--swatch-check", color.check);
    button.title = `색: ${color.name}`;
    button.setAttribute("aria-label", `색: ${color.name}`);
    button.setAttribute("aria-pressed", "false");
    button.addEventListener("click", () => actionHandler?.("color", color.value));
    grid.append(button);
  }
}

function buildFillPalette() {
  const grid = document.getElementById("fillGrid");
  grid.replaceChildren();

  for (const option of FILL_OPTIONS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "fill-option";
    button.dataset.fill = option.id;
    button.title = `채우기: ${option.name}`;
    button.setAttribute("aria-label", `채우기: ${option.name}`);
    button.setAttribute("aria-pressed", "false");

    const swatch = document.createElement("canvas");
    swatch.width = 32;
    swatch.height = 32;
    swatch.setAttribute("aria-hidden", "true");
    renderFillSwatch(option, swatch, "#111111");

    button.append(swatch);
    button.addEventListener("click", () => actionHandler?.("fill", option.id));
    grid.append(button);
  }
}

/* ── 팔레트 이벤트 ─────────────────────────────────────── */

function bindPalette() {
  const toolGrid = document.getElementById("toolGrid");
  toolGrid.addEventListener("click", (event) => {
    const button = event.target.closest("[data-tool]");
    if (!button) return;

    if (button.classList.contains("is-soon")) {
      actionHandler?.("soon", {
        label: button.getAttribute("aria-label") ?? "이 도구",
        tool: button.dataset.tool,
      });
      return;
    }

    actionHandler?.("tool", button.dataset.tool);
  });

  const sizeRow = document.getElementById("sizeRow");
  sizeRow.addEventListener("click", (event) => {
    const button = event.target.closest("[data-size]");
    if (!button) return;
    actionHandler?.("size", Number(button.dataset.size));
  });
}

/* ── 메뉴 ─────────────────────────────────────────────── */

function bindMenus() {
  const menus = document.getElementById("menus");

  menus.addEventListener("click", (event) => {
    const actionButton = event.target.closest("[data-action]");
    if (actionButton && !actionButton.disabled) {
      const trigger = actionButton.closest("[data-menu]")?.querySelector(".menu-trigger");
      closeMenus();
      trigger?.focus();
      actionHandler?.(actionButton.dataset.action);
      return;
    }

    const zoomButton = event.target.closest("[data-zoom]");
    if (zoomButton && !zoomButton.disabled) {
      const trigger = zoomButton.closest("[data-menu]")?.querySelector(".menu-trigger");
      closeMenus();
      trigger?.focus();
      actionHandler?.("zoom", Number(zoomButton.dataset.zoom));
    }
  });

  document.querySelectorAll("[data-menu]").forEach((menu) => {
    const trigger = menu.querySelector(".menu-trigger");

    trigger.addEventListener("click", (event) => {
      event.stopPropagation();
      const wasOpen = menu.classList.contains("is-open");
      closeMenus();
      if (!wasOpen) openMenu(menu);
    });

    trigger.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      closeMenus();
      openMenu(menu);
      focusMenuItem(menu, event.key === "ArrowUp" ? "last" : "first");
    });
  });

  menus.addEventListener("keydown", (event) => {
    const menu = event.target.closest("[data-menu]");

    if (event.key === "Escape") {
      if (!menu) return;
      const trigger = menu.querySelector(".menu-trigger");
      closeMenus();
      trigger.focus();
      return;
    }

    if (!menu || event.target.classList.contains("menu-trigger")) return;

    const items = [...menu.querySelectorAll(".menu-popup button:not(:disabled)")];
    if (!items.length) return;

    const index = items.indexOf(document.activeElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      items[(index + 1) % items.length].focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      items[(index - 1 + items.length) % items.length].focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      items[0].focus();
    } else if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1].focus();
    } else if (event.key === "Tab") {
      closeMenus();
    }
  });

  document.addEventListener("pointerdown", (event) => {
    if (!event.target.closest("[data-menu]")) closeMenus();
  });
}

function openMenu(menu) {
  const trigger = menu.querySelector(".menu-trigger");
  const popup = menu.querySelector(".menu-popup");
  popup.hidden = false;
  menu.classList.add("is-open");
  trigger.setAttribute("aria-expanded", "true");
}

export function closeMenus() {
  document.querySelectorAll("[data-menu].is-open").forEach((menu) => {
    menu.classList.remove("is-open");
    menu.querySelector(".menu-trigger").setAttribute("aria-expanded", "false");
    menu.querySelector(".menu-popup").hidden = true;
  });
}

function focusMenuItem(menu, which) {
  const items = [...menu.querySelectorAll(".menu-popup button:not(:disabled)")];
  if (!items.length) return;
  (which === "last" ? items[items.length - 1] : items[0]).focus();
}

/* ── 렌더링 ─────────────────────────────────────────────── */

function getToolHint(state) {
  const shapeFill = state.fill === "none" ? "외곽선만" : "자동 채움";

  switch (state.tool) {
    case "bucket":
      return state.fill === "none" ? "채울 색/패턴을 먼저 선택" : "클릭해서 채우기";
    case "line":
      return "Shift = 45°";
    case "rect":
    case "roundRect":
      return `Shift = 정사각형 · ${shapeFill}`;
    case "ellipse":
      return `Shift = 정원 · ${shapeFill}`;
    default:
      return "";
  }
}

export function renderUI(state, history) {
  document.querySelectorAll(".tool[data-tool]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.tool === state.tool));
  });

  document.querySelectorAll("[data-size]").forEach((button) => {
    button.setAttribute("aria-pressed", String(Number(button.dataset.size) === state.size));
  });

  document.querySelectorAll("[data-color]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.color === state.ink));
  });

  document.querySelectorAll("[data-fill]").forEach((button) => {
    const option = getFillOption(button.dataset.fill);
    button.setAttribute("aria-pressed", String(option.id === state.fill));
    const swatch = button.querySelector("canvas");
    if (swatch) renderFillSwatch(option, swatch, state.ink);
  });

  document.querySelectorAll("[data-zoom]").forEach((button) => {
    button.setAttribute("aria-checked", String(Number(button.dataset.zoom) === state.zoom));
  });

  const undoButton = document.querySelector('[data-action="undo"]');
  const redoButton = document.querySelector('[data-action="redo"]');
  if (undoButton) undoButton.disabled = !history.canUndo;
  if (redoButton) redoButton.disabled = !history.canRedo;

  document.getElementById("statusTool").textContent = TOOL_LABELS[state.tool] ?? state.tool;
  document.getElementById("statusSize").textContent = `${state.size}px`;
  document.getElementById("statusZoom").textContent = `${state.zoom}×`;
  document.getElementById("statusFill").textContent = `채우기: ${getFillName(state.fill)}`;

  const colorName = getColorName(state.ink);
  const colorChip = document.getElementById("statusColorChip");
  colorChip.style.backgroundColor = state.ink;
  colorChip.title = `색: ${colorName}`;
  colorChip.setAttribute("aria-label", `색: ${colorName}`);

  const hint = getToolHint(state);
  const hintElement = document.getElementById("statusHint");
  const hintSeparator = document.getElementById("statusHintSep");
  hintElement.textContent = hint;
  hintElement.hidden = !hint;
  hintSeparator.hidden = !hint;

  const stage = document.getElementById("canvasStage");
  stage.style.setProperty("--zoom", String(state.zoom));

  const stack = document.getElementById("canvasStack");
  stack.dataset.activeTool = state.tool;

  const title = state.dirty ? "무제 •" : "무제";
  document.getElementById("docTitle").textContent = title;
  document.title = state.dirty ? "• PicoPaint" : "PicoPaint";
}

export function renderCoords(point) {
  const coords = document.getElementById("statusCoords");
  coords.textContent = point ? `x ${point.x}, y ${point.y}` : "x —, y —";
}

/* ── 토스트 / 다이얼로그 ───────────────────────────────── */

export function toast(message, duration = 1700) {
  const element = document.getElementById("toast");
  element.textContent = message;
  element.classList.add("is-visible");

  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    element.classList.remove("is-visible");
  }, duration);
}

export function askConfirm({
  title = "확인",
  message = "계속할까요?",
  confirmLabel = "확인",
  cancelLabel = "취소",
} = {}) {
  const dialog = document.getElementById("confirmDialog");
  const cancelButton = dialog.querySelector('[value="cancel"]');
  const okButton = document.getElementById("confirmOk");

  document.getElementById("confirmTitle").textContent = title;
  document.getElementById("confirmMessage").textContent = message;
  cancelButton.textContent = cancelLabel;
  okButton.textContent = confirmLabel;
  dialog.returnValue = "cancel";

  return new Promise((resolve) => {
    function handleClose() {
      dialog.removeEventListener("close", handleClose);
      resolve(dialog.returnValue === "ok");
    }

    dialog.addEventListener("close", handleClose);
    dialog.showModal();
    cancelButton.focus();
  });
}

export function showAbout() {
  const dialog = document.getElementById("aboutDialog");
  if (!dialog.open) dialog.showModal();
}

export function showShortcuts() {
  const dialog = document.getElementById("shortcutsDialog");
  if (!dialog.open) dialog.showModal();
}

function bindDialogs() {
  document.querySelectorAll(".pico-dialog").forEach((dialog) => {
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close("cancel");
    });
  });
}
