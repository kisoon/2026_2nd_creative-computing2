import {
  state,
  setState,
  subscribe,
  stepSize,
  TOOL_LABELS,
  TOOL_SHORTCUTS,
  ZOOMS,
} from "./state.js";
import { getFillOption } from "./patterns.js";
import { History } from "./history.js";
import { createTools } from "./tools.js";
import {
  initUI,
  renderUI,
  renderCoords,
  toast,
  askConfirm,
  showAbout,
  showShortcuts,
  closeMenus,
} from "./ui.js";

const PAPER = "#ffffff";
const CANVAS_WIDTH = 512;
const CANVAS_HEIGHT = 342;

const baseCanvas = document.getElementById("baseCanvas");
const overlayCanvas = document.getElementById("overlayCanvas");
const canvasStage = document.getElementById("canvasStage");
const canvasStack = document.getElementById("canvasStack");
const canvasViewport = document.getElementById("canvasViewport");

const ctx = baseCanvas.getContext("2d", { willReadFrequently: true });
const overlayCtx = overlayCanvas.getContext("2d");

ctx.imageSmoothingEnabled = false;
overlayCtx.imageSmoothingEnabled = false;

/* ── 초기 종이 ─────────────────────────────────────────── */

fillPaper();

setState({ zoom: pickInitialZoom() });

const history = new History(baseCanvas, {
  limit: 20,
  onChange: () => renderUI(state, history),
});

const tools = createTools({
  canvas: baseCanvas,
  overlayCanvas,
  hitArea: canvasStack,
  history,
  onPointer: (point) => renderCoords(point),
  onCommit: () => setState({ dirty: true }),
  onNotice: (message) => toast(message),
});

initUI({ onAction: handleAction });
subscribe((next) => renderUI(next, history));
renderUI(state, history);
renderCoords(null);
baseCanvas.focus({ preventScroll: true });

window.addEventListener("beforeunload", (event) => {
  if (!state.dirty) return;
  event.preventDefault();
  event.returnValue = "";
});

/* ── 액션 ─────────────────────────────────────────────── */

async function handleAction(action, value) {
  switch (action) {
    case "tool":
      selectTool(value);
      break;
    case "size":
      setState({ size: value });
      break;
    case "fill":
      setState({ fill: value });
      break;
    case "color":
      setState({ ink: value });
      break;
    case "zoom":
      setZoom(value);
      break;
    case "undo":
      undo();
      break;
    case "redo":
      redo();
      break;
    case "new":
      await newDocument();
      break;
    case "clear":
      await clearCanvas();
      break;
    case "save":
      await savePNG();
      break;
    case "about":
      showAbout();
      break;
    case "shortcuts":
      showShortcuts();
      break;
    case "open":
      toast("이미지 열기는 M4에서 만나요");
      break;
    case "soon":
      toast(`‘${value.label}’은 다음 단계에서 만나요 ✎`);
      break;
    default:
      break;
  }
}

const READY_TOOLS = new Set([
  "pen",
  "eraser",
  "bucket",
  "line",
  "rect",
  "roundRect",
  "ellipse",
]);

function selectTool(tool) {
  tools.cancelActive();
  if (READY_TOOLS.has(tool)) {
    const patch = { tool };
    // 페인트 통은 채울 것이 필요하니, 외곽선만 상태라면 단색으로 바꿔 준다.
    if (tool === "bucket" && state.fill === "none") patch.fill = "solid";
    setState(patch);
    return;
  }
  toast(`‘${TOOL_LABELS[tool] ?? tool}’은 곧 만나요 ✎`);
}

/* ── 실행 취소 / 다시 실행 ─────────────────────────────── */

function undo() {
  tools.cancelActive();
  if (history.undo()) setState({ dirty: true });
}

function redo() {
  tools.cancelActive();
  if (history.redo()) setState({ dirty: true });
}

/* ── 파일 ─────────────────────────────────────────────── */

async function savePNG() {
  const blob = await new Promise((resolve) => baseCanvas.toBlob(resolve, "image/png"));
  if (!blob) {
    toast("저장에 실패했어요. 다시 해볼까요?");
    return;
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `picopaint-${timestamp()}.png`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);

  setState({ dirty: false });
  toast("PNG로 저장했어요 ♡");
}

