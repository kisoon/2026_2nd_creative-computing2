/* =====================================================================
   utils.js — 공용 유틸리티
   ===================================================================== */
(function (global) {
  'use strict';

  /** 캔버스 위의 이벤트 좌표를 내부 픽셀 좌표계로 변환 (줌/패닝 자동 반영) */
  function getCanvasPoint(canvas, event) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: Math.round((event.clientX - rect.left) * scaleX),
      y: Math.round((event.clientY - rect.top) * scaleY),
    };
  }

  /** '#rrggbb' → {r,g,b} */
  function hexToRgb(hex) {
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3
      ? h.split('').map(function (c) { return c + c; }).join('')
      : h, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  /** r,g,b,a → Uint32 (리틀엔디안 ImageData 규약) */
  function rgbaToUint32(r, g, b, a) {
    return ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  global.VP = global.VP || {};
  global.VP.utils = { getCanvasPoint, hexToRgb, rgbaToUint32, clamp };
})(window);
