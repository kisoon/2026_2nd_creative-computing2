/* 선택 영역 — 사각/올가미, 이동, 복사, 붙여넣기 */
(function (P) {
  "use strict";

  P.clipboard = null;

  function clampPoint(p) {
    return {
      x: P.clamp(Math.round(p.x), 0, P.doc.width - 1),
      y: P.clamp(Math.round(p.y), 0, P.doc.height - 1),
    };
  }

  function rectFromPoints(x0, y0, x1, y1) {
    var left = P.clamp(Math.min(x0, x1), 0, P.doc.width - 1);
    var right = P.clamp(Math.max(x0, x1), 0, P.doc.width - 1);
    var top = P.clamp(Math.min(y0, y1), 0, P.doc.height - 1);
    var bottom = P.clamp(Math.max(y0, y1), 0, P.doc.height - 1);
    return {
      type: "rect",
      x: Math.floor(left),
      y: Math.floor(top),
      w: Math.max(1, Math.floor(right - left + 1)),
      h: Math.max(1, Math.floor(bottom - top + 1)),
    };
  }

  P.sel = {
    rectFromPoints: rectFromPoints,

    set: function (sel) {
      P.state.selection = sel;
      if (P.renderer) P.renderer.drawSelection();
    },

    clear: function () {
      if (!P.state.selection) return;
      P.state.selection = null;
      if (P.renderer) P.renderer.drawSelection();
    },

    contains: function (sel, x, y) {
      if (!sel) return false;
      if (x < sel.x || y < sel.y || x >= sel.x + sel.w || y >= sel.y + sel.h) {
        return false;
      }
      if (sel.type === "lasso" && sel.mask) {
        var lx = Math.floor(x - sel.x);
        var ly = Math.floor(y - sel.y);
        return sel.mask[ly * sel.w + lx] === 1;
      }
      return true;
    },

    fromLasso: function (points) {
      if (!points || points.length < 3) return null;
      var pts = points.map(clampPoint);
      var left = P.doc.width - 1;
      var top = P.doc.height - 1;
      var right = 0;
      var bottom = 0;
      pts.forEach(function (p) {
        left = Math.min(left, p.x);
        top = Math.min(top, p.y);
        right = Math.max(right, p.x);
        bottom = Math.max(bottom, p.y);
      });

      var w = right - left + 1;
      var h = bottom - top + 1;
      if (w < 2 || h < 2) return null;

      var c = P.createCanvas(w, h);
      var ctx = c.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.moveTo(pts[0].x - left, pts[0].y - top);
      for (var i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x - left, pts[i].y - top);
      }
      ctx.closePath();
      ctx.fill();

      var data = ctx.getImageData(0, 0, w, h).data;
      var mask = new Uint8Array(w * h);
      var any = false;
      for (var j = 0; j < mask.length; j++) {
        if (data[j * 4 + 3] > 0) {
          mask[j] = 1;
          any = true;
        }
      }
      if (!any) return null;

      return {
        type: "lasso",
        x: left,
        y: top,
        w: w,
        h: h,
        mask: mask,
        points: pts,
      };
    },

    /* 선택 영역 픽셀을 새 캔버스로 복사 (원본 유지) */
    grab: function (sel) {
      var x = Math.max(0, sel.x);
      var y = Math.max(0, sel.y);
      var w = Math.min(P.doc.width - x, sel.w);
      var h = Math.min(P.doc.height - y, sel.h);
      var out = P.createCanvas(sel.w, sel.h);
      if (w <= 0 || h <= 0) return out;

      var src = P.doc.getImageData(x, y, w, h);
      var data = src.data;
      var ctx = out.getContext("2d");
      var dst = ctx.createImageData(sel.w, sel.h);
      var dstData = dst.data;

      for (var row = 0; row < h; row++) {
        for (var col = 0; col < w; col++) {
          var lx = x + col - sel.x;
          var ly = y + row - sel.y;
          if (lx < 0 || ly < 0 || lx >= sel.w || ly >= sel.h) continue;
          if (sel.mask && !sel.mask[ly * sel.w + lx]) continue;
          var si = (row * w + col) * 4;
          var di = (ly * sel.w + lx) * 4;
          dstData[di] = data[si];
          dstData[di + 1] = data[si + 1];
          dstData[di + 2] = data[si + 2];
          dstData[di + 3] = data[si + 3];
        }
      }
      ctx.putImageData(dst, 0, 0);
      return out;
    },

    /* 선택 영역을 종이색으로 지움 */
    clearPixels: function (sel) {
      var x = Math.max(0, sel.x);
      var y = Math.max(0, sel.y);
      var w = Math.min(P.doc.width - x, sel.w);
      var h = Math.min(P.doc.height - y, sel.h);
      if (w <= 0 || h <= 0) return;

      var img = P.doc.getImageData(x, y, w, h);
      var d = img.data;
      var paper = P.hexToRgb(P.state.paper);

      for (var row = 0; row < h; row++) {
        for (var col = 0; col < w; col++) {
          var sx = col + (x - sel.x);
          var sy = row + (y - sel.y);
          if (sx < 0 || sy < 0 || sx >= sel.w || sy >= sel.h) continue;
          if (sel.mask && !sel.mask[sy * sel.w + sx]) continue;
          var p = (row * w + col) * 4;
          d[p] = paper.r;
          d[p + 1] = paper.g;
          d[p + 2] = paper.b;
          d[p + 3] = 255;
        }
      }
      P.doc.putImageData(img, x, y);
    },

    commit: function (canvas, x, y) {
      P.doc.drawImage(canvas, x, y);
    },

    deletePixels: function () {
      var sel = P.state.selection;
      if (!sel) return false;
      P.history.snapshot();
      this.clearPixels(sel);
      P.renderer.drawSelection();
      if (P.storage) P.storage.schedule();
      return true;
    },

    copy: function () {
      var sel = P.state.selection;
      var area =
        sel ||
        ({
          type: "rect",
          x: 0,
          y: 0,
          w: P.doc.width,
          h: P.doc.height,
        });
      P.clipboard = this.grab(area);
      if (P.ui && P.ui.toast) P.ui.toast("복사했습니다");
      return P.clipboard;
    },

    cut: function () {
      var sel = P.state.selection;
      if (!sel) return false;
      P.history.snapshot();
      P.clipboard = this.grab(sel);
      this.clearPixels(sel);
      P.renderer.drawSelection();
      if (P.storage) P.storage.schedule();
      if (P.ui && P.ui.toast) P.ui.toast("잘라냈습니다");
      return true;
    },

    paste: function () {
      if (!P.clipboard) {
        if (P.ui && P.ui.toast) P.ui.toast("복사한 내용이 없습니다");
        return false;
      }
      P.history.snapshot();

      var w = P.clipboard.width;
      var h = P.clipboard.height;
      var base = P.state.selection;
      var x = base ? base.x + 8 : 8;
      var y = base ? base.y + 8 : 8;
      x = P.clamp(x, 0, Math.max(0, P.doc.width - w));
      y = P.clamp(y, 0, Math.max(0, P.doc.height - h));

      P.doc.drawImage(P.clipboard, x, y);
      P.sel.set({ type: "rect", x: x, y: y, w: w, h: h });
      if (P.storage) P.storage.schedule();
      if (P.ui && P.ui.toast) P.ui.toast("붙여넣었습니다 — 드래그로 이동");
      return true;
    },

    selectAll: function () {
      this.set({
        type: "rect",
        x: 0,
        y: 0,
        w: P.doc.width,
        h: P.doc.height,
      });
    },

    translate: function (sel, dx, dy) {
      var next = {
        type: sel.type,
        x: sel.x + dx,
        y: sel.y + dy,
        w: sel.w,
        h: sel.h,
      };
      if (sel.type === "lasso") {
        next.mask = sel.mask;
        next.points = sel.points.map(function (p) {
          return { x: p.x + dx, y: p.y + dy };
        });
      }
      return next;
    },
  };
})(window.Pico = window.Pico || {});
