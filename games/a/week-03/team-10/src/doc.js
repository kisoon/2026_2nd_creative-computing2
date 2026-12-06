/* 문서(캔버스) 버퍼 조작 */
(function (P) {
  "use strict";

  P.doc = {
    canvas: null,
    ctx: null,
    width: 0,
    height: 0,

    attach: function (canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d", { willReadFrequently: true });
      this.ctx.imageSmoothingEnabled = false;
    },

    reset: function (w, h, paper) {
      this.width = Math.max(1, Math.round(w));
      this.height = Math.max(1, Math.round(h));
      this.canvas.width = this.width;
      this.canvas.height = this.height;
      this.ctx = this.canvas.getContext("2d", { willReadFrequently: true });
      this.ctx.imageSmoothingEnabled = false;
      this.fill(paper || P.state.paper);
    },

    fill: function (color) {
      var ctx = this.ctx;
      ctx.save();
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.restore();
    },

    isInside: function (x, y) {
      return x >= 0 && y >= 0 && x < this.width && y < this.height;
    },

    paint: function (x, y, color) {
      if (!this.isInside(x, y)) return;
      this.ctx.fillStyle = color;
      this.ctx.fillRect(x | 0, y | 0, 1, 1);
    },

    getHexAt: function (x, y) {
      if (!this.isInside(x, y)) return null;
      var d = this.ctx.getImageData(x | 0, y | 0, 1, 1).data;
      return P.rgbToHex(d[0], d[1], d[2]);
    },

    getImageData: function (x, y, w, h) {
      if (x === undefined) {
        x = 0;
        y = 0;
        w = this.width;
        h = this.height;
      }
      return this.ctx.getImageData(x, y, w, h);
    },

    putImageData: function (image, x, y) {
      this.ctx.putImageData(image, x || 0, y || 0);
    },

    clearRegion: function (x, y, w, h, color) {
      var ctx = this.ctx;
      ctx.save();
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
      ctx.restore();
    },

    drawImage: function (source, x, y) {
      this.ctx.imageSmoothingEnabled = false;
      this.ctx.drawImage(source, Math.round(x), Math.round(y));
    },
  };
})(window.Pico = window.Pico || {});
