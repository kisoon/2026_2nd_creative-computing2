/* 멈추면 끝 — 인간 팽이
 * 2인용 · 카메라 채찍질 · 3라운드
 * 바닐라 JS / 외부 의존성 없음
 */
(() => {
  'use strict';

  /* ───────────── helpers ───────────── */
  const $ = (sel) => document.querySelector(sel);
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const hash = (n) => {
    const s = Math.sin(n * 127.1) * 43758.5453;
    return s - Math.floor(s);
  };

  const hexToRgb = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const rgbStr = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  const mixC = (a, b, t) => [
    lerp(a[0], b[0], t),
    lerp(a[1], b[1], t),
    lerp(a[2], b[2], t),
  ];
  const shade = (hex, amt) => {
    const c = hexToRgb(hex);
    return amt >= 0
      ? rgbStr(mixC(c, [255, 255, 255], amt))
      : rgbStr(mixC(c, [0, 0, 0], -amt));
  };
  const hexA = (hex, a) => {
    const c = hexToRgb(hex);
    return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  };
  const lg = (g, x0, y0, x1, y1, stops) => {
    const gr = g.createLinearGradient(x0, y0, x1, y1);
    for (const s of stops) gr.addColorStop(s[0], s[1]);
    return gr;
  };
  const rg = (g, x, y, r, stops, x0 = x, y0 = y, r0 = 0) => {
    const gr = g.createRadialGradient(x0, y0, r0, x, y, r);
    for (const s of stops) gr.addColorStop(s[0], s[1]);
    return gr;
  };
  const glow = (g, x, y, r, color) => {
    g.save();
    g.fillStyle = rg(g, x, y, r, [[0, color], [1, 'rgba(0,0,0,0)']]);
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
    g.restore();
  };

  /* ───────────── config ───────────── */
  const ROUNDS = [
    {
      duration: 30,
      decay: 24,
      whipBase: 18,
      whipMotion: 1.3,
      fatigue: 0.5,
      fatigueMotion: 0.5,
      label: '사회생활 시작',
    },
    {
      duration: 30,
      decay: 36,
      whipBase: 12,
      whipMotion: 1.0,
      fatigue: 0.6,
      fatigueMotion: 0.6,
      label: '점점 빨라지는 하루',
    },
    {
      duration: 20,
      decay: 80,
      whipBase: 4,
      whipMotion: 0.5,
      fatigue: 1.2,
      fatigueMotion: 1.0,
      label: '여기서부터는…',
    },
  ];

  const SCENE_SECONDS = 9;
  const DAY_SECONDS = 6;

  const WORDS = [
    '알림', '마감', '조회수', '월급', '또래 평균', '부모님 기대',
    '성과', 'SNS', '합격', '실적', '눈치', '경쟁', '성적', '월세',
  ];

  const SEASONS = [
    { name: '봄', emoji: '🌸' },
    { name: '여름', emoji: '☀️' },
    { name: '가을', emoji: '🍂' },
    { name: '겨울', emoji: '❄️' },
  ];

  const SKY_STOPS = [
    { p: 0.0, top: [26, 34, 62], bot: [8, 12, 24] },
    { p: 0.25, top: [96, 148, 200], bot: [30, 52, 84] },
    { p: 0.5, top: [188, 128, 112], bot: [58, 34, 44] },
    { p: 0.72, top: [34, 40, 80], bot: [10, 12, 26] },
    { p: 1.0, top: [26, 34, 62], bot: [8, 12, 24] },
  ];

  /* ───────────── state ───────────── */
  const state = {
    phase: 'title',
    t: 0,
    worldTime: 0,
    round: 1,
    roundElapsed: 0,
    roundTime: ROUNDS[0].duration,
    introTimer: 0,
    clearTimer: 0,
    finishType: null,
    finishCulprit: -1,
    finishTimer: 0,
    keyFallback: false,
    difficulty: 0,
    hinted: false,
    flashed: false,
    forceEnd: 0,
    daylight: 0.4,
    skyPhase: 0.1,
  };

  function makePlayer(id, name, sex, color, dim) {
    return {
      id, name, sex, color, dim,
      spin: 0,
      angle: rand(0, TAU),
      fatigue: 0,
      whips: 0,
      score: 0,
      age: 24,
      happy: 100,
      motion: 0,
      armed: true,
      started: false,
      idleTime: 0,
      wobble: 0,
      lastWhip: -10,
      impact: 0,
      fallen: false,
      fallKind: null,
      out: false,
      strikes: [],
      words: [],
    };
  }

  const players = [
    makePlayer(0, '남', 'm', '#7ab2ff', '#2f538f'),
    makePlayer(1, '여', 'f', '#ff93a6', '#8e3b4c'),
  ];

  /* 배경 이미지: assets/office.png, assets/subway.png, assets/classroom.png
   * (png → jpg → jpeg → webp 순서로 자동 탐색, 없으면 절차적 배경 사용) */
  function loadAsset(name) {
    const exts = ['png', 'jpg'];
    const img = new Image();
    img.ready = false;
    let i = 0;
    const next = () => {
      if (i >= exts.length) return;
      img.src = 'assets/' + name + '.' + exts[i++];
    };
    img.addEventListener('load', () => {
      img.ready = true;
    });
    img.addEventListener('error', next);
    next();
    return img;
  }

  const ASSETS = {
    office: loadAsset('office'),
    subway: loadAsset('subway'),
    classroom: loadAsset('classroom'),
  };

  function drawAssetBg(img, g, W, H, t) {
    if (!img || !img.ready) return false;
    const iw = img.naturalWidth || 1600;
    const ih = img.naturalHeight || 900;
    const scale = Math.max(W / iw, H / ih) * 1.03;
    const dw = iw * scale;
    const dh = ih * scale;
    const drift = Math.sin(t * 0.1) * 8;
    g.drawImage(img, (W - dw) / 2 + drift, (H - dh) / 2 - H * 0.015, dw, dh);
    g.fillStyle = 'rgba(4, 7, 14, 0.32)';
    g.fillRect(0, 0, W, H);
    return true;
  }

  /* ───────────── DOM ───────────── */
  const ui = {
    title: $('#title-screen'),
    game: $('#game-screen'),
    ending: $('#ending-screen'),
    startBtn: $('#start-btn'),
    fallbackBtn: $('#fallback-btn'),
    camError: $('#cam-error'),
    camBox: $('#cam-box'),
    cam: $('#cam'),
    stage: $('#stage'),
    banner: $('#banner'),
    bannerKicker: $('#banner-kicker'),
    bannerTitle: $('#banner-title'),
    bannerCount: $('#banner-count'),
    flash: $('#flash'),
    hint: $('#hint'),
    score: [$('#score-1'), $('#score-2')],
    age: [$('#age-1'), $('#age-2')],
    happyBar: [$('#happy-1'), $('#happy-2')],
    happyVal: [$('#happyval-1'), $('#happyval-2')],
    year: $('#year'),
    season: $('#season'),
    roundLabel: $('#round-label'),
    roundProgress: $('#round-progress'),
    meter: [$('#m1'), $('#m2')],
    panels: [document.querySelector('.player-panel.p1'), document.querySelector('.player-panel.p2')],
  };

  /* ───────────── camera ───────────── */
  const cam = {
    stream: null,
    ready: false,
    canvas: null,
    ctx: null,
    prev: null,
    W: 160,
    H: 120,
    motion: [0, 0],
  };

  async function initCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('이 브라우저는 카메라를 지원하지 않습니다.');
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { width: { ideal: 320 }, height: { ideal: 240 }, facingMode: 'user' },
    });
    ui.cam.srcObject = stream;
    await ui.cam.play().catch(() => {});
    cam.stream = stream;

    cam.canvas = document.createElement('canvas');
    cam.canvas.width = cam.W;
    cam.canvas.height = cam.H;
    cam.ctx = cam.canvas.getContext('2d', { willReadFrequently: true });
    cam.ready = true;
  }

  function cameraAlive() {
    const track = cam.stream && cam.stream.getVideoTracks()[0];
    return !!(track && track.readyState === 'live');
  }

  function sampleCamera() {
    if (!cam.ready || ui.cam.readyState < 2) return [0, 0];

    const { ctx, W, H } = cam;
    ctx.save();
    ctx.scale(-1, 1);
    ctx.drawImage(ui.cam, -W, 0, W, H);
    ctx.restore();

    const img = ctx.getImageData(0, 0, W, H).data;
    if (!cam.prev || cam.prev.length !== img.length) {
      cam.prev = new Uint8ClampedArray(img);
      return [0, 0];
    }

    const changed = [0, 0];
    const count = [0, 0];
    for (let y = 0; y < H; y += 2) {
      const row = y * W * 4;
      for (let x = 0; x < W; x += 2) {
        const i = row + x * 4;
        const d = Math.max(
          Math.abs(img[i] - cam.prev[i]),
          Math.abs(img[i + 1] - cam.prev[i + 1]),
          Math.abs(img[i + 2] - cam.prev[i + 2])
        );
        const half = x < W / 2 ? 0 : 1;
        if (d > 26) changed[half] += 1;
        count[half] += 1;
      }
    }
    cam.prev.set(img);

    for (let i = 0; i < 2; i++) {
      const raw = count[i] ? (changed[i] / count[i]) * 100 : 0;
      cam.motion[i] = lerp(cam.motion[i], raw, 0.4);
    }
    return cam.motion;
  }

  /* ───────────── flow ───────────── */
  function resetGame() {
    state.worldTime = 0;
    state.round = 1;
    state.roundElapsed = 0;
    state.finishType = null;
    state.finishCulprit = -1;
    state.hinted = false;
    state.flashed = false;

    for (const p of players) {
      p.spin = 0;
      p.angle = rand(0, TAU);
      p.fatigue = 0;
      p.whips = 0;
      p.score = 0;
      p.age = 24;
      p.happy = 100;
      p.motion = 0;
      p.armed = true;
      p.started = false;
      p.idleTime = 0;
      p.wobble = 0;
      p.lastWhip = -10;
      p.impact = 0;
      p.fallen = false;
      p.fallKind = null;
      p.out = false;
      p.strikes = [];
      p.words = [];
    }

    state.forceEnd = 0;
    cam.motion = [0, 0];
    cam.prev = null;
    document.body.classList.remove('rest-theme');
    ui.flash.classList.remove('show');
    updateHud();
  }

  function showScreen(name) {
    ui.title.classList.toggle('active', name === 'title');
    ui.game.classList.toggle('active', name === 'game');
    ui.ending.classList.toggle('active', name === 'ending');
  }

  function showBanner(kicker, title, count) {
    ui.bannerKicker.textContent = kicker;
    ui.bannerTitle.textContent = title;
    ui.bannerCount.textContent = count || '';
    ui.banner.hidden = false;
  }

  function beginRound(n) {
    const rc = ROUNDS[n - 1];
    state.round = n;
    state.phase = 'intro';
    state.introTimer = 3.2;
    state.roundElapsed = 0;
    state.roundTime = rc.duration;
    state.finishType = null;
    state.finishCulprit = -1;
    state.hinted = false;
    state.flashed = false;

    for (const p of players) {
      p.spin = n === 1 ? 0 : n === 2 ? 46 : 78;
      p.started = n !== 1;
      p.wobble = 0;
      p.idleTime = 0;
      p.fatigue = Math.max(0, p.fatigue * 0.35);
      p.impact = 0;
      p.fallen = false;
      p.fallKind = null;
      p.out = false;
      p.strikes = [];
      p.words = [];
      p.armed = true;
      p.lastWhip = state.t;
      if (n > 1) {
        p.age += 6 + n * 2;
        p.happy = Math.max(0, p.happy - 10);
      }
      if (n === 2) p.age = Math.max(p.age, 42);
      if (n === 3) p.age = Math.max(p.age, 72);
    }

    state.forceEnd = 0;

    showBanner('ROUND ' + n, rc.label, '');
    ui.hint.textContent = '크게 휘두르면 1회로 인식됩니다';
    ui.hint.classList.remove('warn');
    updateHud();
  }

  function completeRound() {
    if (state.round >= 3) {
      finish('continue');
      return;
    }
    state.phase = 'clear';
    state.clearTimer = 2.2;
    showBanner(
      'ROUND ' + state.round + ' CLEAR',
      pick(['그럭저럭 버텼다', '오늘도 살아남았다', '겨우 하루가 지났다']),
      '+' + (4 + (state.round + 1) * 2) + '년'
    );
  }

  async function begin(withCamera) {
    const btn = ui.startBtn;
    ui.camError.hidden = true;

    if (withCamera) {
      btn.disabled = true;
      btn.textContent = '카메라 여는 중…';
      try {
        if (!cameraAlive()) await initCamera();
        state.keyFallback = false;
        ui.camBox.style.display = '';
      } catch (err) {
        ui.camError.hidden = false;
        ui.camError.textContent =
          '카메라를 열 수 없습니다. 권한을 허용하거나, localhost(https)에서 실행해 주세요. (' +
          (err && err.name ? err.name : 'error') + ')';
        ui.fallbackBtn.hidden = false;
        btn.disabled = false;
        btn.textContent = '다시 시도';
        return;
      }
      btn.disabled = false;
      btn.textContent = '카메라 켜고 시작';
    } else {
      state.keyFallback = true;
      ui.camBox.style.display = 'none';
    }

    resetGame();
    showScreen('game');
    requestAnimationFrame(() => beginRound(1));
  }

  function finish(type, culprit = -1) {
    if (state.phase !== 'play') return;
    state.phase = 'finishing';
    state.finishType = type;
    state.finishCulprit = culprit;
    state.finishTimer = type === 'rest' ? 1.0 : 1.3;
    ui.banner.hidden = true;

    if (culprit >= 0) {
      players[culprit].fallen = true;
      players[culprit].fallKind = type;
    }
  }

  function showFlash(text) {
    ui.flash.textContent = text;
    ui.flash.classList.remove('show');
    void ui.flash.offsetWidth;
    ui.flash.classList.add('show');
  }

  /* ───────────── update ───────────── */
  function update(dt) {
    state.t += dt;

    state.skyPhase = (state.worldTime / DAY_SECONDS) % 1;
    state.daylight = clamp(Math.cos((state.skyPhase - 0.25) * TAU) * 0.5 + 0.5, 0, 1);

    if (state.phase === 'intro') {
      state.introTimer -= dt;
      const left = state.introTimer;
      ui.bannerCount.textContent =
        left > 2.0 ? '' : String(Math.max(1, Math.min(3, Math.ceil(left / 0.7))));
      if (left <= 0) {
        state.phase = 'play';
        ui.banner.hidden = true;
        for (const p of players) p.lastWhip = state.t;
      }
      updateVisuals(dt);
      return;
    }

    if (state.phase === 'play') {
      updatePlay(dt);
    } else if (state.phase === 'clear') {
      state.clearTimer -= dt;
      if (state.clearTimer <= 0) beginRound(state.round + 1);
    } else if (state.phase === 'finishing') {
      state.finishTimer -= dt;
      if (state.finishTimer <= 0) showEnding();
    }

    updateVisuals(dt);
  }

  function updatePlay(dt) {
    const rc = ROUNDS[state.round - 1];
    const motion = state.keyFallback ? [0, 0] : sampleCamera();

    state.worldTime += dt;
    state.roundElapsed += dt;
    state.difficulty = clamp(state.roundElapsed / state.roundTime, 0, 1);

    const decay = rc.decay * (1 + 0.35 * state.difficulty);

    for (const p of players) {
      if (p.out) continue;
      p.motion = motion[p.id];

      if (!state.keyFallback) {
        if (p.motion > 3.4) {
          if (p.armed && state.t - p.lastWhip > 0.2) {
            strike(p, p.motion, rc);
            p.armed = false;
          }
        } else if (p.motion < 1.4) {
          p.armed = true;
        }
      }

      if (!p.started) {
        p.idleTime += dt;
        if (p.idleTime > 2.6) {
          if (state.round < 3) {
            downPlayer(p, 'fall');
            continue;
          }
          finish('fall', p.id);
          return;
        }
      }

      p.spin = Math.max(0, p.spin - decay * dt);
      const sn = p.spin / 100;

      if (p.spin > 1.5) p.wobble = 0;
      else if (p.started) {
        p.wobble += dt;
        if (p.wobble > 0.9) {
          if (state.round < 3) {
            downPlayer(p, 'fall');
            continue;
          }
          finish('fall', p.id);
          return;
        }
      }

      p.score += (6 + sn * 96) * dt;
      p.age += (0.03 + sn * 0.95) * dt;
      p.happy = Math.max(0, p.happy - (0.25 + sn * 2.4) * dt);

      if (state.t - p.lastWhip > 1.8) {
        p.fatigue = Math.max(0, p.fatigue - 5 * dt);
      }
      if (p.fatigue >= 100) {
        p.fatigue = 100;
        if (state.round < 3) {
          downPlayer(p, 'burnout');
          continue;
        }
        finish('burnout', p.id);
        return;
      }
    }

    // 둘 다 쓰러져도, 게임은 3라운드까지 간다
    if (players.every((p) => p.out)) {
      state.forceEnd += dt;
      if (state.forceEnd > 1.4) {
        completeRound();
        return;
      }
    } else {
      state.forceEnd = 0;
    }

    // 숨은 엔딩: 둘 다 동시에 멈춤
    if (
      !players.some((p) => p.out) &&
      players.every(
        (p) =>
          p.started &&
          p.whips >= 3 &&
          state.t - p.lastWhip > 2.6 &&
          p.spin > 26
      )
    ) {
      finish('rest');
      return;
    }

    if (state.roundElapsed >= state.roundTime) {
      completeRound();
      return;
    }

    if (!state.flashed && state.difficulty > 0.5 && state.round < 3) {
      state.flashed = true;
      showFlash('점점 빨라진다');
    }
    if (!state.hinted && state.round === 1 && state.roundElapsed > 14) {
      state.hinted = true;
      ui.hint.textContent = '…잠깐, 둘 다 동시에 채찍을 내려놓으면?';
      ui.hint.classList.add('warn');
    }
  }

  function downPlayer(p, kind) {
    p.out = true;
    p.fallen = true;
    p.fallKind = kind;
    p.spin = 0;
    p.wobble = 0;
    p.strikes = [];
    p.words = [];
    showFlash(p.name + ' 플레이어는 끌려갔다');
  }

  function strike(p, motion, rc) {
    if (p.out) return;
    const m = Math.min(motion, 12);
    const strength = clamp(m / 12, 0.2, 1.5);
    const power = rc.whipBase + m * rc.whipMotion;

    p.spin = Math.min(100, p.spin + power);
    p.fatigue = Math.min(
      100,
      p.fatigue + (rc.fatigue + strength * rc.fatigueMotion) * (1 + 0.4 * state.difficulty)
    );
    p.whips += 1;
    p.started = true;
    p.idleTime = 0;
    p.wobble = 0;
    p.lastWhip = state.t;
    p.impact = 1;
    p.score += 60 + strength * 90;
    p.happy = Math.max(0, p.happy - 0.9);

    p.strikes.push({ t: 0, dur: 0.44, dir: p.id === 0 ? -1 : 1 });
    if (p.strikes.length > 3) p.strikes.shift();

    spawnWord(p);
  }

  function spawnWord(p) {
    if (p.words.length >= 3) p.words.shift();
    p.words.push({
      text: pick(WORDS),
      side: p.whips % 2 === 0 ? -1 : 1,
      y: 0.14,
      vy: rand(-0.14, -0.09),
      life: 1.1,
      max: 1.1,
    });
  }

  function updateVisuals(dt) {
    for (const p of players) {
      if (!p.fallen) {
        p.angle = (p.angle + (2 + p.spin * 0.9) * dt) % TAU;
      }
      p.impact = Math.max(0, p.impact - dt * 5);

      for (const s of p.strikes) s.t += dt;
      p.strikes = p.strikes.filter((s) => s.t < s.dur);

      for (const w of p.words) {
        w.life -= dt;
        w.y += w.vy * dt;
      }
      p.words = p.words.filter((w) => w.life > 0);
    }

    updateHud();

    for (let i = 0; i < 2; i++) {
      const level = clamp((cam.motion[i] / 12) * 100, 0, 100);
      ui.meter[i].style.width = level.toFixed(0) + '%';
    }
  }

  function updateHud() {
    for (const p of players) {
      const i = p.id;
      const score = Math.floor(p.score).toLocaleString('ko-KR');
      if (ui.score[i].textContent !== score) ui.score[i].textContent = score;

      const happy = Math.round(p.happy);
      if (ui.happyVal[i].textContent !== String(happy)) {
        ui.happyVal[i].textContent = String(happy);
      }
      ui.happyBar[i].style.width = happy + '%';
      ui.happyBar[i].style.background = `hsl(${Math.round(happy * 1.2)}, 72%, 57%)`;

      const age = Math.floor(p.age) + '세';
      if (ui.age[i].textContent !== age) ui.age[i].textContent = age;

      ui.panels[i].classList.toggle('is-out', p.out);
    }

    ui.roundLabel.textContent = 'ROUND ' + state.round;

    const avgAge = (players[0].age + players[1].age) / 2;
    const year = 1 + Math.max(0, Math.floor(avgAge - 24));
    const yearText = year + '년';
    if (ui.year.textContent !== yearText) ui.year.textContent = yearText;

    const season = SEASONS[Math.floor(state.worldTime / 3) % 4];
    const seasonText = season.emoji + ' ' + season.name;
    if (ui.season.textContent !== seasonText) ui.season.textContent = seasonText;

    const remain = 1 - clamp(state.roundElapsed / state.roundTime, 0, 1);
    ui.roundProgress.style.width = (remain * 100).toFixed(1) + '%';
  }

  /* ───────────── ending ───────────── */
  function showEnding() {
    state.phase = 'ending';
    const type = state.finishType;
    const culprit = state.finishCulprit;
    const loser = culprit >= 0 ? players[culprit] : null;
    const avgAge = (players[0].age + players[1].age) / 2;
    const year = 1 + Math.max(0, Math.floor(avgAge - 24));

    const copy = {
      rest: {
        kicker: '숨은 엔딩',
        title: '함께 멈춤',
        desc: '두 사람이 동시에 채찍을 내려놓자, 세상이 조용해졌습니다. 아무도 늙지 않았습니다.',
        insight: '이 게임의 진짜 이기는 방법은 더 세게 치는 것이 아니라, 같이 멈추는 것이었습니다.',
      },
      continue: {
        kicker: '3라운드 종료',
        title: '계속 회전',
        desc: `세월은 벌써 ${year}년. 셋 다 살아남았습니다. 하지만 내일도, 그다음 날도 같은 속도로 돌아야 합니다.`,
        insight: '살아남은 것과 괜찮은 것은 다릅니다. 늙은 건 당신만이 아닙니다.',
      },
      burnout: {
        kicker: `ROUND ${state.round} · 번아웃`,
        title: `${loser ? loser.name : ''} 플레이어가 무너졌습니다`,
        desc: '쉬지 않고 돌다가, 다 늙어 부서졌습니다. 성공은 쌓였지만 행복은 남지 않았습니다.',
        insight: '몸은 성과보다 먼저 멈춥니다. 그런데 성과는 멈춘 뒤에도 남아 있지 않습니다.',
      },
      fall: {
        kicker: `ROUND ${state.round} · 탈락`,
        title: `${loser ? loser.name : ''} 플레이어가 뒤처졌습니다`,
        desc: '잠깐 멈췄을 뿐인데 게임은 바로 끝났습니다. 사회는 그것을 게으름이라고 불렀습니다.',
        insight: '멈출 수 있는 사회였는지, 스스로에게 물어보세요.',
      },
    }[type];

    $('#end-kicker').textContent = copy.kicker;
    $('#end-title').textContent = copy.title;
    $('#end-desc').textContent = copy.desc;
    $('#end-insight').textContent = copy.insight;

    const stateLabel = (p) => {
      if (type === 'rest') return '함께 멈춤';
      if (p.fallen) return p.fallKind === 'burnout' ? '번아웃' : '탈락';
      return '버팀';
    };

    for (const p of players) {
      const n = p.id + 1;
      $('#st-score-' + n).textContent = Math.floor(p.score).toLocaleString('ko-KR');
      $('#st-age-' + n).textContent = Math.floor(p.age) + '세';
      $('#st-happy-' + n).textContent = Math.round(p.happy) + '';
      $('#st-whip-' + n).textContent = p.whips + '회';
      $('#st-state-' + n).textContent = stateLabel(p);
    }

    document.body.classList.toggle('rest-theme', type === 'rest');
    showScreen('ending');
  }

  /* ───────────── render ───────────── */
  let lastTs = 0;
  let grainPattern = null;

  function makeGrain() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const img = g.createImageData(128, 128);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 16;
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  function frame(ts) {
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;

    update(dt);

    if (state.phase !== 'title' && state.phase !== 'ending') {
      renderStage();
    }
    requestAnimationFrame(frame);
  }

  function prepare(g) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = ui.stage.clientWidth;
    const H = ui.stage.clientHeight;
    if (!W || !H) return null;
    if (ui.stage.width !== Math.round(W * dpr) || ui.stage.height !== Math.round(H * dpr)) {
      ui.stage.width = Math.round(W * dpr);
      ui.stage.height = Math.round(H * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { W, H };
  }

  function renderStage() {
    const g = ui.stage.getContext('2d');
    const size = prepare(g);
    if (!size) return;
    const { W, H } = size;

    if (!grainPattern) {
      const gc = makeGrain();
      grainPattern = g.createPattern(gc, 'repeat');
    }

    const shake = Math.max(players[0].impact, players[1].impact) * 3;
    g.save();
    if (shake > 0.2) g.translate(rand(-shake, shake), rand(-shake, shake));

    drawScenes(g, W, H);

    const baseY = H * 0.9;
    const u = H / 560;
    const positions = [W * 0.3, W * 0.7];

    for (let i = 0; i < 2; i++) {
      drawCharacter(g, players[i], positions[i], baseY, u, i);
    }
    for (let i = 0; i < 2; i++) {
      drawStrikes(g, players[i], positions[i], baseY, u);
    }
    for (let i = 0; i < 2; i++) {
      drawWords(g, players[i], positions[i], baseY, u);
    }

    g.restore();

    // 낮/밤 조명
    if (state.daylight > 0.02) {
      g.save();
      g.globalCompositeOperation = 'screen';
      g.fillStyle = `rgba(255, 228, 176, ${0.02 + state.daylight * 0.17})`;
      g.fillRect(0, 0, W, H);
      g.restore();
    }
    g.fillStyle = `rgba(6, 10, 26, ${0.15 * (1 - state.daylight)})`;
    g.fillRect(0, 0, W, H);

    // 필름 그레인 + 비네트
    if (grainPattern) {
      g.save();
      g.globalAlpha = 0.24;
      g.fillStyle = grainPattern;
      g.fillRect(0, 0, W, H);
      g.restore();
    }

    const v = rg(g, W / 2, H / 2, Math.max(W, H) * 0.78, [
      [0, 'rgba(0,0,0,0)'],
      [1, 'rgba(0,0,0,0.44)'],
    ]);
    g.fillStyle = v;
    g.fillRect(0, 0, W, H);
  }

  /* ───────────── scenes ───────────── */

  const SCENE_FNS = [sceneOffice, sceneSubway, sceneStudy, sceneHome, sceneCafe, sceneSchool];

  function drawScenes(g, W, H) {
    const t = state.worldTime;
    const idx = Math.floor(t / SCENE_SECONDS) % SCENE_FNS.length;
    const local = t % SCENE_SECONDS;

    SCENE_FNS[idx](g, W, H, t, state.skyPhase);

    const fadeStart = SCENE_SECONDS - 1.3;
    if (local > fadeStart) {
      const a = (local - fadeStart) / 1.3;
      g.save();
      g.globalAlpha = a;
      SCENE_FNS[(idx + 1) % SCENE_FNS.length](g, W, H, t, state.skyPhase);
      g.restore();
    }
  }

  function skyColors(phase) {
    let a = SKY_STOPS[0];
    let b = SKY_STOPS[SKY_STOPS.length - 1];
    for (let i = 0; i < SKY_STOPS.length - 1; i++) {
      if (phase >= SKY_STOPS[i].p && phase <= SKY_STOPS[i + 1].p) {
        a = SKY_STOPS[i];
        b = SKY_STOPS[i + 1];
        break;
      }
    }
    const t = clamp((phase - a.p) / (b.p - a.p || 1), 0, 1);
    return { top: mixC(a.top, b.top, t), bot: mixC(a.bot, b.bot, t) };
  }

  function drawWindowSky(g, x, y, w, h, phase) {
    const { top, bot } = skyColors(phase);
    g.fillStyle = lg(g, 0, y, 0, y + h, [[0, rgbStr(top)], [1, rgbStr(bot)]]);
    g.fillRect(x, y, w, h);

    const isDay = phase < 0.5;
    const t = isDay ? phase / 0.5 : (phase - 0.5) / 0.5;
    const sx = x + w * (0.12 + 0.76 * t);
    const sy = y + h * (0.66 - 0.42 * Math.sin(Math.PI * t));

    glow(g, sx, sy, Math.max(w, h) * 0.5, isDay ? 'rgba(255,224,160,0.45)' : 'rgba(190,210,255,0.28)');
    g.fillStyle = isDay ? '#ffe6b4' : '#e8eeff';
    g.beginPath();
    g.arc(sx, sy, Math.max(4, Math.min(w, h) * 0.075), 0, TAU);
    g.fill();

    // 창밖 도시 실루엣
    g.fillStyle = 'rgba(8, 12, 20, 0.55)';
    for (let i = 0; i < 9; i++) {
      const bw = w / 9;
      const bh = h * (0.1 + hash(i * 3.1) * 0.22);
      g.fillRect(x + i * bw, y + h - bh, bw * 0.86, bh);
    }

    // 창틀
    g.strokeStyle = 'rgba(6, 9, 14, 0.85)';
    g.lineWidth = Math.max(3, w * 0.012);
    g.strokeRect(x, y, w, h);
    g.beginPath();
    g.moveTo(x + w / 2, y);
    g.lineTo(x + w / 2, y + h);
    g.moveTo(x, y + h / 2);
    g.lineTo(x + w, y + h / 2);
    g.stroke();
  }

  function floorPlane(g, W, H, y, top, bot) {
    g.fillStyle = lg(g, 0, y, 0, H, [[0, top], [1, bot]]);
    g.fillRect(0, y, W, H - y);
    g.strokeStyle = 'rgba(255,255,255,0.03)';
    g.lineWidth = 1;
    for (let i = -6; i <= 6; i++) {
      g.beginPath();
      g.moveTo(W / 2 + i * W * 0.01, y);
      g.lineTo(W / 2 + i * W * 0.16, H);
      g.stroke();
    }
  }

  function sceneOffice(g, W, H, t, phase) {
    if (drawAssetBg(ASSETS.office, g, W, H, t)) return;

    // 벽
    g.fillStyle = lg(g, 0, 0, 0, H, [[0, '#435b7a'], [0.42, '#2b3d57'], [1, '#101927']]);
    g.fillRect(0, 0, W, H);

    // 천장
    g.fillStyle = lg(g, 0, 0, 0, H * 0.13, [[0, '#131c2b'], [1, '#33475f']]);
    g.fillRect(0, 0, W, H * 0.13);

    // 창
    const wx = W * 0.35, wy = H * 0.075, ww = W * 0.3, wh = H * 0.3;
    drawWindowSky(g, wx, wy, ww, wh, phase);

    // 블라인드
    g.save();
    g.beginPath();
    g.rect(wx, wy, ww, wh);
    g.clip();
    g.fillStyle = 'rgba(12,18,28,0.26)';
    for (let i = 0; i < 13; i++) g.fillRect(wx, wy + i * (wh / 13), ww, wh / 38);
    g.restore();

    // 빛줄기
    g.save();
    g.globalCompositeOperation = 'screen';
    g.fillStyle = lg(g, 0, wy, 0, H, [[0, 'rgba(255,226,170,0.18)'], [1, 'rgba(255,226,170,0)']]);
    g.beginPath();
    g.moveTo(wx, wy);
    g.lineTo(wx + ww, wy);
    g.lineTo(wx + ww * 1.45, H);
    g.lineTo(wx - ww * 0.45, H);
    g.closePath();
    g.fill();
    g.restore();

    // 천장 조명
    for (let i = 0; i < 3; i++) {
      const lx = W * (0.08 + i * 0.33);
      g.fillStyle = 'rgba(205,230,255,0.24)';
      roundRect(g, lx, H * 0.038, W * 0.2, H * 0.015, H * 0.008);
      g.fill();
      glow(g, lx + W * 0.1, H * 0.045, W * 0.13, 'rgba(160,205,255,0.14)');
    }

    // 벽시계
    const clx = W * 0.2, cly = H * 0.17, cr = H * 0.04;
    g.fillStyle = 'rgba(235, 238, 242, 0.88)';
    g.beginPath();
    g.arc(clx, cly, cr, 0, TAU);
    g.fill();
    g.strokeStyle = 'rgba(30, 36, 46, 0.85)';
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(clx, cly);
    g.lineTo(clx + cr * 0.5, cly - cr * 0.18);
    g.moveTo(clx, cly);
    g.lineTo(clx - cr * 0.1, cly - cr * 0.62);
    g.stroke();

    // 바닥
    floorPlane(g, W, H, H * 0.7, '#22324b', '#090e17');

    // 책상과 모니터
    for (let i = 0; i < 3; i++) {
      const fx = 0.02 + i * 0.38;
      desk(g, W * fx, H * 0.635, W * 0.21, H * 0.15);
      monitor(g, W * (fx + 0.055), H * 0.548, W * 0.07, H * 0.072, t + fx * 10);
    }

    // 바닥 반사광
    glow(g, W * 0.5, H * 0.85, W * 0.55, 'rgba(90,150,255,0.07)');
  }

  function desk(g, x, y, w, h) {
    g.fillStyle = lg(g, 0, y, 0, y + h * 0.2, [[0, '#4a5a72'], [1, '#1b2534']]);
    roundRect(g, x, y, w, h * 0.18, 4);
    g.fill();
    g.fillStyle = '#101724';
    g.fillRect(x + w * 0.08, y + h * 0.18, w * 0.035, h * 0.82);
    g.fillRect(x + w * 0.885, y + h * 0.18, w * 0.035, h * 0.82);
    g.fillStyle = 'rgba(255,255,255,0.14)';
    g.fillRect(x, y, w, 1.5);
  }

  function monitor(g, x, y, w, h, t) {
    g.fillStyle = '#060a10';
    roundRect(g, x - w * 0.08, y - h * 0.12, w * 1.16, h * 1.18, 4);
    g.fill();
    const pulse = 0.5 + 0.5 * Math.sin(t * 2.2 + x);
    g.fillStyle = lg(g, 0, y, 0, y + h, [
      [0, `rgba(150,215,255,${0.5 + pulse * 0.15})`],
      [1, `rgba(60,140,235,${0.4 + pulse * 0.15})`],
    ]);
    g.fillRect(x, y, w, h);
    g.fillStyle = 'rgba(230,245,255,0.6)';
    for (let i = 0; i < 3; i++) {
      g.fillRect(x + w * 0.1, y + h * (0.22 + i * 0.22), w * (0.55 + i * 0.1), h * 0.05);
    }
    g.fillStyle = '#0a0f18';
    g.fillRect(x + w * 0.45, y + h * 1.06, w * 0.1, h * 0.12);
    glow(g, x + w / 2, y + h / 2, w * 1.8, 'rgba(100,180,255,0.2)');
  }

  function sceneSubway(g, W, H, t, phase) {
    if (drawAssetBg(ASSETS.subway, g, W, H, t)) return;

    g.fillStyle = lg(g, 0, 0, 0, H, [[0, '#48505f'], [0.45, '#2c303b'], [1, '#0c0e13']]);
    g.fillRect(0, 0, W, H);

    // 금속 패널
    g.strokeStyle = 'rgba(255,255,255,0.07)';
    g.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      const x = W * (0.01 + i * 0.14);
      g.beginPath();
      g.moveTo(x, H * 0.1);
      g.lineTo(x, H * 0.74);
      g.stroke();
    }

    // 창문 (지나가는 빛)
    const wy = H * 0.15, wh = H * 0.32;
    for (let i = 0; i < 3; i++) {
      const wx = W * (0.1 + i * 0.29);
      const ww = W * 0.21;
      g.save();
      roundRect(g, wx, wy, ww, wh, 14);
      g.clip();
      g.fillStyle = lg(g, wx, 0, wx + ww, 0, [[0, '#0b1018'], [0.5, '#1c2b3c'], [1, '#0b1018']]);
      g.fillRect(wx, wy, ww, wh);
      for (let k = 0; k < 6; k++) {
        const p = (t * 0.16 + k * 0.19) % 1;
        g.fillStyle = `rgba(180,220,255,${0.1 + hash(k + i) * 0.18})`;
        g.fillRect(wx + p * ww * 1.5 - ww * 0.25, wy + wh * 0.12, ww * 0.06, wh * 0.76);
      }
      g.fillStyle = 'rgba(255, 220, 170, 0.08)';
      g.fillRect(wx, wy + wh * 0.7, ww, wh * 0.3);
      g.restore();
      g.strokeStyle = 'rgba(6,9,14,0.75)';
      g.lineWidth = 6;
      roundRect(g, wx, wy, ww, wh, 14);
      g.stroke();
      g.strokeStyle = 'rgba(200,220,255,0.12)';
      g.lineWidth = 1.5;
      roundRect(g, wx + 3, wy + 3, ww - 6, wh - 6, 11);
      g.stroke();
    }

    // 천장 조명
    for (let i = 0; i < 5; i++) {
      const lx = W * (0.03 + i * 0.19);
      g.fillStyle = 'rgba(215,235,255,0.3)';
      roundRect(g, lx, H * 0.035, W * 0.15, H * 0.014, 8);
      g.fill();
      glow(g, lx + W * 0.075, H * 0.042, W * 0.1, 'rgba(180,215,255,0.16)');
    }

    floorPlane(g, W, H, H * 0.72, '#23262f', '#08090d');

    seatBench(g, -W * 0.03, H * 0.63, W * 0.27, H * 0.12);
    seatBench(g, W * 0.76, H * 0.63, W * 0.27, H * 0.12);

    pole(g, W * 0.235, H * 0.09, H * 0.65);
    pole(g, W * 0.765, H * 0.09, H * 0.65);

    g.strokeStyle = 'rgba(210,220,235,0.22)';
    g.lineWidth = Math.max(4, H * 0.008);
    g.beginPath();
    g.moveTo(0, H * 0.185);
    g.lineTo(W, H * 0.185);
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.1)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(0, H * 0.185 - 3);
    g.lineTo(W, H * 0.185 - 3);
    g.stroke();

    glow(g, W * 0.5, H * 0.4, W * 0.55, 'rgba(110,160,235,0.08)');
  }

  function seatBench(g, x, y, w, h) {
    g.fillStyle = lg(g, 0, y, 0, y + h, [[0, '#a3563f'], [1, '#4a2620']]);
    roundRect(g, x, y, w, h, 8);
    g.fill();
    g.fillStyle = 'rgba(255,180,140,0.16)';
    g.fillRect(x, y, w, 2);
    g.strokeStyle = 'rgba(0,0,0,0.4)';
    g.lineWidth = 2;
    for (let i = 1; i < 4; i++) {
      g.beginPath();
      g.moveTo(x + (w * i) / 4, y);
      g.lineTo(x + (w * i) / 4, y + h);
      g.stroke();
    }
  }

  function pole(g, x, y, h) {
    g.fillStyle = lg(g, x - 6, 0, x + 6, 0, [
      [0, '#4b515e'],
      [0.4, '#c9d2e2'],
      [0.6, '#8d95a5'],
      [1, '#3a3f4a'],
    ]);
    g.fillRect(x - 5, y, 10, h);
    g.fillStyle = 'rgba(255,255,255,0.25)';
    g.fillRect(x - 1.5, y, 2, h);
  }

  function sceneStudy(g, W, H, t, phase) {
    g.fillStyle = lg(g, 0, 0, 0, H, [[0, '#3a2c1e'], [0.55, '#22180f'], [1, '#0b0704']]);
    g.fillRect(0, 0, W, H);

    glow(g, W * 0.5, H * 0.12, W * 0.55, 'rgba(255,196,120,0.12)');

    // 작은 창 (도시 야경)
    const wx = W * 0.08, wy = H * 0.12, ww = W * 0.14, wh = H * 0.24;
    drawWindowSky(g, wx, wy, ww, wh, phase);

    // 부스 두 줄
    for (let row = 0; row < 2; row++) {
      const y = H * (0.52 + row * 0.16);
      const sc = row === 0 ? 0.78 : 1;
      for (let k = 0; k < 4; k++) {
        const x = W * (0.03 + k * 0.245);
        const bw = W * 0.215;

        // 칸막이
        g.fillStyle = lg(g, 0, y - H * 0.06, 0, y, [[0, '#5a442c'], [1, '#2c2015']]);
        roundRect(g, x, y - H * 0.055 * sc, bw, H * 0.065 * sc, 6);
        g.fill();

        // 책상
        g.fillStyle = lg(g, 0, y, 0, y + H * 0.03, [[0, '#3a2a1b'], [1, '#1b120a']]);
        g.fillRect(x, y + H * 0.008, bw, H * 0.016 * sc);

        // 스탠드
        const lx = x + bw * 0.72;
        const ly = y - H * 0.05 * sc;
        g.strokeStyle = '#4a3826';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(lx, y - H * 0.002);
        g.lineTo(lx, ly);
        g.stroke();
        glow(g, lx, ly, W * 0.075, 'rgba(255,186,100,0.3)');
        g.fillStyle = '#ffe0a8';
        g.beginPath();
        g.arc(lx, ly, Math.max(2.5, W * 0.0045), 0, TAU);
        g.fill();

        // 책상 위 빛 웅덩이
        g.fillStyle = 'rgba(255, 190, 110, 0.1)';
        g.beginPath();
        g.ellipse(lx, y + H * 0.012, W * 0.05, H * 0.012, 0, 0, TAU);
        g.fill();
      }
    }

    floorPlane(g, W, H, H * 0.72, '#1d140c', '#070403');

    // 천장 조명
    for (let i = 0; i < 3; i++) {
      const x = W * (0.18 + i * 0.28);
      g.fillStyle = 'rgba(255,214,150,0.1)';
      roundRect(g, x - W * 0.05, H * 0.03, W * 0.1, H * 0.012, 6);
      g.fill();
      glow(g, x, H * 0.04, W * 0.1, 'rgba(255,200,130,0.08)');
    }

    // 벽시계
    const cx2 = W * 0.82, cy2 = H * 0.16, cr = H * 0.045;
    g.fillStyle = 'rgba(230, 220, 200, 0.75)';
    g.beginPath();
    g.arc(cx2, cy2, cr, 0, TAU);
    g.fill();
    g.strokeStyle = '#2a2018';
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(cx2, cy2);
    g.lineTo(cx2 + cr * 0.5, cy2 - cr * 0.15);
    g.moveTo(cx2, cy2);
    g.lineTo(cx2 - cr * 0.08, cy2 - cr * 0.6);
    g.stroke();
  }

  function sceneHome(g, W, H, t, phase) {
    g.fillStyle = lg(g, 0, 0, 0, H, [[0, '#4a3550'], [0.5, '#2a1d31'], [1, '#0d0812']]);
    g.fillRect(0, 0, W, H);

    // 창
    const wx = W * 0.06, wy = H * 0.11, ww = W * 0.27, wh = H * 0.36;
    drawWindowSky(g, wx, wy, ww, wh, phase);

    // 커튼
    g.fillStyle = lg(g, 0, wy, 0, wy + wh, [[0, '#6b3a5c'], [1, '#3a1f33']]);
    g.beginPath();
    g.moveTo(wx - W * 0.02, wy - H * 0.02);
    g.quadraticCurveTo(wx + ww * 0.1, wy + wh * 0.4, wx - W * 0.012, wy + wh + H * 0.02);
    g.lineTo(wx - W * 0.035, wy + wh + H * 0.02);
    g.lineTo(wx - W * 0.035, wy - H * 0.02);
    g.closePath();
    g.fill();
    g.beginPath();
    g.moveTo(wx + ww + W * 0.02, wy - H * 0.02);
    g.quadraticCurveTo(wx + ww * 0.9, wy + wh * 0.4, wx + ww + W * 0.012, wy + wh + H * 0.02);
    g.lineTo(wx + ww + W * 0.035, wy + wh + H * 0.02);
    g.lineTo(wx + ww + W * 0.035, wy - H * 0.02);
    g.closePath();
    g.fill();

    // 창빛
    g.save();
    g.globalCompositeOperation = 'screen';
    g.fillStyle = lg(g, 0, wy, 0, H, [[0, 'rgba(255,226,180,0.16)'], [1, 'rgba(255,226,180,0)']]);
    g.beginPath();
    g.moveTo(wx, wy);
    g.lineTo(wx + ww, wy);
    g.lineTo(wx + ww * 1.5, H);
    g.lineTo(wx - ww * 0.5, H);
    g.closePath();
    g.fill();
    g.restore();

    floorPlane(g, W, H, H * 0.7, '#2c1f33', '#0a060d');

    // 소파
    const sx = W * 0.66, sy = H * 0.6, sw = W * 0.3, sh = H * 0.17;
    g.fillStyle = lg(g, 0, sy, 0, sy + sh, [[0, '#7a5a86'], [1, '#3a2a44']]);
    roundRect(g, sx, sy, sw, sh, 18);
    g.fill();
    g.fillStyle = lg(g, 0, sy - sh * 0.36, 0, sy, [[0, '#8a6a96'], [1, '#4a3656']]);
    roundRect(g, sx + sw * 0.035, sy - sh * 0.36, sw * 0.93, sh * 0.62, 16);
    g.fill();
    g.fillStyle = 'rgba(255,220,245,0.12)';
    roundRect(g, sx + sw * 0.07, sy - sh * 0.3, sw * 0.86, sh * 0.1, 12);
    g.fill();

    // 쿠션
    g.fillStyle = '#b06a86';
    roundRect(g, sx + sw * 0.12, sy - sh * 0.18, sw * 0.18, sh * 0.28, 10);
    g.fill();

    // 스탠드
    const lx = W * 0.95, ly = H * 0.34;
    g.strokeStyle = '#2a2230';
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(lx, H * 0.72);
    g.lineTo(lx, ly);
    g.stroke();
    g.fillStyle = '#4a3a52';
    g.beginPath();
    g.moveTo(lx - W * 0.04, ly);
    g.lineTo(lx + W * 0.04, ly);
    g.lineTo(lx + W * 0.024, ly - H * 0.065);
    g.lineTo(lx - W * 0.024, ly - H * 0.065);
    g.closePath();
    g.fill();
    glow(g, lx, ly + H * 0.02, W * 0.17, 'rgba(255,196,120,0.28)');
    glow(g, lx, H * 0.72, W * 0.1, 'rgba(255,180,110,0.12)');

    // 러그
    g.fillStyle = 'rgba(120, 70, 110, 0.28)';
    g.beginPath();
    g.ellipse(W * 0.5, H * 0.9, W * 0.28, H * 0.065, 0, 0, TAU);
    g.fill();

    // 화분
    const px = W * 0.02, py = H * 0.72;
    g.fillStyle = '#3a2a22';
    g.beginPath();
    g.moveTo(px + W * 0.03, py);
    g.lineTo(px + W * 0.055, py);
    g.lineTo(px + W * 0.05, py + H * 0.07);
    g.lineTo(px + W * 0.035, py + H * 0.07);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(90, 150, 110, 0.55)';
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.ellipse(
        px + W * (0.042 + Math.cos(i * 1.6) * 0.012),
        py - H * (0.01 + Math.abs(Math.sin(i * 1.2)) * 0.05),
        W * 0.016,
        H * 0.03,
        i * 0.6,
        0,
        TAU
      );
      g.fill();
    }

    glow(g, W * 0.5, H * 0.3, W * 0.55, 'rgba(220,140,190,0.05)');
  }

  function sceneCafe(g, W, H, t, phase) {
    g.fillStyle = lg(g, 0, 0, 0, H, [[0, '#4a2f1d'], [0.5, '#2a1a10'], [1, '#0c0603']]);
    g.fillRect(0, 0, W, H);

    // 벽돌
    g.strokeStyle = 'rgba(255,220,180,0.07)';
    g.lineWidth = 1.5;
    for (let r = 0; r < 8; r++) {
      const y = H * (0.06 + r * 0.075);
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(W, y);
      g.stroke();
      const off = r % 2 ? W * 0.045 : 0;
      for (let c = 0; c < 12; c++) {
        const x = off + c * W * 0.09;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x, y + H * 0.075);
        g.stroke();
      }
    }

    // 창
    const wx = W * 0.06, wy = H * 0.11, ww = W * 0.22, wh = H * 0.32;
    drawWindowSky(g, wx, wy, ww, wh, phase);

    floorPlane(g, W, H, H * 0.7, '#2a1a10', '#080403');

    // 카운터
    const cx = W * 0.64, cy = H * 0.6, cw = W * 0.32, ch = H * 0.18;
    g.fillStyle = lg(g, 0, cy, 0, cy + ch, [[0, '#6b4227'], [1, '#2a170d']]);
    roundRect(g, cx, cy, cw, ch, 12);
    g.fill();
    g.fillStyle = 'rgba(255,214,160,0.22)';
    g.fillRect(cx, cy, cw, 2.5);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    for (let i = 1; i < 4; i++) {
      g.fillRect(cx + (cw * i) / 4, cy, 1, ch);
    }

    // 병
    for (let i = 0; i < 6; i++) {
      const bx = cx + cw * (0.12 + i * 0.14);
      const bh = H * (0.035 + hash(i * 3.7) * 0.05);
      g.fillStyle = ['#8a5a33', '#9a6a3a', '#4a7a66', '#8a3a52', '#6a6a9a', '#7a5a3a'][i];
      roundRect(g, bx - W * 0.008, cy - bh, W * 0.016, bh, 4);
      g.fill();
      g.fillStyle = 'rgba(255,226,190,0.3)';
      g.fillRect(bx - W * 0.005, cy - bh + 3, 2, bh * 0.7);
    }

    // 팬던트 조명
    for (let i = 0; i < 3; i++) {
      const lx = W * (0.24 + i * 0.2), ly = H * 0.22;
      g.strokeStyle = 'rgba(220,190,150,0.5)';
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(lx, 0);
      g.lineTo(lx, ly);
      g.stroke();
      g.fillStyle = lg(g, 0, ly, 0, ly + H * 0.03, [[0, '#5a4030'], [1, '#22150d']]);
      g.beginPath();
      g.moveTo(lx - W * 0.022, ly + H * 0.025);
      g.quadraticCurveTo(lx, ly - H * 0.012, lx + W * 0.022, ly + H * 0.025);
      g.closePath();
      g.fill();
      g.fillStyle = '#ffdca0';
      g.beginPath();
      g.ellipse(lx, ly + H * 0.026, W * 0.012, H * 0.006, 0, 0, TAU);
      g.fill();
      glow(g, lx, ly + H * 0.03, W * 0.15, 'rgba(255,186,96,0.3)');
    }

    // 칠판 메뉴
    g.fillStyle = lg(g, 0, H * 0.19, 0, H * 0.4, [[0, '#241a13'], [1, '#14100c']]);
    roundRect(g, W * 0.36, H * 0.19, W * 0.17, H * 0.21, 8);
    g.fill();
    g.strokeStyle = 'rgba(210, 185, 150, 0.28)';
    g.lineWidth = 2;
    roundRect(g, W * 0.36, H * 0.19, W * 0.17, H * 0.21, 8);
    g.stroke();
    g.fillStyle = 'rgba(235, 220, 195, 0.35)';
    for (let i = 0; i < 4; i++) {
      g.fillRect(W * 0.375, H * (0.24 + i * 0.038), W * (0.11 - i * 0.012), 2);
    }

    // 화분
    const px = W * 0.9, py = H * 0.74;
    g.fillStyle = '#3a2a1e';
    g.beginPath();
    g.moveTo(px - W * 0.02, py);
    g.lineTo(px + W * 0.02, py);
    g.lineTo(px + W * 0.015, py + H * 0.06);
    g.lineTo(px - W * 0.015, py + H * 0.06);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(90, 150, 110, 0.5)';
    for (let i = 0; i < 5; i++) {
      g.beginPath();
      g.ellipse(
        px + Math.cos(i * 1.7) * W * 0.028,
        py - H * 0.04 - Math.abs(Math.sin(i)) * H * 0.04,
        W * 0.014,
        H * 0.035,
        i * 0.5,
        0,
        TAU
      );
      g.fill();
    }

    glow(g, W * 0.5, H * 0.3, W * 0.6, 'rgba(255,150,70,0.05)');
  }

  function sceneSchool(g, W, H, t, phase) {
    if (drawAssetBg(ASSETS.classroom, g, W, H, t)) return;

    g.fillStyle = lg(g, 0, 0, 0, H, [[0, '#3c5560'], [0.5, '#243942'], [1, '#0b1216']]);
    g.fillRect(0, 0, W, H);

    // 칠판
    const bx = W * 0.33, by = H * 0.12, bw = W * 0.34, bh = H * 0.31;
    g.fillStyle = lg(g, 0, by, 0, by + bh, [[0, '#3f6a5c'], [1, '#24413a']]);
    roundRect(g, bx, by, bw, bh, 10);
    g.fill();
    g.strokeStyle = 'rgba(200, 230, 215, 0.22)';
    g.lineWidth = 2;
    for (let i = 0; i < 5; i++) {
      g.beginPath();
      g.moveTo(bx + bw * 0.07, by + bh * (0.26 + i * 0.14));
      g.lineTo(bx + bw * (0.38 + hash(i * 7.3) * 0.5), by + bh * (0.26 + i * 0.14));
      g.stroke();
    }
    g.fillStyle = 'rgba(240, 245, 240, 0.16)';
    g.fillRect(bx, by + bh + H * 0.014, bw, H * 0.012);

    // 분필 자국
    g.fillStyle = 'rgba(230, 240, 235, 0.1)';
    g.beginPath();
    g.ellipse(bx + bw * 0.2, by + bh * 0.8, W * 0.03, H * 0.006, 0, 0, TAU);
    g.fill();

    // 시계
    const clx = W * 0.5, cly = H * 0.075, cr = H * 0.038;
    g.fillStyle = 'rgba(235, 238, 240, 0.9)';
    g.beginPath();
    g.arc(clx, cly, cr, 0, TAU);
    g.fill();
    g.strokeStyle = '#1a1f26';
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(clx, cly);
    g.lineTo(clx + cr * 0.45, cly - cr * 0.2);
    g.moveTo(clx, cly);
    g.lineTo(clx - cr * 0.1, cly - cr * 0.55);
    g.stroke();

    // 창문
    drawWindowSky(g, W * 0.76, H * 0.13, W * 0.19, H * 0.31, phase);

    floorPlane(g, W, H, H * 0.7, '#24333b', '#080e12');

    // 책상
    for (let i = 0; i < 3; i++) {
      schoolDesk(g, W * (0.03 + i * 0.13), H * 0.66, W * 0.11, H * 0.11);
    }
    for (let i = 0; i < 3; i++) {
      schoolDesk(g, W * (0.76 + i * 0.08), H * 0.66, W * 0.11, H * 0.11);
    }

    glow(g, W * 0.5, H * 0.45, W * 0.55, 'rgba(120,190,170,0.06)');
  }

  function schoolDesk(g, x, y, w, h) {
    g.fillStyle = lg(g, 0, y, 0, y + h * 0.2, [[0, '#5a6b70'], [1, '#26343a']]);
    roundRect(g, x, y, w, h * 0.17, 4);
    g.fill();
    g.fillStyle = '#141d22';
    g.fillRect(x + w * 0.1, y + h * 0.17, w * 0.05, h * 0.83);
    g.fillRect(x + w * 0.85, y + h * 0.17, w * 0.05, h * 0.83);
    g.fillStyle = 'rgba(220, 240, 250, 0.18)';
    g.fillRect(x, y, w, 1.5);
  }

  /* ───────────── characters ───────────── */

  function faceStage(p) {
    if (p.fallen) return 'out';
    if (p.fatigue > 74) return 'broken';
    if (p.age > 62) return 'tired';
    if (p.spin > 86) return 'strained';
    if (p.spin > 58) return 'forced';
    if (p.spin > 22) return 'ok';
    return 'anxious';
  }

  function drawCharacter(g, p, cx, baseY, u, index) {
    const sn = clamp(p.spin / 100, 0, 1);
    const stage = faceStage(p);
    const ageF = clamp((p.age - 26) / 38, 0, 1);

    glow(g, cx, baseY - 170 * u, 220 * u, hexA(p.color, 0.08 + sn * 0.1));

    g.save();
    g.fillStyle = `rgba(0,0,0,${0.35 + sn * 0.1})`;
    g.beginPath();
    g.ellipse(cx, baseY + 6 * u, (100 + sn * 12) * u, 22 * u, 0, 0, TAU);
    g.fill();
    g.restore();

    drawDisc(g, p, cx, baseY, u);

    g.save();
    g.translate(cx, baseY);
    if (p.fallen) {
      const dir = p.id === 0 ? 1 : -1;
      g.translate(dir * 44 * u, -14 * u);
      g.rotate(dir * 1.32);
      g.globalAlpha = 0.9;
      g.scale(u, u);
      drawFigure(g, p, stage, ageF, 1, 1, false);
    } else {
      const wob = p.started && sn < 0.16 ? Math.sin(state.t * 16) * 0.035 * (1 - sn / 0.16) : 0;
      g.rotate(wob + ageF * 0.055);
      g.translate(Math.sin(state.t * 19) * ageF * 1.8, Math.cos(state.t * 13) * ageF * 1.2);
      g.scale(1 + p.impact * 0.045, 1 - p.impact * 0.045);
      g.scale(u, u);

      const ghosts = sn > 0.45 ? 2 : sn > 0.15 ? 1 : 0;
      for (let i = ghosts; i >= 1; i--) {
        const xs = 0.5 + 0.5 * Math.abs(Math.cos(p.angle - i * 0.55));
        drawFigure(g, p, stage, ageF, 0.14 / i, xs, true);
      }
      const xs = 0.5 + 0.5 * Math.abs(Math.cos(p.angle));
      drawFigure(g, p, stage, ageF, 1, xs, false);
    }
    g.restore();

    void index;
  }

  function drawDisc(g, p, cx, baseY, u) {
    const sn = clamp(p.spin / 100, 0, 1);
    const rx = 118 * u;
    const ry = 26 * u;

    g.save();
    g.translate(cx, baseY);

    g.strokeStyle = hexA(p.color, 0.18 + sn * 0.3);
    g.lineWidth = 1.5 * u;
    g.beginPath();
    g.ellipse(0, 0, rx, ry, 0, 0, TAU);
    g.stroke();

    const ticks = 26;
    for (let i = 0; i < ticks; i++) {
      const a = p.angle * 1.5 + (i / ticks) * TAU;
      const px = Math.cos(a) * rx;
      const py = Math.sin(a) * ry;
      const len = (4 + sn * 9) * u;
      g.strokeStyle = hexA(p.color, 0.22 + sn * 0.5);
      g.lineWidth = (1 + sn * 1.6) * u;
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(px + Math.cos(a) * len, py + Math.sin(a) * len);
      g.stroke();
    }

    if (sn > 0.04) {
      for (let i = 0; i < 2; i++) {
        const a0 = p.angle * 1.5 + i * 2.4;
        g.strokeStyle = hexA(p.color, (0.18 + sn * 0.3) * (1 - i * 0.3));
        g.lineWidth = (3 - i) * u;
        g.beginPath();
        g.ellipse(0, 0, rx, ry, 0, a0, a0 + 0.8);
        g.stroke();
      }
    }
    g.restore();
  }

  function drawFigure(g, p, stage, ageF, alpha, xs, simple) {
    g.save();
    g.globalAlpha = alpha;
    g.scale(xs, 1);

    if (simple) {
      g.fillStyle = p.color;
      g.beginPath();
      g.moveTo(0, 6);
      g.bezierCurveTo(-30, -40, -58, -92, -76, -132);
      g.lineTo(76, -132);
      g.bezierCurveTo(58, -92, 30, -40, 0, 6);
      g.closePath();
      g.fill();
      g.fillRect(-36, -212, 72, 82);
      g.beginPath();
      g.arc(0, -252, 46, 0, TAU);
      g.fill();
      g.restore();
      return;
    }

    const c = p.color;
    const dark = p.dim;
    const skin = '#f6d3b3';
    const hairDark = p.sex === 'm' ? [38, 46, 64] : [72, 44, 58];
    const hairCol = mixC(hairDark, [222, 225, 232], Math.min(1, ageF * 1.05));

    // ── 콘(치마) ──
    const cg = g.createLinearGradient(-80, 0, 80, 0);
    cg.addColorStop(0, shade(dark, -0.35));
    cg.addColorStop(0.18, shade(c, -0.1));
    cg.addColorStop(0.42, shade(c, 0.32));
    cg.addColorStop(0.68, c);
    cg.addColorStop(1, shade(dark, -0.4));
    g.fillStyle = cg;
    g.beginPath();
    g.moveTo(0, 6);
    g.bezierCurveTo(-32, -42, -60, -94, -78, -132);
    g.lineTo(78, -132);
    g.bezierCurveTo(60, -94, 32, -42, 0, 6);
    g.closePath();
    g.fill();

    // 콘 접힘
    g.strokeStyle = 'rgba(0,0,0,0.12)';
    g.lineWidth = 2;
    for (let i = -2; i <= 2; i++) {
      g.beginPath();
      g.moveTo(i * 26, -120);
      g.quadraticCurveTo(i * 14, -60, 0, 2);
      g.stroke();
    }
    // 콘 하이라이트
    g.strokeStyle = 'rgba(255,255,255,0.16)';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(-46, -118);
    g.quadraticCurveTo(-26, -60, -4, -8);
    g.stroke();

    // 허리 밴드
    g.fillStyle = shade(c, -0.32);
    roundRect(g, -40, -142, 80, 18, 9);
    g.fill();

    // ── 몸통 ──
    const tg = g.createLinearGradient(-38, 0, 38, 0);
    tg.addColorStop(0, shade(dark, -0.2));
    tg.addColorStop(0.35, c);
    tg.addColorStop(0.55, shade(c, 0.28));
    tg.addColorStop(1, shade(dark, -0.25));
    g.fillStyle = tg;
    roundRect(g, -37, -214, 74, 78, 22);
    g.fill();

    // 접힘
    g.strokeStyle = 'rgba(0,0,0,0.1)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(-12, -206);
    g.quadraticCurveTo(-16, -170, -10, -142);
    g.stroke();

    // ── 지팡이 (많이 늙었을 때) ──
    if (ageF > 0.5 && !p.fallen) {
      const caneX = 112;
      const caneTop = -150;
      g.lineCap = 'round';
      g.strokeStyle = '#8a6a48';
      g.lineWidth = 9;
      g.beginPath();
      g.moveTo(caneX + 6, 2);
      g.lineTo(caneX + 12, caneTop + 8);
      g.stroke();
      g.lineWidth = 8;
      g.beginPath();
      g.arc(caneX - 8, caneTop, 15, -Math.PI * 0.15, Math.PI * 0.72, true);
      g.stroke();
      g.strokeStyle = 'rgba(255,224,180,0.22)';
      g.lineWidth = 2.5;
      g.beginPath();
      g.moveTo(caneX + 2, 0);
      g.lineTo(caneX + 8, caneTop + 10);
      g.stroke();
    }

    // ── 팔 ──
    const ag = g.createLinearGradient(-120, -210, 120, -150);
    ag.addColorStop(0, shade(dark, -0.15));
    ag.addColorStop(0.3, c);
    ag.addColorStop(0.55, shade(c, 0.25));
    ag.addColorStop(1, shade(dark, -0.2));
    g.strokeStyle = ag;
    g.lineWidth = 25;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-30, -198);
    g.quadraticCurveTo(-82, -206 - ageF * 14, -116, -176 - ageF * 18);
    g.stroke();
    g.beginPath();
    g.moveTo(30, -198);
    g.quadraticCurveTo(82, -206 - ageF * 14, 116, -176 - ageF * 18);
    g.stroke();

    // 손
    g.fillStyle = skin;
    g.beginPath();
    g.arc(-118, -176 - ageF * 18, 9, 0, TAU);
    g.arc(118, -176 - ageF * 18, 9, 0, TAU);
    g.fill();

    // ── 목 ──
    g.fillStyle = shade(skin, -0.16);
    g.fillRect(-11, -224, 22, 20);

    // ── 머리카락(뒤) ──
    if (p.sex === 'f') {
      g.fillStyle = rgbStr(mixC(hairDark, [255, 255, 255], 0.05 + ageF * 0.6));
      g.beginPath();
      g.ellipse(-42, -228, 15, 48, 0.1, 0, TAU);
      g.ellipse(42, -228, 15, 48, -0.1, 0, TAU);
      g.fill();
    }

    // ── 머리 ──
    const hg = g.createRadialGradient(-14, -268, 4, 0, -252, 52);
    hg.addColorStop(0, '#ffe6cc');
    hg.addColorStop(0.55, skin);
    hg.addColorStop(1, '#d9a583');
    g.fillStyle = hg;
    g.beginPath();
    g.arc(0, -252, 41, 0, TAU);
    g.fill();

    // 귀
    g.fillStyle = shade(skin, -0.08);
    g.beginPath();
    g.ellipse(-41, -250, 7, 11, 0, 0, TAU);
    g.ellipse(41, -250, 7, 11, 0, 0, TAU);
    g.fill();

    // ── 머리카락(앞) ──
    const hg2 = g.createLinearGradient(0, -296, 0, -240);
    hg2.addColorStop(0, rgbStr(mixC(hairCol, [255, 255, 255], 0.18)));
    hg2.addColorStop(1, rgbStr(hairCol));
    g.fillStyle = hg2;
    g.beginPath();
    g.arc(0, -254, 43, Math.PI * 0.98, Math.PI * 2.02);
    g.quadraticCurveTo(34, -250, 30, -262);
    g.quadraticCurveTo(14, -272, 2, -264);
    g.quadraticCurveTo(-14, -274, -30, -262);
    g.quadraticCurveTo(-35, -252, -42, -254);
    g.closePath();
    g.fill();

    // 앞머리 하이라이트
    g.strokeStyle = 'rgba(255,255,255,0.16)';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(-4, -258, 32, Math.PI * 1.12, Math.PI * 1.45);
    g.stroke();

    // ── 얼굴 ──
    drawFace(g, p, stage, ageF);

    // ── 나이 든 몸 ──
    if (ageF > 0.25) {
      g.strokeStyle = `rgba(90, 60, 40, ${0.18 + ageF * 0.3})`;
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(-15, -238);
      g.quadraticCurveTo(-10, -235, -6, -238);
      g.moveTo(15, -238);
      g.quadraticCurveTo(10, -235, 6, -238);
      g.stroke();

      // 팔자 주름
      g.beginPath();
      g.moveTo(-14, -242);
      g.quadraticCurveTo(-19, -234, -15, -228);
      g.moveTo(14, -242);
      g.quadraticCurveTo(19, -234, 15, -228);
      g.stroke();

      if (ageF > 0.55) {
        g.beginPath();
        g.moveTo(-10, -272);
        g.quadraticCurveTo(0, -269, 10, -272);
        g.moveTo(-8, -278);
        g.quadraticCurveTo(0, -275, 8, -278);
        g.stroke();
      }
      if (ageF > 0.6) {
        g.fillStyle = 'rgba(150, 100, 75, 0.3)';
        g.beginPath();
        g.arc(-22, -270, 2.4, 0, TAU);
        g.arc(23, -246, 2, 0, TAU);
        g.arc(10, -280, 1.6, 0, TAU);
        g.fill();
      }
    }

    // 피로의 흔적
    if (!p.fallen) {
      if (p.fatigue > 62) {
        const a = alpha * clamp((p.fatigue - 62) / 38, 0, 1);
        g.globalAlpha = a;
        g.fillStyle = '#9fd6ff';
        teardrop(g, 36, -268, 5);
        teardrop(g, -40, -258, 4);
        g.globalAlpha = alpha;
      }
      if (p.fatigue > 86) {
        g.globalAlpha = alpha * clamp((p.fatigue - 86) / 14, 0, 1);
        g.strokeStyle = 'rgba(255,255,255,0.65)';
        g.lineWidth = 1.5;
        crack(g, -6, -296, 8, 10);
        crack(g, 34, -20, 6, 14);
        g.globalAlpha = alpha;
      }
    }

    g.restore();
  }

  function drawFace(g, p, stage, ageF) {
    const ink = '#2a2231';
    const sad = p.happy < 28;
    const hairBase = p.sex === 'm' ? [38, 46, 64] : [72, 44, 58];
    const browCol = ageF > 0.5 ? rgbStr(mixC(hairBase, [238, 240, 244], ageF)) : ink;

    // 볼터치
    g.fillStyle = 'rgba(255,140,140,0.16)';
    g.beginPath();
    g.ellipse(-26, -238, 9, 5, 0, 0, TAU);
    g.ellipse(26, -238, 9, 5, 0, 0, TAU);
    g.fill();

    g.lineCap = 'round';
    g.lineJoin = 'round';

    if (stage === 'out') {
      g.strokeStyle = ink;
      g.lineWidth = 3.4;
      for (const s of [-1, 1]) {
        g.beginPath();
        g.moveTo(s * 17 - 5, -254);
        g.lineTo(s * 17 + 5, -246);
        g.moveTo(s * 17 + 5, -254);
        g.lineTo(s * 17 - 5, -246);
        g.stroke();
      }
      g.beginPath();
      g.arc(0, -230, 7, Math.PI, 0, true);
      g.stroke();
      return;
    }

    if (stage === 'strained' || stage === 'broken') {
      g.strokeStyle = ink;
      g.lineWidth = 3.4;
      for (const s of [-1, 1]) {
        g.beginPath();
        g.moveTo(s * 17 - 6, -258);
        g.lineTo(s * 17, -252);
        g.lineTo(s * 17 - 6, -246);
        g.stroke();
      }
      g.fillStyle = '#3a2a33';
      g.beginPath();
      g.ellipse(0, -230, 7, 9, 0, 0, TAU);
      g.fill();
      g.strokeStyle = 'rgba(160,214,255,0.9)';
      g.lineWidth = 2.4;
      g.beginPath();
      g.moveTo(-34, -262);
      g.quadraticCurveTo(-38, -252, -35, -246);
      g.moveTo(34, -262);
      g.quadraticCurveTo(38, -252, 35, -246);
      g.stroke();
      return;
    }

    if (stage === 'tired') {
      g.strokeStyle = ink;
      g.lineWidth = 3;
      for (const s of [-1, 1]) {
        // 반쯤 감긴 눈
        g.beginPath();
        g.moveTo(s * 17 - 6, -251);
        g.quadraticCurveTo(s * 17, -255, s * 17 + 6, -251);
        g.stroke();
        g.beginPath();
        g.moveTo(s * 17 - 7, -257);
        g.quadraticCurveTo(s * 17, -252, s * 17 + 7, -257);
        g.stroke();
      }
      // 지친 입
      g.beginPath();
      g.moveTo(-8, -230);
      g.quadraticCurveTo(0, -226, 8, -230);
      g.stroke();
      g.fillStyle = 'rgba(160,214,255,0.85)';
      teardrop(g, 34, -270, 4.2);
      return;
    }

    if (stage === 'forced') {
      g.strokeStyle = ink;
      g.lineWidth = 3.2;
      for (const s of [-1, 1]) {
        g.beginPath();
        g.moveTo(s * 17 - 7, -250);
        g.quadraticCurveTo(s * 17, -258, s * 17 + 7, -250);
        g.stroke();
      }
      g.beginPath();
      g.moveTo(-12, -232);
      g.quadraticCurveTo(0, -220, 12, -232);
      g.stroke();
      g.fillStyle = 'rgba(160,214,255,0.9)';
      teardrop(g, 36, -272, 4.5);
      return;
    }

    // 기본: 또렷한 눈
    for (const s of [-1, 1]) {
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.ellipse(s * 17, -252, 6.5, 8.5, 0, 0, TAU);
      g.fill();
      g.fillStyle = ink;
      g.beginPath();
      g.ellipse(s * 17 + (sad ? -1 : 0), -251, 4.4, 6, 0, 0, TAU);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.95)';
      g.beginPath();
      g.arc(s * 17 + 1.8, -254, 1.9, 0, TAU);
      g.fill();
    }

    // 눈썹
    g.strokeStyle = browCol;
    g.lineWidth = 2.6;
    g.beginPath();
    if (sad) {
      g.moveTo(-24, -268);
      g.lineTo(-12, -265);
      g.moveTo(24, -268);
      g.lineTo(12, -265);
    } else if (stage === 'anxious') {
      g.moveTo(-24, -270);
      g.lineTo(-12, -266);
      g.moveTo(24, -270);
      g.lineTo(12, -266);
    } else {
      g.moveTo(-24, -267);
      g.lineTo(-12, -269);
      g.moveTo(24, -267);
      g.lineTo(12, -269);
    }
    g.stroke();

    // 입
    g.strokeStyle = ink;
    g.lineWidth = 2.6;
    g.beginPath();
    if (sad || stage === 'anxious') {
      g.moveTo(-6, -230);
      g.quadraticCurveTo(0, -235, 6, -230);
    } else {
      g.moveTo(-6, -233);
      g.quadraticCurveTo(0, -227, 6, -233);
    }
    g.stroke();

    // 눈밑 그늘
    if (p.fatigue > 40 || ageF > 0.3) {
      g.strokeStyle = `rgba(90, 70, 80, ${0.15 + ageF * 0.25})`;
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(-23, -243);
      g.quadraticCurveTo(-17, -240, -11, -243);
      g.moveTo(11, -243);
      g.quadraticCurveTo(17, -240, 23, -243);
      g.stroke();
    }
  }

  /* ───────────── whip / words ───────────── */

  function drawStrikes(g, p, cx, baseY, u) {
    if (!p.strikes.length) return;

    const dir = p.id === 0 ? -1 : 1;
    const ox = cx + dir * 300 * u;
    const oy = baseY - 70 * u;
    const cxp = cx + dir * 190 * u;
    const cyp = baseY - 360 * u;
    const tx = cx + dir * 6 * u;
    const ty = baseY - 190 * u;

    for (const s of p.strikes) {
      const k = clamp(s.t / s.dur, 0, 1);
      const ext = easeOut(clamp(k / 0.42, 0, 1));
      const fade = 1 - clamp((k - 0.74) / 0.26, 0, 1);

      const pointAt = (t) => {
        const mt = 1 - t;
        return {
          x: mt * mt * ox + 2 * mt * t * cxp + t * t * tx,
          y: mt * mt * oy + 2 * mt * t * cyp + t * t * ty,
        };
      };

      g.save();
      g.lineCap = 'round';
      g.lineJoin = 'round';

      // 손잡이
      g.globalAlpha = 0.95 * fade;
      g.strokeStyle = '#6b4a30';
      g.lineWidth = 12 * u + 2;
      g.beginPath();
      g.moveTo(ox + dir * 30 * u, oy + 26 * u);
      g.lineTo(ox, oy);
      g.stroke();

      const segs = 12;
      let prev = { x: ox, y: oy };
      for (let i = 1; i <= segs; i++) {
        const t = (i / segs) * ext;
        const pt = pointAt(t);
        g.globalAlpha = 0.2 * fade;
        g.strokeStyle = '#ffffff';
        g.lineWidth = lerp(18, 3, i / segs) * u;
        g.beginPath();
        g.moveTo(prev.x, prev.y);
        g.lineTo(pt.x, pt.y);
        g.stroke();

        g.globalAlpha = 0.98 * fade;
        g.strokeStyle = '#f2ead2';
        g.lineWidth = lerp(8, 1.4, i / segs) * u;
        g.beginPath();
        g.moveTo(prev.x, prev.y);
        g.lineTo(pt.x, pt.y);
        g.stroke();
        prev = pt;
      }

      // 충돌
      if (k > 0.36 && k < 0.78) {
        const a = 1 - (k - 0.36) / 0.42;
        g.globalAlpha = a;
        g.strokeStyle = '#fff3c4';
        g.lineWidth = 2.2 * u + 1;
        for (let i = 0; i < 9; i++) {
          const ang = (i / 9) * TAU + dir * 0.4;
          const r1 = 8 * u;
          const r2 = (18 + 8 * Math.sin(i * 2.1)) * u;
          g.beginPath();
          g.moveTo(tx + Math.cos(ang) * r1, ty + Math.sin(ang) * r1);
          g.lineTo(tx + Math.cos(ang) * r2, ty + Math.sin(ang) * r2);
          g.stroke();
        }
        g.globalAlpha = a * 0.35;
        g.fillStyle = '#fff2b8';
        g.beginPath();
        g.arc(tx, ty, 26 * u, 0, TAU);
        g.fill();
      }
      g.restore();
    }
  }

  function drawWords(g, p, cx, baseY, u) {
    if (!p.words.length) return;
    const fs = clamp(u * 30, 11, 20);
    g.save();
    g.font = `800 ${fs}px -apple-system, "Apple SD Gothic Neo", sans-serif`;
    g.textAlign = 'center';
    g.lineJoin = 'round';
    g.lineWidth = 4;
    let i = 0;
    for (const w of p.words) {
      const a = clamp(w.life / w.max, 0, 1);
      const x = cx + w.side * (72 + (1 - w.life / w.max) * 30) * u;
      const y = baseY - (300 + i * 34 + (0.35 - w.y) * 120) * u;
      g.globalAlpha = a;
      g.strokeStyle = 'rgba(0,0,0,0.6)';
      g.strokeText(w.text, x, y);
      g.fillStyle = p.color;
      g.fillText(w.text, x, y);
      i++;
    }
    g.restore();
  }

  /* ───────────── shape helpers ───────────── */

  function roundRect(g, x, y, w, h, r) {
    const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    g.beginPath();
    g.moveTo(x + rr, y);
    g.arcTo(x + w, y, x + w, y + h, rr);
    g.arcTo(x + w, y + h, x, y + h, rr);
    g.arcTo(x, y + h, x, y, rr);
    g.arcTo(x, y, x + w, y, rr);
    g.closePath();
  }

  function teardrop(g, x, y, r) {
    g.beginPath();
    g.moveTo(x, y - r * 1.6);
    g.quadraticCurveTo(x + r, y + r * 0.3, x, y + r * 1.2);
    g.quadraticCurveTo(x - r, y + r * 0.3, x, y - r * 1.6);
    g.fill();
  }

  function crack(g, x, y, w, h) {
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + w * 0.5, y + h * 0.5);
    g.lineTo(x + w * 0.2, y + h);
    g.moveTo(x + w * 0.5, y + h * 0.5);
    g.lineTo(x + w * 1.4, y + h * 0.7);
    g.stroke();
  }

  /* ───────────── input / boot ───────────── */

  ui.startBtn.addEventListener('click', () => begin(true));
  ui.fallbackBtn.addEventListener('click', () => begin(false));

  $('#restart-btn').addEventListener('click', () => {
    resetGame();
    showScreen('game');
    requestAnimationFrame(() => beginRound(1));
  });

  $('#home-btn').addEventListener('click', () => {
    if (cam.stream) {
      cam.stream.getTracks().forEach((t) => t.stop());
      cam.stream = null;
      cam.ready = false;
    }
    ui.cam.srcObject = null;
    showScreen('title');
    state.phase = 'title';
    ui.startBtn.disabled = false;
    ui.startBtn.textContent = '카메라 켜고 시작';
    ui.fallbackBtn.hidden = true;
    ui.camError.hidden = true;
  });

  window.addEventListener('keydown', (e) => {
    if (!state.keyFallback || state.phase !== 'play' || e.repeat) return;
    const k = e.key.toLowerCase();
    if (k === 'f') strike(players[0], 9, ROUNDS[state.round - 1]);
    else if (k === 'j') strike(players[1], 9, ROUNDS[state.round - 1]);
  });

  requestAnimationFrame(frame);
})();
