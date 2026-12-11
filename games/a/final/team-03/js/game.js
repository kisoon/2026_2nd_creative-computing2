/* Competitive 2-player state machine, questions, pose challenge, results. */
(function () {
  const MG = window.MG;
  const $ = (id) => document.getElementById(id);

  const STORAGE_KEY = 'mg-settings-v1';
  const DEFAULTS = { sound: true, difficulty: 'normal', camera: false };
  const PLAYERS = ['a', 'b'];
  const LABEL = { a: '플레이어 A', b: '플레이어 B' };

  const DIFF = {
    easy: { away: [3.2, 4.8], look: [3.9, 4.6], warn: 0.85, loss: 10, regen: 7 },
    normal: { away: [2.4, 3.8], look: [4.0, 4.8], warn: 0.6, loss: 18, regen: 8 },
    hard: { away: [1.7, 2.7], look: [4.1, 5.1], warn: 0.45, loss: 28, regen: 6 },
  };

  const PRESSURE = [
    '"그렇게 하면 사람들이 널 이상하게 생각할 거야."',
    '"다들 하는 대로 따라가."',
    '"너답게 행동하면 손해 볼 수도 있어."',
    '"남들과 다르면 불편해질 수 있어."',
    '"네가 원하는 것보다 사람들이 원하는 게 중요해."',
    '"괜히 튀지 말고 평범하게 살아."',
  ];

  const A_KEYS = new Set(['arrowup', 'arrowdown', 'arrowleft', 'arrowright']);
  const B_KEYS = new Set(['ㅈ', 'ㅁ', 'ㄴ', 'ㅇ']);
  const POSE_TIME = 3.5;

  let settings = loadSettings();
  let state = 'INTRO';
  let freeze = false;
  let gauges = { a: 0, b: 0 };
  let fails = { a: 0, b: 0 };
  let finished = { a: false, b: false };
  let finishOrder = [];
  let finishTimes = { a: null, b: null };
  let raceStart = 0;

  let keys = new Set();
  const touch = { up: false, down: false, left: false, right: false };

  let lastTime = 0;
  let elapsed = 0;
  let raf = null;
  let pressureIndex = -1;
  let activeMemory = -1;
  let activePlayer = null;

  let pose = {
    active: false,
    kind: null,
    verified: false,
    failed: false,
    remaining: 0,
    keyA: false,
    keyB: false,
    cameraMode: false,
  };

  let countdownTimer = null;
  let caughtTimer = null;
  let raceEndTimer = null;
  const finishWarn = { a: 0, b: 0 };
  const lastDevice = { camera: '', pose: '' };
  let lastCameraDraw = 0;

  /* ---------------- settings ---------------- */

  function loadSettings() {
    const merged = Object.assign({}, DEFAULTS);
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        Object.keys(DEFAULTS).forEach((key) => {
          if (saved[key] != null) merged[key] = saved[key];
        });
      }
    } catch (e) { /* storage unavailable */ }
    if (!DIFF[merged.difficulty]) merged.difficulty = 'normal';
    merged.sound = !!merged.sound;
    merged.camera = !!merged.camera;
    return merged;
  }

  function saveSettings() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch (e) { /* storage unavailable */ }
  }

  function applySettings() {
    document.querySelectorAll('[data-setting]').forEach((group) => {
      const key = group.dataset.setting;
      group.querySelectorAll('button').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.value === settings[key]);
      });
    });
    MG.UI.setToggle('toggle-camera', settings.camera);
    MG.UI.setSoundUI(settings.sound);
    if (MG.Memory) MG.UI.renderMemories();
    refreshDeviceLabels();
  }

  function refreshDeviceLabels() {
    if (settings.camera) MG.UI.setCameraStatus('off', '웹캠 대기 중');
    else MG.UI.setCameraStatus('off', '웹캠 꺼짐');
  }

  function audioGesture() {
    MG.Audio.init();
    MG.Audio.setEnabled(settings.sound);
  }

  function toggleSound() {
    settings.sound = !settings.sound;
    saveSettings();
    audioGesture();
    MG.UI.setSoundUI(settings.sound);
    if (settings.sound) MG.Audio.play('tick');
  }

  /* ---------------- devices ---------------- */

  async function toggleCamera() {
    audioGesture();
    if (settings.camera) {
      MG.Camera.stop();
      settings.camera = false;
      MG.UI.setToggle('toggle-camera', false);
      MG.UI.setCameraStatus('off', '웹캠 꺼짐');
      MG.UI.toast('웹캠 포즈 인증을 껐습니다. F / J로 대체합니다.');
      saveSettings();
      return;
    }
    settings.camera = true;
    MG.UI.setToggle('toggle-camera', true);
    MG.UI.setCameraStatus('connecting');
    try {
      await MG.Camera.enable();
      MG.UI.setCameraStatus('ready');
      MG.UI.toast('웹캠이 켜졌습니다. 두 사람의 손동작을 인식합니다.', 2800);
    } catch (err) {
      settings.camera = false;
      MG.UI.setToggle('toggle-camera', false, true);
      MG.UI.setCameraStatus('error');
      MG.UI.toast('웹캠을 사용할 수 없어 F / J 포즈로 진행합니다', 3200);
    }
    saveSettings();
  }

  async function syncDevices() {
    if (settings.camera && !MG.Camera.isEnabled()) {
      MG.UI.setToggle('toggle-camera', true);
      MG.UI.setCameraStatus('connecting');
      try {
        await MG.Camera.enable();
        MG.UI.setCameraStatus('ready');
      } catch (err) {
        settings.camera = false;
        MG.UI.setToggle('toggle-camera', false, true);
        MG.UI.setCameraStatus('error');
        MG.UI.toast('웹캠을 사용할 수 없어 F / J 포즈로 진행합니다', 3000);
        saveSettings();
      }
    } else if (!settings.camera) {
      MG.UI.setCameraStatus('off', '웹캠 꺼짐');
    }

  }

  /* ---------------- flow ---------------- */

  function clearAllTimers() {
    clearInterval(countdownTimer);
    countdownTimer = null;
    clearTimeout(caughtTimer);
    caughtTimer = null;
    clearTimeout(raceEndTimer);
    raceEndTimer = null;
  }

  function resetPose() {
    pose = {
      active: false,
      kind: null,
      verified: false,
      failed: false,
      remaining: 0,
      keyA: false,
      keyB: false,
      cameraMode: false,
    };
    MG.UI.hidePose();
    if (MG.Pose) MG.Pose.reset();
  }

  function resetRound() {
    clearAllTimers();
    MG.Watcher.stop();
    MG.Memory.reset();
    MG.Players.resetAll();
    gauges = { a: 0, b: 0 };
    fails = { a: 0, b: 0 };
    finished = { a: false, b: false };
    finishOrder = [];
    finishTimes = { a: null, b: null };
    raceStart = elapsed;
    finishWarn.a = 0;
    finishWarn.b = 0;
    keys.clear();
    resetTouch();
    freeze = false;
    pressureIndex = -1;
    activeMemory = -1;
    activePlayer = null;
    resetPose();
    MG.Effects.setLoss(0);
    MG.UI.hidePressure();
    MG.UI.hideCaught();
    MG.UI.hideMemoryModal();
    MG.UI.hideCountdown();
    $('pause-overlay').hidden = true;
    MG.UI.setFinishGate(false);
    MG.UI.setWatcher('away');
    MG.UI.resetGameUI();
    syncHud();
  }

  function goStory() {
    audioGesture();
    MG.Audio.play('tick');
    applySettings();
    state = 'STORY';
    MG.UI.show('story');
    if (settings.camera) syncDevices();
  }

  function goIntro() {
    state = 'INTRO';
    MG.UI.show('intro');
  }

  function startGame() {
    audioGesture();
    resetRound();
    state = 'READY';
    MG.UI.show('game');
    MG.UI.setWatcher('away');
    MG.Watcher.configure('auto', DIFF[settings.difficulty] || DIFF.normal);
    MG.Audio.setEnabled(settings.sound);
    MG.Audio.startAmbient();
    MG.Audio.play('start');
    MG.UI.toast('먼저 기억 3개를 모으고 출구에 도착하면 승리합니다', 3200);
    syncDevices();
    runCountdown();
  }

  function runCountdown() {
    let n = 3;
    MG.UI.showCountdown(n);
    MG.Audio.play('tick');
    clearInterval(countdownTimer);
    countdownTimer = setInterval(() => {
      n -= 1;
      if (n > 0) {
        MG.UI.showCountdown(n);
        MG.Audio.play('tick');
      } else {
        clearInterval(countdownTimer);
        countdownTimer = null;
        MG.UI.hideCountdown();
        beginRound();
      }
    }, 850);
  }

  function beginRound() {
    if (state === 'PAUSED' || state === 'ENDING') return;
    freeze = false;
    MG.Watcher.start();
  }

  function activePlayers() {
    return PLAYERS.filter((p) => !finished[p]);
  }

  function handlePhase(phase) {
    if (freeze) return;
    if (state === 'PAUSED' || state === 'ENDING' || state === 'STORY' || state === 'INTRO') return;

    if (phase === 'away') {
      state = 'PLAYER_TURN';
      MG.UI.setWatcher('away');
      MG.UI.hidePressure();
      MG.UI.hidePose();
      pose.active = false;
      MG.Audio.play('away');
      MG.Audio.speak('무궁화꽃이 피었습니다');
    } else if (phase === 'warning') {
      MG.UI.setWatcher('warning');
      MG.Audio.stopVoice();
      MG.Audio.play('warn');
      MG.UI.toast('시선이 돌아오려 한다…', 1000);
    } else if (phase === 'looking') {
      state = 'LOOKING';
      MG.UI.setWatcher('looking');
      MG.Audio.play('look');
      showPressure();
      startPoseChallenge();
    }
  }

  function showPressure() {
    let index = (Math.random() * PRESSURE.length) | 0;
    if (index === pressureIndex) index = (index + 1) % PRESSURE.length;
    pressureIndex = index;
    MG.UI.showPressure(PRESSURE[index]);
  }

  /* ---------------- pose challenge ---------------- */

  function poseCameraReady() {
    return settings.camera && MG.Camera.isEnabled() && MG.Pose && MG.Pose.isReady();
  }

  function startPoseChallenge() {
    if (activePlayers().length < 2) {
      resetPose();
      return;
    }
    if (MG.Pose) MG.Pose.reset();
    const cameraMode = poseCameraReady();
    const kind = MG.Pose.randomPose(pose.kind);
    pose = {
      active: true,
      kind: kind.id,
      verified: false,
      failed: false,
      remaining: POSE_TIME,
      keyA: false,
      keyB: false,
      cameraMode: cameraMode,
    };
    MG.UI.showPose(kind, cameraMode ? 'camera' : settings.camera ? 'loading' : 'keys');
    MG.UI.updatePose({
      remaining: POSE_TIME,
      verified: false,
      cameraMode: cameraMode,
      a: false,
      b: false,
    });
  }

  function completePose() {
    if (!pose.active || pose.verified || pose.failed) return;
    pose.verified = true;
    pose.keyA = true;
    pose.keyB = true;
    MG.UI.updatePose({ remaining: pose.remaining, verified: true, a: true, b: true });
    MG.UI.toast('포즈 확인 · 자리를 지킬 수 있습니다', 1800);
    MG.Audio.play('collect');
    MG.Effects.burst(window.innerWidth * 0.5, window.innerHeight * 0.5, '#f3c15b', 28, {
      speed: 150,
      gravity: 20,
    });
  }

  function updatePoseChallenge(dt) {
    if (!pose.active || pose.verified || pose.failed) return;
    pose.remaining -= dt;
    if (pose.remaining <= 0) {
      pose.remaining = 0;
      poseFail();
      return;
    }

    const cameraMode = poseCameraReady();
    pose.cameraMode = cameraMode;

    if (cameraMode) {
      const result = MG.Pose.update(pose.kind, performance.now());
      if (result.ok) {
        completePose();
        return;
      }
      MG.UI.updatePose({
        remaining: pose.remaining,
        verified: false,
        cameraMode: true,
        count: result.count,
        hands: result.hands,
        matched: result.matched,
        a: result.matched >= 1,
        b: result.matched >= 2,
      });
    } else {
      if (pose.keyA && pose.keyB) {
        completePose();
        return;
      }
      MG.UI.updatePose({
        remaining: pose.remaining,
        verified: false,
        cameraMode: false,
        a: pose.keyA,
        b: pose.keyB,
      });
    }
  }

  function pressPoseKey(player) {
    if (!pose.active || pose.verified || pose.failed) return;
    if (poseCameraReady()) {
      MG.UI.toast('카메라로 실제 손동작을 취해 주세요', 1200);
      return;
    }
    if (player === 'a') pose.keyA = true;
    else pose.keyB = true;
    if (pose.keyA && pose.keyB) completePose();
    else {
      MG.UI.updatePose({
        remaining: pose.remaining,
        verified: false,
        cameraMode: false,
        a: pose.keyA,
        b: pose.keyB,
      });
      MG.Audio.play('tick');
    }
  }

  function poseFail() {
    if (!pose.active || pose.failed) return;
    pose.failed = true;
    state = 'CAUGHT';
    freeze = true;
    keys.clear();
    resetTouch();
    MG.Watcher.pause();
    MG.Audio.stopVoice();
    MG.Audio.play('caught');
    MG.Effects.shake();
    MG.UI.updatePose({ remaining: 0, verified: false, failed: true, a: false, b: false });
    MG.UI.showCaught('pose', 'both');

    activePlayers().forEach((player) => {
      fails[player] += 1;
      gauges[player] = 0;
      MG.Players[player.toUpperCase()].reset();
      MG.Effects.burstAt(document.getElementById('player-' + player), '#d95366', 24);
    });
    MG.UI.glitchPlayers();
    syncHud();

    clearTimeout(caughtTimer);
    caughtTimer = setTimeout(() => {
      if (state === 'PAUSED' || state === 'ENDING') return;
      MG.UI.hideCaught();
      MG.UI.hidePose();
      freeze = false;
      MG.Watcher.start();
    }, 1700);
  }

  /* ---------------- axes / hud ---------------- */

  function axisA() {
    let x = 0;
    let y = 0;
    if (keys.has('arrowleft') || touch.left) x -= 1;
    if (keys.has('arrowright') || touch.right) x += 1;
    if (keys.has('arrowup') || touch.up) y -= 1;
    if (keys.has('arrowdown') || touch.down) y += 1;
    return { x: x, y: y };
  }

  function normalizeKey(event) {
    const code = event.code;
    if (code === 'KeyW') return 'ㅈ';
    if (code === 'KeyA') return 'ㅁ';
    if (code === 'KeyS') return 'ㄴ';
    if (code === 'KeyD') return 'ㅇ';
    if (code === 'KeyF') return 'f';
    if (code === 'KeyJ') return 'j';
    const map = { w: 'ㅈ', a: 'ㅁ', s: 'ㄴ', d: 'ㅇ', 'ㅈ': 'ㅈ', 'ㅁ': 'ㅁ', 'ㄴ': 'ㄴ', 'ㅇ': 'ㅇ' };
    const key = (event.key || '').toLowerCase();
    return map[key] || key;
  }

  function axisB() {
    let x = 0;
    let y = 0;
    if (keys.has('ㅁ')) x -= 1;
    if (keys.has('ㅇ')) x += 1;
    if (keys.has('ㅈ')) y -= 1;
    if (keys.has('ㄴ')) y += 1;
    return { x: x, y: y };
  }

  function resetTouch() {
    touch.up = false;
    touch.down = false;
    touch.left = false;
    touch.right = false;
  }

  function playerLoss(player) {
    return Math.min(1, (gauges[player] / 100) * 0.68 + MG.Memory.lostCount(player) * 0.17);
  }

  function computeLoss() {
    return Math.max(playerLoss('a'), playerLoss('b'));
  }

  function syncHud() {
    MG.UI.updateHud({
      gaugeA: gauges.a,
      gaugeB: gauges.b,
      fails: fails,
      progress: { a: MG.Players.A.progress(), b: MG.Players.B.progress() },
      finished: finished,
      loss: computeLoss(),
    });
  }

  /* ---------------- play ---------------- */

  function updatePlay(dt) {
    if (state === 'PLAYER_TURN') {
      const a = finished.a ? { x: 0, y: 0 } : axisA();
      const b = finished.b ? { x: 0, y: 0 } : axisB();
      MG.Players.A.update(dt, a.x, a.y);
      MG.Players.B.update(dt, b.x, b.y);

      const diff = DIFF[settings.difficulty] || DIFF.normal;
      activePlayers().forEach((player) => {
        gauges[player] = Math.max(0, gauges[player] - diff.regen * dt);
      });

      checkCollect('a');
      if (state !== 'PLAYER_TURN' || freeze) return;
      checkCollect('b');
      if (state !== 'PLAYER_TURN' || freeze) return;

      checkFinish('a');
      checkFinish('b');
      if (state !== 'PLAYER_TURN' || freeze) return;

      syncHud();
    } else if (state === 'LOOKING') {
      const a = finished.a ? { x: 0, y: 0 } : axisA();
      const b = finished.b ? { x: 0, y: 0 } : axisB();
      if (a.x || a.y) {
        caught('a');
        return;
      }
      if (b.x || b.y) {
        caught('b');
        return;
      }

      const diff = DIFF[settings.difficulty] || DIFF.normal;
      activePlayers().forEach((player) => {
        gauges[player] = Math.min(100, gauges[player] + diff.loss * dt);
        if (gauges[player] >= 100) {
          gauges[player] = 0;
          loseMemory(player);
        }
      });

      updatePoseChallenge(dt);
      if (state !== 'LOOKING' || freeze) return;
      syncHud();
    }
  }

  function checkCollect(player) {
    if (finished[player]) return;
    const actor = MG.Players[player.toUpperCase()];
    const pos = actor.pos();
    for (let i = 0; i < MG.Memory.data.length; i++) {
      if (!MG.Memory.canCollect(player, i)) continue;
      const memory = MG.Memory.data[i];
      const dist = Math.hypot(pos.x - memory.pos.x, (pos.y - memory.pos.y) * 0.75);
      if (dist < 0.06) {
        collectMemory(i, player);
        break;
      }
    }
  }

  function collectMemory(index, player) {
    if (state !== 'PLAYER_TURN' || freeze || finished[player]) return;
    if (!MG.Memory.canCollect(player, index)) return;
    if (!MG.Memory.collect(player, index)) return;

    const memory = MG.Memory.data[index];
    activeMemory = index;
    activePlayer = player;
    keys.clear();
    resetTouch();
    gauges[player] = Math.max(0, gauges[player] - 20);
    MG.UI.renderMemories();
    syncHud();
    MG.Audio.play('collect');

    const shard = document.querySelector('.shard[data-shard="' + index + '"]');
    if (shard) MG.Effects.burstAt(shard, '#f3c15b', 44);

    freeze = true;
    MG.Watcher.pause();
    MG.Audio.stopVoice();
    MG.UI.showMemoryQuestion(memory, MG.Memory.getAnswer(player, index), player);
  }

  function submitMemoryAnswer(event) {
    if (event) event.preventDefault();
    if (activeMemory < 0 || !activePlayer) return;
    const input = $('memory-answer');
    const text = input.value.trim();
    if (!text) {
      input.focus();
      MG.UI.toast('대답을 적어 주세요. 정답은 없습니다.', 2200);
      return;
    }
    const memory = MG.Memory.data[activeMemory];
    MG.Memory.setAnswer(activePlayer, activeMemory, text);
    MG.Audio.play('collect');
    MG.Effects.burst(window.innerWidth / 2, window.innerHeight * 0.45, '#f3c15b', 26, {
      speed: 150,
      gravity: 30,
    });
    MG.UI.showMemoryAnswer(memory, MG.Memory.getAnswer(activePlayer, activeMemory));
  }

  function continueAfterMemory() {
    if (activeMemory < 0) return;
    MG.UI.hideMemoryModal();
    activeMemory = -1;
    activePlayer = null;
    if (state === 'PAUSED' || state === 'ENDING') return;
    freeze = false;
    keys.clear();
    MG.Watcher.resume();
    const phase = MG.Watcher.getPhase();
    MG.UI.setWatcher(phase);
    if (phase === 'looking') {
      state = 'LOOKING';
      showPressure();
    } else {
      state = 'PLAYER_TURN';
      MG.UI.hidePressure();
    }
  }

  function loseMemory(player) {
    const lost = MG.Memory.loseOne(player);
    if (lost) {
      MG.UI.renderMemories();
      MG.UI.glitchPlayers(player);
      MG.Effects.burstAt(document.getElementById('player-' + player), '#d95366', 28);
      MG.UI.toast(LABEL[player] + '의 기억 「' + lost.title + '」이 흐려졌습니다', 2400);
    } else {
      MG.UI.toast(LABEL[player] + '에게 지킬 기억이 남아 있지 않습니다', 2000);
    }
    syncHud();
  }

  function caught(player) {
    if (state !== 'LOOKING' || freeze || finished[player]) return;
    state = 'CAUGHT';
    freeze = true;
    keys.clear();
    resetTouch();
    MG.Watcher.pause();
    MG.Audio.stopVoice();
    MG.Audio.play('caught');
    MG.Effects.shake();
    MG.Effects.flash('rgba(217, 83, 102, 0.24)', 620);
    MG.UI.showCaught('move', player);

    fails[player] += 1;
    loseMemory(player);
    gauges[player] = 0;
    MG.Players[player.toUpperCase()].reset();
    MG.UI.glitchPlayers(player);
    syncHud();

    clearTimeout(caughtTimer);
    caughtTimer = setTimeout(() => {
      if (state === 'PAUSED' || state === 'ENDING') return;
      MG.UI.hideCaught();
      MG.UI.hidePose();
      freeze = false;
      MG.Watcher.start();
    }, 1600);
  }

  function checkFinish(player) {
    if (finished[player]) return;
    const actor = MG.Players[player.toUpperCase()];
    if (actor.progress() < 1) return;
    if (!MG.Memory.allAnswered(player)) {
      if (elapsed - finishWarn[player] > 2.6) {
        finishWarn[player] = elapsed;
        MG.UI.toast(LABEL[player] + ': 기억 3개에 모두 답해야 출구가 열립니다', 2200);
      }
      return;
    }
    markFinished(player);
  }

  function markFinished(player) {
    if (finished[player]) return;
    finished[player] = true;
    finishTimes[player] = elapsed - raceStart;
    finishOrder.push(player);
    const el = document.getElementById('player-' + player);
    if (el) el.classList.add('finished');
    if (MG.Players[player.toUpperCase()].progress() >= 1) {
      MG.UI.setFinishGate(true);
    }
    MG.Audio.play('finish');
    MG.Effects.burstAt(el, '#f3c15b', 50);
    syncHud();

    state = 'FINISH';
    freeze = true;
    keys.clear();
    resetTouch();
    MG.Watcher.pause();
    MG.Audio.stopVoice();
    MG.UI.hidePose();
    MG.UI.hidePressure();
    MG.UI.toast(LABEL[player] + ' 승리! 경기가 종료됩니다', 2200);

    clearTimeout(raceEndTimer);
    raceEndTimer = setTimeout(endRace, 1400);
  }

  function endRace() {
    if (state === 'ENDING') return;
    state = 'ENDING';
    freeze = true;
    clearAllTimers();
    MG.Watcher.stop();
    MG.Camera.stop();
    MG.Audio.stopAmbient();
    MG.Audio.stopVoice();
    MG.UI.hidePressure();
    MG.UI.hideCaught();
    MG.UI.hideMemoryModal();
    MG.UI.hidePose();
    MG.UI.setCameraStatus('off', '웹캠 꺼짐');

    const order = finishOrder.slice();
    while (order.length < 2) {
      const missing = PLAYERS.find((p) => !order.includes(p));
      if (!missing) break;
      order.push(missing);
    }
    const winner = order[0] || 'a';
    MG.UI.renderResult({ winner: winner, order: order, times: finishTimes, fails: fails });
    MG.Audio.play('true');
  }

  /* ---------------- pause / reset ---------------- */

  function pauseGame() {
    if (freeze) return;
    if (state !== 'PLAYER_TURN' && state !== 'LOOKING') return;
    state = 'PAUSED';
    freeze = true;
    keys.clear();
    resetTouch();
    MG.Watcher.pause();
    MG.Audio.stopVoice();
    MG.Audio.play('pause');
    $('pause-overlay').hidden = false;
  }

  function resumeGame() {
    if (state !== 'PAUSED') return;
    $('pause-overlay').hidden = true;
    freeze = false;
    MG.Watcher.resume();
    const phase = MG.Watcher.getPhase();
    MG.UI.setWatcher(phase);
    if (phase === 'looking') {
      state = 'LOOKING';
      showPressure();
    } else {
      state = 'PLAYER_TURN';
    }
  }

  function handleEscape() {
    if (state === 'PAUSED') resumeGame();
    else if (state === 'PLAYER_TURN' || state === 'LOOKING') pauseGame();
  }

  function restartToIntro() {
    clearAllTimers();
    MG.Watcher.stop();
    MG.Camera.stop();
    MG.Audio.stopAmbient();
    MG.Audio.stopVoice();
    resetRound();
    settings = loadSettings();
    applySettings();
    MG.UI.setSoundUI(settings.sound);
    audioGesture();
    state = 'INTRO';
    MG.UI.show('intro');
  }

  /* ---------------- input ---------------- */

  function onKeyDown(event) {
    if (MG.UI.isMemoryModalOpen()) return;

    const key = normalizeKey(event);
    const target = event.target;
    const control =
      target && target.closest
        ? target.closest('button, [role="switch"], a, input, select, textarea')
        : null;
    const menuState = state === 'INTRO' || state === 'STORY' || state === 'ENDING' || state === 'PAUSED';
    if (control && menuState && (key === ' ' || key === 'enter')) return;
    if (key === ' ' || key === 'enter' || key.startsWith('arrow')) event.preventDefault();
    if (event.repeat && key === 'escape') return;
    if (typeof MG.Audio.init === 'function') MG.Audio.init();

    if (key === 'escape') {
      handleEscape();
      return;
    }
    if (state === 'INTRO') {
      if (key === ' ' || key === 'enter') goStory();
      return;
    }
    if (state === 'STORY') {
      if (key === ' ' || key === 'enter') startGame();
      return;
    }
    if (state === 'PAUSED') return;
    if (state === 'ENDING') {
      if (key === ' ' || key === 'enter') restartToIntro();
      return;
    }
    if (state === 'CAUGHT' || state === 'READY') return;

    if (state === 'LOOKING') {
      if (pose.active && !pose.verified && (key === 'f' || key === 'j')) {
        pressPoseKey(key === 'f' ? 'a' : 'b');
        return;
      }
      if (A_KEYS.has(key)) {
        if (!finished.a) caught('a');
        return;
      }
      if (B_KEYS.has(key)) {
        if (!finished.b) caught('b');
        return;
      }
    }
    if (A_KEYS.has(key) || B_KEYS.has(key)) {
      keys.add(key);
    }
  }

  function onKeyUp(event) {
    keys.delete(normalizeKey(event));
  }

  function bindUI() {
    $('btn-start').addEventListener('click', goStory);
    $('btn-sound-intro').addEventListener('click', toggleSound);
    $('btn-sound-game').addEventListener('click', toggleSound);
    $('toggle-sound-story').addEventListener('click', toggleSound);

    $('btn-begin').addEventListener('click', startGame);
    $('btn-back-intro').addEventListener('click', goIntro);

    $('toggle-camera').addEventListener('click', toggleCamera);

    $('btn-pause').addEventListener('click', pauseGame);
    $('btn-resume').addEventListener('click', resumeGame);
    $('btn-restart-pause').addEventListener('click', startGame);
    $('btn-menu-pause').addEventListener('click', restartToIntro);
    $('btn-restart').addEventListener('click', restartToIntro);

    $('memory-form').addEventListener('submit', submitMemoryAnswer);
    $('memory-continue').addEventListener('click', continueAfterMemory);

    document.querySelectorAll('[data-setting]').forEach((group) => {
      group.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', () => {
          const key = group.dataset.setting;
          settings[key] = btn.dataset.value;
          saveSettings();
          applySettings();
        });
      });
    });

    document.querySelectorAll('.shard').forEach((btn) => {
      btn.addEventListener('click', () => {
        const index = Number(btn.dataset.shard);
        if (state !== 'PLAYER_TURN' || freeze) {
          MG.UI.toast('지금은 기억을 떠올릴 수 없다');
          return;
        }
        const memory = MG.Memory.data[index];
        const candidates = PLAYERS.filter((p) => !finished[p] && MG.Memory.canCollect(p, index));
        let chosen = null;
        let best = Infinity;
        candidates.forEach((p) => {
          const actor = MG.Players[p.toUpperCase()];
          const dist = Math.hypot(
            actor.pos().x - memory.pos.x,
            (actor.pos().y - memory.pos.y) * 0.75
          );
          if (dist < best) {
            best = dist;
            chosen = p;
          }
        });
        if (chosen && best < 0.15) collectMemory(index, chosen);
        else MG.UI.toast('기억 조각에 더 가까이 가야 한다');
      });
    });

    document.querySelectorAll('.mobile-pad button').forEach((btn) => {
      const dir = btn.dataset.dir;
      const down = (event) => {
        event.preventDefault();
        touch[dir] = true;
        if (state === 'LOOKING' && !finished.a) caught('a');
      };
      const up = (event) => {
        event.preventDefault();
        touch[dir] = false;
      };
      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointerleave', up);
      btn.addEventListener('pointercancel', up);
    });

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', () => {
      keys.clear();
      resetTouch();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        keys.clear();
        resetTouch();
        if (state === 'PLAYER_TURN' || state === 'LOOKING') pauseGame();
      }
    });

    MG.Watcher.setHandler(handlePhase);
  }

  /* ---------------- loop / devices ---------------- */

  function updateDevices() {
    const camStatus = MG.Camera.getStatus();
    const poseStatus = MG.Pose.getStatus();
    if (lastDevice.camera !== camStatus || lastDevice.pose !== poseStatus) {
      lastDevice.camera = camStatus;
      lastDevice.pose = poseStatus;
      if (camStatus === 'ready') {
        if (poseStatus === 'ready') MG.UI.setCameraStatus('ready', '웹캠 · 손 인식');
        else if (poseStatus === 'loading') MG.UI.setCameraStatus('ready', '웹캠 · 포즈 로딩');
        else if (poseStatus === 'error') MG.UI.setCameraStatus('ready', '웹캠 · F/J 대체');
        else MG.UI.setCameraStatus('ready');
      } else if (camStatus === 'connecting') {
        MG.UI.setCameraStatus('connecting');
      } else if (camStatus === 'error') {
        MG.UI.setCameraStatus('error');
      } else if (!settings.camera) {
        MG.UI.setCameraStatus('off', '웹캠 꺼짐');
      }
    }


    let screen = 'intro';
    if (state === 'STORY') screen = 'story';
    else if (state === 'READY') screen = 'ready';
    else if (state === 'PAUSED') screen = 'paused';
    else if (state === 'ENDING') screen = 'ending';
    else if (state === 'PLAYER_TURN' || state === 'LOOKING' || state === 'CAUGHT') screen = 'game';

    const cameraOn = settings.camera && (camStatus === 'ready' || camStatus === 'connecting');
    const previewScreen = screen === 'story' || screen === 'game' || screen === 'paused' || screen === 'ready';
    if (cameraOn && camStatus === 'ready' && previewScreen) {
      if (elapsed - lastCameraDraw > 0.12) {
        lastCameraDraw = elapsed;
        const hands = MG.Pose.detect(performance.now());
        MG.UI.updateCameraPanels({
          cameraOn: true,
          cameraReady: true,
          screen: screen,
          hands: hands,
          poseActive: pose.active,
          poseKind: pose.kind,
        });
      }
    } else {
      MG.UI.updateCameraPanels({ cameraOn: cameraOn && previewScreen, cameraReady: false, screen: screen });
    }
  }

  function loop(now) {
    const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 0;
    lastTime = now;
    elapsed += dt;

    MG.Effects.update(dt, elapsed);
    if (!freeze) updatePlay(dt);
    MG.UI.setLoss(computeLoss());
    updateDevices();

    raf = requestAnimationFrame(loop);
  }

  /* ---------------- debug (only with ?debug query) ---------------- */

  function installDebug() {
    if (!new URLSearchParams(window.location.search).has('debug')) return;
    window.MG.Debug = {
      state: function () { return state; },
      gauges: function () { return { a: gauges.a, b: gauges.b }; },
      fails: function () { return { a: fails.a, b: fails.b }; },
      finished: function () { return { a: finished.a, b: finished.b }; },
      frozen: function () { return freeze; },
      start: startGame,
      pause: pauseGame,
      resume: resumeGame,
      collect: collectMemory,
      phase: function (p) {
        MG.Watcher.force(p);
        handlePhase(p);
      },
      tick: function (seconds) {
        let remaining = Math.max(0, seconds || 0);
        while (remaining > 0) {
          const dt = Math.min(0.05, remaining);
          remaining -= dt;
          elapsed += dt;
          MG.Effects.update(dt, elapsed);
          if (!freeze) updatePlay(dt);
        }
        MG.UI.setLoss(computeLoss());
        syncHud();
      },
      setGauge: function (player, value) {
        gauges[player] = Math.max(0, Math.min(100, value));
        syncHud();
      },
      memoryCount: function (player) { return MG.Memory.count(player); },
      lostCount: function (player) { return MG.Memory.lostCount(player); },
      answer: function (text) {
        const input = $('memory-answer');
        input.value = text;
        submitMemoryAnswer();
      },
      continue: continueAfterMemory,
      pose: function () {
        return {
          active: pose.active,
          verified: pose.verified,
          failed: pose.failed,
          remaining: pose.remaining,
          kind: pose.kind,
          keyA: pose.keyA,
          keyB: pose.keyB,
          cameraMode: poseCameraReady(),
        };
      },
      finish: function (player) {
        finished[player] = true;
        finishTimes[player] = elapsed - raceStart;
        finishOrder.push(player);
        if (finishOrder.length >= 2) endRace();
      },
    };
  }

  /* ---------------- init ---------------- */

  function init() {
    MG.Effects.init();
    MG.UI.show('intro');
    MG.UI.renderMemories();
    applySettings();
    MG.UI.setSoundUI(settings.sound);
    if (settings.camera) MG.UI.setCameraStatus('off', '웹캠 대기 중');
    bindUI();
    installDebug();
    state = 'INTRO';
    raf = requestAnimationFrame(loop);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
