/* 티끌모아 태산 — 땅따먹기 본 게임 로직 */
(function () {
  'use strict';

  const SIZE = 7;
  const START_MONEY = 2000;
  const GAME_SECONDS = 180;
  const CLAIM_COST = 100;
  const TAKEOVER_COST = 200;

  const $ = (id) => document.getElementById(id);
  const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
  const step100 = (min, max) => rand(min / 100, max / 100) * 100;

  const TYPE_ICON = { income: '💰', expense: '💸', labor: '🎥', normal: '' };

  const state = {
    board: [],
    players: [],
    current: 0,
    timeLeft: GAME_SECONDS,
    turn: 1,
    running: false,
    busy: false,
    paused: false,
    over: false,
  };

  const boardEl = $('board');
  const actorsEl = $('actors');
  const logEl = $('log');
  const toastEl = $('toast');

  let actorEls = [];
  let lastTick = Date.now();
  let toastTimer = null;

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function formatTime(sec) {
    sec = Math.max(0, Math.ceil(sec));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1800);
  }

  function addLog(msg) {
    const row = document.createElement('div');
    row.className = 'log-row';
    const time = document.createElement('span');
    time.className = 'log-time';
    time.textContent = formatTime(state.timeLeft);
    const body = document.createElement('span');
    body.textContent = msg;
    row.appendChild(time);
    row.appendChild(body);
    logEl.appendChild(row);
    while (logEl.children.length > 80) logEl.removeChild(logEl.firstChild);
    logEl.scrollTop = logEl.scrollHeight;
  }

  function landCount(id) {
    let n = 0;
    for (const row of state.board) {
      for (const cell of row) if (cell.owner === id) n++;
    }
    return n;
  }

  // ---------- board setup ----------
  function buildBoard() {
    const types = [];
    for (let i = 0; i < 10; i++) types.push('income');
    for (let i = 0; i < 12; i++) types.push('expense');
    for (let i = 0; i < 8; i++) types.push('labor');
    while (types.length < SIZE * SIZE) types.push('normal');
    shuffle(types);

    const board = [];
    for (let r = 0; r < SIZE; r++) {
      const row = [];
      for (let c = 0; c < SIZE; c++) {
        const type = types[r * SIZE + c];
        let amount = 0;
        if (type === 'income') amount = step100(100, 300);
        if (type === 'expense') amount = step100(100, 500);
        row.push({ type, amount, owner: null });
      }
      board.push(row);
    }

    // 시작 지점은 효과 없는 일반 땅으로 고정
    board[0][0] = { type: 'normal', amount: 0, owner: null };
    board[SIZE - 1][SIZE - 1] = { type: 'normal', amount: 0, owner: null };
    return board;
  }

  function newGame() {
    state.board = buildBoard();
    state.players = [
      { id: 1, name: '플레이어 1', color: '#2563eb', money: START_MONEY, pos: [0, 0], avatar: window.makeAvatar() },
      { id: 2, name: '플레이어 2', color: '#dc2626', money: START_MONEY, pos: [SIZE - 1, SIZE - 1], avatar: window.makeAvatar() },
    ];
    state.board[0][0].owner = 1;
    state.board[SIZE - 1][SIZE - 1].owner = 2;

    $('pav-0').innerHTML = state.players[0].avatar;
    $('pav-1').innerHTML = state.players[1].avatar;

    state.current = 0;
    state.timeLeft = GAME_SECONDS;
    state.turn = 1;
    state.over = false;
    state.running = false;
    state.busy = false;
    state.paused = false;

    logEl.innerHTML = '';
    buildActors();
    renderAll();
    addLog('게임 준비 완료. 각자 2,000원으로 시작합니다.');
  }

  // ---------- rendering ----------
  function isAdjacent(r, c, r0, c0) {
    return Math.abs(r - r0) + Math.abs(c - c0) === 1;
  }

  function renderBoard() {
    const p = state.players[state.current];
    const r0 = p ? p.pos[0] : -1;
    const c0 = p ? p.pos[1] : -1;
    const canMove = state.running && !state.busy && !state.over;

    let html = '';
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const cell = state.board[r][c];
        const cls = ['cell', 'type-' + cell.type];
        if (cell.owner) cls.push('own-' + cell.owner);
        if (canMove && isAdjacent(r, c, r0, c0)) cls.push('reachable');

        let label = '';
        if (cell.type === 'income') label = '+' + cell.amount;
        else if (cell.type === 'expense') label = '-' + cell.amount;
        else if (cell.type === 'labor') label = '미니게임';

        html += `<button class="${cls.join(' ')}" data-r="${r}" data-c="${c}" ${state.running ? '' : 'disabled'}>` +
          (TYPE_ICON[cell.type] ? `<span class="ico">${TYPE_ICON[cell.type]}</span>` : '') +
          (label ? `<span class="amt">${label}</span>` : '') +
          `</button>`;
      }
    }
    boardEl.innerHTML = html;
  }

  function buildActors() {
    actorsEl.innerHTML = '';
    actorEls = state.players.map((p) => {
      const d = document.createElement('div');
      d.className = 'actor actor-' + p.id;
      d.innerHTML = p.avatar;
      actorsEl.appendChild(d);
      return d;
    });
  }

  function renderActors() {
    state.players.forEach((p, i) => {
      const d = actorEls[i];
      if (!d) return;
      d.style.left = ((p.pos[1] + 0.5) / SIZE * 100) + '%';
      d.style.top = ((p.pos[0] + 0.5) / SIZE * 100) + '%';
      d.classList.toggle('active', state.running && !state.busy && state.current === i);
    });
  }

  function renderHud() {
    const [a, b] = state.players;
    if (!a) return;

    $('money-0').textContent = a.money.toLocaleString();
    $('money-1').textContent = b.money.toLocaleString();
    $('land-0').textContent = landCount(1);
    $('land-1').textContent = landCount(2);
    $('timer').textContent = formatTime(state.timeLeft);
    $('timer').classList.toggle('warn', state.timeLeft <= 30 && state.running);
    $('pcard-0').classList.toggle('active', state.running && !state.busy && state.current === 0);
    $('pcard-1').classList.toggle('active', state.running && !state.busy && state.current === 1);

    let label;
    if (state.over) label = '게임 종료';
    else if (!state.running) label = '시작 전';
    else if (state.busy) label = '미니게임 진행 중';
    else label = state.players[state.current].name + ' 차례';

    $('turnLabel').textContent = label;
    $('turnNo').textContent = state.turn + '턴';
  }

  function renderAll() {
    renderBoard();
    renderActors();
    renderHud();
  }

  // ---------- turn flow ----------
  function tryMove(dr, dc) {
    if (!state.running || state.busy || state.over || state.paused) return;

    const p = state.players[state.current];
    const r = p.pos[0];
    const c = p.pos[1];
    const nr = r + dr;
    const nc = c + dc;
    if (nr < 0 || nr >= SIZE || nc < 0 || nc >= SIZE) return;

    const cell = state.board[nr][nc];
    p.pos = [nr, nc];

    let claimed = false;
    if (cell.owner !== p.id) {
      const cost = cell.owner ? TAKEOVER_COST : CLAIM_COST;
      if (p.money > cost) {
        p.money -= cost;
        cell.owner = p.id;
        claimed = true;
        addLog(`${p.name}: ${cost}원을 내고 땅을 차지했습니다.`);
      } else {
        addLog(`${p.name}: 자금이 부족해 땅을 차지하지 못했습니다.`);
        toast('자금 부족 — 땅을 차지하지 못했습니다.');
      }
    }

    renderAll();

    if (claimed) {
      if (cell.type === 'income') {
        p.money += cell.amount;
        addLog(`${p.name}: 수입 땅! +${cell.amount}원`);
        toast(`수입 +${cell.amount}원`);
        renderAll();
      } else if (cell.type === 'expense') {
        p.money -= cell.amount;
        addLog(`${p.name}: 지출 땅... -${cell.amount}원`);
        toast(`지출 -${cell.amount}원`);
        if (p.money <= 0) {
          p.money = 0;
          renderAll();
          endGame('파산', p.id);
          return;
        }
        renderAll();
      } else if (cell.type === 'labor') {
        runLabor(p);
        return;
      }
    }

    if (!state.over) endTurn();
  }

  function runLabor(p) {
    state.busy = true;
    state.paused = true;
    renderAll();
    addLog(`${p.name}: 노동 땅 도착 — 과일 받기 미니게임!`);

    window.Minigame.run((earned) => {
      state.paused = false;
      p.money += earned;
      if (earned > 0) addLog(`${p.name}: 과일 ${earned / 100}개를 받아 +${earned}원 획득!`);
      else addLog(`${p.name}: 과일을 하나도 받지 못했습니다.`);
      state.busy = false;
      renderAll();
      if (!state.over) endTurn();
    }, p.name);
  }

  function endTurn() {
    if (state.over) return;
    state.current = 1 - state.current;
    state.turn++;
    renderAll();
  }

  function tick() {
    const now = Date.now();
    const dt = (now - lastTick) / 1000;
    lastTick = now;

    if (!state.running || state.paused || state.over) return;

    state.timeLeft -= dt;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      renderHud();
      endGame('시간 종료');
      return;
    }
    renderHud();
  }

  function endGame(reason, bankruptId) {
    if (state.over) return;
    state.over = true;
    state.running = false;
    state.busy = true;
    renderAll();

    const [a, b] = state.players;
    const lands = { 1: landCount(1), 2: landCount(2) };
    let winner = null;

    if (reason === '파산') {
      winner = bankruptId === a.id ? b : a;
    } else {
      if (lands[1] !== lands[2]) winner = lands[1] > lands[2] ? a : b;
      else if (a.money !== b.money) winner = a.money > b.money ? a : b;
    }

    if (reason === '파산') {
      $('endTitle').textContent = winner.name + ' 승리!';
      $('endReason').textContent = '상대 플레이어가 파산하여 게임이 종료되었습니다.';
    } else if (winner) {
      $('endTitle').textContent = winner.name + ' 승리!';
      $('endReason').textContent = '시간 종료 — 땅이 더 많은 플레이어가 승리했습니다.';
    } else {
      $('endTitle').textContent = '무승부';
      $('endReason').textContent = '시간 종료 — 땅과 자금이 모두 같습니다.';
    }

    $('endStats').innerHTML = state.players.map((p) => `
      <div class="end-row ${winner === p ? 'win' : ''}" style="--c:${p.color}">
        <span>${p.name}${winner === p ? ' 🏆' : ''}</span>
        <span>땅 ${lands[p.id]}칸 · ${p.money.toLocaleString()}원</span>
      </div>
    `).join('');

    $('endOverlay').classList.remove('hidden');
  }

  // ---------- input ----------
  boardEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.cell');
    if (!btn) return;
    if (!state.running || state.busy) return;

    const p = state.players[state.current];
    const r = Number(btn.dataset.r);
    const c = Number(btn.dataset.c);
    const dr = r - p.pos[0];
    const dc = c - p.pos[1];

    if (Math.abs(dr) + Math.abs(dc) !== 1) {
      toast('인접한 칸으로만 이동할 수 있습니다.');
      return;
    }
    tryMove(dr, dc);
  });

  document.addEventListener('keydown', (e) => {
    if (!state.running || state.busy) return;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const moves = {
      ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1],
      w: [-1, 0], s: [1, 0], a: [0, -1], d: [0, 1],
    };
    const mv = moves[key];
    if (!mv) return;
    e.preventDefault();
    tryMove(mv[0], mv[1]);
  });

  $('startBtn').addEventListener('click', () => {
    $('startOverlay').classList.add('hidden');
    state.running = true;
    state.busy = false;
    state.timeLeft = GAME_SECONDS;
    lastTick = Date.now();
    addLog('게임 시작! 3분 안에 더 많은 땅을 차지하세요.');
    renderAll();
  });

  $('restartBtn').addEventListener('click', () => window.location.reload());

  $('camTestBtn').addEventListener('click', async () => {
    const msg = $('camTestMsg');
    msg.className = 'cam-test-msg';
    msg.textContent = '카메라를 확인하는 중...';
    const result = await window.Minigame.testCamera();
    msg.className = 'cam-test-msg ' + (result.ok ? 'ok' : 'bad');
    msg.textContent = result.msg;
  });

  // ---------- boot ----------
  newGame();
  setInterval(tick, 200);
})();
