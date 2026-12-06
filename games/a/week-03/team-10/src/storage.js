/* 자동 저장 / 복구 — localStorage + PNG dataURL */
(function (P) {
  "use strict";

  var KEY = "squirrel.doc.v1";
  var timer = null;

  P.storage = {
    schedule: function () {
      if (!P.state.ready) return;
      if (P.ui && P.ui.setSaved) P.ui.setSaved("저장 중…");
      clearTimeout(timer);
      timer = setTimeout(function () {
        timer = null;
        P.storage.save();
      }, 800);
    },

    save: function () {
      if (!P.doc.ctx) return;
      try {
        var payload = {
          version: 1,
          meta: {
            w: P.doc.width,
            h: P.doc.height,
            ink: P.state.ink,
            paper: P.state.paper,
            pattern: P.state.pattern,
            brushSize: P.state.brushSize,
            textSize: P.state.textSize,
            name: P.state.doc.name,
          },
          png: P.doc.canvas.toDataURL("image/png"),
        };
        localStorage.setItem(KEY, JSON.stringify(payload));
        if (P.ui && P.ui.setSaved) P.ui.setSaved("저장됨 ✓");
      } catch (err) {
        if (P.ui && P.ui.setSaved) P.ui.setSaved("저장 실패");
        if (P.ui && P.ui.toast) {
          P.ui.toast("자동 저장 실패 — PNG로 내보내 주세요");
        }
      }
    },

    restore: function () {
      return new Promise(function (resolve) {
        var raw;
        try {
          raw = localStorage.getItem(KEY);
        } catch (err) {
          resolve(false);
          return;
        }
        if (!raw) {
          resolve(false);
          return;
        }

        var payload;
        try {
          payload = JSON.parse(raw);
        } catch (err) {
          resolve(false);
          return;
        }
        if (!payload || !payload.png || !payload.meta) {
          resolve(false);
          return;
        }

        var meta = payload.meta;
        var img = new Image();
        img.onload = function () {
          try {
            var w = P.clamp(Math.round(meta.w) || 512, 16, 1024);
            var h = P.clamp(Math.round(meta.h) || 342, 16, 1024);

            P.state.ink = meta.ink || P.state.ink;
            P.state.paper = meta.paper || P.state.paper;
            P.state.pattern = P.PATTERN_MAP[meta.pattern]
              ? meta.pattern
              : "solid";
            P.state.brushSize = P.clamp(meta.brushSize || 2, 1, 4);
            P.state.textSize = meta.textSize || 12;
            P.state.doc.width = w;
            P.state.doc.height = h;
            P.state.doc.name = meta.name || "제목 없음.pico";

            P.doc.reset(w, h, P.state.paper);
            P.doc.ctx.imageSmoothingEnabled = false;
            P.doc.ctx.drawImage(img, 0, 0);
            resolve(true);
          } catch (err) {
            resolve(false);
          }
        };
        img.onerror = function () {
          resolve(false);
        };
        img.src = payload.png;
      });
    },

    flush: function () {
      if (timer) {
        clearTimeout(timer);
        timer = null;
        this.save();
      }
    },
  };
})(window.Pico = window.Pico || {});
