import { PoseTracker } from './pose.js';
import { KeyboardInput } from './keyboard.js';
import { Game, CFG, QUOTES, fmt, fmtTime } from './game.js';
import { Renderer } from './render.js';
import { AudioEngine } from './audio.js';
import { clamp } from './utils.js';

const $ = (id) => document.getElementById(id);

function setText(id, v) {
  const el = $(id);
  if (el && el.textContent !== String(v)) el.textContent = String(v);
}
function setScale(id, v) {
  const el = $(id);
  if (!el) return;
  const s = clamp(v, 0, 1).toFixed(3);
  if (el.dataset.s !== s) {
    el.dataset.s = s;
    el.style.transform = `scaleX(${s})`;
  }
}

class App {
  constructor() {
    this.renderer = new Renderer($('stage'), $('cam-mini'));
    this.game = new Game();
    this.audio = new AudioEngine();
    this.pose = new PoseTracker();
    this.keyboard = new KeyboardInput();

    this.mode = 'pose';
    this.input = null;
    this.screen = 'title';
    this.paused = false;
    this.manualPause = false;
    this.lostTimer = 0;
    this.endingShown = false;

    this.last = performance.now();
    this.flashText = '';
    this.readyShown = false;

    this.bind();
    window.addEventListener('resize', () => this.renderer.resize());

    requestAnimationFrame(this.tick);
  }

