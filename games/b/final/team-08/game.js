"use strict";

(() => {
  // ---------------------------------------------------------------------------
  // DOM / 기본 설정
  // ---------------------------------------------------------------------------
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const stageEl = document.getElementById("stage");
  const hudEl = document.getElementById("hud");
  const overlayEl = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlay-title");
  const overlayDesc = document.getElementById("overlay-desc");
  const overlayBtn = document.getElementById("overlay-btn");
  const toastEl = document.getElementById("toast");

  const W = 960;
  const H = 720;
  const TILE = 40;
  const COLS = 24;
  const ROWS = 18;
  const PI2 = Math.PI * 2;
  const FONT = "'Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif";

  // 2분할 화면: 왼쪽 1P 시점 / 중앙 미니맵 / 오른쪽 2P 시점
  const PANE_W = 392;
  const CENTER_X = 392;
  const CENTER_W = 176;
  const RIGHT_X = 568;
  const ZOOM = 1.42;

  const PLAYER_SPEED = 176;
  const TURN_SPEED = 2.8;
  const TIGER_BASE_SPEED = 158;
  const TIGER_SPEED_STEP = 10;
  const TIGER_MAX_SPEED = 218;
  const CHASE_GRACE = 1.8;

  const HIDE_DURATION = 5;
  const HIDE_COOLDOWN = 2.5;
  const SHOUT_COOLDOWN = 7;
  const TAUNT_DURATION = 6;

  const MAX_HP = 3;
  const INVULN_TIME = 1.6;
  const TIGER_MAX_HP = 3;
  const ATTACK_RANGE = 92;
  const ATTACK_COOLDOWN = 0.55;
  const STUN_DURATION = 3;

  const SONG_RESPAWN_MIN = 12;
  const SONG_RESPAWN_MAX = 16;
  const ROPE_RADIUS = 62;
  const ENDING_DURATION = 9.6;

  // 동화책 수채화 팔레트
  const PAL = {
    paper: "#efe0c0",
    paperLight: "#f7ecd4",
    paperDark: "#dfcba2",
    ink: "#3b2a18",
    inkSoft: "#6c5334",
    red: "#a83a2a",
    brown: "#6b4a2c",
    brownDark: "#4a301b",
    gold: "#c99b4a",
    goldBright: "#e6be5c",
    grass: "#a2a050",
    grassDark: "#7d823d",
    mauve: "#9a7a7e",
    mauveLight: "#b7958d",
  };

  const PAPER_PATTERN = buildPaperPattern();

  function buildPaperPattern() {
    const cv = document.createElement("canvas");
    cv.width = 180;
    cv.height = 180;
    const b = cv.getContext("2d");
    for (let i = 0; i < 520; i++) {
      const x = Math.random() * 180;
      const y = Math.random() * 180;
      const a = Math.random();
      if (a < 0.55) {
        b.strokeStyle = `rgba(96,66,36,${0.025 + Math.random() * 0.05})`;
        b.lineWidth = 0.6 + Math.random() * 0.8;
        b.beginPath();
        b.moveTo(x, y);
        b.lineTo(x + 2 + Math.random() * 7, y + (Math.random() - 0.5) * 1.5);
        b.stroke();
      } else {
        b.fillStyle = `rgba(255,248,228,${0.03 + Math.random() * 0.06})`;
        b.beginPath();
        b.arc(x, y, 0.5 + Math.random() * 1.4, 0, Math.PI * 2);
        b.fill();
      }
    }
    for (let i = 0; i < 14; i++) {
      b.strokeStyle = `rgba(150,105,60,${0.02 + Math.random() * 0.03})`;
      b.lineWidth = 2 + Math.random() * 5;
      b.beginPath();
      const y = Math.random() * 180;
      b.moveTo(-10, y);
      b.bezierCurveTo(50, y + 8, 120, y - 8, 190, y + 4);
      b.stroke();
    }
    return ctx.createPattern(cv, "repeat");
  }

  function drawPaperOverlay(alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = PAPER_PATTERN;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 0.045;
    ctx.fillStyle = "#e8b978";
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  function drawBookFrame(margin) {
    const m = margin || 10;
    ctx.save();
    ctx.fillStyle = PAL.paper;
    ctx.fillRect(0, 0, W, m);
    ctx.fillRect(0, H - m, W, m);
    ctx.fillRect(0, 0, m, H);
    ctx.fillRect(W - m, 0, m, H);

    ctx.strokeStyle = "rgba(105,74,44,0.55)";
    ctx.lineWidth = 1.4;
    ctx.strokeRect(m - 0.5, m - 0.5, W - m * 2 + 1, H - m * 2 + 1);

    ctx.strokeStyle = "rgba(168,58,42,0.35)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(m + 6, m - 3);
    ctx.lineTo(W - m - 6, m - 3);
    ctx.moveTo(m + 6, H - m + 3);
    ctx.lineTo(W - m - 6, H - m + 3);
    ctx.stroke();

    for (const cx of [m - 3, W - m + 3]) {
      for (const cy of [m - 3, H - m + 3]) {
        ctx.strokeStyle = "rgba(120,80,45,0.35)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(cx, cy, 7, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // 맵
  //  # 돌담/벽   . 마당   R 금색 동아줄   P/p 1P/2P 시작   G 호랑이
  //  T 나무  J 장독대  D 돌담  W 우물  Y 짚단  S 헛간
  // ---------------------------------------------------------------------------
  const MAP = [
    "########################",
    "#......R...............#",
    "#......................#",
    "#..T........J......T...#",
    "#......................#",
    "#....####..............#",
    "#....#..#.........W....#",
    "#....#..#.......T......#",
    "#....####.......Y......#",
    "#......................#",
    "#..D.........T.....D...#",
    "#......................#",
    "#......T....S..........#",
    "#...P.....p............#",
    "#..........####........#",
    "#..........#..#........#",
    "#..........#..#....G...#",
    "########################",
  ];

  const HIDE_DEFS = {
    J: { label: "장독대", radius: 58 },
    D: { label: "돌담", radius: 52 },
    T: { label: "나무", radius: 56 },
    W: { label: "우물", radius: 58 },
    Y: { label: "짚단", radius: 54 },
    S: { label: "헛간", radius: 60 },
  };
  const SOLID = new Set(["#", ...Object.keys(HIDE_DEFS)]);

  const walls = [];
  const props = [];
  const spawns = {};
  let rope = { x: 0, y: 0 };

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const ch = MAP[r][c];
      const x = c * TILE + TILE / 2;
      const y = r * TILE + TILE / 2;
      if (ch === "#") {
        walls.push({ c, r });
      } else if (HIDE_DEFS[ch]) {
        props.push({ type: ch, c, r, x, y, label: HIDE_DEFS[ch].label });
      } else if (ch === "R") {
        rope = { x, y };
      } else if (ch === "P") {
        spawns.p1 = { x, y };
      } else if (ch === "p") {
        spawns.p2 = { x, y };
      } else if (ch === "G") {
        spawns.tiger = { x, y };
      }
    }
  }

  // 송편 위치 (체력 회복 / 무기 획득)
  const SONG_SPOTS = [
    { c: 2, r: 2, type: "heal" },
    { c: 11, r: 2, type: "weapon" },
    { c: 21, r: 4, type: "heal" },
    { c: 13, r: 6, type: "heal" },
    { c: 21, r: 8, type: "weapon" },
    { c: 2, r: 11, type: "weapon" },
    { c: 9, r: 10, type: "heal" },
    { c: 17, r: 13, type: "weapon" },
    { c: 15, r: 16, type: "heal" },
    { c: 5, r: 15, type: "weapon" },
  ].map((s, i) => ({
    x: s.c * TILE + TILE / 2,
    y: s.r * TILE + TILE / 2,
    type: s.type,
    active: true,
    respawn: 0,
    phase: i * 0.7,
  }));

  // ---------------------------------------------------------------------------
  // 상태
  // ---------------------------------------------------------------------------
  let state = "story"; // story | playing | ending | clear | caught
  let storyStep = 0;
  let storyTime = 0;
  let storyLineTime = 0;
  let storyBreakT = 0;
  let storyPawBox = null;
  let storySceneZoom = 1;
  let endingT = 0;
  let elapsed = 0;
  let lastTs = 0;
  let shake = 0;

  let players = [];
  let tiger = null;
  let items = [];
  let effects = [];
  let taunt = null;
  let cams = [
    { x: 480, y: 360 },
    { x: 480, y: 360 },
  ];

  let lastRopeCount = -1;
  let ropeLockToastAt = -99;
  let ropeUnlockedAt = -1;
  let lastStatus = "";
  let toastTimer = null;
  let mouse = { x: -999, y: -999 };
  const pressed = new Set();

  // ---------------------------------------------------------------------------
  // 유틸
  // ---------------------------------------------------------------------------
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  function dist(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function formatTime(sec) {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function josa(name, kind) {
    const last = name.charCodeAt(name.length - 1);
    const hasBatchim = last >= 0xac00 && last <= 0xd7a3 ? (last - 0xac00) % 28 !== 0 : false;
    if (kind === "obj") return hasBatchim ? "을" : "를";
    if (kind === "subj") return hasBatchim ? "이" : "가";
    return hasBatchim ? "은" : "는";
  }

  function roundRectPath(c, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + rr, y);
    c.arcTo(x + w, y, x + w, y + h, rr);
    c.arcTo(x + w, y + h, x, y + h, rr);
    c.arcTo(x, y + h, x, y, rr);
    c.arcTo(x, y, x + w, y, rr);
    c.closePath();
  }

  function fillRoundRect(c, x, y, w, h, r, color) {
    fillRoundRectOn(c, x, y, w, h, r, color);
  }

  function fillRoundRectOn(c, x, y, w, h, r, color) {
    roundRectPath(c, x, y, w, h, r);
    c.fillStyle = color;
    c.fill();
  }

  function ellipse(c, x, y, rx, ry) {
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, PI2);
    c.fill();
  }

  function circle(c, x, y, r) {
    c.beginPath();
    c.arc(x, y, r, 0, PI2);
    c.fill();
  }

  function heartPath(c, x, y, s) {
    c.beginPath();
    c.moveTo(x, y + s * 0.32);
    c.bezierCurveTo(x, y + s * 0.05, x - s * 0.5, y + s * 0.02, x - s * 0.5, y + s * 0.33);
    c.bezierCurveTo(x - s * 0.5, y + s * 0.63, x - s * 0.12, y + s * 0.84, x, y + s);
    c.bezierCurveTo(x + s * 0.12, y + s * 0.84, x + s * 0.5, y + s * 0.63, x + s * 0.5, y + s * 0.33);
    c.bezierCurveTo(x + s * 0.5, y + s * 0.02, x, y + s * 0.05, x, y + s * 0.32);
    c.closePath();
  }

  function pointInRect(pt, rect) {
    return pt.x >= rect.x && pt.x <= rect.x + rect.w && pt.y >= rect.y && pt.y <= rect.y + rect.h;
  }

  function drawWrappedText(text, x, y, maxW, lineH, color) {
    const words = text.split(" ");
    let line = "";
    let ly = y;
    ctx.fillStyle = color;
    for (const word of words) {
      const test = line ? line + " " + word : word;
      if (ctx.measureText(test).width > maxW && line) {
        ctx.fillText(line, x, ly);
        line = word;
        ly += lineH;
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, x, ly);
    return ly;
  }

  function isSolidTile(c, r) {
    if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return true;
    return SOLID.has(MAP[r][c]);
  }

  function collides(x, y, radius) {
    const c0 = Math.floor((x - radius) / TILE);
    const c1 = Math.floor((x + radius) / TILE);
    const r0 = Math.floor((y - radius) / TILE);
    const r1 = Math.floor((y + radius) / TILE);
    for (let rr = r0; rr <= r1; rr++) {
      for (let cc = c0; cc <= c1; cc++) {
        if (!isSolidTile(cc, rr)) continue;
        const bx = cc * TILE;
        const by = rr * TILE;
        const nx = Math.max(bx, Math.min(x, bx + TILE));
        const ny = Math.max(by, Math.min(y, by + TILE));
        const dx = x - nx;
        const dy = y - ny;
        if (dx * dx + dy * dy < radius * radius) return true;
      }
    }
    return false;
  }

  function moveEntity(ent, dx, dy, radius) {
    const nx = ent.x + dx;
    if (!collides(nx, ent.y, radius)) ent.x = nx;
    const ny = ent.y + dy;
    if (!collides(ent.x, ny, radius)) ent.y = ny;
    ent.x = clamp(ent.x, radius, W - radius);
    ent.y = clamp(ent.y, radius, H - radius);
  }

  function hasLOS(a, b) {
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.max(2, Math.ceil(d / 10));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = a.x + (b.x - a.x) * t;
      const y = a.y + (b.y - a.y) * t;
      if (isSolidTile(Math.floor(x / TILE), Math.floor(y / TILE))) return false;
    }
    return true;
  }

  function bfsPath(sc, sr, tc, tr) {
    if (isSolidTile(tc, tr)) return [];
    if (sc === tc && sr === tr) return [];
    const size = COLS * ROWS;
    const seen = new Uint8Array(size);
    const prev = new Int32Array(size).fill(-1);
    const start = sr * COLS + sc;
    seen[start] = 1;
    const queue = [start];
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    let head = 0;
    while (head < queue.length) {
      const cur = queue[head++];
      const c = cur % COLS;
      const r = Math.floor(cur / COLS);
      for (const [dc, dr] of dirs) {
        const nc = c + dc;
        const nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS) continue;
        if (isSolidTile(nc, nr)) continue;
        const idx = nr * COLS + nc;
        if (seen[idx]) continue;
        seen[idx] = 1;
        prev[idx] = cur;
        if (nc === tc && nr === tr) {
          const path = [];
          let walk = idx;
          while (walk !== start) {
            path.push({ c: walk % COLS, r: Math.floor(walk / COLS) });
            walk = prev[walk];
          }
          path.reverse();
          return path;
        }
        queue.push(idx);
      }
    }
    return [];
  }

  // ---------------------------------------------------------------------------
  // 엔티티 생성 / 리셋
  // ---------------------------------------------------------------------------
  function makePlayers() {
    return [
      {
        id: 1,
        label: "1P 누나",
        color: "#b9555f",
        color2: "#8a3e48",
        x: spawns.p1.x,
        y: spawns.p1.y,
        rad: 14,
        keys: { up: "KeyW", down: "KeyS", left: "KeyA", right: "KeyD" },
        hp: MAX_HP,
        invuln: 0,
        weapon: 0,
        attackCd: 0,
        attackAnim: 0,
        attackAng: 0,
        dirX: 0,
        dirY: -1,
        viewYaw: -Math.PI / 2,
        moving: false,
        bobPhase: 0,
        hidden: false,
        hiddenProp: null,
        hideLeft: 0,
        hideCd: 0,
        shoutCd: 0,
        caught: false,
        nearProp: null,
      },
      {
        id: 2,
        label: "2P 동생",
        color: "#5b7884",
        color2: "#3f5a66",
        x: spawns.p2.x,
        y: spawns.p2.y,
        rad: 14,
        keys: { up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight" },
        hp: MAX_HP,
        invuln: 0,
        weapon: 0,
        attackCd: 0,
        attackAnim: 0,
        attackAng: 0,
        dirX: 0,
        dirY: -1,
        viewYaw: -Math.PI / 2,
        moving: false,
        bobPhase: 0,
        hidden: false,
        hiddenProp: null,
        hideLeft: 0,
        hideCd: 0,
        shoutCd: 0,
        caught: false,
        nearProp: null,
      },
    ];
  }

  function makeTiger() {
    return {
      x: spawns.tiger.x,
      y: spawns.tiger.y,
      rad: 17,
      speed: TIGER_BASE_SPEED,
      dirX: -1,
      dirY: 0,
      path: [],
      pathTimer: 0,
      goalC: -1,
      goalR: -1,
      mode: "patrol",
      targetLabel: "",
      patGoal: null,
      wait: 0.8,
      stunLeft: 0,
      permaStun: false,
      hp: TIGER_MAX_HP,
      maxHp: TIGER_MAX_HP,
      eatFlash: 0,
    };
  }

  function makeItems() {
    return SONG_SPOTS.map((s) => ({
      x: s.x,
      y: s.y,
      type: s.type,
      active: true,
      respawn: 0,
      phase: s.phase,
      pop: 0,
    }));
  }

  function resetGame() {
    players = makePlayers();
    tiger = makeTiger();
    items = makeItems();
    effects = [];
    taunt = null;
    elapsed = 0;
    shake = 0;
    lastRopeCount = -1;
    ropeLockToastAt = -99;
    ropeUnlockedAt = -1;
    lastStatus = "";
    pressed.clear();
    cams = [camTarget(players[0]), camTarget(players[1])];
    state = "playing";
    hudEl.classList.remove("hidden");
    overlayEl.classList.add("hidden");
    toastEl.classList.remove("show");
    showToast("송편으로 도끼를 모아 호랑이를 영구 기절시켜라. 동아줄은 그 뒤에 열린다!");
  }

  function startGame() {
    resetGame();
  }

  // ---------------------------------------------------------------------------
  // 입력
  // ---------------------------------------------------------------------------
  const MOVE_CODES = new Set([
    "KeyW",
    "KeyA",
    "KeyS",
    "KeyD",
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
  ]);

  window.addEventListener("keydown", (e) => {
    const code = e.code;
    if (MOVE_CODES.has(code) || code === "Space" || code === "Slash" || code === "Enter") {
      e.preventDefault();
    }

    if (state === "story") {
      if (code === "Space" || code === "Enter" || code === "KeyR") advanceStory();
      return;
    }
    if (state === "ending") {
      if (code === "Space" || code === "Enter" || code === "KeyR") finishEnding();
      return;
    }
    if (state === "caught" || state === "clear") {
      if (code === "KeyR" || code === "Enter") resetGame();
      return;
    }

    if (e.repeat) {
      pressed.add(code);
      return;
    }
    if (code === "KeyE") triggerShout(players[0]);
    else if (code === "Space") triggerShout(players[1]);
    else if (code === "KeyQ") triggerHide(players[0]);
    else if (code === "Slash" || code === "NumpadDivide") triggerHide(players[1]);
    else if (code === "KeyX") doAttack(players[0]);
    else if (code === "Period" || code === "NumpadDecimal") doAttack(players[1]);
    pressed.add(code);
  });

  window.addEventListener("keyup", (e) => {
    pressed.delete(e.code);
  });

  window.addEventListener("blur", () => {
    pressed.clear();
  });

  function eventToGame(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) * W) / rect.width,
      y: ((e.clientY - rect.top) * H) / rect.height,
    };
  }

  canvas.addEventListener("click", (e) => {
    if (state === "story") {
      if (storyStep === 4) {
        if (storyPawBox && pointInRect(eventToGame(e), storyPawBox)) {
          canvas.style.cursor = "default";
          startStoryBreak();
        }
        return;
      }
      advanceStory();
    } else if (state === "ending") {
      finishEnding();
    }
  });

  canvas.addEventListener("mousemove", (e) => {
    mouse = eventToGame(e);
    if (state === "story" && storyStep === 4 && storyPawBox && pointInRect(mouse, storyPawBox)) {
      canvas.style.cursor = "pointer";
    } else {
      canvas.style.cursor = "default";
    }
  });

  overlayBtn.addEventListener("click", () => {
    if (state === "caught" || state === "clear") resetGame();
  });

  function readTank(p) {
    const k = p.keys;
    const turn = (pressed.has(k.right) ? 1 : 0) - (pressed.has(k.left) ? 1 : 0);
    const forward = (pressed.has(k.up) ? 1 : 0) - (pressed.has(k.down) ? 1 : 0);
    return { turn, forward };
  }

  function keyOf(p, action) {
    const isP1 = p.id === 1;
    if (action === "shout") return isP1 ? "E" : "Space";
    if (action === "hide") return isP1 ? "Q" : "/";
    if (action === "attack") return isP1 ? "X" : ".";
    return isP1 ? "W/S 이동 · A/D 회전" : "↑↓ 이동 · ←→ 회전";
  }

  function nearestHideProp(p) {
    let best = null;
    let bestD = Infinity;
    for (const prop of props) {
      const d = Math.hypot(prop.x - p.x, prop.y - p.y);
      if (d < HIDE_DEFS[prop.type].radius && d < bestD) {
        bestD = d;
        best = prop;
      }
    }
    return best;
  }

  function triggerHide(p) {
    if (!p || p.caught || state !== "playing") return;
    if (p.hidden) {
      endHide(p);
      return;
    }
    if (p.hideCd > 0) {
      showToast(`${p.label}: 숨기까지 ${p.hideCd.toFixed(1)}초`);
      return;
    }
    const prop = nearestHideProp(p);
    if (!prop) {
      showToast(`${p.label}: 숨을 곳 가까이로 이동하세요`);
      return;
    }
    p.hidden = true;
    p.hiddenProp = prop;
    p.hideLeft = HIDE_DURATION;
    p.invuln = Math.max(p.invuln, 0.45);
    effects.push({ kind: "hide", x: prop.x, y: prop.y, life: 0.5, max: 0.5 });
    showToast(`${p.label}: ${prop.label}에 숨었다! 호랑이가 공격을 멈춘다`);
  }

  function endHide(p) {
    if (!p.hidden) return;
    p.hidden = false;
    p.hiddenProp = null;
    p.hideLeft = 0;
    p.hideCd = HIDE_COOLDOWN;
  }

  function triggerShout(p) {
    if (!p || p.caught || state !== "playing") return;
    if (p.shoutCd > 0) {
      showToast(`${p.label}: 소리치기까지 ${p.shoutCd.toFixed(1)}초`);
      return;
    }
    if (p.hidden) endHide(p);
    p.shoutCd = SHOUT_COOLDOWN;
    taunt = { player: p, until: elapsed + TAUNT_DURATION };
    effects.push({ kind: "shout", x: p.x, y: p.y, life: 0.7, max: 0.7 });
    showToast(`${p.label}${josa(p.label, "subj")} 소리쳤다! 호랑이가 그쪽으로 달려간다!`);
  }

  function doAttack(p) {
    if (!p || p.caught || state !== "playing") return;
    if (p.attackCd > 0) return;
    if (p.hidden) {
      showToast(`${p.label}: 숨는 중에는 공격할 수 없다`);
      p.attackCd = 0.3;
      return;
    }
    if (p.weapon <= 0) {
      showToast(`${p.label}: 무기가 없다. 송편을 먹어 도끼를 얻자!`);
      p.attackCd = 0.3;
      return;
    }
    p.attackCd = ATTACK_COOLDOWN;
    p.attackAnim = 0.26;

    const td = Math.hypot(tiger.x - p.x, tiger.y - p.y);
    const towardsTiger = td <= 120;
    const ang = towardsTiger ? Math.atan2(tiger.y - p.y, tiger.x - p.x) : Math.atan2(p.dirY, p.dirX);
    p.attackAng = ang;
    effects.push({
      kind: "slash",
      x: p.x + Math.cos(ang) * 26,
      y: p.y + Math.sin(ang) * 26,
      ang,
      life: 0.24,
      max: 0.24,
    });

    if (tiger.permaStun) {
      showToast(`${p.label}: 이미 영구 기절한 호랑이다. 동아줄로 가자!`);
      p.attackCd = 0.3;
      return;
    }
    if (td <= ATTACK_RANGE && hasLOS(p, tiger)) {
      p.weapon--;
      tiger.hp = Math.max(0, tiger.hp - 1);
      effects.push({ kind: "hit", x: tiger.x, y: tiger.y, life: 0.5, max: 0.5 });
      tiger.path = [];
      tiger.pathTimer = 0;
      taunt = null;
      shake = 0.3;

      if (tiger.hp <= 0) {
        tiger.hp = 0;
        tiger.stunLeft = 0;
        tiger.permaStun = true;
        tiger.mode = "perma";
        ropeUnlockedAt = elapsed;
        lastRopeCount = -1;
        shake = 0.65;
        showToast(`${p.label}: 호랑이가 영구 기절했다! 금색 동아줄이 활성화되었다`);
      } else {
        tiger.stunLeft = Math.max(tiger.stunLeft, STUN_DURATION);
        showToast(
          `${p.label}: 아이템을 사용해 호랑이를 ${STUN_DURATION}초 기절시켰다 (체력 ${tiger.hp}/${tiger.maxHp})`
        );
      }
    } else {
      showToast(`${p.label}: 허공을 갈랐다 (호랑이에게 가까이)`);
    }
  }

  // ---------------------------------------------------------------------------
  // 스토리
  // ---------------------------------------------------------------------------
  const STORY_LINES = [
    {
      speaker: "어머니로 분장한 호랑이",
      text: "얘들아 엄마다. 문 좀 열어라.",
      who: "tiger",
    },
    {
      speaker: "오누이",
      text: "엄마 목소리가 아닌데요.",
      who: "kids",
    },
    {
      speaker: "어머니로 분장한 호랑이",
      text: "감기에 걸려서 그래.",
      who: "tiger",
    },
    {
      speaker: "오누이",
      text: "그럼 손을 보여 주세요.",
      who: "kids",
    },
  ];

  function storyLineDone() {
    if (storyStep >= 4) return true;
    const line = STORY_LINES[Math.min(storyStep, STORY_LINES.length - 1)];
    return storyLineTime * 34 >= line.text.length;
  }

  function advanceStory() {
    if (state !== "story" || storyStep >= 4) return;
    if (!storyLineDone()) {
      storyLineTime = 99;
      return;
    }
    if (storyStep < 3) {
      storyStep++;
      storyLineTime = 0;
    } else {
      // 마지막 대사 후, 문틈으로 호랑이 손이 나온다.
      storyStep = 4;
      storyLineTime = 0;
    }
  }

  function startStoryBreak() {
    if (state !== "story" || storyStep !== 4) return;
    storyStep = 5;
    storyBreakT = 0;
    shake = 0.9;
    storyPawBox = null;
  }

  function updateStory(dt) {
    storyTime += dt;
    storyLineTime += dt;
    shake = Math.max(0, shake - dt * 2.4);
    if (storyStep === 5) {
      storyBreakT += dt;
      if (storyBreakT >= 1.75) {
        shake = 0;
        startGame();
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 업데이트
  // ---------------------------------------------------------------------------
  function update(dt) {
    elapsed += dt;
    for (const p of players) updatePlayer(p, dt);
    updateItems(dt);
    updateTiger(dt);
    if (state !== "playing") {
      updateCams(dt);
      return;
    }
    updateEffects(dt);
    updateCams(dt);
    checkRope();
  }

  function updatePlayer(p, dt) {
    p.hideCd = Math.max(0, p.hideCd - dt);
    p.shoutCd = Math.max(0, p.shoutCd - dt);
    p.attackCd = Math.max(0, p.attackCd - dt);
    p.invuln = Math.max(0, p.invuln - dt);
    p.attackAnim = Math.max(0, p.attackAnim - dt);
    if (p.caught) return;

    const tank = readTank(p);

    if (p.hidden) {
      // 숨는 동안에는 이동·회전하지 않는다. (다시 숨기 버튼을 누르면 해제)
      p.moving = false;
      p.hideLeft -= dt;
      if (p.hideLeft <= 0) endHide(p);
      p.nearProp = nearestHideProp(p);
      return;
    }

    // 좌우 키는 제자리에서 시야만 회전시킨다.
    if (tank.turn) {
      p.viewYaw += tank.turn * TURN_SPEED * dt;
      p.viewYaw = Math.atan2(Math.sin(p.viewYaw), Math.cos(p.viewYaw));
    }
    p.dirX = Math.cos(p.viewYaw);
    p.dirY = Math.sin(p.viewYaw);

    // 상하 키는 바라보는 방향으로만 전진/후진한다.
    if (tank.forward) {
      const speed = PLAYER_SPEED * (tank.forward > 0 ? 1 : 0.72);
      p.moving = true;
      p.bobPhase += dt * (tank.forward > 0 ? 9 : 7);
      moveEntity(p, p.dirX * tank.forward * speed * dt, p.dirY * tank.forward * speed * dt, p.rad);
    } else {
      p.moving = false;
    }

    p.nearProp = nearestHideProp(p);
  }

  function updateItems(dt) {
    for (const item of items) {
      item.pop = Math.max(0, item.pop - dt);
      if (!item.active) {
        item.respawn -= dt;
        if (item.respawn <= 0) {
          item.active = true;
          item.pop = 0.4;
          item.type = Math.random() < 0.5 ? "heal" : "weapon";
        }
        continue;
      }

      let eaten = false;
      for (const p of players) {
        if (p.caught || p.hidden) continue;
        if (Math.hypot(p.x - item.x, p.y - item.y) < 26) {
          playerEats(p, item);
          eaten = true;
          break;
        }
      }
      if (!eaten && !tiger.permaStun && tiger.stunLeft <= 0 && Math.hypot(tiger.x - item.x, tiger.y - item.y) < 28) {
        tigerEats(item);
      }
    }
  }

  function playerEats(p, item) {
    item.active = false;
    item.respawn = SONG_RESPAWN_MIN + Math.random() * (SONG_RESPAWN_MAX - SONG_RESPAWN_MIN);
    effects.push({ kind: "pickup", x: item.x, y: item.y, life: 0.5, max: 0.5, type: item.type });

    if (item.type === "heal") {
      if (p.hp < MAX_HP) {
        p.hp++;
        showToast(`${p.label}: 송편을 먹고 체력 +1 (${p.hp}/${MAX_HP})`);
        effects.push({ kind: "text", x: p.x, y: p.y - 26, text: "체력 +1", color: "#8ff0a4", life: 1, max: 1 });
      } else if (p.weapon < 3) {
        p.weapon++;
        showToast(`${p.label}: 체력이 가득 차서 도끼로 바뀌었다!`);
        effects.push({ kind: "text", x: p.x, y: p.y - 26, text: "도끼 +1", color: "#ffd77a", life: 1, max: 1 });
      } else {
        showToast(`${p.label}: 체력과 무기가 모두 가득 찼다`);
      }
    } else {
      if (p.weapon < 3) {
        p.weapon++;
        showToast(`${p.label}: 송편 속에서 도끼를 얻었다! (${p.weapon}/3)`);
        effects.push({ kind: "text", x: p.x, y: p.y - 26, text: "도끼 +1", color: "#ffd77a", life: 1, max: 1 });
      } else if (p.hp < MAX_HP) {
        p.hp++;
        showToast(`${p.label}: 도끼가 가득 차서 체력 +1`);
        effects.push({ kind: "text", x: p.x, y: p.y - 26, text: "체력 +1", color: "#8ff0a4", life: 1, max: 1 });
      } else {
        showToast(`${p.label}: 더 가질 수 없다`);
      }
    }
  }

  function tigerEats(item) {
    item.active = false;
    item.respawn = SONG_RESPAWN_MIN + Math.random() * (SONG_RESPAWN_MAX - SONG_RESPAWN_MIN);
    if (tiger.speed < TIGER_MAX_SPEED) {
      tiger.speed = Math.min(TIGER_MAX_SPEED, tiger.speed + TIGER_SPEED_STEP);
      showToast("호랑이가 송편을 삼켰다! 속도가 빨라졌다!");
    } else {
      showToast("호랑이가 송편을 삼켰다! 더 빨라질 수 없다");
    }
    tiger.eatFlash = 0.5;
    effects.push({ kind: "pickup", x: item.x, y: item.y, life: 0.6, max: 0.6, type: "tiger" });
  }

  function visiblePlayers() {
    return players.filter((p) => !p.hidden && !p.caught);
  }

  function updateTiger(dt) {
    tiger.eatFlash = Math.max(0, tiger.eatFlash - dt);

    if (tiger.permaStun) {
      tiger.mode = "perma";
      tiger.targetLabel = "";
      tiger.path = [];
      return;
    }

    if (tiger.stunLeft > 0) {
      tiger.stunLeft = Math.max(0, tiger.stunLeft - dt);
      tiger.mode = "stunned";
      tiger.targetLabel = "";
      tiger.path = [];
      if (tiger.stunLeft <= 0) {
        tiger.pathTimer = 0;
        showToast("호랑이가 다시 일어났다! 도끼로 다시 쓰러뜨려라");
      }
      return;
    }

    if (taunt && (taunt.player.hidden || taunt.player.caught || elapsed >= taunt.until)) {
      taunt = null;
    }

    let target = null;
    if (taunt) {
      target = taunt.player;
    } else {
      let bestD = Infinity;
      for (const p of players) {
        if (p.hidden || p.caught) continue;
        const d = Math.hypot(p.x - tiger.x, p.y - tiger.y);
        if (d < bestD) {
          bestD = d;
          target = p;
        }
      }
    }

    if (elapsed < CHASE_GRACE) {
      tiger.mode = "patrol";
      tiger.targetLabel = "";
      return;
    }

    tiger.mode = target ? "chase" : "patrol";
    tiger.targetLabel = target ? target.label : "";

    if (target) {
      tiger.wait = 0;
      tiger.patGoal = null;
      const tc = clamp(Math.floor(target.x / TILE), 0, COLS - 1);
      const tr = clamp(Math.floor(target.y / TILE), 0, ROWS - 1);
      tiger.pathTimer -= dt;
      if (tiger.pathTimer <= 0 || tiger.goalC !== tc || tiger.goalR !== tr) {
        tiger.path = bfsPath(Math.floor(tiger.x / TILE), Math.floor(tiger.y / TILE), tc, tr);
        tiger.goalC = tc;
        tiger.goalR = tr;
        tiger.pathTimer = 0.35;
      }
      moveTigerAlong({ x: target.x, y: target.y }, dt);

      for (const p of players) {
        if (p.hidden || p.caught || p.invuln > 0) continue;
        if (Math.hypot(p.x - tiger.x, p.y - tiger.y) < 34 && hasLOS(tiger, p)) {
          hurtPlayer(p);
          if (state !== "playing") return;
        }
      }
      return;
    }

    if (tiger.wait > 0) {
      tiger.wait -= dt;
      return;
    }
    if (!tiger.patGoal) {
      tiger.patGoal = pickPatrolPoint();
      tiger.path = [];
      tiger.pathTimer = 0;
      if (!tiger.patGoal) return;
    }
    const tc = clamp(Math.floor(tiger.patGoal.x / TILE), 0, COLS - 1);
    const tr = clamp(Math.floor(tiger.patGoal.y / TILE), 0, ROWS - 1);
    tiger.pathTimer -= dt;
    if (tiger.pathTimer <= 0 || tiger.goalC !== tc || tiger.goalR !== tr) {
      tiger.path = bfsPath(Math.floor(tiger.x / TILE), Math.floor(tiger.y / TILE), tc, tr);
      tiger.goalC = tc;
      tiger.goalR = tr;
      tiger.pathTimer = 0.5;
    }
    const arrived = moveTigerAlong(tiger.patGoal, dt);
    if (arrived) {
      tiger.patGoal = null;
      tiger.wait = 0.8 + Math.random() * 1.4;
    }
  }

  function hurtPlayer(p) {
    p.hp--;
    p.invuln = INVULN_TIME;
    shake = 0.4;
    const dx = p.x - tiger.x;
    const dy = p.y - tiger.y;
    const d = Math.hypot(dx, dy) || 1;
    moveEntity(p, (dx / d) * 44, (dy / d) * 44, p.rad);
    effects.push({ kind: "hurt", x: p.x, y: p.y, life: 0.45, max: 0.45 });
    if (p.hp <= 0) {
      p.caught = true;
      gameOver(p);
    } else {
      showToast(`${p.label}: 호랑이에게 할퀴었다! 체력 ${p.hp}/${MAX_HP}`);
    }
  }

  function moveTigerAlong(goal, dt) {
    while (tiger.path.length) {
      const wp = tiger.path[0];
      const wx = wp.c * TILE + TILE / 2;
      const wy = wp.r * TILE + TILE / 2;
      if (Math.hypot(wx - tiger.x, wy - tiger.y) < 5) tiger.path.shift();
      else break;
    }
    let ax = goal.x;
    let ay = goal.y;
    if (tiger.path.length) {
      const wp = tiger.path[0];
      ax = wp.c * TILE + TILE / 2;
      ay = wp.r * TILE + TILE / 2;
    }
    const dx = ax - tiger.x;
    const dy = ay - tiger.y;
    const d = Math.hypot(dx, dy);
    if (d > 1) {
      const vx = dx / d;
      const vy = dy / d;
      moveEntity(tiger, vx * tiger.speed * dt, vy * tiger.speed * dt, tiger.rad);
      tiger.dirX = tiger.dirX * 0.85 + vx * 0.15;
      tiger.dirY = tiger.dirY * 0.85 + vy * 0.15;
      const n = Math.hypot(tiger.dirX, tiger.dirY) || 1;
      tiger.dirX /= n;
      tiger.dirY /= n;
    }
    return Math.hypot(goal.x - tiger.x, goal.y - tiger.y) < 26;
  }

  function pickPatrolPoint() {
    const nearRope = [];
    const anywhere = [];
    for (let r = 1; r < ROWS - 1; r++) {
      for (let c = 1; c < COLS - 1; c++) {
        if (SOLID.has(MAP[r][c])) continue;
        const x = c * TILE + TILE / 2;
        const y = r * TILE + TILE / 2;
        const point = { x, y };
        anywhere.push(point);
        if (Math.hypot(x - rope.x, y - rope.y) < 10 * TILE) nearRope.push(point);
      }
    }

    const activeSongs = items.filter((i) => i.active);
    if (activeSongs.length && Math.random() < 0.5) {
      let best = null;
      let bestD = Infinity;
      for (const item of activeSongs) {
        const d = Math.hypot(item.x - tiger.x, item.y - tiger.y);
        if (d < bestD) {
          bestD = d;
          best = item;
        }
      }
      if (best && bestD < 12 * TILE) return { x: best.x, y: best.y };
    }
    const pool = Math.random() < 0.6 && nearRope.length ? nearRope : anywhere;
    return pool[Math.floor(Math.random() * pool.length)] || null;
  }

  function updateEffects(dt) {
    for (const e of effects) e.life -= dt;
    effects = effects.filter((e) => e.life > 0);
  }

  function camTarget(p) {
    const hw = PANE_W / (2 * ZOOM);
    const hh = H / (2 * ZOOM);
    return {
      x: clamp(p.x, hw, W - hw),
      y: clamp(p.y, hh, H - hh),
    };
  }

  function updateCams(dt) {
    const k = 1 - Math.exp(-9 * dt);
    const t1 = camTarget(players[0]);
    const t2 = camTarget(players[1]);
    cams[0].x += (t1.x - cams[0].x) * k;
    cams[0].y += (t1.y - cams[0].y) * k;
    cams[1].x += (t2.x - cams[1].x) * k;
    cams[1].y += (t2.y - cams[1].y) * k;
  }

  function checkRope() {
    const here = players.filter(
      (p) => !p.caught && Math.hypot(p.x - rope.x, p.y - rope.y) < ROPE_RADIUS
    );

    if (!tiger.permaStun) {
      lastRopeCount = -1;
      if (here.length > 0 && elapsed - ropeLockToastAt > 4) {
        ropeLockToastAt = elapsed;
        showToast("금색 동아줄은 봉인되어 있다! 호랑이를 영구 기절시켜야 열린다");
      }
      return;
    }

    if (here.length !== lastRopeCount) {
      lastRopeCount = here.length;
      if (here.length === 1) {
        showToast(`${here[0].label}${josa(here[0].label, "subj")} 동아줄에 도착! 다른 오누이도 와야 한다`);
      }
    }
    if (here.length === 2) {
      startEnding();
    }
  }

  function gameOver(p) {
    if (state !== "playing") return;
    state = "caught";
    pressed.clear();
    showOverlay(
      "게임 오버",
      `${p.label}${josa(p.label, "subj")} 호랑이에게 붙잡혔다.\n송편으로 체력을 채우고, 도끼로 호랑이를 영구 기절시켜 동아줄을 열어라.`
    );
  }

  function startEnding() {
    if (state !== "playing") return;
    state = "ending";
    endingT = 0;
    hudEl.classList.add("hidden");
    toastEl.classList.remove("show");
    pressed.clear();
    overlayEl.classList.add("hidden");
  }

  function finishEnding() {
    if (state !== "ending" && state !== "clear") return;
    if (state === "ending") {
      endingT = ENDING_DURATION;
      state = "clear";
      showOverlay(
        "해와 달이 된 오누이",
        `오누이는 금색 동아줄을 타고 하늘로 올라가\n해와 달이 되었다.\n호랑이는 썩은 동아줄을 타다 떨어졌다.\n\n기록: ${formatTime(elapsed)}`
      );
    }
  }

  function showOverlay(title, desc) {
    if (state === "story" || state === "playing" || state === "ending") {
      // overlay is only for end states, but keep flexible
    }
    overlayTitle.textContent = title;
    overlayDesc.textContent = desc;
    overlayEl.classList.remove("hidden");
  }

  function showToast(msg) {
    if (state !== "playing") return;
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2100);
  }

  // ---------------------------------------------------------------------------
  // 배경 (오프스크린 1회 렌더링)
  // ---------------------------------------------------------------------------
  const bg = document.createElement("canvas");
  bg.width = W;
  bg.height = H;

  function buildBackground() {
    const b = bg.getContext("2d");
    const g = b.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#253a2e");
    g.addColorStop(0.55, "#213327");
    g.addColorStop(1, "#1b2a20");
    b.fillStyle = g;
    b.fillRect(0, 0, W, H);

    for (let i = 0; i < 1700; i++) {
      const x = Math.random() * W;
      const y = Math.random() * H;
      const a = 0.05 + Math.random() * 0.1;
      b.strokeStyle = `rgba(140,180,120,${a})`;
      b.lineWidth = 1;
      b.beginPath();
      b.moveTo(x, y);
      b.lineTo(x + 1.5, y - 3 - Math.random() * 3);
      b.stroke();
    }

    for (let i = 0; i < 26; i++) {
      const x = Math.random() * W;
      const y = Math.random() * H;
      const r = 30 + Math.random() * 70;
      const p = b.createRadialGradient(x, y, 0, x, y, r);
      p.addColorStop(0, "rgba(8,14,10,0.14)");
      p.addColorStop(1, "rgba(8,14,10,0)");
      b.fillStyle = p;
      b.beginPath();
      b.arc(x, y, r, 0, PI2);
      b.fill();
    }

    b.strokeStyle = "rgba(112,92,66,0.16)";
    b.lineWidth = 64;
    b.lineCap = "round";
    b.beginPath();
    b.moveTo(300, 700);
    b.bezierCurveTo(240, 540, 420, 300, 300, 110);
    b.stroke();
    b.strokeStyle = "rgba(140,116,84,0.1)";
    b.lineWidth = 40;
    b.stroke();

    for (const w of walls) drawWallTile(b, w.c, w.r);
  }

  function drawWallTile(b, c, r) {
    const x = c * TILE;
    const y = r * TILE;
    b.fillStyle = "#33343a";
    b.fillRect(x, y, TILE, TILE);
    b.fillStyle = "rgba(150,150,158,0.18)";
    b.fillRect(x, y, TILE, 3);

    for (let i = 0; i < 2; i++) {
      for (let j = 0; j < 2; j++) {
        const px = x + 3 + i * 19;
        const py = y + 3 + j * 19;
        const tone = 56 + ((c * 7 + r * 13 + i * 3 + j * 5) % 20);
        b.fillStyle = `rgb(${tone},${tone - 4},${tone - 8})`;
        roundRectPath(b, px, py, 16, 16, 5);
        b.fill();
        b.fillStyle = "rgba(255,255,255,0.05)";
        b.fillRect(px + 2, py + 2, 12, 3);
      }
    }
    b.fillStyle = "rgba(0,0,0,0.22)";
    b.fillRect(x, y + TILE - 2, TILE, 2);
    b.fillRect(x + TILE - 2, y, 2, TILE);
  }

  // ---------------------------------------------------------------------------
  // 1인칭 렌더러 (레이캐스팅 + 빌보드 스프라이트)
  // ---------------------------------------------------------------------------
  const FOV = (70 * Math.PI) / 180;
  const FOCAL = (PANE_W / 2) / Math.tan(FOV / 2);
  const HORIZON = H / 2;
  const EYE_H = 24;
  const WALL_H = 66;
  const RAY_COL = 2;
  const DANGER_DIST = 185;
  const MOON_ANGLE = -Math.PI / 2 - 0.16;

  const wallTex = buildWallTexture();
  const starField = buildStars();
  const grassTufts = buildTufts();
  const pathPts = buildPath();
  const groundPatches = buildPatches();
  const decorItems = buildDecor();

  const PROP_ART = {
    J: { w: 62, h: 40, tall: false, draw: artJars },
    D: { w: 68, h: 34, tall: false, draw: artDoldam },
    T: { w: 94, h: 114, tall: true, draw: artTree },
    W: { w: 66, h: 60, tall: false, draw: artWell },
    Y: { w: 58, h: 48, tall: false, draw: artHaystack },
    S: { w: 78, h: 68, tall: true, draw: artShed },
  };

  function hash01(n) {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  }

  function normAngle(a) {
    let x = a;
    while (x > Math.PI) x -= PI2;
    while (x < -Math.PI) x += PI2;
    return x;
  }

  function buildWallTexture() {
    const cv = document.createElement("canvas");
    cv.width = 64;
    cv.height = 64;
    const b = cv.getContext("2d");
    b.fillStyle = "#4a3825";
    b.fillRect(0, 0, 64, 64);
    const bw = 32;
    const bh = 16;
    for (let r = 0; r < 4; r++) {
      const off = r % 2 ? -16 : 0;
      for (let i = -1; i < 3; i++) {
        const x = off + i * bw;
        const y = r * bh;
        const tone = 108 + Math.floor(hash01(r * 7 + i * 13) * 28);
        b.fillStyle = `rgb(${tone},${tone - 16},${tone - 34})`;
        b.fillRect(x + 2, y + 2, bw - 4, bh - 4);
        b.fillStyle = "rgba(248,232,200,0.14)";
        b.fillRect(x + 3, y + 3, bw - 6, 2);
        b.fillStyle = "rgba(50,35,20,0.2)";
        b.fillRect(x + 2, y + bh - 4, bw - 4, 2);
        if (hash01(r * 31 + i * 17) > 0.6) {
          b.fillStyle = "rgba(112,122,66,0.34)";
          b.fillRect(x + 4, y + bh - 7, 10, 4);
        }
        if (hash01(r * 41 + i * 23) > 0.8) {
          b.strokeStyle = "rgba(58,40,24,0.5)";
          b.lineWidth = 1;
          b.beginPath();
          b.moveTo(x + 8 + hash01(r + i) * 12, y + 4);
          b.lineTo(x + 12, y + bh - 5);
          b.stroke();
        }
      }
    }
    return cv;
  }

  function buildStars() {
    const arr = [];
    for (let i = 0; i < 130; i++) {
      arr.push({
        a: hash01(i * 3.1 + 1) * PI2 - Math.PI,
        y: 14 + hash01(i * 7.3 + 2) * 300,
        s: 1 + hash01(i * 9.7 + 3) * 1.5,
        b: hash01(i * 5.9 + 4),
      });
    }
    return arr;
  }

  function buildTufts() {
    const arr = [];
    let i = 0;
    while (arr.length < 420 && i < 2600) {
      i++;
      const x = 20 + hash01(i * 5.1 + 3) * (W - 40);
      const y = 20 + hash01(i * 8.7 + 5) * (H - 40);
      if (isSolidTile(Math.floor(x / TILE), Math.floor(y / TILE))) continue;
      arr.push({ x, y, s: 0.6 + hash01(i * 2.3) * 0.9, c: hash01(i * 4.4) });
    }
    return arr;
  }

  function buildPatches() {
    const arr = [];
    for (let i = 0; i < 55; i++) {
      const x = 20 + hash01(i * 2.7 + 11) * (W - 40);
      const y = 20 + hash01(i * 6.1 + 13) * (H - 40);
      if (isSolidTile(Math.floor(x / TILE), Math.floor(y / TILE))) continue;
      arr.push({
        x,
        y,
        r: 18 + hash01(i * 4.3 + 17) * 40,
        dark: hash01(i * 8.9) > 0.48,
      });
    }
    return arr;
  }

  function buildPath() {
    const pts = [];
    const p0 = { x: 300, y: 700 };
    const c1 = { x: 240, y: 540 };
    const c2 = { x: 420, y: 300 };
    const p3 = { x: 300, y: 110 };
    for (let i = 0; i <= 30; i++) {
      const t = i / 30;
      const mt = 1 - t;
      pts.push({
        x: mt * mt * mt * p0.x + 3 * mt * mt * t * c1.x + 3 * mt * t * t * c2.x + t * t * t * p3.x,
        y: mt * mt * mt * p0.y + 3 * mt * mt * t * c1.y + 3 * mt * t * t * c2.y + t * t * t * p3.y,
      });
    }
    return pts;
  }

  function buildDecor() {
    return [
      { x: 80, y: 140, type: "bush", s: 1.0 },
      { x: 900, y: 290, type: "bush", s: 1.15 },
      { x: 95, y: 620, type: "bush", s: 0.9 },
      { x: 690, y: 200, type: "bush", s: 1.1 },
      { x: 860, y: 500, type: "bush", s: 0.8 },
      { x: 555, y: 640, type: "bush", s: 1.0 },
      { x: 150, y: 320, type: "bush", s: 0.85 },
      { x: 420, y: 115, type: "rock", s: 1.0 },
      { x: 900, y: 170, type: "rock", s: 0.8 },
      { x: 60, y: 470, type: "rock", s: 0.9 },
      { x: 735, y: 645, type: "rock", s: 0.8 },
      { x: 250, y: 220, type: "rock", s: 0.7 },
      { x: 805, y: 385, type: "rock", s: 0.75 },
      { x: 335, y: 640, type: "lantern", s: 1.0 },
      { x: 618, y: 300, type: "lantern", s: 1.0 },
      { x: 350, y: 470, type: "lantern", s: 1.0 },
      { x: 300, y: 380, type: "lantern", s: 0.9 },
      { x: 60, y: 250, type: "bush", s: 0.8 },
      { x: 120, y: 205, type: "bush", s: 1.0 },
      { x: 840, y: 95, type: "bush", s: 1.2 },
      { x: 640, y: 65, type: "rock", s: 0.9 },
      { x: 500, y: 660, type: "bush", s: 1.1 },
      { x: 785, y: 520, type: "bush", s: 0.9 },
      { x: 205, y: 660, type: "rock", s: 0.8 },
      { x: 118, y: 100, type: "tree", s: 1.05 },
      { x: 862, y: 100, type: "tree", s: 1.0 },
      { x: 78, y: 690, type: "tree", s: 0.95 },
      { x: 892, y: 692, type: "tree", s: 1.0 },
      { x: 770, y: 62, type: "tree", s: 0.9 },
      { x: 55, y: 330, type: "bush", s: 1.1 },
      { x: 915, y: 330, type: "bush", s: 1.0 },
      { x: 120, y: 265, type: "grass", s: 1.2 },
      { x: 205, y: 180, type: "grass", s: 0.9 },
      { x: 330, y: 250, type: "grass", s: 1.1 },
      { x: 520, y: 180, type: "grass", s: 0.85 },
      { x: 600, y: 425, type: "grass", s: 1.15 },
      { x: 260, y: 525, type: "grass", s: 1.0 },
      { x: 380, y: 610, type: "grass", s: 1.2 },
      { x: 700, y: 560, type: "grass", s: 0.95 },
      { x: 840, y: 440, type: "grass", s: 1.1 },
      { x: 150, y: 435, type: "grass", s: 0.9 },
      { x: 560, y: 520, type: "grass", s: 1.0 },
      { x: 900, y: 640, type: "grass", s: 0.9 },
      { x: 460, y: 300, type: "grass", s: 1.0 },
      { x: 760, y: 200, type: "grass", s: 0.85 },
      { x: 640, y: 120, type: "grass", s: 0.8 },
      { x: 240, y: 625, type: "grass", s: 1.1 },
      { x: 820, y: 600, type: "grass", s: 0.9 },
      { x: 300, y: 640, type: "grass", s: 1.0 },
    ];
  }

  // ---------------------------------------------------------------------------
  // 화면 구성
  // ---------------------------------------------------------------------------
  function drawGame() {
    ctx.fillStyle = "#2a2016";
    ctx.fillRect(0, 0, W, H);

    drawFirstPane(0, players[0], players[1], "#b9555f");
    drawFirstPane(RIGHT_X, players[1], players[0], "#5b7884");
    drawCenterColumn();

    if (state === "playing" && elapsed < 0.9) {
      ctx.fillStyle = `rgba(42,30,20,${1 - elapsed / 0.9})`;
      ctx.fillRect(0, 0, W, H);
    }
    if (state === "caught") {
      ctx.fillStyle = "rgba(120,30,20,0.16)";
      ctx.fillRect(0, 0, W, H);
    }

    drawPaperOverlay(0.1);
    drawBookFrame(8);
  }

  function drawFirstPane(viewX, focus, other, color) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(viewX, 0, PANE_W, H);
    ctx.clip();

    ctx.fillStyle = "#2a2016";
    ctx.fillRect(viewX, 0, PANE_W, H);

    const px = focus.x;
    const py = focus.y;
    const yaw = focus.viewYaw;
    const bob = focus.moving ? Math.sin(focus.bobPhase * 2) * 2.4 : 0;

    ctx.save();
    ctx.translate(0, bob);

    drawSky(viewX, yaw);
    drawFloor(viewX);
    drawMoonlitGround(viewX);
    drawGroundPatches(viewX, px, py, yaw);
    drawPathFloor(viewX, px, py, yaw);
    drawGroundTufts(viewX, px, py, yaw);
    const zbuf = drawWalls(viewX, px, py, yaw);
    drawSprites(viewX, focus, other, px, py, yaw, zbuf);
    drawHorizonFog(viewX);

    ctx.restore();

    drawPaneVignette(viewX);
    drawDangerVignette(viewX, focus);
    drawShoutPulse(viewX, focus);
    drawCrosshair(viewX, focus);
    drawWeaponView(viewX, focus);
    drawHiddenOverlay(viewX, focus);
    drawHidePrompt(viewX, focus);
    drawClawOverlay(viewX, focus);

    if (focus.invuln > INVULN_TIME - 0.5) {
      const a = ((focus.invuln - (INVULN_TIME - 0.5)) / 0.5) * 0.3;
      ctx.fillStyle = `rgba(190,30,30,${a})`;
      ctx.fillRect(viewX, 0, PANE_W, H);
    }

    drawPaneHud(viewX, focus, color);

    // 화면 경계
    ctx.strokeStyle = "rgba(74,48,26,0.55)";
    ctx.lineWidth = 2;
    ctx.strokeRect(viewX + 1, 1, PANE_W - 2, H - 2);
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // 하늘 / 바닥
  // ---------------------------------------------------------------------------
  function drawSky(viewX, yaw) {
    const cx = viewX + PANE_W / 2;
    const g = ctx.createLinearGradient(0, 0, 0, HORIZON + 46);
    g.addColorStop(0, "#a78c95");
    g.addColorStop(0.35, "#d4ae97");
    g.addColorStop(0.7, "#e9c797");
    g.addColorStop(1, "#edd096");
    ctx.fillStyle = g;
    ctx.fillRect(viewX, 0, PANE_W, HORIZON + 48);

    // 물감으로 번진 구름
    for (let i = 0; i < 5; i++) {
      const x = ((yaw * 90 + i * 240) % (W + 360)) - (W + 360) / 2 + cx;
      const y = 54 + i * 38;
      ctx.fillStyle = `rgba(250,239,217,${0.2 + (i % 2) * 0.07})`;
      for (let j = 0; j < 4; j++) {
        ctx.beginPath();
        ctx.ellipse(x + j * 54, y + Math.sin(i + j) * 6, 56, 14, 0, 0, PI2);
        ctx.fill();
      }
      ctx.fillStyle = "rgba(158,126,128,0.07)";
      ctx.beginPath();
      ctx.ellipse(x + 70, y + 12, 80, 8, 0, 0, PI2);
      ctx.fill();
    }

    // 해
    const rel = normAngle(MOON_ANGLE - yaw);
    if (Math.abs(rel) < 0.76) {
      const mx = cx + Math.tan(rel) * FOCAL;
      const my = 128;
      const glow = ctx.createRadialGradient(mx, my, 10, mx, my, 120);
      glow.addColorStop(0, "rgba(255,226,150,0.55)");
      glow.addColorStop(1, "rgba(255,226,150,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(mx, my, 120, 0, PI2);
      ctx.fill();
      ctx.fillStyle = "#f6d476";
      circle(ctx, mx, my, 33);
      ctx.fillStyle = "rgba(255,245,205,0.6)";
      circle(ctx, mx - 9, my - 8, 22);
      ctx.fillStyle = "rgba(190,110,70,0.15)";
      circle(ctx, mx + 12, my + 14, 10);
    }

    drawRidge(viewX, HORIZON + 28, "rgba(140,108,118,0.62)", 44, yaw * 190, 0.014);
    drawRidge(viewX, HORIZON + 38, "rgba(166,135,129,0.72)", 30, yaw * 280 + 40, 0.024);

    // 멀리 나는 새
    for (let i = 0; i < 4; i++) {
      const bx = viewX + (((yaw * 160 + i * 150) % (PANE_W + 160)) + PANE_W + 160) % (PANE_W + 160) - 80;
      const by = 182 + i * 22 + Math.sin(elapsed * 0.7 + i) * 4;
      ctx.strokeStyle = "rgba(74,52,34,0.4)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(bx - 8, by);
      ctx.quadraticCurveTo(bx - 3, by - 5, bx, by);
      ctx.quadraticCurveTo(bx + 3, by - 5, bx + 8, by);
      ctx.stroke();
    }
  }

  function drawRidge(viewX, baseY, color, amp, offset, freq) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(viewX, baseY);
    for (let x = 0; x <= PANE_W; x += 10) {
      const y =
        baseY -
        amp *
          (0.4 +
            0.6 * (0.5 + 0.5 * Math.sin((x + offset) * freq) + 0.32 * Math.sin((x + offset) * freq * 2.7 + 1.3)));
      ctx.lineTo(viewX + x, y);
    }
    ctx.lineTo(viewX + PANE_W, HORIZON + 60);
    ctx.lineTo(viewX, HORIZON + 60);
    ctx.closePath();
    ctx.fill();
  }

  function drawFloor(viewX) {
    const g = ctx.createLinearGradient(0, HORIZON - 6, 0, H);
    g.addColorStop(0, "#7f7a3b");
    g.addColorStop(0.24, "#948d40");
    g.addColorStop(0.6, "#a89a46");
    g.addColorStop(1, "#bfa94f");
    ctx.fillStyle = g;
    ctx.fillRect(viewX, HORIZON - 6, PANE_W, H - HORIZON + 6);
    ctx.fillStyle = "rgba(244,224,170,0.12)";
    ctx.fillRect(viewX, HORIZON - 2, PANE_W, 3);
  }

  function drawMoonlitGround(viewX) {
    const cx = viewX + PANE_W / 2;
    const g = ctx.createRadialGradient(cx, H * 0.86, 30, cx, H * 0.86, 340);
    g.addColorStop(0, "rgba(255,226,156,0.14)");
    g.addColorStop(0.55, "rgba(245,210,140,0.05)");
    g.addColorStop(1, "rgba(245,210,140,0)");
    ctx.fillStyle = g;
    ctx.fillRect(viewX, HORIZON, PANE_W, H - HORIZON);
  }

  function drawGroundPatches(viewX, px, py, yaw) {
    const cx = viewX + PANE_W / 2;
    const cosA = Math.cos(yaw);
    const sinA = Math.sin(yaw);
    for (const patch of groundPatches) {
      const dx = patch.x - px;
      const dy = patch.y - py;
      const depth = dx * cosA + dy * sinA;
      if (depth < 14 || depth > 330) continue;
      const lat = -dx * sinA + dy * cosA;
      const sx = cx + (lat / depth) * FOCAL;
      if (sx < viewX - 100 || sx > viewX + PANE_W + 100) continue;
      const sy = HORIZON + (EYE_H / depth) * FOCAL;
      const rx = (patch.r / depth) * FOCAL;
      const ry = Math.max(1, rx * 0.34);
      ctx.fillStyle = patch.dark
        ? `rgba(92,82,38,${clamp(0.12 - depth / 4000, 0.02, 0.12)})`
        : `rgba(226,198,112,${clamp(0.11 - depth / 4200, 0.02, 0.11)})`;
      ctx.beginPath();
      ctx.ellipse(sx, sy, rx, ry, 0, 0, PI2);
      ctx.fill();
    }
  }

  function projectGround(x, y, px, py, cosA, sinA, cx) {
    const dx = x - px;
    const dy = y - py;
    const depth = dx * cosA + dy * sinA;
    if (depth < 8) return null;
    const lat = -dx * sinA + dy * cosA;
    return {
      x: cx + (lat / depth) * FOCAL,
      y: HORIZON + (EYE_H / depth) * FOCAL,
      w: (70 / depth) * FOCAL,
      depth,
    };
  }

  function drawPathFloor(viewX, px, py, yaw) {
    const cx = viewX + PANE_W / 2;
    const cosA = Math.cos(yaw);
    const sinA = Math.sin(yaw);
    const segs = [];
    for (let i = 0; i < pathPts.length - 1; i++) {
      const a = projectGround(pathPts[i].x, pathPts[i].y, px, py, cosA, sinA, cx);
      const b = projectGround(pathPts[i + 1].x, pathPts[i + 1].y, px, py, cosA, sinA, cx);
      if (!a || !b) continue;
      if (a.y < HORIZON - 4) continue;
      segs.push({ a, b, depth: (a.depth + b.depth) / 2 });
    }
    segs.sort((s1, s2) => s2.depth - s1.depth);
    ctx.save();
    ctx.fillStyle = "rgba(196,150,92,0.42)";
    for (const s of segs) {
      const w1 = Math.max(2, s.a.w);
      const w2 = Math.max(2, s.b.w);
      ctx.beginPath();
      ctx.moveTo(s.a.x - w1 / 2, s.a.y);
      ctx.lineTo(s.a.x + w1 / 2, s.a.y);
      ctx.lineTo(s.b.x + w2 / 2, s.b.y);
      ctx.lineTo(s.b.x - w2 / 2, s.b.y);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawGroundTufts(viewX, px, py, yaw) {
    const cx = viewX + PANE_W / 2;
    const cosA = Math.cos(yaw);
    const sinA = Math.sin(yaw);
    for (const t of grassTufts) {
      const dx = t.x - px;
      const dy = t.y - py;
      const depth = dx * cosA + dy * sinA;
      if (depth < 18 || depth > 380) continue;
      const lat = -dx * sinA + dy * cosA;
      const sx = cx + (lat / depth) * FOCAL;
      if (sx < viewX - 8 || sx > viewX + PANE_W + 8) continue;
      const sy = HORIZON + (EYE_H / depth) * FOCAL;
      const sc = FOCAL / depth;
      const h = clamp(2.6 * t.s * sc, 1.2, 19);
      const alpha = clamp(0.62 - depth / 680, 0.1, 0.48);
      ctx.strokeStyle = t.c > 0.5 ? `rgba(142,130,48,${alpha})` : `rgba(92,98,38,${alpha})`;
      ctx.lineWidth = Math.max(0.8, h * 0.14);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx - h * 0.55, sy - h);
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + h * 0.42, sy - h * 1.15);
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + h * 0.05, sy - h * 0.55);
      ctx.stroke();
      if (t.c > 0.93) {
        ctx.fillStyle = `rgba(224,214,170,${alpha * 0.9})`;
        ctx.fillRect(sx + h * 0.3, sy - h * 1.1, 1.2, 1.2);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 벽 (레이캐스팅)
  // ---------------------------------------------------------------------------
  function castWall(camX, camY, ang) {
    const rayX = Math.cos(ang);
    const rayY = Math.sin(ang);
    let mapX = Math.floor(camX / TILE);
    let mapY = Math.floor(camY / TILE);
    const deltaX = Math.abs(TILE / (rayX || 1e-9));
    const deltaY = Math.abs(TILE / (rayY || 1e-9));
    let stepX;
    let stepY;
    let sideDistX;
    let sideDistY;

    if (rayX < 0) {
      stepX = -1;
      sideDistX = ((camX - mapX * TILE) / TILE) * deltaX;
    } else {
      stepX = 1;
      sideDistX = (((mapX + 1) * TILE - camX) / TILE) * deltaX;
    }
    if (rayY < 0) {
      stepY = -1;
      sideDistY = ((camY - mapY * TILE) / TILE) * deltaY;
    } else {
      stepY = 1;
      sideDistY = (((mapY + 1) * TILE - camY) / TILE) * deltaY;
    }

    let side = 0;
    for (let guard = 0; guard < 220; guard++) {
      if (sideDistX < sideDistY) {
        sideDistX += deltaX;
        mapX += stepX;
        side = 0;
      } else {
        sideDistY += deltaY;
        mapY += stepY;
        side = 1;
      }
      if (mapX < 0 || mapY < 0 || mapX >= COLS || mapY >= ROWS) return null;
      if (MAP[mapY][mapX] !== "#") continue;

      let dist;
      let u;
      if (side === 0) {
        const wallX = mapX * TILE + (stepX > 0 ? 0 : TILE);
        dist = (wallX - camX) / rayX;
        const hitY = camY + dist * rayY;
        u = (((hitY % TILE) + TILE) % TILE) / TILE;
      } else {
        const wallY = mapY * TILE + (stepY > 0 ? 0 : TILE);
        dist = (wallY - camY) / rayY;
        const hitX = camX + dist * rayX;
        u = (((hitX % TILE) + TILE) % TILE) / TILE;
      }
      return { dist, side, u, mapX, mapY };
    }
    return null;
  }

  function drawWalls(viewX, camX, camY, yaw) {
    const cx = viewX + PANE_W / 2;
    const cols = Math.ceil(PANE_W / RAY_COL);
    const zbuf = new Float32Array(cols).fill(1e9);

    for (let i = 0; i < cols; i++) {
      const x = i * RAY_COL;
      const rel = x + RAY_COL / 2 - PANE_W / 2;
      const ang = yaw + Math.atan(rel / FOCAL);
      const hit = castWall(camX, camY, ang);
      if (!hit) continue;

      const perp = Math.max(10, hit.dist * Math.cos(ang - yaw));
      zbuf[i] = perp;

      const top = HORIZON - ((WALL_H - EYE_H) * FOCAL) / perp;
      const bottom = HORIZON + (EYE_H * FOCAL) / perp;
      const h = bottom - top;
      const drawX = viewX + x;
      const shift = hash01(hit.mapX * 17 + hit.mapY * 29 + (hit.side === 0 ? 3 : 11));
      const sx = (((hit.u + shift) % 1) + 1) % 1 * 63;

      ctx.drawImage(wallTex, sx, 0, 1, 64, drawX, top, RAY_COL + 0.6, h);

      const fog = clamp((perp - 50) / 680, 0, 0.62);
      if (fog > 0) {
        ctx.fillStyle = `rgba(176,142,100,${fog * 0.72})`;
        ctx.fillRect(drawX, top, RAY_COL + 0.6, h);
      }
      if (hit.side === 0) {
        ctx.fillStyle = "rgba(58,38,20,0.16)";
        ctx.fillRect(drawX, top, RAY_COL + 0.6, h);
      }
      const tone = (hash01(hit.mapX * 3 + hit.mapY * 5) - 0.5) * 0.16;
      if (tone > 0) {
        ctx.fillStyle = `rgba(246,226,186,${tone})`;
        ctx.fillRect(drawX, top, RAY_COL + 0.6, h);
      } else {
        ctx.fillStyle = `rgba(50,32,18,${-tone})`;
        ctx.fillRect(drawX, top, RAY_COL + 0.6, h);
      }
      ctx.fillStyle = "rgba(250,232,192,0.16)";
      ctx.fillRect(drawX, top, RAY_COL + 0.6, 2);
      ctx.fillStyle = "rgba(50,32,18,0.26)";
      ctx.fillRect(drawX, bottom - 3, RAY_COL + 0.6, 3);
    }

    return zbuf;
  }

  function zAt(sx, zbuf) {
    const i = clamp(Math.floor(sx / RAY_COL), 0, zbuf.length - 1);
    return zbuf[i];
  }

  // ---------------------------------------------------------------------------
  // 스프라이트 (빌보드)
  // ---------------------------------------------------------------------------
  function drawSprites(viewX, focus, other, px, py, yaw, zbuf) {
    const cx = viewX + PANE_W / 2;
    const cosA = Math.cos(yaw);
    const sinA = Math.sin(yaw);
    const list = [];

    const add = (x, y, type, w, h, tall, drawFn, extra) => {
      const dx = x - px;
      const dy = y - py;
      const depth = dx * cosA + dy * sinA;
      if (depth < 3) return;
      const lat = -dx * sinA + dy * cosA;
      const sx = cx + (lat / depth) * FOCAL;
      if (sx < viewX - 280 || sx > viewX + PANE_W + 280) return;
      list.push({
        sx,
        depth,
        scale: FOCAL / depth,
        footY: HORIZON + (EYE_H / depth) * FOCAL,
        w,
        h,
        tall,
        type,
        drawFn,
        extra,
      });
    };

    for (const prop of props) {
      const def = PROP_ART[prop.type];
      add(prop.x, prop.y, "prop", def.w, def.h, def.tall, () => def.draw(elapsed));
    }
    for (const item of items) {
      if (!item.active) continue;
      add(item.x, item.y, "item", 16, 12, false, () => artSongpyeon(item), item);
    }
    if (other && !other.hidden && !other.caught) {
      add(other.x, other.y, "player", 26, 54, false, () => artPlayerFront(other), other);
    }
    add(tiger.x, tiger.y, "tiger", 40, 62, false, () => artTigerFront(), tiger);
    add(rope.x, rope.y, "rope", 16, 330, true, () => artRope(), null);
    for (const d of decorItems) {
      const dw = d.type === "tree" ? 90 : d.type === "grass" ? 30 : 40;
      const dh = d.type === "tree" ? 116 : d.type === "grass" ? 26 : 60;
      add(d.x, d.y, "decor", dw, dh, d.type === "tree", () => artDecor(d), d);
    }

    list.sort((a, b) => b.depth - a.depth);

    for (const o of list) {
      if (!o.tall) {
        const zw = zAt(o.sx - viewX, zbuf);
        if (o.depth > zw + 10) continue;
      }

      const sc = o.scale;
      const alpha = clamp(1 - (o.depth - 250) / 720, 0.3, 1);
      ctx.save();
      ctx.globalAlpha = alpha;

      if (o.type !== "rope" && o.type !== "item") {
        ctx.fillStyle = "rgba(0,0,0,0.34)";
        ctx.beginPath();
        ctx.ellipse(o.sx, o.footY, Math.max(2, o.w * sc * 0.3), Math.max(1.4, o.h * sc * 0.07), 0, 0, PI2);
        ctx.fill();
      }

      ctx.translate(o.sx, o.footY);
      ctx.scale(sc, sc);
      o.drawFn();
      ctx.restore();

      if (o.type === "player" && o.depth < 330) {
        drawWorldTag(o.sx, Math.max(88, o.footY - 58 * sc), `${o.extra.id}P`, o.extra.color);
      }
      if (o.type === "tiger" && o.depth > 45 && o.depth < 260) {
        drawTigerHpTag(
          o.sx,
          Math.max(124, o.footY - 64 * sc),
          tiger.hp / tiger.maxHp,
          tiger.stunLeft > 0
        );
      }
      if (o.type === "tiger" && o.depth > 60 && o.depth < 260 && tiger.mode === "chase" && tiger.stunLeft <= 0) {
        drawAlertTag(o.sx, Math.max(104, o.footY - 86 * sc));
      }
      if (o.type === "tiger" && tiger.stunLeft > 0 && o.depth > 60 && o.depth < 260) {
        drawWorldTag(o.sx, Math.max(104, o.footY - 86 * sc), `기절 ${Math.ceil(tiger.stunLeft)}`, "#9fd8ff");
      }
      if (o.type === "tiger" && tiger.permaStun && o.depth > 60 && o.depth < 300) {
        drawWorldTag(o.sx, Math.max(104, o.footY - 86 * sc), "영구 기절", "#9fd8ff");
      }
      if (o.type === "rope" && o.depth < 430) {
        drawWorldTag(
          o.sx,
          o.footY - 10,
          tiger.permaStun ? "활성화된 동아줄" : "봉인된 동아줄",
          tiger.permaStun ? "#f2c94c" : "#8a7a55"
        );
      }
    }
  }

  function drawWorldTag(x, y, text, color) {
    ctx.save();
    ctx.textAlign = "center";
    ctx.font = `bold 10px ${FONT}`;
    const w = ctx.measureText(text).width + 14;
    fillRoundRect(ctx, x - w / 2, y - 9, w, 18, 8, "rgba(247,236,214,0.95)");
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.2;
    roundRectPath(ctx, x - w / 2, y - 9, w, 18, 8);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fillText(text, x, y + 3.5);
    ctx.restore();
  }

  function drawAlertTag(x, y) {
    ctx.save();
    ctx.fillStyle = "rgba(200,30,20,0.92)";
    circle(ctx, x, y, 9);
    ctx.fillStyle = "#ffdf8a";
    ctx.textAlign = "center";
    ctx.font = `bold 12px ${FONT}`;
    ctx.fillText("!", x, y + 4);
    ctx.restore();
  }

  function drawTigerHpTag(x, y, ratio, stunned) {
    const w = 58;
    const h = 7;
    ctx.save();
    fillRoundRect(ctx, x - w / 2, y - h / 2, w, h, 3.5, "rgba(247,236,214,0.94)");
    fillRoundRect(
      ctx,
      x - w / 2 + 1,
      y - h / 2 + 1,
      Math.max(0, (w - 2) * clamp(ratio, 0, 1)),
      h - 2,
      2.5,
      stunned ? "#5b7884" : "#b34a3a"
    );
    ctx.strokeStyle = "rgba(96,66,40,0.55)";
    ctx.lineWidth = 1;
    roundRectPath(ctx, x - w / 2, y - h / 2, w, h, 3.5);
    ctx.stroke();
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // 빌보드 아트 (정면 뷰)
  // ---------------------------------------------------------------------------
  function artJars() {
    ctx.fillStyle = "#5c5850";
    roundRectPath(ctx, -34, -6, 68, 6, 2);
    ctx.fill();
    const jars = [
      { x: -20, r: 13, h: 17 },
      { x: 1, r: 15, h: 19 },
      { x: 22, r: 11, h: 14 },
    ];
    for (const j of jars) {
      const g = ctx.createLinearGradient(j.x - j.r, -j.h * 2, j.x + j.r, 0);
      g.addColorStop(0, "#a86c40");
      g.addColorStop(0.55, "#7a4a2a");
      g.addColorStop(1, "#4a2a17");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(j.x, -j.h, j.r, j.h, 0, 0, PI2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,210,160,0.22)";
      ctx.beginPath();
      ctx.ellipse(j.x - j.r * 0.3, -j.h * 1.35, j.r * 0.24, j.h * 0.38, 0, 0, PI2);
      ctx.fill();
      ctx.fillStyle = "#3c2415";
      ctx.beginPath();
      ctx.ellipse(j.x, -j.h * 1.9, j.r * 0.85, 2.6, 0, 0, PI2);
      ctx.fill();
    }
  }

  function artDoldam() {
    const stones = [
      [-26, -8, 12],
      [-8, -8, 11],
      [10, -8, 12],
      [27, -8, 10],
      [-18, -23, 11],
      [0, -23, 12],
      [18, -23, 11],
    ];
    for (const [x, y, r] of stones) {
      ctx.fillStyle = "#8d8371";
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 0.62, 0, 0, PI2);
      ctx.fill();
      ctx.fillStyle = "rgba(210,215,220,0.07)";
      ctx.beginPath();
      ctx.ellipse(x - 2, y - 3, r * 0.6, r * 0.3, 0, 0, PI2);
      ctx.fill();
      ctx.fillStyle = "rgba(0,0,0,0.18)";
      ctx.beginPath();
      ctx.ellipse(x + 2, y + r * 0.25, r * 0.7, r * 0.25, 0, 0, PI2);
      ctx.fill();
    }
    ctx.fillStyle = "rgba(70,110,70,0.4)";
    ctx.beginPath();
    ctx.ellipse(-12, -26, 5, 2.6, 0.4, 0, PI2);
    ctx.fill();
  }

  function artTree(t) {
    // 뿌리와 줄기
    ctx.fillStyle = "#4a3320";
    ctx.beginPath();
    ctx.moveTo(-15, 0);
    ctx.lineTo(-9, -40);
    ctx.lineTo(9, -40);
    ctx.lineTo(15, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(58,36,18,0.5)";
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.strokeStyle = "rgba(220,190,140,0.18)";
    ctx.lineWidth = 1.4;
    for (let i = -5; i <= 5; i += 5) {
      ctx.beginPath();
      ctx.moveTo(i, -4);
      ctx.lineTo(i * 0.8, -36);
      ctx.stroke();
    }
    ctx.strokeStyle = "#4a3320";
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, -36);
    ctx.lineTo(-18, -55);
    ctx.moveTo(0, -44);
    ctx.lineTo(18, -64);
    ctx.stroke();

    // 잎 덩어리
    const clusters = [
      [0, -84, 36],
      [-27, -69, 26],
      [28, -71, 27],
      [-15, -105, 23],
      [18, -102, 22],
      [-34, -88, 18],
      [34, -86, 18],
      [-2, -120, 17],
      [8, -75, 18],
      [-9, -68, 17],
    ];
    const g = ctx.createRadialGradient(-26, -116, 6, 0, -74, 108);
    g.addColorStop(0, "#94a355");
    g.addColorStop(0.42, "#71823f");
    g.addColorStop(0.78, "#566a32");
    g.addColorStop(1, "#3e4d27");
    ctx.fillStyle = g;
    for (const [x, y, r] of clusters) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, PI2);
      ctx.fill();
    }

    // 아래쪽 그늘 잎
    for (let i = 0; i < 16; i++) {
      const x = -34 + hash01(i * 2.7 + 2) * 68;
      const y = -64 + hash01(i * 5.1 + 4) * 20;
      const r = 8 + hash01(i * 7.3) * 15;
      ctx.fillStyle = `rgba(52,66,30,${0.2 + hash01(i * 3.9) * 0.15})`;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 0.55, hash01(i) * 2, 0, PI2);
      ctx.fill();
    }

    // 위쪽 볕든 잎
    for (let i = 0; i < 20; i++) {
      const x = -26 + hash01(i * 3.1 + 6) * 52;
      const y = -100 + hash01(i * 6.7 + 8) * 24;
      const r = 4 + hash01(i * 8.1) * 9;
      ctx.fillStyle = `rgba(196,204,112,${0.12 + hash01(i * 4.3) * 0.16})`;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 0.5, 0, 0, PI2);
      ctx.fill();
    }

    // 잎 결
    for (let i = 0; i < 40; i++) {
      const a = hash01(i * 3.3 + 1) * PI2;
      const rr = hash01(i * 7.1 + 2) * 64;
      const lx = Math.cos(a) * rr;
      const ly = -86 + Math.sin(a) * rr * 0.8;
      ctx.fillStyle = i % 3 === 0 ? `rgba(230,210,140,${0.05 + hash01(i * 5.7) * 0.1})` : `rgba(150,190,120,${0.04 + hash01(i * 5.7) * 0.09})`;
      ctx.beginPath();
      ctx.ellipse(lx, ly, 3 + hash01(i * 9.1) * 5, 1.5, a, 0, PI2);
      ctx.fill();
    }

    // 햇빛 테두리
    ctx.strokeStyle = "rgba(235,230,170,0.28)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(-8, -92, 50, Math.PI * 0.82, Math.PI * 1.5);
    ctx.stroke();
  }

  function artWell() {
    ctx.fillStyle = "#8b7c63";
    ctx.beginPath();
    ctx.ellipse(0, -8, 31, 10, 0, 0, PI2);
    ctx.fill();
    ctx.fillStyle = "#75664f";
    ctx.fillRect(-30, -24, 60, 17);
    ctx.strokeStyle = "rgba(0,0,0,0.25)";
    ctx.lineWidth = 1.5;
    for (let i = -24; i <= 24; i += 12) {
      ctx.beginPath();
      ctx.moveTo(i, -23);
      ctx.lineTo(i, -7);
      ctx.stroke();
    }
    ctx.fillStyle = "#3f5147";
    ctx.beginPath();
    ctx.ellipse(0, -25, 26, 8, 0, 0, PI2);
    ctx.fill();
    ctx.fillStyle = "#101a20";
    ctx.beginPath();
    ctx.ellipse(0, -25, 20, 6, 0, 0, PI2);
    ctx.fill();

    ctx.fillStyle = "#4d3722";
    ctx.fillRect(-28, -54, 4, 34);
    ctx.fillRect(24, -54, 4, 34);
    ctx.fillRect(-34, -58, 68, 5);
    ctx.fillStyle = "#2f2014";
    ctx.beginPath();
    ctx.moveTo(-36, -58);
    ctx.lineTo(0, -72);
    ctx.lineTo(36, -58);
    ctx.closePath();
    ctx.fill();
  }

  function artHaystack() {
    const g = ctx.createLinearGradient(0, -48, 0, 0);
    g.addColorStop(0, "#b98f47");
    g.addColorStop(1, "#7b5927");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-27, 0);
    ctx.quadraticCurveTo(-24, -30, 0, -48);
    ctx.quadraticCurveTo(24, -30, 27, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(80,55,20,0.45)";
    ctx.lineWidth = 1.5;
    for (let i = -20; i <= 20; i += 8) {
      ctx.beginPath();
      ctx.moveTo(i, -2);
      ctx.quadraticCurveTo(i * 0.8, -22, i * 0.4, -38);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(60,40,14,0.65)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-22, -12);
    ctx.quadraticCurveTo(0, -17, 22, -12);
    ctx.stroke();
  }

  function artShed() {
    ctx.fillStyle = "#d8c29a";
    ctx.beginPath();
    ctx.moveTo(-33, 0);
    ctx.lineTo(-33, -34);
    ctx.lineTo(33, -34);
    ctx.lineTo(33, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(20,12,6,0.4)";
    ctx.lineWidth = 1.5;
    for (let i = -24; i < 33; i += 12) {
      ctx.beginPath();
      ctx.moveTo(i, -34);
      ctx.lineTo(i, 0);
      ctx.stroke();
    }
    ctx.fillStyle = "#a57c45";
    ctx.beginPath();
    ctx.moveTo(-40, -32);
    ctx.lineTo(0, -66);
    ctx.lineTo(40, -32);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(200,165,110,0.3)";
    ctx.lineWidth = 1.5;
    for (let i = -26; i <= 26; i += 9) {
      ctx.beginPath();
      ctx.moveTo(i * 0.2, -64);
      ctx.lineTo(i, -34);
      ctx.stroke();
    }
    ctx.fillStyle = "#160f08";
    roundRectPath(ctx, -12, -26, 24, 26, 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,220,150,0.08)";
    ctx.fillRect(-30, -30, 60, 3);
  }

  function artSongpyeon(item) {
    const bob = Math.sin(elapsed * 2 + item.phase) * 1.2;
    const color = item.type === "weapon" ? "#f4a0be" : "#efe9d4";
    const glowColor = item.type === "weapon" ? "255,150,190" : "250,240,200";
    ctx.save();
    ctx.translate(0, -6 + bob);
    const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, 16);
    glow.addColorStop(0, `rgba(${glowColor},0.35)`);
    glow.addColorStop(1, `rgba(${glowColor},0)`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, PI2);
    ctx.fill();

    ctx.rotate(-0.16);
    ctx.beginPath();
    ctx.arc(0, 0, 7.5, Math.PI, 0);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = "rgba(110,85,50,0.65)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = "rgba(110,80,45,0.5)";
    circle(ctx, -2.5, -2.5, 0.7);
    circle(ctx, 1.5, -3.8, 0.7);
    if (item.type === "weapon") {
      ctx.fillStyle = "#ffd77a";
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.lineTo(2, -9);
      ctx.lineTo(0, -6.5);
      ctx.lineTo(-2, -9);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function artRope() {
    const locked = !tiger.permaStun;
    const justUnlocked = tiger.permaStun && ropeUnlockedAt >= 0 && elapsed - ropeUnlockedAt < 2.5;

    ctx.save();
    ctx.strokeStyle = locked ? "#6b5a2e" : "#f2c94c";
    ctx.lineWidth = 5;
    if (!locked) {
      ctx.shadowColor = "rgba(245,200,80,0.9)";
      ctx.shadowBlur = justUnlocked ? 26 : 14;
    }
    ctx.beginPath();
    ctx.moveTo(0, -326);
    ctx.quadraticCurveTo(Math.sin(elapsed * 1.6) * 4, -160, 0, -6);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = locked ? "rgba(50,42,24,0.85)" : "rgba(140,100,20,0.8)";
    ctx.lineWidth = 1;
    for (let y = -322; y < -8; y += 8) {
      ctx.beginPath();
      ctx.moveTo(-4, y);
      ctx.lineTo(4, y + 3);
      ctx.stroke();
    }
    ctx.fillStyle = locked ? "#5b4b28" : "#e6b53f";
    ctx.beginPath();
    ctx.ellipse(0, -4, 8, 9, 0, 0, PI2);
    ctx.fill();
    ctx.strokeStyle = locked ? "rgba(180,160,110,0.4)" : "rgba(255,240,190,0.7)";
    ctx.lineWidth = 1.5;
    for (let i = -7; i <= 7; i += 3) {
      ctx.beginPath();
      ctx.moveTo(i, -1);
      ctx.lineTo(i * 1.4, 12);
      ctx.stroke();
    }

    if (locked) {
      // 봉인 부적
      ctx.strokeStyle = "rgba(150,130,90,0.7)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, -95);
      ctx.lineTo(0, -78);
      ctx.stroke();
      ctx.fillStyle = "#c9b48c";
      ctx.beginPath();
      ctx.moveTo(-13, -78);
      ctx.lineTo(13, -78);
      ctx.lineTo(11, -46);
      ctx.lineTo(0, -36);
      ctx.lineTo(-11, -46);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(90,60,30,0.55)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.strokeStyle = "rgba(150,35,25,0.85)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -70);
      ctx.lineTo(0, -48);
      ctx.moveTo(-5, -62);
      ctx.lineTo(5, -56);
      ctx.moveTo(-5, -54);
      ctx.lineTo(5, -60);
      ctx.stroke();
    }

    if (justUnlocked) {
      const pr = (elapsed - ropeUnlockedAt) / 2.5;
      ctx.strokeStyle = `rgba(255,220,120,${0.7 * (1 - pr)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -20, 20 + pr * 120, 0, PI2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function artBush(d) {
    const s = d.s;
    ctx.save();
    ctx.scale(s, s);
    const blobs = [
      [-12, -10, 13],
      [8, -12, 14],
      [0, -20, 12],
      [-4, -8, 11],
    ];
    for (const [x, y, r] of blobs) {
      ctx.fillStyle = "#5f7138";
      ctx.beginPath();
      ctx.arc(x, y, r, 0, PI2);
      ctx.fill();
    }
    ctx.fillStyle = "rgba(140,180,130,0.16)";
    ctx.beginPath();
    ctx.arc(-8, -22, 9, 0, PI2);
    ctx.fill();
    ctx.restore();
  }

  function artRock(d) {
    const s = d.s;
    ctx.save();
    ctx.scale(s, s);
    ctx.fillStyle = "#8a8070";
    ctx.beginPath();
    ctx.ellipse(-8, -8, 15, 9, 0.2, 0, PI2);
    ctx.fill();
    ctx.fillStyle = "#998e7b";
    ctx.beginPath();
    ctx.ellipse(8, -10, 12, 8, -0.2, 0, PI2);
    ctx.fill();
    ctx.fillStyle = "rgba(200,210,225,0.12)";
    ctx.beginPath();
    ctx.ellipse(-10, -13, 8, 3, 0.2, 0, PI2);
    ctx.fill();
    ctx.restore();
  }

  function artLantern(d) {
    const s = d.s;
    ctx.save();
    ctx.scale(s, s);

    const glow = ctx.createRadialGradient(0, -56, 4, 0, -56, 58);
    glow.addColorStop(0, "rgba(255,190,100,0.34)");
    glow.addColorStop(0.5, "rgba(255,175,90,0.1)");
    glow.addColorStop(1, "rgba(255,175,90,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, -56, 58, 0, PI2);
    ctx.fill();

    // 기둥과 가로대
    ctx.fillStyle = "#43301c";
    ctx.fillRect(-2, -74, 4, 74);
    ctx.fillRect(-13, -73, 26, 4);
    ctx.strokeStyle = "rgba(60,40,22,0.8)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -69);
    ctx.lineTo(0, -62);
    ctx.stroke();

    // 등불 틀
    ctx.fillStyle = "#3c2514";
    ctx.fillRect(-10, -61, 20, 4);
    ctx.fillRect(-9, -38, 18, 4);

    const body = ctx.createLinearGradient(-10, 0, 10, 0);
    body.addColorStop(0, "#a8432e");
    body.addColorStop(0.5, "#e0764d");
    body.addColorStop(1, "#a8432e");
    ctx.fillStyle = body;
    roundRectPath(ctx, -9, -57, 18, 19, 4);
    ctx.fill();

    ctx.strokeStyle = "rgba(90,35,20,0.55)";
    ctx.lineWidth = 1;
    for (const x of [-4.5, 0, 4.5]) {
      ctx.beginPath();
      ctx.moveTo(x, -56);
      ctx.lineTo(x, -39);
      ctx.stroke();
    }

    ctx.fillStyle = "rgba(255,220,140,0.8)";
    ctx.beginPath();
    ctx.ellipse(0, -47, 4.5, 7, 0, 0, PI2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,245,200,0.55)";
    circle(ctx, 0, -47, 2.2);
    ctx.restore();
  }

  function artDecor(d) {
    if (d.type === "bush") artBush(d);
    else if (d.type === "rock") artRock(d);
    else if (d.type === "lantern") artLantern(d);
    else if (d.type === "tree") artTree(elapsed);
    else if (d.type === "grass") artGrassClump(d);
  }

  function artGrassClump(d) {
    const s = d.s;
    ctx.save();
    ctx.scale(s, s);
    for (let i = 0; i < 14; i++) {
      const a = hash01(i * 4.1 + d.x) * 0.9 - 0.45;
      const h = 10 + hash01(i * 7.3 + d.y) * 20;
      ctx.strokeStyle = i % 3 === 0 ? "rgba(212,184,100,0.8)" : i % 3 === 1 ? "rgba(104,108,44,0.85)" : "rgba(78,86,38,0.75)";
      ctx.lineWidth = 1 + hash01(i * 2.7) * 1.2;
      ctx.beginPath();
      ctx.moveTo(a * 8, 0);
      ctx.quadraticCurveTo(a * 12, -h * 0.5, a * 16 + Math.sin(i) * 3, -h);
      ctx.stroke();
      if (i % 4 === 0) {
        ctx.fillStyle = "rgba(232,206,122,0.9)";
        ctx.beginPath();
        ctx.ellipse(a * 16 + Math.sin(i) * 3, -h, 1.8, 3.4, a, 0, PI2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function artPlayerFront(p) {
    const t = performance.now() / 1000;
    const bob = Math.sin(t * 3 + p.id) * 0.7;
    ctx.save();
    ctx.translate(0, bob);

    // 발
    ctx.fillStyle = "#2b2118";
    ctx.beginPath();
    ctx.ellipse(-6, -2, 5, 3, 0, 0, PI2);
    ctx.ellipse(6, -2, 5, 3, 0, 0, PI2);
    ctx.fill();

    // 치마
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.lineTo(14, 0);
    ctx.lineTo(9, -28);
    ctx.lineTo(-9, -28);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(58,36,18,0.5)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 1;
    for (let i = -8; i <= 8; i += 8) {
      ctx.beginPath();
      ctx.moveTo(i, -2);
      ctx.lineTo(i * 0.7, -26);
      ctx.stroke();
    }

    // 저고리
    ctx.fillStyle = p.color2;
    ctx.beginPath();
    ctx.ellipse(0, -34, 12, 10, 0, 0, PI2);
    ctx.fill();
    ctx.strokeStyle = "rgba(58,36,18,0.4)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = "#efe6d3";
    ctx.beginPath();
    ctx.moveTo(-10, -36);
    ctx.lineTo(0, -30);
    ctx.lineTo(10, -36);
    ctx.lineTo(8, -28);
    ctx.lineTo(-8, -28);
    ctx.closePath();
    ctx.fill();

    // 소매/팔
    ctx.strokeStyle = p.color2;
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-11, -34);
    ctx.lineTo(-16, -22);
    ctx.moveTo(11, -34);
    ctx.lineTo(16, -22);
    ctx.stroke();
    ctx.fillStyle = "#f0cda6";
    circle(ctx, -17, -20, 3);
    circle(ctx, 17, -20, 3);

    // 머리
    ctx.fillStyle = "#f0cda6";
    circle(ctx, 0, -48, 9);
    ctx.strokeStyle = "rgba(58,36,18,0.4)";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(0, -48, 9, 0, PI2);
    ctx.stroke();
    ctx.fillStyle = "#2a1c1a";
    ctx.beginPath();
    ctx.arc(0, -50, 9.5, Math.PI, PI2);
    ctx.fill();
    if (p.id === 1) {
      ctx.beginPath();
      ctx.ellipse(-9, -46, 4.5, 10, -0.35, 0, PI2);
      ctx.fill();
    }
    // 눈/입
    ctx.fillStyle = "#241714";
    circle(ctx, -3.4, -47, 1.2);
    circle(ctx, 3.4, -47, 1.2);
    ctx.strokeStyle = "rgba(130,70,60,0.8)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, -43, 2.6, 0.2, Math.PI - 0.2);
    ctx.stroke();

    ctx.restore();
  }

  function artTigerFront() {
    const t = tiger;
    const stunned = t.stunLeft > 0 || t.permaStun;
    const chasing = t.mode === "chase" && !stunned;
    ctx.save();

    // 꼬리
    ctx.strokeStyle = "#c1762a";
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-26, -24);
    ctx.quadraticCurveTo(-52, -36, -44, -62);
    ctx.stroke();
    ctx.strokeStyle = "#3d2409";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-47, -52);
    ctx.lineTo(-42, -60);
    ctx.stroke();

    // 뒷몸
    ctx.fillStyle = "#c97c2c";
    ctx.beginPath();
    ctx.ellipse(0, -24, 22, 18, 0, 0, PI2);
    ctx.fill();
    ctx.strokeStyle = "rgba(70,36,10,0.6)";
    ctx.lineWidth = 3;
    for (const sx of [-12, -2, 8]) {
      ctx.beginPath();
      ctx.moveTo(sx, -40);
      ctx.quadraticCurveTo(sx + 4, -24, sx, -8);
      ctx.stroke();
    }

    // 앞발
    ctx.fillStyle = "#c97c2c";
    ctx.beginPath();
    ctx.ellipse(-18, -4, 9, 5, 0, 0, PI2);
    ctx.ellipse(18, -4, 9, 5, 0, 0, PI2);
    ctx.fill();
    ctx.fillStyle = "#f2e6cc";
    for (const [x, y] of [[-24, -2], [-18, -1], [18, -1], [24, -2]]) {
      ctx.beginPath();
      ctx.moveTo(x - 1.5, y);
      ctx.lineTo(x + 1.5, y);
      ctx.lineTo(x, y + 5);
      ctx.closePath();
      ctx.fill();
    }

    // 머리
    const headY = -50;
    ctx.fillStyle = "#e09a44";
    circle(ctx, 0, headY, 18);

    // 귀
    ctx.fillStyle = "#c97c2c";
    ctx.beginPath();
    ctx.moveTo(-15, headY - 12);
    ctx.lineTo(-22, headY - 30);
    ctx.lineTo(-5, headY - 19);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(15, headY - 12);
    ctx.lineTo(22, headY - 30);
    ctx.lineTo(5, headY - 19);
    ctx.closePath();
    ctx.fill();

    // 줄무늬
    ctx.strokeStyle = "rgba(70,36,10,0.65)";
    ctx.lineWidth = 2;
    for (const sx of [-9, 0, 9]) {
      ctx.beginPath();
      ctx.moveTo(sx, headY - 16);
      ctx.quadraticCurveTo(sx + 3, headY - 10, sx, headY - 5);
      ctx.stroke();
    }

    // 눈
    if (stunned) {
      ctx.strokeStyle = "#3a2410";
      ctx.lineWidth = 2;
      for (const ex of [-7, 7]) {
        ctx.beginPath();
        ctx.moveTo(ex - 3, headY - 4);
        ctx.lineTo(ex + 3, headY + 2);
        ctx.moveTo(ex + 3, headY - 4);
        ctx.lineTo(ex - 3, headY + 2);
        ctx.stroke();
      }
    } else {
      const eyeGlow = ctx.createRadialGradient(0, headY - 1, 2, 0, headY - 1, 22);
      eyeGlow.addColorStop(0, chasing ? "rgba(255,120,40,0.35)" : "rgba(255,220,100,0.2)");
      eyeGlow.addColorStop(1, "rgba(255,120,40,0)");
      ctx.fillStyle = eyeGlow;
      ctx.beginPath();
      ctx.arc(0, headY - 1, 22, 0, PI2);
      ctx.fill();
      ctx.fillStyle = chasing ? "#ff8a4a" : "#ffdf6b";
      circle(ctx, -7, headY - 3, 3.4);
      circle(ctx, 7, headY - 3, 3.4);
      ctx.fillStyle = "#241408";
      circle(ctx, -7, headY - 3, 1.5);
      circle(ctx, 7, headY - 3, 1.5);
    }

    // 주둥이
    ctx.fillStyle = "#f4d6a0";
    ctx.beginPath();
    ctx.ellipse(0, headY + 8, 10, 7, 0, 0, PI2);
    ctx.fill();
    ctx.fillStyle = "#3a2114";
    circle(ctx, 0, headY + 4, 2.4);
    if (chasing) {
      ctx.fillStyle = "#3a1510";
      ctx.beginPath();
      ctx.ellipse(0, headY + 13, 6, 4.5, 0, 0, PI2);
      ctx.fill();
      ctx.fillStyle = "#f2e6cc";
      for (const tx of [-4, -1, 2, 5]) {
        ctx.beginPath();
        ctx.moveTo(tx, headY + 9);
        ctx.lineTo(tx + 1.6, headY + 9);
        ctx.lineTo(tx + 0.8, headY + 12);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      ctx.strokeStyle = "#3a2114";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, headY + 9, 4, 0.15, Math.PI - 0.15);
      ctx.stroke();
    }

    // 수염
    ctx.strokeStyle = "rgba(255,240,210,0.4)";
    ctx.lineWidth = 1;
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * 6, headY + 7);
      ctx.lineTo(dir * 20, headY + 3);
      ctx.moveTo(dir * 6, headY + 10);
      ctx.lineTo(dir * 20, headY + 12);
      ctx.stroke();
    }

    if (stunned) {
      for (let i = 0; i < 3; i++) {
        const a = elapsed * 4 + (i * PI2) / 3;
        ctx.fillStyle = "rgba(255,235,150,0.95)";
        circle(ctx, Math.cos(a) * 20, headY - 24 + Math.sin(a) * 5, 2.4);
      }
      if (t.permaStun) {
        ctx.textAlign = "center";
        ctx.font = `bold 10px ${FONT}`;
        ctx.fillStyle = "rgba(150,210,240,0.9)";
        ctx.fillText("Z", 18, headY - 22);
        ctx.fillText("z", 26, headY - 30);
        ctx.fillText("z", 33, headY - 37);
      }
    }

    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // 화면 효과 / HUD
  // ---------------------------------------------------------------------------
  function drawHorizonFog(viewX) {
    const g = ctx.createLinearGradient(0, HORIZON - 30, 0, HORIZON + 76);
    g.addColorStop(0, "rgba(246,228,188,0)");
    g.addColorStop(0.5, "rgba(238,218,176,0.16)");
    g.addColorStop(1, "rgba(200,172,128,0.1)");
    ctx.fillStyle = g;
    ctx.fillRect(viewX, HORIZON - 30, PANE_W, 108);
  }

  function drawPaneVignette(viewX) {
    const cx = viewX + PANE_W / 2;
    const g = ctx.createRadialGradient(cx, HORIZON, 120, cx, HORIZON, 430);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(0.68, "rgba(86,58,32,0.06)");
    g.addColorStop(1, "rgba(66,42,22,0.3)");
    ctx.fillStyle = g;
    ctx.fillRect(viewX, 0, PANE_W, H);
    ctx.fillStyle = "rgba(255,222,160,0.045)";
    ctx.fillRect(viewX, 0, PANE_W, H);
  }

  function drawDangerVignette(viewX, p) {
    if (p.hidden || p.caught) return;
    if (tiger.stunLeft > 0 || tiger.permaStun) return;
    const d = Math.hypot(tiger.x - p.x, tiger.y - p.y);
    if (d > DANGER_DIST) return;
    const a = (1 - d / DANGER_DIST) * (0.15 + 0.1 * Math.sin(elapsed * 7));
    const cx = viewX + PANE_W / 2;
    const g = ctx.createRadialGradient(cx, HORIZON, 80, cx, HORIZON, 330);
    g.addColorStop(0, "rgba(120,10,10,0)");
    g.addColorStop(0.65, `rgba(130,15,12,${a * 0.5})`);
    g.addColorStop(1, `rgba(150,20,15,${a})`);
    ctx.fillStyle = g;
    ctx.fillRect(viewX, 0, PANE_W, H);
  }

  function drawShoutPulse(viewX, p) {
    const since = SHOUT_COOLDOWN - p.shoutCd;
    if (since < 0 || since > 0.75) return;
    const pr = since / 0.75;
    ctx.save();
    ctx.strokeStyle = `rgba(255,205,110,${0.55 * (1 - pr)})`;
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 2; i++) {
      ctx.beginPath();
      ctx.arc(viewX + PANE_W / 2, HORIZON, 22 + i * 16 + pr * 100, 0, PI2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawCrosshair(viewX, p) {
    if (p.hidden) return;
    const cx = viewX + PANE_W / 2;
    const cy = HORIZON;
    ctx.save();
    ctx.strokeStyle = "rgba(58,40,22,0.55)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx - 7, cy);
    ctx.lineTo(cx - 2, cy);
    ctx.moveTo(cx + 2, cy);
    ctx.lineTo(cx + 7, cy);
    ctx.moveTo(cx, cy - 7);
    ctx.lineTo(cx, cy - 2);
    ctx.moveTo(cx, cy + 2);
    ctx.lineTo(cx, cy + 7);
    ctx.stroke();
    ctx.fillStyle = "rgba(58,40,22,0.45)";
    circle(ctx, cx, cy, 1.2);
    ctx.restore();
  }

  function drawWeaponView(viewX, p) {
    if (p.weapon <= 0 || p.hidden) return;
    const swing = p.attackAnim > 0 ? Math.sin((1 - p.attackAnim / 0.26) * Math.PI) : 0;
    const hx = viewX + PANE_W - 62;
    const hy = H - 104;

    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(-0.8 + swing * 1.45);

    // 소매/팔
    ctx.strokeStyle = p.color2;
    ctx.lineWidth = 17;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(18, 92);
    ctx.lineTo(0, 16);
    ctx.stroke();

    // 손
    ctx.fillStyle = "#f0cda6";
    circle(ctx, 0, 6, 10);

    // 자루
    ctx.strokeStyle = "#8a5f38";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, 8);
    ctx.lineTo(0, -50);
    ctx.stroke();
    ctx.strokeStyle = "rgba(60,38,18,0.5)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-1.6, 6);
    ctx.lineTo(-1.6, -48);
    ctx.stroke();

    // 도끼날
    ctx.fillStyle = "#c9d2db";
    ctx.beginPath();
    ctx.moveTo(-2, -52);
    ctx.lineTo(-16, -62);
    ctx.lineTo(-14, -40);
    ctx.lineTo(-2, -34);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#6c7782";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.beginPath();
    ctx.moveTo(-6, -55);
    ctx.lineTo(-12, -58);
    ctx.lineTo(-10, -50);
    ctx.closePath();
    ctx.fill();

    if (swing > 0) {
      ctx.strokeStyle = `rgba(255,240,190,${0.5 * swing})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 56, -1.2, 0.2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawHidePrompt(viewX, p) {
    if (p.hidden || p.caught || !p.nearProp) return;
    let text = `[${keyOf(p, "hide")}] ${p.nearProp.label}에 숨기`;
    let color = "#a8782c";
    if (p.hideCd > 0) {
      text = `숨기 ${p.hideCd.toFixed(1)}초 후 가능`;
      color = "#8a6a44";
    }
    const cx = viewX + PANE_W / 2;
    const cy = HORIZON + 64;
    ctx.save();
    ctx.textAlign = "center";
    ctx.font = `bold 12px ${FONT}`;
    const w = ctx.measureText(text).width + 26;
    fillRoundRect(ctx, cx - w / 2, cy - 13, w, 26, 9, "rgba(247,236,214,0.96)");
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.2;
    roundRectPath(ctx, cx - w / 2, cy - 13, w, 26, 9);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fillText(text, cx, cy + 4);
    ctx.restore();
  }

  function drawClawOverlay(viewX, p) {
    if (p.invuln <= INVULN_TIME - 0.4) return;
    const pr = 1 - (p.invuln - (INVULN_TIME - 0.4)) / 0.4;
    ctx.save();
    ctx.lineCap = "round";
    for (let i = 0; i < 3; i++) {
      const x = viewX + PANE_W * 0.22 + i * PANE_W * 0.2;
      ctx.strokeStyle = `rgba(255,60,40,${0.8 * (1 - pr)})`;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(x, H * 0.28);
      ctx.quadraticCurveTo(x + 42, H * 0.5, x + 22, H * 0.74);
      ctx.stroke();
      ctx.strokeStyle = `rgba(255,220,180,${0.5 * (1 - pr)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - 2, H * 0.3);
      ctx.quadraticCurveTo(x + 40, H * 0.5, x + 20, H * 0.72);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawHiddenOverlay(viewX, p) {
    if (!p.hidden) return;
    ctx.save();
    ctx.fillStyle = "rgba(34,24,15,0.62)";
    ctx.fillRect(viewX, 0, PANE_W, H);
    ctx.textAlign = "center";
    ctx.fillStyle = "#f2e7d0";
    ctx.font = `bold 16px ${FONT}`;
    ctx.fillText(`숨는 중 ${Math.max(0, p.hideLeft).toFixed(1)}초`, viewX + PANE_W / 2, HORIZON - 12);
    ctx.fillStyle = "rgba(238,225,199,0.8)";
    ctx.font = `11px ${FONT}`;
    ctx.fillText("다시 누르면 숨기 해제", viewX + PANE_W / 2, HORIZON + 12);
    ctx.restore();
  }

  function drawPaneHud(viewX, p, color) {
    const left = viewX + 12;
    ctx.save();

    ctx.font = `bold 12px ${FONT}`;
    const name = `${p.id}P · ${p.id === 1 ? "누나" : "동생"}`;
    const tw = ctx.measureText(name).width;
    roundRectPath(ctx, left, 10, tw + 30, 24, 12);
    ctx.fillStyle = "rgba(247,236,214,0.94)";
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = color;
    circle(ctx, left + 12, 22, 3.6);
    ctx.fillStyle = PAL.ink;
    ctx.textAlign = "left";
    ctx.fillText(name, left + 21, 26.5);

    for (let i = 0; i < MAX_HP; i++) {
      const hx = left + 8 + i * 17;
      const hy = 42;
      heartPath(ctx, hx, hy, 13);
      if (i < p.hp) {
        ctx.fillStyle = "#b34a3a";
        ctx.fill();
      } else {
        ctx.fillStyle = "rgba(247,236,214,0.55)";
        ctx.fill();
        ctx.strokeStyle = "rgba(96,66,40,0.35)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    drawAxeIcon(left + 58, 49, 0.85);
    ctx.fillStyle = PAL.ink;
    ctx.font = `11px ${FONT}`;
    ctx.textAlign = "left";
    ctx.fillText(`도끼 ×${p.weapon}`, left + 68, 52);
    ctx.fillStyle = PAL.inkSoft;
    ctx.font = `9.5px ${FONT}`;
    ctx.fillText(keyOf(p, "move"), left, 72);

    drawCompass(viewX, p);

    const bx = viewX + 10;
    const by = H - 72;
    const bw = PANE_W - 20;
    ctx.shadowColor = "rgba(70,45,25,0.25)";
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 3;
    fillRoundRect(ctx, bx, by, bw, 62, 9, "rgba(247,236,214,0.95)");
    ctx.shadowColor = "rgba(0,0,0,0)";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = "rgba(107,74,44,0.6)";
    ctx.lineWidth = 1.3;
    roundRectPath(ctx, bx, by, bw, 62, 9);
    ctx.stroke();

    const rows = [
      {
        y: by + 18,
        label: `소리치기 ${keyOf(p, "shout")}`,
        value: p.shoutCd > 0 ? `${p.shoutCd.toFixed(1)}초` : "준비",
        color: p.shoutCd > 0 ? "#8a6a44" : "#6f7f3d",
      },
      {
        y: by + 35,
        label: `숨기 ${keyOf(p, "hide")}`,
        value: p.hidden ? `숨는 중 ${Math.max(0, p.hideLeft).toFixed(1)}초` : p.hideCd > 0 ? `${p.hideCd.toFixed(1)}초` : "준비",
        color: p.hidden ? "#5b7884" : p.hideCd > 0 ? "#8a6a44" : "#6f7f3d",
      },
      {
        y: by + 52,
        label: `공격 ${keyOf(p, "attack")}`,
        value:
          p.weapon <= 0
            ? "무기 없음"
            : p.attackCd > 0
            ? `대기 ${p.attackCd.toFixed(1)}초`
            : `도끼 ×${p.weapon}`,
        color: p.weapon <= 0 ? "#8a5a44" : p.attackCd > 0 ? "#8a6a44" : "#a8782c",
      },
    ];

    ctx.textAlign = "left";
    ctx.font = `10.5px ${FONT}`;
    for (const row of rows) {
      ctx.fillStyle = "rgba(59,42,24,0.85)";
      ctx.fillText(row.label, bx + 10, row.y);
      ctx.textAlign = "right";
      ctx.fillStyle = row.color;
      ctx.fillText(row.value, bx + bw - 10, row.y);
      ctx.textAlign = "left";
    }
    ctx.restore();
  }

  function drawCompass(viewX, p) {
    const cx = viewX + PANE_W / 2;
    const cy = 62;
    const r = 20;
    ctx.save();
    ctx.fillStyle = "rgba(247,236,214,0.88)";
    circle(ctx, cx, cy, r);
    ctx.strokeStyle = "rgba(107,74,44,0.55)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, PI2);
    ctx.stroke();
    ctx.fillStyle = "rgba(107,74,44,0.6)";
    ctx.fillRect(cx - 0.5, cy - r + 3, 1, 4);

    const mark = (wx, wy, fn) => {
      const bearing = Math.atan2(wy - p.y, wx - p.x) - p.viewYaw;
      const rr = r * 0.62;
      fn(cx + Math.cos(bearing - Math.PI / 2) * rr, cy + Math.sin(bearing - Math.PI / 2) * rr);
    };

    mark(rope.x, rope.y, (x, y) => {
      ctx.fillStyle = tiger.permaStun ? "#b8862c" : "#8a7a55";
      ctx.beginPath();
      ctx.moveTo(x, y - 4.5);
      ctx.lineTo(x + 3.5, y + 2.5);
      ctx.lineTo(x - 3.5, y + 2.5);
      ctx.closePath();
      ctx.fill();
    });

    if (tiger) {
      mark(tiger.x, tiger.y, (x, y) => {
        ctx.fillStyle = tiger.stunLeft > 0 || tiger.permaStun ? "#5b7884" : "#a85a3a";
        circle(ctx, x, y, 3.2);
      });
    }

    const ropeDist = Math.hypot(rope.x - p.x, rope.y - p.y);
    ctx.textAlign = "center";
    ctx.font = `8px ${FONT}`;
    ctx.fillStyle = tiger.permaStun ? "rgba(154,106,36,0.9)" : "rgba(84,60,38,0.82)";
    ctx.fillText(
      tiger.permaStun ? `동아줄 ${Math.round(ropeDist / 40)}m` : "동아줄 봉인",
      cx,
      cy + r + 10
    );
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // 중앙 지도 / 상태 패널
  // ---------------------------------------------------------------------------
  function drawCenterColumn() {
    ctx.save();
    ctx.fillStyle = "#ead7b1";
    ctx.fillRect(CENTER_X, 0, CENTER_W, H);

    // 종이 질감 결
    for (let i = 0; i < 26; i++) {
      ctx.strokeStyle = `rgba(130,96,58,${0.02 + hash01(i * 3.7) * 0.03})`;
      ctx.lineWidth = 1;
      const yy = hash01(i * 5.1) * H;
      ctx.beginPath();
      ctx.moveTo(CENTER_X + 4, yy);
      ctx.lineTo(CENTER_X + CENTER_W - 4, yy + 2);
      ctx.stroke();
    }

    ctx.strokeStyle = "rgba(107,74,44,0.45)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(CENTER_X + 0.5, 0);
    ctx.lineTo(CENTER_X + 0.5, H);
    ctx.moveTo(CENTER_X + CENTER_W - 0.5, 0);
    ctx.lineTo(CENTER_X + CENTER_W - 0.5, H);
    ctx.stroke();
    ctx.strokeStyle = "rgba(168,58,42,0.18)";
    ctx.beginPath();
    ctx.moveTo(CENTER_X + 3.5, 0);
    ctx.lineTo(CENTER_X + 3.5, H);
    ctx.moveTo(CENTER_X + CENTER_W - 3.5, 0);
    ctx.lineTo(CENTER_X + CENTER_W - 3.5, H);
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.font = `bold 13px ${FONT}`;
    ctx.fillStyle = PAL.red;
    ctx.fillText("마을 지도", CENTER_X + CENTER_W / 2, 28);

    drawMinimap();

    const cx = CENTER_X + CENTER_W / 2;
    const mx = CENTER_X + 14;
    let y = 202;

    ctx.font = `bold 23px ${FONT}`;
    ctx.fillStyle = PAL.ink;
    ctx.fillText(formatTime(elapsed), cx, y);
    y += 24;
    ctx.font = `12px ${FONT}`;
    const ropeCountNow = players.filter(
      (p) => !p.caught && Math.hypot(p.x - rope.x, p.y - rope.y) < ROPE_RADIUS
    ).length;
    if (tiger.permaStun) {
      ctx.fillStyle = "#a8782c";
      ctx.fillText(`동아줄 활성화 ${ropeCountNow} / 2`, cx, y);
    } else {
      ctx.fillStyle = "#8a6a44";
      ctx.fillText("동아줄 · 봉인", cx, y);
    }

    y += 20;
    ctx.strokeStyle = "rgba(107,74,44,0.25)";
    ctx.beginPath();
    ctx.moveTo(mx, y);
    ctx.lineTo(mx + CENTER_W - 28, y);
    ctx.stroke();

    y += 24;
    const activeSongs = items.filter((i) => i.active).length;
    drawSongpyeonIcon(mx + 6, y - 4, 0.65, "heal");
    ctx.textAlign = "left";
    ctx.font = `11px ${FONT}`;
    ctx.fillStyle = PAL.ink;
    ctx.fillText(`송편 ${activeSongs}개`, mx + 18, y);

    y += 22;
    ctx.fillStyle = PAL.ink;
    ctx.fillText("호랑이 체력", mx, y);
    ctx.textAlign = "right";
    const down = tiger.stunLeft > 0 || tiger.permaStun;
    ctx.fillStyle = down ? "#5b7884" : "#a83a2a";
    ctx.font = `10px ${FONT}`;
    ctx.fillText(
      tiger.permaStun ? "영구 기절" : tiger.stunLeft > 0 ? "기절" : `${tiger.hp} / ${tiger.maxHp}`,
      mx + CENTER_W - 28,
      y
    );
    ctx.textAlign = "left";
    const hpBarW = CENTER_W - 34;
    fillRoundRect(ctx, mx, y + 7, hpBarW, 6, 3, "rgba(96,66,40,0.2)");
    fillRoundRect(
      ctx,
      mx,
      y + 7,
      Math.max(0, hpBarW * (tiger.hp / tiger.maxHp)),
      6,
      3,
      down ? "#5b7884" : "#b34a3a"
    );
    y += 24;

    ctx.fillStyle = PAL.ink;
    ctx.font = `11px ${FONT}`;
    ctx.fillText("호랑이 속도", mx, y);
    const stage = 1 + Math.round((tiger.speed - TIGER_BASE_SPEED) / TIGER_SPEED_STEP);
    ctx.textAlign = "right";
    ctx.fillStyle = "#a8782c";
    ctx.font = `10px ${FONT}`;
    ctx.fillText(`${stage}단계`, mx + CENTER_W - 28, y);
    ctx.textAlign = "left";
    ctx.fillStyle = PAL.ink;
    const ratio = (tiger.speed - TIGER_BASE_SPEED) / (TIGER_MAX_SPEED - TIGER_BASE_SPEED);
    const barW = CENTER_W - 34;
    fillRoundRect(ctx, mx, y + 7, barW, 6, 3, "rgba(96,66,40,0.2)");
    fillRoundRect(ctx, mx, y + 7, Math.max(4, barW * clamp(ratio, 0, 1)), 6, 3, "#b8862c");
    y += 26;

    ctx.font = `11px ${FONT}`;
    let st;
    let stColor = PAL.inkSoft;
    if (tiger.permaStun) {
      st = "영구 기절 · 동아줄 활성화";
      stColor = "#9a6a24";
    } else if (tiger.stunLeft > 0) {
      st = `기절 중 ${tiger.stunLeft.toFixed(1)}초`;
      stColor = "#5b7884";
    } else if (taunt) {
      st = `${taunt.player.label}에게 유인됨`;
      stColor = "#a8782c";
    } else if (tiger.mode === "chase") {
      st = `${tiger.targetLabel} 추격 중`;
      stColor = "#a83a2a";
    } else {
      st = "배회 중";
    }
    drawWrappedText(st, mx, y, CENTER_W - 28, 15, stColor);

    y = 392;
    ctx.fillStyle = PAL.inkSoft;
    ctx.font = `9px ${FONT}`;
    ctx.textAlign = "left";
    ctx.fillText("흰 송편 = 체력 회복", mx, y);
    ctx.fillText("분홍 송편 = 도끼 획득", mx, y + 13);

    ctx.fillStyle = PAL.red;
    ctx.font = `bold 10px ${FONT}`;
    ctx.fillText("게임 방법", mx, 430);
    ctx.font = `9px ${FONT}`;
    ctx.fillStyle = PAL.inkSoft;
    ctx.fillText("① 송편으로 체력·도끼", mx, 447);
    ctx.fillText("② 도끼로 호랑이 영구 기절", mx, 461);
    ctx.fillText("③ 동아줄 활성화 후 둘 다 도착", mx, 475);

    let ly = 500;
    ctx.fillStyle = "#b9555f";
    circle(ctx, mx + 4, ly - 3, 3.4);
    ctx.fillStyle = PAL.inkSoft;
    ctx.fillText("1P", mx + 12, ly);
    ctx.fillStyle = "#5b7884";
    circle(ctx, mx + 48, ly - 3, 3.4);
    ctx.fillStyle = PAL.inkSoft;
    ctx.fillText("2P", mx + 56, ly);
    ctx.fillStyle = "#a85a3a";
    circle(ctx, mx + 92, ly - 3, 3.4);
    ctx.fillStyle = PAL.inkSoft;
    ctx.fillText("호랑이", mx + 100, ly);

    ctx.fillStyle = "#a8782c";
    ctx.fillText("◆ 동아줄", mx, ly + 16);
    ctx.fillStyle = PAL.ink;
    ctx.fillText("● 송편", mx + 70, ly + 16);

    ctx.restore();
  }

  function drawMinimap() {
    const mx = CENTER_X + 14;
    const my = 44;
    const mw = CENTER_W - 28;
    const mh = mw * 0.75;
    const sx = mw / W;
    const sy = mh / H;

    fillRoundRect(ctx, mx, my, mw, mh, 4, "#b5a36f");
    ctx.strokeStyle = "rgba(96,66,40,0.7)";
    ctx.lineWidth = 1.4;
    roundRectPath(ctx, mx, my, mw, mh, 4);
    ctx.stroke();

    ctx.fillStyle = "#7f6244";
    for (const w of walls) {
      ctx.fillRect(mx + w.c * TILE * sx, my + w.r * TILE * sy, TILE * sx + 0.5, TILE * sy + 0.5);
    }

    ctx.fillStyle = "rgba(107,90,50,0.6)";
    for (const prop of props) {
      ctx.fillRect(mx + prop.x * sx - 1.6, my + prop.y * sy - 1.6, 3.2, 3.2);
    }

    for (const item of items) {
      if (!item.active) continue;
      ctx.fillStyle = item.type === "weapon" ? "#c96a86" : "#f2e7c8";
      ctx.beginPath();
      ctx.arc(mx + item.x * sx, my + item.y * sy, 2, 0, PI2);
      ctx.fill();
    }

    ctx.fillStyle = tiger.permaStun ? "#b8862c" : "#8a7a55";
    const rx = mx + rope.x * sx;
    const ry = my + rope.y * sy;
    ctx.beginPath();
    ctx.moveTo(rx, ry - 3.5);
    ctx.lineTo(rx + 3.5, ry);
    ctx.lineTo(rx, ry + 3.5);
    ctx.lineTo(rx - 3.5, ry);
    ctx.closePath();
    ctx.fill();
    if (!tiger.permaStun) {
      ctx.strokeStyle = "rgba(80,58,36,0.55)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(rx, ry, 5, 0.2, Math.PI - 0.2);
      ctx.stroke();
    }

    // 각 플레이어의 시야 부채꼴
    for (const p of players) {
      const wx = mx + p.x * sx;
      const wy = my + p.y * sy;
      ctx.fillStyle = p.id === 1 ? "rgba(185,85,95,0.22)" : "rgba(91,120,132,0.22)";
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      for (const a of [p.viewYaw - FOV / 2, p.viewYaw + FOV / 2]) {
        ctx.lineTo(wx + Math.cos(a) * 46 * sx, wy + Math.sin(a) * 46 * sy);
      }
      ctx.closePath();
      ctx.fill();
    }

    for (const p of players) {
      const wx = mx + p.x * sx;
      const wy = my + p.y * sy;
      ctx.strokeStyle = "rgba(72,50,28,0.65)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.lineTo(wx + Math.cos(p.viewYaw) * 7, wy + Math.sin(p.viewYaw) * 7);
      ctx.stroke();
      ctx.fillStyle = p.id === 1 ? "#b9555f" : "#5b7884";
      circle(ctx, wx, wy, 3.4);
      ctx.strokeStyle = "rgba(247,236,214,0.9)";
      ctx.beginPath();
      ctx.arc(wx, wy, 3.4, 0, PI2);
      ctx.stroke();
    }

    const tx = mx + tiger.x * sx;
    const ty = my + tiger.y * sy;
    ctx.fillStyle = tiger.stunLeft > 0 || tiger.permaStun ? "#5b7884" : "#a85a3a";
    ctx.beginPath();
    ctx.moveTo(tx, ty - 4.2);
    ctx.lineTo(tx + 4, ty);
    ctx.lineTo(tx, ty + 4.2);
    ctx.lineTo(tx - 4, ty);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(74,48,26,0.9)";
    ctx.stroke();
  }

  function drawSongpyeonIcon(x, y, scale, type) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    const color = type === "weapon" ? "#f08ab0" : "#eee8d2";
    ctx.beginPath();
    ctx.arc(0, 0, 8, Math.PI, 0);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = "rgba(120,95,60,0.6)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = "rgba(120,85,50,0.55)";
    circle(ctx, -3, -3, 0.9);
    circle(ctx, 2, -4, 0.9);
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // 스토리 화면
  // ---------------------------------------------------------------------------
  function drawStory() {
    const t = storyTime;
    const zoom = 1.02 + Math.sin(t * 0.55) * 0.008;
    storySceneZoom = zoom;

    ctx.fillStyle = "#06070d";
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-W / 2, -H / 2);

    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#bda6a1");
    sky.addColorStop(0.35, "#dcc4ab");
    sky.addColorStop(0.62, "#edd5ac");
    sky.addColorStop(1, "#e3c896");
    ctx.fillStyle = sky;
    ctx.fillRect(-20, -20, W + 40, H + 40);

    drawStoryClouds(t);

    // 해와 달 (동화책 표지 모티프)
    ctx.save();
    const halo = ctx.createRadialGradient(790, 128, 20, 790, 128, 150);
    halo.addColorStop(0, "rgba(255,226,150,0.55)");
    halo.addColorStop(1, "rgba(255,226,150,0)");
    ctx.fillStyle = halo;
    ctx.fillRect(620, 0, 340, 320);
    ctx.fillStyle = "#f4d374";
    circle(ctx, 790, 128, 48);
    ctx.fillStyle = "rgba(255,244,205,0.55)";
    circle(ctx, 780, 116, 36);
    ctx.fillStyle = "rgba(190,110,70,0.18)";
    circle(ctx, 804, 144, 18);
    ctx.fillStyle = "rgba(242,232,210,0.85)";
    circle(ctx, 690, 84, 22);
    ctx.fillStyle = "rgba(220,196,171,0.95)";
    circle(ctx, 679, 78, 20);
    ctx.restore();

    drawStoryMountains(t);
    drawStoryField(t);
    drawStoryPath(t);

    // 한옥과 인물
    drawHanok();
    drawTigerMother(272, 612, t);
    drawKid(654, 520, "#c65a63", t, false);
    drawKid(704, 520, "#6c8fa0", t, true);
    drawStoneFence(600, 540, 200, 62);
    drawLantern(360, 330, t);

    if (storyStep < 4) {
      drawStoryDoor();
    } else if (storyStep === 4) {
      drawStoryPawScene(t);
    } else {
      drawStoryBreak();
    }

    drawForegroundGrass(t);
    drawStoryFireflies(t);
    drawStoryLeaves(t);

    ctx.restore();

    drawStoryUI(t);
    drawPaperOverlay(0.3);
    drawBookFrame(12);
  }

  function sceneToScreenPoint(x, y) {
    const z = storySceneZoom;
    return { x: (x - W / 2) * z + W / 2, y: (y - H / 2) * z + H / 2 };
  }

  function drawStoryClouds(t) {
    ctx.save();
    for (let i = 0; i < 6; i++) {
      const x = ((t * 6 + i * 220) % (W + 420)) - 210;
      const y = 58 + i * 30;
      ctx.fillStyle = `rgba(248,236,214,${0.22 + (i % 2) * 0.06})`;
      for (let j = 0; j < 4; j++) {
        ctx.beginPath();
        ctx.ellipse(x + j * 62, y + Math.sin(i + j) * 7, 62, 16, 0, 0, PI2);
        ctx.fill();
      }
      ctx.fillStyle = "rgba(154,122,126,0.08)";
      for (let j = 0; j < 3; j++) {
        ctx.beginPath();
        ctx.ellipse(x + 40 + j * 50, y + 12, 45, 8, 0, 0, PI2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawStoryMountains(t) {
    const layers = [
      { base: 372, amp: 58, color: "rgba(135,99,110,0.5)", off: 0, freq: 0.0075 },
      { base: 402, amp: 46, color: "rgba(158,120,123,0.66)", off: 170, freq: 0.0095 },
      { base: 428, amp: 34, color: "rgba(178,144,132,0.76)", off: 330, freq: 0.012 },
    ];
    for (const layer of layers) {
      ctx.fillStyle = layer.color;
      ctx.beginPath();
      ctx.moveTo(-20, layer.base + 30);
      for (let x = -20; x <= W + 20; x += 18) {
        const wobble =
          0.5 +
          0.5 * Math.sin((x + layer.off) * layer.freq) +
          0.28 * Math.sin((x + layer.off) * layer.freq * 2.3 + 1.2);
        const y = layer.base + 30 - layer.amp * (0.35 + 0.65 * clamp(wobble, 0, 1));
        ctx.lineTo(x, y);
      }
      ctx.lineTo(W + 20, H);
      ctx.lineTo(-20, H);
      ctx.closePath();
      ctx.fill();
    }

    // 산허리 안개
    const haze = ctx.createLinearGradient(0, 380, 0, 470);
    haze.addColorStop(0, "rgba(244,228,200,0)");
    haze.addColorStop(0.7, "rgba(244,228,200,0.2)");
    haze.addColorStop(1, "rgba(244,228,200,0)");
    ctx.fillStyle = haze;
    ctx.fillRect(-20, 380, W + 40, 90);
  }

  function drawStoryField(t) {
    const g = ctx.createLinearGradient(0, 440, 0, H);
    g.addColorStop(0, "#bdb05c");
    g.addColorStop(0.35, "#ad9f4f");
    g.addColorStop(0.75, "#9b9748");
    g.addColorStop(1, "#858a3f");
    ctx.fillStyle = g;
    ctx.fillRect(-20, 438, W + 40, H - 430);

    for (let i = 0; i < 220; i++) {
      const x = -20 + hash01(i * 4.1) * (W + 40);
      const y = 452 + hash01(i * 7.7) * 268;
      const len = 5 + hash01(i * 9.3) * 16;
      const tones = ["rgba(90,94,42,0.28)", "rgba(201,177,95,0.32)", "rgba(120,112,48,0.22)"];
      ctx.strokeStyle = tones[i % tones.length];
      ctx.lineWidth = 1 + hash01(i * 3.3);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 3, y - len * 0.5, x + 1 + Math.sin(t * 0.6 + i) * 3, y - len);
      ctx.stroke();
    }

    // 옅은 황금빛 패치
    for (let i = 0; i < 26; i++) {
      const x = -20 + hash01(i * 6.7) * (W + 40);
      const y = 470 + hash01(i * 8.1) * 220;
      const rx = 24 + hash01(i * 2.9) * 70;
      const ry = 8 + hash01(i * 5.3) * 22;
      ctx.fillStyle = "rgba(218,190,106,0.12)";
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, PI2);
      ctx.fill();
    }
  }

  function drawStoryPath(t) {
    ctx.save();
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(152,118,78,0.4)";
    ctx.lineWidth = 104;
    ctx.beginPath();
    ctx.moveTo(482, 618);
    ctx.bezierCurveTo(438, 676, 320, 700, 120, 742);
    ctx.stroke();
    ctx.strokeStyle = "rgba(198,158,105,0.5)";
    ctx.lineWidth = 82;
    ctx.stroke();
    ctx.strokeStyle = "rgba(222,188,137,0.32)";
    ctx.lineWidth = 44;
    ctx.stroke();
    ctx.restore();
  }

  function drawForegroundGrass(t) {
    for (let i = 0; i < 90; i++) {
      const x = hash01(i * 5.7) * (W + 20) - 10;
      const y = 690 + hash01(i * 8.9) * 40;
      const h = 12 + hash01(i * 3.1) * 42;
      const sway = Math.sin(t * 0.8 + i) * 4;
      ctx.strokeStyle = i % 4 === 0 ? "rgba(201,176,95,0.6)" : "rgba(78,82,36,0.65)";
      ctx.lineWidth = 1.2 + hash01(i * 4.4);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + sway * 0.5, y - h * 0.55, x + sway, y - h);
      ctx.stroke();
      if (i % 9 === 0) {
        ctx.fillStyle = "rgba(228,203,124,0.6)";
        ctx.beginPath();
        ctx.ellipse(x + sway, y - h, 2.2, 4.2, -0.2, 0, PI2);
        ctx.fill();
      }
    }
  }

  function drawStoryFireflies(t) {
    for (let i = 0; i < 9; i++) {
      const bx = 120 + hash01(i * 7.3) * 760;
      const by = 470 + hash01(i * 9.1) * 130;
      const x = bx + Math.sin(t * 0.8 + i) * 18;
      const y = by + Math.cos(t * 1.1 + i * 1.7) * 10;
      const pulse = 0.45 + 0.55 * Math.abs(Math.sin(t * 2 + i));
      const glow = ctx.createRadialGradient(x, y, 1, x, y, 10);
      glow.addColorStop(0, `rgba(255,215,120,${0.28 * pulse})`);
      glow.addColorStop(1, "rgba(255,215,120,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, 10, 0, PI2);
      ctx.fill();
      ctx.fillStyle = `rgba(255,235,160,${0.8 * pulse})`;
      circle(ctx, x, y, 1.6);
    }
  }

  function drawStoryLeaves(t) {
    for (let i = 0; i < 7; i++) {
      const x = ((i * 150 + t * 16) % (W + 80)) - 40;
      const y = 300 + ((i * 70 + t * 9) % 260);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(t * 0.8 + i);
      ctx.fillStyle = `rgba(150,120,80,${0.18 + (i % 3) * 0.05})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, 4.5, 2, 0, 0, PI2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawStoryUI(t) {
    // 따뜻한 수채화 비네트
    const v = ctx.createRadialGradient(W / 2, H * 0.44, 200, W / 2, H * 0.5, 650);
    v.addColorStop(0, "rgba(0,0,0,0)");
    v.addColorStop(0.72, "rgba(80,52,32,0.08)");
    v.addColorStop(1, "rgba(58,36,20,0.34)");
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);

    if (storyStep < 5) {
      const title = "해와 달이 된 오누이";
      ctx.textAlign = "center";
      ctx.font = `bold 30px ${FONT}`;
      const tw = ctx.measureText(title).width;
      const tx = W / 2;

      // 해와 달 장식
      ctx.save();
      ctx.fillStyle = "#f4d374";
      circle(ctx, tx - tw / 2 - 26, 50, 9);
      ctx.fillStyle = "rgba(255,244,205,0.6)";
      circle(ctx, tx - tw / 2 - 29, 47, 5);
      ctx.fillStyle = "#f4ecd8";
      circle(ctx, tx + tw / 2 + 28, 50, 11);
      ctx.fillStyle = "rgba(221,197,171,0.98)";
      circle(ctx, tx + tw / 2 + 34, 45, 10);
      ctx.restore();

      ctx.save();
      ctx.shadowColor = "rgba(248,236,210,0.95)";
      ctx.shadowBlur = 10;
      ctx.fillStyle = PAL.red;
      ctx.fillText(title, tx, 62);
      ctx.restore();

      ctx.font = `12px ${FONT}`;
      ctx.fillStyle = PAL.inkSoft;
      ctx.fillText("한국 전래동화 · 두 남매의 숨바꼭질", tx, 84);

      // 붓으로 그은 듯한 밑줄
      ctx.strokeStyle = "rgba(168,58,42,0.55)";
      ctx.lineCap = "round";
      for (let i = 0; i < 3; i++) {
        ctx.lineWidth = 2.4 - i * 0.5;
        ctx.beginPath();
        ctx.moveTo(tx - tw / 2 + 8 + i * 2, 94 + i * 1.6);
        ctx.quadraticCurveTo(tx, 98 + i * 1.6, tx + tw / 2 - 8 - i * 2, 93 + i * 1.6);
        ctx.stroke();
      }
    }

    if (storyStep < 4) {
      drawDialogueBox();
    } else if (storyStep === 4) {
      drawStoryClickPrompt(t);
    }
  }

  function drawStoryClickPrompt(t) {
    if (!storyPawBox) return;
    const hover = pointInRect(mouse, storyPawBox);
    ctx.save();
    const bx = 220;
    const by = 618;
    const bw = W - 440;
    fillRoundRect(ctx, bx, by, bw, 48, 10, "rgba(247,236,214,0.96)");
    ctx.strokeStyle = hover ? "rgba(168,58,42,0.85)" : "rgba(107,74,44,0.6)";
    ctx.lineWidth = 1.6;
    roundRectPath(ctx, bx, by, bw, 48, 10);
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = hover ? PAL.red : PAL.ink;
    ctx.font = `bold 14px ${FONT}`;
    ctx.fillText("호랑이의 손이 문틈으로 나왔다 — 손을 클릭하면 게임이 시작된다", W / 2, by + 22);
    ctx.font = `10px ${FONT}`;
    ctx.fillStyle = PAL.inkSoft;
    ctx.fillText(hover ? "지금 클릭!" : "손 위에 마우스를 올려 보세요", W / 2, by + 38);
    ctx.restore();
  }

  function drawStoryPawScene(t) {
    drawStoryDoor();

    const dx = 392;
    const dy = 268;
    const dw = 176;
    const dh = 332;
    const hx = dx + dw * 0.72;
    const hy = dy + dh * 0.47;

    storyTornHole(hx, hy, 42);

    // 문틈으로 나오는 손
    drawBurstPaw(hx, hy + 66, 0.78, 0);

    // 화면 좌표 기준 클릭 박스
    const center = sceneToScreenPoint(hx, hy + 49);
    const z = storySceneZoom;
    storyPawBox = {
      x: center.x - 60 * z,
      y: center.y - 66 * z,
      w: 120 * z,
      h: 124 * z,
    };

    // 문틈 아래로 훤한 빛
    const glow = ctx.createRadialGradient(hx, hy + 10, 2, hx, hy + 10, 70);
    glow.addColorStop(0, "rgba(255,190,110,0.16)");
    glow.addColorStop(1, "rgba(255,190,110,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(hx, hy + 10, 70, 0, PI2);
    ctx.fill();

    // 클릭 유도 링
    const pulse = 0.5 + 0.5 * Math.sin(t * 4.5);
    ctx.save();
    ctx.strokeStyle = `rgba(255,215,120,${0.3 + pulse * 0.45})`;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([7, 6]);
    ctx.lineDashOffset = -t * 18;
    ctx.beginPath();
    ctx.arc(hx, hy + 48, 58 + pulse * 4, 0, PI2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  function storyTornHole(x, y, base) {
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i <= 16; i++) {
      const a = (i / 16) * PI2;
      const rr = base * (0.8 + 0.2 * Math.sin(i * 2.6 + 1.2));
      const px = x + Math.cos(a) * rr;
      const py = y + Math.sin(a) * rr * 1.12;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = "#080604";
    ctx.fill();
    ctx.strokeStyle = "rgba(196,176,140,0.65)";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,220,150,0.12)";
    ctx.lineWidth = 10;
    ctx.stroke();
    ctx.restore();
  }

  function drawHanok() {
    // 돌기단
    ctx.fillStyle = "#8b7d66";
    ctx.fillRect(160, 586, 640, 18);
    ctx.fillStyle = "rgba(220,204,170,0.25)";
    ctx.fillRect(160, 586, 640, 4);

    // 흙벽
    ctx.fillStyle = "#c9b58c";
    ctx.fillRect(170, 250, 620, 340);
    ctx.fillStyle = "#e4d3ad";
    ctx.fillRect(186, 264, 588, 316);
    for (let i = 0; i < 90; i++) {
      const x = 190 + hash01(i * 3.7) * 580;
      const y = 270 + hash01(i * 6.3) * 300;
      ctx.fillStyle =
        i % 3 === 0 ? "rgba(255,244,214,0.16)" : i % 3 === 1 ? "rgba(160,128,86,0.08)" : "rgba(110,88,58,0.06)";
      ctx.beginPath();
      ctx.ellipse(x, y, 8 + hash01(i * 6.1) * 26, 3 + hash01(i * 4.9) * 9, 0, 0, PI2);
      ctx.fill();
    }

    // 나무 기둥과 들보
    ctx.fillStyle = "#5f4229";
    ctx.fillRect(204, 250, 16, 340);
    ctx.fillRect(386, 250, 11, 340);
    ctx.fillRect(570, 250, 11, 340);
    ctx.fillRect(744, 250, 16, 340);
    ctx.fillRect(170, 250, 620, 15);
    ctx.fillRect(170, 556, 620, 32);
    ctx.fillStyle = "rgba(255,235,200,0.12)";
    ctx.fillRect(204, 250, 4, 340);
    ctx.fillRect(744, 250, 4, 340);

    // 짚지붕
    ctx.fillStyle = "#a57a3e";
    ctx.beginPath();
    ctx.moveTo(122, 272);
    ctx.lineTo(178, 168);
    ctx.quadraticCurveTo(480, 142, 782, 168);
    ctx.lineTo(838, 272);
    ctx.quadraticCurveTo(480, 300, 122, 272);
    ctx.closePath();
    ctx.fill();
    // 지붕 결
    ctx.strokeStyle = "rgba(94,64,30,0.45)";
    ctx.lineWidth = 1.4;
    for (let x = 150; x < 810; x += 13) {
      ctx.beginPath();
      ctx.moveTo(x + (x - 480) * 0.12, 174);
      ctx.quadraticCurveTo(x + (x - 480) * 0.05, 230, x - (x - 480) * 0.04, 288);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(226,188,120,0.35)";
    ctx.lineWidth = 2;
    for (let x = 146; x < 812; x += 27) {
      ctx.beginPath();
      ctx.moveTo(x + (x - 480) * 0.1, 180);
      ctx.quadraticCurveTo(x + 2, 230, x - 2, 282);
      ctx.stroke();
    }
    // 용마루와 처마
    ctx.strokeStyle = "#7a5730";
    ctx.lineWidth = 10;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(178, 168);
    ctx.quadraticCurveTo(480, 144, 782, 168);
    ctx.stroke();
    ctx.strokeStyle = "rgba(90,62,32,0.55)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(130, 272);
    ctx.quadraticCurveTo(480, 296, 830, 272);
    ctx.stroke();
    ctx.fillStyle = "rgba(70,48,26,0.25)";
    ctx.beginPath();
    ctx.moveTo(180, 264);
    ctx.quadraticCurveTo(480, 286, 780, 264);
    ctx.lineTo(780, 276);
    ctx.quadraticCurveTo(480, 300, 180, 276);
    ctx.closePath();
    ctx.fill();

    // 창문 (왼쪽)
    drawWindow(250, 320, 100, 120);
  }

  function drawWindow(x, y, w, h) {
    ctx.fillStyle = "#d9c9a1";
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = "rgba(92,64,38,0.65)";
    ctx.lineWidth = 1.5;
    for (let i = x + 16; i < x + w; i += 18) {
      ctx.beginPath();
      ctx.moveTo(i, y);
      ctx.lineTo(i, y + h);
      ctx.stroke();
    }
    for (let j = y + 18; j < y + h; j += 20) {
      ctx.beginPath();
      ctx.moveTo(x, j);
      ctx.lineTo(x + w, j);
      ctx.stroke();
    }
    ctx.strokeStyle = "#6f4c29";
    ctx.lineWidth = 5;
    ctx.strokeRect(x, y, w, h);
  }

  function drawStoryDoor() {
    const dx = 392;
    const dy = 268;
    const dw = 176;
    const dh = 332;

    ctx.fillStyle = "#3a2a1c";
    ctx.fillRect(dx - 12, dy - 12, dw + 24, dh + 24);

    for (let i = 0; i < 2; i++) {
      const px = dx + 6 + i * (dw / 2);
      const pw = dw / 2 - 8;
      drawDoorPanel(px, dy + 6, pw, dh - 12);
    }

    ctx.fillStyle = "rgba(20,12,5,0.65)";
    ctx.fillRect(dx + dw / 2 - 2, dy + 6, 4, dh - 12);

    ctx.fillStyle = "#6b4a2a";
    circle(ctx, dx + dw / 2 - 26, dy + dh * 0.55, 5);
    circle(ctx, dx + dw / 2 + 26, dy + dh * 0.55, 5);
  }

  function drawDoorPanel(x, y, w, h) {
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, "#e8d9b6");
    g.addColorStop(1, "#cdbc94");
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);

    ctx.strokeStyle = "rgba(92,64,38,0.55)";
    ctx.lineWidth = 2;
    for (let i = x + 20; i < x + w; i += 20) {
      ctx.beginPath();
      ctx.moveTo(i, y);
      ctx.lineTo(i, y + h);
      ctx.stroke();
    }
    for (let j = y + 24; j < y + h; j += 26) {
      ctx.beginPath();
      ctx.moveTo(x, j);
      ctx.lineTo(x + w, j);
      ctx.stroke();
    }
    ctx.strokeStyle = "#7a5a34";
    ctx.lineWidth = 4;
    ctx.strokeRect(x, y, w, h);
  }

  function drawStoneFence(x, y, w, h) {
    ctx.fillStyle = "#6e604c";
    ctx.fillRect(x, y, w, h);
    const rows = 3;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < 6; c++) {
        const px = x + 6 + c * 32;
        const py = y + 6 + r * 18;
        ctx.fillStyle = `rgb(${118 + ((c + r) % 3) * 10},${104 + ((c + r) % 3) * 9},${84 + ((c + r) % 3) * 7})`;
        roundRectPath(ctx, px, py, 26, 14, 5);
        ctx.fill();
        ctx.fillStyle = "rgba(244,230,200,0.14)";
        ctx.fillRect(px + 3, py + 2, 20, 3);
        ctx.fillStyle = "rgba(70,50,30,0.15)";
        ctx.fillRect(px + 3, py + 11, 20, 2);
      }
    }
  }

  function drawTigerMother(x, y, t) {
    const sway = Math.sin(t * 1.4) * 2;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1.12, 1.12);

    // 꼬리
    ctx.strokeStyle = "#c97b2e";
    ctx.lineWidth = 9;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-30, -22);
    ctx.quadraticCurveTo(-72, -36, -62, -96);
    ctx.stroke();
    ctx.strokeStyle = "#5a3516";
    ctx.lineWidth = 3.5;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(-60 + i * 2, -76 + i * 10);
      ctx.lineTo(-55 + i * 2, -70 + i * 10);
      ctx.stroke();
    }
    ctx.strokeStyle = "#7a4a20";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(-62, -96, 8, 0.2, Math.PI * 1.4);
    ctx.stroke();

    // 치마
    ctx.fillStyle = "#6b4a2e";
    ctx.beginPath();
    ctx.moveTo(-46, 0);
    ctx.quadraticCurveTo(0, 8, 46, 0);
    ctx.lineTo(30, -104);
    ctx.quadraticCurveTo(0, -112, -30, -104);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(58,35,18,0.5)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = "rgba(226,200,160,0.18)";
    ctx.lineWidth = 1.5;
    for (let i = -28; i <= 28; i += 11) {
      ctx.beginPath();
      ctx.moveTo(i, -2);
      ctx.lineTo(i * 0.78, -102);
      ctx.stroke();
    }

    // 흰 앞치마
    ctx.fillStyle = "#f2e7d2";
    ctx.beginPath();
    ctx.moveTo(-21, -101);
    ctx.lineTo(21, -101);
    ctx.quadraticCurveTo(30, -64, 28, -10);
    ctx.quadraticCurveTo(0, -2, -28, -10);
    ctx.quadraticCurveTo(-30, -64, -21, -101);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(100,70,42,0.35)";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.strokeStyle = "rgba(150,115,74,0.3)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-14, -96);
    ctx.quadraticCurveTo(-11, -50, -13, -8);
    ctx.moveTo(12, -96);
    ctx.quadraticCurveTo(10, -50, 12, -8);
    ctx.stroke();

    // 기운 천 조각
    ctx.fillStyle = "#a9b9b1";
    ctx.fillRect(-19, -46, 13, 11);
    ctx.strokeStyle = "rgba(70,85,80,0.5)";
    ctx.lineWidth = 1;
    ctx.strokeRect(-19, -46, 13, 11);
    ctx.fillStyle = "#c7b391";
    ctx.fillRect(8, -25, 12, 9);
    ctx.strokeRect(8, -25, 12, 9);

    // 허리띠
    ctx.fillStyle = "#6a3f22";
    ctx.beginPath();
    ctx.moveTo(-30, -104);
    ctx.quadraticCurveTo(0, -112, 30, -104);
    ctx.lineTo(28, -94);
    ctx.quadraticCurveTo(0, -101, -29, -94);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#7d4c29";
    ctx.beginPath();
    ctx.ellipse(0, -98, 7, 5, 0, 0, PI2);
    ctx.fill();
    ctx.strokeStyle = "#5a3418";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-3, -96);
    ctx.lineTo(-11, -84);
    ctx.moveTo(3, -96);
    ctx.lineTo(12, -83);
    ctx.stroke();

    // 흰 저고리
    ctx.fillStyle = "#f2e7d2";
    ctx.beginPath();
    ctx.ellipse(0, -120, 30, 25, 0, 0, PI2);
    ctx.fill();
    ctx.strokeStyle = "rgba(100,70,42,0.35)";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // 깃과 고름
    ctx.fillStyle = "#e4d4b9";
    ctx.beginPath();
    ctx.moveTo(-10, -138);
    ctx.lineTo(0, -112);
    ctx.lineTo(10, -138);
    ctx.lineTo(6, -142);
    ctx.lineTo(0, -122);
    ctx.lineTo(-6, -142);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#8a5a34";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(2, -126);
    ctx.lineTo(14, -108);
    ctx.stroke();

    // 회색 목덜미 털
    ctx.fillStyle = "#d8d1c2";
    ctx.beginPath();
    ctx.ellipse(0, -140, 19, 10, 0, 0, PI2);
    ctx.fill();
    ctx.strokeStyle = "rgba(90,75,58,0.25)";
    ctx.lineWidth = 1;
    for (let i = -14; i <= 14; i += 4) {
      ctx.beginPath();
      ctx.moveTo(i, -146);
      ctx.lineTo(i * 1.15, -136);
      ctx.stroke();
    }

    // 소매
    ctx.fillStyle = "#f2e7d2";
    ctx.beginPath();
    ctx.ellipse(-31, -112, 12, 21, 0.34, 0, PI2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(31, -112, 12, 21, -0.34, 0, PI2);
    ctx.fill();
    ctx.strokeStyle = "rgba(100,70,42,0.3)";
    ctx.stroke();

    // 앞발
    ctx.fillStyle = "#d88a33";
    circle(ctx, -36, -91, 10);
    circle(ctx, 36, -91, 10);
    ctx.strokeStyle = "rgba(80,45,16,0.5)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(-36, -91, 10, 0, PI2);
    ctx.arc(36, -91, 10, 0, PI2);
    ctx.stroke();
    ctx.fillStyle = "#f2e6cc";
    for (const px of [-41, -35, 35, 41]) {
      ctx.beginPath();
      ctx.moveTo(px - 1.8, -82);
      ctx.lineTo(px + 1.8, -82);
      ctx.lineTo(px, -75);
      ctx.closePath();
      ctx.fill();
    }

    // 머리
    ctx.save();
    ctx.translate(0 + sway, -162);
    ctx.fillStyle = "#e09a44";
    circle(ctx, 0, 0, 27);
    ctx.strokeStyle = "rgba(95,52,18,0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 27, 0, PI2);
    ctx.stroke();

    // 귀
    ctx.fillStyle = "#c97c2c";
    ctx.beginPath();
    ctx.moveTo(-19, -18);
    ctx.lineTo(-27, -38);
    ctx.lineTo(-8, -26);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(19, -18);
    ctx.lineTo(27, -38);
    ctx.lineTo(8, -26);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#b26738";
    ctx.beginPath();
    ctx.moveTo(-21, -22);
    ctx.lineTo(-25, -32);
    ctx.lineTo(-14, -25);
    ctx.closePath();
    ctx.fill();

    // 수건
    ctx.fillStyle = "#f2e7d0";
    ctx.beginPath();
    ctx.arc(0, -4, 28, Math.PI * 1.02, Math.PI * 1.98);
    ctx.arc(0, -4, 21, Math.PI * 1.98, Math.PI * 1.02, true);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(168,58,42,0.25)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, -4, 24, Math.PI * 1.06, Math.PI * 1.94);
    ctx.stroke();
    ctx.fillStyle = "#f2e7d0";
    ctx.beginPath();
    ctx.moveTo(23, -15);
    ctx.lineTo(38, -3);
    ctx.lineTo(28, 9);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(120,90,60,0.35)";
    ctx.stroke();

    // 얼굴 털과 눈썹
    ctx.fillStyle = "#d8d1c2";
    ctx.beginPath();
    ctx.ellipse(0, 10, 16, 12, 0, 0, PI2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-14, 2, 8, 9, 0.3, 0, PI2);
    ctx.ellipse(14, 2, 8, 9, -0.3, 0, PI2);
    ctx.fill();
    ctx.fillStyle = "#c8bfae";
    ctx.beginPath();
    ctx.ellipse(0, 15, 10, 5, 0, 0, PI2);
    ctx.fill();

    // 눈
    ctx.fillStyle = "#ffd95e";
    circle(ctx, -9, -2, 4.2);
    circle(ctx, 9, -2, 4.2);
    ctx.fillStyle = "#241408";
    circle(ctx, -8.5, -2, 1.8);
    circle(ctx, 8.5, -2, 1.8);
    ctx.strokeStyle = "rgba(120,95,70,0.85)";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-17, -10);
    ctx.lineTo(-4, -6);
    ctx.moveTo(17, -10);
    ctx.lineTo(4, -6);
    ctx.stroke();

    // 코와 입
    ctx.fillStyle = "#4a2d1a";
    ctx.beginPath();
    ctx.ellipse(0, 5, 3.2, 2.6, 0, 0, PI2);
    ctx.fill();
    ctx.strokeStyle = "rgba(70,45,28,0.75)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-7, 12);
    ctx.quadraticCurveTo(0, 17, 7, 12);
    ctx.stroke();
    ctx.strokeStyle = "rgba(160,140,120,0.55)";
    ctx.lineWidth = 1;
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * 9, 8);
      ctx.lineTo(dir * 26, 3);
      ctx.moveTo(dir * 9, 12);
      ctx.lineTo(dir * 26, 14);
      ctx.stroke();
    }

    // 수염 뿌리 점
    ctx.fillStyle = "rgba(80,55,35,0.5)";
    circle(ctx, -5, 9, 0.9);
    circle(ctx, 5, 9, 0.9);
    circle(ctx, 0, 11, 0.9);

    ctx.restore();
    ctx.restore();
  }

  function drawKid(x, y, color, t, boy) {
    const bob = Math.sin(t * 1.7 + (boy ? 1 : 0)) * 1.5;
    ctx.save();
    ctx.translate(x, y + bob);
    // 머리
    ctx.fillStyle = "#f0cda6";
    circle(ctx, 0, 0, 13);
    // 머리카락
    ctx.fillStyle = boy ? "#2a1c1a" : "#3a2220";
    ctx.beginPath();
    ctx.arc(0, -2, 13.4, Math.PI, PI2);
    ctx.fill();
    if (!boy) {
      ctx.beginPath();
      ctx.ellipse(-11, 4, 4, 8, -0.3, 0, PI2);
      ctx.fill();
    }
    // 눈
    ctx.fillStyle = "#2b1b18";
    circle(ctx, -4.5, 1, 1.4);
    circle(ctx, 4.5, 1, 1.4);
    // 입
    ctx.strokeStyle = "rgba(120,60,50,0.7)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 6, 3, 0.15, Math.PI - 0.15);
    ctx.stroke();
    // 옷
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(0, 22, 15, 12, 0, 0, PI2);
    ctx.fill();
    ctx.restore();
  }

  function drawLantern(x, y, t) {
    ctx.save();
    const glow = ctx.createRadialGradient(x, y, 4, x, y, 60);
    glow.addColorStop(0, "rgba(255,200,110,0.3)");
    glow.addColorStop(1, "rgba(255,200,110,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, 60, 0, PI2);
    ctx.fill();
    ctx.fillStyle = "#6b4a2a";
    ctx.fillRect(x - 1, y - 34, 2, 14);
    ctx.fillStyle = "#d8674a";
    ctx.beginPath();
    ctx.ellipse(x, y, 12, 16, 0, 0, PI2);
    ctx.fill();
    ctx.strokeStyle = "rgba(80,35,20,0.6)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x - 10, y);
    ctx.lineTo(x + 10, y);
    ctx.stroke();
    ctx.fillStyle = "#ffd98a";
    circle(ctx, x, y, 4 + Math.sin(t * 3) * 1);
    ctx.restore();
  }

  function drawStoryBreak() {
    const bt = storyBreakT;
    const dx = 392;
    const dy = 268;
    const dw = 176;
    const dh = 332;

    // 열린 문 안쪽
    ctx.fillStyle = "#36281b";
    ctx.fillRect(dx - 12, dy - 12, dw + 24, dh + 24);
    ctx.fillStyle = "#050403";
    ctx.fillRect(dx + 4, dy + 4, dw - 8, dh - 8);

    // 부서져 날아가는 문짝
    const p = clamp(bt / 0.9, 0, 1);
    ctx.save();
    ctx.translate(dx + 6, dy + 6);
    ctx.translate(-p * 90, p * 34);
    ctx.rotate(-p * 0.38);
    drawDoorPanel(0, 0, dw / 2 - 8, dh - 12);
    ctx.restore();

    ctx.save();
    ctx.translate(dx + dw / 2, dy + 6);
    ctx.translate(p * 90, p * 30);
    ctx.rotate(p * 0.3);
    drawDoorPanel(0, 0, dw / 2 - 8, dh - 12);
    ctx.restore();

    // 문틈으로 뻗어 나오는 앞발
    const pawScale = 0.95 + Math.min(0.5, bt * 1.25);
    drawBurstPaw(dx + dw / 2, dy + dh * 0.62, pawScale, bt);

    // 먼지
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * PI2 + 0.4;
      const rr = 30 + p * (60 + (i % 5) * 22);
      ctx.fillStyle = `rgba(200,180,150,${0.35 * (1 - p)})`;
      circle(ctx, dx + dw / 2 + Math.cos(a) * rr, dy + dh * 0.6 + Math.sin(a) * rr * 0.6, 3 + (i % 3));
    }

    // 번쩍임
    if (bt < 0.3) {
      ctx.fillStyle = `rgba(255,245,220,${(1 - bt / 0.3) * 0.75})`;
      ctx.fillRect(0, 0, W, H);
    }

    // 쾅!
    const pop = Math.min(1, bt * 5);
    ctx.save();
    ctx.textAlign = "center";
    ctx.font = `bold ${52 + pop * 10}px ${FONT}`;
    ctx.fillStyle = `rgba(168,58,42,${Math.max(0, 1 - bt * 0.55)})`;
    ctx.strokeStyle = "rgba(247,236,214,0.85)";
    ctx.lineWidth = 7;
    ctx.strokeText("쾅!", W / 2, 232);
    ctx.fillText("쾅!", W / 2, 232);
    ctx.restore();

    // 화면 전환
    if (bt > 1.15) {
      ctx.fillStyle = `rgba(42,30,20,${clamp((bt - 1.15) / 0.55, 0, 1)})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  function drawBurstPaw(cx, cy, scale, bt) {
    ctx.save();
    ctx.translate(cx, cy - 26 * scale);
    ctx.scale(scale, scale);

    ctx.fillStyle = "#7c451d";
    ctx.beginPath();
    ctx.ellipse(0, -34, 20, 42, 0, 0, PI2);
    ctx.fill();
    ctx.strokeStyle = "rgba(50,25,6,0.55)";
    ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(-17, -58 + i * 14);
      ctx.quadraticCurveTo(0, -62 + i * 14, 17, -58 + i * 14);
      ctx.stroke();
    }

    ctx.fillStyle = "#5c310e";
    ctx.beginPath();
    ctx.ellipse(0, 4, 38, 42, 0, 0, PI2);
    ctx.fill();
    const g = ctx.createRadialGradient(-10, -10, 6, 0, 4, 48);
    g.addColorStop(0, "#f0aa55");
    g.addColorStop(1, "#a95f1e");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 4, 34, 38, 0, 0, PI2);
    ctx.fill();

    const toes = [
      [-24, 28],
      [-8, 38],
      [8, 38],
      [24, 28],
    ];
    for (const [ox, oy] of toes) {
      ctx.fillStyle = "#5c310e";
      ctx.beginPath();
      ctx.ellipse(ox, oy + 4, 12, 14, 0, 0, PI2);
      ctx.fill();
      ctx.fillStyle = "#c97c38";
      ctx.beginPath();
      ctx.ellipse(ox, oy + 4, 10, 12, 0, 0, PI2);
      ctx.fill();
      ctx.fillStyle = "#f2e6cc";
      ctx.beginPath();
      ctx.moveTo(ox - 4, oy + 13);
      ctx.lineTo(ox + 4, oy + 13);
      ctx.lineTo(ox, oy + 22);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawDialogueBox() {
    const line = STORY_LINES[Math.min(storyStep, STORY_LINES.length - 1)];
    const x = 58;
    const y = 602;
    const w = 844;
    const h = 90;
    const color = line.who === "tiger" ? "#a85a24" : "#5b7884";

    ctx.save();
    ctx.shadowColor = "rgba(70,45,25,0.28)";
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;
    fillRoundRect(ctx, x, y, w, h, 12, "rgba(247,236,214,0.97)");
    ctx.shadowColor = "rgba(0,0,0,0)";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = "rgba(107,74,44,0.7)";
    ctx.lineWidth = 2;
    roundRectPath(ctx, x, y, w, h, 12);
    ctx.stroke();
    ctx.strokeStyle = "rgba(168,58,42,0.2)";
    ctx.lineWidth = 1;
    roundRectPath(ctx, x + 5, y + 5, w - 10, h - 10, 8);
    ctx.stroke();

    // 초상화
    fillRoundRect(ctx, x + 14, y + 9, 72, 72, 10, "rgba(239,224,192,0.98)");
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    roundRectPath(ctx, x + 14, y + 9, 72, 72, 10);
    ctx.stroke();
    drawStoryPortrait(line.who, x + 50, y + 45, 28);

    // 이름표
    ctx.textAlign = "left";
    ctx.font = `bold 12px ${FONT}`;
    const nameW = ctx.measureText(line.speaker).width + 26;
    fillRoundRect(ctx, x + 104, y - 10, nameW, 22, 11, "rgba(247,236,214,0.99)");
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.4;
    roundRectPath(ctx, x + 104, y - 10, nameW, 22, 11);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fillText(line.speaker, x + 117, y + 5);

    // 타자기 효과
    const chars = Math.floor(storyLineTime * 34);
    const shown = line.text.slice(0, Math.max(0, chars));
    const done = storyLineDone();
    ctx.font = `18px ${FONT}`;
    ctx.fillStyle = PAL.ink;
    ctx.fillText(shown, x + 106, y + 48);
    if (!done) {
      const tw2 = ctx.measureText(shown).width;
      const blink = Math.sin(storyTime * 18) > 0;
      if (blink) {
        ctx.fillStyle = "rgba(74,48,26,0.6)";
        ctx.fillRect(x + 108 + tw2, y + 33, 2, 18);
      }
    }

    const blink = 0.4 + Math.abs(Math.sin(storyTime * 3)) * 0.6;
    ctx.textAlign = "right";
    ctx.font = `10.5px ${FONT}`;
    ctx.fillStyle = `rgba(108,83,52,${0.4 + blink * 0.5})`;
    ctx.fillText(done ? "클릭 / Space ▸" : "클릭하면 대사가 완성된다", x + w - 24, y + h - 14);
    ctx.restore();
  }

  function drawStoryPortrait(who, cx, cy, r) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, PI2);
    ctx.clip();

    const bg = ctx.createRadialGradient(cx, cy - r * 0.5, 2, cx, cy, r);
    if (who === "tiger") {
      bg.addColorStop(0, "#e7cfa5");
      bg.addColorStop(1, "#b08a5b");
    } else {
      bg.addColorStop(0, "#e5d2b1");
      bg.addColorStop(1, "#b49574");
    }
    ctx.fillStyle = bg;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

    if (who === "tiger") {
      ctx.fillStyle = "#e09a44";
      circle(ctx, cx, cy + 5, 18);
      // 귀
      ctx.fillStyle = "#c97c2c";
      ctx.beginPath();
      ctx.moveTo(cx - 15, cy - 5);
      ctx.lineTo(cx - 20, cy - 18);
      ctx.lineTo(cx - 6, cy - 11);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx + 15, cy - 5);
      ctx.lineTo(cx + 20, cy - 18);
      ctx.lineTo(cx + 6, cy - 11);
      ctx.closePath();
      ctx.fill();
      // 수건
      ctx.fillStyle = "#efe7d4";
      ctx.fillRect(cx - 19, cy - 11, 38, 6);
      ctx.beginPath();
      ctx.arc(cx, cy - 4, 19, Math.PI * 1.03, Math.PI * 1.97);
      ctx.arc(cx, cy - 4, 13, Math.PI * 1.97, Math.PI * 1.03, true);
      ctx.closePath();
      ctx.fill();
      // 얼굴
      ctx.fillStyle = "rgba(244,214,160,0.95)";
      ctx.beginPath();
      ctx.ellipse(cx, cy + 11, 9, 7, 0, 0, PI2);
      ctx.fill();
      ctx.fillStyle = "#ffdf6b";
      circle(ctx, cx - 6, cy + 2, 2.4);
      circle(ctx, cx + 6, cy + 2, 2.4);
      ctx.fillStyle = "#241408";
      circle(ctx, cx - 5.5, cy + 2, 1);
      circle(ctx, cx + 5.5, cy + 2, 1);
      ctx.fillStyle = "#3a2114";
      circle(ctx, cx, cy + 8, 1.8);
      ctx.strokeStyle = "rgba(255,240,210,0.4)";
      ctx.lineWidth = 0.8;
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(cx + dir * 4, cy + 10);
        ctx.lineTo(cx + dir * 13, cy + 7);
        ctx.stroke();
      }
    } else {
      // 누나
      ctx.fillStyle = "#f0cda6";
      circle(ctx, cx - 9, cy + 6, 11);
      ctx.fillStyle = "#3a2220";
      ctx.beginPath();
      ctx.arc(cx - 9, cy + 4, 11.4, Math.PI, PI2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx - 18, cy + 10, 3.5, 7, -0.3, 0, PI2);
      ctx.fill();
      ctx.fillStyle = "rgba(198,90,99,0.95)";
      ctx.beginPath();
      ctx.ellipse(cx - 9, cy + 20, 12, 7, 0, 0, PI2);
      ctx.fill();
      // 동생
      ctx.fillStyle = "#f0cda6";
      circle(ctx, cx + 10, cy + 7, 10);
      ctx.fillStyle = "#2a1c1a";
      ctx.beginPath();
      ctx.arc(cx + 10, cy + 5, 10.4, Math.PI, PI2);
      ctx.fill();
      ctx.fillStyle = "rgba(108,143,160,0.95)";
      ctx.beginPath();
      ctx.ellipse(cx + 10, cy + 20, 11, 7, 0, 0, PI2);
      ctx.fill();
      // 눈
      ctx.fillStyle = "#2b1b18";
      circle(ctx, cx - 12, cy + 5, 1.1);
      circle(ctx, cx - 6, cy + 5, 1.1);
      circle(ctx, cx + 7, cy + 6, 1.1);
      circle(ctx, cx + 13, cy + 6, 1.1);
    }
    ctx.restore();

    ctx.strokeStyle = who === "tiger" ? "#a85a24" : "#5b7884";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, PI2);
    ctx.stroke();
  }

  // ---------------------------------------------------------------------------
  // 엔딩 화면
  // ---------------------------------------------------------------------------
  function drawEnding() {
    const t = endingT;

    ctx.fillStyle = "#2a2016";
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    const zoom = 1.015 + Math.min(t, ENDING_DURATION) * 0.002;
    ctx.translate(W / 2, H / 2 + 18);
    ctx.scale(zoom, zoom);
    ctx.translate(-W / 2, -H / 2);

    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#b9a1a4");
    sky.addColorStop(0.45, "#d8baa6");
    sky.addColorStop(0.75, "#edd2a7");
    sky.addColorStop(1, "#d9bd8e");
    ctx.fillStyle = sky;
    ctx.fillRect(-20, -20, W + 40, H + 40);

    for (let i = 0; i < 64; i++) {
      const sx = (i * 119.3) % W;
      const sy = ((i * 71.9) % 360) + 10;
      const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.2 + i));
      ctx.fillStyle = `rgba(255,244,220,${0.08 + tw * 0.35})`;
      ctx.fillRect(sx, sy, 1.6, 1.6);
    }

    drawEndingClouds(t);

    if (t > 7) {
      const dawn = clamp((t - 7) / 2, 0, 1);
      const dg = ctx.createLinearGradient(0, 0, 0, H * 0.7);
      dg.addColorStop(0, `rgba(255,214,140,${dawn * 0.18})`);
      dg.addColorStop(1, "rgba(255,214,140,0)");
      ctx.fillStyle = dg;
      ctx.fillRect(0, 0, W, H * 0.7);
    }

    // 해와 달
    if (t > 6.6) {
      const a = clamp((t - 6.6) / 1.2, 0, 1);
      // 햇빛 광선
      ctx.save();
      ctx.translate(330, 130);
      ctx.strokeStyle = `rgba(255,210,120,${0.09 * a})`;
      ctx.lineWidth = 6;
      ctx.lineCap = "round";
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * PI2 + t * 0.08;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * 56, Math.sin(ang) * 56);
        ctx.lineTo(Math.cos(ang) * 130, Math.sin(ang) * 130);
        ctx.stroke();
      }
      ctx.restore();

      const sunGlow = ctx.createRadialGradient(330, 130, 10, 330, 130, 130);
      sunGlow.addColorStop(0, `rgba(255,200,90,${0.35 * a})`);
      sunGlow.addColorStop(1, "rgba(255,200,90,0)");
      ctx.fillStyle = sunGlow;
      ctx.beginPath();
      ctx.arc(330, 130, 130, 0, PI2);
      ctx.fill();
      ctx.fillStyle = `rgba(255,205,95,${a})`;
      circle(ctx, 330, 130, 40);

      const moonGlow = ctx.createRadialGradient(650, 110, 10, 650, 110, 120);
      moonGlow.addColorStop(0, `rgba(255,238,200,${0.3 * a})`);
      moonGlow.addColorStop(1, "rgba(255,238,200,0)");
      ctx.fillStyle = moonGlow;
      ctx.beginPath();
      ctx.arc(650, 110, 120, 0, PI2);
      ctx.fill();
      ctx.fillStyle = `rgba(246,236,212,${a})`;
      circle(ctx, 650, 110, 34);
      ctx.fillStyle = `rgba(196,176,146,${0.4 * a})`;
      circle(ctx, 640, 100, 7);
      circle(ctx, 658, 120, 9);
    } else {
      const moonGlow = ctx.createRadialGradient(760, 120, 10, 760, 120, 110);
      moonGlow.addColorStop(0, "rgba(255,238,200,0.3)");
      moonGlow.addColorStop(1, "rgba(255,238,200,0)");
      ctx.fillStyle = moonGlow;
      ctx.beginPath();
      ctx.arc(760, 120, 110, 0, PI2);
      ctx.fill();
      ctx.fillStyle = "#f2e8cd";
      circle(ctx, 760, 120, 38);
      ctx.fillStyle = "rgba(196,176,146,0.3)";
      circle(ctx, 748, 108, 9);
      circle(ctx, 770, 132, 11);
    }

    drawEndingMountains(t);
    drawEndingField(t);

    // 금색 동아줄
    const goldX = 470;
    ctx.save();
    ctx.strokeStyle = "#f2c94c";
    ctx.lineWidth = 6;
    ctx.shadowColor = "rgba(245,200,80,0.9)";
    ctx.shadowBlur = 20;
    ctx.beginPath();
    ctx.moveTo(goldX, 0);
    ctx.lineTo(goldX, 590);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(160,115,30,0.8)";
    ctx.lineWidth = 1.2;
    for (let y = 8; y < 590; y += 8) {
      ctx.beginPath();
      ctx.moveTo(goldX - 4, y);
      ctx.lineTo(goldX + 4, y + 3);
      ctx.stroke();
    }
    ctx.restore();

    // 썩은 동아줄
    if (t > 3.4) {
      const rotX = 520;
      ctx.save();
      const bottom = t >= 5.6 ? 300 : 590;
      ctx.strokeStyle = "#7a5b36";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(rotX, 0);
      ctx.lineTo(rotX, bottom);
      ctx.stroke();
      ctx.strokeStyle = "rgba(50,35,20,0.8)";
      ctx.lineWidth = 1.2;
      for (let y = 8; y < bottom; y += 7) {
        ctx.beginPath();
        ctx.moveTo(rotX - 4, y);
        ctx.lineTo(rotX + 4, y + 3);
        ctx.stroke();
      }
      if (t >= 5.6) {
        ctx.fillStyle = "#7a5b36";
        for (let i = 0; i < 5; i++) {
          ctx.save();
          ctx.translate(rotX, 300);
          ctx.rotate(-0.4 + i * 0.2);
          ctx.fillRect(-1.5, 0, 3, 12 + i * 3);
          ctx.restore();
        }
      }
      ctx.restore();
    }

    // 오누이
    const climb = clamp((t - 2.2) / 4.4, 0, 1);
    const kidY = 568 - climb * 470;
    if (t < 2.2) {
      drawClimber(430, 570, "#e5689a", true, 1.1, t, true);
      drawClimber(455, 574, "#5aa9e6", false, 1.1, t, true);
    } else if (t < 7.2) {
      const fade = t > 6.6 ? clamp(1 - (t - 6.6) / 0.6, 0, 1) : 1;
      ctx.save();
      ctx.globalAlpha = fade;
      drawClimber(goldX - 8, kidY, "#e5689a", true, 1.05, t, false);
      drawClimber(goldX + 10, kidY + 34, "#5aa9e6", false, 1.05, t + 0.4, false);
      ctx.restore();
    }

    // 호랑이
    if (t > 3.0) {
      if (t < 4.0) {
        drawTigerFigure(548, 575, 0.8, 0, false);
        drawSpeechBubble(548, 500, "동아줄 내려 줘!", clamp((t - 3.0) / 0.3, 0, 1));
      } else if (t < 5.6) {
        const pr = (t - 4.0) / 1.6;
        drawClimber(520, 568 - pr * 250, "#d88a33", true, 0.9, t, false, true);
      } else {
        const ft = t - 5.6;
        const fy = 320 + ft * ft * 260;
        const fx = 520 + Math.sin(ft * 9) * 14;
        drawTigerFigure(fx, fy, 0.85, ft * 3.4, true);
        if (ft < 1.4) {
          ctx.save();
          ctx.textAlign = "center";
          ctx.font = `bold 32px ${FONT}`;
          ctx.fillStyle = `rgba(255,235,150,${clamp(1.4 - ft, 0, 1)})`;
          ctx.fillText("!", fx, fy - 52);
          ctx.restore();
        }
      }
    }

    // 썩은 동아줄 파편
    if (t > 5.6) {
      const ft = t - 5.6;
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * PI2;
        const rr = 8 + ft * 30;
        ctx.fillStyle = `rgba(150,115,70,${clamp(1 - ft, 0, 1)})`;
        ctx.fillRect(520 + Math.cos(a) * rr, 300 + Math.sin(a) * rr + ft * 20, 3, 3);
      }
    }

    drawEndingFireflies(t);
    ctx.restore();

    // 따뜻한 비네트
    const v = ctx.createRadialGradient(W / 2, H * 0.42, 200, W / 2, H * 0.5, 660);
    v.addColorStop(0, "rgba(0,0,0,0)");
    v.addColorStop(0.72, "rgba(82,54,32,0.08)");
    v.addColorStop(1, "rgba(58,36,20,0.38)");
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);

    const titleBand = ctx.createLinearGradient(0, 12, 0, 104);
    titleBand.addColorStop(0, "rgba(247,236,214,0.62)");
    titleBand.addColorStop(1, "rgba(247,236,214,0)");
    ctx.fillStyle = titleBand;
    ctx.fillRect(0, 12, W, 92);

    ctx.textAlign = "left";
    ctx.save();
    ctx.shadowColor = "rgba(248,236,210,0.95)";
    ctx.shadowBlur = 8;
    ctx.fillStyle = PAL.red;
    ctx.font = `bold 23px ${FONT}`;
    ctx.fillText("해와 달이 된 오누이", 60, 58);
    ctx.restore();
    ctx.font = `11px ${FONT}`;
    ctx.fillStyle = PAL.inkSoft;
    ctx.fillText("한국 전래동화 · 엔딩", 60, 78);
    ctx.fillStyle = "rgba(168,58,42,0.4)";
    ctx.fillRect(60, 88, 120, 1);

    // 자막
    let caption;
    if (t < 2.2) {
      caption = "오누이는 무사히 금색 동아줄을 잡고 하늘에 기도했다.";
    } else if (t < 3.4) {
      caption = "오누이가 금색 동아줄을 타고 하늘로 올라간다.";
    } else if (t < 5.6) {
      caption = "호랑이도 동아줄을 내려 달라고 빌며 썩은 동아줄을 탔다.";
    } else if (t < 6.6) {
      caption = "썩은 동아줄이 끊어지자 호랑이는 떨어져 내렸다.";
    } else if (t < 8.2) {
      caption = "오누이는 하늘에 닿아 해와 달이 되었다.";
    } else {
      caption = "해와 달이 된 오누이 — 끝.";
    }

    ctx.save();
    ctx.shadowColor = "rgba(70,45,25,0.28)";
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 3;
    fillRoundRect(ctx, 120, 622, 720, 58, 10, "rgba(247,236,214,0.95)");
    ctx.shadowColor = "rgba(0,0,0,0)";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = "rgba(107,74,44,0.6)";
    ctx.lineWidth = 1.4;
    roundRectPath(ctx, 120, 622, 720, 58, 10);
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.font = `15px ${FONT}`;
    ctx.fillStyle = PAL.ink;
    ctx.fillText(caption, W / 2, 656);
    const blink = 0.35 + Math.abs(Math.sin(t * 2.5)) * 0.5;
    const hint = "클릭 / Space 로 건너뛰기";
    ctx.font = `10px ${FONT}`;
    const hw = ctx.measureText(hint).width + 22;
    fillRoundRect(ctx, W / 2 - hw / 2, 684, hw, 17, 8, "rgba(247,236,214,0.9)");
    ctx.strokeStyle = "rgba(107,74,44,0.4)";
    ctx.lineWidth = 1;
    roundRectPath(ctx, W / 2 - hw / 2, 684, hw, 17, 8);
    ctx.stroke();
    ctx.fillStyle = `rgba(108,83,52,${0.55 + blink * 0.4})`;
    ctx.fillText(hint, W / 2, 695.5);
    ctx.restore();

    drawPaperOverlay(0.3);
    drawBookFrame(12);

    // 시작 시 페이드
    if (t < 0.6) {
      ctx.fillStyle = `rgba(42,30,20,${1 - t / 0.6})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  function drawEndingMountains(t) {
    const layers = [
      { base: 418, amp: 52, color: "rgba(136,101,110,0.42)", off: 0, freq: 0.0075 },
      { base: 452, amp: 40, color: "rgba(158,120,121,0.55)", off: 140, freq: 0.0095 },
      { base: 486, amp: 30, color: "rgba(178,144,130,0.66)", off: 300, freq: 0.012 },
    ];
    for (const layer of layers) {
      ctx.fillStyle = layer.color;
      ctx.beginPath();
      ctx.moveTo(-20, layer.base + 30);
      for (let x = -20; x <= W + 20; x += 18) {
        const wobble =
          0.5 +
          0.5 * Math.sin((x + layer.off) * layer.freq) +
          0.28 * Math.sin((x + layer.off) * layer.freq * 2.4 + 1.1);
        const y = layer.base + 30 - layer.amp * (0.35 + 0.65 * clamp(wobble, 0, 1));
        ctx.lineTo(x, y);
      }
      ctx.lineTo(W + 20, H);
      ctx.lineTo(-20, H);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawEndingField() {
    const g = ctx.createLinearGradient(0, 520, 0, H);
    g.addColorStop(0, "#b6ab58");
    g.addColorStop(0.4, "#a59c4c");
    g.addColorStop(1, "#83843d");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-20, 580);
    ctx.quadraticCurveTo(220, 552, 470, 580);
    ctx.quadraticCurveTo(700, 606, 980, 568);
    ctx.lineTo(980, 740);
    ctx.lineTo(-20, 740);
    ctx.closePath();
    ctx.fill();

    for (let i = 0; i < 120; i++) {
      const x = -20 + hash01(i * 4.9) * (W + 40);
      const y = 602 + hash01(i * 7.3) * 110;
      const len = 5 + hash01(i * 3.7) * 15;
      ctx.strokeStyle = i % 3 === 0 ? "rgba(216,190,110,0.35)" : "rgba(78,82,38,0.35)";
      ctx.lineWidth = 1 + hash01(i * 6.1);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 2, y - len);
      ctx.stroke();
    }
  }

  function drawEndingClouds(t) {
    for (let i = 0; i < 5; i++) {
      const x = ((t * 5 + i * 230) % (W + 360)) - 180;
      const y = 190 + i * 46;
      ctx.fillStyle = `rgba(250,238,214,${0.22 + (i % 2) * 0.06})`;
      for (let j = 0; j < 4; j++) {
        ctx.beginPath();
        ctx.ellipse(x + j * 66, y + Math.sin(i + j * 1.4) * 8, 70, 16, 0, 0, PI2);
        ctx.fill();
      }
      ctx.fillStyle = "rgba(154,122,126,0.06)";
      ctx.beginPath();
      ctx.ellipse(x + 120, y + 14, 90, 8, 0, 0, PI2);
      ctx.fill();
    }
  }

  function drawEndingFireflies(t) {
    for (let i = 0; i < 12; i++) {
      const bx = 220 + hash01(i * 6.1) * 560;
      const by = 430 + hash01(i * 8.3) * 150;
      const x = bx + Math.sin(t * 0.7 + i) * 20;
      const y = by + Math.cos(t * 1.05 + i * 1.3) * 12;
      const pulse = 0.4 + 0.6 * Math.abs(Math.sin(t * 2 + i));
      const glow = ctx.createRadialGradient(x, y, 1, x, y, 11);
      glow.addColorStop(0, `rgba(255,220,130,${0.25 * pulse})`);
      glow.addColorStop(1, "rgba(255,220,130,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, 11, 0, PI2);
      ctx.fill();
      ctx.fillStyle = `rgba(255,238,170,${0.75 * pulse})`;
      circle(ctx, x, y, 1.5);
    }
  }

  function drawClimber(x, y, color, girl, scale, t, praying, tigerBody) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    if (tigerBody) {
      drawTigerFigure(0, 0, 0.8, -Math.PI / 2 + Math.sin(t * 3) * 0.08, false);
      ctx.restore();
      return;
    }
    // 몸
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(0, 0, 10, 15, 0, 0, PI2);
    ctx.fill();
    // 머리
    ctx.fillStyle = "#f0cda6";
    circle(ctx, 0, -19, 8);
    ctx.fillStyle = "#2a1c1a";
    ctx.beginPath();
    ctx.arc(0, -21, 8.4, Math.PI, PI2);
    ctx.fill();
    if (girl) {
      ctx.beginPath();
      ctx.ellipse(-7, -16, 3, 6, -0.3, 0, PI2);
      ctx.fill();
    }
    if (praying) {
      ctx.strokeStyle = "#f0cda6";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-6, -2);
      ctx.lineTo(0, -10);
      ctx.moveTo(6, -2);
      ctx.lineTo(0, -10);
      ctx.stroke();
    } else {
      // 줄을 잡은 팔
      ctx.strokeStyle = "#f0cda6";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-6, -4);
      ctx.lineTo(-10, -16 + Math.sin(t * 5) * 3);
      ctx.moveTo(6, -4);
      ctx.lineTo(10, -22 + Math.sin(t * 5 + 1) * 3);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawTigerFigure(x, y, scale, rot, fallen) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.rotate(rot);

    // 꼬리
    ctx.strokeStyle = "#c1762a";
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-18, 4);
    ctx.quadraticCurveTo(-40, -10, -34, -34);
    ctx.stroke();

    // 몸
    ctx.fillStyle = "#d88a33";
    ctx.beginPath();
    ctx.ellipse(0, 0, 22, 16, 0, 0, PI2);
    ctx.fill();
    ctx.strokeStyle = "rgba(70,36,10,0.6)";
    ctx.lineWidth = 2.5;
    for (const sx of [-10, -2, 6]) {
      ctx.beginPath();
      ctx.moveTo(sx, -14);
      ctx.quadraticCurveTo(sx + 3, 0, sx, 14);
      ctx.stroke();
    }

    // 머리
    ctx.fillStyle = "#e09a44";
    circle(ctx, 18, -4, 13);
    // 귀
    ctx.fillStyle = "#c97c2c";
    ctx.beginPath();
    ctx.moveTo(13, -14);
    ctx.lineTo(9, -25);
    ctx.lineTo(20, -18);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(24, -10);
    ctx.lineTo(31, -19);
    ctx.lineTo(28, -6);
    ctx.closePath();
    ctx.fill();

    if (fallen) {
      ctx.strokeStyle = "#2a1808";
      ctx.lineWidth = 1.6;
      for (const ex of [23, 29]) {
        ctx.beginPath();
        ctx.moveTo(ex - 2, -6);
        ctx.lineTo(ex + 2, -1);
        ctx.moveTo(ex + 2, -6);
        ctx.lineTo(ex - 2, -1);
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = "#ffdf6b";
      circle(ctx, 23, -6, 2.6);
      circle(ctx, 23, 0, 2.6);
      ctx.fillStyle = "#241408";
      circle(ctx, 24, -6, 1.1);
      circle(ctx, 24, 0, 1.1);
    }
    ctx.fillStyle = "#3a2114";
    circle(ctx, 30, -4, 2);
    ctx.restore();
  }

  function drawSpeechBubble(x, y, text, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = "center";
    ctx.font = `bold 11px ${FONT}`;
    const w = ctx.measureText(text).width + 22;
    fillRoundRect(ctx, x - w / 2, y - 12, w, 24, 10, "rgba(15,12,8,0.9)");
    ctx.strokeStyle = "rgba(255,215,120,0.6)";
    ctx.lineWidth = 1;
    roundRectPath(ctx, x - w / 2, y - 12, w, 24, 10);
    ctx.stroke();
    ctx.fillStyle = "#ffd77a";
    ctx.fillText(text, x, y + 4);
    ctx.beginPath();
    ctx.moveTo(x - 5, y + 11);
    ctx.lineTo(x + 5, y + 11);
    ctx.lineTo(x, y + 20);
    ctx.closePath();
    ctx.fillStyle = "rgba(15,12,8,0.9)";
    ctx.fill();
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // 공용 그리기 도우미
  // ---------------------------------------------------------------------------
  function drawAxeIcon(x, y, s) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.strokeStyle = "#9a7646";
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-5, 8);
    ctx.lineTo(5, -6);
    ctx.stroke();
    ctx.fillStyle = "#cfd6dd";
    ctx.beginPath();
    ctx.moveTo(2, -9);
    ctx.lineTo(10, -6);
    ctx.lineTo(9, 2);
    ctx.lineTo(1, -1);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#5d6770";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // 메인 루프
  // ---------------------------------------------------------------------------
  function loop(ts) {
    const dt = Math.min(0.04, lastTs ? (ts - lastTs) / 1000 : 0.016);
    lastTs = ts;

    ctx.setTransform(1, 0, 0, 1, 0, 0);

    if (state === "story") updateStory(dt);
    else if (state === "ending") {
      const prevEndingT = endingT;
      endingT += dt;
      if (prevEndingT < 5.6 && endingT >= 5.6) shake = 0.55;
      shake = Math.max(0, shake - dt * 2.4);
      if (endingT >= ENDING_DURATION) finishEnding();
    } else if (state === "playing") {
      update(dt);
    }

    ctx.save();
    if (shake > 0) {
      ctx.translate((Math.random() * 2 - 1) * shake * 7, (Math.random() * 2 - 1) * shake * 7);
    }

    if (state === "story") drawStory();
    else if (state === "ending" || state === "clear") drawEnding();
    else drawGame();

    ctx.restore();
    requestAnimationFrame(loop);
  }

  buildBackground();
  requestAnimationFrame(loop);

})();
