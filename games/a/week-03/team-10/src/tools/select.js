/* 선택 / 올가미 도구 — 생성, 이동, 해제 */
(function (P) {
  "use strict";

  function makeSelectTool(lassoMode) {
    return {
      drag: null,

      onDown: function (pt) {
        var sel = P.state.selection;

        if (sel && P.sel.contains(sel, pt.x, pt.y)) {
          this.drag = {
            mode: "move",
            start: pt,
            sel: sel,
            float: null,
            dx: 0,
            dy: 0,
            moved: false,
          };
          return;
        }

        if (sel) P.sel.clear();

        this.drag = {
          mode: lassoMode ? "lasso" : "new",
          start: pt,
          points: [pt],
          moved: false,
        };

        var initial = lassoMode
          ? {
              type: "lasso",
              draft: true,
              x: pt.x,
              y: pt.y,
              w: 1,
              h: 1,
              points: [pt],
            }
          : { type: "rect", draft: true, x: pt.x, y: pt.y, w: 1, h: 1 };
        P.sel.set(initial);
      },

      onMove: function (pt) {
        var drag = this.drag;
        if (!drag) return;

        if (
          !drag.moved &&
          (Math.abs(pt.x - drag.start.x) >= 1 ||
            Math.abs(pt.y - drag.start.y) >= 1)
        ) {
          drag.moved = true;
        }

        if (drag.mode === "move") {
          if (!drag.moved) return;

          if (!drag.float) {
            P.history.snapshot();
            drag.float = P.sel.grab(drag.sel);
            P.sel.clearPixels(drag.sel);
          }

          var nx = P.clamp(
            drag.sel.x + (pt.x - drag.start.x),
            -drag.sel.w + 1,
            P.doc.width - 1
          );
          var ny = P.clamp(
            drag.sel.y + (pt.y - drag.start.y),
            -drag.sel.h + 1,
            P.doc.height - 1
          );

          drag.dx = nx - drag.sel.x;
          drag.dy = ny - drag.sel.y;

          var ctx = P.renderer.previewCtx();
          P.renderer.previewClear();
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(drag.float, nx, ny);
          P.renderer.drawSelection(drag.sel, drag.dx, drag.dy);
          return;
        }

        if (drag.mode === "lasso") {
          var last = drag.points[drag.points.length - 1];
          if (last.x !== pt.x || last.y !== pt.y) {
            drag.points.push(pt);
          }
          P.sel.set({
            type: "lasso",
            draft: true,
            x: drag.start.x,
            y: drag.start.y,
            w: 1,
            h: 1,
            points: drag.points,
          });
          return;
        }

        var r = P.sel.rectFromPoints(
          drag.start.x,
          drag.start.y,
          pt.x,
          pt.y
        );
        P.sel.set({ type: "rect", draft: true, x: r.x, y: r.y, w: r.w, h: r.h });
      },

      onUp: function (pt) {
        var drag = this.drag;
        this.drag = null;
        if (!drag) return;

        if (drag.mode === "move") {
          P.renderer.previewClear();
          if (!drag.float) return;

          var nx = drag.sel.x + drag.dx;
          var ny = drag.sel.y + drag.dy;
          P.sel.commit(drag.float, nx, ny);
          P.sel.set(P.sel.translate(drag.sel, drag.dx, drag.dy));
          P.storage.schedule();
          return;
        }

        if (drag.mode === "lasso") {
          if (drag.moved && drag.points.length >= 3) {
            var lasso = P.sel.fromLasso(drag.points);
            if (lasso) {
              P.sel.set(lasso);
            } else {
              P.sel.clear();
            }
          } else {
            P.sel.clear();
          }
          return;
        }

        if (drag.moved) {
          var r = P.sel.rectFromPoints(
            drag.start.x,
            drag.start.y,
            pt.x,
            pt.y
          );
          P.sel.set({ type: "rect", x: r.x, y: r.y, w: r.w, h: r.h });
        } else {
          P.sel.clear();
        }
      },

      onCancel: function () {
        var drag = this.drag;
        this.drag = null;

        if (drag && drag.float) {
          P.sel.commit(drag.float, drag.sel.x + drag.dx, drag.sel.y + drag.dy);
          P.sel.set(P.sel.translate(drag.sel, drag.dx, drag.dy));
          P.storage.schedule();
        } else if (P.state.selection && P.state.selection.draft) {
          P.sel.clear();
        }
        P.renderer.previewClear();
      },
    };
  }

  P.registerTool("select", makeSelectTool(false));
  P.registerTool("lasso", makeSelectTool(true));
})(window.Pico = window.Pico || {});
