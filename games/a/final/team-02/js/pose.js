import { clamp } from './utils.js';

const MP_VERSION = '0.10.14';
const VISION_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/vision_bundle.mjs`;
const WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/wasm`;
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task';

const LM = { NOSE: 0, L_SH: 11, R_SH: 12, L_HIP: 23, R_HIP: 24, L_KNEE: 25, R_KNEE: 26, L_ANK: 27, R_ANK: 28 };

// 민감도 / 머리 판정 임계값 — 현장에서 여기만 조절하면 된다.
export const POSE_CFG = {
  smoothTau: 0.06,      // 작을수록 반응이 빠름
  jumpRise: 0.18,       // 점프로 인정하는 상승량(몸통 길이 대비)
  kneeArm: 0.30,        // 무릎 굽힘을 점프로 인정하는 기준
  cooldown: 0.26,       // 연속 점프 최소 간격(초)
  headOutY: 0.025,      // 코가 이 높이보다 위로 나가면 '머리 이탈'
  headArmY: 0.12,       // 머리가 이 높이 아래로 돌아와야 다시 카운트
  headTagY: 0.05,       // HUD에 HEAD OUT 표시를 켜는 높이
  crouchArm: 0.18,      // 무릎 굽힘을 기록하기 시작하는 값
};

/**
 * 한 대의 웹캠으로 최대 2인의 포즈를 추적하고,
 * 널뛰기 동작(무릎 굽힘/점프)을 이벤트로 변환한다.
 *
 * 화면 기준 왼쪽 사람 = PLAYER 1 (왼쪽 날개)
 * 화면 기준 오른쪽 사람 = PLAYER 2 (오른쪽 날개)
 */
export class PoseTracker {
  constructor() {
    this.video = null;
    this.stream = null;
    this.landmarker = null;
    this.ready = false;
    this.running = false;
    this.error = null;

    this.players = [this.newPlayer(), this.newPlayer()];
    this.assigned = [null, null];
    this.events = [];
    this.claps = [];
    this.rawPoses = [];
    this.bothPresent = false;
    this.bothStable = 0;

    this.calibrating = false;
    this.calib = null;
    this.calibResolve = null;

    this.prevNow = 0;
    this.lastDetect = 0;
    this.frameCounter = 0;

    this.loop = this.loop.bind(this);
  }

  newPlayer() {
    return {
      present: false,
      lostTime: 0,
      lastX: 0.5,
      hipY: 0,
      hipYS: null,
      kneeS: null,
      torsoNow: 0.2,
      kneeNow: 170,
      rise: 0,
      crouch: 0,
      prevRise: 0,
      calib: null,
      air: false,
      airT: 0,
      lastJump: -9,
      crouchPeak: 0,
      crouchPeakAt: -9,
      wristGap: null,
      clapArmed: false,
      lastClap: -9,
      noseY: null,
      headOut: false,
      headArmed: false,
      lastHead: -9,
      headCount: 0,
    };
  }

  async init() {
    if (this.landmarker) return;
    const vision = await import(/* @vite-ignore */ VISION_URL);
    const fileset = await vision.FilesetResolver.forVisionTasks(WASM_URL);
    const opts = (delegate) => ({
      baseOptions: { modelAssetPath: MODEL_URL, delegate },
      runningMode: 'VIDEO',
      numPoses: 2,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.45,
      minTrackingConfidence: 0.45,
    });
    try {
      this.landmarker = await vision.PoseLandmarker.createFromOptions(fileset, opts('GPU'));
    } catch (e) {
      this.landmarker = await vision.PoseLandmarker.createFromOptions(fileset, opts('CPU'));
    }
    this.ready = true;
  }

