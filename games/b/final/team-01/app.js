/* =========================================================
   HEART TUG — 2인 손하트 줄다리기
   하트를 깨서 당기고, 불시에 뜨는 깜빡임 찬스에서 눈을 깜빡인다.
   ========================================================= */

const TASKS_VERSION = "0.10.14";
const CDN_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VERSION}`;
const FACE_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const HAND_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

const CFG = {
  blinkOn: 0.55,
  blinkOff: 0.3,
  openMin: 40,
  countdown: 3000,
  // 손하트 감지
  heartPinch: 0.75, // 엄지-검지 끝 거리 / 손 크기
  heartDistance: 0.32, // 두 손 중심 거리 (화면 비율)
  heartVertical: 0.18, // 두 손 높이 차이
  heartHoldMin: 160, // 하트를 최소 유지해야 하는 시간
  heartBreakDelay: 110, // 손이 떨어진 뒤 판정까지의 여유
  heartCooldown: 450,
  heartPull: 0.05,
  // 깜빡임 / 함성 찬스
  blinkPull: 0.03,
  blinkDuration: 4000,
  blinkCooldown: 180,
  shoutPull: 0.035,
  shoutCooldown: 300,
  jawOn: 0.5,
  jawOff: 0.3,
  heartComboWindow: 1100,
};

const PHASES = [
  {
    name: "1페이즈 · 워밍업",
    tip: "손으로 하트를 만들었다가 빠르게 깨면 줄이 당겨져요.",
    duration: 60000,
  },
  {
    name: "2페이즈 · 스피드",
    tip: "하트를 더 빠르게 깨서 먼저 당겨 보세요!",
    duration: 60000,
  },
  {
    name: "3페이즈 · 파이널",
    tip: "마지막까지! 불시에 뜨는 깜빡임 찬스를 놓치지 마세요.",
    duration: 60000,
  },
];

const TOTAL_MS = PHASES.reduce((sum, phase) => sum + phase.duration, 0);

const PHASE_STARTS = [];
{
  let acc = 0;
  for (const phase of PHASES) {
    PHASE_STARTS.push(acc);
    acc += phase.duration;
  }
}

/* ---------------- DOM ---------------- */

const $ = (id) => document.getElementById(id);

const els = {
  video: $("video"),
  overlay: $("overlay"),
  placeholder: $("videoPlaceholder"),
  startBtn: $("startBtn"),
  keyBtn: $("keyBtn"),
  soundBtn: $("soundBtn"),
  timer: $("timer"),
  phaseLabel: $("phaseLabel"),
  arena: $("arena"),
  tug: $("tug"),
  ropeLine: $("ropeLine"),
  rope: $("rope"),
  tugL: $("tugL"),
  tugR: $("tugR"),
  timeline: $("timeline"),
  banner: $("banner"),
  bannerTitle: $("bannerTitle"),
  bannerSub: $("bannerSub"),
  countdown: $("countdown"),
  result: $("result"),
  resultKicker: $("resultKicker"),
  resultTitle: $("resultTitle"),
  resultSub: $("resultSub"),
  resultBtn: $("resultBtn"),
  status: $("status"),
  joinToast: $("joinToast"),
  joinToastText: $("joinToastText"),
  pullerLeft: $("pullerLeft"),
  pullerRight: $("pullerRight"),
  blinkEvent: $("blinkEvent"),
  blinkSub: $("blinkSub"),
  blinkP1: $("blinkP1"),
  blinkP2: $("blinkP2"),
  blinkBar: $("blinkBar"),
  eventKicker: $("eventKicker"),
  eventEmoji: $("eventEmoji"),
  eventTitle: $("eventTitle"),
  manual: $("manual"),
  manualPage1: $("manualPage1"),
  manualPage2: $("manualPage2"),
  manualNext: $("manualNext"),
  testP1: $("testP1"),
  testP2: $("testP2"),
  testBar: $("testBar"),
  testSkip: $("testSkip"),
};

const PLAYER_UI = [
  {
    card: $("cardP1"),
    count: $("blinksP1"),
    rate: $("rateP1"),
    rateLabel: $("rateLabelP1"),
    team: $("teamP1"),
    level: $("levelP1"),
    progress: $("progP1"),
    next: $("nextP1"),
    roster: $("rosterP1"),
    combo: $("comboP1"),
    dot: $("dotP1"),
    face: $("faceP1"),
  },
  {
    card: $("cardP2"),
    count: $("blinksP2"),
    rate: $("rateP2"),
    rateLabel: $("rateLabelP2"),
    team: $("teamP2"),
    level: $("levelP2"),
    progress: $("progP2"),
    next: $("nextP2"),
    roster: $("rosterP2"),
    combo: $("comboP2"),
    dot: $("dotP2"),
    face: $("faceP2"),
  },
];

const ctx = els.overlay.getContext("2d");

/* ---------------- state ---------------- */

function newPlayer() {
  return {
    x: null,
    visible: false,
    lastSeen: -1e9,
    closed: false,
    openSince: -1e9,
    count: 0,
    blinkHits: 0,
    lastBlinkAt: -1e9,
    jawArmed: true,
    heartCombo: 0,
    lastHeartAt: -1e9,
    handCount: 0,
    heartOn: false,
    heartReady: false,
    heartSince: -1e9,
    heartLostAt: 0,
    lastHeartPullAt: -1e9,
    heartCenter: null,
    teamSize: 1,
  };
}

let players = [newPlayer(), newPlayer()];

const game = {
  state: "idle", // idle | countdown | playing | over
  rope: 0,
  displayRope: 0,
  clock: 0,
  countdownMs: 0,
  manualPage: 1,
  testSince: 0,
  phaseIndex: -1,
  phaseEndClock: 0,
  winner: null,
  lastPullBy: -1,
  shakeUntil: 0,
  lastCountdown: "",
  blinkSchedule: [],
  nextBlink: 0,
  blinkActive: false,
  blinkEnd: 0,
  eventType: null,
  lastEventType: null,
  ropeRange: 23,
  teamEls: { left: [], right: [] },
};

/* ---------------- audio ---------------- */

let audioCtx = null;
let soundOn = true;

function audio() {
  if (!soundOn) return null;
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      audioCtx = new AC();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === "suspended") audioCtx.resume();
  return audioCtx;
}

function tone({ freq = 440, dur = 0.08, type = "sine", vol = 0.05, to = null, delay = 0 }) {
  const ac = audio();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.03);
}

function sfxBlinkHit() {
  tone({ freq: 520, dur: 0.06, type: "triangle", vol: 0.03 });
  tone({ freq: 780, dur: 0.05, type: "sine", vol: 0.02, delay: 0.03 });
}

function sfxShoutHit() {
  tone({ freq: 130, to: 240, dur: 0.13, type: "sawtooth", vol: 0.045 });
  tone({ freq: 320, dur: 0.08, type: "triangle", vol: 0.03, delay: 0.02 });
}

function sfxHeart() {
  tone({ freq: 180, to: 280, dur: 0.09, type: "triangle", vol: 0.05 });
  tone({ freq: 660, dur: 0.05, type: "sine", vol: 0.022, delay: 0.03 });
}

function sfxBlinkEventStart() {
  tone({ freq: 600, to: 900, dur: 0.18, type: "triangle", vol: 0.045 });
  tone({ freq: 1000, dur: 0.1, type: "sine", vol: 0.025, delay: 0.1 });
}

function sfxPhase() {
  tone({ freq: 330, to: 660, dur: 0.22, type: "triangle", vol: 0.04 });
}

function sfxWin() {
  tone({ freq: 523, dur: 0.16, type: "triangle", vol: 0.05 });
  tone({ freq: 659, dur: 0.16, type: "triangle", vol: 0.05, delay: 0.14 });
  tone({ freq: 784, dur: 0.3, type: "triangle", vol: 0.05, delay: 0.28 });
}

/* ---------------- helpers ---------------- */

function setStatus(text, toneName = "") {
  if (els.status.textContent.trim() === text && els.status.dataset.tone === toneName) return;
  els.status.textContent = text;
  els.status.dataset.tone = toneName;
  els.status.classList.toggle("ok", toneName === "ok");
  els.status.classList.toggle("error", toneName === "error");
}

const textCache = new WeakMap();
function setText(el, value) {
  if (textCache.get(el) === value) return;
  textCache.set(el, value);
  el.textContent = value;
}

function setWidth(el, pct) {
  const value = `${Math.round(pct * 10) / 10}%`;
  if (el._w === value) return;
  el._w = value;
  el.style.width = value;
}

function retrigger(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

function fmtTime(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function teamSizeOf(count) {
  return 1 + Math.min(3, Math.floor(count / 30));
}

function planBlinkEvents() {
  const times = [];
  let t = 12000 + Math.random() * 14000; // 12~26초 사이 첫 찬스
  while (t < 160000 && times.length < 4) {
    times.push(Math.round(t));
    t += 30000 + Math.random() * 22000; // 30~52초 간격
  }
  return times;
}

/* ---------------- match flow ---------------- */

function startMatch() {
  players = [newPlayer(), newPlayer()];
  game.state = "manual";
  game.rope = 0;
  game.displayRope = 0;
  game.clock = 0;
  game.countdownMs = 0;
  game.manualPage = 1;
  game.testSince = 0;
  game.phaseIndex = -1;
  game.phaseEndClock = 0;
  game.winner = null;
  game.lastPullBy = -1;
  game.shakeUntil = 0;
  game.lastCountdown = "";
  game.blinkSchedule = planBlinkEvents();
  game.nextBlink = 0;
  game.blinkActive = false;
  game.blinkEnd = 0;
  game.eventType = null;
  game.lastEventType = null;

  els.result.classList.remove("show");
  els.resultTitle.style.color = "";
  els.blinkEvent.classList.add("hidden");
  els.joinToast.classList.add("hidden");
  if (joinToastTimer) clearTimeout(joinToastTimer);
  for (const el of [...game.teamEls.left, ...game.teamEls.right]) {
    el.classList.remove("show");
  }
  els.countdown.textContent = "";
  textCache.delete(els.countdown);
  els.countdown.classList.remove("tick");

  document.body.classList.remove("heart-test");
  els.manualPage1.classList.remove("hidden");
  els.manualPage2.classList.add("hidden");
  setText(els.testP1, "서편 · 하트 필요");
  setText(els.testP2, "동편 · 하트 필요");
  els.testP1.classList.remove("ok");
  els.testP2.classList.remove("ok");
  setWidth(els.testBar, 0);
  els.testSkip.classList.add("hidden");
  els.manual.classList.remove("hidden");
  setStatus("설명서를 확인한 뒤 SPACE로 다음 페이지로 이동하세요.", "ok");
  syncButtons();
}

function beginPlay() {
  if (game.state !== "manual" && game.state !== "countdown") return;

  game.state = "playing";
  game.clock = 0;
  game.countdownMs = 0;
  game.manualPage = 0;
  game.testSince = 0;
  document.body.classList.remove("heart-test");
  els.manual.classList.add("hidden");
  els.countdown.textContent = "";
  textCache.delete(els.countdown);
  els.countdown.classList.remove("tick");
  game.lastCountdown = "";

  beginPhase(0);
  syncButtons();
}

function advanceManual() {
  if (game.state !== "manual" || game.manualPage !== 1) return;

  game.manualPage = 2;
  game.testSince = 0;
  els.manualPage1.classList.add("hidden");
  els.manualPage2.classList.remove("hidden");
  document.body.classList.add("heart-test");
  setText(els.testP1, "서편 · 하트 필요");
  setText(els.testP2, "동편 · 하트 필요");
  els.testP1.classList.remove("ok");
  els.testP2.classList.remove("ok");
  setWidth(els.testBar, 0);
  els.testSkip.classList.toggle("hidden", cameraReady && handTrackerReady);
  setStatus("두 사람 모두 손하트를 만들어 주세요. 둘 다 인식되면 시작!", "ok");
}

function beginPhase(index) {
  game.phaseIndex = index;
  game.phaseEndClock = game.clock + PHASES[index].duration;
  const phase = PHASES[index];

  setText(els.bannerTitle, phase.name);
  setText(els.bannerSub, phase.tip);
  retrigger(els.banner, "show");
  setStatus(phase.tip);
  sfxPhase();
}

function endGame(reason) {
  if (game.state === "over") return;
  game.state = "over";
  game.winner = game.rope > 0.002 ? 1 : game.rope < -0.002 ? 0 : -1;
  game.blinkActive = false;
  els.blinkEvent.classList.add("hidden");
  els.joinToast.classList.add("hidden");
  els.manual.classList.add("hidden");
  document.body.classList.remove("heart-test");

  const winner = game.winner;
  const winnerName = winner === 0 ? "서편" : "동편";
  setText(els.resultKicker, reason === "ko" ? "KO!" : "시간 종료");
  setText(
    els.resultTitle,
    winner === -1 ? "무승부" : `${winnerName} 승리!`
  );
  els.resultTitle.style.color =
    winner === 0 ? "var(--blue)" : winner === 1 ? "var(--red)" : "";
  setText(
    els.resultSub,
    `서편 ${players[0].count}점(${teamSizeOf(players[0].count)}명) · 동편 ${players[1].count}점(${teamSizeOf(players[1].count)}명)`
  );
  els.result.classList.add("show");

  setStatus(
    winner === -1
      ? "무승부! 다시 붙어 볼까요?"
      : `${winnerName} 승리! 다시 하기로 리매치.`,
    "ok"
  );
  sfxWin();
  syncButtons();
}

function syncButtons() {
  const busy =
    game.state === "manual" ||
    game.state === "countdown" ||
    game.state === "playing";
  els.keyBtn.hidden = busy;
  els.startBtn.disabled = busy || starting;
  els.keyBtn.disabled = busy || starting;

  if (busy) {
    els.startBtn.textContent = "진행 중";
  } else if (cameraReady) {
    els.startBtn.textContent = game.state === "over" ? "다시 하기" : "게임 시작";
  } else {
    els.startBtn.textContent = starting ? "준비 중..." : "카메라 시작";
  }
}

/* ---------------- game update ---------------- */

function blinkBusy() {
  return game.blinkActive;
}

function applyPull(index, amount, now) {
  if (game.state !== "playing") return;
  const dir = index === 0 ? -1 : 1;
  game.rope = Math.max(-1, Math.min(1, game.rope + dir * amount));
  game.lastPullBy = index;
  if (Math.abs(game.rope) >= 0.999) endGame("ko");
}

function registerBlink(index, now) {
  if (game.state !== "playing" || !game.blinkActive) return;
  if (game.eventType !== "blink") return;
  const p = players[index];
  if (now - p.lastBlinkAt < CFG.blinkCooldown) return;

  p.lastBlinkAt = now;
  p.blinkHits += 1;
  p.count += 1;
  applyPull(index, CFG.blinkPull, now);
  pulseCount(index);
  animatePull(index);
  sfxBlinkHit();
  updateBlinkChips();
}

function registerShout(index, now) {
  if (game.state !== "playing" || !game.blinkActive) return;
  if (game.eventType !== "shout") return;
  const p = players[index];
  if (now - p.lastBlinkAt < CFG.shoutCooldown) return;

  p.lastBlinkAt = now;
  p.blinkHits += 1;
  p.count += 1;
  applyPull(index, CFG.shoutPull, now);
  pulseCount(index);
  animatePull(index);
  sfxShoutHit();
  updateBlinkChips();
}

function registerHeartPull(index, now) {
  if (game.state !== "playing") return;
  if (blinkBusy()) return;
  if (!PHASES[game.phaseIndex]) return;

  const p = players[index];
  if (now - p.lastHeartPullAt < CFG.heartCooldown) return;
  p.lastHeartPullAt = now;

  const combo =
    now - p.lastHeartAt <= CFG.heartComboWindow ? p.heartCombo + 1 : 1;
  p.heartCombo = combo;
  p.lastHeartAt = now;
  const points = 1 + Math.min(2, Math.floor((combo - 1) / 2));

  p.count += points;
  applyPull(index, CFG.heartPull, now);
  pulseCount(index, points);
  animatePull(index);
  sfxHeart();
}

function pulseCount(index, points = 1) {
  retrigger(PLAYER_UI[index].count, "pop");
  spawnFloatScore(index, points);
}

function spawnFloatScore(index, points = 1) {
  const pop = document.createElement("span");
  pop.className = `float-score ${index === 0 ? "left" : "right"}`;
  pop.textContent = `+${points}`;
  els.arena.appendChild(pop);
  setTimeout(() => pop.remove(), 950);
}

let joinToastTimer = null;
function showJoinToast(index, teamSize) {
  if (!els.joinToast) return;
  setText(
    els.joinToastText,
    `${index === 0 ? "서편" : "동편"} Lv.${teamSize} · 새 동료 합류!`
  );
  els.joinToast.classList.remove("hidden");
  retrigger(els.joinToast, "show");
  if (joinToastTimer) clearTimeout(joinToastTimer);
  joinToastTimer = setTimeout(() => {
    els.joinToast.classList.add("hidden");
  }, 1800);
}

function animatePull(index) {
  const lead = index === 0 ? els.pullerLeft : els.pullerRight;
  if (lead) retrigger(lead, "pull");

  const extras = game.teamEls[index === 0 ? "left" : "right"] || [];
  for (const el of extras) {
    if (el.classList.contains("show")) retrigger(el, "pull");
  }
}

function handleBlink(index, score, now) {
  const p = players[index];
  if (!p.closed) {
    if (score > CFG.blinkOn) {
      p.closed = true;
      if (game.state === "playing" && now - p.openSince >= CFG.openMin) {
        registerBlink(index, now);
      }
    }
    return;
  }
  if (score < CFG.blinkOff) {
    p.closed = false;
    p.openSince = now;
  }
}

function handleJaw(index, jaw, now) {
  const p = players[index];
  if (!p.jawArmed) {
    if (jaw < CFG.jawOff) p.jawArmed = true;
    return;
  }
  if (jaw > CFG.jawOn) {
    p.jawArmed = false;
    registerShout(index, now);
  }
}

function updateHeartTest(now) {
  if (!cameraReady || !handTrackerReady) {
    setText(
      els.testP1,
      cameraReady ? "서편 · 손 인식 준비 중" : "서편 · 카메라 꺼짐"
    );
    setText(
      els.testP2,
      cameraReady ? "동편 · 손 인식 준비 중" : "동편 · 카메라 꺼짐"
    );
    els.testP1.classList.remove("ok");
    els.testP2.classList.remove("ok");
    els.testSkip.classList.remove("hidden");
    setWidth(els.testBar, 0);
    return;
  }

  els.testSkip.classList.add("hidden");

  const on1 = Boolean(players[0].heartOn);
  const on2 = Boolean(players[1].heartOn);
  setText(els.testP1, on1 ? "서편 · 하트 인식!" : "서편 · 하트 필요");
  setText(els.testP2, on2 ? "동편 · 하트 인식!" : "동편 · 하트 필요");
  els.testP1.classList.toggle("ok", on1);
  els.testP2.classList.toggle("ok", on2);

  if (on1 && on2) {
    if (!game.testSince) game.testSince = now;
    const progress = Math.min(1, (now - game.testSince) / 500);
    setWidth(els.testBar, progress * 100);
    if (progress >= 1) beginPlay();
  } else {
    game.testSince = 0;
    setWidth(els.testBar, 0);
  }
}

function updateGame(now, dt) {
  if (game.state === "manual") {
    if (game.manualPage === 2) updateHeartTest(now);
    return;
  }

  if (game.state === "countdown") {
    game.countdownMs -= dt;
    if (game.countdownMs <= 0) {
      game.state = "playing";
      game.clock = 0;
      beginPhase(0);
    }
    return;
  }

  if (game.state !== "playing") return;

  game.clock += dt;

  updateBlinkEvent(now);
  if (game.state !== "playing") return;

  if (game.clock >= game.phaseEndClock) {
    if (game.phaseIndex + 1 < PHASES.length) {
      beginPhase(game.phaseIndex + 1);
    } else {
      endGame("time");
    }
  }
}

/* ---------------- blink event ---------------- */

function updateBlinkChips() {
  const names = ["서편", "동편"];
  for (let i = 0; i < 2; i++) {
    const p = players[i];
    const el = i === 0 ? els.blinkP1 : els.blinkP2;
    setText(
      el,
      p.blinkHits > 0
        ? `${names[i]} · ${p.blinkHits}회`
        : `${names[i]} · 0회`
    );
    el.classList.toggle("done", p.blinkHits > 0);
  }
}

function startBlinkEvent(type, now) {
  game.eventType = type;
  game.blinkActive = true;
  game.blinkEnd = game.clock + CFG.blinkDuration;

  for (const p of players) {
    p.blinkHits = 0;
    p.lastBlinkAt = -1e9;
    p.jawArmed = true;
    p.heartOn = false;
    p.heartReady = false;
    p.heartLostAt = 0;
    p.heartCenter = null;
  }

  if (type === "shout") {
    setText(els.eventKicker, "SHOUT CHANCE · 지금!");
    setText(els.eventEmoji, "😮");
    setText(els.eventTitle, "입을 크게 벌려 함성!");
    setText(els.blinkSub, "함성마다 점수가 올라갑니다!");
    setStatus("함성 찬스! 입을 크게 벌려 보세요!", "ok");
  } else {
    setText(els.eventKicker, "BLINK CHANCE · 지금!");
    setText(els.eventEmoji, "👀");
    setText(els.eventTitle, "지금 눈을 깜빡이세요!");
    setText(els.blinkSub, "많이 깜빡일수록 점수가 올라갑니다!");
    setStatus("깜빡임 찬스! 지금 눈을 깜빡이세요!", "ok");
  }

  updateBlinkChips();
  setWidth(els.blinkBar, 100);
  els.blinkEvent.classList.remove("hidden");
  retrigger(els.arena, "shake");
  sfxBlinkEventStart();
}

function updateBlinkEvent(now) {
  if (game.state !== "playing") return;

  if (
    !game.blinkActive &&
    game.nextBlink < game.blinkSchedule.length &&
    game.clock >= game.blinkSchedule[game.nextBlink]
  ) {
    let type = Math.random() < 0.5 ? "blink" : "shout";
    if (type === game.lastEventType) {
      type = type === "blink" ? "shout" : "blink";
    }
    game.lastEventType = type;
    startBlinkEvent(type, now);
  }

  if (!game.blinkActive) return;

  const remain = Math.max(0, game.blinkEnd - game.clock);
  setWidth(els.blinkBar, (remain / CFG.blinkDuration) * 100);

  if (game.clock >= game.blinkEnd) {
    game.blinkActive = false;
    game.nextBlink += 1;
    els.blinkEvent.classList.add("hidden");
    if (players[0].blinkHits === 0 && players[1].blinkHits === 0) {
      setStatus("찬스가 지나갔어요. 다음 찬스를 노려보세요!");
    }
  }
}

/* ---------------- face tracking ---------------- */

let landmarker = null;
let handLandmarker = null;
let handTrackerReady = false;
let stream = null;
let running = false;
let starting = false;
let cameraReady = false;
let lastVideoTime = -1;
let faceDraw = { faces: [], pairs: [null, null] };
let handDraw = [];

function bounds(landmarks) {
  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;
  for (const point of landmarks) {
    if (point.x < minX) minX = point.x;
    if (point.x > maxX) maxX = point.x;
    if (point.y < minY) minY = point.y;
    if (point.y > maxY) maxY = point.y;
  }
  return { minX, minY, maxX, maxY };
}

function shapeScore(categories, name) {
  const found = categories.find((c) => c.categoryName === name);
  return found ? found.score : 0;
}

function matchFaces(faces) {
  if (faces.length === 0) return [null, null];

  if (faces.length === 1) {
    const face = faces[0];
    const ref0 = players[0].x ?? 0.27;
    const ref1 = players[1].x ?? 0.73;
    return Math.abs(face.cx - ref0) <= Math.abs(face.cx - ref1)
      ? [face, null]
      : [null, face];
  }

  const [a, b] = faces;
  const ref0 = players[0].x ?? 0.27;
  const ref1 = players[1].x ?? 0.73;
  const direct = Math.abs(a.cx - ref0) + Math.abs(b.cx - ref1);
  const swapped = Math.abs(b.cx - ref0) + Math.abs(a.cx - ref1);
  return direct <= swapped ? [a, b] : [b, a];
}

function processFaces(result, now) {
  const landmarks = result.faceLandmarks || [];
  const blendshapes = result.faceBlendshapes || [];

  const faces = landmarks.map((landmarksForFace, i) => {
    const box = bounds(landmarksForFace);
    const categories =
      blendshapes[i] && blendshapes[i].categories ? blendshapes[i].categories : [];
    const eyeLeft = shapeScore(categories, "eyeBlinkLeft");
    const eyeRight = shapeScore(categories, "eyeBlinkRight");
    return {
      box,
      // 영상이 좌우 반전되어 보이므로 화면 기준 x로 변환
      cx: 1 - (box.minX + box.maxX) / 2,
      blink: (eyeLeft + eyeRight) / 2,
      jaw: shapeScore(categories, "jawOpen"),
    };
  });

  for (const p of players) {
    if (now - p.lastSeen > 1200) p.x = null;
  }

  const pairs = matchFaces(faces);

  players.forEach((p, i) => {
    const face = pairs[i];
    if (face) {
      p.x = face.cx;
      p.visible = true;
      p.lastSeen = now;
      handleBlink(i, face.blink, now);
      handleJaw(i, face.jaw, now);
    } else {
      p.visible = false;
      p.closed = false;
    }
  });

  faceDraw = { faces, pairs };
}

/* ---------------- hands & heart ---------------- */

function processHands(result, now) {
  const raw = (result && result.landmarks) || [];
  const hands = [];

  for (const landmarks of raw) {
    const wrist = landmarks[0];
    const middleMcp = landmarks[9];
    const scale =
      Math.hypot(wrist.x - middleMcp.x, wrist.y - middleMcp.y) || 1e-6;
    const pinch = Math.hypot(
      landmarks[4].x - landmarks[8].x,
      landmarks[4].y - landmarks[8].y
    );
    const rawX = (wrist.x + middleMcp.x) / 2;
    const rawY = (wrist.y + middleMcp.y) / 2;

    hands.push({
      landmarks,
      pinched: pinch / scale < CFG.heartPinch,
      rawX,
      rawY,
      // 영상이 좌우 반전되어 보이므로 화면 기준 x로 변환
      cx: 1 - rawX,
      cy: rawY,
    });
  }

  const x0 = players[0].x ?? 0.27;
  const x1 = players[1].x ?? 0.73;
  const mid = (x0 + x1) / 2;
  const groups = [[], []];

  for (const hand of hands) {
    groups[hand.cx < mid ? 0 : 1].push(hand);
  }

  handDraw = [];
  for (let i = 0; i < 2; i++) {
    const group = groups[i];
    const pair = pickHeartPair(group);
    players[i].handCount = group.length;
    updateHeart(i, pair, group.length, now);
    for (const hand of group) handDraw.push({ ...hand, slot: i });
  }
}

function pickHeartPair(hands) {
  let best = null;

  for (let a = 0; a < hands.length; a++) {
    for (let b = a + 1; b < hands.length; b++) {
      const A = hands[a];
      const B = hands[b];
      const d = Math.hypot(A.cx - B.cx, A.cy - B.cy);
      const dy = Math.abs(A.cy - B.cy);
      const formed =
        A.pinched &&
        B.pinched &&
        d < CFG.heartDistance &&
        dy < CFG.heartVertical;
      // 만들어진 하트를 우선하고, 없으면 가장 가까운 손 조합을 돌려준다.
      const score = (formed ? 0 : 10) + d;

      if (!best || score < best.score) {
        best = {
          a: A,
          b: B,
          formed,
          score,
          mx: (A.rawX + B.rawX) / 2,
          my: (A.rawY + B.rawY) / 2,
        };
      }
    }
  }

  return best;
}

function updateHeart(index, pair, handCount, now) {
  const p = players[index];
  p.handCount = handCount;

  const phase = PHASES[game.phaseIndex];
  const testing = game.state === "manual" && game.manualPage === 2;
  // 경기 중이거나 손하트 테스트 화면일 때 하트 판정을 활성화한다.
  const activeTime =
    (game.state === "playing" && phase && !blinkBusy()) || testing;
  const formed = Boolean(pair && pair.formed);

  p.heartCenter =
    activeTime && formed ? { x: pair.mx, y: pair.my } : null;

  if (!activeTime) {
    p.heartOn = false;
    p.heartReady = false;
    p.heartLostAt = 0;
    return;
  }

  // 손이 화면에서 사라진 것은 '깨기'로 치지 않는다.
  if (handCount === 0) {
    p.heartOn = false;
    p.heartReady = false;
    p.heartLostAt = 0;
    return;
  }

  if (formed) {
    p.heartLostAt = 0;
    if (!p.heartOn) {
      p.heartOn = true;
      p.heartSince = now;
      p.heartReady = false;
    }
    if (now - p.heartSince >= CFG.heartHoldMin) p.heartReady = true;
    return;
  }

  if (!p.heartOn) return;

  if (!p.heartLostAt) p.heartLostAt = now;
  if (now - p.heartLostAt >= CFG.heartBreakDelay) {
    const heldEnough = now - p.heartSince >= CFG.heartHoldMin;
    if (p.heartReady || heldEnough) registerHeartPull(index, now);
    p.heartOn = false;
    p.heartReady = false;
    p.heartLostAt = 0;
  }
}

function syncCanvas() {
  const w = els.video.videoWidth;
  const h = els.video.videoHeight;
  if (!w || !h) return;
  if (els.overlay.width !== w) els.overlay.width = w;
  if (els.overlay.height !== h) els.overlay.height = h;
}

function drawOverlay() {
  syncCanvas();
  const W = els.overlay.width;
  const H = els.overlay.height;
  ctx.clearRect(0, 0, W, H);
  if (!W || !H) return;

  for (const face of faceDraw.faces) {
    const slot = faceDraw.pairs.indexOf(face);
    const color = slot === 0 ? "#4ea8ff" : slot === 1 ? "#ff6b5e" : "#93a0bd";
    const x = face.box.minX * W;
    const y = face.box.minY * H;
    const w = Math.max(1, (face.box.maxX - face.box.minX) * W);
    const h = Math.max(1, (face.box.maxY - face.box.minY) * H);

    ctx.lineWidth = 3;
    ctx.strokeStyle = color;
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(x, y, w, h, 12);
    } else {
      ctx.rect(x, y, w, h);
    }
    ctx.stroke();
  }

  for (const hand of handDraw) {
    const color = hand.slot === 0 ? "#4ea8ff" : "#ff6b5e";
    ctx.fillStyle = color;
    for (const point of hand.landmarks) {
      ctx.beginPath();
      ctx.arc(point.x * W, point.y * H, Math.max(1.4, W / 500), 0, Math.PI * 2);
      ctx.fill();
    }

    const px = ((hand.landmarks[4].x + hand.landmarks[8].x) / 2) * W;
    const py = ((hand.landmarks[4].y + hand.landmarks[8].y) / 2) * H;
    ctx.beginPath();
    ctx.arc(px, py, hand.pinched ? 5 : 2.5, 0, Math.PI * 2);
    ctx.fillStyle = hand.pinched ? "#ffd166" : "rgba(255,255,255,0.4)";
    ctx.fill();
  }

  players.forEach((p, i) => {
    if (!p.heartCenter) return;
    drawHeart(
      p.heartCenter.x * W,
      p.heartCenter.y * H,
      W * 0.028,
      i === 0 ? "#8cc6ff" : "#ff9a8f"
    );
  });
}

function drawHeart(x, y, size, color) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x, y + size * 0.35);
  ctx.bezierCurveTo(
    x - size,
    y - size * 0.45,
    x - size * 0.45,
    y - size,
    x,
    y - size * 0.45
  );
  ctx.bezierCurveTo(
    x + size * 0.45,
    y - size,
    x + size,
    y - size * 0.45,
    x,
    y + size * 0.35
  );
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 16;
  ctx.fill();
  ctx.restore();
}

/* ---------------- camera ---------------- */

let visionPromise = null;

function getVision() {
  if (!visionPromise) {
    visionPromise = (async () => {
      const mod = await import(`${CDN_BASE}/vision_bundle.mjs`);
      const fileset = await mod.FilesetResolver.forVisionTasks(`${CDN_BASE}/wasm`);
      return { mod, fileset };
    })().catch((err) => {
      visionPromise = null;
      throw err;
    });
  }
  return visionPromise;
}

async function createLandmarker() {
  const { mod, fileset } = await getVision();

  const options = (delegate) => ({
    baseOptions: {
      modelAssetPath: FACE_MODEL_URL,
      delegate,
    },
    runningMode: "VIDEO",
    numFaces: 2,
    outputFaceBlendshapes: true,
  });

  try {
    return await mod.FaceLandmarker.createFromOptions(fileset, options("GPU"));
  } catch (err) {
    console.warn("얼굴 GPU 초기화 실패, CPU로 재시도합니다.", err);
    return await mod.FaceLandmarker.createFromOptions(fileset, options("CPU"));
  }
}

async function createHandLandmarker() {
  const { mod, fileset } = await getVision();

  const options = (delegate) => ({
    baseOptions: {
      modelAssetPath: HAND_MODEL_URL,
      delegate,
    },
    runningMode: "VIDEO",
    numHands: 4,
    minHandDetectionConfidence: 0.5,
    minHandPresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });

  try {
    return await mod.HandLandmarker.createFromOptions(fileset, options("GPU"));
  } catch (err) {
    console.warn("손 GPU 초기화 실패, CPU로 재시도합니다.", err);
    return await mod.HandLandmarker.createFromOptions(fileset, options("CPU"));
  }
}

function requestCamera() {
  const request = navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      width: { ideal: 960 },
      height: { ideal: 720 },
      facingMode: "user",
    },
  });

  const timeout = new Promise((_, reject) => {
    setTimeout(() => {
      reject(
        new Error(
          "카메라 응답이 없어요. 브라우저 주소창의 카메라 권한을 확인하거나 Chrome/Safari에서 다시 열어 주세요."
        )
      );
    }, 15000);
  });

  return Promise.race([request, timeout]).catch((err) => {
    request
      .then((lateStream) => {
        if (!cameraReady) lateStream.getTracks().forEach((track) => track.stop());
      })
      .catch(() => {});
    throw err;
  });
}

function stopStream() {
  if (stream) {
    stream.getTracks().forEach((track) => track.stop());
    stream = null;
  }
  els.video.srcObject = null;
}

async function startCamera() {
  if (starting) return;
  starting = true;
  syncButtons();
  setStatus("카메라 권한을 요청하고 있어요...");

  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error(
        "이 브라우저에서는 카메라를 사용할 수 없어요. Chrome/Safari 최신 버전을 사용해 주세요."
      );
    }

    if (stream) stopStream();
    stream = await requestCamera();
    els.video.srcObject = stream;
    await els.video.play();
    els.placeholder.classList.add("hidden");

    if (!landmarker) {
      setStatus("얼굴 인식 모델을 불러오는 중이에요... (처음 한 번만)");
      landmarker = await createLandmarker();
    }

    if (!handLandmarker) {
      setStatus("손 인식 모델을 불러오는 중이에요...");
      try {
        handLandmarker = await createHandLandmarker();
        handTrackerReady = true;
      } catch (err) {
        console.error("손 인식 모델을 불러오지 못했습니다.", err);
        handTrackerReady = false;
      }
    }

    running = true;
    cameraReady = true;
    lastVideoTime = -1;
    if (handTrackerReady) {
      setStatus("준비 완료! '게임 시작'을 누르세요.", "ok");
    } else {
      setStatus(
        "손 인식 모델을 불러오지 못했어요. 키보드 A/L로 테스트할 수 있습니다.",
        "error"
      );
    }
  } catch (err) {
    console.error(err);
    const name = err && err.name;
    let message = "카메라를 시작하지 못했어요. 다시 시도해 주세요.";
    if (name === "NotAllowedError" || name === "SecurityError") {
      message =
        "카메라 권한이 거부되었어요. 주소창의 카메라 권한을 허용한 뒤 다시 시도해 주세요.";
    } else if (name === "NotFoundError" || name === "OverconstrainedError") {
      message = "사용할 수 있는 카메라를 찾지 못했어요.";
    } else if (err && err.message) {
      message = err.message;
    }
    setStatus(message, "error");
    cameraReady = false;
    running = false;
    stopStream();
  } finally {
    starting = false;
    syncButtons();
  }
}

/* ---------------- render ---------------- */

function renderPlayer(index, now) {
  const p = players[index];
  const ui = PLAYER_UI[index];
  const online = p.visible && now - p.lastSeen < 500;

  setText(ui.count, String(p.count));
  const teamSize = teamSizeOf(p.count);
  setText(ui.team, String(teamSize));
  setText(ui.level, String(teamSize));

  if (p.heartCombo > 1 && now - p.lastHeartAt > 1400) {
    p.heartCombo = 0;
  }
  setText(ui.combo, `COMBO ×${p.heartCombo}`);
  ui.combo.classList.toggle("show", p.heartCombo >= 2);

  const mod = p.count % 30;
  const maxed = teamSize >= 4;
  setWidth(ui.progress, maxed ? 100 : (mod / 30) * 100);
  setText(
    ui.next,
    maxed ? "최대 인원 · Lv.MAX" : `다음 동료까지 ${30 - mod}점`
  );
  if (ui.roster) {
    Array.from(ui.roster.children).forEach((slot, i) => {
      slot.classList.toggle("filled", i < teamSize);
    });
  }

  if (p.teamSize !== teamSize) {
    p.teamSize = teamSize;
    if (teamSize > 1 && game.state === "playing") {
      showJoinToast(index, teamSize);
    }
  }

  const extras = game.teamEls[index === 0 ? "left" : "right"] || [];
  extras.forEach((el, i) => el.classList.toggle("show", i < teamSize - 1));
  ui.dot.classList.toggle("on", online);

  setText(ui.rateLabel, "하트");
  let heartLabel = "대기";
  if (game.state === "playing") {
    if (game.blinkActive) {
      heartLabel = game.eventType === "shout" ? "함성!" : "깜빡임!";
    } else if (!running || !handTrackerReady) heartLabel = "키보드";
    else if (p.handCount === 0) heartLabel = "손 보이기";
    else if (p.heartOn) heartLabel = p.heartReady ? "깨기!" : "유지";
    else if (p.handCount >= 2) heartLabel = "만들기";
    else heartLabel = "손 보이기";
  }
  setText(ui.rate, heartLabel);

  if (!running) {
    setText(ui.face, "카메라 대기");
  } else if (!online) {
    setText(ui.face, "얼굴을 찾는 중");
  } else if (!handTrackerReady) {
    setText(ui.face, "얼굴 인식 중");
  } else if (p.handCount >= 2) {
    setText(ui.face, "얼굴·손 인식 중");
  } else {
    setText(ui.face, "손을 보여주세요");
  }
}

function render(now, dt) {
  // 줄 위치 (부드럽게 따라가기)
  const follow = 1 - Math.exp(-dt / 55);
  game.displayRope += (game.rope - game.displayRope) * follow;

  const range = game.ropeRange || 23;
  const knotPct = 50 + game.displayRope * range;
  setText(els.timer, fmtTime(TOTAL_MS - game.clock));
  els.arena.style.setProperty("--rope", game.displayRope.toFixed(3));

  if (els.rope._left !== knotPct.toFixed(2)) {
    els.rope._left = knotPct.toFixed(2);
    els.rope.style.left = `${knotPct}%`;
  }
  setWidth(els.tugL, knotPct);
  setWidth(els.tugR, 100 - knotPct);
  els.arena.classList.toggle("danger", Math.abs(game.displayRope) > 0.78);

  if (game.state === "idle") setText(els.phaseLabel, "대기 중");
  else if (game.state === "manual") setText(els.phaseLabel, game.manualPage === 2 ? "하트 테스트" : "설명서");
  else if (game.state === "countdown") setText(els.phaseLabel, "곧 시작");
  else if (game.state === "over") setText(els.phaseLabel, "경기 종료");
  else if (game.phaseIndex >= 0) setText(els.phaseLabel, PHASES[game.phaseIndex].name);

  renderPlayer(0, now);
  renderPlayer(1, now);

  // 페이즈 타임라인
  Array.from(els.timeline.children).forEach((seg, i) => {
    let progress = 0;
    if (game.state === "over" || game.state === "playing") {
      if (i < game.phaseIndex) progress = 1;
      else if (i === game.phaseIndex) {
        progress = Math.min(
          1,
          Math.max(0, (game.clock - PHASE_STARTS[i]) / PHASES[i].duration)
        );
      }
    }
    setWidth(seg.firstElementChild, progress * 100);
    seg.classList.toggle("active", game.state === "playing" && i === game.phaseIndex);
    seg.classList.toggle("done", progress >= 1);
  });

  if (game.state === "countdown") {
    const label = String(Math.max(1, Math.ceil(game.countdownMs / 1000)));
    if (label !== game.lastCountdown) {
      game.lastCountdown = label;
      els.countdown.textContent = label;
      textCache.set(els.countdown, label);
      retrigger(els.countdown, "tick");
      tone({ freq: label === "1" ? 700 : 480, dur: 0.07, type: "square", vol: 0.03 });
    }
  } else if (game.lastCountdown) {
    game.lastCountdown = "";
    els.countdown.textContent = "";
    textCache.set(els.countdown, "");
    els.countdown.classList.remove("tick");
  }

  updateCameraStatus(now);
}

let lastStatusAt = 0;
let lastStatusText = "";

function updateCameraStatus(now) {
  if (blinkBusy()) return;
  if (!running || game.state !== "playing") return;
  if (now - lastStatusAt < 450) return;
  lastStatusAt = now;

  const missing = [];
  players.forEach((p, i) => {
    if (now - p.lastSeen > 600) missing.push(i);
  });

  let text;
  let toneName = "";
  if (missing.length === 2) {
    text = "두 명의 얼굴이 보이지 않아요. 카메라 앞에 나란히 서 주세요.";
    toneName = "error";
  } else if (missing.length === 1) {
    text = `${missing[0] === 0 ? "서편" : "동편"} 얼굴이 보이지 않아요!`;
    toneName = "error";
  } else {
    text = "좋아요! 손으로 하트를 만들고 빠르게 깨서 줄을 당기세요.";
    toneName = "ok";
  }

  if (text !== lastStatusText) {
    lastStatusText = text;
    setStatus(text, toneName);
  }
}

function buildTeams() {
  for (const side of [0, 1]) {
    const lead = side === 0 ? els.pullerLeft : els.pullerRight;
    if (!lead) continue;
    const list = [];
    for (let slot = 1; slot <= 3; slot += 1) {
      const clone = lead.cloneNode(true);
      clone.removeAttribute("id");
      clone.className = `puller puller-extra ${
        side === 0 ? "extra-left" : "extra-right"
      } slot-${slot}`;
      clone.querySelectorAll("[id]").forEach((node) => node.removeAttribute("id"));
      els.tug.appendChild(clone);
      list.push(clone);
    }
    game.teamEls[side === 0 ? "left" : "right"] = list;
  }
}

function alignScene() {
  if (!els.tug || !els.pullerLeft || !els.pullerRight || !els.ropeLine) return;
  const w = els.tug.clientWidth;
  const h = els.tug.clientHeight;
  if (!w || !h) return;

  const lp = els.pullerLeft;
  const rp = els.pullerRight;
  const lw = lp.offsetWidth;
  const lh = lp.offsetHeight;
  const rw = rp.offsetWidth;

  const leftHandX = lp.offsetLeft + lw * (179 / 200);
  const rightHandX = rp.offsetLeft + rw * (21 / 200);
  const handY = lp.offsetTop + lh * (138 / 240);

  const leftPct = Math.max(8, Math.min(46, (leftHandX / w) * 100));
  const rightPct = Math.max(54, Math.min(92, (rightHandX / w) * 100));

  els.ropeLine.style.top = `${handY}px`;
  els.tug.style.setProperty("--rope-left", `${leftPct}%`);
  els.tug.style.setProperty("--rope-right", `${rightPct}%`);
  game.ropeRange = Math.max(8, Math.min(50 - leftPct, rightPct - 50));
}

/* ---------------- loop ---------------- */

let lastFrame = performance.now();

function loop(now) {
  const dt = Math.max(1, Math.min(now - lastFrame, 100));
  lastFrame = now;

  if (
    running &&
    landmarker &&
    els.video.readyState >= 2 &&
    els.video.currentTime !== lastVideoTime
  ) {
    lastVideoTime = els.video.currentTime;
    try {
      const faceResult = landmarker.detectForVideo(els.video, now);
      processFaces(faceResult, now);
    } catch (err) {
      console.error("얼굴 감지 오류:", err);
    }

    if (handLandmarker) {
      try {
        const handResult = handLandmarker.detectForVideo(els.video, now);
        processHands(handResult, now);
      } catch (err) {
        console.error("손 감지 오류:", err);
      }
    } else {
      processHands(null, now);
    }

    drawOverlay();
  }

  updateGame(now, dt);
  render(now, dt);
  requestAnimationFrame(loop);
}

/* ---------------- events ---------------- */

els.startBtn.addEventListener("click", async () => {
  if (
    game.state === "manual" ||
    game.state === "countdown" ||
    game.state === "playing" ||
    starting
  ) {
    return;
  }
  audio();
  if (cameraReady) {
    startMatch();
  } else {
    await startCamera();
    if (cameraReady) startMatch();
  }
});

els.keyBtn.addEventListener("click", () => {
  if (
    game.state === "manual" ||
    game.state === "countdown" ||
    game.state === "playing"
  ) {
    return;
  }
  audio();
  setStatus("키보드 모드: A/L로 당기고, 찬스에서는 A/L로 참여하세요.", "ok");
  startMatch();
});

els.manualNext.addEventListener("click", advanceManual);
els.testSkip.addEventListener("click", beginPlay);

els.resultBtn.addEventListener("click", () => {
  startMatch();
});

els.soundBtn.addEventListener("click", () => {
  soundOn = !soundOn;
  els.soundBtn.textContent = soundOn ? "소리 끄기" : "소리 켜기";
});

window.addEventListener("keydown", (event) => {
  if (event.repeat) return;
  const key = event.key.toLowerCase();

  if (key === " " && game.state === "manual") {
    event.preventDefault();
    if (game.manualPage === 1) {
      advanceManual();
    } else if (!cameraReady) {
      beginPlay();
    }
    return;
  }

  if (key === " " && game.state === "countdown") {
    event.preventDefault();
    beginPlay();
    return;
  }

  if (key === " " || key === "enter") {
    if (event.target.closest && event.target.closest("button")) return;
    event.preventDefault();
    if (game.state === "over") startMatch();
    return;
  }

  if (key === "a" || key === "l") {
    event.preventDefault();
    const index = key === "a" ? 0 : 1;
    if (blinkBusy()) {
      // 카메라가 없을 때만 키보드로 찬스 성공 처리
      if (!cameraReady) {
        if (game.eventType === "shout") {
          registerShout(index, performance.now());
        } else {
          registerBlink(index, performance.now());
        }
      }
      return;
    }
    registerHeartPull(index, performance.now());
  }
});

window.addEventListener("pagehide", () => {
  running = false;
  stopStream();
});

/* ---------------- boot ---------------- */

syncButtons();
setText(els.timer, fmtTime(TOTAL_MS));
buildTeams();
requestAnimationFrame(alignScene);
window.addEventListener("resize", alignScene);
if (window.ResizeObserver) {
  new ResizeObserver(() => alignScene()).observe(els.tug);
}
requestAnimationFrame(loop);

// 개발/튜닝용 (콘솔에서 상태 확인)
window.__blinktug = {
  game,
  get players() {
    return players;
  },
  startMatch,
  registerBlink,
  registerHeartPull,
  processHands,
  drawOverlay,
  startBlinkEvent,
  updateBlinkEvent,
  updateBlinkChips,
  blinkBusy,
  registerShout,
  updateGame,
  advanceManual,
  beginPlay,
  setTestCamera(value) {
    cameraReady = Boolean(value);
    handTrackerReady = Boolean(value);
  },
  render,
  beginPhase,
  endGame,
};
