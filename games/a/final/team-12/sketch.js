// sketch.js
// 게임 초기화, 화면 렌더링, 전체 실행을 담당한다.

const FONT_STACK = "'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans KR', sans-serif";

const COLOR_BG = '#bfe9ff';
const COLOR_PANEL = '#fff9ea';
const COLOR_TEXT = '#2f3d5c';
const COLOR_MUTED = '#7b8aa3';
const COLOR_YELLOW = '#ffb703';
const COLOR_ORANGE = '#e07b00';
const COLOR_P1 = '#3f8cff';
const COLOR_P2 = '#ff6b6b';
const COLOR_GREEN = '#3fbf73';

function setup() {
  const c = createCanvas(CANVAS_W, CANVAS_H);
  c.parent('game');
  pixelDensity(1);
  noSmooth();
  textFont(FONT_STACK);

  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);
  window.addEventListener('blur', clearHeldKeys);

  initGame();
}

function clearHeldKeys() {
  for (const p of game.players) p.held.length = 0;
}

function draw() {
  const dt = Math.min(deltaTime || 16, 48);
  updateGame(dt);
  renderGame();
}

function renderGame() {
  background(COLOR_BG);
  drawTopBar();
  drawMap();
  drawEnvironmentNotice();
  drawCaptureFlash();
  drawPlayers();
  drawPlayerPanels();
  drawBottomBar();
  drawStageMood();
  drawR3Hint();
  drawToast();
  drawOverlays();
}

function drawStageMood() {
  if (game.state === GAME_STATE.INTRO) return;
  if (game.state === GAME_STATE.ENDING) return;

  let a = 0;
  if (game.roundIndex === 1) a = 58;
  else if (game.roundIndex === 2) a = 112;
  a += environment.blight * 20;
  if (a <= 0) return;

  noStroke();
  fill(30, 28, 44, a);
  rect(0, 0, CANVAS_W, CANVAS_H);
}

// ---------------------------------------------------------------- 상단 바

function drawTopBar() {
  noStroke();
  fill(COLOR_PANEL);
  rect(0, 0, CANVAS_W, 64);
  fill(COLOR_P1);
  rect(0, 62, CANVAS_W / 2, 2);
  fill(COLOR_P2);
  rect(CANVAS_W / 2, 62, CANVAS_W / 2, 2);

  textAlign(LEFT, CENTER);
  textStyle(BOLD);
  textSize(21);
  fill(COLOR_TEXT);
  text('LAND : 누구의 땅인가?', 24, 24);

  const round = ROUNDS[game.roundIndex];
  textStyle(NORMAL);
  textSize(11);
  fill(COLOR_MUTED);
  text(`2P LOCAL ARCADE  ·  ROUND ${round.no}  ·  ${round.name}`, 24, 45);

  // 라운드 진행 점
  for (let i = 0; i < ROUNDS.length; i++) {
    fill(i <= game.roundIndex ? COLOR_YELLOW : '#2a3040');
    ellipse(330 + i * 16, 46, 7, 7);
  }

  // 색상 범례
  const legend = [
    [COLOR_P1, 'P1 땅'],
    [COLOR_P2, 'P2 땅'],
    ['#5fd68a', '공용'],
    ['#b08a58', '황폐'],
  ];
  let lx = 408;
  textAlign(LEFT, CENTER);
  textStyle(NORMAL);
  textSize(9);
  for (const [col, name] of legend) {
    fill(col);
    rect(lx, 42, 7, 7);
    fill(COLOR_MUTED);
    text(name, lx + 11, 46);
    lx += 56;
  }

  textAlign(RIGHT, CENTER);
  textStyle(BOLD);
  textSize(26);
  fill(COLOR_ORANGE);

  let timeText = formatTime(game.timeLeft);
  let timeLabel = '남은 시간';
  if (game.state === GAME_STATE.PACT && game.pact) {
    timeText = formatTime(game.pact.timer / 1000);
    timeLabel = '협약 시간';
  } else if (game.state === GAME_STATE.FINAL_CHOICE) {
    timeText = formatTime(game.finalTimer / 1000);
    timeLabel = '선택 시간';
  } else if (game.state === GAME_STATE.ENDING) {
    timeText = 'END';
    timeLabel = 'ENDING';
  }

  text(timeText, CANVAS_W - 26, 22);

  textStyle(NORMAL);
  textSize(10);
  fill(COLOR_MUTED);
  text(timeLabel, CANVAS_W - 26, 46);
}

// ---------------------------------------------------------------- 맵

function drawMap() {
  noStroke();
  fill('#e8f6ff');
  rect(MAP_X - 8, MAP_Y - 8, MAP_W + 16, MAP_H + 16, 10);

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const x = MAP_X + c * TILE;
      const y = MAP_Y + r * TILE;
      const t = tiles[r][c];

      if (t === TILE_P1 || t === TILE_P2) {
        const isP1 = t === TILE_P1;
        fill(isP1 ? '#4d9bff' : '#ff7b7b');
        rect(x, y, TILE, TILE);

        // 도시 구획(도로) 느낌
        fill(0, 0, 0, 24);
        rect(x, y + TILE - 3, TILE, 3);
        rect(x + TILE - 3, y, 3, TILE);

        drawOwnedDecor(c, r, x, y, isP1);
        fill(255, 255, 255, 40);
        rect(x, y, TILE, 2);
      } else if (t === TILE_PUBLIC) {
        fill('#5fd68a');
        rect(x, y, TILE, TILE);
        drawGardenDecor(c, r, x, y);
      } else if (t === TILE_BARREN) {
        fill('#b08a58');
        rect(x, y, TILE, TILE);

        const bh = (c * 19 + r * 23) % 100;

        // 마른 흙 / 갈라진 땅
        fill('#96754a');
        rect(x + 2, y + 21, TILE - 4, 7);
        fill('#765a38');
        let cx2 = x + 5 + (bh % 6);
        let cy2 = y + 6 + (bh % 8);
        rect(cx2, cy2, 7, 2);
        rect(cx2 + 5, cy2 + 2, 2, 5);
        rect(cx2 - 3, cy2 + 5, 5, 2);
        rect(x + 20, y + 18, 6, 2);
        rect(x + 18, y + 20, 2, 4);

        if (bh < 42) {
          // 죽은 나무
          fill('#5e4428');
          rect(x + 13, y + 10, 2, 11);
          rect(x + 13, y + 12, 6, 2);
          rect(x + 13, y + 16, 5, 2);
          fill('#57402a');
          rect(x + 11, y + 21, 8, 2);
        }
      } else if (t === PATH_P1 || t === PATH_P2) {
        const isP1 = t === PATH_P1;
        const base = isP1 ? '#7fa4ff' : '#ff9a9a';
        const dark = isP1 ? '#4a78dd' : '#dd5555';
        const light = isP1 ? '#a9c6ff' : '#ffc0c0';

        // 공사 중인 땅: 줄무늬 + 측량 마커
        fill(base);
        rect(x, y, TILE, TILE);
        fill(dark);
        for (let yy = 0; yy < TILE; yy += 7) {
          rect(x, y + yy, TILE, 2);
        }
        fill(light);
        rect(x + 3, y + 3, 4, 4);
        rect(x + TILE - 7, y + TILE - 7, 4, 4);
        // 공사 콘
        fill('#ff9f43');
        rect(x + 14, y + 21, 2, 4);
        rect(x + 13, y + 18, 4, 3);
        fill('#ffd166');
        rect(x + 14, y + 19, 2, 1);
      } else {
        fill((c + r) % 2 === 0 ? '#8fd35f' : '#83cc55');
        rect(x, y, TILE, TILE);

        const treeChance = environment.green * 0.11;
        const h = (c * 31 + r * 17 + c * r * 7) % 100 / 100;
        if (h < treeChance) {
          drawTree(x, y);
        } else if (h > 0.9) {
          // 작은 풀/꽃 픽셀
          const flower = (c * 7 + r * 13) % 3 === 0;
          fill(flower ? '#fff2a8' : '#5fae4a');
          rect(x + 12, y + 22, 6, 2);
          rect(x + 15, y + 20, 2, 2);
        }
      }
    }
  }

  // 그리드
  stroke(255, 255, 255, 55);
  strokeWeight(1);
  for (let c = 0; c <= COLS; c++) {
    line(MAP_X + c * TILE, MAP_Y, MAP_X + c * TILE, MAP_Y + MAP_H);
  }
  for (let r = 0; r <= ROWS; r++) {
    line(MAP_X, MAP_Y + r * TILE, MAP_X + MAP_W, MAP_Y + r * TILE);
  }
  noStroke();

  // 홈 코어 (픽셀 코너 브래킷)
  for (const id of ['p1', 'p2']) {
    const core = HOME_CORES[id];
    const x = MAP_X + (core.c - HOME_CORE_RADIUS) * TILE;
    const y = MAP_Y + (core.r - HOME_CORE_RADIUS) * TILE;
    const s = TILE * (HOME_CORE_RADIUS * 2 + 1);
    const col = id === 'p1' ? '#eaf3ff' : '#fff0f0';
    const len = 10;
    const t = 2;

    fill(col);
    rect(x + 1, y + 1, len, t);
    rect(x + 1, y + 1, t, len);
    rect(x + s - len - 1, y + 1, len, t);
    rect(x + s - t - 1, y + 1, t, len);
    rect(x + 1, y + s - t - 1, len, t);
    rect(x + 1, y + s - len - 1, t, len);
    rect(x + s - len - 1, y + s - t - 1, len, t);
    rect(x + s - t - 1, y + s - len - 1, t, len);
  }

  // 도시 황폐화 오버레이
  if (environment.blight > 0.01) {
    fill(80, 74, 70, 100 * environment.blight);
    rect(MAP_X, MAP_Y, MAP_W, MAP_H);

    for (let i = 0; i < 4; i++) {
      const sx = MAP_X + 80 + i * 210;
      const sy = MAP_Y + 40 + (i % 2) * 60;
      fill(130, 126, 120, 18 * environment.blight);
      ellipse(sx + Math.sin(frameCount * 0.01 + i) * 12, sy, 90, 34);
    }
  }

  // 맵 테두리
  stroke('#ffffff');
  strokeWeight(4);
  noFill();
  rect(MAP_X - 4, MAP_Y - 4, MAP_W + 8, MAP_H + 8, 8);
  noStroke();

  // 마지막 땅 / 공용 공간 시각화
  drawFinalPlot();
  drawCommonsArea();
}

