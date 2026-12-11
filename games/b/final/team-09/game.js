(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);

  /* ---------------- 강의실 인물 그림 (SVG) ---------------- */
  const SKIN = ['#f2d3b8', '#e7bfa2', '#d6a77d', '#c18e63', '#f6ddc7'];
  const HAIR = ['#2a2320', '#3a2a1f', '#4a3527', '#201a17', '#5a4130'];
  const SHIRT = ['#5f83b8', '#8a6db8', '#57997f', '#b8776b', '#7b89a4', '#b59a5e', '#9a9ab0', '#4f7f8c'];

  function studentSVG(i, isMe) {
    const skin = SKIN[i % SKIN.length];
    const hair = HAIR[(i * 3) % HAIR.length];
    const shirt = isMe ? '#2f5f9e' : SHIRT[(i * 5) % SHIRT.length];
    const long = !isMe && i % 4 === 1;

    const backHair = long
      ? '<path d="M14 36 Q12 15 30 13 Q48 15 46 36 L47 57 Q30 47 13 57 Z" fill="' + hair + '" />'
      : '<path d="M15 35 Q14 14 30 13 Q46 14 45 35 Q40 25 30 25 Q20 25 15 35 Z" fill="' + hair + '" />';

    return (
      '<svg viewBox="0 0 60 94" role="img" aria-label="학생">' +
        '<rect x="7" y="56" width="46" height="31" rx="9" fill="#5a4632" />' +
        '<path d="M11 94 Q11 62 30 62 Q49 62 49 94 Z" fill="' + shirt + '" />' +
        '<rect x="26" y="47" width="8" height="14" rx="4" fill="' + skin + '" />' +
        '<circle cx="15.5" cy="35" r="3.4" fill="' + skin + '" />' +
        '<circle cx="44.5" cy="35" r="3.4" fill="' + skin + '" />' +
        '<circle cx="30" cy="34" r="15" fill="' + skin + '" />' +
        backHair +
        '<rect x="2" y="88" width="56" height="6" rx="3" fill="#a97a4c" />' +
        '<rect x="2" y="88" width="56" height="2" rx="1" fill="#c79a69" />' +
      '</svg>'
    );
  }

  function buildRows() {
    const rows = document.querySelectorAll('.row');
    let idx = 0;
    rows.forEach((row, r) => {
      for (let c = 0; c < 7; c++) {
        const seat = document.createElement('div');
        if (r === rows.length - 1 && c === 3) {
          // 맨 뒷줄 중앙 = 나
          seat.className = 'seat me proper';
          seat.id = 'playerSeat';
          seat.innerHTML =
            '<span class="me-tag">나</span>' +
            '<span class="ai-halo"></span>' +
            '<span class="figure">' + studentSVG(7, true) + '</span>' +
            '<svg class="prop-book" viewBox="0 0 40 24" aria-hidden="true">' +
              '<path d="M2 5 Q11 1 20 5 L20 21 Q11 17 2 21 Z" fill="#f7f2e6" stroke="#b9a98c" stroke-width="1" />' +
              '<path d="M20 5 Q29 1 38 5 L38 21 Q29 17 20 21 Z" fill="#fffdf7" stroke="#b9a98c" stroke-width="1" />' +
              '<path d="M20 5 L20 21" stroke="#c9b89a" stroke-width="1" />' +
            '</svg>' +
            '<svg class="desk-glasses" viewBox="0 0 60 30" aria-hidden="true"><use href="#aiGlasses" /></svg>' +
            '<span class="ai-face" aria-hidden="true">' +
              '<svg viewBox="0 0 44 44">' +
                '<circle cx="22" cy="22" r="20" fill="#2a2320" stroke="#54c07a" stroke-width="2" />' +
                '<circle cx="22" cy="22" r="17" fill="#eec6a8" />' +
                '<path d="M7 20 Q7 7 22 7 Q37 7 37 20 Q33 12 22 12 Q11 12 7 20 Z" fill="#2a2320" />' +
                '<ellipse cx="16" cy="22" rx="1.4" ry="1.8" fill="#26201c" />' +
                '<ellipse cx="28" cy="22" rx="1.4" ry="1.8" fill="#26201c" />' +
                '<rect x="9.5" y="18.5" width="12" height="7" rx="2.5" fill="rgba(84,192,122,.2)" stroke="#54c07a" stroke-width="1.4" />' +
                '<rect x="22.5" y="18.5" width="12" height="7" rx="2.5" fill="rgba(84,192,122,.2)" stroke="#54c07a" stroke-width="1.4" />' +
                '<path d="M21.5 21 L22.5 21" stroke="#54c07a" stroke-width="1.2" />' +
                '<path d="M9.5 21 L6 20 M34.5 21 L38 20" stroke="#54c07a" stroke-width="1.2" />' +
                '<path d="M18 31 Q22 34 26 31" fill="none" stroke="#a4544a" stroke-width="1.4" stroke-linecap="round" />' +
              '</svg>' +
            '</span>' +
            '<span class="drone-visual" aria-hidden="true">' +
              '<svg viewBox="0 0 60 34">' +
                '<ellipse class="rotor" cx="10" cy="8" rx="8" ry="3" fill="rgba(84,192,122,.35)" stroke="#7be39a" stroke-width="1" />' +
                '<ellipse class="rotor" cx="50" cy="8" rx="8" ry="3" fill="rgba(84,192,122,.35)" stroke="#7be39a" stroke-width="1" />' +
                '<path d="M10 8 L24 18 M50 8 L36 18" stroke="#7be39a" stroke-width="1.4" />' +
                '<rect x="22" y="14" width="16" height="7" rx="3.5" fill="#2b3a52" stroke="#7be39a" stroke-width="1" />' +
                '<circle cx="30" cy="17.5" r="2.2" fill="#e0aa4a" />' +
              '</svg>' +
            '</span>' +
            '<span class="drone-laser" aria-hidden="true"></span>' +
            '<span class="drone-target" aria-hidden="true"></span>' +
            '<span class="drone-answer" aria-hidden="true">정답</span>' +
            '<span class="laptop" aria-hidden="true">' +
              '<svg viewBox="0 0 60 40">' +
                '<rect x="10" y="5" width="40" height="25" rx="3" fill="#9fb4cc" stroke="#5b708c" stroke-width="1.2" />' +
                '<rect x="13" y="8" width="34" height="19" rx="2" fill="#c7d7e6" />' +
                '<circle class="cam-dot" cx="30" cy="7" r="1.6" fill="#54c07a" />' +
                '<path d="M5 30 L55 30 L59 37 L1 37 Z" fill="#7c8ea6" />' +
                '<rect x="26" y="34" width="8" height="2" rx="1" fill="#5b708c" />' +
              '</svg>' +
            '</span>' +
            '<span class="camera-hand" aria-hidden="true">' +
              '<svg viewBox="0 0 40 44">' +
                '<path d="M8 34 Q8 22 20 22 Q32 22 32 34 Q32 42 20 42 Q8 42 8 34 Z" fill="#eec6a8" />' +
                '<rect x="17" y="4" width="5" height="20" rx="2.5" fill="#eec6a8" />' +
                '<rect x="17" y="4" width="5" height="6" rx="2.5" fill="#f6ddc7" />' +
                '<rect x="11" y="17" width="4" height="10" rx="2" fill="#eec6a8" />' +
                '<rect x="26" y="17" width="4" height="10" rx="2" fill="#eec6a8" />' +
                '<path d="M8 30 Q3 28 4 24" stroke="#eec6a8" stroke-width="4" stroke-linecap="round" />' +
              '</svg>' +
            '</span>' +
            '<span class="manri-face" aria-hidden="true">' +
              '<svg viewBox="0 0 48 56">' +
                '<circle cx="22" cy="30" r="18" fill="#eec6a8" stroke="#7b4fd0" stroke-width="2" />' +
                '<path d="M6 28 Q6 12 22 12 Q38 12 38 28 Q33 20 22 20 Q11 20 6 28 Z" fill="#2a2320" />' +
                '<ellipse cx="15" cy="31" rx="1.5" ry="2" fill="#26201c" />' +
                '<ellipse cx="29" cy="31" rx="1.5" ry="2" fill="#26201c" />' +
                '<path d="M18 40 Q22 43 26 40" fill="none" stroke="#a4544a" stroke-width="1.4" stroke-linecap="round" />' +
                '<g class="manri-eye">' +
                  '<ellipse cx="22" cy="20" rx="5" ry="2.2" fill="#63d7ff" stroke="#7b4fd0" stroke-width="1" />' +
                  '<ellipse cx="22" cy="20" rx="1.4" ry="3.2" fill="#1b2a4a" />' +
                '</g>' +
                '<path d="M36 46 Q38 38 34 32 L30 26" fill="none" stroke="#eec6a8" stroke-width="5" stroke-linecap="round" />' +
                '<rect x="28" y="20" width="4" height="10" rx="2" fill="#eec6a8" transform="rotate(25 30 24)" />' +
              '</svg>' +
            '</span>';
        } else {
          seat.className = 'seat';
          seat.innerHTML = '<span class="figure">' + studentSVG(idx, false) + '</span>';
          idx++;
        }
        row.appendChild(seat);
      }
    });
  }

  buildRows();

  const els = {
    overlay: $('overlay'),
    overlayCard: $('overlayCard'),
    scene: $('scene'),
    hall: document.querySelector('.hall'),
    proctor: $('proctorFigure'),
    proctor2: $('proctorFigure2'),
    proctor3: $('proctorFigure3'),
    proctorState: $('proctorState'),
    speech: $('speech'),
    player: $('playerSeat'),
    playerState: $('playerState'),
    spyGlasses: $('spyGlasses'),
    spyDrone: $('spyDrone'),
    lives: $('lives'),
    score: $('score'),
    timer: $('timer'),
    modeLabel: $('modeLabel'),
    gaugeFill: $('gaugeFill'),
    gaugeText: $('gaugeText'),
    gaugeStatus: $('gaugeStatus'),
    inventory: $('inventory'),
    droneLine: $('droneLine'),
    droneState: $('droneState'),
    cameraBox: $('cameraBox'),
    cameraGaugeFill: $('cameraGaugeFill'),
    cameraGaugeText: $('cameraGaugeText'),
    cameraStatus: $('cameraStatus'),
    cameraPreview: $('cameraPreview'),
    cameraVideo: $('cameraVideo'),
    cameraOff: $('cameraOff'),
    morse: $('morse'),
    message: $('message'),
  };

  // 하드 모드에서 등장할 두 번째 감독관 그림 복제
  (function cloneTeacher() {
    const src = document.querySelector('#proctorFigure .teacher-svg');
    if (src && els.proctor2) {
      const clone = src.cloneNode(true);
      clone.setAttribute('aria-label', '감독관 2');
      els.proctor2.appendChild(clone);

      // 두 번째 감독관 얼굴: 호랑이
      const tiger = document.createElement('span');
      tiger.className = 'tiger-face';
      tiger.setAttribute('aria-hidden', 'true');
      tiger.innerHTML =
        '<svg viewBox="0 0 120 150">' +
          '<rect x="51" y="86" width="18" height="20" rx="7" fill="#e8993f" />' +
          '<path d="M38 42 L42 22 L58 34 Z" fill="#e8993f" stroke="#b56a24" stroke-width="2" />' +
          '<path d="M82 42 L78 22 L62 34 Z" fill="#e8993f" stroke="#b56a24" stroke-width="2" />' +
          '<path d="M42 38 L44 27 L52 34 Z" fill="#8f4f2a" />' +
          '<path d="M78 38 L76 27 L68 34 Z" fill="#8f4f2a" />' +
          '<ellipse cx="60" cy="63" rx="30" ry="33" fill="#e8993f" stroke="#b56a24" stroke-width="2" />' +
          '<path d="M50 38 L46 50 M60 33 L60 47 M70 38 L74 50" stroke="#6b3d1d" stroke-width="3" stroke-linecap="round" />' +
          '<path d="M32 64 L42 66 M88 64 L78 66 M34 72 L44 73 M86 72 L76 73" stroke="#6b3d1d" stroke-width="2.4" stroke-linecap="round" />' +
          '<ellipse cx="60" cy="79" rx="15" ry="11" fill="#f7e6cf" />' +
          '<path d="M55 73 L65 73 L60 79 Z" fill="#5a341c" />' +
          '<g class="eyes-open">' +
            '<ellipse cx="48" cy="62" rx="6" ry="7" fill="#f6d27a" />' +
            '<ellipse cx="72" cy="62" rx="6" ry="7" fill="#f6d27a" />' +
            '<ellipse cx="48" cy="63" rx="3" ry="5.5" fill="#2b1a10" />' +
            '<ellipse cx="72" cy="63" rx="3" ry="5.5" fill="#2b1a10" />' +
            '<circle cx="49" cy="60" r="1.3" fill="#fff" />' +
            '<circle cx="73" cy="60" r="1.3" fill="#fff" />' +
          '</g>' +
          '<g class="eyes-closed">' +
            '<path d="M42 62 Q48 68 54 62" fill="none" stroke="#2b1a10" stroke-width="1.6" stroke-linecap="round" />' +
            '<path d="M66 62 Q72 68 78 62" fill="none" stroke="#2b1a10" stroke-width="1.6" stroke-linecap="round" />' +
          '</g>' +
          '<path d="M45 78 L30 76 M45 82 L30 84 M75 78 L90 76 M75 82 L90 84" stroke="#6b3d1d" stroke-width="1.2" stroke-linecap="round" />' +
          '<path class="mouth-awake" d="M50 85 Q60 92 70 85" fill="none" stroke="#5a341c" stroke-width="1.8" stroke-linecap="round" />' +
          '<ellipse class="mouth-asleep" cx="60" cy="86" rx="4" ry="3" fill="#5a341c" />' +
        '</svg>';
      els.proctor2.appendChild(tiger);

      if (els.proctor3) {
        const clone3 = src.cloneNode(true);
        clone3.setAttribute('aria-label', '감독관 3');
        els.proctor3.appendChild(clone3);

        // 세 번째 감독관 얼굴: 동양인 학자
        const human = document.createElement('span');
        human.className = 'human-face';
        human.setAttribute('aria-hidden', 'true');
        human.innerHTML =
          '<svg viewBox="0 0 120 150">' +
            '<rect x="51" y="86" width="18" height="20" rx="7" fill="#eec6a8" />' +
            '<ellipse cx="60" cy="64" rx="28" ry="32" fill="#eec6a8" />' +
            '<path d="M32 64 Q28 28 60 26 Q92 28 88 64 Q82 44 60 44 Q38 44 32 64 Z" fill="#1f1a18" />' +
            '<ellipse cx="60" cy="24" rx="10" ry="7" fill="#1f1a18" />' +
            '<path d="M50 40 L54 50 M70 40 L66 50" stroke="#1f1a18" stroke-width="2.4" stroke-linecap="round" />' +
            '<g class="eyes-open">' +
              '<ellipse cx="48" cy="62" rx="5.5" ry="5" fill="#fff" />' +
              '<ellipse cx="72" cy="62" rx="5.5" ry="5" fill="#fff" />' +
              '<ellipse cx="48" cy="63" rx="2.6" ry="3" fill="#26201c" />' +
              '<ellipse cx="72" cy="63" rx="2.6" ry="3" fill="#26201c" />' +
              '<circle cx="49" cy="61" r="0.9" fill="#fff" />' +
              '<circle cx="73" cy="61" r="0.9" fill="#fff" />' +
            '</g>' +
            '<g class="eyes-closed">' +
              '<path d="M43 62 Q48 67 53 62" fill="none" stroke="#26201c" stroke-width="1.6" stroke-linecap="round" />' +
              '<path d="M67 62 Q72 67 77 62" fill="none" stroke="#26201c" stroke-width="1.6" stroke-linecap="round" />' +
            '</g>' +
            '<path d="M50 74 Q60 69 70 74 Q60 77 50 74 Z" fill="#2b2521" />' +
            '<path d="M47 83 Q60 121 73 83 Q60 96 47 83 Z" fill="#2b2521" />' +
            '<path class="mouth-awake" d="M53 82 Q60 87 67 82" fill="none" stroke="#8d4a44" stroke-width="1.6" stroke-linecap="round" />' +
            '<ellipse class="mouth-asleep" cx="60" cy="83" rx="4" ry="2.6" fill="#8d4a44" />' +
          '</svg>';
        els.proctor3.appendChild(human);
      }
    }
  })();

  const CFG = {
    initLives: 3,
    examMs: 5 * 60 * 1000,     // 제한 시간 5분
    gaugeMs: 4000,             // S 4초 유지
    bookMs: 3000,              // 책보기: 3초에 1문제
    aiMs: 2000,                // AI 안경: 2초에 1문제
    droneMs: 1000,             // 커닝 드론: 1초에 1문제
    targetEasy: 10,            // 10문제 → 하드 모드
    targetHard: 20,            // 20문제 → 베리 하드 모드
    targetVeryHard: 30,        // 총 30문제 → 합격
    cameraMs: 3000,            // 노트북 카메라 게이지: C 3초
    manriMs: 500,              // 만리안: 0.5초에 1문제
    easy: { sleep: [2200, 4600], stir: [700, 900], awake: [1400, 2600] },
    hard: { sleep: [4500, 7500], stir: [700, 1000], awake: [1200, 2200] },
    veryhard: { sleep: [5000, 8500], stir: [700, 1000], awake: [1000, 1900] },
  };

  // SOS 모스부호 (게이지 연출용)
  const MORSE = ['·', '·', '·', '−', '−', '−', '·', '·', '·'];

  let state = 'start';        // start | playing | hardintro | over | win
  let lives = CFG.initLives;
  let solved = 0;
  let mode = 'proper';        // proper | book | ai
  let proctors = [];          // [{ state, left }] — 하드 모드에서는 2명 독립
  let examLeft = CFG.examMs;
  let currentMode = 'easy';   // easy | hard | veryhard
  let hardMode = false;
  let veryHard = false;
  let progress = 0;
  let gauge = 0;
  let aiReady = false;        // AI 안경 보유 (하드/베리 하드에서도 유지)
  let droneReady = false;     // 커닝 드론 해금 (하드 모드 S 충전)
  let droneOn = false;
  let cameraGauge = 0;        // 노트북 카메라 게이지 (베리 하드)
  let cameraReady = false;
  let cHeld = false;
  let cameraStream = null;
  let fingerSeen = false;
  let cameraDetectAcc = 0;
  let cameraError = '';
  let sHeld = false;
  let invuln = 0;
  let lastTime = 0;
  let rafId = 0;
  let messageTimer = 0;

  // 모스부호 span 생성
  const morseSpans = MORSE.map((ch) => {
    const span = document.createElement('span');
    span.textContent = ch;
    els.morse.appendChild(span);
    return span;
  });

  // 노트북 카메라 검지 인식용 캔버스
  const camCanvas = document.createElement('canvas');
  camCanvas.width = 64;
  camCanvas.height = 48;
  const camCtx = camCanvas.getContext('2d', { willReadFrequently: true });

  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (range) => rand(range[0], range[1]);

  function fmt(ms) {
    ms = Math.max(0, ms);
    const total = Math.ceil(ms / 1000);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  /* ---------------- 오디오 ---------------- */
  let actx = null;
  function ensureAudio() {
    if (!actx) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) actx = new AC();
      } catch (e) { /* 무음 환경 무시 */ }
    }
    if (actx && actx.state === 'suspended') actx.resume();
  }
  function beep(freq, dur, type, vol) {
    if (!actx) return;
    const o = actx.createOscillator();
    const g = actx.createGain();
    o.type = type || 'sine';
    o.frequency.value = freq;
    const v = vol == null ? 0.04 : vol;
    const t = actx.currentTime;
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(actx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  /* ---------------- UI 갱신 ---------------- */
  function updateHud() {
    els.lives.textContent =
      '❤'.repeat(Math.max(0, lives)) +
      '♡'.repeat(Math.max(0, CFG.initLives - lives));
    els.score.textContent = solved + ' / ' + CFG.targetEasy;
    els.modeLabel.textContent = veryHard ? 'V.HARD' : hardMode ? 'HARD' : 'EASY';
    els.timer.textContent = fmt(examLeft);
  }

  function gaugeDone() {
    return hardMode ? droneReady : aiReady;
  }

  function renderGauge() {
    const done = gaugeDone();
    const pct = done ? 100 : Math.min(100, (gauge / CFG.gaugeMs) * 100);
    els.gaugeFill.style.width = pct + '%';
    els.gaugeText.textContent = Math.round(pct) + '%';

    const onCount = Math.round((pct / 100) * MORSE.length);
    morseSpans.forEach((span, i) => span.classList.toggle('on', i < onCount));

    if (done) {
      els.gaugeStatus.textContent = hardMode
        ? '커닝 드론 사용 가능 — D로 활성화'
        : 'AI 안경 사용 가능 — A로 착용';
    } else if (gauge > 0 && mode === 'proper') {
      els.gaugeStatus.textContent = '모스부호 전송 중... (S 유지)';
    } else if (gauge > 0) {
      els.gaugeStatus.textContent = '정자세에서만 전송됩니다';
    } else {
      els.gaugeStatus.textContent = hardMode
        ? '정자세로 S를 4초 충전 → 커닝 드론'
        : '정자세로 S를 4초간 끊지 않고 누르세요';
    }
  }

  function updateDroneHud() {
    if (!els.droneLine) return;
    if (!hardMode) {
      els.droneLine.classList.remove('show', 'on');
      return;
    }
    els.droneLine.classList.add('show');
    els.droneLine.classList.toggle('on', droneOn);
    els.droneState.textContent = droneOn ? '작동 중' : (droneReady ? '대기 — D' : '잠김 — S 충전');
  }

  function updateCameraClasses() {
    if (!els.player) return;
    els.player.classList.toggle('camera', cHeld && !cameraReady);
    els.player.classList.toggle('camera-ready', cameraReady);
  }

  function updateKeyHelp(mode) {
    document.querySelectorAll('.ctrl').forEach((el) => {
      const modes = (el.dataset.modes || '').split(/\s+/);
      el.hidden = !modes.includes(mode);
    });
  }

  function renderCamera() {
    if (!els.cameraBox) return;
    els.cameraBox.classList.toggle('show', veryHard);
    updateCameraClasses();
    if (els.cameraPreview) els.cameraPreview.classList.toggle('on', cHeld);
    if (!veryHard) return;

    const pct = cameraReady ? 100 : Math.min(100, (cameraGauge / CFG.cameraMs) * 100);
    els.cameraGaugeFill.style.width = pct + '%';
    els.cameraGaugeText.textContent = Math.round(pct) + '%';

    if (cameraReady) {
      els.cameraStatus.textContent = mode === 'manri'
        ? '만리안 사용 중 — 이마의 제3의 눈'
        : '만리안 사용 가능 — M';
    } else if (cHeld) {
      els.cameraStatus.textContent = fingerSeen
        ? '검지 인식! 게이지 충전 중...'
        : '검지를 카메라 중앙에 세워주세요';
    } else if (cameraError) {
      els.cameraStatus.textContent = cameraError;
    } else {
      els.cameraStatus.textContent = 'C를 눌러 노트북 카메라를 켜세요';
    }
  }

  function applyTeacherState(el, next) {
    if (!el) return;
    el.classList.remove('asleep', 'stirring', 'awake');
    el.classList.add(next);
  }

  function makeProctor(cfg) {
    return { state: 'asleep', left: pick(cfg.sleep) };
  }

  function allAsleep() {
    return proctors.length > 0 && proctors.every((p) => p.state === 'asleep');
  }

  function anyAwake() {
    return proctors.some((p) => p.state === 'awake');
  }

  function renderProctors() {
    applyTeacherState(els.proctor, proctors[0] ? proctors[0].state : 'asleep');
    applyTeacherState(els.proctor2, proctors[1] ? proctors[1].state : 'asleep');
    applyTeacherState(els.proctor3, proctors[2] ? proctors[2].state : 'asleep');

    const awake = anyAwake();
    const stirring = proctors.some((p) => p.state === 'stirring');

    if (awake) {
      els.proctorState.textContent = proctors.length > 1
        ? '감독관 ' + proctors.length + '명 중 깨어 있음!'
        : '쳐다보는 중!';
      showSpeech('감독관이 쳐다본다!');
      els.scene.classList.add('watching');
    } else if (stirring) {
      els.proctorState.textContent = '일어나는 중...';
      showSpeech('무궁화 꽃이 피었습니다!');
      els.scene.classList.remove('watching');
    } else {
      els.proctorState.textContent = '자는 중...';
      hideSpeech();
      els.scene.classList.remove('watching');
    }
  }

  function showSpeech(text) {
    els.speech.textContent = text;
    els.speech.classList.add('show');
  }
  function hideSpeech() {
    els.speech.classList.remove('show');
  }

  function setMode(next) {
    mode = next;
    if (els.player) {
      els.player.classList.remove('proper', 'book', 'ai', 'manri');
      els.player.classList.add(next);
    }
    if (els.playerState) {
      els.playerState.textContent =
        next === 'book' ? '책보기' :
        next === 'ai' ? 'AI 안경' :
        next === 'manri' ? '만리안' :
        '정자세';
    }
  }

  function showMessage(text, type) {
    els.message.textContent = text;
    els.message.className = 'message show' + (type ? ' ' + type : '');
    clearTimeout(messageTimer);
    messageTimer = setTimeout(() => {
      els.message.className = 'message';
    }, 2200);
  }

  function playSpyThrow() {
    const g = els.spyGlasses;
    g.classList.remove('fly');
    void g.offsetWidth; // 애니메이션 재시작
    g.classList.add('fly');
    setTimeout(() => g.classList.remove('fly'), 950);
  }

  function playDroneFly() {
    const d = els.spyDrone;
    if (!d) return;
    d.classList.remove('fly');
    void d.offsetWidth;
    d.classList.add('fly');
    setTimeout(() => d.classList.remove('fly'), 1300);
  }

  /* ---------------- 상태 전이 ---------------- */
  function advanceProctor(index) {
    const p = proctors[index];
    if (!p) return;
    const cfg = veryHard ? CFG.veryhard : hardMode ? CFG.hard : CFG.easy;

    if (p.state === 'asleep') {
      p.state = 'stirring';
      p.left = pick(cfg.stir);
      beep(760, 0.05, 'sine', 0.03);
      setTimeout(() => {
        if (state === 'playing') beep(1000, 0.05, 'sine', 0.03);
      }, 90);
    } else if (p.state === 'stirring') {
      p.state = 'awake';
      p.left = pick(cfg.awake);
      beep(300, 0.16, 'square', 0.05);
    } else {
      p.state = 'asleep';
      p.left = pick(cfg.sleep);
    }
    renderProctors();
  }

  function onGaugeFull() {
    if (hardMode) {
      playDroneFly();
      updateDroneHud();
      showMessage('커닝 드론 도착! D로 활성화 (1초에 1문제)', 'good');
    } else {
      playSpyThrow();
      els.inventory.classList.add('has');
      els.player.classList.add('has-glasses');
      showMessage('AI 안경 획득! A로 착용 (하드 모드에서도 유지)', 'good');
    }
    beep(880, 0.1, 'sine', 0.04);
    setTimeout(() => {
      if (state === 'playing') beep(1180, 0.12, 'sine', 0.04);
    }, 110);
  }

  function onCameraFull() {
    cameraReady = true;
    cameraGauge = CFG.cameraMs;
    renderCamera();
    showMessage('노트북 카메라 완충! M으로 만리안 발동', 'good');
    beep(900, 0.1, 'sine', 0.04);
    setTimeout(() => {
      if (state === 'playing') beep(1200, 0.12, 'sine', 0.04);
    }, 110);
  }

  async function toggleCamera() {
    if (!veryHard) {
      showMessage('노트북 카메라는 베리 하드 모드에서 해금됩니다.', 'warn');
      return;
    }
    if (cHeld) {
      stopCamera(true);
      showMessage('노트북 카메라 종료', '');
      return;
    }
    if (cameraReady) {
      showMessage('만리안 사용 가능 — M으로 발동', 'warn');
      return;
    }
    if (anyAwake() && invuln <= 0) {
      getCaught('지켜보는 앞에서 카메라를 켰다!');
      return;
    }

    if (droneOn) {
      droneOn = false;
      if (els.player) els.player.classList.remove('drone');
      updateDroneHud();
    }
    setMode('proper');
    const ok = await startWebcam();
    if (!ok) return;

    cHeld = true;
    fingerSeen = false;
    cameraDetectAcc = 0;
    updateCameraClasses();
    renderCamera();
    showMessage('노트북 카메라 활성화 — 검지를 카메라 중앙에 세워주세요', '');
  }

  async function startWebcam() {
    if (!els.cameraVideo) return false;
    if (cameraStream) return true;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      cameraError = '카메라를 사용할 수 없는 환경입니다.';
      showMessage('이 환경에서는 카메라를 사용할 수 없습니다.', 'warn');
      renderCamera();
      return false;
    }
    try {
      cameraStream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 320 }, height: { ideal: 240 }, facingMode: 'user' },
        audio: false
      });
      cameraError = '';
      els.cameraVideo.srcObject = cameraStream;
      await els.cameraVideo.play().catch(() => {});
      return true;
    } catch (e) {
      cameraStream = null;
      cameraError = '카메라 권한을 허용해 주세요.';
      showMessage('카메라 권한을 허용해야 검지 인식을 사용할 수 있습니다.', 'warn');
      renderCamera();
      return false;
    }
  }

  function stopCamera(resetGauge) {
    cHeld = false;
    fingerSeen = false;
    cameraDetectAcc = 0;
    if (cameraStream) {
      cameraStream.getTracks().forEach((t) => t.stop());
      cameraStream = null;
    }
    if (els.cameraVideo) els.cameraVideo.srcObject = null;
    if (resetGauge && !cameraReady) cameraGauge = 0;
    updateCameraClasses();
    renderCamera();
  }

  function detectFinger() {
    const v = els.cameraVideo;
    if (!v || !cameraStream || v.readyState < 2) {
      fingerSeen = false;
      return;
    }
    try {
      camCtx.drawImage(v, 0, 0, camCanvas.width, camCanvas.height);
      const data = camCtx.getImageData(0, 0, camCanvas.width, camCanvas.height).data;
      const W = camCanvas.width;
      const isSkin = (r, g, b) => r > 60 && g > 30 && b > 15 && r > g * 1.06 && r > b * 1.06 && (r - Math.min(g, b)) > 10;
      const ratio = (x0, x1, y0, y1) => {
        let skin = 0;
        let total = 0;
        for (let y = y0; y < y1; y += 1) {
          for (let x = x0; x <= x1; x += 1) {
            total += 1;
            const i = (y * W + x) * 4;
            if (isSkin(data[i], data[i + 1], data[i + 2])) skin += 1;
          }
        }
        return total ? skin / total : 0;
      };
      const center = ratio(22, 42, 6, 42);
      const left = ratio(3, 17, 6, 42);
      const right = ratio(46, 60, 6, 42);
      fingerSeen = center > 0.32 && center - (left + right) / 2 > 0.1;
    } catch (e) {
      fingerSeen = false;
    }
  }

  function toggleManri() {
    if (!veryHard) {
      showMessage('만리안은 베리 하드 모드에서 해금됩니다.', 'warn');
      return;
    }
    if (!cameraReady) {
      showMessage('만리안 잠김 — C를 3초 충전하세요.', 'warn');
      return;
    }
    if (anyAwake() && invuln <= 0) {
      getCaught('지켜보는 앞에서 만리안!');
      return;
    }

    if (mode === 'manri') {
      setMode('proper');
      showMessage('만리안 해제', '');
      renderCamera();
      return;
    }

    if (droneOn) {
      droneOn = false;
      if (els.player) els.player.classList.remove('drone');
      updateDroneHud();
    }
    if (cHeld) stopCamera(true);
    setMode('manri');
    showMessage('만리안 발동! 이마의 제3의 눈 (0.5초에 1문제)', 'good');
    beep(660, 0.1, 'sine', 0.04);
  }

  function getCaught(reason) {
    if (state !== 'playing') return;
    lives -= 1;
    invuln = 1200;
    droneOn = false;
    sHeld = false;
    gauge = 0;
    stopCamera(true);
    if (els.player) els.player.classList.remove('drone');
    updateDroneHud();
    setMode('proper');
    renderGauge();
    els.player.classList.add('caught');
    setTimeout(() => els.player.classList.remove('caught'), 500);
    showMessage(reason + '  목숨 -1', 'bad');
    beep(150, 0.3, 'sawtooth', 0.05);
    updateHud();
    if (lives <= 0) {
      endGame(false, '목숨을 모두 잃고 시험지가 압수되었습니다.');
    }
  }

  function tryCheat(kind) {
    if (anyAwake()) {
      if (invuln <= 0) {
        getCaught('지켜보는 앞에서 커닝!');
      } else {
        showMessage('지금은 정자세!', 'warn');
      }
      return;
    }

    // 드론과 수동 커닝은 동시에 사용하지 않음
    if (droneOn) {
      droneOn = false;
      if (els.player) els.player.classList.remove('drone');
      updateDroneHud();
    }
    if (cHeld) stopCamera(true);

    if (kind === 'ai') {
      if (mode === 'ai') {
        setMode('proper');
        showMessage('AI 안경 벗고 정자세로 복귀', '');
        return;
      }
      if (!aiReady) {
        showMessage(
          hardMode
            ? 'AI 안경이 없습니다. (이지 모드에서 S로 획득)'
            : 'AI 안경이 없습니다. 정자세로 S를 4초 눌러 충전하세요.',
          'warn'
        );
        return;
      }
      setMode('ai');
      showMessage('AI 안경 착용! 2초에 1문제', 'good');
      beep(680, 0.08, 'sine', 0.03);
      return;
    }

    if (mode === 'book') {
      setMode('proper');
      showMessage('책을 덮고 정자세로 복귀', '');
      return;
    }
    setMode('book');
    showMessage('책보기 시작. 3초에 1문제', '');
  }

  function toggleDrone() {
    if (!hardMode) {
      showMessage('커닝 드론은 하드 모드에서 해금됩니다.', 'warn');
      return;
    }
    if (anyAwake()) {
      if (invuln <= 0) {
        getCaught('지켜보는 앞에서 드론 조작!');
      } else {
        showMessage('지금은 정자세!', 'warn');
      }
      return;
    }
    if (!droneReady) {
      showMessage('드론 잠김 — 정자세로 S를 4초 충전하세요.', 'warn');
      return;
    }

    if (droneOn) {
      droneOn = false;
      if (els.player) els.player.classList.remove('drone');
      updateDroneHud();
      showMessage('커닝 드론 회수', '');
      return;
    }

    setMode('proper');
    if (cHeld) stopCamera(true);
    droneOn = true;
    if (els.player) els.player.classList.add('drone');
    updateDroneHud();
    showMessage('커닝 드론 활성화! 1초에 1문제', 'good');
    beep(520, 0.08, 'sine', 0.03);
  }

  function addSolved(n) {
    if (state !== 'playing') return;
    solved += n;

    if (solved >= CFG.targetEasy) {
      endGame(true, '10문제를 모두 풀고 선택한 모드를 통과했습니다.');
      return;
    }
    updateHud();
  }

  /* ---------------- 메인 루프 ---------------- */
  function loop(now) {
    if (state !== 'playing') return;
    if (!lastTime) lastTime = now;
    let dt = now - lastTime;
    lastTime = now;
    if (dt > 120) dt = 120;
    if (dt < 0) dt = 0;

    // 제한 시간
    examLeft -= dt;
    if (examLeft <= 0) {
      examLeft = 0;
      updateHud();
      endGame(false, '시험 종료 시간이 지났습니다.');
      return;
    }

    if (invuln > 0) invuln = Math.max(0, invuln - dt);

    // 감독관 상태 (하드 모드에서는 2명이 각자 독립적으로 움직임)
    for (let i = 0; i < proctors.length; i++) {
      proctors[i].left -= dt;
      if (proctors[i].left <= 0) advanceProctor(i);
    }

    // 게이지 충전 (정자세에서만, 이지=AI / 하드=드론)
    if (sHeld && mode === 'proper' && !gaugeDone()) {
      gauge += dt;
      if (gauge >= CFG.gaugeMs) {
        gauge = CFG.gaugeMs;
        if (hardMode) droneReady = true;
        else aiReady = true;
        onGaugeFull();
      }
    }

    // 노트북 카메라 게이지 (베리 하드) — 검지 인식 시에만 충전
    const cameraCharging = cHeld && veryHard && !cameraReady && mode === 'proper';
    if (cameraCharging) {
      cameraDetectAcc += dt;
      if (cameraDetectAcc >= 120) {
        cameraDetectAcc = 0;
        detectFinger();
      }
      if (fingerSeen) {
        cameraGauge += dt;
        if (cameraGauge >= CFG.cameraMs) {
          cameraGauge = CFG.cameraMs;
          onCameraFull();
        }
      }
    } else if (!cHeld) {
      fingerSeen = false;
    }

    // 커닝 진행 (모든 감독관이 자고 있을 때만)
    if (allAsleep() && (mode !== 'proper' || droneOn)) {
      const per = droneOn
        ? CFG.droneMs
        : mode === 'manri'
          ? CFG.manriMs
          : mode === 'ai'
            ? CFG.aiMs
            : CFG.bookMs;
      progress += dt / per;
      if (progress >= 1) {
        const n = Math.floor(progress);
        progress -= n;
        addSolved(n);
        if (state !== 'playing') return;
      }
    }

    // 감독관이 깨어 있는데 커닝/드론/충전/카메라/만리안 중이면 발각
    const charging = sHeld && mode === 'proper' && !gaugeDone();
    if (anyAwake() && (mode !== 'proper' || droneOn || charging || cHeld) && invuln <= 0) {
      getCaught(
        cHeld
          ? '감독관이 노트북 카메라를 발견했다!'
          : mode === 'manri'
            ? '감독관이 만리안을 발견했다!'
            : charging
              ? '감독관이 모스부호 전송을 발견했다!'
              : droneOn
                ? '감독관이 커닝 드론을 발견했다!'
                : '감독관이 커닝을 발견했다!'
      );
      if (state !== 'playing') return;
    }

    renderGauge();
    renderCamera();
    updateHud();
    rafId = requestAnimationFrame(loop);
  }

  /* ---------------- 시작 / 종료 ---------------- */
  function resetGame() {
    lives = CFG.initLives;
    solved = 0;
    hardMode = false;
    veryHard = false;
    mode = 'proper';
    proctors = [makeProctor(CFG.easy)];
    examLeft = CFG.examMs;
    progress = 0;
    gauge = 0;
    aiReady = false;
    droneReady = false;
    droneOn = false;
    cameraGauge = 0;
    cameraReady = false;
    cHeld = false;
    fingerSeen = false;
    cameraDetectAcc = 0;
    cameraError = '';
    if (cameraStream) {
      cameraStream.getTracks().forEach((t) => t.stop());
      cameraStream = null;
    }
    if (els.cameraVideo) els.cameraVideo.srcObject = null;
    sHeld = false;
    invuln = 0;
    lastTime = 0;

    clearTimeout(messageTimer);
    els.message.className = 'message';
    els.scene.classList.remove('watching');
    els.hall.classList.remove('hard', 'veryhard');
    els.spyGlasses.classList.remove('fly');
    if (els.inventory) els.inventory.classList.remove('has');
    if (els.player) els.player.classList.remove('has-glasses', 'drone');

    setMode('proper');
    renderProctors();
    renderGauge();
    updateDroneHud();
    renderCamera();
    updateHud();
  }

  function applyMode(mode) {
    currentMode = mode || 'easy';

    if (mode === 'hard' || mode === 'veryhard') {
      hardMode = true;
      aiReady = true;                       // 이전 단계에서 얻은 AI 안경 보유
      els.inventory.classList.add('has');
      els.player.classList.add('has-glasses');

      if (mode === 'veryhard') {
        veryHard = true;
        droneReady = true;                  // 하드에서 얻은 드론 보유
        gauge = CFG.gaugeMs;
        els.hall.classList.add('hard', 'veryhard');
        proctors = [
          makeProctor(CFG.veryhard),
          makeProctor(CFG.veryhard),
          makeProctor(CFG.veryhard)
        ];
      } else {
        els.hall.classList.add('hard');
        proctors = [makeProctor(CFG.hard), makeProctor(CFG.hard)];
      }
    } else {
      hardMode = false;
      veryHard = false;
      aiReady = false;
      droneReady = false;
      proctors = [makeProctor(CFG.easy)];
    }

    renderProctors();
    renderGauge();
    updateDroneHud();
    renderCamera();
    updateCameraClasses();
    updateKeyHelp(currentMode);
    updateHud();
  }

  function startGame(mode) {
    if (mode) currentMode = mode;
    ensureAudio();
    cancelAnimationFrame(rafId);
    els.overlay.classList.add('hidden');
    resetGame();
    applyMode(currentMode);
    state = 'playing';
    lastTime = 0;
    rafId = requestAnimationFrame(loop);
  }

  function endGame(win, reason) {
    if (state !== 'playing') return;
    state = win ? 'win' : 'over';
    cancelAnimationFrame(rafId);
    sHeld = false;
    if (cHeld) stopCamera(false);
    els.scene.classList.remove('watching');

    els.overlay.classList.remove('hidden');
    els.overlayCard.className = 'card end ' + (win ? 'win' : 'lose');
    els.overlayCard.innerHTML =
      '<h1>' + (win ? '합격!' : '시험 종료') + '</h1>' +
      '<p class="sub">' + reason + '</p>' +
      '<div class="result">' +
        '푼 문제: ' + solved + '문제<br>' +
        '남은 목숨: ' + Math.max(0, lives) + '개<br>' +
        '남은 시간: ' + fmt(examLeft) +
      '</div>' +
      '<button id="againBtn" class="btn">다시 도전</button>' +
      '<button id="modeSelectBtn" class="btn secondary">모드 선택</button>';

    $('againBtn').addEventListener('click', () => startGame(currentMode));
    $('modeSelectBtn').addEventListener('click', showStart);
  }

  function showHardIntro() {
    state = 'hardintro';
    cancelAnimationFrame(rafId);
    beep(523, 0.12, 'sine', 0.04);
    setTimeout(() => {
      if (state === 'hardintro') beep(784, 0.14, 'sine', 0.04);
    }, 140);

    els.overlay.classList.remove('hidden');
    els.overlayCard.className = 'card hard-intro';
    els.overlayCard.innerHTML =
      '<div class="hi-badge">HARD MODE</div>' +
      '<h1>감독관이 한 명 더!</h1>' +
      '<p class="sub">두 명의 감독관을 피해 남은 10문제를 모두 풀어야 합니다.</p>' +
      '<ul class="rules">' +
        '<li>감독관 <b>2명</b> — 각자 독립적으로 졸고 깨어납니다.</li>' +
        '<li>목숨 <b>3개</b> 회복.</li>' +
        '<li><b>AI 안경 유지</b> — A로 계속 사용할 수 있습니다.</li>' +
        '<li><b>S 4초 충전 → 커닝 드론 등장</b> — D로 활성화 (1초에 1문제).</li>' +
        '<li>게이지를 채우는 중에도 감독관이 깨어나면 <b>목숨 -1</b>.</li>' +
        '<li>20문제 달성 시 <b>VERY HARD</b> — 동양인 교수님이 합류합니다.</li>' +
      '</ul>' +
      '<button id="hardContinueBtn" class="btn">계속하기</button>';

    $('hardContinueBtn').addEventListener('click', resumeFromHardIntro);
  }

  function resumeFromHardIntro() {
    if (state !== 'hardintro') return;
    els.overlay.classList.add('hidden');
    state = 'playing';
    lastTime = 0;
    rafId = requestAnimationFrame(loop);
  }

  function showVeryHardIntro() {
    state = 'veryhardintro';
    cancelAnimationFrame(rafId);
    beep(523, 0.12, 'sine', 0.04);
    setTimeout(() => {
      if (state === 'veryhardintro') beep(784, 0.14, 'sine', 0.04);
    }, 140);
    setTimeout(() => {
      if (state === 'veryhardintro') beep(1046, 0.16, 'sine', 0.04);
    }, 280);

    els.overlay.classList.remove('hidden');
    els.overlayCard.className = 'card veryhard-intro';
    els.overlayCard.innerHTML =
      '<div class="hi-badge vh-badge">VERY HARD</div>' +
      '<h1>동양인 교수님이 합류했습니다</h1>' +
      '<p class="sub">감독관 3명을 피해 남은 10문제를 모두 풀어야 합니다.</p>' +
      '<ul class="rules">' +
        '<li>감독관 <b>3명</b> — 각자 독립적으로 졸고 깨어납니다.</li>' +
        '<li>목숨 <b>3개</b> 회복.</li>' +
        '<li><b>AI 안경 · 커닝 드론 유지</b> — 이미 얻은 장비는 그대로 사용 가능.</li>' +
        '<li><b>노트북 카메라</b> — C를 3초 꾹 눌러 게이지 충전 → <b>만리안</b> 해금.</li>' +
        '<li><b>M</b> 만리안 — 이마에 제3의 눈, <b>0.5초에 1문제</b>.</li>' +
        '<li>카메라 충전/만리안 사용 중에도 감독관이 깨어나면 <b>목숨 -1</b>.</li>' +
      '</ul>' +
      '<button id="veryHardBtn" class="btn">계속하기</button>';

    $('veryHardBtn').addEventListener('click', resumeFromVeryHardIntro);
  }

  function resumeFromVeryHardIntro() {
    if (state !== 'veryhardintro') return;
    els.overlay.classList.add('hidden');
    state = 'playing';
    lastTime = 0;
    rafId = requestAnimationFrame(loop);
  }

  function showStart() {
    state = 'start';
    els.overlay.classList.remove('hidden');
    els.overlayCard.className = 'card';
    els.overlayCard.innerHTML =
      '<h1>무궁화 꽃이 피었습니다</h1>' +
      '<p class="sub">모드를 선택하세요 · 감독관의 눈을 피해 10문제를 풀어라</p>' +
      '<div class="mode-list">' +
        '<button class="mode-btn easy" data-mode="easy">' +
          '<strong>EASY</strong><span>감독관 1명 · AI 안경(S)</span><em>입문</em>' +
        '</button>' +
        '<button class="mode-btn hard" data-mode="hard">' +
          '<strong>HARD</strong><span>감독관 2명 · AI 보유 · 커닝 드론(S/D)</span><em>중급</em>' +
        '</button>' +
        '<button class="mode-btn very" data-mode="veryhard">' +
          '<strong>VERY HARD</strong><span>감독관 3명 · AI+드론 · 카메라(C)→만리안(M)</span><em>고급</em>' +
        '</button>' +
      '</div>' +
      '<ul class="rules">' +
        '<li>감독관이 자는 동안만 커닝이 통합니다. 깨어 있을 때 걸리면 <b>목숨 -1</b> (목숨 3개).</li>' +
        '<li><b>B</b> 책보기 3초 · <b>A</b> AI 안경 2초 (보유 시)</li>' +
        '<li><b>S</b> 4초 게이지 → 이지: AI 안경 / 하드·베리: 커닝 드론</li>' +
        '<li><b>D</b> 드론 1초 (하드·베리) · <b>C</b> 노트북 카메라 켜기 → 검지 인식 3초 → <b>M</b> 만리안 0.5초 (베리)</li>' +
        '<li>게이지 충전·드론·만리안 사용 중에도 감독관이 깨어나면 <b>목숨 -1</b>.</li>' +
        '<li><b>B</b> 또는 <b>A</b>를 다시 누르면 정자세로 복귀합니다.</li>' +
        '<li>각 모드 <b>10문제</b> 합격 · 제한 시간 5분</li>' +
      '</ul>' +
      '<p class="hint">키보드로 조작합니다. 소리가 있어요.</p>';

    els.overlayCard.querySelectorAll('.mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => startGame(btn.dataset.mode));
    });
  }

  /* ---------------- 입력 ---------------- */
  window.addEventListener('keydown', (e) => {
    if (state !== 'playing') return;
    const code = e.code;
    if (code === 'KeyB' || code === 'KeyA' || code === 'KeyD' || code === 'KeyS' || code === 'KeyC' || code === 'KeyM') {
      e.preventDefault();
    }
    if (e.repeat) return;

    if (code === 'KeyS') { sHeld = true; return; }
    if (code === 'KeyB') { tryCheat('book'); return; }
    if (code === 'KeyA') { tryCheat('ai'); return; }
    if (code === 'KeyD') { toggleDrone(); return; }
    if (code === 'KeyC') { toggleCamera(); return; }
    if (code === 'KeyM') { toggleManri(); }
  });

  window.addEventListener('keyup', (e) => {
    if (e.code !== 'KeyS') return;
    sHeld = false;
    if (state === 'playing' && !gaugeDone() && gauge > 0) {
      gauge = 0;
      renderGauge();
      showMessage('모스부호 전송 끊김! 게이지 초기화', 'bad');
      beep(200, 0.12, 'square', 0.03);
    }
  });

  // 탭 전환으로 키가 눌린 채 남는 현상 방지
  window.addEventListener('blur', () => {
    sHeld = false;
    if (cHeld) stopCamera(true);
    if (state === 'playing' && !gaugeDone() && gauge > 0) {
      gauge = 0;
      renderGauge();
      showMessage('전송 중단! 게이지 초기화', 'bad');
    }
  });

  showStart();

  // 개발용: ?play=1 로 열면 바로 시작
  if (new URLSearchParams(location.search).has('play')) {
    startGame();
  }
})();
