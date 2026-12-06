/* picopaint — 스캔라인 flood fill (단색 / 패턴 공용) */
window.PP = window.PP || {};

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} sx, sy  시작 좌표
 * @param {{color:string, bits?:string[]}} opts
 *        bits 가 없으면 단색, 있으면 패턴(1 비트만 칠함)
 * @returns {boolean} 실제로 칠했는지
 */
PP.floodFill = function (ctx, sx, sy, opts) {
  var w = ctx.canvas.width;
  var h = ctx.canvas.height;
  sx = Math.floor(sx);
  sy = Math.floor(sy);
  if (sx < 0 || sy < 0 || sx >= w || sy >= h) return false;

  var img;
  try {
    img = ctx.getImageData(0, 0, w, h);
  } catch (e) {
    return false;
  }
  var d = img.data;
  var i0 = (sy * w + sx) * 4;
  var tr = d[i0], tg = d[i0 + 1], tb = d[i0 + 2], ta = d[i0 + 3];

  var rgb = PP.hexToRgb(opts.color || '#000000');
  var fr = rgb[0], fg = rgb[1], fb = rgb[2];
  var bits = opts.bits || null;

  // 이미 같은 단색으로 칠해져 있으면 아무 것도 하지 않는다.
  if (!bits && tr === fr && tg === fg && tb === fb && ta === 255) return false;

  var visited = new Uint8Array(w * h);
  var stack = [sx, sy];

  function match(p) {
    var o = p * 4;
    return d[o] === tr && d[o + 1] === tg && d[o + 2] === tb && d[o + 3] === ta;
  }

  while (stack.length) {
    var y = stack.pop();
    var x = stack.pop();

    // 왼쪽으로 확장해 스팬의 시작점을 찾는다.
    var x1 = x;
    while (x1 >= 0 && !visited[y * w + x1] && match(y * w + x1)) x1--;
    x1++;

    var up = false, down = false;
    while (x1 < w && !visited[y * w + x1] && match(y * w + x1)) {
      var p = y * w + x1;
      visited[p] = 1;

      var ink = bits ? bits[y & 7][x1 & 7] === '1' : true;
      if (ink) {
        var o = p * 4;
        d[o] = fr;
        d[o + 1] = fg;
        d[o + 2] = fb;
        d[o + 3] = 255;
      }

      if (y > 0) {
        var q = p - w;
        if (!visited[q] && match(q)) {
          if (!up) { stack.push(x1, y - 1); up = true; }
        } else {
          up = false;
        }
      }
      if (y < h - 1) {
        var r = p + w;
        if (!visited[r] && match(r)) {
          if (!down) { stack.push(x1, y + 1); down = true; }
        } else {
          down = false;
        }
      }
      x1++;
    }
  }

  ctx.putImageData(img, 0, 0);
  return true;
};
