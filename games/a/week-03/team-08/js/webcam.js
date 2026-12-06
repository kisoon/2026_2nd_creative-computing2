// PicoPaint — webcam hand tracking with MediaPipe HandLandmarker.
// Gesture: only the index finger extended → paint with the current pen/eraser.

import { W, H, state, dom, checkpoint } from './state.js';
import { drawThickLine } from './raster.js';

const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const WASM_CDN = `${CDN}/wasm`;
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];

const FINGER_IDS = {
  index: [5, 6, 7, 8],
  middle: [9, 10, 11, 12],
  ring: [13, 14, 15, 16],
  pinky: [17, 18, 19, 20],
};

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// Rotation-friendly "finger is straight and farther from the wrist than the PIP".
export function isFingerExtended(landmarks, ids) {
  const [mcp, pip, , tip] = ids;
  const wrist = landmarks[0];
  const tipDistance = distance(landmarks[tip], wrist);
  const pipDistance = distance(landmarks[pip], wrist);

  const v1x = landmarks[pip].x - landmarks[mcp].x;
  const v1y = landmarks[pip].y - landmarks[mcp].y;
  const v2x = landmarks[tip].x - landmarks[pip].x;
  const v2y = landmarks[tip].y - landmarks[pip].y;
  const n1 = Math.hypot(v1x, v1y);
  const n2 = Math.hypot(v2x, v2y);
  if (n1 === 0 || n2 === 0) return false;

  const cos = (v1x * v2x + v1y * v2y) / (n1 * n2);
  return tipDistance > pipDistance * 1.03 && cos > 0.55;
}

// Index up; middle, ring, pinky folded. Thumb is ignored.
export function isIndexOnlyGesture(landmarks) {
  if (!landmarks || landmarks.length < 21) return false;
  return (
    isFingerExtended(landmarks, FINGER_IDS.index) &&
    !isFingerExtended(landmarks, FINGER_IDS.middle) &&
    !isFingerExtended(landmarks, FINGER_IDS.ring) &&
    !isFingerExtended(landmarks, FINGER_IDS.pinky)
  );
}

// The preview is mirrored, so the canvas x coordinate is inverted as well.
export function landmarkToCanvas(landmark) {
  return {
    x: clamp((1 - landmark.x) * W, 0, W - 1),
    y: clamp(landmark.y * H, 0, H - 1),
  };
}

