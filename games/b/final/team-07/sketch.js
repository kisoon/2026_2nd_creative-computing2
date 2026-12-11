/* =========================================================
   등잔 밑이 어둡다 · 4×4 고누
   - p5.js 2.x + ml5.js 1.5.x
   - 4×4 보드, 각 4돌, 비밀 왕
   - 상하좌우 1칸 이동, 샌드위치 포위 캡처(최대 4)
   - 카메라 4×4 그리드 + 손바닥/주먹 제스처 + 마우스 폴백
   ========================================================= */

/* =========================
   1. Constants
   ========================= */

const N = 4;
const START_STONES = 4;
const GAME_SECONDS = 180;
const MAX_CAPTURES = 4;
const VIDEO_W = 640;
const VIDEO_H = 480;
const BOARD_PAD = 44;
const BOARD_SIZE = 760 - BOARD_PAD * 2;
const CELL = BOARD_SIZE / N;
const TAU = Math.PI * 2;
const FONT_STACK = '"Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", "Segoe UI", sans-serif';

const PLAYER = {
  1: {
    name: 'P1',
    label: '빨강',
    rgb: [201, 76, 60],
    main: '#c94c3c',
    light: '#f08a78',
    dark: '#6e241d',
    rim: '#ffb3a3',
    glow: 'rgba(201, 76, 60, 0.55)',
  },
  2: {
    name: 'P2',
    label: '파랑',
    rgb: [61, 111, 158],
    main: '#3d6f9e',
    light: '#8cc4ef',
    dark: '#1d3c58',
    rim: '#a9d6ff',
    glow: 'rgba(61, 111, 158, 0.55)',
  },
};

const DIRS = [
  { dr: -1, dc: 0, order: 0 },
  { dr: 1, dc: 0, order: 1 },
  { dr: 0, dc: -1, order: 2 },
  { dr: 0, dc: 1, order: 3 },
];

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [0, 9], [9, 10], [10, 11], [11, 12],
  [0, 13], [13, 14], [14, 15], [15, 16],
  [0, 17], [17, 18], [18, 19], [19, 20],
];

/* =========================
   2. Globals
   ========================= */

let gameCanvas;
let els = {};
let stars = [];
let mousePos = null;
let lastFrame = 0;
let hudTimerText = '';

let board = [];
let currentPlayer = 1;
let gameState = 'INTRO'; // INTRO, CAMERA_SETUP, PRIVACY_P1, KING_SELECT_P1, PRIVACY_P2, KING_SELECT_P2, READY, PLAYING, GAME_OVER
let mode = 'camera'; // camera | mouse
let kingIds = { 1: null, 2: null };
let kingLastPos = { 1: null, 2: null };
let kingSelectPlayer = 1;
let kingChoice = null;
let selected = null;
let validMoves = [];
let timeLeft = GAME_SECONDS;
let paused = false;
let gameOverInfo = null;
let inputLockUntil = 0;

let gameOverTimer = null;
let turnBannerTimer = null;
let privacyNext = null;

let particles = [];
let rings = [];
let shake = 0;
let flash = 0;
let kingFlash = 0;
let killBanner = null;

let videoEl = null;
let cameraStream = null;
let cameraRequested = false;
let cameraReady = false;
let cameraError = null;
let handPose = null;
let modelReady = false;
let modelLoading = false;
let hands = [];
let lastHandsAt = 0;
let activeHandLock = null;
let handCursor = {
  x: 380,
  y: 380,
  visible: false,
  cell: null,
  pose: 'unknown', // open | fist | unknown
};
let gesture = { pose: 'unknown', stable: 0, cooldownUntil: 0 };
let lastHandSeenAt = 0;
let lastNoHandMsgAt = 0;

let audioCtx = null;
let muted = false;

/* =========================
   3. p5 lifecycle
   ========================= */

function setup() {
  gameCanvas = createCanvas(760, 760);
  gameCanvas.parent('board-container');
  pixelDensity(Math.min(window.devicePixelRatio || 1, 2));
  textFont(FONT_STACK);
  textAlign(CENTER, CENTER);
  rectMode(CORNER);

  cacheDom();
  bindEvents();
  buildStars();
  resetGameData();
  goIntro();

  lastFrame = millis();
}

function draw() {
  const now = millis();
  const dt = Math.min((now - lastFrame) / 1000, 0.1);
  lastFrame = now;

  updateTimer(dt);
  updateEffects(dt);
  updateHandInput(now);

  drawAmbient(now);

  if (gameState === 'INTRO') {
    drawIntroScene(now);
  } else if (gameState === 'CAMERA_SETUP') {
    drawSetupScene(now);
  } else if (
    gameState === 'PLAYING' ||
    gameState === 'GAME_OVER' ||
    gameState === 'KING_SELECT_P1' ||
    gameState === 'KING_SELECT_P2'
  ) {
    drawBoardScene(now);
  } else {
    drawIdleScene(now);
  }

  drawEffects();
  drawCameraPreviewToHud();
  drawCameraPreviewToSetup();
  updateTimerDisplay();
}

/* =========================
   4. Game data / rules
   ========================= */

function createInitialBoard() {
  const b = Array.from({ length: N }, () => Array(N).fill(null));
  let id1 = 1;
  let id2 = 101;

  // P1: 맨 아래 줄 (4개)
  for (let c = 0; c < N; c++) {
    b[N - 1][c] = { player: 1, id: id1++ };
  }

  // P2: 맨 위 줄 (4개)
  for (let c = 0; c < N; c++) {
    b[0][c] = { player: 2, id: id2++ };
  }

  return b;
}

function resetGameData() {
  board = createInitialBoard();
  currentPlayer = 1;
  selected = null;
  validMoves = [];
  kingIds = { 1: null, 2: null };
  kingLastPos = { 1: null, 2: null };
  kingChoice = null;
  timeLeft = GAME_SECONDS;
  gameOverInfo = null;
  paused = false;
  inputLockUntil = 0;
  activeHandLock = null;
  resetGesture();

  particles = [];
  rings = [];
  shake = 0;
  flash = 0;
  kingFlash = 0;
  killBanner = null;

  clearTimeout(gameOverTimer);
  clearTimeout(turnBannerTimer);
  if (els.turnBanner) els.turnBanner.classList.remove('show');

  updateCounts();
}

function other(player) {
  return player === 1 ? 2 : 1;
}

function inBounds(r, c) {
  return r >= 0 && r < N && c >= 0 && c < N;
}

function cellCenter(r, c) {
  return {
    x: BOARD_PAD + c * CELL + CELL / 2,
    y: BOARD_PAD + r * CELL + CELL / 2,
  };
}

function cellFromPoint(x, y) {
  if (
    x < BOARD_PAD ||
    x >= BOARD_PAD + BOARD_SIZE ||
    y < BOARD_PAD ||
    y >= BOARD_PAD + BOARD_SIZE
  ) {
    return null;
  }
  const c = Math.floor((x - BOARD_PAD) / CELL);
  const r = Math.floor((y - BOARD_PAD) / CELL);
  if (!inBounds(r, c)) return null;
  return { r, c };
}

function countStones(player) {
  let n = 0;
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const s = board[r][c];
      if (s && s.player === player) n++;
    }
  }
  return n;
}

function getValidMoves(r, c) {
  const moves = [];
  for (const d of DIRS) {
    const rr = r + d.dr;
    const cc = c + d.dc;
    if (inBounds(rr, cc) && !board[rr][cc]) moves.push({ r: rr, c: cc });
  }
  return moves;
}

function isValidMove(r, c) {
  return validMoves.some((m) => m.r === r && m.c === c);
}

function hasAnyLegalMove(player) {
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const s = board[r][c];
      if (!s || s.player !== player) continue;
      for (const d of DIRS) {
        const rr = r + d.dr;
        const cc = c + d.dc;
        if (inBounds(rr, cc) && !board[rr][cc]) return true;
      }
    }
  }
  return false;
}

/**
 * 이동한 돌을 기준으로 4방향을 검사해 포위된 상대 돌을 찾는다.
 * - 상대 돌이 연속으로 있어도 한 그룹으로 캡처
 * - 여러 방향 동시 캡처 가능
 * - 최대 MAX_CAPTURES개, 이동한 돌에서 가까운 순서
 */
function findCaptures(player, r, c) {
  const candidates = [];

  for (const dir of DIRS) {
    let rr = r + dir.dr;
    let cc = c + dir.dc;
    const group = [];

    while (
      inBounds(rr, cc) &&
      board[rr][cc] &&
      board[rr][cc].player !== player
    ) {
      group.push({ r: rr, c: cc });
      rr += dir.dr;
      cc += dir.dc;
    }

    if (
      group.length > 0 &&
      inBounds(rr, cc) &&
      board[rr][cc] &&
      board[rr][cc].player === player
    ) {
      group.forEach((cell, idx) => {
        candidates.push({
          r: cell.r,
          c: cell.c,
          dist: idx + 1,
          order: dir.order,
        });
      });
    }
  }

  candidates.sort((a, b) => a.dist - b.dist || a.order - b.order);
  return candidates.slice(0, MAX_CAPTURES);
}

function executeMove(fr, fc, tr, tc) {
  if (gameState !== 'PLAYING' || paused) return;
  if (millis() < inputLockUntil) return;
  if (!inBounds(fr, fc) || !inBounds(tr, tc)) return;

  const stone = board[fr][fc];
  if (!stone || stone.player !== currentPlayer) return;
  if (board[tr][tc]) return;
  if (Math.abs(fr - tr) + Math.abs(fc - tc) !== 1) return;

  // 이동
  board[tr][tc] = stone;
  board[fr][fc] = null;

  if (kingIds[currentPlayer] === stone.id) {
    kingLastPos[currentPlayer] = { r: tr, c: tc };
  }

  selected = null;
  validMoves = [];
  inputLockUntil = millis() + 420;

  const captures = findCaptures(currentPlayer, tr, tc);
  let kingCaptured = false;

  if (captures.length > 0) {
    for (const cap of captures) {
      const victim = board[cap.r][cap.c];
      if (!victim) continue;

      if (kingIds[victim.player] === victim.id) {
        kingCaptured = true;
        kingLastPos[victim.player] = { r: cap.r, c: cap.c };
      }

      spawnCaptureEffect(cap.r, cap.c, victim.player);
      board[cap.r][cap.c] = null;
    }

    const n = captures.length;
    const label =
      n >= 4 ? 'QUAD KILL' :
      n === 3 ? 'TRIPLE KILL' :
      n === 2 ? 'DOUBLE KILL' :
      'CAPTURE';

    setKillBanner(label, n >= 2 ? '#f0d49a' : '#e8d8b8');
    playCapture(n);
    shake = Math.max(shake, 4 + n * 2.2);
    flash = Math.max(flash, 0.08 + n * 0.035);
  } else {
    playMove();
  }

  updateCounts();

  if (kingCaptured) {
    setKillBanner('KING DOWN', '#f0d49a', 2200);
    kingFlash = 1;
    flash = 0.85;
    shake = 20;
    playKing();
    endGame(currentPlayer, 'king');
    return;
  }

  const opponent = other(currentPlayer);
  if (!hasAnyLegalMove(opponent)) {
    setStatus(`${PLAYER[opponent].name}이 더 이상 움직일 수 없습니다.`);
    endGame(currentPlayer, 'blocked');
    return;
  }

  beginTurn(opponent);
}

