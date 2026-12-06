/* 기본 도구 — 연필/브러시/지우개, 선/사각형/타원, 채우기, 스포이드, 손, 줌 */
(function (P) {
  "use strict";

  P.pickColor = function (pt) {
    var hex = P.doc.getHexAt(pt.x, pt.y);
    if (!hex) return;
    P.state.ink = hex;
    if (P.ui) P.ui.syncColors();
    P.storage.schedule();
  };

  function makeFreehand(id, options) {
    var opts = options || {};
    return {
      active: false,
      last: null,
      painter: null,

      size: function () {
        if (opts.fixedSize) return opts.fixedSize;
        return P.state.brushSize;
      },

      onDown: function (pt, e) {
        if (opts.altPick && e.altKey) {
          P.pickColor(pt);
          return;
        }
        P.history.snapshot();
        this.painter = opts.erase
          ? P.erasePainter(P.doc.ctx)
          : P.toolPainter(P.doc.ctx);
        this.active = true;
        this.last = pt;
        P.stampBrush(pt.x, pt.y, this.size(), this.painter);
      },

      onMove: function (pt) {
        if (!this.active) return;
        P.strokeSegment(
          this.last.x,
          this.last.y,
          pt.x,
          pt.y,
          this.size(),
          this.painter
        );
        this.last = pt;
      },

      onUp: function () {
        if (!this.active) return;
        this.active = false;
        P.storage.schedule();
      },

      onCancel: function () {
        this.active = false;
      },
    };
  }

  P.registerTool("pencil", makeFreehand("pencil", { fixedSize: 1, altPick: true }));
  P.registerTool("brush", makeFreehand("brush", { altPick: true }));
  P.registerTool("eraser", makeFreehand("eraser", { erase: true }));

  /* ── 도형 도구 ─────────────────────────────────────────── */

  function makeShape(id, kind) {
    return {
      start: null,
      active: false,

      adjusted: function (pt, e) {
        var start = this.start;
        var end = { x: pt.x, y: pt.y };

        if (e.altKey) {
          end.x = start.x * 2 - end.x;
          end.y = start.y * 2 - end.y;
        }
        if (e.shiftKey) {
          if (kind === "line") {
            end = P.constrainPoint(start.x, start.y, end.x, end.y);
          } else {
            end = P.constrainBox(start.x, start.y, end.x, end.y);
          }
        }
        return end;
      },

      draw: function (ctx, start, end) {
        var painter = P.toolPainter(ctx);
        if (kind === "line") {
          P.drawLine(start.x, start.y, end.x, end.y, 1, painter);
        } else if (kind === "rect") {
          P.drawRect(
            start.x,
            start.y,
            end.x,
            end.y,
            P.state.shapeFill,
            painter
          );
        } else {
          P.drawEllipse(
            start.x,
            start.y,
            end.x,
            end.y,
            P.state.shapeFill,
            painter
          );
        }
      },

      onDown: function (pt) {
        this.start = pt;
        this.active = true;
      },

      onMove: function (pt, e) {
        if (!this.active) return;
        var ctx = P.renderer.previewCtx();
        P.renderer.previewClear();
        this.draw(ctx, this.start, this.adjusted(pt, e));
      },

      onUp: function (pt, e) {
        if (!this.active) return;
        this.active = false;
        var end = this.adjusted(pt, e);
        P.renderer.previewClear();
        P.history.snapshot();
        this.draw(P.doc.ctx, this.start, end);
        P.storage.schedule();
      },

      onCancel: function () {
        this.active = false;
        P.renderer.previewClear();
      },
    };
  }

  P.registerTool("line", makeShape("line", "line"));
  P.registerTool("rect", makeShape("rect", "rect"));
  P.registerTool("ellipse", makeShape("ellipse", "ellipse"));

  /* ── 채우기 ────────────────────────────────────────────── */

  P.registerTool("bucket", {
    onDown: function (pt, e) {
      if (e.altKey) {
        P.pickColor(pt);
        return;
      }
      P.history.snapshot();
      var changed = P.floodFill(
        pt.x,
        pt.y,
        P.state.ink,
        P.state.paper,
        P.state.pattern
      );
      if (changed) {
        P.storage.schedule();
      } else {
        P.history.dropLast();
      }
    },
  });

  /* ── 스포이드 ──────────────────────────────────────────── */

  P.registerTool("eyedropper", {
    onDown: function (pt) {
      P.pickColor(pt);
    },
  });

  /* ── 손(팬) ────────────────────────────────────────────── */

  P.registerTool("hand", {
    active: false,
    startX: 0,
    startY: 0,
    scrollLeft: 0,
    scrollTop: 0,

    onDown: function (pt, e) {
      var vp = P.renderer.viewport;
      this.active = true;
      this.startX = e.clientX;
      this.startY = e.clientY;
      this.scrollLeft = vp.scrollLeft;
      this.scrollTop = vp.scrollTop;
      P.renderer.paper.classList.add("is-panning");
    },

    onMove: function (pt, e) {
      if (!this.active) return;
      var vp = P.renderer.viewport;
      vp.scrollLeft = this.scrollLeft - (e.clientX - this.startX);
      vp.scrollTop = this.scrollTop - (e.clientY - this.startY);
    },

    onUp: function () {
      this.active = false;
      P.renderer.paper.classList.remove("is-panning");
    },

    onCancel: function () {
      this.active = false;
      P.renderer.paper.classList.remove("is-panning");
    },
  });

  /* ── 줌 ────────────────────────────────────────────────── */

  P.registerTool("zoom", {
    onDown: function (pt, e) {
      var next = e.altKey
        ? Math.max(1, Math.floor(P.state.zoom / 2))
        : Math.min(16, P.state.zoom * 2);
      P.renderer.setZoom(next, e.clientX, e.clientY);
    },
  });
})(window.Pico = window.Pico || {});
