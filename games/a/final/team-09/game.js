'use strict';

/* =========================================================
   토끼와 거북이의 투호 대결
   - 바닐라 JS / Canvas / DOM. 외부 의존성 없음.
   ========================================================= */

/* ===== 상수 ===== */
const W = 800;
const H = 460;
const GROUND_Y = 396;
const POT_MOUTH_Y = 300;

const CONFIG = {
  roundTime: 90,        // 한 라운드 제한 시간(초)
  totalRounds: 3,       // 총 라운드 수
  flightTime: 0.52,     // 화살 비행 시간(초)
  endDelay: 0.8,        // 종료 시 남은 화살이 떨어질 시간(초)
  sleep: { at: 80, duration: 15 }, // 토끼 수면: 라운드 80초 지점, 15초
  aim: {
    max: 30,            // 조준 가능 각도(도)
    speed: 55,          // 조준 이동 속도(도/초)
    resetRange: 22,     // 던질 때마다 흔들리는 조준 범위(±도)
    maxOffset: 110      // 최대 조준 각도일 때의 x 오프셋(px)
  },
  hit: { rx: 48, ry: 20 } // 투호 통 명중 판정 타원
};

// 캐릭터 능력치: 장전 속도는 거북이가 느리고 토끼가 빠름, 정확도(오차 σ)는 동일
const ACCURACY_SIGMA = 24;

const DEFS = [
  {
    id: 'turtle',
    name: '거북이',
    color: '#2e7d32',
    chargeTime: 3.0,   // 장전 완료까지 걸리는 시간(초)
    sigma: ACCURACY_SIGMA,
    keys: { charge: 'Digit1', throw: 'Digit2', right: 'Digit3', left: 'Digit4' },
    guide: '1 장전 · 2 던지기 · 3 오른쪽 · 4 왼쪽',
    launch: { x: 150, y: 404 },
    potX: 250
  },
  {
    id: 'rabbit',
    name: '토끼',
    color: '#e65100',
    chargeTime: 0.8,
    sigma: ACCURACY_SIGMA,
    keys: { charge: 'KeyN', throw: 'KeyM', right: 'Period', left: 'Comma' },
    guide: 'N 장전 · M 던지기 · < 왼쪽 · > 오른쪽',
    launch: { x: 650, y: 404 },
    potX: 550
  }
];

/* ===== 상태 ===== */
const state = {
  phase: 'menu', // menu | playing | roundending | roundover | gameover
  round: 1,
  timeLeft: CONFIG.roundTime,
  endDelay: 0,
  roundScores: [0, 0],
  wins: [0, 0],
  history: [],
  arrows: [],
  popups: [],
  buff: { active: false, timeLeft: 0, used: false, flash: 0 },
  sleep: { active: false, remaining: 0, triggered: false }
};

const players = DEFS.map((d) => ({
  ...d,
  down: {},
  charge: 0,
  aim: 0,
  throwQueued: false,
  hitFlash: 0,
  throwTimer: 0,
  reactTimer: 0,
  reactType: null
}));

// 캐릭터 이미지 (assets 폴더의 투명 PNG)
const charImages = {};
players.forEach((p) => {
  const img = new Image();
  img.src = `assets/${p.id}.png`;
  charImages[p.id] = img;
});

/* ===== DOM ===== */
const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');
const overlay = document.getElementById('overlay');

const els = {
  roundLabel: document.getElementById('roundLabel'),
  timer: document.getElementById('timer'),
  topScore: [document.getElementById('topScore1'), document.getElementById('topScore2')],
  footWins: [document.getElementById('footWins1'), document.getElementById('footWins2')],
  status: document.getElementById('status'),
  powerState: document.getElementById('powerState'),
  powerTimer: document.getElementById('powerTimer'),
  micFill: document.getElementById('micFill'),
  micThreshold: document.getElementById('micThreshold'),
  micDb: document.getElementById('micDb'),
  micBtn: document.getElementById('micBtn'),
  feverBanner: document.getElementById('feverBanner'),
  feverCount: document.getElementById('feverCount')
};

/* ===== 마이크 ===== */
const mic = {
  stream: null,
  ctx: null,
  analyser: null,
  data: null,
  enabled: false,
  requesting: false,
  error: '',
  calibrating: false,
  calibLeft: 0,
  samples: [],
  noiseFloor: -60,
  threshold: -30,
  levelDb: -100,
  loudTime: 0
};

async function enableMic() {
  if (mic.enabled || mic.requesting) return;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    mic.error = '이 브라우저에서는 마이크를 사용할 수 없습니다';
    updateHud();
    return;
  }

  mic.requesting = true;
  mic.error = '';
  updateHud();

  try {
    // 사용자 클릭(제스처) 안에서 오디오 컨텍스트를 먼저 준비
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!mic.ctx) mic.ctx = new AudioCtx();
    if (mic.ctx.state === 'suspended') await mic.ctx.resume();

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false
      }
    });

    const source = mic.ctx.createMediaStreamSource(stream);
    mic.analyser = mic.ctx.createAnalyser();
    mic.analyser.fftSize = 1024;
    mic.analyser.smoothingTimeConstant = 0.2;
    mic.data = new Float32Array(mic.analyser.fftSize);
    source.connect(mic.analyser);

    mic.stream = stream;
    mic.enabled = true;
    mic.error = '';

    if (state.phase === 'playing') beginCalibration();
  } catch (err) {
    mic.enabled = false;
    mic.error = '마이크 권한을 허용해야 사용할 수 있습니다';
  } finally {
    mic.requesting = false;
    updateHud();
  }
}

