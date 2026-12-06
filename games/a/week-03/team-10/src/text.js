/* 텍스트 래스터화 — 안티앨리어싱을 1비트로 임계 처리 */
(function (P) {
  "use strict";

  P.textRaster = {
    draw: function (text, x, y, size, color) {
      if (!text) return;

      var temp = P.createCanvas(P.doc.width, P.doc.height);
      var ctx = temp.getContext("2d", { willReadFrequently: true });
      ctx.font =
        "600 " +
        size +
        'px ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace';
      ctx.textBaseline = "top";
      ctx.textAlign = "left";
      ctx.fillStyle = color;
      ctx.fillText(text, Math.round(x), Math.round(y));

      var img = ctx.getImageData(0, 0, temp.width, temp.height);
      var d = img.data;
      var rgb = P.hexToRgb(color);

      for (var i = 0; i < d.length; i += 4) {
        if (d[i + 3] >= 128) {
          d[i] = rgb.r;
          d[i + 1] = rgb.g;
          d[i + 2] = rgb.b;
          d[i + 3] = 255;
        } else {
          d[i + 3] = 0;
        }
      }
      ctx.putImageData(img, 0, 0);

      P.doc.ctx.imageSmoothingEnabled = false;
      P.doc.ctx.drawImage(temp, 0, 0);
    },
  };
})(window.Pico = window.Pico || {});
