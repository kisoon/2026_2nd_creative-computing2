/* =====================================================================
   tools/select.js — 선택 툴 (마퀴 + 이동)
   선택 영역 드래그, 내부 드래그로 내용 이동, 잘라내기/복사/붙여넣기는
   에디터의 선택 API에서 처리한다.
   ===================================================================== */
(function (global) {
  'use strict';

  const BaseTool = global.VP.BaseTool;

  function normRect(a, b) {
    return {
      x: Math.min(a.x, b.x),
      y: Math.min(a.y, b.y),
      w: Math.abs(b.x - a.x),
      h: Math.abs(b.y - a.y),
    };
  }

  function inside(p, r) {
    return !!r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
  }

  function SelectTool(editor) {
    BaseTool.call(this, editor);
    this.name = 'select';
    this.label = '선택';
    this.cursor = 'crosshair';
    this.mode = 'idle'; // idle | selecting | moving
    this.start = null;
    this.moveStart = null;
  }
  SelectTool.prototype = Object.create(BaseTool.prototype);
  SelectTool.prototype.constructor = SelectTool;

  SelectTool.prototype.onPointerDown = function (point) {
    const ed = this.editor;

    // 이미 떠 있는(floating) 내용이면 바로 이동
    if (ed.floating) {
      this.mode = 'moving';
      this.moveStart = { x: point.x, y: point.y, fx: ed.floating.x, fy: ed.floating.y };
      return;
    }

    // 기존 선택 영역 안을 누르면 들어서 이동
    if (ed.selection && inside(point, ed.selection)) {
      ed.liftSelection();
      this.mode = 'moving';
      this.moveStart = { x: point.x, y: point.y, fx: ed.floating.x, fy: ed.floating.y };
      return;
    }

    // 새 선택 시작
    ed.commitFloat();
    this.mode = 'selecting';
    this.start = point;
    ed.selection = { x: point.x, y: point.y, w: 0, h: 0 };
    ed.requestOverlay();
  };

  SelectTool.prototype.onPointerMove = function (point) {
    const ed = this.editor;

    if (this.mode === 'selecting') {
      ed.selection = normRect(this.start, point);
      ed.requestOverlay();

    } else if (this.mode === 'moving' && ed.floating) {
      const dx = point.x - this.moveStart.x;
      const dy = point.y - this.moveStart.y;
      ed.floating.x = Math.round(this.moveStart.fx + dx);
      ed.floating.y = Math.round(this.moveStart.fy + dy);
      ed.selection = {
        x: ed.floating.x,
        y: ed.floating.y,
        w: ed.floating.image.width,
        h: ed.floating.image.height,
      };
      ed.requestOverlay();
    }
  };

  SelectTool.prototype.onPointerUp = function () {
    const ed = this.editor;

    if (this.mode === 'selecting') {
      if (!ed.selection || ed.selection.w < 2 || ed.selection.h < 2) {
        ed.selection = null;
      }
      ed.requestOverlay();

    } else if (this.mode === 'moving') {
      ed.dropFloat(); // 이동한 위치에 확정하고 선택 테두리 끔
    }
    this.mode = 'idle';
  };

  SelectTool.prototype.onCancel = function () {
    this.mode = 'idle';
  };

  global.VP = global.VP || {};
  global.VP.SelectTool = SelectTool;
})(window);