function beginCalibration() {
  if (!mic.enabled) return;
  mic.calibrating = true;
  mic.calibLeft = 1.4;
  mic.samples = [];
  mic.loudTime = 0;
}

function finishCalibration() {
  mic.calibrating = false;
  const sorted = mic.samples.slice().sort((a, b) => a - b);
  const floor = sorted.length
    ? sorted[Math.floor(sorted.length * 0.2)]
    : -60;
  mic.noiseFloor = floor;
  // 주변 소음보다 20dB 이상 크고, 최소 -30dBFS 이상이어야 발동
  mic.threshold = clamp(floor + 20, -30, -16);
  mic.samples = [];
}

function updateMic(dt) {
  if (!mic.enabled || !mic.analyser || !mic.data) return;

  mic.analyser.getFloatTimeDomainData(mic.data);
  let sum = 0;
  for (let i = 0; i < mic.data.length; i++) {
    sum += mic.data[i] * mic.data[i];
  }
  const rms = Math.sqrt(sum / mic.data.length);
  const db = 20 * Math.log10(Math.max(rms, 1e-7));

  if (mic.levelDb < -95) mic.levelDb = db;
  else mic.levelDb = mic.levelDb * 0.72 + db * 0.28;

  if (mic.calibrating) {
    if (state.phase !== 'playing') {
      mic.calibrating = false;
      return;
    }
    mic.calibLeft -= dt;
    if (mic.calibLeft > 0) {
      mic.samples.push(db);
    } else {
      finishCalibration();
    }
    return;
  }

  if (state.phase !== 'playing' || state.buff.used || state.buff.active) {
    mic.loudTime = 0;
    return;
  }

  if (mic.levelDb > mic.threshold) {
    mic.loudTime += dt;
  } else {
    mic.loudTime = Math.max(0, mic.loudTime - dt * 3);
  }

  if (mic.loudTime >= 0.35) activateBuff();
}

function activateBuff() {
  if (state.phase !== 'playing' || state.buff.used || state.buff.active) return;
  state.buff.active = true;
  state.buff.timeLeft = 20;
  state.buff.used = true;
  state.buff.flash = 0.5;
  mic.loudTime = 0;
  addPopup(W / 2, 118, '피버타임!', '#e60073', 32);
  updateHud();
}

function startRabbitSleep() {
  if (state.sleep.active || state.sleep.triggered) return;

  const rabbit = players[1];
  state.sleep.active = true;
  state.sleep.remaining = CONFIG.sleep.duration;
  state.sleep.triggered = true;

  // 잠든 동안 입력이 이어지지 않도록 초기화
  rabbit.down = {};
  rabbit.throwQueued = false;

  addPopup(rabbit.launch.x, 282, '쿨쿨…', '#3e5a6b', 22);
  updateHud();
}

