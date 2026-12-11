import { clamp, lerp, rnd, mix, rgb, smooth } from './utils.js';
import { CFG } from './game.js';

const IVORY = [239, 231, 214];
const EMBER = [209, 97, 44];

const CONNECTIONS = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28],
];

export class Renderer {
  constructor(canvas, mini) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.mini = mini;
    this.mctx = mini.getContext('2d');

    this.w = 1280;
    this.h = 720;
    this.dpr = 1;
    this.mw = 220;
    this.mh = 124;

    this.t = 0;
    this.endT = 0;
    this.ending = null;
    this.feathers = [];
    this.embers = [];
    this.drips = [];
    this.assets = {};
    this.pattern = null;
    this.noise = this.makeNoise();
    this.clouds = [];
    this.initClouds();

    this.resize();
  }

  /* ---------------- setup ---------------- */

  makeNoise() {
    const c = document.createElement('canvas');
    c.width = 180;
    c.height = 180;
    const x = c.getContext('2d');
    const img = x.createImageData(180, 180);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = Math.random() * 70;
    }
    x.putImageData(img, 0, 0);
    return c;
  }

  initClouds() {
    this.clouds = [];
    for (let i = 0; i < 20; i++) {
      this.clouds.push({
        x: rnd(-0.15, 1.15),
        y: rnd(-0.5, 1.4),
        s: rnd(0.05, 0.17),
        layer: rnd(0.35, 1),
        n: Math.floor(rnd(3, 6)),
        seed: rnd(0, 10),
      });
    }
  }

  reset() {
    this.feathers.length = 0;
    this.embers.length = 0;
    this.drips.length = 0;
    this.endT = 0;
    this.ending = null;
    this.initClouds();
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(320, Math.round(rect.width || window.innerWidth));
    const h = Math.max(240, Math.round(rect.height || window.innerHeight));
    this.dpr = dpr;
    this.w = w;
    this.h = h;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.resizeMini();
  }

  resizeMini() {
    const rect = this.mini.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(120, Math.round(rect.width || 220));
    const h = Math.max(70, Math.round(rect.height || 124));
    this.mw = w;
    this.mh = h;
    const bw = Math.round(w * dpr);
    const bh = Math.round(h * dpr);
    if (this.mini.width !== bw || this.mini.height !== bh) {
      this.mini.width = bw;
      this.mini.height = bh;
      this.mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  /* ---------------- update ---------------- */

  update(dt, altitude, climbRate) {
    const d = Math.min(dt, 0.05);
    this.t += d;

    for (const c of this.clouds) {
      c.y += (climbRate * 0.0075 + 0.0025) * d * c.layer;
      c.x += d * 0.008 * c.layer * (0.7 + Math.sin(c.seed) * 0.3);
      if (c.y > 1.45) {
        c.y -= 1.9;
        c.x = rnd(-0.2, 1.2);
      }
      if (c.y < -0.6) c.y += 1.9;
      if (c.x > 1.2) c.x -= 1.4;
    }

    // particle physics
    for (let i = this.feathers.length - 1; i >= 0; i--) {
      const p = this.feathers[i];
      p.vy += 120 * d;
      p.vx += Math.sin(this.t * 2 + p.seed) * 24 * d;
      p.x += p.vx * d;
      p.y += p.vy * d;
      p.rot += p.vr * d;
      p.life -= d;
      if (p.y > this.h + 40 || p.life <= 0) this.feathers.splice(i, 1);
    }
    for (let i = this.embers.length - 1; i >= 0; i--) {
      const p = this.embers[i];
      p.vy -= 30 * d;
      p.x += p.vx * d + Math.sin(this.t * 4 + p.seed) * 20 * d;
      p.y += p.vy * d;
      p.life -= d;
      if (p.life <= 0) this.embers.splice(i, 1);
    }
  }

  /* ---------------- drawing ---------------- */

  draw(state, dt, mode = 'play') {
    const ctx = this.ctx;
    const w = this.w;
    const h = this.h;
    const f = clamp(state.altitude / CFG.ALT_MAX, 0, 1);
    const ending = state.ending || null;
    this.ending = ending;

    const danger = clamp((state.altitude - CFG.SAFE_ALT) / (CFG.ALT_MAX - CFG.SAFE_ALT), 0, 1);
    const shakeAmt = danger * 7 + (ending && ending !== 'FREEDOM' ? Math.min(9, state.endingTime * 8) : 0);
    const sx = (Math.sin(this.t * 37.1) * 0.6 + Math.sin(this.t * 23.7) * 0.4) * shakeAmt;
    const sy = (Math.sin(this.t * 41.3) * 0.6 + Math.sin(this.t * 29.1) * 0.4) * shakeAmt;

    ctx.save();
    ctx.clearRect(0, 0, w, h);
    ctx.translate(sx, sy);

    this.drawSky(ctx, w, h, f, state);
    this.drawSun(ctx, w, h, f, state);
    this.drawClouds(ctx, w, h, f);
    this.drawHorizon(ctx, w, h, f);

    this.drawIcarusScene(ctx, w, h, state, f, dt, mode);
    this.drawParticles(ctx);

    ctx.restore();

    this.drawGrain(ctx, w, h, f);
    this.drawVignette(ctx, w, h, f, state);
    this.drawLetterbox(ctx, w, h);
  }

  drawSky(ctx, w, h, f, state) {
    const freedom =
      state.ending === 'FREEDOM'
        ? clamp(state.endingTime / 4, 0, 1)
        : 0;

    // 외부 배경 이미지를 주입한 경우 (setAssets) — 코드 수정 없이 교체 가능
    if (this.assets.sky && this.assets.sky.complete) {
      const img = this.assets.sky;
      const s = Math.max(w / img.width, h / img.height);
      const dw = img.width * s;
      const dh = img.height * s;
      const oy = (h - dh) * 0.5 - f * (dh - h) * 0.15;
      ctx.drawImage(img, (w - dw) / 2, oy, dw, dh);
      ctx.fillStyle = `rgba(10,6,5,${0.25 + 0.35 * f})`;
      ctx.fillRect(0, 0, w, h);
      return;
    }

    let top = mix([11, 9, 10], [34, 8, 6], f);
    let bot = mix([30, 23, 19], [122, 38, 12], 0.35 * f + 0.65 * f * f);
    if (freedom > 0) {
      top = mix(top, [48, 44, 40], freedom * 0.85);
      bot = mix(bot, [208, 178, 132], freedom * 0.7);
    }

    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, rgb(top));
    g.addColorStop(0.5, rgb(mix(top, bot, 0.55)));
    g.addColorStop(1, rgb(bot));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // 태양 광원
    const sx = w * 0.5;
    const sy = h * 0.2;
    const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, Math.max(w, h) * 0.9);
    glow.addColorStop(0, `rgba(255,120,44,${0.10 + 0.32 * f})`);
    glow.addColorStop(0.45, `rgba(150,44,12,${0.05 + 0.2 * f})`);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    // 고도가 높을 때의 열기 — 상단 붉은 띠
    if (f > 0.55) {
      const band = ctx.createLinearGradient(0, 0, 0, h * 0.5);
      band.addColorStop(0, `rgba(120,22,8,${(f - 0.55) * 0.9})`);
      band.addColorStop(1, 'rgba(120,22,8,0)');
      ctx.fillStyle = band;
      ctx.fillRect(0, 0, w, h * 0.5);
    }
  }

  drawSun(ctx, w, h, f, state) {
    const freedom = state.ending === 'FREEDOM' ? clamp(state.endingTime / 4, 0, 1) : 0;
    const cx = w * 0.5 + freedom * w * 0.08;
    const cy = h * 0.2 - freedom * h * 0.06;
    const r = w * (0.05 + 0.36 * Math.pow(f, 1.7)) * (1 - freedom * 0.25);

    const glow = ctx.createRadialGradient(cx, cy, r * 0.15, cx, cy, r * 3.4);
    glow.addColorStop(0, `rgba(255,150,66,${0.34 + 0.4 * f})`);
    glow.addColorStop(0.28, `rgba(220,92,28,${0.16 + 0.25 * f})`);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 3.4, 0, Math.PI * 2);
    ctx.fill();

    const disc = ctx.createRadialGradient(cx - r * 0.22, cy - r * 0.26, r * 0.08, cx, cy, r);
    disc.addColorStop(0, '#ffedc4');
    disc.addColorStop(0.42, '#ffb055');
    disc.addColorStop(0.78, '#e0621f');
    disc.addColorStop(1, '#8f2718');
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    if (f > 0.5) {
      ctx.save();
      ctx.globalAlpha = (f - 0.5) * 0.7;
      ctx.strokeStyle = 'rgba(60,12,6,.7)';
      ctx.lineWidth = Math.max(1, r * 0.012);
      for (let i = 0; i < 5; i++) {
        const a = this.t * 0.06 + i * 1.3;
        ctx.beginPath();
        ctx.arc(cx, cy, r * (0.25 + i * 0.13), a, a + 1.2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawClouds(ctx, w, h, f) {
    const baseAlpha = 0.09 + 0.1 * (1 - f);
    for (const c of this.clouds) {
      const x = c.x * w;
      const y = c.y * h;
      const s = c.s * w;
      if (y < -h * 0.45 || y > h * 1.35) continue;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.sin(c.seed) * 0.16);
      ctx.fillStyle = `rgba(9,7,7,${baseAlpha * c.layer})`;
      for (let i = 0; i < c.n; i++) {
        const ox = (i - (c.n - 1) / 2) * s * 0.62;
        const oy = Math.sin(c.seed + i * 1.7) * s * 0.22;
        const rx = s * (0.72 + 0.22 * Math.sin(i + c.seed));
        ctx.beginPath();
        ctx.ellipse(ox, oy, rx, s * 0.42, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = `rgba(239,231,214,${0.03 + 0.03 * (1 - f)})`;
      ctx.lineWidth = 1;
      for (let i = 0; i < c.n; i++) {
        const ox = (i - (c.n - 1) / 2) * s * 0.62;
        const oy = Math.sin(c.seed + i * 1.7) * s * 0.22 - s * 0.36;
        ctx.beginPath();
        ctx.arc(ox, oy, s * 0.34, Math.PI * 1.05, Math.PI * 1.95);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawHorizon(ctx, w, h, f) {
    if (f > 0.35) return;
    const y = h * 0.9;
    ctx.save();
    ctx.globalAlpha = (1 - f / 0.35) * 0.85;
    ctx.fillStyle = '#070606';
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, y + 14);
    for (let x = 0; x <= w; x += w / 12) {
      ctx.lineTo(x, y + Math.sin(x * 0.01) * 10 + 8);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /* ---------------- icarus ---------------- */

  drawIcarusScene(ctx, w, h, state, f, dt, mode) {
    const S = Math.min(w * 0.36, h * 0.62);
    const k = S / 300;

    let cx = w * 0.5;
    let cy = h * 0.58;
    let rot = state.balance * 0.3 + (state.imbalanceTimer || 0) * 0.12;
    let scale = k;

    if (mode === 'title') {
      cx = w * 0.76;
      cy = h * 0.58;
      scale *= 0.55;
      rot += 0.08;
    }

    const t = this.t;
    const tq = Math.floor(t * 11) / 11; // 스톱모션 느낌

    cy += Math.sin(tq * 1.4) * 5 * k + Math.sin(tq * 2.7) * 2.4 * k;

    let wingFlap = state.flap;
    if (state.ending === 'DESIRE' || state.ending === 'IMBALANCE') {
      const et = state.endingTime;
      const fallT = et;
      cy += fallT * fallT * 170 * (state.ending === 'IMBALANCE' ? 0.65 : 1);
      rot += (state.ending === 'IMBALANCE' ? -2.4 : 1.15) * fallT;
      cx += Math.sin(et * 2.2) * 30 * (state.ending === 'IMBALANCE' ? 1 : 0.3);
      scale *= clamp(1 - et * 0.16, 0.34, 1);
      this.endT = et;
    } else if (state.ending === 'FREEDOM') {
      const et = state.endingTime;
      cx += et * 110 * k;
      cy -= et * 46 * k;
      rot += 0.18;
      scale *= clamp(1 - et * 0.045, 0.68, 1);
      wingFlap = [0.9, 0.9];
      this.endT = et;
    } else {
      this.endT = 0;
    }

    const dura = state.wings;
    const melt = [1 - dura[0] / 100, 1 - dura[1] / 100];

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.scale(scale, scale);

    // 날개가 몸 뒤에 오도록 먼저 그린다
    this.drawWing(ctx, -1, 300, wingFlap[0], dura[0], tq, state);
    this.drawWing(ctx, 1, 300, wingFlap[1], dura[1], tq, state);
    this.drawBody(ctx, tq, melt, state);

    ctx.restore();

    // 날개에서 떨어지는 깃털 / 불티
    const dmg = [
      Math.max(0, this.prevDura ? this.prevDura[0] - dura[0] : 0),
      Math.max(0, this.prevDura ? this.prevDura[1] - dura[1] : 0),
    ];
    this.prevDura = [dura[0], dura[1]];

    for (let side = 0; side < 2; side++) {
      const d0 = dmg[side];
      if (d0 > 0.01 && Math.random() < d0 * 1.1) {
        this.feathers.push({
          x: cx + (side === 0 ? -1 : 1) * rnd(0.15, 0.85) * S,
          y: cy - rnd(0.02, 0.35) * S,
          vx: rnd(-30, 30),
          vy: rnd(-10, 40),
          rot: rnd(0, Math.PI),
          vr: rnd(-2.5, 2.5),
          len: rnd(9, 20) * k,
          life: rnd(2.5, 5),
          seed: rnd(0, 10),
        });
      }
    }

    if ((state.ending === 'DESIRE' || state.ending === 'IMBALANCE') && Math.random() < 0.6) {
      this.embers.push({
        x: cx + rnd(-0.4, 0.4) * S,
        y: cy + rnd(-0.2, 0.3) * S,
        vx: rnd(-40, 40),
        vy: rnd(-120, -30),
        life: rnd(0.6, 1.6),
        size: rnd(1, 3) * k,
        seed: rnd(0, 10),
      });
    }
  }

  drawBody(ctx, tq, melt, state) {
    const ivory = '#d9cfb9';
    const dark = '#15100e';

    // 외부 캐릭터 이미지를 주입한 경우 (setAssets)
    if (this.assets.icarus && this.assets.icarus.complete) {
      const img = this.assets.icarus;
      const hgt = 230;
      const wdt = (img.width / img.height) * hgt;
      ctx.drawImage(img, -wdt / 2, -120, wdt, hgt);
      return;
    }

    // 다리 (길고 가는 인형 팔다리)
    for (const side of [-1, 1]) {
      const sway = Math.sin(tq * 1.1 + side) * 0.05;
      ctx.save();
      ctx.translate(side * 10, 12);
      ctx.rotate(side * (0.05 + sway));
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(side * 7, 46, side * 4, 92);
      ctx.lineCap = 'round';
      ctx.lineWidth = 10;
      ctx.strokeStyle = dark;
      ctx.stroke();
      ctx.lineWidth = 6.5;
      ctx.strokeStyle = '#2a2019';
      ctx.stroke();
      // 발
      ctx.beginPath();
      ctx.moveTo(side * 4, 92);
      ctx.lineTo(side * 4 + side * 12, 100);
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#221a15';
      ctx.stroke();
      ctx.restore();
    }

    // 몸통
    ctx.beginPath();
    ctx.moveTo(-11, -20);
    ctx.bezierCurveTo(-17, 4, -6, 18, 3, 18);
    ctx.bezierCurveTo(13, 18, 17, 2, 11, -20);
    ctx.closePath();
    ctx.fillStyle = dark;
    ctx.fill();
    ctx.strokeStyle = 'rgba(239,231,214,.10)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // 꿰맨 자국
    ctx.strokeStyle = 'rgba(239,231,214,.09)';
    for (let i = 0; i < 3; i++) {
      const y = -12 + i * 9;
      ctx.beginPath();
      ctx.moveTo(-8, y);
      ctx.quadraticCurveTo(0, y + 2, 8, y);
      ctx.stroke();
    }

    // 목
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.lineTo(0, -32);
    ctx.lineWidth = 7;
    ctx.strokeStyle = dark;
    ctx.stroke();

    // 머리
    ctx.save();
    ctx.translate(0, -45);
    ctx.rotate(Math.sin(tq * 0.8) * 0.06);
    ctx.beginPath();
    ctx.ellipse(0, 0, 13, 17, 0, 0, Math.PI * 2);
    ctx.fillStyle = ivory;
    ctx.fill();
    ctx.strokeStyle = '#0c0908';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    // 눈
    ctx.fillStyle = '#0b0908';
    ctx.beginPath();
    ctx.arc(-4.6, -2.5, 2.1, 0, 7);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(4.6, -2.5, 2.1, 0, 7);
    ctx.fill();
    // 꿰맨 입
    ctx.strokeStyle = '#3a2a1f';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-4, 7);
    ctx.lineTo(4, 7);
    ctx.stroke();
    // 철사 장식
    ctx.strokeStyle = 'rgba(239,231,214,.35)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.arc(0, 0, 18, -0.6, 0.6);
    ctx.stroke();
    ctx.restore();

    // 밀랍 어깨
    ctx.fillStyle = 'rgba(201,139,58,.85)';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * 10, -18, 5.5, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      const drip = 4 + melt[side === -1 ? 0 : 1] * 16;
      ctx.beginPath();
      ctx.moveTo(side * 10 - 2, -16);
      ctx.quadraticCurveTo(side * 10 - 2.5, -16 + drip, side * 10, -15 + drip);
      ctx.quadraticCurveTo(side * 10 + 2.5, -16 + drip, side * 10 + 2, -16);
      ctx.fillStyle = 'rgba(201,139,58,.55)';
      ctx.fill();
    }
  }

  drawWing(ctx, side, S, flap, dura, tq, state) {
    const melt = 1 - dura / 100;
    const droop = state.ending === 'DESIRE' ? Math.min(1, state.endingTime) * 0.8 : 0;
    const ang = -0.5 - 0.8 * flap + Math.sin(tq * 1.7 + (side > 0 ? 0 : 1.4)) * 0.045 + droop + melt * 0.25;

    ctx.save();
    ctx.translate(side * 7, -20);
    ctx.scale(side, 1);
    ctx.rotate(ang);

    const L = S * 0.98;
    const boneColor = dura > 22 ? 'rgba(232,221,198,.92)' : 'rgba(196,184,160,.9)';

    // 뼈대
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(L * 0.45, L * 0.02, L * 0.98, -L * 0.04);
    ctx.strokeStyle = boneColor;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.stroke();

    // 어깨 쪽 짧은 뼈
    for (let i = 1; i <= 2; i++) {
      const fx = L * (0.1 + 0.09 * i);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(fx * 0.6, L * 0.05, fx, L * (0.10 + i * 0.03));
      ctx.strokeStyle = 'rgba(232,221,198,.32)';
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }

    // 깃털 — 내구도에 따라 끝에서부터 사라짐
    const slots = 17;
    for (let i = slots; i >= 1; i--) {
      const frac = i / slots;
      const threshold = 0.86 * frac + ((i * 37) % 5) * 0.009;
      if (dura < threshold * 100) continue;

      const x = L * (0.12 + 0.84 * frac);
      const len = L * (0.085 + 0.085 * Math.sin(frac * Math.PI * 0.92));
      const a = 0.48 + frac * 0.5;
      const tone = i % 3;

      const feather = (xx, yy, ln, rot, fill, alpha) => {
        ctx.save();
        ctx.translate(xx, yy);
        ctx.rotate(rot);
        const wdt = ln * 0.46;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(wdt, ln * 0.34, wdt * 0.18, ln);
        ctx.quadraticCurveTo(-wdt * 0.34, ln * 0.58, 0, 0);
        ctx.fillStyle = fill;
        ctx.globalAlpha = alpha;
        ctx.fill();
        // 깃대
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(wdt * 0.12, ln * 0.4, wdt * 0.1, ln * 0.92);
        ctx.strokeStyle = 'rgba(70,55,40,.5)';
        ctx.lineWidth = 0.7;
        ctx.stroke();
        ctx.restore();
      };

      const colors = ['#e6dbc3', '#d6c9ad', '#cdbfa1'];
      feather(x, 0, len, a, colors[tone], 0.92);

      // 겹치는 덮깃
      if (i % 2 === 0) {
        feather(x + L * 0.018, -L * 0.004, len * 0.62, a + 0.22, 'rgba(120,96,70,.9)', 0.75);
      }
    }

    // 녹아내리는 밀랍
    if (melt > 0.08) {
      const n = melt > 0.55 ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const x = L * (0.12 + 0.22 * i);
        const dl = 6 + melt * 26 * (0.6 + 0.4 * Math.sin(i * 2.1));
        ctx.beginPath();
        ctx.moveTo(x - 2.4, 0);
        ctx.quadraticCurveTo(x - 2.8, dl * 0.6, x, dl);
        ctx.quadraticCurveTo(x + 2.8, dl * 0.6, x + 2.4, 0);
        ctx.fillStyle = `rgba(196,126,46,${0.45 + melt * 0.35})`;
        ctx.fill();
      }
    }

    ctx.restore();
  }

  drawParticles(ctx) {
    for (const p of this.feathers) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.globalAlpha = clamp(p.life, 0, 1) * 0.85;
      ctx.beginPath();
      ctx.moveTo(0, -p.len * 0.5);
      ctx.quadraticCurveTo(p.len * 0.42, 0, 0, p.len * 0.5);
      ctx.quadraticCurveTo(-p.len * 0.36, 0, 0, -p.len * 0.5);
      ctx.fillStyle = '#e3d8c0';
      ctx.fill();
      ctx.restore();
    }
    for (const p of this.embers) {
      ctx.save();
      ctx.globalAlpha = clamp(p.life, 0, 1) * 0.8;
      ctx.fillStyle = '#ff8a3c';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, 7);
      ctx.fill();
      ctx.restore();
    }
  }

  /* ---------------- overlays ---------------- */

  drawGrain(ctx, w, h, f) {
    if (!this.pattern) this.pattern = ctx.createPattern(this.noise, 'repeat');
    if (!this.pattern) return;
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.globalCompositeOperation = 'overlay';
    ctx.translate(-Math.floor(Math.random() * 180), -Math.floor(Math.random() * 180));
    ctx.fillStyle = this.pattern;
    ctx.fillRect(0, 0, w + 180, h + 180);
    ctx.restore();

    // 간헐적 필름 스크래치
    if (Math.random() < 0.05) {
      ctx.save();
      ctx.globalAlpha = rnd(0.05, 0.14);
      ctx.strokeStyle = '#efe7d6';
      ctx.lineWidth = 1;
      const x = rnd(0, w);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + rnd(-6, 6), h);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawVignette(ctx, w, h, f, state) {
    const g = ctx.createRadialGradient(
      w * 0.5, h * 0.46, Math.min(w, h) * 0.25,
      w * 0.5, h * 0.5, Math.max(w, h) * 0.78
    );
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.7, `rgba(0,0,0,${0.28 + 0.2 * f})`);
    g.addColorStop(1, 'rgba(0,0,0,0.92)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    if (state.ending === 'FREEDOM') {
      ctx.fillStyle = `rgba(30,26,22,${clamp(state.endingTime / 6, 0, 0.35)})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  drawLetterbox(ctx, w, h) {
    const bar = Math.round(h * 0.045);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, bar);
    ctx.fillRect(0, h - bar, w, bar);
  }

  /* ---------------- camera ---------------- */

  drawCamera(ctx, video, tracker, w, h, opts = {}) {
    ctx.save();
    ctx.fillStyle = '#050404';
    ctx.fillRect(0, 0, w, h);

    if (video && video.readyState >= 2) {
      const vw = video.videoWidth || 1280;
      const vh = video.videoHeight || 720;
      const scale = Math.max(w / vw, h / vh);
      const dw = vw * scale;
      const dh = vh * scale;
      const ox = (w - dw) / 2;
      const oy = (h - dh) / 2;

      ctx.save();
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, ox, oy, dw, dh);
      ctx.restore();

      if (opts.dim) {
        ctx.fillStyle = `rgba(6,5,5,${opts.dim})`;
        ctx.fillRect(0, 0, w, h);
      }

      if (tracker) {
        const map = (lm) => ({
          x: (1 - lm.x) * dw + ox,
          y: lm.y * dh + oy,
        });

        const line = opts.thick ? 2.4 : 1.4;
        const joint = opts.thick ? 3.2 : 2;

        for (let i = 0; i < 2; i++) {
          const lm = tracker.assigned && tracker.assigned[i];
          if (!lm) continue;
          const color = i === 0 ? '#efe7d6' : '#d1612c';
          ctx.strokeStyle = color;
          ctx.fillStyle = color;
          ctx.lineWidth = line;
          ctx.lineCap = 'round';
          ctx.globalAlpha = 0.92;

          for (const [a, b] of CONNECTIONS) {
            if (!lm[a] || !lm[b]) continue;
            const p1 = map(lm[a]);
            const p2 = map(lm[b]);
            ctx.beginPath();
            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.stroke();
          }
          for (const idx of [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
            if (!lm[idx]) continue;
            const p = map(lm[idx]);
            ctx.beginPath();
            ctx.arc(p.x, p.y, joint, 0, Math.PI * 2);
            ctx.fill();
          }

          if (opts.labels) {
            const hip = map(lm[23]);
            ctx.globalAlpha = 0.95;
            ctx.font = `600 ${opts.thick ? 12 : 9}px ui-monospace, monospace`;
            ctx.fillStyle = color;
            ctx.fillText(i === 0 ? 'P1' : 'P2', hip.x - 10, hip.y + (opts.thick ? 26 : 18));
          }
        }
        ctx.globalAlpha = 1;

        if (opts.thick) {
          // 화면 중앙 구분선
          ctx.strokeStyle = 'rgba(239,231,214,.14)';
          ctx.lineWidth = 1;
          ctx.setLineDash([6, 10]);
          ctx.beginPath();
          ctx.moveTo(w / 2, 0);
          ctx.lineTo(w / 2, h);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    } else {
      ctx.fillStyle = '#0b0908';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(239,231,214,.35)';
      ctx.font = '11px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('CAMERA OFF', w / 2, h / 2);
    }

    ctx.restore();
  }

  drawKeyboardCam(ctx, w, h, down) {
    ctx.save();
    ctx.fillStyle = '#0b0908';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(239,231,214,.18)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, w - 1, h - 1);

    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(239,231,214,.45)';
    ctx.font = '8px ui-monospace, monospace';
    ctx.fillText('KEYBOARD MODE', w / 2, 15);

    const key = (x, label, active, color) => {
      const bw = Math.min(40, w * 0.2);
      const bh = bw * 0.85;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x - bw / 2, h * 0.34, bw, bh, 4);
      else ctx.rect(x - bw / 2, h * 0.34, bw, bh);
      ctx.fillStyle = active ? color : 'rgba(239,231,214,.06)';
      ctx.fill();
      ctx.strokeStyle = active ? color : 'rgba(239,231,214,.25)';
      ctx.stroke();
      ctx.fillStyle = active ? '#0b0908' : 'rgba(239,231,214,.8)';
      ctx.font = `600 ${Math.round(bh * 0.44)}px Georgia, serif`;
      ctx.fillText(label, x, h * 0.34 + bh * 0.68);
    };

    key(w * 0.28, 'A', down && down['a'], '#efe7d6');
    key(w * 0.72, 'L', down && down['l'], '#d1612c');

    ctx.fillStyle = 'rgba(239,231,214,.4)';
    ctx.font = '7px ui-monospace, monospace';
    ctx.fillText('S / K  DIVE', w / 2, h * 0.86);
    ctx.restore();
  }

  setAssets(assets) {
    this.assets = assets || {};
  }
}
