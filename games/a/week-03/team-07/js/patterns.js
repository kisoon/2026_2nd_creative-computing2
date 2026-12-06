/* PicoPaint — 8×8 컬러 패턴 20종
   1 = 현재 색으로 칠함, 0 = 투명(아래 그림이 비침) */
(function (PP) {
  'use strict';

  const PATTERNS = [
    { id: 0,  name: '솔리드',      rows: [0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF] },
    { id: 1,  name: '옅은 점',     rows: [0x80, 0x00, 0x08, 0x00, 0x80, 0x00, 0x08, 0x00] },
    { id: 2,  name: '점',          rows: [0x88, 0x00, 0x22, 0x00, 0x88, 0x00, 0x22, 0x00] },
    { id: 3,  name: '체커 25',     rows: [0xAA, 0x00, 0xAA, 0x00, 0xAA, 0x00, 0xAA, 0x00] },
    { id: 4,  name: '체커 50',     rows: [0xAA, 0x55, 0xAA, 0x55, 0xAA, 0x55, 0xAA, 0x55] },
    { id: 5,  name: '체커 75',     rows: [0xAA, 0xFF, 0xAA, 0xFF, 0xAA, 0xFF, 0xAA, 0xFF] },
    { id: 6,  name: '세로줄 25',   rows: [0x88, 0x88, 0x88, 0x88, 0x88, 0x88, 0x88, 0x88] },
    { id: 7,  name: '세로줄 50',   rows: [0xAA, 0xAA, 0xAA, 0xAA, 0xAA, 0xAA, 0xAA, 0xAA] },
    { id: 8,  name: '가로줄 25',   rows: [0xFF, 0x00, 0x00, 0x00, 0xFF, 0x00, 0x00, 0x00] },
    { id: 9,  name: '가로줄 50',   rows: [0xFF, 0x00, 0xFF, 0x00, 0xFF, 0x00, 0xFF, 0x00] },
    { id: 10, name: '대각선 /',    rows: [0x88, 0x44, 0x22, 0x11, 0x88, 0x44, 0x22, 0x11] },
    { id: 11, name: '대각선 \\',   rows: [0x11, 0x22, 0x44, 0x88, 0x11, 0x22, 0x44, 0x88] },
    { id: 12, name: '격자',        rows: [0xFF, 0x88, 0x88, 0x88, 0xFF, 0x88, 0x88, 0x88] },
    { id: 13, name: '엑스 격자',   rows: [0x99, 0x66, 0x66, 0x99, 0x99, 0x66, 0x66, 0x99] },
    { id: 14, name: '벽돌',        rows: [0xFF, 0x88, 0x88, 0x88, 0xFF, 0x22, 0x22, 0x22] },
    { id: 15, name: '큰 점',       rows: [0x00, 0x00, 0x3C, 0x7E, 0x7E, 0x3C, 0x00, 0x00] },
    { id: 16, name: '다이아',      rows: [0x81, 0x42, 0x24, 0x18, 0x18, 0x24, 0x42, 0x81] },
    { id: 17, name: '스프링클',    rows: [0x22, 0x88, 0x04, 0x41, 0x90, 0x02, 0x48, 0x10] },
    { id: 18, name: '미세 격자',   rows: [0x33, 0xCC, 0x33, 0xCC, 0x33, 0xCC, 0x33, 0xCC] },
    { id: 19, name: '굵은 대각선', rows: [0xF0, 0x78, 0x3C, 0x1E, 0x0F, 0x87, 0xC3, 0xE1] },
  ];

  const tileCache = new Map(); // 'id|#rrggbb' -> canvas
  const patternCache = new WeakMap(); // ctx -> Map<key, CanvasPattern>

  function hexToRgb(hex) {
    const h = hex.replace('#', '');
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
    };
  }

  function makeTile(id, color) {
    const pattern = PATTERNS[id];
    const { r, g, b } = hexToRgb(color);
    const tile = document.createElement('canvas');
    tile.width = 8;
    tile.height = 8;

    const ctx = tile.getContext('2d');
    const img = ctx.createImageData(8, 8);

    for (let y = 0; y < 8; y++) {
      const bits = pattern.rows[y];
      for (let x = 0; x < 8; x++) {
        const on = (bits >> (7 - x)) & 1;
        const i = (y * 8 + x) * 4;
        if (on) {
          img.data[i] = r;
          img.data[i + 1] = g;
          img.data[i + 2] = b;
          img.data[i + 3] = 255;
        }
      }
    }

    ctx.putImageData(img, 0, 0);
    return tile;
  }

  function getTile(id, color) {
    const key = id + '|' + color;
    if (!tileCache.has(key)) tileCache.set(key, makeTile(id, color));
    return tileCache.get(key);
  }

  /* 채우기용 스타일: 솔리드는 색 문자열, 나머지는 CanvasPattern */
  function getPattern(ctx, id, color) {
    if (id === 0) return color;

    let map = patternCache.get(ctx);
    if (!map) {
      map = new Map();
      patternCache.set(ctx, map);
    }

    const key = id + '|' + color;
    if (!map.has(key)) map.set(key, ctx.createPattern(getTile(id, color), 'repeat'));
    return map.get(key);
  }

  function bit(id, x, y) {
    return (PATTERNS[id].rows[y & 7] >> (7 - (x & 7))) & 1;
  }

  PP.patterns = { PATTERNS, getTile, getPattern, bit };
  PP.getPattern = getPattern;
})(window.PP = window.PP || {});
