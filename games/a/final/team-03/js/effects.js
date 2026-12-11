/* Petal background, particle bursts, screen shake, flash, desaturation. */
(function () {
  const MG = (window.MG = window.MG || {});

  const petalCanvas = document.getElementById('petals');
  const fxCanvas = document.getElementById('fx');
  const pctx = petalCanvas.getContext('2d');
  const fctx = fxCanvas.getContext('2d');

  const PETAL_COLORS = ['#ffffff', '#ffd6e1', '#cdeeff', '#ffe9b8', '#e7f8ff'];

  let W = 0;
  let H = 0;
  let dpr = 1;
  let petals = [];
  let particles = [];
  let shakeEl = null;
  let shakeTimer = null;

  function makePetal(initial) {
    return {
      x: Math.random() * W,
      y: initial ? Math.random() * H : -30 - Math.random() * 100,
      r: 3 + Math.random() * 7,
      fall: 9 + Math.random() * 26,
      sway: 8 + Math.random() * 24,
      phase: Math.random() * Math.PI * 2,
      speed: 0.2 + Math.random() * 0.7,
      rot: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.8,
      color: PETAL_COLORS[(Math.random() * PETAL_COLORS.length) | 0],
      alpha: 0.12 + Math.random() * 0.3,
    };
  }

  function buildPetals() {
    const count = Math.max(22, Math.min(56, Math.round(W / 28)));
    petals = Array.from({ length: count }, () => makePetal(true));
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    [[petalCanvas, pctx], [fxCanvas, fctx]].forEach(([canvas, ctx]) => {
      canvas.width = Math.floor(W * dpr);
      canvas.height = Math.floor(H * dpr);
      canvas.style.width = W + 'px';
      canvas.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    });
    buildPetals();
  }

  function update(dt, time) {
    pctx.clearRect(0, 0, W, H);
    for (let i = 0; i < petals.length; i++) {
      const p = petals[i];
      p.y += p.fall * dt;
      p.x += Math.sin(time * p.speed + p.phase) * p.sway * dt;
      p.rot += p.spin * dt;
      if (p.y > H + 40) petals[i] = makePetal(false);

      pctx.save();
      pctx.translate(p.x, p.y);
      pctx.rotate(p.rot);
      pctx.globalAlpha = p.alpha;
      pctx.fillStyle = p.color;
      pctx.beginPath();
      pctx.ellipse(0, 0, p.r, p.r * 0.52, 0, 0, Math.PI * 2);
      pctx.fill();
      pctx.restore();
    }

    fctx.clearRect(0, 0, W, H);
    for (let i = particles.length - 1; i >= 0; i--) {
      const q = particles[i];
      q.life -= dt;
      if (q.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.vy += q.gravity * dt;
      const alpha = Math.max(0, q.life / q.max) * q.alpha;

      fctx.save();
      fctx.globalAlpha = alpha;
      fctx.fillStyle = q.color;
      fctx.translate(q.x, q.y);
      fctx.rotate(q.rot + q.life * 2);
      if (q.shape === 'petal') {
        fctx.beginPath();
        fctx.ellipse(0, 0, q.size, q.size * 0.5, 0, 0, Math.PI * 2);
        fctx.fill();
      } else {
        fctx.beginPath();
        fctx.arc(0, 0, q.size, 0, Math.PI * 2);
        fctx.fill();
      }
      fctx.restore();
    }
  }

  function burst(x, y, color, count, opts) {
    const options = opts || {};
    const n = count || 26;
    for (let i = 0; i < n; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = (options.speed || 130) * (0.3 + Math.random());
      const life = 0.7 + Math.random() * 0.9;
      particles.push({
        x: x,
        y: y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (options.lift || 40),
        gravity: options.gravity == null ? 120 : options.gravity,
        life: life,
        max: life,
        size: (options.size || 3) + Math.random() * (options.sizeVar || 4),
        color: color || '#eacb8b',
        alpha: 0.9,
        rot: Math.random() * Math.PI,
        shape: options.shape || 'petal',
      });
    }
  }

  function shake() {
    shakeEl = shakeEl || document.getElementById('stage-wrap');
    if (!shakeEl) return;
    shakeEl.classList.remove('shake');
    void shakeEl.offsetWidth;
    shakeEl.classList.add('shake');
    clearTimeout(shakeTimer);
    shakeTimer = setTimeout(() => shakeEl.classList.remove('shake'), 620);
  }

  function flash(color, ms) {
    const el = document.createElement('div');
    el.className = 'fx-flash';
    el.style.background = color;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), ms || 520);
  }

  function setLoss(value) {
    const v = Math.max(0, Math.min(1, Number(value) || 0));
    document.documentElement.style.setProperty('--loss', v.toFixed(3));
  }

  function burstAt(el, color, count) {
    if (!el) return;
    const rect = el.getBoundingClientRect();
    burst(rect.left + rect.width / 2, rect.top + rect.height / 2, color, count || 34, { speed: 170, lift: 60 });
  }

  MG.Effects = {
    init: function () {
      resize();
      window.addEventListener('resize', resize);
    },
    update: update,
    burst: burst,
    burstAt: burstAt,
    shake: shake,
    flash: flash,
    setLoss: setLoss,
  };
})();