function drawOwnedDecor(c, r, x, y, isP1) {
  const h = (c * 13 + r * 29 + c * r * 5) % 100;
  const dark = isP1 ? '#2f6fd0' : '#d64b4b';
  const mid = isP1 ? '#3f86e0' : '#e86262';
  const light = isP1 ? '#bcd9ff' : '#ffc0c0';

  if (h < 56) {
    // 개발된 빌딩 (높이/폭/위치를 조금씩 다르게)
    const bh = 12 + ((h * 7) % 8);
    const bw = 12 + ((h * 3) % 7);
    const bx = x + 6 + ((h * 5) % 4);
    const by = y + 26 - bh;

    fill(dark);
    rect(bx, by, bw, bh);
    fill(mid);
    rect(bx + 2, by + 2, bw - 4, bh - 4);
    fill(light);
    rect(bx - 1, by - 2, bw + 2, 3);

    fill('#1a2233');
    const rows = Math.max(1, Math.floor((bh - 4) / 5));
    for (let rr = 0; rr < rows; rr++) {
      rect(bx + 3, by + 4 + rr * 5, 2, 2);
      rect(bx + bw - 5, by + 4 + rr * 5, 2, 2);
    }

    // 옥상 안테나 / 물탱크
    if (h % 5 === 0) {
      fill(light);
      rect(bx + 2, by - 7, 2, 6);
      rect(bx + 1, by - 8, 4, 2);
    }
  } else if (h < 66) {
    // 개발 중인 크레인
    fill(dark);
    rect(x + 13, y + 4, 2, 20);
    rect(x + 7, y + 4, 12, 2);
    rect(x + 7, y + 6, 2, 7);
    fill(light);
    rect(x + 6, y + 13, 4, 4);
    fill('#ffd166');
    rect(x + 12, y + 2, 3, 2);
  } else if (h < 74) {
    // 가로수 / 작은 광장
    fill(dark);
    rect(x + 6, y + 19, 18, 5);
    fill('#2f7d58');
    rect(x + 14, y + 11, 3, 8);
    rect(x + 11, y + 8, 9, 5);
    fill('#63c78d');
    rect(x + 13, y + 9, 4, 3);
  } else {
    // 포장된 필지 + 컨테이너
    fill(dark);
    rect(x + 5, y + 13, 20, 10);
    fill(light);
    rect(x + 7, y + 15, 6, 3);
    rect(x + 15, y + 15, 6, 3);
    fill('#1a2233');
    rect(x + 8, y + 19, 16, 2);
  }
}

function drawGardenDecor(c, r, x, y) {
  const h = (c * 23 + r * 11 + c * r * 7) % 100;

  // 잔디 결
  fill('#34956a');
  rect(x + 2, y + 22, 26, 6);

  if (h < 34) {
    // 픽셀 꽃
    const petal = h < 17 ? '#ffe3ef' : '#ffd166';
    fill('#2f7d58');
    rect(x + 14, y + 17, 2, 6);
    fill(petal);
    rect(x + 12, y + 14, 2, 2);
    rect(x + 16, y + 14, 2, 2);
    rect(x + 14, y + 12, 2, 2);
    rect(x + 14, y + 16, 2, 2);
    fill('#fff6d8');
    rect(x + 14, y + 14, 2, 2);
  } else if (h < 52) {
    // 새싹/풀
    fill('#56c78f');
    rect(x + 12, y + 16, 2, 6);
    rect(x + 14, y + 14, 2, 3);
    rect(x + 10, y + 15, 2, 3);
  } else if (h < 64) {
    // 벤치
    fill('#7a5231');
    rect(x + 10, y + 16, 10, 3);
    rect(x + 10, y + 19, 2, 4);
    rect(x + 18, y + 19, 2, 4);
    fill('#9b6b40');
    rect(x + 11, y + 14, 8, 2);
  } else if (h < 78) {
    // 산책로
    fill('#8fd3b0');
    rect(x + 4, y + 13, 22, 5);
    fill('#b8eccd');
    rect(x + 6, y + 14, 6, 2);
    rect(x + 16, y + 14, 6, 2);
  }
}

function drawTree(x, y) {
  noStroke();

  // 픽셀 나무 (그루터기 → 잎 → 하이라이트)
  fill('#7a5a34');
  rect(x + 13, y + 19, 4, 7);
  fill(environment.green > 0.5 ? '#2f9e5e' : '#5c7d57');
  rect(x + 9, y + 13, 12, 7);
  rect(x + 11, y + 10, 8, 5);
  fill(environment.green > 0.5 ? '#41b86f' : '#6c8a63');
  rect(x + 7, y + 15, 16, 5);
  fill(environment.green > 0.5 ? '#7fe0a0' : '#8ba882');
  rect(x + 11, y + 11, 4, 3);
  rect(x + 17, y + 14, 3, 2);
}