export function createWebcamBrush(options = {}) {
  const panel = document.getElementById('cameraPanel');
  const video = document.getElementById('webcam');
  const preview = document.getElementById('cameraOverlay');
  const cameraView = document.getElementById('cameraView');
  const statusEl = document.getElementById('cameraStatus');
  const cursorCanvas = document.getElementById('camCursor');
  const button = document.getElementById('cameraBtn');
  const closeButton = document.getElementById('cameraClose');

  if (
    !panel ||
    !video ||
    !preview ||
    !statusEl ||
    !cursorCanvas ||
    !button ||
    !closeButton
  ) {
    return {
      start() {},
      stop() {},
      toggle() {},
      isRunning: () => false,
    };
  }

  const previewCtx = preview.getContext('2d');
  const cursorCtx = cursorCanvas.getContext('2d');
  const { onActivate } = options;

  let landmarker = null;
  let stream = null;
  let running = false;
  let starting = false;
  let raf = 0;
  let session = 0;

  let lastVideoTime = -1;
  let lastDetectAt = 0;
  let smoothed = null;
  let painting = false;
  let lastPoint = null;
  let detectErrors = 0;

  /* ── small UI helpers ─────────────────────────────────── */

  function setStatus(text, kind = 'idle') {
    if (statusEl.textContent !== text) statusEl.textContent = text;
    if (statusEl.dataset.state !== kind) statusEl.dataset.state = kind;
  }

  function setButton(active) {
    button.setAttribute('aria-pressed', String(active));
    const label = active ? '웹캠 끄기' : '웹캠으로 그리기';
    button.title = label;
    button.setAttribute('aria-label', label);
  }

  function syncVideoSize() {
    if (!video.videoWidth || !video.videoHeight) return;
    if (
      preview.width !== video.videoWidth ||
      preview.height !== video.videoHeight
    ) {
      preview.width = video.videoWidth;
      preview.height = video.videoHeight;
    }
    cameraView.style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`;
  }

  /* ── cursor on the main canvas ────────────────────────── */

  function clearCursor() {
    cursorCtx.clearRect(0, 0, W, H);
  }

  function drawCursor(p) {
    const spec = brushSpec();
    const size = spec.size;

    cursorCtx.clearRect(0, 0, W, H);
    cursorCtx.save();
    cursorCtx.lineJoin = 'miter';

    const trace = () => {
      cursorCtx.beginPath();
      if (size <= 2) {
        cursorCtx.arc(p.x + 0.5, p.y + 0.5, 7, 0, Math.PI * 2);
      } else {
        const half = size / 2;
        cursorCtx.rect(p.x - half, p.y - half, size, size);
      }
    };

    trace();
    cursorCtx.lineWidth = 3;
    cursorCtx.strokeStyle = '#fff';
    cursorCtx.stroke();

    trace();
    cursorCtx.lineWidth = 1;
    cursorCtx.strokeStyle = '#000';
    cursorCtx.stroke();

    cursorCtx.fillStyle = '#000';
    cursorCtx.fillRect(p.x, p.y, 1, 1);
    cursorCtx.restore();
  }

  /* ── camera preview skeleton ──────────────────────────── */

  function clearPreview() {
    previewCtx.clearRect(0, 0, preview.width, preview.height);
  }

  function drawPreview(landmarks) {
    clearPreview();
    if (!landmarks) return;

    const w = preview.width;
    const h = preview.height;
    const point = (index) => ({
      x: landmarks[index].x * w,
      y: landmarks[index].y * h,
    });

    const drawBones = (color, width) => {
      previewCtx.strokeStyle = color;
      previewCtx.lineWidth = width;
      previewCtx.lineCap = 'round';
      previewCtx.lineJoin = 'round';
      previewCtx.beginPath();
      for (const [a, b] of HAND_CONNECTIONS) {
        const p = point(a);
        const q = point(b);
        previewCtx.moveTo(p.x, p.y);
        previewCtx.lineTo(q.x, q.y);
      }
      previewCtx.stroke();
    };

    drawBones('#fff', Math.max(3, w / 200));
    drawBones('#000', Math.max(1.5, w / 380));

    for (let i = 0; i < landmarks.length; i += 1) {
      const p = point(i);
      previewCtx.beginPath();
      previewCtx.arc(p.x, p.y, Math.max(2, w / 260), 0, Math.PI * 2);
      previewCtx.fillStyle = '#fff';
      previewCtx.fill();
      previewCtx.lineWidth = Math.max(1, w / 500);
      previewCtx.strokeStyle = '#000';
      previewCtx.stroke();
    }

    const tip = point(8);
    const active = isIndexOnlyGesture(landmarks);
    previewCtx.beginPath();
    previewCtx.arc(tip.x, tip.y, Math.max(5, w / 95), 0, Math.PI * 2);
    previewCtx.fillStyle = active ? '#000' : '#fff';
    previewCtx.fill();
    previewCtx.lineWidth = Math.max(1.5, w / 260);
    previewCtx.strokeStyle = '#000';
    previewCtx.stroke();
  }

  /* ── painting ─────────────────────────────────────────── */

  function brushSpec() {
    const erase = state.tool === 'eraser';
    return {
      erase,
      size: clamp(Math.round(erase ? state.eraserSize : state.penSize), 1, 100),
      color: erase ? '#fff' : '#000',
    };
  }

  function endStroke() {
    painting = false;
    lastPoint = null;
  }

  function processResult(result) {
    const landmarks = result && result.landmarks && result.landmarks[0];

    if (!landmarks) {
      endStroke();
      smoothed = null;
      clearCursor();
      drawPreview(null);
      setStatus('손을 화면에 보여주세요', 'idle');
      return;
    }

    drawPreview(landmarks);

    const active = isIndexOnlyGesture(landmarks);
    const raw = landmarkToCanvas(landmarks[8]);

    if (!smoothed) {
      smoothed = raw;
    } else {
      smoothed = {
        x: smoothed.x * 0.55 + raw.x * 0.45,
        y: smoothed.y * 0.55 + raw.y * 0.45,
      };
    }

    const p = {
      x: clamp(Math.round(smoothed.x), 0, W - 1),
      y: clamp(Math.round(smoothed.y), 0, H - 1),
    };
    drawCursor(p);

    if (!active) {
      endStroke();
      setStatus('검지만 펴고 나머지는 접으세요', 'ready');
      return;
    }

    const spec = brushSpec();

    if (!painting) {
      checkpoint();
      painting = true;
      lastPoint = p;
      drawThickLine(dom.baseCtx, p.x, p.y, p.x, p.y, spec.size, spec.color);
    } else if (lastPoint && (p.x !== lastPoint.x || p.y !== lastPoint.y)) {
      drawThickLine(
        dom.baseCtx,
        lastPoint.x,
        lastPoint.y,
        p.x,
        p.y,
        spec.size,
        spec.color
      );
      lastPoint = p;
    }

    setStatus(spec.erase ? '지우는 중…' : '그리는 중…', 'drawing');
  }

  /* ── detection loop ───────────────────────────────────── */

  function loop() {
    if (!running) return;
    raf = requestAnimationFrame(loop);

    if (!video || video.readyState < 2 || !landmarker) return;

    const now = performance.now();
    if (now - lastDetectAt < 30) return;
    lastDetectAt = now;

    if (video.currentTime === lastVideoTime) return;
    lastVideoTime = video.currentTime;

    let result;
    try {
      result = landmarker.detectForVideo(video, now);
      detectErrors = 0;
    } catch {
      detectErrors += 1;
      if (detectErrors > 30) {
        fail('손 인식 중 오류가 발생했습니다. 웹캠을 다시 켜 주세요.');
      }
      return;
    }
    processResult(result);
  }

  /* ── lifecycle ────────────────────────────────────────── */

  function releaseMedia() {
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      stream = null;
    }
    try {
      video.pause();
    } catch {
      /* not playing */
    }
    video.srcObject = null;
  }

  function closeLandmarker() {
    if (!landmarker) return;
    try {
      landmarker.close();
    } catch {
      /* already closed */
    }
    landmarker = null;
  }

  function errorMessage(error) {
    if (error && error.message === 'LOCALHOST') {
      return '카메라는 localhost(또는 https)에서만 사용할 수 있습니다.';
    }
    if (error && error.message === 'UNSUPPORTED') {
      return '이 브라우저는 카메라를 지원하지 않습니다.';
    }
    if (!error) return '웹캠을 시작하지 못했습니다.';
    if (error.name === 'NotAllowedError') {
      return '카메라 권한이 거부되었습니다. 주소창에서 허용해 주세요.';
    }
    if (error.name === 'NotFoundError') {
      return '사용 가능한 웹캠을 찾지 못했습니다.';
    }
    if (error.name === 'NotReadableError') {
      return '카메라를 다른 앱이 사용 중입니다.';
    }
    if (error.name === 'SecurityError') {
      return '카메라 접근이 차단되었습니다. localhost로 실행해 주세요.';
    }
    return '웹캠을 시작하지 못했습니다. 인터넷 연결과 카메라를 확인해 주세요.';
  }

  function stop() {
    session += 1;
    running = false;
    starting = false;

    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }

    endStroke();
    releaseMedia();
    closeLandmarker();
    clearPreview();
    clearCursor();
    setButton(false);
    panel.hidden = true;
    setStatus('카메라가 꺼졌습니다', 'idle');
  }

  function fail(message) {
    session += 1;
    running = false;
    starting = false;

    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }

    endStroke();
    releaseMedia();
    closeLandmarker();
    clearPreview();
    clearCursor();
    setButton(false);
    panel.hidden = false;
    setStatus(message, 'error');
  }

  async function start() {
    if (running || starting) return;

    const currentSession = ++session;
    starting = true;
    panel.hidden = false;
    setButton(true);
    clearPreview();
    clearCursor();
    setStatus('카메라 권한을 확인하는 중…', 'idle');

    let localStream = null;
    let localLandmarker = null;

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error(location.protocol === 'file:' ? 'LOCALHOST' : 'UNSUPPORTED');
      }

      localStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });

      if (currentSession !== session) {
        localStream.getTracks().forEach((track) => track.stop());
        return;
      }

      stream = localStream;
      localStream = null;
      video.srcObject = stream;
      await video.play();
      syncVideoSize();

      if (currentSession !== session) return;

      setStatus('손 인식 모델을 불러오는 중…', 'idle');

      const { HandLandmarker, FilesetResolver } = await import(CDN);
      const fileset = await FilesetResolver.forVisionTasks(WASM_CDN);

      if (currentSession !== session) return;

      const create = (delegate) =>
        HandLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: MODEL_URL,
            delegate,
          },
          runningMode: 'VIDEO',
          numHands: 1,
          minHandDetectionConfidence: 0.5,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });

      try {
        localLandmarker = await create('GPU');
      } catch {
        localLandmarker = await create('CPU');
      }

      if (currentSession !== session) {
        try {
          localLandmarker.close();
        } catch {
          /* already closed */
        }
        return;
      }

      landmarker = localLandmarker;
      localLandmarker = null;

      if (typeof onActivate === 'function') onActivate();

      starting = false;
      running = true;
      lastVideoTime = -1;
      lastDetectAt = 0;
      detectErrors = 0;
      smoothed = null;

      setStatus('손을 화면에 보여주세요', 'idle');
      loop();
    } catch (error) {
      if (localStream) {
        localStream.getTracks().forEach((track) => track.stop());
      }
      if (localLandmarker) {
        try {
          localLandmarker.close();
        } catch {
          /* already closed */
        }
      }
      if (currentSession !== session) return;
      fail(errorMessage(error));
    }
  }

  function toggle() {
    if (running || starting) stop();
    else start();
  }

  button.addEventListener('click', toggle);
  closeButton.addEventListener('click', stop);
  video.addEventListener('loadedmetadata', syncVideoSize);

  window.addEventListener('pagehide', stop);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
  });

  return {
    start,
    stop,
    toggle,
    isRunning: () => running,
  };
}