function beginTurn(player) {
  if (gameState !== 'PLAYING') return;

  currentPlayer = player;
  selected = null;
  validMoves = [];
  activeHandLock = null;
  resetGesture();
  inputLockUntil = Math.max(inputLockUntil, millis() + 180);

  updateHUD();
  showTurnBanner();
  setStatus(`${PLAYER[player].name}의 차례입니다. 자신의 돌을 선택하세요.`);

  if (!hasAnyLegalMove(player)) {
    endGame(other(player), 'blocked');
  }
}

function startGame() {
  if (kingIds[1] == null || kingIds[2] == null) {
    setStatus('두 플레이어의 왕이 모두 지정되어야 합니다.');
    return;
  }

  gameState = 'PLAYING';
  closeKingModal();
  hideAllScreens();
  if (els.kingBar) els.kingBar.classList.add('hidden');

  currentPlayer = 1;
  timeLeft = GAME_SECONDS;
  selected = null;
  validMoves = [];
  paused = false;
  activeHandLock = null;
  resetGesture();

  updateHUD();
  showTurnBanner('P1의 차례');
  setStatus('P1의 차례입니다. 자신의 돌을 선택하세요. 왕의 위치를 기억하세요.');
  ensureAudio();

  if (!hasAnyLegalMove(1)) {
    endGame(2, 'blocked');
  }
}

function endGame(winner, reason) {
  if (gameState === 'GAME_OVER') return;

  gameState = 'GAME_OVER';
  gameOverInfo = {
    winner,
    reason,
    p1Count: countStones(1),
    p2Count: countStones(2),
    timeLeft: Math.max(0, timeLeft),
  };

  selected = null;
  validMoves = [];
  activeHandLock = null;
  handCursor.visible = false;
  handCursor.pose = 'unknown';
  gesture.pose = 'unknown';

  updateHUD();
  updateKingReveals();

  if (reason !== 'king') {
    if (winner === 1 || winner === 2) playWin(winner);
    else playDraw();
  }

  const delay = reason === 'king' ? 1900 : 700;
  clearTimeout(gameOverTimer);
  gameOverTimer = setTimeout(() => {
    if (gameState === 'GAME_OVER') showGameOverScreen();
  }, delay);
}

function endGameByTime() {
  if (gameState !== 'PLAYING') return;
  const p1 = countStones(1);
  const p2 = countStones(2);
  if (p1 > p2) endGame(1, 'time');
  else if (p2 > p1) endGame(2, 'time');
  else endGame(null, 'draw');
}

function getKingReveal(player) {
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const s = board[r][c];
      if (s && s.player === player && s.id === kingIds[player]) {
        return { r, c, alive: true };
      }
    }
  }
  const last = kingLastPos[player];
  if (last) return { r: last.r, c: last.c, alive: false };
  return null;
}

function formatPos(pos) {
  if (!pos) return '???';
  return `${String.fromCharCode(65 + pos.c)}${pos.r + 1}`;
}

function formatTime(sec) {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

/* =========================
   5. Rendering
   ========================= */

function buildStars() {
  stars = [];
  for (let i = 0; i < 90; i++) {
    stars.push({
      x: random(width),
      y: random(height),
      size: random(1, 2.6),
      alpha: random(18, 85),
      phase: random(TAU),
    });
  }
}

function drawAmbient(now) {
  const ctx = drawingContext;

  const g = ctx.createLinearGradient(0, 0, width, height);
  g.addColorStop(0, '#0a0f15');
  g.addColorStop(0.5, '#101821');
  g.addColorStop(1, '#080b10');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height);

  const warm = ctx.createRadialGradient(150, 170, 10, 150, 170, 430);
  warm.addColorStop(0, 'rgba(240, 190, 110, 0.16)');
  warm.addColorStop(1, 'rgba(240, 190, 110, 0)');
  ctx.fillStyle = warm;
  ctx.fillRect(0, 0, width, height);

  const cool = ctx.createRadialGradient(640, 620, 10, 640, 620, 390);
  cool.addColorStop(0, 'rgba(70, 130, 180, 0.10)');
  cool.addColorStop(1, 'rgba(70, 130, 180, 0)');
  ctx.fillStyle = cool;
  ctx.fillRect(0, 0, width, height);

  noStroke();
  for (const s of stars) {
    const tw = 0.4 + 0.6 * sin(now / 1200 + s.phase);
    fill(217, 179, 108, s.alpha * tw);
    circle(s.x, s.y, s.size);
  }
}

function drawIntroScene(now) {
  push();

  const ctx = drawingContext;
  const glow = ctx.createRadialGradient(150, 210, 20, 150, 210, 230);
  glow.addColorStop(0, 'rgba(255, 200, 110, 0.28)');
  glow.addColorStop(1, 'rgba(255, 200, 110, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // 등잔 줄
  stroke(217, 179, 108, 80);
  strokeWeight(1.5);
  line(150, 0, 150, 110);

  // 등잔 몸체
  noStroke();
  fill(35, 25, 18);
  rect(112, 110, 76, 118, 14);
  stroke(217, 179, 108, 180);
  strokeWeight(2);
  noFill();
  rect(112, 110, 76, 118, 14);

  // 유리
  noStroke();
  fill(255, 190, 90, 60);
  rect(124, 126, 52, 86, 8);

  // 불꽃
  const flick = 0.8 + 0.2 * sin(now / 120);
  fill(255, 220, 140, 200);
  ellipse(150, 170, 12 * flick, 24 * flick);
  fill(255, 250, 220, 230);
  ellipse(150, 172, 5 * flick, 11 * flick);

  // 받침
  fill(35, 25, 18);
  rect(120, 228, 60, 10, 4);

  // 희미한 판
  const bx = 500;
  const by = 360;
  const bs = 240;
  const bc = bs / 7;
  noFill();
  stroke(217, 179, 108, 45);
  strokeWeight(1);
  for (let i = 0; i <= 7; i++) {
    line(bx + i * bc, by, bx + i * bc, by + bs);
    line(bx, by + i * bc, bx + bs, by + i * bc);
  }

  noStroke();
  fill(201, 76, 60, 90);
  circle(bx + bc * 2.5, by + bc * 5.5, bc * 0.55);
  fill(61, 111, 158, 90);
  circle(bx + bc * 4.5, by + bc * 1.5, bc * 0.55);

  // 워터마크
  textFont('serif');
  fill(217, 179, 108, 10);
  textSize(220);
  text('燈', 620, 200);
  textFont(FONT_STACK);

  pop();
}

function drawSetupScene(now) {
  const ctx = drawingContext;
  const g = ctx.createRadialGradient(width / 2, height / 2, 50, width / 2, height / 2, 500);
  g.addColorStop(0, 'rgba(217, 179, 108, 0.08)');
  g.addColorStop(1, 'rgba(217, 179, 108, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height);

  noFill();
  stroke(217, 179, 108, 18);
  strokeWeight(1);
  for (let i = 0; i <= 10; i++) {
    line(i * 76, 0, i * 76, height);
    line(0, i * 76, width, i * 76);
  }
}

function drawIdleScene(now) {
  const ctx = drawingContext;
  const g = ctx.createRadialGradient(width / 2, height / 2, 30, width / 2, height / 2, 470);
  g.addColorStop(0, 'rgba(217, 179, 108, 0.10)');
  g.addColorStop(1, 'rgba(217, 179, 108, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height);

  noFill();
  stroke(217, 179, 108, 24);
  strokeWeight(1);
  for (let i = 0; i <= 7; i++) {
    line(BOARD_PAD + i * CELL, BOARD_PAD, BOARD_PAD + i * CELL, BOARD_PAD + BOARD_SIZE);
    line(BOARD_PAD, BOARD_PAD + i * CELL, BOARD_PAD + BOARD_SIZE, BOARD_PAD + i * CELL);
  }
}

function drawBoardScene(now) {
  const isKingSelect =
    gameState === 'KING_SELECT_P1' || gameState === 'KING_SELECT_P2';
  const reveal = gameState === 'GAME_OVER';
  const glowPlayer = isKingSelect ? kingSelectPlayer : currentPlayer;

  push();

  if (shake > 0.2) {
    translate(random(-shake, shake), random(-shake, shake));
  }

  drawBoardBase(now, glowPlayer);

  // 돌
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const stone = board[r][c];
      if (!stone) continue;
      if (isKingSelect && stone.player !== kingSelectPlayer) continue;

      const pos = cellCenter(r, c);
      const isSelected = selected && selected.r === r && selected.c === c;
      const isLifted =
        isSelected &&
        mode === 'camera' &&
        handCursor.visible &&
        handCursor.pose === 'fist';

      if (isLifted) {
        drawLiftedSlot(pos.x, pos.y, stone.player);
      } else {
        drawStone(pos.x, pos.y, stone.player, {
          selected: isSelected,
          king: reveal && kingIds[stone.player] === stone.id,
        });
      }
    }
  }

  // 왕 지정 선택 강조
  if (isKingSelect && kingChoice) {
    const pos = cellCenter(kingChoice.r, kingChoice.c);
    drawSelectionRing(pos.x, pos.y, kingSelectPlayer, now, true);
    drawCrown(pos.x, pos.y - CELL * 0.52, 0.9, 255);
  }

  // 이동 가능 칸
  if (selected) {
    drawValidMoves(now);
  }

  // 호버
  if (isKingSelect) {
    if (mousePos) {
      const h = cellFromPoint(mousePos.x, mousePos.y);
      if (h && board[h.r][h.c] && board[h.r][h.c].player === kingSelectPlayer) {
        drawHoverCell(h, kingSelectPlayer);
      }
    }
  } else if (gameState === 'PLAYING') {
    if (mode === 'mouse' && mousePos) {
      const h = cellFromPoint(mousePos.x, mousePos.y);
      drawHoverCell(h, currentPlayer);
    }
  }

  // 손 커서
  if (gameState === 'PLAYING' && mode === 'camera' && handCursor.visible) {
    drawHandCursor(now);
  }

  // 제거된 왕의 흔적
  if (reveal) {
    drawKingReveals(now);
  }

  pop();
}

function drawBoardBase(now, glowPlayer) {
  const ctx = drawingContext;
  const c = PLAYER[glowPlayer] || PLAYER[1];

  // 바깥 그림자
  noStroke();
  fill(0, 0, 0, 110);
  rect(BOARD_PAD - 18, BOARD_PAD - 12, BOARD_SIZE + 36, BOARD_SIZE + 36, 28);

  // 현재 플레이어 색 글로우
  const pulse = 0.35 + 0.18 * sin(now / 420);
  noFill();
  stroke(c.glow);
  strokeWeight(5 + pulse * 4);
  rect(BOARD_PAD - 20, BOARD_PAD - 20, BOARD_SIZE + 40, BOARD_SIZE + 40, 26);

  // 나무 판
  const g = ctx.createLinearGradient(
    BOARD_PAD,
    BOARD_PAD,
    BOARD_PAD + BOARD_SIZE,
    BOARD_PAD + BOARD_SIZE
  );
  g.addColorStop(0, '#6f4d31');
  g.addColorStop(0.38, '#543a25');
  g.addColorStop(0.72, '#3e2a1b');
  g.addColorStop(1, '#2a1b11');
  ctx.fillStyle = g;
  roundRectPath(
    ctx,
    BOARD_PAD - 10,
    BOARD_PAD - 10,
    BOARD_SIZE + 20,
    BOARD_SIZE + 20,
    18
  );
  ctx.fill();

  // 나뭇결
  ctx.save();
  ctx.globalAlpha = 0.10;
  ctx.strokeStyle = '#f0d49a';
  ctx.lineWidth = 1;
  for (let i = 0; i < 18; i++) {
    const y = BOARD_PAD + (i / 18) * BOARD_SIZE;
    ctx.beginPath();
    ctx.moveTo(BOARD_PAD, y);
    ctx.bezierCurveTo(
      BOARD_PAD + BOARD_SIZE * 0.3,
      y + 4,
      BOARD_PAD + BOARD_SIZE * 0.7,
      y - 4,
      BOARD_PAD + BOARD_SIZE,
      y
    );
    ctx.stroke();
  }
  ctx.restore();

  // 테두리
  noFill();
  stroke(217, 179, 108, 190);
  strokeWeight(2);
  rect(BOARD_PAD - 10, BOARD_PAD - 10, BOARD_SIZE + 20, BOARD_SIZE + 20, 18);
  stroke(0, 0, 0, 90);
  strokeWeight(1);
  rect(BOARD_PAD - 5, BOARD_PAD - 5, BOARD_SIZE + 10, BOARD_SIZE + 10, 14);

  // 칸
  for (let r = 0; r < N; r++) {
    for (let cc = 0; cc < N; cc++) {
      const x = BOARD_PAD + cc * CELL;
      const y = BOARD_PAD + r * CELL;

      noStroke();
      fill((r + cc) % 2 === 0 ? 255 : 0, (r + cc) % 2 === 0 ? 7 : 12);
      rect(x + 2, y + 2, CELL - 4, CELL - 4, 7);

      noFill();
      stroke(217, 179, 108, 38);
      strokeWeight(1);
      rect(x, y, CELL, CELL);
    }
  }

  // 중앙 문양
  push();
  translate(width / 2, height / 2);
  noFill();
  stroke(217, 179, 108, 28);
  strokeWeight(1);
  circle(0, 0, CELL * 1.3);
  circle(0, 0, CELL * 0.7);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    line(
      cos(a) * CELL * 0.35,
      sin(a) * CELL * 0.35,
      cos(a) * CELL * 0.65,
      sin(a) * CELL * 0.65
    );
  }
  pop();

  // 좌표 라벨
  textSize(13);
  textStyle(NORMAL);
  fill(217, 179, 108, 150);
  for (let i = 0; i < N; i++) {
    text(String.fromCharCode(65 + i), BOARD_PAD + i * CELL + CELL / 2, BOARD_PAD - 24);
    text(String(i + 1), BOARD_PAD - 24, BOARD_PAD + i * CELL + CELL / 2);
  }
}

