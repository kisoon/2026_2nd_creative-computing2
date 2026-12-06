/**
 * 8×8 흑백 패턴 10종.
 * test(x, y)가 true인 픽셀만 검정으로 칠하고, 나머지는 투명으로 둔다.
 * 도형은 먼저 흰색으로 채운 뒤 이 패턴을 덮어쓰므로,
 * 투명 픽셀은 자연스럽게 흰색 종이처럼 보인다.
 */
export const PATTERNS = [
  {
    id: 'white',
    name: '화이트',
    test: () => false,
  },
  {
    id: 'gray25',
    name: '25%',
    test: (x, y) => x % 2 === 0 && y % 2 === 0,
  },
  {
    id: 'gray50',
    name: '50% 체커',
    test: (x, y) => (x + y) % 2 === 0,
  },
  {
    id: 'gray75',
    name: '75%',
    test: (x, y) => !(x % 2 === 0 && y % 2 === 0),
  },
  {
    id: 'black',
    name: '블랙',
    test: () => true,
  },
  {
    id: 'horizontal',
    name: '가로줄',
    test: (x, y) => y % 4 < 2,
  },
  {
    id: 'vertical',
    name: '세로줄',
    test: (x, y) => x % 4 < 2,
  },
  {
    id: 'diagFwd',
    name: '대각 /',
    test: (x, y) => (x + y) % 4 < 2,
  },
  {
    id: 'diagBack',
    name: '대각 \\',
    test: (x, y) => (x - y + 8) % 4 < 2,
  },
  {
    id: 'crosshatch',
    name: '크로스해치',
    test: (x, y) => x % 4 < 2 || y % 4 < 2,
  },
];

const tileCache = new Map();

/** 8×8 오프스크린 타일을 만들어 캐시한다. */
function getTile(index) {
  if (tileCache.has(index)) return tileCache.get(index);

  const def = PATTERNS[index] || PATTERNS[0];
  const tile = document.createElement('canvas');
  tile.width = 8;
  tile.height = 8;

  const ctx = tile.getContext('2d');
  ctx.fillStyle = '#000';
  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      if (def.test(x, y)) ctx.fillRect(x, y, 1, 1);
    }
  }

  tileCache.set(index, tile);
  return tile;
}

/** 주어진 2D 컨텍스트에서 사용할 CanvasPattern을 만든다. */
export function createPattern(ctx, index) {
  return ctx.createPattern(getTile(index), 'repeat');
}

/** 8×8 스와치 캔버스에 패턴을 그린다. (CSS로 확대해서 표시) */
export function drawSwatch(canvas, index) {
  const def = PATTERNS[index] || PATTERNS[0];
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 8, 8);
  ctx.fillStyle = '#000';
  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      if (def.test(x, y)) ctx.fillRect(x, y, 1, 1);
    }
  }
}
