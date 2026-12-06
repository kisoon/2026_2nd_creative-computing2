/* =====================================================================
   tools/paint.js — 페인트 통 (플러드 필)
   스캔라인 알고리즘 + 색상 허용 오차. 패턴 선택 시 타일 규칙대로 채운다.
   ===================================================================== */
(function (global) {
  'use strict';

  const BaseTool = global.VP.BaseTool;

  function PaintTool(editor) {
    BaseTool.call(this, editor);
    this.name = 'paint';
    this.label = '페인트';
    this.cursor = 'crosshair';
  }
  PaintTool.prototype = Object.create(BaseTool.prototype);
  PaintTool.prototype.constructor = PaintTool;

  /** 스캔라인 플러드 필 → 채워진 픽셀 마스크(Uint8Array) 반환 */
  function scanlineFill(data, width, height, startX, startY, match) {
    const mask = new Uint8Array(width * height);
    const stack = [[startX, startY]];

    while (stack.length) {
      const seed = stack.pop();
      const y = seed[1];
      let x = seed[0];

      // 왼쪽 끝으로 이동
      while (x >= 0 && !mask[y * width + x] && match(y * width + x)) x--;
      x++;

      let spanAbove = false;
      let spanBelow = false;

      while (x < width && !mask[y * width + x] && match(y * width + x)) {
        mask[y * width + x] = 1;

        if (y > 0) {
          const above = (y - 1) * width + x;
          const ok = !mask[above] && match(above);
          if (ok && !spanAbove) { stack.push([x, y - 1]); spanAbove = true; }
          else if (!ok) spanAbove = false;
        }
        if (y < height - 1) {
          const below = (y + 1) * width + x;
          const ok = !mask[below] && match(below);
          if (ok && !spanBelow) { stack.push([x, y + 1]); spanBelow = true; }
          else if (!ok) spanBelow = false;
        }
        x++;
      }
    }
    return mask;
  }

  PaintTool.prototype.onPointerDown = function (point) {
    const editor = this.editor;
    const canvas = editor.canvas;
    const w = canvas.width;
    const h = canvas.height;
    if (point.x < 0 || point.y < 0 || point.x >= w || point.y >= h) return;

    const ctx = editor.ctx;
    const img = ctx.getImageData(0, 0, w, h);
    const data = new Uint32Array(img.data.buffer);

    const target = data[point.y * w + point.x];
    const tr = target & 255;
    const tg = (target >> 8) & 255;
    const tb = (target >> 16) & 255;

    const rgb = global.VP.utils.hexToRgb(editor.state.color);
    const fillU32 = global.VP.utils.rgbaToUint32(rgb.r, rgb.g, rgb.b, 255);
    const tol = 32;

    const match = function (i) {
      const p = data[i];
      return Math.abs((p & 255) - tr) <= tol
        && Math.abs(((p >> 8) & 255) - tg) <= tol
        && Math.abs(((p >> 16) & 255) - tb) <= tol;
    };

    const mask = scanlineFill(data, w, h, point.x, point.y, match);
    const patterned = editor.state.pattern !== 'solid';
    const test = global.VP.patterns.test;

    let filled = false;
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i]) continue;
      if (patterned) {
        const x = i % w;
        const y = (i / w) | 0;
        if (!test(editor.state.pattern, x, y)) continue;
      }
      data[i] = fillU32;
      filled = true;
    }

    if (!filled) return;
    ctx.putImageData(img, 0, 0);
    editor.commit();
    editor.onHint && editor.onHint('페인트 — 영역을 채웠습니다');
  };

  global.VP = global.VP || {};
  global.VP.PaintTool = PaintTool;
})(window);