function drawStone(x, y, player, opts = {}) {
  const c = PLAYER[player];
  const r = CELL * 0.33;
  const ctx = drawingContext;

  // 그림자
  noStroke();
  fill(0, 0, 0, 95);
  ellipse(x + 2, y + 5, r * 2.1, r * 2.05);

  // 몸통 그라데이션
  const g = ctx.createRadialGradient(
    x - r * 0.35,
    y - r * 0.4,
    r * 0.1,
    x,
    y,
    r
  );
  g.addColorStop(0, c.light);
  g.addColorStop(0.55, c.main);
  g.addColorStop(1, c.dark);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();

  // 테두리
  noFill();
  stroke(c.rim);
  strokeWeight(1.5);
  circle(x, y, r * 2);
  noFill();
  stroke(0, 0, 0, 70);
  strokeWeight(1);
  circle(x, y, r * 1.82);

  // 하이라이트
  noStroke();
  fill(255, 255, 255, 38);
  ellipse(x - r * 0.3, y - r * 0.38, r * 0.7, r * 0.45);

  // 플레이어별 미세 문양 (왕도 동일)
  noFill();
  stroke(255, 255, 255, 55);
  strokeWeight(1.2);
  if (player === 1) {
    push();
    translate(x, y);
    rotate(PI / 4);
    rect(-r * 0.18, -r * 0.18, r * 0.36, r * 0.36, 2);
    pop();
  } else {
    circle(x, y, r * 0.5);
  }

  if (opts.selected) {
    drawSelectionRing(x, y, player, millis(), false);
  }

  if (opts.king) {
    drawCrown(x, y - r - 16, 1, 255);
    noFill();
    stroke(240, 212, 154, 200);
    strokeWeight(2);
    circle(x, y, r * 2 + 8);
  }
}

function drawSelectionRing(x, y, player, now, strong) {
  const c = PLAYER[player];
  const pulse = 0.5 + 0.5 * sin(now / 220);

  noFill();
  stroke(c.rim);
  strokeWeight(strong ? 3 : 2);
  circle(x, y, CELL * (0.78 + pulse * 0.06));

  stroke(c.glow);
  strokeWeight(6);
  circle(x, y, CELL * (0.84 + pulse * 0.08));

  drawingContext.setLineDash([5, 5]);
  stroke(c.rim);
  strokeWeight(1.2);
  circle(x, y, CELL * 0.94);
  drawingContext.setLineDash([]);
}

function drawCrown(x, y, s = 1, alpha = 255) {
  push();
  translate(x, y);
  noStroke();
  fill(240, 212, 154, alpha);
  triangle(-13 * s, 0, -7 * s, -16 * s, -1 * s, 0);
  triangle(-5 * s, 0, 0, -20 * s, 5 * s, 0);
  triangle(1 * s, 0, 7 * s, -16 * s, 13 * s, 0);
  rect(-13 * s, 0, 26 * s, 6 * s, 2 * s);
  fill(255, 255, 255, alpha * 0.5);
  rect(-13 * s, 0, 26 * s, 2 * s, 1 * s);
  pop();
}

function drawLiftedSlot(x, y, player) {
  const c = PLAYER[player];

  noFill();
  drawingContext.setLineDash([4, 4]);
  stroke(c.rim);
  strokeWeight(1.5);
  circle(x, y, CELL * 0.62);
  drawingContext.setLineDash([]);

  noStroke();
  fill(c.rgb[0], c.rgb[1], c.rgb[2], 28);
  circle(x, y, CELL * 0.5);
}

function drawValidMoves(now) {
  const c = PLAYER[currentPlayer];
  const pulse = 0.5 + 0.5 * sin(now / 260);

  for (const m of validMoves) {
    const p = cellCenter(m.r, m.c);

    noStroke();
    fill(c.rgb[0], c.rgb[1], c.rgb[2], 35);
    circle(p.x, p.y, CELL * 0.5);

    noFill();
    stroke(c.rim);
    strokeWeight(1.5);
    circle(p.x, p.y, CELL * (0.5 + pulse * 0.08));

    noStroke();
    fill(240, 212, 154, 180);
    circle(p.x, p.y, 5 + pulse * 2);
  }
}

function drawHoverCell(cell, player) {
  if (!cell) return;
  const p = cellCenter(cell.r, cell.c);
  const stone = board[cell.r][cell.c];
  const valid =
    selected && validMoves.some((m) => m.r === cell.r && m.c === cell.c);

  if (valid) {
    noFill();
    stroke(240, 212, 154, 230);
    strokeWeight(2.5);
    circle(p.x, p.y, CELL * 0.72);
  } else if (stone && stone.player === player) {
    noFill();
    stroke(PLAYER[player].rim);
    strokeWeight(1.5);
    circle(p.x, p.y, CELL * 0.78);
  } else if (!stone && selected) {
    noFill();
    stroke(201, 76, 60, 120);
    strokeWeight(1.5);
    const s = CELL * 0.12;
    line(p.x - s, p.y - s, p.x + s, p.y + s);
    line(p.x + s, p.y - s, p.x - s, p.y + s);
  }
}

function drawHandCursor(now) {
  if (!handCursor.visible || !handCursor.cell) return;

  const c = PLAYER[currentPlayer];
  const cell = handCursor.cell;
  const p = cellCenter(cell.r, cell.c);
  const x = BOARD_PAD + cell.c * CELL;
  const y = BOARD_PAD + cell.r * CELL;

  // 현재 카메라 칸 강조
  noStroke();
  fill(c.rgb[0], c.rgb[1], c.rgb[2], 24);
  rect(x + 2, y + 2, CELL - 4, CELL - 4, 8);

  noFill();
  stroke(c.rim);
  strokeWeight(3);
  rect(x + 3, y + 3, CELL - 6, CELL - 6, 8);

  // 손동작 라벨
  const label = handCursor.pose === 'fist' ? '주먹' : '보자기';
  const labelW = 46;
  noStroke();
  fill(10, 14, 20, 210);
  rect(p.x - labelW / 2, y - 22, labelW, 18, 9);
  fill(240, 212, 154, 220);
  textSize(10);
  textStyle(BOLD);
  text(label, p.x, y - 13);
  textStyle(NORMAL);

  if (selected && handCursor.pose === 'fist') {
    // 집은 돌을 현재 칸에 표시
    drawStone(p.x, p.y, currentPlayer, { selected: false, king: false });

    const from = cellCenter(selected.r, selected.c);
    noFill();
    stroke(240, 212, 154, 180);
    strokeWeight(1);
    drawingContext.setLineDash([3, 4]);
    line(from.x, from.y, p.x, p.y);
    drawingContext.setLineDash([]);

    const valid = isValidMove(cell.r, cell.c);
    const same = cell.r === selected.r && cell.c === selected.c;
    if (!valid && !same) {
      noFill();
      stroke(201, 76, 60, 220);
      strokeWeight(4);
      const s = CELL * 0.16;
      line(p.x - s, p.y - s, p.x + s, p.y + s);
      line(p.x + s, p.y - s, p.x - s, p.y + s);
    }
  }
}

