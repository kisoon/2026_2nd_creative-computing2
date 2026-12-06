/* picopaint coloring — 색상 팔레트 & 패턴 정의 */
window.PP = window.PP || {};

PP.CP_COLORS = [
  { hex: '#111111', name: '검정' },
  { hex: '#6b6b6b', name: '회색' },
  { hex: '#c4c4c4', name: '연회색' },
  { hex: '#ffffff', name: '흰색' },

  { hex: '#e63946', name: '빨강' },
  { hex: '#f2708a', name: '분홍' },
  { hex: '#ffb3c6', name: '연분홍' },
  { hex: '#ffe0e9', name: '벚꽃' },

  { hex: '#f77f00', name: '주황' },
  { hex: '#fcbf49', name: '노랑' },
  { hex: '#ffe066', name: '레몬' },
  { hex: '#fff3b0', name: '크림' },

  { hex: '#70c745', name: '초록' },
  { hex: '#b7e4a0', name: '연두' },
  { hex: '#2a9d8f', name: '청록' },
  { hex: '#a8e6cf', name: '민트' },

  { hex: '#3a86ff', name: '파랑' },
  { hex: '#90caf9', name: '하늘' },
  { hex: '#5c6bc0', name: '남색' },
  { hex: '#b39ddb', name: '라벤더' },

  { hex: '#8d5524', name: '갈색' },
  { hex: '#d9a066', name: '살구' },
  { hex: '#7b2cbf', name: '보라' },
  { hex: '#f15bb5', name: '자주' },
];

