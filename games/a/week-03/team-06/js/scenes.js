/* picopaint coloring — 도안(장면) 15종
   600×600 좌표계. 모든 채색 가능한 도형은 class="cp-region". */
window.PP = window.PP || {};
(function () {
  'use strict';

  function n(v) { return Math.round(v * 10) / 10; }
  function val(v) { return typeof v === 'string' ? v : n(v); }

  /* ---------- 기본 도형 ---------- */

  function C(cx, cy, r, extra) {
    return '<circle class="cp-region" fill="#ffffff" cx="' + val(cx) + '" cy="' + val(cy) + '" r="' + val(r) + '"' + (extra ? ' ' + extra : '') + '/>';
  }

  function E(cx, cy, rx, ry, rot, extra) {
    var t = rot ? ' transform="rotate(' + rot + ' ' + val(cx) + ' ' + val(cy) + ')"' : '';
    return '<ellipse class="cp-region" fill="#ffffff" cx="' + val(cx) + '" cy="' + val(cy) + '" rx="' + val(rx) + '" ry="' + val(ry) + '"' + t + (extra ? ' ' + extra : '') + '/>';
  }

  function R(x, y, w, h, rx) {
    return '<rect class="cp-region" fill="#ffffff" x="' + val(x) + '" y="' + val(y) + '" width="' + val(w) + '" height="' + val(h) + '"' +
      (rx ? ' rx="' + val(rx) + '"' : '') + '/>';
  }

  function P(d, extra) {
    return '<path class="cp-region" fill="#ffffff" d="' + d + '"' + (extra ? ' ' + extra : '') + '/>';
  }

  function L(d) { return '<path class="cp-line" d="' + d + '"/>'; }
  function T(d) { return '<path class="cp-thin" d="' + d + '"/>'; }
  function S(cx, cy, r) { return '<circle class="cp-solid" cx="' + val(cx) + '" cy="' + val(cy) + '" r="' + val(r) + '"/>'; }
  function SE(cx, cy, rx, ry, rot) {
    var t = rot ? ' transform="rotate(' + rot + ' ' + val(cx) + ' ' + val(cy) + ')"' : '';
    return '<ellipse class="cp-solid" cx="' + val(cx) + '" cy="' + val(cy) + '" rx="' + val(rx) + '" ry="' + val(ry) + '"' + t + '/>';
  }
  function SP(d) { return '<path class="cp-solid" d="' + d + '"/>'; }
  function W(cx, cy, r) { return '<circle class="cp-white" cx="' + val(cx) + '" cy="' + val(cy) + '" r="' + val(r) + '"/>'; }

  function G(x, y, s, inner) {
    return '<g transform="translate(' + val(x) + ' ' + val(y) + ')' + (s === 1 ? '' : ' scale(' + s + ')') + '">' + inner + '</g>';
  }

  function GR(deg, x, y, inner) {
    return '<g transform="rotate(' + deg + ' ' + val(x) + ' ' + val(y) + ')">' + inner + '</g>';
  }

  /* ---------- 경로 헬퍼 ---------- */

  function circlePath(cx, cy, r) {
    return 'M' + n(cx - r) + ' ' + n(cy) +
      'A' + n(r) + ' ' + n(r) + ' 0 1 0 ' + n(cx + r) + ' ' + n(cy) +
      'A' + n(r) + ' ' + n(r) + ' 0 1 0 ' + n(cx - r) + ' ' + n(cy) + 'Z';
  }

  function starD(cx, cy, r, inner, rot) {
    inner = inner == null ? 0.45 : inner;
    rot = rot == null ? -90 : rot;
    var pts = [];
    for (var i = 0; i < 10; i++) {
      var a = (rot + i * 36) * Math.PI / 180;
      var rr = i % 2 ? r * inner : r;
      pts.push(n(cx + Math.cos(a) * rr) + ' ' + n(cy + Math.sin(a) * rr));
    }
    return 'M' + pts.join('L') + 'Z';
  }

  function sparkleD(cx, cy, r) {
    return 'M' + n(cx) + ' ' + n(cy - r) +
      'Q' + n(cx) + ' ' + n(cy) + ' ' + n(cx + r) + ' ' + n(cy) +
      'Q' + n(cx) + ' ' + n(cy) + ' ' + n(cx) + ' ' + n(cy + r) +
      'Q' + n(cx) + ' ' + n(cy) + ' ' + n(cx - r) + ' ' + n(cy) +
      'Q' + n(cx) + ' ' + n(cy) + ' ' + n(cx) + ' ' + n(cy - r) + 'Z';
  }

  function heartD(cx, cy, s) {
    var k = s / 2;
    return 'M' + n(cx) + ' ' + n(cy + k * 1.05) +
      'C' + n(cx - k * 2.1) + ' ' + n(cy + k * 0.15) + ' ' + n(cx - k * 1.9) + ' ' + n(cy - k * 1.5) + ' ' + n(cx) + ' ' + n(cy - k * 0.6) +
      'C' + n(cx + k * 1.9) + ' ' + n(cy - k * 1.5) + ' ' + n(cx + k * 2.1) + ' ' + n(cy + k * 0.15) + ' ' + n(cx) + ' ' + n(cy + k * 1.05) + 'Z';
  }

  function cloudD(cx, cy, w) {
    var h = w * 0.52;
    return 'M' + n(cx - w * 0.5) + ' ' + n(cy + h * 0.1) +
      'C' + n(cx - w * 0.56) + ' ' + n(cy - h * 0.38) + ' ' + n(cx - w * 0.22) + ' ' + n(cy - h * 0.48) + ' ' + n(cx - w * 0.12) + ' ' + n(cy - h * 0.2) +
      'C' + n(cx - w * 0.06) + ' ' + n(cy - h * 0.72) + ' ' + n(cx + w * 0.26) + ' ' + n(cy - h * 0.66) + ' ' + n(cx + w * 0.28) + ' ' + n(cy - h * 0.14) +
      'C' + n(cx + w * 0.52) + ' ' + n(cy - h * 0.32) + ' ' + n(cx + w * 0.62) + ' ' + n(cy + h * 0.22) + ' ' + n(cx + w * 0.44) + ' ' + n(cy + h * 0.36) +
      'C' + n(cx + w * 0.28) + ' ' + n(cy + h * 0.56) + ' ' + n(cx - w * 0.36) + ' ' + n(cy + h * 0.56) + ' ' + n(cx - w * 0.5) + ' ' + n(cy + h * 0.1) + 'Z';
  }

  function smoothClosed(pts) {
    var len = pts.length;
    var d = 'M' + n((pts[0][0] + pts[len - 1][0]) / 2) + ' ' + n((pts[0][1] + pts[len - 1][1]) / 2);
    for (var i = 0; i < len; i++) {
      var p = pts[i];
      var q = pts[(i + 1) % len];
      d += 'Q' + n(p[0]) + ' ' + n(p[1]) + ' ' + n((p[0] + q[0]) / 2) + ' ' + n((p[1] + q[1]) / 2);
    }
    return d + 'Z';
  }

  /* ---------- 장식 ---------- */

  function starDeco(cx, cy, r, rot) { return P(starD(cx, cy, r, 0.46, rot == null ? -90 : rot)); }
  function sparkle(cx, cy, r) { return P(sparkleD(cx, cy, r)); }
  function hearts(cx, cy, s) { return P(heartD(cx, cy, s)); }

  function sprinkle(x, y, deg, len) {
    var half = (len || 9) / 2;
    return '<path d="M' + n(x - Math.cos(deg * Math.PI / 180) * half) + ' ' + n(y - Math.sin(deg * Math.PI / 180) * half) +
      'L' + n(x + Math.cos(deg * Math.PI / 180) * half) + ' ' + n(y + Math.sin(deg * Math.PI / 180) * half) +
      '" stroke="#111" stroke-width="3" stroke-linecap="round" fill="none" pointer-events="none"/>';
  }

  /* ---------- 캐릭터 ---------- */

  function bearHead() {
    return [
      C(-46, -52, 24), C(46, -52, 24),
      C(-46, -52, 12), C(46, -52, 12),
      C(0, 0, 62),
      E(-37, 15, 9, 6), E(37, 15, 9, 6),
      E(0, 24, 31, 21),
      S(-23, -5, 5), S(23, -5, 5),
      W(-21.4, -6.8, 1.5), W(24.6, -6.8, 1.5),
      SE(0, 14, 6, 4.5),
      T('M-11 26Q-5.5 33 0 27Q5.5 33 11 26'),
    ].join('');
  }

  function bearBody() {
    return [
      E(0, 98, 74, 63),
      E(-68, 84, 19, 34, -18),
      E(68, 84, 19, 34, 18),
      E(-38, 150, 26, 17),
      E(38, 150, 26, 17),
      E(0, 104, 45, 42),
    ].join('');
  }

  function bearFull() { return bearBody() + bearHead(); }

  function rabbitHead() {
    return [
      E(-22, -82, 15, 44, -8), E(22, -82, 15, 44, 8),
      E(-22, -82, 7, 31, -8), E(22, -82, 7, 31, 8),
      C(0, 0, 56),
      E(-33, 16, 8, 5), E(33, 16, 8, 5),
      E(0, 22, 24, 17),
      S(-20, -4, 5), S(20, -4, 5),
      W(-18.5, -5.7, 1.4), W(21.5, -5.7, 1.4),
      SP('M0 11L5 17L-5 17Z'),
      T('M0 18V22M0 22Q-5 29 -10 24M0 22Q5 29 10 24'),
      T('M-25 20L-46 16M-25 26L-46 27M-25 32L-46 38'),
      T('M25 20L46 16M25 26L46 27M25 32L46 38'),
    ].join('');
  }

  function rabbitBody() {
    return [
      E(0, 102, 52, 58),
      E(0, 110, 34, 44),
      E(-35, 152, 26, 15), E(35, 152, 26, 15),
      E(-50, 92, 14, 27, -14), E(50, 92, 14, 27, 14),
    ].join('');
  }

  function rabbitFull() { return rabbitBody() + rabbitHead(); }

  function catHead() {
    return [
      P('M-56 -26L-42 -84L-6 -52Z'),
      P('M56 -26L42 -84L6 -52Z'),
      P('M-44 -40L-38 -68L-20 -51Z'),
      P('M44 -40L38 -68L20 -51Z'),
      C(0, 0, 56),
      E(-33, 15, 8, 5), E(33, 15, 8, 5),
      E(0, 22, 25, 17),
      S(-20, -5, 5), S(20, -5, 5),
      W(-18.5, -6.7, 1.4), W(21.5, -6.7, 1.4),
      SP('M-5 10L5 10L0 16Z'),
      T('M0 16V20M0 20Q-5 26 -9 21M0 20Q5 26 9 21'),
      T('M-26 20L-48 16M-26 26L-48 27M-26 32L-48 38'),
      T('M26 20L48 16M26 26L48 27M26 32L48 38'),
    ].join('');
  }

  function catBody() {
    return [
      E(0, 102, 60, 58),
      E(0, 112, 36, 42),
      E(-34, 154, 24, 14), E(34, 154, 24, 14),
    ].join('');
  }

  function penguin() {
    return [
      E(0, 8, 58, 70),
      E(0, 26, 36, 52),
      E(-54, 22, 15, 36, -16),
      E(54, 22, 15, 36, 16),
      E(-26, 76, 18, 9), E(26, 76, 18, 9),
      S(-19, -24, 5), S(19, -24, 5),
      W(-17.5, -25.7, 1.4), W(20.5, -25.7, 1.4),
      P('M-10 -12L10 -12L0 0Z'),
      C(-32, -12, 8), C(32, -12, 8),
    ].join('');
  }

  function chick() {
    return [
      C(0, 0, 52),
      E(-42, 8, 13, 19, -16), E(42, 8, 13, 19, 16),
      S(-18, -8, 5), S(18, -8, 5),
      W(-16.5, -9.7, 1.4), W(19.5, -9.7, 1.4),
      P('M-9 4L9 4L0 15Z'),
      C(-27, 4, 6), C(27, 4, 6),
      T('M-6 -50Q-2 -64 6 -56M4 -54Q10 -68 16 -58'),
      T('M-12 52L-18 64M12 52L18 64'),
    ].join('');
  }

  /* ---------- 소품 ---------- */

  function helmet(inner) {
    return [
      C(0, 0, 100),
      E(0, 76, 64, 16),
      inner,
      T('M-74 -36A82 82 0 0 1 -26 -80'),
      T('M-86 6A90 90 0 0 1 -80 -18'),
    ].join('');
  }

  function planet(r, withRing) {
    var craters = [
      E(-r * 0.38, -r * 0.3, r * 0.22, r * 0.18),
      E(r * 0.3, r * 0.25, r * 0.16, r * 0.13),
      E(r * 0.02, -r * 0.56, r * 0.1, r * 0.08),
    ].join('');
    var ring = '';
    if (withRing) {
      var rx = r * 1.72, ry = r * 0.54, th = r * 0.2;
      ring = '<g transform="rotate(-18)">' +
        P(ringPathD(rx, ry, th), 'fill-rule="evenodd"') +
        '</g>';
    }
    return C(0, 0, r) + craters + ring;
  }

  function ringPathD(rx, ry, th) {
    function ell(rx2, ry2) {
      return 'M' + n(-rx2) + ' 0A' + n(rx2) + ' ' + n(ry2) + ' 0 1 0 ' + n(rx2) + ' 0A' + n(rx2) + ' ' + n(ry2) + ' 0 1 0 ' + n(-rx2) + ' 0Z';
    }
    return ell(rx, ry) + ell(rx - th, ry - th);
  }

  function moon(r) {
    return P('M0 ' + n(-r) + 'A' + n(r) + ' ' + n(r) + ' 0 1 0 0 ' + n(r) +
      'A' + n(r * 1.55) + ' ' + n(r * 1.55) + ' 0 0 1 0 ' + n(-r) + 'Z');
  }

  function cloud(w) { return P(cloudD(0, 0, w)); }

  function rainbow() {
    var bands = '';
    var radii = [250, 226, 202, 178, 154];
    for (var i = 0; i < radii.length; i++) {
      var ro = radii[i], ri = ro - 24;
      bands += P('M' + n(-ro) + ' 0A' + n(ro) + ' ' + n(ro) + ' 0 0 1 ' + n(ro) + ' 0' +
        'L' + n(ri) + ' 0A' + n(ri) + ' ' + n(ri) + ' 0 0 0 ' + n(-ri) + ' 0Z');
    }
    return bands;
  }

  function balloon() {
    return [
      E(0, 0, 34, 42),
      P('M-9 42L9 42L0 54Z'),
      T('M0 54Q-12 76 0 96T0 130'),
      T('M-22 -12A24 30 0 0 1 -8 -32'),
    ].join('');
  }

  function flower(withStem) {
    var petals = '';
    for (var i = 0; i < 6; i++) {
      var a = i * Math.PI / 3;
      petals += C(Math.cos(a) * 24, Math.sin(a) * 24, 17);
    }
    var stem = withStem ? T('M0 20V96') : '';
    var leaves = withStem ? P('M0 58Q-26 48 -30 70Q-10 82 0 68Z') + P('M0 74Q24 64 28 84Q10 94 0 82Z') : '';
    return (withStem ? leaves : '') + stem + petals + C(0, 0, 16);
  }

  function donut() {
    var pts = [];
    for (var i = 0; i < 18; i++) {
      var a = i / 18 * Math.PI * 2;
      var rr = 62 + (i % 2 ? 6 : -4);
      pts.push([Math.cos(a) * rr, Math.sin(a) * rr * 0.98]);
    }
    var base = P(circlePath(0, 0, 70) + ' ' + circlePath(0, 0, 24), 'fill-rule="evenodd"');
    var icing = P(smoothClosed(pts) + ' ' + circlePath(0, 0, 24), 'fill-rule="evenodd"');
    return [
      base,
      icing,
      sprinkle(-30, -44, 20), sprinkle(-8, -52, -35), sprinkle(18, -46, 50),
      sprinkle(34, -30, 10), sprinkle(-40, -26, 70), sprinkle(4, -30, -20),
      sprinkle(-18, -20, 15), sprinkle(24, -15, 65),
    ].join('');
  }

  function cupcake() {
    return [
      P('M-52 12L52 12L38 98L-38 98Z'),
      T('M-34 18V92M-12 18V96M12 18V96M34 18V92'),
      P('M-54 14C-68 -8 -48 -28 -34 -12C-42 -42 -8 -50 0 -26C10 -52 46 -40 36 -10C58 -22 66 2 54 14Z'),
      T('M8 -40Q14 -52 20 -54'),
      C(4, -42, 11),
      C(-30, -20, 5), C(28, -22, 5),
    ].join('');
  }

  function icecream() {
    return [
      P('M-42 0L42 0L0 100Z'),
      T('M-30 4L-10 60M-12 4L-4 26M12 4L4 50M30 4L10 66M0 4V18'),
      C(0, -18, 45),
      C(-21, -58, 31),
      C(21, -58, 31),
      C(0, -88, 24),
    ].join('');
  }

  function gift() {
    return [
      R(-62, -6, 124, 100, 5),
      R(-10, -6, 20, 100),
      R(-70, -30, 140, 30, 5),
      R(-10, -30, 20, 30),
      E(-26, -48, 20, 13, -25),
      E(26, -48, 20, 13, 25),
      C(0, -44, 9),
    ].join('');
  }

  function cake() {
    return [
      R(-78, 6, 156, 80, 8),
      R(-56, -38, 112, 50, 8),
      R(-7, -84, 14, 46, 3),
      P('M0 -104Q10 -92 0 -84Q-10 -92 0 -104Z'),
      T('M-78 26Q-60 40 -44 24Q-28 42 -12 24Q4 42 20 24Q36 42 52 24Q68 40 78 26'),
      T('M-56 -14Q-40 0 -24 -16Q-8 2 8 -16Q24 2 40 -16Q50 -6 56 -12'),
      P('M-38 46H38V56H-38Z'),
    ].join('');
  }

  function rocket() {
    return [
      P('M0 -92C38 -62 44 0 30 52L-30 52C-44 0 -38 -62 0 -92Z'),
      P('M-22 52Q0 102 22 52Z'),
      P('M-30 14L-64 64L-32 52Z'),
      P('M30 14L64 64L32 52Z'),
      C(0, -28, 19),
      T('M0 -74V-48'),
    ].join('');
  }

  function sun() {
    var rays = '';
    for (var i = 0; i < 8; i++) {
      var a = i * Math.PI / 4;
      var x1 = Math.cos(a - 0.17) * 56, y1 = Math.sin(a - 0.17) * 56;
      var x2 = Math.cos(a + 0.17) * 56, y2 = Math.sin(a + 0.17) * 56;
      var x3 = Math.cos(a) * 86, y3 = Math.sin(a) * 86;
      rays += P('M' + n(x1) + ' ' + n(y1) + 'L' + n(x3) + ' ' + n(y3) + 'L' + n(x2) + ' ' + n(y2) + 'Z');
    }
    return rays + C(0, 0, 46);
  }

  function bubble(r) {
    return C(0, 0, r) + T('M' + n(-r * 0.55) + ' ' + n(-r * 0.2) + 'A' + n(r * 0.62) + ' ' + n(r * 0.62) + ' 0 0 1 ' + n(-r * 0.1) + ' ' + n(-r * 0.62));
  }

  function shootingStar() {
    return [
      L('M18 -4L96 -30M12 6L80 12M26 -18L100 -50'),
      P(starD(0, 0, 26, 0.45, -90)),
      P(starD(-14, -2, 8, 0.45, -90)),
    ].join('');
  }

  function butterfly() {
    return [
      P('M0 0C-34 -34 -58 -8 -26 12C-46 30 -18 40 0 12Z'),
      P('M0 0C34 -34 58 -8 26 12C46 30 18 40 0 12Z'),
      T('M0 -4V22M0 -4Q-6 -18 -12 -22M0 -4Q6 -18 12 -22'),
      S(-24, 2, 2.4), S(24, 2, 2.4),
    ].join('');
  }

  /* ---------- 장면 ---------- */

    /* ---------- 장면용 소품 ---------- */

  function deco(list) {
    return list.map(function (d) {
      var kind = d[3] || 'star';
      if (kind === 'h') return hearts(d[0], d[1], d[2] * 2);
      if (kind === 's') return sparkle(d[0], d[1], d[2]);
      return starDeco(d[0], d[1], d[2], d[4] || -90);
    }).join('');
  }

  function scarf(withTail) {
    return [
      P('M-46 0Q0 22 46 0L46 20Q0 44 -46 20Z'),
      withTail === false ? '' : P('M28 28L50 68L30 74L16 36Z'),
      T('M-30 9Q0 20 30 9'),
    ].join('');
  }

  PP.CP_SCENES = [
    {
      id: 'space-bears',
      title: '우주 곰들',
      body: function () {
        return [
          T('M12 322C90 128 408 60 590 222'),
          G(114, 208, 0.95, planet(64, true)),
          G(506, 108, 0.55, GR(-18, 0, 0, moon(78))),
          G(74, 88, 0.34, GR(15, 0, 0, rocket())),
          G(468, 330, 0.95, helmet(G(0, 0, 0.88, bearHead()))),
          G(298, 468, 0.95, bearHead()),
          G(320, 214, 1.05, helmet(G(0, 0, 0.92, bearHead()))),
          deco([
            [56, 300, 10], [86, 520, 11], [430, 82, 9, 's'], [548, 432, 10],
            [180, 540, 8], [408, 470, 8, 's'], [558, 196, 8], [252, 84, 7],
            [130, 400, 7, 'h'], [470, 520, 7, 'h'],
          ]),
        ].join('');
      },
    },

    {
      id: 'bear-rainbow',
      title: '무지개 곰',
      body: function () {
        return [
          G(300, 548, 1, rainbow()),
          G(88, 536, 1, cloud(180)),
          G(516, 536, 1, cloud(180)),
          G(300, 556, 1.15, cloud(200)),
          G(300, 392, 1.05, bearFull()),
          deco([
            [70, 110, 11], [210, 68, 9], [390, 66, 10], [520, 110, 12],
            [64, 250, 8, 's'], [536, 250, 9, 'h'], [120, 300, 8, 'h'],
            [480, 300, 8, 's'], [150, 58, 6], [450, 52, 7],
            [40, 200, 7], [556, 360, 8],
          ]),
        ].join('');
      },
    },

    {
      id: 'bear-donut',
      title: '도넛 곰',
      body: function () {
        return [
          G(92, 566, 0.8, cloud(170)),
          G(508, 566, 0.8, cloud(170)),
          G(300, 430, 1.45, donut()),
          G(300, 250, 1.15, bearHead()),
          E(262, 330, 15, 32, 42),
          E(338, 330, 15, 32, -42),
          E(226, 356, 26, 18, -16),
          E(374, 356, 26, 18, 16),
          G(112, 176, 0.45, donut()),
          deco([
            [70, 300, 10], [530, 260, 9], [180, 108, 8, 's'], [420, 100, 10],
            [60, 480, 8], [540, 480, 9], [240, 522, 7, 'h'], [360, 542, 8, 's'],
            [150, 300, 7], [452, 250, 7], [210, 560, 6], [400, 300, 6, 'h'],
          ]),
        ].join('');
      },
    },

    {
      id: 'moon-rabbit',
      title: '달토끼',
      body: function () {
        return [
          G(300, 330, 1, GR(-18, 0, 0, moon(212))),
          G(300, 296, 1.05, rabbitFull()),
          G(300, 560, 1.3, cloud(200)),
          deco([
            [70, 100, 12], [220, 62, 8], [380, 70, 9], [530, 110, 12],
            [66, 300, 9, 's'], [540, 300, 10], [120, 430, 8, 'h'],
            [480, 430, 9, 'h'], [80, 520, 8], [520, 520, 9],
            [170, 190, 7], [440, 190, 7, 's'],
          ]),
        ].join('');
      },
    },

    {
      id: 'space-rabbit',
      title: '우주 토끼',
      body: function () {
        return [
          T('M36 420C140 300 360 280 570 356'),
          G(104, 158, 0.9, planet(54, true)),
          G(300, 278, 1, helmet(G(0, 0, 0.8, rabbitHead()))),
          G(486, 424, 0.72, GR(24, 0, 0, rocket())),
          G(528, 108, 0.5, GR(-18, 0, 0, moon(78))),
          G(92, 520, 0.62, planet(50, true)),
          deco([
            [60, 70, 9], [200, 60, 8], [380, 56, 7], [540, 200, 9],
            [60, 340, 8, 's'], [540, 520, 9], [160, 480, 7, 'h'],
            [430, 80, 8, 's'], [250, 520, 7], [400, 520, 8],
          ]),
        ].join('');
      },
    },

    {
      id: 'bear-balloons',
      title: '풍선 곰',
      body: function () {
        return [
          G(300, 378, 1.05, bearFull()),
          G(166, 148, 0.85, balloon()),
          G(300, 92, 0.95, balloon()),
          G(432, 152, 0.8, balloon()),
          T('M166 300Q230 360 268 396'),
          T('M300 240V394'),
          T('M432 296Q390 350 340 396'),
          G(84, 536, 0.9, cloud(170)),
          G(520, 540, 0.9, cloud(170)),
          G(104, 468, 0.55, bearHead()),
          deco([
            [70, 250, 8], [520, 260, 9], [120, 330, 7, 'h'], [480, 330, 8, 'h'],
            [60, 380, 8], [540, 390, 9], [200, 300, 6], [400, 300, 7],
            [556, 190, 7], [44, 190, 6, 's'],
          ]),
        ].join('');
      },
    },

    {
      id: 'penguin-stars',
      title: '펭귄과 별',
      body: function () {
        return [
          P('M-20 520Q120 474 300 502T620 512V620H-20Z'),
          P('M250 620V594Q340 520 430 548Q530 578 620 620Z'),
          G(300, 350, 1.25, penguin() + scarf()),
          G(474, 446, 0.6, penguin() + scarf(false)),
          starDeco(108, 120, 34, -90),
          starDeco(486, 146, 27, 10),
          starDeco(122, 384, 20),
          starDeco(492, 402, 24, 20),
          deco([
            [210, 86, 10, 's'], [392, 100, 9, 's'], [60, 250, 8], [540, 250, 9],
            [180, 470, 7], [390, 500, 7, 'h'], [70, 70, 6], [540, 350, 7],
          ]),
          T('M88 260V286M76 273H100M81 262L95 284M95 262L81 284'),
        ].join('');
      },
    },

    {
      id: 'cat-cupcake',
      title: '고양이와 컵케이크',
      body: function () {
        return [
          G(232, 252, 1.15, catBody() + catHead()),
          G(430, 424, 1.3, cupcake()),
          G(118, 486, 0.7, cupcake()),
          deco([
            [70, 100, 9, 'h'], [200, 66, 8, 's'], [380, 70, 7],
            [520, 120, 10], [60, 300, 8, 's'], [540, 300, 9, 'h'],
            [120, 380, 7], [500, 380, 7], [200, 560, 6], [350, 560, 7, 's'],
          ]),
        ].join('');
      },
    },

    {
      id: 'bear-icecream',
      title: '아이스크림 곰',
      body: function () {
        return [
          G(214, 254, 1.1, bearFull()),
          G(436, 396, 1.25, icecream()),
          G(120, 494, 0.62, icecream()),
          deco([
            [70, 120, 10, 'h'], [200, 66, 8], [400, 70, 9, 's'], [530, 140, 10],
            [60, 340, 8], [540, 340, 9, 'h'], [180, 560, 7], [320, 560, 8],
            [500, 520, 7], [390, 300, 6, 's'],
          ]),
        ].join('');
      },
    },

    {
      id: 'bear-gift',
      title: '선물 곰',
      body: function () {
        return [
          G(300, 236, 1.1, bearFull()),
          G(300, 500, 1.05, gift()),
          E(238, 468, 26, 16, -12),
          E(362, 468, 26, 16, 12),
          G(108, 516, 0.55, gift()),
          G(492, 516, 0.55, gift()),
          deco([
            [70, 80, 8, 's'], [200, 58, 8], [400, 60, 7], [540, 90, 9, 'h'],
            [60, 300, 8], [540, 300, 9], [190, 540, 6], [420, 540, 7, 's'],
            [150, 360, 6, 'h'], [450, 360, 6],
          ]),
        ].join('');
      },
    },

    {
      id: 'rabbit-flowers',
      title: '토끼와 꽃',
      body: function () {
        return [
          G(500, 112, 0.85, sun()),
          G(300, 282, 1.1, rabbitFull()),
          G(110, 470, 1, flower(true)),
          G(214, 512, 0.8, flower(true)),
          G(398, 500, 0.95, flower(true)),
          G(504, 462, 0.85, flower(true)),
          G(300, 560, 1.3, cloud(200)),
          G(146, 344, 0.72, butterfly()),
          G(452, 312, 0.6, butterfly()),
          deco([
            [84, 140, 10], [534, 210, 8, 's'], [66, 520, 7], [556, 540, 8],
            [220, 160, 7, 'h'], [380, 190, 7, 's'], [60, 340, 6], [540, 380, 6, 'h'],
          ]),
          T('M40 576Q120 552 220 572M380 578Q470 552 570 570'),
        ].join('');
      },
    },

    {
      id: 'bear-bubbles',
      title: '비눗방울 곰',
      body: function () {
        return [
          G(206, 344, 1.1, bearHead()),
          T('M240 366L392 322'),
          C(398, 320, 11),
          G(444, 158, 1, bubble(42)),
          G(516, 258, 1, bubble(52)),
          G(376, 262, 1, bubble(26)),
          G(470, 378, 1, bubble(34)),
          G(350, 112, 1, bubble(20)),
          G(520, 470, 1, bubble(24)),
          G(300, 196, 1, bubble(18)),
          G(100, 486, 0.62, bearHead()),
          deco([
            [70, 100, 7, 's'], [200, 70, 8], [400, 60, 7], [540, 80, 9],
            [80, 260, 7, 'h'], [560, 200, 6], [140, 560, 7], [300, 560, 6, 'h'],
          ]),
        ].join('');
      },
    },

    {
      id: 'chick-sun',
      title: '병아리와 해',
      body: function () {
        return [
          G(478, 118, 1, sun()),
          G(132, 172, 0.9, cloud(180)),
          G(478, 396, 1, cloud(180)),
          G(262, 392, 1.35, chick()),
          G(128, 512, 0.9, flower(true)),
          G(350, 538, 0.7, flower(true)),
          G(520, 512, 0.8, flower(true)),
          G(452, 246, 0.5, butterfly()),
          deco([
            [80, 90, 8], [210, 60, 7], [360, 62, 8, 's'], [540, 60, 7],
            [60, 300, 8, 'h'], [540, 300, 7], [200, 470, 6], [400, 480, 6, 'h'],
          ]),
        ].join('');
      },
    },

    {
      id: 'bear-cake',
      title: '생일 케이크',
      body: function () {
        return [
          G(190, 250, 1.1, bearFull()),
          G(402, 432, 1.25, cake()),
          G(88, 118, 0.62, balloon()),
          G(154, 84, 0.55, balloon()),
          T('M230 70Q390 50 560 64'),
          P('M262 66L288 66L275 96Z'),
          P('M332 62L358 62L345 92Z'),
          P('M402 60L428 60L415 90Z'),
          P('M472 62L498 62L485 92Z'),
          deco([
            [60, 80, 8, 's'], [300, 120, 9, 'h'], [520, 160, 8],
            [540, 300, 9], [60, 330, 8, 'h'], [300, 540, 7], [500, 520, 8, 's'],
            [110, 420, 7], [340, 300, 6],
          ]),
        ].join('');
      },
    },

    {
      id: 'shooting-bear',
      title: '별똥별 곰',
      body: function () {
        return [
          G(150, 168, 0.78, GR(-18, 0, 0, moon(120))),
          G(520, 486, 0.7, planet(44, true)),
          G(330, 548, 1.25, cloud(200)),
          G(330, 424, 1.05, bearHead()),
          G(430, 132, 1, GR(12, 0, 0, shootingStar())),
          G(500, 300, 0.8, GR(-8, 0, 0, shootingStar())),
          G(238, 96, 0.55, GR(20, 0, 0, shootingStar())),
          deco([
            [86, 300, 10], [560, 196, 8], [300, 300, 7, 's'], [112, 470, 8],
            [470, 220, 7, 'h'], [60, 80, 7], [250, 60, 6], [400, 70, 7],
            [540, 380, 6, 'h'], [180, 540, 6],
          ]),
        ].join('');
      },
    },
  ];

  PP.SCENE_STYLE =
    '.cp-region{stroke:#111111;stroke-width:3.2;stroke-linejoin:round;stroke-linecap:round}' +
    '.cp-line{fill:none;stroke:#111111;stroke-width:3.2;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}' +
    '.cp-thin{fill:none;stroke:#111111;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}' +
    '.cp-solid{fill:#111111;stroke:none;pointer-events:none}' +
    '.cp-white{fill:#ffffff;stroke:none;pointer-events:none}' +
    '.cp-bg{stroke:none}';

  PP.buildSceneSVG = function (scene, size) {
    size = size || 600;
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="' + size + '" height="' + size + '" preserveAspectRatio="xMidYMid meet">' +
      '<defs><style><![CDATA[' + PP.SCENE_STYLE + ']]></style></defs>' +
      '<rect class="cp-region cp-bg" width="600" height="600" fill="#ffffff"/>' +
      scene.body() +
      '</svg>';
  };

  PP.sceneThumb = function (scene) {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(PP.buildSceneSVG(scene, 600));
  };

  PP.sceneById = function (id) {
    for (var i = 0; i < PP.CP_SCENES.length; i++) {
      if (PP.CP_SCENES[i].id === id) return PP.CP_SCENES[i];
    }
    return null;
  };
})();
