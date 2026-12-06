(() => {
  'use strict';

  /* ------------------------------------------------------------------ *
   *  PICO PAINT
   *  MacPaint를 아주 작게 줄인 바닐라 캔버스 그림판.
   *  - 확정 레이어(paint) / 미리보기 레이어(preview) 2장
   *  - 도구 9개 + 다중 되돌리기
   *  - 색상 3개, 8x8 도트 패턴 10개
   * ------------------------------------------------------------------ */

  const W = 640;
  const H = 480;
  const MAX_HISTORY = 25;
  const PEN_SIZES = [1, 2, 4, 8];
  const ERASER_SIZES = [8, 16, 32, 64, 'inf'];
  const TEXT_SIZES = [16, 24, 32, 48];
  const TEXT_FONT = 'ui-sans-serif, -apple-system, "Helvetica Neue", Arial, sans-serif';
  const CANVAS_BG = '#eaf4f4';
  const EDITOR_WIDTH = 300;
  const EDITOR_HEIGHT = 102;

  const paintCanvas = document.getElementById('paint-canvas');
  const previewCanvas = document.getElementById('preview-canvas');
  const paintCtx = paintCanvas.getContext('2d', { willReadFrequently: true });
  const previewCtx = previewCanvas.getContext('2d');
  const stack = document.getElementById('canvas-stack');
  const canvasArea = document.getElementById('canvas-area');
  const undoBtn = document.getElementById('undo');
  const redoBtn = document.getElementById('redo');
  const colorsEl = document.getElementById('colors');
  const patternsEl = document.getElementById('patterns');
  const sizesEl = document.getElementById('sizes');
  const sizeLabel = document.getElementById('size-label');
  const fillToggle = document.getElementById('fill-toggle');
  const textEditor = document.getElementById('text-editor');
  const textInput = document.getElementById('text-input');
  const textApply = document.getElementById('text-apply');
  const textCancel = document.getElementById('text-cancel');
  const rainbowToggle = document.getElementById('rainbow-toggle');
  const toolButtons = Array.from(document.querySelectorAll('.tool'));

  /* ------------------------------------------------------------------ *
   *  데이터
   * ------------------------------------------------------------------ */

  const COLORS = [
    { id: 'black', value: '#000000', name: '검정', check: '#ffffff' },
    { id: 'white', value: '#ffffff', name: '흰색', check: '#17181b' },
    { id: 'red', value: '#e0201b', name: '빨강', check: '#ffffff' },
    { id: 'pink', value: '#ff4f9a', name: '분홍', check: '#17181b' },
    { id: 'orange', value: '#ff7a18', name: '주황', check: '#17181b' },
    { id: 'yellow', value: '#ffd23f', name: '노랑', check: '#17181b' },
    { id: 'green', value: '#53d769', name: '초록', check: '#17181b' },
    { id: 'mint', value: '#2ee6c5', name: '민트', check: '#17181b' },
    { id: 'blue', value: '#4d8dff', name: '파랑', check: '#ffffff' },
    { id: 'violet', value: '#a45cff', name: '보라', check: '#ffffff' },
  ];

  const RAINBOW_COLORS = [
    '#ff4f9a',
    '#ff7a18',
    '#ffd23f',
    '#53d769',
    '#2ee6c5',
    '#4d8dff',
    '#a45cff',
    '#19c8d8',
  ];

  const PATTERNS = [
    { id: 'dots25', label: '25% 도트', test: (x, y) => x % 2 === 0 && y % 2 === 0 },
    { id: 'checker50', label: '50% 체커', test: (x, y) => (x + y) % 2 === 0 },
    { id: 'dots75', label: '75% 도트', test: (x, y) => !(x % 2 === 0 && y % 2 === 0) },
    { id: 'horizontal', label: '가로줄', test: (x, y) => y % 2 === 0 },
    { id: 'vertical', label: '세로줄', test: (x, y) => x % 2 === 0 },
    { id: 'diagonal', label: '대각선', test: (x, y) => (x + y) % 4 === 0 },
    { id: 'diagonalBack', label: '역대각선', test: (x, y) => (x - y + 8) % 4 === 0 },
    { id: 'crosshatch', label: '크로스해치', test: (x, y) => x % 4 === 0 || y % 4 === 0 },
    { id: 'polka', label: '점 격자', test: (x, y) => (x % 4 === 1 && y % 4 === 1) || (x % 4 === 3 && y % 4 === 3) },
    { id: 'basket', label: '바스켓', test: (x, y) => (x % 4 < 2) === (y % 4 < 2) },
  ];

  const TOOL_KEYS = {
    v: 'select',
    h: 'hand',
    g: 'bucket',
    p: 'pen',
    e: 'eraser',
    t: 'text',
    o: 'ellipse',
    r: 'rect',
    y: 'triangle',
    s: 'star',
  };

  const state = {
    tool: 'pen',
    color: COLORS[0].value,
    patternId: 'checker50',
    penSize: 2,
    eraserSize: 16,
    textSize: 32,
    rainbow: true,
    fillShapes: false,
    selection: null,       // { x, y, w, h }
    mode: null,            // stroke | shape | select | move | hand
    start: null,
    current: null,
    last: null,
    floating: null,        // 선택 이동 중인 픽셀 캔버스
    pendingSnapshot: null, // 선택 이동을 확정할 때 기록할 스냅샷
    moveStart: null,
    moveOffset: { x: 0, y: 0 },
    shiftKey: false,
  };

  const history = [];
  const redoStack = [];
  const tileCache = new Map();
  let marqueeRAF = null;
  let dashOffset = 0;
  let handStart = null;
  let textOpen = false;
  let textAnchor = null;
  let sparkleTravel = 0;
  let sparkleCount = 0;
  let rainbowTravel = 0;
  let rainbowColor = RAINBOW_COLORS[0];

  /* ------------------------------------------------------------------ *
   *  작은 유틸
   * ------------------------------------------------------------------ */

  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

  function getPos(e) {
    const r = paintCanvas.getBoundingClientRect();
    return {
      x: clamp(Math.round((e.clientX - r.left) * (W / r.width)), 0, W),
      y: clamp(Math.round((e.clientY - r.top) * (H / r.height)), 0, H),
    };
  }

  function pointInRect(p, r) {
    return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
  }

  function normalizeRect(a, b) {
    return {
      x: Math.min(a.x, b.x),
      y: Math.min(a.y, b.y),
      w: Math.abs(b.x - a.x),
      h: Math.abs(b.y - a.y),
    };
  }

  function clampRect(r) {
    const x = clamp(Math.round(r.x), 0, W);
    const y = clamp(Math.round(r.y), 0, H);
    const x2 = clamp(Math.round(r.x + r.w), 0, W);
    const y2 = clamp(Math.round(r.y + r.h), 0, H);
    return { x, y, w: x2 - x, h: y2 - y };
  }

  function shapeRect(a, b, constrain) {
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    if (constrain) {
      const m = Math.max(Math.abs(dx), Math.abs(dy));
      dx = (dx < 0 ? -1 : 1) * m;
      dy = (dy < 0 ? -1 : 1) * m;
    }
    return {
      x: Math.min(a.x, a.x + dx),
      y: Math.min(a.y, a.y + dy),
      w: Math.abs(dx),
      h: Math.abs(dy),
    };
  }

  /* ------------------------------------------------------------------ *
   *  패턴
   * ------------------------------------------------------------------ */

  function makeTile(pattern, color) {
    const c = document.createElement('canvas');
    c.width = 8;
    c.height = 8;
    const g = c.getContext('2d');
    g.fillStyle = color;
    for (let y = 0; y < 8; y += 1) {
      for (let x = 0; x < 8; x += 1) {
        if (pattern.test(x, y)) g.fillRect(x, y, 1, 1);
      }
    }
    return c;
  }

  function getTile(patternId, color) {
    const key = `${patternId}|${color}`;
    let tile = tileCache.get(key);
    if (!tile) {
      const pattern = PATTERNS.find((p) => p.id === patternId) || PATTERNS[1];
      tile = makeTile(pattern, color);
      tileCache.set(key, tile);
    }
    return tile;
  }

  function getPattern(ctx) {
    const tile = getTile(state.patternId, state.color);
    return ctx.createPattern(tile, 'repeat');
  }

  function renderPatternSwatches() {
    for (const btn of patternsEl.children) {
      const canvas = btn.querySelector('canvas');
      const g = canvas.getContext('2d');
      g.clearRect(0, 0, canvas.width, canvas.height);
      const pattern = getPattern(g);
      if (pattern) {
        g.fillStyle = pattern;
        g.fillRect(0, 0, canvas.width, canvas.height);
      }
    }
  }

  /* ------------------------------------------------------------------ *
   *  팔레트 UI
   * ------------------------------------------------------------------ */

  function syncRainbowToggle() {
    rainbowToggle.setAttribute('aria-pressed', String(state.rainbow));
  }

  function pickRainbowColor(prev = null) {
    let next = prev;
    for (let i = 0; i < 16 && next === prev; i += 1) {
      next = RAINBOW_COLORS[Math.floor(Math.random() * RAINBOW_COLORS.length)];
    }
    return next;
  }

  function selectColor(value) {
    const changed = state.color !== value;
    state.color = value;

    // 색을 직접 고르면 무지개 펜은 자동으로 꺼진다.
    if (state.rainbow) {
      state.rainbow = false;
      syncRainbowToggle();
    }

    if (changed) {
      syncColorButtons();
      renderPatternSwatches();
    }

    if (textOpen) textInput.focus({ preventScroll: true });
  }

  function syncColorButtons() {
    for (const btn of colorsEl.children) {
      const active = btn.dataset.hex === state.color;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
  }

  function syncPatternButtons() {
    for (const btn of patternsEl.children) {
      const active = btn.dataset.pattern === state.patternId;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
  }

  function currentSizeValue() {
    if (state.tool === 'eraser') return state.eraserSize;
    if (state.tool === 'text') return state.textSize;
    return state.penSize;
  }

  function selectSize(size) {
    if (state.tool === 'eraser') state.eraserSize = size;
    else if (state.tool === 'text') state.textSize = size;
    else state.penSize = size;
    syncSizeButtons();
    if (textOpen) textInput.focus({ preventScroll: true });
  }

  function syncSizeButtons() {
    const current = currentSizeValue();
    for (const btn of sizesEl.children) {
      const active = btn.dataset.size === String(current);
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
  }

  function sizeConfig() {
    if (state.tool === 'eraser') {
      return { label: 'ERASER', values: ERASER_SIZES, aria: '지우개 크기' };
    }
    if (state.tool === 'text') {
      return { label: 'TEXT', values: TEXT_SIZES, aria: '텍스트 크기' };
    }
    return { label: 'SIZE', values: PEN_SIZES, aria: '펜 굵기' };
  }

  function renderSizeOptions() {
    const config = sizeConfig();
    sizeLabel.textContent = config.label;
    sizesEl.setAttribute('aria-label', config.aria);
    sizesEl.replaceChildren();

    for (const size of config.values) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'size';
      btn.dataset.size = String(size);
      btn.textContent = size === 'inf' ? '∞' : String(size);

      let title;
      if (size === 'inf') title = '무한 지우개 · 캔버스 전체 지우기';
      else if (state.tool === 'eraser') title = `지우개 ${size}px`;
      else if (state.tool === 'text') title = `텍스트 크기 ${size}px`;
      else title = `펜 굵기 ${size}px`;

      btn.title = title;
      btn.setAttribute('aria-label', title);
      btn.setAttribute('aria-pressed', 'false');
      btn.addEventListener('click', () => selectSize(size));
      sizesEl.appendChild(btn);
    }

    syncSizeButtons();
  }

  function buildPalette() {
    for (const color of COLORS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'color';
      btn.dataset.hex = color.value;
      btn.style.background = color.value;
      btn.style.setProperty('--check', color.check);
      btn.title = color.name;
      btn.setAttribute('aria-label', color.name);
      btn.setAttribute('aria-pressed', 'false');
      btn.addEventListener('click', () => selectColor(color.value));
      colorsEl.appendChild(btn);
    }

    for (const pattern of PATTERNS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pattern';
      btn.dataset.pattern = pattern.id;
      btn.title = pattern.label;
      btn.setAttribute('aria-label', `패턴: ${pattern.label}`);
      btn.setAttribute('aria-pressed', 'false');

      const canvas = document.createElement('canvas');
      canvas.width = 16;
      canvas.height = 16;
      btn.appendChild(canvas);

      btn.addEventListener('click', () => {
        state.patternId = pattern.id;
        syncPatternButtons();
      });
      patternsEl.appendChild(btn);
    }

    syncColorButtons();
    syncPatternButtons();
    renderPatternSwatches();
  }

  /* ------------------------------------------------------------------ *
   *  텍스트
   * ------------------------------------------------------------------ */

  function drawText(text, anchor) {
    pushHistory();
    paintCtx.save();
    paintCtx.font = `600 ${state.textSize}px ${TEXT_FONT}`;
    paintCtx.textAlign = 'left';
    paintCtx.textBaseline = 'top';

    // 살짝 떠 보이는 그림자
    paintCtx.globalAlpha = 0.22;
    paintCtx.fillStyle = shadeColor(state.color, 0.25);
    paintCtx.fillText(text, anchor.x + 1.2, anchor.y + 1.6);

    paintCtx.globalAlpha = 0.94;
    paintCtx.fillStyle = state.color;
    paintCtx.fillText(text, anchor.x, anchor.y);

    if (state.color !== '#ffffff') {
      paintCtx.globalAlpha = 0.38;
      paintCtx.fillStyle = '#ffffff';
      paintCtx.fillText(text, anchor.x - 0.8, anchor.y - 0.8);
    }

    const metrics = paintCtx.measureText(text);
    const sparkleSize = Math.max(1.8, Math.min(3.8, state.textSize * 0.07));
    drawSparkle(anchor.x - 3, anchor.y + 4, sparkleSize * 0.9, 'cyan');
    drawSparkle(
      anchor.x + metrics.width + 3,
      anchor.y + state.textSize * 0.2,
      sparkleSize,
      'pink',
    );

    paintCtx.restore();
  }

  function closeTextEditor(commit) {
    if (!textOpen) return;
    const value = textInput.value;
    const anchor = textAnchor;

    textOpen = false;
    textAnchor = null;
    textEditor.hidden = true;
    textInput.value = '';

    if (!commit || !anchor) return;
    const text = value.trim();
    if (text) drawText(text, anchor);
  }

  function commitText() {
    closeTextEditor(true);
  }

  function cancelText() {
    closeTextEditor(false);
  }

  function openTextEditor(pos) {
    if (textOpen) commitText();

    textAnchor = { x: pos.x, y: pos.y };
    textOpen = true;
    textInput.value = '';

    const left = clamp(pos.x + 14, 8, W - EDITOR_WIDTH - 8);
    const top = clamp(pos.y + 14, 8, H - EDITOR_HEIGHT - 8);
    textEditor.style.left = `${left}px`;
    textEditor.style.top = `${top}px`;
    textEditor.hidden = false;
    textInput.focus({ preventScroll: true });
    textInput.select();
  }

  /* ------------------------------------------------------------------ *
   *  히스토리
   * ------------------------------------------------------------------ */

  function snapshot() {
    return paintCtx.getImageData(0, 0, W, H);
  }

  function updateHistoryButtons() {
    const undoCount = history.length;
    const redoCount = redoStack.length;
    undoBtn.disabled = undoCount === 0;
    redoBtn.disabled = redoCount === 0;
    undoBtn.title = undoCount ? `뒤로가기 · ${undoCount}단계 (Ctrl/⌘+Z)` : '뒤로가기 (Ctrl/⌘+Z)';
    redoBtn.title = redoCount ? `앞으로가기 · ${redoCount}단계 (Ctrl/⌘+Shift+Z)` : '앞으로가기 (Ctrl/⌘+Shift+Z)';
  }

  function recordSnapshot(imageData) {
    // 새 작업이 시작되면 앞으로가기 기록은 더 이상 유효하지 않다.
    history.push(imageData || snapshot());
    if (history.length > MAX_HISTORY) history.shift();
    redoStack.length = 0;
    updateHistoryButtons();
  }

  function pushHistory() {
    recordSnapshot(null);
  }

  function undo() {
    if (!history.length) return;
    cancelText();
    abortInteraction();
    clearSelection();
    const current = snapshot();
    paintCtx.putImageData(history.pop(), 0, 0);
    redoStack.push(current);
    if (redoStack.length > MAX_HISTORY) redoStack.shift();
    updateHistoryButtons();
  }

  function redo() {
    if (!redoStack.length) return;
    cancelText();
    abortInteraction();
    clearSelection();
    const current = snapshot();
    paintCtx.putImageData(redoStack.pop(), 0, 0);
    history.push(current);
    if (history.length > MAX_HISTORY) history.shift();
    updateHistoryButtons();
  }

  /* ------------------------------------------------------------------ *
   *  도구 상태
   * ------------------------------------------------------------------ */

  function syncToolButtons() {
    for (const btn of toolButtons) {
      const active = btn.dataset.tool === state.tool;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    stack.dataset.tool = state.tool;
  }

  function setTool(tool) {
    if (state.tool === tool) return;
    if (textOpen) commitText();
    abortInteraction();
    clearSelection();
    state.tool = tool;
    syncToolButtons();
    renderSizeOptions();
  }

  /* ------------------------------------------------------------------ *
   *  미리보기 / 선택 점선
   * ------------------------------------------------------------------ */

  function traceShape(g, r, tool) {
    const { x, y, w, h } = r;
    g.beginPath();
    if (tool === 'rect') {
      g.rect(x, y, w, h);
    } else if (tool === 'ellipse') {
      g.ellipse(
        x + w / 2,
        y + h / 2,
        Math.max(w / 2, 0.01),
        Math.max(h / 2, 0.01),
        0,
        0,
        Math.PI * 2,
      );
    } else if (tool === 'triangle') {
      g.moveTo(x + w / 2, y);
      g.lineTo(x + w, y + h);
      g.lineTo(x, y + h);
      g.closePath();
    } else if (tool === 'star') {
      const cx = x + w / 2;
      const cy = y + h / 2;
      const rx = w / 2;
      const ry = h / 2;
      for (let i = 0; i < 10; i += 1) {
        const angle = -Math.PI / 2 + (i * Math.PI) / 5;
        const factor = i % 2 === 0 ? 1 : 0.42;
        const px = cx + Math.cos(angle) * rx * factor;
        const py = cy + Math.sin(angle) * ry * factor;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.closePath();
    }
  }

  function drawShape(g, r, tool) {
    if (r.w <= 0 && r.h <= 0) return;
    const pattern = state.fillShapes ? getPattern(g) : null;
    g.save();
    g.lineWidth = 2;
    g.strokeStyle = state.color;
    g.lineJoin = 'miter';
    g.lineCap = 'butt';
    traceShape(g, r, tool);
    if (pattern) {
      g.fillStyle = pattern;
      g.fill();
    }

    // 유리 테두리: 옅은 청록 번짐 + 어두운 림 + 본체 + 비스듬한 하이라이트
    g.globalAlpha = 0.1;
    g.strokeStyle = '#bff8ff';
    g.lineWidth = 5;
    g.stroke();

    g.globalAlpha = 0.34;
    g.strokeStyle = shadeColor(state.color, 0.5);
    g.lineWidth = 3.4;
    g.stroke();

    g.globalAlpha = 0.94;
    g.strokeStyle = state.color;
    g.lineWidth = 2;
    g.stroke();

    if (state.color !== '#ffffff') {
      g.save();
      g.translate(-0.6, -0.6);
      g.globalAlpha = 0.8;
      g.strokeStyle = '#ffffff';
      g.lineWidth = 0.7;
      g.stroke();
      g.restore();
    }

    g.restore();
  }

  function drawMarquee(g, r) {
    if (r.w <= 0 || r.h <= 0) return;
    const x = r.x + 0.5;
    const y = r.y + 0.5;
    const w = Math.max(0, r.w - 1);
    const h = Math.max(0, r.h - 1);
    g.save();
    g.lineWidth = 1;
    g.setLineDash([]);
    g.strokeStyle = 'rgba(255, 255, 255, 0.95)';
    g.strokeRect(x, y, w, h);
    g.strokeStyle = '#000000';
    g.setLineDash([4, 4]);
    g.lineDashOffset = -dashOffset;
    g.strokeRect(x, y, w, h);
    g.restore();
  }

  function renderOverlay() {
    previewCtx.clearRect(0, 0, W, H);

    if (state.mode === 'shape' && state.start && state.current) {
      drawShape(previewCtx, shapeRect(state.start, state.current, state.shiftKey), state.tool);
      return;
    }

    if (state.mode === 'move' && state.floating && state.selection) {
      const x = state.selection.x + state.moveOffset.x;
      const y = state.selection.y + state.moveOffset.y;
      previewCtx.drawImage(state.floating, x, y);
      drawMarquee(previewCtx, { x, y, w: state.selection.w, h: state.selection.h });
      return;
    }

    if (state.mode === 'select' && state.start && state.current) {
      drawMarquee(previewCtx, clampRect(normalizeRect(state.start, state.current)));
      return;
    }

    if (state.selection) drawMarquee(previewCtx, state.selection);
  }

  function stepMarquee() {
    marqueeRAF = null;
    if (!state.selection) return;
    dashOffset = (dashOffset + 0.5) % 8;
    renderOverlay();
    marqueeRAF = requestAnimationFrame(stepMarquee);
  }

  function startMarquee() {
    if (marqueeRAF == null) marqueeRAF = requestAnimationFrame(stepMarquee);
  }

  function stopMarquee() {
    if (marqueeRAF != null) {
      cancelAnimationFrame(marqueeRAF);
      marqueeRAF = null;
    }
  }

  function clearSelection() {
    state.selection = null;
    stopMarquee();
    previewCtx.clearRect(0, 0, W, H);
  }

  /* ------------------------------------------------------------------ *
   *  그리기
   * ------------------------------------------------------------------ */

  function shadeColor(hex, factor) {
    const value = parseInt(hex.slice(1), 16);
    const r = Math.round(((value >> 16) & 255) * factor);
    const g = Math.round(((value >> 8) & 255) * factor);
    const b = Math.round((value & 255) * factor);
    return `rgb(${r}, ${g}, ${b})`;
  }

  function traceSparkle(g, x, y, size) {
    g.beginPath();
    g.moveTo(x, y - size);
    g.quadraticCurveTo(x + size * 0.16, y - size * 0.16, x + size, y);
    g.quadraticCurveTo(x + size * 0.16, y + size * 0.16, x, y + size);
    g.quadraticCurveTo(x - size * 0.16, y + size * 0.16, x - size, y);
    g.quadraticCurveTo(x - size * 0.16, y - size * 0.16, x, y - size);
    g.closePath();
  }

  function drawSparkle(x, y, size, tint) {
    const g = paintCtx;
    const color = tint === 'pink' ? '#ff86c8' : '#45e5ff';

    g.save();
    g.globalAlpha = 0.2;
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, size * 2.4, 0, Math.PI * 2);
    g.fill();

    if (size >= 2.2) {
      g.globalAlpha = 0.55;
      g.strokeStyle = '#ffffff';
      g.lineWidth = 0.7;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x - size * 1.8, y);
      g.lineTo(x + size * 1.8, y);
      g.moveTo(x, y - size * 1.8);
      g.lineTo(x, y + size * 1.8);
      g.stroke();
    }

    g.globalAlpha = 0.88;
    g.fillStyle = color;
    traceSparkle(g, x, y, size);
    g.fill();

    g.globalAlpha = 0.98;
    g.fillStyle = '#ffffff';
    traceSparkle(g, x, y, size * 0.56);
    g.fill();

    g.globalAlpha = 0.82;
    g.fillStyle = color;
    g.fillRect(x + size * 0.95, y + size * 0.15, 1, 1);
    g.fillRect(x - size * 1.05, y - size * 0.5, 1, 1);
    g.restore();
  }

  function maybeSparkle(from, to, width) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.001) return;

    sparkleTravel += len;
    if (sparkleTravel < 24 + width * 2) return;

    sparkleTravel = 0;
    sparkleCount += 1;

    let nx = -dy / len;
    let ny = dx / len;
    if (nx + ny > 0) {
      nx = -nx;
      ny = -ny;
    }

    const along = (Math.random() - 0.5) * len * 0.5;
    const spread = width * 0.4 + 1.5 + Math.random() * 2.2;
    const x = to.x + nx * spread + (dx / len) * along;
    const y = to.y + ny * spread + (dy / len) * along;
    const big = sparkleCount % 3 === 0;
    const size = Math.min(6.2, 1.9 + width * 0.22 + Math.random() * 1.3 + (big ? 1.6 : 0));

    drawSparkle(x, y, size, sparkleCount % 2 === 0 ? 'cyan' : 'pink');
  }

  // 글라스 데코 펜: 어두운 테두리 + 반투명 본체 + 비스듬한 광택 + 글리터.
  function drawGlassSegment(from, to, width, color) {
    const g = paintCtx;
    g.save();
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(from.x, from.y);
    g.lineTo(to.x, to.y);

    // 유리 가장자리의 옅은 청록 빛 번짐
    if (width >= 3) {
      g.globalAlpha = 0.1;
      g.strokeStyle = '#bff8ff';
      g.lineWidth = width + 5;
      g.stroke();
    }

    // 두께감을 주는 어두운 테두리
    if (width >= 2) {
      g.globalAlpha = 0.34;
      g.strokeStyle = shadeColor(color, 0.5);
      g.lineWidth = width + Math.max(1.2, width * 0.16);
      g.stroke();
    }

    // 반투명 본체
    g.globalAlpha = 0.94;
    g.strokeStyle = color;
    g.lineWidth = width;
    g.stroke();

    if (color !== '#ffffff') {
      // 왼쪽 위에서 떨어지는 하이라이트
      g.save();
      const off = Math.max(0.45, width * 0.14);
      g.translate(-off, -off);
      g.globalAlpha = width >= 2 ? 0.9 : 0.55;
      g.strokeStyle = '#ffffff';
      g.lineWidth = Math.max(0.55, width * 0.26);
      g.stroke();
      g.restore();

      // 오른쪽 아래의 옅은 반사광
      if (width >= 4) {
        g.save();
        g.translate(width * 0.14, width * 0.14);
        g.globalAlpha = 0.3;
        g.strokeStyle = '#d9fbff';
        g.lineWidth = Math.max(0.5, width * 0.1);
        g.stroke();
        g.restore();
      }
    }

    g.restore();
    maybeSparkle(from, to, width);
  }

  function drawGlassDot(pos, width, color) {
    const g = paintCtx;
    g.save();

    if (width >= 2) {
      g.globalAlpha = 0.32;
      g.fillStyle = shadeColor(color, 0.5);
      g.beginPath();
      g.arc(pos.x, pos.y, width / 2 + Math.max(0.8, width * 0.1), 0, Math.PI * 2);
      g.fill();
    }

    g.globalAlpha = 0.94;
    g.fillStyle = color;
    g.beginPath();
    g.arc(pos.x, pos.y, width / 2, 0, Math.PI * 2);
    g.fill();

    if (color !== '#ffffff') {
      g.globalAlpha = 0.9;
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(
        pos.x - width * 0.2,
        pos.y - width * 0.2,
        Math.max(0.55, width * 0.13),
        0,
        Math.PI * 2,
      );
      g.fill();
    }

    g.restore();

    if (width >= 2) {
      drawSparkle(
        pos.x - width * 0.62,
        pos.y - width * 0.68,
        Math.max(2, width * 0.4),
        width >= 5 ? 'pink' : 'cyan',
      );
    }

    if (width >= 4) {
      drawSparkle(
        pos.x + width * 0.55,
        pos.y + width * 0.58,
        Math.max(1.4, width * 0.2),
        'pink',
      );
    }
  }

  function strokeTo(pos) {
    if (!state.last) {
      state.last = pos;
      return;
    }
    const eraser = state.tool === 'eraser';
    if (eraser && state.eraserSize === 'inf') {
      state.last = pos;
      return;
    }

    if (!eraser) {
      const dx = pos.x - state.last.x;
      const dy = pos.y - state.last.y;

      if (state.rainbow) {
        rainbowTravel += Math.hypot(dx, dy);
        if (rainbowTravel > 9 + state.penSize * 1.8) {
          rainbowColor = pickRainbowColor(rainbowColor);
          rainbowTravel = 0;
        }
      }

      const color = state.rainbow ? rainbowColor : state.color;
      drawGlassSegment(state.last, pos, state.penSize, color);
      state.last = pos;
      return;
    }

    paintCtx.save();
    paintCtx.strokeStyle = CANVAS_BG;
    paintCtx.lineWidth = state.eraserSize;
    paintCtx.lineCap = 'round';
    paintCtx.lineJoin = 'round';
    paintCtx.beginPath();
    paintCtx.moveTo(state.last.x, state.last.y);
    paintCtx.lineTo(pos.x, pos.y);
    paintCtx.stroke();
    paintCtx.restore();
    state.last = pos;
  }

  function startStroke(pos) {
    pushHistory();
    state.mode = 'stroke';
    state.last = pos;
    sparkleTravel = 0;
    sparkleCount = 0;
    rainbowTravel = 0;

    if (state.rainbow) {
      rainbowColor = pickRainbowColor(rainbowColor);
    }

    const eraser = state.tool === 'eraser';

    // ∞ 무한 지우개: 한 번 누르는 순간 캔버스 전체를 지운다. (undo 가능)
    if (eraser && state.eraserSize === 'inf') {
      paintCtx.save();
      paintCtx.fillStyle = CANVAS_BG;
      paintCtx.fillRect(0, 0, W, H);
      paintCtx.restore();
      return;
    }

    if (eraser) {
      paintCtx.save();
      paintCtx.fillStyle = CANVAS_BG;
      paintCtx.beginPath();
      paintCtx.arc(pos.x, pos.y, state.eraserSize / 2, 0, Math.PI * 2);
      paintCtx.fill();
      paintCtx.restore();
      return;
    }

    drawGlassDot(pos, state.penSize, state.rainbow ? rainbowColor : state.color);
  }

  function startShape(pos) {
    state.mode = 'shape';
    state.start = pos;
    state.current = pos;
    renderOverlay();
  }

  function commitShape() {
    const r = shapeRect(state.start, state.current, state.shiftKey);
    state.mode = null;
    state.start = null;
    state.current = null;

    if (r.w < 3 && r.h < 3) {
      previewCtx.clearRect(0, 0, W, H);
      return;
    }

    pushHistory();
    drawShape(paintCtx, r, state.tool);
    previewCtx.clearRect(0, 0, W, H);
  }

  /* ------------------------------------------------------------------ *
   *  페인트 통
   * ------------------------------------------------------------------ */

  function floodFill(sx, sy) {
    const img = paintCtx.getImageData(0, 0, W, H);
    const data = img.data;
    const start = (sy * W + sx) * 4;
    const target = [data[start], data[start + 1], data[start + 2], data[start + 3]];

    const mask = new Uint8ClampedArray(W * H * 4);
    const filled = new Uint8Array(W * H);
    const queue = [[sx, sy]];
    let count = 0;

    function matches(x, y) {
      if (x < 0 || y < 0 || x >= W || y >= H) return false;
      const p = y * W + x;
      if (filled[p]) return false;
      const i = p * 4;
      return (
        data[i] === target[0] &&
        data[i + 1] === target[1] &&
        data[i + 2] === target[2] &&
        data[i + 3] === target[3]
      );
    }

    while (queue.length) {
      const [x0, y] = queue.pop();
      if (!matches(x0, y)) continue;

      let x = x0;
      while (x > 0 && matches(x - 1, y)) x -= 1;

      let spanAbove = false;
      let spanBelow = false;

      for (; x < W && matches(x, y); x += 1) {
        const p = y * W + x;
        filled[p] = 1;
        mask[p * 4] = 255;
        mask[p * 4 + 1] = 255;
        mask[p * 4 + 2] = 255;
        mask[p * 4 + 3] = 255;
        count += 1;

        if (y > 0) {
          if (matches(x, y - 1)) {
            if (!spanAbove) {
              queue.push([x, y - 1]);
              spanAbove = true;
            }
          } else {
            spanAbove = false;
          }
        }

        if (y < H - 1) {
          if (matches(x, y + 1)) {
            if (!spanBelow) {
              queue.push([x, y + 1]);
              spanBelow = true;
            }
          } else {
            spanBelow = false;
          }
        }
      }
    }

    if (!count) return false;

    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = W;
    maskCanvas.height = H;
    maskCanvas.getContext('2d').putImageData(new ImageData(mask, W, H), 0, 0);

    const layer = document.createElement('canvas');
    layer.width = W;
    layer.height = H;
    const layerCtx = layer.getContext('2d');
    const pattern = getPattern(layerCtx);
    if (!pattern) return false;

    layerCtx.fillStyle = pattern;
    layerCtx.fillRect(0, 0, W, H);
    layerCtx.globalCompositeOperation = 'destination-in';
    layerCtx.drawImage(maskCanvas, 0, 0);

    paintCtx.drawImage(layer, 0, 0);
    return true;
  }

  function startBucket(pos) {
    const before = snapshot();
    if (floodFill(pos.x, pos.y)) recordSnapshot(before);
  }

  /* ------------------------------------------------------------------ *
   *  선택 / 이동
   * ------------------------------------------------------------------ */

  function finishSelect() {
    const r = clampRect(normalizeRect(state.start, state.current));
    state.mode = null;
    state.start = null;
    state.current = null;

    if (r.w >= 3 && r.h >= 3) {
      state.selection = r;
      startMarquee();
    }
    renderOverlay();
  }

  function beginMove(pos) {
    const sel = state.selection;
    if (!sel) return;

    const floating = document.createElement('canvas');
    floating.width = sel.w;
    floating.height = sel.h;
    floating.getContext('2d').drawImage(paintCanvas, sel.x, sel.y, sel.w, sel.h, 0, 0, sel.w, sel.h);

    state.pendingSnapshot = snapshot();
    state.floating = floating;

    paintCtx.save();
    paintCtx.fillStyle = CANVAS_BG;
    paintCtx.fillRect(sel.x, sel.y, sel.w, sel.h);
    paintCtx.restore();

    state.mode = 'move';
    state.moveStart = pos;
    state.moveOffset = { x: 0, y: 0 };
    renderOverlay();
  }

  function updateMove(pos) {
    const sel = state.selection;
    if (!sel) return;
    const dx = clamp(pos.x - state.moveStart.x, -sel.x, W - sel.x - sel.w);
    const dy = clamp(pos.y - state.moveStart.y, -sel.y, H - sel.y - sel.h);
    state.moveOffset = { x: dx, y: dy };
    renderOverlay();
  }

  function finishMove() {
    const sel = state.selection;
    const floating = state.floating;
    const { x: dx, y: dy } = state.moveOffset;

    state.mode = null;
    state.moveStart = null;
    state.moveOffset = { x: 0, y: 0 };

    if (!sel || !floating) {
      state.floating = null;
      state.pendingSnapshot = null;
      renderOverlay();
      return;
    }

    if (dx === 0 && dy === 0) {
      // 클릭만 한 경우: 떼어낸 픽셀을 원래 자리에 그대로 돌려놓는다.
      paintCtx.drawImage(floating, sel.x, sel.y);
    } else {
      recordSnapshot(state.pendingSnapshot);
      paintCtx.drawImage(floating, sel.x + dx, sel.y + dy);
      state.selection = { x: sel.x + dx, y: sel.y + dy, w: sel.w, h: sel.h };
    }

    state.floating = null;
    state.pendingSnapshot = null;
    renderOverlay();
  }

  function deleteSelection() {
    const sel = state.selection;
    if (!sel) return;
    pushHistory();
    paintCtx.save();
    paintCtx.fillStyle = CANVAS_BG;
    paintCtx.fillRect(sel.x, sel.y, sel.w, sel.h);
    paintCtx.restore();
    clearSelection();
  }

  /* ------------------------------------------------------------------ *
   *  포인터 처리
   * ------------------------------------------------------------------ */

  function startHand(e) {
    state.mode = 'hand';
    handStart = {
      x: e.clientX,
      y: e.clientY,
      left: canvasArea.scrollLeft,
      top: canvasArea.scrollTop,
    };
    stack.classList.add('is-dragging');
  }

  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.button !== 0) return;
    if (state.mode) return;

    e.preventDefault();
    const pos = getPos(e);
    state.shiftKey = e.shiftKey;

    switch (state.tool) {
      case 'select':
        if (state.selection && pointInRect(pos, state.selection)) {
          beginMove(pos);
        } else {
          clearSelection();
          state.mode = 'select';
          state.start = pos;
          state.current = pos;
          renderOverlay();
        }
        break;
      case 'hand':
        startHand(e);
        break;
      case 'bucket':
        startBucket(pos);
        break;
      case 'pen':
      case 'eraser':
        startStroke(pos);
        break;
      case 'text':
        openTextEditor(pos);
        break;
      default:
        startShape(pos);
        break;
    }

    if (state.mode) {
      try {
        previewCanvas.setPointerCapture(e.pointerId);
      } catch (err) {
        // 포인터 캡처를 지원하지 않아도 기본 동작은 계속된다.
      }
    }
  }

  function onPointerMove(e) {
    if (!state.mode) return;

    if (state.mode === 'hand') {
      if (!handStart) return;
      canvasArea.scrollLeft = handStart.left - (e.clientX - handStart.x);
      canvasArea.scrollTop = handStart.top - (e.clientY - handStart.y);
      return;
    }

    if (state.mode === 'stroke') {
      const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : null;
      if (events && events.length) {
        for (const ev of events) strokeTo(getPos(ev));
      } else {
        strokeTo(getPos(e));
      }
      return;
    }

    if (state.mode === 'shape') {
      state.current = getPos(e);
      state.shiftKey = e.shiftKey;
      renderOverlay();
      return;
    }

    if (state.mode === 'select') {
      state.current = getPos(e);
      renderOverlay();
      return;
    }

    if (state.mode === 'move') {
      updateMove(getPos(e));
    }
  }

  function onPointerUp(e) {
    const mode = state.mode;
    if (!mode) return;

    try {
      if (previewCanvas.hasPointerCapture(e.pointerId)) {
        previewCanvas.releasePointerCapture(e.pointerId);
      }
    } catch (err) {
      // 이미 해제된 경우 무시.
    }

    if (mode === 'stroke') {
      strokeTo(getPos(e));
      state.mode = null;
      state.last = null;
    } else if (mode === 'shape') {
      state.current = getPos(e);
      state.shiftKey = e.shiftKey;
      commitShape();
    } else if (mode === 'select') {
      state.current = getPos(e);
      finishSelect();
    } else if (mode === 'move') {
      updateMove(getPos(e));
      finishMove();
    } else if (mode === 'hand') {
      state.mode = null;
      handStart = null;
      stack.classList.remove('is-dragging');
    }
  }

  function abortInteraction() {
    if (state.mode === 'move' && state.floating && state.selection) {
      // 이동 중이던 픽셀을 원래 자리로 되돌린다.
      paintCtx.drawImage(state.floating, state.selection.x, state.selection.y);
    }
    state.mode = null;
    state.start = null;
    state.current = null;
    state.last = null;
    state.floating = null;
    state.pendingSnapshot = null;
    state.moveStart = null;
    state.moveOffset = { x: 0, y: 0 };
    handStart = null;
    stack.classList.remove('is-dragging');
    previewCtx.clearRect(0, 0, W, H);
  }

  function onPointerCancel() {
    if (!state.mode) return;
    abortInteraction();
    if (state.selection) renderOverlay();
  }

  /* ------------------------------------------------------------------ *
   *  키보드
   * ------------------------------------------------------------------ */

  function onKeyDown(e) {
    const target = e.target;
    if (target instanceof Element) {
      if (target.closest('.text-editor')) {
        if (e.key === 'Escape') {
          e.preventDefault();
          cancelText();
        }
        return;
      }
      if (target.matches('input, textarea, select')) return;
    }

    if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
      return;
    }

    if (e.key === 'Escape') {
      if (textOpen) {
        cancelText();
      } else if (state.mode) {
        abortInteraction();
        if (state.selection) renderOverlay();
      } else if (state.selection) {
        clearSelection();
      }
      return;
    }

    if (e.key === 'Shift') {
      state.shiftKey = true;
      if (state.mode === 'shape') renderOverlay();
      return;
    }

    if (e.metaKey || e.ctrlKey || e.altKey) return;

    if ((e.key === 'Delete' || e.key === 'Backspace') && state.selection) {
      e.preventDefault();
      deleteSelection();
      return;
    }

    const tool = TOOL_KEYS[e.key.toLowerCase()];
    if (tool) setTool(tool);
  }

  function onKeyUp(e) {
    if (e.key === 'Shift') {
      state.shiftKey = false;
      if (state.mode === 'shape') renderOverlay();
    }
  }

  /* ------------------------------------------------------------------ *
   *  초기화
   * ------------------------------------------------------------------ */

  paintCtx.fillStyle = CANVAS_BG;
  paintCtx.fillRect(0, 0, W, H);

  buildPalette();
  renderSizeOptions();
  syncToolButtons();
  syncRainbowToggle();
  updateHistoryButtons();

  for (const btn of toolButtons) {
    btn.addEventListener('click', () => setTool(btn.dataset.tool));
  }

  fillToggle.addEventListener('click', () => {
    state.fillShapes = !state.fillShapes;
    fillToggle.setAttribute('aria-pressed', String(state.fillShapes));
  });

  rainbowToggle.addEventListener('click', () => {
    state.rainbow = !state.rainbow;
    syncRainbowToggle();
  });

  undoBtn.addEventListener('click', undo);
  redoBtn.addEventListener('click', redo);

  textApply.addEventListener('click', commitText);
  textCancel.addEventListener('click', cancelText);
  textInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitText();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cancelText();
    }
  });

  previewCanvas.addEventListener('pointerdown', onPointerDown);
  previewCanvas.addEventListener('pointermove', onPointerMove);
  previewCanvas.addEventListener('pointerup', onPointerUp);
  previewCanvas.addEventListener('pointercancel', onPointerCancel);
  previewCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
})();
