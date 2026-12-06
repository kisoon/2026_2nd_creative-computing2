/* 공용 유틸리티 — file:// 에서도 동작하도록 클래식 스크립트 + 전역 네임스페이스 */
(function (P) {
  "use strict";

  P.$ = function (sel, root) {
    return (root || document).querySelector(sel);
  };

  P.$$ = function (sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  };

  P.clamp = function (v, min, max) {
    return Math.max(min, Math.min(max, v));
  };

  P.hexToRgb = function (hex) {
    var h = String(hex || "").replace("#", "");
    if (h.length === 3) {
      h = h
        .split("")
        .map(function (c) {
          return c + c;
        })
        .join("");
    }
    var n = parseInt(h, 16) || 0;
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  };

  P.rgbToHex = function (r, g, b) {
    function pad(v) {
      var s = Math.max(0, Math.min(255, v | 0)).toString(16);
      return s.length === 1 ? "0" + s : s;
    }
    return "#" + pad(r) + pad(g) + pad(b);
  };

  P.debounce = function (fn, ms) {
    var timer = null;
    return function () {
      var args = arguments;
      var self = this;
      clearTimeout(timer);
      timer = setTimeout(function () {
        fn.apply(self, args);
      }, ms);
    };
  };

  P.isTyping = function (e) {
    var t = e && e.target;
    if (!t || !t.tagName) return false;
    return (
      t.tagName === "INPUT" ||
      t.tagName === "TEXTAREA" ||
      t.tagName === "SELECT" ||
      t.isContentEditable
    );
  };

  P.createCanvas = function (w, h) {
    var c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    var ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.imageSmoothingEnabled = false;
    return c;
  };

  P.distance = function (a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  };

  P.timestamp = function (date) {
    var d = date || new Date();
    function pad(n) {
      return n < 10 ? "0" + n : String(n);
    }
    return (
      d.getFullYear() +
      pad(d.getMonth() + 1) +
      pad(d.getDate()) +
      "-" +
      pad(d.getHours()) +
      pad(d.getMinutes())
    );
  };

  P.prefersReducedMotion = function () {
    return (
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  };
})(window.Pico = window.Pico || {});
