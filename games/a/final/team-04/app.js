"use strict";

/* ============================================================
   마법 딱지문 — 말이 씨가 되는 1:1 딱지치기
   바닐라 JS / HTML / Canvas. 외부 프레임워크·빌드 의존성 없음.
   ============================================================ */

/* ------------------------- 게임 데이터 ------------------------- */
const TECHS = [
  { id: "scissors", name: "자르기", glyph: "✂", color: "#59d8ff", beats: "wrap" },
  { id: "wrap", name: "감싸기", glyph: "🌀", color: "#7dffb0", beats: "smash" },
  { id: "smash", name: "부수기", glyph: "💥", color: "#ffb059", beats: "scissors" },
];
const TECH = Object.fromEntries(TECHS.map((t) => [t.id, t]));

const PLAYERS = {
  p1: { id: "p1", name: "플레이어 1", color: "#5b8dff", light: "#93b6ff", dark: "#22408f", avatar: null },
  p2: { id: "p2", name: "플레이어 2", color: "#ff5b7a", light: "#ff9db1", dark: "#8f2238", avatar: null },
};

const state = {
  phase: "title",
  round: 1,
  scores: { p1: 0, p2: 0 },
  targetScore: 3,
  attacker: "p1",
  defender: "p2",
  defenderTech: null,
  attackerTech: null,
  enrollId: "p1",
  enrollStart: 0,
  enrollProgress: 0,
  enrollDone: false,
  cameraFallback: false,
};

/* ------------------------- DOM ------------------------- */
const $ = (sel) => document.querySelector(sel);
const panel = $("#panel");
const panelBody = $("#panel-body");
const roundBadge = $("#round-badge");
const camStatus = $("#cam-status");

const other = (id) => (id === "p1" ? "p2" : "p1");
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ============================================================
   음성 인식 (Web Speech API)
   ============================================================ */
const Voice = {
  supported: "SpeechRecognition" in window || "webkitSpeechRecognition" in window,
  rec: null,
  want: false,
  busy: false,
  opts: null,

  start(opts) {
    this.stop();
    if (!this.supported) return false;
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const rec = new SR();
    rec.lang = "ko-KR";
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    this.opts = opts || {};
    this.busy = false;

    rec.onresult = (e) => {
      let interim = "";
      let final = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        const text = r[0].transcript;
        if (r.isFinal) final += text;
        else interim += text;
      }
      if (interim) this.opts.onInterim?.(interim.trim());
      if (final) {
        this.opts.onInterim?.(final.trim());
        if (this.busy) return;
        const id = techFromText(final);
        if (id) {
          this.busy = true;
          this.opts.onResult?.(id, final.trim());
        } else {
          this.opts.onStatus?.(`"${final.trim()}" — 기술명을 정확히 다시 외쳐 주세요`);
        }
      }
    };

    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        this.opts.onStatus?.("마이크 권한이 필요합니다");
      } else if (e.error === "no-speech") {
        this.opts.onStatus?.("듣는 중… 다시 외쳐 주세요");
      } else if (e.error === "network") {
        this.opts.onStatus?.("음성 인식 네트워크 오류");
      } else if (e.error === "aborted") {
        /* 무시 */
      }
    };

    rec.onend = () => {
      if (!this.want) return;
      setTimeout(() => {
        if (!this.want || this.rec !== rec) return;
        try { rec.start(); } catch (_) { /* 이미 시작됨 */ }
      }, 220);
    };

    this.rec = rec;
    this.want = true;
    try { rec.start(); } catch (_) { /* 무시 */ }
    this.opts.onStatus?.("듣는 중…");
    return true;
  },

  stop() {
    this.want = false;
    const rec = this.rec;
    this.rec = null;
    if (rec) {
      try { rec.onend = null; rec.abort(); } catch (_) { /* 무시 */ }
    }
  },
};

function techFromText(text) {
  const compact = String(text || "").replace(/[^가-힣]/g, "");
  for (const t of TECHS) {
    if (compact === t.name) return t.id;
  }
  return null;
}

/* ============================================================
   카메라 / 동작 인식
   - 프레임 차이로 움직임의 무게중심을 구한다.
   - 무게중심이 위 → 아래로 크게 이동하면 "휘두르기".
   ============================================================ */
