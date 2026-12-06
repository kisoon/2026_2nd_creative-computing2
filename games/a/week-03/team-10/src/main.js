/* 부트스트랩 — 초기화, 키보드 단축키, 앱 액션 */
(function (P) {
  "use strict";

  var spacePrev = null;

  function dialogOpen() {
    return !!document.querySelector("dialog[open]");
  }

  function swapColors() {
    var ink = P.state.ink;
    P.state.ink = P.state.paper;
    P.state.paper = ink;
    P.ui.syncColors();
    P.storage.schedule();
  }

  function resetColors() {
    P.state.ink = "#1A1A1A";
    P.state.paper = "#FFFDF5";
    P.ui.syncColors();
    P.storage.schedule();
  }

  P.app = {
    undo: function () {
      if (P.history.undo()) {
        P.sel.clear();
        P.storage.schedule();
        P.ui.syncHistory();
        P.ui.updateMagnifier(P.state.pointer);
      } else {
        P.ui.toast("되돌릴 작업이 없습니다");
      }
    },

    redo: function () {
      if (P.history.redo()) {
        P.sel.clear();
        P.storage.schedule();
        P.ui.syncHistory();
        P.ui.updateMagnifier(P.state.pointer);
      } else {
        P.ui.toast("다시 실행할 작업이 없습니다");
      }
    },

    clearCanvas: function () {
      P.ui
        .confirm({
          title: "캔버스 지우기",
          message: "현재 그림을 모두 지우고 종이색으로 채웁니다. 계속할까요?",
          ok: "지우기",
        })
        .then(function (ok) {
          if (!ok) return;
          P.history.snapshot();
          P.sel.clear();
          P.doc.fill(P.state.paper);
          P.storage.schedule();
          P.ui.updateMagnifier(P.state.pointer);
          P.ui.toast("캔버스를 지웠습니다");
        });
    },

    newDocument: function (w, h) {
      P.sel.clear();
      P.doc.reset(w, h, P.state.paper);
      P.state.doc.width = P.doc.width;
      P.state.doc.height = P.doc.height;
      P.history.clear();
      P.renderer.resize();
      P.renderer.fit();
      P.ui.syncAll();
      P.storage.save();
      P.ui.toast(w + " × " + h + " 새 캔버스");
    },

    exportPng: function () {
      P.exporter.png(1);
      P.ui.toast("PNG 파일을 내보냅니다");
    },
  };

  function bindKeyboard() {
    window.addEventListener("keydown", function (e) {
      if (dialogOpen()) return;
      if (P.isTyping(e)) return;

      var meta = e.metaKey || e.ctrlKey;
      var key = e.key.toLowerCase();

      if (meta) {
        if (key === "z") {
          e.preventDefault();
          if (e.shiftKey) P.app.redo();
          else P.app.undo();
          return;
        }
        if (key === "y") {
          e.preventDefault();
          P.app.redo();
          return;
        }
        if (key === "s") {
          e.preventDefault();
          P.app.exportPng();
          return;
        }
        if (key === "a") {
          e.preventDefault();
          P.sel.selectAll();
          return;
        }
        if (key === "d") {
          e.preventDefault();
          P.sel.clear();
          return;
        }
        if (key === "c") {
          e.preventDefault();
          P.sel.copy();
          return;
        }
        if (key === "x") {
          e.preventDefault();
          P.sel.cut();
          return;
        }
        if (key === "v") {
          e.preventDefault();
          P.sel.paste();
          return;
        }
        return;
      }

      if (e.key === " ") {
        e.preventDefault();
        if (!spacePrev) {
          spacePrev = P.state.tool;
          P.setTool("hand");
        }
        return;
      }

      if (e.key === "Escape") {
        P.cancelDrag();
        P.renderer.previewClear();
        if (P.state.selection) P.sel.clear();
        return;
      }

      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        if (P.state.selection) P.sel.deletePixels();
        return;
      }

      if (e.key === "[") {
        P.state.brushSize = P.clamp(P.state.brushSize - 1, 1, 4);
        P.ui.syncOptions();
        e.preventDefault();
        return;
      }
      if (e.key === "]") {
        P.state.brushSize = P.clamp(P.state.brushSize + 1, 1, 4);
        P.ui.syncOptions();
        e.preventDefault();
        return;
      }
      if (e.key === "x") {
        swapColors();
        return;
      }
      if (e.key === "d") {
        resetColors();
        return;
      }
      if (e.key === "+" || e.key === "=") {
        P.renderer.zoomBy(2);
        e.preventDefault();
        return;
      }
      if (e.key === "-" || e.key === "_") {
        P.renderer.zoomBy(0.5);
        e.preventDefault();
        return;
      }
      if (e.key === "0") {
        P.renderer.fit();
        return;
      }

      var tool = P.SHORTCUTS[key];
      if (tool) {
        P.setTool(tool);
        e.preventDefault();
      }
    });

    window.addEventListener("keyup", function (e) {
      if (e.key === " " && spacePrev) {
        P.setTool(spacePrev);
        spacePrev = null;
      }
    });

    window.addEventListener("beforeunload", function () {
      P.storage.flush();
    });

    window.addEventListener("blur", function () {
      if (P.isDragging && P.isDragging()) P.cancelDrag();
      if (spacePrev) {
        P.setTool(spacePrev);
        spacePrev = null;
      }
    });
  }

  function init() {
    P.doc.attach(P.$("#art"));
    P.doc.reset(512, 342, P.state.paper);

    P.renderer.init();
    P.ui.init();
    P.bindCanvas(P.$("#art"));
    P.setTool("pencil");
    bindKeyboard();
    P.renderer.fit();

    P.storage.restore().then(function (restored) {
      if (restored) {
        P.renderer.resize();
        P.ui.syncAll();
        P.renderer.fit();
        P.ui.setSaved("복구됨 ✓");
        P.ui.toast("이전 작업을 복구했습니다");
      } else {
        P.ui.setSaved("자동 저장 켜짐");
      }
      P.state.ready = true;
    });

    /* 디버그용 (콘솔에서 확인 가능) */
    P.debug = {
      state: P.state,
      doc: P.doc,
      history: P.history,
      renderer: P.renderer,
    };
  }

  init();
})(window.Pico = window.Pico || {});
