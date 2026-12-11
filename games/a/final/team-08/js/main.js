/* App state, screen flow, shared workshop backdrop and UI. */

const GAME = {
  phase: 'title',       // title | tutorial | craft | paint | battle | result
  player: 1,
  tops: [null, null],
  cameraTried: false,
  tutorialTried: {}
};

let dustMotes = [];
let demoTop = null;

/* ---------------- p5 lifecycle ---------------- */
function setup() {
  createCanvas(windowWidth, windowHeight);
  frameRate(60);
  textFont('"Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif');
  initDust();
  demoTop = createTop();
  demoTop.pattern = 'wave';
  demoTop.color = '#a8452c';
  UI.init();
  UI.setPanels('title');
  UI.setDots(0);
  UI.setPhase('공방 문 앞');
  UI.setTimer(null, '–');
}

function draw() {
  const dt = Math.min(deltaTime / 1000, 0.04);
  const t = millis() / 1000;

  Hands.update(dt);

  if (GAME.phase === 'title' || GAME.phase === 'result' || GAME.phase === 'tutorial') {
    drawWorkshopBG(t);
    drawAmbientTop(t);
  } else if (Battle.active) {
    Battle.update(dt);
    Battle.draw(t);
  } else if (GAME.phase === 'craft' || GAME.phase === 'paint') {
    drawWorkshopBG(t);
    Craft.update(dt);
    Craft.draw(t);
  } else {
    drawWorkshopBG(t);
  }

  drawVignette();
  UI.tick(dt);

  if (GAME.phase === 'tutorial') {
    Hands.drawPreview(UI.el.tutorialCam);
  } else if (GAME.phase === 'craft' || GAME.phase === 'paint') {
    Hands.drawPreview(UI.el.camCanvas);
  }
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
}

/* ---------------- flow ---------------- */
function startGame() {
  if (GAME.phase !== 'title') return;
  Sound.init();
  Sound.resume();
  Sound.click();
  GAME.tops = [null, null];
  GAME.tutorialTried = {};
  GAME.phase = 'tutorial';
  UI.setPanels('tutorial');
  UI.setPhase('손 인식 연습');
  UI.setTimer(null, '튜토리얼');
  UI.setDots(0);
  UI.resetTutorial();
  setPrompt('');
  startCamera();
}

function startCraftingFromTutorial() {
  if (GAME.phase !== 'tutorial') return;
  Sound.click();
  GAME.phase = 'craft';
  startCraft(1);
}

function startCraft(p) {
  GAME.phase = 'craft';
  GAME.player = p;
  UI.setPanels('craft');
  UI.setPhase(p === 1 ? '1P · 팽이 깎기' : '2P · 팽이 깎기');
  UI.el.mainBtn.textContent = '팽이 완성하기';
  Craft.begin(p);
  syncToolUI();
  setPrompt(
    p === 1
      ? '주먹=망치, 가위=조각칼, 보=사포. 손모양을 바꾸고 표면 가까이에서 깎아 보세요.'
      : '2P 차례입니다. 손모양으로 도구를 바꿔 두 번째 팽이를 깎아 주세요.'
  );
  Sound.resume();
}

function finishCraft() {
  if (GAME.phase !== 'craft') return;
  GAME.tops[GAME.player - 1] = Craft.top;
  Craft.top.stats = topStats(Craft.top.profile);
  Craft.painting = true;
  Sound.click();
  startPaint(GAME.player);
}

function startPaint(p) {
  GAME.phase = 'paint';
  Craft.contact = null;
  UI.setPanels('paint');
  UI.setPhase(p + 'P · 색과 문양');
  syncPaintUI();
  setPrompt('');
}

function finishPaint() {
  if (GAME.phase !== 'paint') return;
  Sound.click();
  Craft.active = false;
  Craft.painting = false;
  if (GAME.player === 1) {
    startCraft(2);
  } else {
    startBattle();
  }
}

function startBattle() {
  GAME.phase = 'battle';
  UI.setPanels('battle');
  UI.setPhase('겨울 연못 · 대결');
  Battle.begin(GAME.tops[0], GAME.tops[1]);
  Hands.pause();
  setPrompt('WASD와 방향키로 팽이를 몰아 상대를 연못 밖으로 밀어내세요. 오래 도는 쪽이 이깁니다.');
}

