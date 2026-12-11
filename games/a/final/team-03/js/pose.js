/* Optional 2-hand gesture recognition.
   MediaPipe Tasks Vision HandLandmarker is loaded on demand only when the webcam is enabled.
   Hands alone count as the two players, so no full-body pose is required.
   If it cannot load, the game falls back to F / J pose keys. */
(function () {
  const MG = (window.MG = window.MG || {});

  const POSES = [
    {
      id: 'open',
      icon: '✋',
      label: '다섯 손가락 펴기',
      hint: '두 사람 모두 한 손으로 손바닥을 보여 주세요.',
    },
    {
      id: 'thumbsup',
      icon: '👍',
      label: '엄지 치켜세우기',
      hint: '두 사람 모두 한 손으로 엄지를 위로 들어 주세요.',
    },
    {
      id: 'v',
      icon: '✌️',
      label: '브이 포즈',
      hint: '두 사람 모두 한 손으로 V를 만들어 주세요.',
    },
  ];

  let status = 'off'; // off | loading | ready | error
  let handLandmarker = null;
  let video = null;
  let lastDetect = 0;
  let lastHands = [];
  let lastUpdate = { count: 0, hands: 0, matched: 0, ok: false };

  function dist(a, b) {
    if (!a || !b) return 99;
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function fingerExtended(lm, tip, pip) {
    return dist(lm[0], lm[tip]) > dist(lm[0], lm[pip]) * 1.18;
  }

  function thumbExtended(lm) {
    return dist(lm[0], lm[4]) > dist(lm[0], lm[2]) * 1.15;
  }

  function gestureOf(lm) {
    if (!lm || lm.length < 21) return null;
    const index = fingerExtended(lm, 8, 6);
    const middle = fingerExtended(lm, 12, 10);
    const ring = fingerExtended(lm, 16, 14);
    const pinky = fingerExtended(lm, 20, 18);
    const thumb = thumbExtended(lm);

    if (index && middle && ring && pinky && thumb) return 'open';
    if (index && middle && !ring && !pinky && dist(lm[8], lm[12]) > 0.045) return 'v';
    if (thumb && !index && !middle && !ring && !pinky && lm[4].y < lm[0].y - 0.01) {
      return 'thumbsup';
    }
    return null;
  }

  async function makeHandLandmarker(fileset, vision, delegate) {
    return vision.HandLandmarker.createFromOptions(fileset, {
      baseOptions: {
        modelAssetPath:
          'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
        delegate: delegate,
      },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
  }

  async function init() {
    if (status === 'ready' || status === 'loading') return status;
    video = video || document.getElementById('camera-video');
    if (!video) {
      status = 'error';
      return status;
    }
    status = 'loading';
    try {
      const vision = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14');
      const fileset = await vision.FilesetResolver.forVisionTasks(
        'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm'
      );
      try {
        handLandmarker = await makeHandLandmarker(fileset, vision, 'GPU');
      } catch (gpuErr) {
        handLandmarker = await makeHandLandmarker(fileset, vision, 'CPU');
      }
      status = 'ready';
      lastHands = [];
      lastUpdate = { count: 0, hands: 0, matched: 0, ok: false };
    } catch (err) {
      console.warn('[pose] MediaPipe HandLandmarker를 불러오지 못했습니다. F / J 키로 대체합니다.', err);
      status = 'error';
    }
    return status;
  }

  function detect(now) {
    if (status !== 'ready' || !handLandmarker || !video || video.readyState < 2) {
      return lastHands;
    }
    if (now - lastDetect < 170) return lastHands;
    lastDetect = now;
    try {
      const result = handLandmarker.detectForVideo(video, now);
      lastHands = result.landmarks || [];
    } catch (err) {
      /* keep the previous frame */
    }
    return lastHands;
  }

  function update(kind, now) {
    const hands = detect(now);
    let matched = 0;
    hands.forEach((hand) => {
      if (gestureOf(hand) === kind) matched += 1;
    });
    lastUpdate = {
      count: hands.length,
      hands: hands.length,
      matched: matched,
      ok: hands.length >= 2 && matched >= 2,
    };
    return lastUpdate;
  }

  function reset() {
    lastDetect = 0;
    lastHands = [];
    lastUpdate = { count: 0, hands: 0, matched: 0, ok: false };
  }

  function randomPose(excludeId) {
    let pool = POSES.filter((pose) => pose.id !== excludeId);
    if (!pool.length) pool = POSES.slice();
    return pool[(Math.random() * pool.length) | 0];
  }

  MG.Pose = {
    POSES: POSES,
    init: init,
    detect: detect,
    update: update,
    reset: reset,
    randomPose: randomPose,
    gestureOf: gestureOf,
    getStatus: function () { return status; },
    isReady: function () { return status === 'ready'; },
    getLast: function () { return { hands: lastHands }; },
    getVideo: function () { return video; },
  };
})();
