/* Camera + ml5.js HandPose hand sensing.
 * The hand position drives the carving tool; tools are picked from the panel.
 * No mouse-based carving exists by design.
 */
const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17]
];

function waitForCondition(fn, timeout, message) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      let ok = false;
      try { ok = fn(); } catch (e) {}
      if (ok) return resolve(true);
      if (Date.now() - started > timeout) return reject(new Error(message));
      setTimeout(tick, 100);
    };
    tick();
  });
}

function withTimeout(promise, ms, message) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error(message));
    }, ms);
    Promise.resolve(promise).then(
      (v) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(e);
      }
    );
  });
}

function handError(kind, message, cause) {
  const e = new Error(message);
  e.kind = kind;
  if (cause) e.cause = cause;
  return e;
}

const Hands = {
  ready: false,
  loading: false,
  paused: false,
  status: 'idle',          // idle | camera | model | starting | ready | error
  error: null,
  errorKind: null,
  runtime: '',
  modelType: '',

  handPose: null,
  videoEl: null,
  stream: null,
  hands: [],

  pos: null,
  gesture: 'none',
  candidate: 'none',
  candT: 0,
  lostT: 0,
  lastResult: 0,
  seenHand: false,

  async start() {
    if (this.ready || this.loading) return;
    this.loading = true;
    this.error = null;
    this.errorKind = null;
    this.status = 'camera';
    this.cameraWaitStart = performance.now();

    try {
      await this.startCamera();
      this.status = 'model';
      await this.loadModel();

      this.status = 'starting';
      const onResults = (results) => {
        this.hands = Array.isArray(results) ? results : [];
        this.lastResult = performance.now();
        if (this.hands.length > 0) this.seenHand = true;
      };
      this._onResults = onResults;
      this.handPose.detectStart(this.videoEl, onResults);
      this.lastResult = performance.now();
      this.ready = true;
      this.status = 'ready';
    } catch (e) {
      this.ready = false;
      this.status = 'error';
      this.errorKind = e.kind || 'camera';
      this.error = e.message || '카메라/손 인식을 시작하지 못했습니다.';
      this.errorDetail = e.cause ? (e.cause.message || String(e.cause)) : '';
      this.stopStream();
      console.warn('[팽이 공방] 손 인식 비활성화:', e);
    } finally {
      this.loading = false;
    }
  },

  async startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw handError('camera', '이 브라우저에서는 카메라를 사용할 수 없습니다.', null);
    }

    let stream;
    const request = navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: 'user',
        width: { ideal: 640 },
        height: { ideal: 480 }
      },
      audio: false
    });

    try {
      stream = await withTimeout(
        request,
        15000,
        '카메라 권한 응답이 없습니다. 주소창의 카메라 권한을 허용해 주세요.'
      );
    } catch (e) {
      // If a camera opens after the timeout was reported, release it.
      request.then(
        (s) => { try { s.getTracks().forEach((t) => t.stop()); } catch (err) {} },
        () => {}
      );

      const name = e && e.name;
      let message = '카메라를 시작하지 못했습니다.';
      if (e && /권한 응답/.test(e.message || '')) {
        message = e.message;
      } else if (name === 'NotAllowedError' || name === 'SecurityError') {
        message = '카메라 권한이 필요합니다. 주소창의 카메라 아이콘에서 허용해 주세요.';
      } else if (name === 'NotFoundError' || name === 'OverconstrainedError') {
        message = '사용할 수 있는 카메라를 찾지 못했습니다.';
      } else if (name === 'NotReadableError') {
        message = '카메라가 다른 프로그램에서 사용 중입니다.';
      }
      if (location.protocol === 'file:') {
        message += ' 파일로 열면 차단될 수 있으니 http://localhost 로 열어 주세요.';
      }
      throw handError('camera', message, e);
    }

    this.stream = stream;
    const video = document.createElement('video');
    video.autoplay = true;
    video.muted = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.srcObject = stream;
    video.style.cssText = 'position:fixed;left:-9999px;top:0;width:4px;height:4px;opacity:0;pointer-events:none;';
    document.body.appendChild(video);
    this.videoEl = video;

    try {
      await video.play();
    } catch (e) {
      // autoplay may need a user gesture; the start button click usually covers this
    }

    await waitForCondition(
      () => video.readyState >= 2 && video.videoWidth > 0,
      9000,
      '카메라 화면이 나타나지 않았습니다. 권한과 다른 앱의 사용 여부를 확인해 주세요.'
    );
  },

  async loadModel() {
    // mediapipe first (lighter, usually faster), then tfjs as a fallback.
    const attempts = [
      ['mediapipe', 'lite'],
      ['mediapipe', 'full'],
      ['tfjs', 'lite'],
      ['tfjs', 'full']
    ];
    const failures = [];

    for (let i = 0; i < attempts.length; i++) {
      const [runtime, modelType] = attempts[i];
      try {
        this.status = 'model';
        const hp = ml5.handPose({ maxHands: 1, runtime, modelType });
        await withTimeout(hp.ready, 30000, '모델 로드 시간 초과');
        this.handPose = hp;
        this.runtime = runtime;
        this.modelType = modelType;
        return;
      } catch (e) {
        failures.push(`${runtime}/${modelType}`);
        console.warn(`[팽이 공방] ${runtime}/${modelType} 손 인식 모델 실패`, e);
      }
    }

    throw handError(
      'model',
      '손 인식 모델을 불러오지 못했습니다. 네트워크를 확인한 뒤 다시 시도해 주세요.',
      new Error(failures.join(', '))
    );
  },

  stopStream() {
    if (this.stream) {
      try { this.stream.getTracks().forEach((t) => t.stop()); } catch (e) {}
      this.stream = null;
    }
    if (this.videoEl) {
      try { this.videoEl.srcObject = null; } catch (e) {}
      if (this.videoEl.parentNode) this.videoEl.parentNode.removeChild(this.videoEl);
      this.videoEl = null;
    }
  },

  stop() {
    try {
      if (this.handPose) this.handPose.detectStop();
    } catch (e) {}
    this.handPose = null;
    this.ready = false;
    this.loading = false;
    this.paused = false;
    this.status = 'idle';
    this.hands = [];
    this.pos = null;
    this.gesture = 'none';
    this.candidate = 'none';
    this.seenHand = false;
    this.lastResult = 0;
    this.stopStream();
  },

  async retry() {
    this.stop();
    await this.start();
  },

  pause() {
    if (!this.ready || this.paused) return;
    this.paused = true;
    try { this.handPose.detectStop(); } catch (e) {}
    this.hands = [];
    this.pos = null;
    this.gesture = 'none';
  },

  resume() {
    if (!this.ready || !this.paused) return;
    this.paused = false;
    try {
      const onResults = this._onResults || ((results) => {
        this.hands = Array.isArray(results) ? results : [];
        this.lastResult = performance.now();
        if (this.hands.length > 0) this.seenHand = true;
      });
      this.handPose.detectStart(this.videoEl, onResults);
      this.lastResult = performance.now();
    } catch (e) {}
  },

  update(dt) {
    if (!this.ready || this.paused) return;

    const hand = this.hands && this.hands[0];
    if (!hand || !hand.keypoints || hand.keypoints.length < 21) {
      this.lostT += dt;
      if (this.lostT > 0.35) {
        this.pos = null;
        this.gesture = 'none';
        this.candidate = 'none';
        this.candT = 0;
      }
      return;
    }

    this.lostT = 0;
    this.seenHand = true;

    const kp = hand.keypoints;
    const vw = (this.videoEl && this.videoEl.videoWidth) || 640;
    const vh = (this.videoEl && this.videoEl.videoHeight) || 480;

    // palm center, mirrored so moving your hand right moves the tool right
    const px = (kp[0].x + kp[9].x) / 2;
    const py = (kp[0].y + kp[9].y) / 2;
    const tx = 1 - px / vw;
    const ty = py / vh;

    if (!this.pos) this.pos = { x: tx, y: ty };
    const k = Math.min(1, dt * 16);
    this.pos.x += (tx - this.pos.x) * k;
    this.pos.y += (ty - this.pos.y) * k;

    const g = classifyGesture(kp);
    if (g !== this.candidate) {
      this.candidate = g;
      this.candT = 0;
    }
    this.candT += dt;
    if (this.candT > 0.12 && g !== this.gesture) this.gesture = g;
  },

  gestureTool() {
    if (this.gesture === 'rock') return 'hammer';
    if (this.gesture === 'scissors') return 'chisel';
    if (this.gesture === 'paper') return 'sand';
    return null;
  },

  statusText() {
    if (this.status === 'error') return this.error || '손 인식을 사용할 수 없습니다.';
    if (this.status === 'camera') {
      const waiting = this.cameraWaitStart && performance.now() - this.cameraWaitStart > 4000;
      return waiting ? '카메라 연결 중… 주소창의 권한을 허용해 주세요' : '카메라 연결 중…';
    }
    if (this.status === 'starting') return '손 인식 시작 중…';
    if (this.status === 'model') return '손 인식 모델 불러오는 중…';
    if (this.status === 'ready') {
      return this.hands.length > 0 ? '손 인식 중 · 손을 움직여 깎으세요' : '카메라 준비 완료 · 손을 보여 주세요';
    }
    return '카메라 대기 중';
  },

  drawPreview(canvas) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const v = this.videoEl;
    if (!v || v.readyState < 2 || !v.videoWidth) {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#3b2e22');
      g.addColorStop(1, '#241b14');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(246,236,217,0.4)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(w / 2 - 12, h / 2 - 26, 24, 36, 11);
      else ctx.rect(w / 2 - 12, h / 2 - 26, 24, 36);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(w / 2, h / 2 - 26);
      ctx.lineTo(w / 2, h / 2 - 17);
      ctx.stroke();

      ctx.fillStyle = 'rgba(246,236,217,0.6)';
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(this.status === 'error' ? '카메라 필요' : '카메라 준비 중', w / 2, h * 0.8);
      if (this.status === 'error') {
        ctx.fillStyle = 'rgba(246,236,217,0.35)';
        ctx.fillText('권한을 확인해 주세요', w / 2, h * 0.8 + 14);
      }
      return;
    }

    ctx.save();
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
    try { ctx.drawImage(v, 0, 0, w, h); } catch (e) {}
    ctx.restore();

    const hand = this.hands && this.hands[0];
    if (hand && hand.keypoints && hand.keypoints.length >= 21) {
      const kp = hand.keypoints;
      const px = (p) => (1 - p.x / v.videoWidth) * w;
      const py = (p) => (p.y / v.videoHeight) * h;

      ctx.strokeStyle = 'rgba(160, 232, 230, 0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (const [a, b] of HAND_CONNECTIONS) {
        ctx.moveTo(px(kp[a]), py(kp[a]));
        ctx.lineTo(px(kp[b]), py(kp[b]));
      }
      ctx.stroke();

      ctx.fillStyle = 'rgba(255, 246, 228, 0.95)';
      for (const p of kp) {
        ctx.beginPath();
        ctx.arc(px(p), py(p), 2.1, 0, Math.PI * 2);
        ctx.fill();
      }

      const palmX = (px(kp[0]) + px(kp[9])) / 2;
      const palmY = (py(kp[0]) + py(kp[9])) / 2;
      ctx.strokeStyle = 'rgba(255, 246, 228, 0.95)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(palmX, palmY, Math.max(12, w * 0.06), 0, Math.PI * 2);
      ctx.stroke();
    }

    // live badge
    ctx.fillStyle = 'rgba(20,16,12,0.55)';
    ctx.fillRect(0, h - 18, w, 18);
    ctx.fillStyle = this.hands.length ? 'rgba(170,240,210,0.95)' : 'rgba(246,236,217,0.7)';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(this.hands.length ? '● 손 인식됨' : '○ 손을 보여 주세요', 6, h - 5);
  }
};

function dist2(a, b) {
  const dx = a.x - b.x, dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function classifyGesture(kp) {
  const wrist = kp[0];
  const fingers = [
    [5, 6, 8],   // index mcp, pip, tip
    [9, 10, 12], // middle
    [13, 14, 16],// ring
    [17, 18, 20] // pinky
  ];

  let extended = 0;
  for (const [mcp, pip, tip] of fingers) {
    const a = kp[mcp], b = kp[pip], c = kp[tip];
    const v1x = a.x - b.x, v1y = a.y - b.y;
    const v2x = c.x - b.x, v2y = c.y - b.y;
    const n1 = Math.hypot(v1x, v1y) || 1;
    const n2 = Math.hypot(v2x, v2y) || 1;
    const cos = (v1x * v2x + v1y * v2y) / (n1 * n2);
    const ratio = dist2(c, wrist) / (dist2(b, wrist) || 1);
    if (cos < -0.2 || ratio > 1.22) extended++;
  }

  if (extended >= 4) return 'paper';
  if (extended <= 1) return 'rock';
  if (extended === 2) return 'scissors';
  return 'none';
}
