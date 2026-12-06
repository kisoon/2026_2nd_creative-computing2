/* =====================================================================
   tools/hand.js — 손(무한 스크롤) 툴
   뷰(카메라)가 도화지 위를 이동한다. 가장자리에 닿으면 새 도화지가
   자동으로 연장·생성된다.
   ===================================================================== */
(function (global) {
  'use strict';

  const BaseTool = global.VP.BaseTool;

  function HandTool(editor) {
    BaseTool.call(this, editor);
    this.name = 'hand';
    this.label = '손';
    this.cursor = 'grab';
    this.panning = false;
    this.sx = 0;
    this.sy = 0;
    this.cx = 0;
    this.cy = 0;
  }
  HandTool.prototype = Object.create(BaseTool.prototype);
  HandTool.prototype.constructor = HandTool;

  HandTool.prototype.onPointerDown = function (point, e) {
    this.panning = true;
    this.sx = e.clientX;
    this.sy = e.clientY;
    this.cx = this.editor.state.cam.x;
    this.cy = this.editor.state.cam.y;
    this.editor.canvas.style.cursor = 'grabbing';
  };

  HandTool.prototype.onPointerMove = function (point, e) {
    if (!this.panning) return;
    const ed = this.editor;
    const s = ed.state;

    s.cam.x = this.cx - (e.clientX - this.sx) / s.zoom;
    s.cam.y = this.cy - (e.clientY - this.sy) / s.zoom;
    ed.applyView();

    // 가장자리 도달 시 도화지 확장 → 드래그 시작점 보정
    const shift = ed._ensureCoverage();
    if (shift.dx || shift.dy) {
      this.cx += shift.dx;
      this.cy += shift.dy;
      ed.applyView();
    }
  };

  HandTool.prototype.onPointerUp = function () {
    this.panning = false;
    this.editor.canvas.style.cursor = this.cursor;
  };

  HandTool.prototype.onDeactivate = function () {
    this.panning = false;
  };

  global.VP = global.VP || {};
  global.VP.HandTool = HandTool;
})(window);
