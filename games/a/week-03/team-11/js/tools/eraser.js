/* =====================================================================
   tools/eraser.js — 배경색(흰색)으로 지우기 (+ 대칭)
   ===================================================================== */
(function (global) {
  'use strict';

  const BaseTool = global.VP.BaseTool;

  function EraserTool(editor) {
    BaseTool.call(this, editor);
    this.name = 'eraser';
    this.label = '지우개';
    this.cursor = 'crosshair';
    this.drawing = false;
    this.moved = false;
    this.last = null;
  }
  EraserTool.prototype = Object.create(BaseTool.prototype);
  EraserTool.prototype.constructor = EraserTool;

  EraserTool.prototype._style = function (ctx) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = this.editor.state.background;
    ctx.lineWidth = this.editor.state.brushSize * 2;
  };

  EraserTool.prototype.onPointerDown = function (point) {
    this.drawing = true;
    this.moved = false;
    this.last = point;
  };

  EraserTool.prototype.onPointerMove = function (point) {
    if (!this.drawing) return;
    const ed = this.editor;
    const ctx = ed.ctx;
    this._style(ctx);
    const lasts = ed.getSymmetryPoints(this.last.x, this.last.y);
    const now = ed.getSymmetryPoints(point.x, point.y);
    for (let i = 0; i < now.length; i++) {
      ctx.beginPath();
      ctx.moveTo(lasts[i].x, lasts[i].y);
      ctx.lineTo(now[i].x, now[i].y);
      ctx.stroke();
    }
    this.last = point;
    this.moved = true;
  };

  EraserTool.prototype.onPointerUp = function (point) {
    if (!this.drawing) return;
    this.drawing = false;
    if (!this.moved) {
      const ed = this.editor;
      const ctx = ed.ctx;
      const p = point || this.last;
      const pts = ed.getSymmetryPoints(p.x, p.y);
      ctx.fillStyle = ed.state.background;
      for (let i = 0; i < pts.length; i++) {
        ctx.beginPath();
        ctx.arc(pts[i].x, pts[i].y, ed.state.brushSize, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    this.editor.commit();
  };

  EraserTool.prototype.onCancel = function () {
    this.drawing = false;
    this.moved = false;
  };

  global.VP = global.VP || {};
  global.VP.EraserTool = EraserTool;
})(window);
