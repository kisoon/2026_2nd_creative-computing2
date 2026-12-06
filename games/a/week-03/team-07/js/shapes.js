/* PicoPaint — 1px 래스터 도형 (안티앨리어싱 없음) */
(function (PP) {
  'use strict';

  function px(ctx, x, y) {
    ctx.fillRect(x | 0, y | 0, 1, 1);
  }

  /* Bresenham 1px 선 */
  function line(ctx, x0, y0, x1, y1) {
    x0 |= 0; y0 |= 0; x1 |= 0; y1 |= 0;
    const dx = Math.abs(x1 - x0);
    const sx = x0 < x1 ? 1 : -1;
    const dy = -Math.abs(y1 - y0);
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;

    for (;;) {
      px(ctx, x0, y0);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }

  /* 1px 테두리 사각형 */
  function strokeRect(ctx, box) {
    const { x0, y0, x1, y1 } = box;
    for (let x = x0; x <= x1; x++) {
      px(ctx, x, y0);
      px(ctx, x, y1);
    }
    for (let y = y0; y <= y1; y++) {
      px(ctx, x0, y);
      px(ctx, x1, y);
    }
  }

  function fillRect(ctx, box, style) {
    ctx.fillStyle = style;
    ctx.fillRect(box.x0, box.y0, box.x1 - box.x0 + 1, box.y1 - box.y0 + 1);
  }

  /* Zingl의 사각형 경계 타원 래스터라이저 */
  function ellipse(ctx, box) {
    let x0 = box.x0, y0 = box.y0, x1 = box.x1, y1 = box.y1;

    let a = x1 - x0;
    let b = y1 - y0;
    if (a === 0 || b === 0) { line(ctx, x0, y0, x1, y1); return; }

    let b1 = b & 1;
    let dx = 4 * (1 - a) * b * b;
    let dy = 4 * (b1 + 1) * a * a;
    let err = dx + dy + b1 * a * a;

    y0 += (b + 1) >> 1;
    y1 = y0 - b1;
    a *= 8 * a;
    b1 = 8 * b * b;

    do {
      px(ctx, x1, y0);
      px(ctx, x0, y0);
      px(ctx, x0, y1);
      px(ctx, x1, y1);
      const e2 = 2 * err;
      if (e2 <= dy) { y0++; y1--; err += dy += a; }
      if (e2 >= dx || 2 * err > dy) { x0++; x1--; err += dx += b1; }
    } while (x0 <= x1);

    while (y0 - y1 <= b) {
      px(ctx, x0 - 1, y0);
      px(ctx, x1 + 1, y0++);
      px(ctx, x0 - 1, y1);
      px(ctx, x1 + 1, y1--);
    }
  }

  /* 스캔라인 채운 타원 */
  function fillEllipse(ctx, box, style) {
    const { x0, y0, x1, y1 } = box;
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const rx = (x1 - x0) / 2;
    const ry = (y1 - y0) / 2;

    ctx.fillStyle = style;
    if (rx === 0 || ry === 0) {
      ctx.fillRect(x0, y0, x1 - x0 + 1, y1 - y0 + 1);
      return;
    }
    for (let y = y0; y <= y1; y++) {
      const t = (y - cy) / ry;
      const s = Math.sqrt(Math.max(0, 1 - t * t));
      const left = Math.round(cx - rx * s);
      const right = Math.round(cx + rx * s);
      ctx.fillRect(left, y, right - left + 1, 1);
    }
  }

  /* 중점 원 알고리즘의 8방 대칭점 */
  function circlePoints(cx, cy, r, cb) {
    let x = r;
    let y = 0;
    let err = 0;
    while (x >= y) {
      cb(cx + x, cy + y);
      cb(cx + y, cy + x);
      cb(cx - y, cy + x);
      cb(cx - x, cy + y);
      cb(cx - x, cy - y);
      cb(cx - y, cy - x);
      cb(cx + y, cy - x);
      cb(cx + x, cy - y);
      y++;
      if (err <= 0) err += 2 * y + 1;
      if (err > 0) { x--; err += 2 * (y - x) + 1; }
    }
  }

  function cornerRadius(box) {
    return Math.min(8, Math.floor(Math.min(box.x1 - box.x0, box.y1 - box.y0) / 2));
  }

  /* 둥근 사각형 테두리 */
  function roundRect(ctx, box) {
    const { x0, y0, x1, y1 } = box;
    const r = cornerRadius(box);
    if (r < 1) { strokeRect(ctx, box); return; }

    for (let x = x0 + r; x <= x1 - r; x++) {
      px(ctx, x, y0);
      px(ctx, x, y1);
    }
    for (let y = y0 + r; y <= y1 - r; y++) {
      px(ctx, x0, y);
      px(ctx, x1, y);
    }

    const corners = [
      [x0 + r, y0 + r, (x, y) => x <= x0 + r && y <= y0 + r],
      [x1 - r, y0 + r, (x, y) => x >= x1 - r && y <= y0 + r],
      [x0 + r, y1 - r, (x, y) => x <= x0 + r && y >= y1 - r],
      [x1 - r, y1 - r, (x, y) => x >= x1 - r && y >= y1 - r],
    ];

    for (const [cx, cy, inside] of corners) {
      circlePoints(cx, cy, r, (x, y) => {
        if (inside(x, y)) px(ctx, x, y);
      });
    }
  }

  /* 스캔라인 채운 둥근 사각형 */
  function fillRoundRect(ctx, box, style) {
    const { x0, y0, x1, y1 } = box;
    const r = cornerRadius(box);
    ctx.fillStyle = style;
    if (r < 1) {
      ctx.fillRect(x0, y0, x1 - x0 + 1, y1 - y0 + 1);
      return;
    }

    for (let y = y0; y <= y1; y++) {
      let inset = 0;
      let over = 0;
      if (y < y0 + r) over = (y0 + r) - y;
      else if (y > y1 - r) over = y - (y1 - r);
      if (over > 0) {
        inset = Math.round(r - Math.sqrt(r * r - over * over));
      }
      ctx.fillRect(x0 + inset, y, (x1 - x0 + 1) - inset * 2, 1);
    }
  }

  function draw(kind, ctx, box, style) {
    switch (kind) {
      case 'rect': return strokeRect(ctx, box);
      case 'rectFill': return fillRect(ctx, box, style);
      case 'ellipse': return ellipse(ctx, box);
      case 'ellipseFill': return fillEllipse(ctx, box, style);
      case 'roundRect': return roundRect(ctx, box);
      default: return strokeRect(ctx, box);
    }
  }

  PP.shapes = {
    line, strokeRect, fillRect, ellipse, fillEllipse, roundRect, fillRoundRect, draw,
  };
})(window.PP = window.PP || {});