function drawFinalPlot() {
  if (game.roundIndex !== ROUNDS.length - 1) return;
  if (game.state === GAME_STATE.ENDING) return;

  const x = MAP_X + LAST_LAND.c0 * TILE;
  const y = MAP_Y + LAST_LAND.r0 * TILE;
  const w = LAST_LAND.w * TILE;
  const h = LAST_LAND.h * TILE;
  const pulse = (Math.sin(frameCount * 0.08) + 1) / 2;
  const strong = game.state === GAME_STATE.FINAL_CHOICE ? 1 : 0.6;

  noStroke();
  fill(255, 206, 84, 10 + pulse * 18 * strong);
  rect(x, y, w, h);

  // 픽셀 점선 테두리
  fill(255, 183, 3);
  for (let px = x; px < x + w; px += 12) {
    rect(px, y, 6, 3);
    rect(px, y + h - 3, 6, 3);
  }
  for (let py = y; py < y + h; py += 12) {
    rect(x, py, 3, 6);
    rect(x + w - 3, py, 3, 6);
  }

  // 라벨
  const cx = x + w / 2;
  fill(255, 253, 247, 235);
  rect(cx - 76, y - 27, 152, 23, 7);

  textAlign(CENTER, CENTER);
  textStyle(BOLD);
  textSize(11);
  fill(COLOR_ORANGE);
  text('마지막 땅', cx, y - 15);
}

function drawCommonsArea() {
  const clusters = publicClusters();
  if (!clusters.length) return;

  const shared = game.state === GAME_STATE.ENDING && game.ending === 'B';
  const rail = shared ? '#1f8a57' : '#1e7f52';
  const labelCol = shared ? '#1f8a57' : '#1e7f52';

  for (const b of clusters) {
    const x = MAP_X + b.minC * TILE;
    const y = MAP_Y + b.minR * TILE;
    const w = (b.maxC - b.minC + 1) * TILE;
    const h = (b.maxR - b.minR + 1) * TILE;

    noStroke();
    fill(255, 255, 255, 30);
    rect(x, y, w, h);

    // 중앙 분수대
    if (w >= 60 && h >= 60 && b.count >= 8) {
      const fx = x + w / 2;
      const fy = y + h / 2;
      fill('#2f9e5e');
      rect(fx - 15, fy - 15, 30, 30);
      fill('#a8ecc4');
      rect(fx - 12, fy - 12, 24, 24);
      fill('#7fd3ff');
      rect(fx - 9, fy - 9, 18, 18);
      fill('#d8f4ff');
      rect(fx - 5, fy - 5, 8, 8);
      fill('#ffffff');
      rect(fx - 2, fy - 6, 3, 3);
    }

    // 울타리
    fill(rail);
    rect(x, y, w, 2);
    rect(x, y + h - 2, w, 2);
    rect(x, y, 2, h);
    rect(x + w - 2, y, 2, h);

    for (let px = x + 6; px < x + w - 4; px += 12) {
      rect(px, y - 2, 2, 6);
      rect(px, y + h - 4, 2, 6);
    }

    if (b.count < 6) continue;

    // 라벨
    const label = shared ? '공동 정원' : '공용 공간';
    const sub = shared ? '모두의 땅' : '협약으로 만든 땅';
    const chipW = 176;
    const cx = x + w / 2;
    const labelY = Math.max(MAP_Y + 6, y - 27);

    fill(255, 253, 247, 235);
    rect(cx - chipW / 2, labelY, chipW, 23, 7);

    textAlign(CENTER, CENTER);
    textStyle(BOLD);
    textSize(11);
    fill(labelCol);
    text(label, cx - 30, labelY + 11);

    textStyle(NORMAL);
    textSize(9);
    fill('#6d9c84');
    text(sub, cx + 44, labelY + 11);
  }
}

function drawEnvironmentNotice() {
  if (!environment.notice) return;
  const age = frameCount - environment.noticeAt;
  if (age < 0 || age > 280) return;

  const alpha = age < 220 ? 1 : 1 - (age - 220) / 60;
  const w = 600;
  const h = 32;
  const x = MAP_X + (MAP_W - w) / 2;
  const y = MAP_Y + 10;

  noStroke();
  fill(10, 12, 18, 210 * alpha);
  rect(x, y, w, h, 9);

  textAlign(CENTER, CENTER);
  textStyle(BOLD);
  textSize(12);
  fill(255, 209, 102, 240 * alpha);
  text(environment.notice, MAP_X + MAP_W / 2, y + h / 2);
}

function drawCaptureFlash() {
  if (!game.captureFlash) return;
  const f = game.captureFlash;
  const flash = Math.max(0, 1 - f.t / 300);
  const spark = Math.max(0, 1 - f.t / 560);

  noStroke();
  if (flash > 0) {
    fill(255, 255, 255, 100 * flash);
    for (const cell of f.cells) {
      rect(MAP_X + cell.c * TILE, MAP_Y + cell.r * TILE, TILE, TILE);
    }
  }

  // 개발/공사 중인 땅에 튀는 픽셀
  if (spark > 0) {
    fill(255, 209, 102, 210 * spark);
    for (let i = 0; i < f.cells.length; i += 2) {
      const cell = f.cells[i];
      const h = (cell.c * 7 + cell.r * 11) % 5;
      const x = MAP_X + cell.c * TILE + 4 + h * 4;
      const y = MAP_Y + cell.r * TILE + 5 + ((h * 3) % 4) * 5;
      rect(x, y, 2, 2);
    }
  }

  if (game.lastCapture && game.lastCapture.t < 1400) {
    const lc = game.lastCapture;
    const p = game.players[lc.player === 'p1' ? 0 : 1];
    const fadeColor = color(p.color);
    fadeColor.setAlpha(230 * (1 - lc.t / 1400));
    textAlign(CENTER, CENTER);
    textStyle(BOLD);
    textSize(13);
    fill(fadeColor);
    text(`+${lc.count}`, p.x, p.y - 34 - lc.t * 0.02);
  }
}

// ---------------------------------------------------------------- 플레이어

function drawPlayers() {
  for (const p of game.players) drawPlayer(p);
}

