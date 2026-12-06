/* PicoPaint — 컬러 팔레트, 패턴, 메뉴, 단축키, 상태 바 */
(function (PP) {
  'use strict';

  const C = PP.canvas;
  let S = null;

  const COLORS = [
    '#FF2D55', '#FF6B35', '#FFB800', '#FFE600',
    '#34C759', '#00C7BE', '#32ADE6', '#007AFF',
    '#5856D6', '#AF52DE', '#FF2DAC', '#FF8FAB',
    '#A2845E', '#1C1C28', '#8E8E93', '#FFFFFF',
  ];

  const TOOL_NAMES = {
    select: '선택', hand: '손', pencil: '펜', spray: '스프레이',
    eraser: '지우개', brush: '페인트', bucket: '채우기', shape: '도형',
  };

  const SHAPE_NAMES = {
    line: '선', rect: '사각형', rectFill: '채운 사각형',
    ellipse: '타원', ellipseFill: '채운 타원', roundRect: '둥근 사각형',
  };

  const SHAPE_ORDER = ['line', 'rect', 'rectFill', 'ellipse', 'ellipseFill', 'roundRect'];

  const els = {};

  function $(sel) { return document.querySelector(sel); }
  function $all(sel) { return Array.from(document.querySelectorAll(sel)); }

  /* ── 초기화 ───────────────────────────────────────── */

  function init() {
    S = PP.state;

    els.shapes = $('#shapes');
    els.patterns = $('#patterns');
    els.colors = $('#colors');
    els.colorInput = $('#color-input');
    els.sprayOptions = $('#spray-options');
    els.sprayPattern = $('#spray-pattern');
    els.sizeOptions = $('#size-options');
    els.sizeRange = $('#size-range');
    els.sizeLabel = $('#size-label');
    els.sizeValue = $('#size-value');
    els.coords = $('#status-coords');
    els.zoom = $('#status-zoom');
    els.tool = $('#status-tool');
    els.statusColor = $('#status-color');
    els.statusSwatch = $('#status-swatch');
    els.help = $('#help');

    buildColors();
    buildPatterns();
    bindTools();
    bindShapes();
    bindOptions();
    bindMenus();
    bindKeys();

    setColor(S.color);
    setTool('pencil');
    setShape('line');
    setPattern(0);
    setZoom(1);
    updateHistoryButtons();
  }

  /* ── 색 팔레트 ────────────────────────────────────── */

  function buildColors() {
    COLORS.forEach((color) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'swatch';
      btn.dataset.color = color.toLowerCase();
      btn.style.background = color;
      btn.title = color;
      btn.setAttribute('aria-label', '색: ' + color);
      btn.setAttribute('aria-pressed', 'false');
      btn.addEventListener('click', () => setColor(color));
      els.colors.appendChild(btn);
    });

    els.colorInput.addEventListener('input', () => setColor(els.colorInput.value));
  }

  function setColor(hex) {
    const color = hex.toLowerCase();
    S.color = color;

    $all('.swatch').forEach((b) => {
      const on = b.dataset.color === color;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });

    if (els.colorInput.value.toLowerCase() !== color) {
      els.colorInput.value = color;
    }

    if (els.statusColor) els.statusColor.textContent = color.toUpperCase();
    if (els.statusSwatch) els.statusSwatch.style.background = color;

    refreshPatternPreviews();
  }

  /* ── 패턴 팔레트 ──────────────────────────────────── */

  function buildPatterns() {
    PP.patterns.PATTERNS.forEach((p) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pattern';
      btn.dataset.pattern = String(p.id);
      btn.title = p.name;
      btn.setAttribute('aria-label', '패턴: ' + p.name);
      btn.setAttribute('aria-pressed', 'false');

      const cv = document.createElement('canvas');
      cv.width = 8;
      cv.height = 8;
      btn.appendChild(cv);

      btn.addEventListener('click', () => setPattern(p.id));
      btn.addEventListener('dblclick', () => fillSelectionWith(p.id));
      els.patterns.appendChild(btn);
    });

    refreshPatternPreviews();
  }

  function refreshPatternPreviews() {
    if (!S) return;
    $all('.pattern').forEach((b) => {
      const id = Number(b.dataset.pattern);
      const cv = b.querySelector('canvas');
      if (!cv) return;
      const ctx = cv.getContext('2d');
      ctx.clearRect(0, 0, 8, 8);
      ctx.drawImage(PP.patterns.getTile(id, S.color), 0, 0);
    });
  }

  function setPattern(id) {
    S.pattern = id;
    $all('.pattern').forEach((b) => {
      const on = Number(b.dataset.pattern) === id;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  function fillSelectionWith(id) {
    const sel = S.selection;
    if (!sel || sel.w < 1 || sel.h < 1) {
      setPattern(id);
      return;
    }
    PP.history.push();
    C.dctx.fillStyle = PP.getPattern(C.dctx, id, S.color);
    C.dctx.fillRect(sel.x, sel.y, sel.w, sel.h);
    S.dirty = true;
    setPattern(id);
    C.render();
    updateHistoryButtons();
  }

  /* ── 도구 / 도형 / 옵션 ───────────────────────────── */

  function bindTools() {
    $all('.tool').forEach((btn) => {
      btn.addEventListener('click', () => setTool(btn.dataset.tool));
    });
  }

  function setTool(tool) {
    S.tool = tool;
    $all('.tool').forEach((b) => {
      const on = b.dataset.tool === tool;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    if (els.shapes) els.shapes.hidden = tool !== 'shape';
    if (els.sprayOptions) els.sprayOptions.hidden = tool !== 'spray';

    const hasSize = tool === 'pencil' || tool === 'eraser' || tool === 'brush';
    if (els.sizeOptions) els.sizeOptions.hidden = !hasSize;
    if (hasSize) syncSize();

    if (PP.tools) PP.tools.refreshCursor();
    updateStatus();
  }

  function syncSize() {
    if (!els.sizeRange) return;
    const size = (S.sizes && S.sizes[S.tool]) || 1;
    els.sizeRange.value = String(size);
    if (els.sizeValue) els.sizeValue.textContent = String(size);
    if (els.sizeLabel) els.sizeLabel.textContent = TOOL_NAMES[S.tool] + ' 굵기';
  }

  function bindShapes() {
    $all('#shapes button').forEach((btn) => {
      btn.addEventListener('click', () => setShape(btn.dataset.shape));
    });
  }

  function setShape(shape) {
    S.shape = shape;
    $all('#shapes button').forEach((b) => {
      const on = b.dataset.shape === shape;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    updateStatus();
  }

  function bindOptions() {
    els.sprayPattern.addEventListener('change', () => {
      S.sprayPattern = els.sprayPattern.checked;
    });

    els.sizeRange.addEventListener('input', () => {
      const tool = S.tool;
      if (!S.sizes || S.sizes[tool] === undefined) return;
      S.sizes[tool] = Number(els.sizeRange.value);
      if (els.sizeValue) els.sizeValue.textContent = els.sizeRange.value;
    });
  }

  /* ── 메뉴 ─────────────────────────────────────────── */

  function bindMenus() {
    $all('.menu-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const menu = btn.closest('.menu');
        const wasOpen = menu.classList.contains('open');
        $all('.menu').forEach((m) => m.classList.remove('open'));
        if (!wasOpen) menu.classList.add('open');
      });
    });

    document.addEventListener('click', () => {
      $all('.menu').forEach((m) => m.classList.remove('open'));
    });

    $all('.dropdown button').forEach((btn) => {
      btn.addEventListener('click', () => {
        $all('.menu').forEach((m) => m.classList.remove('open'));
        runAction(btn.dataset.action, btn);
      });
    });
  }

  function runAction(action, btn) {
    switch (action) {
      case 'new': newDoc(); break;
      case 'export': exportPNG(); break;
      case 'undo': undo(); break;
      case 'redo': redo(); break;
      case 'delete': PP.tools.deleteSelection(); break;
      case 'zoom': setZoom(Number(btn.dataset.zoom)); break;
      case 'help': showHelp(); break;
      default: break;
    }
  }

  function newDoc() {
    if (S.dirty && !window.confirm('저장하지 않은 그림이 있습니다. 새로 시작할까요?')) return;
    C.reset();
    PP.history.reset();
    S.selection = null;
    S.dirty = false;
    C.render();
    updateHistoryButtons();
  }

  function exportPNG() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const name = 'picopaint-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate())
      + '-' + pad(d.getHours()) + pad(d.getMinutes()) + '.png';

    C.doc.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    }, 'image/png');
  }

  function undo() {
    if (!PP.history.undo()) return;
    S.selection = null;
    S.dirty = true;
    C.render();
    updateHistoryButtons();
  }

  function redo() {
    if (!PP.history.redo()) return;
    S.selection = null;
    S.dirty = true;
    C.render();
    updateHistoryButtons();
  }

  function setZoom(z) {
    S.zoom = z;
    C.setZoom(z);
    if (els.zoom) els.zoom.textContent = (z * 100) + '%';
    $all('[data-action="zoom"]').forEach((b) => {
      b.classList.toggle('checked', Number(b.dataset.zoom) === z);
    });
    updateStatus();
  }

  function showHelp() {
    if (!els.help) return;
    if (typeof els.help.showModal === 'function') {
      if (!els.help.open) els.help.showModal();
    } else {
      els.help.setAttribute('open', '');
    }
  }

  /* ── 상태 바 / 메뉴 상태 ──────────────────────────── */

  function updateCoords(p) {
    if (!els.coords) return;
    els.coords.textContent = p ? (p.x + ', ' + p.y) : '–';
  }

  function updateStatus() {
    if (!S) return;
    if (els.tool) {
      els.tool.textContent = S.tool === 'shape'
        ? TOOL_NAMES.shape + ' · ' + SHAPE_NAMES[S.shape]
        : TOOL_NAMES[S.tool];
    }
    if (els.zoom) els.zoom.textContent = (S.zoom * 100) + '%';
  }

  function updateHistoryButtons() {
    const u = $('[data-action="undo"]');
    const r = $('[data-action="redo"]');
    if (u) u.disabled = !PP.history.canUndo();
    if (r) r.disabled = !PP.history.canRedo();
  }

  /* ── 키보드 ───────────────────────────────────────── */

  function bindKeys() {
    document.addEventListener('keydown', (e) => {
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (els.help && els.help.open) return;

      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      if (mod) {
        if (key === 'z') {
          e.preventDefault();
          if (e.shiftKey) redo(); else undo();
        } else if (key === 's') {
          e.preventDefault();
          exportPNG();
        }
        return;
      }

      if (e.code === 'Space') {
        if (!S.spaceHand) {
          S.spaceHand = true;
          PP.tools.refreshCursor();
        }
        e.preventDefault();
        return;
      }

      if (e.key === 'Escape') {
        PP.tools.clearSelection();
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        PP.tools.deleteSelection();
        return;
      }

      if (e.key === '?') {
        showHelp();
        return;
      }

      const toolMap = {
        v: 'select', h: 'hand', p: 'pencil', a: 'spray',
        e: 'eraser', b: 'brush', g: 'bucket', s: 'shape',
      };

      if (!mod && toolMap[key]) {
        e.preventDefault();
        setTool(toolMap[key]);
        return;
      }

      if (S.tool === 'shape' && /^[1-6]$/.test(e.key)) {
        e.preventDefault();
        setShape(SHAPE_ORDER[Number(e.key) - 1]);
      }
    });

    document.addEventListener('keyup', (e) => {
      if (e.code === 'Space') {
        S.spaceHand = false;
        PP.tools.refreshCursor();
      }
    });

    window.addEventListener('blur', () => {
      S.spaceHand = false;
      PP.tools.refreshCursor();
    });
  }

  PP.ui = {
    init,
    setTool,
    setShape,
    setPattern,
    setColor,
    setZoom,
    updateCoords,
    updateStatus,
    updateHistoryButtons,
  };
})(window.PP = window.PP || {});
