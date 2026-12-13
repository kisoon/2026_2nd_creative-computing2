/* =========================================================
   구설(口舌) — 2인 체험 인터랙티브
   바닐라 JS / HTML / Canvas + ml5(CDN)
   ========================================================= */
(() => {
  'use strict';

  // ---------- DOM ----------
  const canvas = document.getElementById('scene');
  const ctx = canvas.getContext('2d');

  const fragCanvas = document.getElementById('fragmentCanvas');
  const fctx = fragCanvas.getContext('2d');

  const video = document.getElementById('cam');
  const camInfo = document.getElementById('camInfo');
  const hud = document.getElementById('hud');
  const timerEl = document.getElementById('timer');

  const fragmentWindow = document.getElementById('fragmentWindow');
  const fragViewport = document.getElementById('fragViewport');
  const commentLayer = document.getElementById('commentLayer');
  const viewersEl = document.getElementById('viewers');
  const avatarCanvas = document.createElement('canvas');

  const sysMsg = document.getElementById('sysMsg');
  const commentBar = document.getElementById('commentBar');
  const input = document.getElementById('commentInput');
  const sendBtn = document.getElementById('sendBtn');
  const shareBtn = document.getElementById('shareBtn');
  const micFill = document.getElementById('micFill');

  const prologue = document.getElementById('prologue');
  const prologueText = prologue.querySelector('.prologueText');
  const revEl = document.getElementById('reveal');
  const twistEl = document.getElementById('twist');
  const endingEl = document.getElementById('ending');

  const gate = document.getElementById('gate');
  const startBtn = document.getElementById('startBtn');
  const permMsg = document.getElementById('permMsg');
  const truthBtn = document.getElementById('truthBtn');
  const name1El = document.getElementById('name1');
  const name2El = document.getElementById('name2');

  // ---------- config ----------
  const DURATION = 230; // seconds (~3:50)
  const PHASE_AT = (t) => {
    if (t < 18) return 'PROLOGUE';
    if (t < 32) return 'FRAGMENT';
    if (t < 92) return 'ENGAGE';
    if (t < 140) return 'SPREAD';
    if (t < 165) return 'DEATH';
    if (t < 190) return 'REVEAL';
    if (t < 220) return 'MOURNING';
    return 'ENDING';
  };

  // ---------- state ----------
  let started = false;
  let ended = false;
  let elapsed = 0;
  let lastT = 0;
  let phase = 'GATE';
  let rafId = 0;

  let heat = 0;
  let engagement = 0;
  let viewers = 2;
  let commentCount = 0;
  let shared = false;
  let spokeDuringMourning = false;
  let sink = 0;
  let wordTimer = 0;
  let ambientTimer = 0;
  let avatarTimer = 0;
  let ambientCommentTimer = 0;
  let commentSeq = 0;
  const faceAvatars = [null, null];
  const faceImages = [null, null];
  let sisterNames = ['장화', '홍련'];
  let hasPrev = false;
  let cycle = 1;
  const names = ['참여자 1', '참여자 2'];

  let sistersAlpha = 1;

  // inputs
  let micReady = false;
  let camReady = false;
  let micLevel = 0;
  let micActive = false;
  let silentTime = 0;

  let audioCtx = null;
  let analyser = null;
  let audioData = null;
  let mediaStream = null;

  let faceMesh = null;
  let faces = [];
  let lean = 0;

  // fragment
  let fragScale = 1;

  // particles
  const particles = [];

  // canvas size
  let W = 0;
  let H = 0;
  let DPR = 1;
  let stars = [];

  // ---------- utils ----------
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  function fmtTime(sec) {
    const s = Math.max(0, Math.ceil(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function fmtNum(n) {
    n = Math.floor(n);
    if (n >= 10000) return (n / 10000).toFixed(1) + '만';
    return n.toLocaleString('ko-KR');
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  let sayTimer = 0;
  function say(text, ms = 3000) {
    sysMsg.textContent = text;
    sysMsg.classList.remove('hidden');
    // force reflow so transition replays
    void sysMsg.offsetWidth;
    sysMsg.classList.add('show');
    clearTimeout(sayTimer);
    sayTimer = setTimeout(() => sysMsg.classList.remove('show'), ms);
  }

  // ---------- canvas sizing ----------
  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.floor(W * DPR);
    canvas.height = Math.floor(H * DPR);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

    stars = [];
    for (let i = 0; i < 90; i++) {
      stars.push({
        x: Math.random() * W,
        y: Math.random() * H * 0.5,
        r: Math.random() * 1.3 + 0.3,
        a: Math.random() * 0.5 + 0.15,
        p: Math.random() * Math.PI * 2,
      });
    }
  }
  window.addEventListener('resize', resize);
  resize();

  // ---------- devices ----------
  async function useVideo(stream) {
    try {
      const vTrack = stream.getVideoTracks();
      if (!vTrack.length) return;
      video.srcObject = new MediaStream(vTrack);
      await video.play();
      camReady = true;
      camInfo.textContent = '카메라 준비됨';
      initFaceMesh();
    } catch (e) {
      camReady = false;
      camInfo.textContent = '카메라 없음';
    }
  }

  async function useAudio(stream) {
    try {
      const aTracks = stream.getAudioTracks();
      if (!aTracks.length) return;
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') await audioCtx.resume();
      const source = audioCtx.createMediaStreamSource(new MediaStream(aTracks));
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.6;
      audioData = new Uint8Array(analyser.fftSize);
      source.connect(analyser);
      micReady = true;
    } catch (e) {
      micReady = false;
    }
  }

  async function initDevices() {
    let stream = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 320, height: 240, facingMode: 'user' },
        audio: true,
      });
    } catch (e) {
      stream = null;
    }

    if (stream) {
      mediaStream = stream;
      await useVideo(stream);
      await useAudio(stream);
      return;
    }

    // fall back: request separately
    try {
      const vs = await navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240 } });
      mediaStream = vs;
      await useVideo(vs);
    } catch (e) { camReady = false; camInfo.textContent = '카메라 없음'; }

    try {
      const as = await navigator.mediaDevices.getUserMedia({ audio: true });
      await useAudio(as);
    } catch (e) { micReady = false; }
  }

  async function initFaceMesh() {
    if (!window.ml5 || typeof ml5.faceMesh !== 'function') {
      camInfo.textContent = '카메라 준비됨 (분석 없음)';
      return;
    }
    try {
      camInfo.textContent = '얼굴 인식 모델 준비 중…';
      faceMesh = await ml5.faceMesh({ maxFaces: 2, flipHorizontal: true });
      await Ml5Runtime.start(faceMesh, video, (results) => {
        faces = Array.isArray(results) ? results : [];
        updateFaceMetrics();
      });
    } catch (e) {
      camInfo.textContent = '카메라 준비됨 (분석 실패)';
    }
  }

  function updateFaceMetrics() {
    if (!faces.length) {
      lean = 0;
      camInfo.textContent = '인식 0명';
      return;
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, n = 0;
    for (const f of faces) {
      const kps = f.keypoints || f.scaledMesh || [];
      if (!kps.length) continue;
      for (const k of kps) {
        if (k.x < minX) minX = k.x;
        if (k.x > maxX) maxX = k.x;
        if (k.y < minY) minY = k.y;
        if (k.y > maxY) maxY = k.y;
      }
      n++;
    }
    if (n === 0) {
      lean = 0;
      camInfo.textContent = '인식 ' + faces.length + '명';
      return;
    }
    const vw = video.videoWidth || 320;
    const vh = video.videoHeight || 240;
    const area = Math.max(0, maxX - minX) * Math.max(0, maxY - minY);
    const norm = area / (vw * vh);
    lean = clamp((norm - 0.09) / 0.28, 0, 1);
    camInfo.textContent = '인식 ' + faces.length + '명';
  }

  function readMic(dt) {
    if (!analyser || !audioData) {
      micLevel = 0;
      micActive = false;
      return;
    }
    analyser.getByteTimeDomainData(audioData);
    let sum = 0;
    for (let i = 0; i < audioData.length; i++) {
      const v = (audioData[i] - 128) / 128;
      sum += v * v;
    }
    const rms = Math.sqrt(sum / audioData.length);
    micLevel = clamp(rms * 9, 0, 1);

    const active = rms > 0.035;
    if (active) {
      micActive = true;
      silentTime = 0;
    } else {
      silentTime += dt;
      if (silentTime > 0.22) micActive = false;
    }

    if (phase === 'MOURNING' && active) {
      spokeDuringMourning = true;
    }
  }

  // ---------- face avatars ----------
  function getFaceBoxes() {
    const boxes = [];
    for (const f of faces) {
      const kps = f.keypoints || f.scaledMesh || [];
      if (!kps.length) continue;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const k of kps) {
        if (k.x < minX) minX = k.x;
        if (k.x > maxX) maxX = k.x;
        if (k.y < minY) minY = k.y;
        if (k.y > maxY) maxY = k.y;
      }
      if (!isFinite(minX)) continue;
      boxes.push({ x: minX, y: minY, w: maxX - minX, h: maxY - minY });
    }
    return boxes;
  }

  function captureFaces() {
    if (!camReady || !video.videoWidth) return;
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const boxes = getFaceBoxes();

    for (let i = 0; i < 2; i++) {
      let box = boxes[i];
      if (!box) {
        box = i === 0
          ? { x: vw * 0.08, y: vh * 0.14, w: vw * 0.38, h: vh * 0.52 }
          : { x: vw * 0.54, y: vh * 0.14, w: vw * 0.38, h: vh * 0.52 };
      }
      const pad = Math.max(box.w, box.h) * 0.22;
      let sx = box.x - pad;
      let sy = box.y - pad;
      const sw = box.w + pad * 2;
      const sh = box.h + pad * 2;
      const size = Math.min(sw, sh);
      sx += (sw - size) / 2;
      sy += (sh - size) / 2;
      sx = Math.max(0, Math.min(vw - size, sx));
      sy = Math.max(0, Math.min(vh - size, sy));
      if (size <= 0) continue;

      try {
        avatarCanvas.width = 96;
        avatarCanvas.height = 96;
        const actx = avatarCanvas.getContext('2d');
        actx.clearRect(0, 0, 96, 96);
        actx.save();
        actx.translate(96, 0);
        actx.scale(-1, 1);
        actx.drawImage(video, sx, sy, size, size, 0, 0, 96, 96);
        actx.restore();
        const url = avatarCanvas.toDataURL('image/jpeg', 0.72);
        faceAvatars[i] = url;
        const img = new Image();
        img.src = url;
        faceImages[i] = img;
      } catch (e) { /* ignore */ }
    }
  }

  // ---------- particles ----------
  const SYLLABLES = ['말', '네', '저', '왜', '그', '뭐', '?', '!', '…', '요', '하'];
  const AMBIENT = ['?', '…', '뭐지', '사과해', '저건', '아니', '진짜', '왜', '미쳤다', 'ㄷㄷ', '대박'];
  const AMBIENT_COMMENTS = [
    '저건 좀 아니지', '사과 안 하나', '수상한데', '진짜?', '각도 봐',
    '이거 실화임?', '왜 저래', '무섭다', '저 사람 뭐지', '또 시작이네',
    '근거는?', '알겠고', '선 넘네', '조용히 해', '뭐가 맞는 거야',
  ];
  const impacts = [];

  function spawnSparks(x, y, n) {
    if (particles.length > 340) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 30 + Math.random() * 150;
      particles.push({
        type: 'spark',
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 40,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.75,
        size: 1 + Math.random() * 2.4,
      });
    }
  }

  function addImpact(x, y, big) {
    impacts.push({
      x, y,
      life: 0,
      maxLife: 0.6 + Math.random() * 0.35,
      r: (big ? 56 : 22) + Math.random() * (big ? 50 : 30),
    });
    spawnSparks(x, y, big ? 22 : 7);
  }

  function spawnWord(text, opts = {}) {
    if (particles.length > 320) return;
    const cx = W * 0.5;
    const x = opts.x != null ? opts.x : cx + (Math.random() - 0.5) * H * 0.34;
    particles.push({
      type: 'word',
      text,
      x,
      y: opts.y != null ? opts.y : (-20 - Math.random() * 90),
      vy: opts.vy != null ? opts.vy : (55 + Math.random() * 85),
      targetY: opts.targetY != null ? opts.targetY : (H * (0.5 + Math.random() * 0.2)),
      hit: false,
      life: 0,
      maxLife: opts.maxLife != null ? opts.maxLife : (4 + Math.random() * 1.6),
      size: opts.size != null ? opts.size : (16 + Math.random() * 10),
      rot: (Math.random() - 0.5) * 0.5,
      seed: Math.random() * 10,
    });
  }

  function spawnComment(text) {
    const chars = Array.from(text).filter((c) => c.trim() !== '');
    const baseX = W * 0.5 + (Math.random() - 0.5) * H * 0.2;
    chars.forEach((ch) => {
      spawnWord(ch, {
        x: baseX + (Math.random() - 0.5) * H * 0.26,
        targetY: H * (0.5 + Math.random() * 0.2),
        vy: 60 + Math.random() * 90,
      });
    });
    spawnWord(text, {
      x: baseX,
      targetY: H * (0.48 + Math.random() * 0.18),
      size: 20 + Math.random() * 8,
    });
  }

  function spawnSpeechWord() {
    spawnWord(SYLLABLES[Math.floor(Math.random() * SYLLABLES.length)], {
      x: W * 0.5 + (Math.random() - 0.5) * H * 0.32,
      targetY: H * (0.5 + Math.random() * 0.2),
      size: 14 + Math.random() * 9,
    });
  }

  function burstWords(n) {
    for (let i = 0; i < n; i++) {
      spawnWord(SYLLABLES[Math.floor(Math.random() * SYLLABLES.length)], {
        x: W * 0.5 + (Math.random() - 0.5) * W * 0.6,
        targetY: H * (0.48 + Math.random() * 0.3),
      });
    }
  }

  function spawnAmbientWord() {
    spawnWord(AMBIENT[Math.floor(Math.random() * AMBIENT.length)], {
      x: W * 0.5 + (Math.random() - 0.5) * W * 0.55,
      targetY: H * (0.5 + Math.random() * 0.22),
      vy: 45 + Math.random() * 75,
      size: 15 + Math.random() * 8,
      maxLife: 4.5 + Math.random() * 1.5,
    });
  }

  function spawnPetal() {
    particles.push({
      type: 'petal',
      x: W * 0.5 + (Math.random() - 0.5) * W * 0.7,
      y: -10,
      vy: 25 + Math.random() * 35,
      life: 0,
      maxLife: 6 + Math.random() * 4,
      size: 1.2 + Math.random() * 1.8,
    });
  }

  function spawnName() {
    const pool = [sisterNames[0], sisterNames[1], sisterNames[0], sisterNames[1], '…'];
    particles.push({
      type: 'name',
      text: pool[Math.floor(Math.random() * pool.length)],
      x: W * 0.5 + (Math.random() - 0.5) * W * 0.5,
      y: -10,
      vy: 22 + Math.random() * 30,
      life: 0,
      maxLife: 9,
    });
  }

  function updateParticles(dt) {
    for (let i = impacts.length - 1; i >= 0; i--) {
      impacts[i].life += dt;
      if (impacts[i].life > impacts[i].maxLife) impacts.splice(i, 1);
    }
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += dt;
      if (p.type === 'spark') {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 150 * dt;
        p.vx *= 0.985;
      } else if (p.type === 'word') {
        p.y += p.vy * dt;
        p.x += Math.sin(p.life * 2 + p.seed) * 10 * dt;
        if (!p.hit && p.y >= p.targetY) {
          p.hit = true;
          addImpact(p.x, p.y);
          p.maxLife = Math.min(p.maxLife, p.life + 0.45);
        }
      } else if (p.type === 'petal') {
        p.y += p.vy * dt;
        p.x += Math.sin(p.life * 1.8 + p.y * 0.02) * 14 * dt;
      } else if (p.type === 'name') {
        p.y += p.vy * dt;
        p.x += Math.sin(p.life * 1.2) * 8 * dt;
      }
      if (p.life > p.maxLife) particles.splice(i, 1);
    }
  }

  function drawParticles() {
    // sparks
    for (const p of particles) {
      if (p.type !== 'spark') continue;
      const k = p.life / p.maxLife;
      const a = Math.max(0, 1 - k);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const r = p.size * 5;
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      g.addColorStop(0, `rgba(255,252,230,${0.95 * a})`);
      g.addColorStop(0.4, `rgba(255,196,96,${0.7 * a})`);
      g.addColorStop(1, 'rgba(255,120,30,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // falling words
    for (const p of particles) {
      if (p.type !== 'word') continue;
      const k = p.life / p.maxLife;
      const a = Math.max(0, 1 - k);
      ctx.save();
      ctx.globalAlpha = a * (p.hit ? 0.55 : 0.88);
      ctx.fillStyle = p.hit ? '#9c3c16' : '#33241a';
      ctx.font = `${p.size}px "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot + Math.sin(p.life * 1.5 + p.seed) * 0.12);
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(252, 248, 238, 0.62)';
      ctx.lineWidth = 3;
      ctx.strokeText(p.text, 0, 0);
      ctx.fillText(p.text, 0, 0);
      ctx.restore();
    }
    // petals
    for (const p of particles) {
      if (p.type !== 'petal') continue;
      const k = p.life / p.maxLife;
      const a = Math.max(0, 1 - k);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(210,150,80,${0.7 * a})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // names
    for (const p of particles) {
      if (p.type !== 'name') continue;
      const k = p.life / p.maxLife;
      const a = Math.max(0, 1 - k);
      ctx.save();
      ctx.globalAlpha = a * 0.72;
      ctx.fillStyle = '#33241a';
      ctx.font = '18px "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(p.text, p.x, p.y);
      ctx.restore();
    }
  }

  // ---------- drawing: boat & sisters ----------
  function drawSisterSilhouette(x, baseY, h, alpha, lean) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#241a12';
    const headR = h * 0.085;
    const headY = baseY - h + headR;

    // hair
    ctx.beginPath();
    ctx.arc(x, headY - headR * 0.5, headR * 0.92, 0, Math.PI * 2);
    ctx.fill();

    // head
    ctx.beginPath();
    ctx.arc(x, headY, headR, 0, Math.PI * 2);
    ctx.fill();

    // robe
    ctx.beginPath();
    ctx.moveTo(x - h * 0.09, baseY - h * 0.80);
    ctx.bezierCurveTo(x - h * 0.17, baseY - h * 0.46, x - h * 0.24, baseY - h * 0.08, x - h * 0.25, baseY);
    ctx.lineTo(x + h * 0.25, baseY);
    ctx.bezierCurveTo(x + h * 0.24, baseY - h * 0.08, x + h * 0.17, baseY - h * 0.46, x + h * 0.09, baseY - h * 0.80);
    ctx.quadraticCurveTo(x, baseY - h * 0.89, x - h * 0.09, baseY - h * 0.80);
    ctx.closePath();
    ctx.fill();

    // arm
    ctx.strokeStyle = '#241a12';
    ctx.lineWidth = h * 0.035;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - h * 0.10, baseY - h * 0.72);
    ctx.lineTo(x - h * 0.19 + lean, baseY - h * 0.5);
    ctx.stroke();

    ctx.restore();
  }

  function drawBoatSisters(cx, waterY, t) {
    const bw = H * 0.46;
    const bh = H * 0.09;
    const boatY = waterY + H * 0.012 + sink * H * 0.42;
    const tilt = sink * 0.16;
    const sAlpha = sistersAlpha * Math.max(0, 1 - sink * 1.05);
    const boatAlpha = Math.max(0, 1 - sink * 1.0);

    ctx.save();
    ctx.translate(cx, boatY);
    ctx.rotate(tilt);
    ctx.globalAlpha = boatAlpha;

    // hull
    ctx.fillStyle = '#20160f';
    ctx.beginPath();
    ctx.moveTo(-bw / 2, -bh * 0.15);
    ctx.lineTo(bw / 2, -bh * 0.15);
    ctx.quadraticCurveTo(bw * 0.30, bh * 0.95, 0, bh * 0.95);
    ctx.quadraticCurveTo(-bw * 0.30, bh * 0.95, -bw / 2, -bh * 0.15);
    ctx.closePath();
    ctx.fill();

    // deck line
    ctx.strokeStyle = 'rgba(214, 186, 145, 0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-bw / 2, -bh * 0.15);
    ctx.lineTo(bw / 2, -bh * 0.15);
    ctx.stroke();

    const deckY = -bh * 0.15;
    const h = H * 0.25;
    const lx = -bw * 0.13;
    const rx = bw * 0.13;

    if (sAlpha > 0.01) {
      drawSisterSilhouette(lx, deckY, h, sAlpha, -h * 0.02);
      drawSisterSilhouette(rx, deckY, h * 1.05, sAlpha, h * 0.02);

      // holding hands
      ctx.save();
      ctx.globalAlpha = sAlpha;
      ctx.strokeStyle = '#241a12';
      ctx.lineWidth = h * 0.028;
      ctx.beginPath();
      ctx.moveTo(lx + h * 0.11, deckY - h * 0.58);
      ctx.quadraticCurveTo(0, deckY - h * 0.62, rx - h * 0.11, deckY - h * 0.58);
      ctx.stroke();
      ctx.restore();
    }

    // lantern at the bow
    const lx2 = bw * 0.42;
    const ly2 = deckY - bh * 0.25;
    const lg = ctx.createRadialGradient(lx2, ly2, 0, lx2, ly2, H * 0.05);
    lg.addColorStop(0, 'rgba(255,220,150,0.95)');
    lg.addColorStop(1, 'rgba(255,190,110,0)');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.arc(lx2, ly2, H * 0.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd79a';
    ctx.fillRect(lx2 - 3, ly2 - 5, 6, 10);

    // warm aura as heat rises
    if (heat > 0.05) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(0, deckY - h * 0.5, 0, 0, deckY - h * 0.5, bw * 0.8);
      g.addColorStop(0, `rgba(255,170,80,${0.24 * heat})`);
      g.addColorStop(1, 'rgba(255,120,40,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, deckY - h * 0.5, bw * 0.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();

    // water rising over the sinking boat
    if (sink > 0.01) {
      ctx.save();
      ctx.fillStyle = `rgba(228, 208, 172, ${0.6 * sink})`;
      ctx.fillRect(0, waterY, W, H - waterY);
      ctx.restore();
    }
  }

  function drawImpacts() {
    for (const im of impacts) {
      const a = Math.max(0, 1 - im.life / im.maxLife);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(im.x, im.y, 0, im.x, im.y, im.r);
      g.addColorStop(0, `rgba(255,255,244,${0.95 * a})`);
      g.addColorStop(0.3, `rgba(255,214,120,${0.7 * a})`);
      g.addColorStop(1, 'rgba(255,140,40,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(im.x, im.y, im.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // 애도 장면: 침몰한 자리에 참여자의 얼굴이 나타난다.
  function drawFaceReflection(cx, waterY) {
    const positions = [
      { x: cx - H * 0.075, y: waterY + H * 0.015, r: H * 0.045 },
      { x: cx + H * 0.075, y: waterY + H * 0.015, r: H * 0.045 },
    ];
    ctx.save();
    for (let i = 0; i < 2; i++) {
      const p = positions[i];
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 2.2);
      g.addColorStop(0, 'rgba(255,250,235,0.55)');
      g.addColorStop(0.6, 'rgba(246,232,208,0.18)');
      g.addColorStop(1, 'rgba(246,232,208,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 2.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.clip();
      const img = faceImages[i];
      if (img && img.complete && img.naturalWidth) {
        ctx.globalAlpha = 0.9;
        ctx.drawImage(img, p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
      } else {
        ctx.globalAlpha = 0.95;
        ctx.fillStyle = '#241a12';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffcf8a';
        ctx.font = `600 ${Math.round(p.r * 0.95)}px "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText((names[i] || '?').slice(0, 1), p.x, p.y);
      }
      ctx.restore();

      ctx.strokeStyle = 'rgba(255, 220, 170, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function draw(t) {
    const waterY = H * 0.69;
    const cx = W * 0.5;

    // light-filled sky
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#f9f4ea');
    sky.addColorStop(0.5, '#f1e4cd');
    sky.addColorStop(0.66, '#e8d5b4');
    sky.addColorStop(1, '#d0b891');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // large warm glow behind the boat
    const glow = ctx.createRadialGradient(cx, H * 0.52, 0, cx, H * 0.52, H * 0.85);
    glow.addColorStop(0, 'rgba(255,249,228,0.95)');
    glow.addColorStop(0.4, 'rgba(255,236,196,0.45)');
    glow.addColorStop(1, 'rgba(255,226,170,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // water
    const water = ctx.createLinearGradient(0, waterY, 0, H);
    water.addColorStop(0, '#e7d3ae');
    water.addColorStop(1, '#b38c60');
    ctx.fillStyle = water;
    ctx.fillRect(0, waterY, W, H - waterY);

    // shimmer
    for (let i = 0; i < 22; i++) {
      const y = waterY + (i / 22) * (H - waterY);
      ctx.strokeStyle = `rgba(110, 82, 52, ${0.03 + (i / 22) * 0.045})`;
      ctx.beginPath();
      for (let x = 0; x <= W; x += 30) {
        const yy = y + Math.sin(x * 0.011 + t * 0.5 + i) * 1.8;
        if (x === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }

    // dust motes
    for (const s of stars) {
      ctx.globalAlpha = 0.06 * (0.5 + 0.5 * Math.sin(t * 1.2 + s.p));
      ctx.fillStyle = '#6b4a2c';
      ctx.fillRect(s.x, s.y, s.r, s.r);
    }
    ctx.globalAlpha = 1;

    // boat + sisters
    drawBoatSisters(cx, waterY, t);

    // impact flashes
    drawImpacts();

    // falling words / sparks
    drawParticles();

    // mourning faces
    if (phase === 'MOURNING') drawFaceReflection(cx, waterY);

    // soft vignette
    const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, H * 1.05);
    vg.addColorStop(0, 'rgba(40, 28, 16, 0)');
    vg.addColorStop(1, 'rgba(40, 28, 16, 0.32)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  }

  // ---------- drawing: fragment scene ----------
  function drawFragmentScene() {
    const w = 1400, h = 700;

    // sky
    const g = fctx.createLinearGradient(0, 0, 0, h * 0.55);
    g.addColorStop(0, '#0a1020');
    g.addColorStop(1, '#151c2d');
    fctx.fillStyle = g;
    fctx.fillRect(0, 0, w, h);

    // moon
    const mx = 1140, my = 120;
    const mg = fctx.createRadialGradient(mx, my, 0, mx, my, 90);
    mg.addColorStop(0, 'rgba(225,232,248,0.85)');
    mg.addColorStop(0.35, 'rgba(225,232,248,0.35)');
    mg.addColorStop(1, 'rgba(225,232,248,0)');
    fctx.fillStyle = mg;
    fctx.beginPath();
    fctx.arc(mx, my, 90, 0, Math.PI * 2);
    fctx.fill();
    fctx.fillStyle = 'rgba(235,240,250,0.9)';
    fctx.beginPath();
    fctx.arc(mx, my, 26, 0, Math.PI * 2);
    fctx.fill();

    // river
    const wg = fctx.createLinearGradient(0, h * 0.55, 0, h);
    wg.addColorStop(0, '#0c1422');
    wg.addColorStop(1, '#05080f');
    fctx.fillStyle = wg;
    fctx.fillRect(0, h * 0.55, w, h * 0.45);

    // ground / path
    fctx.fillStyle = '#0a0f18';
    fctx.beginPath();
    fctx.moveTo(0, 500);
    fctx.quadraticCurveTo(500, 470, 900, 505);
    fctx.quadraticCurveTo(1150, 525, 1400, 500);
    fctx.lineTo(1400, 560);
    fctx.lineTo(0, 560);
    fctx.closePath();
    fctx.fill();

    // path lit by lantern
    fctx.save();
    fctx.strokeStyle = 'rgba(255,190,110,0.16)';
    fctx.lineWidth = 4;
    fctx.setLineDash([8, 14]);
    fctx.beginPath();
    fctx.moveTo(830, 500);
    fctx.quadraticCurveTo(980, 512, 1100, 505);
    fctx.stroke();
    fctx.restore();

    // figures
    const fig = (x, baseY, hh, color) => {
      const headR = hh * 0.09;
      fctx.fillStyle = color;
      fctx.beginPath();
      fctx.arc(x, baseY - hh + headR, headR, 0, Math.PI * 2);
      fctx.fill();
      fctx.beginPath();
      fctx.moveTo(x - hh * 0.09, baseY - hh + headR * 2.0);
      fctx.lineTo(x + hh * 0.09, baseY - hh + headR * 2.0);
      fctx.lineTo(x + hh * 0.15, baseY);
      fctx.lineTo(x - hh * 0.15, baseY);
      fctx.closePath();
      fctx.fill();
    };

    fig(600, 500, 210, '#05070c');
    fig(720, 505, 205, '#05070c');

    // lantern (held by right woman)
    fctx.strokeStyle = '#070a10';
    fctx.lineWidth = 6;
    fctx.beginPath();
    fctx.moveTo(760, 360);
    fctx.lineTo(806, 400);
    fctx.stroke();

    // lantern glow
    const lg = fctx.createRadialGradient(812, 428, 0, 812, 428, 190);
    lg.addColorStop(0, 'rgba(255,205,130,0.95)');
    lg.addColorStop(0.35, 'rgba(255,178,90,0.38)');
    lg.addColorStop(1, 'rgba(255,150,60,0)');
    fctx.fillStyle = lg;
    fctx.beginPath();
    fctx.arc(812, 428, 190, 0, Math.PI * 2);
    fctx.fill();

    // lantern box
    fctx.fillStyle = '#ffd28a';
    fctx.fillRect(800, 414, 24, 28);
    fctx.fillStyle = 'rgba(120,80,30,0.6)';
    fctx.fillRect(800, 424, 24, 4);

    // child (outside default crop — revealed later)
    fig(1140, 520, 112, '#05070c');
    fctx.strokeStyle = '#05070c';
    fctx.lineWidth = 9;
    fctx.beginPath();
    fctx.moveTo(1140, 458);
    fctx.lineTo(1100, 440);
    fctx.stroke();

    // house
    fctx.fillStyle = '#080b12';
    fctx.fillRect(1290, 400, 100, 100);
    fctx.beginPath();
    fctx.moveTo(1275, 402);
    fctx.lineTo(1340, 360);
    fctx.lineTo(1405, 402);
    fctx.closePath();
    fctx.fill();
    fctx.fillStyle = 'rgba(255,190,110,0.85)';
    fctx.fillRect(1330, 432, 18, 18);

    // vignette
    const vg = fctx.createRadialGradient(w / 2, h / 2, h * 0.2, w / 2, h / 2, h * 0.9);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.62)');
    fctx.fillStyle = vg;
    fctx.fillRect(0, 0, w, h);

    // grain
    for (let i = 0; i < 1400; i++) {
      const x = Math.random() * w;
      const y = Math.random() * h;
      const a = Math.random() * 0.05;
      fctx.fillStyle = `rgba(255,255,255,${a})`;
      fctx.fillRect(x, y, 1, 1);
    }
  }

  // ---------- fragment transform ----------
  function applyFragTransform() {
    fragCanvas.style.transform = `translate(-50%, -50%) scale(${fragScale})`;
  }

  function revealFragment() {
    fragmentWindow.classList.remove('dead');
    fragmentWindow.classList.add('revealing');
    const vw = Math.min(880, window.innerWidth * 0.92);
    const vh = vw / 2;
    fragViewport.style.width = vw + 'px';
    fragViewport.style.height = vh + 'px';
    fragScale = vw / 1400;
    applyFragTransform();
    commentLayer.classList.add('hidden');
    commentLayer.innerHTML = '';
    revEl.innerHTML =
      '<p>그들이 든 것은, 길을 비추던 등불이었습니다.</p>' +
      '<p>아이는, 길을 잃었을 뿐이었습니다.</p>' +
      '<p class="dim">맥락은 늘, 프레임 밖에 있었습니다.</p>';
    revEl.classList.remove('hidden');
  }

  // ---------- prologue ----------
  function showPrologue() {
    prologue.classList.remove('hidden');
    prologueText.innerHTML = '';
    const lines = [
      ['옛날, 한 마을에 두 자매가 있었다.', 0.4],
      ['사또는 죽은 자매의 혼을 보았다.', 4.2],
      ['보고서야, 진실을 알았다.', 7.4],
      ['그때는, 보는 것이 진실이었다.', 10.9],
    ];
    for (const [text, delay] of lines) {
      const p = document.createElement('p');
      p.textContent = text;
      p.style.animationDelay = delay + 's';
      prologueText.appendChild(p);
    }
    const last = document.createElement('p');
    last.textContent = '…지금은, 보는 것이 진실이 아니다.';
    last.className = 'last';
    last.style.animationDelay = '14.4s';
    prologueText.appendChild(last);
  }

  // ---------- interactions ----------
  function addCommentCard(text, opts = {}) {
    if (!commentLayer) return;
    const mine = !!opts.mine;
    const idx = mine ? (commentSeq % 2) : -1;
    const name = mine ? names[idx] : (opts.name || '익명');
    const card = document.createElement('div');
    card.className = 'commentCard' + (mine ? ' mine' : '');

    let avatar;
    if (mine && faceAvatars[idx]) {
      avatar = '<img src="' + faceAvatars[idx] + '" alt="" />';
    } else if (mine) {
      avatar = esc((name || '?').slice(0, 1));
    } else {
      avatar = '?';
    }

    card.innerHTML =
      '<div class="avatar">' + avatar + '</div>' +
      '<div><div class="who">' + esc(name) + '</div>' +
      '<div class="body">' + esc(text) + '</div></div>';
    commentLayer.appendChild(card);
    while (commentLayer.children.length > 70) {
      commentLayer.removeChild(commentLayer.firstChild);
    }
    commentLayer.scrollTop = commentLayer.scrollHeight;
    if (mine) commentSeq++;
  }

  function addAmbientComment() {
    const text = AMBIENT_COMMENTS[Math.floor(Math.random() * AMBIENT_COMMENTS.length)];
    addCommentCard(text, { mine: false, name: '익명' });
  }

  function peekOriginal() {
    truthBtn.classList.add('hidden');
    commentLayer.classList.add('peek');
    say('원본이 잠시 드러났습니다.', 1800);
    setTimeout(() => {
      commentLayer.classList.remove('peek');
      if (phase === 'ENGAGE' || phase === 'SPREAD') {
        for (let i = 0; i < 6; i++) addAmbientComment();
        say('다시 가려졌습니다.', 2000);
      }
    }, 1600);
  }

  function sendComment() {
    if (!started) return;
    if (!['FRAGMENT', 'ENGAGE', 'SPREAD', 'MOURNING'].includes(phase)) return;
    const val = input.value.trim();
    if (!val) return;
    input.value = '';
    commentCount++;
    engagement += 1.4;
    viewers += 500 + Math.random() * 2500;
    addCommentCard(val, { mine: true });
    spawnComment(val);
    if (phase === 'MOURNING') {
      spokeDuringMourning = true;
    } else {
      say('댓글이 등록되었습니다.', 1600);
    }
  }

  function doShare() {
    if (!started || shared) return;
    if (!['ENGAGE', 'SPREAD', 'MOURNING'].includes(phase)) return;
    shared = true;
    engagement += 3;
    viewers += 12000;
    burstWords(40);
    addImpact(W * 0.5, H * 0.56, true);
    say('퍼뜨렸습니다.', 1800);
  }

  sendBtn.addEventListener('click', sendComment);
  shareBtn.addEventListener('click', doShare);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      sendComment();
    }
  });
  commentBar.addEventListener('click', () => input.focus());

  truthBtn.addEventListener('click', peekOriginal);

  // ---------- phases ----------
  function enterPhase(p) {
    if (p === 'PROLOGUE') {
      showPrologue();
    } else if (p === 'FRAGMENT') {
      prologue.classList.add('hidden');
      fragmentWindow.classList.remove('hidden');
      commentBar.classList.remove('hidden');
      commentLayer.classList.remove('hidden');
      commentLayer.innerHTML = '';
      say(names[0] + '님, ' + names[1] + '님. 오늘의 장면입니다.', 4400);
      setTimeout(() => { try { input.focus(); } catch (e) {} }, 300);
    } else if (p === 'ENGAGE') {
      say('두 사람 모두, 말하거나 댓글을 남겨 보세요.', 4400);
    } else if (p === 'SPREAD') {
      say('반응이 많습니다. 더 알고 싶으신가요?', 4400);
      truthBtn.classList.remove('hidden');
    } else if (p === 'DEATH') {
      truthBtn.classList.add('hidden');
      fragmentWindow.classList.add('dead');
      say('…', 2600);
    } else if (p === 'REVEAL') {
      commentBar.classList.add('hidden');
      revealFragment();
    } else if (p === 'MOURNING') {
      commentBar.classList.remove('hidden');
      fragmentWindow.style.animation = 'none';
      fragmentWindow.classList.add('faded');
      twistEl.innerHTML =
        '<p>자매의 이름은,</p>' +
        '<p class="names">' + esc(sisterNames[0]) + ' · ' + esc(sisterNames[1]) + '</p>' +
        '<p class="dim">' + (hasPrev ? '그들은, 이전의 관객이었습니다.' : '그들은, 오래전의 자매였습니다.') + '</p>';
      twistEl.classList.remove('hidden');
      say('이제, 침묵해 주세요.', 6000);
      for (let i = 0; i < 14; i++) spawnPetal();
      setTimeout(() => {
        if (phase !== 'MOURNING') return;
        twistEl.innerHTML =
          '<p class="next">당신들은 방금,</p>' +
          '<p class="next">가해자였습니다.</p>' +
          '<p class="next">이제, 자매가 됩니다.</p>' +
          '<p class="names next-names">' + esc(names[0]) + ' · ' + esc(names[1]) + '</p>';
      }, 2600);
    } else if (p === 'ENDING') {
      showEnding();
    }
  }

  // ---------- ending ----------
  function showEnding() {
    ended = true;
    twistEl.classList.add('hidden');

    // 이번 참여자를 다음 체험의 자매로 남긴다.
    try {
      localStorage.setItem('seol.prevPair', JSON.stringify([names[0], names[1]]));
      localStorage.setItem('seol.cycle', String(cycle));
    } catch (e) { /* ignore */ }

    const ending = shared ? 'C' : (spokeDuringMourning ? 'B' : 'A');
    const s0 = esc(sisterNames[0]);
    const s1 = esc(sisterNames[1]);
    const n0 = esc(names[0]);
    const n1 = esc(names[1]);

    let html = '';
    if (ending === 'A') {
      html =
        '<p>불꽃이 꺼졌습니다.</p>' +
        '<p>' + s0 + ' · ' + s1 + '</p>' +
        '<p>이제, 쉬었습니다.</p>' +
        '<p class="dim">…3초 뒤, 광고가 시작됩니다.</p>';
    } else if (ending === 'B') {
      html =
        '<p>영구 LIVE</p>' +
        '<p>' + s0 + ' · ' + s1 + '</p>' +
        '<p>오늘도, 내일도 떨어집니다.</p>';
    } else {
      html =
        '<p>' + s0 + ' · ' + s1 + ' 챌린지</p>' +
        '<p>사람들이 같은 장면을 다시 찍습니다.</p>';
    }
    html += '<p class="dim">제 ' + cycle + '번째 밤 · 다음 자매: ' + n0 + ' · ' + n1 + '</p>';
    html += '<button id="restartBtn">다시 시작</button>';

    endingEl.innerHTML = '<div class="endingInner">' + html + '</div>';
    endingEl.classList.remove('hidden');

    const restart = document.getElementById('restartBtn');
    if (restart) restart.addEventListener('click', () => location.reload());

    if (ending === 'A') {
      setTimeout(() => {
        const inner = endingEl.querySelector('.endingInner');
        if (inner) {
          inner.insertAdjacentHTML('beforeend', '<p class="ad">이 낙화는 ○○장작이 후원합니다.</p>');
        }
      }, 3000);
    }

    // stop devices
    try {
      if (mediaStream) mediaStream.getTracks().forEach((tr) => tr.stop());
      if (video.srcObject) video.srcObject.getTracks().forEach((tr) => tr.stop());
      if (audioCtx) audioCtx.close();
    } catch (e) { /* ignore */ }
  }

  // ---------- update ----------
  function update(dt) {
    elapsed += dt;

    const p = PHASE_AT(elapsed);
    if (p !== phase) {
      phase = p;
      enterPhase(p);
    }

    readMic(dt);

    // heat target
    let target = 0;
    if (phase === 'FRAGMENT') target = 0.12;
    else if (phase === 'ENGAGE' || phase === 'SPREAD') {
      target = clamp(0.22 + engagement * 0.06 + lean * 0.10, 0, 1);
    } else if (phase === 'MOURNING') {
      target = spokeDuringMourning ? 0.75 : 0;
    }
    const rate = phase === 'DEATH' ? 2.6 : 1.3;
    heat = lerp(heat, target, clamp(dt * rate, 0, 1));

    // engagement growth
    if (phase === 'ENGAGE' || phase === 'SPREAD') {
      if (micActive) engagement += dt * 0.8;
      engagement += dt * 0.02;
      viewers += dt * (24 + engagement * 30);
      viewers = Math.min(viewers, 128000);
    }

    // 카메라 얼굴 캡처 (댓글 아바타 / 마지막 자매 얼굴)
    if (camReady) {
      avatarTimer += dt;
      if (avatarTimer > 1.0) {
        avatarTimer = 0;
        captureFaces();
      }
    }

    // sisters fade
    const sTarget = (phase === 'DEATH' || phase === 'REVEAL' || phase === 'MOURNING' || phase === 'ENDING')
      ? 0
      : (1 - heat * 0.25);
    sistersAlpha = lerp(sistersAlpha, sTarget, clamp(dt * 1.4, 0, 1));

    // boat sinks, then disappears
    if (phase === 'ENGAGE' || phase === 'SPREAD') {
      sink = Math.max(sink, Math.min(0.30, heat * 0.32));
    } else if (phase === 'DEATH') {
      sink = Math.min(1, sink + dt * 0.085);
    } else if (phase === 'REVEAL' || phase === 'MOURNING' || phase === 'ENDING') {
      sink = 1;
    }

    // falling words from voice / comments
    if (phase === 'ENGAGE' || phase === 'SPREAD') {
      ambientTimer += dt;
      if (ambientTimer > 0.16) {
        ambientTimer = 0;
        spawnAmbientWord();
      }
      ambientCommentTimer += dt;
      if (ambientCommentTimer > 0.7) {
        ambientCommentTimer = 0;
        addAmbientComment();
      }
      if (micActive) {
        wordTimer += dt;
        if (wordTimer > 0.1) {
          wordTimer = 0;
          spawnSpeechWord();
        }
      }
    }
    if (phase === 'MOURNING') {
      if (micActive) {
        wordTimer += dt;
        if (wordTimer > 0.12) {
          wordTimer = 0;
          spawnSpeechWord();
        }
      }
      if (Math.random() < 0.05) spawnPetal();
      if (Math.random() < 0.03) spawnName();
    }

    updateParticles(dt);

    // HUD
    viewersEl.textContent = '시청자 ' + fmtNum(viewers) + '명';
    micFill.style.width = (micLevel * 100).toFixed(0) + '%';

    const rem = Math.max(0, DURATION - elapsed);
    timerEl.textContent = fmtTime(rem);
  }

  // ---------- loop ----------
  function loop(now) {
    if (!started || ended) return;
    const dt = Math.min(0.05, (now - lastT) / 1000 || 0);
    lastT = now;
    update(dt);
    draw(now / 1000);
    rafId = requestAnimationFrame(loop);
  }

  // ---------- start ----------
  async function startExperience() {
    const n1 = name1El.value.trim();
    const n2 = name2El.value.trim();
    if (!n1 || !n2) {
      permMsg.textContent = '두 사람의 이름을 모두 적어 주세요.';
      return;
    }
    names[0] = n1.slice(0, 8);
    names[1] = n2.slice(0, 8);

    // 이전 관객의 이름 = 이번 체험의 자매
    hasPrev = false;
    try {
      const raw = localStorage.getItem('seol.prevPair');
      if (raw) {
        const p = JSON.parse(raw);
        if (Array.isArray(p) && p.length >= 2 && p[0] && p[1]) {
          sisterNames = [String(p[0]).slice(0, 8), String(p[1]).slice(0, 8)];
          hasPrev = true;
        }
      }
      cycle = (parseInt(localStorage.getItem('seol.cycle') || '0', 10) || 0) + 1;
    } catch (e) { /* ignore */ }

    startBtn.disabled = true;
    permMsg.textContent = '카메라와 마이크를 준비하는 중…';

    // 권한 응답이 없어도 체험이 멈추지 않도록 최대 4초만 기다린다.
    await Promise.race([
      initDevices(),
      new Promise((res) => setTimeout(res, 4000)),
    ]);

    if (!micReady && !camReady) {
      permMsg.textContent = '장치를 사용할 수 없어 마우스와 키보드로만 진행합니다.';
    } else if (!micReady) {
      permMsg.textContent = '마이크를 사용할 수 없습니다. 마우스와 키보드로 진행합니다.';
    } else if (!camReady) {
      permMsg.textContent = '카메라를 사용할 수 없습니다. 계속 진행합니다.';
    }

    // brief pause so the message is readable
    await new Promise((res) => setTimeout(res, 650));

    gate.classList.add('hidden');
    hud.classList.remove('hidden');
    timerEl.textContent = fmtTime(DURATION);

    started = true;
    elapsed = 0;
    lastT = performance.now();
    phase = 'GATE';
    rafId = requestAnimationFrame(loop);
  }

  startBtn.addEventListener('click', startExperience);
  startBtn.textContent = '입장하기';
  startBtn.disabled = false;
  [name1El, name2El].forEach((el) => {
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        startExperience();
      }
    });
  });

  // ---------- debug (프로토타입 검증용) ----------
  window.__guseol = {
    state: () => ({ elapsed, phase, heat, viewers, commentCount, shared, spokeDuringMourning, sistersAlpha }),
    warp: (s) => { elapsed = Math.max(0, Math.min(DURATION - 0.2, elapsed + s)); },
    warpTo: (s) => { elapsed = Math.max(0, Math.min(DURATION - 0.2, s)); },
    force: (opts) => {
      if (opts && 'shared' in opts) shared = !!opts.shared;
      if (opts && 'spoke' in opts) spokeDuringMourning = !!opts.spoke;
    },
  };

  // ---------- init ----------
  drawFragmentScene();
  applyFragTransform();
})();
