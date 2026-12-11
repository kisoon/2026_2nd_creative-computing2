/* ============================================================
   실뜨기 — 두 손이 풀어야 한다
   바닐라 JS + ml5.js handPose (CDN). 빌드 시스템 없음.
   PLAYER 1: 주먹을 쥐고 실을 당긴다. (왼쪽 손)
   PLAYER 2: 손을 펴고 손목을 돌려 형태를 맞춘다. (오른쪽 손)
   ============================================================ */
(() => {
  'use strict';

  // ---------- helpers ----------
  const $ = (id) => document.getElementById(id);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const TAU = Math.PI * 2;
  const DEG = 180 / Math.PI;

  const CONFIG = {
    duration: 240,        // 4분
    holdTime: 1.2,        // 정확한 동작을 유지해야 하는 시간(초)
    mismatchTime: 1.5,    // 어긋난 동작이 지속되면 페널티(초)
    penaltyTime: 20,      // 페널티로 잃는 시간(초)
    penaltyCooldown: 2500,// 페널티 재적용 방지(ms)
    knots: [
      { name: '첫째 매듭', steps: 3 },
      { name: '둘째 매듭', steps: 3 },
      { name: '셋째 매듭', steps: 3 },
      { name: '넷째 매듭', steps: 3 },
      { name: '다섯째 매듭', steps: 3 },
      { name: '여섯째 매듭', steps: 3 },
      { name: '일곱째 매듭', steps: 3 },
      { name: '여덟째 매듭', steps: 3 },
      { name: '아홉째 매듭', steps: 3 },
      { name: '마지막 매듭', steps: 3 },
    ],
  };

  // 손가락 뼈대 연결 (MediaPipe 21 keypoints)
  const CONNECTIONS = [
    [0, 1], [1, 2], [2, 3], [3, 4],
    [0, 5], [5, 6], [6, 7], [7, 8],
    [5, 9], [9, 10], [10, 11], [11, 12],
    [9, 13], [13, 14], [14, 15], [15, 16],
    [13, 17], [17, 18], [18, 19], [19, 20],
    [0, 17],
  ];

  // 합성 손(테스트/디버그용) 기본 좌표. y는 위쪽이 음수.
  const HAND_BASE = [
    [0, 0],
    [-0.10, -0.04], [-0.20, -0.13], [-0.28, -0.24], [-0.33, -0.36],
    [-0.10, -0.48], [-0.11, -0.66], [-0.11, -0.83], [-0.11, -0.98],
    [0.00, -0.52], [0.00, -0.73], [0.00, -0.90], [0.00, -1.04],
    [0.10, -0.48], [0.11, -0.66], [0.11, -0.82], [0.11, -0.95],
    [0.19, -0.42], [0.22, -0.57], [0.23, -0.69], [0.24, -0.79],
  ];

  // 거미줄처럼 흩어진 매듭 위치 (손 사이 축 기준 f=진행, o=수직 오프셋)
  const WEB_LAYOUT = [
    { f: 0.08, o: -0.34 }, { f: 0.24, o: 0.28 }, { f: 0.18, o: -0.08 },
    { f: 0.38, o: 0.40 }, { f: 0.34, o: -0.36 }, { f: 0.54, o: 0.10 },
    { f: 0.50, o: -0.26 }, { f: 0.68, o: 0.36 }, { f: 0.78, o: -0.12 },
    { f: 0.91, o: 0.20 },
  ];

  // ---------- DOM ----------
  const els = {
    canvas: $('stage'), video: $('cam'),
    hud: $('hud'), timer: $('timer'),
    knotPips: $('knotPips'), knotName: $('knotName'),
    strainWrap: $('strainWrap'), strainFill: $('strainFill'), syncLabel: $('syncLabel'),
    gaugeP1: $('gaugeP1'), gaugeP2: $('gaugeP2'),
    p1State: $('p1State'), p1Value: $('p1Value'), p1Dot: $('p1Dot'),
    p2State: $('p2State'), p2Value: $('p2Value'), p2Dot: $('p2Dot'),
    progressFill: $('progressFill'), progressLabel: $('progressLabel'),
    hint: $('hint'), toast: $('toast'),
    title: $('screenTitle'), loading: $('screenLoading'), error: $('screenError'),
    calibrate: $('screenCalibrate'), countdown: $('screenCountdown'),
    result: $('screenResult'), debug: $('debug'),
    calP1: $('calP1'), calP2: $('calP2'),
    calFill: $('calFill'), calHint: $('calHint'),
    countNumber: $('countNumber'), loadingText: $('loadingText'),
    errorMsg: $('errorMsg'),
    btnStart: $('btnStart'), btnRetry: $('btnRetry'), btnAgain: $('btnAgain'),
    resultEyebrow: $('resultEyebrow'), resultTitle: $('resultTitle'),
    resultSub: $('resultSub'), resultStats: $('resultStats'),
  };

  const ctx = els.canvas.getContext('2d');
  const detectCanvas = document.createElement('canvas');
  const detectCtx = detectCanvas.getContext('2d');
  const debugOn = new URLSearchParams(location.search).has('debug');

  // ---------- runtime state ----------
  let W = 0, H = 0, DPR = 1;
  let videoW = 1280, videoH = 720;
  let fit = 1, offX = 0, offY = 0;

  const state = {
    phase: 'title',       // title|loading|error|calibrate|countdown|play|win|lose
    now: 0,
    timer: CONFIG.duration,
    solved: 0,
    knotStep: 0,
    progress: 0,
    strain: 0,
    holdT: 0,
    mismatchT: 0,
    lastPenaltyAt: -Infinity,
    p1State: null,
    p2State: null,
    p1Match: false,
    p2Match: false,
    pairMatch: false,
    calibrateT: 0,
    countdownT: 0,
    lastCount: 0,
    toastT: 0,
    flash: 0,
    endT: 0,
    resultShown: false,
    knotsScreen: [],
    fps: 60,
  };

  let hands = { p1: null, p2: null };
  let rawHands = [];
  let synthetic = null;         // { p1:{x,y,rot,pose}, p2:{...} }
  let handPose = null;
  let cameraStream = null;
  let detectionStarted = false;
  let detectToken = 0;
  let lastFrame = performance.now();
  let dust = [];
  let particles = [];

  // ---------- canvas sizing / camera mapping ----------
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    els.canvas.width = Math.round(W * DPR);
    els.canvas.height = Math.round(H * DPR);
    els.canvas.style.width = W + 'px';
    els.canvas.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    layoutCamera();
    initDust();
  }

  function layoutCamera() {
    videoW = els.video.videoWidth || 1280;
    videoH = els.video.videoHeight || 720;
    fit = Math.max(W / videoW, H / videoH);
    offX = (W - videoW * fit) / 2;
    offY = (H - videoH * fit) / 2;
  }

  // 카메라 좌표 → 화면 좌표 (거울처럼 좌우 반전, cover-fit)
  function mapPoint(x, y) {
    return { x: W - (offX + x * fit), y: offY + y * fit };
  }

  function toMappedHand(h) {
    const kp = h && h.keypoints;
    if (!kp || kp.length < 21) return null;
    if (typeof h.confidence === 'number' && h.confidence < 0.25) return null;
    const points = kp.map((k) => mapPoint(k.x, k.y));
    return { points, center: palmCenter(points), confidence: h.confidence ?? 1 };
  }

  function palmCenter(points) {
    const idx = [0, 5, 9, 13, 17];
    let x = 0, y = 0;
    idx.forEach((i) => { x += points[i].x; y += points[i].y; });
    return { x: x / idx.length, y: y / idx.length };
  }

  // ---------- hand analysis ----------
  function jointAngle(points, a, b, c) {
    const v1x = points[a].x - points[b].x;
    const v1y = points[a].y - points[b].y;
    const v2x = points[c].x - points[b].x;
    const v2y = points[c].y - points[b].y;
    const mag = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y) || 1;
    return Math.acos(clamp((v1x * v2x + v1y * v2y) / mag, -1, 1)) * DEG;
  }

  function countExtended(points) {
    const chains = [[5, 6, 7], [9, 10, 11], [13, 14, 15], [17, 18, 19]];
    let n = 0;
    for (const [a, b, c] of chains) {
      if (jointAngle(points, a, b, c) > 148) n += 1;
    }
    return n;
  }

  function analyzeHand(points, prevPose) {
    const wrist = points[0];
    const mcp = points[9];
    const palm = Math.max(1, dist(wrist, mcp));
    const tips = [4, 8, 12, 16, 20];
    const spread =
      tips.reduce((sum, i) => sum + dist(wrist, points[i]), 0) / tips.length / palm;
    const thumbIndex = dist(points[4], points[8]) / palm;
    const extended = countExtended(points);

    let pose = 'mid';
    if (extended <= 1 || spread < 1.18) pose = 'fist';
    else if (extended >= 3 && spread > 1.32) pose = 'open';
    if (pose === 'mid' && (prevPose === 'fist' || prevPose === 'open')) pose = prevPose;

    return { spread, pinch: thumbIndex, thumbIndex, pose, extended };
  }

  // ---------- synthetic hands (test/debug) ----------
  function syntheticToMapped() {
    if (!synthetic) return [];
    const S = Math.min(W, H) * 0.17;
    const out = [];
    for (const role of ['p1', 'p2']) {
      const s = synthetic[role];
      if (!s) continue;
      const rad = (s.rot || 0) / DEG;
      const cs = Math.cos(rad), sn = Math.sin(rad);
      const fist = s.pose === 'fist';
      const chains = [
        [1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12],
        [13, 14, 15, 16], [17, 18, 19, 20],
      ];
      const points = HAND_BASE.map(([bx, by], idx) => {
        let px = bx, py = by;
        if (fist) {
          // 손가락 끝을 손가락 뿌리 쪽으로 접는다 (손바닥 크기는 유지)
          for (const chain of chains) {
            if (chain.includes(idx)) {
              const b = HAND_BASE[chain[0]];
              px = b[0] + (bx - b[0]) * 0.3;
              py = b[1] + (by - b[1]) * 0.3;
            }
          }
        }
        return {
          x: s.x + (px * cs - py * sn) * S,
          y: s.y + (px * sn + py * cs) * S,
        };
      });

      // 테스트용: 엄지-검지를 맞댄 손 모양
      if (s.pose === 'pinch') {
        const target = points[8];
        for (const idx of [2, 3, 4]) {
          points[idx] = {
            x: lerp(points[idx].x, target.x, 0.75),
            y: lerp(points[idx].y, target.y, 0.75),
          };
        }
      }
      out.push({ points, center: palmCenter(points), confidence: 1 });
    }
    return out;
  }

  // ---------- hand tracking ----------
  function onHands(results) {
    if (state.phase === 'title' || state.phase === 'loading' || state.phase === 'error') return;
    rawHands = results || [];
  }

  function updateHands() {
    const now = state.now;
    const mapped = synthetic
      ? syntheticToMapped()
      : (rawHands || []).map(toMappedHand).filter(Boolean);

    // 1) 이전 위치와 가장 가까운 손에 역할 유지
    const assigned = new Map();
    for (const role of ['p1', 'p2']) {
      const prev = hands[role];
      if (!prev || now - prev.seenAt > 700) continue;
      let best = -1, bestD = Infinity;
      mapped.forEach((h, i) => {
        if (assigned.has(i)) return;
        const d = dist(h.center, prev.center);
        if (d < bestD) { bestD = d; best = i; }
      });
      if (best >= 0 && bestD < Math.min(W, H) * 0.5) assigned.set(best, role);
    }

    // 2) 남은 손은 화면 좌/우로 역할 배정
    const used = new Set(assigned.values());
    mapped.forEach((h, i) => {
      if (assigned.has(i)) return;
      const side = h.center.x < W / 2 ? 'p1' : 'p2';
      if (!used.has(side)) { assigned.set(i, side); used.add(side); }
    });

    // 3) 그래도 남으면 빈 역할에 배정
    mapped.forEach((h, i) => {
      if (assigned.has(i)) return;
      const empty = ['p1', 'p2'].find((r) => !used.has(r));
      if (empty) { assigned.set(i, empty); used.add(empty); }
    });

    const next = { p1: null, p2: null };
    assigned.forEach((role, i) => {
      const m = mapped[i];
      const prev = hands[role];
      let points = m.points;
      if (prev && now - prev.seenAt < 260) {
        points = m.points.map((p, j) => {
          const q = prev.points[j] || p;
          return { x: lerp(q.x, p.x, 0.55), y: lerp(q.y, p.y, 0.55) };
        });
      }
      const a = analyzeHand(points, prev ? prev.pose : null);
      next[role] = { points, center: palmCenter(points), seenAt: now, ...a };
    });

    for (const role of ['p1', 'p2']) {
      if (next[role]) hands[role] = next[role];
      else if (hands[role] && now - hands[role].seenAt > 260) hands[role] = null;
    }
  }

  // ---------- game flow ----------
  function init() {
    resize();
    window.addEventListener('resize', resize);
    buildKnotPips();
    initDust();
    bindUI();
    if (debugOn) els.debug.classList.remove('hidden');
    requestAnimationFrame(frame);
  }

  function bindUI() {
    els.btnStart.addEventListener('click', beginSession);
    els.btnRetry.addEventListener('click', () => location.reload());
    els.btnAgain.addEventListener('click', () => location.reload());
    window.addEventListener('keydown', (e) => {
      if (state.phase === 'title' && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        beginSession();
      }
    });
  }

  function show(id) {
    const el = els[id];
    if (el) el.classList.remove('hidden');
  }
  function hide(id) {
    const el = els[id];
    if (el) el.classList.add('hidden');
  }
  function hideAllScreens() {
    ['title', 'loading', 'error', 'calibrate', 'countdown', 'result'].forEach(hide);
  }

  async function beginSession() {
    if (state.phase !== 'title') return;
    state.phase = 'loading';
    hide('title');
    show('loading');
    els.loadingText.textContent = '카메라를 여는 중…';

    const cameraPromise = startCamera();
    cameraPromise.then(() => {
      if (state.phase === 'loading') els.loadingText.textContent = '손 인식 모델을 불러오는 중…';
    }).catch(() => {});

    try {
      await cameraPromise;
      await loadHandModel();
      layoutCamera();

      state.phase = 'calibrate';
      state.calibrateT = 0;
      hide('loading');
      show('calibrate');
      startDetection();
    } catch (err) {
      console.error(err);
      state.phase = 'error';
      hide('loading');
      hide('calibrate');
      show('error');
      els.errorMsg.textContent = describeError(err);
      stopDetection();
      if (cameraStream) {
        cameraStream.getTracks().forEach((t) => t.stop());
        cameraStream = null;
      }
    }
  }

  async function startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('이 브라우저는 카메라 API를 지원하지 않습니다.');
    }
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
      audio: false,
    });
    els.video.srcObject = cameraStream;

    await new Promise((resolve, reject) => {
      if (els.video.readyState >= 2) return resolve();
      const ok = () => { cleanup(); layoutCamera(); resolve(); };
      const fail = () => { cleanup(); reject(new Error('비디오를 재생할 수 없습니다.')); };
      const cleanup = () => {
        els.video.removeEventListener('loadedmetadata', ok);
        els.video.removeEventListener('error', fail);
      };
      els.video.addEventListener('loadedmetadata', ok);
      els.video.addEventListener('error', fail);
    });

    await els.video.play();
  }

  function loadHandModel() {
    return new Promise((resolve, reject) => {
      if (!window.ml5) {
        reject(new Error('ml5.js를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.'));
        return;
      }

      const guard = setTimeout(() => {
        reject(new Error('손 인식 모델 로딩이 너무 오래 걸립니다.\n인터넷 연결을 확인한 뒤 다시 시도해 주세요.'));
      }, 60000);

      (async () => {
        try {
          // ml5.js 1.x는 실행 환경에 따라 인스턴스 또는 Promise를 반환한다.
          const result = ml5.handPose({ maxHands: 2, runtime: 'tfjs', modelType: 'full' });
          const instance = result && typeof result.then === 'function' ? await result : result;
          if (!instance || typeof instance.detect !== 'function') {
            throw new Error('손 인식 모델을 초기화하지 못했습니다.\n페이지를 새로고침한 뒤 다시 시도해 주세요.');
          }
          if (instance.ready && typeof instance.ready.then === 'function') {
            await instance.ready;
          }
          handPose = instance;
          clearTimeout(guard);
          resolve();
        } catch (err) {
          clearTimeout(guard);
          reject(err);
        }
      })();
    });
  }

  // ml5의 detectStart가 video 입력에서 결과를 비워 반환하는 문제가 있어
  // 매 프레임을 캔버스에 복사한 뒤 detect(canvas)를 직접 반복 호출한다.
  function grabVideoFrame() {
    const v = els.video;
    if (!v || v.readyState < 2 || !v.videoWidth) return null;
    if (detectCanvas.width !== v.videoWidth || detectCanvas.height !== v.videoHeight) {
      detectCanvas.width = v.videoWidth;
      detectCanvas.height = v.videoHeight;
    }
    detectCtx.drawImage(v, 0, 0);
    return detectCanvas;
  }

  function startDetection() {
    if (!handPose) return;
    detectionStarted = true;
    const token = ++detectToken;

    (async () => {
      while (detectionStarted && token === detectToken) {
        try {
          const frame = grabVideoFrame();
          if (frame) {
            const results = await handPose.detect(frame);
            onHands(results);
          }
        } catch (err) {
          console.warn('손 감지 오류:', err);
          await new Promise((r) => setTimeout(r, 250));
        }
        if (!detectionStarted || token !== detectToken) break;
        await new Promise((r) => requestAnimationFrame(r));
      }
    })();
  }

  function stopDetection() {
    detectionStarted = false;
    detectToken += 1;
  }

  function describeError(err) {
    const name = err && err.name;
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      return '카메라 권한이 거부되었습니다.\n주소창의 카메라 아이콘에서 허용으로 바꾼 뒤 다시 시도해 주세요.';
    }
    if (name === 'NotFoundError' || name === 'OverconstrainedError') {
      return '사용 가능한 카메라를 찾지 못했습니다.';
    }
    if (name === 'NotReadableError') {
      return '다른 앱이 카메라를 사용 중입니다.\n해당 앱을 닫고 다시 시도해 주세요.';
    }
    if (location.protocol === 'file:') {
      return '이 페이지는 파일로 직접 열면 카메라를 사용할 수 없습니다.\n폴더에서 로컬 서버를 실행해 주세요. (예: python3 -m http.server)';
    }
    return (err && err.message) || '알 수 없는 오류가 발생했습니다.';
  }

  function updateCalibration(dt) {
    const mapped = synthetic
      ? syntheticToMapped()
      : (rawHands || []).map(toMappedHand).filter(Boolean);
    let left = false, right = false;
    mapped.forEach((h) => {
      if (h.center.x < W / 2) left = true;
      else right = true;
    });
    els.calP1.classList.toggle('on', left);
    els.calP2.classList.toggle('on', right);

    if (left && right) state.calibrateT += dt;
    else state.calibrateT = Math.max(0, state.calibrateT - dt * 1.5);

    els.calFill.style.width = (clamp(state.calibrateT / 1.1, 0, 1) * 100) + '%';
    if (left && right) els.calHint.textContent = '두 손 인식됨 · 잠시 그대로';
    else if (left) els.calHint.textContent = 'PLAYER 1만 인식됨 · 오른쪽에 P2 손을 보여주세요';
    else if (right) els.calHint.textContent = 'PLAYER 2만 인식됨 · 왼쪽에 P1 손을 보여주세요';
    else els.calHint.textContent = '손 전체가 화면에 보이게 해주세요';

    if (state.calibrateT >= 1.1) startCountdown();
  }

  function startCountdown() {
    if (state.phase !== 'calibrate') return;
    state.phase = 'countdown';
    state.countdownT = 3.0;
    state.lastCount = 0;
    hide('calibrate');
    show('countdown');
    show('hud');
    updateHud();
  }

  function beginPlay() {
    state.phase = 'play';
    state.timer = CONFIG.duration;
    state.solved = 0;
    state.knotStep = 0;
    state.progress = 0;
    state.strain = 0;
    state.holdT = 0;
    state.mismatchT = 0;
    state.lastPenaltyAt = -Infinity;
    state.p1State = null;
    state.p2State = null;
    state.p1Match = false;
    state.p2Match = false;
    state.pairMatch = false;
    state.endT = 0;
    state.resultShown = false;
    hide('countdown');
    show('hud');
    els.hud.classList.remove('dim');
    updatePips();
    els.knotName.textContent = CONFIG.knots[0].name;
    updateHud();
    showToast('P1은 주먹/손 펴기, P2는 엄지-검지 붙이기/떼기', 3);
  }

  function requiredMode() {
    return state.knotStep % 2 === 0 ? 'fist' : 'open';
  }

  // ---------- play update ----------
  function updatePlay(dt) {
    state.timer -= dt;
    if (state.timer <= 0) {
      state.timer = 0;
      loseGame();
      return;
    }

    const p1 = hands.p1 && state.now - hands.p1.seenAt < 260 ? hands.p1 : null;
    const p2 = hands.p2 && state.now - hands.p2.seenAt < 260 ? hands.p2 : null;
    const required = requiredMode();

    const p1State = p1
      ? (p1.pose === 'fist' ? 'fist' : p1.pose === 'open' ? 'open' : null)
      : null;
    const p2State = p2
      ? (p2.thumbIndex < 0.35 ? 'together' : p2.thumbIndex > 0.5 ? 'apart' : null)
      : null;

    state.p1State = p1State;
    state.p2State = p2State;
    state.p1Match = required === 'fist' ? p1State === 'fist' : p1State === 'open';
    state.p2Match = required === 'fist' ? p2State === 'together' : p2State === 'apart';
    state.pairMatch = state.p1Match && state.p2Match;

    if (state.pairMatch) {
      state.holdT += dt;
      state.mismatchT = Math.max(0, state.mismatchT - dt * 2);
      if (state.holdT >= CONFIG.holdTime) {
        state.holdT = 0;
        state.mismatchT = 0;
        const k = CONFIG.knots[state.solved];
        state.knotStep += 1;
        state.progress = clamp(state.knotStep / k.steps, 0, 1);
        state.flash = Math.max(state.flash, 0.3);
        if (state.knotStep >= k.steps) solveKnot();
      }
    } else {
      if (state.holdT > 0.15) {
        state.strain = Math.min(1, state.strain + 0.2);
        state.flash = Math.max(state.flash, 0.12);
      }
      state.holdT = 0;
      if (p1State && p2State) {
        state.mismatchT += dt;
        if (state.mismatchT >= CONFIG.mismatchTime) applyGesturePenalty();
      } else {
        state.mismatchT = Math.max(0, state.mismatchT - dt * 2);
      }
    }

    state.strain = Math.max(0, state.strain - dt * 0.5);
    updateToast(dt);
  }

  function applyGesturePenalty() {
    const now = state.now;
    state.holdT = 0;
    state.mismatchT = 0;
    if (now - state.lastPenaltyAt < CONFIG.penaltyCooldown) return;

    state.lastPenaltyAt = now;
    state.timer = Math.max(0, state.timer - CONFIG.penaltyTime);
    state.flash = 1;
    state.strain = 1;
    showToast(`동작이 어긋났다 — ${CONFIG.penaltyTime}초`, 2.6);
    if (state.timer <= 0) loseGame();
  }

  function solveKnot() {
    state.solved += 1;
    state.knotStep = 0;
    state.progress = 0;
    state.holdT = 0;
    state.mismatchT = 0;
    state.flash = 0.6;

    const pos = state.knotsScreen[state.solved - 1];
    if (pos) spawnBurst(pos.x, pos.y, 22, 'red');

    if (state.solved >= CONFIG.knots.length) {
      winGame();
      return;
    }

    const next = CONFIG.knots[state.solved];
    updatePips();
    els.knotName.textContent = next.name;
    showToast(`${next.name} — 실이 느슨해진다`, 2.2);
  }

  function winGame() {
    if (state.phase !== 'play') return;
    state.phase = 'win';
    state.endT = 0;
    state.resultShown = false;
    state.flash = 0.4;
    updatePips();
    const c1 = hands.p1 ? hands.p1.center : { x: W * 0.4, y: H * 0.5 };
    const c2 = hands.p2 ? hands.p2.center : { x: W * 0.6, y: H * 0.5 };
    spawnBurst((c1.x + c2.x) / 2, (c1.y + c2.y) / 2, 70, 'red');
    spawnBurst((c1.x + c2.x) / 2, (c1.y + c2.y) / 2, 24, 'white');
    state.knotsScreen.forEach((p) => spawnBurst(p.x, p.y, 12, 'red'));
    showToast('마지막 매듭이 풀렸다', 2);
  }

  function loseGame() {
    if (state.phase !== 'play') return;
    state.phase = 'lose';
    state.endT = 0;
    state.resultShown = false;
    state.flash = 0.5;
    showToast('시간이 다 되었다', 2);
  }

  function showResult() {
    state.resultShown = true;
    const win = state.phase === 'win';
    els.resultEyebrow.textContent = win ? 'ESCAPED' : 'TRAPPED';
    els.resultTitle.textContent = win ? '풀려났다' : '갇혔다';
    els.resultSub.textContent = win
      ? '두 손이 실을 풀어냈다.'
      : '실이 두 손을 놓아주지 않는다.';
    els.resultStats.textContent = win
      ? `남은 시간 ${fmt(state.timer)} · 매듭 ${CONFIG.knots.length} / ${CONFIG.knots.length}`
      : `푼 매듭 ${state.solved} / ${CONFIG.knots.length} · 다시 도전해 보아라`;
    show('result');
    els.hud.classList.add('dim');
  }

  // ---------- UI ----------
  function buildKnotPips() {
    els.knotPips.innerHTML = '';
    CONFIG.knots.forEach(() => {
      const pip = document.createElement('i');
      pip.className = 'pip';
      els.knotPips.appendChild(pip);
    });
    updatePips();
  }

  function updatePips() {
    const pips = els.knotPips.querySelectorAll('.pip');
    pips.forEach((pip, i) => {
      pip.classList.toggle('solved', i < state.solved);
      pip.classList.toggle('current', i === state.solved);
    });
  }

  function updateHud() {
    const k = CONFIG.knots[Math.min(state.solved, CONFIG.knots.length - 1)];
    els.timer.textContent = fmt(state.timer);
    els.timer.classList.toggle('urgent', state.phase === 'play' && state.timer <= 10);

    const p1 = hands.p1 && state.now - hands.p1.seenAt < 260 ? hands.p1 : null;
    const p2 = hands.p2 && state.now - hands.p2.seenAt < 260 ? hands.p2 : null;

    // 동작 일치 게이지
    const req = requiredMode();
    const reqFist = req === 'fist';
    let syncPct = clamp(state.holdT / CONFIG.holdTime, 0, 1);
    let syncText = '같은 동작 유지';
    let syncHot = false;
    if (!p1 || !p2) {
      syncText = '두 손을 보여주세요';
    } else if (state.pairMatch) {
      syncText = '일치 · 유지하라';
    } else if (state.mismatchT > 0.6) {
      syncText = '동작이 어긋났다';
      syncHot = true;
    } else {
      syncText = '다음 동작으로';
    }
    els.syncLabel.textContent = syncText;
    els.strainFill.style.width = syncPct * 100 + '%';
    els.strainWrap.classList.toggle('hot', syncHot);

    // PLAYER 1
    if (!p1) {
      els.p1State.textContent = '손을 찾는 중';
      els.p1Value.textContent = '—';
    } else {
      els.p1State.textContent = reqFist ? '주먹을 쥐어라' : '손을 펴라';
      els.p1Value.textContent =
        state.p1State === 'fist' ? '주먹 인식' : state.p1State === 'open' ? '손 인식' : '중간';
    }
    els.p1Dot.classList.toggle('on', state.p1Match);
    els.gaugeP1.classList.toggle('ok', state.p1Match);

    // PLAYER 2
    if (!p2) {
      els.p2State.textContent = '손을 찾는 중';
      els.p2Value.textContent = '—';
    } else {
      els.p2State.textContent = reqFist ? '엄지-검지를 붙여라' : '엄지-검지를 떼어라';
      els.p2Value.textContent =
        state.p2State === 'together' ? '붙임 인식' : state.p2State === 'apart' ? '떼짐 인식' : '중간';
    }
    els.p2Dot.classList.toggle('on', state.p2Match);
    els.gaugeP2.classList.toggle('ok', state.p2Match);

    els.progressFill.style.width = (clamp(state.progress, 0, 1) * 100) + '%';
    els.progressLabel.textContent =
      `매듭 ${Math.min(state.solved + 1, CONFIG.knots.length)} / ${CONFIG.knots.length} · ${state.knotStep} / ${k.steps}`;

    els.hint.textContent = buildHint(p1, p2);
    if (debugOn) {
      els.debug.textContent =
        `phase ${state.phase}  fps ${Math.round(state.fps)}\n` +
        `hands ${rawHands.length}  p1 ${p1 ? p1.pose : '-'}  p2 ${p2 ? 'ti ' + p2.thumbIndex.toFixed(2) : '-'}\n` +
        `hold ${state.holdT.toFixed(2)}/${CONFIG.holdTime}  mismatch ${state.mismatchT.toFixed(2)}  step ${state.knotStep}/${k.steps}`;
    }
  }

  function buildHint(p1, p2) {
    if (state.phase === 'win') return '실이 스스로 풀려난다';
    if (state.phase === 'lose') return '실이 두 손을 묶는다';
    if (!p1 && !p2) return '두 손을 카메라 안에 보여주세요';
    if (!p1) return 'PLAYER 1 — 왼쪽에 손을 보여주세요';
    if (!p2) return 'PLAYER 2 — 오른쪽에 손을 보여주세요';

    if (state.pairMatch) {
      const remain = Math.max(0, CONFIG.holdTime - state.holdT);
      return `그대로 유지 — ${remain.toFixed(1)}초`;
    }
    if (state.mismatchT > 0.35) return '동작이 어긋났다 · 지금 다시 맞춰라';
    return requiredMode() === 'fist'
      ? '지금: P1 주먹 + P2 엄지-검지 붙이기'
      : '지금: P1 손 펴기 + P2 엄지-검지 떼기';
  }

  function fmt(sec) {
    const s = Math.max(0, Math.ceil(sec));
    const m = Math.floor(s / 60);
    return String(m).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  }

  function showToast(msg, sec) {
    els.toast.textContent = msg;
    els.toast.classList.add('show');
    state.toastT = sec || 2.4;
  }

  function updateToast(dt) {
    if (state.toastT <= 0) return;
    state.toastT -= dt;
    if (state.toastT <= 0) els.toast.classList.remove('show');
  }

  // ---------- particles ----------
  function spawnBurst(x, y, count, color) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const sp = 20 + Math.random() * 110;
      particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 20,
        life: 0.8 + Math.random() * 1.4,
        max: 2.2,
        size: 0.8 + Math.random() * 2,
        color: color === 'white' ? '242,238,230' : '207,31,51',
        g: 26,
      });
    }
  }

  function updateParticles(dt) {
    particles = particles.filter((p) => p.life > 0);
    for (const p of particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.g * dt;
      p.vx *= 0.985;
    }
  }

  function drawParticles() {
    for (const p of particles) {
      const a = clamp(p.life / 1.2, 0, 1) * 0.8;
      ctx.fillStyle = `rgba(${p.color},${a})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, TAU);
      ctx.fill();
    }
  }

  // ---------- dust ----------
  function initDust() {
    dust = [];
    const n = Math.round((W * H) / 26000);
    for (let i = 0; i < n; i++) {
      dust.push({
        x: Math.random() * W,
        y: Math.random() * H,
        r: 0.3 + Math.random() * 1.2,
        a: 0.03 + Math.random() * 0.2,
        s: 2 + Math.random() * 7,
        ph: Math.random() * TAU,
      });
    }
  }

  function updateDust(dt) {
    for (const d of dust) {
      d.y -= d.s * dt;
      d.x += Math.sin(state.now * 0.0003 + d.ph) * dt * 3;
      if (d.y < -4) { d.y = H + 4; d.x = Math.random() * W; }
      if (d.x < -4) d.x = W + 4;
      if (d.x > W + 4) d.x = -4;
    }
  }

  function drawDust() {
    for (const d of dust) {
      const tw = 0.6 + 0.4 * Math.sin(state.now * 0.001 + d.ph);
      ctx.fillStyle = `rgba(242,238,230,${d.a * tw})`;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, TAU);
      ctx.fill();
    }
  }

  // ---------- drawing ----------
  function draw(t) {
    ctx.clearRect(0, 0, W, H);
    const bg = ctx.createRadialGradient(W * 0.5, H * 0.45, 0, W * 0.5, H * 0.45, Math.max(W, H) * 0.8);
    bg.addColorStop(0, '#0a0808');
    bg.addColorStop(1, '#030303');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    if (state.phase === 'calibrate' || state.phase === 'countdown' || state.phase === 'play') {
      drawCameraFeed();
      if (state.phase === 'calibrate') drawCalibrationGuides();
    }

    drawDust();

    if (state.phase === 'title') { drawIdle(t); return; }
    if (state.phase === 'loading' || state.phase === 'error') return;

    drawScene(t);
    drawParticles();

    if (state.strain > 0.55 || state.phase === 'lose') {
      const k = state.phase === 'lose' ? clamp(state.endT / 2, 0, 1) : (state.strain - 0.55) / 0.45;
      const edge = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
      edge.addColorStop(0, 'rgba(160,10,30,0)');
      edge.addColorStop(1, `rgba(160,10,30,${0.28 * k})`);
      ctx.fillStyle = edge;
      ctx.fillRect(0, 0, W, H);
    }

    if (state.flash > 0) {
      ctx.fillStyle = `rgba(190,20,35,${state.flash * 0.13})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  function drawIdle(t) {
    const sway = Math.sin(t * 0.4) * 0.5;
    const scale = Math.min(W, H) * 0.3;
    const ghost = (cx, cy, rot) =>
      HAND_BASE.map(([bx, by]) => {
        const r = rot / DEG + sway * 0.02;
        const x = bx * Math.cos(r) - by * Math.sin(r);
        const y = bx * Math.sin(r) + by * Math.cos(r);
        return { x: cx + x * scale, y: cy + y * scale };
      });
    const left = ghost(W * 0.14, H * 0.92, 18);
    const right = ghost(W * 0.86, H * 0.92, -18);
    const lc = palmCenter(left);
    const rc = palmCenter(right);

    drawGhostHand(left, 0.075);
    drawGhostHand(right, 0.075);

    const ctrl = { x: (lc.x + rc.x) / 2 + Math.sin(t * 0.3) * 30, y: (lc.y + rc.y) / 2 - 40 };
    ctx.save();
    ctx.strokeStyle = 'rgba(207,31,51,0.22)';
    ctx.lineWidth = 1.4;
    ctx.shadowColor = 'rgba(207,31,51,0.35)';
    ctx.shadowBlur = 18;
    ctx.beginPath();
    for (let i = 0; i <= 60; i++) {
      const p = quadPoint(lc, ctrl, rc, i / 60);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    ctx.restore();

    // 느슨한 고리 몇 개
    for (let i = 0; i < 3; i++) {
      const p = quadPoint(lc, ctrl, rc, 0.3 + i * 0.2);
      ctx.save();
      ctx.strokeStyle = 'rgba(207,31,51,0.18)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 20 + i * 12, 20, 9, -0.5 + i * 0.35, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawGhostHand(points, alpha) {
    ctx.save();
    ctx.strokeStyle = `rgba(242,238,230,${alpha})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const [a, b] of CONNECTIONS) {
      ctx.moveTo(points[a].x, points[a].y);
      ctx.lineTo(points[b].x, points[b].y);
    }
    ctx.stroke();
    ctx.beginPath();
    [0, 5, 9, 13, 17].forEach((idx, i) => {
      if (i === 0) ctx.moveTo(points[idx].x, points[idx].y);
      else ctx.lineTo(points[idx].x, points[idx].y);
    });
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  // 카메라 화면을 거울처럼 비추고, 어둡게 깔아 분위기를 유지한다.
  function drawCameraFeed() {
    const v = els.video;
    if (!cameraStream || !v || v.readyState < 2 || !v.videoWidth) return;

    let alpha = 0.18;
    let scrim = 0.5;
    if (state.phase === 'calibrate') {
      alpha = 1;
      scrim = 0.18;
    } else if (state.phase === 'countdown') {
      alpha = 0.65;
      scrim = 0.26;
    }

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.filter = 'grayscale(1) brightness(0.74) contrast(1.08)';
    ctx.translate(W, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(v, offX, offY, videoW * fit, videoH * fit);
    ctx.restore();

    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, `rgba(3,3,3,${clamp(scrim + 0.1, 0, 1)})`);
    g.addColorStop(0.45, `rgba(3,3,3,${scrim})`);
    g.addColorStop(1, `rgba(3,3,3,${clamp(scrim + 0.14, 0, 1)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  function drawCalibrationGuides() {
    ctx.save();
    ctx.strokeStyle = 'rgba(242,238,230,0.2)';
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 10]);
    ctx.beginPath();
    ctx.moveTo(W / 2, H * 0.24);
    ctx.lineTo(W / 2, H * 0.8);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(242,238,230,0.45)';
    ctx.font = '11px "SFMono-Regular", ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('PLAYER 1', W * 0.25, H * 0.88);
    ctx.fillText('PLAYER 2', W * 0.75, H * 0.88);
    ctx.restore();
  }

  function drawScene(t) {
    const p1 = hands.p1;
    const p2 = hands.p2;
    const c1 = p1 ? p1.center : null;
    const c2 = p2 ? p2.center : null;

    const fade = state.phase === 'win' ? clamp(1 - state.endT / 1.1, 0, 1) : 1;
    ctx.save();
    ctx.globalAlpha = fade;

    if (p1) drawHand(p1, 'p1', t);
    if (p2) drawHand(p2, 'p2', t);

    if (c1 && c2) {
      const nodes = webPositions(c1, c2);
      drawWebEdges(c1, c2, nodes, t);
      if (state.phase !== 'calibrate' && state.phase !== 'countdown') {
        drawKnots(nodes, t);
      }
    } else if (c1 || c2) {
      drawLooseEnd(c1 || c2, t);
    }

    ctx.restore();

    if (state.phase === 'lose') drawBinding(t);
  }

  function drawHand(hand, role, t) {
    const pts = hand.points;
    const c = hand.center;
    const poseOk = role === 'p1' ? !!state.p1Match : !!state.p2Match;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (poseOk) {
      ctx.shadowColor = 'rgba(250,247,240,0.4)';
      ctx.shadowBlur = 20;
    }

    // 손바닥
    ctx.beginPath();
    [0, 5, 9, 13, 17].forEach((idx, i) => {
      if (i === 0) ctx.moveTo(pts[idx].x, pts[idx].y);
      else ctx.lineTo(pts[idx].x, pts[idx].y);
    });
    ctx.closePath();
    ctx.fillStyle = 'rgba(245,243,238,0.045)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(245,243,238,0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // 뼈대
    ctx.beginPath();
    for (const [a, b] of CONNECTIONS) {
      ctx.moveTo(pts[a].x, pts[a].y);
      ctx.lineTo(pts[b].x, pts[b].y);
    }
    ctx.strokeStyle = 'rgba(243,240,233,0.82)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // 관절
    ctx.shadowBlur = 0;
    for (const idx of [5, 9, 13, 17]) {
      ctx.beginPath();
      ctx.arc(pts[idx].x, pts[idx].y, 2.2, 0, TAU);
      ctx.fillStyle = 'rgba(243,240,233,0.85)';
      ctx.fill();
    }

    // 손끝 표식: P1=원, P2=사각
    for (const idx of [4, 8, 12, 16, 20]) {
      if (role === 'p1') {
        ctx.beginPath();
        ctx.arc(pts[idx].x, pts[idx].y, 3, 0, TAU);
        ctx.fillStyle = 'rgba(243,240,233,0.92)';
        ctx.fill();
      } else {
        ctx.strokeStyle = 'rgba(243,240,233,0.92)';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(pts[idx].x - 2.6, pts[idx].y - 2.6, 5.2, 5.2);
      }
    }

    // 역할별 붉은 실 장식
    if (role === 'p1') {
      ctx.strokeStyle = 'rgba(210,32,52,0.5)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(pts[0].x, pts[0].y, 9 + i * 5, 0.15, 2.5);
        ctx.stroke();
      }
    } else {
      const tip = pts[12];
      ctx.save();
      ctx.translate(tip.x, tip.y);
      ctx.rotate(-0.5);
      ctx.strokeStyle = 'rgba(210,32,52,0.62)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(0, 0, 9, 5, 0, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    // 라벨 (결과 화면에서는 숨김)
    if (state.phase !== 'win' && state.phase !== 'lose') {
      let minY = Infinity;
      for (const p of pts) minY = Math.min(minY, p.y);
      ctx.fillStyle = 'rgba(243,240,233,0.42)';
      ctx.font = '10px "SFMono-Regular", ui-monospace, Menlo, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(
        role === 'p1' ? 'P1 · 왼손' : 'P2 · 오른손',
        c.x - 42,
        clamp(minY - 18, 24, H - 12)
      );
    }

    // 자세가 맞으면 손목에 표시
    if (poseOk) {
      ctx.strokeStyle = 'rgba(207,31,51,0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(c.x, c.y, 26 + Math.sin(t * 4) * 2, 0.2, 2.9);
      ctx.stroke();
    }

    ctx.restore();
  }

  function quadPoint(a, c, b, t) {
    const u = 1 - t;
    return {
      x: u * u * a.x + 2 * u * t * c.x + t * t * b.x,
      y: u * u * a.y + 2 * u * t * c.y + t * t * b.y,
    };
  }

  function webPositions(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const span = Math.max(1, Math.hypot(dx, dy));
    const ux = dx / span;
    const uy = dy / span;
    const px = -uy;
    const py = ux;
    const n = CONFIG.knots.length;
    const nodes = [];
    for (let i = 0; i < n; i += 1) {
      const L = WEB_LAYOUT[i] || { f: (i + 0.5) / (n + 1), o: i % 2 ? 0.18 : -0.18 };
      const wobble = Math.sin(state.now * 0.0011 + i * 1.9) * span * 0.006;
      const off = (L.o * span * 0.65) + wobble;
      nodes.push({
        x: a.x + ux * span * L.f + px * off,
        y: a.y + uy * span * L.f + py * off,
      });
    }
    return nodes;
  }

  function webCurve(p1, p2, bend, alpha, width, glow) {
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const len = Math.max(1, Math.hypot(dx, dy));
    const nx = -dy / len;
    const ny = dx / len;
    const ctrl = {
      x: (p1.x + p2.x) / 2 + nx * bend * len,
      y: (p1.y + p2.y) / 2 + ny * bend * len,
    };

    ctx.save();
    ctx.strokeStyle = `rgba(224,38,58,${alpha})`;
    ctx.lineWidth = width;
    if (glow) {
      ctx.shadowColor = 'rgba(207,31,51,0.6)';
      ctx.shadowBlur = glow;
    }
    ctx.beginPath();
    const N = 22;
    for (let i = 0; i <= N; i += 1) {
      const p = quadPoint(p1, ctrl, p2, i / N);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawWebEdges(a, b, nodes, t) {
    const n = nodes.length;
    const edges = [];

    // 매듭끼리 이어지는 기본 실 + 교차 실
    for (let i = 0; i < n - 1; i += 1) edges.push([i, i + 1, 0.045, 1.15]);
    for (let i = 0; i < n - 3; i += 1) edges.push([i, i + 3, 0.055, 0.95]);
    for (let i = 0; i < n - 5; i += 1) edges.push([i, i + 5, 0.08, 0.8]);

    // 손에서 뻗어 나가는 실
    for (let i = 0; i < Math.min(4, n); i += 1) edges.push(['A', i, 0.06, 0.9]);
    for (let i = 0; i < Math.min(4, n); i += 1) edges.push(['B', n - 1 - i, 0.06, 0.9]);

    // 바깥 테두리처럼 보이는 큰 실
    webCurve(a, b, -0.52, 0.11, 1.1, 0);
    webCurve(a, b, 0.52, 0.11, 1.1, 0);

    edges.forEach(([u, v, bend, width], idx) => {
      const p1 = u === 'A' ? a : u === 'B' ? b : nodes[u];
      const p2 = v === 'A' ? a : v === 'B' ? b : nodes[v];
      if (!p1 || !p2) return;

      const uNum = typeof u === 'number';
      const vNum = typeof v === 'number';
      const uSolved = uNum && u < state.solved;
      const vSolved = vNum && v < state.solved;
      const uCurrent = uNum && u === state.solved;
      const vCurrent = vNum && v === state.solved;

      let alpha = 0.22;
      if (uSolved && vSolved) alpha = 0.06;
      else if (uCurrent || vCurrent) alpha = 0.52;
      else if (uNum && vNum) alpha = 0.18;

      const live = uCurrent || vCurrent;
      const sway = Math.sin(t * 1.4 + idx) * 0.008 + (uNum ? (u % 3 - 1) * 0.012 : 0);
      webCurve(p1, p2, bend + sway, alpha, live ? 1.6 : width, live ? 9 : 0);
    });

    // 손목에 감긴 실
    ctx.save();
    ctx.strokeStyle = 'rgba(207,31,51,0.3)';
    ctx.lineWidth = 1;
    [a, b].forEach((p) => {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 7, 0, TAU);
      ctx.stroke();
    });
    ctx.restore();
  }

  function drawKnots(nodes, t) {
    state.knotsScreen = nodes;

    CONFIG.knots.forEach((k, i) => {
      const p = nodes[i];
      if (!p) return;
      const solved = i < state.solved;
      const current = i === state.solved && state.phase === 'play';

      let radius = solved ? 7 : 11;
      if (current) radius = 14 + Math.sin(t * 3) * 1.2;
      const alpha = solved ? 0.1 : current ? 0.88 : 0.42;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(-0.4 + i * 0.37);
      ctx.strokeStyle = `rgba(224,38,58,${alpha})`;
      ctx.lineWidth = current ? 1.9 : 1.3;
      ctx.shadowColor = 'rgba(207,31,51,0.6)';
      ctx.shadowBlur = current ? 16 : 7;
      ctx.beginPath();
      ctx.ellipse(0, 0, radius * 1.5, radius * 0.72, 0, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(radius * 0.4, 0, radius * 0.9, radius * 0.5, 0.5, 0, TAU);
      ctx.stroke();
      ctx.restore();

      if (current) {
        // 현재 매듭 표시
        ctx.save();
        ctx.fillStyle = 'rgba(255,250,245,0.9)';
        ctx.shadowColor = 'rgba(255,250,245,0.7)';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.6, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,250,245,0.12)';
        ctx.lineWidth = 1;
        ctx.shadowBlur = 0;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius + 25, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }

      if (current) {
        // 매듭 단계 진행 (바깥 붉은 호)
        if (state.progress > 0) {
          ctx.save();
          ctx.strokeStyle = 'rgba(255,70,90,0.9)';
          ctx.lineWidth = 2;
          ctx.shadowColor = 'rgba(207,31,51,0.8)';
          ctx.shadowBlur = 12;
          ctx.beginPath();
          ctx.arc(p.x, p.y, radius + 17, -Math.PI / 2, -Math.PI / 2 + state.progress * TAU);
          ctx.stroke();
          ctx.restore();
        }
        // 1.2초 유지 진행 (안쪽 흰 호)
        if (state.holdT > 0) {
          ctx.save();
          ctx.strokeStyle = 'rgba(255,250,245,0.85)';
          ctx.lineWidth = 1.6;
          ctx.shadowColor = 'rgba(255,250,245,0.5)';
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.arc(
            p.x, p.y, radius + 8,
            -Math.PI / 2, -Math.PI / 2 + (state.holdT / CONFIG.holdTime) * TAU
          );
          ctx.stroke();
          ctx.restore();
        }
      }
    });
  }

  function drawLooseEnd(p, t) {
    ctx.save();
    ctx.strokeStyle = 'rgba(224,38,58,0.65)';
    ctx.lineWidth = 1.8;
    ctx.shadowColor = 'rgba(207,31,51,0.5)';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.bezierCurveTo(
      p.x + 30, p.y + 40,
      p.x - 20 + Math.sin(t) * 10, p.y + 100,
      p.x + Math.sin(t * 1.3) * 14, p.y + 150
    );
    ctx.stroke();
    ctx.restore();
  }

  function drawBinding(t) {
    const k = clamp(state.endT / 2.2, 0, 1);
    const draw = (hand) => {
      if (!hand) return;
      const c = hand.center;
      for (let i = 0; i < 7; i++) {
        const r = (74 - i * 7.5) * (1 - k * 0.42);
        ctx.save();
        ctx.strokeStyle = `rgba(220,30,50,${0.28 + 0.55 * k})`;
        ctx.lineWidth = 1.4;
        ctx.shadowColor = 'rgba(207,31,51,0.7)';
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.ellipse(
          c.x, c.y + 14,
          r, r * 0.32,
          0.4 + i * 0.38 + k * 0.5,
          0, TAU
        );
        ctx.stroke();
        ctx.restore();
      }
    };
    draw(hands.p1);
    draw(hands.p2);

    // 화면을 가로지르는 실
    ctx.save();
    ctx.strokeStyle = `rgba(207,31,51,${0.18 + 0.35 * k})`;
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 3; i++) {
      const y = H * (0.2 + i * 0.28);
      ctx.beginPath();
      ctx.moveTo(-20, y);
      ctx.bezierCurveTo(W * 0.3, y - 60 + i * 30, W * 0.7, y + 70 - i * 20, W + 20, y + 10);
      ctx.stroke();
    }
    ctx.restore();
  }

  // ---------- main loop ----------
  function frame(t) {
    const dt = clamp((t - lastFrame) / 1000, 0, 0.05);
    lastFrame = t;
    state.now = t;
    state.fps = lerp(state.fps, 1 / Math.max(dt, 0.001), 0.05);

    update(dt);
    draw(t / 1000);
    requestAnimationFrame(frame);
  }

  function update(dt) {
    updateDust(dt);
    updateParticles(dt);

    if (state.phase === 'title' || state.phase === 'loading' || state.phase === 'error') {
      return;
    }

    if (state.phase === 'calibrate') {
      updateHands();
      updateCalibration(dt);
      return;
    }

    if (state.phase === 'countdown') {
      updateHands();
      state.countdownT -= dt;
      const n = Math.max(1, Math.ceil(state.countdownT));
      if (n !== state.lastCount) {
        state.lastCount = n;
        els.countNumber.textContent = n;
        els.countNumber.classList.remove('pop');
        void els.countNumber.offsetWidth;
        els.countNumber.classList.add('pop');
      }
      if (state.countdownT <= 0) beginPlay();
      updateHud();
      return;
    }

    if (state.phase === 'play') {
      updateHands();
      updatePlay(dt);
      updateHud();
      return;
    }

    if (state.phase === 'win' || state.phase === 'lose') {
      state.endT += dt;
      updateToast(dt);
      if (state.endT > 1.5 && !state.resultShown) showResult();
    }
  }

  // ---------- debug API ----------
  window.__cg = {
    getState: () => ({
      phase: state.phase,
      timer: state.timer,
      solved: state.solved,
      knotStep: state.knotStep,
      progress: state.progress,
      holdT: state.holdT,
      mismatchT: state.mismatchT,
      p1State: state.p1State,
      p2State: state.p2State,
      p1Match: state.p1Match,
      p2Match: state.p2Match,
      pairMatch: state.pairMatch,
      p1: hands.p1 ? { pose: hands.p1.pose, extended: hands.p1.extended } : null,
      p2: hands.p2 ? { pose: hands.p2.pose, thumbIndex: hands.p2.thumbIndex } : null,
      strain: state.strain,
      rawHands: rawHands.length,
      calibrateT: state.calibrateT,
    }),
    synth: (cfg) => { synthetic = cfg; },
    clearSynth: () => { synthetic = null; },
    forcePlay: () => {
      state.phase = 'play';
      state.timer = CONFIG.duration;
      state.solved = 0;
      state.knotStep = 0;
      state.progress = 0;
      state.strain = 0;
      state.holdT = 0;
      state.mismatchT = 0;
      state.lastPenaltyAt = -Infinity;
      state.p1State = null;
      state.p2State = null;
      state.p1Match = false;
      state.p2Match = false;
      state.pairMatch = false;
      state.resultShown = false;
      state.endT = 0;
      hands = { p1: null, p2: null };
      hideAllScreens();
      show('hud');
      els.hud.classList.remove('dim');
      updatePips();
      els.knotName.textContent = CONFIG.knots[0].name;
    },
    setTime: (sec) => { state.timer = sec; },
    setSolved: (n) => {
      state.solved = clamp(n, 0, CONFIG.knots.length);
      state.knotStep = 0;
      state.progress = 0;
      state.holdT = 0;
      state.mismatchT = 0;
      updatePips();
      const k = CONFIG.knots[Math.min(state.solved, CONFIG.knots.length - 1)];
      els.knotName.textContent = k.name;
    },
    win: () => winGame(),
    lose: () => loseGame(),
  };

  init();
})();
