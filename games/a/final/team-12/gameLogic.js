// gameLogic.js
// 게임 상태, 키보드 입력, 플레이어 이동/충돌, 라운드·협약·엔딩 진행을 담당한다.

const GAME_STATE = {
  INTRO: 'INTRO',
  TUTORIAL: 'TUTORIAL',
  ROUND_START: 'ROUND_START',
  PLAY: 'PLAY',
  PACT: 'PACT',
  FINAL_CHOICE: 'FINAL_CHOICE',
  ROUND_END: 'ROUND_END',
  ENDING: 'ENDING',
};

const CANVAS_W = 1280;
const CANVAS_H = 720;

const ROUND_START_MS = 2400;
const ROUND_END_MS = 3200;
const ENDING_LOCK_MS = 1200;
const PACT_TIME_MS = 9000;
const FINAL_TIME_MS = 12000;
const CONFIRM_MS = 1000;
const STEP_MS = 90;
const BLOCK_MS = 100;
const TUTORIAL_PAGES = 3;

const ROUNDS = [
  {
    no: 1,
    name: '소유의 경쟁',
    tag: 'THE RACE FOR LAND',
    time: 60,
    lines: [
      '제한된 도시, 남은 땅은 얼마 없다.',
      '영역을 넓혀 더 많은 땅을 차지하라.',
    ],
  },
  {
    no: 2,
    name: '소유의 대가',
    tag: 'THE PRICE OF OWNERSHIP',
    time: 60,
    lines: [
      '땅이 늘어날수록 도시는 메말라간다.',
      '영역이 맞닿으면, 공용 공간을 만들 기회가 찾아온다.',
    ],
  },
  {
    no: 3,
    name: '공유의 선택',
    tag: 'THE CHOICE',
    time: 30,
    lines: [
      '마지막 땅이 남았습니다.',
      '마지막 쟁탈전 후, 이 땅을 어떻게 할지 선택합니다.',
    ],
  },
];

const game = {
  state: GAME_STATE.INTRO,
  roundIndex: 0,
  timeLeft: ROUNDS[0].time,
  overlayTick: 0,
  tutorialPage: 0,
  endingTick: 0,
  stats: { p1: 0, p2: 0, public: 0, barren: 0, empty: 0 },
  players: [],
  ending: null,
  winner: null,
  captureFlash: null,
  lastCapture: null,
  pact: null,
  pactCount: 0,
  pactCooldown: 0,
  pactSuppressed: false,
  wasTouching: false,
  finalTimer: 0,
  finalLock: 0,
  toast: null,
};

const DIR_KEYS = {
  KeyW: { x: 0, y: -1, dir: 'up' },
  KeyS: { x: 0, y: 1, dir: 'down' },
  KeyA: { x: -1, y: 0, dir: 'left' },
  KeyD: { x: 1, y: 0, dir: 'right' },
  ArrowUp: { x: 0, y: -1, dir: 'up' },
  ArrowDown: { x: 0, y: 1, dir: 'down' },
  ArrowLeft: { x: -1, y: 0, dir: 'left' },
  ArrowRight: { x: 1, y: 0, dir: 'right' },
};

const RESERVED_CODES = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Space', 'Enter', 'KeyR',
]);

function createPlayer(id, label, color, darkColor, tileType, spawn, controls) {
  return {
    id,
    label,
    color,
    darkColor,
    tileType,
    pathType: pathTypeFor(id),
    spawnCol: spawn.col,
    spawnRow: spawn.row,
    col: spawn.col,
    row: spawn.row,
    x: cellCenterX(spawn.col),
    y: cellCenterY(spawn.row),
    facing: id === 'p1' ? 'right' : 'left',
    held: [],
    stepTimer: 0,
    stun: 0,
    controls,
    trail: [],
    choice: null,
  };
}

function createPlayers() {
  return [
    createPlayer('p1', 'PLAYER 1', COLOR_P1, '#2f5bc4', TILE_P1, SPAWNS.p1, {
      up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', action: 'Space',
    }),
    createPlayer('p2', 'PLAYER 2', COLOR_P2, '#c43a3a', TILE_P2, SPAWNS.p2, {
      up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', action: 'Enter',
    }),
  ];
}

function initGame() {
  resetBoard();
  resetEnvironment();

  game.state = GAME_STATE.INTRO;
  game.roundIndex = 0;
  game.timeLeft = ROUNDS[0].time;
  game.overlayTick = 0;
  game.tutorialPage = 0;
  game.endingTick = 0;
  game.ending = null;
  game.winner = null;
  game.captureFlash = null;
  game.lastCapture = null;
  game.pact = null;
  game.pactCount = 0;
  game.pactCooldown = 0;
  game.pactSuppressed = false;
  game.wasTouching = false;
  game.finalTimer = 0;
  game.finalLock = 0;
  game.toast = null;
  game.players = createPlayers();

  game.stats = countTiles();
  game.players[0].tiles = game.stats.p1;
  game.players[1].tiles = game.stats.p2;
}

