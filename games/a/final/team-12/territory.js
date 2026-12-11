// territory.js
// 격자(타일) 맵, 이동 경로(트레일), 영역 획득(Flood Fill)을 관리한다.

const TILE = 30;            // 한 타일의 픽셀 크기
const COLS = 30;            // 가로 타일 수
const ROWS = 20;            // 세로 타일 수
const MAP_X = 190;          // 맵 좌상단 x
const MAP_Y = 70;           // 맵 좌상단 y
const MAP_W = COLS * TILE;  // 900
const MAP_H = ROWS * TILE;  // 600

const TILE_EMPTY = 0;   // 아직 소유되지 않은 땅
const TILE_P1 = 1;      // PLAYER 1 소유
const TILE_P2 = 2;      // PLAYER 2 소유
const TILE_PUBLIC = 3;  // 공공 공간 / 공동 정원
const TILE_BARREN = 4;  // 황폐화된 땅
const PATH_P1 = 5;      // PLAYER 1이 긋고 있는 이동 경로
const PATH_P2 = 6;      // PLAYER 2가 긋고 있는 이동 경로

const TOTAL_TILES = COLS * ROWS;

// 시작 영역 (5x4)과 시작 지점
const SPAWNS = {
  p1: { c0: 1, r0: 8, w: 5, h: 4, col: 3, row: 10 },
  p2: { c0: 24, r0: 8, w: 5, h: 4, col: 26, row: 10 },
};

// 시작 지점 주변 3x3은 '홈 코어'로 보호한다. (라운드 시작 시 안전 확보)
const HOME_CORE_RADIUS = 1;
const HOME_CORES = {
  p1: { c: SPAWNS.p1.col, r: SPAWNS.p1.row },
  p2: { c: SPAWNS.p2.col, r: SPAWNS.p2.row },
};

// 처음에는 비어 있는 '마지막 땅' 후보 구역.
// ROUND 3에서 이 구역이 마지막 쟁탈전의 무대가 된다.
const LAST_LAND = { c0: 11, r0: 8, w: 8, h: 4 };
const PUBLIC_BAR_REF = 60; // 공용 공간 게이지 기준(칸)

let tiles = [];      // 현재 타일 상태
let pathBase = [];   // 경로(path) 아래의 원래 타일 (통계 보존용)

function resetBoard() {
  tiles = [];
  pathBase = [];
  for (let r = 0; r < ROWS; r++) {
    const row = [];
    const base = [];
    for (let c = 0; c < COLS; c++) {
      row.push(TILE_EMPTY);
      base.push(-1);
    }
    tiles.push(row);
    pathBase.push(base);
  }

  fillTileRect(SPAWNS.p1.c0, SPAWNS.p1.r0, SPAWNS.p1.w, SPAWNS.p1.h, TILE_P1);
  fillTileRect(SPAWNS.p2.c0, SPAWNS.p2.r0, SPAWNS.p2.w, SPAWNS.p2.h, TILE_P2);
}

function fillTileRect(c0, r0, w, h, type) {
  for (let r = r0; r < r0 + h; r++) {
    for (let c = c0; c < c0 + w; c++) {
      if (inBounds(c, r)) tiles[r][c] = type;
    }
  }
}

function inBounds(c, r) {
  return c >= 0 && r >= 0 && c < COLS && r < ROWS;
}

function getTile(c, r) {
  return inBounds(c, r) ? tiles[r][c] : TILE_PUBLIC;
}

function setTile(c, r, type) {
  if (inBounds(c, r)) tiles[r][c] = type;
}

function isPathType(t) {
  return t === PATH_P1 || t === PATH_P2;
}

function pathTypeFor(playerId) {
  return playerId === 'p1' ? PATH_P1 : PATH_P2;
}

function inHomeCore(c, r, playerId) {
  const h = HOME_CORES[playerId];
  return Math.abs(c - h.c) <= HOME_CORE_RADIUS && Math.abs(r - h.r) <= HOME_CORE_RADIUS;
}

function inAnyHomeCore(c, r) {
  return inHomeCore(c, r, 'p1') || inHomeCore(c, r, 'p2');
}

function inLastLand(c, r, grow = 0) {
  return c >= LAST_LAND.c0 - grow && c < LAST_LAND.c0 + LAST_LAND.w + grow &&
         r >= LAST_LAND.r0 - grow && r < LAST_LAND.r0 + LAST_LAND.h + grow;
}

