// ending.js
// 엔딩 판정, 결과 화면, 최종 메시지를 담당한다.

function judgeEnding() {
  const bothShare =
    game.players[0].choice === 'share' && game.players[1].choice === 'share';
  return bothShare ? 'B' : 'A';
}

function applyEnding() {
  game.ending = judgeEnding();

  const p1 = game.players[0];
  const p2 = game.players[1];

  if (p1.tiles > p2.tiles) game.winner = 'p1';
  else if (p2.tiles > p1.tiles) game.winner = 'p2';
  else game.winner = 'tie';

  if (game.ending === 'B') {
    makeGarden();
    environment.green = 1;
    environment.blight = 0;
    environment.publicLoss = 0;
  } else {
    developCommons();
    developLastPlot();
    environment.green = 0.08;
    environment.blight = 1;
    environment.publicLoss = 1;
  }

  game.endingFlash = 0;
}

// ---------------------------------------------------------------- 엔딩 화면

function drawEndingOverlay() {
  const shared = game.ending === 'B';

  noStroke();
  fill(5, 7, 12, shared ? 88 : 204);
  rect(0, 0, CANVAS_W, CANVAS_H);

  // 엔딩 진입 플래시
  if (game.endingTick < 600) {
    const a = 1 - game.endingTick / 600;
    fill(shared ? 170 : 235, shared ? 255 : 210, shared ? 210 : 180, 180 * a);
    rect(0, 0, CANVAS_W, CANVAS_H);
  }

  // 공존 엔딩: 꽃잎 / 소유 엔딩: 연기
  for (let i = 0; i < 22; i++) {
    if (shared) {
      const px = (i * 137 + frameCount * 0.6) % CANVAS_W;
      const py = (i * 89 + frameCount * (1.1 + (i % 5) * 0.15)) % CANVAS_H;
      const petal = color(i % 3 === 0 ? '#ffd7e6' : '#8fe0ab');
      petal.setAlpha(170);
      fill(petal);
      rect(px, py, 3, 3);
      if (i % 4 === 0) {
        const dot = color('#ffffff');
        dot.setAlpha(110);
        fill(dot);
        rect(px + 4, py + 7, 2, 2);
      }
    } else {
      const px = (i * 113 + frameCount * 0.25) % CANVAS_W;
      const py = CANVAS_H - ((i * 71 + frameCount * 0.5) % CANVAS_H);
      fill(120, 126, 140, 26);
      rect(px, py, 14, 5);
      rect(px + 6, py - 5, 8, 5);
    }
  }

  // 비네트
  noFill();
  stroke(shared ? 120 : 80, shared ? 220 : 70, shared ? 170 : 70, 90);
  strokeWeight(10);
  rect(5, 5, CANVAS_W - 10, CANVAS_H - 10);
  noStroke();

  const w = 860;
  const h = 470;
  const x = (CANVAS_W - w) / 2;
  const y = (CANVAS_H - h) / 2;
  const cx = x + w / 2;

  fill(shared ? '#f1fff6' : '#191a1f');
  rect(x, y, w, h, 18);
  stroke(shared ? '#7fd3a3' : '#4b4f5c');
  strokeWeight(2);
  noFill();
  rect(x, y, w, h, 18);
  noStroke();

  // 도시 스카이라인 일러스트
  drawEndingCity(x + 40, y + 34, w - 80, 74, shared);

  textAlign(CENTER, BASELINE);
  textStyle(NORMAL);
  textSize(11);
  fill(shared ? '#1e7f52' : '#aab6c8');
  text(shared ? 'ENDING B · 공유의 승리' : 'ENDING A · 소유의 승리', cx, y + 142);

  textStyle(BOLD);
  textSize(34);
  fill(shared ? '#1f3d2c' : '#eef2f8');
  text(shared ? '함께 남긴 마지막 땅' : '가장 큰 땅, 가장 메마른 도시', cx, y + 184);

  textStyle(NORMAL);
  textSize(13);
  fill(shared ? '#405a4a' : '#c8cfdb');
  if (shared) {
    text('두 사람이 마지막 땅을 함께 사용하기로 했습니다.', cx, y + 216);
    text('두 영역 사이에 공공 정원이 생기고, 도시가 다시 초록빛으로 회복되었습니다.', cx, y + 238);
  } else {
    const winnerText =
      game.winner === 'p1' ? 'PLAYER 1' : game.winner === 'p2' ? 'PLAYER 2' : null;
    if (winnerText) {
      text(`${winnerText}이(가) 더 많은 땅을 소유했습니다.`, cx, y + 216);
    } else {
      text('두 사람은 같은 면적의 땅을 소유했습니다.', cx, y + 216);
    }
    text('녹지와 공동체는 사라지고, 회색빛 건물만 남았습니다.', cx, y + 238);
  }

  // 결과 수치
  const total = COLS * ROWS;
  const p1Pct = (game.stats.p1 / total) * 100;
  const p2Pct = (game.stats.p2 / total) * 100;
  const publicPct = (game.stats.public / total) * 100;
  const envScore = environmentScore();

  drawEndingStat(x + 56, y + 272, 220, 'PLAYER 1 소유', `${p1Pct.toFixed(1)}%`, COLOR_P1);
  drawEndingStat(x + w - 276, y + 272, 220, 'PLAYER 2 소유', `${p2Pct.toFixed(1)}%`, COLOR_P2);
  drawEndingStat(
    cx - 130, y + 272, 260,
    '도시 환경 · 공용 공간',
    `${envScore}점 · ${publicPct.toFixed(0)}%`,
    envScore >= 60 ? COLOR_GREEN : '#c9a15a'
  );

  stroke(shared ? '#cfe8d8' : '#333641');
  strokeWeight(1);
  line(x + 56, y + 344, x + w - 56, y + 344);
  noStroke();

  textAlign(CENTER, BASELINE);
  textStyle(BOLD);
  textSize(shared ? 17 : 16);
  fill(shared ? '#1e7f52' : '#c9cedd');

  if (shared) {
    text('“소유하는 것보다 함께 살아가는 것이 더 큰 가치를 만들 수 있습니다.”', cx, y + 376);
  } else {
    text('“가장 많은 땅을 가진 사람이, 과연 승자일까요?”', cx, y + 376);
  }

  // 결과 배지
  let badge = '무승부';
  let badgeCol = '#5a6274';
  if (shared) {
    badge = '함께 승리';
    badgeCol = '#4cc98a';
  } else if (game.winner === 'p1') {
    badge = 'PLAYER 1 승리';
    badgeCol = COLOR_P1;
  } else if (game.winner === 'p2') {
    badge = 'PLAYER 2 승리';
    badgeCol = COLOR_P2;
  }

  const badgeW = shared ? 150 : 190;
  fill(badgeCol);
  rect(cx - badgeW / 2, y + 390, badgeW, 24, 12);

  textStyle(BOLD);
  textSize(12);
  fill(shared ? '#0b1a12' : '#ffffff');
  text(badge, cx, y + 405);

  if (!shared) {
    textStyle(NORMAL);
    textSize(11);
    fill(COLOR_MUTED);
    text(
      game.winner === 'tie'
        ? '경쟁은 끝났지만, 도시는 숨 쉴 공간을 잃었습니다.'
        : '경쟁에서 이겼지만, 도시는 숨 쉴 공간을 잃었습니다.',
      cx,
      y + 434
    );
  }

  if (game.endingTick > ENDING_LOCK_MS) {
    if (Math.floor(game.overlayTick / 450) % 2 === 0) {
      textAlign(CENTER, BASELINE);
      textStyle(BOLD);
      textSize(13);
      fill(COLOR_YELLOW);
      text('R  또는  SPACE · ENTER  로 다시 시작', cx, y + 452);
    }
  }
}