  async startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('이 브라우저는 웹캠을 지원하지 않습니다. Chrome 또는 Edge를 사용해 주세요.');
    }
    if (this.video) return;

    this.stream = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 1280 },
        height: { ideal: 720 },
        facingMode: 'user',
      },
      audio: false,
    });

    const video = document.createElement('video');
    video.srcObject = this.stream;
    video.muted = true;
    video.playsInline = true;
    await video.play();

    if (!video.videoWidth) {
      await new Promise((resolve) => {
        const done = () => resolve();
        video.onloadedmetadata = done;
        setTimeout(done, 2000);
      });
    }

    this.video = video;
    this.running = true;
    this.lastDetect = 0;
    requestAnimationFrame(this.loop);
  }

  stop() {
    this.running = false;
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.video) {
      this.video.srcObject = null;
      this.video = null;
    }
    this.assigned = [null, null];
    this.events.length = 0;
    this.claps.length = 0;
    for (const p of this.players) {
      p.present = false;
      p.rise = 0;
      p.crouch = 0;
    }
    this.bothPresent = false;
    this.bothStable = 0;
  }

  async ensureCamera() {
    await this.init();
    await this.startCamera();
  }

  loop() {
    if (!this.running) return;
    const now = performance.now();
    if (this.video && this.video.readyState >= 2 && now - this.lastDetect > 32) {
      this.detect(now);
      this.lastDetect = now;
    }
    requestAnimationFrame(this.loop);
  }

  detect(nowMs) {
    let res;
    try {
      res = this.landmarker.detectForVideo(this.video, nowMs);
    } catch (e) {
      return;
    }

    const now = nowMs / 1000;
    const dt = clamp(now - (this.prevNow || now), 0.012, 0.15);
    this.prevNow = now;

    const list = [];
    for (const lm of res.landmarks || []) {
      const p = this.measure(lm);
      if (p) list.push(p);
    }
    list.sort((a, b) => a.x - b.x);

    this.assigned = [null, null];
    this.rawPoses = list;

    if (list.length >= 2) {
      this.assign(list[0], 0, now, dt);
      this.assign(list[1], 1, now, dt);
    } else if (list.length === 1) {
      const p = list[0];
      const d0 = Math.abs(p.x - this.players[0].lastX);
      const d1 = Math.abs(p.x - this.players[1].lastX);
      const i = d0 <= d1 ? 0 : 1;
      this.assign(p, i, now, dt);
      this.markLost(1 - i, dt);
    } else {
      this.markLost(0, dt);
      this.markLost(1, dt);
    }

    const both = this.players[0].present && this.players[1].present;
    this.bothPresent = both;
    this.bothStable = both ? this.bothStable + dt : 0;

    if (this.calibrating) this.tickCalibration(dt);
    this.frameCounter++;
  }

  measure(lm) {
    const vis = (i) => (lm[i] && typeof lm[i].visibility === 'number' ? lm[i].visibility : 1);
    const confidence = Math.min(vis(LM.L_SH), vis(LM.R_SH), vis(LM.L_HIP), vis(LM.R_HIP));
    if (confidence < 0.35) return null;

    const hip = { x: (lm[LM.L_HIP].x + lm[LM.R_HIP].x) / 2, y: (lm[LM.L_HIP].y + lm[LM.R_HIP].y) / 2 };
    const sh = { x: (lm[LM.L_SH].x + lm[LM.R_SH].x) / 2, y: (lm[LM.L_SH].y + lm[LM.R_SH].y) / 2 };

    const torso = Math.abs(hip.y - sh.y);
    if (torso < 0.03) return null; // 너무 멀거나 상체가 가려짐
    if (hip.y > 0.995 || hip.y < 0.005) return null; // 화면 밖

    const aspect = this.video && this.video.videoHeight ? this.video.videoWidth / this.video.videoHeight : 16 / 9;

    const angle = (a, b, c) => {
      const abx = (a.x - b.x) * aspect;
      const aby = a.y - b.y;
      const cbx = (c.x - b.x) * aspect;
      const cby = c.y - b.y;
      const dot = abx * cbx + aby * cby;
      const m = Math.hypot(abx, aby) * Math.hypot(cbx, cby) || 1;
      return (Math.acos(clamp(dot / m, -1, 1)) * 180) / Math.PI;
    };

    const kneeL = angle(lm[LM.L_HIP], lm[LM.L_KNEE], lm[LM.L_ANK]);
    const kneeR = angle(lm[LM.R_HIP], lm[LM.R_KNEE], lm[LM.R_ANK]);
    const knee = (kneeL + kneeR) / 2;

    // 박수 감지용: 양손목 사이 거리 / 어깨너비
    let wristGap = null;
    if (vis(15) > 0.35 && vis(16) > 0.35) {
      const swx = (lm[LM.L_SH].x - lm[LM.R_SH].x) * aspect;
      const swy = lm[LM.L_SH].y - lm[LM.R_SH].y;
      const sw = Math.max(0.05, Math.hypot(swx, swy));
      const wx = (lm[15].x - lm[16].x) * aspect;
      const wy = lm[15].y - lm[16].y;
      wristGap = Math.hypot(wx, wy) / sw;
    }

    // 거울 모드 기준 화면 x
    const x = 1 - hip.x;

    const nose = lm[LM.NOSE];
    const noseY = nose && typeof nose.y === 'number' ? nose.y : null;

    return { lm, x, hipY: hip.y, shY: sh.y, torso, knee, wristGap, noseY };
  }

  assign(p, i, now, dt) {
    const pl = this.players[i];
    pl.present = true;
    pl.lostTime = 0;
    pl.lastX = p.x;
    this.assigned[i] = p.lm;

    pl.hipY = p.hipY;
    pl.torsoNow = p.torso;
    pl.kneeNow = p.knee;

    if (pl.hipYS == null) {
      pl.hipYS = p.hipY;
      pl.kneeS = p.knee;
    }
    const a = 1 - Math.exp(-dt / POSE_CFG.smoothTau);
    pl.hipYS += (p.hipY - pl.hipYS) * a;
    pl.kneeS += (p.knee - pl.kneeS) * a;

    // 박수 감지: 손을 벌렸다가 빠르게 모으면 1회
    if (p.wristGap != null) {
      if (!pl.clapArmed && p.wristGap > 0.95) pl.clapArmed = true;
      if (pl.clapArmed && p.wristGap < 0.42 && now - pl.lastClap > 0.4) {
        pl.clapArmed = false;
        pl.lastClap = now;
        this.claps.push({ i, t: now });
      }
      pl.wristGap = p.wristGap;
    }

    if (this.calibrating) {
      this.calib.samples[i].push({ hipY: p.hipY, torso: p.torso, knee: p.knee });
      return;
    }

    if (!pl.calib) {
      pl.rise = 0;
      pl.crouch = 0;
      return;
    }

    const c = pl.calib;
    const rise = (c.hipY - pl.hipYS) / c.torsoN;
    const crouch = clamp((c.knee - pl.kneeS) / 60, -0.6, 1.8);
    const vel = (rise - pl.prevRise) / Math.max(dt, 0.008);

    pl.rise = clamp(rise, -1.5, 2);
    pl.crouch = crouch;

    // 머리가 화면 위로 완전히 나가는 순간 = 확실한 점프
    pl.noseY = p.noseY;
    pl.headOut = p.noseY != null && p.noseY < POSE_CFG.headTagY;
    if (p.noseY != null) {
      if (!pl.headArmed && p.noseY > POSE_CFG.headArmY) pl.headArmed = true;
      if (pl.headArmed && p.noseY < POSE_CFG.headOutY && now - pl.lastHead > 0.5) {
        pl.headArmed = false;
        pl.lastHead = now;
        this.onHeadOut(i, now);
      }
    }

    // 아주 느린 기준선 보정 (플레이어가 살짝 이동하는 경우)
    if (!pl.air && Math.abs(rise) < 0.1 && Math.abs(vel) < 1.5) {
      c.hipY += (pl.hipYS - c.hipY) * (1 - Math.exp(-dt / 5));
    }

    if (pl.air) {
      if (rise < 0.12) {
        pl.airT += dt;
        if (pl.airT > 0.1) {
          pl.air = false;
          pl.airT = 0;
        }
      } else {
        pl.airT = 0;
      }
    }

    const canJump = !pl.air && now - pl.lastJump > POSE_CFG.cooldown;

    if (canJump) {
      if (rise > POSE_CFG.jumpRise && vel > -0.6) {
        // 실제 점프 감지 (민감도 상향)
        this.emitJump(i, clamp(0.5 + rise * 0.8, 0.5, 1.2), now);
      } else if (crouch > POSE_CFG.crouchArm) {
        // 깊은 무릎 굽힘 기록
        if (crouch > pl.crouchPeak) {
          pl.crouchPeak = crouch;
          pl.crouchPeakAt = now;
        }
      }

      // 점프 없이 무릎만 굽혔다 펴는 동작도 날갯짓으로 인정
      if (
        !pl.air &&
        pl.crouchPeak > POSE_CFG.kneeArm &&
        now - pl.crouchPeakAt < 0.55 &&
        crouch < 0.22 &&
        vel > 0.15
      ) {
        this.emitJump(i, 0.72, now);
      }
    }

    if (pl.crouchPeak > 0 && now - pl.crouchPeakAt > 0.8) pl.crouchPeak = 0;
    pl.prevRise = rise;
  }

  emitJump(i, amplitude, now) {
    const pl = this.players[i];
    pl.lastJump = now;
    pl.air = true;
    pl.airT = 0;
    pl.crouchPeak = 0;
    this.events.push({ i, amplitude, t: now });
  }

  // 머리가 화면 위로 나갔을 때: 점프가 이미 감지됐다면 보너스만, 아니면 점프 1회로 인정
  onHeadOut(i, now) {
    const pl = this.players[i];
    const recent = now - pl.lastJump < 0.9;
    pl.headCount = (pl.headCount || 0) + 1;
    if (recent) {
      this.events.push({ i, amplitude: 0, head: true, bonusOnly: true, t: now });
    } else {
      pl.lastJump = now;
      pl.air = true;
      pl.airT = 0;
      pl.crouchPeak = 0;
      this.events.push({ i, amplitude: 1.2, head: true, t: now });
    }
  }

  markLost(i, dt) {
    const pl = this.players[i];
    pl.lostTime += dt;
    if (pl.lostTime > 0.2) {
      pl.present = false;
      pl.rise = 0;
      pl.crouch = 0;
      pl.air = false;
      pl.headOut = false;
      this.assigned[i] = null;
    }
  }

  /* ---------------- calibration ---------------- */

  calibrate(need = 3) {
    this.events.length = 0;
    this.claps.length = 0;
    for (const p of this.players) {
      p.calib = null;
      p.rise = 0;
      p.crouch = 0;
      p.air = false;
      p.airT = 0;
      p.prevRise = 0;
      p.crouchPeak = 0;
      p.hipYS = null;
      p.kneeS = null;
      p.lastJump = -9;
    }
    this.calibrating = true;
    this.calib = {
      need,
      elapsed: 0,
      remaining: need,
      samples: [[], []],
      frames: 0,
      good: 0,
    };
    return new Promise((resolve) => {
      this.calibResolve = resolve;
    });
  }

  tickCalibration(dt) {
    const c = this.calib;
    if (!c) return;
    c.frames++;
    const both = this.players[0].present && this.players[1].present;
    if (both) {
      c.elapsed += dt;
      c.good++;
    } else {
      c.elapsed = Math.max(0, c.elapsed - dt * 0.5);
    }
    c.remaining = Math.max(0, c.need - c.elapsed);
    if (c.elapsed >= c.need) this.finishCalibration();
  }

  finishCalibration() {
    const c = this.calib;
    const enough =
      c &&
      c.frames > 0 &&
      c.good / c.frames > 0.5 &&
      c.samples[0].length > 18 &&
      c.samples[1].length > 18;

    if (!enough) {
      this.calibrating = false;
      this.calib = null;
      const resolve = this.calibResolve;
      this.calibResolve = null;
      if (resolve) {
        resolve({
          ok: false,
          reason: '두 플레이어가 3초 동안 계속 화면에 보여야 합니다. 다시 시도해 주세요.',
        });
      }
      return;
    }

    const avg = (arr) => ({
      hipY: arr.reduce((s, p) => s + p.hipY, 0) / arr.length,
      torso: arr.reduce((s, p) => s + p.torso, 0) / arr.length,
      knee: arr.reduce((s, p) => s + p.knee, 0) / arr.length,
    });

    for (const i of [0, 1]) {
      const pl = this.players[i];
      const a = avg(c.samples[i]);
      pl.calib = { hipY: a.hipY, torsoN: Math.max(0.05, a.torso), knee: a.knee };
      pl.hipYS = a.hipY;
      pl.kneeS = a.knee;
      pl.rise = 0;
      pl.crouch = 0;
      pl.prevRise = 0;
      pl.air = false;
      pl.lastJump = -9;
    }

    this.calibrating = false;
    this.calib = null;
    const resolve = this.calibResolve;
    this.calibResolve = null;
    if (resolve) resolve({ ok: true });
  }

  cancelCalibration() {
    if (!this.calibrating) return;
    this.calibrating = false;
    this.calib = null;
    const resolve = this.calibResolve;
    this.calibResolve = null;
    if (resolve) resolve({ ok: false, reason: 'cancelled' });
  }

  consumeClaps() {
    return this.claps.splice(0, this.claps.length);
  }

  /* ---------------- runtime ---------------- */

  hasBoth() {
    return this.players[0].present && this.players[1].present;
  }

  sample(dt) {
    const events = this.events.splice(0, this.events.length);
    const both = this.players[0].present && this.players[1].present;
    return {
      players: this.players.map((p) => ({
        present: p.present,
        rise: this.calibrating ? 0 : p.rise,
        crouch: p.crouch,
        headOut: !this.calibrating && !!p.headOut,
      })),
      events,
      bothPresent: both,
    };
  }
}
