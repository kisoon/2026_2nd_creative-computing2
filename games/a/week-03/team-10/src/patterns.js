/* 8×8 심리스 칠 패턴 10종 */
(function (P) {
  "use strict";

  P.PATTERN_LIST = [
    {
      id: "solid",
      name: "단색",
      rows: [
        "########",
        "########",
        "########",
        "########",
        "########",
        "########",
        "########",
        "########",
      ],
    },
    {
      id: "dot25",
      name: "도트 25%",
      rows: [
        "#...#...",
        "........",
        "..#...#.",
        "........",
        "#...#...",
        "........",
        "..#...#.",
        "........",
      ],
    },
    {
      id: "dot50",
      name: "도트 50%",
      rows: [
        "#.#.#.#.",
        ".#.#.#.#",
        "#.#.#.#.",
        ".#.#.#.#",
        "#.#.#.#.",
        ".#.#.#.#",
        "#.#.#.#.",
        ".#.#.#.#",
      ],
    },
    {
      id: "hline",
      name: "가로줄",
      rows: [
        "########",
        "........",
        "########",
        "........",
        "########",
        "........",
        "########",
        "........",
      ],
    },
    {
      id: "vline",
      name: "세로줄",
      rows: [
        "#.#.#.#.",
        "#.#.#.#.",
        "#.#.#.#.",
        "#.#.#.#.",
        "#.#.#.#.",
        "#.#.#.#.",
        "#.#.#.#.",
        "#.#.#.#.",
      ],
    },
    {
      id: "diag",
      name: "대각선",
      rows: [
        "#...#...",
        ".#...#..",
        "..#...#.",
        "...#...#",
        "#...#...",
        ".#...#..",
        "..#...#.",
        "...#...#",
      ],
    },
    {
      id: "cross",
      name: "십자 해치",
      rows: [
        "########",
        "#...#...",
        "#...#...",
        "#...#...",
        "########",
        "#...#...",
        "#...#...",
        "#...#...",
      ],
    },
    {
      id: "basket",
      name: "바스켓",
      rows: [
        "##..##..",
        "##..##..",
        "..##..##",
        "..##..##",
        "##..##..",
        "##..##..",
        "..##..##",
        "..##..##",
      ],
    },
    {
      id: "squirrel",
      name: "다람쥐 무늬 (발자국)",
      rows: [
        ".#.#.#..",
        ".#.#.#..",
        "........",
        "..####..",
        ".######.",
        ".######.",
        "..####..",
        "........",
      ],
    },
    {
      id: "tail",
      name: "다람쥐 꼬리 (소용돌이)",
      rows: [
        "..####..",
        ".#....#.",
        "#...##..",
        "#..#....",
        "#...##..",
        ".#....#.",
        "..####..",
        "........",
      ],
    },
  ];

  P.PATTERN_MAP = {};
  P.PATTERN_LIST.forEach(function (item) {
    P.PATTERN_MAP[item.id] = item;
  });

  P.patternBit = function (id, x, y) {
    var p = P.PATTERN_MAP[id];
    if (!p || id === "solid") return true;
    var row = p.rows[((y % 8) + 8) % 8];
    return row.charAt(((x % 8) + 8) % 8) === "#";
  };

  P.patternCanvas = function (id, ink, paper, scale) {
    var p = P.PATTERN_MAP[id] || P.PATTERN_MAP.solid;
    var s = scale || 4;
    var c = P.createCanvas(8 * s, 8 * s);
    var ctx = c.getContext("2d");
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = ink;
    for (var y = 0; y < 8; y++) {
      for (var x = 0; x < 8; x++) {
        if (p.rows[y].charAt(x) === "#") {
          ctx.fillRect(x * s, y * s, s, s);
        }
      }
    }
    return c;
  };
})(window.Pico = window.Pico || {});