function startTutorial() {
  game.state = GAME_STATE.TUTORIAL;
  game.tutorialPage = 0;
  game.overlayTick = 0;
}

function startPlaying() {
  initGame();
  startRound(0);
}

function startRound(index) {
  game.roundIndex = index;
  game.timeLeft = ROUNDS[index].time;
  game.overlayTick = 0;
  game.captureFlash = null;
  game.pact = null;
  game.pactSuppressed = false;
  game.wasTouching = false;
  game.pactCooldown = 0;
  game.finalTimer = 0;
  game.finalLock = 0;

  for (const p of game.players) {
    clearTrail(p);
    p.held.length = 0;
    p.stepTimer = 0;
    p.stun = 0;
    p.choice = null;
    p.col = p.spawnCol;
    p.row = p.spawnRow;
    p.x = cellCenterX(p.col);
    p.y = cellCenterY(p.row);
    p.facing = p.id === 'p1' ? 'right' : 'left';
  }

  // 스테이지가 넘어갈수록 도시는 더 메말라간다.
  if (index === 1) blightPatch(0.12);
  if (index === 2) blightPatch(0.18);

  game.state = GAME_STATE.ROUND_START;
}

function beginPlay() {
  game.state = GAME_STATE.PLAY;
  game.overlayTick = 0;
}

function finishRound() {
  for (const p of game.players) {
    clearTrail(p);
    p.held.length = 0;
  }

  game.state = GAME_STATE.ROUND_END;
  game.overlayTick = 0;
}

function advanceAfterRound() {
  if (game.roundIndex < ROUNDS.length - 1) {
    startRound(game.roundIndex + 1);
  } else {
    startFinalChoice();
  }
}

function lastLandClaimed() {
  for (let r = LAST_LAND.r0; r < LAST_LAND.r0 + LAST_LAND.h; r++) {
    for (let c = LAST_LAND.c0; c < LAST_LAND.c0 + LAST_LAND.w; c++) {
      const t = getTile(c, r);
      if (t !== TILE_P1 && t !== TILE_P2) return false;
    }
  }
  return true;
}

function startFinalChoice() {
  for (const p of game.players) {
    clearTrail(p);
    p.held.length = 0;
    p.choice = null;
  }

  game.finalTimer = FINAL_TIME_MS;
  game.finalLock = 0;
  game.state = GAME_STATE.FINAL_CHOICE;
  game.overlayTick = 0;
}

function startEnding() {
  for (const p of game.players) {
    if (p.choice !== 'share') p.choice = 'take';
  }

  for (const p of game.players) {
    clearTrail(p);
    p.held.length = 0;
  }

  game.state = GAME_STATE.ENDING;
  game.overlayTick = 0;
  game.endingTick = 0;
  game.finalLock = 0;

  applyEnding();
}

function restartToIntro() {
  initGame();
}

function updateGame(dt) {
  game.overlayTick += dt;

  if (game.toast) {
    game.toast.t += dt;
    if (game.toast.t > 2600) game.toast = null;
  }

  if (game.state === GAME_STATE.ROUND_START) {
    if (game.overlayTick >= ROUND_START_MS) beginPlay();
  } else if (game.state === GAME_STATE.PLAY) {
    game.timeLeft = Math.max(0, game.timeLeft - dt / 1000);
    for (const p of game.players) updatePlayerMovement(p, dt);

    if (game.roundIndex < ROUNDS.length - 1) {
      updatePactTrigger(dt);
    }

    if (game.state === GAME_STATE.PLAY && game.roundIndex === ROUNDS.length - 1) {
      // 마지막 땅이 모두 나뉘면 곧바로 최종 선택으로 넘어간다.
      if (lastLandClaimed() || game.timeLeft <= 0) startFinalChoice();
    } else if (game.state === GAME_STATE.PLAY && game.timeLeft <= 0) {
      finishRound();
    }
  } else if (game.state === GAME_STATE.PACT) {
    updatePact(dt);
  } else if (game.state === GAME_STATE.FINAL_CHOICE) {
    updateFinalChoice(dt);
  } else if (game.state === GAME_STATE.ROUND_END) {
    if (game.overlayTick >= ROUND_END_MS) advanceAfterRound();
  } else if (game.state === GAME_STATE.ENDING) {
    game.endingTick += dt;
  }

  for (const p of game.players) updatePlayerVisual(p, dt);

  game.stats = countTiles();
  game.players[0].tiles = game.stats.p1;
  game.players[1].tiles = game.stats.p2;

  if (game.state !== GAME_STATE.ENDING) {
    updateEnvironment(game.stats, dt);
  }

  updateEffects(dt);
}