function drawPlayer(p) {
  const moving = p.held.length > 0 && game.state === GAME_STATE.PLAY;
  const stun = p.stun > 0;
  const walk = moving ? Math.floor(frameCount / 6) % 2 : 0;
  const bob = moving ? (walk ? 0 : -1) : Math.sin(frameCount * 0.06) * 0.8;
  const cx = Math.round(p.x);
  const cy = Math.round(p.y + bob);
  const u = 2;
  const flip = p.facing === 'left';

  noStroke();

  // 그림자
  fill(0, 0, 0, 80);
  ellipse(p.x, p.y + 14, 24, 7);

  const main = p.color;
  const dark = p.darkColor;
  const light = p.id === 'p1' ? '#c7dbff' : '#ffd1d1';
  const skin = '#ffd7c4';
  const ink = '#121827';
  const blush = '#ff9fb4';
  const ox = cx - 14;
  const oy = cy - 14;

  const px = (gx, gy, gw, gh, col) => {
    const rx = flip ? 14 - gx - gw : gx;
    fill(col);
    rect(ox + rx * u, oy + gy * u, gw * u, gh * u);
  };

  // 뒤쪽 팔
  px(2, 10, 2, 3, dark);
  px(3, 11, 1, 2, skin);

  // 몸통
  px(4, 9, 6, 4, dark);
  px(5, 10, 4, 3, main);
  px(5, 10, 4, 1, light);
  px(6, 11, 1, 2, dark);

  // 큰 머리
  px(2, 3, 10, 7, dark);
  px(3, 3, 8, 6, skin);

  // 모자
  px(4, 0, 6, 1, dark);
  px(5, 0, 4, 1, main);
  px(4, 1, 6, 1, main);
  px(6, 1, 2, 1, light);
  px(3, 2, 8, 1, dark);

  // 얼굴
  if (stun) {
    px(4, 5, 2, 1, ink);
    px(8, 5, 2, 1, ink);
    px(4, 6, 1, 1, ink);
    px(9, 6, 1, 1, ink);
  } else {
    px(4, 5, 2, 1, ink);
    px(4, 5, 1, 1, '#ffffff');
    px(8, 5, 2, 1, ink);
    px(8, 5, 1, 1, '#ffffff');
  }
  px(3, 7, 2, 1, blush);
  px(9, 7, 2, 1, blush);
  px(6, 7, 2, 1, '#b5566a');

  // 앞쪽 팔
  px(10, 10, 2, 3, dark);
  px(11, 11, 1, 2, skin);

  // 발 (걸음 애니메이션)
  if (walk) {
    px(3, 13, 2, 1, ink);
    px(9, 13, 2, 1, ink);
  } else {
    px(4, 13, 2, 1, ink);
    px(8, 13, 2, 1, ink);
  }

  // 발밑 먼지
  if (moving) {
    const a = 40 + 30 * Math.sin(frameCount * 0.3);
    fill(255, 255, 255, a);
    rect(cx - 18, p.y + 13, 3, 2);
    rect(cx + 15, p.y + 13, 3, 2);
  }

  if (stun) {
    textAlign(CENTER, CENTER);
    textStyle(BOLD);
    textSize(10);
    fill(COLOR_YELLOW);
    text('*', cx - 13, cy - 19 + Math.sin(frameCount * 0.4) * 2);
    text('*', cx + 13, cy - 21 - Math.sin(frameCount * 0.4) * 2);
  }

  textAlign(CENTER, BOTTOM);
  textStyle(BOLD);
  textSize(9);
  fill(p.id === 'p1' ? '#dbe7ff' : '#ffe0e0');
  text(p.id.toUpperCase(), cx, cy - 22);

  // 경로를 긋는 중 표시
  if (p.trail.length > 0) {
    textStyle(NORMAL);
    textSize(8);
    fill(255, 255, 255, 180);
    text(`${p.trail.length}`, cx, cy + 26);
  }
}

// ---------------------------------------------------------------- 사이드 패널

function drawPlayerPanels() {
  drawPlayerPanel(game.players[0], 16, 88);
  drawPlayerPanel(game.players[1], 1106, 88);
}

function drawPlayerPanel(p, x, y) {
  const w = 158;
  const h = 268;
  const edge = p.id === 'p1' ? '#bcd9ff' : '#ffc9c9';
  const isChoiceRound =
    game.state === GAME_STATE.PACT || game.state === GAME_STATE.FINAL_CHOICE;

  noStroke();
  fill(COLOR_PANEL);
  rect(x, y, w, h, 10);
  stroke(edge);
  strokeWeight(2);
  noFill();
  rect(x, y, w, h, 10);
  noStroke();

  fill(p.color);
  rect(x, y, w, 38, 10, 10, 0, 0);

  fill('#0d1424');
  textStyle(BOLD);
  textAlign(LEFT, CENTER);
  textSize(12);
  text(p.label, x + 12, y + 19);
  textAlign(RIGHT, CENTER);
  textSize(10);
  text(p.id.toUpperCase(), x + w - 12, y + 19);

  const totalTiles = COLS * ROWS;
  const pct = totalTiles ? (p.tiles / totalTiles) * 100 : 0;

  textAlign(LEFT, BASELINE);
  textStyle(BOLD);
  textSize(34);
  fill(COLOR_TEXT);
  text(`${pct.toFixed(1)}%`, x + 13, y + 92);

  textStyle(NORMAL);
  textSize(10);
  fill(COLOR_MUTED);
  text('도시 점유율', x + 15, y + 110);

  stroke('#e3edf5');
  strokeWeight(1);
  line(x + 14, y + 126, x + w - 14, y + 126);
  noStroke();

  textSize(11);
  fill(COLOR_MUTED);
  text('소유 타일', x + 15, y + 148);
  textAlign(RIGHT, BASELINE);
  fill(COLOR_TEXT);
  text(`${p.tiles} / ${totalTiles}`, x + w - 15, y + 148);

  const bw = w - 30;
  fill('#e6eef7');
  rect(x + 15, y + 160, bw, 8, 4);
  const fillW = Math.max(0, Math.min(1, p.tiles / totalTiles)) * bw;
  if (fillW > 0) {
    fill(p.color);
    rect(x + 15, y + 160, Math.max(4, fillW), 8, 4);
  }

  textAlign(LEFT, BASELINE);
  textSize(10);
  fill(COLOR_MUTED);

  if (isChoiceRound) {
    const isFinal = game.state === GAME_STATE.FINAL_CHOICE;
    text(isFinal ? '마지막 선택' : '공용 공간 협약', x + 15, y + 198);

    let label = '미결정';
    let col = COLOR_MUTED;
    if (p.choice === 'share') { label = isFinal ? '공용' : '만들기'; col = COLOR_GREEN; }
    else if (p.choice === 'take') { label = isFinal ? '개발' : '거절'; col = COLOR_P2; }

    textAlign(LEFT, BASELINE);
    textStyle(BOLD);
    textSize(22);
    fill(col);
    text(label, x + 15, y + 228);

    textStyle(NORMAL);
    textSize(9);
    fill(COLOR_MUTED);
    const sub = p.choice === 'share'
      ? (isFinal ? '모두의 땅으로' : '함께 쓰는 땅')
      : p.choice === 'take'
        ? (isFinal ? '내 땅으로' : '만들지 않음')
        : '아직 선택 전';
    text(sub, x + 15, y + 246);

    textStyle(BOLD);
    textSize(10);
    fill(p.color);
    text(p.id === 'p1' ? 'SPACE' : 'ENTER', x + 15, y + 262);
  } else {
    text('이동', x + 15, y + 198);
    text('경로', x + 15, y + 222);
    text('경로 포기', x + 15, y + 246);

    textAlign(RIGHT, BASELINE);
    fill(p.color);
    text(p.id === 'p1' ? 'W A S D' : '방향키', x + w - 15, y + 198);

    fill(COLOR_TEXT);
    text(p.trail.length > 0 ? `${p.trail.length}칸 긋는 중` : '대기', x + w - 15, y + 222);

    fill(p.color);
    text(p.id === 'p1' ? 'SPACE' : 'ENTER', x + w - 15, y + 246);
  }
}

// ---------------------------------------------------------------- 하단 바

