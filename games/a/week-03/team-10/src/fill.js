/* 스캔라인 방식 페인트통 채우기 (4방향 BFS, 허용 오차 0) */
(function (P) {
  "use strict";

  P.floodFill = function (sx, sy, ink, paper, pattern) {
    var doc = P.doc;
    if (!doc.isInside(sx, sy)) return false;

    var w = doc.width;
    var h = doc.height;
    var img = doc.getImageData();
    var data = img.data;
    var seed = (sy | 0) * w + (sx | 0);
    var sp = seed * 4;
    var tr = data[sp];
    var tg = data[sp + 1];
    var tb = data[sp + 2];
    var ta = data[sp + 3];

    var inkRgb = P.hexToRgb(ink);
    var paperRgb = P.hexToRgb(paper);
    var rows =
      pattern && pattern !== "solid" && P.PATTERN_MAP[pattern]
        ? P.PATTERN_MAP[pattern].rows
        : null;

    var visited = new Uint8Array(w * h);
    var queue = new Int32Array(w * h);
    var head = 0;
    var tail = 0;
    var changed = false;

    visited[seed] = 1;
    queue[tail++] = seed;

    function enqueue(nx, ny) {
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) return;
      var ni = ny * w + nx;
      if (visited[ni]) return;
      visited[ni] = 1;
      var p = ni * 4;
      if (
        data[p] === tr &&
        data[p + 1] === tg &&
        data[p + 2] === tb &&
        data[p + 3] === ta
      ) {
        queue[tail++] = ni;
      }
    }

    while (head < tail) {
      var idx = queue[head++];
      var x = idx % w;
      var y = (idx / w) | 0;
      var p = idx * 4;

      var useInk = rows ? rows[y & 7].charAt(x & 7) === "#" : true;
      var c = useInk ? inkRgb : paperRgb;

      if (data[p] !== c.r || data[p + 1] !== c.g || data[p + 2] !== c.b) {
        data[p] = c.r;
        data[p + 1] = c.g;
        data[p + 2] = c.b;
        data[p + 3] = 255;
        changed = true;
      }

      enqueue(x - 1, y);
      enqueue(x + 1, y);
      enqueue(x, y - 1);
      enqueue(x, y + 1);
    }

    if (changed) doc.putImageData(img, 0, 0);
    return changed;
  };
})(window.Pico = window.Pico || {});
