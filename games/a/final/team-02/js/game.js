import { clamp, smooth } from './utils.js';

export const CFG = {
  ALT_MAX: 1000,      // 게임 내부 고도 단위
  DESIRE_ALT: 380,    // 욕망(태양) 구간 시작
  SAFE_ALT: 300,      // 안전 고도 — 이 아래로 내려오면 날개 손상 정지
  GRAVITY: 2.2,
  GLIDE_GRAVITY: 1.4,
  DIVE_GRAVITY: 26,
  ALT_TO_M: 4,        // 화면 표기용 미터 환산
  TIME_LIMIT: 60,     // 1분 안에 반드시 결과가 나온다
  COUNT_DIFF_DEATH: 20, // 두 선수의 움직임 횟수 차이가 이 값 이상이면 즉시 추락
};

const QUOTES = {
  DESIRE: {
    kicker: 'ENDING A — DESIRE',
    title: '욕망',
    quote: 'You reached higher. But did you succeed?',
    sub: '더 높이 닿았다. 그러나 그것이 성공이었을까.',
  },
  IMBALANCE: {
    kicker: 'ENDING B — IMBALANCE',
    title: '불균형',
    quote: 'You cannot fly alone.',
    sub: '혼자서는 날 수 없다.',
  },
  FREEDOM: {
    kicker: 'ENDING C — FREEDOM',
    title: '자유',
    quote: 'Sometimes, success means knowing when to stop.',
    sub: '때로는 멈출 줄 아는 것이 성공이다.',
  },
};

export { QUOTES };

export class Game {
  constructor() {
    this.reset();
  }

  reset() {
    this.time = 0;
    this.timeLeft = CFG.TIME_LIMIT;
    this.lastTimeMark = CFG.TIME_LIMIT;
    this.altitude = 0;
    this.maxAltitude = 0;
    this.score = 0;

    this.wings = [100, 100];
    this.balance = 0;        // -1 (왼쪽 날개 우세) ... +1 (오른쪽 날개 우세)
    this.sync = 1;           // 0..1 두 선수의 움직임 횟수 일치도
    this.activity = [0, 0];
    this.imbalanceTimer = 0; // (렌더러 호환용, 사용하지 않음)

    this.jumpCount = [0, 0];
    this.lastJump = [-9, -9];
    this.lastAnyJumpAt = -9;

    this.glideTimer = 0;
    this.glideNeed = 6;

    this.ending = null;
    this.endingTime = 0;
    this.summary = null;

    this.stage = 'FLIGHT';
    this.reachedDesire = false;
    this.milestone = 0;
    this.flash = null;
    this._flashCd = 0;
    this.hint = '';
    this.diving = false;
    this.quiet = 9;
    this.rate = 0;
    this.climbRate = 0;
    this.damageRate = 0;
    this.flap = [0, 0];
    this.stats = { jumps: 0 };
    this.events = [];        // 렌더러/오디오가 소비 (사운드 큐)
  }

  say(text, dur = 2.2) {
    if (this._flashCd > 0) return;
    this.flash = { text, until: this.time + dur };
    this._flashCd = Math.max(1.2, dur * 0.75);
  }

  countDiff() {
    return this.jumpCount[1] - this.jumpCount[0];
  }

  onJump(ev) {
    const i = ev.i === 1 ? 1 : 0;
    const amp = clamp(ev.amplitude || 0.8, 0.2, 1.4);
    const now = this.time;

    // 머리가 화면 위로 나갔지만 이미 점프로 집계된 경우 → 보너스만
    if (ev.bonusOnly) {
      this.flap[i] = 1;
      this.score += 80;
      this.altitude = Math.min(CFG.ALT_MAX, this.altitude + 2.4);
      this.say('HEAD OUT +80', 1.5);
      this.events.push({ type: 'head' });
      return;
    }

    // 두 사람이 함께 뛰고 있는가 (한 명만 뛰면 거의 상승하지 못한다)
    const bothActive = now - this.lastJump[0] < 1.6 && now - this.lastJump[1] < 1.6;

    const balanceFactor = 1 - 0.55 * Math.abs(this.balance);
    const base = 5.2 + 1.6 * this.sync;
    const lift = base * amp * balanceFactor * (bothActive ? 1 : 0.32);

    this.jumpCount[i]++;
    this.stats.jumps++;
    this.activity[i] += amp;
    this.flap[i] = 1;

    this.altitude = Math.min(CFG.ALT_MAX, this.altitude + lift);
    this.score += 4 + 5 * amp;

    // 머리가 화면 위로 나간 점프는 확실한 보너스
    if (ev.head) {
      this.score += 80;
      this.altitude = Math.min(CFG.ALT_MAX, this.altitude + 2.4);
      this.say('HEAD OUT +80', 1.5);
      this.events.push({ type: 'head' });
    }

    this.lastJump[i] = now;
    this.lastAnyJumpAt = now;
    this.quiet = 0;
    this.glideTimer = Math.max(0, this.glideTimer - 0.5);

    this.events.push({ type: 'flap', side: i, amp });
  }