/* 패턴: w×h 타일, draw(color) 는 타일 안의 SVG 마크업을 반환 */
PP.CP_PATTERNS = [
  { id: 'stripes-h', name: '가로줄', w: 16, h: 16,
    draw: function (c) { return '<rect width="16" height="5" fill="' + c + '"/>'; } },

  { id: 'stripes-v', name: '세로줄', w: 16, h: 16,
    draw: function (c) { return '<rect width="5" height="16" fill="' + c + '"/>'; } },

  { id: 'diag-down', name: '대각선', w: 16, h: 16, rotate: 45,
    draw: function (c) { return '<rect width="4" height="16" fill="' + c + '"/>'; } },

  { id: 'diag-up', name: '역대각선', w: 16, h: 16, rotate: -45,
    draw: function (c) { return '<rect width="4" height="16" fill="' + c + '"/>'; } },

  { id: 'diag-thick', name: '굵은 대각선', w: 16, h: 16, rotate: 45,
    draw: function (c) { return '<rect width="8" height="16" fill="' + c + '"/>'; } },

  { id: 'dots-s', name: '작은 점', w: 14, h: 14,
    draw: function (c) { return '<circle cx="3" cy="3" r="1.5" fill="' + c + '"/><circle cx="10" cy="10" r="1.5" fill="' + c + '"/>'; } },

  { id: 'dots-m', name: '중간 점', w: 18, h: 18,
    draw: function (c) { return '<circle cx="4.5" cy="4.5" r="3.2" fill="' + c + '"/><circle cx="13.5" cy="13.5" r="3.2" fill="' + c + '"/>'; } },

  { id: 'dots-l', name: '큰 점', w: 24, h: 24,
    draw: function (c) { return '<circle cx="6" cy="6" r="5.5" fill="' + c + '"/><circle cx="18" cy="18" r="5.5" fill="' + c + '"/>'; } },

  { id: 'checker-s', name: '잔체커', w: 12, h: 12,
    draw: function (c) { return '<rect width="6" height="6" fill="' + c + '"/><rect x="6" y="6" width="6" height="6" fill="' + c + '"/>'; } },

  { id: 'checker-m', name: '체커', w: 24, h: 24,
    draw: function (c) { return '<rect width="12" height="12" fill="' + c + '"/><rect x="12" y="12" width="12" height="12" fill="' + c + '"/>'; } },

  { id: 'grid', name: '격자', w: 18, h: 18,
    draw: function (c) { return '<path d="M0 0H18M0 0V18" stroke="' + c + '" stroke-width="2.4" fill="none"/>'; } },

  { id: 'brick', name: '벽돌', w: 24, h: 16,
    draw: function (c) { return '<path d="M0 0H24M0 8H24M0 0V8M12 0V8M6 8V16M18 8V16" stroke="' + c + '" stroke-width="2" fill="none"/>'; } },

  { id: 'zigzag', name: '지그재그', w: 20, h: 16,
    draw: function (c) { return '<path d="M0 12L5 4L10 12L15 4L20 12" stroke="' + c + '" stroke-width="3" fill="none"/>'; } },

  { id: 'waves', name: '물결', w: 24, h: 14,
    draw: function (c) { return '<path d="M0 7Q6 1 12 7T24 7" stroke="' + c + '" stroke-width="3" fill="none"/>'; } },

  { id: 'scallop', name: '스캘럽', w: 20, h: 12,
    draw: function (c) { return '<path d="M0 11A10 10 0 0 1 20 11" stroke="' + c + '" stroke-width="2.6" fill="none"/><circle cx="5" cy="4" r="1.6" fill="' + c + '"/><circle cx="15" cy="4" r="1.6" fill="' + c + '"/>'; } },

  { id: 'crosshatch', name: '크로스', w: 18, h: 18,
    draw: function (c) { return '<path d="M0 0L18 18M18 0L0 18" stroke="' + c + '" stroke-width="2.2" fill="none"/>'; } },

  { id: 'plaid', name: '플레이드', w: 24, h: 24,
    draw: function (c) { return '<rect width="9" height="24" fill="' + c + '" opacity=".35"/><rect width="24" height="9" fill="' + c + '" opacity=".35"/><path d="M12 0V24M0 12H24" stroke="' + c + '" stroke-width="2"/>'; } },

  { id: 'triangles', name: '삼각형', w: 20, h: 18,
    draw: function (c) { return '<path d="M0 14L10 2L20 14" fill="none" stroke="' + c + '" stroke-width="2.4"/>'; } },

  { id: 'confetti', name: '색종이', w: 24, h: 24,
    draw: function (c) { return '<rect x="2" y="3" width="6" height="3" rx="1.5" fill="' + c + '" transform="rotate(25 5 4.5)"/>' +
      '<circle cx="17" cy="6" r="2.2" fill="' + c + '"/>' +
      '<rect x="9" y="14" width="6" height="3" rx="1.5" fill="' + c + '" transform="rotate(-30 12 15.5)"/>' +
      '<rect x="18" y="17" width="3" height="3" rx="1" fill="' + c + '" transform="rotate(40 19.5 18.5)"/>'; } },

  { id: 'hearts', name: '하트', w: 26, h: 26,
    draw: function (c) { return '<path d="M13 20C3 13 4 5 9 5c2 0 3.4 1 4 2 .6-1 2-2 4-2 5 0 6 8-4 15z" fill="' + c + '"/>'; } },

  { id: 'stars', name: '별', w: 26, h: 26,
    draw: function (c) { return '<path d="M13 4l2.6 5.8 6.4.7-4.8 4.3 1.4 6.3-5.6-3.3-5.6 3.3 1.4-6.3L4 10.5l6.4-.7z" fill="' + c + '"/>'; } },

  { id: 'flowers', name: '꽃', w: 26, h: 26,
    draw: function (c) {
      var petals = '';
      for (var i = 0; i < 5; i++) {
        var a = i * Math.PI * 2 / 5 - Math.PI / 2;
        petals += '<circle cx="' + (13 + Math.cos(a) * 6).toFixed(1) + '" cy="' + (13 + Math.sin(a) * 6).toFixed(1) + '" r="4" fill="' + c + '"/>';
      }
      return petals + '<circle cx="13" cy="13" r="3" fill="#fff" stroke="' + c + '" stroke-width="1.6"/>';
    } },

  { id: 'bubbles', name: '비눗방울', w: 26, h: 26,
    draw: function (c) { return '<circle cx="8" cy="9" r="5" fill="none" stroke="' + c + '" stroke-width="2"/><circle cx="19" cy="18" r="3.5" fill="none" stroke="' + c + '" stroke-width="2"/>'; } },

  { id: 'paw', name: '발바닥', w: 28, h: 28,
    draw: function (c) { return '<ellipse cx="14" cy="18" rx="6" ry="5" fill="' + c + '"/>' +
      '<circle cx="7" cy="11" r="3" fill="' + c + '"/><circle cx="13" cy="8" r="3" fill="' + c + '"/>' +
      '<circle cx="19" cy="9" r="3" fill="' + c + '"/><circle cx="24" cy="13" r="3" fill="' + c + '"/>'; } },

  { id: 'lace-floral', name: '레이스 꽃', w: 24, h: 24,
    draw: function (c) { return '<circle cx="12" cy="12" r="4.5" fill="none" stroke="' + c + '" stroke-width="1.8"/>' +
      '<circle cx="12" cy="12" r="1.4" fill="' + c + '"/>' +
      '<circle cx="12" cy="3" r="1.5" fill="' + c + '"/><circle cx="12" cy="21" r="1.5" fill="' + c + '"/>' +
      '<circle cx="3" cy="12" r="1.5" fill="' + c + '"/><circle cx="21" cy="12" r="1.5" fill="' + c + '"/>' +
      '<path d="M5 5Q8 8 5 11M19 19Q16 16 19 13" stroke="' + c + '" stroke-width="1.4" fill="none"/>'; } },

  { id: 'lace-scallop', name: '레이스 물결', w: 24, h: 24,
    draw: function (c) { return '<path d="M0 18Q6 10 12 18T24 18" stroke="' + c + '" stroke-width="2" fill="none"/>' +
      '<path d="M-6 6Q0 -2 6 6T18 6T30 6" stroke="' + c + '" stroke-width="2" fill="none"/>' +
      '<circle cx="6" cy="12" r="1.5" fill="' + c + '"/><circle cx="18" cy="12" r="1.5" fill="' + c + '"/>'; } },

  { id: 'lace-diamond', name: '레이스 다이아', w: 20, h: 20,
    draw: function (c) { return '<path d="M10 0L20 10L10 20L0 10Z" fill="none" stroke="' + c + '" stroke-width="1.8"/>' +
      '<circle cx="10" cy="10" r="2" fill="' + c + '"/>'; } },

  { id: 'sunburst', name: '햇살', w: 24, h: 24,
    draw: function (c) { return '<path d="M12 2V8M12 16V22M2 12H8M16 12H22M5 5L9 9M15 15L19 19M19 5L15 9M9 15L5 19" stroke="' + c + '" stroke-width="2.2" stroke-linecap="round" fill="none"/>'; } },

  { id: 'snow', name: '눈꽃', w: 24, h: 24,
    draw: function (c) { return '<path d="M12 3V21M4 7L20 17M20 7L4 17" stroke="' + c + '" stroke-width="1.8" stroke-linecap="round" fill="none"/>' +
      '<circle cx="12" cy="12" r="2" fill="' + c + '"/>'; } },

  { id: 'sparkle', name: '반짝이', w: 28, h: 28,
    draw: function (c) { return '<path d="M9 3Q9 9 3 9Q9 9 9 15Q9 9 15 9Q9 9 9 3Z" fill="' + c + '"/>' +
      '<path d="M20 14Q20 18 16 18Q20 18 20 22Q20 18 24 18Q20 18 20 14Z" fill="' + c + '"/>'; } },
];

/** 패턴 하나를 36px 견본 SVG(data URL)로 만든다. */
PP.patternPreview = function (p, color, box) {
  color = color || '#111111';
  box = box || 36;
  var id = 'sw-' + p.id;
  var svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="' + box + '" height="' + box + '" viewBox="0 0 ' + box + ' ' + box + '">' +
      '<defs><pattern id="' + id + '" width="' + p.w + '" height="' + p.h + '" patternUnits="userSpaceOnUse"' +
        (p.rotate ? ' patternTransform="rotate(' + p.rotate + ')"' : '') + '>' +
        '<rect width="' + p.w + '" height="' + p.h + '" fill="#ffffff"/>' + p.draw(color) +
      '</pattern></defs>' +
      '<rect width="100%" height="100%" fill="#ffffff"/>' +
      '<rect width="100%" height="100%" fill="url(#' + id + ')"/>' +
    '</svg>';
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
};
