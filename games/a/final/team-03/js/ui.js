/* DOM rendering: race HUD, pose challenge, question modal, results. */
(function () {
  const MG = (window.MG = window.MG || {});
  const $ = (id) => document.getElementById(id);

  const screens = {
    intro: $('screen-intro'),
    story: $('screen-story'),
    game: $('screen-game'),
    ending: $('screen-ending'),
  };

  const PLAYER_LABEL = { a: '플레이어 A', b: '플레이어 B' };
  let toastTimer = null;

  function show(name) {
    Object.keys(screens).forEach((key) => {
      screens[key].classList.toggle('active', key === name);
    });
    document.body.dataset.screen = name;
    if (document.activeElement && document.activeElement !== document.body) {
      document.activeElement.blur();
    }
    if (name !== 'ending') {
      screens.ending.classList.remove('winner-a', 'winner-b');
    }
  }

  function setWatcher(phase) {
    const watcher = $('watcher');
    if (watcher) {
      watcher.classList.toggle('looking', phase === 'looking');
      watcher.classList.toggle('warning', phase === 'warning');
      watcher.classList.toggle('away', phase === 'away');
    }
    const status = $('watcher-status');
    if (status) status.dataset.phase = phase;
    const text = $('watcher-text');
    if (text) {
      text.textContent =
        phase === 'looking' ? '두 사람을 바라본다' : phase === 'warning' ? '돌아보려 한다…' : '시선을 거두었다';
    }
    if (screens.game) screens.game.classList.toggle('looking', phase === 'looking');
  }

  function setPips(player, index, state) {
    const pips = $('pips-' + player);
    if (!pips) return;
    const pip = pips.children[index];
    if (!pip) return;
    pip.classList.toggle('found', state === 'found');
    pip.classList.toggle('lost', state === 'lost');
  }

  function renderMemories() {
    MG.Memory.data.forEach((memory, index) => {
      MG.Memory.players.forEach((player) => {
        const state = MG.Memory.stateOf(player, index);
        setPips(player, index, state);
        const badge = document.querySelector('.shard[data-shard="' + index + '"] [data-badge="' + player + '"]');
        if (badge) {
          badge.classList.toggle('done', state === 'found');
          badge.classList.toggle('lost', state === 'lost');
        }
      });
      const shard = document.querySelector('.shard[data-shard="' + index + '"]');
      if (shard) {
        shard.style.left = memory.pos.x * 100 + '%';
        shard.style.top = memory.pos.y * 100 + '%';
        const both = MG.Memory.stateOf('a', index) === 'found' && MG.Memory.stateOf('b', index) === 'found';
        shard.classList.toggle('both-done', both);
        shard.disabled = both;
        shard.setAttribute(
          'aria-label',
          memory.title + ' — A ' + MG.Memory.stateOf('a', index) + ' / B ' + MG.Memory.stateOf('b', index)
        );
      }
    });
  }

  function setLoss(value) {
    const v = Math.max(0, Math.min(1, Number(value) || 0));
    MG.Effects.setLoss(v);
    const wash = document.querySelector('.loss-wash');
    if (wash) wash.style.opacity = String(v * 0.65);
  }

  function renderGauge(player, gauge) {
    const value = Math.round(Math.max(0, Math.min(100, gauge || 0)));
    const fill = $('gauge-fill-' + player);
    if (fill) fill.style.width = value + '%';
    const label = $('loss-' + player);
    if (label) label.textContent = value + '%';
  }

  function renderRaceRow(player, data) {
    if (data.progress != null) {
      const progress = Math.round(Math.max(0, Math.min(1, data.progress)) * 100);
      const label = $('progress-' + player);
      if (label) label.textContent = progress + '%';
    }
    if (data.fails != null) {
      const fail = $('fail-' + player);
      if (fail) fail.textContent = '실패 ' + data.fails;
    }
    if (data.finished != null) {
      const badge = $('finish-' + player);
      if (badge) badge.hidden = !data.finished;
      const row = document.querySelector('.race-row.race-' + player);
      if (row) row.classList.toggle('is-finished', !!data.finished);
    }
  }

  function updateHud(data) {
    if (data.gaugeA != null) renderGauge('a', data.gaugeA);
    if (data.gaugeB != null) renderGauge('b', data.gaugeB);
    if (data.fails) {
      renderRaceRow('a', { fails: data.fails.a });
      renderRaceRow('b', { fails: data.fails.b });
    }
    if (data.progress) {
      renderRaceRow('a', { progress: data.progress.a });
      renderRaceRow('b', { progress: data.progress.b });
    }
    if (data.finished) {
      renderRaceRow('a', { finished: data.finished.a });
      renderRaceRow('b', { finished: data.finished.b });
    }
    if (data.progress) {
      const rail = $('progress-rail-fill');
      if (rail) rail.style.width = Math.round(Math.max(data.progress.a || 0, data.progress.b || 0) * 100) + '%';
    }
    if (data.loss != null) setLoss(data.loss);
  }

  function showPressure(text) {
    const el = $('pressure-message');
    if (!el) return;
    el.textContent = text;
    el.classList.add('visible');
  }

  function hidePressure() {
    const el = $('pressure-message');
    if (el) el.classList.remove('visible');
  }

  function showCountdown(number) {
    const overlay = $('countdown');
    const label = $('countdown-number');
    if (!overlay || !label) return;
    label.textContent = String(number);
    label.style.animation = 'none';
    void label.offsetWidth;
    label.style.animation = '';
    overlay.hidden = false;
  }

  function hideCountdown() {
    const overlay = $('countdown');
    if (overlay) overlay.hidden = true;
  }

  function showPose(pose, mode) {
    const panel = $('pose-panel');
    if (!panel) return;
    panel.hidden = false;
    panel.classList.remove('verified', 'failed');
    $('pose-name').textContent = pose.icon + ' ' + pose.label;
    $('pose-hint').textContent = pose.hint;
    $('pose-timer').textContent = '3.5초';
    const status = $('pose-status');
    if (status) {
      status.textContent =
        mode === 'camera' ? '2명 인식 대기' : mode === 'loading' ? '카메라 준비 중' : 'F / J로 포즈';
    }
    const fallback = $('pose-fallback');
    if (fallback) {
      fallback.textContent =
        mode === 'camera' ? '카메라로 두 사람의 손동작을 인식합니다' : '카메라가 없으면 F / J를 눌러 주세요';
    }
    document.querySelectorAll('.pose-person').forEach((el) => el.classList.remove('ok', 'bad'));
    if (mode !== 'camera') {
      document.querySelectorAll('.pose-person').forEach((el) => el.classList.add('bad'));
    }
  }

  function updatePose(data) {
    const panel = $('pose-panel');
    if (!panel) return;
    panel.classList.toggle('verified', !!data.verified);
    panel.classList.toggle('failed', !!data.failed);
    const timer = $('pose-timer');
    if (timer) timer.textContent = data.verified ? '완료' : Math.max(0, data.remaining || 0).toFixed(1) + '초';
    const status = $('pose-status');
    if (status) {
      if (data.verified) status.textContent = '손동작 확인 · 자리를 지킬 수 있습니다';
      else if (data.cameraMode) {
        const count = data.count || 0;
        const matched = data.matched || 0;
        status.textContent = count + '/2명 인식 · 동작 ' + matched + '/2';
      } else {
        status.textContent = 'F / J를 눌러 포즈';
      }
    }
    const personA = document.querySelector('.pose-person[data-pose="a"]');
    const personB = document.querySelector('.pose-person[data-pose="b"]');
    if (personA) {
      personA.classList.toggle('ok', !!data.a);
      personA.classList.toggle('bad', data.verified ? false : !data.a);
    }
    if (personB) {
      personB.classList.toggle('ok', !!data.b);
      personB.classList.toggle('bad', data.verified ? false : !data.b);
    }
  }

  function hidePose() {
    const panel = $('pose-panel');
    if (panel) {
      panel.hidden = true;
      panel.classList.remove('verified', 'failed');
    }
  }

  function showMemoryQuestion(memory, answer, player) {
    const overlay = $('memory-modal');
    if (!overlay) return;
    $('modal-icon').textContent = memory.glyph;
    $('modal-kicker').textContent = PLAYER_LABEL[player] + ' · ' + memory.kicker;
    $('modal-title').textContent = memory.title;
    $('modal-question').textContent = memory.question;
    const input = $('memory-answer');
    input.value = answer || '';
    input.placeholder = memory.placeholder || '당신의 대답을 적어 주세요';
    $('memory-form').hidden = false;
    $('memory-question-view').hidden = false;
    $('memory-reveal').hidden = true;
    overlay.hidden = false;
    setTimeout(() => {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }, 60);
  }

  function showMemoryAnswer(memory, answer) {
    $('memory-form').hidden = true;
    $('memory-question-view').hidden = true;
    $('memory-reveal').hidden = false;
    $('answer-echo').textContent = '“' + answer + '”';
    $('modal-line').textContent = memory.line;
    setTimeout(() => {
      const button = $('memory-continue');
      if (button) button.focus();
    }, 60);
  }

  function hideMemoryModal() {
    const overlay = $('memory-modal');
    if (overlay) overlay.hidden = true;
    $('memory-form').hidden = false;
    $('memory-question-view').hidden = false;
    $('memory-reveal').hidden = true;
  }

  function showCaught(reason, player) {
    const banner = $('caught-banner');
    const title = banner ? banner.querySelector('strong') : null;
    const detail = $('caught-reason');
    if (title) {
      title.textContent = reason === 'pose' ? '손동작 인증 실패' : '움직임이 감지되었습니다';
    }
    if (detail) {
      if (reason === 'pose') {
        detail.textContent = '두 사람 모두 손동작을 인증하지 못했습니다. 출발선으로 돌아갑니다.';
      } else {
        detail.textContent = PLAYER_LABEL[player] + '가 시선을 피하지 못했습니다. 출발선으로 돌아갑니다.';
      }
    }
    if (banner) banner.hidden = false;
  }

  function hideCaught() {
    const banner = $('caught-banner');
    if (banner) banner.hidden = true;
  }

  function toast(text, duration) {
    const el = $('toast');
    if (!el) return;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), duration || 2200);
  }

  function setToggle(id, on, error) {
    const el = $(id);
    if (!el) return;
    el.setAttribute('aria-checked', error ? 'error' : on ? 'true' : 'false');
  }

  function setSoundUI(on) {
    const intro = $('btn-sound-intro');
    if (intro) {
      intro.textContent = on ? '사운드 켜짐' : '사운드 꺼짐';
      intro.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    const game = $('btn-sound-game');
    if (game) {
      game.classList.toggle('muted', !on);
      game.setAttribute('aria-label', on ? '사운드 끄기' : '사운드 켜기');
    }
    setToggle('toggle-sound-story', on);
  }

  function setCameraStatus(status, message) {
    const label = $('cam-label');
    if (label) {
      label.textContent =
        message ||
        (status === 'ready'
          ? '웹캠 · 손 인식'
          : status === 'connecting'
            ? '웹캠 연결 중…'
            : status === 'error'
              ? '웹캠 권한 거부'
              : '웹캠 꺼짐');
    }
  }

  function updateMotion(level, active) {
    const fill = $('motion-fill');
    if (!fill) return;
    const pct = active ? Math.min(100, Math.round(level * 420)) : 0;
    fill.style.width = pct + '%';
    fill.style.background = pct > 22 ? 'var(--rose)' : 'var(--teal)';
  }

  function setFinishGate(open) {
    const gate = document.querySelector('.finish-gate');
    if (gate) gate.classList.toggle('open', !!open);
  }

  function glitchPlayers(player) {
    const players = player ? [player] : ['a', 'b'];
    players.forEach((id) => {
      const el = document.getElementById('player-' + id);
      if (!el) return;
      el.classList.add('glitch');
      setTimeout(() => el.classList.remove('glitch'), 900);
    });
  }

  function formatTime(seconds) {
    if (seconds == null || !isFinite(seconds)) return '—';
    const total = Math.max(0, Math.round(seconds));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  function renderResult(data) {
    const winner = data.winner;
    const screen = screens.ending;
    screen.classList.remove('winner-a', 'winner-b');
    screen.classList.add(winner === 'a' ? 'winner-a' : 'winner-b');
    $('ending-badge').textContent = 'WINNER · ' + PLAYER_LABEL[winner];
    $('ending-title').textContent = PLAYER_LABEL[winner] + '의 승리';
    $('ending-message').textContent =
      PLAYER_LABEL[winner] + '가 세 개의 기억을 안고 먼저 출구에 도착했습니다. 경기는 여기서 종료되었습니다.';
    $('ending-quote').textContent = '“누군가 나를 바라볼 때, 나는 얼마나 자유로울 수 있을까?”';

    const grid = $('result-grid');
    grid.innerHTML = '';
    const order = data.order && data.order.length ? data.order : ['a', 'b'];
    order.forEach((player, index) => {
      const card = document.createElement('div');
      card.className = 'result-player p-' + player + (index === 0 ? ' winner' : '');
      const header = document.createElement('header');
      const name = document.createElement('span');
      name.className = 'rp-name';
      name.textContent = player.toUpperCase();
      const status = document.createElement('span');
      status.className = 'rp-status';
      status.textContent = index === 0 ? 'WINNER' : '미완주';
      const stats = document.createElement('span');
      stats.className = 'rp-stats';
      stats.innerHTML =
        (data.times[player] == null ? '미완주' : '기록 ' + formatTime(data.times[player])) +
        '<br>실패 ' + data.fails[player] + '회';
      header.appendChild(name);
      header.appendChild(status);
      header.appendChild(stats);
      card.appendChild(header);

      const list = document.createElement('ol');
      list.className = 'result-answers';
      MG.Memory.data.forEach((memory, i) => {
        const li = document.createElement('li');
        const state = MG.Memory.stateOf(player, i);
        if (state !== 'found') li.classList.add('empty');
        const q = document.createElement('span');
        q.className = 'rq';
        q.textContent = memory.title;
        const a = document.createElement('span');
        a.className = 'ra';
        a.textContent =
          state === 'found'
            ? MG.Memory.getAnswer(player, i) || '대답을 남기지 못했다.'
            : state === 'lost'
              ? '잊혀진 기억'
              : '찾지 못한 기억';
        li.appendChild(q);
        li.appendChild(a);
        list.appendChild(li);
      });
      card.appendChild(list);
      grid.appendChild(card);
    });

    show('ending');
  }

  const HAND_EDGES = [
    [0, 1], [1, 2], [2, 3], [3, 4],
    [0, 5], [5, 6], [6, 7], [7, 8],
    [5, 9], [9, 10], [10, 11], [11, 12],
    [9, 13], [13, 14], [14, 15], [15, 16],
    [13, 17], [17, 18], [18, 19], [19, 20],
    [0, 17],
  ];

  function drawCameraFrame(canvasId, hands) {
    const canvas = $(canvasId);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    if (!hands || !hands.length) return;

    const px = (point) => (1 - point.x) * w;
    const py = (point) => point.y * h;
    const colors = ['#ef8798', '#3f9fce'];

    hands.slice(0, 2).forEach((landmarks, index) => {
      const color = colors[index];
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.95;
      HAND_EDGES.forEach(([a, b]) => {
        if (!landmarks[a] || !landmarks[b]) return;
        ctx.beginPath();
        ctx.moveTo(px(landmarks[a]), py(landmarks[a]));
        ctx.lineTo(px(landmarks[b]), py(landmarks[b]));
        ctx.stroke();
      });
      landmarks.forEach((point) => {
        ctx.beginPath();
        ctx.arc(px(point), py(point), 2.7, 0, Math.PI * 2);
        ctx.fill();
      });
      const wrist = landmarks[0];
      if (wrist) {
        ctx.font = 'bold 12px sans-serif';
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = 'rgba(23,59,82,.85)';
        ctx.lineWidth = 3;
        const label = 'H' + (index + 1);
        ctx.strokeText(label, px(wrist) + 7, py(wrist) - 8);
        ctx.fillText(label, px(wrist) + 7, py(wrist) - 8);
      }
    });

    ctx.globalAlpha = 1;
  }

  function updateCameraPanels(data) {
    const demo = $('camera-demo');
    const game = $('game-camera');
    const showDemo = !!data.cameraOn && data.screen === 'story';
    const showGame =
      !!data.cameraOn &&
      (data.screen === 'game' || data.screen === 'paused' || data.screen === 'ready');
    if (demo) demo.hidden = !showDemo;
    if (game) game.hidden = !showGame;

    const hands = data.hands || [];
    const count = hands.length;

    if (showDemo) {
      drawCameraFrame('camera-overlay', hands);
      const countEl = $('camera-demo-count');
      if (countEl) countEl.textContent = count + '/2명';
      const stateEl = $('cam-label');
      if (stateEl) {
        stateEl.textContent =
          count >= 2 ? '2명 인식' : count === 1 ? '1명 인식' : data.cameraReady ? '손 인식 대기' : '연결 중';
      }
      const hint = $('camera-demo-hint');
      if (hint) {
        hint.textContent =
          count >= 2
            ? '2명 인식됨 · 이제 손동작을 보여 주세요.'
            : '두 사람이 각자 한 손씩 카메라에 보여 주세요.';
      }
    }

    if (showGame) {
      drawCameraFrame('camera-overlay-game', hands);
      const countEl = $('game-camera-count');
      if (countEl) countEl.textContent = count + '/2명';
      const poseEl = $('game-camera-pose');
      const poseInfo = MG.Pose.POSES.find((pose) => pose.id === data.poseKind);
      if (poseEl) {
        poseEl.textContent = data.poseActive && poseInfo ? poseInfo.icon + ' ' + poseInfo.label : '대기';
      }
      document.querySelectorAll('.game-camera-guide span').forEach((el) => {
        el.classList.toggle('active', !!data.poseActive && el.dataset.guide === data.poseKind);
      });
    }
  }

  function resetGameUI() {
    hideCountdown();
    hideMemoryModal();
    hideCaught();
    hidePressure();
    hidePose();
    updateHud({
      gaugeA: 0,
      gaugeB: 0,
      fails: { a: 0, b: 0 },
      progress: { a: 0, b: 0 },
      finished: { a: false, b: false },
      loss: 0,
    });
    setWatcher('away');
    setFinishGate(false);
    renderMemories();
    document.querySelectorAll('.race-row').forEach((row) => row.classList.remove('is-finished'));
    document.querySelectorAll('.player').forEach((el) => el.classList.remove('finished'));
  }

  MG.UI = {
    show: show,
    setWatcher: setWatcher,
    renderMemories: renderMemories,
    updateHud: updateHud,
    setLoss: setLoss,
    showPressure: showPressure,
    hidePressure: hidePressure,
    showCountdown: showCountdown,
    hideCountdown: hideCountdown,
    showPose: showPose,
    updatePose: updatePose,
    hidePose: hidePose,
    showMemoryQuestion: showMemoryQuestion,
    showMemoryAnswer: showMemoryAnswer,
    hideMemoryModal: hideMemoryModal,
    showCaught: showCaught,
    hideCaught: hideCaught,
    toast: toast,
    setToggle: setToggle,
    setSoundUI: setSoundUI,
    setCameraStatus: setCameraStatus,
    updateCameraPanels: updateCameraPanels,
    updateMotion: updateMotion,
    setFinishGate: setFinishGate,
    glitchPlayers: glitchPlayers,
    renderResult: renderResult,
    resetGameUI: resetGameUI,
    isMemoryModalOpen: function () {
      const overlay = $('memory-modal');
      return !!overlay && !overlay.hidden;
    },
  };
})();
