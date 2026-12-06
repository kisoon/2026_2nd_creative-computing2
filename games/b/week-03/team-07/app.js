/* PicoPaint — 바닐라 JS. 빌드 없음, 외부 의존성 없음. */
(() => {
  'use strict';

  /* ── 상수 ─────────────────────────────────────────────── */

  const W = 960;
  const H = 640;
  const MAX_UNDO = 10;
  const FILL_TOLERANCE = 24;

  const PATTERNS = [
    { id: 'solid',   name: '단색',    bits: ['11111111', '11111111', '11111111', '11111111', '11111111', '11111111', '11111111', '11111111'] },
    { id: 'clear',   name: '비움',    bits: ['00000000', '00000000', '00000000', '00000000', '00000000', '00000000', '00000000', '00000000'] },
    { id: 'checker', name: '체커',    bits: ['10101010', '01010101', '10101010', '01010101', '10101010', '01010101', '10101010', '01010101'] },
    { id: 'dots',    name: '점',      bits: ['10001000', '00000000', '00100010', '00000000', '10001000', '00000000', '00100010', '00000000'] },
    { id: 'vlines',  name: '세로줄',  bits: ['11001100', '11001100', '11001100', '11001100', '11001100', '11001100', '11001100', '11001100'] },
    { id: 'hlines',  name: '가로줄',  bits: ['11111111', '11111111', '00000000', '00000000', '11111111', '11111111', '00000000', '00000000'] },
    { id: 'diag',    name: '사선 /',  bits: ['10000000', '01000000', '00100000', '00010000', '00001000', '00000100', '00000010', '00000001'] },
    { id: 'back',    name: '사선 \\', bits: ['00000001', '00000010', '00000100', '00001000', '00010000', '00100000', '01000000', '10000000'] },
    { id: 'cross',   name: '크로스',  bits: ['10000001', '01000010', '00100100', '00011000', '00011000', '00100100', '01000010', '10000001'] },
    { id: 'grid',    name: '격자',    bits: ['11111111', '10001000', '10001000', '10001000', '11111111', '10001000', '10001000', '10001000'] },
  ];
  const PATTERN_MAP = Object.fromEntries(PATTERNS.map((p) => [p.id, p]));
  const WIDTHS = [1, 2, 4, 8];
  const KEY_TOOL = {
    v: 'select', h: 'hand', f: 'fill', p: 'pen', e: 'eraser',
    l: 'line', r: 'rect', o: 'ellipse', t: 'triangle', s: 'stamp',
  };

  /* ── DOM ──────────────────────────────────────────────── */

  const art = document.getElementById('art');
  const overlay = document.getElementById('overlay');
  const actx = art.getContext('2d');
  const octx = overlay.getContext('2d');
  const paletteEl = document.getElementById('palette');
  const widthsEl = document.getElementById('widths');
  const patternsEl = document.getElementById('patterns');
  const fillShapesEl = document.getElementById('fillShapes');
  const viewport = document.getElementById('viewport');
  const stage = document.getElementById('stage');
  const zoomBtn = document.getElementById('zoomBtn');
  const undoBtn = document.getElementById('undoBtn');
  const clearBtn = document.getElementById('clearBtn');
  const saveBtn = document.getElementById('saveBtn');

  /* ── 상태 ─────────────────────────────────────────────── */

  const state = {
    tool: 'pen',
    color: '#111111',
    lineWidth: 2,
    pattern: 'solid',
    fillShapes: false,
    stamp: 'heart',
    zoom: 1,
    selection: null,
  };

  let drag = null;
  let antsOffset = 0;
  let tempTool = null;
  const undoStack = [];
  const patternCache = new Map();
  const previewCanvases = new Map();
  const neonSet = new Set();

  /* ── 초기화 ───────────────────────────────────────────── */

  art.width = W;
  art.height = H;
  overlay.width = W;
  overlay.height = H;
  actx.imageSmoothingEnabled = false;
  octx.imageSmoothingEnabled = false;
  actx.fillStyle = '#fff';
  actx.fillRect(0, 0, W, H);

  buildPalette();
  buildPatterns();
  buildWidths();
  bindTools();
  bindCanvas();
  bindKeys();
  bindTopbar();

  setTool('pen');
  setZoom(1);
  refreshPatternPreviews();
  refreshUndoBtn();
  requestAnimationFrame(animate);

  /* ── 팔레트 ───────────────────────────────────────────── */

  function hslToHex(h, s, l) {
    const sat = s / 100;
    const light = l / 100;
    const a = sat * Math.min(light, 1 - light);
    const f = (n) => {
      const k = (n + h / 30) % 12;
      const c = light - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
      return Math.round(255 * c).toString(16).padStart(2, '0');
    };
    return `#${f(0)}${f(8)}${f(4)}`;
  }

  function rgbDistance(a, b) {
    const pa = hexToRgb(a);
    const pb = hexToRgb(b);
    return Math.hypot(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]);
  }

  function makeNeonPalette(n = 7) {
    let colors = [];

    for (let attempt = 0; attempt < 24; attempt += 1) {
      const base = Math.random() * 360;
      colors = Array.from({ length: n }, (_, i) => {
        const h = (base + i * (360 / n) + (Math.random() * 12 - 6) + 360) % 360;
        const l = 54 + (i % 2) * 6 + Math.random() * 4;
        return hslToHex(h, 100, l);
      });

      let min = Infinity;
      for (let i = 0; i < colors.length; i += 1) {
        for (let j = i + 1; j < colors.length; j += 1) {
          min = Math.min(min, rgbDistance(colors[i], colors[j]));
        }
      }
      if (min > 70) break;
    }

    return colors;
  }

  function buildPalette() {
    const colors = makeNeonPalette(7);
    state.color = colors[0];

    neonSet.clear();
    colors.forEach((color) => neonSet.add(color));

    paletteEl.innerHTML = '';
    colors.forEach((color, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'swatch neon';
      btn.style.setProperty('--c', color);
      btn.dataset.color = color;
      btn.title = `네온 ${color}`;
      btn.setAttribute('aria-label', `네온 색상 ${i + 1} ${color}`);
      btn.setAttribute('aria-pressed', String(i === 0));
      btn.addEventListener('click', () => {
        state.color = color;
        refreshSwatches();
        refreshPatternPreviews();
      });
      paletteEl.appendChild(btn);
    });
  }

  function refreshSwatches() {
    paletteEl.querySelectorAll('.swatch').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.color === state.color));
    });
  }

  function isNeonColor(color) {
    return neonSet.has(color);
  }

  function neonBlur() {
    return 8 + state.lineWidth * 2;
  }

  function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  /* ── 패턴 ─────────────────────────────────────────────── */

  function makePatternTile(bits, color) {
    const tile = document.createElement('canvas');
    tile.width = 8;
    tile.height = 8;
    const g = tile.getContext('2d');
    g.fillStyle = color;
    bits.forEach((row, y) => {
      for (let x = 0; x < 8; x += 1) {
        if (row[x] === '1') g.fillRect(x, y, 1, 1);
      }
    });
    return tile;
  }

  function patternFor(id, color) {
    const key = `${id}|${color}`;
    if (!patternCache.has(key)) {
      const def = PATTERN_MAP[id] || PATTERN_MAP.solid;
      patternCache.set(key, actx.createPattern(makePatternTile(def.bits, color), 'repeat'));
    }
    return patternCache.get(key);
  }

  function buildPatterns() {
    patternsEl.innerHTML = '';
    PATTERNS.forEach((p) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pattern-btn';
      btn.dataset.pattern = p.id;
      btn.title = `${p.name} 패턴`;
      btn.setAttribute('aria-label', `${p.name} 패턴`);
      btn.setAttribute('aria-pressed', 'false');

      const canvas = document.createElement('canvas');
      canvas.width = 24;
      canvas.height = 24;
      btn.appendChild(canvas);

      btn.addEventListener('click', () => {
        state.pattern = p.id;
        refreshPatterns();
      });

      patternsEl.appendChild(btn);
      previewCanvases.set(p.id, canvas);
    });
    refreshPatterns();
  }

  function refreshPatterns() {
    patternsEl.querySelectorAll('.pattern-btn').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.pattern === state.pattern));
    });
  }

  function refreshPatternPreviews() {
    PATTERNS.forEach((p) => {
      const canvas = previewCanvases.get(p.id);
      if (!canvas) return;
      const g = canvas.getContext('2d');
      g.clearRect(0, 0, 24, 24);
      const pattern = g.createPattern(makePatternTile(p.bits, state.color), 'repeat');
      if (pattern) {
        g.fillStyle = pattern;
        g.fillRect(0, 0, 24, 24);
      }
    });
  }

  /* ── 굵기 ─────────────────────────────────────────────── */

  function buildWidths() {
    widthsEl.innerHTML = '';
    WIDTHS.forEach((width) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'width-btn';
      btn.dataset.width = String(width);
      btn.title = `굵기 ${width}px`;
      btn.setAttribute('aria-label', `굵기 ${width}픽셀`);
      btn.setAttribute('aria-pressed', String(width === state.lineWidth));

      const dot = document.createElement('span');
      dot.className = 'dot';
      const size = width === 1 ? 3 : width === 2 ? 5 : width === 4 ? 8 : 12;
      dot.style.width = `${size}px`;
      dot.style.height = `${size}px`;
      btn.appendChild(dot);

      btn.addEventListener('click', () => {
        state.lineWidth = width;
        refreshWidths();
      });
      widthsEl.appendChild(btn);
    });
  }

  function refreshWidths() {
    widthsEl.querySelectorAll('.width-btn').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(Number(btn.dataset.width) === state.lineWidth));
    });
  }

  /* ── 도구 선택 ────────────────────────────────────────── */

  function bindTools() {
    document.querySelectorAll('.tool-btn[data-tool]').forEach((btn) => {
      btn.addEventListener('click', () => setTool(btn.dataset.tool));
    });

    document.querySelectorAll('.stamp-btn[data-stamp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.stamp = btn.dataset.stamp;
        setTool('stamp');
        refreshStamps();
      });
    });

    fillShapesEl.addEventListener('change', () => {
      state.fillShapes = fillShapesEl.checked;
    });
  }

  function setTool(tool) {
    state.tool = tool;
    overlay.dataset.tool = tool;
    document.querySelectorAll('.tool-btn[data-tool]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.tool === tool));
    });
    refreshStamps();
    if (tool !== 'select') {
      state.selection = null;
      renderOverlay();
    }
  }

  function refreshStamps() {
    document.querySelectorAll('.stamp-btn[data-stamp]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(state.tool === 'stamp' && btn.dataset.stamp === state.stamp));
    });
  }

  /* ── 좌표 ─────────────────────────────────────────────── */

  function toPoint(e) {
    const r = art.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * W);
    const y = Math.floor(((e.clientY - r.top) / r.height) * H);
    return {
      x: Math.max(0, Math.min(W - 1, x)),
      y: Math.max(0, Math.min(H - 1, y)),
    };
  }

  function normRect(a, b) {
    return {
      x: Math.round(Math.min(a.x, b.x)),
      y: Math.round(Math.min(a.y, b.y)),
      w: Math.round(Math.abs(b.x - a.x)),
      h: Math.round(Math.abs(b.y - a.y)),
    };
  }

  function clampRect(rect) {
    const x1 = Math.max(0, Math.min(W, rect.x));
    const y1 = Math.max(0, Math.min(H, rect.y));
    const x2 = Math.max(0, Math.min(W, rect.x + rect.w));
    const y2 = Math.max(0, Math.min(H, rect.y + rect.h));
    if (x2 - x1 < 1 || y2 - y1 < 1) return null;
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  }

  function pointInRect(p, r) {
    return p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;
  }

  /* ── 캔버스 이벤트 ────────────────────────────────────── */

  function bindCanvas() {
    overlay.addEventListener('pointerdown', onDown);
    overlay.addEventListener('pointermove', onMove);
    overlay.addEventListener('pointerup', onUp);
    overlay.addEventListener('pointercancel', onUp);
    overlay.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  function onDown(e) {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();

    if (state.tool === 'hand') {
      drag = {
        type: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        scrollLeft: viewport.scrollLeft,
        scrollTop: viewport.scrollTop,
      };
      overlay.classList.add('panning');
      capture(e);
      return;
    }

    const p = toPoint(e);

    if (state.tool === 'pen' || state.tool === 'eraser') {
      pushUndo();
      drag = { type: 'brush', last: p };
      drawDot(p);
      capture(e);
      return;
    }

    if (state.tool === 'stamp') {
      pushUndo();
      drag = { type: 'stamp', last: p, since: 0 };
      stampAt(p);
      capture(e);
      return;
    }

    if (state.tool === 'fill') {
      pushUndo();
      floodFill(p);
      return;
    }

    if (state.tool === 'select') {
      startSelect(e, p);
      return;
    }

    drag = { type: 'shape', tool: state.tool, start: p, current: p };
    capture(e);
    renderOverlay();
  }

  function onMove(e) {
    if (!drag) return;

    if (drag.type === 'pan') {
      viewport.scrollLeft = drag.scrollLeft - (e.clientX - drag.startX);
      viewport.scrollTop = drag.scrollTop - (e.clientY - drag.startY);
      return;
    }

    if (drag.type === 'brush') {
      const p = toPoint(e);
      drawStroke(drag.last, p, state.tool === 'eraser' ? '#fff' : state.color);
      drag.last = p;
      return;
    }

    if (drag.type === 'stamp') {
      const p = toPoint(e);
      stampSegment(drag.last, p, drag);
      drag.last = p;
      return;
    }

    if (drag.type === 'shape') {
      const p = toPoint(e);
      drag.current = e.shiftKey ? constrain(drag.tool, drag.start, p) : p;
      renderOverlay();
      return;
    }

    if (drag.type === 'marquee') {
      drag.current = toPoint(e);
      renderOverlay();
      return;
    }

    if (drag.type === 'move') {
      const p = toPoint(e);
      drag.dx = p.x - drag.start.x;
      drag.dy = p.y - drag.start.y;
      renderOverlay();
    }
  }

  function onUp(e) {
    if (!drag) return;
    const d = drag;
    drag = null;
    overlay.classList.remove('panning');
    release(e);

    if (d.type === 'shape') {
      const dx = d.current.x - d.start.x;
      const dy = d.current.y - d.start.y;
      if (Math.hypot(dx, dy) >= 3) {
        pushUndo();
        commitShape(d.tool, d.start, d.current);
      }
    } else if (d.type === 'marquee') {
      const r = normRect(d.start, d.current);
      state.selection = r.w >= 3 && r.h >= 3 ? clampRect(r) : null;
    } else if (d.type === 'move') {
      const nx = d.region.x + d.dx;
      const ny = d.region.y + d.dy;
      actx.drawImage(d.floating, nx, ny);
      state.selection = clampRect({ x: nx, y: ny, w: d.region.w, h: d.region.h });
    }

    renderOverlay();
  }

  function capture(e) {
    try {
      overlay.setPointerCapture(e.pointerId);
    } catch (_) {
      /* pointer capture 미지원 환경 무시 */
    }
  }

  function release(e) {
    try {
      overlay.releasePointerCapture(e.pointerId);
    } catch (_) {
      /* noop */
    }
  }

  /* ── 브러시 ───────────────────────────────────────────── */

  function drawDot(p) {
    const color = state.tool === 'eraser' ? '#fff' : state.color;
    const glowing = state.tool !== 'eraser' && isNeonColor(color);

    actx.save();
    actx.fillStyle = color;
    actx.beginPath();
    actx.arc(p.x + 0.5, p.y + 0.5, Math.max(0.5, state.lineWidth / 2), 0, Math.PI * 2);

    if (glowing) {
      actx.globalAlpha = 0.5;
      actx.shadowColor = color;
      actx.shadowBlur = neonBlur();
      actx.fill();
      actx.globalAlpha = 1;
      actx.shadowBlur = 0;
    }

    actx.fill();
    actx.restore();
  }

  function drawStroke(a, b, color) {
    const glowing = color !== '#fff' && isNeonColor(color);

    actx.save();
    actx.strokeStyle = color;
    actx.lineCap = 'round';
    actx.lineJoin = 'round';
    actx.beginPath();
    actx.moveTo(a.x + 0.5, a.y + 0.5);
    actx.lineTo(b.x + 0.5, b.y + 0.5);

    if (glowing) {
      actx.globalAlpha = 0.5;
      actx.shadowColor = color;
      actx.shadowBlur = neonBlur();
      actx.lineWidth = state.lineWidth + 0.5;
      actx.stroke();
      actx.globalAlpha = 1;
      actx.shadowBlur = 0;
    }

    actx.lineWidth = state.lineWidth;
    actx.stroke();
    actx.restore();
  }

  /* ── 스탬프 ───────────────────────────────────────────── */

  const HEART_PATH = new Path2D(
    'M12 21s-7-4.7-9.5-9C.4 8.4 2 4 6.2 4c2.2 0 3.8 1.3 4.8 2.7C12 5.3 13.6 4 15.8 4 20 4 21.6 8.4 19.5 12 17 16.3 12 21 12 21z',
  );

  function stampMetrics() {
    const size = 14 + state.lineWidth * 2.5;
    const factor = state.stamp === 'paw' ? 1.12 : state.stamp === 'star' ? 1.05 : 1;
    return { size, spacing: Math.max(6, size * factor) };
  }

  function stampAt(point, size) {
    const stampSize = size || stampMetrics().size;
    actx.save();
    actx.fillStyle = state.color;
    if (state.stamp === 'star') {
      drawStar(actx, point.x, point.y, stampSize);
    } else if (state.stamp === 'paw') {
      drawPaw(actx, point.x, point.y, stampSize);
    } else {
      drawHeart(actx, point.x, point.y, stampSize);
    }
    actx.restore();
  }

  function stampSegment(from, to, dragState) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const total = Math.hypot(dx, dy);
    if (total <= 0) return;

    const { size, spacing } = stampMetrics();
    let traveled = 0;

    while (dragState.since + (total - traveled) >= spacing) {
      traveled += spacing - dragState.since;
      const t = traveled / total;
      stampAt({ x: from.x + dx * t, y: from.y + dy * t }, size);
      dragState.since = 0;
    }

    dragState.since += total - traveled;
  }

  function drawHeart(g, cx, cy, size) {
    g.save();
    g.translate(cx, cy);
    g.scale(size / 20, size / 20);
    g.translate(-12, -12.5);
    g.fill(HEART_PATH);
    g.restore();
  }

  function drawStar(g, cx, cy, size) {
    const outer = size / 2;
    const inner = outer * 0.45;
    const path = new Path2D();
    for (let i = 0; i < 10; i += 1) {
      const radius = i % 2 === 0 ? outer : inner;
      const angle = -Math.PI / 2 + (i * Math.PI) / 5;
      const x = cx + Math.cos(angle) * radius;
      const y = cy + Math.sin(angle) * radius;
      if (i === 0) path.moveTo(x, y);
      else path.lineTo(x, y);
    }
    path.closePath();
    g.fill(path);
  }

  function drawPaw(g, cx, cy, size) {
    const r = size * 0.55;
    g.beginPath();
    g.ellipse(cx, cy + r * 0.3, r * 0.52, r * 0.4, 0, 0, Math.PI * 2);
    g.ellipse(cx - r * 0.5, cy - r * 0.28, r * 0.17, r * 0.23, -0.35, 0, Math.PI * 2);
    g.ellipse(cx - r * 0.17, cy - r * 0.52, r * 0.17, r * 0.24, -0.12, 0, Math.PI * 2);
    g.ellipse(cx + r * 0.17, cy - r * 0.52, r * 0.17, r * 0.24, 0.12, 0, Math.PI * 2);
    g.ellipse(cx + r * 0.5, cy - r * 0.28, r * 0.17, r * 0.23, 0.35, 0, Math.PI * 2);
    g.fill();
  }

  /* ── 도형 ─────────────────────────────────────────────── */

  function constrain(tool, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;

    if (tool === 'line') {
      const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
      const len = Math.hypot(dx, dy);
      return {
        x: Math.round(a.x + Math.cos(angle) * len),
        y: Math.round(a.y + Math.sin(angle) * len),
      };
    }

    const size = Math.max(Math.abs(dx), Math.abs(dy));
    const height = tool === 'triangle' ? size * (Math.sqrt(3) / 2) : size;
    return {
      x: a.x + (dx < 0 ? -size : size),
      y: a.y + (dy < 0 ? -height : height),
    };
  }

  function buildPath(tool, a, b) {
    const path = new Path2D();

    if (tool === 'line') {
      path.moveTo(a.x + 0.5, a.y + 0.5);
      path.lineTo(b.x + 0.5, b.y + 0.5);
      return path;
    }

    const rect = normRect(a, b);
    const { x, y, w, h } = rect;

    if (tool === 'rect') {
      path.rect(x + 0.5, y + 0.5, w, h);
    } else if (tool === 'ellipse') {
      path.ellipse(x + w / 2, y + h / 2, Math.max(0.5, w / 2), Math.max(0.5, h / 2), 0, 0, Math.PI * 2);
    } else if (tool === 'triangle') {
      path.moveTo(x + w / 2, y + 0.5);
      path.lineTo(x + w + 0.5, y + h + 0.5);
      path.lineTo(x + 0.5, y + h + 0.5);
      path.closePath();
    }
    return path;
  }

  function commitShape(tool, a, b) {
    const path = buildPath(tool, a, b);
    actx.save();
    actx.lineWidth = state.lineWidth;
    actx.strokeStyle = state.color;
    actx.lineJoin = 'miter';
    actx.lineCap = 'butt';

    if (state.fillShapes && tool !== 'line') {
      actx.fillStyle = patternFor(state.pattern, state.color);
      actx.fill(path);
    }

    actx.stroke(path);
    actx.restore();
    renderOverlay();
  }

  /* ── 선택 ─────────────────────────────────────────────── */

  function startSelect(e, p) {
    if (state.selection && pointInRect(p, state.selection)) {
      const region = { ...state.selection };
      const before = pushUndo();
      const data = actx.getImageData(region.x, region.y, region.w, region.h);
      const floating = document.createElement('canvas');
      floating.width = region.w;
      floating.height = region.h;
      floating.getContext('2d').putImageData(data, 0, 0);

      actx.save();
      actx.fillStyle = '#fff';
      actx.fillRect(region.x, region.y, region.w, region.h);
      actx.restore();

      drag = { type: 'move', start: p, region, floating, dx: 0, dy: 0, before };
      capture(e);
      renderOverlay();
      return;
    }

    state.selection = null;
    drag = { type: 'marquee', start: p, current: p };
    capture(e);
    renderOverlay();
  }

  function deleteSelection() {
    if (!state.selection) return;
    const r = state.selection;
    pushUndo();
    actx.save();
    actx.fillStyle = '#fff';
    actx.fillRect(r.x, r.y, r.w, r.h);
    actx.restore();
    renderOverlay();
  }

  function cancelDrag() {
    if (!drag) {
      if (state.selection) {
        state.selection = null;
        renderOverlay();
      }
      return;
    }

    if (drag.type === 'move') {
      actx.putImageData(drag.before, 0, 0);
      undoStack.pop();
      refreshUndoBtn();
      state.selection = drag.region;
    }
    drag = null;
    overlay.classList.remove('panning');
    renderOverlay();
  }

  /* ── 오버레이 · marching ants ─────────────────────────── */

  function renderOverlay() {
    octx.clearRect(0, 0, W, H);

    if (drag && drag.type === 'shape') {
      octx.save();
      octx.setLineDash([4, 4]);
      octx.lineDashOffset = 0;
      octx.lineWidth = 1;
      octx.strokeStyle = '#111';
      octx.stroke(buildPath(drag.tool, drag.start, drag.current));
      octx.restore();
      return;
    }

    if (drag && drag.type === 'marquee') {
      const r = normRect(drag.start, drag.current);
      drawAnts(r, false);
      return;
    }

    if (drag && drag.type === 'move') {
      const x = drag.region.x + drag.dx;
      const y = drag.region.y + drag.dy;
      octx.drawImage(drag.floating, x, y);
      drawAnts({ x, y, w: drag.region.w, h: drag.region.h }, false);
      return;
    }

    if (state.selection) {
      drawAnts(state.selection, true);
    }
  }

  function drawAnts(rect, animate) {
    if (rect.w < 1 || rect.h < 1) return;
    octx.save();
    octx.lineWidth = 1;
    octx.setLineDash([4, 4]);
    octx.lineDashOffset = animate ? -antsOffset : 0;
    octx.strokeStyle = '#111';
    octx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);
    octx.restore();
  }

  function animate() {
    antsOffset = (antsOffset + 0.35) % 8;
    if (state.selection || drag) renderOverlay();
    requestAnimationFrame(animate);
  }

  /* ── 페인트 채우기 ────────────────────────────────────── */

  function floodFill(start) {
    const img = actx.getImageData(0, 0, W, H);
    const data = img.data;
    const startIndex = (start.y * W + start.x) * 4;
    const tr = data[startIndex];
    const tg = data[startIndex + 1];
    const tb = data[startIndex + 2];
    const ta = data[startIndex + 3];
    const [dr, dg, db] = hexToRgb(state.color);
    const bits = (PATTERN_MAP[state.pattern] || PATTERN_MAP.solid).bits;

    const visited = new Uint8Array(W * H);
    const stack = [start.y * W + start.x];
    visited[start.y * W + start.x] = 1;

    while (stack.length) {
      const index = stack.pop();
      const offset = index * 4;

      if (
        Math.abs(data[offset] - tr) > FILL_TOLERANCE ||
        Math.abs(data[offset + 1] - tg) > FILL_TOLERANCE ||
        Math.abs(data[offset + 2] - tb) > FILL_TOLERANCE ||
        Math.abs(data[offset + 3] - ta) > FILL_TOLERANCE
      ) {
        continue;
      }

      const x = index % W;
      const y = (index / W) | 0;

      if (bits[y & 7][x & 7] === '1') {
        data[offset] = dr;
        data[offset + 1] = dg;
        data[offset + 2] = db;
      } else {
        data[offset] = 255;
        data[offset + 1] = 255;
        data[offset + 2] = 255;
      }
      data[offset + 3] = 255;

      if (x > 0 && !visited[index - 1]) {
        visited[index - 1] = 1;
        stack.push(index - 1);
      }
      if (x < W - 1 && !visited[index + 1]) {
        visited[index + 1] = 1;
        stack.push(index + 1);
      }
      if (y > 0 && !visited[index - W]) {
        visited[index - W] = 1;
        stack.push(index - W);
      }
      if (y < H - 1 && !visited[index + W]) {
        visited[index + W] = 1;
        stack.push(index + W);
      }
    }

    actx.putImageData(img, 0, 0);
  }

  /* ── 실행취소 ─────────────────────────────────────────── */

  function pushUndo() {
    const snapshot = actx.getImageData(0, 0, W, H);
    undoStack.push(snapshot);
    if (undoStack.length > MAX_UNDO) undoStack.shift();
    refreshUndoBtn();
    return snapshot;
  }

  function undo() {
    if (!undoStack.length) return;
    drag = null;
    state.selection = null;
    actx.putImageData(undoStack.pop(), 0, 0);
    refreshUndoBtn();
    renderOverlay();
  }

  function refreshUndoBtn() {
    undoBtn.disabled = undoStack.length === 0;
  }

  /* ── 상단 바 ──────────────────────────────────────────── */

  function bindTopbar() {
    zoomBtn.addEventListener('click', () => setZoom(state.zoom === 1 ? 2 : 1));
    undoBtn.addEventListener('click', undo);
    clearBtn.addEventListener('click', clearCanvas);
    saveBtn.addEventListener('click', savePng);
  }

  function setZoom(zoom) {
    state.zoom = zoom;
    stage.classList.toggle('zoomed', zoom === 2);
    zoomBtn.textContent = zoom === 2 ? '200%' : '100%';
    zoomBtn.setAttribute('aria-pressed', String(zoom === 2));
    viewport.scrollLeft = 0;
    viewport.scrollTop = 0;
  }

  function clearCanvas() {
    if (!window.confirm('그림판을 모두 지울까요?')) return;
    pushUndo();
    state.selection = null;
    actx.save();
    actx.fillStyle = '#fff';
    actx.fillRect(0, 0, W, H);
    actx.restore();
    renderOverlay();
  }

  function savePng() {
    art.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'picopaint.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
  }

  /* ── 키보드 ───────────────────────────────────────────── */

  function isTypingTarget(target) {
    if (!target) return false;
    return (
      target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'SELECT' ||
      target.isContentEditable
    );
  }

  function bindKeys() {
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', () => {
      if (tempTool) {
        setTool(tempTool);
        tempTool = null;
      }
    });
  }

  function onKeyDown(e) {
    if (isTypingTarget(e.target)) return;

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      undo();
      return;
    }

    if (e.code === 'Space') {
      if (e.target && e.target.tagName === 'BUTTON') return;
      e.preventDefault();
      if (!e.repeat && state.tool !== 'hand') {
        tempTool = state.tool;
        setTool('hand');
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      cancelDrag();
      return;
    }

    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (state.selection) {
        e.preventDefault();
        deleteSelection();
      }
      return;
    }

    if (e.key === '[' || e.key === ']') {
      e.preventDefault();
      const index = WIDTHS.indexOf(state.lineWidth);
      const next = Math.max(0, Math.min(WIDTHS.length - 1, index + (e.key === ']' ? 1 : -1)));
      state.lineWidth = WIDTHS[next];
      refreshWidths();
      return;
    }

    if (/^[1-4]$/.test(e.key)) {
      state.lineWidth = WIDTHS[Number(e.key) - 1];
      refreshWidths();
      return;
    }

    const tool = KEY_TOOL[e.key.toLowerCase()];
    if (tool) {
      e.preventDefault();
      setTool(tool);
    }
  }

  function onKeyUp(e) {
    if (e.code === 'Space' && tempTool) {
      setTool(tempTool);
      tempTool = null;
    }
  }
})();
