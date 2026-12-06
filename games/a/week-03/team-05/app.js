/* ==========================================================================
   picopaint — 바닐라 Canvas 드로잉 앱
   ==========================================================================
   섹션
     1. 상수와 패턴
     2. 상태와 DOM 참조
     3. 유틸리티
     4. 레이어
     5. 히스토리
     6. 렌더링
     7. 그리기 프리미티브
     8. 패턴/색/도구 UI
     8.5 음성 실험
     9. 선택과 포인터 도구
    10. 회전/내보내기
    11. 레이어 패널
    12. 메뉴/키보드/다이얼로그
    13. 초기화
   ========================================================================== */

(() => {
  'use strict';

  /* ==========================================================================
     1. 상수와 패턴
     ========================================================================== */

  const DEFAULT_DOC = Object.freeze({ width: 512, height: 342 });
  const MAX_LAYERS = 8;
  const HISTORY_LIMIT = 20;
  const ERASER_SIZE = 8;

  // 음성 실험: 높낮이를 세로 위치로, 음량을 굵기로 매핑한다.
  const VOICE_MIN_PITCH = 75;
  const VOICE_MAX_PITCH = 480;
  const VOICE_ANALYSIS_MS = 30;
  const VOICE_SILENCE_MS = 320;
  const VOICE_SPEED = 0.11; // px/ms
  const VOICE_METER_MAX = 0.12;

  const MODE_TOOLS = Object.freeze([
    'select', 'hand', 'paint', 'pen', 'eraser',
    'line', 'rect', 'ellipse', 'roundRect'
  ]);
  const SHAPE_TOOLS = Object.freeze(['line', 'rect', 'ellipse', 'roundRect']);

  const TOOL_LABELS = Object.freeze({
    select: '선택',
    hand: '손',
    paint: '페인트',
    pen: '펜',
    eraser: '지우개',
    line: '선',
    rect: '사각형',
    ellipse: '타원',
    roundRect: '둥근 사각형'
  });

  /**
   * 8×8 1비트 패턴. 각 문자열의 '1' 위치에 현재 색의 잉크를 찍는다.
   * 빈 위치는 투명하게 남아 아래 레이어/흰 종이를 보여준다.
   */
  const PATTERNS = Object.freeze({
    solid: [
      '11111111', '11111111', '11111111', '11111111',
      '11111111', '11111111', '11111111', '11111111'
    ],
    light: [
      '10001000', '01000100', '00100010', '00010001',
      '10001000', '01000100', '00100010', '00010001'
    ],
    medium: [
      '10101010', '01010101', '10101010', '01010101',
      '10101010', '01010101', '10101010', '01010101'
    ],
    dark: [
      '01110111', '10111011', '11011101', '11101110',
      '01110111', '10111011', '11011101', '11101110'
    ],
    hline: [
      '11111111', '00000000', '11111111', '00000000',
      '11111111', '00000000', '11111111', '00000000'
    ],
    vline: [
      '10101010', '10101010', '10101010', '10101010',
      '10101010', '10101010', '10101010', '10101010'
    ],
    diag: [
      '11001100', '01100110', '00110011', '10011001',
      '11001100', '01100110', '00110011', '10011001'
    ],
    cross: [
      '11111111', '10001000', '10101010', '10001000',
      '11111111', '10001000', '10101010', '10001000'
    ]
  });

  const PATTERN_ORDER = Object.freeze([
    'solid', 'light', 'medium', 'dark', 'hline', 'vline', 'diag', 'cross'
  ]);

  const PATTERN_LABELS = Object.freeze({
    solid: '단색',
    light: '25% 망점',
    medium: '50% 체커',
    dark: '75% 망점',
    hline: '가로줄',
    vline: '세로줄',
    diag: '대각선',
    cross: '교차'
  });

  const COLORS = Object.freeze([
    { name: '검정', hex: '#111111' },
    { name: '흰색', hex: '#ffffff' },
    { name: '회색', hex: '#8a8a8a' },
    { name: '빨강', hex: '#e5484d' },
    { name: '주황', hex: '#f76b15' },
    { name: '노랑', hex: '#ffc53d' },
    { name: '초록', hex: '#30a46c' },
    { name: '파랑', hex: '#0091ff' },
    { name: '보라', hex: '#8e4ec6' }
  ]);

  const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ==========================================================================
     2. 상태와 DOM 참조
     ========================================================================== */

  const state = {
    doc: {
      width: DEFAULT_DOC.width,
      height: DEFAULT_DOC.height,
      layers: [],
      activeLayerId: null
    },
    tool: 'pen',
    color: '#111111',
    pattern: 'solid',
    fillShapes: false,
    zoom: 1,
    selection: null,
    pointer: { x: 0, y: 0, inside: false },
    undoStack: [],
    redoStack: []
  };

  const voice = {
    supported: Boolean(
      navigator.mediaDevices &&
      typeof navigator.mediaDevices.getUserMedia === 'function' &&
      (window.AudioContext || window.webkitAudioContext)
    ),
    active: false,
    starting: false,
    paused: false,
    stream: null,
    audioContext: null,
    source: null,
    analyser: null,
    silentGain: null,
    data: null,
    byteData: null,
    raf: 0,
    lastAnalysisAt: 0,
    lastPitch: 0,
    smoothedPitch: 0,
    smoothedRms: 0,
    sensitivity: 0.015,
    take: null,
    awaitingSilence: false,
    color: '',
    lastBlockedAt: 0
  };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const displayCanvas = $('#displayCanvas');
  const displayCtx = displayCanvas.getContext('2d');
  const overlayCanvas = $('#overlayCanvas');
  const overlayCtx = overlayCanvas.getContext('2d');
  const canvasStack = $('#canvasStack');
  const viewport = $('#viewport');
  const toolGrid = $('#toolGrid');
  const patternGrid = $('#patternGrid');
  const colorGrid = $('#colorGrid');
  const voiceToggle = $('#voiceToggle');
  const voicePitch = $('#voicePitch');
  const voiceLevel = $('#voiceLevel');
  const voiceMeterFill = $('#voiceMeterFill');
  const voiceColorChip = $('#voiceColorChip');
  const voiceColorLabel = $('#voiceColorLabel');
  const voiceSensitivity = $('#voiceSensitivity');
  const layerList = $('#layerList');
  const layerCount = $('#layerCount');
  const fillShapesInput = $('#fillShapes');
  const coordsLabel = $('#coords');
  const zoomLabel = $('#zoomLabel');
  const layerLabel = $('#layerLabel');
  const toolLabel = $('#toolLabel');
  const statusMessage = $('#statusMessage');
  const inkPreview = $('#inkPreview');
  const inkLabel = $('#inkLabel');
  const toast = $('#toast');
  const helpButton = $('#helpButton');
  const shortcutsDialog = $('#shortcutsDialog');
  const aboutDialog = $('#aboutDialog');
  const menubar = $('#menubar');
  const menus = $$('.menu', menubar);

  let layerIdCounter = 1;
  let layerNameCounter = 1;
  let customColorInput = null;
  let customColorLabel = null;
  let currentMenu = null;
  let lastDialogTrigger = null;
  let drag = null;
  let tempHand = false;
  let renderRaf = 0;
  let overlayRaf = 0;
  let antsRaf = 0;
  let antsLast = 0;
  let antsOffset = 0;
  let statusTimer = 0;

  /* ==========================================================================
     3. 유틸리티
     ========================================================================== */

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function normalizeHex(value) {
    if (typeof value !== 'string') return null;
    let hex = value.trim().toLowerCase();
    if (!hex.startsWith('#')) hex = `#${hex}`;
    if (/^#[0-9a-f]{3}$/.test(hex)) {
      hex = `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`;
    }
    return /^#[0-9a-f]{6}$/.test(hex) ? hex : null;
  }

  function hexToRgb(hex) {
    const normalized = normalizeHex(hex) || '#111111';
    return {
      r: parseInt(normalized.slice(1, 3), 16),
      g: parseInt(normalized.slice(3, 5), 16),
      b: parseInt(normalized.slice(5, 7), 16)
    };
  }

  function isLightColor(hex) {
    const { r, g, b } = hexToRgb(hex);
    return (0.299 * r + 0.587 * g + 0.114 * b) > 210;
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function timestamp(date = new Date()) {
    const pad = (number) => String(number).padStart(2, '0');
    return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
  }

  function isTypingTarget(target) {
    if (!(target instanceof Element)) return false;
    return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
  }

  function isButtonLike(target) {
    if (!(target instanceof Element)) return false;
    return Boolean(target.closest('button, a, input, textarea, select, [contenteditable="true"]'));
  }

  function imageDataEqual(a, b) {
    if (!a || !b || a.width !== b.width || a.height !== b.height) return false;
    const a32 = new Uint32Array(a.data.buffer, a.data.byteOffset, a.data.byteLength >>> 2);
    const b32 = new Uint32Array(b.data.buffer, b.data.byteOffset, b.data.byteLength >>> 2);
    for (let i = 0; i < a32.length; i += 1) {
      if (a32[i] !== b32[i]) return false;
    }
    return true;
  }

  function patternHasInk(pattern, x, y) {
    const mask = PATTERNS[pattern] || PATTERNS.solid;
    return mask[y & 7][x & 7] === '1';
  }

  const swatchCache = new Map();

  function patternDataURL(pattern, color) {
    const key = `${pattern}|${color}`;
    if (swatchCache.has(key)) return swatchCache.get(key);

    const canvas = document.createElement('canvas');
    canvas.width = 8;
    canvas.height = 8;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 8, 8);
    ctx.fillStyle = color;
    for (let y = 0; y < 8; y += 1) {
      for (let x = 0; x < 8; x += 1) {
        if (patternHasInk(pattern, x, y)) ctx.fillRect(x, y, 1, 1);
      }
    }
    const url = canvas.toDataURL('image/png');
    if (swatchCache.size > 80) swatchCache.clear();
    swatchCache.set(key, url);
    return url;
  }

  function showStatus(message, duration = 2200, useToast = true) {
    window.clearTimeout(statusTimer);
    statusMessage.textContent = message;
    statusMessage.title = message;
    if (useToast) {
      toast.textContent = message;
      toast.classList.add('show');
    } else {
      toast.classList.remove('show');
    }
    statusTimer = window.setTimeout(() => {
      statusMessage.textContent = '';
      statusMessage.title = '';
      toast.classList.remove('show');
    }, duration);
  }

  function activeLayer() {
    return state.doc.layers.find((layer) => layer.id === state.doc.activeLayerId) || null;
  }

  function findLayer(id) {
    return state.doc.layers.find((layer) => layer.id === id) || null;
  }

  function activeLayerIndex() {
    return state.doc.layers.findIndex((layer) => layer.id === state.doc.activeLayerId);
  }

  /* ==========================================================================
     4. 레이어
     ========================================================================== */

  function createLayer(name) {
    const canvas = document.createElement('canvas');
    canvas.width = state.doc.width;
    canvas.height = state.doc.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = false;
    return {
      id: `layer-${layerIdCounter++}`,
      name: name || `레이어 ${layerNameCounter++}`,
      visible: true,
      canvas,
      ctx
    };
  }

  function hasContent() {
    return state.doc.layers.some((layer) => {
      const data = layer.ctx.getImageData(0, 0, layer.canvas.width, layer.canvas.height).data;
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] !== 0) return true;
      }
      return false;
    });
  }

  function newDocument(confirmFirst = false, announce = false) {
    if (voice.take) endVoiceTake();
    if (confirmFirst && hasContent()) {
      const ok = window.confirm('현재 그림을 지우고 새로 시작할까요?');
      if (!ok) return false;
    }

    if (drag) cancelDrag();
    tempHand = false;
    stopAnts();
    closeMenus();

    state.doc.width = DEFAULT_DOC.width;
    state.doc.height = DEFAULT_DOC.height;
    state.doc.layers = [];
    state.doc.activeLayerId = null;
    state.tool = 'pen';
    state.color = '#111111';
    state.pattern = 'solid';
    state.fillShapes = false;
    state.zoom = 1;
    state.selection = null;
    state.pointer = { x: 0, y: 0, inside: false };
    state.undoStack = [];
    state.redoStack = [];
    layerIdCounter = 1;
    layerNameCounter = 1;

    const layer = createLayer();
    state.doc.layers.push(layer);
    state.doc.activeLayerId = layer.id;
    fillShapesInput.checked = false;

    syncCanvasSizes();
    renderLayerPanel();
    updateColorSelection();
    updatePatternSwatches();
    updateUI();
    render();
    updateAnts();
    centerCanvas();

    if (announce) showStatus('새 문서를 시작했습니다.');
    return true;
  }

  function addLayer() {
    if (drag) {
      showStatus('드래그 중에는 레이어를 추가할 수 없습니다.');
      return false;
    }
    if (state.doc.layers.length >= MAX_LAYERS) {
      showStatus(`레이어는 최대 ${MAX_LAYERS}개입니다.`);
      return false;
    }
    if (voice.take) endVoiceTake();

    const index = activeLayerIndex();
    const previousActiveId = state.doc.activeLayerId;
    const layer = createLayer();
    const insertAt = index >= 0 ? index + 1 : state.doc.layers.length;
    state.doc.layers.splice(insertAt, 0, layer);
    state.doc.activeLayerId = layer.id;
    state.selection = null;

    pushHistory({
      label: '레이어 추가',
      undo() {
        const currentIndex = state.doc.layers.findIndex((item) => item.id === layer.id);
        if (currentIndex >= 0) state.doc.layers.splice(currentIndex, 1);
        state.doc.activeLayerId = previousActiveId;
      },
      redo() {
        if (!state.doc.layers.some((item) => item.id === layer.id)) {
          const at = clamp(insertAt, 0, state.doc.layers.length);
          state.doc.layers.splice(at, 0, layer);
        }
        state.doc.activeLayerId = layer.id;
      }
    });

    refreshAll();
    showStatus(`${layer.name} 추가 (Ctrl/⌘+Z로 취소)`);
    return true;
  }

  function deleteLayer() {
    if (drag) {
      showStatus('드래그 중에는 레이어를 삭제할 수 없습니다.');
      return false;
    }
    if (state.doc.layers.length <= 1) {
      showStatus('마지막 레이어는 삭제할 수 없습니다.');
      return false;
    }
    if (voice.take) endVoiceTake();

    const index = activeLayerIndex();
    if (index < 0) return false;
    const layer = state.doc.layers[index];
    const previousActiveId = state.doc.activeLayerId;

    state.doc.layers.splice(index, 1);
    const nextActive = state.doc.layers[Math.max(0, index - 1)] || state.doc.layers[0];
    state.doc.activeLayerId = nextActive ? nextActive.id : null;
    const nextActiveId = state.doc.activeLayerId;
    state.selection = null;

    pushHistory({
      label: '레이어 삭제',
      undo() {
        if (!state.doc.layers.some((item) => item.id === layer.id)) {
          const at = clamp(index, 0, state.doc.layers.length);
          state.doc.layers.splice(at, 0, layer);
        }
        state.doc.activeLayerId = previousActiveId;
      },
      redo() {
        const currentIndex = state.doc.layers.findIndex((item) => item.id === layer.id);
        if (currentIndex >= 0) state.doc.layers.splice(currentIndex, 1);
        state.doc.activeLayerId = nextActiveId;
      }
    });

    refreshAll();
    showStatus(`${layer.name} 삭제 (Ctrl/⌘+Z로 복구)`);
    return true;
  }

  function moveLayer(direction) {
    if (drag) return false;
    const index = activeLayerIndex();
    const to = index + direction;
    if (index < 0 || to < 0 || to >= state.doc.layers.length) return false;
    if (voice.take) endVoiceTake();

    const layer = state.doc.layers[index];
    state.doc.layers.splice(index, 1);
    state.doc.layers.splice(to, 0, layer);

    pushHistory({
      label: direction > 0 ? '레이어 위로 이동' : '레이어 아래로 이동',
      undo() {
        const current = state.doc.layers.findIndex((item) => item.id === layer.id);
        if (current < 0) return;
        state.doc.layers.splice(current, 1);
        state.doc.layers.splice(index, 0, layer);
      },
      redo() {
        const current = state.doc.layers.findIndex((item) => item.id === layer.id);
        if (current < 0) return;
        state.doc.layers.splice(current, 1);
        state.doc.layers.splice(to, 0, layer);
      }
    });

    refreshAll();
    return true;
  }

  function setActiveLayer(id) {
    if (drag) return;
    const layer = findLayer(id);
    if (!layer) return;
    if (voice.take) endVoiceTake();
    state.doc.activeLayerId = id;
    state.selection = null;
    renderLayerPanel();
    updateUI();
    updateAnts();
    if (!layer.visible) {
      showStatus('숨긴 레이어입니다. 눈 아이콘으로 표시한 뒤 편집하세요.');
    }
  }

  function toggleLayerVisibility(id) {
    const layer = findLayer(id);
    if (!layer) return;
    if (voice.take) endVoiceTake();
    layer.visible = !layer.visible;
    if (state.doc.activeLayerId === id && !layer.visible) {
      showStatus('레이어를 숨겼습니다. 숨긴 레이어는 편집할 수 없습니다.');
    }
    renderLayerPanel();
    updateUI();
    scheduleRender();
  }

  function getEditableLayer() {
    const layer = activeLayer();
    if (!layer) {
      showStatus('편집할 레이어가 없습니다.');
      return null;
    }
    if (!layer.visible) {
      showStatus('숨긴 레이어는 편집할 수 없습니다.');
      return null;
    }
    return layer;
  }

  /* ==========================================================================
     5. 히스토리
     ========================================================================== */

  function pushHistory(command) {
    state.undoStack.push(command);
    if (state.undoStack.length > HISTORY_LIMIT) state.undoStack.shift();
    state.redoStack = [];
    updateUI();
  }

  function undo() {
    if (voice.take) endVoiceTake();
    if (drag) {
      showStatus('드래그 중에는 실행 취소할 수 없습니다. 먼저 Esc로 취소하세요.');
      return;
    }
    const command = state.undoStack.pop();
    if (!command) return;
    command.undo();
    state.redoStack.push(command);
    refreshAll();
    showStatus(`실행 취소: ${command.label}`, 1400);
  }

  function redo() {
    if (voice.take) endVoiceTake();
    if (drag) {
      showStatus('드래그 중에는 다시 실행할 수 없습니다. 먼저 Esc로 취소하세요.');
      return;
    }
    const command = state.redoStack.pop();
    if (!command) return;
    command.redo();
    state.undoStack.push(command);
    refreshAll();
    showStatus(`다시 실행: ${command.label}`, 1400);
  }

  function snapshotLayer(layer) {
    return layer.ctx.getImageData(0, 0, layer.canvas.width, layer.canvas.height);
  }

  function makePixelCommand(label, layerId, before, after, selectionBefore, selectionAfter) {
    return {
      label,
      undo() {
        const layer = findLayer(layerId);
        if (layer && layer.canvas.width === before.width && layer.canvas.height === before.height) {
          layer.ctx.putImageData(before, 0, 0);
        }
        if (selectionBefore !== undefined) state.selection = selectionBefore;
      },
      redo() {
        const layer = findLayer(layerId);
        if (layer && layer.canvas.width === after.width && layer.canvas.height === after.height) {
          layer.ctx.putImageData(after, 0, 0);
        }
        if (selectionAfter !== undefined) state.selection = selectionAfter;
      }
    };
  }

  function commitPixelChange(label, layer, before, selectionBefore, selectionAfter) {
    const after = snapshotLayer(layer);
    if (!imageDataEqual(before, after)) {
      pushHistory(makePixelCommand(label, layer.id, before, after, selectionBefore, selectionAfter));
      return true;
    }
    return false;
  }

  function refreshAll() {
    const sizeChanged = syncCanvasSizes();
    renderLayerPanel();
    updateUI();
    scheduleRender();
    updateAnts();
    if (sizeChanged) window.requestAnimationFrame(centerCanvas);
  }

  /* ==========================================================================
     6. 렌더링
     ========================================================================== */

  function applyZoomSize() {
    canvasStack.style.width = `${state.doc.width * state.zoom}px`;
    canvasStack.style.height = `${state.doc.height * state.zoom}px`;
    zoomLabel.textContent = `${state.zoom * 100}%`;
  }

  function syncCanvasSizes() {
    const { width, height } = state.doc;
    let changed = false;

    if (displayCanvas.width !== width || displayCanvas.height !== height) {
      displayCanvas.width = width;
      displayCanvas.height = height;
      changed = true;
    }
    if (overlayCanvas.width !== width || overlayCanvas.height !== height) {
      overlayCanvas.width = width;
      overlayCanvas.height = height;
      changed = true;
    }

    applyZoomSize();
    return changed;
  }

  function centerCanvas() {
    viewport.scrollLeft = Math.max(0, (viewport.scrollWidth - viewport.clientWidth) / 2);
    viewport.scrollTop = Math.max(0, (viewport.scrollHeight - viewport.clientHeight) / 2);
  }

  function setZoom(nextZoom, center = false) {
    const allowed = [1, 2, 4];
    if (!allowed.includes(nextZoom) || nextZoom === state.zoom) {
      if (center) centerCanvas();
      return;
    }

    const viewportRect = viewport.getBoundingClientRect();
    const stackRect = canvasStack.getBoundingClientRect();
    const centerX = viewportRect.left + viewportRect.width / 2;
    const centerY = viewportRect.top + viewportRect.height / 2;
    const docX = (centerX - stackRect.left) / state.zoom;
    const docY = (centerY - stackRect.top) / state.zoom;

    state.zoom = nextZoom;
    applyZoomSize();

    const newStackRect = canvasStack.getBoundingClientRect();
    viewport.scrollLeft += (newStackRect.left + docX * nextZoom) - centerX;
    viewport.scrollTop += (newStackRect.top + docY * nextZoom) - centerY;

    if (center) centerCanvas();
    updateStatus();
  }

  function fitToView() {
    const availableWidth = viewport.clientWidth - 48;
    const availableHeight = viewport.clientHeight - 48;
    let zoom = 1;
    if (state.doc.width * 2 <= availableWidth && state.doc.height * 2 <= availableHeight) zoom = 2;
    if (state.doc.width * 4 <= availableWidth && state.doc.height * 4 <= availableHeight) zoom = 4;
    setZoom(zoom);
    centerCanvas();
  }

  function scheduleRender() {
    if (renderRaf) return;
    renderRaf = window.requestAnimationFrame(() => {
      renderRaf = 0;
      render();
    });
  }

  function render() {
    displayCtx.clearRect(0, 0, displayCanvas.width, displayCanvas.height);
    displayCtx.imageSmoothingEnabled = false;
    for (const layer of state.doc.layers) {
      if (!layer.visible) continue;
      const usePreview = drag && drag.kind === 'shape' &&
        drag.layerId === layer.id && drag.previewCanvas;
      displayCtx.drawImage(usePreview ? drag.previewCanvas : layer.canvas, 0, 0);
    }
  }

  function scheduleOverlay() {
    if (overlayRaf) return;
    overlayRaf = window.requestAnimationFrame(() => {
      overlayRaf = 0;
      drawOverlay();
    });
  }

  function drawOverlay() {
    overlayCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
    overlayCtx.imageSmoothingEnabled = false;

    if (drag && drag.kind === 'select') {
      const rect = normalizeSelection(drag.start, drag.current);
      if (rect) drawSelectionRect(overlayCtx, rect, antsOffset);
      return;
    }

    if (state.selection) {
      const rect = drag && drag.kind === 'moveSelection' ? drag.currentSel : state.selection;
      if (drag && drag.kind === 'moveSelection') {
        overlayCtx.drawImage(drag.floating, rect.x, rect.y);
      }
      drawSelectionRect(overlayCtx, rect, antsOffset);
    }

    if (effectiveTool() === 'eraser' && state.pointer.inside) {
      drawEraserCursor(overlayCtx, state.pointer.x, state.pointer.y);
    }
  }

  function drawSelectionRect(ctx, rect, offset) {
    if (!rect || rect.w <= 0 || rect.h <= 0) return;
    const x = Math.floor(rect.x) + 0.5;
    const y = Math.floor(rect.y) + 0.5;
    const w = Math.max(1, Math.floor(rect.w) - 1);
    const h = Math.max(1, Math.floor(rect.h) - 1);

    ctx.save();
    ctx.lineWidth = 1;
    ctx.setLineDash([]);
    ctx.strokeStyle = '#ffffff';
    ctx.strokeRect(x, y, w, h);
    ctx.setLineDash([4, 4]);
    ctx.lineDashOffset = -offset;
    ctx.strokeStyle = '#000000';
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
  }

  function drawEraserCursor(ctx, x, y) {
    const left = x - Math.floor(ERASER_SIZE / 2) + 0.5;
    const top = y - Math.floor(ERASER_SIZE / 2) + 0.5;
    ctx.save();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#000000';
    ctx.strokeRect(left, top, ERASER_SIZE, ERASER_SIZE);
    ctx.setLineDash([2, 2]);
    ctx.strokeStyle = '#ffffff';
    ctx.strokeRect(left, top, ERASER_SIZE, ERASER_SIZE);
    ctx.restore();
  }

  function startAnts() {
    if (antsRaf || !state.selection || REDUCED_MOTION.matches || document.hidden) return;
    antsLast = performance.now();
    const tick = (now) => {
      if (!state.selection || REDUCED_MOTION.matches || document.hidden) {
        antsRaf = 0;
        return;
      }
      if (now - antsLast > 110) {
        antsOffset = (antsOffset + 1) % 8;
        antsLast = now;
        drawOverlay();
      }
      antsRaf = window.requestAnimationFrame(tick);
    };
    antsRaf = window.requestAnimationFrame(tick);
  }

  function stopAnts() {
    if (antsRaf) {
      window.cancelAnimationFrame(antsRaf);
      antsRaf = 0;
    }
  }

  function updateAnts() {
    if (state.selection && !REDUCED_MOTION.matches && !document.hidden) {
      startAnts();
    } else {
      stopAnts();
      drawOverlay();
    }
  }

  /* ==========================================================================
     7. 그리기 프리미티브
     ========================================================================== */

  function plot(ctx, x, y) {
    ctx.fillRect(Math.floor(x), Math.floor(y), 1, 1);
  }

  function linePixels(x0, y0, x1, y1, callback) {
    let x = Math.round(x0);
    let y = Math.round(y0);
    const targetX = Math.round(x1);
    const targetY = Math.round(y1);
    const dx = Math.abs(targetX - x);
    const sx = x < targetX ? 1 : -1;
    const dy = -Math.abs(targetY - y);
    const sy = y < targetY ? 1 : -1;
    let error = dx + dy;

    while (true) {
      callback(x, y);
      if (x === targetX && y === targetY) break;
      const twice = error * 2;
      if (twice >= dy) {
        error += dy;
        x += sx;
      }
      if (twice <= dx) {
        error += dx;
        y += sy;
      }
    }
  }

  function rectPixels(x0, y0, x1, y1, callback) {
    const left = Math.min(x0, x1);
    const right = Math.max(x0, x1);
    const top = Math.min(y0, y1);
    const bottom = Math.max(y0, y1);
    for (let x = left; x <= right; x += 1) {
      callback(x, top);
      callback(x, bottom);
    }
    for (let y = top; y <= bottom; y += 1) {
      callback(left, y);
      callback(right, y);
    }
  }

  function ellipsePixels(x0, y0, x1, y1, callback) {
    const left = Math.min(x0, x1);
    const right = Math.max(x0, x1);
    const top = Math.min(y0, y1);
    const bottom = Math.max(y0, y1);
    const width = right - left;
    const height = bottom - top;

    if (width < 2 || height < 2) {
      rectPixels(left, top, right, bottom, callback);
      return;
    }

    const cx = (left + right) / 2;
    const cy = (top + bottom) / 2;
    const rx = width / 2;
    const ry = height / 2;

    for (let x = left; x <= right; x += 1) {
      const dx = (x - cx) / rx;
      if (Math.abs(dx) > 1) continue;
      const yy = ry * Math.sqrt(Math.max(0, 1 - dx * dx));
      callback(x, Math.round(cy - yy));
      callback(x, Math.round(cy + yy));
    }
    for (let y = top; y <= bottom; y += 1) {
      const dy = (y - cy) / ry;
      if (Math.abs(dy) > 1) continue;
      const xx = rx * Math.sqrt(Math.max(0, 1 - dy * dy));
      callback(Math.round(cx - xx), y);
      callback(Math.round(cx + xx), y);
    }
  }

  function roundRectRadius(x0, y0, x1, y1) {
    const width = Math.abs(x1 - x0);
    const height = Math.abs(y1 - y0);
    return Math.min(8, Math.floor(Math.min(width, height) / 4));
  }

  function arcPoints(cx, cy, radius, quadrant, callback) {
    for (let dx = 0; dx <= radius; dx += 1) {
      const dy = Math.round(Math.sqrt(Math.max(0, radius * radius - dx * dx)));
      if (quadrant === 'tl') callback(cx - dx, cy - dy);
      else if (quadrant === 'tr') callback(cx + dx, cy - dy);
      else if (quadrant === 'br') callback(cx + dx, cy + dy);
      else if (quadrant === 'bl') callback(cx - dx, cy + dy);
    }
  }

  function roundRectPixels(x0, y0, x1, y1, callback) {
    const left = Math.min(x0, x1);
    const right = Math.max(x0, x1);
    const top = Math.min(y0, y1);
    const bottom = Math.max(y0, y1);
    const r = roundRectRadius(left, top, right, bottom);

    if (r < 1) {
      rectPixels(left, top, right, bottom, callback);
      return;
    }

    for (let x = left + r; x <= right - r; x += 1) {
      callback(x, top);
      callback(x, bottom);
    }
    for (let y = top + r; y <= bottom - r; y += 1) {
      callback(left, y);
      callback(right, y);
    }

    arcPoints(left + r, top + r, r, 'tl', callback);
    arcPoints(right - r, top + r, r, 'tr', callback);
    arcPoints(right - r, bottom - r, r, 'br', callback);
    arcPoints(left + r, bottom - r, r, 'bl', callback);
  }

  function shapeBounds(start, end) {
    return {
      left: Math.min(start.x, end.x),
      top: Math.min(start.y, end.y),
      right: Math.max(start.x, end.x),
      bottom: Math.max(start.y, end.y)
    };
  }

  function isInsideShape(tool, x, y, bounds) {
    const { left, top, right, bottom } = bounds;
    if (x < left || x > right || y < top || y > bottom) return false;

    if (tool === 'rect') return true;
    if (tool === 'line') return false;

    const width = right - left;
    const height = bottom - top;
    const cx = (left + right) / 2;
    const cy = (top + bottom) / 2;

    if (tool === 'ellipse') {
      if (width < 1 || height < 1) return x === Math.round(cx) && y === Math.round(cy);
      const rx = Math.max(0.5, width / 2);
      const ry = Math.max(0.5, height / 2);
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      return dx * dx + dy * dy <= 1.0001;
    }

    if (tool === 'roundRect') {
      const r = roundRectRadius(left, top, right, bottom);
      if (r < 1) return true;
      if (x >= left + r && x <= right - r) return true;
      if (y >= top + r && y <= bottom - r) return true;

      const cornerX = x < left + r ? left + r : right - r;
      const cornerY = y < top + r ? top + r : bottom - r;
      const dx = x - cornerX;
      const dy = y - cornerY;
      return dx * dx + dy * dy <= r * r;
    }

    return false;
  }

  function outlineShape(ctx, tool, start, end, color) {
    ctx.fillStyle = color;

    if (tool === 'line') {
      linePixels(start.x, start.y, end.x, end.y, (x, y) => plot(ctx, x, y));
      return;
    }

    const bounds = shapeBounds(start, end);
    if (tool === 'rect') {
      rectPixels(bounds.left, bounds.top, bounds.right, bounds.bottom, (x, y) => plot(ctx, x, y));
    } else if (tool === 'ellipse') {
      ellipsePixels(bounds.left, bounds.top, bounds.right, bounds.bottom, (x, y) => plot(ctx, x, y));
    } else if (tool === 'roundRect') {
      roundRectPixels(bounds.left, bounds.top, bounds.right, bounds.bottom, (x, y) => plot(ctx, x, y));
    }
  }

  function fillShapeWithPattern(layer, tool, start, end) {
    if (tool === 'line') return;
    const bounds = shapeBounds(start, end);
    const left = clamp(bounds.left, 0, state.doc.width - 1);
    const top = clamp(bounds.top, 0, state.doc.height - 1);
    const right = clamp(bounds.right, 0, state.doc.width - 1);
    const bottom = clamp(bounds.bottom, 0, state.doc.height - 1);
    const width = right - left + 1;
    const height = bottom - top + 1;
    if (width <= 0 || height <= 0) return;

    const image = layer.ctx.getImageData(left, top, width, height);
    const data = image.data;
    const { r, g, b } = hexToRgb(state.color);

    for (let y = 0; y < height; y += 1) {
      const docY = top + y;
      for (let x = 0; x < width; x += 1) {
        const docX = left + x;
        if (!isInsideShape(tool, docX, docY, bounds)) continue;
        const index = (y * width + x) * 4;
        if (patternHasInk(state.pattern, docX, docY)) {
          data[index] = r;
          data[index + 1] = g;
          data[index + 2] = b;
          data[index + 3] = 255;
        } else {
          data[index] = 0;
          data[index + 1] = 0;
          data[index + 2] = 0;
          data[index + 3] = 0;
        }
      }
    }
    layer.ctx.putImageData(image, left, top);
  }

  function updateShapePreview(shapeDrag) {
    const layer = findLayer(shapeDrag.layerId);
    const preview = shapeDrag.previewCanvas;
    if (!layer || !preview) return;

    const ctx = preview.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, preview.width, preview.height);
    ctx.drawImage(layer.canvas, 0, 0);

    const distance = Math.hypot(
      shapeDrag.end.x - shapeDrag.start.x,
      shapeDrag.end.y - shapeDrag.start.y
    );
    if (distance < 2) return;

    if (state.fillShapes && shapeDrag.tool !== 'line') {
      fillShapeWithPattern(
        { canvas: preview, ctx },
        shapeDrag.tool,
        shapeDrag.start,
        shapeDrag.end
      );
    }
    outlineShape(ctx, shapeDrag.tool, shapeDrag.start, shapeDrag.end, state.color);
  }

  function constrainEnd(start, end, shift, tool) {
    if (!shift) return end;

    const dx = end.x - start.x;
    const dy = end.y - start.y;

    if (tool === 'line') {
      const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
      const length = Math.hypot(dx, dy);
      return {
        x: Math.round(start.x + Math.cos(angle) * length),
        y: Math.round(start.y + Math.sin(angle) * length)
      };
    }

    const side = Math.max(Math.abs(dx), Math.abs(dy));
    const signX = dx < 0 ? -1 : 1;
    const signY = dy < 0 ? -1 : 1;
    return {
      x: start.x + side * signX,
      y: start.y + side * signY
    };
  }

  function floodFill(layer, startX, startY) {
    const width = layer.canvas.width;
    const height = layer.canvas.height;
    const sx = clamp(Math.floor(startX), 0, width - 1);
    const sy = clamp(Math.floor(startY), 0, height - 1);
    const image = layer.ctx.getImageData(0, 0, width, height);
    const data = image.data;
    const startIndex = (sy * width + sx) * 4;
    const target = [
      data[startIndex],
      data[startIndex + 1],
      data[startIndex + 2],
      data[startIndex + 3]
    ];
    const { r, g, b } = hexToRgb(state.color);

    if (
      state.pattern === 'solid' &&
      target[0] === r && target[1] === g && target[2] === b && target[3] === 255
    ) {
      return { changed: false, after: image };
    }

    const visited = new Uint8Array(width * height);
    const stack = new Uint32Array(width * height);
    const region = [];
    let top = 0;
    const startPixel = sy * width + sx;
    stack[top++] = startPixel;
    visited[startPixel] = 1;

    const matches = (pixelIndex) => {
      const index = pixelIndex * 4;
      return data[index] === target[0] &&
        data[index + 1] === target[1] &&
        data[index + 2] === target[2] &&
        data[index + 3] === target[3];
    };

    while (top > 0) {
      const pixel = stack[--top];
      region.push(pixel);
      const x = pixel % width;
      const y = (pixel / width) | 0;
      const neighbors = [
        x > 0 ? pixel - 1 : -1,
        x < width - 1 ? pixel + 1 : -1,
        y > 0 ? pixel - width : -1,
        y < height - 1 ? pixel + width : -1
      ];
      for (const neighbor of neighbors) {
        if (neighbor < 0 || visited[neighbor]) continue;
        visited[neighbor] = 1;
        if (matches(neighbor)) stack[top++] = neighbor;
      }
    }

    let changed = false;
    for (const pixel of region) {
      const x = pixel % width;
      const y = (pixel / width) | 0;
      const index = pixel * 4;
      let nr = 0;
      let ng = 0;
      let nb = 0;
      let na = 0;
      if (patternHasInk(state.pattern, x, y)) {
        nr = r; ng = g; nb = b; na = 255;
      }
      if (data[index] !== nr || data[index + 1] !== ng ||
          data[index + 2] !== nb || data[index + 3] !== na) {
        changed = true;
      }
      data[index] = nr;
      data[index + 1] = ng;
      data[index + 2] = nb;
      data[index + 3] = na;
    }

    if (changed) layer.ctx.putImageData(image, 0, 0);
    return { changed, after: image };
  }

  function fillEntireLayer(layer) {
    const width = layer.canvas.width;
    const height = layer.canvas.height;
    const image = layer.ctx.getImageData(0, 0, width, height);
    const data = image.data;
    const { r, g, b } = hexToRgb(state.color);
    let changed = false;

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const index = (y * width + x) * 4;
        let nr = 0;
        let ng = 0;
        let nb = 0;
        let na = 0;
        if (patternHasInk(state.pattern, x, y)) {
          nr = r; ng = g; nb = b; na = 255;
        }
        if (data[index] !== nr || data[index + 1] !== ng ||
            data[index + 2] !== nb || data[index + 3] !== na) {
          changed = true;
        }
        data[index] = nr;
        data[index + 1] = ng;
        data[index + 2] = nb;
        data[index + 3] = na;
      }
    }

    if (changed) layer.ctx.putImageData(image, 0, 0);
    return changed;
  }

  function eraseAt(ctx, x, y) {
    const offset = Math.floor(ERASER_SIZE / 2);
    ctx.clearRect(x - offset, y - offset, ERASER_SIZE, ERASER_SIZE);
  }

  /* ==========================================================================
     8. 패턴/색/도구 UI
     ========================================================================== */

  function buildPatternPalette() {
    patternGrid.innerHTML = '';
    for (const key of PATTERN_ORDER) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'pattern-swatch';
      button.dataset.pattern = key;
      button.title = PATTERN_LABELS[key];
      button.setAttribute('aria-label', `패턴: ${PATTERN_LABELS[key]}`);
      button.setAttribute('aria-pressed', 'false');
      button.addEventListener('click', () => setPattern(key));
      patternGrid.append(button);
    }
    updatePatternSwatches();
  }

  function updatePatternSwatches() {
    for (const button of $$('.pattern-swatch', patternGrid)) {
      const key = button.dataset.pattern;
      button.style.backgroundImage = `url("${patternDataURL(key, state.color)}")`;
    }
    updatePatternSelection();
    updateInkChip();
  }

  function updatePatternSelection() {
    for (const button of $$('.pattern-swatch', patternGrid)) {
      const active = button.dataset.pattern === state.pattern;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    }
  }

  function setPattern(key) {
    if (!PATTERNS[key]) return;
    state.pattern = key;
    updatePatternSelection();
    updateInkChip();
  }

  function buildColorPalette() {
    colorGrid.innerHTML = '';
    for (const color of COLORS) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `color-swatch${isLightColor(color.hex) ? ' is-light' : ''}`;
      button.dataset.color = color.hex;
      button.title = `${color.name} ${color.hex}`;
      button.setAttribute('aria-label', `색: ${color.name} ${color.hex}`);
      button.setAttribute('aria-pressed', 'false');
      button.style.setProperty('--swatch', color.hex);
      button.addEventListener('click', () => setColor(color.hex));
      colorGrid.append(button);
    }

    customColorLabel = document.createElement('label');
    customColorLabel.className = 'color-swatch custom-color';
    customColorLabel.title = '직접 색 선택';
    customColorInput = document.createElement('input');
    customColorInput.type = 'color';
    customColorInput.value = state.color;
    customColorInput.setAttribute('aria-label', '직접 색 선택');
    const plus = document.createElement('span');
    plus.setAttribute('aria-hidden', 'true');
    plus.textContent = '+';
    customColorLabel.append(customColorInput, plus);
    customColorInput.addEventListener('input', (event) => setColor(event.target.value));
    colorGrid.append(customColorLabel);
    updateColorSelection();
  }

  function setColor(value) {
    const normalized = normalizeHex(value);
    if (!normalized) return;
    state.color = normalized;
    updateColorSelection();
    updatePatternSwatches();
  }

  function updateColorSelection() {
    let matched = false;
    for (const button of $$('.color-swatch[data-color]', colorGrid)) {
      const active = button.dataset.color === state.color;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
      if (active) matched = true;
    }
    if (customColorLabel) customColorLabel.classList.toggle('active', !matched);
    if (customColorInput) customColorInput.value = state.color;
  }

  function updateInkChip() {
    const label = PATTERN_LABELS[state.pattern] || state.pattern;
    inkPreview.style.backgroundImage = `url("${patternDataURL(state.pattern, state.color)}")`;
    inkLabel.textContent = `${label} · ${state.color.toUpperCase()}`;
  }

  function effectiveTool() {
    return tempHand ? 'hand' : state.tool;
  }

  function setTool(tool) {
    if (!MODE_TOOLS.includes(tool)) return;
    if (drag) return;
    tempHand = false;
    state.tool = tool;
    updateToolUI();
    updateStatus();
    updateCursor();
    scheduleOverlay();
  }

  function updateToolUI() {
    const active = effectiveTool();
    for (const button of $$('[data-tool]', toolGrid)) {
      const isActive = button.dataset.tool === active;
      button.classList.toggle('active', isActive);
      button.setAttribute('aria-pressed', String(isActive));
    }
  }

  function updateCursor() {
    const tool = effectiveTool();
    let cursor = 'default';

    if (drag && drag.kind === 'hand') {
      cursor = 'grabbing';
    } else if (tool === 'hand') {
      cursor = 'grab';
    } else if (tool === 'eraser') {
      cursor = 'none';
    } else if (tool === 'select') {
      cursor = state.selection && state.pointer.inside && pointInSelection(state.pointer)
        ? 'move'
        : 'crosshair';
    } else if (tool === 'paint' || tool === 'pen' || SHAPE_TOOLS.includes(tool)) {
      cursor = 'crosshair';
    }

    overlayCanvas.style.cursor = cursor;
  }

  function updateStatus() {
    if (state.pointer.inside) {
      coordsLabel.textContent = `x ${state.pointer.x}  y ${state.pointer.y}`;
    } else {
      coordsLabel.textContent = 'x —  y —';
    }

    zoomLabel.textContent = `${state.zoom * 100}%`;

    const layer = activeLayer();
    if (layer) {
      layerLabel.textContent = `${layer.name}${layer.visible ? '' : ' (숨김)'}`;
    } else {
      layerLabel.textContent = '레이어 없음';
    }

    const toolName = TOOL_LABELS[effectiveTool()] || '';
    toolLabel.textContent = voice.active ? `${toolName} · 음성` : toolName;
  }

  function updateMenus() {
    const layer = activeLayer();
    const index = activeLayerIndex();
    const disabled = {
      'edit.undo': state.undoStack.length === 0,
      'edit.redo': state.redoStack.length === 0,
      'edit.deselect': !state.selection,
      'edit.delete-selection': !state.selection,
      'layer.add': state.doc.layers.length >= MAX_LAYERS,
      'layer.delete': state.doc.layers.length <= 1,
      'layer.up': !layer || index >= state.doc.layers.length - 1,
      'layer.down': !layer || index <= 0,
      'layer.toggle': !layer
    };

    for (const button of $$('[data-action]', menubar)) {
      const action = button.dataset.action;
      if (Object.prototype.hasOwnProperty.call(disabled, action)) {
        button.disabled = Boolean(disabled[action]);
      }
    }
  }

  function updateLayerControls() {
    const count = state.doc.layers.length;
    const index = activeLayerIndex();
    layerCount.textContent = `${count} / ${MAX_LAYERS}`;

    const addButton = $('[data-layer-action="add"]');
    const deleteButton = $('[data-layer-action="delete"]');
    const upButton = $('[data-layer-action="up"]');
    const downButton = $('[data-layer-action="down"]');
    const toolAddButton = $('[data-tool-action="addLayer"]');

    if (addButton) addButton.disabled = count >= MAX_LAYERS;
    if (deleteButton) deleteButton.disabled = count <= 1;
    if (upButton) upButton.disabled = index < 0 || index >= count - 1;
    if (downButton) downButton.disabled = index <= 0;
    if (toolAddButton) toolAddButton.disabled = count >= MAX_LAYERS;
  }

  function updateUI() {
    updateToolUI();
    updateStatus();
    updateMenus();
    updateLayerControls();
    updateCursor();
  }

  /* ==========================================================================
     8.5 음성 실험
     ==========================================================================
     - 마이크 입력의 기본 주파수(높낮이)를 세로 위치로 매핑한다.
     - RMS 음량을 선 굵기로 매핑한다.
     - 한 번의 발화(또는 무음 전)를 하나의 Undo 단위로 본다.
     - 기존 11개 도구/패턴/색/레이어 규칙은 그대로 두고, 별도 실험으로만 동작한다.
     ========================================================================== */

  function updateVoiceUI() {
    if (!voiceToggle) return;
    const supported = voice.supported;
    voiceToggle.disabled = !supported || voice.starting;
    voiceToggle.classList.toggle('active', voice.active);
    voiceToggle.setAttribute('aria-pressed', String(voice.active));
    voiceToggle.setAttribute(
      'aria-label',
      voice.starting
        ? '마이크 연결 중'
        : voice.active
          ? '음성 인식 끄기'
          : '음성 인식 켜기'
    );
    voiceToggle.title = supported
      ? '마이크로 선을 그리는 실험 기능'
      : !window.isSecureContext
        ? '마이크는 https 또는 http://localhost에서 사용할 수 있습니다'
        : '이 브라우저는 마이크 입력을 지원하지 않습니다';
    voiceToggle.textContent = !supported ? '불가' : voice.starting ? '…' : voice.active ? '끄기' : '켜기';
    voiceSensitivity.disabled = !supported;
    if (!supported) {
      voicePitch.textContent = '— Hz';
      voiceLevel.textContent = '지원 안 됨';
    }
  }

  function resetVoiceReadout() {
    voicePitch.textContent = '— Hz';
    voiceLevel.textContent = '—';
    voiceMeterFill.style.transform = 'scaleX(0)';
  }

  function updateVoiceReadout(pitch, rms, loud) {
    const level = loud ? clamp(rms / VOICE_METER_MAX, 0, 1) : 0;
    voiceMeterFill.style.transform = `scaleX(${level.toFixed(3)})`;
    voicePitch.textContent = pitch > 0 ? `${Math.round(pitch)} Hz` : '— Hz';
    voiceLevel.textContent = loud ? `${Math.round(level * 100)}%` : '무음';
  }

  function updateVoiceColor(color) {
    if (!voiceColorChip || !voiceColorLabel) return;
    if (color) {
      voiceColorChip.style.background = color;
      voiceColorChip.title = color;
      voiceColorLabel.textContent = color.toUpperCase();
      voiceColorLabel.title = `이번 음성에 배정된 색: ${color}`;
    } else {
      voiceColorChip.style.background = '#ffffff';
      voiceColorChip.title = '';
      voiceColorLabel.textContent = '—';
      voiceColorLabel.title = '음성이 감지되면 색이 배정됩니다';
    }
  }

  function hslToHex(h, s, l) {
    const saturation = s / 100;
    const lightness = l / 100;
    const c = (1 - Math.abs(2 * lightness - 1)) * saturation;
    const x = c * (1 - Math.abs((h / 60) % 2 - 1));
    const m = lightness - c / 2;
    let r = 0;
    let g = 0;
    let b = 0;

    if (h < 60) { r = c; g = x; }
    else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; }
    else { r = c; b = x; }

    const toHex = (value) => Math.round((value + m) * 255)
      .toString(16)
      .padStart(2, '0');
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  }

  function chooseVoiceColor(pitch, rms) {
    // 낮은 목소리는 따뜻한 색, 높은 목소리는 차가운 색 계열로 보낸다.
    // 계열 안에서는 채도/밝기/색상을 무작위로 섞어 매번 다른 색을 만든다.
    const t = clamp(
      Math.log(clamp(pitch, VOICE_MIN_PITCH, VOICE_MAX_PITCH) / VOICE_MIN_PITCH) /
        Math.log(VOICE_MAX_PITCH / VOICE_MIN_PITCH),
      0,
      1
    );
    const hue = (10 + t * 250 + (Math.random() * 40 - 20) + 360) % 360;
    const saturation = 68 + Math.random() * 22;
    const lightness = 44 + Math.random() * 14 + clamp(rms / 0.2, 0, 1) * 4;
    return hslToHex(hue, saturation, lightness);
  }

  function pitchToY(pitch, width) {
    const half = Math.max(0, Math.floor(width / 2));
    const t = clamp(
      Math.log(clamp(pitch, VOICE_MIN_PITCH, VOICE_MAX_PITCH) / VOICE_MIN_PITCH) /
        Math.log(VOICE_MAX_PITCH / VOICE_MIN_PITCH),
      0,
      1
    );
    const raw = 8 + (1 - t) * (state.doc.height - 16);
    return clamp(Math.round(raw), half, state.doc.height - 1 - half);
  }

  function volumeToWidth(rms) {
    const db = 20 * Math.log10(Math.max(rms, 1e-6));
    const t = clamp((db + 45) / 35, 0, 1);
    return Math.max(1, Math.round(1 + t * 15));
  }

  function drawVoiceBrush(ctx, x, y, width) {
    const half = Math.floor(width / 2);
    ctx.fillRect(Math.round(x) - half, Math.round(y) - half, width, width);
  }

  function drawVoiceSegment(ctx, x0, y0, x1, y1, width) {
    linePixels(Math.round(x0), Math.round(y0), Math.round(x1), Math.round(y1), (x, y) => {
      drawVoiceBrush(ctx, x, y, width);
    });
  }

  function readVoiceTimeDomain(analyser, buffer) {
    if (typeof analyser.getFloatTimeDomainData === 'function') {
      analyser.getFloatTimeDomainData(buffer);
      return;
    }
    if (!voice.byteData || voice.byteData.length !== buffer.length) {
      voice.byteData = new Uint8Array(buffer.length);
    }
    analyser.getByteTimeDomainData(voice.byteData);
    for (let i = 0; i < buffer.length; i += 1) {
      buffer[i] = (voice.byteData[i] - 128) / 128;
    }
  }

  function measureRms(buffer) {
    let sum = 0;
    for (let i = 0; i < buffer.length; i += 1) sum += buffer[i] * buffer[i];
    return Math.sqrt(sum / buffer.length);
  }

  function detectPitch(buffer, sampleRate) {
    const size = buffer.length;
    let mean = 0;
    for (let i = 0; i < size; i += 1) mean += buffer[i];
    mean /= size;

    const minLag = Math.max(2, Math.floor(sampleRate / 500));
    const maxLag = Math.min(size - 2, Math.floor(sampleRate / 75));
    const correlations = new Float32Array(maxLag + 2);
    let bestLag = -1;
    let bestCorrelation = 0;

    for (let lag = minLag; lag <= maxLag; lag += 1) {
      let correlation = 0;
      let energyA = 0;
      let energyB = 0;
      for (let i = 0; i + lag < size; i += 2) {
        const a = buffer[i] - mean;
        const b = buffer[i + lag] - mean;
        correlation += a * b;
        energyA += a * a;
        energyB += b * b;
      }
      const denominator = Math.sqrt(energyA * energyB);
      const normalized = denominator > 1e-9 ? correlation / denominator : 0;
      correlations[lag] = normalized;
      if (normalized > bestCorrelation) {
        bestCorrelation = normalized;
        bestLag = lag;
      }
    }

    if (bestLag < 0 || bestCorrelation < 0.55) return 0;

    // 자기상관은 기본 주기의 2배·3배에서도 높은 값을 준다.
    // 가장 긴 주기(낮은 배음)를 고르지 않도록, 충분히 강한 첫 피크를 우선한다.
    const threshold = bestCorrelation * 0.9;
    for (let lag = minLag + 1; lag < bestLag; lag += 1) {
      const value = correlations[lag];
      if (value >= 0.55 && value >= threshold &&
          value >= correlations[lag - 1] && value >= correlations[lag + 1]) {
        return sampleRate / lag;
      }
    }
    return sampleRate / bestLag;
  }

  function beginVoiceTake(pitch, rms, now) {
    if (!voice.active || voice.take || drag) return;

    const layer = activeLayer();
    if (!layer) return;
    if (!layer.visible) {
      if (now - voice.lastBlockedAt > 2500) {
        showStatus('숨긴 레이어에는 음성으로 그릴 수 없습니다.');
        voice.lastBlockedAt = now;
      }
      return;
    }

    if (state.selection) clearSelection();

    const color = chooseVoiceColor(pitch, rms);
    const width = volumeToWidth(rms);
    const half = Math.floor(width / 2);
    const hasCursor = state.pointer.inside;
    const startX = hasCursor
      ? clamp(state.pointer.x, half, state.doc.width - 1 - half)
      : clamp(8, half, state.doc.width - 1 - half);
    const startY = hasCursor
      ? clamp(state.pointer.y, half, state.doc.height - 1 - half)
      : pitchToY(pitch, width);
    // 커서에서 시작하되, 오른쪽/왼쪽 중 공간이 넓은 쪽으로 진행한다.
    const direction = hasCursor && startX >= state.doc.width / 2 ? -1 : 1;

    voice.take = {
      layerId: layer.id,
      before: snapshotLayer(layer),
      color,
      width,
      direction,
      lastX: startX,
      lastY: startY,
      lastFrameAt: now,
      lastVoiceAt: now
    };
    voice.color = color;
    layer.ctx.fillStyle = color;
    drawVoiceBrush(layer.ctx, startX, startY, width);
    updateVoiceColor(color);
    scheduleRender();
  }

  function drawVoiceTakeFrame(now, pitch, rms) {
    const take = voice.take;
    if (!take) return;
    const layer = findLayer(take.layerId);
    if (!layer || !layer.visible) {
      endVoiceTake();
      return;
    }

    const targetWidth = volumeToWidth(rms);
    const width = Math.max(1, Math.round(take.width * 0.62 + targetWidth * 0.38));
    const half = Math.floor(width / 2);
    const minX = half;
    const maxX = state.doc.width - 1 - half;
    const dt = clamp(now - take.lastFrameAt, 0, 80);
    const step = dt * VOICE_SPEED;
    const nextX = take.direction > 0
      ? Math.min(maxX, take.lastX + step)
      : Math.max(minX, take.lastX - step);
    const nextY = pitchToY(pitch, width);

    layer.ctx.fillStyle = take.color;
    drawVoiceSegment(layer.ctx, take.lastX, take.lastY, nextX, nextY, width);
    take.lastX = nextX;
    take.lastY = nextY;
    take.width = width;
    take.lastFrameAt = now;
    scheduleRender();

    if ((take.direction > 0 && nextX >= maxX) || (take.direction < 0 && nextX <= minX)) {
      endVoiceTake();
    }
  }

  function endVoiceTake() {
    const take = voice.take;
    if (!take) return;
    voice.take = null;

    const layer = findLayer(take.layerId);
    if (layer && layer.canvas.width === take.before.width && layer.canvas.height === take.before.height) {
      const after = snapshotLayer(layer);
      if (!imageDataEqual(take.before, after)) {
        pushHistory(makePixelCommand('음성 선', take.layerId, take.before, after));
      }
    }

    voice.lastPitch = 0;
    voice.smoothedPitch = 0;
    scheduleRender();
  }

  function cancelVoiceTake() {
    const take = voice.take;
    if (!take) return false;
    voice.take = null;
    const layer = findLayer(take.layerId);
    if (layer && layer.canvas.width === take.before.width && layer.canvas.height === take.before.height) {
      layer.ctx.putImageData(take.before, 0, 0);
    }
    voice.lastPitch = 0;
    voice.smoothedPitch = 0;
    voice.awaitingSilence = true;
    scheduleRender();
    showStatus('음성 선을 취소했습니다. 잠시 무음 후 다시 시작합니다.', 1800);
    return true;
  }

  function voiceLoop(now) {
    if (!voice.active) {
      voice.raf = 0;
      return;
    }
    voice.raf = window.requestAnimationFrame(voiceLoop);

    if (voice.paused || document.hidden) return;
    if (now - voice.lastAnalysisAt < VOICE_ANALYSIS_MS) return;
    voice.lastAnalysisAt = now;
    if (!voice.analyser || !voice.data || !voice.audioContext) return;

    readVoiceTimeDomain(voice.analyser, voice.data);
    const rms = measureRms(voice.data);
    voice.smoothedRms = voice.smoothedRms
      ? voice.smoothedRms * 0.72 + rms * 0.28
      : rms;

    const loud = rms >= voice.sensitivity;
    let pitch = 0;
    if (loud) pitch = detectPitch(voice.data, voice.audioContext.sampleRate);
    if (pitch > 0) {
      voice.lastPitch = pitch;
      voice.smoothedPitch = voice.smoothedPitch
        ? voice.smoothedPitch * 0.65 + pitch * 0.35
        : pitch;
    }

    const drawPitch = pitch > 0 ? voice.smoothedPitch : (voice.take ? voice.smoothedPitch : 0);

    if (voice.take) {
      if (loud && drawPitch > 0) {
        drawVoiceTakeFrame(now, drawPitch, voice.smoothedRms);
        if (voice.take) voice.take.lastVoiceAt = now;
      } else if (now - voice.take.lastVoiceAt > VOICE_SILENCE_MS) {
        endVoiceTake();
      }
    } else if (voice.awaitingSilence) {
      if (!loud) voice.awaitingSilence = false;
    } else if (loud && drawPitch > 0 && !drag) {
      beginVoiceTake(drawPitch, voice.smoothedRms, now);
      if (voice.take) voice.take.lastVoiceAt = now;
    }

    updateVoiceReadout(loud ? (drawPitch || voice.lastPitch) : 0, rms, loud);
  }

  function releaseVoiceAudio() {
    if (voice.raf) {
      window.cancelAnimationFrame(voice.raf);
      voice.raf = 0;
    }
    if (voice.source) {
      try { voice.source.disconnect(); } catch (error) { /* noop */ }
      voice.source = null;
    }
    if (voice.silentGain) {
      try { voice.silentGain.disconnect(); } catch (error) { /* noop */ }
      voice.silentGain = null;
    }
    if (voice.stream) {
      for (const track of voice.stream.getTracks()) track.stop();
      voice.stream = null;
    }
    if (voice.audioContext) {
      try { voice.audioContext.close(); } catch (error) { /* noop */ }
      voice.audioContext = null;
    }
    voice.analyser = null;
    voice.data = null;
    voice.byteData = null;
  }

  function voiceErrorMessage(error) {
    if (!window.isSecureContext) {
      return '마이크는 https 또는 http://localhost에서 사용할 수 있습니다.';
    }
    if (error && error.name === 'NotAllowedError') return '마이크 권한이 필요합니다.';
    if (error && error.name === 'NotFoundError') return '사용 가능한 마이크를 찾지 못했습니다.';
    if (error && error.name === 'NotReadableError') return '마이크를 다른 앱이 사용 중일 수 있습니다.';
    return '음성 실험을 시작하지 못했습니다. 마이크 권한과 실행 주소를 확인하세요.';
  }

  async function startVoice() {
    if (voice.active || voice.starting) return;
    if (!voice.supported) {
      showStatus('이 브라우저는 마이크 입력을 지원하지 않습니다.');
      return;
    }
    if (drag) {
      showStatus('드래그 중에는 음성 실험을 시작할 수 없습니다.');
      return;
    }

    voice.starting = true;
    voice.paused = false;
    updateVoiceUI();

    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      const audioContext = new AudioContextClass();
      voice.audioContext = audioContext;
      if (audioContext.state === 'suspended') await audioContext.resume();

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: 1
        }
      });
      voice.stream = stream;

      const source = audioContext.createMediaStreamSource(stream);
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0;

      // AnalyserNode만 연결하면 그래프가 당겨지지 않는 브라우저가 있어
      // 소리는 0으로 두고 destination까지 연결한다.
      const silentGain = audioContext.createGain();
      silentGain.gain.value = 0;
      source.connect(analyser);
      analyser.connect(silentGain);
      silentGain.connect(audioContext.destination);

      voice.source = source;
      voice.analyser = analyser;
      voice.silentGain = silentGain;
      voice.data = new Float32Array(analyser.fftSize);
      voice.byteData = null;

      voice.active = true;
      voice.starting = false;
      voice.lastAnalysisAt = 0;
      voice.lastPitch = 0;
      voice.smoothedPitch = 0;
      voice.smoothedRms = 0;
      voice.lastBlockedAt = 0;
      voice.awaitingSilence = false;
      voice.sensitivity = clamp(parseFloat(voiceSensitivity.value) || 0.015, 0.005, 0.06);
      voice.raf = window.requestAnimationFrame(voiceLoop);

      updateVoiceUI();
      updateStatus();
      resetVoiceReadout();
      updateVoiceColor('');
      showStatus('음성 실험을 시작했습니다. 높낮이와 음량을 바꿔 보세요.', 3200);
    } catch (error) {
      releaseVoiceAudio();
      voice.active = false;
      voice.starting = false;
      voice.paused = false;
      voice.awaitingSilence = false;
      resetVoiceReadout();
      updateVoiceUI();
      updateStatus();
      showStatus(voiceErrorMessage(error), 4200);
    }
  }

  function stopVoice(announce = true) {
    if (!voice.active && !voice.starting && !voice.stream) {
      if (announce) showStatus('음성 실험이 꺼져 있습니다.', 1200);
      return;
    }

    if (voice.take) endVoiceTake();
    releaseVoiceAudio();
    voice.active = false;
    voice.starting = false;
    voice.paused = false;
    voice.awaitingSilence = false;
    voice.lastPitch = 0;
    voice.smoothedPitch = 0;
    voice.smoothedRms = 0;
    resetVoiceReadout();
    updateVoiceUI();
    updateStatus();
    if (announce) showStatus('음성 실험을 종료했습니다.', 1600);
  }

  function toggleVoice() {
    if (voice.active || voice.starting) stopVoice();
    else startVoice();
  }

  function pauseVoice() {
    if (!voice.active) return;
    if (voice.take) endVoiceTake();
    voice.paused = true;
    updateVoiceReadout(0, 0, false);
  }

  function resumeVoice() {
    if (!voice.active) return;
    voice.paused = false;
    voice.lastAnalysisAt = 0;
  }

  /* ==========================================================================
     9. 선택과 포인터 도구
     ========================================================================== */

  function normalizeSelection(a, b) {
    if (!a || !b) return null;
    const ax = clamp(Math.floor(a.x), 0, state.doc.width - 1);
    const ay = clamp(Math.floor(a.y), 0, state.doc.height - 1);
    const bx = clamp(Math.floor(b.x), 0, state.doc.width - 1);
    const by = clamp(Math.floor(b.y), 0, state.doc.height - 1);
    return {
      x: Math.min(ax, bx),
      y: Math.min(ay, by),
      w: Math.abs(bx - ax) + 1,
      h: Math.abs(by - ay) + 1
    };
  }

  function pointInSelection(point) {
    const selection = state.selection;
    if (!selection || !point) return false;
    return point.x >= selection.x && point.x < selection.x + selection.w &&
      point.y >= selection.y && point.y < selection.y + selection.h;
  }

  function clearSelection() {
    if (!state.selection) return;
    state.selection = null;
    updateAnts();
    updateUI();
    scheduleOverlay();
  }

  function deleteSelection() {
    const layer = getEditableLayer();
    if (!layer || !state.selection) return;
    if (voice.take) endVoiceTake();
    const before = snapshotLayer(layer);
    const selection = state.selection;
    layer.ctx.clearRect(selection.x, selection.y, selection.w, selection.h);
    commitPixelChange('선택 영역 지우기', layer, before);
    scheduleRender();
    scheduleOverlay();
    updateUI();
  }

  function toDocPoint(event) {
    const rect = overlayCanvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const x = (event.clientX - rect.left) * state.doc.width / rect.width;
    const y = (event.clientY - rect.top) * state.doc.height / rect.height;
    return {
      x: Math.floor(x),
      y: Math.floor(y),
      inside: x >= 0 && y >= 0 && x < state.doc.width && y < state.doc.height
    };
  }

  function clampDocPoint(point) {
    return {
      x: clamp(point.x, 0, state.doc.width - 1),
      y: clamp(point.y, 0, state.doc.height - 1),
      inside: true
    };
  }

  function getDragEnd(start, event) {
    const point = toDocPoint(event);
    if (!point) return start;
    return constrainEnd(start, { x: point.x, y: point.y }, event.shiftKey, drag ? drag.tool : state.tool);
  }

  function startPointerCapture(event) {
    try {
      overlayCanvas.setPointerCapture(event.pointerId);
    } catch (error) {
      /* 포인터 캡처를 지원하지 않는 환경은 무시한다. */
    }
  }

  function releasePointerCapture(pointerId) {
    try {
      if (overlayCanvas.hasPointerCapture(pointerId)) {
        overlayCanvas.releasePointerCapture(pointerId);
      }
    } catch (error) {
      /* 무시 */
    }
  }

  function handlePointerDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (drag) return;
    if (voice.take) endVoiceTake();
    if (voice.active) voice.awaitingSilence = true;

    closeMenus();
    overlayCanvas.focus({ preventScroll: true });

    const tool = effectiveTool();
    const point = toDocPoint(event);
    if (!point) return;

    state.pointer = point;
    updateStatus();
    updateCursor();

    if (tool === 'hand') {
      event.preventDefault();
      drag = {
        kind: 'hand',
        pointerId: event.pointerId,
        startClientX: event.clientX,
        startClientY: event.clientY,
        startScrollLeft: viewport.scrollLeft,
        startScrollTop: viewport.scrollTop
      };
      startPointerCapture(event);
      updateCursor();
      return;
    }

    if (!point.inside) return;

    if (tool === 'select') {
      event.preventDefault();
      const layer = activeLayer();
      if (state.selection && pointInSelection(point)) {
        if (!layer || !layer.visible) {
          showStatus('숨긴 레이어는 선택할 수 없습니다.');
          return;
        }
        const before = snapshotLayer(layer);
        const floating = document.createElement('canvas');
        floating.width = state.selection.w;
        floating.height = state.selection.h;
        const floatingCtx = floating.getContext('2d');
        floatingCtx.imageSmoothingEnabled = false;
        floatingCtx.drawImage(
          layer.canvas,
          state.selection.x, state.selection.y, state.selection.w, state.selection.h,
          0, 0, state.selection.w, state.selection.h
        );
        layer.ctx.clearRect(state.selection.x, state.selection.y, state.selection.w, state.selection.h);

        drag = {
          kind: 'moveSelection',
          pointerId: event.pointerId,
          layerId: layer.id,
          before,
          selBefore: { ...state.selection },
          currentSel: { ...state.selection },
          floating,
          start: point
        };
        startPointerCapture(event);
        scheduleRender();
        scheduleOverlay();
        updateCursor();
        return;
      }

      state.selection = null;
      stopAnts();
      drag = {
        kind: 'select',
        pointerId: event.pointerId,
        start: point,
        current: point
      };
      startPointerCapture(event);
      updateUI();
      scheduleOverlay();
      return;
    }

    const layer = getEditableLayer();
    if (!layer) return;

    if (state.selection) clearSelection();

    if (tool === 'paint') {
      event.preventDefault();
      const before = snapshotLayer(layer);
      const result = event.shiftKey
        ? { changed: fillEntireLayer(layer), after: null }
        : floodFill(layer, point.x, point.y);

      if (result.changed) {
        const after = result.after || snapshotLayer(layer);
        pushHistory(makePixelCommand(
          event.shiftKey ? '레이어 전체 채우기' : '페인트',
          layer.id,
          before,
          after
        ));
        scheduleRender();
      }
      return;
    }

    if (tool === 'pen' || tool === 'eraser') {
      event.preventDefault();
      const before = snapshotLayer(layer);
      drag = {
        kind: 'stroke',
        pointerId: event.pointerId,
        tool,
        layerId: layer.id,
        before,
        last: clampDocPoint(point),
        pointer: point
      };
      startPointerCapture(event);

      if (tool === 'pen') {
        layer.ctx.fillStyle = state.color;
        plot(layer.ctx, drag.last.x, drag.last.y);
      } else {
        eraseAt(layer.ctx, drag.last.x, drag.last.y);
      }
      scheduleRender();
      scheduleOverlay();
      return;
    }

    if (SHAPE_TOOLS.includes(tool)) {
      event.preventDefault();
      const previewCanvas = document.createElement('canvas');
      previewCanvas.width = state.doc.width;
      previewCanvas.height = state.doc.height;
      drag = {
        kind: 'shape',
        pointerId: event.pointerId,
        tool,
        layerId: layer.id,
        start: clampDocPoint(point),
        end: clampDocPoint(point),
        pointer: point,
        previewCanvas
      };
      startPointerCapture(event);
      scheduleOverlay();
    }
  }

  function handlePointerMove(event) {
    const point = toDocPoint(event);
    if (!point) return;
    state.pointer = point;
    updateStatus();
    updateCursor();

    if (drag && drag.pointerId === event.pointerId) {
      if (drag.kind === 'hand') {
        const dx = event.clientX - drag.startClientX;
        const dy = event.clientY - drag.startClientY;
        viewport.scrollLeft = drag.startScrollLeft - dx;
        viewport.scrollTop = drag.startScrollTop - dy;
        return;
      }

      if (drag.kind === 'stroke') {
        const layer = findLayer(drag.layerId);
        if (!layer) return;
        const target = clampDocPoint(point);
        if (drag.tool === 'pen') {
          layer.ctx.fillStyle = state.color;
          const events = typeof event.getCoalescedEvents === 'function'
            ? event.getCoalescedEvents()
            : [event];
          let last = drag.last;
          for (const coalesced of events) {
            const nextPoint = toDocPoint(coalesced);
            if (!nextPoint) continue;
            const next = clampDocPoint(nextPoint);
            linePixels(last.x, last.y, next.x, next.y, (x, y) => plot(layer.ctx, x, y));
            last = next;
          }
          if (last.x !== target.x || last.y !== target.y) {
            linePixels(last.x, last.y, target.x, target.y, (x, y) => plot(layer.ctx, x, y));
            last = target;
          }
          drag.last = last;
        } else {
          const last = drag.last;
          linePixels(last.x, last.y, target.x, target.y, (x, y) => eraseAt(layer.ctx, x, y));
          drag.last = target;
        }
        scheduleRender();
        scheduleOverlay();
        return;
      }

      if (drag.kind === 'shape') {
        drag.end = getDragEnd(drag.start, event);
        drag.pointer = point;
        updateShapePreview(drag);
        scheduleRender();
        return;
      }

      if (drag.kind === 'select') {
        drag.current = point;
        scheduleOverlay();
        return;
      }

      if (drag.kind === 'moveSelection') {
        const dx = point.x - drag.start.x;
        const dy = point.y - drag.start.y;
        const before = drag.selBefore;
        drag.currentSel = {
          x: clamp(before.x + dx, 0, state.doc.width - before.w),
          y: clamp(before.y + dy, 0, state.doc.height - before.h),
          w: before.w,
          h: before.h
        };
        scheduleOverlay();
      }
      return;
    }

    if (effectiveTool() === 'eraser') scheduleOverlay();
  }

  function finishShape() {
    if (!drag || drag.kind !== 'shape') return;
    const layer = findLayer(drag.layerId);
    const shapeDrag = drag;
    drag = null;

    if (!layer) {
      scheduleOverlay();
      return;
    }

    const distance = Math.hypot(shapeDrag.end.x - shapeDrag.start.x, shapeDrag.end.y - shapeDrag.start.y);
    if (distance < 2) {
      scheduleRender();
      scheduleOverlay();
      return;
    }

    const before = snapshotLayer(layer);
    if (state.fillShapes && shapeDrag.tool !== 'line') {
      fillShapeWithPattern(layer, shapeDrag.tool, shapeDrag.start, shapeDrag.end);
    }
    outlineShape(layer.ctx, shapeDrag.tool, shapeDrag.start, shapeDrag.end, state.color);
    commitPixelChange(TOOL_LABELS[shapeDrag.tool], layer, before);
    scheduleRender();
    scheduleOverlay();
    updateUI();
  }

  function finishMoveSelection() {
    if (!drag || drag.kind !== 'moveSelection') return;
    const layer = findLayer(drag.layerId);
    const move = drag;
    drag = null;

    if (!layer) {
      scheduleOverlay();
      return;
    }

    const selectionAfter = { ...move.currentSel };
    layer.ctx.drawImage(move.floating, selectionAfter.x, selectionAfter.y);
    state.selection = selectionAfter;
    commitPixelChange(
      '선택 이동',
      layer,
      move.before,
      move.selBefore,
      selectionAfter
    );
    scheduleRender();
    updateAnts();
    updateUI();
  }

  function finishStroke() {
    if (!drag || drag.kind !== 'stroke') return;
    const layer = findLayer(drag.layerId);
    const stroke = drag;
    drag = null;

    if (!layer) {
      scheduleOverlay();
      return;
    }

    commitPixelChange(
      stroke.tool === 'pen' ? '펜' : '지우개',
      layer,
      stroke.before
    );
    scheduleRender();
    scheduleOverlay();
    updateUI();
  }

  function handlePointerUp(event) {
    if (!drag || drag.pointerId !== event.pointerId) return;

    if (drag.kind === 'hand') {
      drag = null;
      releasePointerCapture(event.pointerId);
      updateCursor();
      return;
    }

    if (drag.kind === 'stroke') {
      const layer = findLayer(drag.layerId);
      if (layer && drag.tool === 'pen') {
        const target = clampDocPoint(toDocPoint(event) || state.pointer);
        layer.ctx.fillStyle = state.color;
        linePixels(drag.last.x, drag.last.y, target.x, target.y, (x, y) => plot(layer.ctx, x, y));
      } else if (layer && drag.tool === 'eraser') {
        const target = clampDocPoint(toDocPoint(event) || state.pointer);
        linePixels(drag.last.x, drag.last.y, target.x, target.y, (x, y) => eraseAt(layer.ctx, x, y));
      }
      finishStroke();
      releasePointerCapture(event.pointerId);
      return;
    }

    if (drag.kind === 'shape') {
      drag.end = getDragEnd(drag.start, event);
      finishShape();
      releasePointerCapture(event.pointerId);
      return;
    }

    if (drag.kind === 'select') {
      const point = toDocPoint(event) || state.pointer;
      const start = drag.start;
      const end = { x: point.x, y: point.y };
      drag = null;
      releasePointerCapture(event.pointerId);
      const samePixel = Math.floor(start.x) === Math.floor(end.x) &&
        Math.floor(start.y) === Math.floor(end.y);
      state.selection = samePixel ? null : normalizeSelection(start, end);
      updateAnts();
      updateUI();
      scheduleOverlay();
      return;
    }

    if (drag.kind === 'moveSelection') {
      const point = toDocPoint(event) || state.pointer;
      const dx = point.x - drag.start.x;
      const dy = point.y - drag.start.y;
      const before = drag.selBefore;
      drag.currentSel = {
        x: clamp(before.x + dx, 0, state.doc.width - before.w),
        y: clamp(before.y + dy, 0, state.doc.height - before.h),
        w: before.w,
        h: before.h
      };
      finishMoveSelection();
      releasePointerCapture(event.pointerId);
    }
  }

  function cancelDrag() {
    if (!drag) return false;
    const current = drag;
    drag = null;

    if (current.kind === 'stroke' || current.kind === 'moveSelection') {
      const layer = findLayer(current.layerId);
      if (layer && current.before) layer.ctx.putImageData(current.before, 0, 0);
      if (current.kind === 'moveSelection') state.selection = current.selBefore;
    }

    releasePointerCapture(current.pointerId);
    scheduleRender();
    updateAnts();
    updateUI();
    scheduleOverlay();
    return true;
  }

  function handlePointerCancel(event) {
    if (!drag || drag.pointerId !== event.pointerId) return;
    cancelDrag();
  }

  function handlePointerLeave(event) {
    if (drag) return;
    state.pointer = { ...state.pointer, inside: false };
    updateStatus();
    updateCursor();
    scheduleOverlay();
  }

  function handlePointerEnter(event) {
    const point = toDocPoint(event);
    if (!point) return;
    state.pointer = point;
    updateStatus();
    updateCursor();
    scheduleOverlay();
  }

  /* ==========================================================================
     10. 회전/내보내기
     ========================================================================== */

  function rotateCanvas(source, clockwise) {
    const output = document.createElement('canvas');
    output.width = source.height;
    output.height = source.width;
    const ctx = output.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    if (clockwise) {
      ctx.translate(output.width, 0);
      ctx.rotate(Math.PI / 2);
    } else {
      ctx.translate(0, output.height);
      ctx.rotate(-Math.PI / 2);
    }
    ctx.drawImage(source, 0, 0);
    return output;
  }

  function applyDocState(docState) {
    state.doc.width = docState.width;
    state.doc.height = docState.height;
    state.doc.layers = docState.layers;
    state.doc.activeLayerId = docState.activeLayerId;
  }

  function rotateDocument(direction) {
    if (voice.take) endVoiceTake();
    if (drag) {
      showStatus('드래그 중에는 캔버스를 회전할 수 없습니다.');
      return false;
    }

    const before = {
      width: state.doc.width,
      height: state.doc.height,
      layers: state.doc.layers,
      activeLayerId: state.doc.activeLayerId
    };

    const newLayers = state.doc.layers.map((layer) => {
      const canvas = rotateCanvas(layer.canvas, direction > 0);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.imageSmoothingEnabled = false;
      return { ...layer, canvas, ctx };
    });

    const after = {
      width: state.doc.height,
      height: state.doc.width,
      layers: newLayers,
      activeLayerId: state.doc.activeLayerId
    };

    state.selection = null;
    applyDocState(after);
    pushHistory({
      label: '캔버스 회전',
      undo() {
        applyDocState(before);
        state.selection = null;
      },
      redo() {
        applyDocState(after);
        state.selection = null;
      }
    });
    refreshAll();
    showStatus(direction > 0
      ? '캔버스를 시계 방향으로 회전했습니다.'
      : '캔버스를 반시계 방향으로 회전했습니다.');
    return true;
  }

  function exportPNG() {
    if (voice.take) endVoiceTake();
    const output = document.createElement('canvas');
    output.width = state.doc.width;
    output.height = state.doc.height;
    const ctx = output.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, output.width, output.height);
    ctx.imageSmoothingEnabled = false;

    for (const layer of state.doc.layers) {
      if (layer.visible) ctx.drawImage(layer.canvas, 0, 0);
    }

    const filename = `picopaint-${timestamp()}.png`;
    const triggerDownload = (url) => {
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    };

    if (typeof output.toBlob === 'function') {
      output.toBlob((blob) => {
        if (!blob) {
          showStatus('PNG 내보내기에 실패했습니다.');
          return;
        }
        const url = URL.createObjectURL(blob);
        triggerDownload(url);
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        showStatus('PNG로 내보냈습니다.');
      }, 'image/png');
    } else {
      triggerDownload(output.toDataURL('image/png'));
      showStatus('PNG로 내보냈습니다.');
    }
  }

  /* ==========================================================================
     11. 레이어 패널
     ========================================================================== */

  function renderLayerPanel() {
    const focusKey = document.activeElement instanceof Element
      ? document.activeElement.getAttribute('data-focus-key')
      : null;
    const previousScroll = layerList.scrollLeft;

    layerList.innerHTML = '';
    const reversed = [...state.doc.layers].reverse();

    for (const layer of reversed) {
      const active = layer.id === state.doc.activeLayerId;
      const row = document.createElement('li');
      row.className = `layer-row${active ? ' active' : ''}${layer.visible ? '' : ' is-hidden'}`;
      row.dataset.layerId = layer.id;

      const eye = document.createElement('button');
      eye.type = 'button';
      eye.className = 'layer-eye';
      eye.dataset.layerAction = 'toggle';
      eye.dataset.layerId = layer.id;
      eye.dataset.focusKey = `layer-eye-${layer.id}`;
      eye.title = layer.visible ? `${layer.name} 숨기기` : `${layer.name} 표시`;
      eye.setAttribute('aria-label', layer.visible ? `${layer.name} 숨기기` : `${layer.name} 표시`);
      eye.setAttribute('aria-pressed', String(layer.visible));
      eye.innerHTML = `<svg class="icon" aria-hidden="true"><use href="#icon-${layer.visible ? 'eye' : 'eye-off'}"></use></svg>`;

      const select = document.createElement('button');
      select.type = 'button';
      select.className = 'layer-select';
      select.dataset.layerAction = 'select';
      select.dataset.layerId = layer.id;
      select.dataset.focusKey = `layer-select-${layer.id}`;
      select.title = layer.name;
      if (active) select.setAttribute('aria-current', 'true');
      select.innerHTML = `<span class="layer-name">${escapeHtml(layer.name)}</span>${layer.visible ? '' : '<span class="layer-badge">숨김</span>'}`;

      row.append(eye, select);
      layerList.append(row);
    }

    layerList.scrollLeft = previousScroll;
    updateLayerControls();

    if (focusKey) {
      const escaped = focusKey.replace(/"/g, '\\"');
      const target = document.querySelector(`[data-focus-key="${escaped}"]`);
      if (target instanceof HTMLElement) target.focus({ preventScroll: true });
    }
  }

  /* ==========================================================================
     12. 메뉴/키보드/다이얼로그
     ========================================================================== */

  function getMenuItems(popup) {
    return $$('button[role="menuitem"]', popup).filter((button) => !button.disabled);
  }

  function openMenu(menu, trigger, popup, focusFirst = false) {
    if (currentMenu && currentMenu.menu !== menu) closeMenus(false);
    menu.classList.add('open');
    trigger.setAttribute('aria-expanded', 'true');
    popup.hidden = false;
    currentMenu = { menu, trigger, popup };

    if (focusFirst) {
      const items = getMenuItems(popup);
      (items[0] || trigger).focus({ preventScroll: true });
    }
  }

  function closeMenus(returnFocus = false) {
    const previous = currentMenu;
    currentMenu = null;

    for (const menu of menus) {
      const trigger = $('.menu-trigger', menu);
      const popup = $('.menu-popup', menu);
      menu.classList.remove('open');
      if (trigger) trigger.setAttribute('aria-expanded', 'false');
      if (popup) popup.hidden = true;
    }

    if (returnFocus && previous && previous.trigger.isConnected) {
      previous.trigger.focus({ preventScroll: true });
    }
  }

  function focusMenuItem(direction) {
    if (!currentMenu) return;
    const items = getMenuItems(currentMenu.popup);
    if (!items.length) {
      currentMenu.trigger.focus({ preventScroll: true });
      return;
    }
    let index = items.indexOf(document.activeElement);
    if (index < 0) index = direction > 0 ? -1 : 0;
    index = (index + direction + items.length) % items.length;
    items[index].focus({ preventScroll: true });
  }

  function focusMenuEdge(edge) {
    if (!currentMenu) return;
    const items = getMenuItems(currentMenu.popup);
    if (!items.length) {
      currentMenu.trigger.focus({ preventScroll: true });
      return;
    }
    items[edge === 'last' ? items.length - 1 : 0].focus({ preventScroll: true });
  }

  function switchMenu(direction) {
    if (!currentMenu) return;
    const index = menus.indexOf(currentMenu.menu);
    if (index < 0) return;
    const nextIndex = (index + direction + menus.length) % menus.length;
    const nextMenu = menus[nextIndex];
    const trigger = $('.menu-trigger', nextMenu);
    const popup = $('.menu-popup', nextMenu);
    closeMenus(false);
    openMenu(nextMenu, trigger, popup, true);
  }

  function setupMenus() {
    for (const menu of menus) {
      const trigger = $('.menu-trigger', menu);
      const popup = $('.menu-popup', menu);
      if (!trigger || !popup) continue;

      trigger.addEventListener('click', (event) => {
        event.stopPropagation();
        if (menu.classList.contains('open')) {
          closeMenus(true);
          return;
        }
        closeMenus(false);
        openMenu(menu, trigger, popup, false);
      });

      trigger.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          event.stopPropagation();
          closeMenus(false);
          openMenu(menu, trigger, popup, false);
          focusMenuItem(event.key === 'ArrowUp' ? -1 : 1);
        }
      });

      menu.addEventListener('mouseenter', () => {
        if (currentMenu && currentMenu.menu !== menu) {
          closeMenus(false);
          openMenu(menu, trigger, popup, false);
        }
      });

      for (const item of $$('button[role="menuitem"]', popup)) {
        item.addEventListener('click', () => {
          const action = item.dataset.action;
          const menuTrigger = trigger;
          closeMenus(false);
          menuTrigger.focus({ preventScroll: true });
          if (action) executeAction(action);
        });
      }
    }

    document.addEventListener('click', (event) => {
      if (currentMenu && !event.target.closest('.menubar')) closeMenus(false);
    });

    document.addEventListener('focusin', (event) => {
      if (currentMenu && !event.target.closest('.menubar')) closeMenus(false);
    });
  }

  function executeAction(action) {
    switch (action) {
      case 'file.new':
        newDocument(true, true);
        break;
      case 'file.export':
        exportPNG();
        break;
      case 'edit.undo':
        undo();
        break;
      case 'edit.redo':
        redo();
        break;
      case 'edit.deselect':
        clearSelection();
        break;
      case 'edit.delete-selection':
        deleteSelection();
        break;
      case 'view.zoom100':
        setZoom(1);
        break;
      case 'view.zoom200':
        setZoom(2);
        break;
      case 'view.zoom400':
        setZoom(4);
        break;
      case 'view.fit':
        fitToView();
        break;
      case 'view.rotate-cw':
        rotateDocument(1);
        break;
      case 'view.rotate-ccw':
        rotateDocument(-1);
        break;
      case 'layer.add':
        addLayer();
        break;
      case 'layer.delete':
        deleteLayer();
        break;
      case 'layer.up':
        moveLayer(1);
        break;
      case 'layer.down':
        moveLayer(-1);
        break;
      case 'layer.toggle': {
        const layer = activeLayer();
        if (layer) toggleLayerVisibility(layer.id);
        break;
      }
      case 'help.shortcuts':
        showDialog(shortcutsDialog);
        break;
      case 'help.about':
        showDialog(aboutDialog);
        break;
      default:
        break;
    }
  }

  function showDialog(dialog) {
    if (!dialog || dialog.open) return;
    pauseVoice();
    lastDialogTrigger = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : helpButton;
    if (typeof dialog.showModal === 'function') {
      dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function setupDialogs() {
    for (const dialog of [shortcutsDialog, aboutDialog]) {
      dialog.addEventListener('click', (event) => {
        if (event.target === dialog) dialog.close();
      });
      dialog.addEventListener('close', () => {
        resumeVoice();
        const target = lastDialogTrigger && lastDialogTrigger.isConnected
          ? lastDialogTrigger
          : helpButton;
        if (target instanceof HTMLElement) target.focus({ preventScroll: true });
      });
    }
  }

  function cyclePattern(direction) {
    const index = PATTERN_ORDER.indexOf(state.pattern);
    const next = (index + direction + PATTERN_ORDER.length) % PATTERN_ORDER.length;
    setPattern(PATTERN_ORDER[next]);
  }

  function cycleZoom() {
    const order = [1, 2, 4];
    const index = order.indexOf(state.zoom);
    setZoom(order[(index + 1) % order.length]);
  }

  function onKeyDown(event) {
    if (isTypingTarget(event.target)) return;

    if (document.querySelector('dialog[open]')) return;

    if (currentMenu) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeMenus(true);
        return;
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        focusMenuItem(1);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        focusMenuItem(-1);
        return;
      }
      if (event.key === 'Home') {
        event.preventDefault();
        focusMenuEdge('first');
        return;
      }
      if (event.key === 'End') {
        event.preventDefault();
        focusMenuEdge('last');
        return;
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        switchMenu(1);
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        switchMenu(-1);
        return;
      }
      return;
    }

    const mod = event.metaKey || event.ctrlKey;

    if (mod && !event.altKey) {
      const key = event.key.toLowerCase();
      if (key === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (key === 'y') {
        event.preventDefault();
        redo();
        return;
      }
      if (key === 'e' && event.shiftKey) {
        event.preventDefault();
        exportPNG();
        return;
      }
      return;
    }

    if (event.altKey) return;

    if (event.code === 'Space' || event.key === ' ') {
      if (isButtonLike(event.target)) return;
      if (drag) return;
      if (!tempHand) {
        tempHand = true;
        updateToolUI();
        updateStatus();
        updateCursor();
        scheduleOverlay();
      }
      event.preventDefault();
      return;
    }

    if (event.key === 'Escape') {
      if (voice.take) {
        event.preventDefault();
        cancelVoiceTake();
        return;
      }
      if (drag) {
        event.preventDefault();
        cancelDrag();
        return;
      }
      if (state.selection) {
        event.preventDefault();
        clearSelection();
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

    if (event.key === '?') {
      event.preventDefault();
      showDialog(shortcutsDialog);
      return;
    }

    if (event.key === '[') {
      event.preventDefault();
      cyclePattern(-1);
      return;
    }
    if (event.key === ']') {
      event.preventDefault();
      cyclePattern(1);
      return;
    }

    const key = event.key.toLowerCase();

    if (key === 'v') { event.preventDefault(); setTool('select'); return; }
    if (key === 'h') { event.preventDefault(); setTool('hand'); return; }
    if (key === 'g') { event.preventDefault(); setTool('paint'); return; }
    if (key === 'p') { event.preventDefault(); setTool('pen'); return; }
    if (key === 'e') { event.preventDefault(); setTool('eraser'); return; }
    if (key === 'a') { event.preventDefault(); addLayer(); return; }
    if (key === 'r') {
      event.preventDefault();
      rotateDocument(event.shiftKey ? -1 : 1);
      return;
    }
    if (key === 'z') {
      event.preventDefault();
      cycleZoom();
      return;
    }
    if (event.key === '1') { event.preventDefault(); setTool('line'); return; }
    if (event.key === '2') { event.preventDefault(); setTool('rect'); return; }
    if (event.key === '3') { event.preventDefault(); setTool('ellipse'); return; }
    if (event.key === '4') { event.preventDefault(); setTool('roundRect'); }
  }

  function onKeyUp(event) {
    if ((event.code === 'Space' || event.key === ' ') && tempHand) {
      tempHand = false;
      updateToolUI();
      updateStatus();
      updateCursor();
      scheduleOverlay();
    }
  }

  function onWindowBlur() {
    if (tempHand) {
      tempHand = false;
      updateToolUI();
      updateStatus();
      updateCursor();
    }
    if (drag) cancelDrag();
    pauseVoice();
  }

  /* ==========================================================================
     13. 이벤트 바인딩과 초기화
     ========================================================================== */

  function bindEvents() {
    overlayCanvas.addEventListener('pointerdown', handlePointerDown);
    overlayCanvas.addEventListener('pointermove', handlePointerMove);
    overlayCanvas.addEventListener('pointerup', handlePointerUp);
    overlayCanvas.addEventListener('pointercancel', handlePointerCancel);
    overlayCanvas.addEventListener('pointerleave', handlePointerLeave);
    overlayCanvas.addEventListener('pointerenter', handlePointerEnter);
    overlayCanvas.addEventListener('lostpointercapture', (event) => {
      if (drag && drag.pointerId === event.pointerId) cancelDrag();
    });
    overlayCanvas.addEventListener('dblclick', () => {
      if (effectiveTool() === 'hand') {
        setZoom(1);
        centerCanvas();
        showStatus('확대율을 100%로 맞췄습니다.', 1200);
      }
    });

    toolGrid.addEventListener('click', (event) => {
      const actionButton = event.target.closest('[data-tool-action]');
      if (actionButton) {
        const action = actionButton.dataset.toolAction;
        if (action === 'rotate') {
          if (rotateDocument(event.shiftKey ? -1 : 1)) flashButton(actionButton);
        } else if (action === 'addLayer') {
          if (addLayer()) flashButton(actionButton);
        }
        return;
      }

      const toolButton = event.target.closest('[data-tool]');
      if (toolButton) setTool(toolButton.dataset.tool);
    });

    layerList.addEventListener('click', (event) => {
      const button = event.target.closest('[data-layer-action]');
      if (!button) return;
      const action = button.dataset.layerAction;
      const id = button.dataset.layerId;
      if (action === 'toggle' && id) {
        toggleLayerVisibility(id);
      } else if (action === 'select' && id) {
        setActiveLayer(id);
      }
    });

    const layerControls = $('.layer-controls');
    layerControls.addEventListener('click', (event) => {
      const button = event.target.closest('[data-layer-action]');
      if (!button) return;
      const action = button.dataset.layerAction;
      if (action === 'add') addLayer();
      else if (action === 'delete') deleteLayer();
      else if (action === 'up') moveLayer(1);
      else if (action === 'down') moveLayer(-1);
    });

    fillShapesInput.addEventListener('change', () => {
      state.fillShapes = fillShapesInput.checked;
      scheduleOverlay();
    });

    helpButton.addEventListener('click', () => showDialog(shortcutsDialog));

    voiceToggle.addEventListener('click', toggleVoice);
    voiceSensitivity.addEventListener('input', () => {
      voice.sensitivity = clamp(parseFloat(voiceSensitivity.value) || 0.015, 0.005, 0.06);
    });

    viewport.addEventListener('scroll', () => {
      updateStatus();
    });

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('focus', resumeVoice);
    window.addEventListener('resize', updateCursor);

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        stopAnts();
        if (voice.take) endVoiceTake();
      } else {
        updateAnts();
        voice.lastAnalysisAt = 0;
      }
    });

    if (typeof REDUCED_MOTION.addEventListener === 'function') {
      REDUCED_MOTION.addEventListener('change', updateAnts);
    }

    setupMenus();
    setupDialogs();
  }

  function flashButton(button) {
    if (!button) return;
    button.classList.remove('flash');
    // 강제로 애니메이션을 다시 시작한다.
    void button.offsetWidth;
    button.classList.add('flash');
    window.setTimeout(() => button.classList.remove('flash'), 180);
  }

  function init() {
    buildPatternPalette();
    buildColorPalette();
    updateVoiceUI();
    updateVoiceColor('');
    resetVoiceReadout();
    bindEvents();
    newDocument(false, false);
    updateUI();
    window.requestAnimationFrame(centerCanvas);
    showStatus('펜으로 캔버스에 그려보세요. Space를 누르면 손 도구가 됩니다.', 4200, false);
  }

  init();
})();
