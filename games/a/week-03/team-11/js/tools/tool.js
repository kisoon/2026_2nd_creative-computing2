/* =====================================================================
   tools/tool.js — 모든 툴의 공통 인터페이스(BaseTool)
   ===================================================================== */
(function (global) {
  'use strict';

  /**
   * @param {Object} editor VP.Editor 인스턴스
   * 툴은 아래 생명주기 메서드를 선택적으로 구현한다.
   *   onPointerDown(point, event)
   *   onPointerMove(point, event)
   *   onPointerUp(point, event)
   *   onDeactivate()
   */
  function BaseTool(editor) {
    this.editor = editor;
    this.name = 'tool';
    this.label = '툴';
    this.cursor = 'crosshair';
  }

  BaseTool.prototype.onPointerDown = function () {};
  BaseTool.prototype.onPointerMove = function () {};
  BaseTool.prototype.onPointerUp = function () {};
  BaseTool.prototype.onDeactivate = function () {};
  /** 제스처(핀치 등)로 인해 진행 중인 동작을 취소할 때 */
  BaseTool.prototype.onCancel = function () {};

  global.VP = global.VP || {};
  global.VP.BaseTool = BaseTool;
})(window);
