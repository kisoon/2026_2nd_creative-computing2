/* Battle phase: two hand-made tops on a frozen pond. */
const Battle = {
  active: false,
  phase: 'ready',      // ready | battle | over
  countdown: 3.2,
  timeLeft: 45,
  fighters: [],
  winner: null,
  reason: '',
  overT: 0,
  sent: false,
  snow: [],
  shake: 0,
  snowT: 0,

  begin(topA, topB) {
    this.active = true;
    this.phase = 'ready';
    this.countdown = 3.2;
    this.timeLeft = 45;
    this.winner = null;
    this.reason = '';
    this.overT = 0;
    this.sent = false;
    this.shake = 0;
    this.fighters = [
      makeFighter(topA, 1, -0.42, -0.06),
      makeFighter(topB, 2, 0.42, 0.06)
    ];
    this.snow = [];
    for (let i = 0; i < 70; i++) {
      this.snow.push({
        x: Math.random() * width,
        y: Math.random() * height,
        s: 1 + Math.random() * 2.4,
        v: 14 + Math.random() * 34,
        ph: Math.random() * 6
      });
    }
    Sound.startSpin();
    Sound.spinLevel(0.6);
  },

  update(dt) {
    if (!this.active) return;

    if (this.phase === 'ready') {
      this.countdown -= dt;
      if (this.countdown <= 0) {
        this.phase = 'battle';
        this.timeLeft = 45;
        Sound.tone({ freq: 660, dur: 0.25, gain: 0.08, type: 'triangle' });
      }
      this.updateSnow(dt);
      return;
    }

    if (this.phase === 'battle') {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.timeLeft <= 0) {
        this.decideByHealth('시간 종료 — 더 오래 돈 팽이가 이겼습니다.');
      }
    }

    this.stepFighters(dt);
    this.updateSnow(dt);

    if (this.phase === 'battle') this.checkEnd();

    if (this.phase === 'over') {
      this.overT += dt;
      if (this.overT > 1.5 && !this.sent) {
        this.sent = true;
        if (typeof finishBattle === 'function') {
          finishBattle({
            winner: this.winner,
            reason: this.reason,
            stats: this.fighters.map((f) => f.stats)
          });
        }
      }
    }

    this.shake = Math.max(0, this.shake - dt * 3.2);
  },

  updateSnow(dt) {
    const t = millis() / 1000;
    for (const s of this.snow) {
      s.y += s.v * dt;
      s.x += Math.sin(t * 0.7 + s.ph) * 8 * dt + 10 * dt;
      if (s.y > height + 6) { s.y = -6; s.x = Math.random() * width; }
      if (s.x > width + 6) s.x = -6;
    }
  },

  stepFighters(dt) {
    const A = arenaLayout();
    const fs = this.fighters;

    for (const f of fs) {
      f.top.rotation += f.angleSpeed * dt * (f.phaseSlow || 1);

      if (f.out) {
        f.outT += dt;
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.tilt += (1.15 - f.tilt) * Math.min(1, dt * 3);
        continue;
      }
      if (f.spin <= 0) {
        f.toppleT += dt;
        f.tilt += (1.25 - f.tilt) * Math.min(1, dt * 4);
        f.angleSpeed *= 0.985;
        f.wobble = Math.min(1.4, f.wobble + dt * 2);
        if (f.toppleT > 0.9) f.dead = true;
        continue;
      }

      let ax = 0, ay = 0;
      if (this.phase === 'battle') {
        if (f.player === 1) {
          if (keyIsDown(87)) ay -= 1;   // W
          if (keyIsDown(83)) ay += 1;   // S
          if (keyIsDown(65)) ax -= 1;   // A
          if (keyIsDown(68)) ax += 1;   // D
        } else {
          if (keyIsDown(38)) ay -= 1;
          if (keyIsDown(40)) ay += 1;
          if (keyIsDown(37)) ax -= 1;
          if (keyIsDown(39)) ax += 1;
        }
      }
      f.moving = ax !== 0 || ay !== 0;

      if (f.moving) {
        const len = Math.hypot(ax, ay) || 1;
        ax /= len; ay /= len;
        const accel = 2.1 + f.stats.power * 0.022;
        f.vx += ax * accel * dt;
        f.vy += ay * accel * dt;
        // movement costs spin
        f.spin -= dt * (0.35 + (100 - f.stats.stability) * 0.004);
        f.angleSpeed = Math.min(f.angleSpeed + dt * 6, 30 + f.stats.spin * 0.9);
      }

      // ice drag
      const drag = Math.exp(-1.55 * dt);
      f.vx *= drag;
      f.vy *= drag;

      const speed = Math.hypot(f.vx, f.vy);
      const maxSpeed = 0.5 + f.stats.spin * 0.0055;
      if (speed > maxSpeed) {
        f.vx = (f.vx / speed) * maxSpeed;
        f.vy = (f.vy / speed) * maxSpeed;
      }

      f.x += f.vx * dt;
      f.y += f.vy * dt;

      // snow rim slows a top before it slips out
      const distC = Math.hypot(f.x, f.y);
      if (distC > 0.86) {
        const slow = Math.exp(-3.4 * dt);
        f.vx *= slow;
        f.vy *= slow;
      }

      // spin decay
      const decay = 1.35 - f.stats.stability * 0.008 + (f.moving ? 0.3 : 0);
      f.spin -= decay * dt;
      f.angleSpeed *= Math.exp(-0.06 * dt);
      f.angleSpeed = Math.max(f.angleSpeed, 12);

      const rp = f.rmax * 82 / A.rx;
      if (distC + rp * 0.35 > 1.0) {
        f.out = true;
        f.dead = true;
        f.outT = 0;
        f.spin = 0;
        Sound.topple();
        this.shake = 0.6;
        // fling outward a little
        const n = distC || 1;
        f.vx = f.vx * 0.3 + (f.x / n) * 0.35;
        f.vy = f.vy * 0.3 + (f.y / n) * 0.2;
      }

      f.tilt += ((f.vx * 0.22 + (f.vy * 0.08)) - f.tilt) * Math.min(1, dt * 6);
      f.wobble = Math.max(0, f.wobble - dt * 2.4);
      f.flash = Math.max(0, f.flash - dt * 4);
    }

    // collisions
    if (fs.length === 2) {
      this.collide(fs[0], fs[1], A);
    }
  },

  collide(a, b, A) {
    if (a.out || b.out || a.spin <= 0 || b.spin <= 0) return;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy);
    const ra = (a.rmax * 82) / A.rx;
    const rb = (b.rmax * 82) / A.rx;
    const minD = ra + rb;
    if (d >= minD || d < 0.0001) return;

    const nx = dx / d;
    const ny = dy / d;
    const overlap = minD - d;
    const totalM = a.mass + b.mass;

    a.x -= nx * overlap * (b.mass / totalM);
    a.y -= ny * overlap * (b.mass / totalM);
    b.x += nx * overlap * (a.mass / totalM);
    b.y += ny * overlap * (a.mass / totalM);

    const rvx = b.vx - a.vx;
    const rvy = b.vy - a.vy;
    const rel = rvx * nx + rvy * ny;

    if (rel < 0) {
      const e = 0.82;
      const j = (-(1 + e) * rel) / (1 / a.mass + 1 / b.mass);
      a.vx -= (j * nx) / a.mass;
      a.vy -= (j * ny) / a.mass;
      b.vx += (j * nx) / b.mass;
      b.vy += (j * ny) / b.mass;

      const impact = Math.abs(rel);
      const dmgToA = impact * (16 + b.stats.power * 0.24) * (1 - a.stats.stability * 0.0045);
      const dmgToB = impact * (16 + a.stats.power * 0.24) * (1 - b.stats.stability * 0.0045);
      a.spin -= dmgToA * 0.9;
      b.spin -= dmgToB * 0.9;
      a.wobble = Math.min(1.3, a.wobble + impact * 0.26);
      b.wobble = Math.min(1.3, b.wobble + impact * 0.26);
      a.flash = 1;
      b.flash = 1;
      this.shake = Math.min(0.8, this.shake + impact * 0.35);
      Sound.clash();

      if (a.spin <= 0 && !a.out) {
        a.spin = 0; a.toppleT = 0;
        Sound.topple();
      }
      if (b.spin <= 0 && !b.out) {
        b.spin = 0; b.toppleT = 0;
        Sound.topple();
      }
    }
  },

  checkEnd() {
    const a = this.fighters[0];
    const b = this.fighters[1];
    const goneA = a.out || a.spin <= 0;
    const goneB = b.out || b.spin <= 0;

    if (!goneA && !goneB) return;

    if (goneA && goneB) {
      this.decideByHealth('두 팽이가 함께 쓰러졌습니다.');
      return;
    }

    if (goneA) this.finish(1, a.out ? '1P 팽이가 연못 밖으로 밀려났습니다.' : '1P 팽이가 먼저 멈췄습니다.');
    else this.finish(0, b.out ? '2P 팽이가 연못 밖으로 밀려났습니다.' : '2P 팽이가 먼저 멈췄습니다.');
  },

  decideByHealth(reason) {
    const a = this.fighters[0];
    const b = this.fighters[1];
    const ha = a.out ? 0 : a.spin;
    const hb = b.out ? 0 : b.spin;
    if (Math.abs(ha - hb) < 0.5) {
      this.finish(null, '두 팽이가 끝까지 버텼습니다. 무승부입니다.');
    } else if (ha > hb) {
      this.finish(0, reason);
    } else {
      this.finish(1, reason);
    }
  },

  finish(winner, reason) {
    if (this.phase === 'over') return;
    this.phase = 'over';
    this.winner = winner;
    this.reason = reason;
    this.overT = 0;
    this.sent = false;
    Sound.stopSpin();
    if (winner !== null) Sound.win();
  },

  draw(t) {
    if (!this.active) return;
    const A = arenaLayout();
    this.drawBackdrop(t, A);

    push();
    if (this.shake > 0.01) {
      translate((Math.random() - 0.5) * this.shake * 14, (Math.random() - 0.5) * this.shake * 10);
    }

    // sort by depth
    const order = [...this.fighters].sort((p, q) => p.y - q.y);
    for (const f of order) this.drawFighter(f, A, t);

    pop();

    this.drawSnow(t);
    this.drawHUD(A, t);
  },

  drawBackdrop(t, A) {
    const ctx = drawingContext;
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, '#1b2f36');
    sky.addColorStop(0.42, '#3a5b62');
    sky.addColorStop(0.72, '#2a454b');
    sky.addColorStop(1, '#14242a');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);

    // distant pines
    noStroke();
    for (let i = 0; i < 9; i++) {
      const bx = (i / 8) * width + (i % 2 ? 40 : -30);
      const by = height * 0.42 + (i % 3) * 12;
      fill(16 + (i % 3) * 5, 38, 40, 150);
      triangle(bx - 54, by + 20, bx + 54, by + 20, bx, by - 120 - (i % 4) * 22);
      triangle(bx - 40, by + 2, bx + 40, by + 2, bx, by - 150 - (i % 4) * 18);
    }

    // snow banks
    noStroke();
    for (let i = 0; i < 7; i++) {
      const bx = (i / 6) * width;
      fill(214, 230, 233, 120);
      ellipse(bx, height * 0.78 + (i % 2) * 20, width * 0.4, 130);
    }

    // frozen pond
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(A.cx, A.cy, A.rx, A.ry, 0, 0, Math.PI * 2);
    const ice = ctx.createRadialGradient(
      A.cx - A.rx * 0.18, A.cy - A.ry * 0.25, A.rx * 0.05,
      A.cx, A.cy, A.rx
    );
    ice.addColorStop(0, '#cfe7e8');
    ice.addColorStop(0.4, '#a9ced3');
    ice.addColorStop(0.78, '#7fb0b8');
    ice.addColorStop(1, '#5f939e');
    ctx.fillStyle = ice;
    ctx.fill();

    ctx.clip();

    // ice cracks
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 1.3;
    for (const pts of ICE_CRACKS) {
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const x = A.cx + pts[i][0] * A.rx;
        const y = A.cy + pts[i][1] * A.ry;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // frost patches
    for (let i = 0; i < 12; i++) {
      const a = (i * 2.399) % (Math.PI * 2);
      const rr = 0.2 + ((i * 0.137) % 0.7);
      const x = A.cx + Math.cos(a) * rr * A.rx;
      const y = A.cy + Math.sin(a) * rr * A.ry;
      ctx.fillStyle = `rgba(255,255,255,${0.05 + (i % 3) * 0.02})`;
      ctx.beginPath();
      ctx.ellipse(x, y, A.rx * (0.1 + (i % 4) * 0.03), A.ry * (0.08 + (i % 3) * 0.02), a, 0, Math.PI * 2);
      ctx.fill();
    }

    // moving glints
    const gl = (t * 0.06) % 1;
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath();
    ctx.ellipse(A.cx + (gl - 0.5) * A.rx * 1.4, A.cy - A.ry * 0.45, A.rx * 0.3, 6, -0.15, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // rim
    ctx.strokeStyle = 'rgba(236, 246, 247, 0.9)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.ellipse(A.cx, A.cy, A.rx + 4, A.ry + 4, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(A.cx, A.cy, A.rx - 3, A.ry - 3, 0, 0, Math.PI * 2);
    ctx.stroke();

    // wooden block edging
    noStroke();
    fill(70, 48, 30, 90);
    ellipse(A.cx, A.cy + A.ry + 34, A.rx * 2.2, 46);
  },

  drawFighter(f, A, t) {
    const sx = A.cx + f.x * A.rx;
    const sy = A.cy + f.y * A.ry;
    const maxR = f.rmax * 82;
    const H = 104 + f.rmax * 46;

    if (f.out) {
      const k = clampv(1 - f.outT / 1.0, 0, 1);
      const fall = f.outT * f.outT * 260;
      push();
      noStroke();
      fill(30, 40, 44, 80 * k);
      ellipse(sx, sy + 6, maxR * 2, maxR * 0.5);
      drawTopShape(f.top, sx, sy + fall, H, maxR, {
        alpha: k,
        tilt: f.tilt + f.outT * 2,
        shadow: false
      });
      pop();
      return;
    }

    // shadow
    noStroke();
    fill(25, 45, 50, 90);
    ellipse(sx, sy + 5, maxR * 2.2, maxR * 0.45);

    // motion ghost
    const ghost = Math.min(0.5, Math.hypot(f.vx, f.vy) * 1.5);
    if (ghost > 0.05) {
      push();
      drawTopShape(f.top, sx - f.vx * 40, sy - f.vy * 20, H, maxR, {
        alpha: ghost * 0.35,
        tilt: f.tilt,
        shadow: false,
        cap: false
      });
      pop();
    }

    const wob = Math.sin(t * 34 + f.player) * f.wobble * 0.14;
    const tilt = f.tilt + wob;
    drawTopShape(f.top, sx, sy, H, maxR, {
      tilt,
      alpha: f.spin <= 0 ? 0.9 : 1,
      shadow: false
    });

    // hit flash
    if (f.flash > 0.01) {
      noStroke();
      fill(255, 246, 214, 120 * f.flash);
      ellipse(sx, sy - H * 0.45, maxR * 2.4, H * 0.9);
    }

    // spin meter
    const barW = 92;
    const by = sy - H - 40;
    const ratio = clampv(f.spin / f.spinMax, 0, 1);
    noStroke();
    fill(20, 30, 32, 170);
    roundRectPath(drawingContext, sx - 21, by - 24, 42, 18, 9);
    drawingContext.fill();
    fill(246, 240, 225, 240);
    textAlign(CENTER, CENTER);
    textSize(11);
    text(f.player === 1 ? '1P' : '2P', sx, by - 14.5);

    noStroke();
    fill(20, 30, 32, 150);
    roundRectPath(drawingContext, sx - barW / 2, by, barW, 9, 4.5);
    drawingContext.fill();
    const col = f.player === 1 ? '#e2a05a' : '#8fd0d8';
    fill(col);
    roundRectPath(drawingContext, sx - barW / 2, by, Math.max(4, barW * ratio), 9, 4.5);
    drawingContext.fill();
  },

  drawSnow(t) {
    noStroke();
    for (const s of this.snow) {
      fill(240, 248, 250, 120 + (s.s * 20));
      circle(s.x, s.y, s.s);
    }
  },

  drawHUD(A, t) {
    // timer ring-ish label near the top
    if (this.phase === 'ready') {
      const n = Math.ceil(this.countdown);
      noStroke();
      fill(18, 30, 32, 150);
      circle(A.cx, A.cy - 34, 158);
      stroke(245, 250, 250, 80);
      strokeWeight(2);
      noFill();
      circle(A.cx, A.cy - 34, 158);
      noStroke();

      const ctx = drawingContext;
      ctx.save();
      ctx.fillStyle = 'rgba(248,252,252,0.96)';
      ctx.font = '600 96px "Apple SD Gothic Neo","Noto Sans KR",sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(n > 0 ? String(n) : 'GO', A.cx, A.cy - 44);
      ctx.fillStyle = 'rgba(44,62,65,0.9)';
      ctx.font = '14px "Apple SD Gothic Neo","Noto Sans KR",sans-serif';
      ctx.fillText('WASD  vs  방향키', A.cx, A.cy + 72);
      ctx.restore();
    }

    if (this.phase === 'battle') {
      noStroke();
      fill(245, 250, 250, 190);
      textAlign(CENTER, BOTTOM);
      textSize(12);
      text('상대를 연못 밖으로 밀어내거나, 더 오래 돌면 승리', A.cx, height - 28);
    }
  }
};