function finishBattle(result) {
  GAME.phase = 'result';
  Battle.active = false;
  Hands.pause();
  Sound.stopSpin();
  UI.setPanels('result');
  UI.renderResult(result);
  UI.setPhase('대결 결과');
  UI.setDots(4);
  UI.setTimer(null, '끝');
  setPrompt('');
}

function restartGame() {
  // discard the current pair and start a fresh 1P top
  if (GAME.phase !== 'result') return;
  Sound.click();
  Sound.stopSpin();
  UI.hideResult();
  GAME.tops = [null, null];
  GAME.player = 1;
  Craft.active = false;
  Battle.active = false;
  startCraft(1);
  if (!GAME.cameraTried) startCamera();
}

function rematchBattle() {
  // keep both hand-made tops and run the pond battle again
  if (GAME.phase !== 'result') return;
  if (!GAME.tops[0] || !GAME.tops[1]) return;
  Sound.click();
  Sound.stopSpin();
  UI.hideResult();
  GAME.phase = 'battle';
  UI.setPanels('battle');
  UI.setPhase('겨울 연못 · 재대결');
  Battle.begin(GAME.tops[0], GAME.tops[1]);
  Hands.pause();
  setPrompt('같은 팽이로 다시 겨룹니다. WASD와 방향키로 상대를 밀어내세요.');
}

function startCamera() {
  if (GAME.cameraTried) return;
  GAME.cameraTried = true;
  UI.setCamStatus('카메라를 준비하고 있어요…');
  Hands.start().then(() => {
    if (Hands.ready) {
      UI.setCamStatus('손 인식 준비 완료 · 손을 보여 주세요');
      if (GAME.phase === 'craft') Hands.resume();
    } else {
      UI.setCamStatus(Hands.error || '카메라를 사용할 수 없습니다.');
    }
  });
}

function retryCamera() {
  if (Hands.loading) return;
  Sound.click();
  UI.setCamStatus('카메라를 다시 연결하는 중…');
  Hands.retry();
}

/* ---------------- shared backdrop ---------------- */
function initDust() {
  dustMotes = [];
  for (let i = 0; i < 26; i++) {
    dustMotes.push({
      x: Math.random() * width,
      y: Math.random() * height * 0.8,
      s: 1 + Math.random() * 2.2,
      ph: Math.random() * 6,
      v: 4 + Math.random() * 10
    });
  }
}

