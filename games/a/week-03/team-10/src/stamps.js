/* 1비트 도장 스프라이트 8종 */
(function (P) {
  "use strict";

  P.STAMP_LIST = [
    {
      id: "squirrel-face",
      name: "다람쥐 얼굴",
      /* 사용자 스케치 원본 — src/stamp-art.js (177×132) */
      rows: P.STAMP_ART["squirrel-face"],
    },
    {
      id: "squirrel-tail",
      name: "다람쥐 꼬리",
      rows: [
        "................",
        "..........####..",
        "........########",
        ".......#########",
        "......####..####",
        ".....####....###",
        "....####......##",
        "....###.........",
        "...###..........",
        "...###..........",
        "..###...........",
        "..###...........",
        "..####..........",
        "...####.........",
        "....#######.....",
        ".....######.....",
      ],
    },
    {
      id: "acorn",
      name: "도토리",
      rows: [
        "...##...",
        "..####..",
        ".######.",
        "########",
        "##.##.##",
        ".######.",
        "..####..",
        "...##...",
      ],
    },
    {
      id: "leaf",
      name: "나뭇잎",
      rows: [
        "...#....",
        "..###...",
        ".#####..",
        "#######.",
        ".#####..",
        "..###...",
        "...#....",
        "........",
      ],
    },
    {
      id: "mushroom",
      name: "버섯",
      rows: [
        "..####..",
        ".######.",
        "########",
        "########",
        "..####..",
        "..####..",
        "...##...",
        "........",
      ],
    },
    {
      id: "star",
      name: "별",
      rows: [
        "...#....",
        "..###...",
        "#######.",
        ".#####..",
        "..###...",
        ".##.##..",
        ".#...#..",
        "........",
      ],
    },
    {
      id: "heart",
      name: "하트",
      rows: [
        ".##..##.",
        "########",
        "########",
        "########",
        ".######.",
        "..####..",
        "...##...",
        "........",
      ],
    },
    {
      id: "sparkle",
      name: "반짝임",
      rows: [
        "...#....",
        "...#....",
        "..###...",
        "#######.",
        "..###...",
        "...#....",
        "........",
        "........",
      ],
    },
  ];

  P.STAMP_MAP = {};
  P.STAMP_LIST.forEach(function (s) {
    P.STAMP_MAP[s.id] = s;
  });

  var cache = {};

  P.stampSize = function (id) {
    var s = P.STAMP_MAP[id] || P.STAMP_MAP["squirrel-face"];
    return { w: s.rows[0].length, h: s.rows.length };
  };

  P.stampCanvas = function (id, scale, ink, flipX) {
    var s = P.STAMP_MAP[id] || P.STAMP_MAP["squirrel-face"];
    var key = [id, scale, ink, flipX ? 1 : 0].join("|");
    if (cache[key]) return cache[key];

    var rows = s.rows;
    var cols = rows[0].length;
    var c = P.createCanvas(cols * scale, rows.length * scale);
    var ctx = c.getContext("2d");
    ctx.fillStyle = ink;
    for (var y = 0; y < rows.length; y++) {
      for (var x = 0; x < cols; x++) {
        if (rows[y].charAt(x) !== "#") continue;
        var dx = flipX ? cols - 1 - x : x;
        ctx.fillRect(dx * scale, y * scale, scale, scale);
      }
    }
    cache[key] = c;
    return c;
  };

  /* 도장 바 썸네일 — 원본 비율 유지, 큰 스케치는 부드럽게 축소 */
  P.stampThumbnail = function (id, ink, box) {
    var size = P.stampSize(id);
    var sprite = P.stampCanvas(id, 1, ink, false);
    var c = P.createCanvas(box, box);
    var ctx = c.getContext("2d");
    var scale = Math.min(box / size.w, box / size.h);
    var w = Math.max(1, Math.round(size.w * scale));
    var h = Math.max(1, Math.round(size.h * scale));
    ctx.imageSmoothingEnabled = size.w > 40 || size.h > 40;
    ctx.drawImage(sprite, Math.floor((box - w) / 2), Math.floor((box - h) / 2), w, h);
    return c;
  };

  P.drawStamp = function (ctx, id, scale, cx, cy, flipX) {
    var size = P.stampSize(id);
    var w = size.w * scale;
    var h = size.h * scale;
    var x = Math.round(cx - w / 2);
    var y = Math.round(cy - h / 2);
    var sprite = P.stampCanvas(id, scale, P.state.ink, flipX);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(sprite, x, y);
    return { x: x, y: y, w: w, h: h };
  };
})(window.Pico = window.Pico || {});
