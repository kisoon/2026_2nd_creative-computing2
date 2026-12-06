/* =====================================================================
   editor.js — 캔버스 / 상태 / 툴 / 히스토리 / 선택 / 뷰(무한 캔버스) 총괄
   ===================================================================== */
(function (global) {
  'use strict';

  const utils = global.VP.utils;
  const MARGIN = 256; // 확장 시 미리 여유로 생성할 빈 도화지(px)

  function Editor(canvas, overlay) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { willReadFrequently: true });
    this.overlay = overlay || null;
    this.octx = overlay ? overlay.getContext('2d') : null;
    this.area = canvas.closest('.canvas-area');
    this.viewport = { w: 0, h: 0 };
    this.initialSize = { w: canvas.width, h: canvas.height };

    this.state = {
      tool: 'pen',
      color: '#000000',
      background: '#ffffff',
      brushSize: 2,
      pattern: 'solid',
      shape: 'line',
      fillShape: false,
      zoom: 1,
      cam: { x: 0, y: 0 }, // 뷰포트 좌상단이 가리키는 캔버스(월드) 좌표
      showGrid: false,
      rainbow: false,     // 무지개 브러시
      symmetry: 'off',    // 'off' | 'lr' | 'ud' | '4'
    };

    this.selection = null;   // {x, y, w, h}
    this.floating = null;    // {image: ImageData, x, y}
    this.clipboard = null;   // ImageData

    this.ctx.fillStyle = this.state.background;
    this.ctx.fillRect(0, 0, canvas.width, canvas.height);

    this.history = new global.VP.History(canvas, 30);
    this.history.init();

    this.tools = {
      select: new global.VP.SelectTool(this),
      hand: new global.VP.HandTool(this),
      paint: new global.VP.PaintTool(this),
      pen: new global.VP.PenTool(this),
      eraser: new global.VP.EraserTool(this),
      shape: new global.VP.ShapeTool(this),
    };

    this.activeTool = null;
    this.drawing = false;

    this.onStateChange = null;
    this.onPointer = null;
    this.onHint = null;
    this.onCommit = null;
    this.onSize = null;

    this._dash = 0;
    this._dirty = true;
    this.pointers = new Map(); // 활성 포인터(멀티터치 제스처용)
    this.gesture = null;

    this._bindEvents();
    this._syncSize();
    this._loop();
  }

  /** 백킹 스토어 크기에 맞춰 표시 크기(CSS)를 동기화 */
  Editor.prototype._syncSize = function () {
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    this.canvas.style.width = cw + 'px';
    this.canvas.style.height = ch + 'px';
    if (this.overlay) {
      this.overlay.width = cw;
      this.overlay.height = ch;
      this.overlay.style.width = cw + 'px';
      this.overlay.style.height = ch + 'px';
    }
  };

  /* ------------------------------------------------------------ 이벤트 */
  Editor.prototype._bindEvents = function () {
    const self = this;
    const canvas = this.canvas;
    // Pointer Events 미지원(구형 iOS 등)이면 터치 이벤트로 폴백.
    // ?touch=1 로 강제 폴백 테스트 가능.
    const forceTouch = /[?&]touch=1/.test(location.search);
    const hasPointer = ('PointerEvent' in window) && !forceTouch;

    function pointAt(x, y) { return utils.getCanvasPoint(canvas, { clientX: x, clientY: y }); }
    function evt(x, y) { return { clientX: x, clientY: y, shiftKey: false }; }

    function down(id, x, y) {
      self.pointers.set(id, { x: x, y: y });
      if (self.pointers.size >= 2) {
        if (self.drawing && self.activeTool && self.activeTool.onCancel) self.activeTool.onCancel();
        self.drawing = false;
        self._startGesture();
        return;
      }
      if (!self.activeTool) return;
      self.drawing = true;
      self.activeTool.onPointerDown(pointAt(x, y), evt(x, y));
    }

    function move(id, x, y) {
      if (self.pointers.has(id)) self.pointers.set(id, { x: x, y: y });
      self.onPointer && self.onPointer(pointAt(x, y));
      if (self.pointers.size >= 2) { self._updateGesture(); return; }
      if (!self.drawing || !self.activeTool) return;
      self.activeTool.onPointerMove(pointAt(x, y), evt(x, y));
    }

    function up(id, x, y) {
      self.pointers.delete(id);
      if (self.pointers.size < 2) self.gesture = null;
      if (!self.drawing || !self.activeTool) return;
      self.drawing = false;
      self.activeTool.onPointerUp(pointAt(x, y), evt(x, y));
    }

    function leave() { self.onPointer && self.onPointer(null); }

    if (hasPointer) {
      canvas.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
        down(e.pointerId, e.clientX, e.clientY);
      });
      canvas.addEventListener('pointermove', function (e) { move(e.pointerId, e.clientX, e.clientY); });
      window.addEventListener('pointerup', function (e) { up(e.pointerId, e.clientX, e.clientY); });
      window.addEventListener('pointercancel', function (e) { up(e.pointerId, e.clientX, e.clientY); });
      canvas.addEventListener('pointerleave', leave);
    } else {
      // 터치 이벤트 폴백 (구형 iOS / PointerEvent 미지원)
      canvas.addEventListener('touchstart', function (e) {
        e.preventDefault();
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          down('t' + t.identifier, t.clientX, t.clientY);
        }
      }, { passive: false });
      canvas.addEventListener('touchmove', function (e) {
        e.preventDefault();
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          move('t' + t.identifier, t.clientX, t.clientY);
        }
      }, { passive: false });
      function touchEnd(e) {
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          up('t' + t.identifier, t.clientX, t.clientY);
        }
      }
      window.addEventListener('touchend', touchEnd);
      window.addEventListener('touchcancel', touchEnd);
      // 마우스 폴백 (PointerEvent 없는 데스크톱)
      canvas.addEventListener('mousedown', function (e) { down('m', e.clientX, e.clientY); });
      canvas.addEventListener('mousemove', function (e) { move('m', e.clientX, e.clientY); });
      window.addEventListener('mouseup', function (e) { up('m', e.clientX, e.clientY); });
      canvas.addEventListener('mouseleave', leave);
    }

    // 휠 = 커서 기준 줌 (데스크톱)
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      self.setZoom(self.state.zoom * factor, { clientX: e.clientX, clientY: e.clientY });
    }, { passive: false });
  };

  /* ------------------------------------------- 멀티터치 제스처(핀치/이동) */
  Editor.prototype._startGesture = function () {
    const pts = Array.from(this.pointers.values());
    if (pts.length < 2 || !this.area) return;
    const p1 = pts[0];
    const p2 = pts[1];
    const rect = this.area.getBoundingClientRect();
    this.gesture = {
      startDist: Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1,
      mid: { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 },
      zoom: this.state.zoom,
      cam: { x: this.state.cam.x, y: this.state.cam.y },
      rect: rect,
    };
  };

  Editor.prototype._updateGesture = function () {
    if (!this.gesture) { this._startGesture(); return; }
    const pts = Array.from(this.pointers.values());
    if (pts.length < 2) return;
    const g = this.gesture;
    const p1 = pts[0];
    const p2 = pts[1];
    const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
    const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };

    const zoom = utils.clamp(g.zoom * (dist / g.startDist), 0.1, 8);
    // 시작 시 중점 아래 있던 월드 좌표가 현재 중점 아래에 오도록 맞춘다
    const wx = g.cam.x + (g.mid.x - g.rect.left) / g.zoom;
    const wy = g.cam.y + (g.mid.y - g.rect.top) / g.zoom;
    this.state.zoom = zoom;
    this.state.cam.x = wx - (mid.x - g.rect.left) / zoom;
    this.state.cam.y = wy - (mid.y - g.rect.top) / zoom;

    this.applyView();
    this._ensureCoverage();
    this.applyView();
    this.onHint && this.onHint('줌: ' + Math.round(zoom * 100) + '%');
  };

  /* -------------------------------------------------------------- 뷰 */
  Editor.prototype._measureArea = function () {
    if (this.area) {
      this.viewport.w = this.area.clientWidth;
      this.viewport.h = this.area.clientHeight;
    }
  };

  Editor.prototype.applyView = function () {
    const s = this.state;
    const frame = this.canvas.parentElement;
    if (frame) {
      frame.style.transform =
        'translate(' + (-s.cam.x * s.zoom) + 'px,' + (-s.cam.y * s.zoom) + 'px) scale(' + s.zoom + ')';
    }
    this.onStateChange && this.onStateChange(s);
  };

  /** 뷰포트가 항상 도화지로 채워지도록 필요한 만큼 캔버스를 확장 */
  Editor.prototype._ensureCoverage = function () {
    if (!this.area) return { dx: 0, dy: 0 };
    if (!this.viewport.w || !this.viewport.h) this._measureArea();

    const z = this.state.zoom;
    const cam = this.state.cam;
    const worldRight = cam.x + this.viewport.w / z;
    const worldBottom = cam.y + this.viewport.h / z;

    let left = 0;
    let top = 0;
    let right = 0;
    let bottom = 0;
    if (cam.x < 0) left = Math.ceil(-cam.x) + MARGIN;
    if (cam.y < 0) top = Math.ceil(-cam.y) + MARGIN;
    if (worldRight > this.canvas.width) right = Math.ceil(worldRight - this.canvas.width) + MARGIN;
    if (worldBottom > this.canvas.height) bottom = Math.ceil(worldBottom - this.canvas.height) + MARGIN;

    if (left || top || right || bottom) this._grow(left, top, right, bottom);
    return { dx: left, dy: top };
  };

  /** 캔버스 버퍼를 네 방향으로 확장. 왼쪽/위는 내용을 이동시킨다. */
  Editor.prototype._grow = function (left, top, right, bottom) {
    const c = this.canvas;
    const oldW = c.width;
    const oldH = c.height;

    const tmp = document.createElement('canvas');
    tmp.width = oldW;
    tmp.height = oldH;
    tmp.getContext('2d').drawImage(c, 0, 0);

    const newW = oldW + left + right;
    const newH = oldH + top + bottom;
    c.width = newW;
    c.height = newH;

    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = this.state.background;
    ctx.fillRect(0, 0, newW, newH);
    ctx.drawImage(tmp, left, top);

    if (left || top) {
      this.state.cam.x += left;
      this.state.cam.y += top;
      if (this.selection) { this.selection.x += left; this.selection.y += top; }
      if (this.floating) { this.floating.x += left; this.floating.y += top; }
      this.history.shift && this.history.shift(left, top);
    }

    if (this.overlay) {
      this.overlay.width = newW;
      this.overlay.height = newH;
    }
    this._syncSize();
    this.requestOverlay();
    this.onSize && this.onSize(newW, newH);
  };

  /** 도화지 가운데로 뷰를 맞춘다(필요하면 확장) */
  Editor.prototype.home = function () {
    this._measureArea();
    const z = this.state.zoom;
    if (this.area && this.viewport.w) {
      this.state.cam.x = (this.canvas.width - this.viewport.w / z) / 2;
      this.state.cam.y = (this.canvas.height - this.viewport.h / z) / 2;
    } else {
      this.state.cam = { x: 0, y: 0 };
    }
    this.applyView();
    this._ensureCoverage();
    this.applyView();
  };

  Editor.prototype.resetView = function () {
    this.state.zoom = 1;
    this.home();
    this.onHint && this.onHint('실제 크기 (100%)');
  };

  Editor.prototype.setZoom = function (z, clientPoint) {
    const area = this.area;
    const oldZoom = this.state.zoom;
    let wx = 0;
    let wy = 0;
    let rx = 0;
    let ry = 0;

    if (clientPoint && area) {
      const r = area.getBoundingClientRect();
      rx = clientPoint.clientX - r.left;
      ry = clientPoint.clientY - r.top;
      wx = this.state.cam.x + rx / oldZoom;
      wy = this.state.cam.y + ry / oldZoom;
    }

    this.state.zoom = utils.clamp(z, 0.1, 8);

    if (clientPoint && area) {
      this.state.cam.x = wx - rx / this.state.zoom;
      this.state.cam.y = wy - ry / this.state.zoom;
    }

    this.applyView();
    this._ensureCoverage();
    this.applyView();
    this.onHint && this.onHint('줌: ' + Math.round(this.state.zoom * 100) + '%');
  };

  Editor.prototype.setGrid = function (on) {
    this.state.showGrid = !!on;
    this.requestOverlay();
    this.onStateChange && this.onStateChange(this.state);
  };

  /* -------------------------------------------------------- 오버레이 */
  Editor.prototype.requestOverlay = function () {
    this._dirty = true;
  };

  Editor.prototype.drawOverlay = function () {
    if (!this.octx) return;
    const ctx = this.octx;
    const w = this.overlay.width;
    const h = this.overlay.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);

    if (this.state.showGrid) {
      ctx.save();
      ctx.strokeStyle = 'rgba(0,0,0,0.12)';
      ctx.lineWidth = 1;
      for (let x = 0; x <= w; x += 20) {
        ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, h); ctx.stroke();
      }
      for (let y = 0; y <= h; y += 20) {
        ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); ctx.stroke();
      }
      ctx.restore();
    }

    if (this.floating) {
      ctx.putImageData(this.floating.image, this.floating.x, this.floating.y);
    }

    if (this.selection) {
      const s = this.selection;
      ctx.save();
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 4]);
      ctx.lineDashOffset = this._dash;
      ctx.strokeStyle = '#000000';
      ctx.strokeRect(s.x + 0.5, s.y + 0.5, s.w, s.h);
      ctx.lineDashOffset = this._dash + 4.5;
      ctx.strokeStyle = '#ffffff';
      ctx.strokeRect(s.x + 0.5, s.y + 0.5, s.w, s.h);
      ctx.restore();
    }

    this._dirty = false;
  };

  Editor.prototype._loop = function () {
    if (this.selection || this.floating) {
      this._dash -= 0.2;
      this.drawOverlay();
    } else if (this._dirty) {
      this.drawOverlay();
    }
    requestAnimationFrame(this._loop.bind(this));
  };

  /* ------------------------------------------------------- 히스토리 */
  Editor.prototype.commit = function () {
    this.history.push();
    this.onCommit && this.onCommit();
  };

  Editor.prototype.undo = function () {
    if (this.floating) this.commitFloat();
    if (this.history.undo()) this.onHint && this.onHint('실행 취소');
  };

  Editor.prototype.redo = function () {
    if (this.floating) this.commitFloat();
    if (this.history.redo()) this.onHint && this.onHint('다시 실행');
  };

  Editor.prototype.clear = function () {
    this.floating = null;
    this.selection = null;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.fillStyle = this.state.background;
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    this.commit();
    this.requestOverlay();
    this.onHint && this.onHint('캔버스를 지웠습니다');
  };

  Editor.prototype.newDocument = function () {
    this.floating = null;
    this.selection = null;
    this.state.zoom = 1;
    const w = this.initialSize.w;
    const h = this.initialSize.h;
    this.canvas.width = w;
    this.canvas.height = h;
    if (this.overlay) {
      this.overlay.width = w;
      this.overlay.height = h;
    }
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.fillStyle = this.state.background;
    this.ctx.fillRect(0, 0, w, h);
    this._syncSize();
    this.history.init();
    this.onSize && this.onSize(w, h);
    this.home();
    this.onCommit && this.onCommit();
    this.onHint && this.onHint('새 그림');
  };

  /* ----------------------------------------------------------- 상태 */
  Editor.prototype.setTool = function (name) {
    if (this.floating) this.commitFloat();
    if (this.activeTool && this.activeTool.onDeactivate) this.activeTool.onDeactivate();
    this.state.tool = name;
    this.activeTool = this.tools[name] || null;

    if (this.activeTool) {
      this.canvas.style.cursor = this.activeTool.cursor;
      this.onHint && this.onHint(this.activeTool.label + ' 툴');
    } else {
      this.canvas.style.cursor = 'not-allowed';
    }
    this.onStateChange && this.onStateChange(this.state);
  };

  Editor.prototype.setColor = function (hex) {
    this.state.color = hex;
    this.onStateChange && this.onStateChange(this.state);
  };

  Editor.prototype.setBrushSize = function (size) {
    this.state.brushSize = size;
    this.onStateChange && this.onStateChange(this.state);
  };

  Editor.prototype.setPattern = function (id) {
    this.state.pattern = id;
    this.onStateChange && this.onStateChange(this.state);
  };

  Editor.prototype.setShape = function (id) {
    this.state.shape = id;
    this.onStateChange && this.onStateChange(this.state);
  };

  Editor.prototype.setFillShape = function (on) {
    this.state.fillShape = !!on;
    this.onStateChange && this.onStateChange(this.state);
  };

  Editor.prototype.getPaintStyle = function () {
    return global.VP.patterns.getStyle(this.ctx, this.state.pattern, this.state.color);
  };

  Editor.prototype.setRainbow = function (on) {
    this.state.rainbow = !!on;
    this.onStateChange && this.onStateChange(this.state);
  };

  Editor.prototype.setSymmetry = function (mode) {
    this.state.symmetry = mode;
    this.onStateChange && this.onStateChange(this.state);
  };

  /** 대칭 모드에 따라 (x,y)와 그 거울상 점들을 반환 */
  Editor.prototype.getSymmetryPoints = function (x, y) {
    const W = this.canvas.width;
    const H = this.canvas.height;
    switch (this.state.symmetry) {
      case 'lr': return [{ x: x, y: y }, { x: W - x, y: y }];
      case 'ud': return [{ x: x, y: y }, { x: x, y: H - y }];
      case '4':  return [
        { x: x, y: y }, { x: W - x, y: y },
        { x: x, y: H - y }, { x: W - x, y: H - y },
      ];
      default:   return [{ x: x, y: y }];
    }
  };

  /* -------------------------------------------------------- 선택 */
  Editor.prototype._putImage = function (imageData, x, y) {
    const tmp = document.createElement('canvas');
    tmp.width = imageData.width;
    tmp.height = imageData.height;
    tmp.getContext('2d').putImageData(imageData, 0, 0);
    this.ctx.drawImage(tmp, x, y);
  };

  Editor.prototype.liftSelection = function () {
    if (!this.selection) return null;
    const s = this.selection;
    const img = this.ctx.getImageData(s.x, s.y, s.w, s.h);
    this.ctx.fillStyle = this.state.background;
    this.ctx.fillRect(s.x, s.y, s.w, s.h);
    this.floating = { image: img, x: s.x, y: s.y };
    this.requestOverlay();
    return this.floating;
  };

  Editor.prototype.commitFloat = function () {
    if (!this.floating) return;
    const f = this.floating;
    this._putImage(f.image, f.x, f.y);
    this.selection = { x: f.x, y: f.y, w: f.image.width, h: f.image.height };
    this.floating = null;
    this.commit();
    this.requestOverlay();
  };

  /** 떠 있는 내용을 현재 위치에 확정하고 선택을 해제한다(테두리 끔) */
  Editor.prototype.dropFloat = function () {
    if (!this.floating) {
      this.selection = null;
      this.requestOverlay();
      return;
    }
    const f = this.floating;
    this._putImage(f.image, f.x, f.y);
    this.floating = null;
    this.selection = null;
    this.commit();
    this.requestOverlay();
    this.onHint && this.onHint('이동 완료');
  };

  Editor.prototype.copy = function () {
    if (this.floating) {
      this.clipboard = this.floating.image;
    } else if (this.selection) {
      const s = this.selection;
      this.clipboard = this.ctx.getImageData(s.x, s.y, s.w, s.h);
    } else {
      this.onHint && this.onHint('복사할 선택 영역이 없습니다');
      return;
    }
    this.onHint && this.onHint('복사했습니다');
  };

  Editor.prototype.cut = function () {
    if (this.floating) {
      this.clipboard = this.floating.image;
      this.floating = null;
      this.selection = null;
      this.commit();
      this.requestOverlay();
      this.onHint && this.onHint('잘라냈습니다');
      return;
    }
    if (!this.selection) { this.onHint && this.onHint('잘라낼 선택 영역이 없습니다'); return; }
    const s = this.selection;
    this.clipboard = this.ctx.getImageData(s.x, s.y, s.w, s.h);
    this.ctx.fillStyle = this.state.background;
    this.ctx.fillRect(s.x, s.y, s.w, s.h);
    this.commit();
    this.requestOverlay();
    this.onHint && this.onHint('잘라냈습니다');
  };

  Editor.prototype.paste = function () {
    if (!this.clipboard) { this.onHint && this.onHint('붙여넣을 내용이 없습니다'); return; }
    if (this.floating) this.commitFloat();
    this.setTool('select'); // 먼저 툴 전환(기존 floating 정리) 후에 띄운다
    const off = 24;
    this.floating = { image: this.clipboard, x: off, y: off };
    this.selection = { x: off, y: off, w: this.clipboard.width, h: this.clipboard.height };
    this.requestOverlay();
    this.onHint && this.onHint('붙여넣기 — 드래그로 이동하세요');
  };

  Editor.prototype.deleteSelection = function () {
    if (this.floating) {
      this.floating = null;
      this.selection = null;
      this.commit();
      this.requestOverlay();
      this.onHint && this.onHint('삭제했습니다');
      return;
    }
    if (!this.selection) return;
    const s = this.selection;
    this.ctx.fillStyle = this.state.background;
    this.ctx.fillRect(s.x, s.y, s.w, s.h);
    this.commit();
    this.requestOverlay();
    this.onHint && this.onHint('삭제했습니다');
  };

  Editor.prototype.selectAll = function () {
    if (this.floating) this.commitFloat();
    this.selection = { x: 0, y: 0, w: this.canvas.width, h: this.canvas.height };
    this.setTool('select');
    this.requestOverlay();
    this.onHint && this.onHint('전체 선택');
  };

  Editor.prototype.deselect = function () {
    if (this.floating) this.commitFloat();
    this.selection = null;
    this.requestOverlay();
    this.onHint && this.onHint('선택 해제');
  };

  global.VP = global.VP || {};
  global.VP.Editor = Editor;
})(window);
