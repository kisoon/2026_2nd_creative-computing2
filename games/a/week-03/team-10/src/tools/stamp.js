/* 도장 도구 — 클릭/드래그로 스프라이트 찍기 */
(function (P) {
  "use strict";

  var active = false;
  var last = null;

  function flipped(e) {
    return e && e.shiftKey ? !P.state.stamp.flipX : P.state.stamp.flipX;
  }

  function stampAt(pt, flip) {
    P.drawStamp(
      P.doc.ctx,
      P.state.stamp.id,
      P.state.stamp.scale,
      pt.x,
      pt.y,
      flip
    );
  }

  function ghost(pt, e) {
    if (!P.state.showPreview) {
      P.renderer.previewClear();
      return;
    }
    var ctx = P.renderer.previewCtx();
    P.renderer.previewClear();
    ctx.save();
    ctx.globalAlpha = 0.35;
    P.drawStamp(
      ctx,
      P.state.stamp.id,
      P.state.stamp.scale,
      pt.x,
      pt.y,
      flipped(e)
    );
    ctx.restore();
  }

  P.registerTool("stamp", {
    onDown: function (pt, e) {
      P.renderer.previewClear();
      P.history.snapshot();
      stampAt(pt, flipped(e));
      active = true;
      last = pt;
      P.storage.schedule();
    },

    onMove: function (pt, e) {
      if (!active) return;
      var spacing = Math.max(4, 6 * P.state.stamp.scale);
      if (P.distance(pt, last) >= spacing) {
        stampAt(pt, flipped(e));
        last = pt;
      }
    },

    onUp: function () {
      active = false;
    },

    onHover: function (pt, e) {
      ghost(pt, e);
    },

    onCancel: function () {
      active = false;
      P.renderer.previewClear();
    },

    onLeave: function () {
      if (!active) P.renderer.previewClear();
    },
  });
})(window.Pico = window.Pico || {});
