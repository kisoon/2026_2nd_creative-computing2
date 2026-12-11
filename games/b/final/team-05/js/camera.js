// ml5.js handPose + 프레임 차분(움직임)을 함께 쓰는 탈출 입력.
// 손 인식이 흔들려도 "크게 움직이기"만으로 게이지가 차도록 해서 인식 실패를 보완한다.
// 카메라 자체를 못 쓰면 키보드 연타 폴백을 쓴다.

// async로 로드되는 ml5를 잠시 기다린다(오프라인이면 빠르게 포기).
function waitForMl5(timeoutMs) {
  return new Promise(function (resolve) {
    const t0 = performance.now();
    (function check() {
      if (typeof ml5 !== 'undefined' && ml5 && typeof ml5.handPose === 'function') {
        return resolve(true);
      }
      if (performance.now() - t0 > timeoutMs) return resolve(false);
      setTimeout(check, 120);
    })();
  });
}

const Camera = {
  video: null,
  model: null,
  status: 'off', // off | loading | ready | error
  errorMsg: '',
  hands: [],
  dims: { w: 480, h: 360 },
  lastSeen: 0,
  badge: null,
  fill: null,
  panel: null,

  // 손 추적 상태
  lastPalm: null,
  handTravel: 0, // 손이 움직인 총 거리(정규화)
  clasp: 0,      // 두 손을 모으거나 높이 든 시간

  // 프레임 차분(움직임) 상태
  motionCanvas: null,
  motionCtx: null,
  prevLuma: null,
  motionT: 0,
  motionLevel: 0,
  motionAcc: 0,

  init() {
    this.video = document.getElementById('cam');
    this.badge = document.getElementById('camStatus');
    this.fill = document.getElementById('camFill');
    this.panel = document.getElementById('camPanel');

    this.motionCanvas = document.createElement('canvas');
    this.motionCanvas.width = 80;
    this.motionCanvas.height = 60;
    this.motionCtx = this.motionCanvas.getContext('2d', { willReadFrequently: true });

    this.refreshBadge();
  },

  async start() {
    if (this.status === 'loading' || this.status === 'ready') return;
    this.status = 'loading';
    this.errorMsg = '';
    this.refreshBadge();

    // 재시도 시 이전 스트림 정리
    if (this.video && this.video.srcObject) {
      try {
        this.video.srcObject.getTracks().forEach((t) => t.stop());
      } catch (e) { /* ignore */ }
      this.video.srcObject = null;
    }

    try {
      if (!(await waitForMl5(6000))) {
        throw new Error('ml5를 불러오지 못했습니다 (네트워크 확인)');
      }

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('이 주소에서는 카메라를 쓸 수 없습니다. localhost로 열어주세요');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 480, height: 360, facingMode: 'user' },
        audio: false
      });
      this.video.srcObject = stream;
      await this.video.play();
      this.dims.w = this.video.videoWidth || 480;
      this.dims.h = this.video.videoHeight || 360;

      if (typeof ml5.handPose !== 'function') {
        throw new Error('이 ml5 버전에는 handPose가 없습니다');
      }

      await this.loadModel();

      if (!this.model || typeof this.model.detectStart !== 'function') {
        throw new Error('handPose 모델을 초기화하지 못했습니다');
      }

      this.model.detectStart(this.video, (r) => this.onResults(r));
      this.status = 'ready';
      this.refreshBadge();
    } catch (e) {
      this.status = 'error';
      this.errorMsg = (e && e.message) ? e.message : String(e);
      this.refreshBadge();
    }
  },

  // ml5 버전에 따라 반환값이 다르다.
  //  - 1.0~1.4: 모델 객체 반환(+ ready Promise / 콜백)
  //  - 1.5+:    모델로 resolve 되는 Promise 반환
  loadModel() {
    return new Promise((resolve, reject) => {
      let settled = false;

      const check = () => {
        if (settled) return;
        if (this.model && typeof this.model.detectStart === 'function') {
          settled = true;
          resolve();
        }
      };
      const done = () => { check(); };
      const fail = (e) => {
        if (settled) return;
        settled = true;
        reject(e instanceof Error ? e : new Error(String(e)));
      };

      let result;
      try {
        result = ml5.handPose({ maxHands: 2, flipped: true }, done);
      } catch (e) {
        return fail(e);
      }

      if (result && typeof result.then === 'function') {
        result.then((m) => {
          if (m) this.model = m;
          done();
        }).catch(fail);
      } else if (result) {
        this.model = result;
        if (result.ready && typeof result.ready.then === 'function') {
          result.ready.then(done).catch(fail);
        }
      }

      setTimeout(() => {
        if (settled) return;
        if (this.model && typeof this.model.detectStart === 'function') return check();
        fail(new Error('모델 로딩 시간 초과 (네트워크 확인)'));
      }, 25000);
    });
  },

  // 손바닥 중심(손목 + 손가락 뿌리)만 사용해 손가락 흔들림에 덜 민감하게 만든다.
  palmOf(result) {
    const kps = result.keypoints || [];
    if (!kps.length) return null;

    const named = {};
    for (const k of kps) if (k.name) named[k.name] = k;

    const keys = ['wrist', 'index_finger_mcp', 'middle_finger_mcp', 'ring_finger_mcp', 'pinky_finger_mcp'];
    let sx = 0, sy = 0, n = 0;
    for (const key of keys) {
      const k = named[key];
      if (k && typeof k.x === 'number') { sx += k.x; sy += k.y; n++; }
    }
    if (!n) {
      for (const k of kps) {
        if (typeof k.x === 'number' && typeof k.y === 'number') { sx += k.x; sy += k.y; n++; }
      }
    }
    if (!n) return null;
    return { x: (sx / n) / this.dims.w, y: (sy / n) / this.dims.h };
  },

  onResults(results) {
    this.hands = (results || []).map((r) => this.palmOf(r)).filter(Boolean);
    if (this.hands.length) this.lastSeen = performance.now();
  },

  // 손이 실제로 움직인 거리를 누적 (좌우든 위아래든 관계없이)
  trackHands(dt) {
    const h = this.hands[0];
    if (h) {
      if (this.lastPalm) {
        const dx = h.x - this.lastPalm.x;
        const dy = h.y - this.lastPalm.y;
        const d = Math.hypot(dx, dy);
        // 0.004는 떨림 무시, 0.35 이상은 손 인식 ID가 바뀐 것으로 보고 무시
        if (d > 0.004 && d < 0.35) {
          this.handTravel = Math.min(3, this.handTravel + d);
        }
      }
      this.lastPalm = h;
    } else if (performance.now() - this.lastSeen > 350) {
      this.lastPalm = null;
    }

    // 두 손을 모으거나, 두 손을 높이 들고 버티면 "비는" 동작으로 인정
    if (this.hands.length >= 2) {
      const a = this.hands[0];
      const b = this.hands[1];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const bothHigh = a.y < 0.45 && b.y < 0.45;
      if (dist < 0.30 || bothHigh) {
        this.clasp = Math.min(4, this.clasp + dt);
      } else {
        this.clasp = Math.max(0, this.clasp - dt * 0.8);
      }
    } else {
      this.clasp = Math.max(0, this.clasp - dt * 0.8);
    }
  },

  // 80x60으로 줄인 영상의 프레임 차이로 움직임량을 측정
  sampleMotion(dt) {
    this.motionT += dt;
    if (this.motionT < 0.09) return;
    this.motionT = 0;

    const v = this.video;
    if (!v || v.readyState < 2 || !this.motionCtx) return;

    const w = 80;
    const h = 60;
    try {
      this.motionCtx.drawImage(v, 0, 0, w, h);
      const data = this.motionCtx.getImageData(0, 0, w, h).data;
      const luma = new Uint8Array(w * h);
      for (let i = 0, j = 0; i < data.length; i += 4, j++) {
        luma[j] = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
      }

      if (this.prevLuma) {
        let changed = 0;
        for (let i = 0; i < luma.length; i++) {
          const d = luma[i] - this.prevLuma[i];
          if (d > 22 || d < -22) changed++;
        }
        const ratio = changed / luma.length;
        this.motionLevel = this.motionLevel * 0.5 + ratio * 0.5;
      }
      this.prevLuma = luma;
    } catch (e) { /* 영상 준비 전 등 */ }
  },

  update(dt) {
    if (this.status !== 'ready') return;

    this.trackHands(dt);
    this.sampleMotion(dt);

    if (this.motionLevel > CONFIG.MOTION_MIN) {
      this.motionAcc = Math.min(2, this.motionAcc + dt * CONFIG.MOTION_FILL);
    } else {
      this.motionAcc = Math.max(0, this.motionAcc - dt * 0.06);
    }
  },

  escapeProgress() {
    if (this.status !== 'ready') return 0;
    const byHand = Math.min(1, this.handTravel / CONFIG.HAND_TRAVEL);
    const byClasp = Math.min(1, this.clasp / CONFIG.CLASP_SEC);
    const byMotion = Math.min(1, this.motionAcc);
    return Math.max(byHand, byClasp, byMotion);
  },

  // 화면 표시용: 지금 얼마나 움직이고 있는지
  motionFeedback() {
    return Math.min(1, this.motionLevel / 0.12);
  },

  resetEscape() {
    this.lastPalm = null;
    this.handTravel = 0;
    this.clasp = 0;
    this.prevLuma = null;
    this.motionT = 0;
    this.motionLevel = 0;
    this.motionAcc = 0;
  },

  showPanel(show) {
    if (!this.panel) return;
    this.panel.classList.toggle('show', !!show && this.status === 'ready');
  },

  refreshBadge() {
    if (!this.badge) return;
    const map = {
      off: '꺼짐',
      loading: '불러오는 중…',
      ready: '준비됨',
      error: '사용 불가'
    };
    this.badge.textContent = map[this.status] || this.status;
    this.badge.style.color = this.status === 'ready'
      ? '#7de2c3'
      : (this.status === 'error' ? '#ff8c9a' : '#9fb2d6');
  }
};