function drawKingReveals(now) {
  for (const player of [1, 2]) {
    const reveal = getKingReveal(player);
    if (!reveal || reveal.alive) continue;
    if (reveal.r == null || reveal.c == null) continue;

    const p = cellCenter(reveal.r, reveal.c);
    push();
    noFill();
    drawingContext.setLineDash([4, 4]);
    stroke(PLAYER[player].rim);
    strokeWeight(1.5);
    circle(p.x, p.y, CELL * 0.72);
    drawingContext.setLineDash([]);
    drawCrown(p.x, p.y - CELL * 0.5, 0.9, 110);

    noStroke();
    fill(10, 13, 18, 190);
    rect(p.x - 34, p.y + CELL * 0.24, 68, 18, 8);
    fill(240, 212, 154, 220);
    textSize(10);
    textStyle(BOLD);
    text('왕 · 제거', p.x, p.y + CELL * 0.24 + 9);
    textStyle(NORMAL);
    pop();
  }
}

/* =========================
   6. Effects
   ========================= */

function spawnCaptureEffect(r, c, player) {
  const p = cellCenter(r, c);
  const c1 = PLAYER[player];

  for (let i = 0; i < 16; i++) {
    const a = random(TAU);
    const sp = random(50, 220);
    const gold = i % 3 === 0;

    particles.push({
      x: p.x,
      y: p.y,
      vx: cos(a) * sp,
      vy: sin(a) * sp - 50,
      life: random(0.45, 0.9),
      maxLife: 0.9,
      size: random(2, 5),
      r: gold ? 240 : c1.rgb[0],
      g: gold ? 212 : c1.rgb[1],
      b: gold ? 154 : c1.rgb[2],
    });
  }

  rings.push({
    x: p.x,
    y: p.y,
    radius: CELL * 0.25,
    life: 0.45,
    maxLife: 0.45,
    rgb: c1.rgb,
  });

  rings.push({
    x: p.x,
    y: p.y,
    radius: CELL * 0.18,
    life: 0.65,
    maxLife: 0.65,
    rgb: [240, 212, 154],
  });
}

function updateEffects(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 240 * dt;
    p.life -= dt;
    if (p.life <= 0) particles.splice(i, 1);
  }

  for (let i = rings.length - 1; i >= 0; i--) {
    const r = rings[i];
    r.radius += 260 * dt;
    r.life -= dt;
    if (r.life <= 0) rings.splice(i, 1);
  }

  shake = Math.max(0, shake - 70 * dt);
  flash = Math.max(0, flash - 2.2 * dt);
  kingFlash = Math.max(0, kingFlash - 0.7 * dt);
}

function drawEffects() {
  // 파티클
  noStroke();
  for (const p of particles) {
    const a = Math.max(0, p.life / p.maxLife);
    fill(p.r, p.g, p.b, 255 * a);
    circle(p.x, p.y, p.size * (0.6 + a * 0.8));
  }

  // 링
  for (const r of rings) {
    const a = Math.max(0, r.life / r.maxLife);
    noFill();
    stroke(r.rgb[0], r.rgb[1], r.rgb[2], 220 * a);
    strokeWeight(2.5);
    circle(r.x, r.y, r.radius);
  }

  // 킬 배너
  if (killBanner) {
    const t = (millis() - killBanner.start) / killBanner.duration;
    if (t >= 1) {
      killBanner = null;
    } else {
      const popScale =
        t < 0.18 ? map(t, 0, 0.18, 0.55, 1.12) :
        t < 0.32 ? map(t, 0.18, 0.32, 1.12, 1) :
        1;
      const alpha = t > 0.72 ? map(t, 0.72, 1, 1, 0) : 1;

      push();
      translate(width / 2, height / 2);
      scale(popScale);

      noStroke();
      fill(8, 11, 15, 185 * alpha);
      rect(-300, -62, 600, 124, 22);
      noFill();
      stroke(217, 179, 108, 150 * alpha);
      strokeWeight(1.5);
      rect(-300, -62, 600, 124, 22);

      textAlign(CENTER, CENTER);
      textStyle(BOLD);
      textSize(56);
      fill(0, 0, 0, 180 * alpha);
      text(killBanner.text, 4, 4);
      fill(killBanner.rgb[0], killBanner.rgb[1], killBanner.rgb[2], 255 * alpha);
      text(killBanner.text, 0, 0);
      pop();
      textStyle(NORMAL);
    }
  }

  // 플래시
  if (flash > 0.001) {
    noStroke();
    fill(255, 255, 255, 255 * Math.min(0.55, flash));
    rect(0, 0, width, height);
  }

  if (kingFlash > 0.001) {
    noStroke();
    fill(240, 212, 154, 120 * kingFlash);
    rect(0, 0, width, height);
    noFill();
    stroke(240, 212, 154, 180 * kingFlash);
    strokeWeight(10);
    rect(10, 10, width - 20, height - 20, 24);
  }
}

function setKillBanner(text, color, duration = 1500) {
  killBanner = {
    text,
    rgb: hexToRgb(color),
    start: millis(),
    duration,
  };
}

/* =========================
   7. Input
   ========================= */

function handleBoardPointer(x, y) {
  const cell = cellFromPoint(x, y);
  if (!cell) return;

  if (gameState === 'KING_SELECT_P1' || gameState === 'KING_SELECT_P2') {
    handleKingSelectClick(cell.r, cell.c);
    return;
  }

  if (gameState !== 'PLAYING' || paused) return;
  if (millis() < inputLockUntil) return;

  if (!selected) {
    trySelectAt(cell.r, cell.c);
    return;
  }

  if (cell.r === selected.r && cell.c === selected.c) {
    cancelSelection('선택이 취소되었습니다.');
    return;
  }

  if (isValidMove(cell.r, cell.c)) {
    const from = { r: selected.r, c: selected.c };
    selected = null;
    validMoves = [];
    executeMove(from.r, from.c, cell.r, cell.c);
    return;
  }

  const stone = board[cell.r][cell.c];
  if (stone && stone.player === currentPlayer) {
    trySelectAt(cell.r, cell.c);
  } else {
    cancelSelection('이동할 수 없는 위치입니다. 원래 자리로 돌아갑니다.');
  }
}

function trySelectAt(r, c) {
  if (!inBounds(r, c)) return false;
  const stone = board[r][c];
  if (!stone || stone.player !== currentPlayer) {
    setStatus('자신의 돌을 선택하세요.');
    return false;
  }

  selected = { r, c, stone };
  validMoves = getValidMoves(r, c);
  playSelect();
  setStatus('이동할 칸을 선택하세요. (카메라: 핀치를 풀면 놓입니다)');
  return true;
}

function cancelSelection(msg) {
  if (!selected) return;
  selected = null;
  validMoves = [];
  if (msg) setStatus(msg);
  if (
    msg &&
    (msg.includes('이동할 수 없는') || msg.includes('보드 밖'))
  ) {
    playError();
  }
}

function handleKingSelectClick(r, c) {
  const stone = board[r][c];
  if (!stone || stone.player !== kingSelectPlayer) {
    setStatus('자신의 돌을 선택하세요.');
    return;
  }

  kingChoice = { r, c, stone };
  playSelect();
  updateKingBar();
  openKingModal();
  setStatus(`${formatPos(kingChoice)}의 돌을 왕으로 지정할까요?`);
}

/* =========================
   8. Camera / hand pose
   ========================= */

function cameraErrorMessage(err) {
  if (!err) return '카메라를 시작할 수 없습니다.';

  switch (err.name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return '카메라 권한이 거부되었습니다. 브라우저 주소창의 카메라 권한과 macOS 시스템 설정(개인정보 보호 및 보안 → 카메라)을 확인해 주세요.';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return '카메라 장치를 찾을 수 없습니다. 웹캠 연결을 확인해 주세요.';
    case 'NotReadableError':
    case 'TrackStartError':
      return '카메라를 다른 앱이 사용 중이거나 읽을 수 없습니다. 다른 앱을 종료한 뒤 다시 시도해 주세요.';
    case 'OverconstrainedError':
      return '요청한 카메라 설정을 지원하지 않습니다. 다시 시도해 주세요.';
    case 'SecurityError':
      return '보안 정책으로 카메라를 사용할 수 없습니다. localhost 또는 HTTPS에서 실행해 주세요.';
    default:
      return err.message || '카메라를 시작할 수 없습니다.';
  }
}

async function setupCamera() {
  if (cameraRequested && !cameraError) return;

  cameraRequested = true;
  cameraError = null;
  cameraReady = false;
  modelReady = false;
  modelLoading = false;
  hands = [];
  activeHandLock = null;
  handCursor.visible = false;

  updateCameraStatus();
  setStatus('카메라를 연결하는 중...');

  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('이 브라우저에서는 카메라를 사용할 수 없습니다.');
    }

    stopCamera();

    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: VIDEO_W },
        height: { ideal: VIDEO_H },
        facingMode: 'user',
      },
      audio: false,
    });

    videoEl = document.createElement('video');
    videoEl.srcObject = cameraStream;
    videoEl.autoplay = true;
    videoEl.playsInline = true;
    videoEl.muted = true;
    videoEl.setAttribute('aria-hidden', 'true');
    videoEl.style.position = 'fixed';
    videoEl.style.left = '-9999px';
    videoEl.style.width = '1px';
    videoEl.style.height = '1px';
    document.body.appendChild(videoEl);

    await videoEl.play();

    await new Promise((resolve, reject) => {
      if (videoEl.readyState >= 2) {
        resolve();
        return;
      }
      const timer = setTimeout(
        () => reject(new Error('카메라 영상을 시작하지 못했습니다.')),
        8000
      );
      videoEl.onloadeddata = () => {
        clearTimeout(timer);
        resolve();
      };
    });

    cameraReady = true;
    cameraRequested = true;
    updateCameraStatus();
    setStatus('카메라 연결 완료. 손 인식 모델을 불러오는 중...');

    await initHandPose();
  } catch (err) {
    console.error(err);
    cameraError = cameraErrorMessage(err);
    cameraReady = false;
    modelReady = false;
    modelLoading = false;
    cameraRequested = false;
    mode = 'mouse';

    stopCamera();
    updateCameraStatus();
    updateHUD();
    setStatus(`카메라 오류: ${cameraError} 마우스 모드로 전환했습니다.`);
  }
}

