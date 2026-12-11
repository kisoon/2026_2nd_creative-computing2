// environment.js
// 도시 환경(녹지, 황폐화, 공공 공간) 변화를 관리한다.
// 개인 소유 비율이 높아질수록 도시가 메말라간다.

const environment = {
  green: 1,       // 녹지 비율 0~1
  blight: 0,      // 황폐화 정도 0~1
  ratio: 0,       // 개인 소유 비율 0~1
  publicLoss: 0,  // 공동 공간 감소 정도 0~1
  lowMark: false, // 40% 임계값 적용 여부
  midMark: false, // 60% 임계값 적용 여부
  highMark: false, // 80% 임계값 적용 여부
  notice: '',
  noticeAt: -9999
};

function resetEnvironment() {
  environment.green = 1;
  environment.blight = 0;
  environment.ratio = 0;
  environment.publicLoss = 0;
  environment.lowMark = false;
  environment.midMark = false;
  environment.highMark = false;
  environment.notice = '';
  environment.noticeAt = -9999;
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function updateEnvironment(stats, dt) {
  const ratio = (stats.p1 + stats.p2) / TOTAL_TILES;
  environment.ratio = ratio;

  const stage = game.roundIndex; // 0,1,2
  const stageGreen = 1 - stage * 0.28;
  const stageBlight = stage * 0.16;

  // 스테이지가 넘어갈수록 기본적으로 어두워지고, 개인 소유가 늘수록 더 황폐해진다.
  const targetGreen = Math.max(0.06, stageGreen - ratio * 0.42);
  const targetBlight = Math.min(1, stageBlight + Math.max(0, ratio - 0.35) * 0.7);

  const smooth = 1 - Math.exp(-dt / 500);
  environment.green += (targetGreen - environment.green) * smooth;
  environment.blight += (targetBlight - environment.blight) * smooth;
  environment.publicLoss = Math.max(0, 1 - stats.public / PUBLIC_BAR_REF);

  // 개인 소유가 늘어날 때 도시 환경 경고
  if (ratio >= 0.6 && !environment.midMark) {
    environment.midMark = true;
    setEnvironmentNotice('도시의 녹지가 사라지고 있습니다 · 회색 건물이 늘어납니다.');
    blightPatch(0.10);
  }
  if (ratio >= 0.8 && !environment.highMark) {
    environment.highMark = true;
    setEnvironmentNotice('도시가 거의 개발되었습니다 · 숨 쉴 공간이 줄어듭니다.');
    blightPatch(0.16);
  }
}

function setEnvironmentNotice(text) {
  environment.notice = text;
  environment.noticeAt = frameCount;
}

// 빈 땅 일부를 황폐화된 땅으로 바꾼다. (홈 코어와 마지막 땅은 보호)
function blightPatch(fraction) {
  const candidates = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (tiles[r][c] !== TILE_EMPTY) continue;
      if (inAnyHomeCore(c, r) || inLastLand(c, r)) continue;
      const h = (c * 37 + r * 17 + c * r * 3) % 101;
      candidates.push({ c, r, h });
    }
  }

  candidates.sort((a, b) => a.h - b.h);
  const count = Math.floor(candidates.length * fraction);
  for (let i = 0; i < count; i++) {
    tiles[candidates[i].r][candidates[i].c] = TILE_BARREN;
  }
}

function environmentScore() {
  return Math.round(environment.green * 100);
}