async function newDocument() {
  if (!isCanvasBlank()) {
    const ok = await askConfirm({
      title: "새로 만들기",
      message: "지금 그림을 지우고 새 종이를 꺼낼까요?",
      confirmLabel: "새로 시작",
    });
    if (!ok) return;
  }

  tools.cancelActive();
  history.reset();
  fillPaper();
  clearOverlay();
  setState({ dirty: false });
  renderCoords(null);
  toast("새 종이를 꺼냈어요");
}

async function clearCanvas() {
  if (isCanvasBlank()) return;

  const ok = await askConfirm({
    title: "캔버스 비우기",
    message: "캔버스의 그림을 모두 지울까요? 실행 취소로 되돌릴 수 있어요.",
    confirmLabel: "비우기",
  });
  if (!ok) return;

  tools.cancelActive();
  history.snapshot();
  fillPaper();
  clearOverlay();
  setState({ dirty: true });
  renderCoords(null);
  toast("캔버스를 비웠어요");
}

/* ── 보기 ─────────────────────────────────────────────── */

function setZoom(zoom) {
  if (!ZOOMS.includes(zoom) || zoom === state.zoom) return;

  const viewportRect = canvasViewport.getBoundingClientRect();
  const stageRect = canvasStage.getBoundingClientRect();
  const anchorX = stageRect.width
    ? (viewportRect.left + viewportRect.width / 2 - stageRect.left) / stageRect.width
    : 0.5;
  const anchorY = stageRect.height
    ? (viewportRect.top + viewportRect.height / 2 - stageRect.top) / stageRect.height
    : 0.5;

  setState({ zoom });

  const nextRect = canvasStage.getBoundingClientRect();
  canvasViewport.scrollLeft +=
    nextRect.left + nextRect.width * anchorX - (viewportRect.left + viewportRect.width / 2);
  canvasViewport.scrollTop +=
    nextRect.top + nextRect.height * anchorY - (viewportRect.top + viewportRect.height / 2);
}

/* ── 단축키 ───────────────────────────────────────────── */

document.addEventListener("keydown", (event) => {
  if (document.querySelector("dialog[open]")) return;

  const target = event.target;
  if (
    target instanceof HTMLElement &&
    (target.matches("input, textarea, select") || target.isContentEditable)
  ) {
    return;
  }

  const mod = event.metaKey || event.ctrlKey;
  const key = event.key.toLowerCase();

  if (mod && key === "s") {
    event.preventDefault();
    savePNG();
    return;
  }

  if (mod && key === "n") {
    event.preventDefault();
    newDocument();
    return;
  }

  if (mod && key === "z") {
    event.preventDefault();
    if (event.shiftKey) redo();
    else undo();
    return;
  }

  if (!mod && event.key === "[") {
    event.preventDefault();
    stepSize(-1);
    return;
  }

  if (!mod && event.key === "]") {
    event.preventDefault();
    stepSize(1);
    return;
  }

  if (event.key === "Escape") {
    closeMenus();
    return;
  }

  if (mod || event.altKey || event.shiftKey) return;

  const tool = TOOL_SHORTCUTS[key];
  if (tool) {
    event.preventDefault();
    selectTool(tool);
  }
});

/* ── 도우미 ───────────────────────────────────────────── */

function fillPaper() {
  ctx.save();
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  ctx.restore();
}

function clearOverlay() {
  overlayCtx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
}

function isCanvasBlank() {
  const data = ctx.getImageData(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT).data;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] !== 255 || data[i + 1] !== 255 || data[i + 2] !== 255) return false;
  }
  return true;
}

function pickInitialZoom() {
  const wide = window.innerWidth >= 1120;
  const tall = window.innerHeight >= 820;
  return wide && tall ? 2 : 1;
}

function timestamp() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  return [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
    "-",
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds()),
  ].join("");
}

// 향후 디버깅용 (M2 이후 제거 예정)
window.PicoPaint = { state, history, getFillOption };
