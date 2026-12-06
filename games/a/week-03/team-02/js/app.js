/* ============================================================================
   PicoPaint — MacPaint를 오마주한 교육용 드로잉 앱
   ----------------------------------------------------------------------------
   왜 ES 모듈이 아니라 클래식 스크립트 한 파일인가?
   브라우저는 file:// 로 연 페이지에서 import 문(모듈)을 CORS로 차단한다.
   "index.html을 더블클릭하면 바로 동작"이라는 목표를 지키려면
   클래식 스크립트가 필요하고, 그렇다면 전부 한 스코프에 두는 편이 가장 단순하다.
   아래 섹션 번호가 PROJECT.md의 모듈 구분과 대응한다.
   ========================================================================== */

(() => {
  'use strict';

  /* ==========================================================================
     1. 상수와 상태
     ========================================================================== */

  const DOC_W = 640;
  const DOC_H = 480;

  const COLORS = [
    { name: '검정', value: '#000000' },
    { name: '흰색', value: '#FFFFFF' },
    { name: '빨강', value: '#DD0033' },
    { name: '주황', value: '#FF6600' },
    { name: '노랑', value: '#FFCC00' },
    { name: '초록', value: '#008800' },
    { name: '파랑', value: '#0000CC' },
    { name: '보라', value: '#660099' },
  ];

  const LINE_WIDTHS = [1, 2, 3, 5];

  const state = {
    tool: 'pen',
    color: '#000000',
    pattern: 'solid',
    lineWidth: 1,
    selection: null, // { x, y, w, h } | null
    float: null,     // { canvas, x, y, w, h } | null
    isDrawing: false,
  };

  const subscribers = new Set();

  function getState() {
    return state;
  }

  function setState(patch) {
    Object.assign(state, patch);
    for (const fn of subscribers) fn(state);
  }

  function subscribe(fn) {
    subscribers.add(fn);
    return () => subscribers.delete(fn);
  }

  /* ==========================================================================
     2. 패턴 — 8x8 1비트 타일 10종
     '#' = 잉크, '.' = 종이. 패턴은 색이 아니라 질감이다.
     ========================================================================== */

  const PATTERNS = {
    solid: ['########', '########', '########', '########',
            '########', '########', '########', '########'],
    d75:   ['########', '#.#.#.#.', '########', '#.#.#.#.',
            '########', '#.#.#.#.', '########', '#.#.#.#.'],
    d50:   ['#.#.#.#.', '.#.#.#.#', '#.#.#.#.', '.#.#.#.#',
            '#.#.#.#.', '.#.#.#.#', '#.#.#.#.', '.#.#.#.#'],
    d25:   ['#.#.#.#.', '........', '#.#.#.#.', '........',
            '#.#.#.#.', '........', '#.#.#.#.', '........'],
    horiz: ['########', '........', '........', '........',
            '########', '........', '........', '........'],
    vert:  ['#...#...', '#...#...', '#...#...', '#...#...',
            '#...#...', '#...#...', '#...#...', '#...#...'],
    diag:  ['#...#...', '.#...#..', '..#...#.', '...#...#',
            '#...#...', '.#...#..', '..#...#.', '...#...#'],
    cross: ['#...#...', '.#.#.#.#', '..#.#.#.', '...###..',
            '#...#...', '.#.#.#.#', '..#.#.#.', '...###..'],
    dots:  ['#...#...', '........', '........', '........',
            '#...#...', '........', '........', '........'],
    check: ['####....', '####....', '####....', '####....',
            '....####', '....####', '....####', '....####'],
  };

  const PATTERN_KEYS = Object.keys(PATTERNS);

  const PATTERN_LABELS = {
    solid: '단색',
    d75: '75% 디더',
    d50: '50% 디더',
    d25: '25% 디더',
    horiz: '가로줄',
    vert: '세로줄',
    diag: '대각선',
    cross: '교차 해칭',
    dots: '점',
    check: '체커',
  };

  const tileCache = new Map();

  function getTile(key, color) {
    const cacheKey = key + '|' + color;
    const cached = tileCache.get(cacheKey);
    if (cached) return cached;

    const canvas = document.createElement('canvas');
    canvas.width = 8;
    canvas.height = 8;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = color;

    const rows = PATTERNS[key] || PATTERNS.solid;
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        if (rows[y][x] === '#') ctx.fillRect(x, y, 1, 1);
      }
    }

    tileCache.set(cacheKey, canvas);
    return canvas;
  }

  function getPattern(ctx, key, color) {
    return ctx.createPattern(getTile(key, color), 'repeat');
  }

  /* ==========================================================================
     3. 히스토리 — 스냅샷 기반 실행 취소
     제스처 시작 시 capture(), 확정 시 commit(), 취소 시 revert().
     ========================================================================== */

  const MAX_STEPS = 20;
  const MAX_BYTES = 64 * 1024 * 1024;

  class History {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { willReadFrequently: true });
      this.undoStack = [];
      this.redoStack = [];
      this.pending = null;
    }

    #snapshot() {
      return this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height);
    }

    capture() {
      if (this.pending) return;
      this.pending = this.#snapshot();
    }

    commit() {
      if (!this.pending) return;
      this.push(this.pending);
      this.pending = null;
    }

    revert() {
      if (!this.pending) return;
      this.ctx.putImageData(this.pending, 0, 0);
      this.pending = null;
    }

    cancel() {
      this.pending = null;
    }

    push(snapshot) {
      this.undoStack.push(snapshot);
      this.redoStack.length = 0;
      this.#trim();
    }

    #trim() {
      const bytes = (s) => s.width * s.height * 4;
      let total = this.undoStack.reduce((sum, s) => sum + bytes(s), 0);
      while (
        this.undoStack.length > MAX_STEPS ||
        (total > MAX_BYTES && this.undoStack.length > 1)
      ) {
        total -= bytes(this.undoStack.shift());
      }
    }

    undo() {
      if (!this.undoStack.length) return false;
      const prev = this.undoStack.pop();
      this.redoStack.push(this.#snapshot());
      this.ctx.putImageData(prev, 0, 0);
      return true;
    }

    redo() {
      if (!this.redoStack.length) return false;
      const next = this.redoStack.pop();
      this.undoStack.push(this.#snapshot());
      this.ctx.putImageData(next, 0, 0);
      return true;
    }
  }

  /* ==========================================================================
     4. 캔버스
     백킹 스토어는 문서 크기(640x480) 그대로. CSS image-rendering: pixelated로
     확대해 Retina에서도 1:1 픽셀을 또렷하게 보여준다.
     ========================================================================== */

  let docCanvas = null;
  let overlayCanvas = null;
  let docCtx = null;
  let overlayCtx = null;
  let history = null;

  function initCanvas() {
    docCanvas = document.getElementById('doc');
    overlayCanvas = document.getElementById('overlay');

    docCanvas.width = DOC_W;
    docCanvas.height = DOC_H;
    overlayCanvas.width = DOC_W;
    overlayCanvas.height = DOC_H;

    docCtx = docCanvas.getContext('2d', { willReadFrequently: true });
    overlayCtx = overlayCanvas.getContext('2d');

    docCtx.imageSmoothingEnabled = false;
    overlayCtx.imageSmoothingEnabled = false;

    docCtx.fillStyle = '#ffffff';
    docCtx.fillRect(0, 0, DOC_W, DOC_H);

    history = new History(docCanvas);
  }

  function getHistory() {
    return history;
  }

  function toCanvasPoint(ev) {
    const rect = docCanvas.getBoundingClientRect();
    const x = Math.floor((ev.clientX - rect.left) * (DOC_W / rect.width));
    const y = Math.floor((ev.clientY - rect.top) * (DOC_H / rect.height));
    return {
      x: Math.min(DOC_W - 1, Math.max(0, x)),
      y: Math.min(DOC_H - 1, Math.max(0, y)),
    };
  }

  function clearOverlay() {
    overlayCtx.clearRect(0, 0, DOC_W, DOC_H);
  }

  function beginHistory() {
    history.capture();
  }

  function commitHistory() {
    history.commit();
  }

  function undoDoc() {
    return history.undo();
  }

  function redoDoc() {
    return history.redo();
  }

  function revertHistory() {
    history.revert();
  }

  /* ==========================================================================
     5. 플러드 필 — 스캔라인 + 패턴 마스크 합성
     ========================================================================== */

  let fillCanvas = null;

  function getFillCanvas() {
    if (!fillCanvas) {
      fillCanvas = document.createElement('canvas');
      fillCanvas.width = DOC_W;
      fillCanvas.height = DOC_H;
    }
    return fillCanvas;
  }

  function floodFill(startX, startY, color, patternKey, global) {
    const w = DOC_W;
    const h = DOC_H;
    const x = startX;
    const y = startY;

    if (x < 0 || y < 0 || x >= w || y >= h) return false;

    const image = docCtx.getImageData(0, 0, w, h);
    const data = image.data;

    const start = (y * w + x) * 4;
    const tr = data[start];
    const tg = data[start + 1];
    const tb = data[start + 2];

    const matches = (i) =>
      data[i] === tr && data[i + 1] === tg && data[i + 2] === tb;

    const mask = new Uint8Array(w * h);
    let filled = 0;

    if (global) {
      for (let i = 0; i < w * h; i++) {
        if (matches(i * 4)) {
          mask[i] = 1;
          filled++;
        }
      }
    } else {
      const stack = [x, y];

      while (stack.length) {
        const py = stack.pop();
        const px = stack.pop();

        if (mask[py * w + px]) continue;
        if (!matches((py * w + px) * 4)) continue;

        let left = px;
        while (left > 0 && !mask[py * w + left - 1] && matches((py * w + left - 1) * 4)) {
          left--;
        }
        let right = px;
        while (right < w - 1 && !mask[py * w + right + 1] && matches((py * w + right + 1) * 4)) {
          right++;
        }

        let spanAbove = false;
        let spanBelow = false;

        for (let sx = left; sx <= right; sx++) {
          const index = py * w + sx;
          mask[index] = 1;
          filled++;

          if (py > 0) {
            const above = index - w;
            const hit = !mask[above] && matches(above * 4);
            if (hit && !spanAbove) stack.push(sx, py - 1);
            spanAbove = hit;
          }
          if (py < h - 1) {
            const below = index + w;
            const hit = !mask[below] && matches(below * 4);
            if (hit && !spanBelow) stack.push(sx, py + 1);
            spanBelow = hit;
          }
        }
      }
    }

    if (!filled) return false;

    const tmp = getFillCanvas();
    const tctx = tmp.getContext('2d');
    tctx.setTransform(1, 0, 0, 1, 0, 0);
    tctx.imageSmoothingEnabled = false;
    tctx.fillStyle = '#ffffff';
    tctx.fillRect(0, 0, w, h);
    tctx.fillStyle = getPattern(tctx, patternKey, color);
    tctx.fillRect(0, 0, w, h);

    const patternData = tctx.getImageData(0, 0, w, h).data;

    for (let i = 0; i < w * h; i++) {
      if (!mask[i]) continue;
      const o = i * 4;
      data[o] = patternData[o];
      data[o + 1] = patternData[o + 1];
      data[o + 2] = patternData[o + 2];
      data[o + 3] = 255;
    }

    docCtx.putImageData(image, 0, 0);
    return true;
  }

  /* ==========================================================================
     6. 도형 — 선 / 사각형 / 타원
     Shift = 제약, Alt = 패턴으로 채우기, Shift+Alt = 둘 다
     ========================================================================== */

  function snap45(x0, y0, x1, y1) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const adx = Math.abs(dx);
    const ady = Math.abs(dy);

    if (adx > ady * 2) return [x1, y0];
    if (ady > adx * 2) return [x0, y1];

    const d = Math.max(adx, ady);
    return [
      x0 + (Math.sign(dx) || 1) * d,
      y0 + (Math.sign(dy) || 1) * d,
    ];
  }

  function drawShape(ctx, kind, start, end, mods) {
    const s = getState();
    const options = mods || {};

    const x0 = start.x;
    const y0 = start.y;
    let x1 = end.x;
    let y1 = end.y;

    if (kind === 'line') {
      if (options.shift) [x1, y1] = snap45(x0, y0, x1, y1);
    } else if (options.shift) {
      const size = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      x1 = x0 + (Math.sign(x1 - x0) || 1) * size;
      y1 = y0 + (Math.sign(y1 - y0) || 1) * size;
    }

    const left = Math.min(x0, x1);
    const top = Math.min(y0, y1);
    const width = Math.abs(x1 - x0);
    const height = Math.abs(y1 - y0);

    // 홀수 굵기는 0.5px 오프셋을 줘야 1px 선이 흐려지지 않는다.
    const off = s.lineWidth % 2 === 1 ? 0.5 : 0;

    const doFill = !!options.alt && kind !== 'line';
    const doStroke = !options.alt || !!options.shift;

    ctx.save();
    ctx.lineWidth = s.lineWidth;
    ctx.strokeStyle = s.color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();

    if (kind === 'line') {
      ctx.moveTo(x0 + off, y0 + off);
      ctx.lineTo(x1 + off, y1 + off);
    } else if (kind === 'rect') {
      ctx.rect(left + off, top + off, Math.max(width, 0), Math.max(height, 0));
    } else if (kind === 'oval') {
      ctx.ellipse(
        left + width / 2,
        top + height / 2,
        Math.max(width / 2, 0.5),
        Math.max(height / 2, 0.5),
        0, 0, Math.PI * 2
      );
    }

    if (doFill) {
      ctx.fillStyle = getPattern(ctx, s.pattern, s.color);
      ctx.fill();
    }
    if (doStroke) ctx.stroke();

    ctx.restore();
  }

  /* ==========================================================================
     7. 선택 — 사각 마퀴 + 떠 있는 픽셀(float)
     ========================================================================== */

  let selDrag = null;
  let dashOffset = 0;

  function inside(box, p) {
    return (
      p.x >= box.x &&
      p.y >= box.y &&
      p.x < box.x + box.w &&
      p.y < box.y + box.h
    );
  }

  function hitSelection(p) {
    const s = getState();
    if (s.float) return inside(s.float, p);
    if (s.selection) return inside(s.selection, p);
    return false;
  }

  function dashRect(x, y, w, h) {
    if (w <= 0 || h <= 0) return;
    overlayCtx.save();
    overlayCtx.lineWidth = 1;
    overlayCtx.setLineDash([4, 4]);

    overlayCtx.lineDashOffset = -dashOffset;
    overlayCtx.strokeStyle = '#000000';
    overlayCtx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

    overlayCtx.lineDashOffset = -dashOffset + 4;
    overlayCtx.strokeStyle = '#ffffff';
    overlayCtx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

    overlayCtx.restore();
  }

  function redrawOverlay() {
    clearOverlay();
    const s = getState();
    if (s.float) {
      overlayCtx.drawImage(s.float.canvas, s.float.x, s.float.y);
      dashRect(s.float.x, s.float.y, s.float.w, s.float.h);
    } else if (s.selection) {
      dashRect(s.selection.x, s.selection.y, s.selection.w, s.selection.h);
    }
  }

  function liftSelection(copy) {
    const s = getState();
    if (!s.selection || s.float) return;

    const sel = s.selection;
    beginHistory();

    const canvas = document.createElement('canvas');
    canvas.width = sel.w;
    canvas.height = sel.h;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(docCanvas, sel.x, sel.y, sel.w, sel.h, 0, 0, sel.w, sel.h);

    if (!copy) {
      docCtx.fillStyle = '#ffffff';
      docCtx.fillRect(sel.x, sel.y, sel.w, sel.h);
    }

    setState({
      float: { canvas, x: sel.x, y: sel.y, w: sel.w, h: sel.h },
      selection: null,
    });
  }

  function dropFloat() {
    const s = getState();
    if (!s.float) return;

    const f = s.float;
    docCtx.drawImage(f.canvas, f.x, f.y);
    setState({ float: null, selection: { x: f.x, y: f.y, w: f.w, h: f.h } });
    commitHistory();
    redrawOverlay();
  }

  function commitFloat() {
    dropFloat();
  }

  function clearSelection() {
    if (getState().float) dropFloat();
    setState({ selection: null });
    redrawOverlay();
  }

  function deleteSelection() {
    const s = getState();

    if (s.float) {
      // lift 시점에 capture해 둔 스냅샷을 확정 → Undo로 원상 복구 가능
      setState({ float: null, selection: null });
      commitHistory();
      redrawOverlay();
      return;
    }

    beginHistory();
    docCtx.fillStyle = '#ffffff';
    if (s.selection) {
      docCtx.fillRect(s.selection.x, s.selection.y, s.selection.w, s.selection.h);
    } else {
      docCtx.fillRect(0, 0, DOC_W, DOC_H);
    }
    commitHistory();
    redrawOverlay();
  }

  function nudgeSelection(dx, dy) {
    const s = getState();
    if (!s.selection && !s.float) return;
    if (!s.float) liftSelection(false);
    const f = getState().float;
    if (!f) return;
    f.x += dx;
    f.y += dy;
    dropFloat();
  }

  function onSelectDown(p, ev) {
    const s = getState();

    if (s.float && inside(s.float, p)) {
      selDrag = { mode: 'move', ox: p.x, oy: p.y, fx: s.float.x, fy: s.float.y };
      return;
    }

    if (s.selection && inside(s.selection, p)) {
      liftSelection(ev.shiftKey);
      const f = getState().float;
      selDrag = { mode: 'move', ox: p.x, oy: p.y, fx: f.x, fy: f.y };
      return;
    }

    dropFloat();
    setState({ selection: null });
    selDrag = { mode: 'new', ox: p.x, oy: p.y };
    redrawOverlay();
  }

  function onSelectMove(p) {
    if (!selDrag) return;

    if (selDrag.mode === 'new') {
      const x = Math.min(selDrag.ox, p.x);
      const y = Math.min(selDrag.oy, p.y);
      const x2 = Math.max(selDrag.ox, p.x);
      const y2 = Math.max(selDrag.oy, p.y);
      setState({ selection: { x, y, w: x2 - x, h: y2 - y } });
    } else {
      const f = getState().float;
      if (!f) return;
      f.x = selDrag.fx + (p.x - selDrag.ox);
      f.y = selDrag.fy + (p.y - selDrag.oy);
    }

    redrawOverlay();
  }

  function onSelectUp() {
    if (!selDrag) return;

    if (selDrag.mode === 'move') {
      dropFloat();
    } else {
      const sel = getState().selection;
      if (!sel || sel.w < 2 || sel.h < 2) setState({ selection: null });
    }

    selDrag = null;
    redrawOverlay();
  }

  function onSelectCancel() {
    const s = getState();

    if (selDrag && selDrag.mode === 'move' && s.float) {
      // 들어올린 픽셀을 원래 자리로 되돌린다. (Escape = 드래그 취소)
      const { w, h } = s.float;
      revertHistory();
      setState({
        float: null,
        selection: { x: selDrag.fx, y: selDrag.fy, w, h },
      });
    } else {
      setState({ selection: null });
    }

    selDrag = null;
    redrawOverlay();
  }

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  function animateMarquee() {
    const s = getState();
    if (
      s.tool === 'select' &&
      (s.selection || s.float) &&
      !s.isDrawing &&
      !reduceMotion.matches
    ) {
      dashOffset = (dashOffset + 1) % 8;
      redrawOverlay();
    }
    requestAnimationFrame(animateMarquee);
  }

  /* ==========================================================================
     8. 도구
     ========================================================================== */

  let penLast = null;
  let penOffset = 0;

  const penTool = {
    onDown(p) {
      const s = getState();
      beginHistory();
      penLast = p;
      penOffset = s.lineWidth % 2 === 1 ? 0.5 : 0;

      docCtx.fillStyle = s.color;
      docCtx.beginPath();
      docCtx.arc(
        p.x + penOffset,
        p.y + penOffset,
        Math.max(s.lineWidth / 2, 0.5),
        0,
        Math.PI * 2
      );
      docCtx.fill();
    },

    onMove(p) {
      if (!penLast) return;
      const s = getState();

      docCtx.strokeStyle = s.color;
      docCtx.lineWidth = s.lineWidth;
      docCtx.lineCap = 'round';
      docCtx.lineJoin = 'round';
      docCtx.beginPath();
      docCtx.moveTo(penLast.x + penOffset, penLast.y + penOffset);
      docCtx.lineTo(p.x + penOffset, p.y + penOffset);
      docCtx.stroke();

      penLast = p;
    },

    onUp() {
      commitHistory();
      penLast = null;
    },

    onCancel() {
      revertHistory();
      penLast = null;
    },
  };

  let eraserLast = null;

  function eraserWidth() {
    const { lineWidth } = getState();
    return Math.min(Math.max(lineWidth * 4, 4), 24);
  }

  function eraserStamp(p) {
    const w = eraserWidth();
    docCtx.fillStyle = '#ffffff';
    docCtx.fillRect(
      Math.round(p.x - w / 2),
      Math.round(p.y - w / 2),
      w,
      w
    );
  }

  const eraserTool = {
    onDown(p) {
      beginHistory();
      eraserLast = p;
      eraserStamp(p);
    },

    onMove(p) {
      if (!eraserLast) return;
      const w = eraserWidth();

      docCtx.strokeStyle = '#ffffff';
      docCtx.lineWidth = w;
      docCtx.lineCap = 'square';
      docCtx.lineJoin = 'miter';
      docCtx.beginPath();
      docCtx.moveTo(eraserLast.x, eraserLast.y);
      docCtx.lineTo(p.x, p.y);
      docCtx.stroke();

      eraserLast = p;
    },

    onUp() {
      commitHistory();
      eraserLast = null;
    },

    onCancel() {
      revertHistory();
      eraserLast = null;
    },
  };

  const bucketTool = {
    // Shift+클릭 = 같은 색의 모든 영역 채우기
    onDown(p, ev) {
      const s = getState();
      beginHistory();
      const changed = floodFill(p.x, p.y, s.color, s.pattern, ev.shiftKey);
      if (changed) commitHistory();
      else getHistory().cancel();
    },
    onMove() {},
    onUp() {},
    onCancel() {},
  };

  let handStart = null;

  const handTool = {
    onDown(p, ev) {
      const stage = document.getElementById('stage');
      handStart = {
        x: ev.clientX,
        y: ev.clientY,
        left: stage.scrollLeft,
        top: stage.scrollTop,
      };
    },
    onMove(p, ev) {
      if (!handStart) return;
      const stage = document.getElementById('stage');
      stage.scrollLeft = handStart.left - (ev.clientX - handStart.x);
      stage.scrollTop = handStart.top - (ev.clientY - handStart.y);
    },
    onUp() { handStart = null; },
    onCancel() { handStart = null; },
  };

  function makeShapeTool(kind) {
    let start = null;

    return {
      onDown(p) {
        start = p;
        beginHistory();
      },
      onMove(p, ev) {
        if (!start) return;
        clearOverlay();
        drawShape(overlayCtx, kind, start, p, {
          shift: ev.shiftKey,
          alt: ev.altKey,
        });
      },
      onUp(p, ev) {
        if (!start) return;
        clearOverlay();
        drawShape(docCtx, kind, start, p, {
          shift: ev.shiftKey,
          alt: ev.altKey,
        });
        commitHistory();
        start = null;
      },
      onCancel() {
        clearOverlay();
        revertHistory();
        start = null;
      },
    };
  }

  const selectTool = {
    onDown: onSelectDown,
    onMove: onSelectMove,
    onUp: onSelectUp,
    onCancel: onSelectCancel,
  };

  const tools = {
    select: selectTool,
    hand: handTool,
    bucket: bucketTool,
    pen: penTool,
    eraser: eraserTool,
    line: makeShapeTool('line'),
    rect: makeShapeTool('rect'),
    oval: makeShapeTool('oval'),
  };

  /* ==========================================================================
     9. UI — 도구 상자
     ========================================================================== */

  const icon = (body) =>
    `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2"
          stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

  const TOOL_BUTTONS = [
    {
      id: 'select', label: '선택', key: 'V',
      svg: icon('<rect x="2.5" y="2.5" width="11" height="11" stroke-dasharray="2.2 2.2"/>'),
    },
    {
      id: 'hand', label: '손', key: 'H',
      svg: icon(`
        <path d="M5.4 8V4.3a1.1 1.1 0 0 1 2.2 0V8"/>
        <path d="M7.6 7.4V3.7a1.1 1.1 0 0 1 2.2 0v3.7"/>
        <path d="M9.8 7.8V5.3a1.1 1.1 0 0 1 2.2 0V9c0 2.4-1.7 4.2-4.1 4.2H7c-1.6 0-2.9-1.3-2.9-2.9V8a1.1 1.1 0 0 1 2.2 0v1.4"/>`),
    },
    {
      id: 'bucket', label: '페인트', key: 'G',
      svg: icon(`
        <path d="M3.1 6.3h9.8l-1.2 6.5a.9.9 0 0 1-.9.7H5.2a.9.9 0 0 1-.9-.7z"/>
        <path d="M5.6 6.3a2.4 2.4 0 0 1 4.8 0"/>
        <path d="M12.1 2.2c.7.9 1.1 1.6 1.1 2.1a1.1 1.1 0 0 1-2.2 0c0-.5.4-1.2 1.1-2.1z" fill="currentColor" stroke="none"/>`),
    },
    {
      id: 'pen', label: '펜', key: 'P',
      svg: icon(`
        <path d="M3 13l.9-3.4 7-7L13.4 5l-7 7z"/>
        <path d="M4 9.4 6.6 12"/>`),
    },
    {
      id: 'eraser', label: '지우개', key: 'E',
      svg: icon(`
        <g transform="rotate(-45 8 8)">
          <rect x="3.4" y="6" width="9.2" height="4.6" rx="0.6"/>
          <path d="M7.2 6v4.6"/>
        </g>`),
    },
    {
      id: 'line', label: '선', key: 'L',
      svg: icon('<path d="M2.8 13.2 13.2 2.8"/>'),
    },
    {
      id: 'rect', label: '사각형', key: 'R',
      svg: icon('<rect x="2.8" y="4" width="10.4" height="8"/>'),
    },
    {
      id: 'oval', label: '타원', key: 'O',
      svg: icon('<ellipse cx="8" cy="8" rx="5.2" ry="4"/>'),
    },
  ];

  function initToolbox(onSelect) {
    const grid = document.getElementById('toolGrid');

    for (const t of TOOL_BUTTONS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tool-btn';
      btn.dataset.tool = t.id;
      btn.title = `${t.label} (${t.key})`;
      btn.setAttribute('aria-label', `${t.label} (단축키 ${t.key})`);
      btn.setAttribute('aria-pressed', 'false');
      btn.innerHTML = t.svg;
      grid.appendChild(btn);
    }

    grid.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-tool]');
      if (btn) onSelect(btn.dataset.tool);
    });

    const box = document.getElementById('widthBox');

    for (const w of LINE_WIDTHS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'width-btn';
      btn.dataset.width = String(w);
      btn.title = `선 굵기 ${w}px`;
      btn.setAttribute('aria-label', `선 굵기 ${w} 픽셀`);
      btn.setAttribute('aria-pressed', 'false');

      const bar = document.createElement('span');
      bar.style.height = `${w}px`;
      btn.appendChild(bar);

      btn.addEventListener('click', () => setState({ lineWidth: w }));
      box.appendChild(btn);
    }
  }

  function syncToolbox(tool) {
    for (const btn of document.querySelectorAll('#toolGrid button[data-tool]')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.tool === tool));
    }
  }

  function syncWidths(width) {
    for (const btn of document.querySelectorAll('#widthBox button[data-width]')) {
      btn.setAttribute('aria-pressed', String(Number(btn.dataset.width) === width));
    }
  }

  /* ==========================================================================
     10. UI — 색 / 패턴 팔레트
     ========================================================================== */

  const PREVIEW_BG = '#cfcfcf';
  const patternCanvases = new Map();
  let previewColor = null;

  function paintPatternPreview(canvas, key, color) {
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = PREVIEW_BG;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(getTile(key, color), 0, 0, canvas.width, canvas.height);
  }

  function initPalettes() {
    const colorBox = document.getElementById('colorPalette');

    for (const c of COLORS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'swatch';
      btn.dataset.color = c.value;
      btn.style.background = c.value;
      btn.title = c.name;
      btn.setAttribute('aria-label', `${c.name} 잉크`);
      btn.setAttribute('aria-pressed', 'false');
      btn.addEventListener('click', () => {
        commitFloat();
        setState({ color: c.value });
      });
      colorBox.appendChild(btn);
    }

    const patternBox = document.getElementById('patternPalette');

    for (const key of PATTERN_KEYS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pattern-swatch';
      btn.dataset.pattern = key;
      btn.title = PATTERN_LABELS[key];
      btn.setAttribute('aria-label', `패턴: ${PATTERN_LABELS[key]}`);
      btn.setAttribute('aria-pressed', 'false');

      const canvas = document.createElement('canvas');
      canvas.width = 24;
      canvas.height = 24;
      btn.appendChild(canvas);
      patternBox.appendChild(btn);

      patternCanvases.set(key, canvas);

      btn.addEventListener('click', () => {
        commitFloat();
        setState({ pattern: key });
      });
    }
  }

  function syncPalettes(s) {
    if (s.color !== previewColor) {
      for (const [key, canvas] of patternCanvases) {
        paintPatternPreview(canvas, key, s.color);
      }
      previewColor = s.color;
    }

    for (const btn of document.querySelectorAll('.swatch')) {
      btn.setAttribute(
        'aria-pressed',
        String(btn.dataset.color.toUpperCase() === s.color.toUpperCase())
      );
    }

    for (const btn of document.querySelectorAll('.pattern-swatch')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.pattern === s.pattern));
    }
  }

  /* ==========================================================================
     11. UI — 메뉴
     ========================================================================== */

  function initMenus(menus) {
    const bar = document.getElementById('menubar');
    let open = null;

    function closeAll() {
      if (!open) return;
      open.popup.hidden = true;
      open.btn.setAttribute('aria-expanded', 'false');
      open = null;
    }

    function itemsOf(popup) {
      return [...popup.querySelectorAll('.menu-item')];
    }

    function focusItem(popup, index) {
      const items = itemsOf(popup);
      if (!items.length) return;
      const i = (index + items.length) % items.length;
      items[i].focus();
    }

    for (const menu of menus) {
      const wrap = document.createElement('div');
      wrap.className = 'menu';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'menu-btn';
      btn.textContent = menu.label;
      btn.setAttribute('aria-haspopup', 'true');
      btn.setAttribute('aria-expanded', 'false');

      const popup = document.createElement('div');
      popup.className = 'menu-popup';
      popup.setAttribute('role', 'menu');
      popup.hidden = true;
      popup.setAttribute('aria-label', menu.label);

      const entries = [];

      for (const item of menu.items) {
        if (item.type === 'sep') {
          const sep = document.createElement('div');
          sep.className = 'menu-sep';
          sep.setAttribute('role', 'separator');
          popup.appendChild(sep);
          continue;
        }

        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'menu-item';
        el.setAttribute('role', item.type === 'radio' ? 'menuitemradio' : 'menuitem');

        const check = document.createElement('span');
        check.className = 'check';
        check.setAttribute('aria-hidden', 'true');
        el.appendChild(check);

        if (item.dot) {
          const dot = document.createElement('span');
          dot.className = 'menu-dot';
          dot.style.background = item.dot;
          dot.setAttribute('aria-hidden', 'true');
          el.appendChild(dot);
        }

        const label = document.createElement('span');
        label.className = 'menu-label';
        label.textContent = item.label;
        el.appendChild(label);

        if (item.shortcut) {
          const sc = document.createElement('span');
          sc.className = 'shortcut';
          sc.textContent = item.shortcut;
          el.appendChild(sc);
        }

        el.addEventListener('click', () => {
          item.action();
          closeAll();
        });

        popup.appendChild(el);
        entries.push({ el, item, check });
      }

      const sync = () => {
        for (const { el, item, check } of entries) {
          const on = item.type === 'radio' && item.checked ? !!item.checked() : false;
          check.textContent = on ? '✓' : '';
          el.setAttribute('aria-checked', String(on));
        }
      };

      const openThis = () => {
        if (open && open.wrap === wrap) return;
        closeAll();
        sync();
        popup.hidden = false;
        btn.setAttribute('aria-expanded', 'true');
        open = { wrap, btn, popup, sync };
      };

      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (open && open.wrap === wrap) closeAll();
        else openThis();
      });

      btn.addEventListener('mouseenter', () => {
        if (open && open.wrap !== wrap) openThis();
      });

      btn.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          openThis();
          focusItem(popup, 0);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          openThis();
          focusItem(popup, -1);
        }
      });

      popup.addEventListener('keydown', (e) => {
        const items = itemsOf(popup);
        const index = items.indexOf(document.activeElement);

        if (e.key === 'ArrowDown') {
          e.preventDefault();
          focusItem(popup, index + 1);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          focusItem(popup, index - 1);
        } else if (e.key === 'Home') {
          e.preventDefault();
          focusItem(popup, 0);
        } else if (e.key === 'End') {
          e.preventDefault();
          focusItem(popup, -1);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          closeAll();
          btn.focus();
        } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          const buttons = [...bar.querySelectorAll('.menu-btn')];
          const current = buttons.indexOf(btn);
          const dir = e.key === 'ArrowRight' ? 1 : -1;
          const next = buttons[(current + dir + buttons.length) % buttons.length];
          next.focus();
          next.click();
        }
      });

      wrap.append(btn, popup);
      bar.appendChild(wrap);
    }

    document.addEventListener('pointerdown', (e) => {
      if (open && !open.wrap.contains(e.target)) closeAll();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && open) {
        const { btn } = open;
        e.stopPropagation();
        closeAll();
        btn.focus();
      }
    });

    window.addEventListener('blur', closeAll);
  }

  /* ==========================================================================
     12. 메인 — 이벤트 배선
     ========================================================================== */

  const ERASER_CURSOR =
    `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24'%3E%3Crect x='7.5' y='7.5' width='9' height='9' fill='white' stroke='black'/%3E%3C/svg%3E") 12 12, crosshair`;

  const CURSORS = {
    select: 'default',
    hand: 'grab',
    bucket: 'crosshair',
    pen: 'crosshair',
    eraser: ERASER_CURSOR,
    line: 'crosshair',
    rect: 'crosshair',
    oval: 'crosshair',
  };

  const TOOL_KEYS = {
    v: 'select', h: 'hand', g: 'bucket', p: 'pen',
    e: 'eraser', l: 'line', r: 'rect', o: 'oval',
  };

  let activeTool = null;
  let hover = null;
  let tempTool = null;

  function cursorFor(s) {
    if (s.tool === 'hand') return s.isDrawing ? 'grabbing' : 'grab';
    if (s.tool === 'select') {
      return hover && hitSelection(hover) ? 'move' : 'default';
    }
    return CURSORS[s.tool] || 'crosshair';
  }

  function render(s) {
    syncToolbox(s.tool);
    syncWidths(s.lineWidth);
    syncPalettes(s);
    if (overlayCanvas) overlayCanvas.style.cursor = cursorFor(s);
  }

  function setTool(id) {
    if (!tools[id]) return;
    if (getState().tool === id) return;
    if (activeTool) return;

    commitFloat();
    setState({ tool: id, selection: null, isDrawing: false });
    clearOverlay();
  }

  function onPointerDown(e) {
    if (e.button !== 0 || activeTool) return;
    const tool = tools[getState().tool];
    if (!tool) return;

    activeTool = tool;
    hover = toCanvasPoint(e);
    try { overlayCanvas.setPointerCapture(e.pointerId); } catch { /* 합성 이벤트 */ }
    e.preventDefault();

    setState({ isDrawing: true });
    tool.onDown?.(hover, e);
  }

  function onPointerMove(e) {
    hover = toCanvasPoint(e);

    if (!activeTool) {
      if (getState().tool === 'select') {
        overlayCanvas.style.cursor = hitSelection(hover) ? 'move' : 'default';
      }
      return;
    }

    const coalesced =
      typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : null;

    if (coalesced && coalesced.length) {
      for (const ev of coalesced) activeTool.onMove?.(toCanvasPoint(ev), ev);
    } else {
      activeTool.onMove?.(hover, e);
    }
  }

  function onPointerUp(e) {
    if (!activeTool) {
      if (getState().isDrawing) setState({ isDrawing: false });
      return;
    }

    const tool = activeTool;
    activeTool = null;

    try {
      tool.onUp?.(toCanvasPoint(e), e);
    } finally {
      setState({ isDrawing: false });
      try {
        if (overlayCanvas.hasPointerCapture?.(e.pointerId)) {
          overlayCanvas.releasePointerCapture(e.pointerId);
        }
      } catch { /* 합성 이벤트 */ }
    }
  }

  function onPointerCancel() {
    if (!activeTool) {
      if (getState().isDrawing) setState({ isDrawing: false });
      return;
    }

    const tool = activeTool;
    activeTool = null;

    try {
      tool.onCancel?.();
    } finally {
      setState({ isDrawing: false });
    }
  }

  function startTemporaryHand() {
    if (tempTool || activeTool) return;
    const s = getState();
    if (s.tool === 'hand') return;
    tempTool = s.tool;
    setState({ tool: 'hand' });
  }

  function endTemporaryHand() {
    if (!tempTool) return;
    const previous = tempTool;
    tempTool = null;
    setState({ tool: previous });
    redrawOverlay();
  }

  const actions = {
    newDoc() {
      if (!confirm('현재 그림을 지우고 새로 시작할까요?')) return;
      this.clearAll();
    },

    clearAll() {
      commitFloat();
      beginHistory();
      docCtx.fillStyle = '#ffffff';
      docCtx.fillRect(0, 0, DOC_W, DOC_H);
      commitHistory();
      setState({ selection: null });
      clearOverlay();
    },

    savePng() {
      commitFloat();
      const stamp = new Date()
        .toISOString()
        .slice(0, 16)
        .replace(/[:T]/g, '-');
      const link = document.createElement('a');
      link.download = `picoPaint-${stamp}.png`;
      link.href = docCanvas.toDataURL('image/png');
      document.body.appendChild(link);
      link.click();
      link.remove();
    },

    loadImage() {
      document.getElementById('fileInput').click();
    },

    undo() {
      commitFloat();
      setState({ selection: null });
      undoDoc();
      clearOverlay();
      redrawOverlay();
    },

    redo() {
      commitFloat();
      setState({ selection: null });
      redoDoc();
      clearOverlay();
    },

    deleteSel() {
      deleteSelection();
    },

    setWidth(w) {
      setState({ lineWidth: w });
    },

    setColor(value) {
      commitFloat();
      setState({ color: value });
    },
  };

  function buildMenus() {
    return [
      {
        label: 'File',
        items: [
          { label: '새 그림', shortcut: '⌘N', action: () => actions.newDoc() },
          { label: 'PNG로 저장', shortcut: '⌘S', action: () => actions.savePng() },
          { label: '이미지 불러오기…', action: () => actions.loadImage() },
        ],
      },
      {
        label: 'Edit',
        items: [
          { label: '실행 취소', shortcut: '⌘Z', action: () => actions.undo() },
          { label: '다시 실행', shortcut: '⇧⌘Z', action: () => actions.redo() },
          { type: 'sep' },
          { label: '선택 영역 지우기', shortcut: '⌫', action: () => actions.deleteSel() },
          { label: '전체 지우기', shortcut: '⌘⌫', action: () => actions.clearAll() },
        ],
      },
      {
        label: 'Style',
        items: [
          ...LINE_WIDTHS.map((w) => ({
            type: 'radio',
            label: `선 굵기 ${w}px`,
            checked: () => getState().lineWidth === w,
            action: () => actions.setWidth(w),
          })),
          { type: 'sep' },
          ...COLORS.map((c) => ({
            type: 'radio',
            label: c.name,
            dot: c.value,
            checked: () => getState().color === c.value,
            action: () => actions.setColor(c.value),
          })),
        ],
      },
    ];
  }

  function isTypingTarget(el) {
    if (!el) return false;
    return (
      el.tagName === 'INPUT' ||
      el.tagName === 'TEXTAREA' ||
      el.tagName === 'SELECT' ||
      el.isContentEditable
    );
  }

  function setWidthByStep(delta) {
    const current = getState().lineWidth;
    let index = LINE_WIDTHS.indexOf(current);
    if (index === -1) index = 0;
    index = Math.min(LINE_WIDTHS.length - 1, Math.max(0, index + delta));
    setState({ lineWidth: LINE_WIDTHS[index] });
  }

  function onKeyDown(e) {
    if (isTypingTarget(e.target)) return;
    if (e.target.closest?.('.menu-popup, .menu-btn')) return;
    // 메뉴가 열려 있으면 메뉴가 키보드를 독점한다.
    if (document.querySelector('.menu-popup:not([hidden])')) return;

    const mod = e.metaKey || e.ctrlKey;
    const key = e.key;

    if (mod) {
      if (key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) actions.redo();
        else actions.undo();
        return;
      }
      if (key.toLowerCase() === 's') {
        e.preventDefault();
        actions.savePng();
        return;
      }
      if (key.toLowerCase() === 'n') {
        e.preventDefault();
        actions.newDoc();
        return;
      }
      if (key === 'Backspace') {
        e.preventDefault();
        actions.clearAll();
        return;
      }
      return;
    }

    if (key === 'Escape') {
      if (activeTool) {
        const tool = activeTool;
        activeTool = null;
        tool.onCancel?.();
        setState({ isDrawing: false });
      } else if (getState().selection || getState().float) {
        clearSelection();
      }
      return;
    }

    if (key === 'Delete' || key === 'Backspace') {
      e.preventDefault();
      deleteSelection();
      return;
    }

    const lower = key.toLowerCase();
    if (TOOL_KEYS[lower]) {
      e.preventDefault();
      setTool(TOOL_KEYS[lower]);
      return;
    }

    if (/^[1-8]$/.test(key)) {
      const color = COLORS[Number(key) - 1];
      if (color) {
        e.preventDefault();
        actions.setColor(color.value);
      }
      return;
    }

    if (key === '[') {
      e.preventDefault();
      setWidthByStep(-1);
      return;
    }
    if (key === ']') {
      e.preventDefault();
      setWidthByStep(1);
      return;
    }

    if (key === ' ') {
      e.preventDefault();
      if (!e.repeat) startTemporaryHand();
      return;
    }

    if (key.startsWith('Arrow')) {
      if (getState().tool !== 'select') return;
      if (!getState().selection && !getState().float) return;
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      const dx = key === 'ArrowLeft' ? -step : key === 'ArrowRight' ? step : 0;
      const dy = key === 'ArrowUp' ? -step : key === 'ArrowDown' ? step : 0;
      nudgeSelection(dx, dy);
    }
  }

  function onKeyUp(e) {
    if (e.key === ' ') endTemporaryHand();
  }

  /* ==========================================================================
     13. 부트스트랩
     ========================================================================== */

  initCanvas();
  initToolbox(setTool);
  initPalettes();
  initMenus(buildMenus());

  overlayCanvas.addEventListener('pointerdown', onPointerDown);
  overlayCanvas.addEventListener('pointermove', onPointerMove);
  overlayCanvas.addEventListener('pointerup', onPointerUp);
  overlayCanvas.addEventListener('pointercancel', onPointerCancel);
  overlayCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
  overlayCanvas.addEventListener('dragstart', (e) => e.preventDefault());

  // 캔버스 밖에서 버튼을 놓쳐도 제스처가 고착되지 않도록 안전망을 둔다.
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerCancel);

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onPointerCancel);

  document.getElementById('fileInput').addEventListener('change', (e) => {
    const input = e.target;
    const file = input.files && input.files[0];
    if (!file) return;

    const url = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      commitFloat();
      beginHistory();
      docCtx.fillStyle = '#ffffff';
      docCtx.fillRect(0, 0, DOC_W, DOC_H);

      const scale = Math.min(DOC_W / img.width, DOC_H / img.height, 1);
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));

      docCtx.imageSmoothingEnabled = true;
      docCtx.drawImage(
        img,
        Math.floor((DOC_W - w) / 2),
        Math.floor((DOC_H - h) / 2),
        w, h
      );
      docCtx.imageSmoothingEnabled = false;

      commitHistory();
      setState({ selection: null });
      clearOverlay();
      URL.revokeObjectURL(url);
      input.value = '';
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      input.value = '';
    };

    img.src = url;
  });

  subscribe(render);
  render(getState());
  requestAnimationFrame(animateMarquee);

  // 교육/디버깅용 최소 핸들. 앱 동작에는 영향을 주지 않는다.
  window.PicoPaint = { getState, setState, tools, undo: undoDoc, redo: redoDoc };
})();
