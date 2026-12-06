/* picopaint — 되돌리기 스택 */
window.PP = window.PP || {};

PP.history = {
  stack: [],
  max: 20,

  push: function (imageData) {
    this.stack.push(imageData);
    if (this.stack.length > this.max) this.stack.shift();
    this._sync();
  },

  drop: function () {
    this.stack.pop();
    this._sync();
  },

  undo: function () {
    var img = this.stack.pop();
    if (!img) return false;
    PP.ctx.base.putImageData(img, 0, 0);
    this._sync();
    return true;
  },

  clear: function () {
    this.stack.length = 0;
    this._sync();
  },

  _sync: function () {
    if (PP.UI && PP.UI.setUndoEnabled) {
      PP.UI.setUndoEnabled(this.stack.length > 0);
    }
  },
};

PP.snapshot = function () {
  PP.history.push(PP.ctx.base.getImageData(0, 0, PP.W, PP.H));
};
