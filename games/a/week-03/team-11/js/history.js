/* =====================================================================
   history.js — Undo / Redo 스택 (스냅샷 + 오프셋)
   캔버스가 왼쪽/위로 확장되면(내용이 이동하면) 스냅샷 위치도 함께 이동한다.
   ===================================================================== */
(function (global) {
  'use strict';

  function History(canvas, limit) {
    this.canvas = canvas;
    this.limit = limit || 30;
    this.stack = [];   // { data: ImageData, ox, oy }
    this.index = -1;
  }

  History.prototype._snapshot = function () {
    const ctx = this.canvas.getContext('2d');
    return {
      data: ctx.getImageData(0, 0, this.canvas.width, this.canvas.height),
      ox: 0,
      oy: 0,
    };
  };

  History.prototype.push = function () {
    this.stack = this.stack.slice(0, this.index + 1);
    this.stack.push(this._snapshot());
    if (this.stack.length > this.limit) this.stack.shift();
    this.index = this.stack.length - 1;
    this.onChange && this.onChange();
  };

  /** 캔버스 내용이 (dx, dy)만큼 이동했을 때 모든 스냅샷 좌표를 보정 */
  History.prototype.shift = function (dx, dy) {
    if (!dx && !dy) return;
    for (let i = 0; i < this.stack.length; i++) {
      this.stack[i].ox += dx;
      this.stack[i].oy += dy;
    }
  };

  History.prototype.canUndo = function () { return this.index > 0; };
  History.prototype.canRedo = function () { return this.index < this.stack.length - 1; };

  History.prototype._restore = function (snap) {
    const ctx = this.canvas.getContext('2d');
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.restore();
    ctx.putImageData(snap.data, snap.ox, snap.oy);
  };

  History.prototype.undo = function () {
    if (!this.canUndo()) return false;
    this.index -= 1;
    this._restore(this.stack[this.index]);
    this.onChange && this.onChange();
    return true;
  };

  History.prototype.redo = function () {
    if (!this.canRedo()) return false;
    this.index += 1;
    this._restore(this.stack[this.index]);
    this.onChange && this.onChange();
    return true;
  };

  History.prototype.init = function () {
    this.stack = [];
    this.index = -1;
    this.push();
  };

  global.VP = global.VP || {};
  global.VP.History = History;
})(window);
