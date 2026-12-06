/* 1비트 친화 래스터 유틸 — 패턴 페인터, 브레젠험 선, 사각형, 타원 */
(function (P) {
  "use strict";

  P.makePainter = function (ctx, opts) {
    var ink = opts.ink;
    var paper = opts.paper;
    var pattern = opts.pattern;
    var rows =
      pattern && pattern !== "solid" && P.PATTERN_MAP[pattern]
        ? P.PATTERN_MAP[pattern].rows
        : null;
    var w = P.doc.width;
    var h = P.doc.height;

    return function (x, y) {
      x = x | 0;
      y = y | 0;
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      if (rows) {
        ctx.fillStyle = rows[y & 7].charAt(x & 7) === "#" ? ink : paper;
      } else {
        ctx.fillStyle = ink;
      }
      ctx.fillRect(x, y, 1, 1);
    };
  };

  P.toolPainter = function (ctx) {
    return P.makePainter(ctx, {
      ink: P.state.ink,
      paper: P.state.paper,
      pattern: P.state.pattern,
    });
  };

  P.erasePainter = function (ctx) {
    return P.makePainter(ctx, {
      ink: P.state.paper,
      paper: P.state.paper,
      pattern: "solid",
    });
  };

  P.eachLine = function (x0, y0, x1, y1, fn) {
    x0 = Math.round(x0);
    y0 = Math.round(y0);
    x1 = Math.round(x1);
    y1 = Math.round(y1);
    var dx = Math.abs(x1 - x0);
    var sx = x0 < x1 ? 1 : -1;
    var dy = -Math.abs(y1 - y0);
    var sy = y0 < y1 ? 1 : -1;
    var err = dx + dy;
    var guard = 0;
    while (guard++ < 100000) {
      fn(x0, y0);
      if (x0 === x1 && y0 === y1) break;
      var e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y0 += sy;
      }
    }
  };

  P.stampBrush = function (cx, cy, size, painter) {
    var s = Math.max(1, size | 0);
    var off = Math.floor((s - 1) / 2);
    for (var dy = 0; dy < s; dy++) {
      for (var dx = 0; dx < s; dx++) {
        painter(cx - off + dx, cy - off + dy);
      }
    }
  };

  P.strokeSegment = function (x0, y0, x1, y1, size, painter) {
    P.eachLine(x0, y0, x1, y1, function (x, y) {
      P.stampBrush(x, y, size, painter);
    });
  };

  P.drawLine = function (x0, y0, x1, y1, size, painter) {
    P.strokeSegment(x0, y0, x1, y1, size, painter);
  };

  P.drawRect = function (x0, y0, x1, y1, filled, painter) {
    var left = Math.min(x0, x1);
    var right = Math.max(x0, x1);
    var top = Math.min(y0, y1);
    var bottom = Math.max(y0, y1);
    var x;
    var y;

    if (filled) {
      for (y = top; y <= bottom; y++) {
        for (x = left; x <= right; x++) painter(x, y);
      }
      return;
    }

    for (x = left; x <= right; x++) {
      painter(x, top);
      painter(x, bottom);
    }
    for (y = top + 1; y < bottom; y++) {
      painter(left, y);
      painter(right, y);
    }
  };

  P.drawEllipse = function (x0, y0, x1, y1, filled, painter) {
    var left = Math.min(x0, x1);
    var right = Math.max(x0, x1);
    var top = Math.min(y0, y1);
    var bottom = Math.max(y0, y1);
    var cx = (left + right) / 2;
    var cy = (top + bottom) / 2;
    var rx = (right - left) / 2;
    var ry = (bottom - top) / 2;

    if (rx < 0.5) {
      P.drawLine(cx, top, cx, bottom, 1, painter);
      return;
    }
    if (ry < 0.5) {
      P.drawLine(left, cy, right, cy, 1, painter);
      return;
    }

    var x;
    var y;

    if (filled) {
      for (y = top; y <= bottom; y++) {
        var ky = 1 - ((y - cy) * (y - cy)) / (ry * ry);
        if (ky < 0) continue;
        var span = Math.floor(rx * Math.sqrt(ky) + 0.0001);
        var xc = Math.round(cx);
        for (x = xc - span; x <= xc + span; x++) painter(x, y);
      }
      return;
    }

    var maxY = Math.ceil(ry);
    for (y = -maxY; y <= maxY; y++) {
      var k = 1 - (y * y) / (ry * ry);
      if (k < 0) continue;
      var xo = Math.round(rx * Math.sqrt(k));
      painter(Math.round(cx) + xo, Math.round(cy) + y);
      painter(Math.round(cx) - xo, Math.round(cy) + y);
    }

    var maxX = Math.ceil(rx);
    for (x = -maxX; x <= maxX; x++) {
      var ky2 = 1 - (x * x) / (rx * rx);
      if (ky2 < 0) continue;
      var yo = Math.round(ry * Math.sqrt(ky2));
      painter(Math.round(cx) + x, Math.round(cy) + yo);
      painter(Math.round(cx) + x, Math.round(cy) - yo);
    }
  };

  /* Shift 제약: 선은 0/45/90도, 도형은 정사각형 */
  P.constrainPoint = function (x0, y0, x1, y1) {
    var dx = x1 - x0;
    var dy = y1 - y0;
    var adx = Math.abs(dx);
    var ady = Math.abs(dy);
    if (adx > ady * 2) return { x: x1, y: y0 };
    if (ady > adx * 2) return { x: x0, y: y1 };
    var d = Math.min(adx, ady);
    return {
      x: x0 + (dx < 0 ? -d : d),
      y: y0 + (dy < 0 ? -d : d),
    };
  };

  P.constrainBox = function (x0, y0, x1, y1) {
    var dx = x1 - x0;
    var dy = y1 - y0;
    var d = Math.max(Math.abs(dx), Math.abs(dy));
    return {
      x: x0 + (dx < 0 ? -d : d),
      y: y0 + (dy < 0 ? -d : d),
    };
  };
})(window.Pico = window.Pico || {});
