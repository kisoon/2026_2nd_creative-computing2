/* 화면 렌더링 — 줌/팬, 선택 점선, 픽셀 격자, 미리보기 캔버스 */
(function (P) {
  "use strict";

  var SVG_NS = "http://www.w3.org/2000/svg";

  P.renderer = {
    viewport: null,
    stage: null,
    paper: null,
    canvas: null,
    preview: null,
    pctx: null,
    svg: null,
    grid: null,
    antsPath: null,

    init: function () {
      this.viewport = P.$("#viewport");
      this.stage = P.$("#stage");
      this.paper = P.$("#paper");
      this.canvas = P.$("#art");
      this.preview = P.$("#preview");
      this.svg = P.$("#marquee");
      this.grid = P.$("#grid");
      this.pctx = this.preview.getContext("2d");
      this.resize();
      this.startAnts();

      var self = this;
      this.viewport.addEventListener(
        "wheel",
        function (e) {
          if (!e.ctrlKey && !e.metaKey) return;
          e.preventDefault();
          var factor = e.deltaY < 0 ? 2 : 0.5;
          self.setZoom(P.state.zoom * factor, e.clientX, e.clientY);
        },
        { passive: false }
      );
    },

    /* 문서 크기가 바뀌었을 때 */
    resize: function () {
      this.preview.width = P.doc.width;
      this.preview.height = P.doc.height;
      this.pctx = this.preview.getContext("2d");
      this.pctx.imageSmoothingEnabled = false;
      this.previewClear();
      this.updateScale();
      this.applyCursor();
    },

    updateScale: function () {
      var z = P.state.zoom;
      var w = P.doc.width;
      var h = P.doc.height;
      this.paper.style.width = w * z + "px";
      this.paper.style.height = h * z + "px";
      this.paper.style.setProperty("--z", z + "px");
      this.grid.style.setProperty("--z", z + "px");
      this.svg.setAttribute("viewBox", "0 0 " + w * z + " " + h * z);
      this.svg.setAttribute("width", "100%");
      this.svg.setAttribute("height", "100%");
      this.updateGrid();
      this.drawSelection();
    },

    updateGrid: function () {
      var on = P.state.showGrid && P.state.zoom >= 8;
      this.grid.classList.toggle("is-on", on);
    },

    applyCursor: function () {
      this.paper.dataset.tool = P.state.tool;
    },

    /* 화면 좌표 → 문서 픽셀 */
    getPoint: function (e) {
      var rect = this.canvas.getBoundingClientRect();
      return {
        x: Math.floor((e.clientX - rect.left) / P.state.zoom),
        y: Math.floor((e.clientY - rect.top) / P.state.zoom),
      };
    },

    setZoom: function (z, clientX, clientY) {
      var next = P.clamp(Math.round(z), 1, 16);
      var old = P.state.zoom;
      if (next === old) return;

      var hasAnchor = typeof clientX === "number" && typeof clientY === "number";
      var px = 0;
      var py = 0;
      var rect = this.paper.getBoundingClientRect();

      if (hasAnchor) {
        px = (clientX - rect.left) / old;
        py = (clientY - rect.top) / old;
      }

      P.state.zoom = next;
      this.updateScale();

      if (hasAnchor) {
        var nr = this.paper.getBoundingClientRect();
        this.viewport.scrollLeft += nr.left + px * next - clientX;
        this.viewport.scrollTop += nr.top + py * next - clientY;
      }
      this.updateGrid();
      this.drawSelection();
      if (P.ui) {
        P.ui.syncZoom();
        P.ui.updateMagnifier(P.state.pointer);
      }
    },

    zoomBy: function (factor) {
      var vr = this.viewport.getBoundingClientRect();
      this.setZoom(
        P.state.zoom * factor,
        vr.left + this.viewport.clientWidth / 2,
        vr.top + this.viewport.clientHeight / 2
      );
    },

    fit: function () {
      var vw = this.viewport.clientWidth - 64;
      var vh = this.viewport.clientHeight - 64;
      var z = Math.floor(
        Math.min(vw / P.doc.width, vh / P.doc.height)
      );
      z = P.clamp(z || 1, 1, 16);
      this.setZoom(z);
      var self = this;
      requestAnimationFrame(function () {
        self.viewport.scrollLeft =
          (P.doc.width * P.state.zoom - self.viewport.clientWidth) / 2;
        self.viewport.scrollTop =
          (P.doc.height * P.state.zoom - self.viewport.clientHeight) / 2;
        if (P.ui) P.ui.syncZoom();
      });
    },

    previewCtx: function () {
      return this.pctx;
    },

    previewClear: function () {
      if (!this.pctx) return;
      this.pctx.clearRect(0, 0, this.preview.width, this.preview.height);
    },

    /* 선택 점선 (SVG, 화면 픽셀 좌표) */
    drawSelection: function (selOverride, dx, dy) {
      if (!this.svg) return;
      var sel = selOverride === undefined ? P.state.selection : selOverride;
      while (this.svg.firstChild) this.svg.removeChild(this.svg.firstChild);
      this.antsPath = null;
      if (!sel) return;

      var d = this.selectionPath(sel, dx || 0, dy || 0);
      if (!d) return;

      var halo = document.createElementNS(SVG_NS, "path");
      halo.setAttribute("d", d);
      halo.setAttribute("class", "halo");
      this.svg.appendChild(halo);

      var ants = document.createElementNS(SVG_NS, "path");
      ants.setAttribute("d", d);
      ants.setAttribute("class", "ants");
      this.svg.appendChild(ants);
      this.antsPath = ants;
    },

    selectionPath: function (sel, dx, dy) {
      var z = P.state.zoom;
      var d;

      if (sel.type === "rect") {
        var x = (sel.x + dx) * z + 0.5;
        var y = (sel.y + dy) * z + 0.5;
        var w = sel.w * z;
        var h = sel.h * z;
        d =
          "M" + x + " " + y + " H" + (x + w) + " V" + (y + h) + " H" + x + " Z";
        return d;
      }

      if (sel.type === "lasso" && sel.points && sel.points.length) {
        var parts = [];
        for (var i = 0; i < sel.points.length; i++) {
          var p = sel.points[i];
          parts.push(
            ((p.x + dx) * z + 0.5).toFixed(1) +
              " " +
              ((p.y + dy) * z + 0.5).toFixed(1)
          );
        }
        d = "M" + parts.join(" L");
        if (!sel.draft) d += " Z";
        return d;
      }
      return null;
    },

    startAnts: function () {
      var self = this;
      var offset = 0;
      var reduced = P.prefersReducedMotion();
      function tick() {
        if (!reduced) {
          offset = (offset + 0.35) % 8;
          if (self.antsPath) {
            self.antsPath.style.strokeDashoffset = String(-offset);
          }
        }
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    },
  };
})(window.Pico = window.Pico || {});