  bind() {
    $('btn-start').addEventListener('click', () => this.startFlow());
    $('btn-retry').addEventListener('click', () => this.startFlow());
    $('btn-cal').addEventListener('click', () => this.beginCalibration());
    $('btn-cal-cancel').addEventListener('click', () => {
      this.pose.cancelCalibration();
      this.showScreen('setup');
    });
    $('btn-flight').addEventListener('click', () => this.startFlight());
    $('btn-restart').addEventListener('click', () => this.restart());
    $('btn-mute').addEventListener('click', () => this.toggleMute());

    document.querySelectorAll('.btn-keyboard').forEach((b) => {
      b.addEventListener('click', () => this.startKeyboard());
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && (this.screen === 'play')) {
        this.manualPause = !this.manualPause;
      }
    });
  }

  /* ---------------- screens ---------------- */

  showScreen(name) {
    this.screen = name;
    const map = {
      title: 'screen-title',
      setup: 'screen-setup',
      calibrate: 'screen-cal',
      tutorial: 'screen-tutorial',
      ending: 'screen-ending',
    };
    for (const [key, id] of Object.entries(map)) {
      const el = $(id);
      if (el) el.classList.toggle('hidden', key !== name);
    }
    $('hud').classList.toggle('hidden', name !== 'play');
    if (name !== 'play') {
      $('pause').classList.add('hidden');
    }
  }

  async startFlow() {
    this.mode = 'pose';
    this.keyboard.disable();
    this.input = this.pose;
    this.manualPause = false;
    this.paused = false;
    this.readyShown = false;
    this.audio.start();
    $('cam-mode').textContent = 'POSE';
    $('keyboard-note').classList.add('hidden');
    $('clap-hint').classList.remove('hidden');
    $('setup-error').textContent = '';
    $('btn-cal').disabled = true;
    $('check-p1').classList.remove('ok');
    $('check-p2').classList.remove('ok');
    $('check-p1').querySelector('b').textContent = 'NOT DETECTED';
    $('check-p2').querySelector('b').textContent = 'NOT DETECTED';
    this.showScreen('setup');

    if (location.protocol === 'file:') {
      $('setup-status').textContent = '로컬 서버가 필요합니다.';
      $('setup-error').textContent =
        'file:// 로는 웹캠과 모듈을 사용할 수 없습니다. 터미널에서 "python3 -m http.server 8000" 을 실행한 뒤 http://localhost:8000 으로 접속해 주세요.';
      return;
    }

    if (!this.pose.ready) {
      $('setup-status').textContent = '포즈 인식 모델을 불러오는 중… (인터넷 연결 필요)';
    }
    try {
      await this.pose.ensureCamera();
      $('setup-status').textContent = '두 플레이어를 카메라 앞에 나란히 세워 주세요.';
      $('setup-error').textContent = '';
    } catch (err) {
      $('setup-status').textContent = '카메라를 시작하지 못했습니다.';
      $('setup-error').textContent = this.formatError(err);
    }
  }

  formatError(err) {
    const name = err && err.name;
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      return '카메라 권한이 거부되었습니다. 주소창의 카메라 아이콘에서 허용한 뒤 다시 시도해 주세요.';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return '웹캠을 찾을 수 없습니다. 카메라 연결을 확인해 주세요.';
    }
    if (name === 'NotReadableError') {
      return '카메라가 다른 프로그램에서 사용 중입니다. 해당 프로그램을 종료해 주세요.';
    }
    const msg = String((err && err.message) || err || '');
    if (/fetch|import|network|Failed|dynamically imported/i.test(msg)) {
      return '포즈 인식 모델을 불러오지 못했습니다. 인터넷 연결을 확인하거나 키보드 모드로 실행해 주세요.';
    }
    return '카메라를 시작할 수 없습니다. ' + msg;
  }

  startKeyboard() {
    this.mode = 'keyboard';
    this.pose.cancelCalibration();
    this.pose.stop();
    this.keyboard.enable();
    this.input = this.keyboard;
    this.manualPause = false;
    this.paused = false;
    this.game.reset();
    this.renderer.reset();
    this.showScreen('tutorial');
    $('keyboard-note').classList.remove('hidden');
    $('clap-hint').classList.add('hidden');
    $('cam-mode').textContent = 'KEY';
  }

  beginCalibration() {
    if (!this.pose.hasBoth()) return;
    this.showScreen('calibrate');
    this.aiClock = 0;
    this.pose.calibrate(3.0).then((res) => {
      if (this.screen !== 'calibrate') return;
      if (!res.ok) {
        this.showScreen('setup');
        $('setup-status').textContent = '캘리브레이션이 중단되었습니다.';
        $('setup-error').textContent = res.reason === 'cancelled' ? '' : res.reason;
        $('btn-cal').disabled = false;
        return;
      }
      this.game.reset();
      this.renderer.reset();
      this.pose.consumeClaps();
      $('setup-error').textContent = '';
      this.showScreen('tutorial');
    });
  }

  startFlight() {
    if (this.mode === 'pose' && !this.pose.hasBoth()) {
      $('setup-error').textContent = '';
      this.showScreen('setup');
      $('setup-status').textContent = '두 플레이어가 모두 보여야 시작할 수 있습니다.';
      return;
    }
    if (this.mode === 'keyboard') {
      this.keyboard.enable();
      this.input = this.keyboard;
    } else {
      this.input = this.pose;
    }
    this.game.reset();
    this.renderer.reset();
    this.lostTimer = 0;
    this.paused = false;
    this.manualPause = false;
    this.endingShown = false;
    this.showScreen('play');
    this.renderer.resizeMini();
    this.audio.start();
  }

  restart() {
    this.game.reset();
    this.renderer.reset();
    this.endingShown = false;
    this.lostTimer = 0;
    this.paused = false;
    this.manualPause = false;
    this.showScreen('play');
    this.renderer.resizeMini();
    if (this.input) this.input.sample(0);
  }

  toggleMute() {
    const m = !this.audio.muted;
    this.audio.setMuted(m);
    $('btn-mute').textContent = m ? 'SOUND OFF' : 'SOUND ON';
  }

  /* ---------------- loop ---------------- */

  tick = (now) => {
    const dt = clamp((now - this.last) / 1000, 0.001, 0.06);
    this.last = now;
    try {
      this.step(dt);
    } catch (err) {
      console.error(err);
    }
    requestAnimationFrame(this.tick);
  };

  step(dt) {
    const r = this.renderer;
    const g = this.game;

    if (this.screen === 'setup' || this.screen === 'calibrate') {
      this.updateSetupUI();

      if (this.screen === 'setup') {
        const claps = this.pose.consumeClaps();
        if (claps.length) {
          this.audio.clap();
          if (this.pose.players[0].present && this.pose.players[1].present && this.pose.bothStable > 0.7) {
            this.beginCalibration();
          }
        }
      } else {
        this.pose.consumeClaps();
      }

      r.update(dt, 0, 0);
      r.drawCamera(r.ctx, this.pose.video, this.pose, r.w, r.h, {
        dim: this.screen === 'setup' ? 0.52 : 0.6,
        labels: true,
        thick: true,
      });
      return;
    }

    let sample = {
      players: [
        { present: false, rise: 0, crouch: 0 },
        { present: false, rise: 0, crouch: 0 },
      ],
      events: [],
      bothPresent: false,
    };

    if (this.input && (this.screen === 'title' || this.screen === 'tutorial')) {
      this.input.sample(dt); // 이벤트 누적 방지
    }

    if (this.screen === 'tutorial' && this.mode === 'pose') {
      const claps = this.pose.consumeClaps();
      if (claps.length) {
        this.audio.clap();
        if (this.pose.hasBoth() && this.pose.bothStable > 0.4) this.startFlight();
      }
    }

    if (this.screen === 'play') {
      if (this.input) sample = this.input.sample(dt);
      if (this.mode === 'pose') this.pose.consumeClaps();

      if (this.mode === 'pose') {
        if (!sample.bothPresent) this.lostTimer += dt;
        else this.lostTimer = Math.max(0, this.lostTimer - dt * 3);
        this.paused = this.lostTimer > 0.6;
      } else {
        this.paused = false;
      }

      if (g.ending) {
        g.update(dt, sample);
      } else if (!this.paused && !this.manualPause) {
        g.update(dt, sample);
      }

      this.drainAudio();
      this.updateHud(sample);
      this.updatePauseUI();

      if (g.ending && !this.endingShown && g.endingTime > 1.6) this.showEnding();
    } else if (this.screen === 'ending') {
      if (this.input) sample = this.input.sample(dt);
      g.update(Math.min(dt, 0.05), sample);
      this.drainAudio();
    }

    r.update(dt, g.altitude, g.rate);
    r.draw(g, dt, this.screen === 'title' ? 'title' : 'play');

    if (this.screen === 'play') {
      r.resizeMini();
      if (this.mode === 'pose') {
        r.drawCamera(r.mctx, this.pose.video, this.pose, r.mw, r.mh, { labels: true });
      } else {
        r.drawKeyboardCam(r.mctx, r.mw, r.mh, this.keyboard.down);
      }
    }

    if (this.input && this.screen === 'play') {
      this.audio.update(g, dt);
    }
  }

  drainAudio() {
    const evs = this.game.events.splice(0, this.game.events.length);
    for (const ev of evs) {
      if (ev.type === 'flap') this.audio.handleEvent(ev);
      else if (ev.type === 'crash' || ev.type === 'freedom' || ev.type === 'desire') {
        this.audio.handleEvent(ev);
      }
    }
  }

  /* ---------------- UI ---------------- */

  updateSetupUI() {
    const t = this.pose;
    const p1 = t.players[0].present;
    const p2 = t.players[1].present;

    const c1 = $('check-p1');
    const c2 = $('check-p2');
    c1.classList.toggle('ok', p1);
    c2.classList.toggle('ok', p2);
    c1.querySelector('b').textContent = p1 ? 'DETECTED' : 'NOT DETECTED';
    c2.querySelector('b').textContent = p2 ? 'DETECTED' : 'NOT DETECTED';

    if (this.screen === 'setup') {
      const ready = p1 && p2 && t.bothStable > 0.7;
      $('btn-cal').disabled = !ready;
      if (ready && !this.readyShown) {
        this.readyShown = true;
        $('setup-status').textContent = '두 플레이어 인식 완료 — 박수 치거나 CALIBRATE를 누르세요.';
      } else if (!ready) {
        this.readyShown = false;
        if (t.ready) $('setup-status').textContent = '두 플레이어를 카메라 앞에 나란히 세워 주세요.';
      }
    }

    if (this.screen === 'calibrate' && t.calib) {
      setText('cal-count', Math.ceil(t.calib.remaining));
      setText(
        'cal-hint',
        t.hasBoth() ? '기준 자세 측정 중… 가만히 서 주세요' : '두 사람 모두 화면에 보여야 합니다'
      );
    }
  }

  updateHud(sample) {
    const g = this.game;

    setText('alt-val', fmt(g.altitude * CFG.ALT_TO_M));
    setText('alt-max', fmt(g.maxAltitude * CFG.ALT_TO_M));
    setText('score-val', fmt(g.score));
    setText('time-val', fmtTime(g.timeLeft));
    $('time-val').classList.toggle('urgent', g.timeLeft <= 30);
    setText('stage-label', g.stage);
    setText('sun-dist', fmt(Math.max(0, (CFG.ALT_MAX - g.altitude) * CFG.ALT_TO_M)));

    setScale('wing-l', g.wings[0] / 100);
    setScale('wing-r', g.wings[1] / 100);
    $('wing-l').classList.toggle('low', g.wings[0] < 30);
    $('wing-r').classList.toggle('low', g.wings[1] < 30);

    setScale('rhythm-bar', g.sync);
    const mark = $('balance-mark');
    const pos = 50 + g.balance * 47;
    mark.style.left = pos.toFixed(1) + '%';

    setScale('p1-bar', clamp(g.activity[0] / 1.2, 0, 1));
    setScale('p2-bar', clamp(g.activity[1] / 1.2, 0, 1));
    setText('p1-count', g.jumpCount[0]);
    setText('p2-count', g.jumpCount[1]);

    $('p1-panel').classList.toggle('lost', !sample.players[0].present);
    $('p2-panel').classList.toggle('lost', !sample.players[1].present);
    $('p1-panel').classList.toggle('head', !!sample.players[0].headOut);
    $('p2-panel').classList.toggle('head', !!sample.players[1].headOut);

    setText('hint', g.hint);

    const flash = $('flash');
    if (g.flash && g.flash.until > g.time) {
      if (this.flashText !== g.flash.text) {
        this.flashText = g.flash.text;
        flash.textContent = g.flash.text;
      }
      flash.classList.add('show');
    } else {
      flash.classList.remove('show');
    }
  }

  updatePauseUI() {
    const el = $('pause');
    const show = this.manualPause || this.paused;
    el.classList.toggle('hidden', !show);
    if (!show) return;
    if (this.manualPause) {
      setText('pause-title', 'PAUSED');
      setText('pause-sub', 'ESC 를 눌러 다시 시작');
    } else {
      setText('pause-title', 'PLAYER LOST');
      setText('pause-sub', '두 플레이어가 모두 카메라에 보여야 합니다');
    }
  }

  showEnding() {
    const s = this.game.summary;
    if (!s) return;
    const q = QUOTES[s.kind];

    $('end-kicker').textContent = q.kicker;
    $('end-title').textContent = q.title;
    $('end-quote').textContent = q.quote;
    $('end-sub').textContent = q.sub;

    const resultEl = $('end-result');
    resultEl.textContent = s.result === 'SUCCESS' ? 'SUCCESS' : 'FAILURE';
    resultEl.classList.toggle('success', s.result === 'SUCCESS');
    resultEl.classList.toggle('failure', s.result !== 'SUCCESS');

    $('end-stats').innerHTML = `
      <div><span>MAX ALTITUDE</span><b>${fmt(s.maxAltitude * CFG.ALT_TO_M)} m</b></div>
      <div><span>SCORE</span><b>${fmt(s.score)}</b></div>
      <div><span>FLIGHT TIME</span><b>${fmtTime(s.time)}</b></div>
      <div><span>COUNT SYNC</span><b>${Math.round(clamp(s.sync, 0, 1) * 100)}%</b></div>
      <div><span>MOVE DIFF</span><b>${s.diff}</b></div>
      <div><span>WING DURABILITY</span><b>${Math.round(s.wings[0])}% / ${Math.round(s.wings[1])}%</b></div>
    `;

    this.endingShown = true;
    this.manualPause = false;
    $('pause').classList.add('hidden');
    this.showScreen('ending');
  }
}

const app = new App();
window.ICARUS = app;
