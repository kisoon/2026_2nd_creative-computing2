/* 텍스트 도구 — 캔버스 위 인라인 입력 */
(function (P) {
  "use strict";

  var input = null;

  function commit(node, pt) {
    if (!node || node.dataset.done === "1") return;
    node.dataset.done = "1";
    var value = node.value;
    if (input === node) input = null;
    if (node.parentNode) node.parentNode.removeChild(node);
    if (!value) return;

    P.history.snapshot();
    P.textRaster.draw(value, pt.x, pt.y, P.state.textSize, P.state.ink);
    P.storage.schedule();
  }

  function open(pt) {
    if (input) {
      var old = input;
      var oldPt = {
        x: parseFloat(old.dataset.x) || 0,
        y: parseFloat(old.dataset.y) || 0,
      };
      commit(old, oldPt);
    }

    var zoom = P.state.zoom;
    var node = document.createElement("input");
    node.type = "text";
    node.className = "text-input";
    node.style.left = pt.x * zoom + "px";
    node.style.top = pt.y * zoom + "px";
    node.style.fontSize = Math.max(10, P.state.textSize * zoom) + "px";
    node.style.color = P.state.ink;
    node.placeholder = "텍스트";
    node.dataset.x = String(pt.x);
    node.dataset.y = String(pt.y);
    node.setAttribute("aria-label", "캔버스에 넣을 텍스트");

    node.addEventListener("keydown", function (e) {
      e.stopPropagation();
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === "Enter") {
        e.preventDefault();
        commit(node, pt);
      } else if (e.key === "Escape") {
        e.preventDefault();
        node.dataset.done = "1";
        if (input === node) input = null;
        if (node.parentNode) node.parentNode.removeChild(node);
      }
    });

    node.addEventListener("blur", function () {
      commit(node, pt);
    });

    P.renderer.paper.appendChild(node);
    input = node;
    node.focus();
  }

  P.registerTool("text", {
    onDown: function (pt) {
      open(pt);
    },

    onCancel: function () {
      if (input) {
        var node = input;
        var pt = {
          x: parseFloat(node.dataset.x) || 0,
          y: parseFloat(node.dataset.y) || 0,
        };
        commit(node, pt);
      }
    },
  });
})(window.Pico = window.Pico || {});
