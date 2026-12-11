'use strict';

/* ------------------------------------------------------------------ *
 *  금제기 은제기
 *  - 바닐라 JS + Canvas 2D
 *  - 2인 턴제: 제기를 떨어뜨리면 턴 종료, 최종 점수로 순위 결정
 * ------------------------------------------------------------------ */

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const W = canvas.width;
const H = canvas.height;
const GROUND_Y = H - 76;

const BASE_GRAVITY = 1150;
const BASE_KICK = 880;
const PLAYER_SPEED = 470;
const PLAYER_MARGIN = 66;

const KICK_RANGE_FALLBACK = 96;

const PLAYER_COLORS = ['#3f6b8c', '#a54b4b'];
const TYPE_ORDER = ['bronze', 'silver', 'gold'];

const STORY_CUTS = [
  {
    text: '커피 내기를 건 두 친구가 호숫가에서 제기를 차며 놀고 있었다.',
  },
  {
    text: '그런데 힘차게 찬 제기가 호수 한가운데로 풍덩 빠지고 말았다!',
  },
  {
    text: '호수 속에서 눈부신 빛이 퍼지더니, 산신령이 모습을 드러냈다.',
  },
  {
    text: '산신령: “네가 빠트린 제기가 이 금제기이냐, 은제기이냐, 동제기이냐?”',
  },
];

const TYPES = {
  bronze: {
    id: 'bronze',
    name: '동제기',
    points: 1,
    speed: 1,
    radius: 16,
    kickRange: 98,
    kickWindow: 205,
    color: '#b07a42',
    accent: '#efc894',
    summary: '한 번 차면 1점. 속도와 크기가 기본이라 가장 안정적입니다.',
    penalty: '패널티 없음',
    penaltyNone: true,
  },
  silver: {
    id: 'silver',
    name: '은제기',
    points: 1.5,
    speed: 1.6,
    radius: 16,
    kickRange: 84,
    kickWindow: 190,
    color: '#98a2ad',
    accent: '#e6ecf2',
    summary: '한 번 차면 1.5점. 제기 속도가 크게 빨라져 리듬을 타기 어렵습니다.',
    penalty: '패널티: 속도 대폭 증가',
    penaltyNone: false,
  },
  gold: {
    id: 'gold',
    name: '금제기',
    points: 2,
    speed: 1.6,
    radius: 7,
    kickRange: 62,
    kickWindow: 172,
    color: '#c9a227',
    accent: '#f7e08a',
    summary: '한 번 차면 2점. 은제기와 같은 빠른 속도에 크기가 아주 작고 판정도 좁아 정확히 맞혀야 합니다.',
    penalty: '패널티: 크기 축소 · 판정 축소',
    penaltyNone: false,
  },
};

const BEST_KEY = 'jegi-best-v3';
const MAX_ROUNDS = 3;

const el = {
  hud: document.getElementById('hud'),
  hudTurn: document.getElementById('hudTurn'),
  hudType: document.getElementById('hudType'),
  hudRound: document.getElementById('hudRound'),
  hudKicks: document.getElementById('hudKicks'),
  hudScore: document.getElementById('hudScore'),
  hudOther: document.getElementById('hudOther'),

  storyScreen: document.getElementById('storyScreen'),
  storyStep: document.getElementById('storyStep'),
  storyText: document.getElementById('storyText'),
  storyNext: document.getElementById('storyNext'),
  storyHint: document.getElementById('storyHint'),

  introScreen: document.getElementById('introScreen'),
  introStart: document.getElementById('introStart'),

  selectScreen: document.getElementById('selectScreen'),
  selectEyebrow: document.getElementById('selectEyebrow'),
  selectTitle: document.getElementById('selectTitle'),
  selectHint: document.getElementById('selectHint'),
  jegiCards: document.getElementById('jegiCards'),
  selectConfirm: document.getElementById('selectConfirm'),

  turnEndScreen: document.getElementById('turnEndScreen'),
  turnEndEyebrow: document.getElementById('turnEndEyebrow'),
  turnEndTitle: document.getElementById('turnEndTitle'),
  turnEndRecord: document.getElementById('turnEndRecord'),
  turnEndHint: document.getElementById('turnEndHint'),
  turnEndNext: document.getElementById('turnEndNext'),

  resultScreen: document.getElementById('resultScreen'),
  resultTitle: document.getElementById('resultTitle'),
  rankingList: document.getElementById('rankingList'),
  resultSceneCanvas: document.getElementById('resultSceneCanvas'),
  bestRecord: document.getElementById('bestRecord'),
  playAgain: document.getElementById('playAgain'),
  showIntro: document.getElementById('showIntro'),
};

/* ----------------------------- state ----------------------------- */

let state = 'intro'; // story | intro | select | ready | playing | turnEnd | result
let players = makePlayers();
let current = 0;
let round = 1;
let storyIndex = 0;
let selectedType = null;
let lastCountdown = 0;

const player = {
  x: W / 2,
  dir: 1,
  kickTimer: 0,
  walkPhase: 0,
};

let jegi = null;
let readyTimer = 0;
let kickCooldown = 0;
let floats = [];
let lastTime = 0;
const keys = { left: false, right: false };

function makePlayers() {
  return [
    {
      name: '유저 1',
      type: null,
      kicks: 0,
      score: 0,
      total: 0,
      roundScores: [],
      roundKicks: [],
      roundTypes: [],
    },
    {
      name: '유저 2',
      type: null,
      kicks: 0,
      score: 0,
      total: 0,
      roundScores: [],
      roundKicks: [],
      roundTypes: [],
    },
  ];
}