function drawWorkshopBG(t) {
  const ctx = drawingContext;

  const wall = ctx.createLinearGradient(0, 0, 0, height);
  wall.addColorStop(0, '#ecdcc0');
  wall.addColorStop(0.5, '#e0caa7');
  wall.addColorStop(0.76, '#cfb088');
  wall.addColorStop(1, '#a9855f');
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, width, height);

  // wall boards
  ctx.strokeStyle = 'rgba(116, 82, 50, 0.09)';
  ctx.lineWidth = 1;
  const step = Math.max(96, width / 13);
  for (let x = step; x < width; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height * 0.78);
    ctx.stroke();
  }
  // subtle horizontal beam
  ctx.strokeStyle = 'rgba(116, 82, 50, 0.12)';
  ctx.beginPath();
  ctx.moveTo(0, height * 0.2);
  ctx.lineTo(width, height * 0.2);
  ctx.stroke();

  // window with cold winter light
  const ww = Math.min(250, width * 0.2);
  const wx = width * 0.77;
  const wy = height * 0.11;
  const wh = ww * 1.02;

  const glow = ctx.createRadialGradient(wx + ww / 2, wy + wh / 2, 8, wx + ww / 2, wy + wh / 2, ww * 1.9);
  glow.addColorStop(0, 'rgba(196, 226, 234, 0.55)');
  glow.addColorStop(0.5, 'rgba(196, 226, 234, 0.18)');
  glow.addColorStop(1, 'rgba(196, 226, 234, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(wx - ww * 1.2, wy - wh, ww * 3.4, wh * 3);

  ctx.fillStyle = '#4f3a25';
  roundRectPath(ctx, wx - 8, wy - 8, ww + 16, wh + 16, 5);
  ctx.fill();

  const sky = ctx.createLinearGradient(0, wy, 0, wy + wh);
  sky.addColorStop(0, '#cfe4ea');
  sky.addColorStop(0.55, '#a9cbd5');
  sky.addColorStop(1, '#8fb4c0');
  ctx.fillStyle = sky;
  ctx.fillRect(wx, wy, ww, wh);

  // winter branches outside
  ctx.strokeStyle = 'rgba(64, 82, 78, 0.35)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(wx + ww * (0.08 + i * 0.3), wy + wh);
    ctx.quadraticCurveTo(wx + ww * (0.2 + i * 0.32), wy + wh * 0.6, wx + ww * (0.2 + i * 0.3), wy + wh * 0.22);
    ctx.stroke();
  }
  // window mullions
  ctx.strokeStyle = '#4f3a25';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(wx + ww / 2, wy);
  ctx.lineTo(wx + ww / 2, wy + wh);
  ctx.moveTo(wx, wy + wh / 2);
  ctx.lineTo(wx + ww, wy + wh / 2);
  ctx.stroke();
  // sill
  ctx.fillStyle = '#5e442c';
  ctx.fillRect(wx - 16, wy + wh + 6, ww + 32, 8);

  // light shaft
  const shaft = ctx.createLinearGradient(wx, wy + wh, wx - ww * 0.7, height * 0.8);
  shaft.addColorStop(0, 'rgba(220, 240, 244, 0.14)');
  shaft.addColorStop(1, 'rgba(220, 240, 244, 0)');
  ctx.fillStyle = shaft;
  ctx.beginPath();
  ctx.moveTo(wx, wy + wh);
  ctx.lineTo(wx + ww, wy + wh);
  ctx.lineTo(wx + ww * 0.45, height * 0.82);
  ctx.lineTo(wx - ww * 0.85, height * 0.82);
  ctx.closePath();
  ctx.fill();

  // hanging tools
  ctx.strokeStyle = 'rgba(76, 52, 32, 0.14)';
  ctx.fillStyle = 'rgba(76, 52, 32, 0.13)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(width * 0.06, height * 0.255);
  ctx.lineTo(width * 0.33, height * 0.255);
  ctx.stroke();
  drawHangingTool(width * 0.1, height * 0.255, 0.55, t);
  drawHangingTool(width * 0.19, height * 0.255, 0.8, t);
  drawHangingTool(width * 0.28, height * 0.255, 0.6, t);

  // workbench
  const benchY = height * 0.775;
  const bench = ctx.createLinearGradient(0, benchY, 0, height);
  bench.addColorStop(0, '#a87a4d');
  bench.addColorStop(0.18, '#95693f');
  bench.addColorStop(1, '#5e3f26');
  ctx.fillStyle = bench;
  ctx.fillRect(0, benchY, width, height - benchY);
  ctx.fillStyle = 'rgba(255, 229, 186, 0.34)';
  ctx.fillRect(0, benchY, width, 2);

  ctx.strokeStyle = 'rgba(58, 36, 18, 0.18)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 5; i++) {
    const y = benchY + 16 + i * Math.max(16, (height - benchY) / 6);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(width * 0.3, y - 3, width * 0.65, y + 3, width, y);
    ctx.stroke();
  }

  // dust motes
  noStroke();
  for (const d of dustMotes) {
    const yy = (d.y + t * d.v) % (height * 0.8);
    const xx = d.x + Math.sin(t * 0.6 + d.ph) * 14;
    fill(255, 246, 224, 58);
    circle(xx, yy, d.s);
  }
}

function drawHangingTool(x, y, s, t) {
  const ctx = drawingContext;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.sin(t * 0.8 + x) * 0.012);
  ctx.strokeStyle = 'rgba(76, 52, 32, 0.6)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 26 * s);
  ctx.stroke();
  ctx.fillStyle = 'rgba(76, 52, 32, 0.4)';
  ctx.fillRect(-4 * s, 26 * s, 8 * s, 60 * s);
  ctx.fillRect(-13 * s, 78 * s, 26 * s, 12 * s);
  ctx.restore();
}

function drawAmbientTop(t) {
  const H = Math.min(height * 0.5, 420);
  const maxR = H * 0.38;
  const cx = width > 1100 ? width * 0.83 : width * 0.5;
  const baseY = height * 0.86;
  demoTop.rotation = t * 2.4;
  drawTopShape(demoTop, cx, baseY, H, maxR, { alpha: 0.85, shadow: true });
}

