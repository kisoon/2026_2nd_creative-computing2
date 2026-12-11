/* 과일 받기 미니게임 — MediaPipe 손 인식 + 마우스/키보드 대체 조작 */
(function () {
  'use strict';

  const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
  const CDN_ESM = CDN + '/+esm';
  const WASM = CDN + '/wasm';
  const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

  const EMOJIS = ['🍎', '🍊', '🍇', '🍌', '🍓', '🍑', '🍐', '🍉', '🥝', '🍒'];

  // MediaPipe 손 뼈대 연결 정보
  const HAND_CONNECTIONS = [
    [0, 1], [1, 2], [2, 3], [3, 4],
    [0, 5], [5, 6], [6, 7], [7, 8],
    [5, 9], [9, 10], [10, 11], [11, 12],
    [9, 13], [13, 14], [14, 15], [15, 16],
    [13, 17], [17, 18], [18, 19], [19, 20],
    [0, 17],
  ];

  let ui = null;
  let video = null;
  let canvas = null;
  let ctx = null;
  let stage = null;

  let stream = null;
  let camState = 'idle'; // idle | requesting | ready | denied | error
  let camError = '';

  let landmarker = null;
  let handState = 'idle'; // idle | loading | ready | failed

  let running = false;
  let rafId = 0;
  let lastT = 0;
  let elapsed = 0;
  let spawnAcc = 0;
  let spawned = 0;
  let caught = 0;
  let earned = 0;
  let fruits = [];
  let ended = false;
  let finishCb = null;
  let lastVideoTime = -1;

  let W = 0;
  let H = 0;
  let basketSize = 70;
  const basket = { x: 0, y: 0, tx: 0, ty: 0 };
  const mouse = { x: 0, y: 0, seen: -1e9 };
  let handSeenAt = -1e9;
  let lastHand = null;
  let popUntil = -1e9;
  let popText = '';

  function ensureUI() {
    if (ui) return;
    ui = {
      overlay: document.getElementById('mgOverlay'),
      stage: document.getElementById('mgStage'),
      video: document.getElementById('mgVideo'),
      canvas: document.getElementById('mgCanvas'),
      caught: document.getElementById('mgCaught'),
      earned: document.getElementById('mgEarned'),
      msg: document.getElementById('mgCamMsg'),
      retry: document.getElementById('mgCamRetry'),
      hint: document.getElementById('mgHint'),
      cont: document.getElementById('mgContinue'),
      title: document.getElementById('mgTitle'),
    };
    video = ui.video;
    canvas = ui.canvas;
    stage = ui.stage;
    ctx = canvas.getContext('2d');

    ui.cont.addEventListener('click', finish);
    ui.retry.addEventListener('click', retryCamera);

    stage.addEventListener('mousemove', (e) => {
      const rect = stage.getBoundingClientRect();
      mouse.x = e.clientX - rect.left;
      mouse.y = e.clientY - rect.top;
      mouse.seen = performance.now();
    });

    stage.addEventListener('touchmove', (e) => {
      const t = e.touches[0];
      if (!t) return;
      const rect = stage.getBoundingClientRect();
      mouse.x = t.clientX - rect.left;
      mouse.y = t.clientY - rect.top;
      mouse.seen = performance.now();
      e.preventDefault();
    }, { passive: false });

    document.addEventListener('keydown', onKeyDown);

    window.addEventListener('resize', () => {
      if (running) resize();
    });
  }

  function resetState() {
    fruits = [];
    spawned = 0;
    caught = 0;
    earned = 0;
    ended = false;
    elapsed = 0;
    spawnAcc = 0;
    lastT = 0;
    handSeenAt = -1e9;
    lastHand = null;
    mouse.seen = -1e9;
    popUntil = -1e9;
    lastVideoTime = -1;
  }

  function resize() {
    const rect = stage.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    W = Math.max(320, rect.width);
    H = Math.max(240, rect.height);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    basketSize = Math.max(46, Math.min(90, Math.min(W, H) * 0.15));
  }

  function describeCameraError(err) {
    const name = err && err.name;
    if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
      return '카메라 권한이 거부되었습니다. 주소창의 카메라 아이콘 또는 macOS 시스템 설정 → 개인정보 보호 및 보안 → 카메라에서 사용 중인 앱을 허용하세요.';
    }
    if (name === 'TimeoutError') {
      return '카메라 권한 창이 뜨지 않거나 응답이 없습니다. OpenCode 내장 브라우저 대신 Chrome/Safari에서 http://localhost:8000 으로 열어보세요.';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return '카메라 장치를 찾을 수 없습니다.';
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return '다른 앱이 카메라를 사용 중입니다.';
    }
    return '카메라를 열 수 없습니다: ' + ((err && err.message) || name || '알 수 없는 오류');
  }

  // 시작 화면의 카메라 테스트 버튼용
  async function testCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return { ok: false, msg: '이 브라우저에서는 카메라 API를 사용할 수 없습니다. Chrome 또는 Safari에서 열어보세요.' };
    }
    if (camState === 'ready') {
      return { ok: true, msg: '카메라가 이미 연결되어 있습니다.' };
    }

    let timeoutId;
    const timeout = new Promise((_, reject) => {
      timeoutId = setTimeout(() => reject(Object.assign(new Error('camera timeout'), { name: 'TimeoutError' })), 12000);
    });

    try {
      const s = await Promise.race([
        navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 } }, audio: false }),
        timeout,
      ]);
      clearTimeout(timeoutId);
      s.getTracks().forEach((t) => t.stop());
      return { ok: true, msg: '카메라가 정상적으로 연결되었습니다. 이제 미니게임에서 손을 인식할 수 있습니다.' };
    } catch (err) {
      clearTimeout(timeoutId);
      console.warn('[Minigame] camera test failed:', err);
      return { ok: false, msg: describeCameraError(err) };
    }
  }

  // ---------- camera ----------
  let camToken = 0;

  async function startCamera() {
    if (camState === 'requesting' || camState === 'ready') return;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      camState = 'error';
      camError = '이 브라우저에서는 카메라 API를 사용할 수 없습니다.';
      updateMsg();
      return;
    }

    const token = ++camToken;
    camState = 'requesting';
    camError = '';
    updateMsg();

    // 브라우저가 권한 상태를 알려주면 참고만 하고, 실제 요청은 항상 시도한다.
    // (권한이 'denied'면 프롬프트 없이 즉시 거부될 수 있다)
    try {
      const perm = await navigator.permissions.query({ name: 'camera' });
      if (token !== camToken) return;
      if (perm.state === 'denied') {
        camError = '브라우저가 카메라를 차단하고 있습니다.';
      }
    } catch (e) {
      // permissions API 미지원 브라우저는 무시
    }

    const request = navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
      audio: false,
    });

    let timeoutId;
    const timeout = new Promise((_, reject) => {
      timeoutId = setTimeout(() => reject(Object.assign(new Error('camera timeout'), { name: 'TimeoutError' })), 12000);
    });

    try {
      stream = await Promise.race([request, timeout]);
      clearTimeout(timeoutId);
      if (token !== camToken) {
        stream.getTracks().forEach((t) => t.stop());
        stream = null;
        return;
      }
      video.srcObject = stream;
      await video.play().catch(() => {});
      camState = 'ready';
      loadHand();
    } catch (err) {
      clearTimeout(timeoutId);
      // 늦게 도착한 스트림 정리
      request.then((s) => { if (token !== camToken) s.getTracks().forEach((t) => t.stop()); }).catch(() => {});
      if (token !== camToken) return;

      const name = err && err.name;
      if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
        camState = 'denied';
      } else {
        camState = 'error';
      }
      camError = describeCameraError(err);
      console.warn('[Minigame] camera unavailable:', err);
    }
    updateMsg();
  }

  function retryCamera() {
    if (!running) return;
    if (camState === 'ready') {
      // 손 인식만 다시 시도
      if (handState === 'failed') {
        handState = 'idle';
        landmarker = null;
        loadHand();
      }
      return;
    }
    stopStream();
    camState = 'idle';
    startCamera();
  }

  function stopStream() {
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }
    video.srcObject = null;
  }

  async function loadHand() {
    if (handState === 'loading' || handState === 'ready') return;
    handState = 'loading';
    updateMsg();

    try {
      let vision;
      try {
        vision = await import(CDN);
      } catch (e1) {
        vision = await import(CDN_ESM);
      }

      const fileset = await vision.FilesetResolver.forVisionTasks(WASM);
      const options = {
        baseOptions: { modelAssetPath: MODEL, delegate: 'GPU' },
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.4,
        minHandPresenceConfidence: 0.4,
        minTrackingConfidence: 0.4,
      };

      let lm;
      try {
        lm = await vision.HandLandmarker.createFromOptions(fileset, options);
      } catch (e) {
        options.baseOptions.delegate = 'CPU';
        lm = await vision.HandLandmarker.createFromOptions(fileset, options);
      }

      landmarker = lm;
      handState = 'ready';
    } catch (err) {
      console.warn('[Minigame] hand tracking unavailable:', err);
      handState = 'failed';
    }
    updateMsg();
  }

  function updateMsg() {
    if (!ui) return;

    let text;
    let canRetry = false;

    if (camState === 'denied') {
      text = '카메라 권한이 필요합니다. 브라우저 주소창의 카메라 아이콘 또는 시스템 설정에서 허용한 뒤 다시 시도하세요.';
      canRetry = true;
    } else if (camState === 'error') {
      text = camError || '카메라를 열 수 없습니다.';
      canRetry = true;
    } else if (camState === 'requesting') {
      text = '카메라 권한을 요청하는 중...';
    } else if (camState === 'ready') {
      if (handState === 'loading') text = '손 인식 모델을 불러오는 중... (마우스로도 조작 가능)';
      else if (handState === 'ready') text = '손을 카메라에 보여 과일을 받아보세요!';
      else if (handState === 'failed') {
        text = '손 인식 모델을 불러오지 못했습니다. 마우스/키보드로 조작하세요.';
        canRetry = true;
      } else text = '카메라 화면에서 손을 인식합니다.';
    } else {
      text = '카메라 준비 중...';
    }

    ui.msg.textContent = text;
    ui.retry.classList.toggle('hidden', !canRetry);
  }

  function updateHud() {
    if (!ui) return;
    ui.caught.textContent = caught;
    ui.earned.textContent = earned.toLocaleString();
  }

  // ---------- hand tracking ----------
  function videoRect() {
    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 480;
    const scale = Math.min(W / vw, H / vh);
    const w = vw * scale;
    const h = vh * scale;
    return { x: (W - w) / 2, y: (H - h) / 2, w, h };
  }

  function landmarkToScreen(lm, rect) {
    // 영상은 좌우 반전되어 표시되므로 x를 뒤집는다
    return {
      x: rect.x + (1 - lm.x) * rect.w,
      y: rect.y + lm.y * rect.h,
    };
  }

  function detectHand(now) {
    if (camState !== 'ready' || handState !== 'ready' || !landmarker) return;
    if (!video || video.readyState < 2) return;
    if (video.currentTime === lastVideoTime) return;
    lastVideoTime = video.currentTime;

    let result;
    try {
      result = landmarker.detectForVideo(video, now);
    } catch (e) {
      return;
    }

    const lm = result && result.landmarks && result.landmarks[0];
    if (!lm) {
      lastHand = null;
      return;
    }

    handSeenAt = now;
    lastHand = lm;

    // 손바닥 중앙 + 검지/중지 끝을 평균 내어 바구니 위치로 사용
    const pts = [lm[8], lm[12], lm[9], lm[0]];
    let sx = 0;
    let sy = 0;
    for (const p of pts) {
      sx += p.x;
      sy += p.y;
    }
    sx /= pts.length;
    sy /= pts.length;

    const rect = videoRect();
    basket.tx = rect.x + (1 - sx) * rect.w;
    basket.ty = rect.y + sy * rect.h;
  }

  function updateControl(now) {
    detectHand(now);

    // 손이 최근에 감지되지 않았다면 마우스/터치를 따른다
    if (now - handSeenAt > 700 && mouse.seen > handSeenAt) {
      basket.tx = mouse.x;
      basket.ty = mouse.y;
    }

    basket.tx = Math.max(0, Math.min(W, basket.tx));
    basket.ty = Math.max(0, Math.min(H, basket.ty));

    basket.x += (basket.tx - basket.x) * 0.3;
    basket.y += (basket.ty - basket.y) * 0.3;
  }

  function onKeyDown(e) {
    if (!running) return;
    const now = performance.now();
    if (now - handSeenAt < 700) return; // 손 인식 중이면 키보드 무시

    const step = 50;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    let moved = true;

    if (k === 'ArrowLeft' || k === 'a') basket.tx -= step;
    else if (k === 'ArrowRight' || k === 'd') basket.tx += step;
    else if (k === 'ArrowUp' || k === 'w') basket.ty -= step;
    else if (k === 'ArrowDown' || k === 's') basket.ty += step;
    else moved = false;

    if (moved) {
      e.preventDefault();
      basket.tx = Math.max(0, Math.min(W, basket.tx));
      basket.ty = Math.max(0, Math.min(H, basket.ty));
    }
  }

  // ---------- fruits ----------
  function spawnFruit() {
    fruits.push({
      x: W * (0.12 + Math.random() * 0.76),
      y: -50,
      vy: H * 0.28 + Math.random() * (H * 0.18),
      size: Math.max(26, Math.min(46, W * 0.045)),
      emoji: EMOJIS[Math.floor(Math.random() * EMOJIS.length)],
      wob: Math.random() * 6.28,
    });
    spawned++;
    updateHud();
  }

  function updateFruits(dt) {
    for (let i = fruits.length - 1; i >= 0; i--) {
      const f = fruits[i];
      f.y += f.vy * dt;
      f.x += Math.sin(elapsed * 2.2 + f.wob) * 18 * dt;

      if (!ended && Math.hypot(f.x - basket.x, f.y - basket.y) < basketSize * 0.85) {
        caught++;
        earned += 100;
        popText = '+100원';
        popUntil = elapsed;
        fruits.splice(i, 1);
        updateHud();
        continue;
      }

      if (f.y > H + 60) fruits.splice(i, 1);
    }
  }

  function finishPlay() {
    ended = true;
    ui.hint.textContent = `미니게임 종료! 과일 ${caught}개를 받아 ${earned.toLocaleString()}원을 획득했습니다.`;
    ui.cont.classList.remove('hidden');
  }

  // ---------- drawing ----------
  function draw() {
    ctx.clearRect(0, 0, W, H);

    const emojiFont = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

    // 손 뼈대
    if (lastHand && performance.now() - handSeenAt < 600) {
      const rect = videoRect();
      const pts = lastHand.map((lm) => landmarkToScreen(lm, rect));

      ctx.save();
      ctx.strokeStyle = 'rgba(34, 197, 94, .85)';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      for (const [a, b] of HAND_CONNECTIONS) {
        ctx.beginPath();
        ctx.moveTo(pts[a].x, pts[a].y);
        ctx.lineTo(pts[b].x, pts[b].y);
        ctx.stroke();
      }
      ctx.fillStyle = '#22c55e';
      for (const p of pts) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 바구니
    ctx.save();
    ctx.font = `${basketSize * 2}px ${emojiFont}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🧺', basket.x, basket.y);
    ctx.restore();

    // 과일
    for (const f of fruits) {
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(Math.sin(elapsed * 2 + f.wob) * 0.15);
      ctx.font = `${f.size}px ${emojiFont}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(f.emoji, 0, 0);
      ctx.restore();
    }

    // +100원 표시
    const age = elapsed - popUntil;
    if (age >= 0 && age < 0.8) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - age / 0.8);
      ctx.fillStyle = '#22c55e';
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(popText, basket.x, basket.y - basketSize - age * 40);
      ctx.restore();
    }
  }

  // ---------- loop ----------
  function loop(t) {
    if (!running) return;
    if (!lastT) lastT = t;
    let dt = (t - lastT) / 1000;
    lastT = t;
    if (dt > 0.05) dt = 0.05;
    elapsed += dt;

    updateControl(t);

    if (!ended) {
      spawnAcc += dt;
      if (spawned < 10 && spawnAcc >= 1.05) {
        spawnAcc = 0;
        spawnFruit();
      }
      if (spawned >= 10 && fruits.length === 0) finishPlay();
    }

    updateFruits(dt);
    draw();
    rafId = requestAnimationFrame(loop);
  }

  function run(cb, playerName) {
    ensureUI();
    finishCb = cb;
    resetState();

    ui.overlay.classList.remove('hidden');
    ui.cont.classList.add('hidden');
    ui.hint.classList.remove('hidden');
    ui.hint.textContent = '손을 카메라에 보여 과일을 받아보세요. (마우스·방향키로도 조작 가능)';
    ui.title.textContent = (playerName ? playerName + ' — ' : '') + '과일 받기 미니게임';

    resize();
    basket.x = basket.tx = W / 2;
    basket.y = basket.ty = H * 0.76;

    running = true;
    updateHud();
    updateMsg();

    if (camState !== 'ready') startCamera();
    else loadHand();

    rafId = requestAnimationFrame(loop);
  }

  function finish() {
    if (!running) return;
    running = false;
    cancelAnimationFrame(rafId);
    ui.overlay.classList.add('hidden');
    fruits = [];
    lastHand = null;

    const cb = finishCb;
    finishCb = null;
    if (cb) cb(earned);
  }

  window.Minigame = { run, testCamera };
})();
