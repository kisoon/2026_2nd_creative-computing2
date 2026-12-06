/* PicoPaint — 부트스트랩 */
(function (PP) {
  'use strict';

  PP.state = {
    tool: 'pencil',
    shape: 'line',
    pattern: 0,
    color: '#ff2d55',
    sizes: { pencil: 1, eraser: 8, brush: 12 },
    sprayPattern: false,
    zoom: 1,
    selection: null,
    dirty: false,
    spaceHand: false,
  };

  PP.canvas.init();
  PP.history.init(PP.canvas.doc);
  PP.tools.init();
  PP.hand.init();
  PP.ui.init();

  PP.canvas.setZoom(1);
  PP.canvas.render();
})(window.PP = window.PP || {});
