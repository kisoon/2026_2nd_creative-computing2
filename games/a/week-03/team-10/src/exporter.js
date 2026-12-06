/* PNG 내보내기 */
(function (P) {
  "use strict";

  function downloadBlob(blob) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "squirrel-" + P.timestamp(new Date()) + ".png";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 2000);
  }

  P.exporter = {
    png: function (scale) {
      var s = Math.max(1, scale || 1);
      var source = P.doc.canvas;

      if (s === 1) {
        source.toBlob(function (blob) {
          if (blob) downloadBlob(blob);
        }, "image/png");
        return;
      }

      var scaled = P.createCanvas(P.doc.width * s, P.doc.height * s);
      var ctx = scaled.getContext("2d");
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(source, 0, 0, scaled.width, scaled.height);
      scaled.toBlob(function (blob) {
        if (blob) downloadBlob(blob);
      }, "image/png");
    },
  };
})(window.Pico = window.Pico || {});