function drawEndingStat(bx, by, bw, label, value, color) {
  textAlign(LEFT, BASELINE);
  textStyle(NORMAL);
  textSize(10);
  fill(COLOR_MUTED);
  text(label, bx, by);

  textAlign(RIGHT, BASELINE);
  textStyle(BOLD);
  textSize(24);
  fill(color);
  text(value, bx + bw, by + 4);
}

function drawEndingCity(x, y, w, h, shared) {
  noStroke();

  // 하늘
  fill(shared ? '#c9f0ff' : '#22242c');
  rect(x, y, w, h);

  // 픽셀 구름
  fill(shared ? 'rgba(255, 255, 255, 0.75)' : 'rgba(150, 156, 170, 0.12)');
  rect(x + 24, y + 16, 34, 6);
  rect(x + 30, y + 10, 20, 6);
  rect(x + 120, y + 22, 26, 5);
  rect(x + 126, y + 17, 14, 5);

  if (shared) {
    // 픽셀 해
    fill(255, 209, 102, 240);
    rect(x + w - 68, y + 16, 22, 22);
    rect(x + w - 74, y + 22, 34, 10);
    rect(x + w - 60, y + 10, 8, 8);
    fill(255, 209, 102, 40);
    rect(x + w - 84, y + 8, 58, 38);
  }

  // 건물들
  const seed = shared ? 3 : 7;
  for (let i = 0; i < 15; i++) {
    const hh = 18 + ((i * 37 + seed * 11) % 34);
    const bw = 18 + ((i * 23 + seed) % 16);
    const bx = x + 10 + i * ((w - 20) / 15);
    const by = y + h - hh;

    fill(shared ? '#8fd6b0' : '#3a3d47');
    rect(bx, by, bw, hh);

    // 옥상 계단
    fill(shared ? '#a8e6c4' : '#464a55');
    rect(bx + 3, by - 4, Math.max(5, bw - 10), 4);

    if (i % 4 === 0) {
      fill(shared ? '#a8e6c4' : '#464a55');
      rect(bx + 2, by - 10, 2, 6);
    }

    // 창문 (픽셀)
    const rows = Math.floor(hh / 11);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < 2; c++) {
        fill(shared ? 'rgba(255, 255, 255, 0.8)' : 'rgba(150, 158, 175, 0.35)');
        rect(bx + 4 + c * 7, by + 5 + r * 10, 4, 4);
      }
    }
  }

  // 지면
  fill(shared ? '#7fd39d' : '#2b2d34');
  rect(x, y + h - 8, w, 8);

  if (shared) {
    // 픽셀 나무와 꽃
    for (let i = 0; i < 6; i++) {
      const tx = x + 28 + i * ((w - 56) / 5);
      const ty = y + h - 12;
      fill('#7a5a34');
      rect(tx - 1, ty + 2, 4, 8);
      fill('#2f9e5e');
      rect(tx - 7, ty - 6, 16, 9);
      fill('#5fd68a');
      rect(tx - 4, ty - 9, 9, 6);
    }
    for (let i = 0; i < 8; i++) {
      const fx = x + 22 + i * ((w - 50) / 7);
      fill(i % 2 === 0 ? '#fff0f7' : '#ffd166');
      rect(fx, y + h - 4, 2, 2);
    }
  } else {
    // 메마른 땅 + 픽셀 연기
    fill(120, 126, 140, 22);
    rect(x + 64, y + 18, 28, 8);
    rect(x + 72, y + 10, 16, 8);
    rect(x + 150, y + 24, 24, 7);
    rect(x + 156, y + 17, 12, 7);
    fill('#4a3423');
    rect(x + 48, y + h - 16, 3, 10);
  }
}
