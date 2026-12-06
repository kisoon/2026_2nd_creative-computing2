/* PicoPaint — 실행 취소 / 다시 실행 (스냅샷) */
(function (PP) {
  'use strict';

  const LIMIT = 20;

  let ctx = null;
  let width = 0;
  let height = 0;
  let undoStack = [];
  let redoStack = [];

  function snapshot() {
    return ctx.getImageData(0, 0, width, height);
  }

  const history = {
    init(canvas) {
      ctx = canvas.getContext('2d', { willReadFrequently: true });
      width = canvas.width;
      height = canvas.height;
      undoStack = [];
      redoStack = [];
    },

    push() {
      undoStack.push(snapshot());
      if (undoStack.length > LIMIT) undoStack.shift();
      redoStack.length = 0;
    },

    undo() {
      if (!undoStack.length) return false;
      redoStack.push(snapshot());
      ctx.putImageData(undoStack.pop(), 0, 0);
      return true;
    },

    redo() {
      if (!redoStack.length) return false;
      undoStack.push(snapshot());
      ctx.putImageData(redoStack.pop(), 0, 0);
      return true;
    },

    reset() {
      undoStack = [];
      redoStack = [];
    },

    canUndo() { return undoStack.length > 0; },
    canRedo() { return redoStack.length > 0; },
  };

  PP.history = history;
})(window.PP = window.PP || {});
