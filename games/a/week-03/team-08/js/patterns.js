// PicoPaint — 8×8 one-bit fill patterns.
// Each row is an 8-character string: "X" = black, "." = white.

export const PATTERNS = [
  {
    id: 'white',
    label: '흰색',
    rows: [
      '........', '........', '........', '........',
      '........', '........', '........', '........',
    ],
  },
  {
    id: 'black',
    label: '검정',
    rows: [
      'XXXXXXXX', 'XXXXXXXX', 'XXXXXXXX', 'XXXXXXXX',
      'XXXXXXXX', 'XXXXXXXX', 'XXXXXXXX', 'XXXXXXXX',
    ],
  },
  {
    id: 'gray25',
    label: '회색 25%',
    rows: [
      'XX..XX..', 'XX..XX..', '........', '........',
      'XX..XX..', 'XX..XX..', '........', '........',
    ],
  },
  {
    id: 'gray50',
    label: '회색 50%',
    rows: [
      'X.X.X.X.', '.X.X.X.X', 'X.X.X.X.', '.X.X.X.X',
      'X.X.X.X.', '.X.X.X.X', 'X.X.X.X.', '.X.X.X.X',
    ],
  },
  {
    id: 'gray75',
    label: '회색 75%',
    rows: [
      'XXX.XXX.', 'XXX.XXX.', 'XXX.XXX.', 'XXX.XXX.',
      'XXX.XXX.', 'XXX.XXX.', 'XXX.XXX.', 'XXX.XXX.',
    ],
  },
  {
    id: 'vlines',
    label: '세로줄',
    rows: [
      'X...X...', 'X...X...', 'X...X...', 'X...X...',
      'X...X...', 'X...X...', 'X...X...', 'X...X...',
    ],
  },
  {
    id: 'hlines',
    label: '가로줄',
    rows: [
      'XXXXXXXX', '........', '........', '........',
      'XXXXXXXX', '........', '........', '........',
    ],
  },
  {
    id: 'diagonal',
    label: '대각선',
    rows: [
      'X.......', '.X......', '..X.....', '...X....',
      '....X...', '.....X..', '......X.', '.......X',
    ],
  },
  {
    id: 'dots',
    label: '도트',
    rows: [
      'X...X...', '........', '........', '........',
      'X...X...', '........', '........', '........',
    ],
  },
  {
    id: 'bigcheck',
    label: '체크(굵게)',
    rows: [
      'XXXX....', 'XXXX....', 'XXXX....', 'XXXX....',
      '....XXXX', '....XXXX', '....XXXX', '....XXXX',
    ],
  },
];

const byId = new Map();

for (const pattern of PATTERNS) {
  const bits = new Uint8Array(64);
  pattern.rows.forEach((row, y) => {
    for (let x = 0; x < 8; x += 1) {
      bits[y * 8 + x] = row[x] === 'X' ? 1 : 0;
    }
  });
  byId.set(pattern.id, { ...pattern, bits });
}

export function getPattern(id) {
  return byId.get(id) || byId.get('black');
}

// Pattern coordinates are anchored to the canvas origin so adjacent fills line up.
export function patternBlack(id, x, y) {
  const px = ((x % 8) + 8) % 8;
  const py = ((y % 8) + 8) % 8;
  return getPattern(id).bits[py * 8 + px] === 1;
}

export function patternDataURL(id) {
  const canvas = document.createElement('canvas');
  canvas.width = 8;
  canvas.height = 8;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(8, 8);
  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      const i = (y * 8 + x) * 4;
      const v = patternBlack(id, x, y) ? 0 : 255;
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL();
}
