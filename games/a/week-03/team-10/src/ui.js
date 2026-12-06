/* UI — 도구 팔레트, 색상, 패턴/도장 바, 상태 바, 다이얼로그 */
(function (P) {
  "use strict";

  var toastTimer = null;

  function makeButton(className, title, onClick, onContext) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = className;
    btn.title = title;
    btn.setAttribute("aria-label", title);
    btn.addEventListener("click", onClick);
    if (onContext) {
      btn.addEventListener("contextmenu", function (e) {
        e.preventDefault();
        onContext(e);
      });
    }
    return btn;
  }

  P.ui = {
    els: {},

    init: function () {
      var self = this;

      this.els.toolrail = P.$("#toolrail");
      this.els.colors = P.$("#colors");
      this.els.patterns = P.$("#patterns");
      this.els.stamps = P.$("#stamps");
      this.els.zoomPreview = P.$("#zoom-preview");
      this.els.inkSwatch = P.$("#ink-swatch");
      this.els.paperSwatch = P.$("#paper-swatch");
      this.els.inkHex = P.$("#ink-hex");
      this.els.paperHex = P.$("#paper-hex");
      this.els.coord = P.$("#status-coord");
      this.els.statusZoom = P.$("#status-zoom");
      this.els.zoomLabel = P.$("#zoom-label");
      this.els.statusTool = P.$("#status-tool");
      this.els.statusSize = P.$("#status-size");
      this.els.statusHint = P.$("#status-hint");
      this.els.saveStatus = P.$("#save-status");
      this.els.docName = P.$("#doc-name");
      this.els.toast = P.$("#toast");
      this.els.newDialog = P.$("#new-dialog");
      this.els.confirmDialog = P.$("#confirm-dialog");
      this.els.confirmTitle = P.$("#confirm-title");
      this.els.confirmMessage = P.$("#confirm-message");

      this.buildTools();
      this.buildColors();
      this.buildPatterns();
      this.buildStamps();
      this.bindOptions();
      this.bindActions();
      this.bindInkPaper();
      this.bindDialogs();
      this.syncAll();
      this.updateMagnifier({ x: 0, y: 0, inside: false });

      window.addEventListener("resize", function () {
        self.updateMagnifier(P.state.pointer);
      });
    },

    /* ── 도구 ─────────────────────────────────────────────── */

    buildTools: function () {
      var self = this;
      this.els.toolrail.innerHTML = "";
      P.TOOLS.forEach(function (tool) {
        var btn = makeButton(
          "tool-btn",
          tool.name + " (" + tool.key + ")",
          function () {
            P.setTool(tool.id);
          }
        );
        btn.dataset.tool = tool.id;
        btn.setAttribute("aria-pressed", "false");

        if (tool.id === "stamp") {
          btn.innerHTML =
            P.ICONS.stamp +
            '<span class="tool-key">' +
            tool.key +
            "</span>";
        } else {
          btn.innerHTML =
            '<svg viewBox="0 0 20 20" aria-hidden="true">' +
            P.ICONS[tool.id] +
            "</svg>" +
            '<span class="tool-key">' +
            tool.key +
            "</span>";
        }

        btn.addEventListener("contextmenu", function (e) {
          e.preventDefault();
        });
        self.els.toolrail.appendChild(btn);
      });
    },

    syncTool: function () {
      var self = this;
      P.$$(".tool-btn", this.els.toolrail).forEach(function (btn) {
        var on = btn.dataset.tool === P.state.tool;
        btn.setAttribute("aria-pressed", on ? "true" : "false");
      });

      this.els.statusTool.textContent = P.toolName(P.state.tool);

      var hints = {
        select: "드래그로 선택 · 내부 드래그로 이동 · Del 삭제",
        lasso: "자유롭게 그려 선택 · 내부 드래그로 이동",
        hand: "드래그로 화면 이동 · Space 홀드",
        pencil: "1px 연필 · Alt: 색 추출",
        brush: "브러시 크기는 [ ] 키로 변경",
        eraser: "종이색으로 지우기",
        bucket: "같은 색 영역 채우기 · Alt: 색 추출",
        eyedropper: "클릭한 색을 잉크색으로",
        line: "Shift: 45° · Alt: 중심 기준",
        rect: "Shift: 정사각형 · Alt: 중심 기준",
        ellipse: "Shift: 정원 · Alt: 중심 기준",
        text: "클릭 후 입력 · Enter 확정 · Esc 취소",
        stamp: "클릭/드래그로 찍기 · Shift: 반전",
        zoom: "클릭 확대 · Alt+클릭 축소",
      };
      this.els.statusHint.textContent = hints[P.state.tool] || "";
      if (P.renderer) P.renderer.applyCursor();
      this.updateMagnifier(P.state.pointer);
    },

    /* ── 색상 ─────────────────────────────────────────────── */

    buildColors: function () {
      var self = this;
      this.els.colors.innerHTML = "";
      P.COLORS.forEach(function (color) {
        var btn = makeButton(
          "swatch",
          color.name + " " + color.hex,
          function () {
            P.state.ink = color.hex;
            self.syncColors();
            P.storage.schedule();
          },
          function () {
            P.state.paper = color.hex;
            self.syncColors();
            P.storage.schedule();
            self.toast("종이색: " + color.name);
          }
        );
        btn.style.background = color.hex;
        btn.dataset.hex = color.hex.toLowerCase();
        btn.setAttribute("aria-pressed", "false");
        self.els.colors.appendChild(btn);
      });
    },

    syncColors: function () {
      var self = this;
      var ink = P.state.ink.toLowerCase();
      P.$$(".swatch", this.els.colors).forEach(function (btn) {
        btn.setAttribute(
          "aria-pressed",
          btn.dataset.hex === ink ? "true" : "false"
        );
      });

      this.els.inkSwatch.style.background = P.state.ink;
      this.els.paperSwatch.style.background = P.state.paper;
      this.els.inkHex.textContent = P.state.ink.toUpperCase();
      this.els.paperHex.textContent = P.state.paper.toUpperCase();

      this.buildPatterns();
      this.buildStamps();
      this.syncOptions();
      this.updateMagnifier(P.state.pointer);
    },

    /* ── 패턴 ─────────────────────────────────────────────── */

    buildPatterns: function () {
      var self = this;
      this.els.patterns.innerHTML = "";
      P.PATTERN_LIST.forEach(function (pattern) {
        var btn = makeButton(
          "pattern-btn",
          pattern.name,
          function () {
            P.state.pattern = pattern.id;
            self.syncPatterns();
            P.storage.schedule();
          }
        );
        btn.dataset.pattern = pattern.id;
        var canvas = P.patternCanvas(
          pattern.id,
          P.state.ink,
          P.state.paper,
          4
        );
        btn.appendChild(canvas);
        self.els.patterns.appendChild(btn);
      });
      this.syncPatterns();
    },

    syncPatterns: function () {
      P.$$(".pattern-btn", this.els.patterns).forEach(function (btn) {
        btn.setAttribute(
          "aria-pressed",
          btn.dataset.pattern === P.state.pattern ? "true" : "false"
        );
      });
    },

    /* ── 도장 ─────────────────────────────────────────────── */

    buildStamps: function () {
      var self = this;
      this.els.stamps.innerHTML = "";
      P.STAMP_LIST.forEach(function (stamp) {
        var btn = makeButton(
          "stamp-btn" + (P.stampSize(stamp.id).w > 8 ? " stamp-btn--wide" : ""),
          stamp.name,
          function () {
            P.state.stamp.id = stamp.id;
            self.syncStamps();
            self.toast(stamp.name + " 도장");
          }
        );
        btn.dataset.stamp = stamp.id;
        var canvas = P.stampThumbnail(stamp.id, P.state.ink, 32);
        btn.appendChild(canvas);
        self.els.stamps.appendChild(btn);
      });
      this.syncStamps();
    },

    syncStamps: function () {
      P.$$(".stamp-btn", this.els.stamps).forEach(function (btn) {
        btn.setAttribute(
          "aria-pressed",
          btn.dataset.stamp === P.state.stamp.id ? "true" : "false"
        );
      });
    },

    /* ── 옵션 바 ──────────────────────────────────────────── */

    bindOptions: function () {
      var self = this;

      P.$$("[data-size]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          P.state.brushSize = parseInt(btn.dataset.size, 10) || 1;
          self.syncOptions();
          P.storage.schedule();
        });
      });

      P.$$("[data-text-size]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          P.state.textSize = parseInt(btn.dataset.textSize, 10) || 12;
          self.syncOptions();
        });
      });

      P.$$("[data-stamp-scale]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          P.state.stamp.scale = parseInt(btn.dataset.stampScale, 10) || 1;
          self.syncOptions();
          self.updateMagnifier(P.state.pointer);
        });
      });

      var fill = P.$("#fill-toggle");
      fill.addEventListener("click", function () {
        P.state.shapeFill = !P.state.shapeFill;
        self.syncOptions();
      });

      var grid = P.$("#grid-toggle");
      grid.addEventListener("click", function () {
        P.state.showGrid = !P.state.showGrid;
        if (P.renderer) P.renderer.updateGrid();
        self.syncOptions();
      });

      var ghost = P.$("#ghost-toggle");
      ghost.addEventListener("click", function () {
        P.state.showPreview = !P.state.showPreview;
        if (!P.state.showPreview && P.renderer) P.renderer.previewClear();
        self.syncOptions();
      });

      P.$$("[data-zoom]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var kind = btn.dataset.zoom;
          if (kind === "in") P.renderer.zoomBy(2);
          else if (kind === "out") P.renderer.zoomBy(0.5);
          else P.renderer.fit();
        });
      });
    },

    syncOptions: function () {
      var self = this;
      P.$$("[data-size]").forEach(function (btn) {
        btn.setAttribute(
          "aria-pressed",
          parseInt(btn.dataset.size, 10) === P.state.brushSize ? "true" : "false"
        );
      });
      P.$$("[data-text-size]").forEach(function (btn) {
        btn.setAttribute(
          "aria-pressed",
          parseInt(btn.dataset.textSize, 10) === P.state.textSize
            ? "true"
            : "false"
        );
      });
      P.$$("[data-stamp-scale]").forEach(function (btn) {
        btn.setAttribute(
          "aria-pressed",
          parseInt(btn.dataset.stampScale, 10) === P.state.stamp.scale
            ? "true"
            : "false"
        );
      });
      P.$("#fill-toggle").setAttribute(
        "aria-pressed",
        P.state.shapeFill ? "true" : "false"
      );
      P.$("#grid-toggle").setAttribute(
        "aria-pressed",
        P.state.showGrid ? "true" : "false"
      );
      P.$("#ghost-toggle").setAttribute(
        "aria-pressed",
        P.state.showPreview ? "true" : "false"
      );

      this.els.docName.textContent = P.state.doc.name;
      this.els.statusSize.textContent =
        P.state.doc.width + " × " + P.state.doc.height;
      this.syncZoom();
    },

    syncZoom: function () {
      var pct = Math.round(P.state.zoom * 100) + "%";
      this.els.zoomLabel.textContent = pct;
      this.els.statusZoom.textContent = pct;
    },

    syncHistory: function () {
      var undo = P.$('[data-action="undo"]');
      var redo = P.$('[data-action="redo"]');
      if (undo) undo.disabled = !(P.history && P.history.canUndo());
      if (redo) redo.disabled = !(P.history && P.history.canRedo());
    },

    syncAll: function () {
      this.syncTool();
      this.syncColors();
      this.syncOptions();
      this.syncHistory();
    },

    /* ── 상태/토스트 ──────────────────────────────────────── */

    setCursorStatus: function (pt) {
      var inside =
        pt &&
        pt.x >= 0 &&
        pt.y >= 0 &&
        pt.x < P.doc.width &&
        pt.y < P.doc.height;
      this.els.coord.textContent = inside
        ? "x: " + pt.x + "   y: " + pt.y
        : "x: –   y: –";
    },

    setSaved: function (text) {
      this.els.saveStatus.textContent = text;
    },

    toast: function (message) {
      var el = this.els.toast;
      el.textContent = message;
      el.classList.add("is-on");
      clearTimeout(toastTimer);
      toastTimer = setTimeout(function () {
        el.classList.remove("is-on");
      }, 1800);
    },

    /* ── 돋보기 ───────────────────────────────────────────── */

    updateMagnifier: function (pt) {
      var canvas = this.els.zoomPreview;
      if (!canvas) return;
      var ctx = canvas.getContext("2d");
      var w = canvas.width;
      var h = canvas.height;

      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = P.state.paper;
      ctx.fillRect(0, 0, w, h);

      var inside =
        pt &&
        pt.inside !== false &&
        pt.x >= 0 &&
        pt.y >= 0 &&
        pt.x < P.doc.width &&
        pt.y < P.doc.height;
      if (!inside) {
        ctx.fillStyle = "rgba(26,26,26,0.08)";
        for (var gy = 0; gy < 8; gy++) {
          for (var gx = 0; gx < 8; gx++) {
            if ((gx + gy) % 2 === 0) ctx.fillRect(gx * 8, gy * 8, 8, 8);
          }
        }
        return;
      }

      var srcX = P.clamp(pt.x - 4, 0, Math.max(0, P.doc.width - 8));
      var srcY = P.clamp(pt.y - 4, 0, Math.max(0, P.doc.height - 8));
      ctx.drawImage(P.doc.canvas, srcX, srcY, 8, 8, 0, 0, 64, 64);

      var cx = (pt.x - srcX) * 8;
      var cy = (pt.y - srcY) * 8;
      ctx.strokeStyle = "#C0503C";
      ctx.lineWidth = 1;
      ctx.strokeRect(cx + 0.5, cy + 0.5, 8, 8);
    },

    /* ── 액션 / 다이얼로그 ─────────────────────────────────── */

    bindActions: function () {
      var self = this;
      P.$$("[data-action]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var action = btn.dataset.action;
          if (action === "new") self.openNewDialog();
          else if (action === "export") P.app.exportPng();
          else if (action === "clear") P.app.clearCanvas();
          else if (action === "undo") P.app.undo();
          else if (action === "redo") P.app.redo();
        });
      });
    },

    bindInkPaper: function () {
      var self = this;
      P.$("#swap-colors").addEventListener("click", function () {
        var ink = P.state.ink;
        P.state.ink = P.state.paper;
        P.state.paper = ink;
        self.syncColors();
        P.storage.schedule();
      });
      P.$("#reset-colors").addEventListener("click", function () {
        P.state.ink = "#1A1A1A";
        P.state.paper = "#FFFDF5";
        self.syncColors();
        P.storage.schedule();
      });
    },

    bindDialogs: function () {
      var self = this;

      P.$$("[data-preset]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var parts = btn.dataset.preset.split(",");
          P.$("#new-width").value = parts[0];
          P.$("#new-height").value = parts[1];
        });
      });

      function createNew() {
        var w = P.clamp(
          parseInt(P.$("#new-width").value, 10) || 512,
          16,
          1024
        );
        var h = P.clamp(
          parseInt(P.$("#new-height").value, 10) || 342,
          16,
          1024
        );
        self.els.newDialog.close();
        P.app.newDocument(w, h);
      }

      P.$("#new-create").addEventListener("click", createNew);
      P.$("#new-dialog form").addEventListener("submit", function (e) {
        e.preventDefault();
        createNew();
      });

      P.$$("#new-dialog [data-close]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          self.els.newDialog.close();
        });
      });
    },

    openNewDialog: function () {
      P.$("#new-width").value = P.state.doc.width;
      P.$("#new-height").value = P.state.doc.height;
      this.els.newDialog.showModal();
    },

    confirm: function (options) {
      var self = this;
      var dialog = this.els.confirmDialog;
      this.els.confirmTitle.textContent = options.title || "확인";
      this.els.confirmMessage.textContent = options.message || "";
      P.$("#confirm-ok").textContent = options.ok || "확인";

      return new Promise(function (resolve) {
        var form = dialog.querySelector("form");

        function finish(result) {
          dialog.close();
          dialog.removeEventListener("cancel", onCancel);
          form.removeEventListener("submit", onSubmit);
          resolve(result);
        }
        function onCancel(e) {
          e.preventDefault();
          finish(false);
        }
        function onSubmit(e) {
          e.preventDefault();
          finish(true);
        }
        P.$("#confirm-ok").onclick = function () {
          finish(true);
        };
        P.$("#confirm-cancel").onclick = function () {
          finish(false);
        };
        dialog.addEventListener("cancel", onCancel);
        form.addEventListener("submit", onSubmit);
        dialog.showModal();
      });
    },
  };
})(window.Pico = window.Pico || {});