// ---------------------------------------------------------------- 경로(트레일)

function addTrailCell(p, c, r) {
  if (!inBounds(c, r)) return;
  const prev = tiles[r][c];
  if (isPathType(prev)) return; // 이미 경로 위라면 중복 기록하지 않는다.

  pathBase[r][c] = prev;
  tiles[r][c] = p.pathType;
  p.trail.push({ c, r, prev });
}

function clearTrail(p) {
  for (const cell of p.trail) {
    tiles[cell.r][cell.c] = cell.prev;
    pathBase[cell.r][cell.c] = -1;
  }
  p.trail.length = 0;
}

// 경로를 닫아 영역을 획득한다. 획득한 칸 목록을 반환한다.
function closeTrail(p) {
  if (!p.trail.length) return [];

  const own = p.tileType;

  // 1) 경로를 우선 내 땅으로 칠한다.
  for (const cell of p.trail) {
    tiles[cell.r][cell.c] = own;
    pathBase[cell.r][cell.c] = -1;
  }
  p.trail.length = 0;

  // 2) 맵 바깥에서 시작하는 Flood Fill로 '바깥' 영역을 표시한다.
  const visited = [];
  const queue = [];
  for (let r = 0; r < ROWS; r++) {
    visited.push(new Array(COLS).fill(false));
  }

  const canFlood = (c, r) => {
    const t = tiles[r][c];
    return t !== own && t !== TILE_PUBLIC;
  };

  for (let c = 0; c < COLS; c++) {
    if (canFlood(c, 0)) { visited[0][c] = true; queue.push([c, 0]); }
    if (canFlood(c, ROWS - 1)) { visited[ROWS - 1][c] = true; queue.push([c, ROWS - 1]); }
  }
  for (let r = 0; r < ROWS; r++) {
    if (canFlood(0, r)) { visited[r][0] = true; queue.push([0, r]); }
    if (canFlood(COLS - 1, r)) { visited[r][COLS - 1] = true; queue.push([COLS - 1, r]); }
  }

  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  while (queue.length) {
    const [c, r] = queue.pop();
    for (const [dc, dr] of DIRS) {
      const nc = c + dc;
      const nr = r + dr;
      if (!inBounds(nc, nr) || visited[nr][nc]) continue;
      if (!canFlood(nc, nr)) continue;
      visited[nr][nc] = true;
      queue.push([nc, nr]);
    }
  }

  // 3) 바깥에서 닿지 못한 칸 = 닫힌 영역. 내 땅으로 채운다.
  //    단, 공공 공간 / 다른 플레이어의 경로 / 홈 코어는 보존한다.
  const captured = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (visited[r][c]) continue;
      const t = tiles[r][c];
      if (t === own || t === TILE_PUBLIC || isPathType(t)) continue;
      if (inAnyHomeCore(c, r)) continue;
      tiles[r][c] = own;
      captured.push({ c, r });
    }
  }

  return captured;
}

// 공용 공간을 연결된 덩어리(클러스터)별로 반환한다.
function publicClusters() {
  const seen = [];
  for (let r = 0; r < ROWS; r++) seen.push(new Array(COLS).fill(false));

  const clusters = [];
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (tiles[r][c] !== TILE_PUBLIC || seen[r][c]) continue;

      const queue = [[c, r]];
      seen[r][c] = true;
      let minC = c, maxC = c, minR = r, maxR = r, count = 0;

      while (queue.length) {
        const [cc, rr] = queue.pop();
        count++;
        if (cc < minC) minC = cc;
        if (cc > maxC) maxC = cc;
        if (rr < minR) minR = rr;
        if (rr > maxR) maxR = rr;

        for (const [dc, dr] of DIRS) {
          const nc = cc + dc;
          const nr = rr + dr;
          if (!inBounds(nc, nr) || seen[nr][nc]) continue;
          if (tiles[nr][nc] !== TILE_PUBLIC) continue;
          seen[nr][nc] = true;
          queue.push([nc, nr]);
        }
      }

      clusters.push({ minC, maxC, minR, maxR, count });
    }
  }

  return clusters;
}