async function initHandPose() {
  if (typeof ml5 === 'undefined') {
    throw new Error('ml5.js를 불러오지 못했습니다. 인터넷 연결을 확인하세요.');
  }

  modelLoading = true;
  updateCameraStatus();

  handPose = await Promise.race([
    ml5.handPose({ maxHands: 2, flipped: true }),
    new Promise((_, reject) =>
      setTimeout(
        () => reject(new Error('손 인식 모델 로딩 시간이 초과되었습니다.')),
        25000
      )
    ),
  ]);

  modelReady = true;
  modelLoading = false;

  handPose.detectStart(videoEl, (results) => {
    hands = Array.isArray(results) ? results : [];
    lastHandsAt = millis();
  });

  updateCameraStatus();
  updateHUD();
  setStatus('카메라 모드 준비 완료. 손을 보여주세요.');
}

function stopCamera() {
  if (handPose && typeof handPose.detectStop === 'function') {
    try {
      handPose.detectStop();
    } catch (e) {
      // ignore
    }
  }
  handPose = null;

  if (cameraStream) {
    cameraStream.getTracks().forEach((t) => t.stop());
    cameraStream = null;
  }

  if (videoEl) {
    videoEl.srcObject = null;
    if (videoEl.parentNode) videoEl.parentNode.removeChild(videoEl);
    videoEl = null;
  }

  cameraReady = false;
  modelReady = false;
  modelLoading = false;
  hands = [];
  activeHandLock = null;
  handCursor.visible = false;
}

function updateHandInput(now) {
  if (mode !== 'camera' || gameState !== 'PLAYING' || paused) {
    handCursor.visible = false;
    handCursor.pose = 'unknown';
    return;
  }

  if (!cameraReady || !modelReady) {
    handCursor.visible = false;
    return;
  }

  if (hands.length === 0 || now - lastHandsAt > 1200) {
    handCursor.visible = false;

    if (selected && now - lastHandSeenAt > 1200) {
      cancelSelection('손을 놓쳐 돌이 원래 자리로 돌아갔습니다.');
      resetGesture();
    }

    if (!selected && now - lastHandSeenAt > 1200 && gesture.pose !== 'unknown') {
      resetGesture();
    }

    if (!selected && now - lastNoHandMsgAt > 2500) {
      lastNoHandMsgAt = now;
      setStatus(
        `${PLAYER[currentPlayer].name}: 화면 ${
          currentPlayer === 1 ? '왼쪽' : '오른쪽'
        }에서 손을 보여주세요.`
      );
    }
    return;
  }

  const hand = getActiveHand(now);
  if (!hand) {
    handCursor.visible = false;

    if (selected && now - lastHandSeenAt > 1200) {
      cancelSelection('손을 놓쳐 돌이 원래 자리로 돌아갔습니다.');
      resetGesture();
    }

    if (!selected && now - lastHandSeenAt > 1200 && gesture.pose !== 'unknown') {
      resetGesture();
    }

    if (!selected && now - lastNoHandMsgAt > 2500) {
      lastNoHandMsgAt = now;
      setStatus(
        `${PLAYER[currentPlayer].name}: 화면 ${
          currentPlayer === 1 ? '왼쪽' : '오른쪽'
        }에서 손을 보여주세요.`
      );
    }
    return;
  }

  lastHandSeenAt = now;

  const kp = hand.keypoints;
  const wrist = kp[0];
  const palm = kp[9];

  if (!wrist || !palm) {
    handCursor.visible = false;
    return;
  }

  const vw = videoEl.videoWidth || VIDEO_W;
  const vh = videoEl.videoHeight || VIDEO_H;

  // 손바닥 중심을 카메라 4×4 칸에 대응
  let nx = palm.x / vw;
  let ny = palm.y / vh;
  nx = constrain(nx, 0, 0.999);
  ny = constrain(ny, 0, 0.999);

  const col = constrain(Math.floor(nx * N), 0, N - 1);
  const row = constrain(Math.floor(ny * N), 0, N - 1);

  handCursor.cell = { r: row, c: col };
  const center = cellCenter(row, col);
  handCursor.x = center.x;
  handCursor.y = center.y;
  handCursor.visible = true;

  // 손바닥(보자기) / 주먹 분류
  let extended = 0;
  const fingers = [
    { tip: 8, pip: 6 },
    { tip: 12, pip: 10 },
    { tip: 16, pip: 14 },
    { tip: 20, pip: 18 },
  ];

  for (const f of fingers) {
    const tip = kp[f.tip];
    const pip = kp[f.pip];
    if (!tip || !pip) continue;
    const tipDist = dist(tip.x, tip.y, wrist.x, wrist.y);
    const pipDist = dist(pip.x, pip.y, wrist.x, wrist.y);
    if (tipDist > pipDist * 1.08) extended++;
  }

  const rawOpen = extended >= 3;
  const rawFist = extended <= 1;
  updatePoseState(rawOpen, rawFist, now);
}

function getActiveHand(now) {
  const vw = videoEl.videoWidth || VIDEO_W;

  if (activeHandLock) {
    let best = null;
    let bestDist = 150;

    for (const hand of hands) {
      const wrist = hand.keypoints && hand.keypoints[0];
      if (!wrist) continue;
      const d = dist(wrist.x, wrist.y, activeHandLock.wrist.x, activeHandLock.wrist.y);
      if (d < bestDist) {
        bestDist = d;
        best = hand;
      }
    }

    if (best) {
      activeHandLock.wrist = {
        x: best.keypoints[0].x,
        y: best.keypoints[0].y,
      };
      activeHandLock.lostAt = 0;
      return best;
    }

    if (!activeHandLock.lostAt) activeHandLock.lostAt = now;
    if (now - activeHandLock.lostAt > 900) {
      activeHandLock = null;
      return null;
    }
    return null;
  }

  const zone = currentPlayer === 1 ? [0, 0.48] : [0.52, 1];
  let best = null;
  let bestScore = Infinity;

  for (const hand of hands) {
    const palm = hand.keypoints && hand.keypoints[9];
    if (!palm) continue;
    const nx = palm.x / vw;
    if (nx >= zone[0] && nx <= zone[1]) {
      const center = (zone[0] + zone[1]) / 2;
      const score = Math.abs(nx - center);
      if (score < bestScore) {
        bestScore = score;
        best = hand;
      }
    }
  }

  if (best) {
    activeHandLock = {
      wrist: { x: best.keypoints[0].x, y: best.keypoints[0].y },
      lostAt: 0,
    };
    return best;
  }

  return null;
}

function updatePoseState(rawOpen, rawFist, now) {
  handCursor.pose = gesture.pose;

  if (now < gesture.cooldownUntil) return;

  if (rawOpen && gesture.pose !== 'open') {
    gesture.stable++;
    if (gesture.stable >= 3) {
      const previous = gesture.pose;
      gesture.pose = 'open';
      gesture.stable = 0;
      handCursor.pose = 'open';
      if (previous === 'fist') onDrop(now);
    }
  } else if (rawFist && gesture.pose !== 'fist') {
    gesture.stable++;
    if (gesture.stable >= 3) {
      const previous = gesture.pose;
      gesture.pose = 'fist';
      gesture.stable = 0;
      handCursor.pose = 'fist';
      if (previous === 'open') onGrab(now);
    }
  } else {
    gesture.stable = 0;
  }
}

function onGrab(now) {
  if (now < inputLockUntil || gameState !== 'PLAYING' || paused) return;
  if (selected) return;
  if (!handCursor.cell) return;

  const stone = board[handCursor.cell.r][handCursor.cell.c];
  if (stone && stone.player === currentPlayer) {
    trySelectAt(handCursor.cell.r, handCursor.cell.c);
    setStatus('돌을 집었습니다. 옮길 칸으로 손을 이동한 뒤 손바닥을 펴세요.');
  } else {
    setStatus('자신의 돌 위에서 주먹을 쥐어 주세요.');
  }
}

function onDrop(now) {
  if (gameState !== 'PLAYING' || paused) {
    selected = null;
    validMoves = [];
    return;
  }

  if (!selected) return;

  if (!handCursor.cell) {
    cancelSelection('손이 보드 밖에 있습니다. 원래 자리로 돌아갑니다.');
    gesture.cooldownUntil = now + 380;
    return;
  }

  const cell = handCursor.cell;

  if (cell.r === selected.r && cell.c === selected.c) {
    cancelSelection('이동이 취소되었습니다.');
    gesture.cooldownUntil = now + 380;
    return;
  }

  if (isValidMove(cell.r, cell.c)) {
    const from = { r: selected.r, c: selected.c };
    selected = null;
    validMoves = [];
    executeMove(from.r, from.c, cell.r, cell.c);
  } else {
    cancelSelection('이동할 수 없는 칸입니다. 원래 자리로 돌아갑니다.');
  }

  gesture.cooldownUntil = now + 380;
}

function resetGesture() {
  gesture.pose = 'unknown';
  gesture.stable = 0;
  gesture.cooldownUntil = millis() + 300;
  handCursor.pose = 'unknown';
}

/* =========================
   9. Camera preview
   ========================= */

function drawCameraPreviewToHud() {
  if (els.cameraPreview) drawCameraPreviewTo(els.cameraPreview);
}

function drawCameraPreviewToSetup() {
  if (gameState === 'CAMERA_SETUP' && els.cameraPreviewSetup) {
    drawCameraPreviewTo(els.cameraPreviewSetup);
  }
}

