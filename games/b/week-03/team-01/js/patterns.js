// PicoPaint - 8x8 1-bit fill patterns
// rows: 8 strings of 8 chars, '1' = black, '0' = white.
// Pattern origin is always canvas (0, 0), not the fill region.

export const PATTERNS = [
  {
    id: 'white',
    name: '비움',
    rows: [
      '00000000', '00000000', '00000000', '00000000',
      '00000000', '00000000', '00000000', '00000000',
    ],
  },
  {
    id: 'black',
    name: '단색',
    rows: [
      '11111111', '11111111', '11111111', '11111111',
      '11111111', '11111111', '11111111', '11111111',
    ],
  },
  {
    id: 'gray75',
    name: '75%',
    rows: [
      '11101110', '11101110', '11101110', '11101110',
      '11101110', '11101110', '11101110', '11101110',
    ],
  },
  {
    id: 'gray50',
    name: '50%',
    rows: [
      '10101010', '01010101', '10101010', '01010101',
      '10101010', '01010101', '10101010', '01010101',
    ],
  },
  {
    id: 'gray25',
    name: '25%',
    rows: [
      '10001000', '00100010', '10001000', '00100010',
      '10001000', '00100010', '10001000', '00100010',
    ],
  },
  {
    id: 'vline',
    name: '세로줄',
    rows: [
      '10001000', '10001000', '10001000', '10001000',
      '10001000', '10001000', '10001000', '10001000',
    ],
  },
  {
    id: 'hline',
    name: '가로줄',
    rows: [
      '11111111', '00000000', '00000000', '00000000',
      '11111111', '00000000', '00000000', '00000000',
    ],
  },
  {
    id: 'diag',
    name: '대각선',
    rows: [
      '10000000', '01000000', '00100000', '00010000',
      '00001000', '00000100', '00000010', '00000001',
    ],
  },
  {
    id: 'dots',
    name: '점',
    rows: [
      '10001000', '00000000', '00000000', '00000000',
      '00000000', '00000000', '00000000', '10001000',
    ],
  },
  {
    id: 'checker4',
    name: '큰 체커',
    rows: [
      '11001100', '11001100', '00110011', '00110011',
      '11001100', '11001100', '00110011', '00110011',
    ],
  },
];

// Pre-compute numeric bit tiles for fast lookup.
for (const pattern of PATTERNS) {
  pattern.bits = pattern.rows.map((row) =>
    Array.from(row, (ch) => (ch === '1' ? 1 : 0)),
  );
}

const BY_ID = new Map(PATTERNS.map((pattern) => [pattern.id, pattern]));

export function getPattern(id) {
  return BY_ID.get(id) ?? BY_ID.get('black');
}

export function patternValue(pattern, x, y) {
  return pattern.bits[y & 7][x & 7];
}