function drawVignette() {
  const ctx = drawingContext;
  const g = ctx.createRadialGradient(
    width / 2, height * 0.44, Math.min(width, height) * 0.3,
    width / 2, height * 0.5, Math.max(width, height) * 0.76
  );
  g.addColorStop(0, 'rgba(30, 20, 12, 0)');
  g.addColorStop(1, 'rgba(30, 20, 12, 0.4)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height);
}

/* ---------------- UI ---------------- */
const UI = {
  el: {},

  init() {
    const id = (s) => document.getElementById(s);
    this.el = {
      phase: id('phaseLabel'),
      timer: id('timerLabel'),
      dots: id('dots'),
      left: id('leftPanel'),
      right: id('rightPanel'),
      cam: id('camPanel'),
      camCanvas: id('camCanvas'),
      camStatus: id('camStatus'),
      camRetry: id('camRetry'),
      gesture: id('gestureBadge'),
      prompt: id('prompt'),
      actions: id('actions'),
      mainBtn: id('mainBtn'),
      paint: id('paintPanel'),
      paintDone: id('paintDone'),
      start: id('startScreen'),
      startBtn: id('startBtn'),
      tutorial: id('tutorialScreen'),
      tutorialCam: id('tutorialCam'),
      tutorialStatus: id('tutorialStatus'),
      tutorialStartBtn: id('tutorialStartBtn'),
      tutorialSkipBtn: id('tutorialSkipBtn'),
      tutorialRetry: id('tutorialRetry'),
      result: id('resultScreen'),
      resultTitle: id('resultTitle'),
      resultReason: id('resultReason'),
      resultEyebrow: id('resultEyebrow'),
      compare: id('compareTable'),
      restartBtn: id('restartBtn'),
      rematchBtn: id('rematchBtn')
    };

    this.el.startBtn.addEventListener('click', startGame);
    this.el.tutorialStartBtn.addEventListener('click', startCraftingFromTutorial);
    this.el.tutorialSkipBtn.addEventListener('click', startCraftingFromTutorial);
    this.el.tutorialRetry.addEventListener('click', retryCamera);
    this.el.mainBtn.addEventListener('click', () => {
      if (GAME.phase === 'craft') finishCraft();
    });
    this.el.paintDone.addEventListener('click', finishPaint);
    this.el.restartBtn.addEventListener('click', restartGame);
    if (this.el.rematchBtn) this.el.rematchBtn.addEventListener('click', rematchBattle);
    if (this.el.camRetry) this.el.camRetry.addEventListener('click', retryCamera);

    document.querySelectorAll('.swatch').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!Craft.top || GAME.phase !== 'paint') return;
        Craft.top.color = btn.dataset.color;
        Craft.top.stats = topStats(Craft.top.profile);
        Sound.click();
        syncPaintUI();
      });
    });

    document.querySelectorAll('.pattern').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!Craft.top || GAME.phase !== 'paint') return;
        Craft.top.pattern = btn.dataset.pattern;
        Sound.click();
        syncPaintUI();
      });
    });

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
        e.preventDefault();
      }
    });
  },

  setPanels(mode) {
    const on = (el, v) => el.classList.toggle('hidden', !v);
    on(this.el.left, mode === 'craft');
    on(this.el.right, mode === 'craft' || mode === 'paint');
    on(this.el.actions, mode === 'craft');
    on(this.el.paint, mode === 'paint');
    on(this.el.start, mode === 'title');
    on(this.el.tutorial, mode === 'tutorial');
    on(this.el.result, mode === 'result');
    if (this.el.prompt) {
      this.el.prompt.style.bottom =
        mode === 'paint' ? '182px' : mode === 'battle' ? '20px' : '';
    }
  },

  setPhase(text) {
    this.el.phase.textContent = text;
  },

  setTimer(seconds, label) {
    if (label !== undefined) {
      this.el.timer.textContent = label;
      this.el.timer.classList.toggle('ready', true);
      this.el.timer.classList.remove('low');
      return;
    }
    const s = Math.max(0, Math.ceil(seconds || 0));
    const m = Math.floor(s / 60);
    const ss = String(s % 60).padStart(2, '0');
    this.el.timer.textContent = `${m}:${ss}`;
    this.el.timer.classList.remove('ready');
    this.el.timer.classList.toggle('low', s <= 10);
  },

  setDots(n) {
    document.querySelectorAll('#dots span').forEach((s) => {
      const step = Number(s.dataset.step);
      s.classList.toggle('on', step === n);
      s.classList.toggle('done', step < n);
    });
  },

  setCamStatus(text) {
    this.el.camStatus.textContent = text;
  },

  updateStats(stats) {
    const set = (bar, val, v) => {
      const el = document.getElementById(bar);
      const em = document.getElementById(val);
      if (el) el.style.width = v + '%';
      if (em) em.textContent = v;
    };
    set('barMass', 'valMass', stats.mass);
    set('barSpin', 'valSpin', stats.spin);
    set('barPower', 'valPower', stats.power);
    set('barStab', 'valStab', stats.stability);
  },

  renderResult(result) {
    const winner = result.winner;
    const name = winner === 0 ? '1P' : winner === 1 ? '2P' : null;
    this.el.resultEyebrow.textContent = winner === null ? '대결 결과' : '승자';
    this.el.resultTitle.textContent = name ? `${name} 승리!` : '무승부';
    this.el.resultReason.textContent = result.reason;

    const labels = [
      ['mass', '무게'],
      ['spin', '회전력'],
      ['power', '충돌력'],
      ['stability', '안정성']
    ];
    const a = result.stats[0];
    const b = result.stats[1];
    let html = '';
    for (const [key, label] of labels) {
      const winA = a[key] > b[key];
      const winB = b[key] > a[key];
      html += `<div class="crow">
        <span class="v1 ${winA ? 'win' : ''}">${a[key]}</span>
        <span class="cname">${label}</span>
        <span class="v2 ${winB ? 'win' : ''}">${b[key]}</span>
      </div>`;
    }
    this.el.compare.innerHTML = html;
    this.el.compare.insertAdjacentHTML('afterbegin', '<div class="crow"><span class="v1">1P</span><span class="cname">팽이 성질</span><span class="v2">2P</span></div>');
  },

  gestureLabel() {
    if (Hands.status === 'error') return '오프라인';
    if (!Hands.ready) return '대기';
    if (!Hands.hands || !Hands.hands.length) return '손 없음';
    const map = {
      rock: '주먹 · 망치',
      scissors: '가위 · 조각칼',
      paper: '보 · 사포',
      none: '손모양?'
    };
    return map[Hands.gesture] || '손';
  },

  resetTutorial() {
    GAME.tutorialTried = {};
    document.querySelectorAll('.gestureCard').forEach((card) => {
      card.classList.remove('active', 'tried');
    });
    if (this.el.tutorialStatus) this.el.tutorialStatus.textContent = '카메라를 준비하고 있어요…';
    if (this.el.tutorialStartBtn) {
      this.el.tutorialStartBtn.disabled = true;
      this.el.tutorialStartBtn.textContent = '카메라 준비 중…';
    }
    if (this.el.tutorialRetry) this.el.tutorialRetry.classList.add('hidden');
  },

  tickTutorial() {
    if (!this.el.tutorialStartBtn) return;

    if (Hands.ready && Hands.gesture !== 'none') {
      GAME.tutorialTried[Hands.gesture] = true;
    }

    const triedAll = ['rock', 'scissors', 'paper'].every((g) => GAME.tutorialTried[g]);

    if (this.el.tutorialStatus) {
      if (Hands.status === 'error') {
        this.el.tutorialStatus.textContent = Hands.error;
      } else if (!Hands.ready) {
        this.el.tutorialStatus.textContent = Hands.statusText();
      } else if (!Hands.hands || !Hands.hands.length) {
        this.el.tutorialStatus.textContent = '카메라에 손바닥을 보여 주세요.';
      } else if (triedAll) {
        this.el.tutorialStatus.textContent = '좋아요! 세 가지 손모양을 모두 해 봤어요. 이제 팽이를 깎으러 가요.';
      } else {
        const map = { rock: '주먹 → 망치', scissors: '가위 → 조각칼', paper: '보 → 사포' };
        const label = map[Hands.gesture] || '손모양을 인식하는 중…';
        this.el.tutorialStatus.textContent = '손 인식됨 · ' + label;
      }
    }

    document.querySelectorAll('.gestureCard').forEach((card) => {
      const g = card.dataset.gesture;
      card.classList.toggle('active', Hands.ready && Hands.gesture === g);
      card.classList.toggle('tried', !!GAME.tutorialTried[g]);
    });

    if (this.el.tutorialRetry) {
      this.el.tutorialRetry.classList.toggle('hidden', Hands.status !== 'error');
    }

    const triedAny = ['rock', 'scissors', 'paper'].some((g) => GAME.tutorialTried[g]);
    this.el.tutorialStartBtn.disabled = !Hands.ready || !triedAny;
    this.el.tutorialStartBtn.textContent = !Hands.ready
      ? '카메라 준비 중…'
      : !triedAny
        ? '손모양을 한 번 해 보세요'
        : '공방 시작하기';
  },

  tick(dt) {
    if (GAME.phase === 'tutorial') {
      this.tickTutorial();
      return;
    }

    const inWorkshop = GAME.phase === 'craft' || GAME.phase === 'paint';

    // timer + progress dots
    if (GAME.phase === 'craft') {
      if (Hands.ready || Hands.error) this.setTimer(Craft.timeLeft);
      else this.setTimer(null, '준비');
      this.setDots(GAME.player);
    } else if (GAME.phase === 'paint') {
      this.setTimer(null, '색칠');
      this.setDots(GAME.player);
    } else if (Battle.active) {
      if (Battle.phase === 'battle') this.setTimer(Battle.timeLeft);
      else this.setTimer(null, '준비');
      this.setDots(3);
    }

    if (inWorkshop) {
      this.el.camStatus.textContent = Hands.statusText();
      this.el.gesture.textContent = this.gestureLabel();

      if (this.el.camRetry) {
        const showRetry = Hands.status === 'error';
        this.el.camRetry.classList.toggle('hidden', !showRetry);
        this.el.camRetry.disabled = Hands.loading;
      }

      if (GAME.phase === 'craft') {
        if (Hands.status === 'error') {
          setPrompt('카메라를 사용할 수 없습니다. 권한을 허용한 뒤 [카메라 다시 연결]을 눌러 주세요.');
        } else if (!Hands.ready) {
          setPrompt('손 인식 모델을 불러오는 중입니다. 잠시만 기다려 주세요.');
        } else if (!Hands.pos) {
          setPrompt('도구를 고른 뒤, 손을 카메라에 보여 주세요.');
        } else {
          setPrompt('주먹=망치, 가위=조각칼, 보=사포. 손모양을 바꾸고 표면 가까이에서 문질러 깎으세요.');
        }
      }
    }

    // live stats + tool highlight
    if (inWorkshop && Craft.top) {
      const st = topStats(Craft.top.profile);
      this.updateStats(st);

      document.querySelectorAll('.tool').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.tool === Craft.tool);
      });
    }
  },

  hideResult() {
    this.el.result.classList.add('hidden');
  }
};

function syncToolUI() {
  document.querySelectorAll('.tool').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tool === Craft.tool);
  });
}

function syncPaintUI() {
  if (!Craft.top) return;
  document.querySelectorAll('.swatch').forEach((b) => {
    b.classList.toggle('active', b.dataset.color.toLowerCase() === String(Craft.top.color).toLowerCase());
  });
  document.querySelectorAll('.pattern').forEach((b) => {
    b.classList.toggle('active', b.dataset.pattern === Craft.top.pattern);
  });
}

function setPrompt(text) {
  const el = UI.el.prompt;
  if (!el) return;
  if (text) {
    el.textContent = text;
    el.classList.add('on');
  } else {
    el.classList.remove('on');
  }
}

function keyPressed() {
  if (GAME.phase === 'tutorial' && keyCode === ENTER && Hands.ready) {
    startCraftingFromTutorial();
  }
  if (GAME.phase === 'craft') {
    if (keyCode === ENTER) finishCraft();
  }
  if (keyCode === LEFT_ARROW || keyCode === RIGHT_ARROW || keyCode === UP_ARROW || keyCode === DOWN_ARROW) {
    return false;
  }
}
