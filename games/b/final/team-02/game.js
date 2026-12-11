/* 대왕 한정선 차지하기 - 바닐라 JS 2인 게임 */
(() => {
  'use strict';

  const W = 960;
  const H = 540;
  const CX = 480;
  const CAKE_BASE_Y = 398;
  const TABLE_Y = 386;

  const START = 100;      // 한정선의 처음 지지력
  const DANGER = 22;      // 이 아래로 내려가면 깃발이 쓰러진다
  const MIN_SCOOP = 3;    // 한 번에 최소로 퍼낼 수 있는 양
  const MAX_SCOOP = 30;   // 한 번에 최대로 퍼낼 수 있는 양
  const PX_PER_UNIT = 7;  // 드래그 몇 px당 1만큼 퍼낼지

  const COLORS = {
    ink: '#2f2a24',
    muted: '#7d7469',
    p1: '#2f6f9f',
    p2: '#c2453d',
    gold: '#c9a24b',
  };

  const FONT = '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const turnBadge = document.getElementById('turnBadge');
  const gaugeFill = document.getElementById('gaugeFill');
  const scoopValue = document.getElementById('scoopValue');
  const scoopHint = document.getElementById('scoopHint');
  const overlay = document.getElementById('overlay');
  const overlayTitle = document.getElementById('overlayTitle');
  const overlayText = document.getElementById('overlayText');
  const restartBtn = document.getElementById('restartBtn');

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const cakeLayer = document.createElement('canvas');
  cakeLayer.width = W * dpr;
  cakeLayer.height = H * dpr;
  const cakeCtx = cakeLayer.getContext('2d');
  cakeCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

  const METER = { x: 742, top: 150, bottom: 406, w: 26 };

  let S = null;
  let dragStart = null;

  // ---------- geometry ----------

  function cakeGeometry(remaining) {
    const r = clamp(remaining / START, 0.05, 1);
    const halfW = 70 + 150 * r;
    const height = 84 + 128 * r;
    const topY = CAKE_BASE_Y - height;
    return { r, halfW, height, topY };
  }

  // ---------- state ----------

  function newGame() {
    S = {
      remaining: START,
      turn: 1,
      phase: 'idle', // idle | dragging | scooping | falling | over
      dragAmount: 0,
      score: { 1: 0, 2: 0 },
      notches: [],
      scrapes: [],
      wobble: 0,
      particles: [],
      floaters: [],
      anim: null,
      fallAngle: 0,
      fallDir: 1,
      loser: null,
      dustDone: false,
      cakeDirty: true,
    };
    dragStart = null;
    canvas.classList.remove('dragging');
    overlay.classList.add('hidden');
    updateHud();
  }

  // ---------- input ----------

  canvas.addEventListener('pointerdown', (e) => {
    if (!S || S.phase !== 'idle') return;
    e.preventDefault();
    dragStart = { x: e.clientX, y: e.clientY };
    S.phase = 'dragging';
    S.dragAmount = MIN_SCOOP;
    canvas.classList.add('dragging');
    updateHud();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (err) {
      /* ignore */
    }
  });

  window.addEventListener('pointermove', (e) => {
    if (!S || S.phase !== 'dragging' || !dragStart) return;
    e.preventDefault();
    const dx = e.clientX - dragStart.x;
    const dy = e.clientY - dragStart.y;
    const dist = Math.hypot(dx, dy);
    S.dragAmount = clamp(
      MIN_SCOOP + Math.round(dist / PX_PER_UNIT),
      MIN_SCOOP,
      MAX_SCOOP
    );
    updateHud();
  }, { passive: false });

  function endDrag() {
    if (!S || S.phase !== 'dragging' || !dragStart) return;
    dragStart = null;
    canvas.classList.remove('dragging');
    const amount = S.dragAmount;
    if (amount >= MIN_SCOOP) {
      startScoop(amount);
    } else {
      S.phase = 'idle';
      S.dragAmount = 0;
      updateHud();
    }
  }

  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);

  function startScoop(amount) {
    const player = S.turn;
    const geo = cakeGeometry(S.remaining);
    const side = player === 1 ? -1 : 1;
    S.phase = 'scooping';
    S.anim = {
      t: 0,
      dur: 1.0,
      amount,
      player,
      applied: false,
      from: player === 1 ? { x: 118, y: 470 } : { x: 842, y: 470 },
      target: {
        x: CX + side * geo.halfW * 0.55,
        y: geo.topY + geo.height * 0.35,
      },
    };
    S.dragAmount = 0;
    updateHud();
  }

  function applyScoop() {
    const a = S.anim;
    if (!a) return;
    a.applied = true;
    const taken = Math.min(a.amount, S.remaining);
    S.remaining = Math.max(0, S.remaining - a.amount);
    S.score[a.player] += taken;

    const side = a.player === 1 ? -1 : 1;

    // 스푼으로 파낸 한입 자국 (실루엣을 깎아낸다)
    for (let i = 0; i < 2; i++) {
      S.notches.push({
        side,
        ny: 0.14 + Math.random() * 0.56,
        nr: 0.13 + Math.random() * 0.11,
        jx: Math.random(),
      });
    }
    if (S.notches.length > 18) {
      S.notches.splice(0, S.notches.length - 18);
    }

    // 표면에 남는 스푼 긁힘 자국
    for (let i = 0; i < 4; i++) {
      S.scrapes.push({
        side,
        nx: 0.52 + Math.random() * 0.34,
        ny: 0.12 + Math.random() * 0.58,
        len: 0.16 + Math.random() * 0.22,
        tilt: (Math.random() - 0.5) * 0.7,
        alpha: 0.17 + Math.random() * 0.13,
      });
    }
    if (S.scrapes.length > 36) {
      S.scrapes.splice(0, S.scrapes.length - 36);
    }

    S.wobble = 1;
    S.cakeDirty = true;
    spawnCrumbs(a.amount, a.player);
    S.floaters.push({
      x: a.player === 1 ? 118 : 842,
      y: 430,
      age: 0,
      life: 1.0,
      text: `+${taken}`,
      color: a.player === 1 ? COLORS.p1 : COLORS.p2,
    });
    updateHud();
  }

  // ---------- update ----------

  function update(dt) {
    for (const p of S.particles) {
      p.age += dt;
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    S.particles = S.particles.filter((p) => p.age < p.life);

    for (const f of S.floaters) {
      f.age += dt;
      f.y -= 30 * dt;
    }
    S.floaters = S.floaters.filter((f) => f.age < f.life);

    S.wobble = Math.max(0, S.wobble - dt * 0.9);

    if (S.phase === 'scooping' && S.anim) {
      S.anim.t += dt / S.anim.dur;

      if (!S.anim.applied && S.anim.t >= 0.5) {
        applyScoop();
      }

      if (S.anim.t >= 1) {
        const player = S.anim.player;
        S.anim = null;

        if (S.remaining < DANGER) {
          S.loser = player;
          S.fallDir = player === 1 ? -1 : 1;
          S.fallAngle = 0;
          S.wobble = 0;
          S.phase = 'falling';
          S.anim = { t: 0, dur: 1.15 };
          updateHud();
        } else {
          S.turn = player === 1 ? 2 : 1;
          S.phase = 'idle';
          S.dragAmount = 0;
          updateHud();
        }
      }
    } else if (S.phase === 'falling' && S.anim) {
      S.anim.t += dt / S.anim.dur;
      const p = clamp(S.anim.t, 0, 1);
      S.fallAngle = S.fallDir * (Math.PI / 2 - 0.06) * easeOutCubic(p);

      if (!S.dustDone && p >= 0.8) {
        S.dustDone = true;
        spawnDust();
      }

      if (p >= 1) {
        S.phase = 'over';
        S.fallAngle = S.fallDir * (Math.PI / 2 - 0.06);
        showGameOver();
        updateHud();
      }
    }
  }

  // ---------- particles ----------

  function spawnCrumbs(amount, player) {
    const geo = cakeGeometry(S.remaining);
    const side = player === 1 ? -1 : 1;
    const count = 10 + Math.round(amount * 0.8);

    for (let i = 0; i < count; i++) {
      const x = CX + side * (geo.halfW * 0.35 + Math.random() * geo.halfW * 0.55);
      const y = geo.topY + Math.random() * geo.height * 0.5;
      const pinkBit = S.remaining < 58 && Math.random() < 0.28;
      S.particles.push({
        x,
        y,
        vx: side * (25 + Math.random() * 85) + (Math.random() - 0.5) * 60,
        vy: -40 - Math.random() * 130,
        g: 540,
        life: 0.7 + Math.random() * 0.5,
        age: 0,
        size: 2.2 + Math.random() * 3.4,
        color: pinkBit
          ? (Math.random() < 0.5 ? '#f2a29a' : '#df5a4f')
          : (Math.random() < 0.5 ? '#f8f1df' : '#eadcc2'),
      });
    }
  }

  function spawnDust() {
    const geo = cakeGeometry(S.remaining);
    for (let i = 0; i < 16; i++) {
      S.particles.push({
        x: CX + (Math.random() - 0.5) * 40,
        y: geo.topY + 2,
        vx: (Math.random() - 0.5) * 130,
        vy: -Math.random() * 70,
        g: 320,
        life: 0.6 + Math.random() * 0.5,
        age: 0,
        size: 2 + Math.random() * 3,
        color: '#d9c7a6',
      });
    }
  }

  // ---------- HUD ----------

  function updateHud() {
    if (!S) return;

    const p = S.turn;
    turnBadge.classList.toggle('p1', p === 1);
    turnBadge.classList.toggle('p2', p === 2);

    if (S.phase === 'over') {
      turnBadge.textContent = '게임 종료';
    } else if (S.phase === 'falling') {
      turnBadge.textContent = '깃발이 쓰러진다!';
    } else if (S.phase === 'scooping') {
      turnBadge.textContent = `${p}P가 퍼내는 중…`;
    } else {
      turnBadge.textContent = `${p}P 차례`;
    }

    const amount =
      S.phase === 'dragging' ? S.dragAmount :
      S.phase === 'scooping' && S.anim ? S.anim.amount : 0;

    gaugeFill.style.width = `${(amount / MAX_SCOOP) * 100}%`;
    gaugeFill.classList.toggle('p2', p === 2);

    scoopValue.textContent = String(amount);
    scoopValue.style.color = p === 1 ? COLORS.p1 : COLORS.p2;

    if (S.phase === 'dragging') {
      scoopHint.textContent = `놓으면 ${amount}만큼 퍼냅니다`;
    } else if (S.phase === 'scooping') {
      scoopHint.textContent = '떡을 퍼내는 중…';
    } else if (S.phase === 'falling') {
      scoopHint.textContent = '깃발이 쓰러집니다…';
    } else if (S.phase === 'over') {
      scoopHint.textContent = '다시 하기로 새 게임을 시작하세요';
    } else {
      scoopHint.textContent = '누르고 끌어서 퍼낼 양을 정하세요';
    }
  }

  function showGameOver() {
    if (S.loser == null) return;
    const loser = S.loser;
    const winner = loser === 1 ? 2 : 1;
    const wc = winner === 1 ? COLORS.p1 : COLORS.p2;

    overlayTitle.textContent = '깃발이 쓰러졌다!';
    overlayText.innerHTML =
      `${loser}P가 너무 많이 퍼내 깃발이 무너졌습니다.<br>` +
      `<strong style="color:${wc}">${winner}P가 대왕 한정선을 차지했습니다!</strong><br>` +
      `<span style="font-size:12.5px;color:#8b8070">1P가 퍼낸 떡 ${S.score[1]} · 2P가 퍼낸 떡 ${S.score[2]}</span>`;
    overlay.classList.remove('hidden');
  }

  restartBtn.addEventListener('click', () => {
    newGame();
  });

  // ---------- render ----------

  function render(now) {
    ctx.clearRect(0, 0, W, H);
    drawBackdrop();
    drawPlate();
    if (S.cakeDirty) {
      drawCake();
      S.cakeDirty = false;
    }
    ctx.drawImage(cakeLayer, 0, 0, W, H);
    drawFlag(now);
    drawParticles();
    drawBowls();
    drawScoop(now);
    drawMeter();
    drawFloaters();
  }

  function drawBackdrop() {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#fdf8ef');
    g.addColorStop(0.7, '#f5ecdc');
    g.addColorStop(1, '#eddfca');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    const glow = ctx.createRadialGradient(CX, 250, 30, CX, 250, 380);
    glow.addColorStop(0, 'rgba(255, 252, 240, 0.95)');
    glow.addColorStop(1, 'rgba(255, 252, 240, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    const table = ctx.createLinearGradient(0, TABLE_Y, 0, H);
    table.addColorStop(0, '#e7d5b8');
    table.addColorStop(1, '#d9c2a0');
    ctx.fillStyle = table;
    ctx.fillRect(0, TABLE_Y, W, H - TABLE_Y);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.fillRect(0, TABLE_Y, W, 3);
  }

  function drawPlate() {
    const geo = cakeGeometry(S.remaining);

    ctx.beginPath();
    ctx.ellipse(CX, 428, 268, 32, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(105, 82, 50, 0.10)';
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(CX, 423, 258, 30, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#ccb692';
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(CX, 418, 258, 27, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#f2e6d1';
    ctx.fill();
    ctx.strokeStyle = 'rgba(150, 125, 85, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // 분홍 포장지
    const prx = geo.halfW * 1.02 + 26;
    const pry = 20 + geo.halfW * 0.04;
    const pcy = 414;
    const steps = 96;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const wob = 1 + 0.045 * Math.sin(a * 7 + 1.7) + 0.025 * Math.sin(a * 13 + 0.4);
      const x = CX + Math.cos(a) * prx * wob;
      const y = pcy + Math.sin(a) * pry * wob;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = '#f5d6df';
    ctx.fill();
    ctx.strokeStyle = 'rgba(190, 120, 145, 0.25)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(190, 115, 140, 0.22)';
    ctx.lineWidth = 1;
    const folds = [
      [-0.9, -0.2, 0.35, 0.15],
      [-0.4, -0.85, 0.1, 0.8],
      [0.25, -0.7, 0.9, 0.1],
      [-0.7, 0.55, 0.55, 0.65],
    ];
    for (const [x1, y1, x2, y2] of folds) {
      ctx.beginPath();
      ctx.moveTo(CX + prx * x1 * 0.7, pcy + pry * y1 * 0.65);
      ctx.quadraticCurveTo(
        CX + prx * (x1 + x2) * 0.18,
        pcy + pry * (y1 + y2) * 0.5,
        CX + prx * x2 * 0.7,
        pcy + pry * y2 * 0.65
      );
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.ellipse(CX, CAKE_BASE_Y + 12, geo.halfW * 1.0, 14, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(105, 82, 50, 0.14)';
    ctx.fill();

    // 퍼낸 뒤 포장지에 남은 부스러기
    const crumbCount = Math.min(14, S.notches.length * 2);
    for (let i = 0; i < crumbCount; i++) {
      const a = seeded(i * 3 + 11) * Math.PI * 2;
      const rad = 0.6 + seeded(i * 3 + 12) * 0.38;
      const x = CX + Math.cos(a) * prx * rad;
      const y = pcy + Math.sin(a) * pry * rad;
      const r = 1.4 + seeded(i * 3 + 13) * 2.4;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = seeded(i * 5 + 2) < 0.22 ? '#efa9a3' : 'rgba(252, 247, 238, 0.95)';
      ctx.fill();
    }
  }

  function drawCake() {
    const { halfW, height, topY } = cakeGeometry(S.remaining);
    const c = cakeCtx;
    c.clearRect(0, 0, W, H);

    const body = new Path2D();
    body.moveTo(CX - halfW, CAKE_BASE_Y - 3);
    body.bezierCurveTo(
      CX - halfW * 1.04, topY + height * 0.64,
      CX - halfW * 0.78, topY + height * 0.05,
      CX, topY
    );
    body.bezierCurveTo(
      CX + halfW * 0.78, topY + height * 0.05,
      CX + halfW * 1.04, topY + height * 0.64,
      CX + halfW, CAKE_BASE_Y - 3
    );
    body.ellipse(CX, CAKE_BASE_Y - 3, halfW, 14, 0, 0, Math.PI, false);
    body.closePath();

    const bodyGrad = c.createLinearGradient(CX, topY, CX, CAKE_BASE_Y + 12);
    bodyGrad.addColorStop(0, '#fffefb');
    bodyGrad.addColorStop(0.5, '#fdf8f0');
    bodyGrad.addColorStop(0.86, '#f6ece0');
    bodyGrad.addColorStop(1, '#eadccc');
    c.fillStyle = bodyGrad;
    c.fill(body);

    c.save();
    c.strokeStyle = 'rgba(190, 160, 135, 0.28)';
    c.lineWidth = 1.4;
    c.stroke(body);
    c.clip(body);

    const glow = c.createRadialGradient(
      CX - halfW * 0.35, topY + height * 0.28, 8,
      CX - halfW * 0.35, topY + height * 0.28, halfW * 0.95
    );
    glow.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
    glow.addColorStop(0.55, 'rgba(255, 255, 255, 0.15)');
    glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
    c.fillStyle = glow;
    c.fillRect(CX - halfW, topY, halfW * 2, height);

    const shade = c.createRadialGradient(
      CX + halfW * 0.55, CAKE_BASE_Y - height * 0.18, 10,
      CX + halfW * 0.55, CAKE_BASE_Y - height * 0.18, halfW * 0.9
    );
    shade.addColorStop(0, 'rgba(170, 135, 110, 0.14)');
    shade.addColorStop(1, 'rgba(170, 135, 110, 0)');
    c.fillStyle = shade;
    c.fillRect(CX - halfW, topY, halfW * 2, height);

    const blush = c.createRadialGradient(
      CX, topY + height * 0.58, 4,
      CX, topY + height * 0.58, halfW * 0.85
    );
    blush.addColorStop(0, 'rgba(242, 165, 160, 0.10)');
    blush.addColorStop(1, 'rgba(242, 165, 160, 0)');
    c.fillStyle = blush;
    c.fillRect(CX - halfW, topY, halfW * 2, height);

    for (const g of S.scrapes) {
      drawScrape(c, g, halfW, height);
    }

    for (let i = 0; i < 3; i++) {
      const x = CX + (seeded(i * 11 + 3) - 0.5) * halfW * 1.2;
      const y = topY + height * (0.2 + seeded(i * 11 + 4) * 0.45);
      const r = halfW * (0.12 + seeded(i * 11 + 5) * 0.15);
      const patch = c.createRadialGradient(x, y, 1, x, y, r);
      patch.addColorStop(0, 'rgba(255, 255, 255, 0.30)');
      patch.addColorStop(1, 'rgba(255, 255, 255, 0)');
      c.fillStyle = patch;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    }

    for (let i = 0; i < 48; i++) {
      const a = seeded(i * 2 + 1);
      const b = seeded(i * 2 + 2);
      const x = CX + (a - 0.5) * halfW * 1.7;
      const y = topY + 10 + b * (height * 0.78);
      const rad = 0.6 + seeded(i * 3 + 7) * 1.5;
      c.beginPath();
      c.arc(x, y, rad, 0, Math.PI * 2);
      c.fillStyle = i % 3 === 0 ? 'rgba(255, 255, 255, 0.85)' : 'rgba(235, 222, 210, 0.45)';
      c.fill();
    }

    c.restore();

    // 단면(모찌 속 딸기)
    const cutX = CX;
    const cutY = topY + height * 0.58;
    const cutRx = halfW * 0.47;
    const cutRy = height * 0.35;

    c.save();
    c.shadowColor = 'rgba(140, 100, 80, 0.28)';
    c.shadowBlur = 12;
    c.beginPath();
    c.ellipse(cutX, cutY, cutRx, cutRy, 0, 0, Math.PI * 2);
    c.fillStyle = '#f9efe4';
    c.fill();
    c.restore();

    const cutGrad = c.createLinearGradient(cutX, cutY - cutRy, cutX, cutY + cutRy);
    cutGrad.addColorStop(0, '#fdf6ec');
    cutGrad.addColorStop(1, '#f2e2d3');
    c.beginPath();
    c.ellipse(cutX, cutY, cutRx, cutRy, 0, 0, Math.PI * 2);
    c.fillStyle = cutGrad;
    c.fill();
    c.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    c.lineWidth = 2.5;
    c.stroke();

    drawStrawberry(c, cutX, cutY + cutRy * 0.02, cutRx * 1.38, cutRy * 1.62);

    // 한입 자국
    c.save();
    c.globalCompositeOperation = 'destination-out';
    for (const n of S.notches) {
      const g = notchGeometry(n, halfW, height);
      c.beginPath();
      c.arc(g.x, g.y, g.r, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();

    c.save();
    c.globalCompositeOperation = 'source-atop';
    for (const n of S.notches) {
      const g = notchGeometry(n, halfW, height);
      c.beginPath();
      c.arc(g.x, g.y, g.r, 0, Math.PI * 2);
      c.strokeStyle = 'rgba(205, 165, 150, 0.40)';
      c.lineWidth = 1.8;
      c.stroke();
    }
    c.restore();
  }

  function drawScrape(c, g, halfW, height) {
    const x = CX + g.side * halfW * g.nx;
    const y = CAKE_BASE_Y - height * g.ny;
    const len = halfW * g.len;
    const tilt = g.tilt * len * 0.5;

    c.beginPath();
    c.moveTo(x - len * 0.5, y + tilt);
    c.quadraticCurveTo(x, y - len * 0.28, x + len * 0.5, y + tilt * 0.5);
    c.strokeStyle = `rgba(190, 150, 135, ${g.alpha})`;
    c.lineWidth = Math.max(2.5, halfW * 0.018);
    c.lineCap = 'round';
    c.stroke();

    c.beginPath();
    c.moveTo(x - len * 0.44, y + tilt + 2.2);
    c.quadraticCurveTo(x, y - len * 0.2 + 2.2, x + len * 0.44, y + tilt * 0.5 + 2.2);
    c.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    c.lineWidth = Math.max(1.5, halfW * 0.012);
    c.stroke();
  }

  function notchGeometry(n, halfW, height) {
    const y = CAKE_BASE_Y - height * n.ny;
    const t = clamp((CAKE_BASE_Y - y) / height, 0, 1);
    const hw = halfW * Math.sqrt(Math.max(0, 1 - Math.pow(t, 2.1)));
    const r = Math.max(8, halfW * n.nr);
    const x = CX + n.side * (hw - r * 0.30 + (n.jx - 0.5) * 6);
    return { x, y, r };
  }

  function strawberryPath(x, y, w, h) {
    const p = new Path2D();
    p.moveTo(x, y + h * 0.54);
    p.bezierCurveTo(
      x - w * 0.30, y + h * 0.36,
      x - w * 0.55, y - h * 0.10,
      x - w * 0.42, y - h * 0.34
    );
    p.quadraticCurveTo(x, y - h * 0.58, x + w * 0.42, y - h * 0.34);
    p.bezierCurveTo(
      x + w * 0.55, y - h * 0.10,
      x + w * 0.30, y + h * 0.36,
      x, y + h * 0.54
    );
    p.closePath();
    return p;
  }

  function drawStrawberry(c, x, y, w, h) {
    const path = strawberryPath(x, y, w, h);

    c.save();
    c.shadowColor = 'rgba(120, 30, 25, 0.25)';
    c.shadowBlur = 8;
    const flesh = c.createRadialGradient(x, y - h * 0.18, 2, x, y, Math.max(w, h) * 0.65);
    flesh.addColorStop(0, '#f4685b');
    flesh.addColorStop(0.45, '#e2483d');
    flesh.addColorStop(1, '#b82a23');
    c.fillStyle = flesh;
    c.fill(path);
    c.restore();

    c.save();
    c.clip(path);

    const core = c.createRadialGradient(x, y - h * 0.04, 2, x, y - h * 0.02, w * 0.33);
    core.addColorStop(0, 'rgba(255, 249, 242, 0.84)');
    core.addColorStop(0.55, 'rgba(255, 239, 229, 0.42)');
    core.addColorStop(1, 'rgba(255, 239, 229, 0)');
    c.fillStyle = core;
    c.beginPath();
    c.ellipse(x, y - h * 0.02, w * 0.27, h * 0.31, 0, 0, Math.PI * 2);
    c.fill();

    c.beginPath();
    c.ellipse(x, y - h * 0.04, w * 0.10, h * 0.12, 0, 0, Math.PI * 2);
    c.fillStyle = 'rgba(244, 190, 180, 0.16)';
    c.fill();

    c.strokeStyle = 'rgba(255, 214, 200, 0.35)';
    c.lineWidth = 1.2;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + 0.35;
      const r0 = Math.min(w, h) * 0.18;
      const r1 = w * (0.30 + seeded(i * 5 + 3) * 0.16);
      c.beginPath();
      c.moveTo(x + Math.cos(a) * r0, y - h * 0.02 + Math.sin(a) * r0 * 0.9);
      c.quadraticCurveTo(
        x + Math.cos(a) * r1 * 0.8, y - h * 0.02 + Math.sin(a) * r1 * 0.7,
        x + Math.cos(a) * r1, y - h * 0.02 + Math.sin(a) * r1 * 0.9
      );
      c.stroke();
    }

    for (let i = 0; i < 24; i++) {
      const a = seeded(i * 7 + 1) * Math.PI * 2;
      const rad = 0.52 + seeded(i * 7 + 2) * 0.38;
      const px = x + Math.cos(a) * w * 0.5 * rad;
      const py = y - h * 0.02 + Math.sin(a) * h * 0.44 * rad;
      c.beginPath();
      c.ellipse(px, py, 1.9, 2.6, a, 0, Math.PI * 2);
      c.fillStyle = 'rgba(250, 230, 180, 0.95)';
      c.fill();
    }

    const gloss = c.createRadialGradient(
      x - w * 0.2, y - h * 0.25, 2,
      x - w * 0.2, y - h * 0.25, w * 0.35
    );
    gloss.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
    gloss.addColorStop(1, 'rgba(255, 255, 255, 0)');
    c.fillStyle = gloss;
    c.fillRect(x - w, y - h, w * 2, h * 2);

    c.restore();

    const gy = y - h * 0.47;
    c.fillStyle = '#5e8f4f';
    for (let i = -1; i <= 1; i++) {
      c.beginPath();
      c.ellipse(
        x + i * w * 0.09, gy - Math.abs(i) * 1.5,
        w * 0.07, h * 0.045, i * 0.6, 0, Math.PI * 2
      );
      c.fill();
    }
    c.beginPath();
    c.ellipse(x, gy - h * 0.02, w * 0.025, h * 0.04, 0, 0, Math.PI * 2);
    c.fillStyle = '#4c7a40';
    c.fill();
  }

  function seeded(i) {
    const v = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    return v - Math.floor(v);
  }

  function drawFlag(now) {
    const { topY } = cakeGeometry(S.remaining);
    const baseX = CX;
    const baseY = topY + 2;

    const danger = clamp(1 - (S.remaining - DANGER) / 45, 0, 1);
    let angle;
    if (S.phase === 'falling' || S.phase === 'over') {
      angle = S.fallAngle;
    } else {
      angle =
        Math.sin(now * 0.0031) * (0.014 + 0.10 * danger) +
        Math.sin(now * 0.021) * 0.11 * S.wobble;
    }

    ctx.beginPath();
    ctx.ellipse(baseX, baseY + 2, 9, 4, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(120, 95, 60, 0.22)';
    ctx.fill();

    ctx.save();
    ctx.translate(baseX, baseY);
    ctx.rotate(angle);

    const poleH = 112;
    ctx.strokeStyle = '#8a6a44';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -poleH);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-1.2, -5);
    ctx.lineTo(-1.2, -poleH + 4);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, -poleH - 3, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = '#d7b25f';
    ctx.fill();
    ctx.strokeStyle = '#a8853f';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    const wave = Math.sin(now * 0.006) * 2.2;
    ctx.beginPath();
    ctx.moveTo(2, -poleH + 8);
    ctx.quadraticCurveTo(30, -poleH + 8 + wave, 54, -poleH + 20 + wave * 1.4);
    ctx.quadraticCurveTo(30, -poleH + 26 + wave, 2, -poleH + 36);
    ctx.closePath();
    const fg = ctx.createLinearGradient(0, -poleH + 8, 50, -poleH + 20);
    fg.addColorStop(0, '#e2544a');
    fg.addColorStop(1, '#b9302a');
    ctx.fillStyle = fg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(120, 25, 20, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(17, -poleH + 21, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#f3d98d';
    ctx.fill();

    ctx.restore();
  }

  function drawParticles() {
    for (const p of S.particles) {
      const a = 1 - p.age / p.life;
      ctx.globalAlpha = clamp(a, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawFloaters() {
    ctx.textAlign = 'center';
    ctx.font = `800 17px ${FONT}`;
    for (const f of S.floaters) {
      ctx.globalAlpha = clamp(1 - f.age / f.life, 0, 1);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }

  function drawBowls() {
    drawBowl(112, 490, 1, S.turn === 1 && (S.phase === 'idle' || S.phase === 'dragging'));
    drawBowl(848, 490, 2, S.turn === 2 && (S.phase === 'idle' || S.phase === 'dragging'));
  }

  function drawBowl(x, y, player, active) {
    const color = player === 1 ? COLORS.p1 : COLORS.p2;
    const score = S.score[player];

    if (active) {
      const halo = ctx.createRadialGradient(x, y - 6, 8, x, y - 6, 78);
      halo.addColorStop(0, hexA(color, 0.22));
      halo.addColorStop(1, hexA(color, 0));
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.ellipse(x, y - 6, 78, 46, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.beginPath();
    ctx.ellipse(x, y, 48, 28, 0, 0, Math.PI);
    ctx.fillStyle = '#b3854f';
    ctx.fill();
    ctx.strokeStyle = '#8a6238';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(x, y, 48, 13, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#f4e7cc';
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(x, y + 1, 40, 9, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#e6d4b3';
    ctx.fill();

    const pileH = Math.min(15, 2 + score * 0.3);
    if (pileH > 3) {
      ctx.beginPath();
      ctx.ellipse(x, y - 2, 34, pileH, 0, Math.PI, 0);
      ctx.fillStyle = '#fbf6ea';
      ctx.fill();
      ctx.strokeStyle = 'rgba(150, 125, 85, 0.3)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    ctx.textAlign = 'center';
    ctx.font = `800 14px ${FONT}`;
    ctx.fillStyle = color;
    ctx.fillText(`${player}P`, x, y - 40);

    ctx.font = `12px ${FONT}`;
    ctx.fillStyle = 'rgba(70, 60, 45, 0.75)';
    ctx.fillText(`퍼낸 떡 ${score}`, x, y + 42);

    if (active) {
      ctx.beginPath();
      ctx.moveTo(x, y - 50);
      ctx.lineTo(x - 6, y - 60);
      ctx.lineTo(x + 6, y - 60);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    }
  }

  function drawMeter() {
    const { x, top, bottom, w } = METER;
    const h = bottom - top;
    const frac = clamp(S.remaining / START, 0, 1);
    const fillH = h * frac;
    const fillTop = bottom - fillH;

    ctx.beginPath();
    roundRectPath(ctx, x - w / 2, top, w, h, w / 2);
    ctx.fillStyle = 'rgba(90, 72, 48, 0.10)';
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    roundRectPath(ctx, x - w / 2, top, w, h, w / 2);
    ctx.clip();

    const grad = ctx.createLinearGradient(0, fillTop, 0, bottom);
    grad.addColorStop(0, '#e6c479');
    grad.addColorStop(1, '#b8873a');
    ctx.fillStyle = grad;
    ctx.fillRect(x - w / 2, fillTop, w, fillH);
    ctx.restore();

    ctx.beginPath();
    roundRectPath(ctx, x - w / 2, top, w, h, w / 2);
    ctx.strokeStyle = 'rgba(120, 95, 60, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = `700 12px ${FONT}`;
    ctx.fillStyle = COLORS.muted;
    ctx.fillText('지지력', x, top - 26);

    ctx.font = `800 20px ${FONT}`;
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(String(Math.max(0, Math.ceil(S.remaining))), x, top - 6);
  }

  function drawScoop(now) {
    if (S.phase !== 'scooping' || !S.anim) return;
    const a = S.anim;
    const p = clamp(a.t, 0, 1);
    const { from, target } = a;
    const control = {
      x: (from.x + target.x) / 2,
      y: Math.min(from.y, target.y) - 130,
    };

    let pos;
    let dir;
    if (p < 0.5) {
      const e = easeInOut(p / 0.5);
      pos = qPoint(from, control, target, e);
      dir = qTangent(from, control, target, e);
    } else {
      const e = easeInOut((p - 0.5) / 0.5);
      pos = qPoint(target, control, from, e);
      dir = qTangent(target, control, from, e);
    }

    const angle = Math.atan2(dir.y, dir.x);
    drawSpoon(pos.x, pos.y, angle, p >= 0.5 && p < 0.97);
  }

  function drawSpoon(x, y, angle, filled) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    ctx.strokeStyle = '#a8815a';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-84, 12);
    ctx.quadraticCurveTo(-50, 2, -16, 0);
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(0, 0, 17, 10, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#c9a678';
    ctx.fill();
    ctx.strokeStyle = '#9a744c';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(1, -1, 11.5, 6, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#e8d7ba';
    ctx.fill();

    if (filled) {
      ctx.beginPath();
      ctx.ellipse(0, -3, 13, 7, 0, Math.PI, 0);
      ctx.fillStyle = '#fbf6ea';
      ctx.fill();
    }

    ctx.restore();
  }

  // ---------- helpers ----------

  function qPoint(p0, p1, p2, t) {
    const mt = 1 - t;
    return {
      x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
      y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
    };
  }

  function qTangent(p0, p1, p2, t) {
    const mt = 1 - t;
    return {
      x: 2 * mt * (p1.x - p0.x) + 2 * t * (p2.x - p1.x),
      y: 2 * mt * (p1.y - p0.y) + 2 * t * (p2.y - p1.y),
    };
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

  function hexA(hex, alpha) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  // ---------- boot ----------

  newGame();

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    update(dt);
    render(now);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
