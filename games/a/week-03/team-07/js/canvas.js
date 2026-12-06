/* PicoPaint — 캔버스 버퍼 3장과 렌더링 */
(function (PP) {
  'use strict';

  const W = 512;
  const H = 384;

  let doc = null;
  let view = null;
  let preview = null;
  let dctx = null;
  let vctx = null;
  let pctx = null;
  let viewport = null;
  let zoom = 1;

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function drawSelection() {
    const sel = PP.state && PP.state.selection;
    if (!sel || sel.w < 1 || sel.h < 1) return;

    const x = sel.x + 0.5;
    const y = sel.y + 0.5;
    const w = sel.w - 1;
    const h = sel.h - 1;

    vctx.save();
    vctx.lineWidth = 1;
    vctx.setLineDash([4, 4]);
    vctx.strokeStyle = '#000';
    vctx.strokeRect(x, y, w, h);
    vctx.lineDashOffset = 4;
    vctx.strokeStyle = '#fff';
    vctx.strokeRect(x, y, w, h);
    vctx.restore();
  }

  const canvas = {
    W,
    H,
    zoom: 1,

    init() {
      doc = makeCanvas(W, H);
      view = document.getElementById('view');
      preview = makeCanvas(W, H);
      viewport = document.getElementById('viewport');

      view.width = W;
      view.height = H;

      dctx = doc.getContext('2d', { willReadFrequently: true });
      vctx = view.getContext('2d');
      pctx = preview.getContext('2d');

      dctx.fillStyle = '#fff';
      dctx.fillRect(0, 0, W, H);
      dctx.fillStyle = '#000';

      pctx.imageSmoothingEnabled = false;
      pctx.fillStyle = '#000';
      vctx.imageSmoothingEnabled = false;

      // tools / ui 에서 참조
      canvas.doc = doc;
      canvas.view = view;
      canvas.preview = preview;
      canvas.dctx = dctx;
      canvas.vctx = vctx;
      canvas.pctx = pctx;
      canvas.viewport = viewport;

      this.setZoom(1);
    },

    render() {
      if (!vctx) return;
      vctx.clearRect(0, 0, W, H);
      vctx.drawImage(doc, 0, 0);
      vctx.drawImage(preview, 0, 0);
      drawSelection();
    },

    setZoom(z) {
      zoom = z;
      canvas.zoom = z;
      if (view) {
        view.style.width = (W * z) + 'px';
        view.style.height = (H * z) + 'px';
      }
      canvas.render();
    },

    /* 화면 좌표 → 논리 픽셀 좌표 */
    toLogical(e) {
      const rect = view.getBoundingClientRect();
      const x = Math.floor(((e.clientX - rect.left) * W) / rect.width);
      const y = Math.floor(((e.clientY - rect.top) * H) / rect.height);
      return {
        x: Math.max(0, Math.min(W - 1, x)),
        y: Math.max(0, Math.min(H - 1, y)),
      };
    },

    reset() {
      dctx.fillStyle = '#fff';
      dctx.fillRect(0, 0, W, H);
      dctx.fillStyle = '#000';
      pctx.clearRect(0, 0, W, H);
      this.render();
    },

    clearPreview() {
      pctx.clearRect(0, 0, W, H);
    },
  };

  PP.canvas = canvas;
})(window.PP = window.PP || {});