function drawCameraPreviewTo(cv) {
  const ctx = cv.getContext('2d');
  if (!ctx) return;

  const cw = cv.width;
  const ch = cv.height;

  ctx.clearRect(0, 0, cw, ch);
  ctx.fillStyle = '#070a0e';
  ctx.fillRect(0, 0, cw, ch);

  if (!cameraReady || !videoEl || videoEl.readyState < 2) {
    ctx.strokeStyle = 'rgba(217, 179, 108, 0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(8, 8, cw - 16, ch - 16);

    ctx.fillStyle = cameraError ? '#e78a7a' : 'rgba(244, 234, 215, 0.6)';
    ctx.font = `600 ${Math.max(
      12,
      cw * 0.035
    )}px "Apple SD Gothic Neo", "Malgun Gothic", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(cameraError ? '카메라 오류' : '카메라 대기 중', cw / 2, ch / 2);
    return;
  }

  const vw = videoEl.videoWidth || VIDEO_W;
  const vh = videoEl.videoHeight || VIDEO_H;
  const fitScale = Math.min(cw / vw, ch / vh);
  const dw = vw * fitScale;
  const dh = vh * fitScale;
  const dx = (cw - dw) / 2;
  const dy = (ch - dh) / 2;

  // 좌우 반전 영상
  ctx.save();
  ctx.translate(cw, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(videoEl, dx, dy, dw, dh);
  ctx.restore();

  // 4×4 카메라 그리드
  const gw = dw / N;
  const gh = dh / N;

  ctx.strokeStyle = 'rgba(217, 179, 108, 0.42)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= N; i++) {
    const gx = dx + i * gw;
    const gy = dy + i * gh;
    ctx.beginPath();
    ctx.moveTo(gx, dy);
    ctx.lineTo(gx, dy + dh);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(dx, gy);
    ctx.lineTo(dx + dw, gy);
    ctx.stroke();
  }

  // 그리드 라벨
  ctx.font = '700 10px "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = 'rgba(240, 212, 154, 0.8)';
  for (let c = 0; c < N; c++) {
    ctx.fillText(String.fromCharCode(65 + c), dx + (c + 0.5) * gw, dy + 3);
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (let r = 0; r < N; r++) {
    ctx.fillText(String(r + 1), dx + 4, dy + (r + 0.5) * gh);
  }

  // P1/P2 손 구역 라벨 (하단)
  ctx.font = '700 10px "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = 'rgba(239, 123, 103, 0.8)';
  ctx.fillText('P1', dx + 8, dy + dh - 6);
  ctx.fillStyle = 'rgba(119, 179, 224, 0.8)';
  ctx.textAlign = 'right';
  ctx.fillText('P2', dx + dw - 8, dy + dh - 6);

  // 현재 손이 가리키는 칸 강조
  if (handCursor.visible && handCursor.cell) {
    const hx = dx + handCursor.cell.c * gw;
    const hy = dy + handCursor.cell.r * gh;
    ctx.fillStyle =
      currentPlayer === 1
        ? 'rgba(201, 76, 60, 0.22)'
        : 'rgba(61, 111, 158, 0.22)';
    ctx.fillRect(hx, hy, gw, gh);
    ctx.strokeStyle = currentPlayer === 1 ? '#ef7b67' : '#77b3e0';
    ctx.lineWidth = 2;
    ctx.strokeRect(hx + 1, hy + 1, gw - 2, gh - 2);
  }

  // 손
  for (const hand of hands) {
    const kp = hand.keypoints;
    if (!kp || kp.length < 21) continue;

    const wrist = kp[0];
    const palm = kp[9];
    if (!wrist || !palm) continue;

    const isActive =
      activeHandLock &&
      Math.hypot(
        wrist.x - activeHandLock.wrist.x,
        wrist.y - activeHandLock.wrist.y
      ) < 80;

    const color = isActive
      ? currentPlayer === 1
        ? '#ef7b67'
        : '#77b3e0'
      : 'rgba(244, 234, 215, 0.55)';

    // 골격
    ctx.strokeStyle = isActive ? color : 'rgba(244, 234, 215, 0.28)';
    ctx.lineWidth = isActive ? 1.6 : 1;
    for (const [a, b] of HAND_CONNECTIONS) {
      const p1 = kp[a];
      const p2 = kp[b];
      if (!p1 || !p2) continue;

      const x1 = dx + (p1.x / vw) * dw;
      const y1 = dy + (p1.y / vh) * dh;
      const x2 = dx + (p2.x / vw) * dw;
      const y2 = dy + (p2.y / vh) * dh;

      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    // 관절
    ctx.fillStyle = color;
    for (const p of kp) {
      const px = dx + (p.x / vw) * dw;
      const py = dy + (p.y / vh) * dh;
      ctx.beginPath();
      ctx.arc(px, py, isActive ? 2.2 : 1.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // 손바닥 중심
    const px = dx + (palm.x / vw) * dw;
    const py = dy + (palm.y / vh) * dh;
    ctx.beginPath();
    ctx.arc(px, py, isActive ? 7 : 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#f0d49a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px, py, isActive ? 12 : 7, 0, Math.PI * 2);
    ctx.stroke();

    // 손동작 라벨
    if (isActive) {
      const poseLabel =
        handCursor.pose === 'fist'
          ? '주먹'
          : handCursor.pose === 'open'
          ? '보자기'
          : '...';
      ctx.font = '700 11px "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
      ctx.fillStyle = '#f0d49a';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(poseLabel, px + 14, py - 8);
    }

    // 손 라벨
    const zone = palm.x / vw < 0.5 ? 'P1' : 'P2';
    const lx = dx + (wrist.x / vw) * dw;
    const ly = dy + (wrist.y / vh) * dh;

    ctx.font = '700 11px "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText(isActive ? `${zone} · 활성` : zone, lx + 6, ly - 6);
  }

  // 테두리
  ctx.strokeStyle = 'rgba(217, 179, 108, 0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(dx, dy, dw, dh);
}

/* =========================
   10. UI / screens
   ========================= */

function cacheDom() {
  const $ = (id) => document.getElementById(id);

  els = {
    timer: $('timer'),
    timerBox: $('timer-box'),
    p1Panel: $('panel-p1'),
    p2Panel: $('panel-p2'),
    p1Count: $('p1-count'),
    p2Count: $('p2-count'),
    p1TurnChip: $('p1-turn-chip'),
    p2TurnChip: $('p2-turn-chip'),
    p1KingStatus: $('p1-king-status'),
    p2KingStatus: $('p2-king-status'),
    turnBanner: $('turn-banner'),
    kingBar: $('king-bar'),
    kingBarBadge: $('king-bar-badge'),
    kingBarTitle: $('king-bar-title'),
    kingBarDesc: $('king-bar-desc'),
    kingBarConfirm: $('king-bar-confirm'),
    kingBarChoice: $('king-bar-choice'),
    btnKingConfirm: $('btn-king-confirm'),
    btnKingCancel: $('btn-king-cancel'),
    btnKingRandom: $('btn-king-random'),
    kingHint: $('king-hint'),
    kingModal: $('king-modal'),
    kingModalEyebrow: $('king-modal-eyebrow'),
    kingModalText: $('king-modal-text'),
    btnKingModalConfirm: $('btn-king-modal-confirm'),
    btnKingModalRandom: $('btn-king-modal-random'),
    btnKingModalCancel: $('btn-king-modal-cancel'),
    statusMessage: $('status-message'),
    cameraStatus: $('camera-status'),
    cameraHelp: $('camera-help'),
    cameraPreview: $('camera-preview'),
    cameraPreviewSetup: $('camera-preview-setup'),
    cameraSetupStatus: $('camera-setup-status'),
    btnCameraRequest: $('btn-camera-request'),
    btnCameraContinue: $('btn-camera-continue'),
    btnCameraMouse: $('btn-camera-mouse'),
    btnCameraBack: $('btn-camera-back'),
    screenIntro: $('screen-intro'),
    screenCamera: $('screen-camera'),
    screenPrivacy: $('screen-privacy'),
    screenGameover: $('screen-gameover'),
    privacyCard: $('privacy-card'),
    privacyEyebrow: $('privacy-eyebrow'),
    privacyTitle: $('privacy-title'),
    privacyText: $('privacy-text'),
    btnPrivacyReady: $('btn-privacy-ready'),
    gameoverTitle: $('gameover-title'),
    gameoverReason: $('gameover-reason'),
    p1KingPos: $('p1-king-pos'),
    p1KingState: $('p1-king-state'),
    p2KingPos: $('p2-king-pos'),
    p2KingState: $('p2-king-state'),
    finalCounts: $('final-counts'),
    btnGameoverRematch: $('btn-gameover-rematch'),
    btnGameoverRestart: $('btn-gameover-restart'),
    rulesModal: $('rules-modal'),
    btnCloseRules: $('btn-close-rules'),
    btnRules: $('btn-rules'),
    btnSound: $('btn-sound'),
    btnRestart: $('btn-restart'),
    btnModeCamera: $('btn-mode-camera'),
    btnModeMouse: $('btn-mode-mouse'),
    btnStartCamera: $('btn-start-camera'),
    btnStartMouse: $('btn-start-mouse'),
    btnIntroRules: $('btn-intro-rules'),
  };
}

function bindEvents() {
  // 캔버스 포인터
  gameCanvas.elt.style.touchAction = 'none';

  gameCanvas.elt.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();

    const rect = gameCanvas.elt.getBoundingClientRect();
    const x = (e.clientX - rect.left) * (width / rect.width);
    const y = (e.clientY - rect.top) * (height / rect.height);
    handleBoardPointer(x, y);
  });

  gameCanvas.elt.addEventListener('pointermove', (e) => {
    const rect = gameCanvas.elt.getBoundingClientRect();
    mousePos = {
      x: (e.clientX - rect.left) * (width / rect.width),
      y: (e.clientY - rect.top) * (height / rect.height),
    };
  });

  gameCanvas.elt.addEventListener('pointerleave', () => {
    mousePos = null;
  });

  // 인트로
  els.btnStartCamera.addEventListener('click', () => {
    ensureAudio();
    mode = 'camera';
    startCameraSetup();
  });

  els.btnStartMouse.addEventListener('click', () => {
    ensureAudio();
    mode = 'mouse';
    showPrivacy('P1');
  });

  els.btnIntroRules.addEventListener('click', openRules);

  // 카메라 준비
  els.btnCameraRequest.addEventListener('click', () => {
    ensureAudio();
    setupCamera();
  });

  els.btnCameraContinue.addEventListener('click', () => {
    if (cameraReady && modelReady) {
      showPrivacy('P1');
    } else {
      setStatus('카메라와 손 인식 모델이 아직 준비되지 않았습니다.');
    }
  });

  els.btnCameraMouse.addEventListener('click', () => {
    mode = 'mouse';
    showPrivacy('P1');
  });

  els.btnCameraBack.addEventListener('click', goIntro);

  // 비공개 화면
  els.btnPrivacyReady.addEventListener('click', () => {
    if (typeof privacyNext === 'function') privacyNext();
  });

  // 왕 지정
  els.btnKingConfirm.addEventListener('click', confirmKingSelection);
  els.btnKingCancel.addEventListener('click', cancelKingSelection);
  els.btnKingRandom.addEventListener('click', randomKingSelection);

  els.btnKingModalConfirm.addEventListener('click', confirmKingSelection);
  els.btnKingModalRandom.addEventListener('click', randomKingSelection);
  els.btnKingModalCancel.addEventListener('click', cancelKingSelection);

  els.kingModal.addEventListener('click', (e) => {
    if (e.target === els.kingModal) cancelKingSelection();
  });

  // 모드 / 상단
  els.btnModeCamera.addEventListener('click', () => setMode('camera'));
  els.btnModeMouse.addEventListener('click', () => setMode('mouse'));
  els.btnSound.addEventListener('click', toggleSound);
  els.btnRules.addEventListener('click', openRules);
  els.btnCloseRules.addEventListener('click', closeRules);

  els.btnRestart.addEventListener('click', () => {
    if (
      gameState === 'PLAYING' &&
      !confirm('현재 게임을 끝내고 새 게임을 시작할까요?')
    ) {
      return;
    }
    restartGame(false);
  });

  // 게임 종료
  els.btnGameoverRematch.addEventListener('click', () => restartGame(true));
  els.btnGameoverRestart.addEventListener('click', () => restartGame(false));

  // 모달 바깥 클릭
  els.rulesModal.addEventListener('click', (e) => {
    if (e.target === els.rulesModal) closeRules();
  });

  // 키보드
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!els.kingModal.classList.contains('hidden')) {
        cancelKingSelection();
      } else if (!els.rulesModal.classList.contains('hidden')) {
        closeRules();
      } else if (selected) {
        cancelSelection('선택이 취소되었습니다.');
      }
    }

    if ((e.key === 'm' || e.key === 'M') && gameState === 'PLAYING') {
      setMode(mode === 'camera' ? 'mouse' : 'camera');
    }
  });

  window.addEventListener('beforeunload', stopCamera);
}

function updateHUD() {
  updateCounts();

  const isPlaying = gameState === 'PLAYING';
  const isSelectingP1 = gameState === 'KING_SELECT_P1';
  const isSelectingP2 = gameState === 'KING_SELECT_P2';

  els.p1Panel.classList.toggle('active', isPlaying && currentPlayer === 1);
  els.p2Panel.classList.toggle('active', isPlaying && currentPlayer === 2);
  els.p1Panel.classList.toggle('selecting', isSelectingP1);
  els.p2Panel.classList.toggle('selecting', isSelectingP2);

  els.p1TurnChip.textContent = isSelectingP1 ? '왕 지정' : '차례';
  els.p2TurnChip.textContent = isSelectingP2 ? '왕 지정' : '차례';

  const isKingSelect = isSelectingP1 || isSelectingP2;
  if (els.kingHint) {
    els.kingHint.classList.toggle('hidden', !isKingSelect);
    if (isKingSelect) {
      els.kingHint.textContent = `P${kingSelectPlayer}: 자신의 돌을 클릭해 왕으로 지정하세요`;
    }
  }

  const p1Note = els.p1Panel.querySelector('.panel-note');
  const p2Note = els.p2Panel.querySelector('.panel-note');
  if (p1Note) {
    p1Note.textContent = isSelectingP1
      ? '자신의 돌 하나를 클릭해 왕으로 지정하세요.'
      : '상대의 왕을 찾아 잡으세요.';
  }
  if (p2Note) {
    p2Note.textContent = isSelectingP2
      ? '자신의 돌 하나를 클릭해 왕으로 지정하세요.'
      : '상대의 왕을 찾아 잡으세요.';
  }

  els.btnModeCamera.classList.toggle('active', mode === 'camera');
  els.btnModeMouse.classList.toggle('active', mode === 'mouse');
  els.btnSound.textContent = muted ? '소리 끔' : '소리 켬';

  if (gameState === 'GAME_OVER' && gameOverInfo) {
    const p1 = getKingReveal(1);
    const p2 = getKingReveal(2);
    els.p1KingStatus.textContent = `왕 · ${p1 ? formatPos(p1) : '???'}`;
    els.p2KingStatus.textContent = `왕 · ${p2 ? formatPos(p2) : '???'}`;
  } else {
    els.p1KingStatus.textContent = '왕 · ???';
    els.p2KingStatus.textContent = '왕 · ???';
  }

  updateTimerDisplay();
  updateCameraCard();
}

function updateCounts() {
  if (!els.p1Count) return;
  els.p1Count.textContent = String(countStones(1));
  els.p2Count.textContent = String(countStones(2));
}

function updateTimerDisplay() {
  const text = formatTime(timeLeft);
  if (text !== hudTimerText) {
    hudTimerText = text;
    if (els.timer) els.timer.textContent = text;
  }
  if (els.timerBox) {
    els.timerBox.classList.toggle(
      'danger',
      gameState === 'PLAYING' && timeLeft <= 30
    );
  }
}

function updateTimer(dt) {
  if (gameState !== 'PLAYING' || paused || document.hidden) return;

  timeLeft -= dt;
  if (timeLeft <= 0) {
    timeLeft = 0;
    endGameByTime();
  }
}

function setStatus(msg) {
  if (els.statusMessage) els.statusMessage.textContent = msg;
}

function showTurnBanner(text) {
  if (!els.turnBanner) return;

  const t = text || `${PLAYER[currentPlayer].name}의 차례`;
  els.turnBanner.textContent = t;
  els.turnBanner.classList.remove('p1', 'p2', 'show');
  els.turnBanner.classList.add(currentPlayer === 1 ? 'p1' : 'p2');
  void els.turnBanner.offsetWidth;
  els.turnBanner.classList.add('show');

  clearTimeout(turnBannerTimer);
  turnBannerTimer = setTimeout(() => {
    els.turnBanner.classList.remove('show');
  }, 1700);
}

function hideAllScreens() {
  document.querySelectorAll('.screen').forEach((s) => s.classList.add('hidden'));
}

function showScreen(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove('hidden');
}

function goIntro() {
  gameState = 'INTRO';
  paused = false;
  closeKingModal();
  hideAllScreens();
  showScreen('screen-intro');
  if (els.kingBar) els.kingBar.classList.add('hidden');
  if (els.turnBanner) els.turnBanner.classList.remove('show');
  updateHUD();
  setStatus('게임을 시작하세요.');
}

function startCameraSetup() {
  gameState = 'CAMERA_SETUP';
  paused = false;
  hideAllScreens();
  showScreen('screen-camera');
  if (els.kingBar) els.kingBar.classList.add('hidden');
  if (els.turnBanner) els.turnBanner.classList.remove('show');
  updateHUD();
  updateCameraStatus();
  setStatus('카메라를 연결하거나 마우스로 계속하세요.');
}

function showPrivacy(kind) {
  gameState =
    kind === 'P1' ? 'PRIVACY_P1' :
    kind === 'P2' ? 'PRIVACY_P2' :
    'READY';

  closeKingModal();
  hideAllScreens();
  showScreen('screen-privacy');
  if (els.kingBar) els.kingBar.classList.add('hidden');
  if (els.turnBanner) els.turnBanner.classList.remove('show');

  updatePrivacyScreen(kind);
  updateHUD();

  if (kind === 'P1') {
    setStatus('P1만 화면을 봐주세요. P2는 눈을 가려주세요.');
  } else if (kind === 'P2') {
    setStatus('P1의 왕이 정해졌습니다. 화면을 P2에게 넘겨주세요.');
  } else {
    setStatus('모든 왕이 정해졌습니다. 게임을 시작하세요.');
  }
}

function updatePrivacyScreen(kind) {
  const card = els.privacyCard;
  card.classList.remove('p1', 'p2', 'ready');

  if (kind === 'P1') {
    card.classList.add('p1');
    els.privacyEyebrow.textContent = 'PRIVATE · P1';
    els.privacyTitle.textContent = 'P1만 화면을 봐주세요';
    els.privacyText.textContent =
      'P2는 잠시 눈을 가려주세요. P1의 왕 지정이 끝나면 알려드립니다.';
    els.btnPrivacyReady.textContent = 'P1 준비됨';
    privacyNext = () => beginKingSelection(1);
  } else if (kind === 'P2') {
    card.classList.add('p2');
    els.privacyEyebrow.textContent = 'PRIVATE · P2';
    els.privacyTitle.textContent = 'P1의 왕이 정해졌습니다';
    els.privacyText.textContent =
      '이제 P2만 화면을 봐주세요. P1은 눈을 가려주세요. P2의 왕 지정이 끝나면 게임이 시작됩니다.';
    els.btnPrivacyReady.textContent = 'P2 준비됨';
    privacyNext = () => beginKingSelection(2);
  } else {
    card.classList.add('ready');
    els.privacyEyebrow.textContent = 'READY';
    els.privacyTitle.textContent = '모든 왕이 정해졌습니다';
    els.privacyText.textContent =
      '서로의 왕은 비밀입니다. 이제 게임을 시작합니다.';
    els.btnPrivacyReady.textContent = '게임 시작';
    privacyNext = () => startGame();
  }
}

function beginKingSelection(player) {
  gameState = player === 1 ? 'KING_SELECT_P1' : 'KING_SELECT_P2';
  kingSelectPlayer = player;
  kingChoice = null;
  selected = null;
  validMoves = [];
  closeKingModal();

  hideAllScreens();
  els.kingBar.classList.remove('hidden');
  els.kingBar.classList.toggle('p1', player === 1);
  els.kingBar.classList.toggle('p2', player === 2);

  els.kingBarBadge.textContent = `P${player}`;
  els.kingBarBadge.className = `badge p${player}`;
  els.kingBarTitle.textContent = `P${player}: 왕으로 지정할 돌을 선택하세요`;
  els.kingBarDesc.textContent =
    '자신의 돌을 클릭하세요. 상대는 화면을 보지 마세요.';
  els.kingBarConfirm.classList.add('hidden');

  updateHUD();
  setStatus(`P${player}의 왕을 지정하세요. 자신의 돌 하나를 클릭하세요.`);
  ensureAudio();
}

function updateKingBar() {
  if (!kingChoice) {
    els.kingBarConfirm.classList.add('hidden');
    return;
  }

  els.kingBarConfirm.classList.remove('hidden');
  els.kingBarChoice.textContent = formatPos(kingChoice);
}

function openKingModal() {
  if (!kingChoice) return;
  els.kingModalEyebrow.textContent = `P${kingSelectPlayer} · SECRET KING`;
  els.kingModalText.textContent = `${formatPos(kingChoice)}의 돌을 왕으로 지정합니다.`;
  els.kingModal.classList.remove('hidden');
}

function closeKingModal() {
  if (els.kingModal) els.kingModal.classList.add('hidden');
}

function randomKingSelection() {
  const stones = [];

  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const s = board[r][c];
      if (s && s.player === kingSelectPlayer) {
        stones.push({ r, c, stone: s });
      }
    }
  }

  if (stones.length === 0) return;

  kingChoice = random(stones);
  playSelect();
  updateKingBar();
  openKingModal();
  setStatus('무작위로 왕을 골랐습니다. 확정하거나 다시 선택하세요.');
}

function confirmKingSelection() {
  if (!kingChoice) return;

  kingIds[kingSelectPlayer] = kingChoice.stone.id;
  kingLastPos[kingSelectPlayer] = {
    r: kingChoice.r,
    c: kingChoice.c,
  };

  playConfirm();

  const player = kingSelectPlayer;
  kingChoice = null;
  els.kingBarConfirm.classList.add('hidden');
  closeKingModal();

  if (player === 1) {
    showPrivacy('P2');
  } else {
    showPrivacy('READY');
  }
}

function cancelKingSelection() {
  kingChoice = null;
  updateKingBar();
  closeKingModal();
  setStatus('왕 지정을 다시 선택하세요.');
}

function updateKingReveals() {
  const p1 = getKingReveal(1);
  const p2 = getKingReveal(2);
  els.p1KingStatus.textContent = `왕 · ${p1 ? formatPos(p1) : '???'}`;
  els.p2KingStatus.textContent = `왕 · ${p2 ? formatPos(p2) : '???'}`;
}

function showGameOverScreen() {
  updateGameOverContent();
  hideAllScreens();
  showScreen('screen-gameover');
  if (els.kingBar) els.kingBar.classList.add('hidden');
  updateHUD();
}

function updateGameOverContent() {
  if (!gameOverInfo) return;

  const { winner, reason, p1Count, p2Count } = gameOverInfo;

  const title =
    winner === 1 ? 'P1 승리' :
    winner === 2 ? 'P2 승리' :
    '무승부';

  els.gameoverTitle.textContent = title;
  els.gameoverTitle.className =
    winner === 1 ? 'p1' :
    winner === 2 ? 'p2' :
    'draw';

  let reasonText = '';
  if (reason === 'king') reasonText = '상대의 왕을 제거했습니다.';
  else if (reason === 'blocked') reasonText = '상대가 더 이상 움직일 수 없습니다.';
  else if (reason === 'time') reasonText = '제한 시간 종료 · 남은 돌 개수 비교.';
  else if (reason === 'draw') reasonText = '남은 돌 개수가 같습니다.';

  els.gameoverReason.textContent = reasonText;

  const p1 = getKingReveal(1);
  const p2 = getKingReveal(2);

  els.p1KingPos.textContent = p1 ? formatPos(p1) : '???';
  els.p1KingState.textContent = p1 && p1.alive ? '생존' : '제거됨';
  els.p1KingState.className = `reveal-state ${
    p1 && p1.alive ? '' : 'dead'
  }`;

  els.p2KingPos.textContent = p2 ? formatPos(p2) : '???';
  els.p2KingState.textContent = p2 && p2.alive ? '생존' : '제거됨';
  els.p2KingState.className = `reveal-state ${
    p2 && p2.alive ? '' : 'dead'
  }`;

  els.finalCounts.textContent = `P1 ${p1Count}개 · P2 ${p2Count}개`;
}

function restartGame(keepMode) {
  clearTimeout(gameOverTimer);
  clearTimeout(turnBannerTimer);

  resetGameData();
  closeKingModal();
  hideAllScreens();
  if (els.kingBar) els.kingBar.classList.add('hidden');
  if (els.turnBanner) els.turnBanner.classList.remove('show');

  if (keepMode) {
    if (mode === 'camera' && !(cameraReady && modelReady)) {
      mode = 'mouse';
    }
    showPrivacy('P1');
  } else {
    goIntro();
  }

  updateHUD();
}

function setMode(newMode) {
  if (newMode === mode) return;

  if (selected) {
    cancelSelection('조작 모드가 바뀌어 선택이 취소되었습니다.');
  }

  activeHandLock = null;
  handCursor.visible = false;

  if (newMode === 'mouse') {
    mode = 'mouse';
    setStatus('마우스 모드입니다. 돌을 클릭한 뒤 이동할 칸을 클릭하세요.');
  } else {
    mode = 'camera';

    if (!cameraReady || !modelReady) {
      setStatus('카메라를 준비합니다...');
      setupCamera();
    } else {
      setStatus('카메라 모드입니다. 손을 보여주세요.');
    }
  }

  updateHUD();
}

function openRules() {
  ensureAudio();
  if (selected) cancelSelection('규칙을 확인하는 동안 선택이 취소되었습니다.');
  els.rulesModal.classList.remove('hidden');
  if (gameState === 'PLAYING') paused = true;
}

function closeRules() {
  els.rulesModal.classList.add('hidden');
  paused = false;
}

function toggleSound() {
  muted = !muted;
  if (!muted) ensureAudio();
  updateHUD();
}

function updateCameraCard() {
  if (!els.cameraStatus) return;

  let status = '대기 중';
  let help = '카메라를 연결하면 손으로 조작할 수 있습니다.';
  let isError = false;

  if (cameraError) {
    status = '오류';
    help = '카메라를 사용할 수 없습니다. 마우스로 플레이하세요.';
    isError = true;
  } else if (mode === 'mouse') {
    status = '마우스 모드';
    help = '돌을 클릭한 뒤 이동할 칸을 클릭하세요.';
  } else if (modelReady) {
    status = '손 인식 중';
    help = '손바닥으로 칸 이동 · 주먹으로 잡기 · 손바닥으로 놓기';
  } else if (modelLoading) {
    status = '모델 로딩';
    help = '손 인식 모델을 불러오는 중입니다.';
  } else if (cameraReady) {
    status = '카메라 준비';
    help = '손 인식 모델을 준비하고 있습니다.';
  } else if (cameraRequested) {
    status = '연결 중';
    help = '카메라를 연결하는 중입니다.';
  }

  els.cameraStatus.textContent = status;
  els.cameraStatus.classList.toggle('error', isError);
  els.cameraHelp.textContent = help;
}

function updateCameraStatus() {
  updateCameraCard();

  if (els.cameraSetupStatus) {
    if (cameraError) {
      els.cameraSetupStatus.textContent = `오류: ${cameraError}`;
      els.cameraSetupStatus.classList.add('error');
    } else if (modelReady) {
      els.cameraSetupStatus.textContent =
        '카메라와 손 인식이 준비되었습니다. 계속을 눌러 주세요.';
      els.cameraSetupStatus.classList.remove('error');
    } else if (modelLoading) {
      els.cameraSetupStatus.textContent = '손 인식 모델을 불러오는 중...';
      els.cameraSetupStatus.classList.remove('error');
    } else if (cameraReady) {
      els.cameraSetupStatus.textContent =
        '카메라 연결 완료 · 손 인식 모델 준비 중...';
      els.cameraSetupStatus.classList.remove('error');
    } else if (cameraRequested) {
      els.cameraSetupStatus.textContent = '카메라를 연결하는 중...';
      els.cameraSetupStatus.classList.remove('error');
    } else {
      els.cameraSetupStatus.textContent = '카메라를 연결해 주세요.';
      els.cameraSetupStatus.classList.remove('error');
    }
  }

  if (els.btnCameraRequest) {
    if (cameraError) {
      els.btnCameraRequest.textContent = '다시 시도';
      els.btnCameraRequest.disabled = false;
    } else if (modelReady) {
      els.btnCameraRequest.textContent = '카메라 연결됨';
      els.btnCameraRequest.disabled = true;
    } else if (cameraRequested) {
      els.btnCameraRequest.textContent = '연결 중...';
      els.btnCameraRequest.disabled = true;
    } else {
      els.btnCameraRequest.textContent = '카메라 연결';
      els.btnCameraRequest.disabled = false;
    }
  }

  if (els.btnCameraContinue) {
    els.btnCameraContinue.disabled = !(cameraReady && modelReady);
  }
}

/* =========================
   11. Audio
   ========================= */

function ensureAudio() {
  if (muted) return null;

  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      audioCtx = new AC();
    } catch (e) {
      return null;
    }
  }

  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }

  return audioCtx;
}

function tone(freq, dur, type = 'sine', vol = 0.08, when = 0, slideTo = null) {
  const ctx = ensureAudio();
  if (!ctx) return;

  const t0 = ctx.currentTime + when;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t0 + dur);
  }

  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

  osc.connect(gain).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function playSelect() {
  tone(720, 0.07, 'sine', 0.045);
  tone(960, 0.05, 'sine', 0.025, 0.035);
}

function playMove() {
  tone(320, 0.09, 'triangle', 0.055, 0, 420);
}

function playCapture(count) {
  tone(160, 0.2, 'sawtooth', 0.07, 0, 80);
  const notes = [523, 659, 784, 1047];
  for (let i = 0; i < Math.min(count, 4); i++) {
    tone(notes[i], 0.12, 'triangle', 0.045, 0.04 + i * 0.07);
  }
}

function playKing() {
  tone(70, 1.1, 'sawtooth', 0.10, 0, 38);
  tone(140, 0.8, 'triangle', 0.05, 0.05, 60);
  tone(1200, 0.5, 'sine', 0.035, 0.1, 300);
  tone(1800, 0.3, 'sine', 0.02, 0.2, 900);
}

function playError() {
  tone(160, 0.12, 'square', 0.045, 0, 120);
}

function playWin(player) {
  const base = player === 1 ? 523.25 : 440;
  [1, 1.25, 1.5, 2].forEach((m, i) => {
    tone(base * m, 0.18, 'triangle', 0.06, i * 0.14);
  });
}

function playDraw() {
  [392, 349, 330].forEach((f, i) => {
    tone(f, 0.18, 'triangle', 0.05, i * 0.15);
  });
}

function playConfirm() {
  tone(523, 0.1, 'sine', 0.05);
  tone(784, 0.14, 'sine', 0.045, 0.08);
}

/* =========================
   12. Utilities
   ========================= */

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const v =
    h.length === 3
      ? h.split('').map((ch) => ch + ch).join('')
      : h;
  const n = parseInt(v, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}
