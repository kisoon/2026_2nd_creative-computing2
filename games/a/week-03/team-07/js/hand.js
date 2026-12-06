/* PicoPaint — 카메라 손 추적 모드 (두 손)
   - 검지 끝 = 커서
   - 엄지 + 검지가 맞닿으면 현재 도구로 그리기
   - 손바닥을 펴면 지우개
   두 손이 각자 그리기/지우기를 동시에 할 수 있다. */
(function (PP) {
  'use strict';

  const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
  const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

  const MAX_HANDS = 2;

  // 엄지·검지 접촉 판정
  const PINCH_ON = 0.24;
  const PINCH_OFF = 0.34;
  const CONTACT_FRAMES = 3;
  const RELEASE_FRAMES = 2;

  // 손바닥 지우개 판정
  const PALM_ON_FRAMES = 4;
  const PALM_OFF_FRAMES = 3;
  const HAND_LOST_FRAMES = 10;

  let enabled = false;
  let busy = false;
  let stream = null;
  let landmarker = null;
  let raf = 0;
  let lastVideoTime = -1;
  let lastTimestamp = 0;
  let toastTimer = 0;
  let lastCamStatus = '';

  const els = {};
  const trackers = [];

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const dist2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  function init() {
    els.button = document.getElementById('hand-toggle');
    els.label = els.button ? els.button.querySelector('.hand-toggle-label') : null;
    els.cam = document.getElementById('hand-cam');
    els.camLabel = document.getElementById('hand-cam-label');
    els.video = document.getElementById('hand-video');
    els.toast = document.getElementById('toast');
    els.cursors = [
      document.getElementById('hand-cursor'),
      document.getElementById('hand-cursor-2'),
    ];

    for (let i = 0; i < MAX_HANDS; i++) {
      trackers.push({
        index: i,
        pointerId: 4301 + i,
        active: false,
        missing: 0,
        lastRaw: null,
        smooth: null,
        lastPoint: null,
        mode: 'idle',       // idle | draw | erase
        contact: 0,
        apart: 0,
        palm: 0,
        close: 0,
        cursor: els.cursors[i],
      });
    }

    if (els.button) els.button.addEventListener('click', toggle);
    window.addEventListener('pagehide', () => { if (enabled) disable(); });
  }

  /* ── UI ───────────────────────────────────────────── */

  function toast(message, ms) {
    if (!els.toast) return;
    els.toast.textContent = message;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { els.toast.hidden = true; }, ms || 4000);
  }

  function setButton(state) {
    if (!els.button) return;
    els.button.classList.toggle('active', state === 'on');
    els.button.classList.toggle('loading', state === 'loading');
    els.button.setAttribute('aria-pressed', String(state === 'on'));
    els.button.disabled = state === 'loading';
    if (els.label) {
      els.label.textContent =
        state === 'on' ? '손 모드 끄기' :
        state === 'loading' ? '불러오는 중…' : '손 모드';
    }
  }

  function setCamStatus(text) {
    if (!els.camLabel || lastCamStatus === text) return;
    lastCamStatus = text;
    els.camLabel.textContent = text;
  }

  function refreshCamLabel() {
    const active = trackers.filter((t) => t.active);
    const erasing = active.some((t) => t.mode === 'erase');
    const drawing = active.some((t) => t.mode === 'draw');

    if (erasing) setCamStatus('✋ 지우개');
    else if (drawing) setCamStatus('● 그리는 중');
    else if (active.length >= 2) setCamStatus('두 손 인식 · 맞대면 그리기 / 손바닥 지우개');
    else if (active.length === 1) setCamStatus('맞대면 그리기 · 손바닥 지우개');
    else setCamStatus('손을 카메라에 보여주세요');
  }

  function setCursorMode(t, mode) {
    const el = t.cursor;
    if (!el) return;
    el.classList.toggle('pinching', mode === 'draw');
    el.classList.toggle('erasing', mode === 'erase');
  }

  function moveCursor(t, point) {
    if (!t.cursor) return;
    t.cursor.hidden = false;
    t.cursor.style.left = point.clientX + 'px';
    t.cursor.style.top = point.clientY + 'px';
  }

  function hideCursor(t) {
    if (t.cursor) t.cursor.hidden = true;
  }

  /* ── 시작 / 정지 ──────────────────────────────────── */

  async function toggle() {
    if (busy) return;
    if (enabled) { disable(); return; }
    await enable();
  }

  async function enable() {
    busy = true;
    setButton('loading');

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('media-unsupported');
      }

      toast('카메라를 준비하는 중…', 2200);
      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
        audio: false,
      });

      els.video.srcObject = stream;
      await els.video.play();

      if (!landmarker) {
        toast('손 인식 모델을 불러오는 중… (인터넷 필요)', 8000);
        await loadModel();
      }

      enabled = true;
      lastVideoTime = -1;
      lastTimestamp = 0;
      trackers.forEach(resetTracker);

      els.cam.hidden = false;
      setButton('on');
      toast('두 손을 인식합니다. 엄지·검지를 맞대면 그리기, 손바닥은 지우개.', 4200);
      setCamStatus('맞대면 그리기 · 손바닥 지우개');
      raf = requestAnimationFrame(loop);
    } catch (err) {
      console.warn('[PicoPaint] hand mode:', err);
      disable();
      toast(friendlyError(err), 6500);
    } finally {
      busy = false;
      if (!enabled) setButton('off');
    }
  }

  async function loadModel() {
    const vision = await import(CDN + '/vision_bundle.mjs');
    const fileset = await vision.FilesetResolver.forVisionTasks(CDN + '/wasm');

    const options = {
      baseOptions: { modelAssetPath: MODEL, delegate: 'GPU' },
      runningMode: 'VIDEO',
      numHands: MAX_HANDS,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    };

    try {
      landmarker = await vision.HandLandmarker.createFromOptions(fileset, options);
    } catch (gpuError) {
      options.baseOptions.delegate = 'CPU';
      landmarker = await vision.HandLandmarker.createFromOptions(fileset, options);
    }
  }

  function loop() {
    if (!enabled) return;

    const video = els.video;
    if (!document.hidden && video.readyState >= 2 && video.currentTime !== lastVideoTime) {
      lastVideoTime = video.currentTime;
      const now = Math.max(lastTimestamp + 1, performance.now());
      lastTimestamp = now;
      try {
        const result = landmarker.detectForVideo(video, now);
        handleResult(result);
      } catch (err) {
        /* 한 프레임 실패는 무시한다 */
      }
    }

    raf = requestAnimationFrame(loop);
  }

  /* ── 두 손 매칭 ───────────────────────────────────── */

  function handleResult(result) {
    const hands = (result && result.landmarks) || [];
    const pairs = assignHands(hands);

    for (const [tracker, hand] of pairs) {
      processHand(tracker, hand);
    }

    // 이번 프레임에 보이지 않은 손은 잠시 후 해제
    for (const tracker of trackers) {
      if (tracker.active && tracker.missing >= HAND_LOST_FRAMES) {
        deactivate(tracker);
      }
    }

    refreshCamLabel();
  }

  function assignHands(hands) {
    const pairs = [];
    const used = new Set();

    for (const hand of hands) {
      let best = null;
      let bestDist = Infinity;

      for (const tracker of trackers) {
        if (used.has(tracker) || !tracker.active || !tracker.lastRaw) continue;
        const d = dist2(hand[0], tracker.lastRaw);
        if (d < bestDist) {
          bestDist = d;
          best = tracker;
        }
      }

      if (!best || bestDist > 0.32) {
        const free = trackers.find((t) => !used.has(t) && !t.active);
        if (free) {
          best = free;
        } else {
          // 오래 안 보인 트래커를 재사용
          const stale = trackers
            .filter((t) => !used.has(t))
            .sort((a, b) => b.missing - a.missing)[0];
          if (stale) {
            deactivate(stale);
            best = stale;
          }
        }
      }

      if (!best) continue;

      used.add(best);
      best.active = true;
      best.missing = 0;
      best.lastRaw = { x: hand[0].x, y: hand[0].y };
      pairs.push([best, hand]);
    }

    for (const tracker of trackers) {
      if (!used.has(tracker) && tracker.active) tracker.missing++;
    }

    return pairs;
  }

  function deactivate(tracker) {
    endGesture(tracker);
    tracker.active = false;
    tracker.missing = 0;
    tracker.lastRaw = null;
    tracker.smooth = null;
    tracker.lastPoint = null;
    tracker.contact = 0;
    tracker.apart = 0;
    tracker.palm = 0;
    tracker.close = 0;
    hideCursor(tracker);
    setCursorMode(tracker, 'idle');
  }

  function resetTracker(tracker) {
    deactivate(tracker);
    tracker.cursor = els.cursors[tracker.index];
  }

  /* ── 손 하나 처리 ─────────────────────────────────── */

  function processHand(tracker, hand) {
    const indexTip = hand[8];
    const thumbTip = hand[4];
    const wrist = hand[0];
    const middleMcp = hand[9];
    if (!indexTip || !thumbTip || !wrist || !middleMcp) return;

    const palm = Math.hypot(wrist.x - middleMcp.x, wrist.y - middleMcp.y) || 0.05;
    const pinchDist = Math.hypot(
      thumbTip.x - indexTip.x,
      thumbTip.y - indexTip.y,
      ((thumbTip.z || 0) - (indexTip.z || 0)) * 0.6
    );
    const pinchRatio = pinchDist / palm;
    const openPalm = isOpenPalm(hand);

    // 거울처럼 좌우 반전
    const raw = { x: 1 - indexTip.x, y: indexTip.y };
    if (!tracker.smooth) tracker.smooth = { ...raw };
    else {
      tracker.smooth.x += (raw.x - tracker.smooth.x) * 0.55;
      tracker.smooth.y += (raw.y - tracker.smooth.y) * 0.55;
    }

    const point = toClient(tracker.smooth);
    tracker.lastPoint = point;
    moveCursor(tracker, point);

    // 접촉/손바닥 카운터
    if (tracker.mode !== 'draw') {
      if (pinchRatio < PINCH_ON) tracker.contact++;
      else tracker.contact = 0;
    }
    if (tracker.mode !== 'erase') {
      // 핀치 중에는 손바닥으로 오인하지 않는다
      const nearPinch = pinchRatio < PINCH_ON * 1.5;
      if (openPalm && !nearPinch) tracker.palm++;
      else tracker.palm = 0;
    }

    if (tracker.mode === 'idle') {
      if (tracker.contact >= CONTACT_FRAMES) {
        startGesture(tracker, 'draw', point);
      } else if (tracker.palm >= PALM_ON_FRAMES) {
        startGesture(tracker, 'erase', point);
      }
    } else if (tracker.mode === 'draw') {
      if (pinchRatio > PINCH_OFF) {
        tracker.apart++;
        if (tracker.apart >= RELEASE_FRAMES) endGesture(tracker);
      } else {
        tracker.apart = 0;
      }
    } else if (tracker.mode === 'erase') {
      if (!openPalm) {
        tracker.close++;
        if (tracker.close >= PALM_OFF_FRAMES) endGesture(tracker);
      } else {
        tracker.close = 0;
      }
    }

    if (tracker.mode === 'draw' || tracker.mode === 'erase') {
      emit('pointermove', tracker, point);
    }
  }

  function startGesture(tracker, mode, point) {
    tracker.mode = mode;
    tracker.contact = 0;
    tracker.apart = 0;
    tracker.palm = 0;
    tracker.close = 0;
    setCursorMode(tracker, mode);
    emit('pointerdown', tracker, point, mode === 'erase' ? 'eraser' : null);
    refreshCamLabel();
  }

  function endGesture(tracker) {
    if (tracker.mode === 'idle') return;
    const wasErase = tracker.mode === 'erase';
    emit('pointerup', tracker, tracker.lastPoint, wasErase ? 'eraser' : null);
    tracker.mode = 'idle';
    tracker.contact = 0;
    tracker.apart = 0;
    tracker.palm = 0;
    tracker.close = 0;
    setCursorMode(tracker, 'idle');
    refreshCamLabel();
  }

  /* ── 손 모양 판정 ─────────────────────────────────── */

  function fingerExtended(hand, tip, pip) {
    const wrist = hand[0];
    const tipDist = dist2(hand[tip], wrist);
    const pipDist = dist2(hand[pip], wrist);
    return tipDist > pipDist * 1.2;
  }

  function isOpenPalm(hand) {
    let extended = 0;
    if (fingerExtended(hand, 8, 6)) extended++;
    if (fingerExtended(hand, 12, 10)) extended++;
    if (fingerExtended(hand, 16, 14)) extended++;
    if (fingerExtended(hand, 20, 18)) extended++;

    const thumb = dist2(hand[4], hand[17]) > dist2(hand[2], hand[17]) * 1.12;
    if (thumb) extended++;

    return extended >= 4;
  }

  /* ── 좌표 / 이벤트 ────────────────────────────────── */

  function toClient(pt) {
    const W = PP.canvas.W;
    const H = PP.canvas.H;
    const nx = clamp((pt.x - 0.16) / 0.68, 0, 1);
    const ny = clamp((pt.y - 0.16) / 0.68, 0, 1);
    const lx = nx * (W - 1);
    const ly = ny * (H - 1);

    const rect = PP.canvas.view.getBoundingClientRect();
    return {
      clientX: rect.left + ((lx + 0.5) / W) * rect.width,
      clientY: rect.top + ((ly + 0.5) / H) * rect.height,
    };
  }

  function emit(type, tracker, point, handTool) {
    if (!point) return;
    const view = PP.canvas.view;
    const ev = new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      composed: true,
      pointerId: tracker.pointerId,
      pointerType: 'pen',
      isPrimary: tracker.index === 0,
      button: 0,
      buttons: type === 'pointerup' ? 0 : 1,
      clientX: point.clientX,
      clientY: point.clientY,
    });
    if (handTool) Object.defineProperty(ev, '_handTool', { value: handTool });
    view.dispatchEvent(ev);
  }

  /* ── 정지 ─────────────────────────────────────────── */

  function disable() {
    enabled = false;
    cancelAnimationFrame(raf);
    raf = 0;

    trackers.forEach(resetTracker);

    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      stream = null;
    }
    if (els.video) els.video.srcObject = null;
    if (els.cam) els.cam.hidden = true;

    setCamStatus('손을 카메라에 보여주세요');
    setButton('off');
  }

  function friendlyError(err) {
    const name = err && err.name ? err.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      return '카메라 권한이 거부되었습니다. 주소창의 카메라 아이콘에서 허용해 주세요.';
    }
    if (name === 'NotFoundError' || name === 'OverconstrainedError') {
      return '사용할 수 있는 카메라를 찾지 못했습니다.';
    }
    if (name === 'NotReadableError') {
      return '카메라가 다른 앱에서 사용 중입니다.';
    }
    if (location.protocol === 'file:') {
      return '카메라가 차단되었습니다. 터미널에서 "python3 -m http.server"를 실행하고 http://localhost:8000 으로 열어 주세요.';
    }
    return '손 모드를 시작하지 못했습니다. 인터넷 연결과 카메라 권한을 확인해 주세요.';
  }

  PP.hand = {
    init,
    toggle,
    isEnabled: () => enabled,
    disable,
  };
})(window.PP = window.PP || {});