function drawBottomBar() {
  const x = 16;
  const y = 676;
  const w = 1248;
  const h = 36;

  noStroke();
  fill(COLOR_PANEL);
  rect(x, y, w, h, 8);

  // 1) 도시 환경
  textStyle(NORMAL);
  textAlign(LEFT, CENTER);
  textSize(11);
  fill(COLOR_MUTED);
  text('도시 환경', x + 16, y + h / 2);

  const ebx = x + 80;
  const eby = y + 11;
  const ebw = 168;
  const bh = 14;

  fill('#e6eef7');
  rect(ebx, eby, ebw, bh, 7);
  const green = Math.max(0, Math.min(1, environment.green));
  if (green > 0) {
    fill(COLOR_GREEN);
    rect(ebx, eby, Math.max(10, ebw * green), bh, 7);
  }

  fill(COLOR_TEXT);
  textSize(11);
  text(`${Math.round(green * 100)}%`, ebx + ebw + 10, y + h / 2);

  // 2) 공용 공간
  const publicPct = ((game.stats.public / TOTAL_TILES) * 100).toFixed(1);
  const privatePct = (((game.stats.p1 + game.stats.p2) / TOTAL_TILES) * 100).toFixed(1);

  textAlign(LEFT, CENTER);
  fill('#1e7f52');
  text('공용 공간', x + 322, y + h / 2);

  const pbx = x + 390;
  const pbw = 128;
  fill('#e6eef7');
  rect(pbx, eby, pbw, bh, 7);
  const pubRatio = Math.max(0, Math.min(1, game.stats.public / PUBLIC_BAR_REF));
  if (pubRatio > 0) {
    fill('#4cc98a');
    rect(pbx, eby, Math.max(8, pbw * pubRatio), bh, 7);
  }
  fill(COLOR_TEXT);
  text(`${publicPct}%`, pbx + pbw + 10, y + h / 2);

  // 3) 개인 소유
  fill(COLOR_MUTED);
  text('개인 소유', x + 580, y + h / 2);
  fill(privatePct >= 60 ? COLOR_P2 : COLOR_ORANGE);
  text(`${privatePct}%`, x + 652, y + h / 2);

  // 4) 협약 횟수 / 안내
  fill(COLOR_MUTED);
  text(`협약 ${game.pactCount}회`, x + 720, y + h / 2);

  textAlign(RIGHT, CENTER);
  fill(COLOR_MUTED);
  text('R · 처음으로', x + w - 16, y + h / 2);
}

// ---------------------------------------------------------------- 인게임 안내

function drawR3Hint() {
  if (game.state !== GAME_STATE.PLAY) return;

  const cx = MAP_X + MAP_W / 2;

  if (game.roundIndex === ROUNDS.length - 1) {
    noStroke();
    fill(255, 253, 247, 230);
    rect(cx - 270, MAP_Y + 8, 540, 24, 7);

    textAlign(CENTER, CENTER);
    textStyle(BOLD);
    textSize(12);
    fill(COLOR_ORANGE);
    text('마지막 땅을 차지하라 · 끝나면 이 땅을 어떻게 할지 선택합니다.', cx, MAP_Y + 20);
  } else if (game.roundIndex === 0 && game.pactCount === 0) {
    noStroke();
    fill(255, 253, 247, 210);
    rect(cx - 265, MAP_Y + 8, 530, 22, 7);

    textAlign(CENTER, CENTER);
    textStyle(NORMAL);
    textSize(10);
    fill('#1e7f52');
    text('두 영역이 맞닿으면, 그 자리에 공용 공간을 만들지 선택할 수 있습니다.', cx, MAP_Y + 19);
  }
}

function drawToast() {
  if (!game.toast) return;

  const age = game.toast.t;
  if (age > 2400) return;
  const alpha = age > 2000 ? 1 - (age - 2000) / 400 : 1;
  const cx = MAP_X + MAP_W / 2;
  const y = MAP_Y + MAP_H - 66;

  noStroke();
  fill(255, 249, 234, 240 * alpha);
  rect(cx - 300, y, 600, 28, 8);

  textAlign(CENTER, CENTER);
  textStyle(BOLD);
  textSize(11);
  fill(47, 61, 92, 255 * alpha);
  text(game.toast.text, cx, y + 14);
}

// ---------------------------------------------------------------- 오버레이

function drawOverlays() {
  if (game.state === GAME_STATE.INTRO) drawIntroOverlay();
  else if (game.state === GAME_STATE.TUTORIAL) drawTutorialOverlay();
  else if (game.state === GAME_STATE.ROUND_START) drawRoundStartOverlay();
  else if (game.state === GAME_STATE.PACT) drawDecisionOverlay('pact');
  else if (game.state === GAME_STATE.FINAL_CHOICE) drawDecisionOverlay('final');
  else if (game.state === GAME_STATE.ROUND_END) drawRoundEndOverlay();
  else if (game.state === GAME_STATE.ENDING) drawEndingOverlay();
}

function drawDecisionOverlay(mode) {
  const isPact = mode === 'pact';
  const isFinal = mode === 'final';
  const final = isFinal;

  noStroke();
  fill(20, 28, 44, 150);
  rect(0, 0, CANVAS_W, CANVAS_H);

  const w = 780;
  const h = 400;
  const x = (CANVAS_W - w) / 2;
  const y = (CANVAS_H - h) / 2;
  const cx = x + w / 2;

  fill('#fff9ea');
  rect(x, y, w, h, 18);
  stroke('#cfe2f0');
  strokeWeight(2);
  noFill();
  rect(x, y, w, h, 18);
  noStroke();

  const accent = isPact ? COLOR_GREEN : COLOR_ORANGE;
  fill(accent);
  rect(cx - 30, y + 20, 60, 4, 2);

  textAlign(CENTER, CENTER);
  textStyle(NORMAL);
  textSize(10);
  fill(COLOR_MUTED);
  text(isPact ? '공용 공간 협약' : 'ROUND 3 · 마지막 선택', cx, y + 42);

  textStyle(BOLD);
  textSize(isPact ? 28 : 30);
  fill(COLOR_TEXT);
  text(isPact ? '국경에서 만났습니다' : '마지막 땅, 어떻게 할까요?', cx, y + 78);

  textStyle(NORMAL);
  textSize(14);
  fill('#4b5a76');
  text(
    isPact
      ? '이 경계에 공용 공간을 만들까요?'
      : '이 땅을 공용 공간으로 남길까요, 아니면 개발할까요?',
    cx, y + 108
  );

  textSize(11);
  fill(COLOR_MUTED);
  text(
    isPact
      ? '두 사람 모두 「만들기」를 선택하면, 두 영역 사이에 작은 정원이 생깁니다.'
      : '두 사람 모두 「공용으로」를 선택하면, 도시가 정원으로 회복됩니다.',
    cx, y + 132
  );

  // 플레이어 선택 카드
  const cardW = 300;
  const cardH = 118;
  const cardY = y + 156;
  drawDecisionCard(game.players[0], x + 60, cardY, cardW, cardH, isFinal);
  drawDecisionCard(game.players[1], x + w - 60 - cardW, cardY, cardW, cardH, isFinal);

  // 결과 또는 타이머
  const resolving = isPact
    ? game.pact && game.pact.resolve > 0
    : game.finalLock > 0;

  if (resolving) {
    let msg = '';
    let col = COLOR_MUTED;
    if (isPact) {
      msg = game.pact.result
        ? '공용 공간이 만들어집니다 · 도시가 잠시 숨을 쉽니다.'
        : '협약이 결렬되었습니다 · 경계는 그대로 남습니다.';
      col = game.pact.result ? COLOR_GREEN : COLOR_P2;
    } else {
      const bothShare =
        game.players[0].choice === 'share' && game.players[1].choice === 'share';
      msg = bothShare
        ? '도시가 정원으로 회복됩니다 · 함께 승리'
        : '도시는 개발의 손에 넘어갑니다 · 소유의 승리';
      col = bothShare ? COLOR_GREEN : '#8a6242';
    }

    textAlign(CENTER, CENTER);
    textStyle(BOLD);
    textSize(16);
    fill(col);
    text(msg, cx, y + 318);
  } else {
    const timer = isPact ? game.pact.timer : game.finalTimer;
    const total = isPact ? PACT_TIME_MS : FINAL_TIME_MS;

    const bx = x + 100;
    const by = y + 306;
    const bw = w - 200;
    fill('#e6eef7');
    rect(bx, by, bw, 10, 5);
    fill(accent);
    rect(bx, by, Math.max(4, bw * Math.min(1, timer / total)), 10, 5);

    textAlign(CENTER, CENTER);
    textStyle(NORMAL);
    textSize(11);
    fill(COLOR_MUTED);
    text('SPACE  /  ENTER 로 선택  ·  다시 누르면 바뀝니다', cx, y + 336);
  }

  textAlign(CENTER, CENTER);
  textStyle(NORMAL);
  textSize(9);
  fill('#94a2b8');
  text('P1: SPACE   ·   P2: ENTER', cx, y + 372);
}