/* ===== 캔버스 (고해상도 대응) ===== */
function fitCanvas() {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
fitCanvas();
window.addEventListener('resize', fitCanvas);

/* ===== 유틸 ===== */
function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function gaussian() {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function withAlpha(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

function formatTime(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function aimLabel(aim) {
  if (Math.abs(aim) < 1.5) return '중앙';
  return `${aim < 0 ? '왼쪽' : '오른쪽'} ${Math.round(Math.abs(aim))}°`;
}

/* ===== 입력 ===== */
const USED_CODES = new Set(
  players.flatMap((p) => Object.values(p.keys))
);

window.addEventListener('keydown', (e) => {
  if (USED_CODES.has(e.code)) e.preventDefault();

  const p = players.find((pl) => Object.values(pl.keys).includes(e.code));
  if (!p || e.repeat) return;
  if (p.id === 'rabbit' && state.sleep.active) return;

  p.down[e.code] = true;
  if (e.code === p.keys.throw && state.phase === 'playing') {
    p.throwQueued = true;
  }
});

window.addEventListener('keyup', (e) => {
  const p = players.find((pl) => Object.values(pl.keys).includes(e.code));
  if (!p) return;
  p.down[e.code] = false;
});

// 창 포커스를 잃으면 눌린 키 상태를 초기화
window.addEventListener('blur', () => {
  players.forEach((p) => { p.down = {}; });
});

/* ===== 진행 ===== */
function startGame() {
  state.wins = [0, 0];
  state.history = [];
  state.round = 1;
  state.sleep.active = false;
  state.sleep.remaining = 0;
  state.sleep.triggered = false;
  if (!mic.error) enableMic();
  startRound();
}

function startRound() {
  state.phase = 'playing';
  state.roundScores = [0, 0];
  state.timeLeft = CONFIG.roundTime;
  state.endDelay = 0;
  state.arrows = [];
  state.popups = [];
  state.buff.active = false;
  state.buff.timeLeft = 0;
  state.buff.used = false;
  state.buff.flash = 0;
  state.sleep.triggered = false;

  players.forEach((p) => {
    p.down = {};
    p.charge = 0;
    p.aim = 0;
    p.throwQueued = false;
    p.hitFlash = 0;
    p.throwTimer = 0;
    p.reactTimer = 0;
    p.reactType = null;
  });

  beginCalibration();
  hideOverlay();
  updateHud();
}

function endRound() {
  const [s1, s2] = state.roundScores;
  let winner = 'draw';
  if (s1 > s2) winner = 'turtle';
  else if (s2 > s1) winner = 'rabbit';

  if (winner === 'turtle') state.wins[0]++;
  else if (winner === 'rabbit') state.wins[1]++;

  state.history.push({ round: state.round, p1: s1, p2: s2, winner });
  state.arrows = [];
  players.forEach((p) => {
    p.charge = 0;
    p.aim = 0;
    p.throwQueued = false;
  });
  state.buff.active = false;
  state.buff.timeLeft = 0;
  state.buff.flash = 0;

  if (state.round < CONFIG.totalRounds) {
    state.phase = 'roundover';
    showRoundOverlay();
  } else {
    state.phase = 'gameover';
    showFinalOverlay();
  }
  updateHud();
}

/* ===== 오버레이 ===== */
function showOverlay(html) {
  overlay.innerHTML = `<div class="card">${html}</div>`;
  overlay.classList.add('show');
}

function hideOverlay() {
  overlay.classList.remove('show');
  overlay.innerHTML = '';
}

function showMenu() {
  state.phase = 'menu';
  state.round = 1;
  state.timeLeft = CONFIG.roundTime;
  state.roundScores = [0, 0];
  state.wins = [0, 0];
  state.history = [];
  state.buff.active = false;
  state.buff.timeLeft = 0;
  state.buff.used = false;
  state.buff.flash = 0;
  state.sleep.active = false;
  state.sleep.remaining = 0;
  state.sleep.triggered = false;
  mic.calibrating = false;
  mic.loudTime = 0;
  players.forEach((p) => {
    p.charge = 0;
    p.aim = 0;
    p.throwTimer = 0;
    p.reactTimer = 0;
    p.reactType = null;
  });
  updateHud();

  showOverlay(`
    <h2>토끼와 거북이의 투호 대결</h2>
    <p class="desc">한 판 90초, 총 3판. 화살을 더 많이 넣은 쪽이 라운드를 이깁니다.</p>
    <ul class="rules">
      <li><b class="p1c">거북이 (P1)</b> — 장전은 느리지만 정확도는 토끼와 같습니다.
        <kbd>1</kbd> 장전 · <kbd>2</kbd> 던지기 · <kbd>3</kbd>/<kbd>4</kbd> 조준</li>
      <li><b class="p2c">토끼 (P2)</b> — 장전은 빠르지만 80초쯤 잠이 들어 15초 동안 조작할 수 없습니다.
        <kbd>N</kbd> 장전 · <kbd>M</kbd> 던지기 · <kbd>&lt;</kbd>/<kbd>&gt;</kbd> 조준</li>
      <li>장전이 끝난 뒤 던질 수 있습니다. 던질 때마다 조준점이 흔들리니 좌우 키로 통 중앙에 맞춘 뒤 던지세요.</li>
      <li>마이크에 대고 크게 소리치면 <b>피버타임</b>이 시작됩니다. 라운드마다 1회, 20초 동안 거북이 장전 3배 · 토끼 오차 1/3.</li>
    </ul>
    <button data-action="start">게임 시작</button>
  `);
}

function showRoundOverlay() {
  const [s1, s2] = state.roundScores;
  const winner = state.history[state.history.length - 1].winner;
  const resultText =
    winner === 'draw' ? '이번 라운드는 무승부' :
    winner === 'turtle' ? '거북이 승리!' : '토끼 승리!';

  showOverlay(`
    <h2>라운드 ${state.round} / ${CONFIG.totalRounds} 종료</h2>
    <p class="big-score">
      <span class="p1c">거북이 ${s1}</span><span class="colon">:</span><span class="p2c">토끼 ${s2}</span>
    </p>
    <p class="winner">${resultText}</p>
    <p class="cum">현재 라운드 승리 — 거북이 ${state.wins[0]} : ${state.wins[1]} 토끼</p>
    <button data-action="next">다음 라운드 시작</button>
  `);
}

function showFinalOverlay() {
  const [w1, w2] = state.wins;
  const title =
    w1 > w2 ? '거북이 최종 우승 🐢' :
    w2 > w1 ? '토끼 최종 우승 🐰' : '무승부';

  const rows = state.history.map((h) => {
    const w =
      h.winner === 'draw' ? '무승부' :
      h.winner === 'turtle' ? '거북이 승' : '토끼 승';
    return `<li><span>라운드 ${h.round}</span><span>거북이 ${h.p1} : ${h.p2} 토끼</span><span>${w}</span></li>`;
  }).join('');

  showOverlay(`
    <h2>최종 결과</h2>
    <p class="big-score">${title}</p>
    <p class="cum">라운드 승리 — 거북이 ${w1} : ${w2} 토끼</p>
    <ul class="history">${rows}</ul>
    <button data-action="restart">다시 시작</button>
  `);
}

overlay.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;

  const action = btn.dataset.action;
  if (action === 'start' || action === 'restart') {
    startGame();
  } else if (action === 'next') {
    state.round++;
    startRound();
  }
});

els.micBtn.addEventListener('click', enableMic);

/* ===== 업데이트 ===== */
function update(dt) {
  updateMic(dt);

  if (state.phase === 'playing') {
    state.timeLeft = Math.max(0, state.timeLeft - dt);

    // 라운드 80초 지점에 토끼 수면 시작 (라운드마다 1회, 남은 시간은 다음 라운드로 이월)
    const elapsed = CONFIG.roundTime - state.timeLeft;
    if (!state.sleep.triggered && elapsed >= CONFIG.sleep.at) startRabbitSleep();

    if (state.sleep.active) {
      state.sleep.remaining = Math.max(0, state.sleep.remaining - dt);
      if (state.sleep.remaining <= 0) state.sleep.active = false;
    }

    updatePlayerInput(dt);

    if (state.timeLeft <= 0) {
      state.phase = 'roundending';
      state.endDelay = CONFIG.endDelay;
      players.forEach((p) => { p.throwQueued = false; });
    }
  } else if (state.phase === 'roundending') {
    state.endDelay -= dt;
    if (state.endDelay <= 0) endRound();
  }

  if (state.buff.active) {
    if (state.phase === 'playing') {
      state.buff.timeLeft = Math.max(0, state.buff.timeLeft - dt);
      if (state.buff.timeLeft <= 0) state.buff.active = false;
    }
  }
  state.buff.flash = Math.max(0, state.buff.flash - dt);

  updateArrows(dt);
  updatePopups(dt);
  players.forEach((p) => {
    p.hitFlash = Math.max(0, p.hitFlash - dt);
    p.throwTimer = Math.max(0, p.throwTimer - dt);
    p.reactTimer = Math.max(0, p.reactTimer - dt);
  });

  updateHud();
}

function updatePlayerInput(dt) {
  const { max, speed } = CONFIG.aim;

  players.forEach((p, index) => {
    const k = p.keys;

    // 수면 중인 토끼는 장전·조준·투척 모두 불가
    if (p.id === 'rabbit' && state.sleep.active) {
      p.throwQueued = false;
      return;
    }

    // 장전: 키를 누르고 있는 동안 진행 (피버타임 중 거북이는 3배 빠르게)
    if (p.down[k.charge]) {
      const buffed = state.buff.active && p.id === 'turtle';
      const chargeTime = buffed ? p.chargeTime / 3 : p.chargeTime;
      p.charge = Math.min(1, p.charge + dt / chargeTime);
    }

    // 좌우 조준: 누르고 있는 동안 일정 속도로 이동
    let dir = 0;
    if (p.down[k.right]) dir += 1;
    if (p.down[k.left]) dir -= 1;
    if (dir !== 0) {
      p.aim = clamp(p.aim + dir * speed * dt, -max, max);
    }

    // 던지기 (장전 완료 상태에서만)
    if (p.throwQueued) {
      p.throwQueued = false;
      if (p.charge >= 1) {
        throwArrow(p, index);
        p.charge = 0;
        // 다음 투척을 위해 조준점을 흔들어 놓는다.
        p.aim = (Math.random() * 2 - 1) * CONFIG.aim.resetRange;
      }
    }
  });
}

function throwArrow(p, index) {
  const aimOffset = (p.aim / CONFIG.aim.max) * CONFIG.aim.maxOffset;
  // 피버타임 중 토끼는 투척 오차가 1/3로 감소
  const sigma = state.buff.active && p.id === 'rabbit' ? p.sigma / 3 : p.sigma;
  const jitterX = gaussian() * sigma;
  const jitterY = gaussian() * sigma * 0.25;
  const dx = aimOffset + jitterX;

  const hit =
    (dx / CONFIG.hit.rx) ** 2 + (jitterY / CONFIG.hit.ry) ** 2 <= 1;

  const endX = clamp(p.potX + dx, 24, W - 24);
  const endY = hit ? POT_MOUTH_Y + 12 : GROUND_Y - 4;

  const p0 = { x: p.launch.x, y: p.launch.y };
  const p2 = { x: endX, y: endY };
  const p1 = { x: (p0.x + endX) / 2, y: Math.min(p0.y, endY) - 150 };

  p.throwTimer = 0.25;

  state.arrows.push({
    index,
    color: p.color,
    p0,
    p1,
    p2,
    t: 0,
    dur: CONFIG.flightTime,
    hit,
    resolved: false,
    age: 0
  });
}

function updateArrows(dt) {
  for (let i = state.arrows.length - 1; i >= 0; i--) {
    const a = state.arrows[i];

    if (a.t < 1) {
      a.t = Math.min(1, a.t + dt / a.dur);
      if (a.t >= 1 && !a.resolved) resolveArrow(a);
    } else {
      a.age += dt;
      const maxAge = a.hit ? 0.3 : 1.0;
      if (a.age > maxAge) state.arrows.splice(i, 1);
    }
  }
}

function resolveArrow(a) {
  a.resolved = true;
  const p = players[a.index];

  p.reactTimer = 0.55;
  p.reactType = a.hit ? 'hit' : 'miss';

  if (a.hit) {
    state.roundScores[a.index]++;
    p.hitFlash = 0.4;
    addPopup(p.potX, POT_MOUTH_Y - 46, '+1', p.color, 22);
  } else {
    addPopup(clamp(a.p2.x, 40, W - 40), a.p2.y - 40, '빗나감', '#94a3b8', 16);
  }
}

function addPopup(x, y, text, color, size) {
  state.popups.push({ x, y, text, color, size, age: 0, life: 1.0 });
}

function updatePopups(dt) {
  for (let i = state.popups.length - 1; i >= 0; i--) {
    const p = state.popups[i];
    p.age += dt;
    if (p.age > p.life) state.popups.splice(i, 1);
  }
}

/* ===== HUD ===== */
function updateHud() {
  els.roundLabel.textContent = `${state.round} / ${CONFIG.totalRounds}`;
  els.timer.textContent = formatTime(state.timeLeft);

  players.forEach((p, i) => {
    els.topScore[i].textContent = state.roundScores[i];
    els.footWins[i].textContent = state.wins[i];
  });

  const statusMap = {
    menu: '게임 시작을 기다리는 중',
    playing: '진행 중',
    roundending: '라운드 종료 중…',
    roundover: '라운드 종료',
    gameover: '게임 종료'
  };
  els.status.textContent = statusMap[state.phase];

  // 피버타임 / 마이크 UI
  document.body.classList.toggle('buff-active', state.buff.active);
  els.feverBanner.classList.toggle('show', state.buff.active);
  if (state.buff.active) {
    els.feverCount.textContent = state.buff.timeLeft.toFixed(1);
  }

  let powerText;
  if (!mic.enabled) {
    powerText = mic.requesting
      ? '마이크 권한 요청 중…'
      : mic.error || '마이크를 켜면 사용할 수 있어요';
  } else if (state.phase !== 'playing') {
    powerText = '라운드 시작을 기다리는 중';
  } else if (mic.calibrating) {
    powerText = '주변 소음 측정 중…';
  } else if (state.buff.active) {
    powerText = '피버타임 진행 중!';
  } else if (state.buff.used) {
    powerText = '이번 라운드 사용 완료';
  } else {
    powerText = `소리쳐서 발동! (기준 ${Math.round(mic.threshold)}dB)`;
  }
  els.powerState.textContent = powerText;

  if (state.buff.active) {
    els.powerTimer.textContent = `${state.buff.timeLeft.toFixed(1)}초`;
  } else if (state.buff.used) {
    els.powerTimer.textContent = '사용됨';
  } else {
    els.powerTimer.textContent = '준비';
  }

  const meterMax = 0;
  const meterMin = -60;
  const level = clamp((mic.levelDb - meterMin) / (meterMax - meterMin), 0, 1);
  els.micFill.style.width = `${(level * 100).toFixed(1)}%`;
  const thresholdPos = clamp((mic.threshold - meterMin) / (meterMax - meterMin), 0, 1);
  els.micThreshold.style.left = `${(thresholdPos * 100).toFixed(1)}%`;
  els.micDb.textContent = mic.enabled ? `${Math.round(mic.levelDb)}dB` : '-';

  if (mic.enabled) {
    els.micBtn.textContent = '마이크 켜짐';
    els.micBtn.disabled = true;
  } else if (mic.requesting) {
    els.micBtn.textContent = '권한 요청 중';
    els.micBtn.disabled = true;
  } else if (mic.error) {
    els.micBtn.textContent = '다시 시도';
    els.micBtn.disabled = false;
  } else {
    els.micBtn.textContent = '마이크 켜기';
    els.micBtn.disabled = false;
  }
}

/* ===== 그리기 ===== */
function draw() {
  ctx.clearRect(0, 0, W, H);

  drawBackground();
  players.forEach(drawPot);
  if (state.phase === 'playing') {
    players.forEach((p) => {
      if (p.id === 'rabbit' && state.sleep.active) return;
      drawAimGuide(p);
    });
  }
  drawArrows();
  players.forEach((p, i) => drawLauncher(p, i));
  players.forEach((p, i) => drawSpeechBubble(p, i));
  drawPopups();

  const now = performance.now() / 1000;

  // 전체 분홍색 톤 + 발동 플래시
  if (state.buff.active) {
    ctx.save();
    ctx.fillStyle = `rgba(255, 105, 170, ${0.10 + Math.sin(now * 4) * 0.02})`;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  if (state.buff.flash > 0) {
    ctx.save();
    ctx.globalAlpha = state.buff.flash / 0.5;
    ctx.fillStyle = '#ffd6e8';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
}

function drawBackground() {
  ctx.fillStyle = state.buff.active ? '#ffe4ef' : '#f2f7fb';
  ctx.fillRect(0, 0, W, H);

  const ground = ctx.createLinearGradient(0, GROUND_Y, 0, H);
  ground.addColorStop(0, '#dcebd5');
  ground.addColorStop(1, '#c7ddbf');
  ctx.fillStyle = ground;
  ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);

  ctx.strokeStyle = '#dbe4ec';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 8]);
  ctx.beginPath();
  ctx.moveTo(W / 2, 30);
  ctx.lineTo(W / 2, GROUND_Y);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawPot(p) {
  const x = p.potX;
  const my = POT_MOUTH_Y;

  // 그림자
  ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
  ctx.beginPath();
  ctx.ellipse(x, GROUND_Y + 2, 62, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  // 몸통
  ctx.beginPath();
  ctx.moveTo(x - 46, my + 2);
  ctx.bezierCurveTo(x - 76, my + 45, x - 60, GROUND_Y - 10, x - 38, GROUND_Y);
  ctx.lineTo(x + 38, GROUND_Y);
  ctx.bezierCurveTo(x + 60, GROUND_Y - 10, x + 76, my + 45, x + 46, my + 2);
  ctx.closePath();

  const grad = ctx.createLinearGradient(x - 60, 0, x + 60, 0);
  grad.addColorStop(0, '#9a6b3f');
  grad.addColorStop(0.5, '#c0894f');
  grad.addColorStop(1, '#8f6137');
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = '#6d4a2b';
  ctx.lineWidth = 2;
  ctx.stroke();

  // 장식선
  ctx.strokeStyle = 'rgba(90, 60, 30, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - 62, my + 52);
  ctx.quadraticCurveTo(x, my + 68, x + 62, my + 52);
  ctx.stroke();

  // 아가리
  ctx.beginPath();
  ctx.ellipse(x, my, 48, 15, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#7a5330';
  ctx.fill();

  ctx.beginPath();
  ctx.ellipse(x, my, 38, 10, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#3b2a1a';
  ctx.fill();

  // 명중 반짝임
  if (p.hitFlash > 0) {
    const k = 1 - p.hitFlash / 0.4;
    ctx.save();
    ctx.globalAlpha = 1 - k;
    ctx.strokeStyle = p.color;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(x, my, 52 + k * 18, 17 + k * 6, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawAimGuide(p) {
  const offset = (p.aim / CONFIG.aim.max) * CONFIG.aim.maxOffset;
  const tx = clamp(p.potX + offset, 16, W - 16);
  const ty = POT_MOUTH_Y;

  ctx.save();
  ctx.strokeStyle = withAlpha(p.color, 0.55);
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 7]);
  ctx.beginPath();
  ctx.moveTo(p.launch.x, p.launch.y);
  ctx.lineTo(tx, ty);
  ctx.stroke();
  ctx.setLineDash([]);

  // 조준점(십자선)
  ctx.beginPath();
  ctx.arc(tx, ty, 14, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(tx - 21, ty);
  ctx.lineTo(tx - 7, ty);
  ctx.moveTo(tx + 7, ty);
  ctx.lineTo(tx + 21, ty);
  ctx.stroke();
  ctx.restore();
}

function drawLauncher(p, index) {
  const { x, y } = p.launch;
  const img = charImages[p.id];
  const loaded = !!img && img.complete && img.naturalWidth > 0;

  const baseH = 102;
  const aspect = loaded ? img.naturalWidth / img.naturalHeight : 0.95;
  const w = baseH * aspect;
  const h = baseH;
  const bottomY = y + 14;
  const mirrored = p.id === 'rabbit';
  const sleeping = p.id === 'rabbit' && state.sleep.active;

  // 그림자
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.10)';
  ctx.beginPath();
  ctx.ellipse(x, bottomY - 2, w * 0.36, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 최소한의 움직임: 장전 시 들썩임, 투척 시 앞으로 기울기, 명중/빗나감 반응
  const now = performance.now() / 1000;
  let bob = 0;
  let lean = 0;
  let rot = 0;
  let sx = 1;
  let sy = 1;

  if (state.phase === 'playing' && !sleeping && p.charge > 0 && p.charge < 1) {
    bob = Math.sin(now * 13 + index * 2.1) * 2.2 * p.charge;
    sy = 1 - 0.025 * p.charge;
    sx = 1 + 0.02 * p.charge;
  }

  if (sleeping) {
    const breathe = Math.sin(now * 1.8);
    bob = breathe * 1.2;
    sy = 1 + breathe * 0.012;
    sx = 1 - breathe * 0.008;
  }

  if (!sleeping && p.throwTimer > 0) {
    const k = 1 - p.throwTimer / 0.25;
    const swing = Math.sin(k * Math.PI);
    const dir = p.id === 'turtle' ? 1 : -1;
    lean = 7 * swing * dir;
    rot = 0.07 * swing * dir;
  }

  if (!sleeping && p.reactTimer > 0) {
    const k = 1 - p.reactTimer / 0.55;
    if (p.reactType === 'hit') {
      bob -= Math.abs(Math.sin(k * Math.PI * 2)) * 9 * (1 - k);
    } else {
      lean -= (p.id === 'turtle' ? 1 : -1) * 3 * Math.sin(k * Math.PI);
      bob += Math.sin(k * Math.PI) * 3;
    }
  }

  if (loaded) {
    ctx.save();
    ctx.translate(x + lean, bottomY + bob);
    ctx.rotate(rot);
    ctx.scale(sx, sy);
    if (mirrored) ctx.scale(-1, 1);
    ctx.drawImage(img, -w / 2, -h, w, h);
    if (sleeping) {
      drawSleepingRabbit(w, h, now);
    } else if (state.buff.active) {
      drawCharacterPowerFx(p, w, h, now);
    }
    ctx.restore();
  } else {
    // 이미지 로드 전 임시 표시
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y - 20, 24, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.fill();
    ctx.strokeStyle = p.color;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = p.color;
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.id === 'turtle' ? '거' : '토', x, y - 20);
    ctx.restore();
  }

  // 이름
  ctx.save();
  ctx.fillStyle = '#5a6b7b';
  ctx.font = '12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(p.name, x, y + 44);
  ctx.restore();
}

/* ===== 피버타임 연출 ===== */
const POWER_FX = {
  turtle: {
    eyes: [[-0.061, -0.86], [0.06, -0.86]],
    sweat: [[-0.17, -0.76], [0.18, -0.72]]
  },
  rabbit: {
    eyes: [[0.303, -0.621]],
    sweat: [[0.21, -0.70], [0.13, -0.52]]
  }
};

function drawCharacterPowerFx(p, w, h, t) {
  const fx = POWER_FX[p.id];
  if (!fx) return;

  fx.eyes.forEach(([nx, ny], i) => {
    drawEyeFire(
      nx * w,
      ny * h,
      p.id === 'rabbit' ? 1.05 : 0.9,
      t,
      i * 1.7 + (p.id === 'rabbit' ? 2.5 : 0)
    );
  });

  fx.sweat.forEach(([nx, ny], i) => {
    drawSweatDrop(
      nx * w,
      ny * h,
      p.id === 'rabbit' ? 0.95 : 0.8,
      t,
      i * 2.3 + (p.id === 'rabbit' ? 1.4 : 0)
    );
  });
}

function drawSleepingRabbit(w, h, t) {
  const ex = 0.303 * w;
  const ey = -0.621 * h;
  const nx = 0.458 * w;
  const ny = -0.564 * h;

  ctx.save();

  // 감은 눈: 털색으로 눈을 덮고 닫힌 눈꺼풀 곡선을 그린다
  ctx.beginPath();
  ctx.ellipse(ex, ey, 0.034 * w, 0.028 * h, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#8f785e';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(ex - 0.027 * w, ey);
  ctx.quadraticCurveTo(ex, ey + 0.020 * h, ex + 0.027 * w, ey);
  ctx.strokeStyle = '#2b4a55';
  ctx.lineWidth = Math.max(1, 0.011 * w);
  ctx.lineCap = 'round';
  ctx.stroke();

  // 코에서 나오는 잠꼬대 콧방울 (호흡에 맞춰 커졌다 작아짐)
  const breathe = 1 + Math.sin(t * 2.1) * 0.28;
  const r = 0.042 * w * breathe;
  const bx = nx + 0.045 * w;
  const by = ny - 0.022 * h;

  ctx.strokeStyle = 'rgba(78, 150, 196, 0.75)';
  ctx.lineWidth = Math.max(0.7, 0.007 * w);
  ctx.beginPath();
  ctx.moveTo(nx + 0.012 * w, ny);
  ctx.lineTo(bx - r * 0.45, by + r * 0.55);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(bx, by, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(205, 241, 255, 0.82)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(70, 145, 195, 0.85)';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(bx - r * 0.32, by - r * 0.32, r * 0.24, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.fill();

  ctx.restore();
}

function drawEyeFire(x, y, scale, t, seed) {
  const flick = 1 + Math.sin(t * 20 + seed) * 0.16 + Math.sin(t * 11.3 + seed * 2) * 0.08;

  ctx.save();
  ctx.translate(x, y);

  // 눈 주변 열기
  ctx.globalCompositeOperation = 'lighter';
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 10 * scale);
  glow.addColorStop(0, 'rgba(255, 240, 160, 0.95)');
  glow.addColorStop(0.45, 'rgba(255, 105, 0, 0.5)');
  glow.addColorStop(1, 'rgba(255, 40, 0, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 10 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';

  // 불꽃의 심지
  ctx.beginPath();
  ctx.arc(0, 0, 2.8 * scale, 0, Math.PI * 2);
  ctx.fillStyle = '#fff3a0';
  ctx.fill();

  // 바깥 불꽃
  ctx.beginPath();
  ctx.moveTo(-4.4 * scale, 2.8 * scale);
  ctx.bezierCurveTo(-6.2 * scale, -1.4 * scale, -3.0 * scale, -6.2 * scale, 0, -11 * scale * flick);
  ctx.bezierCurveTo(3.0 * scale, -6.2 * scale, 6.2 * scale, -1.4 * scale, 4.4 * scale, 2.8 * scale);
  ctx.quadraticCurveTo(0, 5.2 * scale, -4.4 * scale, 2.8 * scale);
  ctx.fillStyle = '#ff5a00';
  ctx.fill();

  // 안쪽 불꽃
  ctx.beginPath();
  ctx.moveTo(-2.4 * scale, 2.1 * scale);
  ctx.bezierCurveTo(-3.2 * scale, -0.8 * scale, -1.7 * scale, -3.6 * scale, 0, -7.2 * scale * flick);
  ctx.bezierCurveTo(1.7 * scale, -3.6 * scale, 3.2 * scale, -0.8 * scale, 2.4 * scale, 2.1 * scale);
  ctx.quadraticCurveTo(0, 3.6 * scale, -2.4 * scale, 2.1 * scale);
  ctx.fillStyle = '#ffd23f';
  ctx.fill();

  ctx.restore();
}

function drawSweatDrop(x, y, scale, t, seed) {
  const bob = Math.sin(t * 5.5 + seed) * 1.8;
  const alpha = 0.82 + Math.sin(t * 4 + seed) * 0.12;

  ctx.save();
  ctx.translate(x, y + bob);
  ctx.globalAlpha = alpha;

  ctx.beginPath();
  ctx.moveTo(0, -5.5 * scale);
  ctx.bezierCurveTo(4.2 * scale, -1.6 * scale, 3.8 * scale, 3.6 * scale, 0, 4.2 * scale);
  ctx.bezierCurveTo(-3.8 * scale, 3.6 * scale, -4.2 * scale, -1.6 * scale, 0, -5.5 * scale);
  ctx.fillStyle = '#8fd8ff';
  ctx.fill();
  ctx.strokeStyle = 'rgba(30, 130, 205, 0.75)';
  ctx.lineWidth = 0.9;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(-1.3 * scale, 0.4 * scale, 1.15 * scale, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.fill();

  ctx.restore();
}

function roundRectPath(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

// 캐릭터가 게임 정보를 말풍선으로 안내
function drawSpeechBubble(p, index) {
  const w = 236;
  const h = 142;
  const x = p.id === 'turtle' ? 8 : W - 8 - w;
  const y = 136;
  const left = x + 14;
  const right = x + w - 14;
  const tipX = clamp(p.launch.x, x + 30, x + w - 30);
  const tipY = y + h + 28;
  const sleeping = p.id === 'rabbit' && state.sleep.active;

  // 꼬리 (몸통보다 먼저 그려 이음새를 덮는다)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(tipX - 13, y + h - 2);
  ctx.lineTo(tipX, tipY);
  ctx.lineTo(tipX + 13, y + h - 2);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.fill();
  ctx.strokeStyle = withAlpha(p.color, 0.45);
  ctx.lineWidth = 2;
  ctx.stroke();

  // 몸통
  roundRectPath(x, y, w, h, 14);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.fill();
  ctx.strokeStyle = withAlpha(p.color, 0.45);
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.textBaseline = 'middle';

  // 이름 + 점수/승리
  ctx.textAlign = 'left';
  ctx.fillStyle = p.color;
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillText(p.name, left, y + 23);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#61717f';
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillText(`점수 ${state.roundScores[index]} · 승 ${state.wins[index]}`, right, y + 23);

  // 성격
  ctx.textAlign = 'left';
  ctx.fillStyle = '#7a8996';
  ctx.font = '11px system-ui, sans-serif';
  const trait = sleeping
    ? '쿨쿨… 잠드는 중'
    : p.id === 'turtle'
      ? '느리지만 정확하다'
      : '빠르지만 잠이 많다';
  ctx.fillText(trait, left, y + 45);

  // 현재 상태
  let status;
  let statusColor = '#22313f';
  if (sleeping) {
    status = `쿨쿨… ${state.sleep.remaining.toFixed(1)}초`;
    statusColor = '#4f6575';
  } else if (p.reactTimer > 0) {
    status = p.reactType === 'hit' ? '명중!' : '아쉽, 빗나갔다';
    statusColor = p.reactType === 'hit' ? p.color : '#8a97a3';
  } else if (state.phase === 'playing') {
    if (p.charge >= 1) {
      status = p.id === 'turtle' ? '장전 완료! 2로 던지기' : '장전 완료! M으로 던지기';
      statusColor = p.color;
    } else if (p.charge > 0) {
      status = `장전 중 ${Math.floor(p.charge * 100)}%`;
    } else {
      status = p.id === 'turtle' ? '1을 눌러 장전' : 'N을 눌러 장전';
    }
  } else if (state.phase === 'roundending') {
    status = '라운드 종료 중…';
  } else {
    status = '대기 중';
  }
  ctx.fillStyle = statusColor;
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText(status, left, y + 72);

  // 장전 게이지
  const barW = w - 28;
  ctx.fillStyle = '#e7edf3';
  ctx.fillRect(left, y + 86, barW, 6);
  ctx.fillStyle = p.color;
  ctx.fillRect(left, y + 86, barW * Math.min(1, p.charge), 6);

  // 조준
  ctx.fillStyle = '#61717f';
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillText(
    sleeping
      ? '조작: 잠듦'
      : state.phase === 'playing'
        ? `조준: ${aimLabel(p.aim)}`
        : '조준: -',
    left,
    y + 109
  );

  // 조작 키
  ctx.fillStyle = '#8a97a3';
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillText(sleeping ? '잠든 동안 조작할 수 없어요' : p.guide, left, y + 129);

  ctx.restore();
}

function drawArrows() {
  ctx.save();

  state.arrows.forEach((a) => {
    const t = Math.min(1, a.t);
    const pos = bezierPoint(a.p0, a.p1, a.p2, t);
    const tan = bezierTangent(a.p0, a.p1, a.p2, t);
    const ang = Math.atan2(tan.y, tan.x);

    let alpha = 1;
    if (a.t >= 1) {
      alpha = a.hit
        ? Math.max(0, 1 - a.age / 0.3)
        : Math.max(0, 1 - a.age / 1.0);
    }
    ctx.globalAlpha = alpha;

    const len = 28;
    const bx = pos.x - Math.cos(ang) * len;
    const by = pos.y - Math.sin(ang) * len;

    // 화살대
    ctx.strokeStyle = a.color;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();

    // 화살촉
    ctx.fillStyle = a.color;
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
    ctx.lineTo(pos.x - Math.cos(ang - 0.45) * 10, pos.y - Math.sin(ang - 0.45) * 10);
    ctx.lineTo(pos.x - Math.cos(ang + 0.45) * 10, pos.y - Math.sin(ang + 0.45) * 10);
    ctx.closePath();
    ctx.fill();

    // 깃
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + Math.cos(ang + 0.6) * 8, by + Math.sin(ang + 0.6) * 8);
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + Math.cos(ang - 0.6) * 8, by + Math.sin(ang - 0.6) * 8);
    ctx.stroke();
  });

  ctx.restore();
}

function drawPopups() {
  ctx.save();
  ctx.textAlign = 'center';

  state.popups.forEach((p) => {
    const a = 1 - p.age / p.life;
    ctx.globalAlpha = Math.max(0, a);
    ctx.fillStyle = p.color;
    ctx.font = `bold ${p.size}px system-ui, sans-serif`;
    ctx.fillText(p.text, p.x, p.y - p.age * 32);
  });

  ctx.restore();
}

function bezierPoint(a, b, c, t) {
  const mt = 1 - t;
  return {
    x: mt * mt * a.x + 2 * mt * t * b.x + t * t * c.x,
    y: mt * mt * a.y + 2 * mt * t * b.y + t * t * c.y
  };
}

function bezierTangent(a, b, c, t) {
  const mt = 1 - t;
  return {
    x: 2 * mt * (b.x - a.x) + 2 * t * (c.x - b.x),
    y: 2 * mt * (b.y - a.y) + 2 * t * (c.y - b.y)
  };
}

/* ===== 메인 루프 ===== */
let lastTime = null;

function loop(ts) {
  if (lastTime === null) lastTime = ts;
  const dt = Math.min(0.1, (ts - lastTime) / 1000);
  lastTime = ts;

  update(dt);
  draw();
  requestAnimationFrame(loop);
}

showMenu();
requestAnimationFrame(loop);
