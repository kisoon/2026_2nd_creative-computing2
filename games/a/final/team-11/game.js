/* 웃는 얼굴 — game.js
   바닐라 JS + MediaPipe FaceLandmarker(CDN)만 사용.
   전통 놀이 '무궁화 꽃이 피었습니다'를 2인 협동 표정 게임으로 재해석한 작품. */

(() => {
  'use strict';

  // ── 설정 ───────────────────────────────────────────────
  const VISION_VERSION = '0.10.14';
  const VISION_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VISION_VERSION}/vision_bundle.mjs`;
  const WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VISION_VERSION}/wasm`;
  const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

  const params = new URLSearchParams(location.search);
  const DEMO_PARAM = params.get('demo') === '1';
  const AUTO = params.get('auto') === '1';
  const FAIL = params.get('fail') === '1';
  const SPEED = params.get('fast') === '1' ? 0.18 : 1;
  const PLAYERS_PARAM = params.get('players') === '1' ? 1 : 2;

  const GOAL = 5;
  const MAX_PETALS = 3;
  const PASS = 0.70;
  const T_GREEN = 5.0 * SPEED;
  const T_RED = 3.9 * SPEED;
  const T_RESULT = 2.5 * SPEED;
  const HOLD = 0.8 * SPEED;
  const MIN_RED = 1.7 * SPEED;

  const START_X = 260;
  const END_X = 690;
  const FEET_Y = 414;
  const EYE = { x: 500, y: 92 };

  const EXPRESSIONS = {
    smile: {
      verb: '웃어라', label: '미소', hint: '입꼬리를 올려라',
      score: (b) => norm(avg(b.mouthSmileLeft, b.mouthSmileRight), 0.24)
    },
    jaw: {
      verb: '입을 크게 벌려라', label: '입 벌리기', hint: '턱을 크게 내려라',
      score: (b) => norm(b.jawOpen, 0.34)
    },
    pucker: {
      verb: '입을 삐죽여라', label: '입 삐죽', hint: '입을 앞으로 오므려라',
      score: (b) => norm(b.mouthPucker, 0.28)
    },
    frown: {
      verb: '입꼬리를 내려라', label: '시무룩', hint: '입꼬리를 내려라',
      score: (b) => norm(avg(b.mouthFrownLeft, b.mouthFrownRight), 0.22)
    },
    browDown: {
      verb: '눈썹을 찡그려라', label: '찡그리기', hint: '눈썹을 안쪽으로 모아라',
      score: (b) => norm(avg(b.browDownLeft, b.browDownRight), 0.16)
    },
    browUp: {
      verb: '눈썹을 치켜올려라', label: '눈썹 올리기', hint: '눈썹을 위로 크게 올려라',
      score: (b) => norm(Math.max(b.browInnerUp || 0, avg(b.browOuterUpLeft, b.browOuterUpRight)), 0.30)
    }
  };

  // 7턴 · 모두 한 걸음. 목표 5걸음.
  // 표정 담당과 움직임 담당은 시작 전에 정한다.
  const TURNS = [
    { expr: 'smile', move: 'forward' },
    { expr: 'jaw', move: 'forward' },
    { expr: 'pucker', move: 'forward' },
    { expr: 'browDown', move: 'forward' },
    { expr: 'frown', move: 'forward' },
    { expr: 'browUp', move: 'forward' },
    { expr: 'smile', move: 'forward' }
  ];

  // 한글 입력기 상태와 무관하게 물리 키로 인식한다.
  const KEY_INFO = {
    KeyF: { player: 0, move: 'forward' },
    KeyG: { player: 0, move: 'stand' },
    KeyJ: { player: 1, move: 'forward' },
    KeyK: { player: 1, move: 'stand' }
  };
  const KEY_BY_CHAR = {
    f: KEY_INFO.KeyF,
    g: KEY_INFO.KeyG,
    j: KEY_INFO.KeyJ,
    k: KEY_INFO.KeyK
  };

  const NAMES = ['1P', '2P'];

  // ── DOM ────────────────────────────────────────────────
  const $ = (id) => document.getElementById(id);
  const canvas = $('game');
  const ctx = canvas.getContext('2d');

  const ui = {
    hud: $('hud'),
    turnLabel: $('turnLabel'),
    petals: $('petals'),
    goalLabel: $('goalLabel'),
    goalFill: $('goalFill'),
    demoBadge: $('demoBadge'),
    banner: $('banner'),
    bannerKicker: $('bannerKicker'),
    bannerText: $('bannerText'),
    bannerSub: $('bannerSub'),
    bannerTimer: $('bannerTimer'),
    camView: $('camView'),
    camState: $('camState'),
    faceCount: $('faceCount'),
    cmdExprVerb: $('cmdExprVerb'),
    cmdExprLabel: $('cmdExprLabel'),
    cmdMove: $('cmdMove'),
    cmdKeys: $('cmdKeys'),
    cmdNote: $('cmdNote'),
    move0: $('move0'),
    move1: $('move1'),
    expr0: $('expr0'),
    expr1: $('expr1'),
    ready0: $('ready0'),
    ready1: $('ready1'),
    role0: $('role0'),
    role1: $('role1'),
    gauge0: $('gauge0'),
    gauge1: $('gauge1'),
    roleExprName: $('roleExprName'),
    roleMoveName: $('roleMoveName'),
    roleMoveKeys: $('roleMoveKeys'),
    btnSwapRoles: $('btnSwapRoles'),
    screens: Array.from(document.querySelectorAll('.screen')),
    screenTitle: $('screen-title'),
    screenLoading: $('screen-loading'),
    screenSetup: $('screen-setup'),
    screenResult: $('screen-result'),
    screenEnding: $('screen-ending'),
    btnGuide: $('btnGuide'),
    btnGuideCamera: $('btnGuideCamera'),
    btnGuideDemo: $('btnGuideDemo'),
    btnGuideBack: $('btnGuideBack'),
    guideMode: $('guideMode'),
    guideStep1Title: $('guideStep1Title'),
    guideStep1Body: $('guideStep1Body'),
    guideRoleChips: $('guideRoleChips'),
    guideStep2Title: $('guideStep2Title'),
    guideStep2Body: $('guideStep2Body'),
    guideKeys: $('guideKeys'),
    guideStep3Title: $('guideStep3Title'),
    guideStep3Body: $('guideStep3Body'),
    btnDemo2: $('btnDemo2'),
    btnRetry: $('btnRetry'),
    btnStart: $('btnStart'),
    btnAgain: $('btnAgain'),
    modeSolo: $('modeSolo'),
    modeDuo: $('modeDuo'),
    playMeta: $('playMeta'),
    setupTitle: $('setupTitle'),
    setupDesc: $('setupDesc'),
    rules1: $('rules1'),
    rules2: $('rules2'),
    soloNote: $('soloNote'),
    rolePick: $('rolePick'),
    statusNote: $('statusNote'),
    row1: $('row1'),
    loadTitle: $('loadTitle'),
    loadDesc: $('loadDesc'),
    loadError: $('loadError'),
    loadActions: $('loadActions'),
    setupView: $('setupView'),
    setupFace: $('setupFace'),
    setupStatus: $('setupStatus'),
    resKicker: $('resKicker'),
    resTitle: $('resTitle'),
    resLine: $('resLine'),
    resMeta: $('resMeta'),
    endKicker: $('endKicker'),
    endTitle: $('endTitle'),
    endBody: $('endBody'),
    endStats: $('endStats'),
    toast: $('toast')
  };

  const rowEls = [
    { move: ui.move0, expr: ui.expr0, ready: ui.ready0, gauge: ui.gauge0, role: ui.role0 },
    { move: ui.move1, expr: ui.expr1, ready: ui.ready1, gauge: ui.gauge1, role: ui.role1 }
  ];

  const camCtx = ui.camView.getContext('2d');
  const setupCtx = ui.setupView.getContext('2d');

  // ── 상태 ───────────────────────────────────────────────
  function makePlayer() {
    return {
      face: null,
      faceAt: 0,
      expr: 0,
      hold: 0,
      movePressed: false,
      moveWrong: false,
      moveOk: false,
      moveAdvanced: false,
      redKey: false,
      safe: false,
      ready: false
    };
  }

  const G = {
    mode: 'title',        // title | loading | setup | play | ending
    demo: false,
    time: 0,
    turnIndex: 0,
    progress: 0,
    petals: MAX_PETALS,
    caught: 0,
    walkPreview: false,
    turn: null,
    playerCount: PLAYERS_PARAM,
    exprPlayer: 0,
    movePlayer: PLAYERS_PARAM === 1 ? -1 : 1,
    players: [makePlayer(), makePlayer()],
    faces: [],
    faceCount: 0,
    camReady: false,
    modelReady: false,
    muted: false,
    hintTurn: -1,
    lastDetect: 0,
    detectErrors: 0,
    stats: { passes: 0, fails: 0 },
    endingOk: false,
    endingWhy: ''
  };

  let videoEl = null;
  let stream = null;
  let landmarker = null;
  let analysisCanvas = null;
  let analysisCtx = null;
  let toastTimer = 0;

  // ── 유틸 ───────────────────────────────────────────────
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const avg = (a, b) => ((a || 0) + (b || 0)) / 2;
  const norm = (v, t) => clamp((v || 0) / t, 0, 1);
  const roundPct = (v) => Math.round(clamp(v, 0, 1) * 100);
  const shownProgress = () => Math.min(GOAL, G.progress + (G.walkPreview ? 1 : 0));

  function showScreen(id) {
    ui.screens.forEach((s) => s.classList.toggle('hidden', s.id !== id));
  }
  function hideScreens() {
    ui.screens.forEach((s) => s.classList.add('hidden'));
  }
  function showHud() { ui.hud.classList.remove('hidden'); }
  function hideHud() { ui.hud.classList.add('hidden'); }

  function showToast(text) {
    ui.toast.textContent = text;
    ui.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => ui.toast.classList.remove('show'), 1800);
  }

  // ── 소리 ───────────────────────────────────────────────
  let audioCtx = null;

  function ensureAudio() {
    if (audioCtx) {
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    } catch (e) { /* 무시 */ }
  }

  function beep(freq, dur, opts = {}) {
    if (!audioCtx || G.muted) return;
    try {
      const t = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = opts.type || 'sine';
      osc.frequency.setValueAtTime(freq, t);
      if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to, t + dur);
      const vol = opts.gain || 0.035;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(vol, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    } catch (e) { /* 무시 */ }
  }

  function cue(kind) {
    ensureAudio();
    if (kind === 'green') {
      beep(523.25, 0.14, { gain: 0.022 });
      setTimeout(() => beep(659.25, 0.2, { gain: 0.02 }), 120);
    } else if (kind === 'red') {
      beep(196, 0.32, { type: 'sawtooth', to: 147, gain: 0.026 });
    } else if (kind === 'pass') {
      beep(659.25, 0.12, { gain: 0.025 });
      setTimeout(() => beep(880, 0.22, { gain: 0.022 }), 110);
    } else if (kind === 'fail') {
      beep(170, 0.38, { type: 'triangle', to: 110, gain: 0.03 });
    } else if (kind === 'bloom') {
      beep(523.25, 0.3, { gain: 0.02 });
      setTimeout(() => beep(659.25, 0.35, { gain: 0.02 }), 160);
      setTimeout(() => beep(783.99, 0.6, { gain: 0.018 }), 340);
    }
  }

  // ── 노래 ───────────────────────────────────────────────
  let chantTimers = [];

  function chant() {
    stopChant();
    if (SPEED < 1 || G.muted) return;
    ensureAudio();

    // 단순한 5음계 멜로디. 외부 음원 없이 합성한다.
    const melody = [392.0, 440.0, 523.25, 587.33, 523.25, 440.0, 392.0];
    melody.forEach((f, i) => {
      chantTimers.push(setTimeout(() => beep(f, 0.26, { type: 'triangle', gain: 0.016 }), i * 360));
    });

    // 브라우저 음성으로 노랫말을 또박또박 읊는다. (한국어 음성 우선)
    if (!('speechSynthesis' in window)) return;
    try {
      const synth = window.speechSynthesis;
      const voices = synth.getVoices ? synth.getVoices() : [];
      const ko = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('ko'));
      const words = [
        { text: '무궁화', pitch: 1.18, rate: 0.82 },
        { text: '꽃이', pitch: 1.34, rate: 0.9 },
        { text: '피었습니다', pitch: 1.06, rate: 0.8 }
      ];
      words.forEach((w) => {
        const u = new SpeechSynthesisUtterance(w.text);
        u.lang = 'ko-KR';
        u.pitch = w.pitch;
        u.rate = w.rate;
        u.volume = 0.85;
        if (ko) u.voice = ko;
        synth.speak(u);
      });
    } catch (e) { /* 음성 미지원 시 멜로디만 */ }
  }

  function stopChant() {
    chantTimers.forEach((id) => clearTimeout(id));
    chantTimers = [];
    try {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    } catch (e) { /* 무시 */ }
  }

  // ── 카메라 / 모델 ──────────────────────────────────────
  async function startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('이 브라우저에서는 카메라를 사용할 수 없습니다.');
    }
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false
    });

    videoEl = document.createElement('video');
    videoEl.autoplay = true;
    videoEl.muted = true;
    videoEl.playsInline = true;
    videoEl.srcObject = stream;
    videoEl.style.cssText = 'position:fixed;left:-10px;top:-10px;width:1px;height:1px;opacity:0;pointer-events:none;';
    document.body.appendChild(videoEl);

    try {
      await Promise.race([
        videoEl.play(),
        new Promise((resolve) => setTimeout(resolve, 1500))
      ]);
    } catch (e) { /* 아래 readyState 검사로 대체 */ }

    analysisCanvas = document.createElement('canvas');
    analysisCanvas.width = 480;
    analysisCanvas.height = 360;
    analysisCtx = analysisCanvas.getContext('2d', { willReadFrequently: true });

    G.camReady = true;
    G.lastDetect = 0;
  }

  async function loadModel() {
    const vision = await import(VISION_URL);
    const fileset = await vision.FilesetResolver.forVisionTasks(WASM_URL);
    const options = {
      baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' },
      runningMode: 'VIDEO',
      numFaces: 2,
      outputFaceBlendshapes: true,
      minFaceDetectionConfidence: 0.5
    };
    try {
      landmarker = await vision.FaceLandmarker.createFromOptions(fileset, options);
    } catch (e) {
      options.baseOptions.delegate = 'CPU';
      landmarker = await vision.FaceLandmarker.createFromOptions(fileset, options);
    }
    G.modelReady = true;
  }

  function stopCamera() {
    try {
      if (stream) stream.getTracks().forEach((t) => t.stop());
    } catch (e) { /* 무시 */ }
    stream = null;
    if (videoEl) {
      try {
        videoEl.pause();
        videoEl.srcObject = null;
        videoEl.remove();
      } catch (e) { /* 무시 */ }
      videoEl = null;
    }
    G.camReady = false;
    G.faces = [];
    G.faceCount = 0;
    analysisCanvas = null;
    analysisCtx = null;
  }

  function showLoading(title, desc) {
    ui.loadTitle.textContent = title;
    ui.loadDesc.textContent = desc;
    ui.loadError.classList.add('hidden');
    ui.loadActions.classList.add('hidden');
    ui.loadError.textContent = '';
    ui.screenLoading.querySelector('.spinner').classList.remove('hidden');
  }

  function showLoadError(title, desc, err) {
    G.mode = 'error';
    ui.loadTitle.textContent = title;
    ui.loadDesc.textContent = desc;
    ui.loadError.textContent = err && err.message
      ? `내용: ${err.message}`
      : '원인을 확인하지 못했습니다.';
    ui.loadError.classList.remove('hidden');
    ui.loadActions.classList.remove('hidden');
    ui.screenLoading.querySelector('.spinner').classList.add('hidden');
  }

  async function beginFlow() {
    if (G.mode === 'loading') return;
    G.mode = 'loading';
    ensureAudio();
    hideHud();
    hideScreens();
    showScreen('screen-loading');
    showLoading('카메라를 준비하는 중…', '브라우저 상단의 카메라 권한 요청을 허용해 주세요.');

    if (!G.camReady) {
      try {
        await startCamera();
      } catch (err) {
        showLoadError(
          '카메라를 켜지 못했습니다.',
          '카메라 권한을 허용했는지, 다른 앱이 카메라를 쓰고 있지 않은지 확인해 주세요. 로컬 서버(http://localhost)로 열었는지도 확인해 주세요.',
          err
        );
        return;
      }
    }

    if (!G.modelReady) {
      showLoading('표정 인식 모델을 불러오는 중…', '처음 한 번은 인터넷에서 약 3MB의 모델을 내려받습니다. 잠시만 기다려 주세요.');
      try {
        await loadModel();
      } catch (err) {
        showLoadError(
          '표정 인식 모델을 불러오지 못했습니다.',
          '인터넷 연결을 확인한 뒤 다시 시도하거나, 카메라 없이 데모로 둘러보세요.',
          err
        );
        return;
      }
    }

    G.mode = 'setup';
    hideScreens();
    showScreen('screen-setup');
    G.faceCount = 0;
    updateSetupForMode();
  }

  // ── 얼굴 인식 ──────────────────────────────────────────
  function parseFaces(result) {
    const faces = [];
    const lms = result.faceLandmarks || [];
    const shapes = result.faceBlendshapes || [];

    for (let i = 0; i < lms.length; i++) {
      const lm = lms[i];
      let minX = 1, minY = 1, maxX = 0, maxY = 0;
      for (let j = 0; j < lm.length; j++) {
        const p = lm[j];
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      const blends = {};
      const cats = (shapes[i] && shapes[i].categories) || [];
      for (let c = 0; c < cats.length; c++) {
        blends[cats[c].categoryName] = cats[c].score;
      }
      const nose = lm[1] || { x: 0.5, y: 0.5 };
      faces.push({
        nose: { x: nose.x, y: nose.y },
        box: { xMin: minX, yMin: minY, xMax: maxX, yMax: maxY },
        blends
      });
    }

    faces.sort((a, b) => a.nose.x - b.nose.x);
    G.faces = faces;
    G.faceCount = faces.length;
    assignFaces();
  }

  function assignFaces() {
    const faces = G.faces;

    if (G.playerCount === 1) {
      const now = performance.now();
      const p = G.players[0];
      if (faces.length) {
        p.face = faces[0];
        p.faceAt = now;
      } else if (now - p.faceAt > 700) {
        p.face = null;
      }
      G.players[1].face = null;
      return;
    }

    const assigned = [null, null];
    if (faces.length === 1) {
      const idx = faces[0].nose.x < 0.5 ? 0 : 1;
      assigned[idx] = faces[0];
    } else if (faces.length >= 2) {
      assigned[0] = faces[0];
      assigned[1] = faces[faces.length - 1];
    }

    // 얼굴이 한순간 놓쳐도 바로 실패하지 않도록 0.7초 유예
    const now = performance.now();
    G.players.forEach((p, i) => {
      if (assigned[i]) {
        p.face = assigned[i];
        p.faceAt = now;
      } else if (now - p.faceAt > 700) {
        p.face = null;
      }
    });
  }

  function tickDetection(now) {
    if (G.mode !== 'setup' && G.mode !== 'play') return;
    if (!landmarker || !G.camReady || !videoEl || !analysisCanvas) return;
    if (videoEl.readyState < 2) return;
    if (now - G.lastDetect < 70) return;
    G.lastDetect = now;

    try {
      analysisCtx.save();
      analysisCtx.translate(analysisCanvas.width, 0);
      analysisCtx.scale(-1, 1);
      analysisCtx.drawImage(videoEl, 0, 0, analysisCanvas.width, analysisCanvas.height);
      analysisCtx.restore();

      const result = landmarker.detectForVideo(analysisCanvas, now);
      parseFaces(result);
      G.detectErrors = 0;

      if (G.mode === 'setup') updateSetupStatus();
    } catch (err) {
      G.detectErrors += 1;
      if (G.detectErrors === 1) console.warn('표정 인식 오류', err);
    }
  }

  // ── 화면 갱신 ─────────────────────────────────────────
  function renderPetals() {
    let html = '';
    for (let i = 0; i < MAX_PETALS; i++) {
      html += `<span class="${i < G.petals ? '' : 'lost'}">✿</span>`;
    }
    ui.petals.innerHTML = html;
  }

  function updateHud() {
    const shown = shownProgress();
    ui.turnLabel.textContent = `${Math.min(G.turnIndex + 1, TURNS.length)} / ${TURNS.length}`;
    ui.goalLabel.textContent = `${shown} / ${GOAL}`;
    ui.goalFill.style.width = `${(shown / GOAL) * 100}%`;
    renderPetals();
  }

  function updateSetupStatus() {
    if (G.mode !== 'setup') return;
    const n = G.faceCount;
    const solo = G.playerCount === 1;
    const need = solo ? 1 : 2;
    ui.setupFace.textContent = solo ? `${Math.min(n, 1)} / 1 얼굴` : `${n} / 2 얼굴`;
    ui.setupFace.classList.toggle('ok', n >= need);
    ui.setupFace.classList.toggle('bad', n < need);
    if (n >= need) {
      ui.setupStatus.textContent = solo
        ? '얼굴이 보입니다. 무궁화밭으로 들어가세요.'
        : '두 얼굴이 보입니다. 무궁화밭으로 들어가세요.';
    } else if (n === 1) {
      ui.setupStatus.textContent = solo
        ? '얼굴을 화면 중앙에 맞춰 주세요.'
        : '한 얼굴만 보입니다. 두 사람이 나란히 보이도록 맞춰 주세요.';
    } else {
      ui.setupStatus.textContent = solo
        ? '얼굴을 화면 안에 맞춰 주세요.'
        : '두 얼굴을 화면 안에 맞춰 주세요.';
    }
  }

  function setPlayerCount(n, announce) {
    G.playerCount = n === 1 ? 1 : 2;
    if (G.playerCount === 1) {
      G.exprPlayer = 0;
      G.movePlayer = -1;
    } else {
      G.exprPlayer = 0;
      G.movePlayer = 1;
    }
    updateModeUI();
    if (announce) {
      showToast(G.playerCount === 1 ? '1인 모드 · 카메라만' : '2인 모드 · 함께');
    }
  }

  function updateModeUI() {
    ui.modeSolo.classList.toggle('active', G.playerCount === 1);
    ui.modeDuo.classList.toggle('active', G.playerCount === 2);
    ui.playMeta.innerHTML = G.playerCount === 1
      ? '1인 · 카메라만 · 약 2분 · 표정 인식 모델은 인터넷에서 한 번 내려받습니다.<br>영상은 이 브라우저 밖으로 나가지 않습니다.'
      : '2인 협동 · 약 2분 · 표정 인식 모델은 인터넷에서 한 번 내려받습니다.<br>영상은 이 브라우저 밖으로 나가지 않습니다.';
    const stage = document.getElementById('stage');
    if (stage) {
      stage.setAttribute('aria-label', G.playerCount === 1
        ? '웃는 얼굴 — 1인 무궁화 꽃이 피었습니다'
        : '웃는 얼굴 — 2인 협동 무궁화 꽃이 피었습니다');
    }
    updateRoleUI();
    updateGuide();
    if (G.mode === 'setup') updateSetupForMode();
  }

  function updateSetupForMode() {
    const solo = G.playerCount === 1;
    ui.setupTitle.textContent = solo ? '얼굴이 보여야 합니다' : '두 얼굴이 보여야 합니다';
    ui.setupDesc.textContent = solo
      ? '혼자 모드입니다. 얼굴이 화면 안에 들어오게 앉고, 표정은 크게 지어 주세요.'
      : '왼쪽 1P, 오른쪽 2P. 두 얼굴이 모두 보이게 나란히 앉고, 표정은 크게 지어 주세요.';
    ui.rules1.classList.toggle('hidden', !solo);
    ui.rules2.classList.toggle('hidden', solo);
    ui.rolePick.classList.toggle('hidden', solo);
    ui.soloNote.classList.toggle('hidden', !solo);
    updateSetupStatus();
  }

  function showGuide() {
    G.mode = 'guide';
    hideHud();
    hideScreens();
    showScreen('screen-guide');
    updateGuide();
  }

  function showTitle() {
    G.mode = 'title';
    hideHud();
    hideScreens();
    showScreen('screen-title');
    updateModeUI();
  }

  function updateGuide() {
    const solo = G.playerCount === 1;
    ui.guideMode.textContent = solo ? '1인 · 카메라만' : '2인 · 함께';

    if (solo) {
      ui.guideStep1Title.textContent = '혼자 플레이합니다';
      ui.guideStep1Body.textContent = '키보드 없이 카메라 표정만 사용합니다.';
      ui.guideStep2Title.textContent = '초록불 — 표정을 준비합니다';
      ui.guideStep2Body.textContent = '노래가 끝나기 전에 다음 표정을 미리 준비하세요.';
      ui.guideStep3Title.textContent = '빨간불 — 술래가 돌아보면';
      ui.guideStep3Body.textContent = '표정을 1초 동안 유지하면 한 걸음 나아갑니다.';
    } else {
      ui.guideStep1Title.textContent = '역할을 나눕니다';
      ui.guideStep1Body.textContent = '한 사람은 표정을, 한 사람은 움직임을 맡습니다. 시작 전에 역할을 바꿀 수 있습니다.';
      ui.guideStep2Title.textContent = '초록불 — 노래가 끝나기 전에';
      ui.guideStep2Body.textContent = '움직임 담당이 F 또는 J를 한 번 누르면 캐릭터가 바로 한 걸음 움직입니다.';
      ui.guideStep3Title.textContent = '빨간불 — 술래가 돌아보면';
      ui.guideStep3Body.textContent = '키보드에서 손을 떼고, 화면에 나온 표정을 1초 동안 유지합니다.';
    }

    ui.guideRoleChips.classList.toggle('hidden', solo);
    ui.guideKeys.classList.toggle('hidden', solo);
  }

  function updateCamCaption() {
    const need = G.playerCount === 1 ? 1 : 2;
    const shown = G.playerCount === 1 ? Math.min(G.faceCount, 1) : G.faceCount;
    ui.faceCount.textContent = G.demo ? 'DEMO' : `${shown} / ${need}`;
    ui.camState.textContent = G.demo ? '데모 모드' : (G.camReady ? '표정 인식' : '카메라 대기');
  }

  function updateRoleUI() {
    const solo = G.playerCount === 1;
    const e = G.exprPlayer;
    const m = G.movePlayer;

    ui.row1.classList.toggle('hidden', solo);
    ui.statusNote.textContent = solo
      ? '표정을 지키면 다음 걸음.'
      : '표정 담당과 움직임 담당, 둘 다 통과해야 다음 걸음.';

    ui.roleExprName.textContent = NAMES[e] || '—';
    ui.roleMoveName.textContent = solo ? '—' : (NAMES[m] || '—');
    ui.roleMoveKeys.textContent = solo ? '카메라만' : 'F · J';

    [0, 1].forEach((i) => {
      if (solo && i === 1) return;
      const isExpr = i === e;
      const roleEl = i === 0 ? ui.role0 : ui.role1;
      roleEl.textContent = isExpr ? '표정' : '움직임';
      roleEl.className = 'p-role ' + (isExpr ? 'expr' : 'move');
      const gauge = i === 0 ? ui.gauge0 : ui.gauge1;
      const move = i === 0 ? ui.move0 : ui.move1;
      gauge.classList.toggle('hidden', !isExpr);
      move.classList.toggle('hidden', isExpr);
    });
  }

  function updateCommand() {
    const t = G.turn;
    if (!t) return;
    const ex = EXPRESSIONS[t.cfg.expr];
    ui.cmdExprVerb.textContent = ex.verb;
    ui.cmdExprLabel.textContent = ex.label;
    const forward = t.cfg.move === 'forward';

    if (G.playerCount === 1) {
      ui.cmdMove.textContent = forward ? '성공 시 한 걸음' : '성공 시 제자리';
      ui.cmdKeys.classList.add('hidden');
      ui.cmdNote.textContent = forward
        ? '혼자 모드. 표정을 지키면 한 걸음 앞으로. 키보드는 쓰지 않습니다.'
        : '혼자 모드. 표정을 지키면 제자리에서 숨을 고릅니다.';
      return;
    }

    const keyHtml = forward
      ? '<span class="key hot big">F</span><span class="key hot big">J</span>'
      : '<span class="key hot big">G</span><span class="key hot big">K</span>';

    ui.cmdMove.textContent = forward ? '앞으로' : '숨죽이기';
    ui.cmdKeys.classList.remove('hidden');
    ui.cmdKeys.innerHTML = keyHtml;
    ui.cmdNote.textContent = `표정 ${NAMES[G.exprPlayer]} · 움직임 ${NAMES[G.movePlayer]}. 초록불에는 F 또는 J를 한 번 누르세요.`;
  }

  function updateRows() {
    const t = G.turn;
    G.players.forEach((p, i) => {
      if (G.playerCount === 1 && i === 1) return;
      const el = rowEls[i];
      const isExpr = i === G.exprPlayer;
      el.expr.style.width = `${roundPct(p.expr)}%`;
      el.expr.style.background = p.expr >= PASS ? 'var(--sage)' : 'var(--coral)';

      el.move.className = 'p-move' + (isExpr ? ' hidden' : '');
      let ready = false;

      if (!t) {
        el.ready.textContent = '·';
        el.ready.classList.remove('on');
        return;
      }

      if (isExpr) {
        ready = p.safe;
      } else if (t.phase === 'green') {
        if (p.moveWrong) {
          el.move.textContent = '다른 움직임';
          el.move.classList.add('bad');
        } else if (p.movePressed) {
          el.move.textContent = '움직임 ✓';
          el.move.classList.add('ok');
          ready = true;
        } else {
          el.move.textContent = '대기';
        }
      } else if (t.phase === 'red') {
        if (!p.moveOk) {
          el.move.textContent = '움직임 ✗';
          el.move.classList.add('bad');
        } else if (p.redKey) {
          el.move.textContent = '손 ✗';
          el.move.classList.add('bad');
        } else {
          el.move.textContent = '통과';
          el.move.classList.add('ok');
          ready = true;
        }
      }

      el.ready.textContent = ready ? '✓' : '·';
      el.ready.classList.toggle('on', ready);
    });
  }

  // ── 게임 진행 ─────────────────────────────────────────
  function resetTurnPlayer(p) {
    p.expr = 0;
    p.hold = 0;
    p.movePressed = false;
    p.moveWrong = false;
    p.moveOk = false;
    p.moveAdvanced = false;
    p.redKey = false;
    p.safe = false;
    p.ready = false;
  }

  function startGame(isDemo) {
    G.demo = !!isDemo;
    G.mode = 'play';
    G.turnIndex = 0;
    G.progress = 0;
    G.petals = MAX_PETALS;
    G.caught = 0;
    G.stats = { passes: 0, fails: 0 };
    G.players = [makePlayer(), makePlayer()];
    G.endingOk = false;
    G.endingWhy = '';
    G.time = 0;

    if (G.playerCount === 1) {
      G.exprPlayer = 0;
      G.movePlayer = -1;
    }

    if (isDemo) {
      G.faceCount = 2;
      G.faces = [];
    }

    ui.demoBadge.classList.toggle('hidden', !isDemo);
    updateCamCaption();
    updateRoleUI();
    hideScreens();
    showHud();
    ensureAudio();
    updateHud();
    startTurn(0);
  }

  function startTurn(index) {
    if (index >= TURNS.length) {
      endGame(false, 'turns');
      return;
    }
    G.turnIndex = index;
    G.hintTurn = -1;
    G.walkPreview = false;
    G.turn = {
      index,
      cfg: TURNS[index],
      phase: 'green',
      t: T_GREEN,
      elapsed: 0,
      redElapsed: 0,
      success: false,
      autoDone: false
    };
    G.players.forEach(resetTurnPlayer);

    document.body.dataset.phase = 'green';
    document.body.dataset.turn = String(index + 1);

    const ex = EXPRESSIONS[G.turn.cfg.expr];
    const forward = G.turn.cfg.move === 'forward';

    ui.banner.classList.remove('red');
    ui.bannerKicker.textContent = '술래가 노래한다';
    ui.bannerText.textContent = '무궁화 꽃이 피었습니다';
    ui.bannerSub.innerHTML = G.playerCount === 1
      ? `이번 표정 <b>${ex.label}</b> · 혼자`
      : `이번 표정 <b>${ex.label}</b> · 움직임 <b>F / J</b>`;
    ui.bannerTimer.style.width = '100%';

    updateRoleUI();
    updateCommand();
    updateHud();
    updateRows();

    hideScreens();
    showHud();
    cue('green');
    chant();
  }

  function applyMoveKey(playerIndex, move) {
    if (G.mode !== 'play' || !G.turn) return;
    if (G.playerCount === 1) return;
    if (!G.players[G.movePlayer]) return;

    if (G.turn.phase === 'green') {
      const m = G.players[G.movePlayer];
      m.movePressed = true;
      if (move !== G.turn.cfg.move) {
        m.moveWrong = true;
      } else if (!m.moveAdvanced) {
        m.moveAdvanced = true;
        if (G.turn.cfg.move === 'forward') {
          G.walkPreview = true;
          updateHud();
        }
      }
    } else if (G.turn.phase === 'red') {
      const m = G.players[G.movePlayer];
      m.redKey = true;
    }
  }

  function enterRed() {
    const t = G.turn;
    if (!t || t.phase !== 'green') return;
    t.phase = 'red';
    t.t = T_RED;
    t.redElapsed = 0;
    document.body.dataset.phase = 'red';
    stopChant();

    G.players.forEach((p) => {
      p.moveOk = p.movePressed && !p.moveWrong;
      p.hold = 0;
      p.safe = false;
      p.ready = false;
      p.redKey = false;
    });

    const ex = EXPRESSIONS[t.cfg.expr];
    ui.banner.classList.add('red');
    ui.bannerKicker.textContent = '술래가 돌아보았다';
    ui.bannerText.textContent = '표정을 지어라';
    ui.bannerSub.innerHTML = G.playerCount === 1
      ? `<b>${ex.verb}</b> · ${ex.hint}<br>손을 떼고 1초 유지`
      : `<b>${ex.verb}</b> · ${ex.hint}<br>손을 떼고, 표정 ${NAMES[G.exprPlayer]} 1초 유지`;
    ui.bannerTimer.style.width = '100%';

    ui.cmdMove.textContent = G.playerCount === 1 ? '표정 유지' : '멈춰라';
    ui.cmdKeys.classList.add('hidden');
    ui.cmdNote.textContent = G.playerCount === 1
      ? '혼자 모드 — 표정을 유지하세요. 키보드는 쓰지 않습니다.'
      : `움직임 ${NAMES[G.movePlayer]}은 손을 떼고, 표정 ${NAMES[G.exprPlayer]}은 표정을 유지하세요.`;

    updateRows();
    cue('red');
  }

  function updateGreen(dt) {
    const t = G.turn;
    if (!t) return;
    t.t -= dt;
    t.elapsed += dt;

    const ex = EXPRESSIONS[t.cfg.expr];

    G.players.forEach((p, i) => {
      if (i !== G.exprPlayer) {
        p.expr = 0;
      } else if (G.demo) {
        p.expr = 0;
      } else if (p.face) {
        p.expr = clamp(ex.score(p.face.blends), 0, 1);
      } else {
        p.expr = 0;
      }
    });

    ui.bannerTimer.style.width = `${clamp(t.t / T_GREEN, 0, 1) * 100}%`;

    if (AUTO && G.playerCount === 2 && !t.autoDone && t.elapsed > 0.35 * SPEED) {
      t.autoDone = true;
      const wrong = FAIL
        ? (t.cfg.move === 'forward' ? 'stand' : 'forward')
        : t.cfg.move;
      applyMoveKey(G.movePlayer, wrong);
    }

    updateRows();
    if (t.t <= 0) enterRed();
  }

  function updateRed(dt) {
    const t = G.turn;
    if (!t) return;
    t.t -= dt;
    t.redElapsed += dt;

    const ex = EXPRESSIONS[t.cfg.expr];
    const e = G.players[G.exprPlayer];
    const m = G.playerCount === 2 ? G.players[G.movePlayer] : null;

    if (G.demo) {
      e.expr = t.redElapsed > 0.5 * SPEED ? 1 : 0;
    } else if (e.face) {
      e.expr = clamp(ex.score(e.face.blends), 0, 1);
    } else {
      e.expr = 0;
      if (!e.safe) e.hold = 0;
    }

    if (!e.safe) {
      if (e.expr >= PASS) e.hold += dt;
      else e.hold = Math.max(0, e.hold - dt * 2);
      if (e.hold >= HOLD) e.safe = true;
    }
    e.ready = e.safe;

    if (m) m.expr = 0;

    updateRows();
    ui.bannerTimer.style.width = `${clamp(t.t / T_RED, 0, 1) * 100}%`;

    const moveOk = G.playerCount === 1 ? true : (m.moveOk && !m.redKey);
    if (t.redElapsed >= MIN_RED && e.safe && moveOk) {
      endTurn(true);
      return;
    }
    if (t.t <= 0) {
      endTurn(e.safe && moveOk);
    }
  }

  function endTurn(success) {
    const t = G.turn;
    if (!t || t.phase === 'result') return;

    t.phase = 'result';
    t.t = T_RESULT;
    t.success = success;
    document.body.dataset.phase = 'result';

    const cfg = t.cfg;
    const reasons = [];
    const e = G.players[G.exprPlayer];
    const m = G.playerCount === 2 ? G.players[G.movePlayer] : null;

    if (!success) {
      if (m) {
        if (!m.moveOk) {
          reasons.push(m.moveWrong
            ? `${NAMES[G.movePlayer]}(움직임)가 다른 키를 눌렀다.`
            : `${NAMES[G.movePlayer]}(움직임)가 움직이지 않았다.`);
        } else if (m.redKey) {
          reasons.push(`${NAMES[G.movePlayer]}(움직임)의 손이 빨간불에 움직였다.`);
        }
      }
      if (!e.safe) {
        if (G.playerCount === 1) {
          if (!G.demo && !e.face) reasons.push('얼굴이 보이지 않았다.');
          else reasons.push('표정이 늦었다.');
        } else if (!G.demo && !e.face) {
          reasons.push(`${NAMES[G.exprPlayer]}(표정)의 얼굴이 보이지 않았다.`);
        } else {
          reasons.push(`${NAMES[G.exprPlayer]}(표정)의 표정이 늦었다.`);
        }
      }
      if (reasons.length === 0) reasons.push(G.playerCount === 1 ? '표정이 늦었다.' : '두 사람의 호흡이 맞지 않았다.');
    }

    if (success) {
      if (cfg.move === 'forward') G.progress = Math.min(GOAL, G.progress + 1);
      G.stats.passes += 1;
      cue('pass');
    } else {
      G.petals = Math.max(0, G.petals - 1);
      G.caught += 1;
      G.stats.fails += 1;
      cue('fail');
    }
    G.walkPreview = false;

    updateHud();
    hideHud();
    hideScreens();
    showScreen('screen-result');

    const solo = G.playerCount === 1;
    const moveLabel = cfg.move === 'forward'
      ? (solo ? '한 걸음' : '앞으로')
      : (solo ? '제자리' : '숨죽이기');
    ui.resKicker.textContent = `턴 ${t.index + 1} / ${TURNS.length} · ${moveLabel}`;
    ui.resTitle.textContent = success ? '통과' : '잡혔다';
    ui.resTitle.className = success ? 'ok' : 'bad';
    if (success) {
      const line = solo
        ? (cfg.move === 'forward' ? '표정을 지켰다.<br>한 걸음 앞으로.' : '표정을 지켰다.<br>제자리를 지켰다.')
        : (cfg.move === 'forward' ? '표정 담당과 움직임 담당, 둘 다 해냈다.<br>한 걸음 앞으로.' : '둘 다 제자리를 지켰다.');
      ui.resLine.innerHTML = line + (G.progress >= GOAL ? '<br><span class="goal-near">꽃이 눈앞이다.</span>' : '');
    } else {
      ui.resLine.innerHTML = reasons.map((r) => `· ${r}`).join('<br>');
    }
    ui.resMeta.textContent = `걸음 ${G.progress} / ${GOAL} · 꽃잎 ${G.petals} / ${MAX_PETALS}`;
  }

  function finishTurn() {
    if (G.petals <= 0) {
      endGame(false, 'petals');
      return;
    }
    if (G.progress >= GOAL) {
      endGame(true, 'goal');
      return;
    }
    if (G.turnIndex + 1 >= TURNS.length) {
      endGame(false, 'turns');
      return;
    }
    startTurn(G.turnIndex + 1);
  }

  function endGame(success, why) {
    G.mode = 'ending';
    G.endingOk = success;
    G.endingWhy = why;
    document.body.dataset.phase = 'ending';
    hideHud();
    hideScreens();
    showScreen('screen-ending');
    stopCamera();
    stopChant();

    cue(success ? 'bloom' : 'fail');

    ui.endKicker.textContent = success
      ? '무궁화 꽃이 피었습니다 · 끝'
      : '무궁화 꽃이 피었습니다 · 끝';
    ui.endTitle.textContent = success ? '꽃이 피었다' : '꽃은 피지 않았다';

    if (success) {
      ui.endBody.innerHTML = G.playerCount === 1
        ? [
          '<p>꽃 앞에 섰다.</p>',
          '<p>술래는 더 이상 돌아보지 않는다.</p>',
          '<p>마지막으로 나는, 어떤 표정을 지어야 할지 몰라<br>가만히 있었다.</p>',
          '<p>그때, 꽃이 피었다.<br>아무도 명령하지 않은 표정이었다.</p>'
        ].join('')
        : [
          '<p>꽃 앞에 섰다.</p>',
          '<p>술래는 더 이상 돌아보지 않는다.</p>',
          '<p>마지막으로 우리는, 어떤 표정을 지어야 할지 몰라<br>서로를 보았다.</p>',
          '<p>그때, 꽃이 피었다.<br>아무도 명령하지 않은 표정이었다.</p>'
        ].join('');
    } else {
      const first = why === 'petals' ? '꽃잎이 다 떨어졌다.' : '노래가 끝났다.';
      ui.endBody.innerHTML = G.playerCount === 1
        ? [
          `<p>${first}</p>`,
          '<p>술래는 계속 노래한다.<br>“무궁화 꽃이 피었습니다.”</p>',
          '<p>나는 계속 표정을 지어야 한다.<br>어떤 표정인지는, 아무도 말해주지 않는다.</p>',
          '<p>다시, 혼자.</p>'
        ].join('')
        : [
          `<p>${first}</p>`,
          '<p>술래는 계속 노래한다.<br>“무궁화 꽃이 피었습니다.”</p>',
          '<p>우리는 계속 표정을 지어야 한다.<br>어떤 표정인지는, 아무도 말해주지 않는다.</p>',
          '<p>다시, 두 사람.</p>'
        ].join('');
    }
    ui.btnAgain.textContent = G.playerCount === 1 ? '다시, 혼자' : '다시, 두 사람';

    const stats = [
      ['턴', `${Math.min(G.turnIndex + 1, TURNS.length)} / ${TURNS.length}`],
      ['걸음', `${G.progress} / ${GOAL}`],
      ['꽃잎', `${G.petals} / ${MAX_PETALS}`],
      ['잡힌 횟수', `${G.caught}회`]
    ];
    ui.endStats.innerHTML = stats.map(([label, value]) =>
      `<div class="stat"><span class="stat-label">${label}</span><span class="stat-value">${value}</span></div>`
    ).join('');
  }

  // ── 입력 ──────────────────────────────────────────────
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    if (e.code === 'KeyM' || e.key === 'm' || e.key === 'M') {
      G.muted = !G.muted;
      if (G.muted) stopChant();
      showToast(G.muted ? '소리 끔' : '소리 켬');
      return;
    }

    const info = KEY_INFO[e.code] || KEY_BY_CHAR[(e.key || '').toLowerCase()];
    if (!info) return;
    e.preventDefault();

    if (G.mode === 'play' && G.turn) {
      if (G.playerCount === 1) {
        if (G.hintTurn !== G.turnIndex) {
          G.hintTurn = G.turnIndex;
          showToast('혼자 모드 — 키보드 없이 카메라 표정으로 플레이합니다.');
        }
        return;
      }
      if (G.turn.phase === 'green' && info.move !== G.turn.cfg.move) {
        if (G.hintTurn !== G.turnIndex) {
          G.hintTurn = G.turnIndex;
          showToast('이번 턴은 앞으로 — F 또는 J를 누르세요.');
        }
      }
      applyMoveKey(info.player, info.move);
    }
  }, { passive: false });

  ui.btnGuide.addEventListener('click', () => {
    showGuide();
  });

  ui.btnGuideCamera.addEventListener('click', () => {
    ensureAudio();
    beginFlow();
  });

  ui.btnGuideDemo.addEventListener('click', () => {
    ensureAudio();
    startGame(true);
  });

  ui.btnGuideBack.addEventListener('click', () => {
    showTitle();
  });

  ui.btnDemo2.addEventListener('click', () => {
    ensureAudio();
    startGame(true);
  });

  ui.btnRetry.addEventListener('click', () => {
    ensureAudio();
    beginFlow();
  });

  ui.btnStart.addEventListener('click', () => {
    ensureAudio();
    const need = G.playerCount === 1 ? 1 : 2;
    if (G.faceCount < need) {
      showToast(G.playerCount === 1
        ? '얼굴이 보이지 않으면 표정 판정이 어렵습니다.'
        : '두 얼굴이 모두 보이지 않으면 표정 판정이 어려울 수 있습니다.');
    }
    startGame(false);
  });

  ui.modeSolo.addEventListener('click', () => {
    if (G.mode === 'title') setPlayerCount(1, true);
  });
  ui.modeDuo.addEventListener('click', () => {
    if (G.mode === 'title') setPlayerCount(2, true);
  });

  if (ui.btnSwapRoles) {
    ui.btnSwapRoles.addEventListener('click', () => {
      if (G.mode !== 'setup') return;
      const prevExpr = G.exprPlayer;
      G.exprPlayer = G.movePlayer;
      G.movePlayer = prevExpr;
      updateRoleUI();
      showToast(`표정 ${NAMES[G.exprPlayer]} · 움직임 ${NAMES[G.movePlayer]}`);
    });
  }

  ui.btnAgain.addEventListener('click', () => {
    location.reload();
  });

  window.addEventListener('beforeunload', stopCamera);

  // ── 그리기 도우미 ─────────────────────────────────────
  function quad(a, c, b, t) {
    const u = 1 - t;
    return {
      x: u * u * a.x + 2 * u * t * c.x + t * t * b.x,
      y: u * u * a.y + 2 * u * t * c.y + t * t * b.y
    };
  }

  function drawBackground() {
    const g = ctx.createLinearGradient(0, 0, 0, 620);
    g.addColorStop(0, '#1b1311');
    g.addColorStop(0.45, '#14100e');
    g.addColorStop(1, '#0b0908');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1000, 620);

    const rg = ctx.createRadialGradient(EYE.x, EYE.y, 10, EYE.x, EYE.y, 430);
    rg.addColorStop(0, 'rgba(224, 138, 118, 0.13)');
    rg.addColorStop(0.45, 'rgba(224, 138, 118, 0.04)');
    rg.addColorStop(1, 'rgba(224, 138, 118, 0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, 1000, 620);

    // 먼 지평선
    ctx.strokeStyle = 'rgba(244, 236, 224, 0.045)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(60, 312);
    ctx.bezierCurveTo(280, 288, 420, 322, 520, 306);
    ctx.bezierCurveTo(660, 284, 780, 318, 940, 300);
    ctx.stroke();
  }

  function drawGround() {
    const g = ctx.createLinearGradient(0, 402, 0, 430);
    g.addColorStop(0, 'rgba(120, 96, 72, 0.03)');
    g.addColorStop(1, 'rgba(120, 96, 72, 0.17)');
    ctx.fillStyle = g;
    ctx.fillRect(100, 404, 840, 24);

    ctx.strokeStyle = 'rgba(244, 236, 224, 0.11)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(80, 404);
    ctx.lineTo(950, 404);
    ctx.stroke();

    // 걸음 표식
    const shown = shownProgress();
    for (let i = 1; i <= GOAL; i++) {
      const x = START_X + (i / GOAL) * (END_X - START_X);
      const done = i <= shown;
      ctx.fillStyle = done ? 'rgba(224, 138, 118, 0.9)' : 'rgba(244, 236, 224, 0.16)';
      ctx.beginPath();
      ctx.arc(x, 418, done ? 2.6 : 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // 풀
    ctx.strokeStyle = 'rgba(120, 150, 110, 0.35)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 26; i++) {
      const x = 100 + ((i * 137) % 830);
      const h = 3 + ((i * 7) % 5);
      ctx.beginPath();
      ctx.moveTo(x, 424);
      ctx.quadraticCurveTo(x + 2, 424 - h, x + 5, 424 - h - 1);
      ctx.stroke();
    }
  }

  function drawEye(open) {
    const { x, y } = EYE;
    ctx.save();

    ctx.strokeStyle = 'rgba(244, 236, 224, 0.10)';
    ctx.setLineDash([2, 8]);
    ctx.beginPath();
    ctx.arc(x, y, 108, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    if (!open) {
      ctx.strokeStyle = 'rgba(244, 236, 224, 0.30)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - 96, y);
      ctx.quadraticCurveTo(x, y + 42, x + 96, y);
      ctx.stroke();

      ctx.lineWidth = 1.2;
      for (let i = -2; i <= 2; i++) {
        const lx = x + i * 33;
        const ly = y + 24 - Math.abs(i) * 4;
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(lx + i * 3, ly + 11);
        ctx.stroke();
      }
    } else {
      const glow = ctx.createRadialGradient(x, y, 20, x, y, 170);
      glow.addColorStop(0, 'rgba(224, 104, 88, 0.20)');
      glow.addColorStop(1, 'rgba(224, 104, 88, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(x - 190, y - 150, 380, 300);

      // 눈꺼풀
      ctx.beginPath();
      ctx.moveTo(x - 104, y + 4);
      ctx.quadraticCurveTo(x, y - 58, x + 104, y + 4);
      ctx.quadraticCurveTo(x, y + 60, x - 104, y + 4);
      ctx.closePath();
      ctx.fillStyle = '#090706';
      ctx.fill();
      ctx.strokeStyle = 'rgba(224, 104, 88, 0.85)';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      const look = -20 + (G.progress / GOAL) * 46;
      const ix = x + look;
      const iris = ctx.createRadialGradient(ix - 7, y - 8, 3, ix, y, 29);
      iris.addColorStop(0, 'rgba(215, 178, 122, 0.95)');
      iris.addColorStop(0.7, 'rgba(160, 96, 74, 0.95)');
      iris.addColorStop(1, 'rgba(60, 34, 28, 1)');
      ctx.fillStyle = iris;
      ctx.beginPath();
      ctx.arc(ix, y, 29, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#070605';
      ctx.beginPath();
      ctx.arc(ix, y, 12, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 244, 230, 0.8)';
      ctx.beginPath();
      ctx.arc(ix - 9, y - 10, 4.5, 0, Math.PI * 2);
      ctx.fill();

      // 속눈썹
      ctx.strokeStyle = 'rgba(224, 104, 88, 0.5)';
      ctx.lineWidth = 1.5;
      for (let i = -3; i <= 3; i++) {
        const tx = x + i * 30;
        const ty = y - 44 + Math.abs(i) * 6;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx + i * 2.5, ty - 11);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  function drawFlower(open) {
    const x = 872;
    const y = 322;
    const bloom = clamp(open, 0, 1);

    // 줄기
    ctx.strokeStyle = 'rgba(124, 152, 112, 0.65)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, 420);
    ctx.bezierCurveTo(x - 8, 390, x + 10, 366, x, y + 8);
    ctx.stroke();

    // 잎
    ctx.fillStyle = 'rgba(124, 152, 112, 0.32)';
    ctx.beginPath();
    ctx.ellipse(x - 20, 384, 21, 7, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x + 19, 398, 18, 6, 0.5, 0, Math.PI * 2);
    ctx.fill();

    if (bloom < 0.08) {
      // 봉오리
      ctx.fillStyle = 'rgba(224, 138, 118, 0.8)';
      ctx.beginPath();
      ctx.ellipse(x, y + 4, 12, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(224, 138, 118, 0.5)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x - 10, y + 20);
      ctx.quadraticCurveTo(x, y + 30, x + 10, y + 20);
      ctx.stroke();
      return;
    }

    // 꽃잎
    const petals = 8;
    for (let i = 0; i < petals; i++) {
      const a = (i / petals) * Math.PI * 2 - Math.PI / 2;
      const dist = 7 + bloom * 33;
      const rx = 8 + bloom * 13;
      const ry = 14 + bloom * 19;
      const px = x + Math.cos(a) * dist;
      const py = y + Math.sin(a) * dist;
      const g = ctx.createLinearGradient(px, py - ry, px, py + ry);
      g.addColorStop(0, `rgba(247, 196, 180, ${0.5 + bloom * 0.4})`);
      g.addColorStop(1, `rgba(210, 96, 92, ${0.45 + bloom * 0.4})`);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(a + Math.PI / 2);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 꽃 중심
    const core = ctx.createRadialGradient(x - 3, y - 3, 2, x, y, 13 + bloom * 5);
    core.addColorStop(0, 'rgba(255, 238, 190, 0.95)');
    core.addColorStop(1, 'rgba(200, 150, 90, 0.9)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(x, y, 10 + bloom * 4, 0, Math.PI * 2);
    ctx.fill();

    if (bloom > 0.65) {
      const glow = ctx.createRadialGradient(x, y, 10, x, y, 130);
      glow.addColorStop(0, `rgba(240, 160, 140, ${0.16 * bloom})`);
      glow.addColorStop(1, 'rgba(240, 160, 140, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(x - 140, y - 140, 280, 280);
    }
  }

  function drawPerson(x, feetY, color, label, walking, phase) {
    const bounce = walking ? Math.abs(Math.sin(G.time * 9 + phase)) * 2.5 : 0;
    const y = feetY - bounce;
    const headY = y - 96;
    const headX = x;
    const step = walking ? Math.sin(G.time * 9 + phase) * 9 : 0;
    const swing = walking ? Math.sin(G.time * 9 + phase + Math.PI) * 5 : 0;

    // 그림자
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.beginPath();
    ctx.ellipse(x, feetY + 2, 34, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.strokeStyle = 'rgba(244, 236, 224, 0.76)';
    ctx.fillStyle = 'rgba(244, 236, 224, 0.76)';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 다리
    ctx.beginPath();
    ctx.moveTo(x, y - 42);
    ctx.lineTo(x - 15 + step, y);
    ctx.moveTo(x, y - 42);
    ctx.lineTo(x + 14 - step, y);
    ctx.stroke();

    // 몸
    ctx.beginPath();
    ctx.moveTo(x, y - 93);
    ctx.lineTo(x, y - 42);
    ctx.stroke();

    // 머리 (얼굴 없는 머리)
    ctx.beginPath();
    ctx.arc(headX, headY, 13, 0, Math.PI * 2);
    ctx.stroke();

    // 머리띠
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(headX, headY, 13, -Math.PI * 0.88, -Math.PI * 0.18);
    ctx.stroke();

    // 팔
    ctx.strokeStyle = 'rgba(244, 236, 224, 0.7)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x - 7, y - 82);
    ctx.quadraticCurveTo(x - 18, y - 68 + swing, x - 16, y - 54);
    ctx.moveTo(x + 7, y - 82);
    ctx.quadraticCurveTo(x + 19, y - 69 - swing, x + 19, y - 54);
    ctx.stroke();

    // 손
    ctx.fillStyle = 'rgba(244, 236, 224, 0.8)';
    ctx.beginPath();
    ctx.arc(x - 16, y - 54, 2.4, 0, Math.PI * 2);
    ctx.arc(x + 19, y - 54, 2.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // 라벨
    ctx.fillStyle = 'rgba(244, 236, 224, 0.42)';
    ctx.font = '10px "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, x, headY - 24);
  }

  function drawPeople(walking) {
    const x1 = START_X + (shownProgress() / GOAL) * (END_X - START_X);

    if (G.playerCount === 1) {
      drawPerson(x1, FEET_Y, '#e08a76', '1P', walking, 0);
      return;
    }

    const x2 = x1 + 56;

    // 손잡은 선
    ctx.strokeStyle = 'rgba(157, 185, 154, 0.5)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x1 + 19, FEET_Y - 54);
    ctx.quadraticCurveTo((x1 + x2) / 2, FEET_Y - 47, x2 - 16, FEET_Y - 54);
    ctx.stroke();

    drawPerson(x1, FEET_Y, '#e08a76', '1P', walking, 0);
    drawPerson(x2, FEET_Y, '#9db99a', '2P', walking, 1.4);
  }

  const MOTES = Array.from({ length: 20 }, (_, i) => ({
    x: (i * 137.5) % 1000,
    y: 40 + ((i * 83) % 380),
    s: 0.35 + (i % 5) * 0.14,
    phase: i * 1.7,
    r: 1.2 + (i % 3) * 0.7
  }));

  function drawMotes() {
    ctx.save();
    MOTES.forEach((m) => {
      const x = (m.x + G.time * 7 * m.s) % 1040 - 20;
      const y = m.y + Math.sin(G.time * 0.45 + m.phase) * 9;
      ctx.fillStyle = `rgba(224, 138, 118, ${0.10 + 0.05 * Math.sin(G.time + m.phase)})`;
      ctx.beginPath();
      ctx.ellipse(x, y, m.r, m.r * 2.2, Math.sin(G.time * 0.3 + m.phase), 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  }

  function drawVignette() {
    const v = ctx.createRadialGradient(500, 300, 180, 500, 300, 700);
    v.addColorStop(0, 'rgba(0, 0, 0, 0)');
    v.addColorStop(1, 'rgba(0, 0, 0, 0.6)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, 1000, 620);
  }

  function drawGame() {
    const phase = G.turn ? G.turn.phase : 'green';
    const eyeOpen = phase === 'red';
    const walking = G.mode === 'play' && phase === 'green';
    let bloom = shownProgress() / GOAL;
    if (G.mode === 'ending' && G.endingOk) bloom = 1;

    ctx.clearRect(0, 0, 1000, 620);
    drawBackground();
    drawGround();
    drawFlower(bloom);
    drawPeople(walking);
    drawEye(eyeOpen);
    drawMotes();
    drawVignette();
  }

  // ── 카메라 미리보기 ───────────────────────────────────
  function drawCornerBox(c, box, w, h, color, label, big) {
    const x1 = box.xMin * w;
    const y1 = box.yMin * h;
    const x2 = box.xMax * w;
    const y2 = box.yMax * h;
    const len = Math.min(18, (x2 - x1) * 0.35, (y2 - y1) * 0.35);

    c.strokeStyle = color;
    c.lineWidth = big ? 3 : 2.4;
    c.lineCap = 'round';
    c.beginPath();
    // 좌상
    c.moveTo(x1, y1 + len); c.lineTo(x1, y1); c.lineTo(x1 + len, y1);
    // 우상
    c.moveTo(x2 - len, y1); c.lineTo(x2, y1); c.lineTo(x2, y1 + len);
    // 좌하
    c.moveTo(x1, y2 - len); c.lineTo(x1, y2); c.lineTo(x1 + len, y2);
    // 우하
    c.moveTo(x2 - len, y2); c.lineTo(x2, y2); c.lineTo(x2, y2 - len);
    c.stroke();

    const fs = big ? 19 : 14;
    c.font = `600 ${fs}px "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`;
    const tw = c.measureText(label).width;
    const pad = 5;
    let ly = y1 - fs - 6;
    if (ly < 2) ly = 2;
    c.fillStyle = 'rgba(8, 7, 6, 0.72)';
    c.fillRect(x1, ly, tw + pad * 2, fs + 6);
    c.fillStyle = color;
    c.textAlign = 'left';
    c.fillText(label, x1 + pad, ly + fs - 2);
  }

  function drawCamPreview(cv, c, big) {
    const w = cv.width;
    const h = cv.height;
    c.clearRect(0, 0, w, h);

    if (G.demo) {
      c.fillStyle = '#0b0908';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = 'rgba(244, 236, 224, 0.08)';
      c.setLineDash([4, 8]);
      c.beginPath();
      c.moveTo(w / 2, 0);
      c.lineTo(w / 2, h);
      c.stroke();
      c.setLineDash([]);

      const boxes = G.playerCount === 1 ? [0] : [0, 1];
      boxes.forEach((i) => {
        const isSolo = G.playerCount === 1;
        const x = isSolo ? w * 0.25 : (i === 0 ? w * 0.06 : w * 0.53);
        const bw = isSolo ? w * 0.5 : w * 0.41;
        const y = h * 0.18;
        const bh = h * 0.6;
        const isExpr = isSolo || i === G.exprPlayer;
        c.strokeStyle = isExpr ? 'rgba(224, 138, 118, 0.6)' : 'rgba(157, 185, 154, 0.5)';
        c.lineWidth = 2;
        c.strokeRect(x, y, bw, bh);

        const cx = x + bw / 2;
        const cy = y + bh / 2 - 8;
        c.beginPath();
        c.arc(cx, cy, 27, 0, Math.PI * 2);
        c.stroke();
        c.beginPath();
        c.arc(cx - 9, cy - 5, 2, 0, Math.PI * 2);
        c.arc(cx + 9, cy - 5, 2, 0, Math.PI * 2);
        c.fill();
        c.beginPath();
        c.arc(cx, cy + 4, 11, 0.2, Math.PI - 0.2);
        c.stroke();

        c.fillStyle = c.strokeStyle;
        c.font = `600 ${big ? 20 : 14}px "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`;
        const label = isSolo ? '플레이어 표정' : `${NAMES[i]} ${isExpr ? '표정' : '움직임'}`;
        c.fillText(label, x + 6, y - 7);
      });

      c.fillStyle = 'rgba(244, 236, 224, 0.45)';
      c.font = `${big ? 18 : 13}px "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`;
      c.textAlign = 'center';
      c.fillText('DEMO', w / 2, h - 16);
      return;
    }

    if (!G.camReady || !videoEl || videoEl.readyState < 2) {
      c.fillStyle = '#070605';
      c.fillRect(0, 0, w, h);
      c.fillStyle = 'rgba(176, 158, 140, 0.6)';
      c.font = `${big ? 18 : 13}px "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`;
      c.textAlign = 'center';
      c.fillText('카메라 준비 중', w / 2, h / 2);
      return;
    }

    c.save();
    c.translate(w, 0);
    c.scale(-1, 1);
    c.drawImage(videoEl, 0, 0, w, h);
    c.restore();

    c.fillStyle = 'rgba(8, 7, 6, 0.16)';
    c.fillRect(0, 0, w, h);

    c.strokeStyle = 'rgba(244, 236, 224, 0.16)';
    c.setLineDash([4, 8]);
    c.beginPath();
    c.moveTo(w / 2, 0);
    c.lineTo(w / 2, h);
    c.stroke();
    c.setLineDash([]);

    const isSolo = G.playerCount === 1;
    const faces = isSolo
      ? G.faces.slice(0, 1)
      : G.faces.slice().sort((a, b) => a.nose.x - b.nose.x);
    faces.forEach((face, idx) => {
      const pIdx = isSolo ? 0 : (faces.length === 1 ? (face.nose.x < 0.5 ? 0 : 1) : (idx === 0 ? 0 : 1));
      const isExpr = isSolo || pIdx === G.exprPlayer;
      let color = isExpr ? '#e08a76' : 'rgba(176, 158, 140, 0.55)';
      if (G.turn && G.turn.phase === 'red' && !G.demo && isExpr) {
        const score = EXPRESSIONS[G.turn.cfg.expr].score(face.blends);
        color = score >= PASS ? '#9db99a' : '#e46858';
      }
      const label = isSolo ? '플레이어' : `${NAMES[pIdx]} ${isExpr ? '표정' : '움직임'}`;
      drawCornerBox(c, face.box, w, h, color, label, big);
    });

    c.fillStyle = 'rgba(244, 236, 224, 0.42)';
    c.font = `${big ? 16 : 12}px "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`;
    c.textAlign = 'left';
    const need = isSolo ? 1 : 2;
    if (faces.length < need) {
      c.fillText(isSolo ? '얼굴을 맞춰 주세요' : '두 얼굴을 맞춰 주세요', 8, h - 10);
    }
    c.textAlign = 'right';
    c.fillText(`${faces.length} / ${need}`, w - 8, h - 10);
  }

  function drawPreviews() {
    if (G.mode === 'setup') drawCamPreview(ui.setupView, setupCtx, true);
    else if (G.mode === 'play') drawCamPreview(ui.camView, camCtx, false);
  }

  // ── 메인 루프 ─────────────────────────────────────────
  let last = performance.now();

  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    G.time += dt;

    tickDetection(now);

    if (G.mode === 'play' && G.turn) {
      const phase = G.turn.phase;
      if (phase === 'green') updateGreen(dt);
      else if (phase === 'red') updateRed(dt);
      else if (phase === 'result') {
        G.turn.t -= dt;
        if (G.turn.t <= 0) finishTurn();
      }
      if (G.mode === 'play') updateCamCaption();
    }

    drawGame();
    drawPreviews();
    requestAnimationFrame(frame);
  }

  // ── 시작 ──────────────────────────────────────────────
  renderPetals();
  updateHud();
  updateModeUI();
  requestAnimationFrame(frame);

  if (DEMO_PARAM) {
    startGame(true);
  }
})();