// ---------------------------------------------------------------- 협약 (공용 공간)

function updatePactTrigger(dt) {
  const contact = findTerritoryContact();

  if (!contact) {
    game.wasTouching = false;
    game.pactSuppressed = false;
    return;
  }

  if (!game.wasTouching) {
    game.wasTouching = true;
    if (!game.pactSuppressed && game.pactCooldown <= 0) {
      startPact(contact);
    }
  }
}

function startPact(contact) {
  for (const p of game.players) {
    p.choice = null;
    p.held.length = 0;
    p.stepTimer = 0;
  }

  game.pact = {
    c: contact.c,
    r: contact.r,
    timer: PACT_TIME_MS,
    resolve: 0,
    result: null,
  };
  game.state = GAME_STATE.PACT;
  game.wasTouching = true;
}

function updatePact(dt) {
  const pact = game.pact;
  if (!pact) return;

  if (pact.resolve > 0) {
    pact.resolve -= dt;
    if (pact.resolve <= 0) applyPact();
    return;
  }

  pact.timer -= dt;

  const bothChosen =
    game.players[0].choice !== null && game.players[1].choice !== null;

  if (bothChosen) {
    pact.result =
      game.players[0].choice === 'share' && game.players[1].choice === 'share';
    pact.resolve = CONFIRM_MS;
    return;
  }

  if (pact.timer <= 0) {
    pact.result = false;
    pact.resolve = CONFIRM_MS;
  }
}

function applyPact() {
  const pact = game.pact;
  if (!pact) return;

  for (const p of game.players) {
    clearTrail(p);
    p.held.length = 0;
    p.stepTimer = 0;
  }

  if (pact.result) {
    createGardenAt(pact.c, pact.r, 4, 3);
    game.pactCount++;
    showToast('공용 공간이 만들어졌습니다 · 두 영역 사이에 작은 정원이 생겼습니다.');
  } else {
    showToast('협약이 결렬되었습니다 · 경계는 그대로 남습니다.');
  }

  game.pact = null;
  game.pactSuppressed = true;
  game.pactCooldown = 4000;
  game.state = GAME_STATE.PLAY;

  for (const p of game.players) p.choice = null;
}

// ---------------------------------------------------------------- 마지막 선택

function updateFinalChoice(dt) {
  if (game.finalLock > 0) {
    game.finalLock -= dt;
    if (game.finalLock <= 0) startEnding();
    return;
  }

  game.finalTimer = Math.max(0, game.finalTimer - dt);

  const bothChosen =
    game.players[0].choice !== null && game.players[1].choice !== null;

  if (bothChosen) {
    game.finalLock = CONFIRM_MS;
  } else if (game.finalTimer <= 0) {
    startEnding();
  }
}

// ---------------------------------------------------------------- 효과 / 토스트

function showToast(text) {
  game.toast = { text, t: 0 };
}

function updateEffects(dt) {
  if (game.captureFlash) {
    game.captureFlash.t += dt;
    if (game.captureFlash.t > 650) game.captureFlash = null;
  }
  if (game.lastCapture) {
    game.lastCapture.t += dt;
    if (game.lastCapture.t > 1600) game.lastCapture = null;
  }
}

// ---------------------------------------------------------------- 이동 / 충돌

function updatePlayerMovement(p, dt) {
  if (p.stun > 0) {
    p.stun = Math.max(0, p.stun - dt);
    return;
  }

  p.stepTimer -= dt;
  if (!p.held.length) return;

  const dir = DIR_KEYS[p.held[p.held.length - 1]];
  if (!dir) return;

  p.facing = dir.dir;
  if (p.stepTimer > 0) return;

  tryMove(p, dir);
}