const Cam = {
  video: null,
  stream: null,
  ready: false,
  w: 96,
  h: 72,
  ctx: null,
  prev: null,
  motion: 0,
  display: 0,
  lastCentroid: null,
  points: [],
  lastSwing: 0,
  armAfter: 0,
  lastTick: 0,
  lastAnalyze: 0,
  dt: 16,
  overlay: null,
  octx: null,
  imageData: null,
  trail: [],
  panelEl: null,
  badgeEl: null,
  hintEl: null,
  lastBadge: "",
  lastHint: "",
  hitUntil: 0,

  init() {
    this.video = $("#cam");
    const c = document.createElement("canvas");
    c.width = this.w;
    c.height = this.h;
    this.ctx = c.getContext("2d", { willReadFrequently: true });

    this.overlay = $("#cam-overlay");
    this.octx = this.overlay.getContext("2d");
    this.imageData = this.octx.createImageData(this.w, this.h);
    this.panelEl = $("#camera-panel");
    this.badgeEl = $("#cam-badge");
    this.hintEl = $("#cam-hint");

    this.lastTick = performance.now();
    this._tick = (t) => this.tick(t);
    requestAnimationFrame(this._tick);
  },

  async start() {
    if (this.ready) return true;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error("getUserMedia를 사용할 수 없습니다.");
    }
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    });
    this.video.srcObject = this.stream;
    try { await this.video.play(); } catch (_) { /* 자동재생 무시 */ }
    this.ready = true;
    this.prev = null;
    if (camStatus) camStatus.textContent = "카메라 연결됨";
    $("#camera-panel")?.classList.remove("cam-off");
    return true;
  },

  resetMotion() {
    this.points = [];
    this.trail = [];
    this.motion = 0;
    this.display = 0;
    this.prev = null;
    this.lastCentroid = null;
    if (this.octx) this.octx.clearRect(0, 0, this.w, this.h);
  },

  armSwing(after) {
    this.armAfter = after || 0;
    this.points = [];
    this.lastSwing = 0;
  },

  captureAvatar() {
    const v = this.video;
    if (!v || !v.videoWidth) return null;
    const s = Math.min(v.videoWidth, v.videoHeight);
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const g = c.getContext("2d");
    g.translate(128, 0);
    g.scale(-1, 1);
    g.drawImage(v, (v.videoWidth - s) / 2, (v.videoHeight - s) / 2, s, s, 0, 0, 128, 128);
    return c.toDataURL("image/jpeg", 0.72);
  },

  tick(now) {
    requestAnimationFrame(this._tick);
    const dt = Math.min(90, now - this.lastTick);
    this.lastTick = now;
    if (!this.ready) return;
    if (now - this.lastAnalyze < 55) return;
    this.lastAnalyze = now;
    this.dt = dt;
    this.analyze(now);
  },

  analyze(now) {
    const v = this.video;
    if (!v || !v.videoWidth) return;

    this.ctx.drawImage(v, 0, 0, this.w, this.h);
    const img = this.ctx.getImageData(0, 0, this.w, this.h).data;
    const gray = new Uint8Array(this.w * this.h);
    for (let i = 0, j = 0; i < img.length; i += 4, j++) {
      gray[j] = (img[i] + img[i + 1] + img[i + 2]) / 3 | 0;
    }

    this.octx.clearRect(0, 0, this.w, this.h);
    let motion = 0;

    if (this.prev) {
      const out = this.imageData.data;
      out.fill(0);
      let count = 0;
      let sx = 0;
      let sy = 0;
      let strength = 0;
      for (let y = 0; y < this.h; y++) {
        for (let x = 0; x < this.w; x++) {
          const idx = y * this.w + x;
          const d = Math.abs(gray[idx] - this.prev[idx]);
          if (d > 20) {
            count++;
            sx += x;
            sy += y;
            strength += d;
            const o = idx * 4;
            out[o] = 120;
            out[o + 1] = 224;
            out[o + 2] = 255;
            out[o + 3] = Math.min(210, 55 + d * 1.6);
          }
        }
      }
      this.octx.putImageData(this.imageData, 0, 0);

      motion = count / (this.w * this.h);
      this.motion = motion;
      this.display += (motion - this.display) * 0.35;
      if (count > 0) {
        const cx = sx / count / this.w;
        const cy = sy / count / this.h;
        this.lastCentroid = { x: cx, y: cy, strength };
        if (motion > 0.004) this.trail.push({ x: cx, y: cy, t: now });
      }
      while (this.trail.length && now - this.trail[0].t > 1200) this.trail.shift();
      this.drawMotionTrail(now, motion);

      const pct = clamp(Math.round(this.display * 1900), 0, 100);
      const bar = $("#motion-bar");
      const val = $("#motion-value");
      if (bar) bar.style.width = pct + "%";
      if (val) val.textContent = pct + "%";

      if (state.phase === "enroll" && this.ready) {
        this.updateEnroll(now, motion);
      }

      if (state.phase === "attacker-swing" && now > this.armAfter) {
        if (motion > 0.006 && this.lastCentroid) {
          this.points.push({ t: now, y: this.lastCentroid.y, a: motion });
        }
        while (this.points.length && now - this.points[0].t > 1400) this.points.shift();
        this.checkSwing(now);
      }
    }

    this.updateStatus(now, motion);
    this.prev = gray;
  },

  drawMotionTrail(now, motion) {
    const ctx = this.octx;
    if (!ctx) return;
    const swing = state.phase === "attacker-swing" && now > this.armAfter;

    for (const p of this.trail) {
      const age = now - p.t;
      ctx.globalAlpha = clamp(1 - age / 1200, 0, 1) * 0.85;
      ctx.fillStyle = swing ? "#ffd479" : "#6effc0";
      ctx.beginPath();
      ctx.arc(p.x * this.w, p.y * this.h, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    if (this.lastCentroid && motion > 0.003) {
      const cx = this.lastCentroid.x * this.w;
      const cy = this.lastCentroid.y * this.h;
      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = swing ? "#ffd479" : "#eaffff";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 5, cy);
      ctx.lineTo(cx + 5, cy);
      ctx.moveTo(cx, cy - 5);
      ctx.lineTo(cx, cy + 5);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  },

  updateStatus(now, motion) {
    if (!this.ready) return;

    let badge = "인식 중";
    if (now < this.hitUntil) badge = "휘두르기 인식!";
    else if (motion > 0.012) badge = "동작 감지!";
    else if (state.phase === "attacker-swing" && now > this.armAfter) badge = "휘두르기 대기";
    else if (state.phase === "enroll") badge = "손 흔들기 대기";

    if (badge !== this.lastBadge) {
      this.lastBadge = badge;
      if (this.badgeEl) this.badgeEl.textContent = badge;
    }

    if (this.panelEl) {
      this.panelEl.classList.toggle("active", motion > 0.008);
      this.panelEl.classList.toggle("hit", now < this.hitUntil);
    }

    let hint = "동작이 감지되면 초록빛으로 표시됩니다";
    if (state.phase === "enroll") hint = "손을 크게 흔들어 주세요";
    else if (state.phase === "attacker-swing") hint = "팔을 위에서 아래로!";
    if (hint !== this.lastHint) {
      this.lastHint = hint;
      if (this.hintEl) this.hintEl.textContent = hint;
    }
  },

  updateEnroll(now, motion) {
    if (state.enrollDone) return;
    if (now - state.enrollStart < 850) return;
    if (motion > 0.005) state.enrollProgress = Math.min(800, state.enrollProgress + this.dt);
    else state.enrollProgress = Math.max(0, state.enrollProgress - this.dt * 0.9);

    const pct = Math.round(clamp(state.enrollProgress / 600, 0, 1) * 100);
    const fill = document.getElementById("enroll-fill");
    const st = document.getElementById("enroll-state");
    if (fill) fill.style.width = pct + "%";
    if (st) {
      st.textContent = motion > 0.005
        ? "동작 감지! 조금 더 크게 흔들어 주세요…"
        : "동작을 기다리는 중…";
    }
    if (state.enrollProgress >= 600) completeEnroll();
  },

  checkSwing(now) {
    if (this.points.length < 4) return;
    if (now - this.lastSwing < 1400) return;

    let minY = 1;
    let maxY = 0;
    let idxMin = 0;
    let idxMax = 0;
    let peak = 0;
    this.points.forEach((p, i) => {
      if (p.y < minY) { minY = p.y; idxMin = i; }
      if (p.y > maxY) { maxY = p.y; idxMax = i; }
      if (p.a > peak) peak = p.a;
    });

    const first = this.points[0];
    const last = this.points[this.points.length - 1];
    const span = last.t - first.t;

    if (
      idxMax > idxMin &&
      maxY - minY > 0.2 &&
      last.y - first.y > 0.08 &&
      peak > 0.008 &&
      span < 1400
    ) {
      this.lastSwing = now;
      this.hitUntil = now + 900;
      this.points = [];
      const st = document.getElementById("swing-state");
      if (st) st.textContent = "휘두르기 인식!";
      onSwingDetected();
    }
  },
};

/* ============================================================
   1인칭 무대 렌더링
   ============================================================ */
const scene = {
  canvas: null,
  ctx: null,
  W: 0,
  H: 0,
  dpr: 1,
  last: 0,
  time: 0,
  targetTech: null,
  handTech: null,
  flight: null,
  impact: null,
  tumble: null,
  rebound: null,
  particles: [],
  motes: [],

  init() {
    this.canvas = $("#scene");
    this.ctx = this.canvas.getContext("2d");
    window.addEventListener("resize", () => this.resize());
    this.resize();
    for (let i = 0; i < 34; i++) this.motes.push(this.makeMote(true));
    this.last = performance.now();
    this._loop = (t) => this.loop(t);
    requestAnimationFrame(this._loop);
  },

  resize() {
    this.W = window.innerWidth;
    this.H = window.innerHeight;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(this.W * this.dpr);
    this.canvas.height = Math.round(this.H * this.dpr);
    this.canvas.style.width = this.W + "px";
    this.canvas.style.height = this.H + "px";
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  },

  makeMote(anywhere) {
    return {
      x: Math.random() * this.W,
      y: anywhere ? Math.random() * this.H : this.H + 10,
      r: 0.6 + Math.random() * 1.8,
      speed: 6 + Math.random() * 14,
      alpha: 0.18 + Math.random() * 0.4,
      seed: Math.random() * 1000,
      hue: Math.random() < 0.5 ? "#8fb4ff" : "#ffd479",
    };
  },

  targetRect() {
    const base = Math.min(this.W, this.H);
    return { x: this.W * 0.52, y: this.H * 0.44, size: base * 0.18, rot: -0.08 };
  },

  handRect() {
    const base = Math.min(this.W, this.H);
    return { x: this.W * 0.12, y: this.H * 0.55, size: base * 0.24, rot: 0.18 };
  },

  resetRound() {
    this.targetTech = null;
    this.handTech = null;
    this.flight = null;
    this.impact = null;
    this.tumble = null;
    this.rebound = null;
  },

  startFlight() {
    this.flight = {
      start: performance.now(),
      dur: 640,
      from: this.handRect(),
      to: this.targetRect(),
    };
  },

  impactStart(win, techId) {
    this.flight = null;
    this.impact = { start: performance.now(), tech: techId, win };
    if (win) this.tumble = { start: performance.now() };
    else this.rebound = { start: performance.now() };
    this.spawnBurst(techId, win);
  },

  spawnBurst(techId, win) {
    const t = TECH[techId];
    const target = this.targetRect();
    for (let i = 0; i < 28; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 80 + Math.random() * 280;
      this.particles.push({
        x: target.x + (Math.random() - 0.5) * target.size,
        y: target.y + (Math.random() - 0.5) * target.size,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 140,
        life: 600 + Math.random() * 500,
        max: 1100,
        size: 2 + Math.random() * 4,
        color: win ? t.color : "#a9bfff",
      });
    }
  },

  loop(now) {
    const dt = Math.min(50, now - this.last);
    this.last = now;
    this.time = now;
    this.update(dt);
    this.draw(now);
    requestAnimationFrame(this._loop);
  },

  update(dt) {
    for (const m of this.motes) {
      m.y -= (m.speed * dt) / 1000;
      m.x += Math.sin((this.time + m.seed) / 1800) * 0.1;
      if (m.y < -10) {
        m.y = this.H + 10;
        m.x = Math.random() * this.W;
      }
    }
    for (const p of this.particles) {
      p.x += (p.vx * dt) / 1000;
      p.y += (p.vy * dt) / 1000;
      p.vy += (260 * dt) / 1000;
      p.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
  },

  draw(now) {
    const { ctx, W, H } = this;
    ctx.clearRect(0, 0, W, H);
    this.drawBackground();
    this.drawGate();
    this.drawFloor();

    const target = this.targetRect();
    this.drawMagicCircle(now, target);

    if (this.tumble) {
      this.drawTumble(now);
    } else {
      this.drawTargetAura(now, target);
      this.drawTarget(now, target);
    }

    if (this.flight) this.drawFlight(now);
    else if (this.rebound) this.drawRebound(now);

    this.drawImpact(now);
    this.drawHand(now);
    this.drawParticles();

    this.drawVignette();
  },

  drawBackground() {
    const { ctx, W, H } = this;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#040713");
    g.addColorStop(0.5, "#080d22");
    g.addColorStop(1, "#101833");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    const cx = W * 0.52;
    const cy = H * 0.42;
    const r = Math.max(W, H) * 0.52;
    const rg = ctx.createRadialGradient(cx, cy, H * 0.04, cx, cy, r);
    rg.addColorStop(0, "rgba(76, 116, 255, 0.22)");
    rg.addColorStop(0.5, "rgba(58, 80, 190, 0.06)");
    rg.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, W, H);
  },

  drawGate() {
    const { ctx, W, H } = this;
    const horizon = H * 0.36;
    const gw = Math.min(W * 0.44, H * 0.78);
    const top = horizon - H * 0.17;
    const bottom = horizon + H * 0.06;
    const x = W / 2;

    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = "#9db4ff";

    const pillar = gw * 0.055;
    ctx.fillRect(x - gw / 2, top, pillar, bottom - top);
    ctx.fillRect(x + gw / 2 - pillar, top, pillar, bottom - top);
    ctx.fillRect(x - gw * 0.62, top, gw * 1.24, gw * 0.045);
    ctx.fillRect(x - gw * 0.52, top + gw * 0.11, gw * 1.04, gw * 0.028);

    ctx.globalAlpha = 0.3;
    ctx.fillStyle = "#8fb4ff";
    ctx.fillRect(x - gw * 0.5, top + gw * 0.075, gw, 1.5);

    ctx.restore();
  },

  drawFloor() {
    const { ctx, W, H } = this;
    const horizon = H * 0.38;
    ctx.save();
    ctx.strokeStyle = "rgba(120, 160, 255, 0.1)";
    ctx.lineWidth = 1;

    for (let i = -6; i <= 6; i++) {
      const bx = W / 2 + i * (W * 0.09);
      ctx.beginPath();
      ctx.moveTo(W / 2, horizon);
      ctx.lineTo(bx, H);
      ctx.stroke();
    }

    for (let i = 0; i < 10; i++) {
      const t = i / 10;
      const y = horizon + (H - horizon) * t * t;
      ctx.globalAlpha = 0.1 * (1 - t * 0.5);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    ctx.restore();
  },

  drawMagicCircle(now, target) {
    const { ctx } = this;
    ctx.save();
    ctx.translate(target.x, target.y + target.size * 0.2);
    ctx.scale(1, 0.42);
    const r = target.size * 1.75;

    ctx.strokeStyle = "rgba(120, 170, 255, 0.2)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.setLineDash([6, 11]);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.82, now * 0.0002, now * 0.0002 + Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  },

  drawTargetAura(now, target) {
    if (!this.targetTech) return;
    // 적용된 기술의 정체는 공격자에게 공개하지 않는다.
    const color = "#b8a6ff";
    const { ctx } = this;
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.0045);

    ctx.save();
    ctx.translate(target.x, target.y);

    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.32 + 0.3 * pulse;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(0, target.size * 0.14, target.size * (1.05 + 0.06 * pulse), target.size * 0.62, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.globalAlpha = 0.9;
    ctx.font = `${Math.round(target.size * 0.34)}px "Apple SD Gothic Neo", serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = color;
    ctx.shadowBlur = 24;
    ctx.fillStyle = color;
    ctx.fillText("?", 0, -target.size * 0.88 - pulse * 4);

    ctx.restore();
  },

  drawTarget(now, target) {
    const p = PLAYERS[state.defender] || PLAYERS.p2;
    const glow = this.targetTech ? "#b8a6ff" : null;
    const { ctx } = this;

    ctx.save();
    ctx.translate(target.x, target.y + target.size * 0.55);
    ctx.scale(1, 0.34);
    ctx.fillStyle = "rgba(0, 0, 0, 0.5)";
    ctx.beginPath();
    ctx.arc(0, 0, target.size * 0.66, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    this.drawDdakji(target.x, target.y, target.size, target.rot, p, glow, 1);

    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = "#cfe0ff";
    ctx.font = '11px "Apple SD Gothic Neo", system-ui, sans-serif';
    ctx.textAlign = "center";
    ctx.fillText("상대 딱지", target.x, target.y - target.size * 0.78);
    ctx.restore();
  },

  drawHand(now) {
    if (!["round-intro", "defender-cast", "defender-applied", "attacker-cast", "attacker-swing", "title", "enroll"].includes(state.phase)) {
      return;
    }
    const p = PLAYERS[state.attacker] || PLAYERS.p1;
    const hand = this.handRect();
    const tech = this.handTech ? TECH[this.handTech] : null;
    const bob = Math.sin(now * 0.0028) * 4;
    const { ctx } = this;

    this.drawDdakji(hand.x, hand.y + bob, hand.size, hand.rot, p, tech ? tech.color : null, 1);

    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = "#cfe0ff";
    ctx.font = '11px "Apple SD Gothic Neo", system-ui, sans-serif';
    ctx.textAlign = "center";
    ctx.fillText(tech ? `${tech.name} · 내 딱지` : "내 딱지", hand.x, hand.y - hand.size * 0.56 + bob);
    ctx.restore();
  },

  drawDdakji(x, y, size, rot, player, glow, alpha) {
    const { ctx } = this;
    const h = size / 2;

    ctx.save();
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.translate(x, y);
    ctx.rotate(rot);

    if (glow) {
      ctx.shadowColor = glow;
      ctx.shadowBlur = 26;
    }

    const grad = ctx.createLinearGradient(-h, -h, h, h);
    grad.addColorStop(0, player.light);
    grad.addColorStop(1, player.dark);
    ctx.fillStyle = grad;
    ctx.fillRect(-h, -h, size, size);

    ctx.shadowBlur = 0;

    ctx.fillStyle = "rgba(255, 255, 255, 0.15)";
    ctx.beginPath();
    ctx.moveTo(-h, -h);
    ctx.lineTo(h, -h);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-h, h);
    ctx.lineTo(h, h);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "rgba(0, 0, 0, 0.18)";
    ctx.beginPath();
    ctx.moveTo(-h, -h);
    ctx.lineTo(-h, h);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(h, -h);
    ctx.lineTo(h, h);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "rgba(255, 255, 255, 0.5)";
    ctx.lineWidth = Math.max(1, size * 0.012);
    ctx.beginPath();
    ctx.moveTo(0, -h * 0.55);
    ctx.lineTo(h * 0.55, 0);
    ctx.lineTo(0, h * 0.55);
    ctx.lineTo(-h * 0.55, 0);
    ctx.closePath();
    ctx.stroke();

    ctx.strokeStyle = "rgba(255, 255, 255, 0.32)";
    ctx.lineWidth = Math.max(1, size * 0.009);
    ctx.strokeRect(-h, -h, size, size);

    ctx.restore();
  },

  drawFlight(now) {
    const f = this.flight;
    if (!f) return;
    const t = clamp((now - f.start) / f.dur, 0, 1);
    const e = t * t;
    const { ctx } = this;
    const p = PLAYERS[state.attacker] || PLAYERS.p1;
    const tech = TECH[state.attackerTech || "smash"];

    const x = lerp(f.from.x, f.to.x, e);
    const y = lerp(f.from.y, f.to.y, e) - Math.sin(t * Math.PI) * this.H * 0.09;
    const size = lerp(f.from.size, f.to.size, e);
    const rot = lerp(f.from.rot, f.to.rot + Math.PI * 2.1, e);

    for (let i = 1; i <= 2; i++) {
      const tt = clamp(t - i * 0.07, 0, 1);
      const ee = tt * tt;
      this.drawDdakji(
        lerp(f.from.x, f.to.x, ee),
        lerp(f.from.y, f.to.y, ee) - Math.sin(tt * Math.PI) * this.H * 0.09,
        lerp(f.from.size, f.to.size, ee) * (1 - i * 0.03),
        lerp(f.from.rot, f.to.rot, ee),
        p,
        tech.color,
        0.12
      );
    }

    this.drawDdakji(x, y, size, rot, p, tech.color, 1);

    ctx.save();
    ctx.globalAlpha = 0.7;
    ctx.strokeStyle = tech.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(f.to.x, f.to.y, f.to.size * 0.9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  },

  drawTumble(now) {
    const tb = this.tumble;
    if (!tb) return;
    const t = clamp((now - tb.start) / 1150, 0, 1);
    if (t >= 1) return;
    const base = this.targetRect();
    const p = PLAYERS[state.defender] || PLAYERS.p2;
    const x = base.x + this.W * 0.11 * t;
    const y = base.y - this.H * 0.34 * t + Math.sin(t * Math.PI) * this.H * 0.05;
    const size = base.size * (1 - 0.28 * t);
    const rot = base.rot + t * Math.PI * 2.3;
    const alpha = 1 - Math.max(0, (t - 0.55) / 0.45);
    this.drawDdakji(x, y, size, rot, p, null, alpha);
  },

  drawRebound(now) {
    const rb = this.rebound;
    if (!rb) return;
    const t = clamp((now - rb.start) / 1000, 0, 1);
    if (t >= 1) return;
    const base = this.targetRect();
    const p = PLAYERS[state.attacker] || PLAYERS.p1;
    const x = base.x - this.W * 0.2 * t;
    const y = base.y - this.H * 0.3 * t + Math.sin(t * Math.PI) * this.H * 0.04;
    const size = base.size * (1 - 0.35 * t);
    const rot = base.rot + t * Math.PI * 3;
    this.drawDdakji(x, y, size, rot, p, null, 1 - t * 0.55);
  },

  drawImpact(now) {
    const im = this.impact;
    if (!im) return;
    const t = (now - im.start) / 950;
    if (t >= 1) { this.impact = null; return; }

    const target = this.targetRect();
    const color = TECH[im.tech]?.color || "#fff";
    const { ctx } = this;

    ctx.save();
    ctx.translate(target.x, target.y);
    ctx.globalAlpha = 1 - t;

    ctx.strokeStyle = color;
    ctx.lineWidth = 3 * (1 - t) + 1;
    ctx.beginPath();
    ctx.arc(0, 0, target.size * (0.7 + t * 2.3), 0, Math.PI * 2);
    ctx.stroke();

    if (im.tech === "scissors") {
      ctx.strokeStyle = "#eaffff";
      ctx.lineWidth = 4 * (1 - t) + 1;
      for (let i = 0; i < 3; i++) {
        const off = (i - 1) * target.size * 0.34;
        ctx.beginPath();
        ctx.moveTo(-target.size * 1.4, -target.size * 1.1 + off);
        ctx.lineTo(target.size * 1.4, target.size * 1.1 + off);
        ctx.stroke();
      }
    } else if (im.tech === "wrap") {
      ctx.strokeStyle = color;
      ctx.lineWidth = 4 * (1 - t) + 1;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(0, 0, target.size * (0.55 + i * 0.34 + t * 0.7), i * 1.5 + t * 5, i * 1.5 + t * 5 + 4.1);
        ctx.stroke();
      }
    } else {
      ctx.strokeStyle = color;
      ctx.lineWidth = 4 * (1 - t) + 1;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * target.size * 0.35, Math.sin(a) * target.size * 0.35);
        ctx.lineTo(Math.cos(a) * target.size * (1 + t * 1.6), Math.sin(a) * target.size * (1 + t * 1.6));
        ctx.stroke();
      }
      ctx.strokeStyle = "rgba(255, 255, 255, 0.7)";
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.4;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        const r1 = target.size * (0.2 + t * 0.5);
        const r2 = target.size * (0.6 + t * 0.9);
        ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1 * 0.5);
        ctx.lineTo(Math.cos(a + 0.16) * r2, Math.sin(a + 0.16) * r2 * 0.5);
        ctx.stroke();
      }
    }

    ctx.restore();
  },

  drawParticles() {
    const { ctx } = this;
    ctx.save();
    for (const p of this.particles) {
      ctx.globalAlpha = clamp(p.life / p.max, 0, 1) * 0.9;
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    for (const m of this.motes) {
      ctx.globalAlpha = m.alpha * (0.6 + 0.4 * Math.sin((this.time + m.seed) / 700));
      ctx.fillStyle = m.hue;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  },

  drawVignette() {
    const { ctx, W, H } = this;
    const g = ctx.createRadialGradient(W / 2, H * 0.48, Math.min(W, H) * 0.25, W / 2, H * 0.48, Math.max(W, H) * 0.72);
    g.addColorStop(0, "rgba(0, 0, 0, 0)");
    g.addColorStop(1, "rgba(0, 0, 0, 0.62)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  },
};

/* ============================================================
   UI 상태 전환
   ============================================================ */
function setPanel(html, center) {
  panel.classList.remove("hidden");
  panel.classList.toggle("center", !!center);
  panelBody.innerHTML = html;
}

function setCamVisible(visible) {
  const el = $("#camera-panel");
  if (el) el.classList.toggle("cam-hidden", !visible);
}

function techCardsHTML() {
  return TECHS.map((t) => `
    <div class="tech-card" style="--c:${t.color}">
      <div class="tech-glyph">${t.glyph}</div>
      <div class="tech-name">${t.name}</div>
      <div class="tech-desc">${TECH[t.beats].name}를 이김</div>
    </div>
  `).join("");
}

function spellRowHTML() {
  return `<div class="spell-row">${TECHS.map((t) => `
    <button class="spell-btn" data-action="spell" data-tech="${t.id}" style="--c:${t.color}">
      <span class="sg">${t.glyph}</span>
      <span class="sn">${t.name}</span>
    </button>
  `).join("")}</div>`;
}

function showTitle() {
  state.phase = "title";
  Voice.stop();
  setCamVisible(false);
  document.body.classList.add("title-mode");
  setPanel(`
    <p class="kicker">1인칭 · 1 vs 1 · 턴제</p>
    <h2 class="game-title">마법 딱지문</h2>
    <p class="lead">기술명을 외치고, 팔을 내리쳐 상대의 딱지를 뒤집어라.<br>말이 씨가 되는 순간을 경험하세요.</p>

    <div class="tech-cards">${techCardsHTML()}</div>
    <div class="matchup">자르기 <span>▶</span> 감싸기 <span>▶</span> 부수기 <span>▶</span> 자르기</div>

    <ol class="steps">
      <li>
        <span class="step-no">1</span>
        <div>
          <b>플레이어 인식</b>
          <p>게임 시작 후 플레이어 1과 2가 차례로 카메라 앞에서 <em>손을 크게 흔듭니다.</em>
          동작이 감지되면 선수로 등록되고, <em>선공은 무작위</em>로 정해집니다.</p>
        </div>
      </li>
      <li>
        <span class="step-no">2</span>
        <div>
          <b>방어자 기술 외치기</b>
          <p>방어자는 자르기·감싸기·부수기 중 하나를 <em>공격자에게 마법이 들키지 않도록 조심스레</em> 외칩니다.
          음성 인식이 성공해야 방어 마법이 적용되며, 적용된 기술은 <em>공격자에게 비공개</em>입니다.</p>
        </div>
      </li>
      <li>
        <span class="step-no">3</span>
        <div>
          <b>공격자 기술 외치기</b>
          <p>공격자는 공개되지 않은 방어 기술을 <em>예측</em>해 기술명을 외칩니다.
          음성 인식이 정확히 일치해야 공격 단계로 넘어갑니다.</p>
        </div>
      </li>
      <li>
        <span class="step-no">4</span>
        <div>
          <b>팔 휘두르기</b>
          <p>카메라가 <em>팔을 위에서 아래로</em> 휘두르는 동작을 인식하면 딱지가 상대 딱지를 향해 날아갑니다.
          우측 카메라 화면의 초록빛 동작 표시와 하단 인식 미터로 감지 상태를 확인할 수 있습니다.</p>
        </div>
      </li>
      <li>
        <span class="step-no">5</span>
        <div>
          <b>상성 판정과 승리</b>
          <p>상성이 우세한 기술의 딱지가 이깁니다. 매 라운드 1점을 얻고 <em>먼저 3점</em>을 얻으면 승리!
          라운드마다 공격자와 방어자 역할이 바뀝니다.</p>
        </div>
      </li>
    </ol>

    <button class="primary big" data-action="start">게임 시작</button>
    <p class="fineprint">${Voice.supported
      ? "카메라와 마이크 권한이 필요합니다. Chrome 사용을 권장합니다."
      : "이 브라우저는 음성 인식을 지원하지 않습니다. 기술 버튼으로 진행할 수 있습니다."}</p>
  `, true);
}

async function startGame() {
  const btn = panelBody.querySelector('[data-action="start"]');
  if (btn) {
    btn.disabled = true;
    btn.textContent = "카메라 준비 중…";
  }

  state.scores = { p1: 0, p2: 0 };
  state.round = 1;
  state.defenderTech = null;
  state.attackerTech = null;
  PLAYERS.p1.avatar = null;
  PLAYERS.p2.avatar = null;
  resetAvatars();
  updateScoreboard();
  scene.resetRound();
  Voice.stop();

  await startCamera();
  beginEnroll("p1");
}

async function startCamera() {
  if (Cam.ready) {
    state.cameraFallback = false;
    return;
  }
  try {
    await Cam.start();
    state.cameraFallback = false;
  } catch (err) {
    console.warn("카메라 시작 실패:", err);
    state.cameraFallback = true;
    if (camStatus) camStatus.textContent = "카메라 없음";
    $("#camera-panel")?.classList.add("cam-off");
    const badge = document.getElementById("cam-badge");
    const hint = document.getElementById("cam-hint");
    if (badge) badge.textContent = "카메라 없음";
    if (hint) hint.textContent = "카메라를 연결하면 동작이 표시됩니다";
  }
}

function beginEnroll(id) {
  state.phase = "enroll";
  state.enrollId = id;
  state.enrollStart = performance.now();
  state.enrollProgress = 0;
  state.enrollDone = false;
  Cam.resetMotion();
  Cam.hitUntil = 0;
  $("#camera-panel")?.classList.remove("swinging", "hit");
  setCamVisible(true);
  document.body.classList.remove("title-mode");
  Voice.stop();

  const p = PLAYERS[id];
  setPanel(`
    <p class="kicker">플레이어 인식 · ${id === "p1" ? "1" : "2"}</p>
    <h2 class="screen-title">${p.name} 차례</h2>
    <p class="lead">카메라 앞에 서서 <b>손을 크게 흔들어</b> 주세요.<br>동작이 감지되면 선수로 등록됩니다.</p>
    <div class="enroll-track"><div class="enroll-fill" id="enroll-fill" style="--c:${p.color}"></div></div>
    <div class="enroll-state" id="enroll-state">${Cam.ready ? "동작을 기다리는 중…" : "카메라를 사용할 수 없습니다."}</div>
    <button class="ghost" data-action="enroll-fallback">동작 인식이 안 되면 직접 인식 완료</button>
  `, false);
}

function completeEnroll() {
  if (state.phase !== "enroll" || state.enrollDone) return;
  state.enrollDone = true;

  const p = PLAYERS[state.enrollId];
  if (Cam.ready) {
    const av = Cam.captureAvatar();
    if (av) p.avatar = av;
  }
  updateAvatars();

  const fill = $("#enroll-fill");
  if (fill) fill.style.width = "100%";
  const st = $("#enroll-state");
  if (st) st.textContent = "인식 완료!";

  setTimeout(() => {
    if (state.enrollId === "p1") beginEnroll("p2");
    else beginMatch();
  }, 1000);
}

function beginMatch() {
  state.attacker = Math.random() < 0.5 ? "p1" : "p2";
  state.defender = other(state.attacker);
  state.round = 1;
  state.defenderTech = null;
  state.attackerTech = null;
  updateScoreboard();
  showRoundIntro(true);
}

function showRoundIntro(first) {
  state.phase = "round-intro";
  state.defenderTech = null;
  state.attackerTech = null;
  scene.resetRound();
  Voice.stop();
  Cam.hitUntil = 0;
  $("#camera-panel")?.classList.remove("swinging", "hit");
  setCamVisible(false);
  updateScoreboard();

  const atk = PLAYERS[state.attacker];
  const def = PLAYERS[state.defender];

  setPanel(`
    <p class="kicker">라운드 ${state.round}${first ? " · 무작위 선공" : " · 역할 교대"}</p>
    <h2 class="screen-title">${first ? `${atk.name}가 선공을 잡았습니다` : "역할을 바꿉니다"}</h2>
    <div class="duel">
      <div class="duel-side atk">
        <span class="duel-role">공격자</span>
        <b>${atk.name}</b>
        <small>기술 외치기 + 팔 휘두르기</small>
      </div>
      <div class="duel-vs">VS</div>
      <div class="duel-side def">
        <span class="duel-role">방어자</span>
        <b>${def.name}</b>
        <small>기술 외치기 (먼저)</small>
      </div>
    </div>
    <p class="lead">${first
      ? "선공은 무작위로 정해졌습니다. 방어자가 먼저 기술을 외칩니다."
      : "이번 라운드는 역할이 바뀌었습니다. 방어자가 먼저 기술을 외칩니다."}</p>
    <button class="primary" data-action="defender-cast">${def.name} · 방어 기술 외치기</button>
    <p class="fineprint">자르기 ▶ 감싸기 ▶ 부수기 ▶ 자르기</p>
  `, true);
}

function showDefenderCast() {
  if (state.phase !== "round-intro") return;
  state.phase = "defender-cast";
  const def = PLAYERS[state.defender];
  setCamVisible(true);

  setPanel(`
    <div class="phase-head">
      <span class="role-pill def">방어자 · ${def.name}</span>
      <span class="phase-title">방어 기술을 외치세요</span>
    </div>
    <p class="lead">세 가지 기술 중 하나를 <b>정확히</b> 외치면 방어 마법이 적용됩니다.<br>
    공격자에게 마법이 들키지 않도록 <b>조심스레</b> 외치세요.</p>
    ${spellRowHTML()}
    <div class="voice-line">
      <span class="mic ${Voice.supported ? "" : "off"}"></span>
      <span id="voice-status">${Voice.supported ? "듣는 중…" : "음성 인식 미지원"}</span>
    </div>
    <div class="transcript" id="transcript">아직 인식된 말이 없습니다</div>
    <div class="alt">음성 인식이 안 되면 기술 버튼을 눌러도 됩니다.</div>
  `, false);

  startVoice(onDefenderTech);
}

function onDefenderTech(techId) {
  if (state.phase !== "defender-cast") return;
  state.defenderTech = techId;
  state.phase = "defender-applied";
  scene.targetTech = techId;
  scene.handTech = null;
  Voice.stop();
  Cam.resetMotion();

  const def = PLAYERS[state.defender];
  const atk = PLAYERS[state.attacker];

  setPanel(`
    <div class="phase-head">
      <span class="role-pill def">방어자 · ${def.name}</span>
      <span class="phase-title">방어 마법 적용!</span>
    </div>
    <div class="applied" style="--c:#b8a6ff">
      <div class="applied-glyph">🔒</div>
      <div class="applied-name">비공개 기술</div>
      <div class="applied-desc">${def.name}의 딱지에 방어 마법이 걸렸습니다. 어떤 기술인지 공격자에게 공개되지 않습니다.</div>
    </div>
    <button class="primary" data-action="to-attacker">${atk.name} · 공격 준비</button>
    <p class="fineprint">공격자는 방어 기술을 알 수 없습니다. 상성을 예측해 공격 기술을 골라야 합니다.</p>
  `, false);
}

function showAttackerCast() {
  if (state.phase !== "defender-applied") return;
  state.phase = "attacker-cast";
  setCamVisible(true);

  const atk = PLAYERS[state.attacker];

  setPanel(`
    <div class="phase-head">
      <span class="role-pill atk">공격자 · ${atk.name}</span>
      <span class="phase-title">공격 기술을 외치세요</span>
    </div>
    <div class="defense-note">
      방어 기술: <b>??? (비공개)</b>
      · 상성: 자르기 ▶ 감싸기 ▶ 부수기 ▶ 자르기
    </div>
    ${spellRowHTML()}
    <div class="voice-line">
      <span class="mic ${Voice.supported ? "" : "off"}"></span>
      <span id="voice-status">${Voice.supported ? "듣는 중…" : "음성 인식 미지원"}</span>
    </div>
    <div class="transcript" id="transcript">아직 인식된 말이 없습니다</div>
    <div class="alt">방어 기술을 예측해 기술을 외치세요. 정확히 인식되면 곧바로 휘두르기 단계로 넘어갑니다.</div>
  `, false);

  startVoice(onAttackerTech);
}

function onAttackerTech(techId) {
  if (state.phase !== "attacker-cast") return;
  state.attackerTech = techId;
  scene.handTech = techId;
  Voice.stop();
  showSwing();
}

function showSwing() {
  state.phase = "attacker-swing";
  Cam.armSwing(performance.now() + 1000);
  Cam.hitUntil = 0;
  setCamVisible(true);
  $("#camera-panel")?.classList.add("swinging");
  $("#camera-panel")?.classList.remove("hit");
  if (camStatus && Cam.ready) camStatus.textContent = "동작 인식 중";

  const atk = PLAYERS[state.attacker];
  const tech = TECH[state.attackerTech];

  setPanel(`
    <div class="phase-head">
      <span class="role-pill atk">공격자 · ${atk.name}</span>
      <span class="phase-title">팔을 위에서 아래로 휘두르세요!</span>
    </div>
    <div class="swing-visual">
      <div class="swing-arrow">↓</div>
      <div class="swing-text" style="--c:${tech.color}">${tech.glyph} ${tech.name} 딱지가 손에 들려 있습니다</div>
    </div>
    <div class="enroll-state" id="swing-state">
      ${Cam.ready ? "카메라가 팔 동작을 기다리는 중…" : "카메라를 사용할 수 없습니다."}
    </div>
    <button class="ghost" data-action="swing-fallback">동작 인식 대신 직접 휘두르기(대체)</button>
  `, false);
}

function onSwingDetected() {
  if (state.phase !== "attacker-swing") return;
  launchAttack();
}

function launchAttack() {
  if (state.phase !== "attacker-swing") return;
  state.phase = "resolve";
  Cam.armSwing(0);
  Cam.resetMotion();
  $("#camera-panel")?.classList.remove("swinging");
  if (camStatus) camStatus.textContent = Cam.ready ? "카메라 연결됨" : "카메라 없음";

  const win = TECH[state.attackerTech].beats === state.defenderTech;
  scene.startFlight();
  setPanel(`<div class="flight-line">딱지가 날아갑니다…</div>`, false);

  setTimeout(() => impactAndResolve(win), 640);
}

function impactAndResolve(win) {
  scene.impactStart(win, state.attackerTech);

  setTimeout(() => {
    const winnerId = win ? state.attacker : state.defender;
    state.scores[winnerId] += 1;
    updateScoreboard();
    state.phase = "result";
    showResult(win);
  }, 1150);
}

function showResult(win) {
  Voice.stop();
  setCamVisible(false);
  const atk = PLAYERS[state.attacker];
  const def = PLAYERS[state.defender];
  const atkT = TECH[state.attackerTech];
  const defT = TECH[state.defenderTech];
  const winner = win ? atk : def;
  const reached = state.scores[winner.id] >= state.targetScore;

  const explain = win
    ? `${atkT.name}는 ${defT.name}를 이깁니다. 상성 우세!`
    : `${atkT.name}는 ${defT.name}에 약합니다. 상성 열세!`;

  setPanel(`
    <p class="kicker">라운드 ${state.round} 결과</p>
    <h2 class="screen-title" style="color:${winner.color}">${win ? "공격 성공!" : "방어 성공!"}</h2>
    <div class="clash">
      <span class="clash-tech" style="--c:${atkT.color}">${atkT.glyph} ${atkT.name}</span>
      <span class="clash-vs">${win ? "▶" : "◀"}</span>
      <span class="clash-tech" style="--c:${defT.color}">${defT.glyph} ${defT.name}</span>
    </div>
    <p class="lead">${explain}</p>
    <div class="score-line">${state.scores.p1} : ${state.scores.p2}</div>
    <p class="fineprint">${winner.name} 득점! (${state.scores[winner.id]} / ${state.targetScore})</p>
    <button class="primary" data-action="${reached ? "gameover" : "next-round"}">
      ${reached ? "최종 결과 보기" : "다음 라운드"}
    </button>
  `, true);
}

function showGameOver() {
  state.phase = "gameover";
  Voice.stop();
  setCamVisible(false);
  updateScoreboard();

  const s1 = state.scores.p1;
  const s2 = state.scores.p2;
  const winnerId = s1 > s2 ? "p1" : "p2";
  const w = PLAYERS[winnerId];

  setPanel(`
    <p class="kicker">마법 딱지문</p>
    <h2 class="screen-title" style="color:${w.color}">${w.name} 승리!</h2>
    <div class="final-score">${s1} : ${s2}</div>
    <p class="lead">상성과 기술명, 그리고 팔 동작까지.<br>말이 씨가 되었습니다.</p>
    <button class="primary" data-action="restart">다시 하기</button>
    <button class="ghost" data-action="reenroll">플레이어 다시 인식</button>
  `, true);
}

function nextRound() {
  state.round += 1;
  const prevAtk = state.attacker;
  state.attacker = state.defender;
  state.defender = prevAtk;
  state.defenderTech = null;
  state.attackerTech = null;
  scene.resetRound();
  updateScoreboard();
  showRoundIntro(false);
}

function restart() {
  state.round = 1;
  state.scores = { p1: 0, p2: 0 };
  state.defenderTech = null;
  state.attackerTech = null;
  scene.resetRound();
  state.attacker = Math.random() < 0.5 ? "p1" : "p2";
  state.defender = other(state.attacker);
  updateScoreboard();
  showRoundIntro(true);
}

function reenroll() {
  state.scores = { p1: 0, p2: 0 };
  state.round = 1;
  state.defenderTech = null;
  state.attackerTech = null;
  PLAYERS.p1.avatar = null;
  PLAYERS.p2.avatar = null;
  resetAvatars();
  scene.resetRound();
  updateScoreboard();
  beginEnroll("p1");
}

/* ------------------------- 보조 UI ------------------------- */
function updateScoreboard() {
  const p1 = $("#points-p1");
  const p2 = $("#points-p2");
  if (p1) p1.textContent = state.scores.p1;
  if (p2) p2.textContent = state.scores.p2;

  if (roundBadge) roundBadge.textContent = `라운드 ${state.round} · 먼저 ${state.targetScore}점`;

  const showRoles = !["title", "enroll", "gameover"].includes(state.phase);
  for (const id of ["p1", "p2"]) {
    const el = $("#role-" + id);
    if (!el) continue;
    if (!showRoles) {
      el.textContent = "";
      el.className = "role-tag";
    } else if (id === state.attacker) {
      el.textContent = "공격자";
      el.className = "role-tag atk";
    } else if (id === state.defender) {
      el.textContent = "방어자";
      el.className = "role-tag def";
    } else {
      el.textContent = "";
      el.className = "role-tag";
    }
  }
}

function updateAvatars() {
  for (const id of ["p1", "p2"]) {
    const el = $("#avatar-" + id);
    if (!el) continue;
    const p = PLAYERS[id];
    if (p.avatar) {
      el.style.backgroundImage = `url(${p.avatar})`;
      el.textContent = "";
      el.classList.add("photo");
    }
  }
}

function resetAvatars() {
  for (const id of ["p1", "p2"]) {
    const el = $("#avatar-" + id);
    if (!el) continue;
    el.style.backgroundImage = "";
    el.classList.remove("photo");
    el.textContent = id === "p1" ? "1" : "2";
  }
}

function startVoice(onResult) {
  if (!Voice.supported) {
    const st = $("#voice-status");
    if (st) st.textContent = "음성 인식 미지원 · 기술 버튼을 누르세요";
    return;
  }
  Voice.start({
    onResult,
    onInterim: (text) => {
      const el = $("#transcript");
      if (el) el.textContent = text ? `"${text}"` : "듣는 중…";
    },
    onStatus: (text) => {
      const el = $("#voice-status");
      if (el) el.textContent = text;
    },
  });
}

/* ============================================================
   이벤트 / 시작
   ============================================================ */
function onClick(e) {
  const btn = e.target.closest("[data-action]");
  if (!btn) return;
  const action = btn.dataset.action;

  switch (action) {
    case "start":
      startGame();
      break;
    case "enroll-fallback":
      completeEnroll();
      break;
    case "defender-cast":
      showDefenderCast();
      break;
    case "to-attacker":
      showAttackerCast();
      break;
    case "spell": {
      const tech = btn.dataset.tech;
      if (state.phase === "defender-cast") onDefenderTech(tech);
      else if (state.phase === "attacker-cast") onAttackerTech(tech);
      break;
    }
    case "swing-fallback":
      onSwingDetected();
      break;
    case "next-round":
      nextRound();
      break;
    case "gameover":
      showGameOver();
      break;
    case "restart":
      restart();
      break;
    case "reenroll":
      reenroll();
      break;
    default:
      break;
  }
}

function init() {
  scene.init();
  Cam.init();
  panelBody.addEventListener("click", onClick);
  updateScoreboard();
  resetAvatars();
  showTitle();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
