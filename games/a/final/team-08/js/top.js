/* Spinning top geometry: a radius profile revolved around the axis. */
const TOP_ROWS = 64;

const TOP_CTRL = [
  [0.0, 0.02], [0.07, 0.11], [0.15, 0.23], [0.23, 0.35], [0.31, 0.45],
  [0.39, 0.53], [0.46, 0.575], [0.53, 0.595], [0.60, 0.59], [0.67, 0.56],
  [0.74, 0.51], [0.80, 0.44], [0.85, 0.36], [0.89, 0.28], [0.92, 0.21],
  [0.95, 0.155], [0.98, 0.115], [1.0, 0.12]
];

function clampv(v, a, b) { return Math.max(a, Math.min(b, v)); }

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (
    (2 * p1) +
    (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

function sampleCtrl(y) {
  y = clampv(y, 0, 1);
  let i = 0;
  while (i < TOP_CTRL.length - 2 && y > TOP_CTRL[i + 1][0]) i++;
  const p1 = TOP_CTRL[i], p2 = TOP_CTRL[i + 1];
  const p0 = TOP_CTRL[Math.max(0, i - 1)];
  const p3 = TOP_CTRL[Math.min(TOP_CTRL.length - 1, i + 2)];
  const t = (y - p1[0]) / (p2[0] - p1[0] || 1);
  return clampv(catmullRom(p0[1], p1[1], p2[1], p3[1], t), 0.025, 0.78);
}

function defaultProfile() {
  const arr = [];
  for (let i = 0; i < TOP_ROWS; i++) arr.push(sampleCtrl((i + 0.5) / TOP_ROWS));
  return arr;
}

function createTop() {
  return {
    profile: defaultProfile(),
    color: '#c79a63',
    pattern: 'none',
    rotation: Math.random() * 6,
    removed: 0,
    shavings: 0
  };
}

function profileMetrics(p) {
  const n = p.length, dy = 1 / n;
  let s2 = 0, s4 = 0, sy2 = 0, rmax = 0;
  for (let i = 0; i < n; i++) {
    const r = p[i], y = (i + 0.5) / n;
    s2 += r * r;
    s4 += r * r * r * r;
    sy2 += y * r * r;
    if (r > rmax) rmax = r;
  }
  let rough = 0;
  for (let i = 1; i < n; i++) rough += Math.abs(p[i] - p[i - 1]);
  rough /= (n * (rmax || 1));
  return {
    vol: s2 * dy * Math.PI,
    inertia: (s4 * dy * Math.PI) / 2,
    com: sy2 / (s2 || 1),
    rmax,
    baseR: p[Math.round(n * 0.18)] || 0.1,
    rough
  };
}

const BASE_METRICS = profileMetrics(defaultProfile());

/* Map a carved profile to gameplay values. Default top = 60 across the board. */
function topStats(p) {
  const s = profileMetrics(p);
  const b = BASE_METRICS;
  const volR = s.vol / b.vol;
  const mass = clampv(60 * volR, 10, 100);
  const spin = clampv(60 + 58 * (1 - s.inertia / b.inertia), 10, 100);
  const power = clampv(60 * Math.pow(volR, 0.8) * Math.pow(s.rmax / b.rmax, 0.7), 8, 100);
  const stability = clampv(
    60 +
    110 * ((s.baseR / s.rmax) - (b.baseR / b.rmax)) +
    150 * (b.com - s.com) -
    520 * (s.rough - b.rough),
    8, 100
  );
  return {
    mass: Math.round(mass),
    spin: Math.round(spin),
    power: Math.round(power),
    stability: Math.round(stability),
    rmax: s.rmax,
    vol: s.vol
  };
}

/* ---------------- colors ---------------- */
function hexToRgb(hex) {
  let h = String(hex).replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const n = parseInt(h, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
function rgba(hex, a) {
  const c = hexToRgb(hex);
  return `rgba(${c.r},${c.g},${c.b},${a})`;
}
function shade(hex, f) {
  const c = hexToRgb(hex);
  let r, g, b;
  if (f >= 0) {
    r = c.r + (255 - c.r) * f;
    g = c.g + (255 - c.g) * f;
    b = c.b + (255 - c.b) * f;
  } else {
    r = c.r * (1 + f);
    g = c.g * (1 + f);
    b = c.b * (1 + f);
  }
  return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
}
function patternColor(hex) {
  const c = hexToRgb(hex);
  const lum = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
  return lum > 140 ? '#33241a' : '#f6e8ce';
}

/* ---------------- drawing ---------------- */
function topPath(ctx, prof, maxR, H) {
  const n = prof.length;
  const path = new Path2D();
  path.moveTo(-prof[0] * maxR, 0);
  for (let i = 1; i < n; i++) {
    path.lineTo(-prof[i] * maxR, -(i / (n - 1)) * H);
  }
  path.lineTo(prof[n - 1] * maxR, -H);
  for (let i = n - 1; i >= 0; i--) {
    path.lineTo(prof[i] * maxR, -(i / (n - 1)) * H);
  }
  path.closePath();
  return path;
}

function drawPatternLayer(ctx, top, maxR, H) {
  const pattern = top.pattern;
  if (!pattern || pattern === 'none') return;
  const col = patternColor(top.color);
  ctx.save();
  ctx.globalAlpha = 0.92;
  ctx.fillStyle = col;

  if (pattern === 'stripe') {
    for (let i = 0; i < 5; i++) {
      const y = -H * (0.14 + i * 0.18);
      ctx.fillRect(-maxR, y, maxR * 2, H * 0.05);
    }
  } else if (pattern === 'wave') {
    ctx.strokeStyle = col;
    ctx.lineWidth = H * 0.035;
    for (let k = 0; k < 4; k++) {
      ctx.beginPath();
      for (let x = -maxR; x <= maxR; x += maxR / 9) {
        const y = -H * (0.2 + k * 0.2) + Math.sin((x / maxR) * 3.1 + k * 0.8) * H * 0.045;
        if (x === -maxR) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  } else if (pattern === 'dot') {
    for (let i = 0; i < 4; i++) {
      for (let j = -2; j <= 2; j++) {
        ctx.beginPath();
        ctx.arc(j * maxR * 0.3 + (i % 2 ? maxR * 0.15 : 0), -H * (0.14 + i * 0.2), H * 0.018, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (pattern === 'flower') {
    const cy = -H * 0.56, R = maxR * 0.3;
    ctx.save();
    ctx.translate(0, cy);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * R * 0.62, Math.sin(a) * R * 0.62, R * 0.44, R * 0.2, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawTopShape(top, cx, groundY, H, maxR, opts) {
  const o = Object.assign({
    alpha: 1,
    tilt: 0,
    shadow: true,
    shadowScale: 1,
    cap: true
  }, opts || {});

  const prof = top.profile;
  const n = prof.length;
  const rot = top.rotation || 0;
  const ctx = drawingContext;

  push();
  translate(cx, groundY);

  if (o.shadow) {
    noStroke();
    fill(40, 26, 14, 46 * o.alpha);
    ellipse(0, 5, maxR * 1.9 * o.shadowScale, maxR * 0.36 * o.shadowScale);
  }

  rotate(o.tilt);

  ctx.save();
  ctx.globalAlpha = o.alpha;

  const path = topPath(ctx, prof, maxR, H);

  // body gradient: warm light from upper left
  const grad = ctx.createLinearGradient(-maxR * 1.08, 0, maxR * 1.08, 0);
  grad.addColorStop(0.0, shade(top.color, -0.55));
  grad.addColorStop(0.14, shade(top.color, 0.28));
  grad.addColorStop(0.34, shade(top.color, 0.42));
  grad.addColorStop(0.62, shade(top.color, 0.02));
  grad.addColorStop(0.85, shade(top.color, -0.32));
  grad.addColorStop(1.0, shade(top.color, -0.58));
  ctx.fillStyle = grad;
  ctx.fill(path);

  // wood grain + spinning shine, clipped inside silhouette
  ctx.save();
  ctx.clip(path);

  // inner rim shadow gives the turned body volume
  ctx.strokeStyle = 'rgba(52, 30, 14, 0.17)';
  ctx.lineWidth = maxR * 0.13;
  ctx.stroke(path);

  ctx.lineWidth = Math.max(1, H / 260);
  for (let k = 0; k < 24; k++) {
    const yy = -H * ((k + 0.5) / 24);
    const amp = H * (0.006 + 0.012 * ((k * 7) % 3) / 2);
    ctx.strokeStyle = `rgba(74,45,22,${0.05 + 0.035 * (((k * 13) % 5) / 4)})`;
    ctx.beginPath();
    for (let x = -maxR; x <= maxR + 1; x += maxR / 8) {
      const wob = Math.sin(x * 0.028 / maxR * 60 + k * 1.9) * amp;
      if (x <= -maxR) ctx.moveTo(x, yy + wob); else ctx.lineTo(x, yy + wob);
    }
    ctx.stroke();
  }

  // knots
  for (let i = 0; i < 2; i++) {
    const kx = (i === 0 ? -0.24 : 0.3) * maxR;
    const ky = -H * (i === 0 ? 0.42 : 0.68);
    const kr = H * 0.028;
    ctx.strokeStyle = 'rgba(70,42,20,0.18)';
    ctx.lineWidth = Math.max(1, H / 300);
    for (let r = 1; r <= 3; r++) {
      ctx.beginPath();
      ctx.ellipse(kx, ky, kr * r * 1.5, kr * r * 0.8, 0.3, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // moving vertical sheen bands = rotation
  const phase = ((rot * 0.14) % 1 + 1) % 1;
  const bw = maxR * 0.2;
  for (let j = 0; j < 4; j++) {
    const t = ((j / 4) + phase) % 1;
    const x = -maxR + t * maxR * 2;
    const gg = ctx.createLinearGradient(x - bw, 0, x + bw, 0);
    gg.addColorStop(0, 'rgba(255,243,220,0)');
    gg.addColorStop(0.5, `rgba(255,243,220,${0.1 + 0.05 * Math.sin(t * 9)})`);
    gg.addColorStop(1, 'rgba(255,243,220,0)');
    ctx.fillStyle = gg;
    ctx.fillRect(x - bw, -H, bw * 2, H);
  }

  // fixed soft highlight
  const hg = ctx.createLinearGradient(-maxR * 0.55, 0, -maxR * 0.1, 0);
  hg.addColorStop(0, 'rgba(255,248,232,0)');
  hg.addColorStop(0.5, 'rgba(255,248,232,0.16)');
  hg.addColorStop(1, 'rgba(255,248,232,0)');
  ctx.fillStyle = hg;
  ctx.fillRect(-maxR, -H, maxR, H);

  drawPatternLayer(ctx, top, maxR, H);

  // curved lathe rings: each one is the front half of a horizontal slice,
  // which reads as a round, three-dimensional body.
  for (let k = 1; k <= 7; k++) {
    const t = k / 8;
    const idx = Math.round(t * (n - 1));
    const rx = prof[idx] * maxR;
    const ry = Math.max(1.5, rx * 0.17);
    const y = -(idx / (n - 1)) * H;
    ctx.beginPath();
    ctx.ellipse(0, y, rx * 0.99, ry, 0, 0, Math.PI * 0.94);
    ctx.strokeStyle = 'rgba(255, 244, 220, 0.10)';
    ctx.lineWidth = Math.max(1, H / 340);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, y + 1.2, rx * 0.985, ry, 0, Math.PI * 0.06, Math.PI * 0.93);
    ctx.strokeStyle = 'rgba(60, 36, 16, 0.11)';
    ctx.stroke();
  }

  ctx.restore(); // clip

  // outline
  ctx.lineWidth = Math.max(1.2, H / 190);
  ctx.strokeStyle = shade(top.color, -0.62);
  ctx.globalAlpha = o.alpha * 0.6;
  ctx.stroke(path);

  // soft rim light along the lit side
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const x = -prof[i] * maxR;
    const y = -(i / (n - 1)) * H;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = `rgba(255, 246, 224, ${0.18 * o.alpha})`;
  ctx.lineWidth = Math.max(1, H / 300);
  ctx.stroke();

  ctx.restore();

  // visible top face (slightly seen from above)
  if (o.cap) {
    const tr = prof[prof.length - 1] * maxR;
    ctx.save();
    ctx.globalAlpha = o.alpha;
    ctx.beginPath();
    ctx.ellipse(0, -H, tr * 1.06, Math.max(2, tr * 0.3), 0, 0, Math.PI * 2);
    const face = ctx.createLinearGradient(-tr, 0, tr, 0);
    face.addColorStop(0, shade(top.color, 0.05));
    face.addColorStop(0.4, shade(top.color, 0.4));
    face.addColorStop(1, shade(top.color, -0.18));
    ctx.fillStyle = face;
    ctx.fill();
    ctx.strokeStyle = 'rgba(64, 38, 18, 0.3)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  // little turned handle on top
  if (o.cap) {
    const tr = prof[prof.length - 1] * maxR;
    noStroke();
    fill(shade(top.color, -0.24));
    rect(-tr * 0.85, -H - 15, tr * 1.7, 19, 2);
    fill(shade(top.color, -0.02));
    rect(-tr * 0.85, -H - 15, tr * 0.55, 19, 1);
    fill(shade(top.color, 0.24));
    ellipse(0, -H - 16, tr * 2.3, tr * 0.95);
    fill(shade(top.color, 0.46));
    ellipse(-tr * 0.4, -H - 18, tr * 0.7, tr * 0.28);
  }

  // spindle tip
  noStroke();
  fill(90, 60, 35);
  triangle(-maxR * 0.045, 6, maxR * 0.045, 6, 0, -H * 0.02 + 4);

  pop();
}