function tryMove(p, dir) {
  const nc = p.col + dir.x;
  const nr = p.row + dir.y;

  if (!inBounds(nc, nr)) {
    p.stepTimer = BLOCK_MS;
    return;
  }

  const other = p.id === 'p1' ? game.players[1] : game.players[0];

  if (other.col === nc && other.row === nr) {
    p.stepTimer = BLOCK_MS;
    return;
  }

  const otherId = p.id === 'p1' ? 'p2' : 'p1';
  if (inHomeCore(nc, nr, otherId)) {
    p.stepTimer = BLOCK_MS;
    return;
  }

  const tile = getTile(nc, nr);

  if (tile === TILE_PUBLIC) {
    p.stepTimer = BLOCK_MS;
    return;
  }

  if (tile === p.pathType) {
    p.stepTimer = BLOCK_MS;
    return;
  }

  if (tile === other.pathType) {
    clearTrail(other);
    clearTrail(p);
    p.stun = 380;
    p.stepTimer = STEP_MS;
    moveTo(p, nc, nr);
    return;
  }

  p.col = nc;
  p.row = nr;
  p.stepTimer = STEP_MS;

  handleLanding(p);
}

function moveTo(p, c, r) {
  p.col = c;
  p.row = r;
  handleLanding(p);
}

function handleLanding(p) {
  const t = getTile(p.col, p.row);

  if (t === p.tileType) {
    if (p.trail.length > 0) {
      const captured = closeTrail(p);
      if (captured.length > 0) {
        game.captureFlash = {
          cells: captured,
          color: p.color,
          t: 0,
        };
        game.lastCapture = {
          player: p.id,
          count: captured.length,
          t: 0,
        };
      }
    }
    return;
  }

  if (t === TILE_PUBLIC) return;
  if (t === p.pathType) return;

  addTrailCell(p, p.col, p.row);
}

function updatePlayerVisual(p, dt) {
  const targetX = cellCenterX(p.col);
  const targetY = cellCenterY(p.row);
  const k = 1 - Math.exp(-dt / 26);

  p.x += (targetX - p.x) * k;
  p.y += (targetY - p.y) * k;
}

// ---------------------------------------------------------------- 선택 입력

function toggleChoice(p) {
  if (game.state === GAME_STATE.PACT && game.pact && game.pact.resolve > 0) return;
  if (game.state === GAME_STATE.FINAL_CHOICE && game.finalLock > 0) return;

  p.choice = p.choice === 'share' ? 'take' : 'share';
}

function onActionPressed(p) {
  if (game.state !== GAME_STATE.PLAY) return;

  // ROUND 1·2·3 공통: 그리던 경로를 포기한다.
  if (p.trail.length > 0) {
    clearTrail(p);
    p.stun = 180;
  }
}

// ---------------------------------------------------------------- 키보드

function handleKeyDown(e) {
  const code = e.code;

  if (RESERVED_CODES.has(code)) e.preventDefault();

  if (code === 'KeyR') {
    if (!e.repeat) restartToIntro();
    return;
  }

  if (game.state === GAME_STATE.INTRO) {
    if ((code === 'Space' || code === 'Enter') && !e.repeat) startTutorial();
    return;
  }

  if (game.state === GAME_STATE.TUTORIAL) {
    if ((code === 'Space' || code === 'Enter') && !e.repeat) {
      if (game.tutorialPage < TUTORIAL_PAGES - 1) {
        game.tutorialPage++;
        game.overlayTick = 0;
      } else {
        startPlaying();
      }
    }
    return;
  }

  if (game.state === GAME_STATE.ROUND_START) {
    if ((code === 'Space' || code === 'Enter') && !e.repeat) beginPlay();
    return;
  }

  if (game.state === GAME_STATE.ROUND_END) {
    if ((code === 'Space' || code === 'Enter') && !e.repeat) advanceAfterRound();
    return;
  }

  if (game.state === GAME_STATE.ENDING) {
    if ((code === 'Space' || code === 'Enter') && !e.repeat && game.endingTick > ENDING_LOCK_MS) {
      restartToIntro();
    }
    return;
  }

  if (game.state === GAME_STATE.PACT || game.state === GAME_STATE.FINAL_CHOICE) {
    if (e.repeat) return;
    const p = playerForKey(code);
    if (p && code === p.controls.action) toggleChoice(p);
    return;
  }

  if (e.repeat) return;

  const p = playerForKey(code);
  if (!p) return;

  if (DIR_KEYS[code]) {
    if (!p.held.includes(code)) p.held.push(code);
  } else if (code === p.controls.action) {
    onActionPressed(p);
  }
}

function handleKeyUp(e) {
  const code = e.code;
  for (const p of game.players) {
    const i = p.held.indexOf(code);
    if (i !== -1) p.held.splice(i, 1);
  }
}

function playerForKey(code) {
  for (const p of game.players) {
    const c = p.controls;
    if (c.up === code || c.down === code || c.left === code || c.right === code || c.action === code) {
      return p;
    }
  }
  return null;
}

function formatTime(sec) {
  const s = Math.ceil(Math.max(0, sec));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}