  update(dt, input) {
    if (this.ending) {
      this.endingTime += dt;
      return;
    }

    const d = Math.min(dt, 0.05);
    this.time += d;
    this.timeLeft = Math.max(0, CFG.TIME_LIMIT - this.time);
    this._flashCd = Math.max(0, this._flashCd - d);

    const prevAlt = this.altitude;
    const prevTimeLeft = this.timeLeft + d;

    // 활동량 감쇠 (짧은 순간의 불균형 판정용)
    this.activity[0] *= Math.exp(-d * 1.7);
    this.activity[1] *= Math.exp(-d * 1.7);

    const events = (input.events || []).slice();
    for (const ev of events) this.onJump(ev);

    this.flap[0] = Math.max(0, this.flap[0] - d * 3.2);
    this.flap[1] = Math.max(0, this.flap[1] - d * 3.2);

    // ---- 균형: 두 선수의 '움직임 횟수'가 같아야 균형 ----
    const diff = this.countDiff();
    const eff = diff > 1 ? diff - 1 : diff < -1 ? diff + 1 : 0; // 1회 차이는 눈감아 준다
    const target = clamp(eff / 12, -1, 1);
    this.balance = smooth(this.balance, target, d, 0.45);
    this.sync = clamp(1 - Math.abs(diff) / CFG.COUNT_DIFF_DEATH, 0, 1);

    this.quiet = this.time - this.lastAnyJumpAt;

    // ---- 고도 물리 ----
    const p = input.players || [{ crouch: 0 }, { crouch: 0 }];
    const diving = p[0].crouch > 0.55 && p[1].crouch > 0.55;
    this.diving = diving;
    const balanced = Math.abs(this.balance) < 0.45;

    // 머리가 화면 위로 나가 있는 동안에도 점수가 오른다
    if (p[0].headOut) this.score += d * 18;
    if (p[1].headOut) this.score += d * 18;

    let g = CFG.GRAVITY;
    if (diving) g = CFG.DIVE_GRAVITY;
    else if (this.quiet > 0.9 && balanced) g = CFG.GLIDE_GRAVITY;

    this.altitude = clamp(this.altitude - g * d, 0, CFG.ALT_MAX);
    this.rate = (this.altitude - prevAlt) / Math.max(1e-4, d);
    this.climbRate = this.rate;

    // ---- 점수 (고도가 높을수록 빠르게) ----
    const f = this.altitude / CFG.ALT_MAX;
    this.score += d * (5 + 26 * f * f) * (0.65 + 0.35 * this.sync);

    // ---- 최고 고도 / 메시지 ----
    if (this.altitude > this.maxAltitude) {
      this.maxAltitude = this.altitude;
      const m = Math.floor(this.maxAltitude / 100);
      if (m > this.milestone) {
        this.milestone = m;
        if (m === 1) this.say('HIGHER', 2.4);
        else if (m === 3) this.say('KEEP GOING', 2.4);
        else if (m === 4) this.say('NEW RECORD', 2.2);
        else if (m % 3 === 0) this.say('YOU CAN DO BETTER', 2.2);
        else if (m % 2 === 0) this.say('NEW RECORD', 2.0);
      }
    }

    if (!this.reachedDesire && this.altitude >= CFG.DESIRE_ALT) {
      this.reachedDesire = true;
      this.say('YOU CAN DO BETTER', 3);
      this.events.push({ type: 'desire' });
    }
    this.stage = this.reachedDesire ? 'DESIRE' : 'FLIGHT';

    // 남은 시간 안내
    for (const mark of [30, 10, 5]) {
      if (prevTimeLeft > mark && this.timeLeft <= mark) {
        this.say(`${mark} SECONDS`, 1.8);
      }
    }

    // ---- 날개 내구도 (위험 고도에서만 감소) ----
    this.damageRate = 0;
    if (this.altitude > CFG.SAFE_ALT) {
      const ex = clamp(
        (this.altitude - CFG.SAFE_ALT) / (CFG.ALT_MAX - CFG.SAFE_ALT),
        0,
        1
      );
      const dmg = (0.7 + 3.2 * ex * ex) * d;
      const leanL = Math.max(0, -this.balance);
      const leanR = Math.max(0, this.balance);
      this.wings[0] -= dmg * (0.55 + 0.9 * leanL);
      this.wings[1] -= dmg * (0.55 + 0.9 * leanR);
      this.damageRate = 0.7 + 3.2 * ex * ex;
    }
    this.wings[0] = clamp(this.wings[0], 0, 100);
    this.wings[1] = clamp(this.wings[1], 0, 100);

    // ---- 자유 활공 ----
    const glideOk =
      this.altitude > 0 &&
      this.altitude <= CFG.SAFE_ALT &&
      this.maxAltitude > 220 &&
      Math.abs(this.balance) < 0.45 &&
      this.quiet > 1.1;
    if (glideOk) this.glideTimer += d;
    else this.glideTimer = Math.max(0, this.glideTimer - d * 2);

    // ---- 힌트 ----
    if (this.glideTimer > 0) {
      this.hint = `활공 안정화… ${Math.max(0, this.glideNeed - this.glideTimer).toFixed(1)} s`;
    } else if (this.stage === 'DESIRE') {
      this.hint =
        '태양이 가깝습니다 — 안전 고도로 내려오세요 · 둘 다 깊이 굽히면 급강하';
    } else if (this.sync < 0.6) {
      this.hint = '두 사람의 움직임 횟수가 벌어지고 있습니다 — 균형을 맞추세요';
    } else if (this.quiet > 2 && this.time > 8) {
      this.hint = '두 사람이 함께 뛰어야 상승합니다';
    } else {
      this.hint = '둘 다 함께 뛰세요 — 왼쪽과 오른쪽 횟수가 같아야 균형이 맞습니다';
    }

    // ---- 엔딩 판정 ----
    if (Math.min(this.wings[0], this.wings[1]) <= 0) return this.end('DESIRE');
    if (Math.abs(diff) >= CFG.COUNT_DIFF_DEATH) return this.end('IMBALANCE');
    if (this.glideTimer >= this.glideNeed) return this.end('FREEDOM');

    // ---- 3분 종료: 반드시 성공/실패 결과가 나온다 ----
    if (this.time >= CFG.TIME_LIMIT) return this.timeoutEnding();
  }

  timeoutEnding() {
    const diff = Math.abs(this.countDiff());
    const wings = Math.min(this.wings[0], this.wings[1]);
    if (wings < 35 || this.altitude > CFG.SAFE_ALT || this.maxAltitude < 200) {
      return this.end('DESIRE');
    }
    if (diff >= 8) return this.end('IMBALANCE');
    return this.end('FREEDOM');
  }

  end(kind) {
    this.ending = kind;
    this.endingTime = 0;
    this.summary = {
      kind,
      result: kind === 'FREEDOM' ? 'SUCCESS' : 'FAILURE',
      maxAltitude: this.maxAltitude,
      score: Math.round(this.score),
      time: this.time,
      timeLeft: this.timeLeft,
      sync: this.sync,
      diff: Math.abs(this.countDiff()),
      jumps: this.jumpCount.slice(),
      wings: this.wings.map((w) => Math.round(w)),
    };
    this.flash = null;
    this._flashCd = 0;
    this.hint = '';
    this.events.push({ type: kind === 'FREEDOM' ? 'freedom' : 'crash', kind });
  }
}

export const fmt = (n) => Math.round(n).toLocaleString('en-US');
export const fmtTime = (t) => {
  const s = Math.max(0, Math.floor(t));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
