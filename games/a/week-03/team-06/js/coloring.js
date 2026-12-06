/* picopaint coloring — 앱 로직 (SVG 영역 채색) */
(function () {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var KEY = 'picopaint-coloring:v1';
  var MAX_HISTORY = 50;

  PP.state = {
    tool: 'fill',
    color: '#f2708a',
    pattern: null,
    sceneId: null,
  };

  var history = [];
  var paper, svg, regions = [];
  var saveTimer = null;
  var sceneIndex = 0;

  function $(id) { return document.getElementById(id); }

  function setFill(el, fill) {
    if (fill == null) el.removeAttribute('fill');
    else el.setAttribute('fill', fill);
  }

  /* ---------------- 패턴 defs ---------------- */

  function ensurePattern(idx, hex) {
    hex = (hex || '#111111').toLowerCase();
    var id = 'cp-p' + idx + '-' + hex.slice(1);
    if (svg.querySelector('#' + id)) return id;

    var p = PP.CP_PATTERNS[idx];
    var pat = document.createElementNS(NS, 'pattern');
    pat.setAttribute('id', id);
    pat.setAttribute('width', p.w);
    pat.setAttribute('height', p.h);
    pat.setAttribute('patternUnits', 'userSpaceOnUse');
    if (p.rotate) pat.setAttribute('patternTransform', 'rotate(' + p.rotate + ')');
    pat.innerHTML = '<rect width="' + p.w + '" height="' + p.h + '" fill="#ffffff"/>' + p.draw(hex);
    svg.querySelector('defs').appendChild(pat);
    return id;
  }

  /* ---------------- 역사(undo) ---------------- */

  function pushAction(action) {
    history.push(action);
    if (history.length > MAX_HISTORY) history.shift();
    updateUndo();
  }

  function undo() {
    var action = history.pop();
    if (!action) return;
    if (action.type === 'all') {
      action.items.forEach(function (it) { setFill(it.el, it.prev); });
    } else {
      setFill(action.el, action.prev);
    }
    updateUndo();
    saveSoon();
  }

  function updateUndo() {
    var btn = document.querySelector('[data-action="undo"]');
    if (btn) btn.disabled = history.length === 0;
  }

  /* ---------------- 채색 ---------------- */

  function applyRegion(el, mode) {
    if (mode === 'erase') {
      if (el.getAttribute('fill') === '#ffffff') return;
      pushAction({ el: el, prev: el.getAttribute('fill') });
      setFill(el, '#ffffff');
      saveSoon();
      return;
    }

    if (mode === 'dropper') {
      pickColor(el);
      return;
    }

    var fill;
    if (PP.state.pattern == null) {
      fill = PP.state.color;
    } else {
      fill = 'url(#' + ensurePattern(PP.state.pattern, PP.state.color) + ')';
    }
    if (el.getAttribute('fill') === fill) return;

    pushAction({ el: el, prev: el.getAttribute('fill') });
    setFill(el, fill);
    saveSoon();
  }

  function pickColor(el) {
    var fill = el.getAttribute('fill');
    if (!fill) return;
    if (fill.charAt(0) === '#') {
      PP.state.color = fill.length === 4
        ? '#' + fill[1] + fill[1] + fill[2] + fill[2] + fill[3] + fill[3]
        : fill;
      PP.state.pattern = null;
      updateUI();
      setTool('fill');
      return;
    }
    var m = fill.match(/cp-p(\d+)-([0-9a-f]{6})/i);
    if (m) {
      PP.state.pattern = Number(m[1]);
      PP.state.color = '#' + m[2].toLowerCase();
      updateUI();
    }
    setTool('fill');
  }

  /* ---------------- 도안 로드 ---------------- */

  function loadScene(id, fills, keepHistory) {
    var scene = PP.sceneById(id) || PP.CP_SCENES[0];
    sceneIndex = PP.CP_SCENES.indexOf(scene);

    paper.innerHTML = PP.buildSceneSVG(scene);
    svg = paper.querySelector('svg');
    regions = Array.prototype.slice.call(svg.querySelectorAll('.cp-region'));
    regions.forEach(function (el, i) { el.setAttribute('data-i', i); });

    PP.state.sceneId = scene.id;

    var saved = fills || readScene(scene.id);
    if (saved) restoreFills(saved);

    if (!keepHistory) history = [];
    updateUndo();

    $('titleLabel').textContent = scene.title;
    $('counter').textContent = (sceneIndex + 1) + ' / ' + PP.CP_SCENES.length;
    document.title = 'picopaint — ' + scene.title;

    markGallery();
    writeMeta();
    updateUI();
  }

  function restoreFills(fills) {
    fills.forEach(function (pair) {
      var el = regions[pair[0]];
      if (!el) return;
      var fill = pair[1];
      if (typeof fill !== 'string') return;
      var m = fill.match(/cp-p(\d+)-([0-9a-f]{6})/i);
      if (m) {
        var pid = ensurePattern(Number(m[1]), '#' + m[2].toLowerCase());
        setFill(el, 'url(#' + pid + ')');
      } else {
        setFill(el, fill);
      }
    });
  }

  /* ---------------- 저장 ---------------- */

  function collectFills() {
    var out = [];
    regions.forEach(function (el, i) {
      var f = el.getAttribute('fill');
      if (f && f !== '#ffffff' && f !== '#fff') out.push([i, f]);
    });
    return out;
  }

  function saveNow() {
    if (!PP.state.sceneId) return;
    try {
      localStorage.setItem(KEY + ':' + PP.state.sceneId, JSON.stringify(collectFills()));
    } catch (e) { /* ignore */ }
  }

  function saveSoon() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 500);
  }

  function readScene(id) {
    try {
      var raw = localStorage.getItem(KEY + ':' + id);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function writeMeta() {
    try { localStorage.setItem(KEY + ':last', PP.state.sceneId); } catch (e) { /* ignore */ }
  }

  function hasWork(id) {
    var f = readScene(id);
    return !!(f && f.length);
  }

  /* ---------------- 전체 지우기 ---------------- */

  function clearAll() {
    var items = regions.map(function (el) {
      return { el: el, prev: el.getAttribute('fill') };
    });
    var changed = items.some(function (it) { return it.prev && it.prev !== '#ffffff'; });
    if (!changed) return;
    pushAction({ type: 'all', items: items });
    regions.forEach(function (el) { setFill(el, '#ffffff'); });
    saveSoon();
  }

  /* ---------------- UI ---------------- */

  var TOOLS = [
    {
      id: 'fill', name: '채우기', key: 'G',
      icon: '<path d="M4.5 11.8 11 5.3l6.7 6.7-6.5 6.5z"/><path d="M8.2 8.6l3 3"/>' +
            '<path d="M19.2 14.4c1.2 1.6 1.9 2.6 1.9 3.5a1.9 1.9 0 1 1-3.8 0c0-.9.7-1.9 1.9-3.5z"/>',
    },
    {
      id: 'erase', name: '지우개', key: 'E',
      icon: '<path d="M4.2 16.3 12 8.5l5.8 5.8-4.7 4.7H7z"/><path d="M9.2 11.5l4.8 4.8"/><path d="M4 20h15"/>',
    },
    {
      id: 'dropper', name: '스포이드', key: 'I',
      icon: '<path d="M4 20l1-4 9-9 3 3-9 9-4 1z"/><path d="M14.6 5.4l2-2a2.1 2.1 0 0 1 3 3l-2 2"/><path d="M12 8l4 4"/>',
    },
  ];

  function svgIcon(inner) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true">' + inner + '</svg>';
  }

  function buildTools() {
    var grid = $('toolGrid');
    TOOLS.forEach(function (t) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'tool';
      b.dataset.tool = t.id;
      b.title = t.name + ' (' + t.key + ')';
      b.setAttribute('aria-label', t.name);
      b.innerHTML = svgIcon(t.icon);
      b.addEventListener('click', function () { setTool(t.id); });
      grid.appendChild(b);
    });

    var clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'tool';
    clear.title = '전체 지우기';
    clear.setAttribute('aria-label', '전체 지우기');
    clear.innerHTML = svgIcon('<path d="M5 7h14"/><path d="M9 7V5h6v2"/><path d="M7 7l1 12h8l1-12"/><path d="M10 11v5M14 11v5"/>');
    clear.addEventListener('click', clearAll);
    grid.appendChild(clear);
  }

  function buildColors() {
    var grid = $('colorGrid');
    PP.CP_COLORS.forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'color-btn';
      b.dataset.color = c.hex;
      b.title = c.name;
      b.setAttribute('aria-label', c.name);
      b.style.background = c.hex;
      b.addEventListener('click', function () {
        PP.state.color = c.hex;
        if (PP.state.tool === 'dropper') setTool('fill');
        updateUI();
      });
      grid.appendChild(b);
    });
  }

  function buildPatterns() {
    var grid = $('patternPalette');
    PP.CP_PATTERNS.forEach(function (p, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'pattern-btn';
      b.dataset.pattern = i;
      b.title = p.name;
      b.setAttribute('aria-label', '패턴 ' + p.name);
      var img = document.createElement('img');
      img.src = PP.patternPreview(p, '#111111', 34);
      img.alt = '';
      img.draggable = false;
      b.appendChild(img);
      b.addEventListener('click', function () {
        PP.state.pattern = PP.state.pattern === i ? null : i;
        if (PP.state.tool === 'dropper') setTool('fill');
        updateUI();
      });
      grid.appendChild(b);
    });

    var solid = $('solidBtn');
    solid.addEventListener('click', function () {
      PP.state.pattern = null;
      updateUI();
    });
  }

  function buildGallery() {
    var grid = $('galleryGrid');
    PP.CP_SCENES.forEach(function (scene, i) {
      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'card';
      card.dataset.scene = scene.id;

      var img = document.createElement('img');
      img.src = PP.sceneThumb(scene);
      img.alt = scene.title;
      img.draggable = false;

      var cap = document.createElement('span');
      cap.className = 'card-title';
      cap.textContent = scene.title;

      var num = document.createElement('span');
      num.className = 'card-num';
      num.textContent = String(i + 1).padStart(2, '0');

      card.appendChild(img);
      card.appendChild(cap);
      card.appendChild(num);
      card.addEventListener('click', function () {
        saveNow();
        loadScene(scene.id);
        closeGallery();
      });
      grid.appendChild(card);
    });
  }

  function markGallery() {
    document.querySelectorAll('.card').forEach(function (card) {
      var id = card.dataset.scene;
      card.classList.toggle('active', id === PP.state.sceneId);
      card.classList.toggle('done', hasWork(id));
    });
  }

  function setTool(id) {
    PP.state.tool = id;
    updateUI();
  }

  function updateUI() {
    var s = PP.state;
    document.querySelectorAll('.tool').forEach(function (b) {
      b.classList.toggle('active', b.dataset.tool === s.tool);
    });
    document.querySelectorAll('.color-btn').forEach(function (b) {
      b.classList.toggle('active', b.dataset.color === s.color);
    });
    document.querySelectorAll('.pattern-btn').forEach(function (b) {
      b.classList.toggle('active', s.pattern != null && Number(b.dataset.pattern) === s.pattern);
    });
    $('solidBtn').classList.toggle('active', s.pattern == null);

    var c = PP.CP_COLORS.filter(function (x) { return x.hex === s.color; })[0];
    var colName = c ? c.name : s.color;
    var hint = s.pattern == null
      ? '단색 · ' + colName
      : '패턴 · ' + PP.CP_PATTERNS[s.pattern].name + ' · ' + colName;
    $('fillHint').textContent = hint;

    var dot = $('fillDot');
    dot.style.background = s.color;
    if (s.pattern == null) {
      dot.style.backgroundImage = 'none';
    } else {
      dot.style.backgroundImage = 'url("' + PP.patternPreview(PP.CP_PATTERNS[s.pattern], s.color, 26) + '")';
      dot.style.backgroundSize = 'cover';
    }

    $('paper').style.cursor = s.tool === 'dropper' ? 'copy' : 'crosshair';
    if (s.tool === 'erase') $('paper').style.cursor = 'cell';
  }

  /* ---------------- 갤러리 ---------------- */

  function openGallery() {
    saveNow();
    $('gallery').classList.add('open');
    $('gallery').removeAttribute('hidden');
    markGallery();
  }

  function closeGallery() {
    $('gallery').classList.remove('open');
    $('gallery').setAttribute('hidden', '');
  }

  /* ---------------- 저장(이미지) ---------------- */

  PP.lastExport = null;

  function exportPNG() {
    if (!svg) return;
    var clone = svg.cloneNode(true);
    clone.setAttribute('xmlns', NS);
    clone.setAttribute('width', '1200');
    clone.setAttribute('height', '1200');
    var str = new XMLSerializer().serializeToString(clone);

    var blob = new Blob([str], { type: 'image/svg+xml;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var img = new Image();

    img.onload = function () {
      var cv = document.createElement('canvas');
      cv.width = 1200;
      cv.height = 1200;
      var cx = cv.getContext('2d');
      cx.fillStyle = '#ffffff';
      cx.fillRect(0, 0, 1200, 1200);
      cx.drawImage(img, 0, 0, 1200, 1200);
      URL.revokeObjectURL(url);

      cv.toBlob(function (b) {
        var a = document.createElement('a');
        var objUrl = URL.createObjectURL(b);
        a.href = objUrl;
        a.download = (PP.state.sceneId || 'coloring') + '.png';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(objUrl); }, 1000);
        PP.lastExport = 'ok';
      }, 'image/png');
    };

    img.onerror = function () {
      PP.lastExport = 'error';
      URL.revokeObjectURL(url);
    };

    img.src = url;
  }

  /* ---------------- 이벤트 ---------------- */

  function bind() {
    paper.addEventListener('pointerdown', function (ev) {
      var el = ev.target.closest ? ev.target.closest('.cp-region') : null;
      if (!el) return;
      ev.preventDefault();
      applyRegion(el, PP.state.tool);
    });

    document.addEventListener('click', function (ev) {
      if (!ev.target.closest('.menu-wrap')) closeMenus();
    });

    document.querySelectorAll('.menu-wrap').forEach(function (w) {
      var btn = w.querySelector('.menu-btn');
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var wasOpen = w.classList.contains('open');
        closeMenus();
        if (!wasOpen) w.classList.add('open');
      });
    });

    document.querySelectorAll('[data-action]').forEach(function (b) {
      b.addEventListener('click', function () {
        closeMenus();
        var fn = ACTIONS[b.dataset.action];
        if (fn) fn();
      });
    });

    $('templateBtn').addEventListener('click', openGallery);
    $('templateBtn2').addEventListener('click', openGallery);
    $('galleryClose').addEventListener('click', closeGallery);
    $('gallery').addEventListener('click', function (ev) {
      if (ev.target === $('gallery')) closeGallery();
    });

    window.addEventListener('keydown', function (ev) {
      var key = ev.key;

      if (ev.metaKey || ev.ctrlKey) {
        if (key.toLowerCase() === 'z') { ev.preventDefault(); undo(); }
        else if (key.toLowerCase() === 's') { ev.preventDefault(); exportPNG(); }
        else if (key.toLowerCase() === 'o') { ev.preventDefault(); openGallery(); }
        return;
      }

      if (key === 'Escape') {
        closeMenus();
        if ($('gallery').classList.contains('open')) closeGallery();
        return;
      }

      var map = { g: 'fill', e: 'erase', i: 'dropper' };
      if (map[key.toLowerCase()]) {
        ev.preventDefault();
        setTool(map[key.toLowerCase()]);
      } else if (key.toLowerCase() === 't') {
        ev.preventDefault();
        openGallery();
      }
    });

    window.addEventListener('beforeunload', saveNow);
  }

  function closeMenus() {
    document.querySelectorAll('.menu-wrap.open').forEach(function (w) { w.classList.remove('open'); });
  }

  var ACTIONS = {
    gallery: openGallery,
    save: exportPNG,
    undo: undo,
    clear: clearAll,
  };

  /* ---------------- 시작 ---------------- */

  function init() {
    paper = $('paper');

    buildTools();
    buildColors();
    buildPatterns();
    buildGallery();
    bind();

    var last = null;
    try { last = localStorage.getItem(KEY + ':last'); } catch (e) { /* ignore */ }
    if (!last) last = PP.CP_SCENES[0].id;

    loadScene(last);
    updateUI();

    if (!hasWork(last)) openGallery();
  }

  init();
})();