function getTotalKicks(p) {
  return p.roundKicks.reduce((sum, kicks) => sum + kicks, 0);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function formatScore(value) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function playSfx(name, ...args) {
  const audio = window.GameAudio;
  if (audio && typeof audio[name] === 'function') {
    audio[name](...args);
  }
}

/* --------------------------- build UI ---------------------------- */

function buildCards() {
  el.jegiCards.innerHTML = '';
  TYPE_ORDER.forEach((id) => {
    const t = TYPES[id];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'jegi-card';
    btn.dataset.type = id;
    btn.setAttribute('aria-pressed', 'false');
    btn.innerHTML = `
      <span class="jegi-visual ${id}" aria-hidden="true"></span>
      <span class="jegi-card-head">
        <strong>${t.name}</strong>
        <span class="points">${formatScore(t.points)}점</span>
      </span>
      <span class="jegi-card-desc">${t.summary}</span>
      <span class="jegi-card-penalty ${t.penaltyNone ? 'none' : ''}">${t.penalty}</span>
    `;
    btn.addEventListener('click', () => {
      selectedType = id;
      updateCardSelection();
    });
    el.jegiCards.appendChild(btn);
  });
}

function updateCardSelection() {
  el.jegiCards.querySelectorAll('.jegi-card').forEach((card) => {
    const on = card.dataset.type === selectedType;
    card.classList.toggle('selected', on);
    card.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  el.selectConfirm.disabled = !selectedType;
  el.selectConfirm.textContent = current === 0
    ? '유저 2 선택하기'
    : (round === 1 ? '경기 시작' : `${round}라운드 시작`);
}

/* --------------------------- flow -------------------------------- */

function hideAllOverlays() {
  el.storyScreen.hidden = true;
  el.storyHint.hidden = true;
  el.introScreen.hidden = true;
  el.selectScreen.hidden = true;
  el.turnEndScreen.hidden = true;
  el.resultScreen.hidden = true;
}

function openStory() {
  state = 'story';
  storyIndex = 0;
  jegi = null;
  players = makePlayers();
  round = 1;
  selectedType = null;
  el.hud.hidden = true;
  hideAllOverlays();
  el.storyScreen.hidden = false;
  el.storyHint.hidden = false;
  updateStoryUI();
}

function updateStoryUI() {
  const cut = STORY_CUTS[storyIndex];
  el.storyStep.textContent = `장면 ${storyIndex + 1} / ${STORY_CUTS.length}`;
  el.storyText.textContent = cut.text;
  el.storyNext.textContent = storyIndex === STORY_CUTS.length - 1
    ? '게임 설명 보기 →'
    : '다음 장면 →';
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
}

function advanceStory() {
  if (state !== 'story') return;

  if (storyIndex < STORY_CUTS.length - 1) {
    storyIndex += 1;
    updateStoryUI();
  } else {
    openIntro();
  }
}

function openIntro() {
  state = 'intro';
  jegi = null;
  players = makePlayers();
  round = 1;
  selectedType = null;
  el.hud.hidden = true;
  hideAllOverlays();
  el.introScreen.hidden = false;
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
}

function openSelect(index) {
  state = 'select';
  current = index;
  selectedType = null;
  jegi = null;
  el.hud.hidden = true;
  hideAllOverlays();
  el.selectScreen.hidden = false;

  el.selectEyebrow.textContent = `라운드 ${round} / ${MAX_ROUNDS} · ${players[index].name} 제기 선택`;
  el.selectTitle.textContent = '어떤 제기를 찰까요?';
  el.selectHint.textContent = index === 0
    ? `라운드 ${round}의 제기를 고르세요. 선택을 마치면 유저 2의 차례가 됩니다.`
    : `유저 1은 ${TYPES[players[0].type].name}를 골랐습니다. 유저 2의 제기를 고르면 라운드 ${round}가 시작됩니다.`;

  updateCardSelection();
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
}

function beginRound() {
  startTurn(0);
}

function startTurn(index) {
  current = index;
  const p = players[index];
  const type = TYPES[p.type];

  p.kicks = 0;
  p.score = 0;

  state = 'ready';
  readyTimer = 2.6;
  lastCountdown = 0;
  kickCooldown = 0;
  floats = [];
  keys.left = false;
  keys.right = false;

  player.x = W / 2;
  player.dir = 1;
  player.kickTimer = 0;

  jegi = {
    x: W / 2,
    y: 96,
    vx: 0,
    vy: 0,
    r: type.radius,
    type,
    rot: 0,
  };

  hideAllOverlays();
  el.hud.hidden = false;
  updateHUD();

  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
}

function endTurn() {
  if (state !== 'playing') return;
  state = 'turnEnd';
  playSfx('finish');

  const p = players[current];
  const t = TYPES[p.type];

  p.total += p.score;
  p.roundScores.push(p.score);
  p.roundKicks.push(p.kicks);
  p.roundTypes.push(p.type);

  if (current === 0) {
    el.turnEndEyebrow.textContent = `${p.name} · 라운드 ${round}`;
    el.turnEndTitle.textContent = `${p.kicks}회 · ${formatScore(p.score)}점`;
    el.turnEndRecord.innerHTML = `
      <span class="record-chip" data-type="${p.type}">${t.name}</span>
      <span class="record-chip">제기 ${p.kicks}회</span>
      <span class="record-chip strong">${formatScore(p.score)}점</span>
    `;
    el.turnEndHint.textContent = `이제 유저 2가 라운드 ${round}에 도전합니다.`;
    el.turnEndNext.textContent = '유저 2 차례';
  } else {
    el.turnEndEyebrow.textContent = `라운드 ${round} / ${MAX_ROUNDS} 종료`;
    el.turnEndTitle.textContent = `라운드 ${round} 결과`;
    el.turnEndRecord.innerHTML = `
      <div class="round-summary">
        ${players.map((pl) => `
          <div class="round-row">
            <span class="round-name">${pl.name}</span>
            <span class="type-chip" data-type="${pl.type}">${TYPES[pl.type].name}</span>
            <span class="round-detail">${pl.kicks}회 · ${formatScore(pl.score)}점</span>
            <span class="round-total">합계 ${formatScore(pl.total)}점</span>
          </div>`).join('')}
      </div>
    `;
    el.turnEndHint.textContent = round < MAX_ROUNDS
      ? `제기를 다시 골라 ${round + 1}라운드를 시작하세요.`
      : '총 3라운드가 끝났습니다. 최종 순위를 확인하세요.';
    el.turnEndNext.textContent = round < MAX_ROUNDS
      ? `${round + 1}라운드 제기 선택`
      : '최종 순위 보기';
  }

  el.hud.hidden = true;
  el.turnEndScreen.hidden = false;
}

function showResults() {
  state = 'result';
  el.hud.hidden = true;
  hideAllOverlays();
  el.resultScreen.hidden = false;
  playSfx('result');

  const sorted = [...players].sort((a, b) => (b.total - a.total) || (getTotalKicks(b) - getTotalKicks(a)));
  const tie = sorted[0].total === sorted[1].total && getTotalKicks(sorted[0]) === getTotalKicks(sorted[1]);

  el.resultTitle.textContent = tie ? '무승부!' : `${sorted[0].name} 승리!`;

  el.rankingList.innerHTML = sorted.map((p, i) => {
    const rank = tie ? '공동 1위' : `${i + 1}위`;
    const winner = tie || i === 0 ? ' winner' : '';
    const totalKicks = getTotalKicks(p);
    const tags = p.roundTypes.map((type, idx) => (
      `<span class="type-chip" data-type="${type}">${idx + 1}R ${TYPES[type].name}</span>`
    )).join('');
    const breakdown = p.roundScores
      .map((score, idx) => `${idx + 1}R ${formatScore(score)}점`)
      .join(' · ');
    return `
      <li class="rank-row${winner}">
        <span class="rank">${rank}</span>
        <span class="rank-who">
          <span class="rank-name-line">${p.name}</span>
          <span class="rank-tags">${tags}</span>
          <span class="rank-detail">라운드 점수: ${breakdown}</span>
        </span>
        <span class="rank-stat">총 ${totalKicks}회</span>
        <span class="rank-score">${formatScore(p.total)}점</span>
      </li>`;
  }).join('');

  drawResultScene(players.indexOf(sorted[0]), tie);

  const best = getBestRecord();
  const top = sorted[0];
  const topKicks = getTotalKicks(top);
  if (top.total > 0 && top.total > (best ? best.score : 0)) {
    saveBestRecord({ score: top.total, kicks: topKicks });
    el.bestRecord.textContent = `새 최고 기록! ${formatScore(top.total)}점 (총 ${topKicks}회)`;
  } else if (best) {
    el.bestRecord.textContent = `최고 기록: ${formatScore(best.score)}점 (총 ${best.kicks}회)`;
  } else {
    el.bestRecord.textContent = '';
  }
}

/* -------------------------- best record ------------------------- */

function getBestRecord() {
  try {
    const raw = localStorage.getItem(BEST_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data.score !== 'number') return null;
    return data;
  } catch (error) {
    return null;
  }
}

function saveBestRecord(record) {
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(record));
  } catch (error) {
    /* 저장할 수 없는 환경이면 조용히 넘어간다. */
  }
}

/* ---------------------------- HUD -------------------------------- */

function updateHUD() {
  const p = players[current];
  if (!p.type) return;
  const t = TYPES[p.type];

  el.hudTurn.textContent = `${p.name} 차례`;
  el.hudTurn.style.color = PLAYER_COLORS[current];
  el.hudType.textContent = `${t.name} · ${formatScore(t.points)}점`;
  el.hudType.dataset.type = p.type;
  el.hudRound.textContent = `${round}/${MAX_ROUNDS}`;
  el.hudKicks.textContent = p.kicks;
  el.hudScore.textContent = formatScore(p.score);

  const other = players[1 - current];
  el.hudOther.textContent = `${other.name} · 합계 ${formatScore(other.total)}점`;
}

/* --------------------------- physics ----------------------------- */

function isKickable() {
  if (!jegi || state !== 'playing') return false;
  const t = jegi.type;
  const dx = Math.abs(jegi.x - player.x);
  return (
    dx <= t.kickRange &&
    jegi.y >= GROUND_Y - t.kickWindow &&
    jegi.y <= GROUND_Y + 4 &&
    jegi.vy > -40
  );
}

function getCurrentKickRange() {
  const type = players[current] && players[current].type;
  return type ? TYPES[type].kickRange : KICK_RANGE_FALLBACK;
}

function attemptKick() {
  if (state !== 'playing' || kickCooldown > 0) return;

  player.kickTimer = 0.18;

  if (!isKickable()) {
    playSfx('whiff');
    return;
  }

  const p = players[current];
  const t = TYPES[p.type];

  jegi.vy = -BASE_KICK * t.speed;
  jegi.vx = clamp((jegi.x - player.x) * 2.2 + player.dir * 70, -320, 320);

  p.kicks += 1;
  p.score += t.points;
  kickCooldown = 0.1;

  playSfx('kick', t.id);
  addFloat(`+${formatScore(t.points)}`, jegi.x, jegi.y - 26, t.color);
  updateHUD();
}

function addFloat(text, x, y, color) {
  floats.push({ text, x, y, color, life: 0.9 });
}

function updateFloats(dt) {
  floats.forEach((f) => {
    f.y -= 46 * dt;
    f.life -= dt;
  });
  floats = floats.filter((f) => f.life > 0);
}

function updatePlayer(dt) {
  const dir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  if (dir !== 0) {
    player.x = clamp(player.x + dir * PLAYER_SPEED * dt, PLAYER_MARGIN, W - PLAYER_MARGIN);
    player.dir = dir;
    player.walkPhase += dt * 12;
  }
}

function updateJegi(dt) {
  const t = jegi.type;
  const gravity = BASE_GRAVITY * t.speed * t.speed;

  jegi.vy += gravity * dt;
  jegi.x += jegi.vx * dt;
  jegi.y += jegi.vy * dt;

  const margin = jegi.r + 10;
  if (jegi.x < margin) {
    jegi.x = margin;
    jegi.vx = Math.abs(jegi.vx) * 0.6;
  } else if (jegi.x > W - margin) {
    jegi.x = W - margin;
    jegi.vx = -Math.abs(jegi.vx) * 0.6;
  }

  if (jegi.y < jegi.r + 8) {
    jegi.y = jegi.r + 8;
    jegi.vy = Math.abs(jegi.vy) * 0.4;
  }

  jegi.rot = clamp(jegi.vx / 520, -0.45, 0.45);

  if (jegi.y + jegi.r * 0.62 >= GROUND_Y) {
    endTurn();
  }
}

function update(dt) {
  player.kickTimer = Math.max(0, player.kickTimer - dt);
  kickCooldown = Math.max(0, kickCooldown - dt);
  updateFloats(dt);

  if (state === 'ready') {
    readyTimer -= dt;
    const count = Math.max(0, Math.ceil(readyTimer));
    if (count !== lastCountdown) {
      lastCountdown = count;
      if (count > 0) playSfx('countdown', count);
    }
    if (readyTimer <= 0) {
      state = 'playing';
      jegi.vy = 90;
      playSfx('go');
    }
    return;
  }

  if (state !== 'playing') return;

  updatePlayer(dt);
  updateJegi(dt);
}

/* --------------------------- story art --------------------------- */

const STORY_FOOT = 470;

function drawCloseup() {
  const c = document.getElementById('closeupCanvas');
  if (!c) return;
  const g = c.getContext('2d');
  const cw = c.width;
  const ch = c.height;

  const bg = g.createLinearGradient(0, 0, 0, ch);
  bg.addColorStop(0, '#35615a');
  bg.addColorStop(1, '#19342f');
  g.fillStyle = bg;
  g.fillRect(0, 0, cw, ch);

  g.save();
  g.globalAlpha = 0.16;
  g.fillStyle = '#f6e8b0';
  for (let i = -4; i <= 4; i += 1) {
    g.beginPath();
    g.moveTo(cw / 2, -30);
    g.lineTo(cw / 2 + i * 90 - 40, ch);
    g.lineTo(cw / 2 + i * 90 + 40, ch);
    g.closePath();
    g.fill();
  }
  g.restore();

  const glow = g.createRadialGradient(cw / 2, 0, 10, cw / 2, 0, 360);
  glow.addColorStop(0, 'rgba(255, 246, 204, 0.35)');
  glow.addColorStop(1, 'rgba(255, 246, 204, 0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, cw, ch);

  drawCloseupFace(g, 214, 78, PLAYER_COLORS[0], -1);
  drawCloseupFace(g, 466, 78, PLAYER_COLORS[1], 1);
}

function drawCloseupFace(g, x, y, color, lean) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x - 96, y + 92);
  g.quadraticCurveTo(x - 72, y + 38, x, y + 50);
  g.quadraticCurveTo(x + 72, y + 38, x + 96, y + 92);
  g.closePath();
  g.fill();

  g.fillStyle = '#eac39c';
  g.fillRect(x - 18, y + 34, 36, 30);

  g.fillStyle = '#f2cda6';
  g.beginPath();
  g.ellipse(x, y, 58, 64, lean * 0.03, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(x - 58, y + 4, 10, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(x + 58, y + 4, 10, 0, Math.PI * 2);
  g.fill();

  g.fillStyle = '#2f2820';
  g.beginPath();
  g.arc(x, y - 8, 58, Math.PI * 1.02, Math.PI * 1.98);
  g.fill();
  g.beginPath();
  g.arc(x - 49, y - 47, 17, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(x + 49, y - 47, 17, 0, Math.PI * 2);
  g.fill();

  g.strokeStyle = '#3a2a1a';
  g.lineWidth = 4;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x - 40, y - 24);
  g.lineTo(x - 14, y - 33);
  g.stroke();
  g.beginPath();
  g.moveTo(x + 40, y - 24);
  g.lineTo(x + 14, y - 33);
  g.stroke();

  g.fillStyle = '#fffdf5';
  g.beginPath();
  g.ellipse(x - 26, y + 6, 13, 17, 0, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.ellipse(x + 26, y + 6, 13, 17, 0, 0, Math.PI * 2);
  g.fill();

  g.fillStyle = '#3a2a1a';
  const look = lean * 2;
  g.beginPath();
  g.arc(x - 26 + look, y + 9, 5, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(x + 26 + look, y + 9, 5, 0, Math.PI * 2);
  g.fill();

  g.fillStyle = '#fffdf5';
  g.beginPath();
  g.arc(x - 24 + look, y + 5, 1.8, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(x + 28 + look, y + 5, 1.8, 0, Math.PI * 2);
  g.fill();

  g.fillStyle = '#5a2f2a';
  g.beginPath();
  g.ellipse(x, y + 43, 10, 13, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#c57c6c';
  g.beginPath();
  g.ellipse(x, y + 48, 5, 5, 0, 0, Math.PI * 2);
  g.fill();

  drawSweatDrop(g, x - 46, y - 6, 1);
  drawSweatDrop(g, x + 44, y + 18, 0.8);
}

function drawSweatDrop(g, x, y, scale) {
  g.save();
  g.translate(x, y);
  g.scale(scale, scale);
  g.fillStyle = '#9fd8e8';
  g.strokeStyle = 'rgba(35, 80, 90, 0.35)';
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(0, -12);
  g.quadraticCurveTo(9, 6, 0, 9);
  g.quadraticCurveTo(-9, 6, 0, -12);
  g.closePath();
  g.fill();
  g.stroke();
  g.restore();
}

function drawStoryBackdrop(time) {
  const sky = ctx.createLinearGradient(0, 0, 0, 330);
  sky.addColorStop(0, '#f6e8ce');
  sky.addColorStop(0.62, '#f0d4ad');
  sky.addColorStop(1, '#e9c28f');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, 330);

  ctx.save();
  ctx.globalAlpha = 0.6;
  ctx.fillStyle = '#e7a75f';
  ctx.beginPath();
  ctx.arc(716, 246, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = '#d9c29d';
  ctx.beginPath();
  ctx.moveTo(0, 334);
  ctx.lineTo(0, 262);
  ctx.quadraticCurveTo(110, 190, 230, 268);
  ctx.quadraticCurveTo(330, 210, 440, 282);
  ctx.quadraticCurveTo(560, 204, 680, 274);
  ctx.quadraticCurveTo(790, 226, W, 270);
  ctx.lineTo(W, 334);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#cbb38c';
  ctx.beginPath();
  ctx.moveTo(0, 338);
  ctx.lineTo(0, 306);
  ctx.quadraticCurveTo(180, 256, 340, 314);
  ctx.quadraticCurveTo(520, 258, 700, 312);
  ctx.quadraticCurveTo(820, 284, W, 310);
  ctx.lineTo(W, 338);
  ctx.closePath();
  ctx.fill();

  const lake = ctx.createLinearGradient(0, 330, 0, 440);
  lake.addColorStop(0, '#86aca4');
  lake.addColorStop(1, '#4d7c76');
  ctx.fillStyle = lake;
  ctx.fillRect(0, 330, W, 110);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 5; i += 1) {
    const y = 354 + i * 17;
    const drift = Math.sin(time * 0.9 + i) * 10;
    ctx.beginPath();
    ctx.moveTo(80 + drift, y);
    ctx.quadraticCurveTo(300, y - 4, 500 + drift, y);
    ctx.quadraticCurveTo(690, y + 4, 830 - drift, y);
    ctx.stroke();
  }

  ctx.fillStyle = '#d9c6a2';
  ctx.fillRect(0, 440, W, H - 440);
  ctx.strokeStyle = '#b9a27b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 440);
  ctx.lineTo(W, 440);
  ctx.stroke();

  ctx.fillStyle = 'rgba(140, 110, 70, 0.16)';
  for (let x = 30; x < W; x += 64) {
    ctx.fillRect(x, 474, 18, 3);
    ctx.fillRect(x + 30, 504, 12, 3);
  }
}

function drawStoryPerson(x, footY, color, mood = 'happy', kick = false) {
  const headY = footY - 108;

  ctx.save();
  ctx.globalAlpha = 0.15;
  ctx.fillStyle = '#3a2a16';
  ctx.beginPath();
  ctx.ellipse(x, footY + 5, 40, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  ctx.strokeStyle = '#4b3a2a';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';

  ctx.beginPath();
  ctx.moveTo(x - 6, footY - 34);
  ctx.lineTo(x - 12, footY);
  ctx.stroke();

  if (kick) {
    ctx.beginPath();
    ctx.moveTo(x + 6, footY - 34);
    ctx.lineTo(x + 31, footY - 15);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + 31, footY - 15);
    ctx.lineTo(x + 41, footY + 1);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(x + 6, footY - 34);
    ctx.lineTo(x + 12, footY);
    ctx.stroke();
  }

  ctx.strokeStyle = color;
  ctx.lineWidth = 8;
  if (mood === 'shock') {
    ctx.beginPath();
    ctx.moveTo(x - 14, footY - 80);
    ctx.lineTo(x - 12, footY - 110);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + 14, footY - 80);
    ctx.lineTo(x + 12, footY - 110);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(x - 14, footY - 78);
    ctx.lineTo(x - 26, footY - 54);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + 14, footY - 78);
    ctx.lineTo(x + 26, footY - 54);
    ctx.stroke();
  }

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x - 15, footY - 88);
  ctx.lineTo(x + 15, footY - 88);
  ctx.lineTo(x + 24, footY - 32);
  ctx.lineTo(x - 24, footY - 32);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - 10, footY - 86);
  ctx.lineTo(x, footY - 72);
  ctx.lineTo(x + 10, footY - 86);
  ctx.stroke();

  ctx.fillStyle = '#f2cda6';
  ctx.beginPath();
  ctx.arc(x, headY, 14, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#2f2820';
  ctx.beginPath();
  ctx.arc(x, headY - 2, 14, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x - 11, headY + 5, 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + 11, headY + 5, 4.2, 0, Math.PI * 2);
  ctx.fill();

  if (mood === 'shock') {
    ctx.fillStyle = '#fffdf5';
    ctx.beginPath();
    ctx.ellipse(x - 5, headY + 1, 3.3, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x + 5, headY + 1, 3.3, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3a2a1a';
    ctx.beginPath();
    ctx.arc(x - 5, headY + 1, 1.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + 5, headY + 1, 1.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x, headY + 8, 2.5, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();
    drawSweatDrop(ctx, x + 13, headY - 12, 0.55);
  } else {
    ctx.fillStyle = '#3a2a1a';
    ctx.beginPath();
    ctx.arc(x - 4.5, headY + 1, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + 4.5, headY + 1, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#8a5a45';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(x, headY + 5, 3.5, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }

  ctx.restore();
}

function drawStoryJegi(x, y, r, type, rot = 0) {
  const t = TYPES[type];
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);

  ctx.strokeStyle = t.accent;
  ctx.lineWidth = Math.max(2, r * 0.17);
  ctx.lineCap = 'round';
  for (let i = -1; i <= 1; i += 1) {
    ctx.beginPath();
    ctx.moveTo(i * r * 0.35, -r * 0.2);
    ctx.quadraticCurveTo(i * r * 0.95, -r * 1.5, i * r * 1.3, -r * 2.6);
    ctx.stroke();
  }

  const grad = ctx.createLinearGradient(-r, -r, r, r);
  grad.addColorStop(0, t.accent);
  grad.addColorStop(1, t.color);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(0, 0, r, r * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(60, 40, 15, 0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = 'rgba(60, 40, 15, 0.35)';
  ctx.fillRect(-r * 0.18, -r * 0.18, r * 0.36, r * 0.36);
  ctx.restore();
}

function drawStoryBubble(cx, cy, text) {
  ctx.save();
  ctx.font = '800 18px "Apple SD Gothic Neo", system-ui, sans-serif';
  const width = ctx.measureText(text).width + 42;
  ctx.fillStyle = 'rgba(255, 252, 244, 0.94)';
  ctx.strokeStyle = 'rgba(120, 90, 50, 0.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(cx - width / 2, cy - 27, width, 52, 16);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 11, cy + 23);
  ctx.lineTo(cx + 11, cy + 23);
  ctx.lineTo(cx, cy + 38);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#5c4b36';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, cy + 1);
  ctx.restore();
}

function drawSplash(x, y, time) {
  const cycle = (time * 0.9) % 1;
  for (let i = 0; i < 3; i += 1) {
    const p = (cycle + i / 3) % 1;
    ctx.save();
    ctx.globalAlpha = (1 - p) * 0.55;
    ctx.strokeStyle = '#f0fbf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(x, y, 20 + p * 100, 5 + p * 22, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.fillStyle = 'rgba(240, 251, 248, 0.8)';
  const drops = [
    [-34, -20, 3], [-16, -34, 2], [5, -42, 2.4], [22, -30, 2], [38, -16, 3],
    [-8, -52, 1.7], [18, -50, 1.5],
  ];
  drops.forEach(([dx, dy, radius]) => {
    ctx.beginPath();
    ctx.arc(x + dx, y + dy, radius, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

function drawStoryGlow(x, y, time) {
  const pulse = 0.85 + Math.sin(time * 1.8) * 0.08;
  const glow = ctx.createRadialGradient(x, y - 110, 20, x, y - 110, 320);
  glow.addColorStop(0, `rgba(255, 246, 202, ${0.8 * pulse})`);
  glow.addColorStop(0.45, `rgba(255, 246, 202, ${0.32 * pulse})`);
  glow.addColorStop(1, 'rgba(255, 246, 202, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  for (let i = -3; i <= 3; i += 1) {
    ctx.fillStyle = 'rgba(255, 247, 210, 0.1)';
    ctx.beginPath();
    ctx.moveTo(x, y - 20);
    ctx.lineTo(x + i * 95 - 55, 0);
    ctx.lineTo(x + i * 95 + 55, 0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawSpirit(x, waterY) {
  const headY = waterY - 158;

  ctx.fillStyle = 'rgba(252, 248, 236, 0.96)';
  ctx.beginPath();
  ctx.moveTo(x - 78, waterY + 16);
  ctx.quadraticCurveTo(x - 98, headY + 84, x - 48, headY + 36);
  ctx.quadraticCurveTo(x - 20, headY + 12, x, headY + 18);
  ctx.quadraticCurveTo(x + 20, headY + 12, x + 48, headY + 36);
  ctx.quadraticCurveTo(x + 98, headY + 84, x + 78, waterY + 16);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(235, 226, 202, 0.7)';
  ctx.beginPath();
  ctx.ellipse(x - 78, headY + 84, 34, 18, -0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x + 78, headY + 84, 34, 18, 0.35, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f2cda6';
  ctx.beginPath();
  ctx.arc(x, headY, 31, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f6f2e6';
  ctx.beginPath();
  ctx.moveTo(x - 28, headY + 8);
  ctx.quadraticCurveTo(x - 8, headY + 22, x, headY + 25);
  ctx.quadraticCurveTo(x + 8, headY + 22, x + 28, headY + 8);
  ctx.quadraticCurveTo(x + 24, headY + 76, x, headY + 92);
  ctx.quadraticCurveTo(x - 24, headY + 76, x - 28, headY + 8);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#6b6252';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(x - 11, headY - 2, 7, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + 11, headY - 2, 7, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  ctx.strokeStyle = '#f8f5ea';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - 19, headY - 13);
  ctx.quadraticCurveTo(x - 11, headY - 19, x - 3, headY - 13);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + 3, headY - 13);
  ctx.quadraticCurveTo(x + 11, headY - 19, x + 19, headY - 13);
  ctx.stroke();

  ctx.fillStyle = 'rgba(194, 166, 134, 0.7)';
  ctx.beginPath();
  ctx.ellipse(x, headY + 10, 4, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#2f2a22';
  ctx.beginPath();
  ctx.ellipse(x, headY - 30, 48, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x, headY - 48, 23, 21, 0, Math.PI, Math.PI * 2);
  ctx.fill();
}

function drawStoryLabel(x, y, text, color) {
  ctx.save();
  ctx.font = '800 13px "Apple SD Gothic Neo", system-ui, sans-serif';
  const width = ctx.measureText(text).width + 24;
  ctx.fillStyle = 'rgba(255, 252, 244, 0.9)';
  ctx.strokeStyle = 'rgba(120, 90, 50, 0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x - width / 2, y - 12, width, 24, 12);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 1);
  ctx.restore();
}

function drawStoryScene(time) {
  drawStoryBackdrop(time);

  if (storyIndex === 0) {
    drawStoryBubble(450, 104, '커피 내기!');
    drawStoryPerson(310, STORY_FOOT, PLAYER_COLORS[0], 'happy', true);
    drawStoryPerson(590, STORY_FOOT, PLAYER_COLORS[1], 'happy', false);
    drawStoryJegi(450, 240, 18, 'bronze', -0.18);
    ctx.save();
    ctx.strokeStyle = 'rgba(120, 90, 50, 0.25)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 7]);
    ctx.beginPath();
    ctx.moveTo(382, 300);
    ctx.quadraticCurveTo(430, 268, 490, 288);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (storyIndex === 1) {
    drawSplash(500, 438, time);
    drawStoryJegi(520, 372, 16, 'bronze', 0.5);
    drawStoryPerson(270, STORY_FOOT, PLAYER_COLORS[0], 'shock', false);
    drawStoryPerson(640, STORY_FOOT, PLAYER_COLORS[1], 'shock', false);
    ctx.save();
    ctx.fillStyle = 'rgba(75, 55, 30, 0.8)';
    ctx.font = '800 26px "Apple SD Gothic Neo", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('!', 300, STORY_FOOT - 136);
    ctx.fillText('!', 610, STORY_FOOT - 136);
    ctx.restore();
    return;
  }

  drawStoryGlow(450, 440, time);
  drawSpirit(450, 440);

  if (storyIndex === 2) {
    drawStoryPerson(190, STORY_FOOT, PLAYER_COLORS[0], 'shock', false);
    drawStoryPerson(710, STORY_FOOT, PLAYER_COLORS[1], 'shock', false);
    return;
  }

  drawStoryJegi(340, 420, 22, 'bronze', -0.15);
  drawStoryJegi(450, 426, 22, 'silver', 0.05);
  drawStoryJegi(560, 420, 16, 'gold', 0.18);
  drawStoryLabel(340, 456, '동', '#7a4c1d');
  drawStoryLabel(450, 462, '은', '#55616e');
  drawStoryLabel(560, 456, '금', '#7f6210');
  drawStoryPerson(190, STORY_FOOT, PLAYER_COLORS[0], 'shock', false);
  drawStoryPerson(710, STORY_FOOT, PLAYER_COLORS[1], 'shock', false);
}

function drawResultScene(winnerIndex, tie) {
  const c = el.resultSceneCanvas;
  if (!c) return;
  const g = c.getContext('2d');
  const cw = c.width;
  const ch = c.height;

  g.clearRect(0, 0, cw, ch);

  const bg = g.createLinearGradient(0, 0, 0, ch);
  bg.addColorStop(0, '#fdf7ea');
  bg.addColorStop(1, '#f1e1c3');
  g.fillStyle = bg;
  g.fillRect(0, 0, cw, ch);

  g.save();
  g.globalAlpha = 0.3;
  g.fillStyle = '#efd49b';
  g.beginPath();
  g.arc(cw / 2, 12, 92, 0, Math.PI * 2);
  g.fill();
  g.restore();

  g.strokeStyle = 'rgba(150, 120, 80, 0.22)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(0, 126);
  g.lineTo(cw, 126);
  g.stroke();

  const loserIndex = 1 - winnerIndex;
  drawResultPerson(g, 200, 126, PLAYER_COLORS[winnerIndex], { coffee: true, crying: false });
  drawResultPerson(g, 480, 126, PLAYER_COLORS[loserIndex], {
    coffee: tie,
    crying: !tie,
    wallet: !tie,
  });

  if (tie) {
    drawResultBadge(g, 200, 15, '무승부 · 커피', '#e8f0e9', '#3f6a52');
    drawResultBadge(g, 480, 15, '무승부 · 커피', '#e8f0e9', '#3f6a52');
  } else {
    drawResultBadge(g, 200, 15, '커피 승리!', '#e8f0e9', '#3f6a52');
    drawResultBadge(g, 480, 15, '지갑은 내 몫…', '#f6e6d3', '#8a5c2c');
  }
}

function drawResultBadge(g, cx, y, text, bg, color) {
  g.save();
  g.font = '800 11px "Apple SD Gothic Neo", system-ui, sans-serif';
  const width = g.measureText(text).width + 22;
  g.fillStyle = bg;
  g.strokeStyle = 'rgba(120, 90, 50, 0.2)';
  g.lineWidth = 1;
  g.beginPath();
  g.roundRect(cx - width / 2, y, width, 22, 11);
  g.fill();
  g.stroke();
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, cx, y + 12);
  g.restore();
}

function drawResultPerson(g, x, footY, color, opts) {
  const headY = footY - 78;

  g.save();
  g.globalAlpha = 0.12;
  g.fillStyle = '#3a2a16';
  g.beginPath();
  g.ellipse(x, footY + 3, 32, 7, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();

  g.strokeStyle = '#4b3a2a';
  g.lineWidth = 5;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x - 4, footY - 22);
  g.lineTo(x - 9, footY);
  g.stroke();
  g.beginPath();
  g.moveTo(x + 4, footY - 22);
  g.lineTo(x + 9, footY);
  g.stroke();

  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x - 11, footY - 62);
  g.lineTo(x + 11, footY - 62);
  g.lineTo(x + 17, footY - 20);
  g.lineTo(x - 17, footY - 20);
  g.closePath();
  g.fill();

  g.strokeStyle = 'rgba(255, 255, 255, 0.7)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(x - 7, footY - 60);
  g.lineTo(x, footY - 50);
  g.lineTo(x + 7, footY - 60);
  g.stroke();

  g.strokeStyle = color;
  g.lineWidth = 6;
  if (opts.coffee) {
    g.beginPath();
    g.moveTo(x - 9, footY - 56);
    g.lineTo(x - 17, footY - 38);
    g.stroke();
    g.beginPath();
    g.moveTo(x + 9, footY - 56);
    g.lineTo(x + 22, footY - 66);
    g.stroke();
  } else {
    g.beginPath();
    g.moveTo(x - 9, footY - 56);
    g.lineTo(x - 17, footY - 42);
    g.stroke();
    g.beginPath();
    g.moveTo(x + 9, footY - 56);
    g.lineTo(x + 17, footY - 42);
    g.stroke();
  }

  g.fillStyle = '#f2cda6';
  g.beginPath();
  g.arc(x, headY, 13, 0, Math.PI * 2);
  g.fill();

  g.fillStyle = '#2f2820';
  g.beginPath();
  g.arc(x, headY - 2, 13, Math.PI, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(x - 11, headY + 2, 4, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(x + 11, headY + 2, 4, 0, Math.PI * 2);
  g.fill();

  if (opts.crying) {
    g.strokeStyle = '#3a2a1a';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(x - 8, headY - 5);
    g.lineTo(x - 3, headY - 1);
    g.stroke();
    g.beginPath();
    g.moveTo(x + 8, headY - 5);
    g.lineTo(x + 3, headY - 1);
    g.stroke();
    g.beginPath();
    g.arc(x - 5, headY + 2, 3, Math.PI * 1.1, Math.PI * 1.9);
    g.stroke();
    g.beginPath();
    g.arc(x + 5, headY + 2, 3, Math.PI * 1.1, Math.PI * 1.9);
    g.stroke();
    g.fillStyle = '#5a2f2a';
    g.beginPath();
    g.ellipse(x, headY + 10, 3.5, 4.5, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#8fcfe0';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(x - 6, headY + 3);
    g.quadraticCurveTo(x - 8, headY + 7, x - 6, headY + 11);
    g.stroke();
    g.beginPath();
    g.moveTo(x + 6, headY + 3);
    g.quadraticCurveTo(x + 8, headY + 7, x + 6, headY + 11);
    g.stroke();
    drawResultTear(g, x - 7, headY + 14);
    drawResultTear(g, x + 7, headY + 14);
  } else {
    g.strokeStyle = '#3a2a1a';
    g.lineWidth = 1.6;
    g.beginPath();
    g.arc(x - 5, headY + 1, 3, Math.PI * 1.15, Math.PI * 1.85);
    g.stroke();
    g.beginPath();
    g.arc(x + 5, headY + 1, 3, Math.PI * 1.15, Math.PI * 1.85);
    g.stroke();
    g.strokeStyle = '#8a5a45';
    g.beginPath();
    g.arc(x, headY + 6, 4, 0.15 * Math.PI, 0.85 * Math.PI);
    g.stroke();
    g.fillStyle = 'rgba(214, 130, 120, 0.35)';
    g.beginPath();
    g.arc(x - 9, headY + 7, 2.5, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.arc(x + 9, headY + 7, 2.5, 0, Math.PI * 2);
    g.fill();
  }

  if (opts.coffee) {
    drawResultCup(g, x + 26, footY - 74);
  }
  if (opts.wallet) {
    drawResultWallet(g, x, footY - 44);
  }
}

function drawResultTear(g, x, y) {
  g.save();
  g.fillStyle = '#8fcfe0';
  g.beginPath();
  g.moveTo(x, y - 4);
  g.quadraticCurveTo(x + 4, y + 3, x, y + 5);
  g.quadraticCurveTo(x - 4, y + 3, x, y - 4);
  g.closePath();
  g.fill();
  g.restore();
}

function drawResultCup(g, x, y) {
  g.save();
  g.fillStyle = '#fffdf5';
  g.strokeStyle = 'rgba(90, 65, 35, 0.45)';
  g.lineWidth = 1.2;
  g.beginPath();
  g.roundRect(x - 8, y - 8, 16, 18, 3);
  g.fill();
  g.stroke();
  g.beginPath();
  g.arc(x + 9, y + 1, 4, -Math.PI / 2, Math.PI / 2);
  g.stroke();
  g.fillStyle = '#a56b3a';
  g.fillRect(x - 8, y - 2, 16, 4);
  g.strokeStyle = 'rgba(110, 90, 65, 0.45)';
  g.lineWidth = 1.3;
  g.beginPath();
  g.moveTo(x - 3, y - 11);
  g.quadraticCurveTo(x - 6, y - 15, x - 3, y - 19);
  g.stroke();
  g.beginPath();
  g.moveTo(x + 3, y - 11);
  g.quadraticCurveTo(x + 6, y - 15, x + 3, y - 19);
  g.stroke();
  g.restore();
}

function drawResultWallet(g, x, y) {
  g.save();
  g.translate(x, y);
  g.fillStyle = '#8a5a35';
  g.strokeStyle = 'rgba(70, 45, 25, 0.55)';
  g.lineWidth = 1.2;
  g.beginPath();
  g.roundRect(-23, -12, 46, 26, 5);
  g.fill();
  g.stroke();
  g.fillStyle = '#6f452a';
  g.beginPath();
  g.roundRect(-23, -12, 46, 8, 4);
  g.fill();
  g.fillStyle = '#e6c27a';
  g.beginPath();
  g.moveTo(-14, -8);
  g.lineTo(14, -8);
  g.lineTo(11, -1);
  g.lineTo(-11, -1);
  g.closePath();
  g.fill();
  g.fillStyle = '#d4a72c';
  g.beginPath();
  g.arc(-10, 5, 3.5, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(2, 7, 3.5, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(13, 4, 3.5, 0, Math.PI * 2);
  g.fill();
  g.restore();
}


function drawBackground() {
  const sky = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
  sky.addColorStop(0, '#f9f0dd');
  sky.addColorStop(1, '#f0e1c4');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, GROUND_Y);

  ctx.save();
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = '#e7c584';
  ctx.beginPath();
  ctx.arc(742, 116, 62, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = '#e6d6b7';
  ctx.beginPath();
  ctx.moveTo(0, GROUND_Y);
  ctx.lineTo(0, 418);
  ctx.quadraticCurveTo(110, 318, 238, 416);
  ctx.quadraticCurveTo(370, 286, 520, 416);
  ctx.quadraticCurveTo(668, 330, 806, 414);
  ctx.lineTo(W, 380);
  ctx.lineTo(W, GROUND_Y);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#ddcbab';
  ctx.beginPath();
  ctx.moveTo(0, GROUND_Y);
  ctx.lineTo(0, 468);
  ctx.quadraticCurveTo(150, 402, 312, 470);
  ctx.quadraticCurveTo(500, 396, 690, 468);
  ctx.quadraticCurveTo(800, 428, W, 460);
  ctx.lineTo(W, GROUND_Y);
  ctx.closePath();
  ctx.fill();
}

function drawGround() {
  ctx.fillStyle = '#ddc9a4';
  ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);

  ctx.strokeStyle = '#b9a27b';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, GROUND_Y);
  ctx.lineTo(W, GROUND_Y);
  ctx.stroke();

  ctx.fillStyle = 'rgba(140, 110, 70, 0.18)';
  for (let x = 26; x < W; x += 52) {
    ctx.fillRect(x, GROUND_Y + 22, 14, 3);
    ctx.fillRect(x + 24, GROUND_Y + 44, 10, 3);
  }
}

function drawPlayer() {
  const x = player.x;
  const foot = GROUND_Y - 2;
  const color = PLAYER_COLORS[current];
  const kickLift = player.kickTimer > 0 ? 1 : 0;

  ctx.save();
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = '#3a2a16';
  ctx.beginPath();
  ctx.ellipse(x, GROUND_Y + 6, 46, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (state === 'playing') {
    const active = isKickable();
    ctx.save();
    ctx.fillStyle = active ? 'rgba(201, 162, 39, 0.22)' : 'rgba(90, 70, 40, 0.07)';
    ctx.beginPath();
    ctx.ellipse(x, GROUND_Y - 4, getCurrentKickRange(), 26, 0, 0, Math.PI * 2);
    ctx.fill();
    if (active) {
      ctx.strokeStyle = 'rgba(201, 162, 39, 0.6)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.save();
  ctx.lineCap = 'round';

  /* legs */
  ctx.strokeStyle = '#4b3a2a';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(x - 6, foot - 33);
  ctx.lineTo(x - 11, foot);
  ctx.stroke();

  if (kickLift) {
    ctx.beginPath();
    ctx.moveTo(x + 7, foot - 33);
    ctx.lineTo(x + player.dir * 30, foot - 16);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + player.dir * 30, foot - 16);
    ctx.lineTo(x + player.dir * 40, foot + 2);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(x + 6, foot - 33);
    ctx.lineTo(x + 11, foot);
    ctx.stroke();
  }

  /* arms */
  ctx.strokeStyle = color;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(x - 14, foot - 78);
  ctx.lineTo(x - 25, foot - 54);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + 14, foot - 78);
  ctx.lineTo(x + 25, foot - 54);
  ctx.stroke();

  /* hanbok body */
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x - 15, foot - 88);
  ctx.lineTo(x + 15, foot - 88);
  ctx.lineTo(x + 24, foot - 32);
  ctx.lineTo(x - 24, foot - 32);
  ctx.closePath();
  ctx.fill();

  /* collar */
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - 10, foot - 86);
  ctx.lineTo(x, foot - 72);
  ctx.lineTo(x + 10, foot - 86);
  ctx.stroke();

  /* head */
  const headY = foot - 104;
  ctx.fillStyle = '#f2cda6';
  ctx.beginPath();
  ctx.arc(x, headY, 13, 0, Math.PI * 2);
  ctx.fill();

  /* hair */
  ctx.fillStyle = '#2f2820';
  ctx.beginPath();
  ctx.arc(x, headY - 2, 13, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x - 10, headY + 4, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + 10, headY + 4, 4, 0, Math.PI * 2);
  ctx.fill();

  /* eyes */
  ctx.fillStyle = '#3a2a1a';
  ctx.beginPath();
  ctx.arc(x - 4, headY + 1, 1.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + 4, headY + 1, 1.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawJegi() {
  if (!jegi) return;

  const t = jegi.type;
  const r = jegi.r;
  const height = GROUND_Y - jegi.y;
  const shadow = clamp(1 - height / 700, 0.35, 1);

  ctx.save();
  ctx.globalAlpha = 0.16 * shadow;
  ctx.fillStyle = '#3a2a16';
  ctx.beginPath();
  ctx.ellipse(jegi.x, GROUND_Y + 4, r * 1.5 * shadow, r * 0.5 * shadow, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(jegi.x, jegi.y);
  ctx.rotate(jegi.rot);

  /* feathers */
  ctx.strokeStyle = t.accent;
  ctx.lineWidth = Math.max(2, r * 0.18);
  ctx.lineCap = 'round';
  for (let i = -1; i <= 1; i += 1) {
    ctx.beginPath();
    ctx.moveTo(i * r * 0.35, -r * 0.2);
    ctx.quadraticCurveTo(i * r * 0.95, -r * 1.5, i * r * 1.3, -r * 2.6);
    ctx.stroke();
  }

  /* coin */
  const grad = ctx.createLinearGradient(-r, -r, r, r);
  grad.addColorStop(0, t.accent);
  grad.addColorStop(1, t.color);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(0, 0, r, r * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(60, 40, 15, 0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();

  /* coin hole */
  ctx.fillStyle = 'rgba(60, 40, 15, 0.35)';
  ctx.fillRect(-r * 0.18, -r * 0.18, r * 0.36, r * 0.36);

  ctx.restore();

  if (state === 'playing' && isKickable()) {
    ctx.save();
    ctx.strokeStyle = 'rgba(201, 162, 39, 0.9)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.arc(jegi.x, jegi.y - r * 0.4, r * 1.9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawFloats() {
  floats.forEach((f) => {
    ctx.save();
    ctx.globalAlpha = clamp(f.life / 0.9, 0, 1);
    ctx.font = '800 22px "Apple SD Gothic Neo", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255, 250, 240, 0.9)';
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
    ctx.restore();
  });
}

function drawReady() {
  const p = players[current];
  const t = TYPES[p.type];
  const count = Math.max(1, Math.ceil(readyTimer));

  ctx.save();
  ctx.textAlign = 'center';

  ctx.fillStyle = 'rgba(43, 36, 26, 0.72)';
  ctx.font = '700 18px "Apple SD Gothic Neo", system-ui, sans-serif';
  ctx.fillText(`${p.name} · ${t.name}`, W / 2, 148);

  ctx.fillStyle = '#2b241a';
  ctx.font = '800 72px "Apple SD Gothic Neo", system-ui, sans-serif';
  ctx.fillText(String(count), W / 2, 238);

  ctx.fillStyle = 'rgba(43, 36, 26, 0.58)';
  ctx.font = '600 14px "Apple SD Gothic Neo", system-ui, sans-serif';
  ctx.fillText('준비하세요', W / 2, 272);

  ctx.restore();
}

function drawKickHint() {
  if (!isKickable()) return;

  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = '800 13px "Apple SD Gothic Neo", system-ui, sans-serif';
  ctx.fillStyle = 'rgba(120, 82, 16, 0.9)';
  ctx.fillText('SPACE!', player.x, GROUND_Y - 156);
  ctx.restore();
}

function render() {
  if (state === 'story') {
    drawStoryScene(performance.now() / 1000);
    return;
  }

  drawBackground();
  drawGround();
  drawPlayer();
  drawJegi();
  drawFloats();
  drawKickHint();

  if (state === 'ready') {
    drawReady();
  }
}

/* ---------------------------- loop ------------------------------- */

function loop(time) {
  const dt = lastTime ? Math.min((time - lastTime) / 1000, 0.033) : 0;
  lastTime = time;

  update(dt);
  render();

  requestAnimationFrame(loop);
}

/* --------------------------- events ------------------------------ */

function onKeyDown(event) {
  if (event.target instanceof HTMLInputElement) return;

  if (event.code === 'Space' && state === 'story') {
    event.preventDefault();
    if (!event.repeat) {
      playSfx('page');
      advanceStory();
    }
    return;
  }

  if (event.code === 'ArrowLeft' || event.code === 'KeyA') {
    keys.left = true;
    if (state === 'playing') event.preventDefault();
  } else if (event.code === 'ArrowRight' || event.code === 'KeyD') {
    keys.right = true;
    if (state === 'playing') event.preventDefault();
  } else if (event.code === 'Space') {
    if (state === 'playing') {
      event.preventDefault();
      if (!event.repeat) attemptKick();
    }
  }
}

function onKeyUp(event) {
  if (event.code === 'ArrowLeft' || event.code === 'KeyA') {
    keys.left = false;
  } else if (event.code === 'ArrowRight' || event.code === 'KeyD') {
    keys.right = false;
  }
}

el.storyNext.addEventListener('click', advanceStory);

el.introStart.addEventListener('click', () => {
  players = makePlayers();
  round = 1;
  openSelect(0);
});

el.selectConfirm.addEventListener('click', () => {
  if (!selectedType) return;
  players[current].type = selectedType;
  el.selectScreen.hidden = true;
  if (current === 0) {
    openSelect(1);
  } else {
    beginRound();
  }
});

el.turnEndNext.addEventListener('click', () => {
  el.turnEndScreen.hidden = true;
  if (current === 0) {
    startTurn(1);
  } else if (round < MAX_ROUNDS) {
    round += 1;
    openSelect(0);
  } else {
    showResults();
  }
});

el.playAgain.addEventListener('click', () => {
  openStory();
});

el.showIntro.addEventListener('click', () => {
  openIntro();
});

window.addEventListener('keydown', onKeyDown);
window.addEventListener('keyup', onKeyUp);
window.addEventListener('blur', () => {
  keys.left = false;
  keys.right = false;
});

/* ---------------------------- init ------------------------------- */

buildCards();
drawCloseup();
openStory();
requestAnimationFrame(loop);