function drawDecisionCard(p, x, y, w, h, isFinal) {
  noStroke();
  fill('#ffffff');
  rect(x, y, w, h, 12);
  stroke(p.id === 'p1' ? '#bcd9ff' : '#ffc9c9');
  strokeWeight(2);
  noFill();
  rect(x, y, w, h, 12);
  noStroke();

  fill(p.color);
  rect(x, y, w, 30, 12, 12, 0, 0);
  fill('#0d2036');
  textAlign(LEFT, CENTER);
  textStyle(BOLD);
  textSize(11);
  text(p.label, x + 14, y + 15);
  textAlign(RIGHT, CENTER);
  textSize(9);
  text(p.id.toUpperCase(), x + w - 14, y + 15);

  let label = '선택 전';
  let col = COLOR_MUTED;
  if (p.choice === 'share') {
    label = isFinal ? '공용으로' : '만들기';
    col = COLOR_GREEN;
  } else if (p.choice === 'take') {
    label = isFinal ? '개발하기' : '만들지 않음';
    col = COLOR_P2;
  }

  textAlign(CENTER, CENTER);
  textStyle(BOLD);
  textSize(24);
  fill(col);
  text(label, x + w / 2, y + 62);

  textStyle(NORMAL);
  textSize(9);
  fill(COLOR_MUTED);
  text(p.id === 'p1' ? 'SPACE' : 'ENTER', x + w / 2, y + 94);
}

const TUTORIAL_DATA = [
  {
    title: '1. 땅을 그리고, 개발하세요',
    tag: '기본 규칙',
    accents: COLOR_P1,
    bullets: [
      'P1은 W A S D, P2는 방향키로 움직입니다.',
      '자신의 땅에서 나가면 이동 경로가 그려집니다.',
      '다시 자신의 땅으로 돌아오면 닫힌 영역이 개발됩니다.',
      '상대 경로에 닿으면 양쪽 경로가 취소됩니다.',
    ],
    diagram: 'move',
  },
  {
    title: '2. 영역이 만나면, 협약',
    tag: '공용 공간',
    accents: COLOR_GREEN,
    bullets: [
      '두 영역이 맞닿으면 공용 공간 협약이 열립니다.',
      'P1 SPACE / P2 ENTER로 선택합니다.',
      '둘 다 「만들기」를 골라야 공용 정원이 생깁니다.',
      '공용 공간은 소유할 수 없고 지나갈 수도 없습니다.',
    ],
    diagram: 'pact',
  },
  {
    title: '3. 세 번의 라운드, 마지막 선택',
    tag: '라운드와 엔딩',
    accents: COLOR_ORANGE,
    bullets: [
      'ROUND 1 경쟁 → ROUND 2 대가 → ROUND 3 마지막 땅.',
      '마지막 땅이 모두 나뉘면 최종 선택이 시작됩니다.',
      '둘 다 「공용으로」를 고르면 공존 엔딩.',
      '아니면 공용 공간이 개발되고 소유 엔딩입니다.',
    ],
    diagram: 'rounds',
  },
];

function drawTutorialOverlay() {
  const page = TUTORIAL_DATA[game.tutorialPage] || TUTORIAL_DATA[0];

  noStroke();
  fill(20, 28, 44, 110);
  rect(0, 0, CANVAS_W, CANVAS_H);

  const w = 920;
  const h = 510;
  const x = (CANVAS_W - w) / 2;
  const y = (CANVAS_H - h) / 2;
  const cx = x + w / 2;

  fill('#fff9ea');
  rect(x, y, w, h, 18);
  stroke('#cfe2f0');
  strokeWeight(2);
  noFill();
  rect(x, y, w, h, 18);
  noStroke();

  fill(page.accents);
  rect(cx - 30, y + 20, 60, 4, 2);

  textAlign(CENTER, CENTER);
  textStyle(NORMAL);
  textSize(10);
  fill(COLOR_MUTED);
  text(`TUTORIAL ${game.tutorialPage + 1} / ${TUTORIAL_PAGES}  ·  ${page.tag}`, cx, y + 42);

  textAlign(LEFT, CENTER);
  textStyle(BOLD);
  textSize(25);
  fill(COLOR_TEXT);
  text(page.title, x + 56, y + 84);

  // 설명 문장
  textStyle(NORMAL);
  textSize(11.5);
  let by = y + 142;
  for (const line of page.bullets) {
    fill(page.accents);
    rect(x + 56, by - 4, 8, 8);
    fill(COLOR_TEXT);
    text(line, x + 74, by);
    by += 38;
  }

  // 다이어그램
  const dx = x + 555;
  const dy = y + 116;
  const dw = 320;
  const dh = 284;
  if (page.diagram === 'move') drawTutorialMoveDiagram(dx, dy, dw, dh);
  else if (page.diagram === 'pact') drawTutorialPactDiagram(dx, dy, dw, dh);
  else drawTutorialRoundsDiagram(dx, dy, dw, dh);

  // 페이지 점
  for (let i = 0; i < TUTORIAL_PAGES; i++) {
    fill(i === game.tutorialPage ? page.accents : '#d9e4ef');
    ellipse(cx - 20 + i * 20, y + 438, 8, 8);
  }

  const last = game.tutorialPage === TUTORIAL_PAGES - 1;
  if (Math.floor(game.overlayTick / 450) % 2 === 0) {
    textAlign(CENTER, CENTER);
    textStyle(BOLD);
    textSize(14);
    fill(COLOR_ORANGE);
    text(last ? 'SPACE  또는  ENTER  로 게임 시작' : 'SPACE  또는  ENTER  로 다음', cx, y + 470);
  }

  textAlign(RIGHT, BASELINE);
  textStyle(NORMAL);
  textSize(9);
  fill('#94a2b8');
  text('R · 처음으로', x + w - 20, y + 470);
}

function drawTutorialPanel(x, y, w, h) {
  noStroke();
  fill('#eef8ff');
  rect(x, y, w, h, 12);
  stroke('#d9eaf7');
  strokeWeight(2);
  noFill();
  rect(x, y, w, h, 12);
  noStroke();
}

