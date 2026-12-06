/* 도구 전환과 포인터 이벤트 디스패치 */
(function (P) {
  "use strict";

  var canvas = null;
  var dragging = false;
  var pointerId = null;

  function releaseCapture() {
    if (canvas && pointerId !== null) {
      try {
        if (canvas.hasPointerCapture(pointerId)) {
          canvas.releasePointerCapture(pointerId);
        }
      } catch (err) {
        /* noop */
      }
    }
    pointerId = null;
  }

  function point(e) {
    return P.renderer.getPoint(e);
  }

  function onDown(e) {
    if (!P.state.ready || !P.tool) return;
    if (e.button !== 0) return;
    e.preventDefault();

    dragging = true;
    pointerId = e.pointerId;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (err) {
      /* noop */
    }

    var pt = point(e);
    P.state.pointer = { x: pt.x, y: pt.y, inside: true };
    if (P.ui) {
      P.ui.setCursorStatus(pt);
      P.ui.updateMagnifier(pt);
    }
    if (P.tool.onDown) P.tool.onDown(pt, e);
  }

  function onMove(e) {
    if (!P.state.ready) return;
    var pt = point(e);
    var inside =
      pt.x >= 0 && pt.y >= 0 && pt.x < P.doc.width && pt.y < P.doc.height;

    P.state.pointer = { x: pt.x, y: pt.y, inside: inside };
    if (P.ui) {
      P.ui.setCursorStatus(pt);
      if (inside || dragging) P.ui.updateMagnifier(pt);
    }

    if (dragging) {
      if (P.tool && P.tool.onMove) P.tool.onMove(pt, e);
    } else if (P.tool && P.tool.onHover) {
      P.tool.onHover(pt, e);
    }
  }

  function onUp(e) {
    if (!dragging) return;
    dragging = false;
    var pt = point(e);
    var tool = P.tool;
    releaseCapture();
    if (tool && tool.onUp) tool.onUp(pt, e);
    if (P.ui) P.ui.syncHistory();
  }

  function onCancelEvent() {
    if (!dragging) return;
    dragging = false;
    releaseCapture();
    if (P.tool && P.tool.onCancel) P.tool.onCancel();
    if (P.ui) P.ui.updateMagnifier(P.state.pointer);
  }

  P.cancelDrag = function () {
    if (!dragging) return;
    dragging = false;
    releaseCapture();
    if (P.tool && P.tool.onCancel) P.tool.onCancel();
  };

  P.setTool = function (id) {
    if (!P.TOOL_MAP[id]) return;
    if (P.state.tool === id && P.tool) return;

    if (dragging) {
      P.cancelDrag();
    } else if (P.tool && P.tool.onCancel) {
      P.tool.onCancel();
    }

    P.state.tool = id;
    P.tool = P.TOOL_IMPL[id] || null;

    if (P.renderer) {
      P.renderer.previewClear();
      P.renderer.applyCursor();
    }
    if (P.ui) P.ui.syncTool();
  };

  P.bindCanvas = function (el) {
    canvas = el;
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onCancelEvent);
    el.addEventListener("contextmenu", function (e) {
      e.preventDefault();
    });
    el.addEventListener("pointerleave", function () {
      P.state.pointer.inside = false;
      if (!dragging && P.tool && P.tool.onLeave) P.tool.onLeave();
      if (P.ui) {
        P.ui.setCursorStatus(null);
        P.ui.updateMagnifier(P.state.pointer);
      }
    });
  };

  P.isDragging = function () {
    return dragging;
  };
})(window.Pico = window.Pico || {});
