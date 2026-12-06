/* MacPaint Homage — 앱 로직
 * 576×720 1비트 도큐먼트 + 8개 도구 + 명화 패턴.
 * 외부 의존성 없음. */
(function () {
  'use strict';

  var DOC_W = 576;
  var DOC_H = 720;
  var MAX_UNDO = 30;
  var ZOOMS = [1, 2, 4];

  /* ── 도큐먼트(모델) 캔버스 ───────────────── */
  var model = document.createElement('canvas');
  model.width = DOC_W;
  model.height = DOC_H;
  var mctx = model.getContext('2d', { willReadFrequently: true });
  mctx.fillStyle = '#fff';
  mctx.fillRect(0, 0, DOC_W, DOC_H);

  /* 미리보기 레이어 (도형/선택 이동) */
  var preview = document.createElement('canvas');
  preview.width = DOC_W;
  preview.height = DOC_H;
  var pctx = preview.getContext('2d');

  /* ── DOM ────────────────────────────────── */
  var view = document.getElementById('view');
  var vctx = view.getContext('2d');
  var stage = document.getElementById('stage');
  var statPos = document.getElementById('statPos');
  var statSel = document.getElementById('statSel');
  var statZoom = document.getElementById('statZoom');
  var statTool = document.getElementById('statTool');
  var statTheme = document.getElementById('statTheme');
  var optBtn = document.getElementById('optBtn');
  var undoBtn = document.getElementById('undoBtn');
  var redoBtn = document.getElementById('redoBtn');
  var fileInput = document.getElementById('fileInput');

  /* ── 상태 ────────────────────────────────── */
  var state = {
    tool: 'pen',
    pattern: 'checker50',
    shapeFill: false,
    eraserSize: 1,
    zoom: 1,
    selection: null,
    theme: null,
    paper: '#fff',
    ink: '#000',
  };

  var undoStack = [];
  var redoStack = [];
  var drag = null;
  var spaceDown = false;
  var altDown = false;
  var antOffset = 0;

  var PATTERN_BY_ID = new Map(PATTERNS.map(function (p) { return [p.id, p]; }));

  /* ── 유틸 ────────────────────────────────── */
  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function isFilled() {
    return state.shapeFill !== altDown;
  }

  /* Bresenham: plot(x, y) 콜백으로 픽셀 찍기 */
  function bresenham(x0, y0, x1, y1, plot) {
    var dx = Math.abs(x1 - x0);
    var sx = x0 < x1 ? 1 : -1;
    var dy = -Math.abs(y1 - y0);
    var sy = y0 < y1 ? 1 : -1;
    var err = dx + dy;
    for (;;) {
      plot(x0, y0);
      if (x0 === x1 && y0 === y1) break;
      var e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }

  /* 1비트 패턴 비트맵 (패턴별 w×h). invert=true 면 먹/종이 반전 */
  var patternImages = new Map();
  function patternImage(id, invert) {
    var key = id + (invert ? ':i' : '');
    if (patternImages.has(key)) return patternImages.get(key);
    var p = PATTERN_BY_ID.get(id);
    var c = document.createElement('canvas');
    c.width = p.w;
    c.height = p.h;
    var x = c.getContext('2d');
    var img = x.createImageData(p.w, p.h);
    for (var yy = 0; yy < p.h; yy++) {
      for (var xx = 0; xx < p.w; xx++) {
        var on = p.rows[yy][xx] === '1';
        if (invert) on = !on;
        var v = on ? 0 : 255;
        var k = (yy * p.w + xx) * 4;
        img.data[k] = v;
        img.data[k + 1] = v;
        img.data[k + 2] = v;
        img.data[k + 3] = 255;
      }
    }
    x.putImageData(img, 0, 0);
    patternImages.set(key, c);
    return c;
  }

  /* 캔버스 컨텍스트별 CanvasPattern 캐시 (다크 테마면 반전) */
  var patCache = new WeakMap();
  function patternFor(ctx, id) {
    var invert = state.ink === '#fff';
    var key = id + (invert ? ':i' : '');
    var m = patCache.get(ctx);
    if (!m) {
      m = new Map();
      patCache.set(ctx, m);
    }
    if (m.has(key)) return m.get(key);
    var pat = ctx.createPattern(patternImage(id, invert), 'repeat');
    m.set(key, pat);
    return pat;
  }

  function inkVal() { return state.ink === '#fff' ? 255 : 0; }
  function paperVal() { return state.paper === '#fff' ? 255 : 0; }

  /* ── 렌더링 ──────────────────────────────── */
  function render() {
    var z = state.zoom;
    var W = DOC_W * z;
    var H = DOC_H * z;

    vctx.imageSmoothingEnabled = false;
    vctx.clearRect(0, 0, W, H);
    vctx.drawImage(model, 0, 0, W, H);

    pctx.clearRect(0, 0, DOC_W, DOC_H);
    if (drag) {
      if (drag.type === 'shape') {
        drawShape(pctx, drag.tool, drag.start, drag.end, isFilled());
      } else if (drag.type === 'select' && drag.mode === 'move' && state.selection) {
        pctx.imageSmoothingEnabled = false;
        pctx.drawImage(drag.float, state.selection.x, state.selection.y);
      }
    }
    vctx.drawImage(preview, 0, 0, W, H);

    drawMarquee();
    updateSelectionStatus();
  }

  function drawMarquee() {
    var s = state.selection;
    if (!s || s.w < 1 || s.h < 1) return;
    var z = state.zoom;
    var x = Math.round(s.x * z) + 0.5;
    var y = Math.round(s.y * z) + 0.5;
    var w = Math.round(s.w * z);
    var h = Math.round(s.h * z);
    vctx.save();
    vctx.lineWidth = 1;
    vctx.setLineDash([4, 4]);
    vctx.strokeStyle = '#fff';
    vctx.lineDashOffset = -antOffset;
    vctx.strokeRect(x, y, w, h);
    vctx.strokeStyle = '#000';
    vctx.lineDashOffset = -antOffset + 4;
    vctx.strokeRect(x, y, w, h);
    vctx.restore();
  }

  /* ── 도형 그리기 (도큐먼트 좌표계) ───────── */
  function drawShape(ctx, tool, a, b, filled) {
    if (tool === 'line') {
      ctx.fillStyle = state.ink;
      bresenham(a.x, a.y, b.x, b.y, function (x, y) { ctx.fillRect(x, y, 1, 1); });
      return;
    }

    var left = Math.min(a.x, b.x);
    var right = Math.max(a.x, b.x);
    var top = Math.min(a.y, b.y);
    var bottom = Math.max(a.y, b.y);

    if (tool === 'rect') {
      if (filled) {
        ctx.fillStyle = patternFor(ctx, state.pattern);
        ctx.fillRect(left, top, right - left + 1, bottom - top + 1);
      } else {
        ctx.fillStyle = state.ink;
        ctx.fillRect(left, top, right - left + 1, 1);
        ctx.fillRect(left, bottom, right - left + 1, 1);
        ctx.fillRect(left, top, 1, bottom - top + 1);
        ctx.fillRect(right, top, 1, bottom - top + 1);
      }
      return;
    }

    if (tool === 'ellipse') {
      var cx = (left + right) / 2;
      var cy = (top + bottom) / 2;
      var rx = Math.max((right - left) / 2, 0.5);
      var ry = Math.max((bottom - top) / 2, 0.5);

      if (filled) {
        ctx.fillStyle = patternFor(ctx, state.pattern);
        for (var y = Math.ceil(top); y <= Math.floor(bottom); y++) {
          var dy = (y - cy) / ry;
          if (Math.abs(dy) > 1) continue;
          var dx = rx * Math.sqrt(1 - dy * dy);
          var xa = Math.round(cx - dx);
          var xb = Math.round(cx + dx);
          ctx.fillRect(xa, y, xb - xa + 1, 1);
        }
      } else {
        ctx.fillStyle = state.ink;
        var steps = Math.max(12, Math.ceil(Math.PI * (rx + ry) * 1.2));
        var px = null;
        var py = null;
        for (var i = 0; i <= steps; i++) {
          var t = (i / steps) * Math.PI * 2;
          var ex = Math.round(cx + rx * Math.cos(t));
          var ey = Math.round(cy + ry * Math.sin(t));
          if (px === null) {
            ctx.fillRect(ex, ey, 1, 1);
          } else {
            bresenham(px, py, ex, ey, function (xx, yy) { ctx.fillRect(xx, yy, 1, 1); });
          }
          px = ex;
          py = ey;
        }
      }
    }
  }

  /* ── 페인트(버킷) ────────────────────────── */
  function floodFill(sx, sy) {
    if (sx < 0 || sy < 0 || sx >= DOC_W || sy >= DOC_H) return;
    var img = mctx.getImageData(0, 0, DOC_W, DOC_H);
    var d = img.data;
    var start = sy * DOC_W + sx;
    var target = d[start * 4] > 127 ? 1 : 0;
    var pat = PATTERN_BY_ID.get(state.pattern);
    var pw = pat.w;
    var ph = pat.h;
    var rows = pat.rows;

    var visited = new Uint8Array(DOC_W * DOC_H);
    var stack = new Int32Array(DOC_W * DOC_H);
    var sp = 0;
    visited[start] = 1;
    stack[sp++] = start;

    while (sp > 0) {
      var i = stack[--sp];
      var x = i % DOC_W;
      var y = (i - x) / DOC_W;

      var on = rows[y % ph][x % pw] === '1';
      var v = on ? inkVal() : paperVal();
      var k = i * 4;
      d[k] = v;
      d[k + 1] = v;
      d[k + 2] = v;
      d[k + 3] = 255;

      if (x > 0) {
        var j1 = i - 1;
        if (!visited[j1] && (d[j1 * 4] > 127 ? 1 : 0) === target) { visited[j1] = 1; stack[sp++] = j1; }
      }
      if (x < DOC_W - 1) {
        var j2 = i + 1;
        if (!visited[j2] && (d[j2 * 4] > 127 ? 1 : 0) === target) { visited[j2] = 1; stack[sp++] = j2; }
      }
      if (y > 0) {
        var j3 = i - DOC_W;
        if (!visited[j3] && (d[j3 * 4] > 127 ? 1 : 0) === target) { visited[j3] = 1; stack[sp++] = j3; }
      }
      if (y < DOC_H - 1) {
        var j4 = i + DOC_W;
        if (!visited[j4] && (d[j4 * 4] > 127 ? 1 : 0) === target) { visited[j4] = 1; stack[sp++] = j4; }
      }
    }
    mctx.putImageData(img, 0, 0);
  }

  /* ── 실행 취소 / 다시 실행 ───────────────── */
  function snapshot() {
    return {
      img: mctx.getImageData(0, 0, DOC_W, DOC_H),
      theme: state.theme,
      paper: state.paper,
      ink: state.ink,
    };
  }

  function restoreSnapshot(s) {
    mctx.putImageData(s.img, 0, 0);
    setThemeState(s.theme, s.paper, s.ink);
  }

  function pushUndo() {
    undoStack.push(snapshot());
    if (undoStack.length > MAX_UNDO) undoStack.shift();
    redoStack.length = 0;
    syncUndoButtons();
  }

  function undo() {
    if (!undoStack.length) return;
    redoStack.push(snapshot());
    restoreSnapshot(undoStack.pop());
    state.selection = null;
    syncUndoButtons();
    render();
  }

  function redo() {
    if (!redoStack.length) return;
    undoStack.push(snapshot());
    restoreSnapshot(redoStack.pop());
    state.selection = null;
    syncUndoButtons();
    render();
  }

  function syncUndoButtons() {
    undoBtn.disabled = undoStack.length === 0;
    redoBtn.disabled = redoStack.length === 0;
  }

  /* ── 좌표 변환 ───────────────────────────── */
  function docPoint(e) {
    var r = view.getBoundingClientRect();
    var x = Math.floor((e.clientX - r.left) / state.zoom);
    var y = Math.floor((e.clientY - r.top) / state.zoom);
    return { x: clamp(x, 0, DOC_W - 1), y: clamp(y, 0, DOC_H - 1) };
  }

  function constrain(tool, a, b) {
    if (tool === 'line') {
      var dx = b.x - a.x;
      var dy = b.y - a.y;
      var ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
      var len = Math.hypot(dx, dy);
      return {
        x: clamp(Math.round(a.x + Math.cos(ang) * len), 0, DOC_W - 1),
        y: clamp(Math.round(a.y + Math.sin(ang) * len), 0, DOC_H - 1),
      };
    }
    var ddx = b.x - a.x;
    var ddy = b.y - a.y;
    var s = Math.max(Math.abs(ddx), Math.abs(ddy));
    return {
      x: clamp(a.x + (ddx < 0 ? -s : s), 0, DOC_W - 1),
      y: clamp(a.y + (ddy < 0 ? -s : s), 0, DOC_H - 1),
    };
  }

  /* ── 입력 ────────────────────────────────── */
  function eraseAt(p) {
    var s = state.eraserSize;
    var off = s === 1 ? 0 : Math.floor(s / 2);
    mctx.fillStyle = state.paper;
    mctx.fillRect(p.x - off, p.y - off, s, s);
  }

  function startPan(e) {
    drag = { type: 'pan', lx: e.clientX, ly: e.clientY };
    view.classList.add('grabbing');
  }

  view.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    try { view.setPointerCapture(e.pointerId); } catch (_) { /* 합성 이벤트 등 */ }

    var p = docPoint(e);
    var tool = spaceDown ? 'hand' : state.tool;

    if (tool === 'hand') {
      startPan(e);
      return;
    }

    if (tool === 'pen') {
      pushUndo();
      mctx.fillStyle = state.ink;
      mctx.fillRect(p.x, p.y, 1, 1);
      drag = { type: 'pen', last: p };
      render();
      return;
    }

    if (tool === 'eraser') {
      pushUndo();
      eraseAt(p);
      drag = { type: 'eraser', last: p };
      render();
      return;
    }

    if (tool === 'bucket') {
      pushUndo();
      floodFill(p.x, p.y);
      render();
      return;
    }

    if (tool === 'line' || tool === 'rect' || tool === 'ellipse') {
      drag = { type: 'shape', tool: tool, start: p, end: p };
      render();
      return;
    }

    if (tool === 'select') {
      var s = state.selection;
      if (s && s.w >= 1 && s.h >= 1 &&
          p.x >= s.x && p.x < s.x + s.w && p.y >= s.y && p.y < s.y + s.h) {
        pushUndo();
        var f = document.createElement('canvas');
        f.width = s.w;
        f.height = s.h;
        f.getContext('2d').drawImage(model, s.x, s.y, s.w, s.h, 0, 0, s.w, s.h);
        mctx.fillStyle = state.paper;
        mctx.fillRect(s.x, s.y, s.w, s.h);
        drag = {
          type: 'select', mode: 'move', float: f, start: p,
          base: { x: s.x, y: s.y }, w: s.w, h: s.h,
        };
      } else {
        drag = { type: 'select', mode: 'marquee', start: p };
        state.selection = { x: p.x, y: p.y, w: 0, h: 0 };
      }
      render();
      return;
    }
  });

  view.addEventListener('pointermove', function (e) {
    var p = docPoint(e);

    if (drag) {
      if (drag.type === 'pan') {
        stage.scrollLeft -= e.clientX - drag.lx;
        stage.scrollTop -= e.clientY - drag.ly;
        drag.lx = e.clientX;
        drag.ly = e.clientY;
      } else if (drag.type === 'pen') {
        mctx.fillStyle = state.ink;
        bresenham(drag.last.x, drag.last.y, p.x, p.y, function (x, y) {
          mctx.fillRect(x, y, 1, 1);
        });
        drag.last = p;
        render();
      } else if (drag.type === 'eraser') {
        bresenham(drag.last.x, drag.last.y, p.x, p.y, function (x, y) {
          eraseAt({ x: x, y: y });
        });
        drag.last = p;
        render();
      } else if (drag.type === 'shape') {
        drag.end = e.shiftKey ? constrain(drag.tool, drag.start, p) : p;
        render();
      } else if (drag.type === 'select') {
        if (drag.mode === 'marquee') {
          var x1 = clamp(Math.min(drag.start.x, p.x), 0, DOC_W);
          var y1 = clamp(Math.min(drag.start.y, p.y), 0, DOC_H);
          var x2 = clamp(Math.max(drag.start.x, p.x), 0, DOC_W);
          var y2 = clamp(Math.max(drag.start.y, p.y), 0, DOC_H);
          state.selection = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
        } else {
          state.selection = {
            x: drag.base.x + (p.x - drag.start.x),
            y: drag.base.y + (p.y - drag.start.y),
            w: drag.w,
            h: drag.h,
          };
        }
        render();
      }
    }

    updatePos(p);
  });

  function endDrag(e) {
    if (!drag) return;
    var d = drag;
    drag = null;
    view.classList.remove('grabbing');

    if (d.type === 'shape') {
      pushUndo();
      drawShape(mctx, d.tool, d.start, d.end, isFilled());
    } else if (d.type === 'select' && d.mode === 'move') {
      if (state.selection) {
        mctx.drawImage(d.float, state.selection.x, state.selection.y);
      }
    } else if (d.type === 'select' && d.mode === 'marquee') {
      if (state.selection && (state.selection.w < 1 || state.selection.h < 1)) {
        state.selection = null;
      }
    }
    render();
  }

  view.addEventListener('pointerup', endDrag);
  view.addEventListener('pointercancel', endDrag);

  /* ── 선택 삭제 ───────────────────────────── */
  function deleteSelection() {
    var s = state.selection;
    if (!s) return;
    pushUndo();
    mctx.fillStyle = state.paper;
    mctx.fillRect(s.x, s.y, s.w, s.h);
    render();
  }

  /* ── 상태 표시 ───────────────────────────── */
  function updatePos(p) {
    statPos.textContent =
      'x: ' + String(p.x).padStart(3, '0') + '  y: ' + String(p.y).padStart(3, '0');
  }

  function updateSelectionStatus() {
    var s = state.selection;
    statSel.textContent = s && s.w >= 1 && s.h >= 1 ? '선택: ' + s.w + '×' + s.h : '';
  }

  /* ── 도구 / 패턴 선택 ────────────────────── */
  var TOOLS = [
    {
      id: 'select', name: '선택', key: 'V',
      icon: '<rect x="3.5" y="3.5" width="17" height="17" stroke-dasharray="3 2.6"/>',
    },
    {
      id: 'hand', name: '손', key: 'H',
      icon: '<path d="M8.5 12.5V7a1.4 1.4 0 0 1 2.8 0v4.5"/>' +
        '<path d="M11.3 11.5V5.6a1.4 1.4 0 0 1 2.8 0v5.9"/>' +
        '<path d="M14.1 11.5V7.4a1.4 1.4 0 0 1 2.8 0v7.2a5 5 0 0 1-5 5h-.9a4.4 4.4 0 0 1-4.4-4.4v-2.5a1.4 1.4 0 0 1 2.8 0v1.8"/>',
    },
    {
      id: 'bucket', name: '페인트', key: 'G',
      icon: '<path d="M5 10.5l6-6 6.6 6.6-6 6a1.6 1.6 0 0 1-2.2 0L5 12.7a1.6 1.6 0 0 1 0-2.2z"/>' +
        '<path d="M18.6 14c1 1.5 1.5 2.4 1.5 3.1a1.5 1.5 0 0 1-3 0c0-.7.5-1.6 1.5-3.1z"/>',
    },
    {
      id: 'pen', name: '펜', key: 'P',
      icon: '<path d="M4 20l1.1-4.4L15.9 4.8a2 2 0 0 1 2.8 0l.5.5a2 2 0 0 1 0 2.8L8.4 18.9 4 20z"/>' +
        '<path d="M14.2 6.5l3.3 3.3"/>',
    },
    {
      id: 'eraser', name: '지우개', key: 'E',
      icon: '<g transform="rotate(-45 12 12)"><rect x="6.5" y="8.5" width="11" height="7"/><path d="M6.5 12h11"/></g>',
    },
    {
      id: 'line', name: '직선', key: 'L',
      icon: '<path d="M5 19L19 5"/>',
    },
    {
      id: 'rect', name: '사각형', key: 'R',
      icon: '<rect x="4" y="6" width="16" height="12"/>',
    },
    {
      id: 'ellipse', name: '타원', key: 'O',
      icon: '<ellipse cx="12" cy="12" rx="8" ry="6"/>',
    },
  ];

  function updateCursor() {
    var tool = spaceDown ? 'hand' : state.tool;
    if (tool === 'hand') view.style.cursor = 'grab';
    else if (tool === 'bucket') view.style.cursor = 'cell';
    else view.style.cursor = 'crosshair';
  }

  function setTool(id) {
    state.tool = id;
    if (id !== 'select') state.selection = null;
    var btns = document.querySelectorAll('.tool');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('active', btns[i].dataset.tool === id);
    }
    var t = TOOLS.filter(function (x) { return x.id === id; })[0];
    statTool.textContent = '도구: ' + t.name;
    updateCursor();
    updateOption();
    render();
  }

  function setPattern(id) {
    state.pattern = id;
    var btns = document.querySelectorAll('.swatch');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('active', btns[i].dataset.pattern === id);
    }
  }

  function selectPatternByIndex(i) {
    if (i < 0 || i >= PATTERNS.length) return;
    setPattern(PATTERNS[i].id);
  }

  function updateOption() {
    var t = state.tool;
    if (t === 'rect' || t === 'ellipse') {
      optBtn.hidden = false;
      optBtn.textContent = '채움: ' + (isFilled() ? '켬' : '끔');
    } else if (t === 'eraser') {
      optBtn.hidden = false;
      optBtn.textContent = '지우개: ' + state.eraserSize + 'px';
    } else {
      optBtn.hidden = true;
    }
  }

  /* ── 팔레트 구축 ─────────────────────────── */
  (function buildTools() {
    var pal = document.getElementById('toolPalette');
    TOOLS.forEach(function (t) {
      var b = document.createElement('button');
      b.className = 'tool';
      b.dataset.tool = t.id;
      b.title = t.name + ' (' + t.key + ')';
      b.setAttribute('aria-label', t.name);
      b.innerHTML =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
        'stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" ' +
        'aria-hidden="true">' + t.icon + '</svg>';
      b.addEventListener('click', function () { setTool(t.id); });
      pal.appendChild(b);
    });
  })();

  (function buildPatterns() {
    var pal = document.getElementById('patternPalette');

    function addLabel(text) {
      var s = document.createElement('span');
      s.className = 'pal-label';
      s.textContent = text;
      pal.appendChild(s);
    }

    function addSwatch(p) {
      var b = document.createElement('button');
      b.className = 'swatch';
      b.dataset.pattern = p.id;
      b.title = p.name + (p.artist ? ' — ' + p.artist : '');
      b.setAttribute('aria-label', p.name);
      var isArt = p.group === 'art';
      var boxH = isArt ? 54 : 34;
      var boxW = isArt ? Math.round(p.w * (boxH / p.h)) : 34;
      b.style.width = boxW + 'px';
      b.style.height = boxH + 'px';
      var c = document.createElement('canvas');
      c.width = p.w;
      c.height = p.h;
      var x = c.getContext('2d');
      x.imageSmoothingEnabled = false;
      x.drawImage(patternImage(p.id), 0, 0);
      b.appendChild(c);
      b.addEventListener('click', function () { setPattern(p.id); });
      pal.appendChild(b);
    }

    addLabel('기본');
    PATTERNS.filter(function (p) { return p.group === 'basic'; }).forEach(addSwatch);

    var div = document.createElement('span');
    div.className = 'divider';
    div.setAttribute('aria-hidden', 'true');
    pal.appendChild(div);

    addLabel('명화');
    PATTERNS.filter(function (p) { return p.group === 'art'; }).forEach(addSwatch);
  })();

  /* ── 줌 ──────────────────────────────────── */
  function resizeView() {
    var z = state.zoom;
    var w = DOC_W * z;
    var h = DOC_H * z;
    view.width = w;
    view.height = h;
    view.style.width = w + 'px';
    view.style.height = h + 'px';
    statZoom.textContent = z * 100 + '%';
  }

  function centerView() {
    stage.scrollLeft = Math.max(0, (stage.scrollWidth - stage.clientWidth) / 2);
    stage.scrollTop = Math.max(0, (stage.scrollHeight - stage.clientHeight) / 2);
  }

  function applyZoom(z) {
    if (z === state.zoom) return;
    state.zoom = z;
    resizeView();
    render();
    requestAnimationFrame(centerView);
  }

  function zoomBy(dir) {
    var i = ZOOMS.indexOf(state.zoom);
    if (i < 0) i = 0;
    var ni = clamp(i + dir, 0, ZOOMS.length - 1);
    applyZoom(ZOOMS[ni]);
  }

  /* ── 파일 ────────────────────────────────── */
  function ditherImageData(imgData) {
    var data = imgData.data;
    var width = imgData.width;
    var height = imgData.height;
    var g = new Float32Array(width * height);
    var i;
    var j;
    for (i = 0, j = 0; i < g.length; i++, j += 4) {
      g[i] = 0.299 * data[j] + 0.587 * data[j + 1] + 0.114 * data[j + 2];
    }
    function at(x, y) { return y * width + x; }
    for (var y = 0; y < height; y++) {
      for (var x = 0; x < width; x++) {
        var idx = at(x, y);
        var nv = g[idx] < 128 ? 0 : 255;
        var err = g[idx] - nv;
        g[idx] = nv;
        if (x + 1 < width) g[at(x + 1, y)] += err * 7 / 16;
        if (y + 1 < height) {
          if (x > 0) g[at(x - 1, y + 1)] += err * 3 / 16;
          g[at(x, y + 1)] += err * 5 / 16;
          if (x + 1 < width) g[at(x + 1, y + 1)] += err * 1 / 16;
        }
      }
    }
    for (i = 0, j = 0; i < g.length; i++, j += 4) {
      var v = g[i] < 128 ? 0 : 255;
      data[j] = v;
      data[j + 1] = v;
      data[j + 2] = v;
      data[j + 3] = 255;
    }
  }

  function loadImage(img) {
    var tmp = document.createElement('canvas');
    tmp.width = DOC_W;
    tmp.height = DOC_H;
    var tctx = tmp.getContext('2d');
    tctx.fillStyle = '#fff';
    tctx.fillRect(0, 0, DOC_W, DOC_H);

    var scale = Math.min(DOC_W / img.width, DOC_H / img.height);
    var w = Math.max(1, Math.round(img.width * scale));
    var h = Math.max(1, Math.round(img.height * scale));
    tctx.imageSmoothingEnabled = true;
    tctx.drawImage(img, Math.round((DOC_W - w) / 2), Math.round((DOC_H - h) / 2), w, h);

    var imgData = tctx.getImageData(0, 0, DOC_W, DOC_H);
    ditherImageData(imgData);

    pushUndo();
    mctx.putImageData(imgData, 0, 0);
    setThemeState('photo', '#fff', '#000');
    state.selection = null;
    render();
  }

  fileInput.addEventListener('change', function (e) {
    var f = e.target.files && e.target.files[0];
    if (!f) return;
    var img = new Image();
    img.onload = function () {
      loadImage(img);
      URL.revokeObjectURL(img.src);
    };
    img.src = URL.createObjectURL(f);
    e.target.value = '';
  });

  document.getElementById('saveBtn').addEventListener('click', function () {
    model.toBlob(function (blob) {
      if (!blob) return;
      var a = document.createElement('a');
      var url = URL.createObjectURL(blob);
      a.href = url;
      a.download = 'macpaint-homage.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    }, 'image/png');
  });

  document.getElementById('openBtn').addEventListener('click', function () {
    fileInput.click();
  });

  document.getElementById('newBtn').addEventListener('click', function () {
    pushUndo();
    applyTheme(pickRandomTheme());
  });

  undoBtn.addEventListener('click', undo);
  redoBtn.addEventListener('click', redo);
  document.getElementById('zoomIn').addEventListener('click', function () { zoomBy(1); });
  document.getElementById('zoomOut').addEventListener('click', function () { zoomBy(-1); });

  optBtn.addEventListener('click', function () {
    var t = state.tool;
    if (t === 'rect' || t === 'ellipse') {
      state.shapeFill = !state.shapeFill;
    } else if (t === 'eraser') {
      state.eraserSize = state.eraserSize === 1 ? 4 : state.eraserSize === 4 ? 8 : 1;
    }
    updateOption();
  });

  stage.addEventListener('wheel', function (e) {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    zoomBy(e.deltaY < 0 ? 1 : -1);
  }, { passive: false });

  /* ── 키보드 ──────────────────────────────── */
  var TOOL_KEYS = {
    v: 'select', h: 'hand', g: 'bucket', p: 'pen',
    e: 'eraser', l: 'line', r: 'rect', o: 'ellipse',
  };

  window.addEventListener('keydown', function (e) {
    var tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.code === 'Space') {
      e.preventDefault();
      if (!spaceDown) { spaceDown = true; updateCursor(); }
      return;
    }

    var mod = e.metaKey || e.ctrlKey;
    var key = e.key.toLowerCase();

    if (mod && key === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo(); else undo();
      return;
    }

    if (e.key === 'Escape') {
      if (state.selection) { state.selection = null; render(); }
      return;
    }

    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (state.selection) { e.preventDefault(); deleteSelection(); }
      return;
    }

    if (e.key === 'Alt') {
      altDown = true;
      updateOption();
      return;
    }

    if (mod) return;

    if (TOOL_KEYS[key]) {
      setTool(TOOL_KEYS[key]);
      return;
    }

    if (/^[1-9]$/.test(e.key)) {
      selectPatternByIndex(parseInt(e.key, 10) - 1);
      return;
    }
    if (e.key === '0') {
      selectPatternByIndex(9);
    }
  });

  window.addEventListener('keyup', function (e) {
    if (e.code === 'Space') {
      spaceDown = false;
      updateCursor();
    }
    if (e.key === 'Alt') {
      altDown = false;
      updateOption();
    }
  });

  window.addEventListener('blur', function () {
    spaceDown = false;
    altDown = false;
    updateCursor();
    updateOption();
  });

  /* ── 선택 개미행렬 애니메이션 ─────────────── */
  setInterval(function () {
    if (state.selection) {
      antOffset = (antOffset + 1) % 8;
      render();
    }
  }, 140);

  /* ── 도화지 테마 ─────────────────────────── */
  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var BAYER8 = [
    [0, 32, 8, 40, 2, 34, 10, 42],
    [48, 16, 56, 24, 50, 18, 58, 26],
    [12, 44, 4, 36, 14, 46, 6, 38],
    [60, 28, 52, 20, 62, 30, 54, 22],
    [3, 35, 11, 43, 1, 33, 9, 41],
    [51, 19, 59, 27, 49, 17, 57, 25],
    [15, 47, 7, 39, 13, 45, 5, 37],
    [63, 31, 55, 23, 61, 29, 53, 21],
  ];

  function hash2(x, y, seed) {
    var h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 69069);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }

  /* 부드러운 저주파 노이즈 (콘크리트/칠판 얼룩용) */
  function valueNoise(x, y, scale, seed) {
    var fx = x / scale;
    var fy = y / scale;
    var x0 = Math.floor(fx);
    var y0 = Math.floor(fy);
    var tx = fx - x0;
    var ty = fy - y0;
    tx = tx * tx * (3 - 2 * tx);
    ty = ty * ty * (3 - 2 * ty);
    var a = hash2(x0, y0, seed);
    var b = hash2(x0 + 1, y0, seed);
    var c = hash2(x0, y0 + 1, seed);
    var e = hash2(x0 + 1, y0 + 1, seed);
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + e * tx) * ty;
  }

  function arcPixels(ctx, cx, cy, r, a0, a1, color, t) {
    ctx.fillStyle = color;
    var steps = Math.max(8, Math.ceil(r * Math.abs(a1 - a0)));
    var px = null;
    var py = null;
    for (var i = 0; i <= steps; i++) {
      var a = a0 + (a1 - a0) * (i / steps);
      var x = Math.round(cx + r * Math.cos(a));
      var y = Math.round(cy + r * Math.sin(a));
      if (px === null) {
        ctx.fillRect(x, y, t, t);
      } else {
        bresenham(px, py, x, y, function (xx, yy) { ctx.fillRect(xx, yy, t, t); });
      }
      px = x;
      py = y;
    }
  }

  /* 투명 배경 위에 점을 찍는 반복 패턴 */
  function specklePattern(ctx, size, count, color) {
    var c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    var x = c.getContext('2d');
    x.fillStyle = color;
    var rnd = mulberry32(0x9e3779b9 ^ (size * 73856093) ^ (count * 19349663));
    for (var i = 0; i < count; i++) {
      x.fillRect((rnd() * size) | 0, (rnd() * size) | 0, 1, 1);
    }
    return ctx.createPattern(c, 'repeat');
  }

  function fillCircle(ctx, cx, cy, r, color) {
    ctx.fillStyle = color;
    for (var dy = -r; dy <= r; dy++) {
      var dx = Math.floor(Math.sqrt(r * r - dy * dy));
      ctx.fillRect(cx - dx, cy + dy, dx * 2 + 1, 1);
    }
  }

  function strokeCircle(ctx, cx, cy, r, color, t) {
    ctx.fillStyle = color;
    var x = r;
    var y = 0;
    var err = 1 - r;
    while (x >= y) {
      var pts = [[x, y], [y, x], [-y, x], [-x, y], [-x, -y], [-y, -x], [y, -x], [x, -y]];
      for (var i = 0; i < 8; i++) {
        ctx.fillRect(cx + pts[i][0], cy + pts[i][1], t, t);
      }
      y++;
      if (err < 0) {
        err += 2 * y + 1;
      } else {
        x--;
        err += 2 * (y - x) + 1;
      }
    }
  }

  /* ── 퍼즐: 지그소 커브 ───────────────────── */
  function jigsawBump(t, amp) {
    var u = (t - 0.5) / 0.13;
    return amp * Math.exp(-u * u * 1.9);
  }

  function jigsawEdgePoints(edge, amp) {
    var pts = [];
    var i;
    var n;
    var t;
    if (edge.type === 'v') {
      n = Math.max(2, Math.round(edge.y1 - edge.y0));
      for (i = 0; i <= n; i++) {
        t = i / n;
        pts.push([
          Math.round(edge.x + edge.dir * jigsawBump(t, amp)),
          Math.round(edge.y0 + t * (edge.y1 - edge.y0)),
        ]);
      }
    } else {
      n = Math.max(2, Math.round(edge.x1 - edge.x0));
      for (i = 0; i <= n; i++) {
        t = i / n;
        pts.push([
          Math.round(edge.x0 + t * (edge.x1 - edge.x0)),
          Math.round(edge.y + edge.dir * jigsawBump(t, amp)),
        ]);
      }
    }
    return pts;
  }

  function strokeJigsaw(ctx, pts, ox, oy, thick, color, ditherMod) {
    ctx.fillStyle = color;
    var prev = null;
    for (var i = 0; i < pts.length; i++) {
      var x = pts[i][0] + ox;
      var y = pts[i][1] + oy;
      if (!ditherMod || ((x + y) % ditherMod) === 0) ctx.fillRect(x, y, thick, thick);
      if (prev) {
        bresenham(prev[0], prev[1], x, y, function (xx, yy) {
          if (!ditherMod || ((xx + yy) % ditherMod) === 0) ctx.fillRect(xx, yy, thick, thick);
        });
      }
      prev = [x, y];
    }
  }

  function diamond(ctx, cx, cy, r, color) {
    ctx.fillStyle = color;
    for (var dy = -r; dy <= r; dy++) {
      var w = r - Math.abs(dy);
      ctx.fillRect(cx - w, cy + dy, w * 2 + 1, 1);
    }
  }

  function themeFrame(ctx) {
    var W = DOC_W;
    var H = DOC_H;
    var ink = '#000';
    var paper = '#fff';

    ctx.fillStyle = ink;
    ctx.fillRect(0, 0, W, 24);
    ctx.fillRect(0, H - 24, W, 24);
    ctx.fillRect(0, 0, 24, H);
    ctx.fillRect(W - 24, 0, 24, H);

    // 금박 비드 장식
    for (var bx = 34; bx < W - 22; bx += 34) {
      diamond(ctx, bx, 12, 5, paper);
      diamond(ctx, bx, H - 12, 5, paper);
    }
    for (var by = 34; by < H - 22; by += 34) {
      diamond(ctx, 12, by, 5, paper);
      diamond(ctx, W - 12, by, 5, paper);
    }

    // 마이터 이음선
    ctx.fillStyle = paper;
    var diag = function (x0, y0, x1, y1) {
      bresenham(x0, y0, x1, y1, function (xx, yy) { ctx.fillRect(xx, yy, 1, 1); });
    };
    diag(0, 0, 39, 39);
    diag(W - 1, 0, W - 40, 39);
    diag(0, H - 1, 39, H - 40);
    diag(W - 1, H - 1, W - 40, H - 40);

    ctx.fillStyle = paper;
    ctx.fillRect(0, 24, W, 2);
    ctx.fillRect(0, H - 26, W, 2);
    ctx.fillRect(24, 0, 2, H);
    ctx.fillRect(W - 26, 0, 2, H);

    ctx.fillStyle = ink;
    ctx.fillRect(0, 26, W, 7);
    ctx.fillRect(0, H - 33, W, 7);
    ctx.fillRect(26, 0, 7, H);
    ctx.fillRect(W - 33, 0, 7, H);

    ctx.fillStyle = specklePattern(ctx, 4, 8, ink);
    ctx.fillRect(0, 33, W, 6);
    ctx.fillRect(0, H - 39, W, 6);
    ctx.fillRect(33, 0, 6, H);
    ctx.fillRect(W - 39, 0, 6, H);

    // 매트 + 아마 질감 (가장자리 밴드에만)
    ctx.fillStyle = paper;
    ctx.fillRect(39, 39, W - 78, H - 78);
    var matBand = 26;
    var matTex = specklePattern(ctx, 16, 5, ink);
    ctx.fillStyle = matTex;
    ctx.fillRect(39, 39, W - 78, matBand);
    ctx.fillRect(39, H - 39 - matBand, W - 78, matBand);
    ctx.fillRect(39, 39, matBand, H - 78);
    ctx.fillRect(W - 39 - matBand, 39, matBand, H - 78);

    // 매트 안쪽 그림자
    for (var sx = 39; sx < W - 39; sx++) {
      if ((sx & 1) === 0) {
        ctx.fillRect(sx, 39, 1, 3);
        ctx.fillRect(sx, H - 42, 1, 3);
      }
    }
    for (var sy = 39; sy < H - 39; sy++) {
      if ((sy & 1) === 0) {
        ctx.fillRect(39, sy, 3, 1);
        ctx.fillRect(W - 42, sy, 3, 1);
      }
    }

    // 나사 머리
    var screws = [[14, 14], [W - 14, 14], [14, H - 14], [W - 14, H - 14]];
    screws.forEach(function (p) {
      ctx.fillStyle = paper;
      ctx.fillRect(p[0] - 4, p[1] - 4, 8, 8);
      ctx.fillStyle = ink;
      ctx.fillRect(p[0] - 1, p[1] - 1, 2, 2);
    });
  }

  function themePuzzle(ctx) {
    var W = DOC_W;
    var H = DOC_H;
    var cols = 4;
    var rows = 5;
    var cw = W / cols;
    var ch = H / rows;
    var amp = Math.min(cw, ch) * 0.23;
    var edges = [];
    var c;
    var r;

    for (c = 1; c < cols; c++) {
      for (r = 0; r < rows; r++) {
        edges.push({
          type: 'v',
          x: c * cw,
          y0: r * ch,
          y1: (r + 1) * ch,
          dir: ((c + r) % 2 === 0) ? 1 : -1,
        });
      }
    }
    for (r = 1; r < rows; r++) {
      for (c = 0; c < cols; c++) {
        edges.push({
          type: 'h',
          y: r * ch,
          x0: c * cw,
          x1: (c + 1) * cw,
          dir: ((c + r) % 2 === 0) ? -1 : 1,
        });
      }
    }

    // 그림자 (오른쪽 아래 3px, 25% 디더) → 절단면 깊이감
    edges.forEach(function (e) {
      strokeJigsaw(ctx, jigsawEdgePoints(e, amp), 3, 3, 2, '#000', 4);
    });
    // 절단선
    edges.forEach(function (e) {
      strokeJigsaw(ctx, jigsawEdgePoints(e, amp), 0, 0, 2, state.ink, false);
    });
    // 외곽
    ctx.fillStyle = state.ink;
    ctx.fillRect(0, 0, W, 2);
    ctx.fillRect(0, H - 2, W, 2);
    ctx.fillRect(0, 0, 2, H);
    ctx.fillRect(W - 2, 0, 2, H);
  }

  function strokeCircleDither(ctx, cx, cy, r, color) {
    var x = r;
    var y = 0;
    var err = 1 - r;
    while (x >= y) {
      var pts = [[x, y], [y, x], [-y, x], [-x, y], [-x, -y], [-y, -x], [y, -x], [x, -y]];
      for (var i = 0; i < 8; i++) {
        var px = cx + pts[i][0];
        var py = cy + pts[i][1];
        if (((px + py) & 1) === 0) {
          ctx.fillStyle = color;
          ctx.fillRect(px, py, 1, 1);
        }
      }
      y++;
      if (err < 0) {
        err += 2 * y + 1;
      } else {
        x--;
        err += 2 * (y - x) + 1;
      }
    }
  }

  function formTie(ctx, x, y, r) {
    strokeCircleDither(ctx, x + 2, y + 2, r + 3, '#000');
    fillCircle(ctx, x, y, r, '#000');
    arcPixels(ctx, x, y, r - 2, Math.PI * 0.8, Math.PI * 1.55, '#fff', 2);
    fillCircle(ctx, x, y, 4, '#fff');
    strokeCircle(ctx, x, y, 5, '#000', 1);
  }

  function seamV(ctx, x) {
    ctx.fillStyle = '#000';
    ctx.fillRect(x, 0, 1, DOC_H);
    for (var y = 0; y < DOC_H; y++) {
      if (((x + 1 + y) & 1) === 0) ctx.fillRect(x + 1, y, 1, 1);
    }
    ctx.fillStyle = '#fff';
    ctx.fillRect(x - 1, 0, 1, DOC_H);
  }

  function seamH(ctx, y) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, y, DOC_W, 1);
    for (var x = 0; x < DOC_W; x++) {
      if (((y + 1 + x) & 1) === 0) ctx.fillRect(x, y + 1, 1, 1);
    }
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, y - 1, DOC_W, 1);
  }

  function concretePipe(ctx, x, y0, y1) {
    var w = 26;
    for (var y = y0; y < y1; y++) {
      for (var dx = 0; dx < 4; dx++) {
        if (((x + y + dx) & 1) === 0) ctx.fillRect(x + w + dx, y, 1, 1);
      }
    }
    ctx.fillStyle = '#000';
    ctx.fillRect(x, y0, w, 2);
    ctx.fillRect(x, y1 - 2, w, 2);
    ctx.fillRect(x, y0, 2, y1 - y0);
    ctx.fillRect(x + w - 2, y0, 2, y1 - y0);
    ctx.fillStyle = specklePattern(ctx, 4, 8, '#000');
    ctx.fillRect(x + 2, y0 + 2, w - 4, y1 - y0 - 4);
    ctx.fillStyle = '#fff';
    ctx.fillRect(x + 5, y0 + 4, 2, y1 - y0 - 8);

    [110, 350, 590].forEach(function (by) {
      ctx.fillStyle = '#000';
      ctx.fillRect(x - 7, by, 40, 14);
      ctx.fillStyle = '#fff';
      ctx.fillRect(x - 3, by + 5, 4, 4);
      ctx.fillRect(x + 29, by + 5, 4, 4);
    });
  }

  function concreteOutlet(ctx, x, y) {
    for (var dy = 0; dy < 58; dy++) {
      for (var dx = 0; dx < 4; dx++) {
        if (((x + y + dx + dy) & 1) === 0) ctx.fillRect(x + 44 + dx, y + dy, 1, 1);
      }
    }
    ctx.fillStyle = '#fff';
    ctx.fillRect(x, y, 44, 58);
    ctx.fillStyle = '#000';
    ctx.fillRect(x, y, 44, 2);
    ctx.fillRect(x, y + 56, 44, 2);
    ctx.fillRect(x, y, 2, 58);
    ctx.fillRect(x + 42, y, 2, 58);
    fillCircle(ctx, x + 22, y + 18, 8, '#000');
    fillCircle(ctx, x + 22, y + 40, 8, '#000');
    ctx.fillStyle = '#fff';
    ctx.fillRect(x + 19, y + 14, 2, 8);
    ctx.fillRect(x + 24, y + 14, 2, 8);
    ctx.fillRect(x + 19, y + 36, 2, 8);
    ctx.fillRect(x + 24, y + 36, 2, 8);
    ctx.fillStyle = '#000';
    ctx.fillRect(x + 20, y + 27, 4, 2);
  }

  function concreteCrack(ctx, x, y, ang, len, depth) {
    var cx = x;
    var cy = y;
    var a = ang;
    for (var i = 0; i < len; i++) {
      ctx.fillStyle = '#000';
      ctx.fillRect(cx | 0, cy | 0, 1, 1);
      if ((((cx | 0) + (cy | 0)) & 3) === 0) ctx.fillRect((cx | 0) + 1, cy | 0, 1, 1);
      a += (Math.random() - 0.5) * 0.45;
      cx += Math.cos(a);
      cy += Math.sin(a);
      if (cx < 0 || cy < 0 || cx >= DOC_W || cy >= DOC_H) return;
      if (depth > 0 && Math.random() < 0.014) {
        concreteCrack(ctx, cx, cy, a + (Math.random() < 0.5 ? -1 : 1) * (0.6 + Math.random() * 0.6), len * 0.45, depth - 1);
      }
    }
  }

  function themeConcrete(ctx) {
    var W = DOC_W;
    var H = DOC_H;
    var seed = (Math.random() * 1e9) | 0;

    var img = ctx.createImageData(W, H);
    var d = img.data;
    for (var y = 0; y < H; y++) {
      for (var x = 0; x < W; x++) {
        var n = 0.55 * valueNoise(x, y, 210, seed) +
                0.28 * valueNoise(x, y, 58, seed + 7) +
                0.17 * hash2(x, y, seed + 17);
        var v = 0.66 + 0.30 * n;

        // 위에서 스며든 얼룩
        var stain = valueNoise(x, y * 0.35, 150, seed + 31);
        if (stain > 0.66) v -= (stain - 0.66) * 0.9;

        // 가장자리 어둡게
        if (x < 46) v -= (46 - x) / 46 * 0.10;
        if (x > W - 46) v -= (x - (W - 46)) / 46 * 0.10;

        var t = hash2(x, y, seed + 99);
        var val = t < (1 - v) ? 0 : 255;
        var k = (y * W + x) * 4;
        d[k] = val;
        d[k + 1] = val;
        d[k + 2] = val;
        d[k + 3] = 255;      }
    }
    ctx.putImageData(img, 0, 0);

    seamV(ctx, 190);
    seamV(ctx, 382);
    seamH(ctx, 236);
    seamH(ctx, 472);

    [[95, 118], [287, 118], [463, 118],
     [95, 354], [463, 354],
     [95, 590], [287, 590], [463, 590]].forEach(function (p) {
      formTie(ctx, p[0], p[1], 11);
    });

    concretePipe(ctx, 512, 0, H);
    concreteOutlet(ctx, 44, 440);

    // 물때 줄무늬
    for (var s = 0; s < 4; s++) {
      var sx = 40 + (Math.random() * (W - 120)) | 0;
      var sw = 6 + Math.random() * 22;
      var sl = 80 + Math.random() * 260;
      for (var yy = 0; yy < sl; yy++) {
        var ww = sw * (0.35 + 0.65 * yy / sl);
        for (var xx = 0; xx < ww; xx++) {
          if (hash2((sx + xx) | 0, yy, seed + s + 3) < 0.16) ctx.fillRect((sx + xx) | 0, yy, 1, 1);
        }
      }
    }

    // 균열
    for (var c = 0; c < 3; c++) {
      concreteCrack(ctx,
        Math.random() * W, Math.random() * H,
        Math.random() * Math.PI * 2,
        90 + Math.random() * 160, 2);
    }
  }

  function chalkStick(ctx, x, y, w, h) {
    ctx.fillStyle = '#fff';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#000';
    ctx.fillRect(x + w - 3, y, 2, h);
    ctx.fillStyle = '#fff';
    ctx.fillRect(x, y, 2, h);
  }

  function chalkEraser(ctx, x, y, w, h) {
    ctx.fillStyle = '#fff';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = specklePattern(ctx, 2, 2, '#000');
    ctx.fillRect(x + 4, y + 4, w - 8, h - 8);
    ctx.fillStyle = '#fff';
    ctx.fillRect(x, y, w, 2);
    ctx.fillRect(x, y + h - 2, w, 2);
    ctx.fillRect(x, y, 2, h);
    ctx.fillRect(x + w - 2, y, 2, h);
  }

  function woodFrame(ctx, x, y, w, h, t) {
    var wood = specklePattern(ctx, 2, 2, '#fff');
    ctx.fillStyle = wood;
    ctx.fillRect(x, y, w, t);
    ctx.fillRect(x, y + h - t, w, t);
    ctx.fillRect(x, y, t, h);
    ctx.fillRect(x + w - t, y, t, h);

    var rnd = mulberry32(0x51ed270b);
    function grainH(y0, x0, x1) {
      for (var k = 0; k < 5; k++) {
        var yy = y0 + 3 + rnd() * (t - 6);
        ctx.fillStyle = '#000';
        for (var xx = x0 + 4; xx < x1 - 4; xx++) {
          yy += (rnd() - 0.5) * 0.7;
          if (yy < y0 + 2) yy = y0 + 2;
          if (yy > y0 + t - 3) yy = y0 + t - 3;
          if (rnd() > 0.3) ctx.fillRect(xx, Math.round(yy), 1, 1);
        }
      }
    }
    function grainV(x0, y0, y1) {
      for (var k = 0; k < 5; k++) {
        var xx = x0 + 3 + rnd() * (t - 6);
        ctx.fillStyle = '#000';
        for (var yy = y0 + 4; yy < y1 - 4; yy++) {
          xx += (rnd() - 0.5) * 0.7;
          if (xx < x0 + 2) xx = x0 + 2;
          if (xx > x0 + t - 3) xx = x0 + t - 3;
          if (rnd() > 0.3) ctx.fillRect(Math.round(xx), yy, 1, 1);
        }
      }
    }
    grainH(y, x, x + w);
    grainH(y + h - t, x, x + w);
    grainV(x, y, y + h);
    grainV(x + w - t, y, y + h);

    // 마이터(모서리 이음)선
    ctx.fillStyle = '#fff';
    function diag(x0, y0, x1, y1) {
      bresenham(x0, y0, x1, y1, function (xx, yy) { ctx.fillRect(xx, yy, 1, 1); });
    }
    diag(x, y, x + t, y + t);
    diag(x + w - 1, y, x + w - 1 - t, y + t);
    diag(x, y + h - 1, x + t, y + h - 1 - t);
    diag(x + w - 1, y + h - 1, x + w - 1 - t, y + h - 1 - t);

    // 핀스트라이프
    ctx.fillStyle = '#fff';
    ctx.fillRect(x, y, w, 2);
    ctx.fillRect(x, y + h - 2, w, 2);
    ctx.fillRect(x, y, 2, h);
    ctx.fillRect(x + w - 2, y, 2, h);
    ctx.fillRect(x, y + t - 2, w, 2);
    ctx.fillRect(x, y + h - t, w, 2);
    ctx.fillRect(x, y + t - 2, 2, h - t * 2 + 4);
    ctx.fillRect(x + w - 2, y + t - 2, 2, h - t * 2 + 4);
  }

  function themeChalkboard(ctx) {
    var W = DOC_W;
    var H = DOC_H;
    var seed = (Math.random() * 1e9) | 0;

    var img = ctx.createImageData(W, H);
    var d = img.data;
    for (var y = 0; y < H; y++) {
      for (var x = 0; x < W; x++) {
        var fine = hash2(x, y, seed);
        var smudge = valueNoise(x, y, 170, seed + 5);
        var dust = 0.015 + 0.02 * fine;
        if (smudge > 0.62) dust += (smudge - 0.62) * 0.22;
        var band = valueNoise(x * 0.3, y, 55, seed + 11);
        if (band > 0.75) dust += (band - 0.75) * 0.35;
        var t = hash2(x, y, seed + 99);
        var val = t < dust ? 255 : 0;
        var k = (y * W + x) * 4;
        d[k] = val;
        d[k + 1] = val;
        d[k + 2] = val;
        d[k + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    woodFrame(ctx, 0, 0, W, H, 30);

    var tx = 62;
    var tw = W - 124;
    var ty = H - 66;
    ctx.fillStyle = specklePattern(ctx, 2, 2, '#fff');
    ctx.fillRect(tx, ty, tw, 20);
    ctx.fillStyle = '#fff';
    ctx.fillRect(tx, ty, tw, 2);
    ctx.fillRect(tx, ty + 18, tw, 2);
    ctx.fillRect(tx, ty, 2, 20);
    ctx.fillRect(tx + tw - 2, ty, 2, 20);

    chalkStick(ctx, tx + 40, ty - 8, 52, 8);
    chalkStick(ctx, tx + 120, ty - 7, 38, 7);
    chalkEraser(ctx, tx + tw - 150, ty - 12, 58, 15);

    ctx.fillStyle = '#fff';
    for (var i = 0; i < 220; i++) {
      if (hash2(i, 3, seed + 51) < 0.5) continue;
      ctx.fillRect(tx + (hash2(i, 1, seed) * tw) | 0, ty + 22 + (hash2(i, 2, seed) * 22) | 0, 1, 1);
    }
  }

  function themeComic(ctx) {
    var W = DOC_W;
    var H = DOC_H;
    var m = 28;
    var g = 18;
    var b = 4;
    var pw = (W - m * 2 - g) / 2;
    var ph = (H - m * 2 - g) / 2;

    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, 3);
    ctx.fillRect(0, H - 3, W, 3);
    ctx.fillRect(0, 0, 3, H);
    ctx.fillRect(W - 3, 0, 3, H);

    var pos = [[m, m], [m + pw + g, m], [m, m + ph + g], [m + pw + g, m + ph + g]];

    // 패널 그림자 (25% 디더)
    pos.forEach(function (p) {
      var x = Math.round(p[0]);
      var y = Math.round(p[1]);
      var w = Math.round(pw);
      var h = Math.round(ph);
      ctx.fillStyle = '#000';
      for (var yy = y + 6; yy < y + h + 6; yy++) {
        if ((yy & 3) === 0) {
          ctx.fillRect(x + w, yy, 5, 1);
          ctx.fillRect(x + 6, y + h, w, 1);
        }
      }
    });

    pos.forEach(function (p) {
      var x = Math.round(p[0]);
      var y = Math.round(p[1]);
      var w = Math.round(pw);
      var h = Math.round(ph);
      ctx.fillStyle = '#000';
      ctx.fillRect(x, y, w, b);
      ctx.fillRect(x, y + h - b, w, b);
      ctx.fillRect(x, y, b, h);
      ctx.fillRect(x + w - b, y, b, h);
    });

    // 1) 캡션 박스 (좌상단 패널)
    var cx0 = Math.round(pos[0][0]);
    var cy0 = Math.round(pos[0][1]);
    var cw0 = Math.round(pw);
    ctx.fillStyle = '#fff';
    ctx.fillRect(cx0 + 10, cy0 + 10, Math.round(cw0 * 0.56), 34);
    ctx.fillStyle = '#000';
    ctx.fillRect(cx0 + 10, cy0 + 10, Math.round(cw0 * 0.56), 2);
    ctx.fillRect(cx0 + 10, cy0 + 42, Math.round(cw0 * 0.56), 2);
    ctx.fillRect(cx0 + 10, cy0 + 10, 2, 34);
    ctx.fillRect(cx0 + 10 + Math.round(cw0 * 0.56) - 2, cy0 + 10, 2, 34);
    for (var li = 0; li < 2; li++) {
      var ly = cy0 + 19 + li * 9;
      for (var lx = cx0 + 18; lx < cx0 + 10 + Math.round(cw0 * 0.56) - 14; lx++) {
        if ((lx % 5) < 3) ctx.fillRect(lx, ly, 1, 1);
      }
    }

    // 2) 말풍선 (우상단 패널)
    var bx = Math.round(pos[1][0]);
    var by = Math.round(pos[1][1]);
    var bubCX = bx + Math.round(pw * 0.52);
    var bubCY = by + Math.round(ph * 0.30);
    var brx = Math.round(pw * 0.30);
    var bry = Math.round(ph * 0.13);
    drawShape(ctx, 'ellipse',
      { x: bubCX - brx, y: bubCY - bry },
      { x: bubCX + brx, y: bubCY + bry }, false);
    ctx.fillStyle = '#000';
    bresenham(bubCX - Math.round(brx * 0.45), bubCY + Math.round(bry * 0.82),
      bubCX - Math.round(brx * 0.75), bubCY + Math.round(bry * 1.55),
      function (xx, yy) { ctx.fillRect(xx, yy, 2, 2); });
    bresenham(bubCX - Math.round(brx * 0.75), bubCY + Math.round(bry * 1.55),
      bubCX - Math.round(brx * 0.10), bubCY + Math.round(bry * 0.92),
      function (xx, yy) { ctx.fillRect(xx, yy, 2, 2); });
    ctx.fillStyle = '#fff';
    ctx.fillRect(bubCX - Math.round(brx * 0.30), bubCY + Math.round(bry * 0.55),
      Math.round(brx * 0.5), Math.round(bry * 0.8));

    // 3) 액션선 (좌하단 패널)
    var ax = Math.round(pos[2][0]);
    var ay = Math.round(pos[2][1]);
    ctx.fillStyle = '#000';
    for (var s = 0; s < 7; s++) {
      var sy = ay + 20 + s * Math.round(ph * 0.12);
      bresenham(ax + 8, sy + 30, ax + Math.round(pw * 0.55), sy,
        function (xx, yy) { ctx.fillRect(xx, yy, 1, 1); });
    }

    // 4) 하프톤 코너 (우하단 패널)
    var hx = Math.round(pos[3][0]);
    var hy = Math.round(pos[3][1]);
    ctx.fillStyle = '#000';
    for (var dy2 = 0; dy2 < 46; dy2++) {
      var count = Math.round((dy2 / 46) * 26);
      for (var dx2 = 0; dx2 < count; dx2++) {
        if (((dx2 + dy2) & 1) === 0) {
          ctx.fillRect(hx + Math.round(pw) - 6 - dx2 * 2, hy + Math.round(ph) - 6 - dy2, 2, 1);
        }
      }
    }
  }

  var THEMES = [
    { id: 'frame', name: '액자 캔버스', paper: '#fff', ink: '#000', draw: themeFrame },
    { id: 'puzzle', name: '퍼즐', paper: '#fff', ink: '#000', draw: themePuzzle },
    { id: 'concrete', name: '콘크리트 벽', paper: '#fff', ink: '#000', draw: themeConcrete },
    { id: 'chalkboard', name: '칠판', paper: '#000', ink: '#fff', draw: themeChalkboard },
    { id: 'comic', name: '만화 원고지', paper: '#fff', ink: '#000', draw: themeComic },
  ];
  var THEME_BY_ID = new Map();
  THEMES.forEach(function (t) { THEME_BY_ID.set(t.id, t); });

  function setThemeState(id, paper, ink) {
    state.theme = id;
    state.paper = paper;
    state.ink = ink;
    var t = THEME_BY_ID.get(id);
    statTheme.textContent = '배경: ' + (t ? t.name : (id === 'photo' ? '사진' : '빈 종이'));
  }

  function applyTheme(theme) {
    setThemeState(theme.id, theme.paper, theme.ink);
    mctx.fillStyle = theme.paper;
    mctx.fillRect(0, 0, DOC_W, DOC_H);
    theme.draw(mctx);
    state.selection = null;
    render();
  }

  function pickRandomTheme() {
    var pool = THEMES.filter(function (t) { return t.id !== state.theme; });
    return pool[Math.floor(Math.random() * pool.length)];
  }

  /* ── 초기화 ──────────────────────────────── */
  resizeView();
  setPattern(state.pattern);
  setTool('pen');
  updateOption();
  syncUndoButtons();
  applyTheme(pickRandomTheme());
  requestAnimationFrame(centerView);
})();
