// game.js
// 무궁화 꽃이 피었습니다: 엄마가 오기 전까지
// 2인 협동 · 카메라 움직임 판정 · 4단계 스토리 게임
(function () {
  'use strict';

  // ---------- 유틸 ----------
  const $ = (id) => document.getElementById(id);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const rand = (a, b) => a + Math.random() * (b - a);

  function percentile(arr, q) {
    if (!arr || !arr.length) return 0;
    const a = arr.slice().sort((x, y) => x - y);
    const i = clamp(Math.floor((a.length - 1) * q), 0, a.length - 1);
    return a[i];
  }

  const STAGES = window.STAGES || [];
  const OPENING = window.OPENING || [];
  const ENDING = window.ENDING || [];
  const SAVE_KEY = 'mugunghwa.save.v1';
  const CHANT = '무궁화 꽃이 피었습니다';
  const WHO = { narration: '', child: '아이', mom: '엄마' };

  // ---------- DOM ----------
  const dom = {
    video: $('cam'),
    hud: $('hud'),
    stageLabel: $('stageLabel'),
    hearts: $('hearts'),
    quitBtn: $('quitBtn'),
    kidStage: $('kidStage'),
    chant: $('chant'),
    hint: $('hint'),
    center: $('center'),
    cmText: $('cmText'),
    cmSub: $('cmSub'),
    cmFill: $('cmFill'),
    toast: $('toast'),
    muteBtn: $('muteBtn'),
    storyScreen: $('storyScreen'),
    speaker: $('speaker'),
    line: $('line'),
    dialogue: $('dialogue'),
    storyNext: $('storyNext'),
    storySkip: $('storySkip'),
    stageGrid: $('stageGrid'),
    stageBack: $('stageBack'),
    introStageName: $('introStageName'),
    introSubtitle: $('introSubtitle'),
    introLine: $('introLine'),
    introStart: $('introStart'),
    introBack: $('introBack'),
    setupStatus: $('setupStatus'),
    setupStart: $('setupStart'),
    setupBack: $('setupBack'),
    resultEyebrow: $('resultEyebrow'),
    resultTitle: $('resultTitle'),
    resultSub: $('resultSub'),
    resultHearts: $('resultHearts'),
    resultPrimary: $('resultPrimary'),
    resultSecondary: $('resultSecondary'),
    endingRestart: $('endingRestart'),
    errorText: $('errorText'),
    retryBtn: $('retryBtn'),
    cards: {
      p1: { root: $('card-p1'), fill: $('fill-p1'), pct: $('pct-p1'), meter: $('meter-p1'), caught: $('caught-p1') },
      p2: { root: $('card-p2'), fill: $('fill-p2'), pct: $('pct-p2'), meter: $('meter-p2'), caught: $('caught-p2') },
    },
  };

  // ---------- 저장 ----------
  let save = { unlocked: 1, cleared: [] };
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        save.unlocked = Number(parsed.unlocked) || 1;
        save.cleared = Array.isArray(parsed.cleared) ? parsed.cleared : [];
      }
    }
  } catch (e) { /* localStorage 사용 불가 */ }

  function persistSave() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* 무시 */ }
  }

  // ---------- 상태 ----------
  function newPlayer() {
    return {
      progress: 0,
      motion: 0,
      catchMs: 0,
      stun: 0,
      caught: 0,
      finished: false,
      moveThr: 0.04,
      catchThr: 0.05,
    };
  }

  const state = {
    screen: 'title',
    phase: 'idle', // idle | calibrate | countdown | playing | result
    stageIndex: 0,
    stage: null,
    players: { p1: newPlayer(), p2: newPlayer() },
    hearts: 0,
    maxHearts: 0,
    seeker: { state: 'idle', cur: null, t: 0, i: 0, segments: [], cycle: 0 },
    story: null,
    calibration: { t: 0, samples: { p1: [], p2: [] } },
    countdown: { t: 0, last: null },
    sensor: null,
    stream: null,
    muted: false,
    lastFrame: 0,
    lastSensor: 0,
    reading: { p1: 0, p2: 0 },
    toastTimer: null,
  };

  let sylEls = [];
  let SYL_COUNT = 0;
  let actx = null;

  // ---------- 오디오 ----------
  function audioInit() {
    if (actx) {
      if (actx.state === 'suspended') actx.resume();
      return;
    }
    try {
      actx = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) { actx = null; }
  }

  function tone(freq, dur, type, vol, delay) {
    if (!actx || state.muted) return;
    const t0 = actx.currentTime + (delay || 0);
    const osc = actx.createOscillator();
    const g = actx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.12, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(actx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  const sfx = {
    tick: () => tone(680, 0.08, 'sine', 0.07),
    turn: () => { tone(760, 0.1, 'square', 0.09); tone(1040, 0.12, 'square', 0.09, 0.1); },
    danger: () => { tone(190, 0.18, 'sawtooth', 0.13); tone(140, 0.22, 'sawtooth', 0.11, 0.12); },
    catch: () => { tone(240, 0.16, 'sawtooth', 0.17); tone(150, 0.3, 'sawtooth', 0.17, 0.14); },
    finish: () => { tone(720, 0.12, 'triangle', 0.13); tone(980, 0.16, 'triangle', 0.13, 0.12); },
    clear: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.2, 'triangle', 0.14, i * 0.11)),
    fail: () => { tone(300, 0.22, 'sawtooth', 0.14); tone(220, 0.3, 'sawtooth', 0.14, 0.16); tone(160, 0.4, 'sawtooth', 0.14, 0.34); },
    start: () => [392, 523, 659].forEach((f, i) => tone(f, 0.14, 'triangle', 0.11, i * 0.09)),
  };

  // ---------- 화면 전환 ----------
  function setScreen(id) {
    document.querySelectorAll('.screen').forEach((s) => {
      s.classList.toggle('active', s.id === id);
    });
    state.screen = id ? id.replace(/Screen$/, '') : null;
  }

  function setLive(on) { document.body.classList.toggle('live', !!on); }
  function setScene(on) { document.body.classList.toggle('scene', !!on); }
  function setHud(on) { document.body.classList.toggle('hud-on', !!on); }

  function openTitle() {
    state.phase = 'idle';
    stopStream();
    setLive(false);
    setScene(false);
    setHud(false);
    document.body.classList.remove('danger');
    setScreen('titleScreen');
  }

  // ---------- 스토리 ----------
  function playStory(beats, mode) {
    state.phase = 'idle';
    setLive(false);
    setScene(false);
    setHud(false);
    state.story = { beats, mode, index: -1, typing: false, timer: null, full: '' };
    dom.line.textContent = '';
    dom.speaker.textContent = '';
    dom.speaker.className = 'speaker';
    dom.dialogue.className = 'dialogue';
    setScreen('storyScreen');
    nextStory();
  }

  function typeLine(text) {
    const s = state.story;
    s.full = text;
    s.typing = true;
    dom.line.textContent = '';
    let i = 0;
    clearInterval(s.timer);
    s.timer = setInterval(() => {
      i += 1;
      dom.line.textContent = text.slice(0, i);
      if (i >= text.length) {
        clearInterval(s.timer);
        s.timer = null;
        s.typing = false;
      }
    }, 24);
  }

  function showBeat(beat) {
    const s = state.story;
    dom.speaker.textContent = WHO[beat.who] || '';
    dom.speaker.className = 'speaker ' + beat.who;
    dom.dialogue.className = 'dialogue ' + beat.who;
    const last = s.index >= s.beats.length - 1;
    dom.storyNext.textContent = last ? (s.mode === 'ending' ? '마침 ▸' : '다음 ▸') : '다음 ▸';
    typeLine(beat.text);

    const sk = $('storyKid');
    if (sk) {
      clearTimeout(storyTalkTimer);
      sk.classList.remove('talking');
      if (beat.who === 'child') {
        void sk.offsetWidth;
        sk.classList.add('talking');
        storyTalkTimer = setTimeout(() => sk.classList.remove('talking'), 700);
      }
    }
  }

  function nextStory() {
    const s = state.story;
    if (!s) return;
    if (s.typing) {
      clearInterval(s.timer);
      s.timer = null;
      s.typing = false;
      dom.line.textContent = s.full;
      return;
    }
    s.index += 1;
    if (s.index >= s.beats.length) {
      endStory();
      return;
    }
    showBeat(s.beats[s.index]);
  }

  function endStory() {
    const s = state.story;
    if (!s) return;
    const mode = s.mode;
    clearInterval(s.timer);
    state.story = null;
    if (mode === 'ending') showEndingCard();
    else openStageSelect();
  }

  // ---------- 스테이지 선택 ----------
  function openStageSelect() {
    state.phase = 'idle';
    stopStream();
    setLive(false);
    setScene(false);
    setHud(false);
    document.body.classList.remove('danger');
    setScreen('stageSelectScreen');
    renderStageCards();
  }

  function renderStageCards() {
    dom.stageGrid.innerHTML = '';
    STAGES.forEach((st, i) => {
      const unlocked = save.cleared.includes(st.id) || (i + 1) <= save.unlocked;
      const cleared = save.cleared.includes(st.id);
      const btn = document.createElement('button');
      btn.className = 'stage-card sc-' + st.id + (unlocked ? '' : ' locked') + (cleared ? ' cleared' : '');
      btn.disabled = !unlocked;
      const dots = STAGES.map((_, k) => '<i class="' + (k < st.id ? 'on' : '') + '"></i>').join('');
      btn.innerHTML =
        '<span class="sc-icon">' + (st.emoji || '🌸') + '</span>' +
        '<span class="sc-no">STAGE ' + String(st.id).padStart(2, '0') + '</span>' +
        '<span class="sc-name">' + st.name + '</span>' +
        '<span class="sc-sub">' + st.subtitle + '</span>' +
        '<span class="sc-dots">' + dots + '</span>' +
        '<span class="sc-state">' + (cleared ? '클리어' : unlocked ? '도전 가능' : '🔒 잠김') + '</span>';
      if (unlocked) btn.addEventListener('click', () => openIntro(i));
      dom.stageGrid.appendChild(btn);
    });
  }

  function openIntro(i) {
    const st = STAGES[i];
    if (!st) return;
    state.stageIndex = i;
    state.stage = st;
    state.phase = 'idle';
    setLive(false);
    setScene(false);
    setHud(false);
    dom.introStageName.textContent = 'STAGE ' + String(st.id).padStart(2, '0') + ' · ' + st.name;
    dom.introSubtitle.textContent = st.subtitle;
    dom.introLine.textContent = st.intro;
    setScreen('introScreen');
  }

  // ---------- 카메라 ----------
  async function ensureCamera() {
    if (state.stream && state.stream.getVideoTracks().some((t) => t.readyState === 'live')) {
      return true;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showError('이 브라우저에서는 카메라를 사용할 수 없어요. Chrome 최신 버전에서 열어 주세요.');
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30 },
        },
        audio: false,
      });
      state.stream = stream;
      dom.video.srcObject = stream;
      await dom.video.play();
      state.sensor = new window.MotionSensor(dom.video, {});
      return true;
    } catch (err) {
      console.error(err);
      let msg = '카메라를 켤 수 없어요.';
      if (err && (err.name === 'NotAllowedError' || err.name === 'SecurityError' || err.name === 'PermissionDeniedError')) {
        msg = '카메라 권한이 거부됐어요. 주소창의 카메라 아이콘에서 허용한 뒤 다시 시도해 주세요.';
      } else if (err && (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError')) {
        msg = '사용할 수 있는 카메라를 찾지 못했어요. 웹캠 연결을 확인해 주세요.';
      }
      showError(msg);
      return false;
    }
  }

  function stopStream() {
    if (state.stream) state.stream.getTracks().forEach((t) => t.stop());
    state.stream = null;
    state.sensor = null;
    try { dom.video.srcObject = null; } catch (e) { /* 무시 */ }
  }

  function showError(msg) {
    state.phase = 'idle';
    setLive(false);
    setScene(false);
    setHud(false);
    dom.errorText.textContent = msg;
    setScreen('errorScreen');
  }

  async function enterSetup() {
    if (!state.stage) return;
    setScreen('setupScreen');
    setLive(true);
    setScene(false);
    setHud(false);
    document.body.classList.remove('danger');
    dom.setupStatus.textContent = '카메라 준비 중…';
    dom.setupStatus.classList.remove('ok');
    dom.setupStart.disabled = true;
    const ok = await ensureCamera();
    if (ok) {
      dom.setupStatus.textContent = '카메라 준비 완료 · 좌/우 박스에 서 주세요.';
      dom.setupStatus.classList.add('ok');
      dom.setupStart.disabled = false;
    }
  }

  // ---------- 보정 / 카운트다운 ----------
  function beginCalibration() {
    if (!state.stage) return;
    if (!state.sensor) { enterSetup(); return; }
    setScreen(null);
    setLive(false);
    setScene(true);
    setHud(true);
    document.body.classList.remove('danger');
    state.phase = 'calibrate';
    state.calibration = { t: 0, samples: { p1: [], p2: [] } };
    state.reading = { p1: 0, p2: 0 };
    state.lastSensor = 0;
    state.maxHearts = state.stage.hearts;
    state.hearts = state.stage.hearts;
    state.players = { p1: newPlayer(), p2: newPlayer() };
    state.seeker = { state: 'idle', cur: null, t: 0, i: 0, segments: [], cycle: 0 };
    if (state.sensor) state.sensor.reset();
    updateHearts();
    dom.stageLabel.textContent = state.stage.name + ' · ' + state.stage.subtitle;
    setCenter('가만히 계세요', '움직임을 보정하는 중이에요', 0);
  }

  function setCenter(text, sub, progress) {
    dom.center.classList.add('show');
    dom.cmText.textContent = text;
    dom.cmSub.textContent = sub || '';
    const bar = dom.cmFill.parentElement;
    if (typeof progress === 'number') {
      bar.classList.add('show');
      dom.cmFill.style.width = (clamp(progress, 0, 1) * 100).toFixed(1) + '%';
    } else {
      bar.classList.remove('show');
    }
  }

  function hideCenter() { dom.center.classList.remove('show'); }

  function updateCalibrate(dt, reading) {
    const c = state.calibration;
    c.t += dt;
    if (c.t > 600) {
      c.samples.p1.push(reading.p1);
      c.samples.p2.push(reading.p2);
    }
    setCenter(
      '가만히 계세요',
      Math.max(0, Math.ceil((3000 - c.t) / 1000)) + '초만 움직이지 마세요',
      clamp(c.t / 3000, 0, 1)
    );
    if (c.t >= 3000) finishCalibration();
  }

  function finishCalibration() {
    const st = state.stage;
    ['p1', 'p2'].forEach((id) => {
      const p = state.players[id];
      const noise = percentile(state.calibration.samples[id], 0.9);
      const base = clamp(noise + 0.012, 0.02, 0.09);
      p.moveThr = clamp(base * st.sensitivity, 0.02, 0.14);
      p.catchThr = clamp(base * 0.8 * st.sensitivity, 0.02, 0.1);
    });
    startCountdown();
  }

  function startCountdown() {
    state.phase = 'countdown';
    state.countdown = { t: 0, last: null };
    hideToast();
  }

  function updateCountdown(dt) {
    const total = 3000;
    state.countdown.t += dt;
    const remain = total - state.countdown.t;
    const n = Math.ceil(remain / 1000);
    if (n !== state.countdown.last) {
      state.countdown.last = n;
      if (n >= 1) {
        setCenter(String(n), '무궁화 꽃이 피었습니다', 1 - remain / total);
        sfx.tick();
      }
    }
    if (state.countdown.t >= total) startPlaying();
  }

  // ---------- 술래 패턴 ----------
  function mkSafe(dur, allowPause) {
    const seg = { type: 'safe', dur, pauseAt: 0, pauseDur: 0 };
    if (allowPause && dur > 1400) {
      const pd = rand(450, 850);
      const base = dur;
      seg.pauseAt = rand(0.35, 0.7) * base;
      seg.pauseDur = pd;
      seg.dur = base + pd;
    }
    return seg;
  }

  function buildCyclePlan() {
    const st = state.stage;
    const segs = [];
    const grace = st.grace;
    const safeDur = rand(st.safe[0], st.safe[1]);
    const useFake = Math.random() < st.fakeChance;
    const usePause = Math.random() < st.pauseChance;
    const useSudden = Math.random() < st.suddenChance;

    if (useFake) {
      const cut = rand(0.35, 0.6);
      segs.push(mkSafe(safeDur * cut, false));
      segs.push({ type: 'turning', dur: grace });
      segs.push({ type: 'danger', dur: rand(420, 700), fake: true });
      segs.push(mkSafe(Math.max(700, safeDur * (1 - cut) * 0.7), usePause));
    } else {
      segs.push(mkSafe(safeDur, usePause));
    }

    if (useSudden) {
      let lastSafe = null;
      for (let i = segs.length - 1; i >= 0; i -= 1) {
        if (segs[i].type === 'safe') { lastSafe = segs[i]; break; }
      }
      if (lastSafe) {
        lastSafe.dur = Math.max(450, lastSafe.dur * 0.45);
        lastSafe.pauseDur = 0;
        lastSafe.pauseAt = 0;
        lastSafe.sudden = true;
      }
    }

    segs.push({ type: 'turning', dur: grace });
    segs.push({ type: 'danger', dur: rand(st.danger[0], st.danger[1]) });
    return segs;
  }

  function enterSegment(index, carry) {
    const s = state.seeker;
    if (index >= s.segments.length) {
      s.cycle += 1;
      s.segments = buildCyclePlan();
      index = 0;
    }
    s.i = index;
    s.t = carry || 0;
    s.cur = s.segments[s.i];
    s.state = s.cur ? s.cur.type : 'idle';
    if (s.cur && s.cur.type === 'turning') sfx.turn();
    if (s.cur && s.cur.type === 'danger') {
      sfx.danger();
      state.players.p1.catchMs = 0;
      state.players.p2.catchMs = 0;
    }
  }

  function updateSeeker(dt) {
    const s = state.seeker;
    if (!s.cur) return;
    s.t += dt;
    let guard = 0;
    while (s.cur && s.t >= s.cur.dur && guard < 24) {
      guard += 1;
      const carry = s.t - s.cur.dur;
      enterSegment(s.i + 1, carry);
    }
  }

  // ---------- 플레이 ----------
  function startPlaying() {
    hideCenter();
    state.phase = 'playing';
    state.seeker = { state: 'idle', cur: null, t: 0, i: 0, segments: buildCyclePlan(), cycle: 0 };
    enterSegment(0, 0);
    updateHearts();
    sfx.start();
  }

  function updatePlaying(dt, reading) {
    updateSeeker(dt);
    updatePlayer('p1', dt, reading);
    updatePlayer('p2', dt, reading);
    if (state.phase === 'playing' && state.players.p1.finished && state.players.p2.finished) {
      clearStage();
    }
  }

  function updatePlayer(id, dt, reading) {
    const p = state.players[id];
    const raw = reading[id] || 0;
    p.motion = p.motion * 0.62 + raw * 0.38;

    if (p.finished) return;

    if (p.stun > 0) {
      p.stun = Math.max(0, p.stun - dt);
      p.catchMs = 0;
      return;
    }

    const sState = state.seeker.state;

    if (sState === 'safe') {
      const over = p.motion - p.moveThr;
      if (over > 0) {
        const speed = Math.min(22, over * 85) * state.stage.gain;
        p.progress = Math.min(state.stage.goal, p.progress + (speed * dt) / 1000);
        if (p.progress >= state.stage.goal - 1e-6) {
          p.progress = state.stage.goal;
          p.finished = true;
          onPlayerFinish(id);
        }
      }
    } else if (sState === 'danger') {
      if (raw > p.catchThr) {
        p.catchMs += dt;
        if (p.catchMs >= state.stage.catchMs) onCaught(id);
      } else {
        p.catchMs = Math.max(0, p.catchMs - dt * 1.6);
      }
    }
  }

  function onPlayerFinish(id) {
    sfx.finish();
    toast(id.toUpperCase() + ' 도착!');
  }

  function onCaught(id) {
    if (state.phase !== 'playing') return;
    const p = state.players[id];
    if (p.finished) return;
    p.caught += 1;
    p.catchMs = 0;
    p.stun = 900;
    p.progress = Math.max(0, p.progress - state.stage.goal * (state.stage.penalty / 100));
    state.hearts = Math.max(0, state.hearts - 1);
    sfx.catch();
    flashCard(id);
    toast(id.toUpperCase() + ' 잡혔다!');
    updateHearts();
    if (state.hearts <= 0) failStage();
  }

  function clearStage() {
    if (state.phase !== 'playing') return;
    state.phase = 'result';
    document.body.classList.remove('danger');
    saveClear();
    sfx.clear();
    setTimeout(() => showResult(true), 900);
  }

  function failStage() {
    if (state.phase !== 'playing') return;
    state.phase = 'result';
    document.body.classList.remove('danger');
    sfx.fail();
    setTimeout(() => showResult(false), 900);
  }

  function saveClear() {
    const id = state.stage.id;
    if (!save.cleared.includes(id)) save.cleared.push(id);
    save.unlocked = Math.max(save.unlocked, Math.min(STAGES.length, id + 1));
    persistSave();
  }

  function showResult(clear) {
    setLive(false);
    setScene(true);
    setHud(false);
    setScreen('resultScreen');
    dom.resultEyebrow.textContent = state.stage
      ? state.stage.name + ' · ' + state.stage.subtitle
      : '';
    dom.resultTitle.textContent = clear ? '클리어!' : '실패…';
    dom.resultSub.textContent = state.stage ? (clear ? state.stage.clear : state.stage.fail) : '';
    dom.resultHearts.innerHTML = heartsHtml(state.hearts, state.maxHearts);
    if (clear) {
      const last = state.stageIndex === STAGES.length - 1;
      dom.resultPrimary.textContent = last ? '엔딩 보기' : '다음 단계';
      dom.resultPrimary.onclick = () => {
        if (last) startEnding();
        else openIntro(state.stageIndex + 1);
      };
      dom.resultSecondary.textContent = '단계 선택';
      dom.resultSecondary.onclick = openStageSelect;
    } else {
      dom.resultPrimary.textContent = '다시 도전';
      dom.resultPrimary.onclick = () => beginCalibration();
      dom.resultSecondary.textContent = '단계 선택';
      dom.resultSecondary.onclick = openStageSelect;
    }
  }

  function startEnding() {
    playStory(ENDING, 'ending');
  }

  function showEndingCard() {
    stopStream();
    state.phase = 'idle';
    setLive(false);
    setScene(false);
    setHud(false);
    document.body.classList.remove('danger');
    setScreen('endingScreen');
  }

  // ---------- 아이 캐릭터 아트 ----------
  function kidFrontSVG(happy) {
    const eyes = happy
      ? '<path d="M78 95 Q87 85 96 95" stroke="#4a3238" stroke-width="4.4" fill="none" stroke-linecap="round"/>' +
        '<path d="M124 95 Q133 85 142 95" stroke="#4a3238" stroke-width="4.4" fill="none" stroke-linecap="round"/>'
      : '<ellipse cx="87" cy="96" rx="8.2" ry="10.6" fill="#4a3238"/>' +
        '<ellipse cx="133" cy="96" rx="8.2" ry="10.6" fill="#4a3238"/>' +
        '<circle cx="90" cy="92" r="3.2" fill="#ffffff"/>' +
        '<circle cx="136" cy="92" r="3.2" fill="#ffffff"/>' +
        '<circle cx="84" cy="100" r="1.7" fill="#ffffff" opacity="0.85"/>' +
        '<circle cx="130" cy="100" r="1.7" fill="#ffffff" opacity="0.85"/>';
    const mouth = happy
      ? '<path d="M100 110 Q110 124 120 110 Q110 116 100 110 Z" fill="#d06a6a"/>'
      : '<path d="M104 112 Q110 118 116 112" stroke="#b45b56" stroke-width="3.2" fill="none" stroke-linecap="round"/>';

    return '<svg viewBox="0 0 220 320" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<ellipse cx="110" cy="307" rx="56" ry="9" fill="#8a5a4a" opacity="0.13"/>' +
      '<rect x="86" y="236" width="22" height="56" rx="11" fill="#ffe0c9"/>' +
      '<rect x="112" y="236" width="22" height="56" rx="11" fill="#ffe0c9"/>' +
      '<rect x="86" y="271" width="22" height="17" rx="8.5" fill="#fffaf2"/>' +
      '<rect x="112" y="271" width="22" height="17" rx="8.5" fill="#fffaf2"/>' +
      '<ellipse cx="96" cy="292" rx="18" ry="9.5" fill="#ef8098"/>' +
      '<ellipse cx="124" cy="292" rx="18" ry="9.5" fill="#ef8098"/>' +
      '<path d="M73 154 Q110 142 147 154 L161 236 Q110 252 59 236 Z" fill="#ff9fb0"/>' +
      '<path d="M73 154 Q110 142 147 154 L149 170 Q110 160 71 170 Z" fill="#ffb6c4" opacity="0.75"/>' +
      '<path d="M59 234 Q110 250 161 234 L160 247 Q110 263 60 247 Z" fill="#fff7ec"/>' +
      '<circle cx="110" cy="204" r="4.2" fill="#ffd98e"/>' +
      '<circle cx="110" cy="197" r="3.8" fill="#ffd98e"/>' +
      '<circle cx="117" cy="201" r="3.8" fill="#ffd98e"/>' +
      '<circle cx="114.5" cy="209" r="3.8" fill="#ffd98e"/>' +
      '<circle cx="105.5" cy="209" r="3.8" fill="#ffd98e"/>' +
      '<circle cx="103" cy="201" r="3.8" fill="#ffd98e"/>' +
      '<circle cx="110" cy="204" r="2.4" fill="#f0a04b"/>' +
      '<path d="M94 151 Q110 165 126 151 Q118 144 110 144 Q102 144 94 151 Z" fill="#fffaf2"/>' +
      '<path d="M110 156 q-14 -7 -14 4 q0 9 14 1 z" fill="#93dfc9"/>' +
      '<path d="M110 156 q14 -7 14 4 q0 9 -14 1 z" fill="#93dfc9"/>' +
      '<circle cx="110" cy="157" r="3.4" fill="#48bfa2"/>' +
      '<rect x="51" y="160" width="24" height="74" rx="12" fill="#ff9fb0" transform="rotate(6 63 197)"/>' +
      '<rect x="145" y="160" width="24" height="74" rx="12" fill="#ff9fb0" transform="rotate(-6 157 197)"/>' +
      '<circle cx="59" cy="238" r="12.5" fill="#ffe0c9"/>' +
      '<circle cx="161" cy="238" r="12.5" fill="#ffe0c9"/>' +
      '<rect x="99" y="128" width="22" height="24" rx="11" fill="#f4c8ad"/>' +
      '<circle cx="45" cy="104" r="18" fill="#6f4a3c"/>' +
      '<circle cx="175" cy="104" r="18" fill="#6f4a3c"/>' +
      '<circle cx="45" cy="96" r="11" fill="#ffe0c9"/>' +
      '<circle cx="175" cy="96" r="11" fill="#ffe0c9"/>' +
      '<circle cx="110" cy="90" r="62" fill="#ffe0c9"/>' +
      '<path d="M48 94 Q44 30 110 24 Q176 30 172 94 Q162 62 140 54 Q130 74 110 74 Q90 74 80 54 Q58 62 48 94 Z" fill="#6f4a3c"/>' +
      '<path d="M74 58 Q90 42 110 46 Q96 50 89 68 Z" fill="#7e5647" opacity="0.8"/>' +
      '<path d="M84 44 Q102 32 124 38" stroke="#8d6150" stroke-width="4.5" fill="none" stroke-linecap="round" opacity="0.6"/>' +
      '<path d="M45 87 q-11 -9 -3 -16 q8 -6 12 7 z" fill="#ff8ba0"/>' +
      '<path d="M45 87 q11 -9 3 -16 q-8 -6 -12 7 z" fill="#ff8ba0"/>' +
      '<circle cx="45" cy="87" r="3.8" fill="#e8738f"/>' +
      '<path d="M175 87 q-11 -9 -3 -16 q8 -6 12 7 z" fill="#ff8ba0"/>' +
      '<path d="M175 87 q11 -9 3 -16 q-8 -6 -12 7 z" fill="#ff8ba0"/>' +
      '<circle cx="175" cy="87" r="3.8" fill="#e8738f"/>' +
      '<g fill="#ffd98e">' +
      '<circle cx="148" cy="46" r="4"/>' +
      '<circle cx="154" cy="50" r="4"/>' +
      '<circle cx="152" cy="57" r="4"/>' +
      '<circle cx="144" cy="57" r="4"/>' +
      '<circle cx="142" cy="50" r="4"/>' +
      '</g>' +
      '<circle cx="148" cy="52" r="3" fill="#f0a04b"/>' +
      '<path d="M78 80 Q87 75 96 80" stroke="#6f4a3c" stroke-width="3" fill="none" stroke-linecap="round" opacity="0.4"/>' +
      '<path d="M124 80 Q133 75 142 80" stroke="#6f4a3c" stroke-width="3" fill="none" stroke-linecap="round" opacity="0.4"/>' +
      eyes +
      '<ellipse cx="68" cy="111" rx="11" ry="6.5" fill="#ffa3ad" opacity="0.5"/>' +
      '<ellipse cx="152" cy="111" rx="11" ry="6.5" fill="#ffa3ad" opacity="0.5"/>' +
      '<ellipse cx="110" cy="104" rx="2.2" ry="1.6" fill="#eab39a"/>' +
      mouth +
      '</svg>';
  }

  function kidBackSVG() {
    return '<svg viewBox="0 0 220 320" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<ellipse cx="110" cy="307" rx="56" ry="9" fill="#8a5a4a" opacity="0.13"/>' +
      '<rect x="86" y="236" width="22" height="56" rx="11" fill="#ffe0c9"/>' +
      '<rect x="112" y="236" width="22" height="56" rx="11" fill="#ffe0c9"/>' +
      '<rect x="86" y="271" width="22" height="17" rx="8.5" fill="#fffaf2"/>' +
      '<rect x="112" y="271" width="22" height="17" rx="8.5" fill="#fffaf2"/>' +
      '<ellipse cx="96" cy="292" rx="18" ry="9.5" fill="#ef8098"/>' +
      '<ellipse cx="124" cy="292" rx="18" ry="9.5" fill="#ef8098"/>' +
      '<path d="M73 154 Q110 142 147 154 L161 236 Q110 252 59 236 Z" fill="#ff9fb0"/>' +
      '<path d="M59 234 Q110 250 161 234 L160 247 Q110 263 60 247 Z" fill="#fff7ec"/>' +
      '<path d="M78 162 Q110 148 142 162" stroke="#ffb6c4" stroke-width="7" fill="none" stroke-linecap="round" opacity="0.7"/>' +
      '<path d="M102 206 q-18 -12 -20 2 q-2 13 20 3 z" fill="#93dfc9"/>' +
      '<path d="M118 206 q18 -12 20 2 q2 13 -20 3 z" fill="#93dfc9"/>' +
      '<circle cx="110" cy="210" r="4" fill="#48bfa2"/>' +
      '<path d="M106 214 q-5 12 -10 16" stroke="#7fd6bf" stroke-width="5" fill="none" stroke-linecap="round"/>' +
      '<path d="M114 214 q5 12 10 16" stroke="#7fd6bf" stroke-width="5" fill="none" stroke-linecap="round"/>' +
      '<rect x="99" y="128" width="22" height="24" rx="11" fill="#eec0a5"/>' +
      '<path d="M82 140 Q110 154 138 140 L140 154 Q110 168 80 154 Z" fill="#5f3e33"/>' +
      '<circle cx="110" cy="88" r="64" fill="#6f4a3c"/>' +
      '<path d="M72 60 Q90 38 110 40 Q94 48 88 70 Z" fill="#7e5647" opacity="0.75"/>' +
      '<path d="M84 40 Q104 26 126 34" stroke="#8d6150" stroke-width="4.5" fill="none" stroke-linecap="round" opacity="0.55"/>' +
      '<circle cx="45" cy="110" r="18" fill="#6f4a3c"/>' +
      '<circle cx="175" cy="110" r="18" fill="#6f4a3c"/>' +
      '<path d="M45 92 q-11 -9 -3 -16 q8 -6 12 7 z" fill="#ff8ba0"/>' +
      '<path d="M45 92 q11 -9 3 -16 q-8 -6 -12 7 z" fill="#ff8ba0"/>' +
      '<circle cx="45" cy="92" r="3.8" fill="#e8738f"/>' +
      '<path d="M175 92 q-11 -9 -3 -16 q8 -6 12 7 z" fill="#ff8ba0"/>' +
      '<path d="M175 92 q11 -9 3 -16 q-8 -6 -12 7 z" fill="#ff8ba0"/>' +
      '<circle cx="175" cy="92" r="3.8" fill="#e8738f"/>' +
      '<path d="M104 22 q-14 -12 -21 1 q-5 12 12 9 l9 -4 z" fill="#93dfc9"/>' +
      '<path d="M116 22 q14 -12 21 1 q5 12 -12 9 l-9 -4 z" fill="#93dfc9"/>' +
      '<circle cx="110" cy="24" r="4.5" fill="#48bfa2"/>' +
      '<path d="M76 172 Q44 148 55 106" stroke="#ff9fb0" stroke-width="27" stroke-linecap="round" fill="none"/>' +
      '<path d="M144 172 Q176 148 165 106" stroke="#ff9fb0" stroke-width="27" stroke-linecap="round" fill="none"/>' +
      '<circle cx="55" cy="102" r="12.5" fill="#ffe0c9"/>' +
      '<circle cx="165" cy="102" r="12.5" fill="#ffe0c9"/>' +
      '</svg>';
  }

  function injectKidArt() {
    document.querySelectorAll('.kid-front').forEach((el) => { el.innerHTML = kidFrontSVG(false); });
    document.querySelectorAll('.kid-back').forEach((el) => { el.innerHTML = kidBackSVG(); });
    const title = $('titleKid');
    if (title) title.innerHTML = kidFrontSVG(true);
    const story = $('storyKid');
    if (story) story.innerHTML = kidFrontSVG(false);
    const ending = $('endingKid');
    if (ending) ending.innerHTML = kidFrontSVG(true);
    const intro = $('introKid');
    if (intro) intro.innerHTML = kidFrontSVG(false);
  }

  let storyTalkTimer = null;

  // ---------- 렌더 ----------
  function buildChant() {
    dom.chant.innerHTML = '';
    sylEls = [];
    SYL_COUNT = 0;
    for (const ch of CHANT) {
      const sp = document.createElement('span');
      if (ch === ' ') {
        sp.className = 'syl space';
        sp.textContent = ' ';
      } else {
        sp.className = 'syl';
        sp.textContent = ch;
        sylEls.push(sp);
        SYL_COUNT += 1;
      }
      dom.chant.appendChild(sp);
    }
  }

  function highlightSyllables(n) {
    for (let i = 0; i < sylEls.length; i += 1) {
      const on = i < n;
      if (sylEls[i].classList.contains('on') !== on) sylEls[i].classList.toggle('on', on);
    }
  }

  function safeProgress(seg, t) {
    if (!seg) return 0;
    if (!seg.pauseDur) return clamp(t / seg.dur, 0, 1);
    const chantTotal = Math.max(1, seg.dur - seg.pauseDur);
    let eff;
    if (t < seg.pauseAt) eff = t;
    else if (t < seg.pauseAt + seg.pauseDur) eff = seg.pauseAt;
    else eff = t - seg.pauseDur;
    return clamp(eff / chantTotal, 0, 1);
  }

  function setHint(text, cls) {
    dom.hint.textContent = text;
    dom.hint.className = 'kid-hint hint ' + cls;
  }

  function renderSeeker() {
    const s = state.seeker;
    const playing = state.phase === 'playing' && !!s.cur;
    dom.kidStage.className = 'kid-stage ' + (playing ? s.state : 'idle');
    document.body.classList.toggle('danger', !!(playing && s.state === 'danger'));
    if (!playing) return;

    if (s.state === 'safe') {
      highlightSyllables(Math.ceil(safeProgress(s.cur, s.t) * SYL_COUNT));
      setHint('지금 움직이세요! 빨리!', 'safe');
    } else if (s.state === 'turning') {
      highlightSyllables(SYL_COUNT);
      setHint('멈춰!', 'turning');
    } else {
      highlightSyllables(SYL_COUNT);
      setHint('얼음! 움직이면 잡혀요', 'danger');
    }
  }

  function renderCards() {
    const goal = state.stage ? state.stage.goal : 100;
    ['p1', 'p2'].forEach((id) => {
      const p = state.players[id];
      const c = dom.cards[id];
      const ratio = clamp(p.progress / goal, 0, 1);
      c.fill.style.width = (ratio * 100).toFixed(1) + '%';
      c.pct.textContent = Math.floor(ratio * 100) + '%';

      const denom = Math.max(0.03, (p.catchThr || 0.05) * 2.2);
      const m = clamp(p.motion / denom, 0, 1);
      c.meter.style.width = (m * 100).toFixed(0) + '%';
      c.meter.style.background = m > 0.72 ? '#ff4d62' : m > 0.38 ? '#ffcb5c' : '#38f5c2';

      c.caught.textContent = p.finished ? '도착!' : '잡힘 ' + p.caught;
      c.root.classList.toggle('finished', p.finished);
      c.root.classList.toggle('stunned', p.stun > 0 && !p.finished);
    });
  }

  function render() {
    renderSeeker();
    renderCards();
  }

  // ---------- UI 피드백 ----------
  function heartsHtml(cur, max) {
    cur = clamp(cur, 0, max);
    let s = '';
    for (let i = 0; i < max; i += 1) {
      s += i < cur ? '<span class="h">♥</span>' : '<span class="empty">♡</span>';
    }
    return s;
  }

  function updateHearts() {
    const max = state.maxHearts || (state.stage ? state.stage.hearts : 0);
    dom.hearts.innerHTML = heartsHtml(state.hearts, max);
  }

  function flashCard(id) {
    const root = dom.cards[id].root;
    root.classList.add('hit');
    setTimeout(() => root.classList.remove('hit'), 450);
  }

  function toast(msg) {
    dom.toast.textContent = msg;
    dom.toast.classList.add('show');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(hideToast, 900);
  }

  function hideToast() {
    dom.toast.classList.remove('show');
  }

  // ---------- 메인 루프 ----------
  function loop(ts) {
    requestAnimationFrame(loop);
    if (!state.lastFrame) { state.lastFrame = ts; return; }
    let dt = ts - state.lastFrame;
    state.lastFrame = ts;
    if (dt > 64) dt = 64;
    if (dt < 0) dt = 0;

    const livePhase = state.phase === 'calibrate' || state.phase === 'countdown' || state.phase === 'playing';
    if (livePhase && state.sensor) {
      if (ts - state.lastSensor >= 33) {
        state.reading = state.sensor.read();
        state.lastSensor = ts;
      }
    }

    if (state.phase === 'calibrate') updateCalibrate(dt, state.reading);
    else if (state.phase === 'countdown') updateCountdown(dt);
    else if (state.phase === 'playing') updatePlaying(dt, state.reading);

    render();
  }

  // ---------- 이벤트 ----------
  function bindEvents() {
    $('startBtn').addEventListener('click', () => {
      audioInit();
      playStory(OPENING, 'opening');
    });

    dom.storyNext.addEventListener('click', (e) => { e.stopPropagation(); nextStory(); });
    dom.storySkip.addEventListener('click', (e) => { e.stopPropagation(); endStory(); });
    dom.storyScreen.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      nextStory();
    });

    dom.stageBack.addEventListener('click', openTitle);
    dom.introBack.addEventListener('click', openStageSelect);
    dom.introStart.addEventListener('click', () => { audioInit(); enterSetup(); });
    dom.setupBack.addEventListener('click', () => { setLive(false); openStageSelect(); });
    dom.setupStart.addEventListener('click', () => { audioInit(); beginCalibration(); });
    dom.endingRestart.addEventListener('click', openTitle);
    dom.retryBtn.addEventListener('click', openTitle);

    dom.quitBtn.addEventListener('click', () => {
      if (state.phase === 'playing' || state.phase === 'calibrate' || state.phase === 'countdown') {
        if (window.confirm('단계 선택으로 돌아갈까요?')) {
          state.phase = 'idle';
          setHud(false);
          document.body.classList.remove('danger');
          openStageSelect();
        }
      }
    });

    dom.muteBtn.addEventListener('click', () => {
      state.muted = !state.muted;
      dom.muteBtn.textContent = state.muted ? '🔇' : '🔊';
    });

    document.addEventListener('keydown', (e) => {
      if (state.screen === 'story' && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        nextStory();
      }
    });
  }

  // ---------- 시작 ----------
  buildChant();
  injectKidArt();
  bindEvents();
  openTitle();
  render();
  requestAnimationFrame(loop);
})();
