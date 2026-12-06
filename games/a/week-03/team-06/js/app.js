/* picopaint — 앱 초기화 / 이벤트 배선 */
(function () {
  'use strict';

  PP.W = 720;
  PP.H = 480;

  PP.state = {
    tool: 'pencil',
    color: '#000000',
    pattern: 0,
    lineWidth: 2,
    sel: null,
    floating: null,
    pan: { x: 0, y: 0 },
  };

  var STORAGE_KEY = 'picopaint:v1';
  var saveTimer = null;
  var dragging = false;
  var activeTool = null;

  function byId(id) { return document.getElementById(id); }

  function canvasPoint(ev) {
    var r = PP.ctx.base.canvas.getBoundingClientRect();
    return {
      x: (ev.clientX - r.left) * (PP.W / r.width),
      y: (ev.clientY - r.top) * (PP.H / r.height),
    };
  }

  /* ---------------- 캔버스 / 팬 ---------------- */

  PP.applyPan = function () {
    var vp = byId('viewport');
    var p = PP.state.pan;
    p.x = Math.min(0, Math.max(vp.clientWidth - PP.W, p.x));
    p.y = Math.min(0, Math.max(vp.clientHeight - PP.H, p.y));
    byId('stack').style.transform = 'translate(' + p.x + 'px, ' + p.y + 'px)';
  };

  PP.resetPan = function () {
    var vp = byId('viewport');
    PP.state.pan = {
      x: Math.round((vp.clientWidth - PP.W) / 2),
      y: Math.round((vp.clientHeight - PP.H) / 2),
    };
    PP.applyPan();
  };

  PP.updateCursor = function () {
    var t = PP.tools[PP.state.tool];
    PP.ctx.base.canvas.style.cursor = (t && t.cursor) || 'crosshair';
  };

  PP.setTool = function (id) {
    if (!PP.tools[id]) return;
    if (PP.state.tool === 'select' && id !== 'select') PP.clearSelection();
    PP.state.tool = id;
    PP.UI.update();
  };

  /* ---------------- 저장 / 복원 ---------------- */

  function saveNow() {
    try {
      localStorage.setItem(STORAGE_KEY, PP.ctx.base.canvas.toDataURL('image/png'));
    } catch (e) {
      /* 용량 초과 등은 무시 */
    }
  }

  PP.scheduleSave = function () {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 800);
  };

  function restore() {
    var data;
    try { data = localStorage.getItem(STORAGE_KEY); } catch (e) { data = null; }
    if (!data) return;
    var img = new Image();
    img.onload = function () {
      PP.ctx.base.drawImage(img, 0, 0);
    };
    img.src = data;
  }

  /* ---------------- 메뉴 동작 ---------------- */

  PP.actions = {
    newDoc: function () {
      if (!confirm('새 캔버스를 시작할까요? 현재 그림은 사라집니다.')) return;
      PP.state.sel = null;
      PP.state.floating = null;
      PP.stopAnts();
      var b = PP.ctx.base;
      b.fillStyle = '#ffffff';
      b.fillRect(0, 0, PP.W, PP.H);
      PP.ctx.overlay.clearRect(0, 0, PP.W, PP.H);
      PP.ctx.ui.clearRect(0, 0, PP.W, PP.H);
      PP.history.clear();
      PP.resetPan();
      saveNow();
    },

    saveImage: function () {
      var a = document.createElement('a');
      a.href = PP.ctx.base.canvas.toDataURL('image/png');
      a.download = 'untitled.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
    },

    undo: function () {
      if (PP.state.sel || PP.state.floating) {
        PP.state.sel = null;
        PP.state.floating = null;
        PP.stopAnts();
      }
      if (PP.history.undo()) PP.scheduleSave();
    },

    clear: function () {
      PP.snapshot();
      var b = PP.ctx.base;
      b.fillStyle = '#ffffff';
      b.fillRect(0, 0, PP.W, PP.H);
      PP.state.sel = null;
      PP.state.floating = null;
      PP.stopAnts();
      PP.scheduleSave();
    },

    selectPattern: function () {
      PP.setTool('pattern');
    },
  };

  /* ---------------- 포인터 ---------------- */

  function bindPointer() {
    var base = PP.ctx.base.canvas;

    base.addEventListener('pointerdown', function (ev) {
      if (ev.button !== 0) return;
      ev.preventDefault();

      try { base.setPointerCapture(ev.pointerId); } catch (e) { /* noop */ }

      dragging = true;
      activeTool = PP.state.tool;
      var tool = PP.tools[activeTool];
      if (tool && tool.begin) tool.begin(canvasPoint(ev), ev);
    });

    base.addEventListener('pointermove', function (ev) {
      if (!dragging) return;
      var tool = PP.tools[activeTool];
      if (tool && tool.move) tool.move(canvasPoint(ev), ev);
    });

    function finish(ev) {
      if (!dragging) return;
      dragging = false;
      try { base.releasePointerCapture(ev.pointerId); } catch (e) { /* noop */ }
      var tool = PP.tools[activeTool];
      if (tool && tool.end) tool.end(canvasPoint(ev), ev);
    }

    base.addEventListener('pointerup', finish);
    base.addEventListener('pointercancel', function (ev) {
      if (!dragging) return;
      dragging = false;
      try { base.releasePointerCapture(ev.pointerId); } catch (e) { /* noop */ }
      var tool = PP.tools[activeTool];
      if (tool && tool.cancel) tool.cancel();
    });

    base.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });

    window.addEventListener('resize', PP.applyPan);
  }

  /* ---------------- 키보드 ---------------- */

  var TOOL_KEYS = {
    v: 'select', h: 'hand', g: 'bucket', b: 'pencil', e: 'eraser',
    l: 'line', r: 'rect', o: 'oval', u: 'roundRect', k: 'heart', p: 'pattern',
  };

  function bindKeys() {
    window.addEventListener('keydown', function (ev) {
      var key = ev.key;

      if (ev.metaKey || ev.ctrlKey) {
        if (key.toLowerCase() === 'z') {
          ev.preventDefault();
          PP.actions.undo();
        } else if (key.toLowerCase() === 's') {
          ev.preventDefault();
          PP.actions.saveImage();
        }
        return;
      }

      if (key === 'Escape') {
        PP.UI.closeMenus();
        if (dragging) {
          var tool = PP.tools[activeTool];
          if (tool && tool.cancel) tool.cancel();
          dragging = false;
        } else {
          PP.clearSelection();
        }
        return;
      }

      if (key === 'Enter') {
        PP.commitSelection();
        return;
      }

      if (key === 'Delete' || key === 'Backspace') {
        var s = PP.state.sel;
        if (!s) return;
        ev.preventDefault();
        PP.commitSelection();
        PP.snapshot();
        PP.ctx.base.fillStyle = '#ffffff';
        PP.ctx.base.fillRect(s.x, s.y, s.w, s.h);
        PP.state.sel = null;
        PP.stopAnts();
        PP.scheduleSave();
        return;
      }

      var id = TOOL_KEYS[key.toLowerCase()];
      if (id) {
        ev.preventDefault();
        PP.setTool(id);
      }
    });
  }

  /* ---------------- 초기화 ---------------- */

  function init() {
    PP.ctx = {
      base: byId('base').getContext('2d', { willReadFrequently: true }),
      overlay: byId('overlay').getContext('2d'),
      ui: byId('ui').getContext('2d'),
    };

    PP.ctx.base.fillStyle = '#ffffff';
    PP.ctx.base.fillRect(0, 0, PP.W, PP.H);
    PP.ctx.base.imageSmoothingEnabled = false;

    PP.history.clear();
    PP.UI.init();
    bindPointer();
    bindKeys();

    byId('closeBox').addEventListener('click', PP.actions.newDoc);

    restore();
    PP.resetPan();
    PP.setTool('pencil');
    PP.updateCursor();
  }

  init();
})();