function makeFighter(top, player, x, y) {
  const st = topStats(top.profile);
  const spinMax = 92 + st.spin * 0.8;
  return {
    top,
    player,
    stats: st,
    x, y,
    vx: 0, vy: 0,
    rmax: st.rmax,
    mass: 0.55 + (st.mass / 100) * 1.5,
    spin: spinMax,
    spinMax,
    angleSpeed: 16 + st.spin * 0.22,
    tilt: 0,
    wobble: 0,
    flash: 0,
    out: false,
    outT: 0,
    toppleT: 0,
    dead: false,
    moving: false
  };
}

function arenaLayout() {
  const rx = Math.min(width * 0.42, 560);
  const ry = rx * 0.6;
  return { cx: width / 2, cy: height * 0.58, rx, ry };
}

const ICE_CRACKS = (() => {
  let seed = 991;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const cracks = [];
  for (let i = 0; i < 16; i++) {
    const a = rnd() * Math.PI * 2;
    const r0 = rnd() * 0.62;
    let x = Math.cos(a) * r0;
    let y = Math.sin(a) * r0;
    const pts = [[x, y]];
    let dir = a + (rnd() - 0.5) * 1.1;
    const steps = 3 + Math.floor(rnd() * 3);
    for (let k = 0; k < steps; k++) {
      const len = 0.05 + rnd() * 0.12;
      dir += (rnd() - 0.5) * 0.8;
      x += Math.cos(dir) * len;
      y += Math.sin(dir) * len;
      pts.push([x, y]);
    }
    cracks.push(pts);
  }
  return cracks;
})();
