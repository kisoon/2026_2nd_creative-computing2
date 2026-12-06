/* =========================================================
   MonoPaint — 이중 캔버스 · 패턴 · 채우기 · 사각형 · 올가미
   ========================================================= */

(() => {
  'use strict';

  /* ---------- 상수 ---------- */

  const PALETTE = [
    { name: 'Black',  hex: '#000000', density: 1.00 },
    { name: 'White',  hex: '#FFFFFF', density: 0.00 },
    { name: 'Red',    hex: '#E03A2F', density: 0.78 },
    { name: 'Orange', hex: '#F08A24', density: 0.62 },
    { name: 'Yellow', hex: '#F5C518', density: 0.40 },
    { name: 'Green',  hex: '#3A9E4B', density: 0.58 },
    { name: 'Blue',   hex: '#2E6BD6', density: 0.68 },
    { name: 'Purple', hex: '#7A4BB5', density: 0.72 },
  ];

  const BAYER4 = [
    [ 0,  8,  2, 10],
    [12,  4, 14,  6],
    [ 3, 11,  1,  9],
    [15,  7, 13,  5],
  ];

  const PEN_SIZE = 4;
  const ERASER_SIZE = 28;
  const FILL_TOLERANCE = 48;

  /* ---------- 요소 ---------- */

  const monoCanvas = document.getElementById('board-mono');
  const colorCanvas = document.getElementById('board-color');
  const uiCanvas = document.getElementById('board-ui');

  const monoCtx = monoCanvas.getContext('2d');
  const colorCtx = colorCanvas.getContext('2d');
  const uiCtx = uiCanvas.getContext('2d');

  const W = 960;
  const H = 640;
  const CX = W / 2;
  const CY = H / 2;
  const IDENTITY = [{ r: 0, m: false }];

  const paletteEl = document.getElementById('palette');
  const toolButtons = Array.from(document.querySelectorAll('.tool'));
  const switchEl = document.getElementById('viewer');
  const switchState = switchEl.querySelector('.switch-state');
  const clearBtn = document.getElementById('clear');

  const modal = document.getElementById('clear-modal');
  const confirmYes = document.getElementById('confirm-clear');
  const confirmNo = document.getElementById('confirm-cancel');

  const kaleidoBtn = document.getElementById('kaleido');
  const mirrorBtn = document.getElementById('mirror');

  /* ---------- 상태 ---------- */

  const state = {
    tool: 'pen',          // 'pen' | 'eraser' | 'fill' | 'rect' | 'lasso'
    colorIndex: 0,        // 0~7
    colorViewerOn: false, // 기본 OFF = 흑백
    kaleido: false,       // 만화경 모드
    mirror: false,        // 만화경 + 거울 반사
  };

  let stroke = null;    // { eraser, colorIndex, size, last }
  let rect = null;      // { x0, y0, x1, y1 }
  let lassoPath = null; // { points: [{x,y}] }
  let selection = null; // { points, bounds, moving, start, dx, dy }
  let clearReturnFocus = null;

  /* ---------- 흑백 디더 패턴 ---------- */

  function makePatternCanvas(density) {
    const pc = document.createElement('canvas');
    pc.width = 4;
    pc.height = 4;
    const p = pc.getContext('2d');
    const img = p.createImageData(4, 4);

    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        const on = density > (BAYER4[y][x] + 0.5) / 16;
        const i = (y * 4 + x) * 4;
        img.data[i] = 0;
        img.data[i + 1] = 0;
        img.data[i + 2] = 0;
        img.data[i + 3] = on ? 255 : 0;
      }
    }

    p.putImageData(img, 0, 0);
    return pc;
  }

  const patternCanvases = PALETTE.map((c) => makePatternCanvas(c.density));
  const monoPatterns = patternCanvases.map((pc) => monoCtx.createPattern(pc, 'repeat'));
  const patternURLs = patternCanvases.map((pc) => pc.toDataURL());

  /* ---------- 오프스크린 버퍼 ---------- */

  function makeBuffer() {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    return c;
  }

  const maskCanvas = makeBuffer();       // 채우기 영역 마스크
  const maskCtx = maskCanvas.getContext('2d');
  const tempCanvas = makeBuffer();       // 패턴 합성용
  const tempCtx = tempCanvas.getContext('2d');

  const selMaskCanvas = makeBuffer();    // 올가미 선택 영역 마스크
  const selMaskCtx = selMaskCanvas.getContext('2d');

  const liftColorCanvas = makeBuffer();  // 올가미로 들어낸 컬러 픽셀
  const liftColorCtx = liftColorCanvas.getContext('2d');
  const liftMonoCanvas = makeBuffer();   // 올가미로 들어낸 흑백 픽셀
  const liftMonoCtx = liftMonoCanvas.getContext('2d');

  /* ---------- 버퍼 ---------- */

  function clearBuffers() {
    for (const ctx of [colorCtx, monoCtx]) {
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    clearUI();
  }

  /* ---------- 팔레트 ---------- */

  const swatches = PALETTE.map((color, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'swatch';
    btn.dataset.index = String(i);
    btn.title = `${color.name} (${i + 1})`;
    btn.setAttribute('aria-label', color.name);
    btn.setAttribute('aria-pressed', String(i === state.colorIndex));
    btn.addEventListener('click', () => selectColor(i));
    paletteEl.appendChild(btn);
    return btn;
  });

  function selectColor(index) {
    state.colorIndex = index;
    swatches.forEach((el, i) => {
      el.setAttribute('aria-pressed', String(i === index));
    });
  }

  function syncPalette() {
    swatches.forEach((el, i) => {
      if (state.colorViewerOn) {
        el.style.backgroundColor = PALETTE[i].hex;
        el.style.backgroundImage = 'none';
      } else {
        el.style.backgroundColor = '#ffffff';
        el.style.backgroundImage = `url("${patternURLs[i]}")`;
      }
    });
  }

  /* ---------- 도구 ---------- */

  const CURSORS = {
    pen: 'crosshair',
    eraser: 'cell',
    fill: 'crosshair',
    rect: 'crosshair',
    lasso: 'crosshair',
  };

  function clearUI() {
    uiCtx.clearRect(0, 0, W, H);
  }

  function selectTool(tool) {
    if (tool !== 'lasso' && selection) deselectSelection();
    if (tool !== 'lasso' && lassoPath) {
      lassoPath = null;
      clearUI();
    }
    if (tool !== 'rect' && rect) {
      rect = null;
      clearUI();
    }

    state.tool = tool;
    toolButtons.forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.tool === tool));
    });
    uiCanvas.style.cursor = CURSORS[tool] || 'crosshair';
  }

  toolButtons.forEach((btn) => {
    btn.addEventListener('click', () => selectTool(btn.dataset.tool));
  });

  /* ---------- 만화경 모드 UI ---------- */

  function syncModes() {
    kaleidoBtn.setAttribute('aria-pressed', String(state.kaleido));
    mirrorBtn.disabled = !state.kaleido;
    mirrorBtn.setAttribute('aria-pressed', String(state.kaleido && state.mirror));
    if (rect) drawRectPreview();
  }

  kaleidoBtn.addEventListener('click', () => {
    state.kaleido = !state.kaleido;
    if (!state.kaleido) state.mirror = false;
    syncModes();
  });

  mirrorBtn.addEventListener('click', () => {
    if (!state.kaleido) return;
    state.mirror = !state.mirror;
    syncModes();
  });

  /* ---------- 그리기 ---------- */

  function drawSegment(ctx, style, a, b, size) {
    ctx.save();
    ctx.strokeStyle = style;
    ctx.lineWidth = size;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    if (Math.hypot(b.x - a.x, b.y - a.y) < 0.01) {
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(a.x + 0.01, a.y);
    } else {
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();
    ctx.restore();
  }

  /* ---------- 만화경 대칭 ---------- */

  // t = { r: 0~3 (90° 단위 회전), m: 세로 중심축 거울 반사 }
  function transformPoint(x, y, t) {
    const px = t.m ? 2 * CX - x : x;
    const dx = px - CX;
    const dy = y - CY;

    switch (t.r) {
      case 1: return { x: CX - dy, y: CY + dx };
      case 2: return { x: CX - dx, y: CY - dy };
      case 3: return { x: CX + dy, y: CY - dx };
      default: return { x: px, y };
    }
  }

  function symmetryList() {
    if (!state.kaleido) return IDENTITY;

    const list = [];
    for (let r = 0; r < 4; r++) {
      list.push({ r, m: false });
      if (state.mirror) list.push({ r, m: true });
    }
    return list;
  }

  // 현재 색을 컬러 버퍼에는 실색, 흑백 버퍼에는 패턴으로 동시에 그린다.
  // 만화경 모드에서는 같은 획을 대칭 변환한 복제본까지 함께 그린다.
  function paintStrokeSegment(a, b, s) {
    const colorStyle = s.eraser ? '#ffffff' : PALETTE[s.colorIndex].hex;
    const monoStyle = s.eraser ? '#ffffff' : monoPatterns[s.colorIndex];

    for (const t of symmetryList()) {
      const A = transformPoint(a.x, a.y, t);
      const B = transformPoint(b.x, b.y, t);
      drawSegment(colorCtx, colorStyle, A, B, s.size);
      drawSegment(monoCtx, monoStyle, A, B, s.size);
    }
  }

  function paintRect(x, y, w, h) {
    const idx = state.colorIndex;
    const corners = [
      { x, y },
      { x: x + w, y },
      { x: x + w, y: y + h },
      { x, y: y + h },
    ];
    const layers = [
      [colorCtx, PALETTE[idx].hex],
      [monoCtx, monoPatterns[idx]],
    ];

    for (const [ctx, style] of layers) {
      ctx.save();
      ctx.strokeStyle = style;
      ctx.lineWidth = 4;
      ctx.lineJoin = 'miter';

      for (const t of symmetryList()) {
        ctx.beginPath();
        corners.forEach((p, i) => {
          const q = transformPoint(p.x, p.y, t);
          if (i === 0) ctx.moveTo(q.x, q.y);
          else ctx.lineTo(q.x, q.y);
        });
        ctx.closePath();
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  /* ---------- 사각형 미리보기 ---------- */

  function drawRectPreview() {
    clearUI();
    if (!rect) return;

    const x = Math.min(rect.x0, rect.x1);
    const y = Math.min(rect.y0, rect.y1);
    const w = Math.abs(rect.x1 - rect.x0);
    const h = Math.abs(rect.y1 - rect.y0);
    if (w < 0.5 && h < 0.5) return;

    const corners = [
      { x, y },
      { x: x + w, y },
      { x: x + w, y: y + h },
      { x, y: y + h },
    ];

    uiCtx.save();
    uiCtx.strokeStyle = state.colorViewerOn
      ? PALETTE[state.colorIndex].hex
      : monoPatterns[state.colorIndex];
    uiCtx.lineWidth = 4;
    uiCtx.lineJoin = 'miter';

    for (const t of symmetryList()) {
      uiCtx.beginPath();
      corners.forEach((p, i) => {
        const q = transformPoint(p.x, p.y, t);
        if (i === 0) uiCtx.moveTo(q.x, q.y);
        else uiCtx.lineTo(q.x, q.y);
      });
      uiCtx.closePath();
      uiCtx.stroke();
    }

    uiCtx.restore();
  }

  function updateRect(e) {
    if (!rect) return;
    const p = pointerPos(e);
    let x1 = p.x;
    let y1 = p.y;

    if (e.shiftKey) {
      const dx = x1 - rect.x0;
      const dy = y1 - rect.y0;
      const size = Math.max(Math.abs(dx), Math.abs(dy));
      x1 = rect.x0 + (dx < 0 ? -size : size);
      y1 = rect.y0 + (dy < 0 ? -size : size);
    }

    rect.x1 = x1;
    rect.y1 = y1;
    drawRectPreview();
  }

  function commitRect(e) {
    updateRect(e);
    if (!rect) return;

    const x = Math.min(rect.x0, rect.x1);
    const y = Math.min(rect.y0, rect.y1);
    const w = Math.abs(rect.x1 - rect.x0);
    const h = Math.abs(rect.y1 - rect.y0);

    rect = null;
    clearUI();

    if (w < 0.5 && h < 0.5) return;
    paintRect(x, y, w, h);
  }

  /* ---------- 채우기 ---------- */

  // little-endian RGBA → 0xAABBGGRR
  function hexToU32(hex) {
    const n = parseInt(hex.slice(1), 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
  }

  function maxChannelDiff(a, b) {
    const dr = Math.abs((a & 255) - (b & 255));
    const dg = Math.abs(((a >>> 8) & 255) - ((b >>> 8) & 255));
    const db = Math.abs(((a >>> 16) & 255) - ((b >>> 16) & 255));
    return Math.max(dr, dg, db);
  }

  function fillAt(x, y) {
    if (x < 0 || y < 0 || x >= W || y >= H) return;

    const image = colorCtx.getImageData(0, 0, W, H);
    const data = new Uint32Array(image.data.buffer);
    const start = y * W + x;
    const target = data[start];
    const replacement = hexToU32(PALETTE[state.colorIndex].hex);

    if (maxChannelDiff(target, replacement) === 0) return;

    const total = W * H;
    const visited = new Uint8Array(total);
    const stack = new Int32Array(total);
    const maskImage = maskCtx.createImageData(W, H);
    const maskData = maskImage.data;

    let sp = 0;
    stack[sp++] = start;
    visited[start] = 1;

    let minX = x;
    let maxX = x;
    let minY = y;
    let maxY = y;

    while (sp > 0) {
      const i = stack[--sp];
      if (maxChannelDiff(data[i], target) > FILL_TOLERANCE) continue;

      data[i] = replacement;
      maskData[i * 4 + 3] = 255;

      const px = i % W;
      const py = (i / W) | 0;
      if (px < minX) minX = px;
      else if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      else if (py > maxY) maxY = py;

      if (px > 0 && !visited[i - 1]) { visited[i - 1] = 1; stack[sp++] = i - 1; }
      if (px < W - 1 && !visited[i + 1]) { visited[i + 1] = 1; stack[sp++] = i + 1; }
      if (py > 0 && !visited[i - W]) { visited[i - W] = 1; stack[sp++] = i - W; }
      if (py < H - 1 && !visited[i + W]) { visited[i + W] = 1; stack[sp++] = i + W; }
    }

    colorCtx.putImageData(image, 0, 0);

    // 흑백 레이어: 채운 영역 마스크에 패턴을 적용해 합성한다.
    maskCtx.putImageData(maskImage, 0, 0);

    tempCtx.clearRect(0, 0, W, H);
    tempCtx.fillStyle = monoPatterns[state.colorIndex];
    tempCtx.fillRect(minX, minY, maxX - minX + 1, maxY - minY + 1);
    tempCtx.globalCompositeOperation = 'destination-in';
    tempCtx.drawImage(maskCanvas, 0, 0);
    tempCtx.globalCompositeOperation = 'source-over';
    monoCtx.drawImage(tempCanvas, 0, 0);
  }

  /* ---------- 올가미 ---------- */

  function tracePath(ctx, points, close) {
    if (points.length === 0) return;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i].x, points[i].y);
    }
    if (close) ctx.closePath();
  }

  function translatePoints(points, dx, dy) {
    return points.map((p) => ({ x: p.x + dx, y: p.y + dy }));
  }

  function computeBounds(points) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of points) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  }

  // 점선 개미행렬: 흰 선 위에 검은 점선을 겹쳐 밝은 영역/어두운 영역 모두에서 보이게 한다.
  function drawAnts(points, close) {
    if (points.length < 2) return;
    uiCtx.save();
    uiCtx.setLineDash([5, 5]);
    uiCtx.lineWidth = 3;
    uiCtx.strokeStyle = '#ffffff';
    tracePath(uiCtx, points, close);
    uiCtx.stroke();
    uiCtx.lineDashOffset = 5;
    uiCtx.lineWidth = 1;
    uiCtx.strokeStyle = '#000000';
    tracePath(uiCtx, points, close);
    uiCtx.stroke();
    uiCtx.restore();
  }

  function drawSelectionUI() {
    clearUI();
    if (!selection) return;

    if (selection.moving) {
      const src = state.colorViewerOn ? liftColorCanvas : liftMonoCanvas;
      uiCtx.drawImage(src, selection.dx, selection.dy);
      drawAnts(translatePoints(selection.points, selection.dx, selection.dy), true);
    } else {
      drawAnts(selection.points, true);
    }
  }

  function makeSelection(points) {
    if (points.length < 3) return;

    selMaskCtx.clearRect(0, 0, W, H);
    selMaskCtx.save();
    tracePath(selMaskCtx, points, true);
    selMaskCtx.fillStyle = '#ffffff';
    selMaskCtx.fill();
    selMaskCtx.restore();

    selection = {
      points,
      bounds: computeBounds(points),
      moving: false,
      start: null,
      dx: 0,
      dy: 0,
    };
    drawSelectionUI();
  }

  function pointInSelection(p) {
    if (!selection) return false;
    const b = selection.bounds;
    if (p.x < b.x || p.y < b.y || p.x > b.x + b.w || p.y > b.y + b.h) return false;

    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    if (x < 0 || y < 0 || x >= W || y >= H) return false;
    return selMaskCtx.getImageData(x, y, 1, 1).data[3] > 0;
  }

  function liftSelection() {
    for (const [srcCanvas, ctx] of [
      [colorCanvas, liftColorCtx],
      [monoCanvas, liftMonoCtx],
    ]) {
      ctx.clearRect(0, 0, W, H);
      ctx.save();
      tracePath(ctx, selection.points, true);
      ctx.clip();
      ctx.drawImage(srcCanvas, 0, 0);
      ctx.restore();
    }

    // 원본 자리를 흰색으로 비운다.
    for (const ctx of [colorCtx, monoCtx]) {
      ctx.save();
      tracePath(ctx, selection.points, true);
      ctx.clip();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  }

  function beginMove(p) {
    selection.moving = true;
    selection.start = p;
    selection.dx = 0;
    selection.dy = 0;
    liftSelection();
    drawSelectionUI();
  }

  function commitMove() {
    if (!selection || !selection.moving) return;

    const dx = selection.dx;
    const dy = selection.dy;
    const pts = translatePoints(selection.points, dx, dy);

    for (const [lift, ctx] of [
      [liftColorCanvas, colorCtx],
      [liftMonoCanvas, monoCtx],
    ]) {
      ctx.save();
      tracePath(ctx, pts, true);
      ctx.clip();
      ctx.drawImage(lift, dx, dy);
      ctx.restore();
    }

    selMaskCtx.clearRect(0, 0, W, H);
    selMaskCtx.save();
    tracePath(selMaskCtx, pts, true);
    selMaskCtx.fillStyle = '#ffffff';
    selMaskCtx.fill();
    selMaskCtx.restore();

    selection.points = pts;
    selection.bounds = computeBounds(pts);
    selection.moving = false;
    selection.start = null;
    selection.dx = 0;
    selection.dy = 0;

    drawSelectionUI();
  }

  function deleteSelection() {
    if (!selection || selection.moving) return;

    for (const ctx of [colorCtx, monoCtx]) {
      ctx.save();
      tracePath(ctx, selection.points, true);
      ctx.clip();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    drawSelectionUI();
  }

  function deselectSelection() {
    if (selection && selection.moving) commitMove();
    selection = null;
    clearUI();
  }

  function finishLasso() {
    if (!lassoPath) return;
    const points = lassoPath.points;
    lassoPath = null;

    if (points.length >= 3) makeSelection(points);
    else {
      selection = null;
      clearUI();
    }
  }

  /* ---------- 포인터 ---------- */

  function pointerPos(e) {
    const box = uiCanvas.getBoundingClientRect();
    return {
      x: (e.clientX - box.left) * (W / box.width),
      y: (e.clientY - box.top) * (H / box.height),
    };
  }

  function releaseCapture(e) {
    if (e && uiCanvas.hasPointerCapture(e.pointerId)) {
      uiCanvas.releasePointerCapture(e.pointerId);
    }
  }

  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();

    const p = pointerPos(e);

    if (state.tool === 'lasso') {
      uiCanvas.setPointerCapture(e.pointerId);

      if (selection && !selection.moving && pointInSelection(p)) {
        beginMove(p);
        return;
      }

      if (selection) deselectSelection();

      lassoPath = { points: [p] };
      clearUI();
      return;
    }

    if (state.tool === 'fill') {
      fillAt(Math.floor(p.x), Math.floor(p.y));
      return;
    }

    uiCanvas.setPointerCapture(e.pointerId);

    if (state.tool === 'rect') {
      rect = { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
      updateRect(e);
      return;
    }

    stroke = {
      eraser: state.tool === 'eraser',
      colorIndex: state.colorIndex,
      size: state.tool === 'eraser' ? ERASER_SIZE : PEN_SIZE,
      last: p,
    };
    paintStrokeSegment(p, p, stroke);
  }

  function onPointerMove(e) {
    if (lassoPath) {
      const p = pointerPos(e);
      const pts = lassoPath.points;
      const last = pts[pts.length - 1];
      if (Math.hypot(p.x - last.x, p.y - last.y) >= 1.5) {
        pts.push(p);
        clearUI();
        drawAnts(pts, false);
      }
      return;
    }

    if (selection && selection.moving) {
      const p = pointerPos(e);
      selection.dx = p.x - selection.start.x;
      selection.dy = p.y - selection.start.y;
      drawSelectionUI();
      return;
    }

    if (rect) {
      updateRect(e);
      return;
    }

    if (!stroke) return;

    const p = pointerPos(e);
    if (Math.hypot(p.x - stroke.last.x, p.y - stroke.last.y) < 1.25) return;

    paintStrokeSegment(stroke.last, p, stroke);
    stroke.last = p;
  }

  function onPointerUp(e) {
    if (lassoPath) {
      const p = pointerPos(e);
      const pts = lassoPath.points;
      const last = pts[pts.length - 1];
      if (Math.hypot(p.x - last.x, p.y - last.y) >= 0.5) pts.push(p);
      finishLasso();
      releaseCapture(e);
      return;
    }

    if (selection && selection.moving) {
      const p = pointerPos(e);
      selection.dx = p.x - selection.start.x;
      selection.dy = p.y - selection.start.y;
      commitMove();
      releaseCapture(e);
      return;
    }

    if (rect) {
      commitRect(e);
      releaseCapture(e);
      return;
    }

    if (stroke) {
      const p = pointerPos(e);
      if (Math.hypot(p.x - stroke.last.x, p.y - stroke.last.y) >= 0.5) {
        paintStrokeSegment(stroke.last, p, stroke);
      }
      stroke = null;
    }

    releaseCapture(e);
  }

  function onPointerCancel(e) {
    if (lassoPath) {
      lassoPath = null;
      clearUI();
    } else if (selection && selection.moving) {
      commitMove();
    } else if (rect) {
      rect = null;
      clearUI();
    }
    stroke = null;
    releaseCapture(e);
  }

  uiCanvas.addEventListener('pointerdown', onPointerDown);
  uiCanvas.addEventListener('pointermove', onPointerMove);
  uiCanvas.addEventListener('pointerup', onPointerUp);
  uiCanvas.addEventListener('pointercancel', onPointerCancel);
  uiCanvas.addEventListener('contextmenu', (e) => e.preventDefault());

  /* ---------- 화면 초기화 ---------- */

  function doClear() {
    stroke = null;
    rect = null;
    lassoPath = null;
    selection = null;
    clearBuffers();
    closeClearDialog();
  }

  function openClearDialog() {
    clearReturnFocus = document.activeElement;
    modal.hidden = false;
    confirmNo.focus();
  }

  function closeClearDialog() {
    modal.hidden = true;
    const target = clearReturnFocus;
    clearReturnFocus = null;
    if (target && typeof target.focus === 'function') target.focus();
  }

  clearBtn.addEventListener('click', openClearDialog);
  confirmNo.addEventListener('click', closeClearDialog);
  confirmYes.addEventListener('click', doClear);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeClearDialog();
  });

  /* ---------- 컬러 뷰어 ---------- */

  function setViewer(on) {
    state.colorViewerOn = on;
    document.body.classList.toggle('mono', !on);
    switchEl.setAttribute('aria-checked', String(on));
    switchState.textContent = on ? 'ON' : 'OFF';

    // 두 버퍼는 항상 최신이므로 표시만 교체하면 된다.
    monoCanvas.hidden = on;
    colorCanvas.hidden = !on;

    syncPalette();
    if (rect) drawRectPreview();
    if (selection) drawSelectionUI();
  }

  switchEl.addEventListener('click', () => setViewer(!state.colorViewerOn));

  /* ---------- 단축키 ---------- */

  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    const key = e.key.toLowerCase();

    if (!modal.hidden) {
      if (key === 'escape') {
        closeClearDialog();
        e.preventDefault();
      }
      return;
    }

    if (key === 'escape') {
      if (lassoPath) {
        lassoPath = null;
        clearUI();
      } else if (selection) {
        deselectSelection();
      } else if (rect) {
        rect = null;
        clearUI();
      }
      e.preventDefault();
      return;
    }

    if (key === 'delete' || key === 'backspace') {
      if (selection) {
        deleteSelection();
        e.preventDefault();
      }
      return;
    }

    if (key === 'c') {
      openClearDialog();
      e.preventDefault();
      return;
    }

    if (key === 'p') selectTool('pen');
    else if (key === 'e') selectTool('eraser');
    else if (key === 'f') selectTool('fill');
    else if (key === 'r') selectTool('rect');
    else if (key === 'l') selectTool('lasso');
    else if (key === 'k') {
      state.kaleido = !state.kaleido;
      if (!state.kaleido) state.mirror = false;
      syncModes();
    } else if (key === 'm') {
      if (state.kaleido) {
        state.mirror = !state.mirror;
        syncModes();
      }
    } else if (key === 'v') setViewer(!state.colorViewerOn);
    else if (key >= '1' && key <= '8') selectColor(Number(key) - 1);
    else return;

    e.preventDefault();
  });

  /* ---------- 시작 ---------- */

  clearBuffers();
  selectTool('pen');
  selectColor(0);
  syncModes();
  setViewer(false);
})();