// 공용 공간의 현재 범위를 반환한다. (없으면 null)
function publicBounds() {
  let minC = COLS, maxC = -1, minR = ROWS, maxR = -1;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (tiles[r][c] !== TILE_PUBLIC) continue;
      if (c < minC) minC = c;
      if (c > maxC) maxC = c;
      if (r < minR) minR = r;
      if (r > maxR) maxR = r;
    }
  }
  if (maxC < 0) return null;
  return { minC, maxC, minR, maxR };
}

// 두 플레이어의 소유 영역이 맞닿아 있는지 찾는다. (없으면 null)
function findTerritoryContact() {
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (tiles[r][c] !== TILE_P1) continue;
      if (getTile(c + 1, r) === TILE_P2) return { c: c + 1, r };
      if (getTile(c - 1, r) === TILE_P2) return { c: c - 1, r };
      if (getTile(c, r + 1) === TILE_P2) return { c, r: r + 1 };
      if (getTile(c, r - 1) === TILE_P2) return { c, r: r - 1 };
    }
  }
  return null;
}

// 협약 성공: 만난 자리에 공용 공간을 만든다.
function createGardenAt(c, r, w = 4, h = 3) {
  const c0 = Math.max(0, Math.min(COLS - w, c - Math.floor(w / 2)));
  const r0 = Math.max(0, Math.min(ROWS - h, r - Math.floor(h / 2)));

  for (let rr = r0; rr < r0 + h; rr++) {
    for (let cc = c0; cc < c0 + w; cc++) {
      if (!inBounds(cc, rr)) continue;
      if (inAnyHomeCore(cc, rr)) continue;
      if (game.players.some((pl) => pl.col === cc && pl.row === rr)) continue;
      tiles[rr][cc] = TILE_PUBLIC;
      pathBase[rr][cc] = -1;
    }
  }
}

// 소유의 엔딩: 남은 공용 공간마저 개발되어 사라진다.
function developCommons() {
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (tiles[r][c] === TILE_PUBLIC) tiles[r][c] = TILE_BARREN;
    }
  }
}

// 소유의 엔딩: 아무도 차지하지 않은 마지막 땅도 황폐화된다.
function developLastPlot() {
  for (let r = LAST_LAND.r0; r < LAST_LAND.r0 + LAST_LAND.h; r++) {
    for (let c = LAST_LAND.c0; c < LAST_LAND.c0 + LAST_LAND.w; c++) {
      const t = tiles[r][c];
      if (t === TILE_EMPTY || t === TILE_BARREN) tiles[r][c] = TILE_BARREN;
    }
  }
}

// 공존 엔딩: 마지막 땅을 공동 정원으로 만든다.
function makeGarden() {
  for (let r = LAST_LAND.r0; r < LAST_LAND.r0 + LAST_LAND.h; r++) {
    for (let c = LAST_LAND.c0; c < LAST_LAND.c0 + LAST_LAND.w; c++) {
      if (inBounds(c, r)) {
        tiles[r][c] = TILE_PUBLIC;
        pathBase[r][c] = -1;
      }
    }
  }

  // 정원 주변의 빈 땅/황폐한 땅도 공공 공간으로 확장한다.
  for (let r = LAST_LAND.r0 - 1; r <= LAST_LAND.r0 + LAST_LAND.h; r++) {
    for (let c = LAST_LAND.c0 - 1; c <= LAST_LAND.c0 + LAST_LAND.w; c++) {
      if (!inBounds(c, r)) continue;
      const t = tiles[r][c];
      if (t === TILE_EMPTY || t === TILE_BARREN) {
        tiles[r][c] = TILE_PUBLIC;
        pathBase[r][c] = -1;
      }
    }
  }
}

// ---------------------------------------------------------------- 통계

function effectiveTile(c, r) {
  const t = tiles[r][c];
  if (isPathType(t)) {
    const base = pathBase[r][c];
    return base >= 0 && !isPathType(base) ? base : TILE_EMPTY;
  }
  return t;
}

function countTiles() {
  const stats = { p1: 0, p2: 0, public: 0, barren: 0, empty: 0 };

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const t = effectiveTile(c, r);
      if (t === TILE_P1) stats.p1++;
      else if (t === TILE_P2) stats.p2++;
      else if (t === TILE_PUBLIC) stats.public++;
      else if (t === TILE_BARREN) stats.barren++;
      else stats.empty++;
    }
  }

  return stats;
}

function cellCenterX(c) {
  return MAP_X + c * TILE + TILE / 2;
}

function cellCenterY(r) {
  return MAP_Y + r * TILE + TILE / 2;
}
