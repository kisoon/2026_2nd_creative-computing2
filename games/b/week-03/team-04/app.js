/*
 * PicoPaint — MacPaint 오마주 드로잉 앱
 * 0=흰색, 1=검정, 2=빨강, 3=초록, 4=파랑, 5=노랑 팔레트 인덱스 프레임버퍼.
 * 구조: 상수 → 프레임버퍼 유틸 → 그리기 알고리즘 → 렌더 → 도구 → 입력 → UI
 * 모든 픽셀의 진실은 fb (Uint8Array) 하나뿐이다.
 */
(() => {
  'use strict';

  /* ------------------------------------------------------------
   * 상수
   * ---------------------------------------------------------- */
  const W = 512;
  const H = 342;
  const UNDO_LIMIT = 30;
  const ERASER_SIZE = 8;
  const ANTS_INTERVAL = 120;

  const TOOL_NAMES = {
    select: '선택',
    hand: '손',
    paint: '페인트',
    pen: '펜',
    eraser: '지우개',
    line: '선',
    rect: '사각형',
    ellipse: '원',
    fillrect: '채운 사각형',
  };

  const TOOL_CURSORS = {
    select: 'default',
    hand: 'grab',
    paint: 'crosshair',
    pen: 'crosshair',
    eraser: 'crosshair',
    line: 'crosshair',
    rect: 'crosshair',
    ellipse: 'crosshair',
    fillrect: 'crosshair',
  };

  const PATTERNS = window.PATTERNS || [];
  const PATTERN_MAP = new Map(PATTERNS.map((p) => [p.id, p]));

  // 팔레트 인덱스. 0은 배경(흰색)이며 색 팔레트에는 표시하지 않는다.
  const COLORS = [
    { id: 'black', name: '검정', value: 1, rgb: [0, 0, 0] },
    { id: 'red', name: '빨강', value: 2, rgb: [214, 40, 40] },
    { id: 'green', name: '초록', value: 3, rgb: [26, 154, 58] },
    { id: 'blue', name: '파랑', value: 4, rgb: [36, 84, 214] },
    { id: 'yellow', name: '노랑', value: 5, rgb: [242, 194, 0] },
  ];
  const WHITE = { id: 'white', name: '흰색', value: 0, rgb: [255, 255, 255] };
  const COLOR_MAP = new Map(COLORS.map((c) => [c.id, c]));
  const COLOR_BY_VALUE = new Map([WHITE, ...COLORS].map((c) => [c.value, c]));
  const COLOR_RGB = [];
  [WHITE, ...COLORS].forEach((c) => {
    COLOR_RGB[c.value] = c.rgb;
  });

  /* ------------------------------------------------------------
   * DOM
   * ---------------------------------------------------------- */
  const canvas = document.getElementById('canvas');
  const ctx = canvas.getContext('2d');
  const viewport = document.getElementById('viewport');
  const colorsEl = document.getElementById('colors');
  const patternsEl = document.getElementById('patterns');
  const symmetryBtn = document.getElementById('symmetry-toggle');
  const clearAllBtn = document.getElementById('clear-all');
  const statusTool = document.getElementById('status-tool');
  const statusColor = document.getElementById('status-color');
  const statusPattern = document.getElementById('status-pattern');
  const statusSymmetry = document.getElementById('status-symmetry');
  const statusZoom = document.getElementById('status-zoom');
  const statusCoords = document.getElementById('status-coords');

  /* ------------------------------------------------------------
   * 상태
   * ---------------------------------------------------------- */
  const fb = new Uint8Array(W * H); // 0=흰, 1=검, 2=빨, 3=초, 4=파, 5=노
  const imageData = ctx.createImageData(W, H);

  const state = {
    tool: 'pen',
    color: 1, // 팔레트 인덱스
    patternId: 'black',
    symmetry: false, // 좌우 대칭
    zoom: 2, // 1 | 2 | 'fit'
    selection: null, // { x, y, w, h }
    drag: null,
    undo: [], // Uint8Array 스냅샷
    redo: [],
    antsOffset: 0,
    activeScale: 2,
  };

  // 선 도구로 그린 최근 3획. 삼각형이 닫히면 토끼 이스터에그를 그린다.
  const lineHistory = [];

  /* ------------------------------------------------------------
   * 기본 유틸
   * ---------------------------------------------------------- */
  function inside(p) {
    return !!p && p.x >= 0 && p.x < W && p.y >= 0 && p.y < H;
  }

  function clamp(n, lo, hi) {
    return Math.max(lo, Math.min(hi, n));
  }

  function clampPoint(p) {
    return { x: clamp(p.x, 0, W - 1), y: clamp(p.y, 0, H - 1) };
  }

  function rectFromPoints(a, b) {
    const x = Math.min(a.x, b.x);
    const y = Math.min(a.y, b.y);
    return {
      x,
      y,
      w: Math.abs(a.x - b.x) + 1,
      h: Math.abs(a.y - b.y) + 1,
    };
  }

  function pointInRect(p, r) {
    return !!r && p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;
  }

  function buffersEqual(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  }

  function patternColor(bits, x, y, color) {
    return bits[y & 7][x & 7] === '#' ? color : 0;
  }

  function currentPatternBits() {
    const p = PATTERN_MAP.get(state.patternId);
    return p ? p.bits : PATTERN_MAP.get('black').bits;
  }

  /* ------------------------------------------------------------
   * 프레임버퍼 연산
   * ---------------------------------------------------------- */
  function setPixel(x, y, value) {
    x = Math.floor(x);
    y = Math.floor(y);
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    fb[y * W + x] = value || 0;
  }

  // 대칭이 켜져 있으면 같은 픽셀을 좌우 반대편에도 쓴다.
  // 선택 이동·undo·지우기처럼 화면 전체를 다루는 작업은 setPixel을 직접 쓴다.
  function writePixel(x, y, value) {
    x = Math.floor(x);
    y = Math.floor(y);
    setPixel(x, y, value);
    if (state.symmetry) setPixel(W - 1 - x, y, value);
  }

  function clearRegionFb(x, y, w, h) {
    const left = Math.max(0, x);
    const top = Math.max(0, y);
    const right = Math.min(W, x + w);
    const bottom = Math.min(H, y + h);
    for (let yy = top; yy < bottom; yy++) {
      fb.fill(0, yy * W + left, yy * W + right);
    }
  }

  function extractRegion(r) {
    const out = new Uint8Array(r.w * r.h);
    for (let yy = 0; yy < r.h; yy++) {
      for (let xx = 0; xx < r.w; xx++) {
        out[yy * r.w + xx] = fb[(r.y + yy) * W + (r.x + xx)] || 0;
      }
    }
    return out;
  }

  function blitRegion(pixels, w, h, dx, dy) {
    for (let yy = 0; yy < h; yy++) {
      for (let xx = 0; xx < w; xx++) {
        const v = pixels[yy * w + xx];
        if (v) setPixel(dx + xx, dy + yy, v);
      }
    }
  }

  /* ------------------------------------------------------------
   * 그리기 알고리즘 (모두 프레임버퍼에 직접 쓴다)
   * ---------------------------------------------------------- */
  function bresenham(x0, y0, x1, y1, plot) {
    let x = Math.round(x0);
    let y = Math.round(y0);
    const ex = Math.round(x1);
    const ey = Math.round(y1);
    const dx = Math.abs(ex - x);
    const sx = x < ex ? 1 : -1;
    const dy = -Math.abs(ey - y);
    const sy = y < ey ? 1 : -1;
    let err = dx + dy;

    for (;;) {
      plot(x, y);
      if (x === ex && y === ey) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y += sy;
      }
    }
  }

  function stampEraser(x, y) {
    const half = ERASER_SIZE / 2;
    for (let yy = 0; yy < ERASER_SIZE; yy++) {
      for (let xx = 0; xx < ERASER_SIZE; xx++) {
        writePixel(x - half + xx, y - half + yy, 0);
      }
    }
  }

  function strokeRectFb(x0, y0, x1, y1, plot) {
    const left = Math.min(x0, x1);
    const right = Math.max(x0, x1);
    const top = Math.min(y0, y1);
    const bottom = Math.max(y0, y1);
    for (let x = left; x <= right; x++) {
      plot(x, top);
      plot(x, bottom);
    }
    for (let y = top; y <= bottom; y++) {
      plot(left, y);
      plot(right, y);
    }
  }

  function fillRectFb(x0, y0, x1, y1, bits, color) {
    const left = Math.min(x0, x1);
    const right = Math.max(x0, x1);
    const top = Math.min(y0, y1);
    const bottom = Math.max(y0, y1);
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        writePixel(x, y, patternColor(bits, x, y, color));
      }
    }
  }

  function fillEllipseFb(cx, cy, rx, ry, color) {
    cx = Math.round(cx);
    cy = Math.round(cy);
    rx = Math.round(rx);
    ry = Math.round(ry);
    if (rx <= 0 || ry <= 0) return;

    for (let dy = -ry; dy <= ry; dy++) {
      const ratio = dy / ry;
      const span = Math.floor(rx * Math.sqrt(Math.max(0, 1 - ratio * ratio)));
      for (let dx = -span; dx <= span; dx++) {
        writePixel(cx + dx, cy + dy, color);
      }
    }
  }

  // 타원은 충분히 촘촘히 샘플링한 뒤 Bresenham으로 이어 1px 테두리를 만든다.
  function strokeEllipseFb(x0, y0, x1, y1, plot) {
    const left = Math.min(x0, x1);
    const right = Math.max(x0, x1);
    const top = Math.min(y0, y1);
    const bottom = Math.max(y0, y1);

    if (left === right && top === bottom) {
      plot(left, top);
      return;
    }
    if (left === right) {
      for (let y = top; y <= bottom; y++) plot(left, y);
      return;
    }
    if (top === bottom) {
      for (let x = left; x <= right; x++) plot(x, top);
      return;
    }

    const cx = (left + right) / 2;
    const cy = (top + bottom) / 2;
    const rx = (right - left) / 2;
    const ry = (bottom - top) / 2;
    const steps = Math.max(48, Math.ceil(2 * Math.PI * Math.max(rx, ry)));
    let prevX = null;
    let prevY = null;

    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const x = Math.round(cx + rx * Math.cos(a));
      const y = Math.round(cy + ry * Math.sin(a));
      if (prevX === null) plot(x, y);
      else bresenham(prevX, prevY, x, y, plot);
      prevX = x;
      prevY = y;
    }
  }

  function floodFill(sx, sy, bits, color) {
    if (sx < 0 || sx >= W || sy < 0 || sy >= H) return;
    const start = sy * W + sx;
    const target = fb[start];
    const visited = new Uint8Array(W * H);
    const stack = [start];
    const region = [];

    // 1) 채울 영역을 먼저 모은다. 쓰기는 나중에 하므로 대칭 쓰기가 탐색을 방해하지 않는다.
    while (stack.length) {
      const i = stack.pop();
      if (visited[i]) continue;
      visited[i] = 1;
      if (fb[i] !== target) continue;

      region.push(i);
      const x = i % W;
      const y = (i / W) | 0;

      if (x > 0) stack.push(i - 1);
      if (x < W - 1) stack.push(i + 1);
      if (y > 0) stack.push(i - W);
      if (y < H - 1) stack.push(i + W);
    }

    // 2) 모은 영역을 패턴 색으로 칠한다. writePixel이 대칭까지 처리한다.
    for (const i of region) {
      const x = i % W;
      const y = (i / W) | 0;
      writePixel(x, y, patternColor(bits, x, y, color));
    }
  }

  function snapLine(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (dx === 0 && dy === 0) return { x: b.x, y: b.y };
    const step = Math.PI / 4;
    const angle = Math.round(Math.atan2(dy, dx) / step) * step;
    const len = Math.hypot(dx, dy);
    return {
      x: a.x + Math.round(Math.cos(angle) * len),
      y: a.y + Math.round(Math.sin(angle) * len),
    };
  }

  function constrainSquare(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const s = Math.max(Math.abs(dx), Math.abs(dy));
    return {
      x: a.x + (dx < 0 ? -s : s),
      y: a.y + (dy < 0 ? -s : s),
    };
  }

  function drawShape(kind, start, end, shift, bits, color) {
    const e = shift
      ? kind === 'line'
        ? snapLine(start, end)
        : constrainSquare(start, end)
      : end;
    const plot = (x, y) => writePixel(x, y, color);

    switch (kind) {
      case 'line':
        bresenham(start.x, start.y, e.x, e.y, plot);
        break;
      case 'rect':
        strokeRectFb(start.x, start.y, e.x, e.y, plot);
        break;
      case 'ellipse':
        strokeEllipseFb(start.x, start.y, e.x, e.y, plot);
        break;
      case 'fillrect':
        fillRectFb(start.x, start.y, e.x, e.y, bits, color);
        break;
    }
  }

  /* ------------------------------------------------------------
   * 렌더링
   * ---------------------------------------------------------- */
  let rafId = 0;

  function render() {
    const data = imageData.data;
    for (let i = 0, o = 0; i < fb.length; i++, o += 4) {
      const c = COLOR_RGB[fb[i]] || COLOR_RGB[0];
      data[o] = c[0];
      data[o + 1] = c[1];
      data[o + 2] = c[2];
      data[o + 3] = 255;
    }
    ctx.putImageData(imageData, 0, 0);

    if (state.symmetry) drawSymmetryGuide();
    if (state.selection) drawAnts(state.selection);
  }

  function drawSymmetryGuide() {
    const x = W / 2 - 0.5;
    ctx.save();
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 5]);

    ctx.lineDashOffset = 0;
    ctx.strokeStyle = '#000';
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();

    ctx.lineDashOffset = 4;
    ctx.strokeStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();

    ctx.restore();
  }

  function requestRender() {
    if (rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      render();
    });
  }

  function drawAnts(sel) {
    const x = sel.x + 0.5;
    const y = sel.y + 0.5;
    const w = Math.max(1, sel.w - 1);
    const h = Math.max(1, sel.h - 1);

    ctx.save();
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);

    ctx.lineDashOffset = -state.antsOffset;
    ctx.strokeStyle = '#000';
    ctx.strokeRect(x, y, w, h);

    ctx.lineDashOffset = -state.antsOffset + 3;
    ctx.strokeStyle = '#fff';
    ctx.strokeRect(x, y, w, h);

    ctx.restore();
  }

  /* ------------------------------------------------------------
   * 상태 표시 / 커서 / 확대
   * ---------------------------------------------------------- */
  function updateStatus() {
    statusTool.textContent = TOOL_NAMES[state.tool] || state.tool;
    const c = COLOR_BY_VALUE.get(state.color);
    statusColor.textContent = c ? c.name : '—';
    const p = PATTERN_MAP.get(state.patternId);
    statusPattern.textContent = p ? p.name : '—';
    statusSymmetry.textContent = state.symmetry ? '켜짐' : '꺼짐';
    statusZoom.textContent =
      state.zoom === 'fit'
        ? `화면 맞춤 (${Math.round(state.activeScale * 100)}%)`
        : `${Math.round(state.activeScale * 100)}%`;
  }

  function updateCoords(p) {
    statusCoords.textContent = p && inside(p) ? `(${p.x}, ${p.y})` : '—';
  }

  function applyCursor() {
    canvas.style.cursor = TOOL_CURSORS[state.tool] || 'default';
  }

  function computeScale() {
    if (state.zoom !== 'fit') return state.zoom;
    const availW = viewport.clientWidth - 40;
    const availH = viewport.clientHeight - 40;
    return Math.max(1, Math.floor(Math.min(availW / W, availH / H)));
  }

  function applyZoom() {
    const scale = computeScale();
    state.activeScale = scale;
    canvas.style.width = `${W * scale}px`;
    canvas.style.height = `${H * scale}px`;
    updateStatus();
  }

  function setZoom(z) {
    state.zoom = z;
    applyZoom();
  }

  /* ------------------------------------------------------------
   * 실행 취소
   * ---------------------------------------------------------- */
  function refreshMenuState() {
    setActionDisabled('undo', state.undo.length === 0);
    setActionDisabled('redo', state.redo.length === 0);
    setActionDisabled('deleteSelection', !state.selection);
  }

  function setActionDisabled(action, disabled) {
    const el = document.querySelector(`.dropdown [data-action="${action}"]`);
    if (el) el.disabled = disabled;
  }

  function commitMutation(base) {
    if (buffersEqual(base, fb)) return false;
    state.undo.push(base);
    if (state.undo.length > UNDO_LIMIT) state.undo.shift();
    state.redo.length = 0;
    refreshMenuState();
    return true;
  }

  function undo() {
    if (state.drag || state.undo.length === 0) return;
    state.redo.push(fb.slice());
    fb.set(state.undo.pop());
    state.selection = null;
    requestRender();
    refreshMenuState();
  }

  function redo() {
    if (state.drag || state.redo.length === 0) return;
    state.undo.push(fb.slice());
    fb.set(state.redo.pop());
    state.selection = null;
    requestRender();
    refreshMenuState();
  }

  /* ------------------------------------------------------------
   * 도구
   * ---------------------------------------------------------- */
  function setTool(id) {
    if (state.drag || !TOOL_NAMES[id]) return;
    state.tool = id;
    document.querySelectorAll('.tool[data-tool]').forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.dataset.tool === id ? 'true' : 'false');
    });
    applyCursor();
    updateStatus();
  }

  function selectPattern(id) {
    if (!PATTERN_MAP.has(id)) return;
    state.patternId = id;
    patternsEl.querySelectorAll('.pattern-swatch').forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.dataset.pattern === id ? 'true' : 'false');
    });
    updateStatus();
  }

  function setColor(id) {
    const c = COLOR_MAP.get(id);
    if (!c) return;
    state.color = c.value;
    colorsEl.querySelectorAll('.color-swatch').forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.dataset.color === id ? 'true' : 'false');
    });
    redrawPatternSwatches();
    updateStatus();
  }

  function toggleSymmetry() {
    if (state.drag) return;
    state.symmetry = !state.symmetry;
    symmetryBtn.setAttribute('aria-pressed', state.symmetry ? 'true' : 'false');
    updateStatus();
    requestRender();
  }

  function deleteSelection() {
    if (!state.selection) return;
    const base = fb.slice();
    const sel = state.selection;
    clearRegionFb(sel.x, sel.y, sel.w, sel.h);
    commitMutation(base);
    requestRender();
    refreshMenuState();
  }

  function newCanvas() {
    if (!window.confirm('새로 그리기: 현재 그림을 지웁니다. 계속할까요?')) return;
    clearAll();
  }

  function clearAll() {
    if (state.drag) return;
    const base = fb.slice();
    fb.fill(0);
    state.selection = null;
    commitMutation(base);
    requestRender();
    refreshMenuState();
  }

  function exportPng() {
    const tmp = document.createElement('canvas');
    tmp.width = W;
    tmp.height = H;
    const tctx = tmp.getContext('2d');
    const img = tctx.createImageData(W, H);

    for (let i = 0, o = 0; i < fb.length; i++, o += 4) {
      const c = COLOR_RGB[fb[i]] || COLOR_RGB[0];
      img.data[o] = c[0];
      img.data[o + 1] = c[1];
      img.data[o + 2] = c[2];
      img.data[o + 3] = 255;
    }
    tctx.putImageData(img, 0, 0);

    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const name = `picopaint-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(
      d.getDate()
    )}-${pad(d.getHours())}${pad(d.getMinutes())}.png`;

    tmp.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
  }

  /* ------------------------------------------------------------
   * 입력 → 좌표
   * ---------------------------------------------------------- */
  function pointFromEvent(e) {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return {
      x: Math.floor(((e.clientX - r.left) / r.width) * W),
      y: Math.floor(((e.clientY - r.top) / r.height) * H),
    };
  }

  /* ------------------------------------------------------------
   * 선택 도구
   * ---------------------------------------------------------- */
  function beginSelection(p, shift) {
    const sel = state.selection;

    if (sel && pointInRect(p, sel)) {
      state.drag = {
        mode: 'select-move',
        base: fb.slice(),
        pixels: extractRegion(sel),
        w: sel.w,
        h: sel.h,
        originX: sel.x,
        originY: sel.y,
        start: p,
        originalSelection: { ...sel },
        moved: false,
      };
    } else {
      state.drag = {
        mode: 'marquee',
        start: p,
        end: p,
        shift,
        moved: false,
        originalSelection: sel ? { ...sel } : null,
      };
      state.selection = rectFromPoints(p, p);
      requestRender();
    }
    refreshMenuState();
  }

  function updateSelectionMove(d, p) {
    const dx = p.x - d.start.x;
    const dy = p.y - d.start.y;
    const nx = clamp(d.originX + dx, 0, W - d.w);
    const ny = clamp(d.originY + dy, 0, H - d.h);

    fb.set(d.base);
    clearRegionFb(d.originX, d.originY, d.w, d.h);
    blitRegion(d.pixels, d.w, d.h, nx, ny);
    state.selection = { x: nx, y: ny, w: d.w, h: d.h };
    if (nx !== d.originX || ny !== d.originY) d.moved = true;
  }

  function updateMarquee(d, p, shift) {
    d.shift = shift;
    if (p.x !== d.start.x || p.y !== d.start.y) d.moved = true;
    const end = shift ? constrainSquare(d.start, p) : p;
    d.end = end;
    state.selection = rectFromPoints(d.start, end);
  }

  /* ------------------------------------------------------------
   * 포인터 이벤트
   * ---------------------------------------------------------- */
  function onPointerDown(e) {
    if (e.button !== 0 || state.drag) return;

    const raw = pointFromEvent(e);
    if (!inside(raw)) return;

    const p = clampPoint(raw);
    e.preventDefault();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (_) {
      /* 포인터 캡처를 지원하지 않아도 계속 진행 */
    }

    if (state.tool !== 'select' && state.selection) {
      state.selection = null;
      refreshMenuState();
    }

    switch (state.tool) {
      case 'hand':
        state.drag = {
          mode: 'pan',
          startClientX: e.clientX,
          startClientY: e.clientY,
          startScrollLeft: viewport.scrollLeft,
          startScrollTop: viewport.scrollTop,
        };
        canvas.style.cursor = 'grabbing';
        break;

      case 'pen':
        state.drag = { mode: 'pen', base: fb.slice(), last: p, color: state.color };
        writePixel(p.x, p.y, state.color);
        requestRender();
        break;

      case 'eraser':
        state.drag = { mode: 'eraser', base: fb.slice(), last: p };
        stampEraser(p.x, p.y);
        requestRender();
        break;

      case 'paint':
        state.drag = { mode: 'paint', base: fb.slice() };
        floodFill(p.x, p.y, currentPatternBits(), state.color);
        requestRender();
        break;

      case 'line':
      case 'rect':
      case 'ellipse':
      case 'fillrect':
        state.drag = {
          mode: 'shape',
          kind: state.tool,
          base: fb.slice(),
          start: p,
          end: p,
          shift: e.shiftKey,
          bits: currentPatternBits(),
          color: state.color,
          moved: false,
        };
        break;

      case 'select':
        beginSelection(p, e.shiftKey);
        break;
    }
  }

  function onPointerMove(e) {
    const raw = pointFromEvent(e);
    updateCoords(raw);

    if (state.tool === 'select' && !state.drag) {
      const over =
        state.selection &&
        inside(raw) &&
        pointInRect(raw, state.selection);
      canvas.style.cursor = over ? 'move' : 'default';
    }

    const d = state.drag;
    if (!d) return;

    if (d.mode === 'pan') {
      viewport.scrollLeft = d.startScrollLeft - (e.clientX - d.startClientX);
      viewport.scrollTop = d.startScrollTop - (e.clientY - d.startClientY);
      return;
    }

    const p = raw ? clampPoint(raw) : d.last || d.end;
    if (!p) return;

    switch (d.mode) {
      case 'pen':
        if (p.x !== d.last.x || p.y !== d.last.y) {
          bresenham(d.last.x, d.last.y, p.x, p.y, (x, y) => writePixel(x, y, d.color));
          d.last = p;
          requestRender();
        }
        break;

      case 'eraser':
        if (p.x !== d.last.x || p.y !== d.last.y) {
          bresenham(d.last.x, d.last.y, p.x, p.y, (x, y) => stampEraser(x, y));
          d.last = p;
          requestRender();
        }
        break;

      case 'shape':
        if (p.x !== d.end.x || p.y !== d.end.y) d.moved = true;
        d.end = p;
        d.shift = e.shiftKey;
        fb.set(d.base);
        drawShape(d.kind, d.start, d.end, d.shift, d.bits, d.color);
        requestRender();
        break;

      case 'marquee':
        updateMarquee(d, p, e.shiftKey);
        requestRender();
        break;

      case 'select-move':
        updateSelectionMove(d, p);
        requestRender();
        break;
    }
  }

  function onPointerUp(e) {
    const d = state.drag;
    if (!d) return;

    const raw = pointFromEvent(e);
    const p = raw ? clampPoint(raw) : null;

    switch (d.mode) {
      case 'pan':
        break;

      case 'pen':
        if (p) {
          bresenham(d.last.x, d.last.y, p.x, p.y, (x, y) => writePixel(x, y, d.color));
        }
        commitMutation(d.base);
        break;

      case 'eraser':
        if (p) {
          bresenham(d.last.x, d.last.y, p.x, p.y, (x, y) => stampEraser(x, y));
        }
        commitMutation(d.base);
        break;

      case 'paint':
        commitMutation(d.base);
        break;

      case 'shape':
        if (d.moved && p) {
          d.end = p;
          d.shift = e.shiftKey;
          fb.set(d.base);
          drawShape(d.kind, d.start, d.end, d.shift, d.bits, d.color);
        }
        if (!d.moved) fb.set(d.base);
        commitMutation(d.base);
        break;

      case 'marquee':
        if (p && (p.x !== d.end.x || p.y !== d.end.y)) {
          updateMarquee(d, p, e.shiftKey);
        }
        if (d.moved) {
          state.selection = rectFromPoints(d.start, d.end);
        } else {
          state.selection = null;
        }
        break;

      case 'select-move':
        if (p) updateSelectionMove(d, p);
        commitMutation(d.base);
        break;
    }

    state.drag = null;
    applyCursor();
    requestRender();
    refreshMenuState();

    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch (_) {
      /* 이미 해제됨 */
    }
  }

  function onPointerCancel() {
    const d = state.drag;
    if (!d) return;

    if (d.base) fb.set(d.base);
    if (d.mode === 'marquee' || d.mode === 'select-move') {
      state.selection = d.originalSelection || null;
    }

    state.drag = null;
    applyCursor();
    requestRender();
    refreshMenuState();
  }

  function cancelDrag() {
    onPointerCancel();
  }

  /* ------------------------------------------------------------
   * 키보드
   * ---------------------------------------------------------- */
  let spaceTool = null;

  function isTypingTarget(el) {
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
  }

  function hasOpenMenu() {
    return !!document.querySelector('.menu.open');
  }

  function handleEscape() {
    if (state.drag) {
      cancelDrag();
      return;
    }
    if (state.selection) {
      state.selection = null;
      requestRender();
      refreshMenuState();
    }
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (hasOpenMenu()) {
        closeMenus();
        return;
      }
      handleEscape();
      return;
    }

    const mod = e.metaKey || e.ctrlKey;
    if (mod) {
      if (e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
      return;
    }

    if (isTypingTarget(e.target)) return;

    if (e.key === ' ') {
      if (e.repeat || spaceTool || state.drag) return;
      if (e.target && e.target.closest && e.target.closest('button')) return;
      spaceTool = state.tool;
      setTool('hand');
      e.preventDefault();
      return;
    }

    const map = {
      m: 'select',
      h: 'hand',
      g: 'paint',
      p: 'pen',
      e: 'eraser',
      l: 'line',
      r: 'rect',
      o: 'ellipse',
      f: 'fillrect',
    };
    const tool = map[e.key.toLowerCase()];
    if (tool) {
      e.preventDefault();
      setTool(tool);
      return;
    }

    if (e.key.toLowerCase() === 's') {
      e.preventDefault();
      toggleSymmetry();
      return;
    }

    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (e.shiftKey) {
        e.preventDefault();
        clearAll();
        return;
      }
      if (state.selection) {
        e.preventDefault();
        deleteSelection();
      }
      return;
    }

    if (e.key === '1') {
      setZoom(1);
    } else if (e.key === '2') {
      setZoom(2);
    }
  });

  document.addEventListener('keyup', (e) => {
    if (e.key === ' ' && spaceTool) {
      const restore = spaceTool;
      spaceTool = null;
      setTool(restore);
      e.preventDefault();
    }
  });

  /* ------------------------------------------------------------
   * 메뉴
   * ---------------------------------------------------------- */
  const menus = Array.from(document.querySelectorAll('.menu'));

  function closeMenus() {
    menus.forEach((menu) => {
      menu.classList.remove('open');
      const btn = menu.querySelector('.menu-button');
      const dd = menu.querySelector('.dropdown');
      btn.setAttribute('aria-expanded', 'false');
      dd.hidden = true;
    });
  }

  function openMenu(menu) {
    closeMenus();
    menu.classList.add('open');
    const btn = menu.querySelector('.menu-button');
    const dd = menu.querySelector('.dropdown');
    btn.setAttribute('aria-expanded', 'true');
    dd.hidden = false;
    const first = dd.querySelector('button:not(:disabled)');
    if (first) first.focus();
  }

  menus.forEach((menu) => {
    const btn = menu.querySelector('.menu-button');
    const dd = menu.querySelector('.dropdown');

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (menu.classList.contains('open')) {
        closeMenus();
        btn.focus();
      } else {
        refreshMenuState();
        openMenu(menu);
      }
    });

    dd.addEventListener('click', (e) => {
      const item = e.target.closest('button[data-action]');
      if (!item || item.disabled) return;
      e.stopPropagation();
      closeMenus();
      doAction(item.dataset.action);
    });
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.menu')) closeMenus();
  });

  function doAction(action) {
    switch (action) {
      case 'new':
        newCanvas();
        break;
      case 'export':
        exportPng();
        break;
      case 'undo':
        undo();
        break;
      case 'redo':
        redo();
        break;
      case 'deleteSelection':
        deleteSelection();
        break;
      case 'clearAll':
        clearAll();
        break;
      case 'zoom1':
        setZoom(1);
        break;
      case 'zoom2':
        setZoom(2);
        break;
      case 'zoomFit':
        setZoom('fit');
        break;
    }
  }

  /* ------------------------------------------------------------
   * 색 / 패턴 팔레트
   * ---------------------------------------------------------- */
  function currentRgb() {
    const c = COLOR_BY_VALUE.get(state.color);
    return c ? c.rgb : [0, 0, 0];
  }

  function drawPatternSwatch(swatch, p) {
    const ink = currentRgb();
    const sctx = swatch.getContext('2d');
    const img = sctx.createImageData(8, 8);
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const o = (y * 8 + x) * 4;
        const c = p.bits[y][x] === '#' ? ink : [255, 255, 255];
        img.data[o] = c[0];
        img.data[o + 1] = c[1];
        img.data[o + 2] = c[2];
        img.data[o + 3] = 255;
      }
    }
    sctx.putImageData(img, 0, 0);
  }

  function redrawPatternSwatches() {
    patternsEl.querySelectorAll('.pattern-swatch').forEach((btn) => {
      const p = PATTERN_MAP.get(btn.dataset.pattern);
      const swatch = btn.querySelector('canvas');
      if (p && swatch) drawPatternSwatch(swatch, p);
    });
  }

  function buildColorPalette() {
    const frag = document.createDocumentFragment();

    COLORS.forEach((c) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'color-swatch';
      btn.dataset.color = c.id;
      btn.title = c.name;
      btn.setAttribute('aria-label', `${c.name} 색`);
      btn.setAttribute('aria-pressed', 'false');
      btn.style.setProperty('--chip', `rgb(${c.rgb[0]}, ${c.rgb[1]}, ${c.rgb[2]})`);
      btn.addEventListener('click', () => setColor(c.id));
      frag.appendChild(btn);
    });

    colorsEl.appendChild(frag);
  }

  function buildPatternPalette() {
    const frag = document.createDocumentFragment();

    PATTERNS.forEach((p) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pattern-swatch';
      btn.dataset.pattern = p.id;
      btn.title = p.name;
      btn.setAttribute('aria-label', `${p.name} 패턴`);
      btn.setAttribute('aria-pressed', 'false');

      const swatch = document.createElement('canvas');
      swatch.width = 8;
      swatch.height = 8;
      swatch.className = 'pattern-canvas';
      drawPatternSwatch(swatch, p);
      btn.appendChild(swatch);

      btn.addEventListener('click', () => selectPattern(p.id));
      frag.appendChild(btn);
    });

    patternsEl.appendChild(frag);
  }

  /* ------------------------------------------------------------
   * 초기화
   * ---------------------------------------------------------- */
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerCancel);
  canvas.addEventListener('pointerleave', () => updateCoords(null));
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  document.querySelectorAll('.tool[data-tool]').forEach((btn) => {
    btn.addEventListener('click', () => setTool(btn.dataset.tool));
  });

  if (symmetryBtn) {
    symmetryBtn.addEventListener('click', toggleSymmetry);
  }

  if (clearAllBtn) {
    clearAllBtn.addEventListener('click', clearAll);
  }

  // 선택 점선 애니메이션
  setInterval(() => {
    if (!state.selection) return;
    state.antsOffset = (state.antsOffset + 1) % 8;
    requestRender();
  }, ANTS_INTERVAL);

  if (window.ResizeObserver) {
    new ResizeObserver(() => {
      if (state.zoom === 'fit') applyZoom();
    }).observe(viewport);
  } else {
    window.addEventListener('resize', () => {
      if (state.zoom === 'fit') applyZoom();
    });
  }

  buildColorPalette();
  buildPatternPalette();
  selectPattern('black');
  setColor('black');
  setTool('pen');
  render();
  applyZoom();
  refreshMenuState();
  updateStatus();
  updateCoords(null);
  requestAnimationFrame(applyZoom);
})();
