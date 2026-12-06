/* =====================================================================
   tools/pen.js — 자유 곡선 그리기 (+ 무지개 브러시 + 대칭)
   ===================================================================== */
(function (global) {
  'use strict';

  const BaseTool = global.VP.BaseTool;

  function PenTool(editor) {
    BaseTool.call(this, editor);
    this.name = 'pen';
    this.label = '펜';
    this.cursor = 'crosshair';
    this.drawing = false;
    this.moved = false;
    this.last = null;
    this.hue = 0;
  }
  PenTool.prototype = Object.create(BaseTool.prototype);
  PenTool.prototype.constructor = PenTool;

  PenTool.prototype._color = function () {
    if (this.editor.state.rainbow) {
      return global.VP.palette.hslToHex(this.hue, 90, 55);
    }
    return this.editor.getPaintStyle();
  };

  PenTool.prototype._style = function (ctx) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = this.editor.state.brushSize;
    ctx.strokeStyle = this._color();
  };

  PenTool.prototype.onPointerDown = function (point) {
    this.drawing = true;
    this.moved = false;
    this.last = point;
    this.hue = Math.random() * 360;
  };

  PenTool.prototype.onPointerMove = function (point) {
    if (!this.drawing) return;
    const ed = this.editor;
    const ctx = ed.ctx;
    if (ed.state.rainbow) this.hue = (this.hue + 4) % 360;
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

  PenTool.prototype.onPointerUp = function (point) {
    if (!this.drawing) return;
    this.drawing = false;
    if (!this.moved) {
      const ed = this.editor;
      const ctx = ed.ctx;
      const p = point || this.last;
      const pts = ed.getSymmetryPoints(p.x, p.y);
      ctx.fillStyle = this._color();
      for (let i = 0; i < pts.length; i++) {
        ctx.beginPath();
        ctx.arc(pts[i].x, pts[i].y, ed.state.brushSize / 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    this.editor.commit();
  };

  PenTool.prototype.onCancel = function () {
    this.drawing = false;
    this.moved = false;
  };

  global.VP = global.VP || {};
  global.VP.PenTool = PenTool;
})(window);
