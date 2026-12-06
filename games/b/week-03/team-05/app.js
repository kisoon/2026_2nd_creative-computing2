/* PicoPaint — MacPaint homage
 * Vanilla JS, 1-bit, ImageData as the single source of truth.
 */
(() => {
  'use strict';

  const W = 576;
  const H = 720;

  /* ---------------------------------------------------------
   * Patterns (8x8, 10 kinds)
   * ------------------------------------------------------- */
  const makeRows = (fn) =>
    Array.from({ length: 8 }, (_, y) =>
      Array.from({ length: 8 }, (_, x) => (fn(x, y) ? '1' : '0')).join('')
    );

  const PATTERN_DEFS = [
    { name: 'Solid', rows: makeRows(() => true) },
    { name: 'White', rows: makeRows(() => false) },
    { name: '50% Checker', rows: makeRows((x, y) => (x + y) % 2 === 0) },
    { name: '25% Dots', rows: makeRows((x, y) => x % 2 === 0 && y % 2 === 0) },
    {
      name: '12.5% Dots',
      rows: makeRows(
        (x, y) =>
          (x % 4 === 0 && y % 4 === 0) || (x % 4 === 2 && y % 4 === 2)
      ),
    },
    { name: 'Horizontal', rows: makeRows((x, y) => y % 2 === 0) },
    { name: 'Vertical', rows: makeRows((x, y) => x % 2 === 0) },
    { name: 'Diagonal \\', rows: makeRows((x, y) => (x + y) % 4 === 0) },
    { name: 'Diagonal /', rows: makeRows((x, y) => (x - y + 8) % 4 === 0) },
    { name: 'Crosshatch', rows: makeRows((x, y) => x % 4 === 0 || y % 4 === 0) },
  ];

  const PATTERNS = PATTERN_DEFS.map((d) =>
    Uint8Array.from(d.rows.join('').split('').map(Number))
  );

  /* ---------------------------------------------------------
   * DOM / canvas setup
   * ------------------------------------------------------- */
  const board = document.getElementById('board');
  const overlay = document.getElementById('overlay');
  const wrap = document.getElementById('canvas-wrap');
  const ctx = board.getContext('2d', { willReadFrequently: true });
  const octx = overlay.getContext('2d');

  board.width = W;
  board.height = H;
  overlay.width = W;
  overlay.height = H;

  const img = ctx.createImageData(W, H);
  for (let i = 0; i < img.data.length; i += 4) {
    img.data[i] = 255;
    img.data[i + 1] = 255;
    img.data[i + 2] = 255;
    img.data[i + 3] = 255;
  }

  const put = () => ctx.putImageData(img, 0, 0);
  put();

  /* ---------------------------------------------------------
   * State
   * ------------------------------------------------------- */
  const state = {
    tool: 'pen',
    shape: 'rect',
    pattern: 0,
    penSize: 1,
    eraserSize: 8,
    fillShape: false,
    isDrawing: false,
    lastPoint: null,
    pointer: { x: 0, y: 0 },
    dinoPoints: [],
    selection: null, // {x,y,w,h}
    marquee: null, // {x0,y0,x1,y1}
    shapeStart: null,
    shapeEnd: null,
    move: null,
    hand: null,
  };

  const TOOL_NAMES = {
    select: '선택',
    hand: '손',
    paint: '페인트',
    pen: '펜',
    eraser: '지우개',
    shape: '도형',
    dino: '공룡',
  };

  /* ---------------------------------------------------------
   * Pixel helpers
   * ------------------------------------------------------- */
  const inBounds = (x, y) => x >= 0 && y >= 0 && x < W && y < H;

  function setPx(data, x, y, black) {
    x = Math.round(x);
    y = Math.round(y);
    if (!inBounds(x, y)) return;
    const i = (y * W + x) * 4;
    const v = black ? 0 : 255;
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 255;
  }

  function isBlack(data, x, y) {
    return data[(y * W + x) * 4] < 128;
  }

  function patternBit(px, py, pi) {
    const p = PATTERNS[pi];
    const x = ((px % 8) + 8) % 8;
    const y = ((py % 8) + 8) % 8;
    return p[y * 8 + x] === 1;
  }

  // Bresenham line, callback per point.
  function eachLinePoint(x0, y0, x1, y1, cb) {
    x0 = Math.round(x0);
    y0 = Math.round(y0);
    x1 = Math.round(x1);
    y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;
    for (;;) {
      cb(x0, y0);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        x0 += sx;
      }
      if (e2 < dx) {
        err += dx;
        y0 += sy;
      }
    }
  }

  function strokeLineData(data, x0, y0, x1, y1) {
    eachLinePoint(x0, y0, x1, y1, (x, y) => setPx(data, x, y, true));
  }

  // Square pen nib stamped at every point of the stroke.
  function stampPen(data, x, y, size) {
    const start = Math.round(x) - Math.floor((size - 1) / 2);
    const startY = Math.round(y) - Math.floor((size - 1) / 2);
    for (let dy = 0; dy < size; dy++) {
      for (let dx = 0; dx < size; dx++) {
        setPx(data, start + dx, startY + dy, true);
      }
    }
  }

  function strokePenData(data, x0, y0, x1, y1, size) {
    if (size <= 1) {
      strokeLineData(data, x0, y0, x1, y1);
      return;
    }
    eachLinePoint(x0, y0, x1, y1, (x, y) => stampPen(data, x, y, size));
  }

  function eraseBlock(data, x, y, size) {
    const startX = Math.round(x) - Math.floor(size / 2);
    const startY = Math.round(y) - Math.floor(size / 2);
    for (let dy = 0; dy < size; dy++) {
      for (let dx = 0; dx < size; dx++) {
        setPx(data, startX + dx, startY + dy, false);
      }
    }
  }

  function eraseLineData(data, x0, y0, x1, y1, size) {
    eachLinePoint(x0, y0, x1, y1, (x, y) => eraseBlock(data, x, y, size));
  }

  /* ---------------------------------------------------------
   * Shape geometry
   * ------------------------------------------------------- */
  function normRect(r) {
    const x = Math.min(r.x0, r.x1);
    const y = Math.min(r.y0, r.y1);
    return { x, y, w: Math.abs(r.x1 - r.x0), h: Math.abs(r.y1 - r.y0) };
  }

  function snapEnd(a, b, shift) {
    if (!shift) return b;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (state.shape === 'line') {
      const step = Math.PI / 4;
      const angle = Math.round(Math.atan2(dy, dx) / step) * step;
      const len = Math.hypot(dx, dy);
      return {
        x: Math.round(a.x + Math.cos(angle) * len),
        y: Math.round(a.y + Math.sin(angle) * len),
      };
    }
    const size = Math.max(Math.abs(dx), Math.abs(dy));
    return {
      x: a.x + (dx < 0 ? -size : size),
      y: a.y + (dy < 0 ? -size : size),
    };
  }

  function strokeRectData(data, x0, y0, x1, y1) {
    const minX = Math.min(x0, x1);
    const maxX = Math.max(x0, x1);
    const minY = Math.min(y0, y1);
    const maxY = Math.max(y0, y1);
    for (let x = minX; x <= maxX; x++) {
      setPx(data, x, minY, true);
      setPx(data, x, maxY, true);
    }
    for (let y = minY; y <= maxY; y++) {
      setPx(data, minX, y, true);
      setPx(data, maxX, y, true);
    }
  }

  // Midpoint ellipse inside the given bounding box.
  function strokeEllipseData(data, x0, y0, x1, y1) {
    const minX = Math.min(x0, x1);
    const maxX = Math.max(x0, x1);
    const minY = Math.min(y0, y1);
    const maxY = Math.max(y0, y1);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const RX = Math.round((maxX - minX) / 2);
    const RY = Math.round((maxY - minY) / 2);

    if (RX === 0 && RY === 0) {
      setPx(data, cx, cy, true);
      return;
    }
    if (RX === 0) {
      for (let y = minY; y <= maxY; y++) setPx(data, cx, y, true);
      return;
    }
    if (RY === 0) {
      for (let x = minX; x <= maxX; x++) setPx(data, x, cy, true);
      return;
    }

    const plot = (x, y) => {
      setPx(data, cx + x, cy + y, true);
      setPx(data, cx - x, cy + y, true);
      setPx(data, cx + x, cy - y, true);
      setPx(data, cx - x, cy - y, true);
    };

    const rx2 = RX * RX;
    const ry2 = RY * RY;
    let x = 0;
    let y = RY;
    let px = 0;
    let py = 2 * rx2 * y;
    let p = ry2 - rx2 * RY + 0.25 * rx2;
    plot(x, y);

    while (px < py) {
      x++;
      px += 2 * ry2;
      if (p < 0) {
        p += ry2 + px;
      } else {
        y--;
        py -= 2 * rx2;
        p += ry2 + px - py;
      }
      plot(x, y);
    }

    p =
      ry2 * (x + 0.5) * (x + 0.5) +
      rx2 * (y - 1) * (y - 1) -
      rx2 * ry2;

    while (y > 0) {
      y--;
      py -= 2 * rx2;
      if (p > 0) {
        p += rx2 - py;
      } else {
        x++;
        px += 2 * ry2;
        p += rx2 - py + px;
      }
      plot(x, y);
    }
  }

  function fillRectPattern(data, minX, minY, maxX, maxY, pi) {
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        setPx(data, x, y, patternBit(x, y, pi));
      }
    }
  }

  function fillEllipsePattern(data, minX, minY, maxX, maxY, pi) {
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const rx = Math.max((maxX - minX) / 2, 0.5);
    const ry = Math.max((maxY - minY) / 2, 0.5);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        if (nx * nx + ny * ny <= 1) {
          setPx(data, x, y, patternBit(x, y, pi));
        }
      }
    }
  }

  /* ---------------------------------------------------------
   * Flood fill (4-connected, stack based)
   * ------------------------------------------------------- */
  function floodFill(sx, sy, pi) {
    sx = Math.floor(sx);
    sy = Math.floor(sy);
    if (!inBounds(sx, sy)) return;

    const data = img.data;
    const target = isBlack(data, sx, sy);
    const visited = new Uint8Array(W * H);
    const stack = [sy * W + sx];

    while (stack.length) {
      const idx = stack.pop();
      if (visited[idx]) continue;
      visited[idx] = 1;

      const y = (idx / W) | 0;
      const x = idx - y * W;

      if (isBlack(data, x, y) !== target) continue;

      setPx(data, x, y, patternBit(x, y, pi));

      if (x > 0) stack.push(idx - 1);
      if (x < W - 1) stack.push(idx + 1);
      if (y > 0) stack.push(idx - W);
      if (y < H - 1) stack.push(idx + W);
    }
  }

  /* ---------------------------------------------------------
   * Overlay: previews / marquee
   * ------------------------------------------------------- */
  function clearOverlay() {
    octx.clearRect(0, 0, W, H);
  }

  function clearCanvas() {
    const data = img.data;
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = 255;
    }
    put();
    state.selection = null;
    state.marquee = null;
    state.move = null;
    state.dinoPoints = [];
    clearOverlay();
    statusMsg.textContent = '화면을 모두 지웠습니다.';
  }

  function makePatternCanvas(pi, size = 8) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    const cell = size / 8;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, size, size);
    g.fillStyle = '#000';
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        if (patternBit(x, y, pi)) {
          g.fillRect(x * cell, y * cell, Math.ceil(cell), Math.ceil(cell));
        }
      }
    }
    return c;
  }

  function previewShape(a, b, shift, fill) {
    clearOverlay();
    const e = snapEnd(a, b, shift);
    const minX = Math.min(a.x, e.x);
    const maxX = Math.max(a.x, e.x);
    const minY = Math.min(a.y, e.y);
    const maxY = Math.max(a.y, e.y);

    octx.save();
    octx.beginPath();
    if (state.shape === 'rect') {
      octx.rect(minX + 0.5, minY + 0.5, maxX - minX, maxY - minY);
    } else if (state.shape === 'ellipse') {
      octx.ellipse(
        (minX + maxX) / 2,
        (minY + maxY) / 2,
        Math.max((maxX - minX) / 2, 0.5),
        Math.max((maxY - minY) / 2, 0.5),
        0,
        0,
        Math.PI * 2
      );
    } else {
      octx.moveTo(a.x + 0.5, a.y + 0.5);
      octx.lineTo(e.x + 0.5, e.y + 0.5);
    }

    if (fill && state.shape !== 'line') {
      const pat = octx.createPattern(makePatternCanvas(state.pattern), 'repeat');
      octx.fillStyle = pat;
      octx.fill();
    }
    octx.lineWidth = 1;
    octx.strokeStyle = '#000';
    octx.stroke();
    octx.restore();
  }

  function drawMarquee() {
    clearOverlay();
    if (!state.marquee) return;
    const r = normRect(state.marquee);
    octx.save();
    octx.strokeStyle = '#000';
    octx.lineWidth = 1;
    octx.setLineDash([4, 4]);
    octx.strokeRect(r.x + 0.5, r.y + 0.5, Math.max(r.w - 1, 0), Math.max(r.h - 1, 0));
    octx.restore();
  }

  function drawSelection() {
    if (!state.selection) {
      clearOverlay();
      return;
    }
    const s = state.selection;
    clearOverlay();
    octx.save();
    octx.strokeStyle = '#000';
    octx.lineWidth = 1;
    octx.setLineDash([4, 4]);
    octx.strokeRect(s.x + 0.5, s.y + 0.5, Math.max(s.w - 1, 0), Math.max(s.h - 1, 0));
    octx.restore();
  }

  /* ---------------------------------------------------------
   * Selection move (cut & paste)
   * ------------------------------------------------------- */
  function extractRegion(data, x0, y0, w, h) {
    const out = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const sx = x0 + x;
        const sy = y0 + y;
        if (!inBounds(sx, sy)) continue;
        const si = (sy * W + sx) * 4;
        const di = (y * w + x) * 4;
        out[di] = data[si];
        out[di + 1] = data[si + 1];
        out[di + 2] = data[si + 2];
        out[di + 3] = 255;
      }
    }
    return out;
  }

  function blitRegion(data, src, w, h, x0, y0) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = x0 + x;
        const dy = y0 + y;
        if (!inBounds(dx, dy)) continue;
        const si = (y * w + x) * 4;
        const di = (dy * W + dx) * 4;
        data[di] = src[si];
        data[di + 1] = src[si + 1];
        data[di + 2] = src[si + 2];
        data[di + 3] = 255;
      }
    }
  }

  function startMove(p) {
    const s = state.selection;
    const float = extractRegion(img.data, s.x, s.y, s.w, s.h);
    const base = new ImageData(new Uint8ClampedArray(img.data), W, H);

    for (let y = 0; y < s.h; y++) {
      for (let x = 0; x < s.w; x++) {
        setPx(base.data, s.x + x, s.y + y, false);
      }
    }

    state.move = {
      base,
      float,
      w: s.w,
      h: s.h,
      offsetX: p.x - s.x,
      offsetY: p.y - s.y,
      curX: s.x,
      curY: s.y,
    };
    state.isDrawing = true;
  }

  function moveSelection(p) {
    const m = state.move;
    if (!m) return;
    const nx = p.x - m.offsetX;
    const ny = p.y - m.offsetY;
    m.curX = nx;
    m.curY = ny;

    img.data.set(m.base.data);
    blitRegion(img.data, m.float, m.w, m.h, nx, ny);
    put();

    state.selection = { x: nx, y: ny, w: m.w, h: m.h };
    drawSelection();
  }

  function finishMove() {
    if (state.move) {
      state.selection = {
        x: state.move.curX,
        y: state.move.curY,
        w: state.move.w,
        h: state.move.h,
      };
    }
    state.move = null;
    drawSelection();
  }

  /* ---------------------------------------------------------
   * Pointer position
   * ------------------------------------------------------- */
  function getPos(e) {
    const r = board.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) * W) / r.width);
    const y = Math.floor(((e.clientY - r.top) * H) / r.height);
    return {
      x: Math.max(0, Math.min(W - 1, x)),
      y: Math.max(0, Math.min(H - 1, y)),
    };
  }

  const pointInRect = (p, r) =>
    p.x >= r.x && p.y >= r.y && p.x < r.x + r.w && p.y < r.y + r.h;

  /* ---------------------------------------------------------
   * Pointer handlers
   * ------------------------------------------------------- */
  function onDown(e) {
    if (e.button !== 0) return;
    e.preventDefault();

    const p = getPos(e);
    state.pointer = p;
    updateStatus();

    try {
      board.setPointerCapture(e.pointerId);
    } catch (_) {
      /* ignore */
    }

    const t = state.tool;

    if (t === 'hand') {
      state.hand = {
        cx: e.clientX,
        cy: e.clientY,
        sl: wrap.scrollLeft,
        st: wrap.scrollTop,
      };
      state.isDrawing = true;
      return;
    }

    if (t === 'paint') {
      floodFill(p.x, p.y, state.pattern);
      put();
      return;
    }

    if (t === 'select') {
      if (state.selection && pointInRect(p, state.selection)) {
        startMove(p);
      } else {
        state.selection = null;
        state.marquee = { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
        state.isDrawing = true;
        drawMarquee();
      }
      return;
    }

    if (t === 'dino') {
      state.isDrawing = true;
      state.dinoPoints = [p];
      previewDinoStroke(state.dinoPoints);
      return;
    }

    state.isDrawing = true;

    if (t === 'pen' || t === 'eraser') {
      state.lastPoint = p;
      if (t === 'pen') {
        stampPen(img.data, p.x, p.y, state.penSize);
      } else {
        eraseBlock(img.data, p.x, p.y, state.eraserSize);
      }
      put();
    }

    if (t === 'shape') {
      state.shapeStart = p;
      state.shapeEnd = p;
    }
  }

  function onMove(e) {
    const p = getPos(e);
    state.pointer = p;
    updateStatus();

    if (!state.isDrawing) return;
    const t = state.tool;

    if (t === 'hand') {
      wrap.scrollLeft = state.hand.sl - (e.clientX - state.hand.cx);
      wrap.scrollTop = state.hand.st - (e.clientY - state.hand.cy);
      return;
    }

    if (t === 'dino') {
      const pts = state.dinoPoints;
      const last = pts[pts.length - 1];
      if (!last || Math.hypot(p.x - last.x, p.y - last.y) >= 1) {
        pts.push(p);
        previewDinoStroke(pts);
      }
      return;
    }

    if (t === 'pen') {
      const last = state.lastPoint;
      strokePenData(img.data, last.x, last.y, p.x, p.y, state.penSize);
      put();
      state.lastPoint = p;
      return;
    }

    if (t === 'eraser') {
      const last = state.lastPoint;
      eraseLineData(img.data, last.x, last.y, p.x, p.y, state.eraserSize);
      put();
      state.lastPoint = p;
      return;
    }

    if (t === 'shape') {
      state.shapeEnd = p;
      previewShape(
        state.shapeStart,
        p,
        e.shiftKey,
        state.fillShape || e.altKey
      );
      return;
    }

    if (t === 'select') {
      if (state.move) {
        moveSelection(p);
      } else if (state.marquee) {
        state.marquee.x1 = p.x;
        state.marquee.y1 = p.y;
        drawMarquee();
      }
    }
  }

  function onUp(e) {
    if (!state.isDrawing) return;
    state.isDrawing = false;

    try {
      board.releasePointerCapture(e.pointerId);
    } catch (_) {
      /* ignore */
    }

    const t = state.tool;

    if (t === 'shape' && state.shapeStart && state.shapeEnd) {
      const end = snapEnd(state.shapeStart, state.shapeEnd, e.shiftKey);
      const fill = state.fillShape || e.altKey;
      commitShape(state.shapeStart, end, fill);
      clearOverlay();
      state.shapeStart = null;
      state.shapeEnd = null;
    }

    if (t === 'dino') {
      if (state.dinoPoints.length) drawDinoFromStroke(state.dinoPoints);
      state.dinoPoints = [];
      clearOverlay();
    }

    if (t === 'select') {
      if (state.move) {
        finishMove();
      } else if (state.marquee) {
        const r = normRect(state.marquee);
        state.marquee = null;
        if (r.w > 2 && r.h > 2) {
          state.selection = r;
          drawSelection();
        } else {
          state.selection = null;
          clearOverlay();
        }
      }
    }

    if (t === 'hand') {
      state.hand = null;
    }

    state.lastPoint = null;
  }

  /* ---------------------------------------------------------
   * Shape commit
   * ------------------------------------------------------- */
  function commitShape(a, b, fill) {
    const minX = Math.min(a.x, b.x);
    const maxX = Math.max(a.x, b.x);
    const minY = Math.min(a.y, b.y);
    const maxY = Math.max(a.y, b.y);
    const data = img.data;

    if (state.shape === 'rect') {
      if (fill) fillRectPattern(data, minX, minY, maxX, maxY, state.pattern);
      strokeRectData(data, minX, minY, maxX, maxY);
    } else if (state.shape === 'ellipse') {
      if (fill) fillEllipsePattern(data, minX, minY, maxX, maxY, state.pattern);
      strokeEllipseData(data, minX, minY, maxX, maxY);
    } else {
      strokeLineData(data, a.x, a.y, b.x, b.y);
    }

    put();
  }

  /* ---------------------------------------------------------
   * Dino line-art generator
   * Analyzes the drawn stroke (bbox, aspect, closure, direction)
   * and renders a procedural dinosaur in the same footprint.
   * ------------------------------------------------------- */
  const DINO_MIN = 64;

  function convexHull(points) {
    const pts = points.slice().sort((a, b) => a.x - b.x || a.y - b.y);
    const cross = (o, a, b) =>
      (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

    const lower = [];
    for (const p of pts) {
      while (
        lower.length >= 2 &&
        cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0
      ) {
        lower.pop();
      }
      lower.push(p);
    }

    const upper = [];
    for (let i = pts.length - 1; i >= 0; i--) {
      const p = pts[i];
      while (
        upper.length >= 2 &&
        cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0
      ) {
        upper.pop();
      }
      upper.push(p);
    }

    lower.pop();
    upper.pop();
    return lower.concat(upper);
  }

  function polygonArea(poly) {
    let sum = 0;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      sum += p.x * q.y - q.x * p.y;
    }
    return Math.abs(sum) / 2;
  }

  function triangleArea(a, b, c) {
    return (
      Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) / 2
    );
  }

  // A stroke counts as a triangle when its convex hull is almost
  // entirely covered by its largest inscribed triangle, and the drawn
  // path actually traces most of that triangle's perimeter.
  function isTriangleStroke(points) {
    if (points.length < 4) return false;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let length = 0;

    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
      if (i > 0) {
        length += Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y);
      }
    }

    const diag = Math.hypot(maxX - minX, maxY - minY);
    if (diag < 20) return false;

    const first = points[0];
    const last = points[points.length - 1];
    const closing = Math.hypot(last.x - first.x, last.y - first.y);
    if (closing > diag * 0.35) return false;

    const hull = convexHull(points);
    if (hull.length < 3) return false;

    const hullArea = polygonArea(hull);
    if (hullArea < 40) return false;

    let best = null;
    let bestArea = 0;

    if (hull.length === 3) {
      best = hull;
      bestArea = hullArea;
    } else {
      for (let i = 0; i < hull.length; i++) {
        for (let j = i + 1; j < hull.length; j++) {
          for (let k = j + 1; k < hull.length; k++) {
            const area = triangleArea(hull[i], hull[j], hull[k]);
            if (area > bestArea) {
              bestArea = area;
              best = [hull[i], hull[j], hull[k]];
            }
          }
        }
      }
    }

    if (!best || bestArea / hullArea < 0.86) return false;

    const perimeter =
      Math.hypot(best[0].x - best[1].x, best[0].y - best[1].y) +
      Math.hypot(best[1].x - best[2].x, best[1].y - best[2].y) +
      Math.hypot(best[2].x - best[0].x, best[2].y - best[0].y);

    return length >= perimeter * 0.72;
  }

  function countVerticalTurns(points) {
    const samples = [points[0]];
    let acc = 0;
    for (let i = 1; i < points.length; i++) {
      acc += Math.hypot(
        points[i].x - points[i - 1].x,
        points[i].y - points[i - 1].y
      );
      if (acc >= 6) {
        samples.push(points[i]);
        acc = 0;
      }
    }

    let turns = 0;
    let lastSign = 0;
    for (let i = 1; i < samples.length; i++) {
      const dy = samples[i].y - samples[i - 1].y;
      if (Math.abs(dy) < 3) continue;
      const sign = Math.sign(dy);
      if (lastSign && sign !== lastSign) turns++;
      lastSign = sign;
    }
    return turns;
  }

  function analyzeDinoStroke(points) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let length = 0;

    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
      if (i > 0) {
        length += Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y);
      }
    }

    const w = maxX - minX;
    const h = maxY - minY;
    const diag = Math.hypot(w, h);
    const aspect = (w + 1) / (h + 1);
    const first = points[0];
    const last = points[points.length - 1];
    const closing = Math.hypot(last.x - first.x, last.y - first.y);
    const closed =
      diag > 20 && closing < Math.max(10, diag * 0.3) && length > diag * 1.3;

    let pose;
    if (isTriangleStroke(points)) pose = 'trex';
    else if (Math.max(w, h) < 24) pose = 'baby';
    else if (closed) pose = 'curled';
    else if (countVerticalTurns(points) >= 2) pose = 'aquatic';
    else if (aspect > 1.75) pose = 'sauropod';
    else if (aspect < 0.65) pose = 'rearing';
    else pose = 'pteranodon';

    return {
      minX,
      minY,
      maxX,
      maxY,
      w,
      h,
      pose,
      dir: last.x >= first.x ? 1 : -1,
    };
  }

  function makeDinoBox(a) {
    const cx = (a.minX + a.maxX) / 2;
    const cy = (a.minY + a.maxY) / 2;
    let bw = Math.max(a.w, DINO_MIN);
    let bh = Math.max(a.h, DINO_MIN);

    if (bw > bh * 2.6) bh = Math.max(bh, bw * 0.4);
    if (bh > bw * 2.6) bw = Math.max(bw, bh * 0.5);

    const pad = Math.max(4, Math.min(bw, bh) * 0.07);
    let box = {
      x: cx - bw / 2 - pad,
      y: cy - bh / 2 - pad,
      w: bw + pad * 2,
      h: bh + pad * 2,
    };

    // Keep the finished dinosaur inside the canvas.
    box.w = Math.min(box.w, W);
    box.h = Math.min(box.h, H);
    if (box.x < 0) box.x = 0;
    if (box.y < 0) box.y = 0;
    if (box.x + box.w > W) box.x = W - box.w;
    if (box.y + box.h > H) box.y = H - box.h;

    return box;
  }

  function makeDinoMap(box, dir) {
    const flip = dir < 0;
    return (u, v) => ({
      x: box.x + (flip ? 1 - u : u) * box.w,
      y: box.y + v * box.h,
    });
  }

  function dinoSeg(data, a, b, width) {
    eachLinePoint(a.x, a.y, b.x, b.y, (x, y) => stampPen(data, x, y, width));
  }

  function dinoPath(data, pts, width, close) {
    for (let i = 1; i < pts.length; i++) dinoSeg(data, pts[i - 1], pts[i], width);
    if (close && pts.length > 1) {
      dinoSeg(data, pts[pts.length - 1], pts[0], width);
    }
  }

  function dinoCurve(data, p0, p1, p2, p3, map, width, steps = 20) {
    let prev = map(p0[0], p0[1]);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const mt = 1 - t;
      const x =
        mt * mt * mt * p0[0] +
        3 * mt * mt * t * p1[0] +
        3 * mt * t * t * p2[0] +
        t * t * t * p3[0];
      const y =
        mt * mt * mt * p0[1] +
        3 * mt * mt * t * p1[1] +
        3 * mt * t * t * p2[1] +
        t * t * t * p3[1];
      const cur = map(x, y);
      dinoSeg(data, prev, cur, width);
      prev = cur;
    }
  }

  function dinoEllipse(data, map, cx, cy, rx, ry, rot, width, steps = 56) {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const ang = (i / steps) * Math.PI * 2;
      const lx = Math.cos(ang) * rx;
      const ly = Math.sin(ang) * ry;
      const x = cx + lx * Math.cos(rot) - ly * Math.sin(rot);
      const y = cy + lx * Math.sin(rot) + ly * Math.cos(rot);
      pts.push(map(x, y));
    }
    dinoPath(data, pts, width, false);
  }

  function dinoEye(data, map, u, v, radius) {
    const c = map(u, v);
    const cx = Math.round(c.x);
    const cy = Math.round(c.y);
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dy * dy <= radius * radius) {
          setPx(data, cx + dx, cy + dy, true);
        }
      }
    }
  }

  // Small triangular plates along a local-space spine.
  function dinoSpikes(data, map, spine, width) {
    spine.forEach(([u, v]) => {
      const left = map(u - 0.028, v);
      const tip = map(u, v - 0.065);
      const right = map(u + 0.028, v);
      dinoPath(data, [left, tip, right], width, false);
    });
  }

  function drawSauropod(data, map, width) {
    dinoCurve(data, [0.3, 0.55], [0.16, 0.55], [0.06, 0.44], [0.02, 0.3], map, width);
    dinoEllipse(data, map, 0.46, 0.58, 0.24, 0.17, 0, width);
    dinoCurve(data, [0.66, 0.5], [0.74, 0.38], [0.8, 0.24], [0.86, 0.17], map, width);
    dinoEllipse(data, map, 0.9, 0.155, 0.065, 0.05, 0, width);
    dinoSeg(data, map(0.945, 0.145), map(0.965, 0.155), width);
    dinoEye(data, map, 0.915, 0.145, width > 2 ? 2 : 1);
    dinoSeg(data, map(0.87, 0.17), map(0.95, 0.175), width);

    const legs = [
      [0.62, 0.7, 0.6, 0.86, 0.645, 0.89],
      [0.56, 0.72, 0.54, 0.87, 0.585, 0.9],
      [0.36, 0.71, 0.34, 0.87, 0.385, 0.9],
      [0.42, 0.73, 0.4, 0.88, 0.445, 0.91],
    ];
    legs.forEach(([a, b, c, d, e, f]) => {
      dinoPath(data, [map(a, b), map(c, d), map(e, f)], width, false);
    });

    dinoSpikes(
      data,
      map,
      [
        [0.3, 0.44],
        [0.38, 0.42],
        [0.46, 0.41],
        [0.54, 0.42],
        [0.62, 0.44],
      ],
      width
    );
  }

  function drawRearing(data, map, width) {
    dinoCurve(data, [0.42, 0.78], [0.3, 0.86], [0.22, 0.95], [0.14, 0.94], map, width);
    dinoEllipse(data, map, 0.5, 0.7, 0.2, 0.15, 0, width);
    dinoPath(data, [map(0.44, 0.8), map(0.42, 0.9), map(0.38, 0.94)], width, false);
    dinoPath(data, [map(0.56, 0.8), map(0.57, 0.9), map(0.62, 0.94)], width, false);
    dinoPath(data, [map(0.58, 0.66), map(0.64, 0.66), map(0.63, 0.7)], width, false);
    dinoCurve(data, [0.56, 0.62], [0.56, 0.44], [0.64, 0.3], [0.6, 0.17], map, width);
    dinoEllipse(data, map, 0.6, 0.12, 0.07, 0.055, 0, width);
    dinoSeg(data, map(0.66, 0.115), map(0.68, 0.125), width);
    dinoSeg(data, map(0.63, 0.135), map(0.67, 0.147), width);
    dinoEye(data, map, 0.615, 0.11, width > 2 ? 2 : 1);
    dinoSpikes(
      data,
      map,
      [
        [0.34, 0.64],
        [0.4, 0.6],
        [0.46, 0.58],
        [0.52, 0.59],
      ],
      width
    );
  }

  function drawTRex(data, map, width) {
    dinoCurve(data, [0.28, 0.54], [0.15, 0.52], [0.06, 0.42], [0.02, 0.32], map, width);
    dinoEllipse(data, map, 0.45, 0.56, 0.2, 0.17, 0, width);
    dinoCurve(data, [0.58, 0.48], [0.63, 0.4], [0.68, 0.34], [0.73, 0.31], map, width);

    dinoPath(
      data,
      [
        map(0.71, 0.26),
        map(0.85, 0.25),
        map(0.93, 0.29),
        map(0.93, 0.36),
        map(0.85, 0.4),
        map(0.76, 0.39),
        map(0.71, 0.35),
      ],
      width,
      true
    );
    dinoSeg(data, map(0.76, 0.35), map(0.91, 0.365), width);

    const teeth = [
      [0.79, 0.35],
      [0.8, 0.38],
      [0.815, 0.35],
      [0.83, 0.38],
      [0.845, 0.35],
      [0.86, 0.38],
      [0.875, 0.35],
    ].map(([u, v]) => map(u, v));
    dinoPath(data, teeth, width, false);

    dinoEye(data, map, 0.845, 0.3, width > 2 ? 2 : 1);
    dinoPath(data, [map(0.6, 0.58), map(0.66, 0.61), map(0.65, 0.65)], width, false);
    dinoSeg(data, map(0.65, 0.65), map(0.62, 0.66), width);

    dinoPath(
      data,
      [map(0.47, 0.68), map(0.43, 0.78), map(0.37, 0.87), map(0.43, 0.9)],
      width,
      false
    );
    dinoPath(
      data,
      [map(0.54, 0.68), map(0.52, 0.79), map(0.49, 0.88), map(0.55, 0.91)],
      width,
      false
    );

    dinoSpikes(
      data,
      map,
      [
        [0.3, 0.43],
        [0.38, 0.41],
        [0.46, 0.41],
      ],
      width
    );
  }

  function drawCurled(data, map, width) {
    dinoEllipse(data, map, 0.5, 0.52, 0.34, 0.3, 0, width);
    dinoCurve(data, [0.22, 0.72], [0.3, 0.86], [0.52, 0.9], [0.7, 0.8], map, width);
    dinoCurve(data, [0.7, 0.8], [0.82, 0.72], [0.8, 0.6], [0.72, 0.56], map, width);
    dinoEllipse(data, map, 0.6, 0.47, 0.115, 0.085, 0, width);
    dinoSeg(data, map(0.7, 0.46), map(0.72, 0.48), width);
    dinoCurve(data, [0.6, 0.445], [0.615, 0.435], [0.63, 0.445], [0.64, 0.45], map, width);
    dinoCurve(data, [0.27, 0.45], [0.38, 0.36], [0.5, 0.38], [0.55, 0.43], map, width);
    dinoCurve(data, [0.4, 0.72], [0.44, 0.78], [0.52, 0.78], [0.56, 0.72], map, width);
    dinoCurve(data, [0.34, 0.64], [0.38, 0.7], [0.46, 0.7], [0.5, 0.64], map, width);
    dinoSpikes(
      data,
      map,
      [
        [0.28, 0.34],
        [0.36, 0.27],
        [0.46, 0.23],
        [0.56, 0.24],
        [0.66, 0.29],
        [0.74, 0.36],
      ],
      width
    );
  }

  function drawPteranodon(data, map, width) {
    // body
    dinoEllipse(data, map, 0.5, 0.58, 0.17, 0.085, 0, width);
    // neck + head
    dinoCurve(data, [0.62, 0.53], [0.67, 0.49], [0.7, 0.46], [0.72, 0.45], map, width);
    dinoEllipse(data, map, 0.73, 0.44, 0.055, 0.045, 0, width);
    // long beak
    dinoPath(
      data,
      [map(0.765, 0.425), map(0.98, 0.4), map(0.765, 0.465)],
      width,
      true
    );
    // crest sweeping back
    dinoPath(data, [map(0.715, 0.415), map(0.6, 0.3), map(0.735, 0.435)], width, false);
    dinoEye(data, map, 0.735, 0.432, width > 2 ? 2 : 1);

    // upper wing
    dinoCurve(data, [0.46, 0.52], [0.36, 0.33], [0.22, 0.18], [0.14, 0.1], map, width);
    dinoCurve(data, [0.14, 0.1], [0.28, 0.3], [0.42, 0.46], [0.55, 0.56], map, width);
    dinoSeg(data, map(0.46, 0.52), map(0.34, 0.32), width);
    dinoSeg(data, map(0.47, 0.55), map(0.26, 0.2), width);

    // lower wing
    dinoCurve(data, [0.43, 0.63], [0.32, 0.74], [0.18, 0.86], [0.08, 0.88], map, width);
    dinoCurve(data, [0.08, 0.88], [0.26, 0.78], [0.44, 0.68], [0.56, 0.62], map, width);
    dinoSeg(data, map(0.43, 0.63), map(0.22, 0.82), width);

    // legs
    dinoPath(data, [map(0.46, 0.66), map(0.45, 0.76), map(0.49, 0.78)], width, false);
    dinoPath(data, [map(0.54, 0.66), map(0.54, 0.76), map(0.58, 0.78)], width, false);
  }

  function drawAquatic(data, map, width) {
    // body
    dinoEllipse(data, map, 0.46, 0.55, 0.22, 0.115, 0, width);
    // long neck + head
    dinoCurve(data, [0.65, 0.49], [0.74, 0.4], [0.78, 0.26], [0.83, 0.16], map, width);
    dinoEllipse(data, map, 0.85, 0.145, 0.05, 0.04, 0, width);
    dinoSeg(data, map(0.895, 0.15), map(0.925, 0.155), width);
    dinoEye(data, map, 0.855, 0.14, width > 2 ? 2 : 1);
    // tail
    dinoCurve(data, [0.26, 0.55], [0.16, 0.57], [0.08, 0.49], [0.03, 0.41], map, width);
    // flippers
    dinoEllipse(data, map, 0.54, 0.67, 0.09, 0.032, 0.5, width, 24);
    dinoEllipse(data, map, 0.34, 0.67, 0.07, 0.028, -0.4, width, 24);
    // water surface
    dinoCurve(data, [0.04, 0.83], [0.16, 0.77], [0.28, 0.87], [0.4, 0.81], map, width);
    dinoCurve(data, [0.32, 0.91], [0.44, 0.85], [0.56, 0.93], [0.68, 0.87], map, width);
    dinoCurve(data, [0.58, 0.82], [0.7, 0.76], [0.82, 0.84], [0.96, 0.79], map, width);
  }

  function drawBaby(data, map, width) {
    dinoCurve(data, [0.3, 0.62], [0.18, 0.62], [0.1, 0.55], [0.06, 0.46], map, width);
    dinoEllipse(data, map, 0.46, 0.62, 0.2, 0.17, 0, width);
    dinoEllipse(data, map, 0.66, 0.38, 0.14, 0.12, 0, width);
    dinoSeg(data, map(0.78, 0.37), map(0.81, 0.4), width);
    dinoEye(data, map, 0.68, 0.36, 2);
    dinoPath(data, [map(0.4, 0.75), map(0.4, 0.88), map(0.46, 0.9)], width, false);
    dinoPath(data, [map(0.52, 0.75), map(0.53, 0.88), map(0.59, 0.9)], width, false);
    dinoSpikes(data, map, [[0.34, 0.47], [0.42, 0.45], [0.5, 0.46]], width);
  }

  const DINO_LABELS = {
    trex: '티렉스',
    curled: '웅크린 공룡',
    sauropod: '사우로포드',
    rearing: '기립 공룡',
    pteranodon: '프테라노돈',
    aquatic: '수상 공룡',
    baby: '아기 공룡',
  };

  function drawDinoFromStroke(points) {
    const a = analyzeDinoStroke(points);
    const box = makeDinoBox(a);
    const map = makeDinoMap(box, a.dir);
    const width = Math.max(1, Math.round(Math.min(box.w, box.h) / 110));
    const data = img.data;

    switch (a.pose) {
      case 'trex':
        drawTRex(data, map, width);
        break;
      case 'sauropod':
        drawSauropod(data, map, width);
        break;
      case 'rearing':
        drawRearing(data, map, width);
        break;
      case 'pteranodon':
        drawPteranodon(data, map, width);
        break;
      case 'aquatic':
        drawAquatic(data, map, width);
        break;
      case 'baby':
        drawBaby(data, map, width);
        break;
      default:
        drawCurled(data, map, width);
    }

    statusMsg.textContent = `${DINO_LABELS[a.pose]} 등장! 다른 모양도 그려보세요.`;

    put();
  }

  function previewDinoStroke(points) {
    clearOverlay();
    if (!points.length) return;
    if (points.length === 1) {
      octx.fillStyle = '#000';
      octx.fillRect(points[0].x, points[0].y, 1, 1);
      return;
    }
    octx.save();
    octx.strokeStyle = '#000';
    octx.lineWidth = 1;
    octx.setLineDash([2, 3]);
    octx.beginPath();
    octx.moveTo(points[0].x + 0.5, points[0].y + 0.5);
    for (let i = 1; i < points.length; i++) {
      octx.lineTo(points[i].x + 0.5, points[i].y + 0.5);
    }
    octx.stroke();
    octx.restore();
  }

  /* ---------------------------------------------------------
   * UI
   * ------------------------------------------------------- */
  const DINO_ICON = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="10" cy="15" rx="6" ry="3.5"/><path d="M4 15C2.5 16 2 17.7 2 19.5"/><path d="M15.8 12.6C16.8 9.6 17.4 8 19 6.8"/><circle cx="19.6" cy="6" r="2"/><path d="M17.9 7.2c-.4.6-.6 1.2-.6 1.9"/><path d="M8 18.5 7 22M13 18.5l.4 3.5"/><path d="M8.5 10.6l1-1.2 1 1.2 1-1.2 1 1.2"/></svg>`;

  const TOOLS = [
    { id: 'select', icon: '⬚', label: '선택' },
    { id: 'hand', icon: '☞', label: '손' },
    { id: 'paint', icon: '▧', label: '페인트' },
    { id: 'pen', icon: '✎', label: '펜' },
    { id: 'eraser', icon: '◻', label: '지우개' },
    { id: 'shape', icon: '▭', label: '도형' },
    { id: 'dino', icon: DINO_ICON, label: '공룡', wide: true },
  ];

  const SHAPES = [
    { id: 'rect', icon: '▭', label: '사각형' },
    { id: 'ellipse', icon: '◯', label: '타원' },
    { id: 'line', icon: '╱', label: '선' },
  ];

  const PEN_SIZES = [1, 2, 3, 4, 6, 8];
  const ERASER_SIZES = [4, 8, 12, 16, 24, 32];

  const toolsEl = document.getElementById('tools');
  const patternsEl = document.getElementById('patterns');
  const penWrap = document.getElementById('pen-options');
  const penButtonsEl = document.getElementById('pen-buttons');
  const eraserWrap = document.getElementById('eraser-options');
  const eraserButtonsEl = document.getElementById('eraser-buttons');
  const shapeWrap = document.getElementById('shape-options');
  const shapeButtonsEl = document.getElementById('shape-buttons');
  const fillToggle = document.getElementById('fill-toggle');

  const statusTool = document.getElementById('status-tool');
  const statusPattern = document.getElementById('status-pattern');
  const statusPos = document.getElementById('status-pos');
  const statusMsg = document.getElementById('status-msg');

  const CURSORS = {
    select: 'default',
    hand: 'grab',
    paint: 'crosshair',
    pen: 'crosshair',
    eraser: 'crosshair',
    shape: 'crosshair',
    dino: 'crosshair',
  };

  function selectTool(id) {
    state.tool = id;
    [...toolsEl.children].forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tool === id);
    });
    penWrap.hidden = id !== 'pen';
    eraserWrap.hidden = id !== 'eraser';
    shapeWrap.hidden = id !== 'shape';
    board.style.cursor = CURSORS[id] || 'default';
    if (id === 'dino') {
      statusMsg.textContent =
        '세모=티렉스 · 원=웅크림 · 가로=사우로포드 · 세로=기립 · 물결=수상 · 대각선=프테라노돈';
    }
    updateStatus();
  }

  function selectShape(id) {
    state.shape = id;
    [...shapeButtonsEl.children].forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.shape === id);
    });
  }

  function selectPenSize(size) {
    state.penSize = size;
    [...penButtonsEl.children].forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.size) === size);
    });
    updateStatus();
  }

  function selectEraserSize(size) {
    state.eraserSize = size;
    [...eraserButtonsEl.children].forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.size) === size);
    });
    updateStatus();
  }

  function selectPattern(i) {
    const idx = Number(i);
    if (!Number.isInteger(idx) || idx < 0 || idx >= PATTERN_DEFS.length) return;
    state.pattern = idx;
    patternsEl.querySelectorAll('.pattern-btn').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.index) === idx);
    });
    updateStatus();
  }

  function updateStatus() {
    statusTool.textContent =
      state.tool === 'pen'
        ? `펜 ${state.penSize}px`
        : state.tool === 'eraser'
          ? `지우개 ${state.eraserSize}px`
          : TOOL_NAMES[state.tool] || state.tool;
    statusPattern.textContent = PATTERN_DEFS[state.pattern].name;
    statusPos.textContent = `${state.pointer.x}, ${state.pointer.y}`;
  }

  function buildTools() {
    TOOLS.forEach((t) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tool-btn' + (t.wide ? ' span-2' : '');
      btn.dataset.tool = t.id;
      btn.title = t.label;
      btn.innerHTML = `<span class="icon">${t.icon}</span><span class="label">${t.label}</span>`;
      btn.addEventListener('click', () => selectTool(t.id));
      toolsEl.appendChild(btn);
    });
  }

  function buildShapes() {
    SHAPES.forEach((s) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'shape-btn';
      btn.dataset.shape = s.id;
      btn.title = s.label;
      btn.textContent = s.icon;
      btn.addEventListener('click', () => selectShape(s.id));
      shapeButtonsEl.appendChild(btn);
    });
  }

  function makePenSwatch(size) {
    const c = document.createElement('canvas');
    c.width = 36;
    c.height = 14;
    const g = c.getContext('2d');
    const h = Math.min(size, 12);
    g.fillStyle = '#000';
    g.fillRect(4, Math.floor((14 - h) / 2), 28, h);
    return c;
  }

  function buildPenSizes() {
    PEN_SIZES.forEach((size) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pen-btn';
      btn.dataset.size = String(size);
      btn.title = `${size}px`;
      btn.appendChild(makePenSwatch(size));
      btn.addEventListener('click', () => selectPenSize(size));
      penButtonsEl.appendChild(btn);
    });
  }

  function makeEraserSwatch(size) {
    const c = document.createElement('canvas');
    c.width = 36;
    c.height = 18;
    const g = c.getContext('2d');
    const side = Math.min(16, Math.max(4, Math.round(size * 0.6)));
    const x = Math.round((36 - side) / 2);
    const y = Math.round((18 - side) / 2);
    g.fillStyle = '#fff';
    g.fillRect(x, y, side, side);
    g.strokeStyle = '#000';
    g.lineWidth = 1;
    g.strokeRect(x + 0.5, y + 0.5, side - 1, side - 1);
    return c;
  }

  function buildEraserSizes() {
    ERASER_SIZES.forEach((size) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'eraser-btn';
      btn.dataset.size = String(size);
      btn.title = `${size}px`;
      btn.appendChild(makeEraserSwatch(size));
      btn.addEventListener('click', () => selectEraserSize(size));
      eraserButtonsEl.appendChild(btn);
    });
  }

  function buildPatterns() {
    PATTERN_DEFS.forEach((def, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pattern-btn';
      btn.dataset.index = String(i);
      btn.title = def.name;
      btn.appendChild(makePatternCanvas(i, 32));
      patternsEl.appendChild(btn);
    });
  }

  /* ---------------------------------------------------------
   * Init
   * ------------------------------------------------------- */
  buildTools();
  buildShapes();
  buildPenSizes();
  buildEraserSizes();
  buildPatterns();

  // Delegated so the clicked tile is read from the DOM, never from a stale index.
  patternsEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.pattern-btn');
    if (btn) selectPattern(btn.dataset.index);
  });

  fillToggle.addEventListener('change', () => {
    state.fillShape = fillToggle.checked;
  });

  document
    .getElementById('clear-all')
    .addEventListener('click', clearCanvas);

  board.addEventListener('pointerdown', onDown);
  board.addEventListener('pointermove', onMove);
  board.addEventListener('pointerup', onUp);
  board.addEventListener('pointercancel', onUp);
  board.addEventListener('contextmenu', (e) => e.preventDefault());

  document.querySelectorAll('.menu-item').forEach((item) => {
    item.addEventListener('click', () => {
      statusMsg.textContent = `PicoPaint — ${item.dataset.menu} 메뉴는 이 교육용 데모에서 제공되지 않습니다.`;
    });
  });

  selectTool('pen');
  selectShape('rect');
  selectPenSize(1);
  selectEraserSize(8);
  selectPattern(0);
  updateStatus();
})();
