/* eslint-disable no-unused-vars */
(function () {
  'use strict';

  const W = CONFIG.W;
  const H = CONFIG.H;
  const GY = CONFIG.GROUND_Y;

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const camPanel = document.getElementById('camPanel');

  const FONT = '"Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", system-ui, sans-serif';
  const NUM_WORDS = ['', '하나', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟', '아홉', '열!'];

  const G = {
    state: 'title',
    stateT: 0,
    total: 0,

    count: 0,
    belly: 0,
    bellyNeed: 3,
    bursts: 0,
    candy: 0,
    escapes: 0,

    cakes: [],
    candies: [],
    parts: [],
    floats: [],

    sib: { x: 200 },
    tiger: {
      x: 720, dir: -1, stun: 0, hop: 0,
      mode: 'patrol', modeT: 0, lungeT: 9, targetX: 720
    },
    grace: 0,

    charging: false,
    charge: 0,

    impatience: 0,
    pendingPlay: 0,

    shake: 0,
    flash: 0,
    hitFlash: 0,

    caughtFrom: 'play',
    escapePresses: 0,
    escapeProg: 0,

    tigerSay: '',
    tigerSayT: 0,
    hint: '',
    hintT: 0,

    ending: 'plain',
    loseReason: 'eaten',
    tug: { value: 0.5, time: 0, surgeT: 4.5, warn: 0, surge: 0, p1: 0, p2: 0 },
    stars: [],
    particlesBoost: 0
  };

  const STARS = [];
  for (let i = 0; i < 70; i++) {
    STARS.push({
      x: Math.random() * W,
      y: Math.random() * (GY - 120),
      r: Math.random() * 1.8 + 0.6,
      p: Math.random() * Math.PI * 2
    });
  }

  // ---------- 유틸 ----------
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rand = (a, b) => a + Math.random() * (b - a);
  const lerp = (a, b, t) => a + (b - a) * t;

  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  }

  function rr(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function text(str, x, y, size, color, align, weight, baseline) {
    ctx.font = (weight || 600) + ' ' + size + 'px ' + FONT;
    ctx.fillStyle = color;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = baseline || 'alphabetic';
    ctx.fillText(str, x, y);
  }

  function textShadow(str, x, y, size, color, align, weight, baseline) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = 10;
    text(str, x, y, size, color, align, weight, baseline);
    ctx.restore();
  }

  function circle(x, y, r, color) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }

  // ---------- 상태 전환 ----------
  function setState(s) {
    G.state = s;
    G.stateT = 0;
    G.charging = false;
    G.charge = 0;
  }

  function resetRun() {
    G.count = 0;
    G.belly = 0;
    G.bellyNeed = CONFIG.HIT_PLAN[0];
    G.bursts = 0;
    G.candy = 0;
    G.escapes = 0;
    G.cakes = [];
    G.candies = [];
    G.parts = [];
    G.floats = [];
    G.sib.x = 210;
    G.tiger.x = 720;
    G.tiger.dir = -1;
    G.tiger.stun = 0;
    G.tiger.mode = 'patrol';
    G.tiger.modeT = 0;
    G.tiger.lungeT = rand(CONFIG.LUNGE_MIN, CONFIG.LUNGE_MAX);
    G.tiger.targetX = 720;
    G.grace = 0;
    G.impatience = 0;
    G.pendingPlay = 0;
    G.ending = 'plain';
    G.loseReason = 'eaten';
    G.tug = { value: CONFIG.TUG_START, time: 0, surgeT: CONFIG.TUG_SURGE_EVERY, warn: 0, surge: 0, p1: 0, p2: 0 };
    G.total = 0;
    G.shake = 0;
    G.flash = 0;
    G.hitFlash = 0;
    G.tigerSay = '';
    G.tigerSayT = 0;
  }

  function beginIntro() {
    resetRun();
    setState('intro');
    Sfx.ensure();
    Camera.showPanel(false);
  }

  function beginTutorial() {
    setState('tutorial');
    G.count = 0;
    G.belly = 0;
    G.bellyNeed = CONFIG.HIT_PLAN[0];
    G.cakes = [];
    G.candies = [];
    G.pendingPlay = 0;
    G.tiger.x = 760;
    G.tiger.stun = 0;
    G.tiger.mode = 'patrol';
    G.tiger.lungeT = 999;
    G.impatience = 0;
  }

  function beginPlay() {
    setState('play');
    G.count = 0;
    G.belly = 0;
    G.bellyNeed = CONFIG.HIT_PLAN[Math.min(G.bursts, CONFIG.HIT_PLAN.length - 1)];
    G.impatience = 0;
    G.pendingPlay = 0;
    G.tiger.stun = 0;
    G.tiger.mode = 'patrol';
    G.tiger.lungeT = rand(CONFIG.LUNGE_MIN, CONFIG.LUNGE_MAX);
    G.grace = 1.0;
    Camera.showPanel(false);
  }

  function beginClimax() {
    setState('climax');
    G.count = 9;
    G.belly = 0;
    G.bellyNeed = 1;
    G.cakes = [];
    G.candies = [];
    G.tiger.x = 760;
    G.tiger.dir = -1;
    G.tiger.stun = 0;
    G.tiger.mode = 'patrol';
    G.tiger.lungeT = 999;
    G.grace = 0.6;
    G.hint = '마지막 박! 한 방에 승부한다';
    G.hintT = 3;
    Sfx.climax();
  }

  function executeCaught(from) {
    if (G.state === 'caught') return;
    G.caughtFrom = from;
    setState('caught');
    G.count = CONFIG.MAX_COUNT;
    G.cakes = [];
    G.escapePresses = 0;
    G.escapeProg = 0;
    G.charging = false;
    Camera.resetEscape();
    Camera.showPanel(true);
    Sfx.caught();
  }

  function resumeFromCaught() {
    G.escapes++;
    Sfx.escape();
    Camera.showPanel(false);
    if (G.caughtFrom === 'climax') {
      setState('climax');
      G.count = 9;
      G.belly = 0;
      G.bellyNeed = 1;
    } else {
      setState('play');
      G.count = 5;
      G.belly = 0;
      G.bellyNeed = CONFIG.HIT_PLAN[Math.min(G.bursts, CONFIG.HIT_PLAN.length - 1)];
      G.impatience = 0;
    }
    G.tiger.stun = 0;
    G.tiger.mode = 'return';
    G.grace = CONFIG.GRACE_SEC;
    G.hint = '손을 흔들어 호랑이를 따돌렸다!';
    G.hintT = 2.2;
  }

  function winGame() {
    G.ending = G.escapes === 0 ? 'tiger' : 'plain';
    setState('win');
    G.charging = false;
    Camera.showPanel(false);
    Sfx.win();
  }

  function loseGame() {
    setState('lose');
    G.charging = false;
    Camera.showPanel(false);
    Sfx.lose();
  }

  // ---------- 효과 ----------
  function spawnParts(x, y, n, color) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = rand(60, 420);
      G.parts.push({
        x, y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - 120,
        life: rand(0.4, 1.0),
        max: 1,
        color: color || '#ffe6a0',
        size: rand(2, 5)
      });
    }
  }

  function addFloat(str, x, y, color, size) {
    G.floats.push({
      str, x, y,
      color: color || '#fff',
      size: size || 18,
      life: 1.1,
      max: 1.1
    });
  }

  function updateParticles(dt) {
    for (const p of G.parts) {
      p.vy += 900 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
    }
    G.parts = G.parts.filter((p) => p.life > 0);

    for (const f of G.floats) {
      f.y -= 42 * dt;
      f.life -= dt;
    }
    G.floats = G.floats.filter((f) => f.life > 0);
  }

  // ---------- 입력/게임 규칙 ----------
  function throwCake(charge, mode) {
    const speed = CONFIG.THROW_MIN + (CONFIG.THROW_MAX - CONFIG.THROW_MIN) * charge;
    const ang = CONFIG.THROW_ANGLE;
    const ox = G.sib.x + 26;
    const oy = GY - 96;
    G.cakes.push(new RiceCake(ox, oy, Math.cos(ang) * speed, -Math.sin(ang) * speed));
    Sfx.throwCake();

    if (mode !== 'climax') {
      G.count = Math.min(CONFIG.MAX_COUNT, G.count + 1);
      G.tigerSay = NUM_WORDS[clamp(G.count, 1, 10)] || '열!';
      G.tigerSayT = 0.9;
      Sfx.count();
    }
  }

  function onCakeHit(mode) {
    Sfx.hit();
    G.shake = Math.max(G.shake, 7);
    G.hitFlash = 0.12;
    G.tiger.hop = 1;
    spawnParts(G.tiger.x + rand(-30, 30), GY - 82, 8, '#ffe6a0');

    if (mode !== 'climax') {
      G.count = Math.max(0, G.count - 1);
    }

    G.belly++;
    if (G.belly >= G.bellyNeed) {
      burst(mode);
    } else {
      addFloat('-1', G.tiger.x + rand(-40, 40), GY - 190, '#9be7c4', 20);
    }
  }

  function onCakeMiss(mode) {
    Sfx.miss();
    if (mode === 'climax') {
      executeCaught('climax');
    }
  }

  function burst(mode) {
    Sfx.burst();
    G.shake = 16;
    G.flash = 0.45;
    G.tiger.stun = 1.3;
    spawnParts(G.tiger.x, GY - 82, 46, '#ffe6a0');
    spawnParts(G.tiger.x, GY - 82, 18, '#ff9db0');

    const n = 4 + (Math.random() < 0.45 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const targetX = 120 + Math.random() * 300;
      G.candies.push(new Candy(G.tiger.x + rand(-30, 30), GY - 92, targetX));
    }

    G.count = 0;
    G.belly = 0;
    addFloat('터졌다!', G.tiger.x, GY - 210, '#ffd166', 28);

    if (mode === 'climax') {
      beginTug();
      return;
    }
    if (mode === 'tutorial') {
      G.pendingPlay = 1.4;
      return;
    }

    G.bursts++;
    G.bellyNeed = CONFIG.HIT_PLAN[Math.min(G.bursts, CONFIG.HIT_PLAN.length - 1)];
  }

  // ---------- 2라운드: 줄다리기 ----------
  function beginTug() {
    setState('tug');
    G.tug = {
      value: CONFIG.TUG_START,
      time: 0,
      surgeT: 3.0,
      warn: 0,
      surge: 0,
      p1: 0,
      p2: 0
    };
    G.tiger.stun = 0;
    G.tiger.mode = 'patrol';
    G.tiger.hop = 0;
    Camera.showPanel(false);
    Sfx.climax();
  }

  function updateTug(dt) {
    const t = G.tug;

    if (G.stateT < CONFIG.TUG_INTRO) return;

    t.time += dt;

    if (Input.wasPressed('Space')) {
      t.value += CONFIG.TUG_PRESS;
      t.p1 = 1;
      Sfx.tugTick();
    }
    if (Input.wasPressed('Enter')) {
      t.value += CONFIG.TUG_PRESS;
      t.p2 = 1;
      Sfx.tugTick();
    }

    // 호랑이의 당김
    if (t.surge > 0) {
      t.surge -= dt;
      t.value -= CONFIG.TUG_SURGE_DRAIN * dt;
    } else if (t.warn > 0) {
      t.warn -= dt;
      if (t.warn <= 0) t.surge = CONFIG.TUG_SURGE_LEN;
    } else {
      t.surgeT -= dt;
      if (t.surgeT <= 0) {
        t.surgeT = CONFIG.TUG_SURGE_EVERY;
        t.warn = CONFIG.TUG_SURGE_WARN;
        Sfx.growl();
      }
    }
    t.value -= CONFIG.TUG_DRAIN * dt;

    t.p1 = Math.max(0, t.p1 - dt * 5);
    t.p2 = Math.max(0, t.p2 - dt * 5);

    t.value = clamp(t.value, 0, 1.2);

    if (t.value >= 1) {
      winGame();
      return;
    }
    if (t.value <= 0) {
      G.loseReason = 'tug';
      loseGame();
      return;
    }
    if (t.time >= CONFIG.TUG_TIME) {
      G.loseReason = 'tug';
      loseGame();
    }
  }

  function updateTiger(dt, tut, climax) {
    const t = G.tiger;
    if (t.stun > 0) { t.stun -= dt; return; }
    if (tut) { t.x = 760; return; }

    const speed = climax
      ? CONFIG.CLIMAX_TIGER_SPEED
      : Math.min(230, 80 + G.count * 18 + G.bursts * 12);

    switch (t.mode) {
      case 'patrol': {
        t.x += t.dir * speed * dt;
        if (t.x < CONFIG.TIGER_MIN_X) { t.x = CONFIG.TIGER_MIN_X; t.dir = 1; }
        if (t.x > CONFIG.TIGER_MAX_X) { t.x = CONFIG.TIGER_MAX_X; t.dir = -1; }
        if (!climax) {
          t.lungeT -= dt;
          if (t.lungeT <= 0 && G.grace <= 0) {
            t.mode = 'windup';
            t.modeT = CONFIG.LUNGE_WINDUP;
            Sfx.growl();
          }
        }
        break;
      }
      case 'windup': {
        t.modeT -= dt;
        t.x += Math.sin(performance.now() / 26) * 1.8; // 부르르 떨기
        if (t.modeT <= 0) {
          t.targetX = clamp(G.sib.x, CONFIG.SIB_MIN_X, CONFIG.SIB_MAX_X);
          t.dir = t.targetX < t.x ? -1 : 1;
          t.mode = 'dash';
          t.modeT = 1.4;
          Sfx.dash();
        }
        break;
      }
      case 'dash': {
        const d = t.targetX - t.x;
        const step = CONFIG.LUNGE_SPEED * dt;
        if (Math.abs(d) <= step) {
          t.x = t.targetX;
          t.mode = 'rest';
          t.modeT = CONFIG.LUNGE_REST;
          G.shake = Math.max(G.shake, 6);
        } else {
          t.x += Math.sign(d) * step;
        }
        t.modeT -= dt;
        if (t.modeT <= 0) { t.mode = 'rest'; t.modeT = CONFIG.LUNGE_REST; }
        break;
      }
      case 'rest': {
        t.modeT -= dt;
        if (t.modeT <= 0) { t.mode = 'return'; }
        break;
      }
      case 'return': {
        const target = 700;
        t.x = Math.min(target, t.x + CONFIG.RETURN_SPEED * dt);
        if (t.x >= target - 2) {
          t.x = target;
          t.mode = 'patrol';
          t.dir = -1;
          t.lungeT = rand(CONFIG.LUNGE_MIN, CONFIG.LUNGE_MAX);
        }
        break;
      }
    }
  }

  function updateWorld(dt, mode) {
    const tut = mode === 'tutorial';
    const climax = mode === 'climax';

    // P1: 이동
    if (Input.isDown('KeyA')) G.sib.x -= CONFIG.MOVE_SPEED * dt;
    if (Input.isDown('KeyD')) G.sib.x += CONFIG.MOVE_SPEED * dt;
    G.sib.x = clamp(G.sib.x, CONFIG.SIB_MIN_X, CONFIG.SIB_MAX_X);

    // P2: Space를 꾹 눌러 힘 조절, 떼면 발사
    const holding = Input.isDown('Space');
    if (holding) {
      if (!G.charging) {
        G.charging = true;
        G.charge = 0;
      }
      G.charge = Math.min(1, G.charge + dt / CONFIG.CHARGE_TIME);
    } else if (G.charging) {
      G.charging = false;
      throwCake(G.charge, mode);
      G.charge = 0;
    }

    // 떡 업데이트 + 명중 판정
    for (const c of G.cakes) {
      c.update(dt);
      if (!c.dead && !c.hit) {
        const dx = c.x - G.tiger.x;
        const dy = c.y - (GY - 82);
        const rr2 = CONFIG.BELLY_R + c.r;
        if (dx * dx + dy * dy < rr2 * rr2) {
          c.hit = true;
          c.dead = true;
          onCakeHit(mode);
          if (G.state !== mode) {
            // 상태가 바뀌었으면(터짐/승리/잡힘) 이번 프레임은 여기서 종료
            return;
          }
        }
      }
    }
    const missed = [];
    G.cakes = G.cakes.filter((c) => {
      if (c.dead) {
        if (!c.hit) missed.push(c);
        return false;
      }
      return true;
    });
    for (const m of missed) {
      if (G.state === 'caught' || G.state === 'win') break;
      onCakeMiss(mode);
    }
    if (G.state !== mode) return;

    // 사탕
    const sx = G.sib.x;
    const sy = GY - 55;
    for (const c of G.candies) {
      c.update(dt);
      if (!c.dead) {
        if (Math.abs(c.x - sx) < 48 && Math.abs(c.y - sy) < 78) {
          c.dead = true;
          G.candy++;
          Sfx.candy();
          spawnParts(c.x, c.y, 7, c.color);
          addFloat('+1', c.x, c.y - 20, '#ffd166', 18);
        }
      }
    }
    G.candies = G.candies.filter((c) => !c.dead);

    // 호랑이 AI (순찰 / 덮치기)
    G.grace = Math.max(0, G.grace - dt);
    updateTiger(dt, tut, climax);
    G.tiger.hop = Math.max(0, G.tiger.hop - dt * 3);

    // 호랑이와 가까워지면 즉시 잡힌다
    if (!tut && G.grace <= 0 && G.tiger.mode !== 'return') {
      if (Math.abs(G.sib.x - G.tiger.x) < CONFIG.CATCH_DIST) {
        executeCaught(climax ? 'climax' : 'play');
        return;
      }
    }

    if (G.tigerSayT > 0) G.tigerSayT -= dt;
    if (G.hintT > 0) G.hintT -= dt;

    // 튜토리얼 → 본게임
    if (tut) {
      if (G.pendingPlay > 0) {
        G.pendingPlay -= dt;
        if (G.pendingPlay <= 0) beginPlay();
      }
      return;
    }

    // 본게임 규칙
    if (mode === 'play') {
      G.impatience += dt;
      if (G.impatience >= CONFIG.IMPATIENCE_SEC) {
        G.impatience = 0;
        if (G.count < CONFIG.MAX_COUNT) {
          G.count++;
          G.tigerSay = '…' + (NUM_WORDS[clamp(G.count, 1, 10)] || '열');
          G.tigerSayT = 0.8;
          Sfx.count();
        }
      }

      if (G.count >= CONFIG.MAX_COUNT && G.cakes.length === 0) {
        executeCaught('play');
        return;
      }

      if (G.candy >= CONFIG.CANDY_GOAL || G.bursts >= 6) {
        beginClimax();
        return;
      }
    }
  }

  // ---------- 상태별 업데이트 ----------
  function update(dt) {
    G.stateT += dt;
    G.shake = Math.max(0, G.shake - dt * 42);
    G.flash = Math.max(0, G.flash - dt * 2.4);
    G.hitFlash = Math.max(0, G.hitFlash - dt);

    updateParticles(dt);
    Camera.update(dt);

    if (G.state !== 'title') {
      if (G.state !== 'win' && G.state !== 'lose') G.total += dt;
    }

    Camera.showPanel(G.state === 'caught');
    if (G.state === 'caught') {
      const el = document.getElementById('camFill');
      if (el) el.style.width = Math.round(G.escapeProg * 100) + '%';
    }

    switch (G.state) {
      case 'title':
        if (Input.wasPressed('Space') || Input.wasPressed('Enter')) {
          Camera.start();
          beginIntro();
        } else if (Input.wasPressed('KeyC')) {
          Camera.start();
        }
        break;

      case 'intro':
        if (G.stateT > 1.6 && (Input.wasPressed('Space') || Input.wasPressed('Enter'))) {
          beginTutorial();
        } else if (G.stateT >= CONFIG.INTRO_SEC) {
          beginTutorial();
        }
        break;

      case 'tutorial':
        updateWorld(dt, 'tutorial');
        if (G.state === 'tutorial' && G.stateT >= CONFIG.TUTORIAL_SEC) beginPlay();
        break;

      case 'play':
        updateWorld(dt, 'play');
        break;

      case 'climax':
        updateWorld(dt, 'climax');
        break;

      case 'tug':
        updateTug(dt);
        break;

      case 'caught':
        updateCaught(dt);
        break;

      case 'win':
      case 'lose':
        if (G.stateT > 7.0 && (Input.wasPressed('Space') || Input.wasPressed('Enter'))) {
          resetRun();
          setState('title');
        }
        break;
    }
  }

  function updateCaught(dt) {
    if (Input.wasPressed('Space')) {
      G.escapePresses++;
      Sfx.count();
    }

    const keyProg = Math.min(1, G.escapePresses / CONFIG.ESCAPE_PRESSES);
    const handProg = Camera.status === 'ready' ? Camera.escapeProgress() : 0;
    G.escapeProg = Math.max(keyProg, handProg);

    if (G.escapeProg >= 1) {
      resumeFromCaught();
      return;
    }

    if (G.stateT >= CONFIG.ESCAPE_SEC) {
      loseGame();
    }
  }

  // ---------- 그리기 ----------
  function draw() {
    ctx.save();
    const sh = G.shake;
    if (sh > 0) {
      ctx.translate(rand(-sh, sh), rand(-sh, sh));
    }

    drawSky();

    if (G.state === 'title') {
      ctx.restore();
      drawTitle();
      return;
    }

    if (G.state === 'intro') {
      drawHouse();
      drawGround();
      drawIntroActors(G.stateT);
      ctx.restore();
      drawIntroText();
      return;
    }

    if (G.state === 'tug') {
      drawTugScene();
      drawTugHUD();
      ctx.restore();
      return;
    }

    drawRope();
    drawHouse();
    drawGround();
    drawTiger();
    drawSiblings();
    drawCakes();
    drawCandies();
    drawParticles();
    drawFloats();

    ctx.restore();

    // 화면 연출
    if (G.flash > 0) {
      ctx.fillStyle = 'rgba(255,240,200,' + (G.flash * 0.55) + ')';
      ctx.fillRect(0, 0, W, H);
    }
    if (G.count >= 7 && (G.state === 'play' || G.state === 'climax')) {
      const pulse = 0.22 + Math.sin(performance.now() / 170) * 0.12;
      const g = ctx.createRadialGradient(W / 2, H / 2, 150, W / 2, H / 2, 620);
      g.addColorStop(0, 'rgba(255,40,60,0)');
      g.addColorStop(1, 'rgba(255,30,50,' + pulse + ')');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    if (G.state === 'tutorial' || G.state === 'play' || G.state === 'climax' || G.state === 'caught') drawHUD();
    if (G.state === 'intro') drawIntroText();
    if (G.state === 'tutorial') drawTutorialText();
    if (G.state === 'caught') drawCaught();
    if (G.state === 'win') drawWin();
    if (G.state === 'lose') drawLose();

    if (G.hintT > 0 && G.state !== 'caught' && G.state !== 'win' && G.state !== 'lose' && G.state !== 'tug') {
      const a = Math.min(1, G.hintT);
      ctx.globalAlpha = a;
      const width = 560;
      const x = W / 2 - width / 2;
      ctx.fillStyle = 'rgba(10,16,28,0.82)';
      rr(x, 108, width, 46, 12);
      ctx.fill();
      text(G.hint, W / 2, 138, 19, '#ffd166', 'center', 700);
      ctx.globalAlpha = 1;
    }
  }

  function drawSky() {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0a1024');
    g.addColorStop(0.5, '#17274a');
    g.addColorStop(1, '#2a1f30');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    const t = performance.now() / 1000;
    for (const s of STARS) {
      ctx.globalAlpha = 0.35 + Math.sin(t * 1.5 + s.p) * 0.25 + 0.2;
      ctx.fillStyle = '#dfe8ff';
      ctx.fillRect(s.x, s.y, s.r, s.r);
    }
    ctx.globalAlpha = 1;

    // 달 (실패 엔딩에서는 달이 뜨지 않는다)
    if (G.state !== 'lose') {
      const mg = ctx.createRadialGradient(818, 88, 12, 818, 88, 90);
      mg.addColorStop(0, 'rgba(255,246,214,0.55)');
      mg.addColorStop(1, 'rgba(255,246,214,0)');
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(818, 88, 90, 0, Math.PI * 2);
      ctx.fill();
      circle(818, 88, 34, '#fff6d6');
      circle(806, 80, 7, 'rgba(222,204,160,0.55)');
      circle(828, 99, 5, 'rgba(222,204,160,0.45)');
    }

    // 산
    ctx.fillStyle = '#101d36';
    ctx.beginPath();
    ctx.moveTo(0, GY - 90);
    ctx.lineTo(150, GY - 190);
    ctx.lineTo(300, GY - 95);
    ctx.lineTo(430, GY - 150);
    ctx.lineTo(600, GY - 70);
    ctx.lineTo(760, GY - 140);
    ctx.lineTo(900, GY - 80);
    ctx.lineTo(W, GY - 120);
    ctx.lineTo(W, GY);
    ctx.lineTo(0, GY);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#16233d';
    ctx.beginPath();
    ctx.moveTo(0, GY - 40);
    ctx.lineTo(220, GY - 110);
    ctx.lineTo(420, GY - 45);
    ctx.lineTo(650, GY - 100);
    ctx.lineTo(860, GY - 50);
    ctx.lineTo(W, GY - 70);
    ctx.lineTo(W, GY);
    ctx.lineTo(0, GY);
    ctx.closePath();
    ctx.fill();
  }

  function drawHouse() {
    const x = 70;
    const y = GY;
    ctx.fillStyle = '#2a2030';
    ctx.fillRect(x, y - 92, 130, 92);
    // 지붕
    ctx.fillStyle = '#3a2b38';
    ctx.beginPath();
    ctx.moveTo(x - 22, y - 92);
    ctx.lineTo(x + 65, y - 150);
    ctx.lineTo(x + 152, y - 92);
    ctx.closePath();
    ctx.fill();
    // 문
    ctx.fillStyle = '#d8b06a';
    ctx.fillRect(x + 50, y - 62, 32, 62);
    ctx.fillStyle = '#3a2b38';
    ctx.fillRect(x + 56, y - 56, 20, 26);
    // 창
    ctx.fillStyle = 'rgba(255,210,120,0.75)';
    ctx.fillRect(x + 14, y - 70, 26, 22);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(x + 26, y - 70, 2, 22);
    ctx.fillRect(x + 14, y - 60, 26, 2);
    // 굴뚝 연기
    ctx.globalAlpha = 0.25;
    circle(x + 100, y - 168, 9, '#cfd8ea');
    circle(x + 108, y - 186, 12, '#cfd8ea');
    ctx.globalAlpha = 1;
  }

  function drawGround() {
    ctx.fillStyle = '#241a22';
    ctx.fillRect(0, GY, W, H - GY);
    ctx.fillStyle = '#3a2a33';
    ctx.fillRect(0, GY, W, 5);
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    for (let i = 0; i < 40; i++) {
      ctx.fillRect((i * 71) % W, GY + 16 + ((i * 37) % 50), 12, 2);
    }
  }

  function drawRope() {
    const ratio = clamp(G.candy / CONFIG.CANDY_GOAL, 0, 1);
    const x = 896;
    const len = 30 + 330 * ratio;
    ctx.save();
    ctx.strokeStyle = ratio >= 1 ? 'rgba(255,225,150,0.95)' : 'rgba(200,180,140,0.6)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    for (let y = 0; y <= len; y += 14) {
      ctx.lineTo(x + Math.sin(y / 22) * 5, y);
    }
    ctx.stroke();
    if (ratio >= 1) {
      ctx.strokeStyle = 'rgba(255,225,150,0.95)';
      ctx.lineWidth = 4;
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.moveTo(x - 14, len - i * 26 - 20);
        ctx.lineTo(x + 14, len - i * 26 - 20);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawTiger() {
    const x = G.tiger.x;
    const y = GY;
    const stun = G.tiger.stun > 0;
    const mode = G.tiger.mode;
    const leap = mode === 'return' ? 78 : 0;
    const hop = G.tiger.hop * 6 + leap;
    const bodyY = y - 78 - hop;
    const infl = stun ? 1.24 : 1 + 0.08 * (G.belly / Math.max(1, G.bellyNeed));

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(x, y + 3, 100, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    // 위험 표시
    const dist = Math.abs(G.sib.x - x);
    if (dist < 240) {
      ctx.globalAlpha = 0.16 + 0.12 * Math.sin(performance.now() / 150);
      ctx.fillStyle = '#ff3b4e';
      ctx.beginPath();
      ctx.ellipse(x, y + 2, 120, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // 꼬리
    ctx.strokeStyle = '#c9761f';
    ctx.lineWidth = 13;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + 70, bodyY + 10);
    ctx.quadraticCurveTo(x + 128, bodyY - 10, x + 118, bodyY - 64);
    ctx.stroke();

    // 몸통
    ctx.fillStyle = '#e08a2e';
    ctx.beginPath();
    ctx.ellipse(x, bodyY, 88 * infl, 72 * infl, 0, 0, Math.PI * 2);
    ctx.fill();

    // 몸통 줄무늬
    ctx.strokeStyle = 'rgba(112,58,16,0.75)';
    ctx.lineWidth = 7;
    for (let i = -2; i <= 2; i++) {
      if (i === 0) continue;
      ctx.beginPath();
      ctx.arc(x, bodyY, 86 * infl, Math.PI * (0.55 + i * 0.08), Math.PI * (0.7 + i * 0.08));
      ctx.stroke();
    }

    // 배(박)
    const bul = stun ? 1.3 : 1 + 0.045 * G.belly;
    ctx.fillStyle = stun ? '#fff4d4' : '#f7e3c0';
    ctx.beginPath();
    ctx.ellipse(x, bodyY + 6, 55 * bul, 47 * bul, 0, 0, Math.PI * 2);
    ctx.fill();

    // 배 게이지 무늬 (터질 때까지)
    if (!stun) {
      const seg = Math.max(1, G.bellyNeed);
      for (let i = 0; i < seg; i++) {
        ctx.beginPath();
        ctx.arc(x, bodyY + 6, 40 * bul, Math.PI * 0.15 + i * (Math.PI * 1.7 / seg), Math.PI * 0.15 + (i + 0.7) * (Math.PI * 1.7 / seg));
        ctx.strokeStyle = i < G.belly ? 'rgba(255,110,80,0.85)' : 'rgba(180,150,120,0.22)';
        ctx.lineWidth = 9;
        ctx.stroke();
      }
    }

    // 발
    ctx.fillStyle = '#c9761f';
    ctx.beginPath();
    ctx.ellipse(x - 44, y - 8, 28, 14, 0, 0, Math.PI * 2);
    ctx.ellipse(x + 44, y - 8, 28, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    // 머리
    const headY = y - 176 - hop;
    ctx.fillStyle = '#e08a2e';
    circle(x - 42, headY - 40, 19, '#d97f24');
    circle(x + 42, headY - 40, 19, '#d97f24');
    circle(x - 42, headY - 40, 10, '#f3b67a');
    circle(x + 42, headY - 40, 10, '#f3b67a');

    ctx.beginPath();
    ctx.ellipse(x, headY, 58, 54, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#e8902f';
    ctx.fill();

    // 이마 줄무늬
    ctx.strokeStyle = '#70400f';
    ctx.lineWidth = 6;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(x + i * 16, headY - 46);
      ctx.lineTo(x + i * 16, headY - 22);
      ctx.stroke();
    }

    // 귀
    ctx.fillStyle = '#f3b67a';
    circle(x - 34, headY - 42, 9, '#f3b67a');
    circle(x + 34, headY - 42, 9, '#f3b67a');

    // 눈
    if (stun) {
      ctx.strokeStyle = '#3a2410';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      for (const ex of [-22, 22]) {
        ctx.beginPath();
        ctx.moveTo(x + ex - 9, headY - 12);
        ctx.lineTo(x + ex + 9, headY + 4);
        ctx.moveTo(x + ex + 9, headY - 12);
        ctx.lineTo(x + ex - 9, headY + 4);
        ctx.stroke();
      }
    } else {
      const angry = G.count >= 7 || G.state === 'climax';
      circle(x - 22, headY - 6, 12, '#fff8ea');
      circle(x + 22, headY - 6, 12, '#fff8ea');
      circle(x - 22 + 3, headY - 5, 6, angry ? '#d81f2a' : '#241a12');
      circle(x + 22 + 3, headY - 5, 6, angry ? '#d81f2a' : '#241a12');
      if (angry) {
        ctx.strokeStyle = '#d81f2a';
        ctx.lineWidth = 2;
        ctx.globalAlpha = 0.6;
        circle(x - 22, headY - 6, 16, 'rgba(0,0,0,0)');
        ctx.globalAlpha = 1;
      }
    }

    // 코/입
    ctx.fillStyle = '#8c3d1e';
    ctx.beginPath();
    ctx.moveTo(x - 9, headY + 16);
    ctx.lineTo(x + 9, headY + 16);
    ctx.lineTo(x, headY + 26);
    ctx.closePath();
    ctx.fill();

    if (stun) {
      ctx.fillStyle = '#5a2214';
      ctx.beginPath();
      ctx.ellipse(x, headY + 40, 20, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      circle(x, headY + 44, 8, '#ffd166');
    } else {
      ctx.strokeStyle = '#5a2a12';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x, headY + 26);
      ctx.quadraticCurveTo(x - 12, headY + 38, x - 22, headY + 30);
      ctx.moveTo(x, headY + 26);
      ctx.quadraticCurveTo(x + 12, headY + 38, x + 22, headY + 30);
      ctx.stroke();
    }

    // 수염
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    for (const s of [-1, 1]) {
      for (let i = 0; i < 2; i++) {
        ctx.beginPath();
        ctx.moveTo(x + s * 26, headY + 20 + i * 9);
        ctx.lineTo(x + s * 62, headY + 10 + i * 16);
        ctx.stroke();
      }
    }

    if (mode === 'windup') {
      ctx.globalAlpha = 0.55 + Math.sin(performance.now() / 90) * 0.45;
      text('!', x, headY - 96, 48, '#ff5f6d', 'center', 900);
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  function drawSiblings() {
    const x = G.sib.x;
    const y = GY;
    drawPerson(x - 19, y, '#4a7fd4', false);
    drawPerson(x + 19, y, '#e0709b', true);

    // 힘 게이지
    if (G.charging) {
      const bw = 96;
      const bx = x - bw / 2;
      const by = y - 128;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      rr(bx - 4, by - 10, bw + 8, 20, 10);
      ctx.fill();
      const g = ctx.createLinearGradient(bx, 0, bx + bw, 0);
      g.addColorStop(0, '#6fe3c4');
      g.addColorStop(0.6, '#ffd166');
      g.addColorStop(1, '#ff5f7e');
      ctx.fillStyle = g;
      rr(bx, by - 5, bw * G.charge, 10, 5);
      ctx.fill();
      text('힘', bx - 10, by + 5, 13, '#9fb2d6', 'right', 700);
    }

    // 궤적 미리보기
    if (G.charging) {
      const pts = predictPath(G.charge);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        ctx.globalAlpha = 0.55 - i * 0.012;
        circle(p.x, p.y, 3.2, '#eaf2ff');
      }
      ctx.globalAlpha = 1;
    }
  }

  function drawPerson(x, y, color, isGirl) {
    // 그림자
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(x, y + 1, 20, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // 몸
    ctx.fillStyle = color;
    rr(x - 13, y - 60, 26, 48, 10);
    ctx.fill();

    // 팔
    ctx.strokeStyle = color;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - 11, y - 48);
    ctx.lineTo(x - 18, y - 28);
    ctx.moveTo(x + 11, y - 48);
    ctx.lineTo(x + 18, y - 28);
    ctx.stroke();

    // 머리
    circle(x, y - 74, 15, '#f6d0a8');
    // 머리카락
    ctx.fillStyle = '#241a22';
    ctx.beginPath();
    ctx.arc(x, y - 76, 15, Math.PI * 1.02, Math.PI * 2.02);
    ctx.fill();
    if (isGirl) {
      ctx.beginPath();
      ctx.ellipse(x + 12, y - 68, 5, 12, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // 눈
    circle(x - 5, y - 72, 2, '#241a22');
    circle(x + 5, y - 72, 2, '#241a22');
    // 볼
    ctx.globalAlpha = 0.35;
    circle(x - 9, y - 66, 3, '#ff7a8a');
    circle(x + 9, y - 66, 3, '#ff7a8a');
    ctx.globalAlpha = 1;
  }

  function predictPath(charge) {
    const speed = CONFIG.THROW_MIN + (CONFIG.THROW_MAX - CONFIG.THROW_MIN) * charge;
    const ang = CONFIG.THROW_ANGLE;
    let x = G.sib.x + 26;
    let y = GY - 96;
    let vx = Math.cos(ang) * speed;
    let vy = -Math.sin(ang) * speed;
    const pts = [];
    const step = 0.055;
    for (let i = 0; i < 46; i++) {
      vy += CONFIG.GRAVITY * step;
      x += vx * step;
      y += vy * step;
      if (y > GY) break;
      if (i % 2 === 0) pts.push({ x, y });
    }
    return pts;
  }

  function drawCakes() {
    for (const c of G.cakes) {
      ctx.globalAlpha = 0.25;
      for (let i = 0; i < c.trail.length; i++) {
        const p = c.trail[i];
        circle(p.x, p.y, c.r * (0.35 + i * 0.09), '#fff6e0');
      }
      ctx.globalAlpha = 1;

      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.fillStyle = '#fff8ea';
      ctx.beginPath();
      ctx.ellipse(0, 0, c.r, c.r * 0.78, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(230,210,180,0.75)';
      ctx.beginPath();
      ctx.ellipse(0, c.r * 0.22, c.r * 0.75, c.r * 0.3, 0, 0, Math.PI);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      circle(-c.r * 0.3, -c.r * 0.28, c.r * 0.22, 'rgba(255,255,255,0.9)');
      ctx.restore();
    }
  }

  function drawCandies() {
    for (const c of G.candies) {
      const a = c.life < 2 ? 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(c.life * 18)) : 1;
      ctx.globalAlpha = a;
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      // 양쪽 포장지
      ctx.fillStyle = c.color;
      ctx.beginPath();
      ctx.moveTo(-c.r, 0);
      ctx.lineTo(-c.r - 8, -7);
      ctx.lineTo(-c.r - 8, 7);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(c.r, 0);
      ctx.lineTo(c.r + 8, -7);
      ctx.lineTo(c.r + 8, 7);
      ctx.closePath();
      ctx.fill();
      // 몸통
      ctx.beginPath();
      ctx.ellipse(0, 0, c.r, c.r * 0.85, 0, 0, Math.PI * 2);
      ctx.fill();
      circle(-3, -3, 3, 'rgba(255,255,255,0.65)');
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  }

  function drawParticles() {
    for (const p of G.parts) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      circle(p.x, p.y, p.size, p.color);
    }
    ctx.globalAlpha = 1;
  }

  function drawFloats() {
    for (const f of G.floats) {
      ctx.globalAlpha = Math.max(0, f.life / f.max);
      textShadow(f.str, f.x, f.y, f.size, f.color, 'center', 800);
    }
    ctx.globalAlpha = 1;
  }

  // ---------- HUD ----------
  function drawHUD() {
    // 좌상단: 시간/단계
    const phase = G.state === 'tutorial' ? '연습'
      : G.state === 'play' ? '본게임'
        : G.state === 'climax' ? '클라이맥스' : '';

    ctx.save();
    ctx.fillStyle = 'rgba(8,12,22,0.55)';
    rr(18, 16, 196, 58, 12);
    ctx.fill();
    text(fmtTime(G.total), 32, 44, 22, '#eaf2ff', 'left', 800);
    text(phase, 32, 64, 12.5, '#9fb2d6', 'left', 600);
    ctx.restore();

    // 중앙: 호랑이 카운트
    const cnt = clamp(G.count, 0, CONFIG.MAX_COUNT);
    const danger = cnt >= 7;
    ctx.save();
    ctx.fillStyle = 'rgba(8,12,22,0.6)';
    rr(W / 2 - 92, 14, 184, 78, 14);
    ctx.fill();
    text('호랑이 카운트', W / 2, 35, 12.5, '#9fb2d6', 'center', 600);
    text(
      String(cnt),
      W / 2 - 16, 78,
      46,
      danger ? '#ff5f6d' : '#ffffff',
      'center', 900
    );
    text('/ ' + CONFIG.MAX_COUNT, W / 2 + 24, 76, 16, 'rgba(255,255,255,0.45)', 'left', 700);
    ctx.restore();

    if (G.tigerSayT > 0) {
      ctx.globalAlpha = Math.min(1, G.tigerSayT * 2);
      const bx = G.tiger.x;
      const by = GY - 300;
      ctx.fillStyle = 'rgba(255,245,225,0.94)';
      rr(bx - 74, by - 34, 148, 44, 14);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(bx - 10, by + 10);
      ctx.lineTo(bx + 10, by + 10);
      ctx.lineTo(bx, by + 26);
      ctx.closePath();
      ctx.fill();
      text('“' + G.tigerSay + '”', bx, by - 4, 20, '#5a2a12', 'center', 800);
      ctx.globalAlpha = 1;
    }

    // 우상단: 사탕
    ctx.save();
    ctx.fillStyle = 'rgba(8,12,22,0.6)';
    rr(W - 208, 16, 190, 64, 12);
    ctx.fill();
    const cx = W - 176;
    const cy = 48;
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy); ctx.lineTo(cx - 18, cy - 8); ctx.lineTo(cx - 18, cy + 8);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx + 8, cy); ctx.lineTo(cx + 18, cy - 8); ctx.lineTo(cx + 18, cy + 8);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx, cy, 9, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    text(String(G.candy), W - 146, 56, 28, '#ffd166', 'left', 900);
    text('/ ' + CONFIG.CANDY_GOAL, W - 106, 54, 15, 'rgba(255,255,255,0.45)', 'left', 700);
    text('사탕 (밧줄 ' + Math.round(clamp(G.candy / CONFIG.CANDY_GOAL, 0, 1) * 100) + '%)', W - 146, 72, 11.5, '#9fb2d6', 'left', 600);
    ctx.restore();

    // 호랑이 머리 위: 배 게이지
    if (G.state === 'play' || G.state === 'climax' || G.state === 'tutorial') {
      const bw = 116;
      const bx = G.tiger.x - bw / 2;
      const by = GY - 262;
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      rr(bx - 5, by - 5, bw + 10, 18, 9);
      ctx.fill();
      const seg = Math.max(1, G.bellyNeed);
      for (let i = 0; i < seg; i++) {
        const sw = (bw - (seg - 1) * 4) / seg;
        const sx = bx + i * (sw + 4);
        ctx.fillStyle = i < G.belly ? '#ff6a5a' : 'rgba(255,255,255,0.16)';
        rr(sx, by, sw, 8, 4);
        ctx.fill();
      }
      text(G.belly + '/' + G.bellyNeed, G.tiger.x, by - 12, 12.5, 'rgba(255,255,255,0.7)', 'center', 700);
    }
  }

  function drawTitle() {
    ctx.fillStyle = 'rgba(6,9,18,0.62)';
    ctx.fillRect(0, 0, W, H);

    textShadow('떡 하나 주면', W / 2, 150, 54, '#fff6dc', 'center', 900);
    textShadow('안 잡아먹지', W / 2, 214, 62, '#ffd166', 'center', 900);
    text('『해와 달이 된 오누이』 × 박 터뜨리기', W / 2, 256, 16, '#9fb2d6', 'center', 600);

    ctx.fillStyle = 'rgba(20,28,46,0.75)';
    rr(W / 2 - 300, 292, 600, 116, 16);
    ctx.fill();

    text('P1  A / D  이동', W / 2 - 250, 330, 19, '#eaf2ff', 'left', 700);
    text('P2  SPACE  꾹 눌러 힘 조절 → 떼면 던지기', W / 2 - 250, 360, 19, '#eaf2ff', 'left', 700);
    text('잡히면  손 흔들기(웹캠) 또는 SPACE 연타로 탈출', W / 2 - 250, 390, 15.5, '#9fb2d6', 'left', 600);

    const blink = 0.55 + Math.sin(performance.now() / 320) * 0.45;
    ctx.globalAlpha = blink;
    textShadow('[ SPACE ]  게임 시작', W / 2, 458, 24, '#6fe3c4', 'center', 800);
    ctx.globalAlpha = 1;

    text('[ C ] 웹캠 손 인식 켜기 — ' + camBadgeText(), W / 2, 492, 14, '#8798b8', 'center', 600);
    if (Camera.status === 'error') {
      text(Camera.errorMsg, W / 2, 514, 11.5, 'rgba(255,143,154,0.9)', 'center', 500);
      text('C를 다시 누르면 재시도합니다', W / 2, 531, 11, 'rgba(255,255,255,0.45)', 'center', 500);
    } else {
      text('3~4분 · 2인 협동', W / 2, 520, 12.5, 'rgba(255,255,255,0.35)', 'center', 600);
    }
  }

  function camBadgeText() {
    const map = {
      off: '꺼짐 (선택)',
      loading: '불러오는 중…',
      ready: '준비됨',
      error: '사용 불가 — SPACE 연타로 탈출'
    };
    return map[Camera.status] || Camera.status;
  }

  function drawIntroText() {
    const t = G.stateT;
    const lines = [
      [2.0, 8.5, '어머니는 오누이에게 떡을 남기고 장에 가셨습니다.'],
      [8.8, 13.5, '그날 밤, 호랑이가 집 앞에 나타났습니다.'],
      [13.8, 19.8, '“떡 하나 주면 안 잡아먹지.”'],
      [20.0, 25.0, '떡을 던져 배를 터뜨리고, 사탕을 모아 밧줄을 완성하세요.']
    ];

    for (const [a, b, str] of lines) {
      if (t >= a && t <= b) {
        const fadeIn = Math.min(1, (t - a) / 0.6);
        const fadeOut = Math.min(1, (b - t) / 0.6);
        ctx.globalAlpha = Math.min(fadeIn, fadeOut);
        ctx.fillStyle = 'rgba(6,9,18,0.5)';
        rr(W / 2 - 330, 380, 660, 62, 12);
        ctx.fill();
        text(str, W / 2, 420, 21, '#f4f7ff', 'center', 700);
        ctx.globalAlpha = 1;
      }
    }

    if (t > 1.6) {
      ctx.globalAlpha = 0.6;
      text('[ SPACE ] 건너뛰기', W - 30, H - 26, 13, '#9fb2d6', 'right', 600);
      ctx.globalAlpha = 1;
    }
  }

  function drawIntroActors(t) {
    // 어머니: 왼쪽으로 걸어간다
    const mx = 520 - Math.min(1, t / 9) * 420;
    if (t < 10) {
      const bob = Math.sin(t * 8) * 3;
      const my = GY - 60 + Math.abs(bob);
      ctx.fillStyle = '#4b3f5e';
      rr(mx - 12, my - 34, 24, 44, 9);
      ctx.fill();
      circle(mx, my - 48, 14, '#e8c9a6');
      ctx.fillStyle = '#2e2638';
      ctx.beginPath();
      ctx.arc(mx, my - 50, 14, Math.PI * 1.05, Math.PI * 2.0);
      ctx.fill();
      // 떡 보따리
      circle(mx + 20, my - 26, 11, '#fff8ea');
    }

    // 호랑이: 오른쪽에서 등장
    if (t > 8) {
      const p = Math.min(1, (t - 8) / 4);
      const tx = 1080 - p * 280;
      const saved = G.tiger.x;
      const savedStun = G.tiger.stun;
      G.tiger.x = tx;
      G.tiger.stun = 0;
      drawTiger();
      G.tiger.x = saved;
      G.tiger.stun = savedStun;
    }
  }

  function drawTutorialText() {
    const a = Math.min(1, G.stateT / 0.6);
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(8,12,22,0.72)';
    rr(W / 2 - 300, 0, 600, 74, 0);
    ctx.fill();
    text('연습 — 떡을 5번 맞히면 배가 터진다', W / 2, 32, 19, '#ffd166', 'center', 800);
    text('A/D 이동 · SPACE 꾹 눌러 힘 조절 후 떼기', W / 2, 58, 14, '#b9c8e4', 'center', 600);
    ctx.globalAlpha = 1;
  }

  function drawCaught() {
    ctx.fillStyle = 'rgba(28,0,6,0.72)';
    ctx.fillRect(0, 0, W, H);

    const blink = 0.6 + Math.sin(performance.now() / 160) * 0.4;
    ctx.globalAlpha = blink;
    textShadow('잡혔다!', W / 2, 142, 64, '#ff5f6d', 'center', 900);
    ctx.globalAlpha = 1;

    text('호랑이가 오누이를 삼키려 한다.', W / 2, 186, 18, '#f4d6da', 'center', 600);

    const ready = Camera.status === 'ready';
    if (ready) {
      text('웹캠 앞에서 손을 크게 흔들거나, 두 손을 모아 비세요!', W / 2, 226, 17, '#ffd166', 'center', 700);
    } else {
      text('웹캠 손 인식이 꺼져 있다 → SPACE를 빠르게 연타!', W / 2, 226, 17, '#ffd166', 'center', 700);
    }

    // 게이지
    const bw = 520;
    const bx = W / 2 - bw / 2;
    const by = 256;
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    rr(bx - 6, by - 6, bw + 12, 30, 15);
    ctx.fill();
    const g = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    g.addColorStop(0, '#6fe3c4');
    g.addColorStop(0.6, '#ffd166');
    g.addColorStop(1, '#ff9db0');
    ctx.fillStyle = g;
    rr(bx, by, Math.max(0, bw * G.escapeProg), 18, 9);
    ctx.fill();

    const left = Math.max(0, CONFIG.ESCAPE_SEC - G.stateT);
    text(Math.round(G.escapeProg * 100) + '%', W / 2 - 40, by + 46, 15, '#eaf2ff', 'center', 800);
    text('남은 시간 ' + left.toFixed(1) + '초', W / 2 + 60, by + 46, 15, '#ff9db0', 'center', 700);

    // 하단 안내 패널
    ctx.fillStyle = 'rgba(8,12,22,0.78)';
    rr(W / 2 - 290, 340, 580, 140, 16);
    ctx.fill();

    if (ready) {
      for (const h of Camera.hands) {
        const hx = W / 2 - 240 + h.x * 480;
        const hy = 356 + h.y * 50;
        ctx.strokeStyle = 'rgba(111,227,196,0.9)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(hx, hy, 17, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 실시간 움직임 피드백
      const mf = Camera.motionFeedback();
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      rr(W / 2 - 230, 448, 460, 10, 5);
      ctx.fill();
      ctx.fillStyle = mf > 0.35 ? '#6fe3c4' : 'rgba(111,227,196,0.5)';
      rr(W / 2 - 230, 448, Math.max(2, 460 * mf), 10, 5);
      ctx.fill();

      text('손 흔들기 · 두 손 모아 빌기 · 크게 움직이기', W / 2, 432, 13.5, '#b9c8e4', 'center', 600);
      text('손 인식이 약해도 움직임으로 인정 · SPACE 연타 가능', W / 2, 466, 10.5, 'rgba(255,255,255,0.4)', 'center', 500);
    } else {
      text('SPACE 연타  ' + G.escapePresses + ' / ' + CONFIG.ESCAPE_PRESSES, W / 2, 404, 26, '#eaf2ff', 'center', 800);
      text('C 키로 웹캠 손 인식을 켤 수 있다', W / 2, 442, 13.5, '#9fb2d6', 'center', 600);
      if (Camera.status === 'error') {
        text('(' + Camera.errorMsg + ')', W / 2, 466, 11, 'rgba(255,255,255,0.38)', 'center', 500);
      }
    }
  }

  // ---------- 엔딩 애니메이션 ----------
  function drawEndSky(top, mid, bottom, starA) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, top);
    g.addColorStop(0.55, mid);
    g.addColorStop(1, bottom);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    const tt = performance.now() / 1000;
    for (const s of STARS) {
      ctx.globalAlpha = starA * (0.25 + 0.4 * (0.5 + 0.5 * Math.sin(tt * 1.6 + s.p)));
      ctx.fillStyle = '#dfe8ff';
      ctx.fillRect(s.x, s.y, s.r, s.r);
    }
    ctx.globalAlpha = 1;
  }

  function drawEndMountains(c1, c2) {
    ctx.fillStyle = c1;
    ctx.beginPath();
    ctx.moveTo(0, GY - 60);
    ctx.lineTo(170, GY - 200);
    ctx.lineTo(340, GY - 95);
    ctx.lineTo(500, GY - 165);
    ctx.lineTo(680, GY - 80);
    ctx.lineTo(830, GY - 150);
    ctx.lineTo(W, GY - 90);
    ctx.lineTo(W, GY);
    ctx.lineTo(0, GY);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = c2;
    ctx.beginPath();
    ctx.moveTo(0, GY - 30);
    ctx.lineTo(220, GY - 115);
    ctx.lineTo(430, GY - 40);
    ctx.lineTo(650, GY - 105);
    ctx.lineTo(860, GY - 45);
    ctx.lineTo(W, GY - 65);
    ctx.lineTo(W, GY);
    ctx.lineTo(0, GY);
    ctx.closePath();
    ctx.fill();
  }

  function drawEndHouse(litAlpha) {
    ctx.fillStyle = '#0e1524';
    ctx.fillRect(70, GY - 92, 130, 92);
    ctx.beginPath();
    ctx.moveTo(46, GY - 92);
    ctx.lineTo(135, GY - 152);
    ctx.lineTo(224, GY - 92);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#1a2438';
    ctx.fillRect(120, GY - 62, 32, 62);

    if (litAlpha > 0) {
      ctx.globalAlpha = litAlpha;
      ctx.fillStyle = '#ffd48a';
      ctx.fillRect(84, GY - 70, 26, 22);
      ctx.fillStyle = '#122033';
      ctx.fillRect(96, GY - 70, 2, 22);
      ctx.fillRect(84, GY - 60, 26, 2);
      ctx.globalAlpha = 1;
    }
  }

  function drawEndRope(x) {
    ctx.strokeStyle = 'rgba(215,195,150,0.72)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    for (let y = 0; y <= GY; y += 12) {
      ctx.lineTo(x + Math.sin(y / 19) * 4, y);
    }
    ctx.stroke();
    circle(x + Math.sin(GY / 19) * 4, GY - 6, 9, 'rgba(215,195,150,0.8)');
  }


  function drawEndStats(t, startT, lose) {
    if (t <= startT) return;
    ctx.fillStyle = 'rgba(16,22,38,0.82)';
    rr(W / 2 - 280, 362, 560, 84, 14);
    ctx.fill();

    const line1 = '플레이 시간  ' + fmtTime(G.total);
    const line2 = lose
      ? '모은 사탕  ' + G.candy + ' / ' + CONFIG.CANDY_GOAL + '   ·   터뜨린 박  ' + G.bursts + '개'
      : '터뜨린 박  ' + G.bursts + '개   ·   모은 사탕  ' + G.candy + '개   ·   탈출  ' + G.escapes + '회';

    text(line1, W / 2, 392, 15.5, '#eaf2ff', 'center', 600);
    text(line2, W / 2, 420, 15.5, '#b9c8e4', 'center', 600);
  }

  function drawRestart(t, startT) {
    if (t <= startT) return;
    const blink = 0.6 + Math.sin(performance.now() / 320) * 0.4;
    ctx.fillStyle = 'rgba(8,12,22,0.75)';
    rr(W / 2 - 150, 466, 300, 50, 25);
    ctx.fill();
    ctx.globalAlpha = blink;
    textShadow('[ SPACE ] 다시 하기', W / 2, 499, 20, '#6fe3c4', 'center', 800);
    ctx.globalAlpha = 1;
  }

  // ---------- 2라운드 렌더 ----------
  function drawKeyBadge(cx, cy, label, flash, color) {
    const s = 1 + Math.min(0.16, flash * 0.16);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(s, s);
    ctx.fillStyle = 'rgba(8,12,22,0.85)';
    rr(-95, -26, 190, 52, 14);
    ctx.fill();
    ctx.strokeStyle = flash > 0.12 ? color : 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    text(label, 0, 7, 17, flash > 0.12 ? color : '#cfdcf5', 'center', 800);
    ctx.restore();
  }

  function drawTugScene() {
    const t = G.tug;
    const v = clamp(t.value, 0, 1);
    const sibX = 300 + (1 - v) * 90;
    const tigerX = 660 - v * 90;

    // 바닥 균열/먼지 느낌
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.fillRect(0, GY, W, 6);

    // 밧줄
    const ax = sibX + 40;
    const ay = GY - 104;
    const bx = tigerX - 62;
    const by = GY - 156;
    const sag = 8 + (1 - v) * 22 - (t.surge > 0 ? 8 : 0);

    ctx.strokeStyle = '#c9a86a';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.quadraticCurveTo((ax + bx) / 2, (ay + by) / 2 + sag, bx, by);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,240,200,0.35)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.quadraticCurveTo((ax + bx) / 2, (ay + by) / 2 + sag, bx, by);
    ctx.stroke();

    // 중앙 기준선
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(W / 2 - 1, GY - 220, 2, 220);

    // 오누이
    const oldSib = G.sib.x;
    G.sib.x = sibX;
    drawSiblings();

    // 호랑이
    const oldTx = G.tiger.x;
    const oldMode = G.tiger.mode;
    const oldStun = G.tiger.stun;
    const oldHop = G.tiger.hop;
    G.tiger.x = tigerX;
    G.tiger.mode = 'patrol';
    G.tiger.stun = 0;
    G.tiger.hop = 0;
    drawTiger();
    G.tiger.x = oldTx;
    G.tiger.mode = oldMode;
    G.tiger.stun = oldStun;
    G.tiger.hop = oldHop;
    G.sib.x = oldSib;

    // 땀/먼지
    if (t.surge > 0) {
      for (let i = 0; i < 3; i++) {
        const px = lerp(ax, bx, Math.random());
        const py = lerp(ay, by, Math.random()) + rand(-10, 10);
        ctx.globalAlpha = 0.5;
        circle(px, py, rand(1.5, 3.5), '#ffe6a0');
        ctx.globalAlpha = 1;
      }
    }
  }

  function drawTugHUD() {
    const t = G.tug;
    const v = clamp(t.value, 0, 1);

    // 상단 당김 게이지
    const bw = 620;
    const bh = 22;
    const bx = W / 2 - bw / 2;
    const by = 52;

    ctx.fillStyle = 'rgba(8,12,22,0.72)';
    rr(bx - 10, by - 34, bw + 20, bh + 48, 16);
    ctx.fill();

    text('오누이', bx + 4, by - 12, 14, '#6fe3c4', 'left', 800);
    text('호랑이', bx + bw - 4, by - 12, 14, '#ff8b98', 'right', 800);

    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    rr(bx, by, bw, bh, 11);
    ctx.fill();

    const markerX = bx + bw * (1 - v);
    const g = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    g.addColorStop(0, '#6fe3c4');
    g.addColorStop(1, '#ffd166');
    ctx.fillStyle = g;
    if (markerX > bx) {
      rr(bx, by, markerX - bx, bh, 11);
      ctx.fill();
    }

    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillRect(bx + bw / 2 - 1, by - 6, 2, bh + 12);

    circle(markerX, by + bh / 2, 15, 'rgba(0,0,0,0.4)');
    circle(markerX, by + bh / 2, 12, '#ffffff');
    circle(markerX, by + bh / 2, 7, v > 0.5 ? '#6fe3c4' : '#ffd166');

    // 남은 시간
    const left = Math.max(0, CONFIG.TUG_TIME - t.time);
    text('남은 시간 ' + left.toFixed(1) + '초', W - 26, 34, 15, '#eaf2ff', 'right', 700);

    // 경고
    if (t.warn > 0) {
      ctx.globalAlpha = 0.6 + Math.sin(performance.now() / 70) * 0.4;
      textShadow('!', W / 2, 148, 54, '#ff5f6d', 'center', 900);
      textShadow('호랑이가 당긴다!', W / 2, 186, 22, '#ff8b98', 'center', 800);
      ctx.globalAlpha = 1;
    } else if (t.surge > 0) {
      textShadow('버텨라!', W / 2, 170, 26, '#ffd166', 'center', 900);
    }

    // 안내
    const intro = G.stateT < CONFIG.TUG_INTRO;
    if (!intro) {
      text('SPACE + ENTER 연타로 밧줄을 당겨라!', W / 2, 112, 17, '#eaf2ff', 'center', 700);
      drawKeyBadge(W / 2 - 150, 508, 'P1  SPACE', t.p1, '#6fe3c4');
      drawKeyBadge(W / 2 + 150, 508, 'P2  ENTER', t.p2, '#ffd166');
    }

    // 인트로
    if (intro) {
      ctx.fillStyle = 'rgba(6,9,18,0.94)';
      ctx.fillRect(0, 0, W, H);

      textShadow('호랑이가 밧줄을 붙잡았다!', W / 2, 214, 42, '#ff5f6d', 'center', 900);
      text('터진 배를 움켜쥐고, 하늘까지 쫓아왔다.', W / 2, 258, 17, '#f4d6da', 'center', 600);
      text('둘이 함께 당겨야 살아남는다.', W / 2, 292, 17, '#f4d6da', 'center', 600);
      text('SPACE(1P) + ENTER(2P) 연타!', W / 2, 352, 25, '#ffd166', 'center', 800);

      const left = Math.max(0, CONFIG.TUG_INTRO - G.stateT);
      text(String(Math.ceil(left)), W / 2, 430, 54, '#eaf2ff', 'center', 900);
    }
  }

  function drawWin() {
    const t = G.stateT;
    const climb = clamp((t - 0.3) / 3.0, 0, 1);
    const glow = clamp((t - 3.6) / 1.6, 0, 1);
    const tigerGoes = G.ending === 'tiger';

    drawEndSky('#070c19', '#122036', '#241a2a', 1);
    drawEndMountains('#0e1930', '#131f36');

    ctx.fillStyle = '#1b1520';
    ctx.fillRect(0, GY, W, H - GY);

    drawEndHouse(0);
    drawEndRope(866);

    // 새벽빛
    if (glow > 0) {
      ctx.globalAlpha = glow * 0.16;
      const g = ctx.createRadialGradient(W / 2, 150, 40, W / 2, 150, 520);
      g.addColorStop(0, '#ffe9b0');
      g.addColorStop(1, 'rgba(255,233,176,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }

    // 호랑이
    const svTx = G.tiger.x;
    const svStun = G.tiger.stun;
    const svMode = G.tiger.mode;
    const svHop = G.tiger.hop;
    G.tiger.x = 690;
    G.tiger.stun = 0;
    G.tiger.mode = 'patrol';
    G.tiger.hop = 0;

    let tigerAlpha = 1;
    if (tigerGoes && t > 3.6) tigerAlpha = Math.max(0, 1 - (t - 3.6) / 1.2);
    ctx.globalAlpha = tigerAlpha;
    drawTiger();

    G.tiger.x = svTx;
    G.tiger.stun = svStun;
    G.tiger.mode = svMode;
    G.tiger.hop = svHop;
    ctx.globalAlpha = 1;

    // 오누이 등반
    const climbY = GY - 70 - climb * 640;
    const sway = Math.sin(t * 2.4) * (1 - climb) * 10;
    ctx.save();
    ctx.translate(866 + sway, climbY);
    ctx.scale(0.82, 0.82);

    ctx.globalAlpha = 0.28;
    circle(0, 12, 44, 'rgba(255,235,180,0.25)');
    ctx.globalAlpha = 1;

    drawPerson(-13, 0, '#4a7fd4', false);
    drawPerson(13, 0, '#e0709b', true);
    ctx.restore();

    // 해와 달
    if (glow > 0) {
      ctx.globalAlpha = glow;

      const sg = ctx.createRadialGradient(240, 150, 8, 240, 150, 86);
      sg.addColorStop(0, 'rgba(255,240,190,0.95)');
      sg.addColorStop(1, 'rgba(255,220,140,0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(240, 150, 86, 0, Math.PI * 2);
      ctx.fill();
      circle(240, 150, 26, '#fff0c0');

      const mg = ctx.createRadialGradient(786, 116, 8, 786, 116, 80);
      mg.addColorStop(0, 'rgba(220,235,255,0.9)');
      mg.addColorStop(1, 'rgba(200,220,255,0)');
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(786, 116, 80, 0, Math.PI * 2);
      ctx.fill();
      circle(786, 116, 22, '#eef4ff');

      ctx.globalAlpha = 1;
    }

    // 북두칠성 (호랑이 엔딩)
    if (tigerGoes) {
      const a = clamp((t - 4.2) / 1.2, 0, 1);
      if (a > 0) {
        const pts = [[474, 62], [508, 80], [542, 72], [574, 94], [602, 116], [636, 110], [666, 134]];
        ctx.globalAlpha = a;
        ctx.strokeStyle = 'rgba(255,240,200,0.35)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
        ctx.stroke();
        for (const p of pts) circle(p[0], p[1], 3.5, '#fff3c4');
        ctx.globalAlpha = 1;
      }
    }

    if (t > 5.2) {
      const a = Math.min(1, (t - 5.2) / 0.7);
      ctx.globalAlpha = a;
      textShadow('해와 달', W / 2, 200, 52, '#fff6dc', 'center', 900);
      text(tigerGoes ? '셋이 함께, 영원히 빛났다' : '오누이는 영원히 함께 빛났다', W / 2, 238, 17, '#b9c8e4', 'center', 600);
      ctx.globalAlpha = 1;
    }

    drawEndStats(t, 6.2, false);
    drawRestart(t, 7.0);
  }

  function drawLose() {
    const t = G.stateT;

    drawEndSky('#0a0308', '#17050b', '#1a0a10', 0.55);
    drawEndMountains('#140812', '#1c0a12');

    ctx.fillStyle = '#12060a';
    ctx.fillRect(0, GY, W, H - GY);

    // 집의 불이 꺼져 간다
    const lit = t < 1.4 ? 1 : Math.max(0, 1 - (t - 1.4) / 1.4);
    drawEndHouse(lit * 0.85);

    // 달이 사라진다
    const moonA = Math.max(0, 1 - t / 2.4);
    if (moonA > 0) {
      ctx.globalAlpha = moonA * 0.85;
      const mg = ctx.createRadialGradient(800, 100, 10, 800, 100, 80);
      mg.addColorStop(0, 'rgba(230,230,220,0.45)');
      mg.addColorStop(1, 'rgba(230,230,220,0)');
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(800, 100, 80, 0, Math.PI * 2);
      ctx.fill();
      circle(800, 100, 26 * (0.4 + moonA * 0.6), '#cfc9b8');
      ctx.globalAlpha = 1;
    }

    // 호랑이가 삼킨다
    const svTx = G.tiger.x;
    const svStun = G.tiger.stun;
    const svMode = G.tiger.mode;
    const svHop = G.tiger.hop;
    G.tiger.x = 790;
    G.tiger.stun = 1;
    G.tiger.mode = 'patrol';
    G.tiger.hop = 0;

    const grow = 1 + clamp(t / 1.0, 0, 1) * 0.25;
    ctx.save();
    ctx.translate(790, GY);
    ctx.scale(grow, grow);
    ctx.translate(-790, -GY);
    drawTiger();
    ctx.restore();

    G.tiger.x = svTx;
    G.tiger.stun = svStun;
    G.tiger.mode = svMode;
    G.tiger.hop = svHop;

    // 오누이가 사라진다
    const sibA = Math.max(0, 1 - t / 0.9);
    if (sibA > 0) {
      const svSib = G.sib.x;
      G.sib.x = 300;
      ctx.globalAlpha = sibA * 0.9;
      drawSiblings();
      ctx.globalAlpha = 1;
      G.sib.x = svSib;
    }

    // 붉은 섬광
    if (t < 0.6) {
      ctx.fillStyle = 'rgba(180,0,20,' + (0.5 * (1 - t / 0.6)) + ')';
      ctx.fillRect(0, 0, W, H);
    }

    // 이야기
    if (t > 1.8) {
      ctx.fillStyle = 'rgba(10,4,8,0.8)';
      rr(W / 2 - 390, 168, 780, 152, 16);
      ctx.fill();

      ctx.globalAlpha = Math.min(1, (t - 1.8) / 0.8);
      text(
        G.loseReason === 'tug'
          ? '밧줄이 끊어지고, 호랑이가 오누이를 삼켰습니다.'
          : '호랑이는 오누이를 삼켰습니다.',
        W / 2, 206, 18, '#d9c9cf', 'center', 600
      );
      ctx.globalAlpha = 1;
    }
    if (t > 3.2) {
      ctx.globalAlpha = Math.min(1, (t - 3.2) / 0.8);
      text('그날 밤, 마을에는 달이 뜨지 않았습니다.', W / 2, 248, 16.5, '#b9a6ad', 'center', 600);
      ctx.globalAlpha = 1;
    }
    if (t > 3.9) {
      ctx.globalAlpha = Math.min(1, (t - 3.9) / 0.8);
      text('사람들은 밤마다 문 앞에 떡을 두고 부릅니다. “떡 하나 주면 안 잡아먹지.”', W / 2, 288, 15, '#ffd166', 'center', 600);
      ctx.globalAlpha = 1;
    }

    if (t > 4.8) {
      const a = Math.min(1, (t - 4.8) / 0.7);
      ctx.globalAlpha = a;
      textShadow('영원한 밤', W / 2, 340, 48, '#ff8b98', 'center', 900);
      ctx.globalAlpha = 1;
    }

    drawEndStats(t, 6.2, true);
    drawRestart(t, 7.0);
  }

  // ---------- 시작 ----------
  Input.init();
  Camera.init();

  // 디버그/테스트용 훅 (게임에는 영향 없음)
  window.__game = G;
  window.__debug = {
    caught: executeCaught,
    climax: beginClimax,
    win: winGame,
    play: beginPlay,
    tug: beginTug
  };

  let last = performance.now();

  function step(now) {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    update(dt);
    draw();
    Input.endFrame();
  }

  // 기본은 rAF. rAF가 멈추는 환경(일부 헤드리스/원격 데스크톱)에서는 ?rtimer=1 로 타이머 구동.
  if (location.search.indexOf('rtimer') >= 0) {
    setInterval(function () { step(performance.now()); }, 16);
  } else {
    (function frame(now) {
      step(now);
      requestAnimationFrame(frame);
    })(performance.now());
  }
})();