function drawTutorialMoveDiagram(x, y, w, h) {
  drawTutorialPanel(x, y, w, h);

  const cell = 27;
  const gx = x + (w - cell * 9) / 2;
  const gy = y + 46;

  for (let r = 0; r < 7; r++) {
    for (let c = 0; c < 9; c++) {
      fill((c + r) % 2 === 0 ? '#8fd35f' : '#83cc55');
      rect(gx + c * cell, gy + r * cell, cell, cell);
    }
  }

  // 시작 영역
  for (let r = 2; r <= 4; r++) {
    for (let c = 0; c <= 2; c++) {
      fill('#4d9bff');
      rect(gx + c * cell, gy + r * cell, cell, cell);
    }
  }

  // 경로
  const path = [
    [3, 4], [4, 4], [5, 4], [6, 4],
    [6, 3], [6, 2], [6, 1],
    [5, 1], [4, 1], [3, 1],
    [3, 2], [3, 3],
  ];
  for (const [c, r] of path) {
    fill('#7fa4ff');
    rect(gx + c * cell, gy + r * cell, cell, cell);
    fill('#4a78dd');
    rect(gx + c * cell, gy + r * cell + 6, cell, 3);
    fill('#ff9f43');
    rect(gx + c * cell + cell / 2 - 1, gy + r * cell + cell - 6, 2, 4);
  }

  // 닫힌 내부 개발
  for (let r = 2; r <= 3; r++) {
    for (let c = 4; c <= 5; c++) {
      fill('#4d9bff');
      rect(gx + c * cell, gy + r * cell, cell, cell);
      fill('#2f6fd0');
      rect(gx + c * cell + 7, gy + r * cell + 9, 12, 12);
      fill('#1a2233');
      rect(gx + c * cell + 10, gy + r * cell + 12, 2, 2);
      rect(gx + c * cell + 15, gy + r * cell + 12, 2, 2);
    }
  }

  // 플레이어 마커
  fill('#c7dbff');
  rect(gx + 3 * cell + 7, gy + 4 * cell + 5, 12, 14);
  fill('#121827');
  rect(gx + 3 * cell + 10, gy + 4 * cell + 9, 2, 2);
  rect(gx + 3 * cell + 15, gy + 4 * cell + 9, 2, 2);

  textAlign(CENTER, CENTER);
  textStyle(BOLD);
  textSize(10);
  fill('#2f6fd0');
  text('경로를 닫으면', x + w / 2, y + h - 46);
  fill('#1e7f52');
  text('개발 완료!', x + w / 2, y + h - 28);
}

function drawTutorialPactDiagram(x, y, w, h) {
  drawTutorialPanel(x, y, w, h);

  const bx = x + 24;
  const by = y + 54;
  const bw = 78;
  const bh = 150;
  const gap = 34;

  fill('#4d9bff');
  rect(bx, by, bw, bh);
  fill('#3f86e0');
  rect(bx + 10, by + 18, 24, 30);
  rect(bx + 44, by + 48, 24, 30);
  fill('#bcd9ff');
  rect(bx + 4, by + 4, bw - 8, 4);

  const rx = bx + bw + gap + 62;
  fill('#ff7b7b');
  rect(rx, by, bw, bh);
  fill('#e86262');
  rect(rx + 10, by + 18, 24, 30);
  rect(rx + 44, by + 48, 24, 30);
  fill('#ffc0c0');
  rect(rx + 4, by + 4, bw - 8, 4);

  const gx = bx + bw + gap / 2;
  fill('#5fd68a');
  rect(gx, by, 82, bh);
  fill('#1e7f52');
  rect(gx, by, 82, 2);
  rect(gx, by + bh - 2, 82, 2);
  rect(gx, by, 2, bh);
  rect(gx + 80, by, 2, bh);
  fill('#7fd3ff');
  rect(gx + 33, by + 66, 16, 16);
  fill('#d8f4ff');
  rect(gx + 37, by + 70, 6, 6);

  textAlign(CENTER, CENTER);
  textStyle(BOLD);
  textSize(11);
  fill('#2f6fd0');
  text('P1', bx + bw / 2, by + bh + 20);
  fill('#d64b4b');
  text('P2', rx + bw / 2, by + bh + 20);
  fill('#1e7f52');
  text('공용', gx + 41, by + bh + 20);

  textStyle(NORMAL);
  textSize(10);
  fill(COLOR_MUTED);
  text('둘 다 만들기를 선택해야 성립', x + w / 2, y + h - 26);
}

function drawTutorialRoundsDiagram(x, y, w, h) {
  drawTutorialPanel(x, y, w, h);

  const panelW = 86;
  const panelH = 120;
  const gap = 12;
  const startX = x + (w - (panelW * 3 + gap * 2)) / 2;
  const py = y + 40;

  const cols = ['#8fd35f', '#a8ad6c', '#66705a'];
  const barks = ['#2f9e5e', '#6f7d4c', '#3f4a3a'];

  for (let i = 0; i < 3; i++) {
    const px = startX + i * (panelW + gap);
    fill(cols[i]);
    rect(px, py, panelW, panelH, 6);

    fill(barks[i]);
    rect(px + 14, py + 74, 6, 18);
    rect(px + 8, py + 58, 18, 18);
    rect(px + 52, py + 84, 5, 14);
    rect(px + 48, py + 72, 13, 13);

    if (i > 0) {
      fill(120, 96, 66, 70);
      rect(px + 24, py + 30, 20, 14);
      rect(px + 50, py + 46, 16, 10);
    }
    if (i === 2) {
      fill(80, 74, 70, 80);
      rect(px, py, panelW, panelH, 6);
    }

    textAlign(CENTER, CENTER);
    textStyle(BOLD);
    textSize(11);
    fill(i === 2 ? '#e9eefc' : '#2f3d5c');
    text(`R${i + 1}`, px + panelW / 2, py + 18);
  }

  textAlign(CENTER, CENTER);
  textStyle(NORMAL);
  textSize(10);
  fill(COLOR_MUTED);
  text('밝은 도시', startX + panelW / 2, py + panelH + 18);
  text('메마른 도시', startX + panelW + gap + panelW / 2, py + panelH + 18);
  text('마지막 땅', startX + (panelW + gap) * 2 + panelW / 2, py + panelH + 18);

  const chipY = y + h - 74;
  fill('#5fd68a');
  rect(x + 44, chipY, 104, 22, 6);
  fill('#1e7f52');
  textStyle(BOLD);
  textSize(9);
  text('공용 → 정원', x + 96, chipY + 11);

  fill('#b08a58');
  rect(x + w - 148, chipY, 104, 22, 6);
  fill('#fff9ea');
  text('개발 → 회색', x + w - 96, chipY + 11);

  fill(COLOR_MUTED);
  textStyle(NORMAL);
  textSize(9);
  text('라운드가 지날수록 도시는 황폐해집니다', x + w / 2, y + h - 26);
}

function drawIntroOverlay() {
  noStroke();
  fill(20, 28, 44, 110);
  rect(0, 0, CANVAS_W, CANVAS_H);

  const w = 820;
  const h = 500;
  const x = (CANVAS_W - w) / 2;
  const y = (CANVAS_H - h) / 2;
  const cx = x + w / 2;

  fill('#fff9ea');
  rect(x, y, w, h, 18);
  stroke('#cfe2f0');
  strokeWeight(2);
  noFill();
  rect(x, y, w, h, 18);
  noStroke();

  fill(COLOR_P1);
  rect(x + w / 2 - 30, y + 22, 60, 4, 2);

  textAlign(CENTER, BASELINE);
  textStyle(NORMAL);
  textSize(11);
  fill(COLOR_MUTED);
  text('전통 땅따먹기 · 2P 로컬 아케이드', cx, y + 50);

  textStyle(BOLD);
  textSize(60);
  fill(COLOR_TEXT);
  text('L A N D', cx, y + 112);

  textSize(19);
  fill(COLOR_MUTED);
  text('누구의 땅인가?', cx, y + 144);

  stroke('#e3edf5');
  strokeWeight(1);
  line(x + 70, y + 168, x + w - 70, y + 168);
  noStroke();

  textStyle(NORMAL);
  textSize(14);
  fill(COLOR_TEXT);
  text('가까운 미래, 기후 변화와 인구 증가로 사람들이 살아갈 땅이 줄어들었다.', cx, y + 202);
  text('두 사람은 제한된 도시에서 더 많은 땅을 차지하기 위해 경쟁한다.', cx, y + 226);

  textStyle(BOLD);
  textSize(15);
  fill(COLOR_ORANGE);
  text('“당신은 어떤 땅을 만들 것인가?”', cx, y + 262);

  drawIntroControl(x + 66, y + 292, 330, COLOR_P1, 'PLAYER 1', '이동  W A S D', '행동  SPACE');
  drawIntroControl(x + w - 396, y + 292, 330, COLOR_P2, 'PLAYER 2', '이동  방향키', '행동  ENTER');

  textStyle(NORMAL);
  textSize(10);
  fill(COLOR_MUTED);
  text('경로를 그린 뒤 자신의 땅으로 돌아오면, 그 안의 땅이 개발됩니다.', cx, y + 366);
  text('두 영역이 맞닿으면 공용 공간 협약이 열립니다. 둘 다 선택해야 성립합니다.', cx, y + 384);
  text('상대 경로에 닿으면 양쪽 경로가 취소됩니다. SPACE / ENTER 는 경로 포기.', cx, y + 402);

  if (Math.floor(game.overlayTick / 450) % 2 === 0) {
    textAlign(CENTER, CENTER);
    textStyle(BOLD);
    textSize(15);
    fill(COLOR_ORANGE);
    text('SPACE  또는  ENTER  로 튜토리얼 시작', cx, y + 438);
  }

  textAlign(CENTER, BASELINE);
  textStyle(NORMAL);
  textSize(10);
  fill('#94a2b8');
  text('튜토리얼 3단계  ·  3 ROUND  ·  엔딩 2종', cx, y + 472);
}

