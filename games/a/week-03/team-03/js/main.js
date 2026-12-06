import { W, H, state, TOOLS } from './state.js';
import { PATTERNS, drawSwatch } from './patterns.js';
import { initTools, renderOverlay, commitText } from './tools.js';
import { initPops, relayoutPops } from './pops.js';

const baseCanvas = document.querySelector('#base');
const overlayCanvas = document.querySelector('#overlay');
const frame = document.querySelector('#canvas-frame');
const textLayer = document.querySelector('#text-layer');
const toolsEl = document.querySelector('#tools');
const patternsEl = document.querySelector('#patterns');

const baseCtx = baseCanvas.getContext('2d', { willReadFrequently: true });
const overlayCtx = overlayCanvas.getContext('2d');

baseCtx.imageSmoothingEnabled = false;
overlayCtx.imageSmoothingEnabled = false;

baseCtx.fillStyle = '#fff';
baseCtx.fillRect(0, 0, W, H);

const ICONS = {
  text: `<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><text x="10" y="15.5" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="15" font-weight="700" fill="currentColor">T</text></svg>`,
  select: `<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3.5" y="3.5" width="13" height="13" stroke-dasharray="3 2"/></svg>`,
  pen: `<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M4 16.5l1.2-4.2L13.8 3.7l2.5 2.5-8.6 8.6z"/><path d="M11.8 5.7l2.5 2.5"/></svg>`,
  eraser: `<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><g transform="rotate(-38 10 10)"><rect x="3.5" y="8" width="13" height="6.5" fill="#fff" stroke="currentColor" stroke-width="1.3"/><path d="M7 8v6.5" stroke="currentColor" stroke-width="1.3"/></g></svg>`,
  line: `<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><line x1="4" y1="16" x2="16" y2="4" stroke="currentColor" stroke-width="1.5"/></svg>`,
  rect: `<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3.5" y="4.5" width="13" height="11"/></svg>`,
  oval: `<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><ellipse cx="10" cy="10" rx="7" ry="5.5"/></svg>`,
};

const TOOL_HINTS = {
  text: '클릭한 곳에 입력하고, 바깥을 클릭하거나 ⌘/Ctrl+Enter로 완료',
  select: '드래그로 선택 · 내부 드래그로 이동 · Delete로 삭제',
  pen: '1px 자유곡선',
  eraser: '8×8 흰색 지우개',
  line: 'Shift로 45° 단위 제한',
  rect: 'Shift로 정사각형 · 선택한 패턴으로 채움',
  oval: 'Shift로 정원 · 선택한 패턴으로 채움',
};

const toolButtons = new Map();
const patternButtons = [];

/** 버튼마다 조금씩 다른 기울기와 삐뚤빼뚤한 모서리를 부여한다. */
function pseudoRandom(index, salt) {
  const value = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

function makeOrganic(element, seed) {
  const tilt = pseudoRandom(seed, 1) * 3.6 - 1.8;
  element.style.setProperty('--tilt', `${tilt.toFixed(2)}deg`);

  const a = Math.round(34 + pseudoRandom(seed, 2) * 32);
  const b = Math.round(36 + pseudoRandom(seed, 3) * 30);
  const c = Math.round(34 + pseudoRandom(seed, 4) * 32);
  const d = Math.round(36 + pseudoRandom(seed, 5) * 30);
  const e = Math.round(38 + pseudoRandom(seed, 6) * 28);
  const f = Math.round(36 + pseudoRandom(seed, 7) * 30);
  const g = Math.round(34 + pseudoRandom(seed, 8) * 32);
  const h = Math.round(38 + pseudoRandom(seed, 9) * 28);

  element.style.setProperty('--blob', `${a}% ${b}% ${c}% ${d}% / ${e}% ${f}% ${g}% ${h}%`);
}

function buildTools() {
  TOOLS.forEach((tool) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tool';
    button.dataset.tool = tool.id;
    button.title = `${tool.label} (${tool.key}) — ${TOOL_HINTS[tool.id]}`;
    button.setAttribute('aria-label', `${tool.label} 도구`);
    button.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-keyshortcuts', tool.key);
    button.innerHTML = ICONS[tool.id];
    button.addEventListener('click', () => selectTool(tool.id));
    makeOrganic(button, TOOLS.indexOf(tool) + 1);

    toolButtons.set(tool.id, button);
    toolsEl.appendChild(button);
  });
}

function buildPatterns() {
  PATTERNS.forEach((pattern, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pattern';
    button.dataset.pattern = String(index);
    button.title = pattern.name;
    button.setAttribute('aria-label', `${pattern.name} 패턴`);
    button.setAttribute('aria-pressed', 'false');

    const swatch = document.createElement('canvas');
    swatch.width = 8;
    swatch.height = 8;
    swatch.setAttribute('aria-hidden', 'true');
    drawSwatch(swatch, index);

    button.appendChild(swatch);
    button.addEventListener('click', () => selectPattern(index));
    makeOrganic(button, index + 31);

    patternButtons.push(button);
    patternsEl.appendChild(button);
  });
}

function selectTool(id) {
  commitText();

  state.tool = id;
  if (id !== 'select') state.selection = null;

  frame.dataset.tool = id;
  frame.classList.remove('can-move');

  toolButtons.forEach((button, key) => {
    button.setAttribute('aria-pressed', String(key === id));
  });

  renderOverlay();
}

function selectPattern(index) {
  state.pattern = index;
  patternButtons.forEach((button, i) => {
    button.setAttribute('aria-pressed', String(i === index));
  });
}

function fitCanvas() {
  commitText();

  // 팔레트(84) + 캔버스 여백(28) + 캔버스 테두리(4) + 창 테두리(8) + 바깥 여백(24)
  const chromeW = 84 + 28 + 4 + 8 + 24;
  // 제목 표시줄(48) + 캔버스 여백/테두리(32) + 창 테두리(8) + 확인 바/간격/여백(80)
  const chromeH = 48 + 32 + 8 + 80;

  const availableW = window.innerWidth - chromeW;
  const availableH = window.innerHeight - chromeH;

  let scale = Math.min(3, availableW / W, availableH / H);
  if (scale >= 1) {
    scale = Math.floor(scale);
  } else {
    scale = Math.max(0.4, scale);
  }

  const cssW = Math.round(W * scale);
  const cssH = Math.round(H * scale);

  baseCanvas.style.width = `${cssW}px`;
  baseCanvas.style.height = `${cssH}px`;
  overlayCanvas.style.width = `${cssW}px`;
  overlayCanvas.style.height = `${cssH}px`;
}

buildTools();
buildPatterns();

initTools({
  baseCanvas,
  baseCtx,
  overlayCanvas,
  overlayCtx,
  frame,
  textLayer,
  onToolChange: selectTool,
});

initPops({ canvas: baseCanvas });

selectTool('pen');
selectPattern(0);
fitCanvas();

window.addEventListener('resize', () => {
  fitCanvas();
  relayoutPops();
});
