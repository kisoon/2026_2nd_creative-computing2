/* 실행 취소 / 재실행 — ImageData 스냅샷 */
(function (P) {
  "use strict";

  var undoStack = [];
  var redoStack = [];
  var MAX = 30;
  var MIN = 12;

  function limit() {
    var area = P.doc.width * P.doc.height;
    return area > 512 * 512 ? MIN : MAX;
  }

  function notify() {
    if (P.ui && P.ui.syncHistory) P.ui.syncHistory();
  }

  P.history = {
    snapshot: function () {
      if (!P.doc.ctx) return;
      undoStack.push(P.doc.getImageData());
      var max = limit();
      while (undoStack.length > max) undoStack.shift();
      redoStack.length = 0;
      notify();
    },

    dropLast: function () {
      undoStack.pop();
      notify();
    },

    undo: function () {
      if (!undoStack.length) return false;
      var current = P.doc.getImageData();
      var previous = undoStack.pop();
      redoStack.push(current);
      P.doc.putImageData(previous, 0, 0);
      notify();
      return true;
    },

    redo: function () {
      if (!redoStack.length) return false;
      var current = P.doc.getImageData();
      var next = redoStack.pop();
      undoStack.push(current);
      P.doc.putImageData(next, 0, 0);
      notify();
      return true;
    },

    clear: function () {
      undoStack.length = 0;
      redoStack.length = 0;
      notify();
    },

    canUndo: function () {
      return undoStack.length > 0;
    },

    canRedo: function () {
      return redoStack.length > 0;
    },

    count: function () {
      return { undo: undoStack.length, redo: redoStack.length };
    },
  };
})(window.Pico = window.Pico || {});