function drawIntroControl(bx, by, bw, color, label, moveText, actionText) {
  const bh = 62;

  fill('#eef7ff');
  rect(bx, by, bw, bh, 10);
  stroke(color);
  strokeWeight(2);
  noFill();
  rect(bx, by, bw, bh, 10);
  noStroke();

  textAlign(LEFT, CENTER);
  textStyle(BOLD);
  textSize(12);
  fill(color);
  text(label, bx + 16, by + 19);

  textStyle(NORMAL);
  textSize(11);
  fill(COLOR_TEXT);
  text(moveText, bx + 16, by + 38);
  text(actionText, bx + 16, by + 53);
}

function drawRoundStartOverlay() {
  noStroke();
  fill(20, 28, 44, 110);
  rect(0, 0, CANVAS_W, CANVAS_H);

  const w = 680;
  const h = 300;
  const x = (CANVAS_W - w) / 2;
  const y = (CANVAS_H - h) / 2;
  const cx = x + w / 2;
  const round = ROUNDS[game.roundIndex];

  fill('#fff9ea');
  rect(x, y, w, h, 16);
  stroke('#cfe2f0');
  strokeWeight(2);
  noFill();
  rect(x, y, w, h, 16);
  noStroke();

  fill(round.no === 3 ? COLOR_ORANGE : COLOR_P1);
  rect(cx - 30, y + 26, 60, 4, 2);

  textAlign(CENTER, BASELINE);
  textStyle(NORMAL);
  textSize(11);
  fill(COLOR_MUTED);
  text(`ROUND ${round.no}  ·  ${round.tag}`, cx, y + 56);

  textStyle(BOLD);
  textSize(34);
  fill(COLOR_TEXT);
  text(round.name, cx, y + 104);

  textStyle(NORMAL);
  textSize(14);
  fill('#4b5a76');
  text(round.lines[0], cx, y + 146);
  text(round.lines[1], cx, y + 172);

  // 진행 바
  const px = x + 100;
  const py = y + 218;
  const pw = w - 200;
  fill('#e6eef7');
  rect(px, py, pw, 8, 4);
  fill(round.no === 3 ? COLOR_ORANGE : COLOR_P1);
  rect(px, py, Math.max(4, pw * Math.min(1, game.overlayTick / ROUND_START_MS)), 8, 4);

  textAlign(CENTER, BASELINE);
  textStyle(NORMAL);
  textSize(10);
  fill(COLOR_MUTED);
  text('SPACE 또는 ENTER 로 바로 시작', cx, y + 252);
}

function drawRoundEndOverlay() {
  noStroke();
  fill(20, 28, 44, 110);
  rect(0, 0, CANVAS_W, CANVAS_H);

  const w = 700;
  const h = 430;
  const x = (CANVAS_W - w) / 2;
  const y = (CANVAS_H - h) / 2;
  const cx = x + w / 2;
  const round = ROUNDS[game.roundIndex];

  fill('#fff9ea');
  rect(x, y, w, h, 16);
  stroke('#cfe2f0');
  strokeWeight(2);
  noFill();
  rect(x, y, w, h, 16);
  noStroke();

  textAlign(CENTER, BASELINE);
  textStyle(BOLD);
  textSize(30);
  fill(COLOR_TEXT);
  text(`ROUND ${round.no} 종료`, cx, y + 58);

  textStyle(NORMAL);
  textSize(12);
  fill(COLOR_MUTED);
  text(round.name, cx, y + 84);

  const total = COLS * ROWS;
  const p1Pct = (game.stats.p1 / total) * 100;
  const p2Pct = (game.stats.p2 / total) * 100;

  drawResultRow(x + 60, y + 124, w - 120, 'PLAYER 1 소유', game.stats.p1, COLOR_P1);
  drawResultRow(x + 60, y + 176, w - 120, 'PLAYER 2 소유', game.stats.p2, COLOR_P2);

  textAlign(LEFT, BASELINE);
  textStyle(NORMAL);
  textSize(11);
  fill(COLOR_MUTED);
  text('현재 개인 소유 비율', x + 60, y + 238);
  textAlign(RIGHT, BASELINE);
  fill(p1Pct + p2Pct >= 60 ? COLOR_P2 : COLOR_ORANGE);
  text(`${(p1Pct + p2Pct).toFixed(1)}%`, x + w - 60, y + 238);

  textAlign(CENTER, BASELINE);
  textStyle(NORMAL);
  textSize(13);
  fill(COLOR_TEXT);
  const narrative = round.no === 1
    ? '도시의 땅은 두 사람의 색으로 나뉘었다. 그러나 그 대가가 시작된다.'
    : '개인의 소유가 늘수록 도시의 숨 쉴 공간은 줄어들었다. 이제 마지막 땅만 남았다.';
  text(narrative, cx, y + 278);

  // 다음 라운드 진행 바
  const px = x + 100;
  const py = y + 356;
  const pw = w - 200;
  fill('#e6eef7');
  rect(px, py, pw, 8, 4);
  fill(COLOR_ORANGE);
  rect(px, py, Math.max(4, pw * Math.min(1, game.overlayTick / ROUND_END_MS)), 8, 4);

  textStyle(NORMAL);
  textSize(10);
  fill(COLOR_MUTED);
  text(round.no < ROUNDS.length ? '잠시 후 다음 라운드가 시작됩니다  ·  SPACE / ENTER 로 건너뛰기' : '선택의 시간으로 이동합니다', cx, y + 388);
}

function drawResultRow(bx, by, bw, label, count, color) {
  const total = COLS * ROWS;
  const pct = (count / total) * 100;

  textAlign(LEFT, BASELINE);
  textStyle(BOLD);
  textSize(12);
  fill(color);
  text(label, bx, by);

  textAlign(RIGHT, BASELINE);
  fill(COLOR_TEXT);
  textSize(14);
  text(`${pct.toFixed(1)}%`, bx + bw, by);

  const barY = by + 10;
  fill('#e6eef7');
  rect(bx, barY, bw, 10, 5);

  const fw = Math.max(0, Math.min(1, count / total)) * bw;
  if (fw > 0) {
    fill(color);
    rect(bx, barY, Math.max(5, fw), 10, 5);
  }
}
