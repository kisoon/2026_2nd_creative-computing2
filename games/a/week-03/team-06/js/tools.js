/* picopaint — 도구 구현 (Tool = begin / move / end / cancel) */
window.PP = window.PP || {};

PP.tools = (function () {
  function S() { return PP.state; }
  function base() { return PP.ctx.base; }
  function overlay() { return PP.ctx.overlay; }
  function ui() { return PP.ctx.ui; }

  function clearOverlay() {
    overlay().clearRect(0, 0, PP.W, PP.H);
  }

  function style(c) {
    c.strokeStyle = S().color;
    c.lineWidth = S().lineWidth;
    c.lineCap = 'round';
    c.lineJoin = 'round';
  }

  /* ---------------- 펜 / 지우개 ---------------- */

  function makeBrush(colorFactory) {
    return {
      cursor: 'crosshair',
      begin: function (pt) {
        PP.snapshot();
        this.last = pt;
        var c = base();
        c.strokeStyle = colorFactory();
        c.fillStyle = colorFactory();
        c.lineWidth = S().lineWidth;
        c.lineCap = 'round';
        c.lineJoin = 'round';
        c.beginPath();
        c.arc(pt.x, pt.y, Math.max(0.5, S().lineWidth / 2), 0, Math.PI * 2);
        c.fill();
      },
      move: function (pt) {
        if (!this.last) return;
        var c = base();
        var off = S().lineWidth % 2 === 1 ? 0.5 : 0;
        c.strokeStyle = colorFactory();
        c.lineWidth = S().lineWidth;
        c.beginPath();
        c.moveTo(this.last.x + off, this.last.y + off);
        c.lineTo(pt.x + off, pt.y + off);
        c.stroke();
        this.last = pt;
      },
      end: function () {
        this.last = null;
        if (PP.scheduleSave) PP.scheduleSave();
      },
      cancel: function () {
        this.last = null;
        PP.history.undo();
      },
    };
  }

  /* ---------------- 도형 ---------------- */

  function constrainSquare(pt, a, shift) {
    if (!shift) return pt;
    var dx = pt.x - a.x;
    var dy = pt.y - a.y;
    var m = Math.max(Math.abs(dx), Math.abs(dy));
    return { x: a.x + (dx < 0 ? -m : m), y: a.y + (dy < 0 ? -m : m) };
  }

  function constrainLine(pt, a, shift) {
    if (!shift) return pt;
    var dx = pt.x - a.x;
    var dy = pt.y - a.y;
    var len = Math.hypot(dx, dy);
    var step = Math.PI / 4;
    var ang = Math.round(Math.atan2(dy, dx) / step) * step;
    return { x: a.x + Math.cos(ang) * len, y: a.y + Math.sin(ang) * len };
  }

  function geometry(tool, a, b, shift, alt) {
    if (tool === 'line') {
      var e = constrainLine(b, a, shift);
      return { kind: 'line', x1: a.x, y1: a.y, x2: e.x, y2: e.y };
    }
    var q = constrainSquare(b, a, shift);
    var x1 = a.x, y1 = a.y, x2 = q.x, y2 = q.y;
    if (alt) {
      x1 = 2 * a.x - q.x;
      y1 = 2 * a.y - q.y;
    }
    return {
      kind: 'rect',
      x: Math.min(x1, x2),
      y: Math.min(y1, y2),
      w: Math.abs(x2 - x1),
      h: Math.abs(y2 - y1),
    };
  }

  function roundRectPath(c, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function heartPath(c, x, y, w, h) {
    var X = function (n) { return x + n * w; };
    var Y = function (n) { return y + n * h; };
    c.moveTo(X(0.5), Y(0.95));
    c.bezierCurveTo(X(0.05), Y(0.62), X(0.02), Y(0.20), X(0.28), Y(0.12));
    c.bezierCurveTo(X(0.42), Y(0.07), X(0.50), Y(0.18), X(0.50), Y(0.28));
    c.bezierCurveTo(X(0.50), Y(0.18), X(0.58), Y(0.07), X(0.72), Y(0.12));
    c.bezierCurveTo(X(0.98), Y(0.20), X(0.95), Y(0.62), X(0.50), Y(0.95));
    c.closePath();
  }

  function trace(c, tool, g) {
    var inset = S().lineWidth / 2;
    c.beginPath();
    if (g.kind === 'line') {
      c.moveTo(g.x1, g.y1);
      c.lineTo(g.x2, g.y2);
      return;
    }
    var x = g.x + inset;
    var y = g.y + inset;
    var w = Math.max(0.1, g.w - inset * 2);
    var h = Math.max(0.1, g.h - inset * 2);
    if (tool === 'rect') c.rect(x, y, w, h);
    else if (tool === 'oval') c.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    else if (tool === 'roundRect') roundRectPath(c, x, y, w, h, Math.min(12, w / 2, h / 2));
    else if (tool === 'heart') heartPath(c, x, y, w, h);
  }

  function makeShape(tool) {
    return {
      cursor: 'crosshair',
      begin: function (pt, ev) {
        PP.snapshot();
        this.start = pt;
        this.cur = pt;
        this.shift = !!(ev && ev.shiftKey);
        this.alt = !!(ev && ev.altKey);
        this.active = true;
      },
      move: function (pt, ev) {
        if (!this.active) return;
        this.cur = pt;
        this.shift = !!(ev && ev.shiftKey);
        this.alt = !!(ev && ev.altKey);
        var c = overlay();
        clearOverlay();
        style(c);
        trace(c, tool, geometry(tool, this.start, this.cur, this.shift, this.alt));
        c.stroke();
      },
      end: function (pt, ev) {
        if (!this.active) return;
        if (ev) {
          this.cur = pt;
          this.shift = !!ev.shiftKey;
          this.alt = !!ev.altKey;
        }
        var g = geometry(tool, this.start, this.cur, this.shift, this.alt);
        clearOverlay();
        if (g.kind === 'rect' && g.w < 1 && g.h < 1) {
          this.active = false;
          PP.history.drop();
          return;
        }
        var c = base();
        style(c);
        trace(c, tool, g);
        c.stroke();
        this.active = false;
        if (PP.scheduleSave) PP.scheduleSave();
      },
      cancel: function () {
        this.active = false;
        clearOverlay();
        PP.history.drop();
      },
    };
  }

  /* ---------------- 채우기 ---------------- */

  var bucket = {
    cursor: 'crosshair',
    begin: function (pt) {
      PP.snapshot();
      var ok = PP.floodFill(base(), pt.x, pt.y, { color: S().color });
      if (!ok) PP.history.drop();
      else if (PP.scheduleSave) PP.scheduleSave();
    },
  };

  var patternFill = {
    cursor: 'crosshair',
    begin: function (pt) {
      PP.snapshot();
      var p = PP.patterns[S().pattern];
      var ok = PP.floodFill(base(), pt.x, pt.y, { color: S().color, bits: p.bits });
      if (!ok) PP.history.drop();
      else if (PP.scheduleSave) PP.scheduleSave();
    },
  };

  /* ---------------- 손 ---------------- */

  var hand = {
    cursor: 'grab',
    begin: function (pt, ev) {
      this.start = { x: ev.clientX, y: ev.clientY };
      this.pan = { x: S().pan.x, y: S().pan.y };
      PP.ctx.base.canvas.style.cursor = 'grabbing';
    },
    move: function (pt, ev) {
      if (!this.start) return;
      S().pan.x = this.pan.x + (ev.clientX - this.start.x);
      S().pan.y = this.pan.y + (ev.clientY - this.start.y);
      PP.applyPan();
    },
    end: function () {
      this.start = null;
      if (PP.updateCursor) PP.updateCursor();
    },
    cancel: function () {
      this.start = null;
      if (PP.updateCursor) PP.updateCursor();
    },
  };

  /* ---------------- 선택 ---------------- */

  function inside(pt, s) {
    return pt.x >= s.x && pt.x <= s.x + s.w && pt.y >= s.y && pt.y <= s.y + s.h;
  }

  var select = {
    cursor: 'crosshair',
    begin: function (pt) {
      var s = S();

      if (s.sel && inside(pt, s.sel)) {
        // 선택 영역 이동 시작
        PP.snapshot();
        var c = document.createElement('canvas');
        c.width = s.sel.w;
        c.height = s.sel.h;
        c.getContext('2d').drawImage(
          base().canvas, s.sel.x, s.sel.y, s.sel.w, s.sel.h,
          0, 0, s.sel.w, s.sel.h
        );
        s.floating = { canvas: c };
        var b = base();
        b.fillStyle = '#fff';
        b.fillRect(s.sel.x, s.sel.y, s.sel.w, s.sel.h);
        this.mode = 'move';
        this.off = { x: pt.x - s.sel.x, y: pt.y - s.sel.y };
        PP.startAnts();
        return;
      }

      // 새 선택
      PP.commitSelection();
      s.sel = { x: Math.round(pt.x), y: Math.round(pt.y), w: 0, h: 0 };
      this.mode = 'marquee';
      this.anchor = { x: Math.round(pt.x), y: Math.round(pt.y) };
      PP.startAnts();
    },

    move: function (pt) {
      var s = S();
      if (!s.sel) return;

      if (this.mode === 'move' && s.floating) {
        s.sel.x = Math.round(Math.max(0, Math.min(PP.W - s.sel.w, pt.x - this.off.x)));
        s.sel.y = Math.round(Math.max(0, Math.min(PP.H - s.sel.h, pt.y - this.off.y)));
      } else if (this.mode === 'marquee') {
        var x = Math.min(this.anchor.x, Math.round(pt.x));
        var y = Math.min(this.anchor.y, Math.round(pt.y));
        s.sel = {
          x: x,
          y: y,
          w: Math.abs(Math.round(pt.x) - this.anchor.x),
          h: Math.abs(Math.round(pt.y) - this.anchor.y),
        };
      }
      PP.redrawSelection();
    },

    end: function () {
      var s = S();
      if (this.mode === 'marquee' && s.sel && (s.sel.w < 2 || s.sel.h < 2)) {
        s.sel = null;
        PP.stopAnts();
      }
      this.mode = null;
      if (PP.scheduleSave) PP.scheduleSave();
    },

    cancel: function () {
      var s = S();
      if (this.mode === 'move' && s.floating) {
        s.floating = null;
        s.sel = null;
        PP.history.undo();
      }
      this.mode = null;
      s.sel = null;
      PP.stopAnts();
    },
  };

  /* ---------------- 선택 영역 렌더링 / 개미 행진 ---------------- */

  var rafId = null;

  PP.antsOffset = 0;

  PP.redrawSelection = function () {
    var c = ui();
    c.clearRect(0, 0, PP.W, PP.H);
    var s = S();
    if (!s.sel) return;

    if (s.floating) {
      c.drawImage(s.floating.canvas, s.sel.x, s.sel.y);
    }
    if (s.sel.w >= 1 && s.sel.h >= 1) {
      c.save();
      c.lineWidth = 1;
      c.strokeStyle = '#000';
      c.setLineDash([4, 4]);
      c.lineDashOffset = PP.antsOffset;
      c.strokeRect(s.sel.x + 0.5, s.sel.y + 0.5, s.sel.w, s.sel.h);
      c.strokeStyle = '#fff';
      c.lineDashOffset = PP.antsOffset + 4;
      c.strokeRect(s.sel.x + 0.5, s.sel.y + 0.5, s.sel.w, s.sel.h);
      c.restore();
    }
  };

  PP.startAnts = function () {
    if (rafId) return;
    var tick = function () {
      PP.antsOffset = (PP.antsOffset + 0.25) % 8;
      PP.redrawSelection();
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  };

  PP.stopAnts = function () {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
    PP.redrawSelection();
  };

  PP.commitSelection = function () {
    var s = S();
    if (s.sel && s.floating) {
      base().drawImage(s.floating.canvas, s.sel.x, s.sel.y);
      s.floating = null;
    }
  };

  PP.clearSelection = function () {
    PP.commitSelection();
    var s = S();
    s.sel = null;
    s.floating = null;
    PP.stopAnts();
  };

  return {
    select: select,
    hand: hand,
    bucket: bucket,
    pencil: makeBrush(function () { return S().color; }),
    eraser: makeBrush(function () { return '#ffffff'; }),
    line: makeShape('line'),
    rect: makeShape('rect'),
    oval: makeShape('oval'),
    roundRect: makeShape('roundRect'),
    heart: makeShape('heart'),
    pattern: patternFill,
  };
})();
