'use strict';

/* =========================================================
   설정
   ========================================================= */
const GOAL_NODE = 28;
const REQUIRED_CREDITS = 150;
const START_CREDITS = 100;
const TIME_LIMIT = 150;          // 2분 30초
const MAX_RETAKES = 3;
const QUIZ_TIME = 10;
const STEP_MS = 360;             // 한 칸 이동 속도 (기존 220 → 360)
const COMMON_EVERY = 3;          // 3번 굴릴 때마다 학기 공통 이벤트
const PROFESSOR_DELAY = 1;       // 첫 추격 전 1턴 대기
const PROFESSOR_BONUS = 1;       // 교수님 이동 +1칸

const PROFESSOR_IMAGE = 'assets/professor.png';
const FALLBACK_PROFESSOR_IMAGE = 'assets/professor.svg';

/* 29칸 윷판:
   바깥 둘레 20칸 + 대각선 안쪽 8칸 + 가운데 졸업식 1칸.
   모서리(4, 9, 14, 19)에서 대각선으로 졸업식까지 들어갈 수 있다. */
const NODE_COORDS = [
  [26, 90], [42, 90], [58, 90], [74, 90], [90, 90],
  [90, 74], [90, 58], [90, 42], [90, 26], [90, 10],
  [74, 10], [58, 10], [42, 10], [26, 10], [10, 10],
  [10, 26], [10, 42], [10, 58], [10, 74], [10, 90],
  [76.67, 76.67], [63.33, 63.33],
  [76.67, 23.33], [63.33, 36.67],
  [23.33, 23.33], [36.67, 36.67],
  [23.33, 76.67], [36.67, 63.33],
  [50, 50]
];

const NODE_TYPES = [
  'start',
  'normal', 'luck', 'bad', 'quiz', 'normal', 'bad', 'luck', 'normal', 'bad',
  'normal', 'quiz', 'bad', 'normal', 'luck', 'bad', 'normal', 'bad', 'quiz', 'normal',
  'bad', 'normal', 'luck', 'bad', 'quiz', 'normal', 'bad', 'luck',
  'goal'
];

const TILE_META = {
  start:  { label: '입학',   icon: '🏫' },
  normal: { label: '일반',   icon: '📘' },
  luck:   { label: '행운',   icon: '🍀' },
  bad:    { label: '불행',   icon: '⚠️' },
  quiz:   { label: '퀴즈',   icon: '❓' },
  goal:   { label: '졸업식', icon: '🎓' }
};

/* =========================================================
   윷판 그래프
   ========================================================= */
const OUTER_COUNT = 20;
const CORNERS = [4, 9, 14, 19];
const DIAGONAL_CHAINS = [
  [4, 20, 21, 28],
  [9, 22, 23, 28],
  [14, 24, 25, 28],
  [19, 26, 27, 28]
];

const NEXT_DIAG = {};
const PREV_DIAG = {};
DIAGONAL_CHAINS.forEach((chain) => {
  for (let i = 0; i < chain.length - 1; i += 1) {
    NEXT_DIAG[chain[i]] = chain[i + 1];
    PREV_DIAG[chain[i + 1]] = chain[i];
  }
});

const ADJ = Array.from({ length: 29 }, () => []);
function addEdge(a, b) {
  if (!ADJ[a].includes(b)) ADJ[a].push(b);
  if (!ADJ[b].includes(a)) ADJ[b].push(a);
}
for (let i = 0; i < OUTER_COUNT; i += 1) {
  addEdge(i, (i + 1) % OUTER_COUNT);
}
DIAGONAL_CHAINS.forEach((chain) => {
  for (let i = 0; i < chain.length - 1; i += 1) {
    addEdge(chain[i], chain[i + 1]);
  }
});

function isCorner(node) {
  return CORNERS.includes(node);
}

function prevNode(node) {
  if (node <= 19) return (node + 19) % OUTER_COUNT;
  if (node === GOAL_NODE) return 21;
  return PREV_DIAG[node];
}

function distancesFrom(start) {
  const dist = new Array(29).fill(Infinity);
  dist[start] = 0;
  const queue = [start];
  for (let i = 0; i < queue.length; i += 1) {
    const node = queue[i];
    ADJ[node].forEach((next) => {
      if (dist[next] === Infinity) {
        dist[next] = dist[node] + 1;
        queue.push(next);
      }
    });
  }
  return dist;
}

function shortestPath(start, goal) {
  if (start === goal) return [start];
  const prev = new Array(29).fill(-1);
  prev[start] = start;
  const queue = [start];

  for (let i = 0; i < queue.length; i += 1) {
    const node = queue[i];
    if (node === goal) break;
    ADJ[node].forEach((next) => {
      if (prev[next] === -1) {
        prev[next] = node;
        queue.push(next);
      }
    });
  }

  if (prev[goal] === -1) return [start];
  const path = [];
  let node = goal;
  while (node !== start) {
    path.push(node);
    node = prev[node];
  }
  path.push(start);
  return path.reverse();
}

/* =========================================================
   이벤트
   ========================================================= */
const EVENTS = {
  normal: [
    { title: '전공 필수 3연강', desc: '오늘은 전공 필수만 세 개 연속. 앉아 있기만 해도 기가 빨린다.', skip: true },
    { title: '도서관 명당 자리 확보', desc: '창가 자리를 잡았다. 집중이 잘 되어 걸음이 빨라진다.', move: 1 },
    { title: '단톡방 공지 확인', desc: '읽음 표시만 남기고 넘어갔다. 별일 없다.', credits: 2 },
    { title: '학식 오늘 메뉴 최고', desc: '든든하게 먹었더니 기분이 좋다.', credits: 3 },
    { title: '과제 초안 제출', desc: '일단 냈다. 제출은 최고의 미덕.', credits: 5 },
    { title: '교수님 연구실 앞 통과', desc: '문이 열려 있다. 눈이 마주칠까 봐 몸이 굳는다.', move: -1 },
    { title: '스터디 모임 참여', desc: '모르는 걸 하나 배웠다.', credits: 4 },
    { title: '버스 놓침', desc: '문 앞에서 문이 닫혔다.', move: -1 },
    { title: '교수님 질문에 대답', desc: '용기 내어 손을 들었다. 칭찬을 들었다.', credits: 3 },
    { title: '과제 피드백 수용', desc: '피드백을 반영했더니 완성도가 올라갔다.', credits: 4 }
  ],
  luck: [
    { title: '교수님 휴강', desc: '공지가 떴다. 오늘 수업 없음!', extraRoll: true },
    { title: '과제 기한 연장', desc: '교수님이 일주일을 더 주셨다.', move: 3 },
    { title: '선배가 족보 공유', desc: '다음 퀴즈에서 오답 하나를 지워 준다.', hint: true },
    { title: '장학금 당첨', desc: '예상치 못한 장학금이 들어왔다.', credits: 12 },
    { title: '조별과제 무임승차', desc: '팀원이 다 해 왔다. 2칸 전진, 학점 +5.', move: 2, credits: 5 },
    { title: '졸업논문 주제 영감', desc: '샤워하다가 아이디어가 떠올랐다.', move: 2 },
    { title: '출석 인정 처리', desc: '결석 하나가 사라졌다.', credits: 7 },
    { title: '교수님과의 티타임', desc: '커피를 마시며 이야기했다. 교수님이 2칸 물러난다.', profMove: -2 }
  ],
  bad: [
    { title: '마감 3분 전 오타 발견', desc: '고치다가 시간을 다 썼다.', move: -2 },
    { title: '노트북 배터리 방전', desc: '저장하지 않은 문서가 날아갔다.', move: -1, credits: -1 },
    { title: '조별과제 조장 당첨', desc: '"이번 조장은 자네가 하게." 다음 턴은 쉰다.', skip: true },
    { title: '재수강 대상 과목 발견', desc: '성적표를 다시 보니 F가 하나 보인다.', move: -3 },
    { title: '수강신청 실패', desc: '정원이 1초 만에 찼다.', move: -1 },
    { title: '복도에서 교수님과 마주침', desc: '"자네, 과제는?" 교수님이 다가온다.', profMove: 2 },
    { title: '발표 순서가 첫 번째', desc: '준비할 시간이 없다. 다음 턴은 쉰다.', skip: true },
    { title: '과제 제출 버튼 오클릭', desc: '빈 파일이 제출되었다.', credits: -3 },
    { title: '과제 마감일 착각', desc: '하루 늦게 제출했다. 2칸 후퇴.', move: -2 },
    { title: '팀플 회의 시간 변경', desc: '연락을 못 봤다. 1칸 후퇴, 학점 -2.', move: -1, credits: -2 },
    { title: 'USB 고장', desc: '발표 자료가 통째로 사라졌다.', credits: -5 },
    { title: '출석 체크 놓침', desc: '뒤늦게 도착했다. 다음 턴은 쉰다.', skip: true },
    { title: '도서관 대출 연체', desc: '연체료를 냈다. 1칸 후퇴, 학점 -3.', move: -1, credits: -3 },
    { title: '발표 자료 날아감', desc: '백업이 없다. 3칸 후퇴, 학점 -2.', move: -3, credits: -2 }
  ]
};

const COMMON_EVENTS = [
  { title: '중간고사 기간', desc: '도서관이 만석이다. 정신이 없다.', move: -1 },
  { title: '축제 주간', desc: '캠퍼스가 들썩인다. 기분이 좋아졌다.', credits: 5 },
  { title: '과제 폭탄', desc: '전공 과제가 한꺼번에 터졌다.', credits: -4 },
  { title: '교수님 학회 출장', desc: '교수님이 3칸 물러난다.', profMove: -3 },
  { title: '학사 공지', desc: '이번 턴 한 번 더 굴린다.', extraRoll: true },
  { title: '장학금 심사', desc: '성적이 좋아 학점 +8.', credits: 8 },
  { title: '폭우', desc: '비를 맞고 1칸 후퇴, 학점 -1.', move: -1, credits: -1 },
  { title: '도서관 연장 개방', desc: '공부가 잘 된다. 학점 +3.', credits: 3 },
  { title: '교수님의 격려', desc: '"자네, 할 수 있네." 학점 +2.', credits: 2 },
  { title: '동아리 박람회', desc: '기분 전환. 학점 +4.', credits: 4 },
  { title: '시험 감독 교체', desc: '교수님이 2칸 다가온다.', profMove: 2 },
  { title: '학점 정정 신청', desc: '1칸 전진, 학점 +2.', move: 1, credits: 2 }
];

const QUIZ_BANK = [
  // 객관식
  { type: 'choice', q: '졸업에 필요한 총 이수 학점은?', options: ['130학점', '140학점', '150학점', '160학점'], answer: 2 },
  { type: 'choice', q: 'F 학점을 피하는 가장 확실한 방법은?', options: ['중도 포기(철회) 기간에 철회한다', '교수님께 이메일을 보낸다', '출석만 채우면 된다', '재수강하면 된다'], answer: 0 },
  { type: 'choice', q: '사자성어 "괄목상대"의 뜻은?', options: ['남을 얕본다', '눈을 비비고 다시 보며 크게 발전한 모습을 이른다', '서로 마주 보기만 한다', '고개를 숙여 인사한다'], answer: 1 },
  { type: 'choice', q: '출석 미달의 일반적인 기준은?', options: ['1회 결석', '수업의 1/3 이상 결석', '수업의 절반 이상 결석', '결석은 상관없다'], answer: 1 },
  { type: 'choice', q: '과제 마감이 내일이다. 가장 현실적인 행동은?', options: ['일단 제출하고 수정한다', '완벽해질 때까지 미룬다', '교수님께 안 냈다고 한다', '과제를 포기한다'], answer: 0 },
  { type: 'choice', q: '교수님이 가장 싫어하는 것은? (넌센스)', options: ['마감 직전의 "이거 맞나요?"', '성실한 출석', '질문 많은 학생', '깔끔한 과제'], answer: 0 },
  { type: 'choice', q: 'A+의 평점은?', options: ['4.0', '4.3', '4.5', '5.0'], answer: 2 },
  { type: 'choice', q: '이번 학기 최고의 공부법은? (넌센스)', options: ['벼락치기', '매일 조금씩', '카페에서 SNS', '족보만 믿기'], answer: 1 },
  { type: 'choice', q: '이 게임에서 3턴마다 발생하는 것은?', options: ['학기 공통 이벤트', '졸업식', '교수님 휴가', '재수강 확정'], answer: 0 },
  { type: 'choice', q: '모서리에서 선택할 수 있는 것은?', options: ['외곽길 / 대각선 지름길', '휴학 / 복학', 'O / X', '참 / 거짓'], answer: 0 },
  { type: 'choice', q: '서울예대 안산캠퍼스가 있는 도시는?', options: ['안산', '서울', '부산', '대전'], answer: 0 },

  // 번호 입력
  { type: 'number', q: '정답 번호를 입력하세요. (1~4)', options: ['130학점', '140학점', '150학점', '160학점'], answer: 3, hint: '힌트: 정답 번호는 3 또는 4입니다.' },
  { type: 'number', q: 'F 학점을 피하는 방법으로 가장 알맞은 번호는?', options: ['중도 포기(철회)', '재수강', '휴학', '졸업유예'], answer: 1, hint: '힌트: 정답 번호는 1 또는 4입니다.' },
  { type: 'number', q: '서울예대의 상징을 고르세요.', options: ['불꽃', '나무', '별', '물결'], answer: 1, hint: '힌트: 정답 번호는 1 또는 3입니다.' },

  // 서술형
  { type: 'short', q: '졸업에 필요한 총 이수 학점은? (숫자만)', answers: ['150', '150학점'], hint: '힌트: 숫자 3자리', explain: '150학점' },
  { type: 'short', q: '서울예술대학교의 상징은? (두 글자)', answers: ['불꽃'], hint: '힌트: 🔥', explain: '불꽃' },
  { type: 'short', q: 'F 학점을 피하려면 중도 ___ 기간에 철회한다. (두 글자)', answers: ['포기', '중도포기'], hint: '힌트: 두 글자', explain: '포기' },
  { type: 'short', q: 'A+의 평점은? (숫자)', answers: ['4.5', '45'], hint: '힌트: 4.5', explain: '4.5' },
  { type: 'short', q: '서울예대 안산캠퍼스가 있는 도시는? (두 글자)', answers: ['안산'], hint: '힌트: 경기도', explain: '안산' },
  { type: 'short', q: '이 게임에서 재수강 3회면? (두 글자)', answers: ['실패', '졸업실패'], hint: '힌트: 졸업...', explain: '실패' },
  { type: 'short', q: '이 게임의 제한 시간은? (초 단위 숫자)', answers: ['150', '150초'], hint: '힌트: 2분 30초', explain: '150초' },
  { type: 'short', q: '윷에서 모가 나오면 몇 칸 이동할까? (숫자)', answers: ['5', '5칸'], hint: '힌트: 가장 큰 수', explain: '5칸' },

  // O/X
  { type: 'ox', q: '졸업 요건은 150학점이다.', answer: true, hint: '힌트: 인트로를 떠올려 보세요.' },
  { type: 'ox', q: '재수강 3회면 졸업 실패다.', answer: true, hint: '힌트: 규칙을 떠올려 보세요.' },
  { type: 'ox', q: '서울예술대학교의 상징은 불꽃이다.', answer: true, hint: '힌트: 발판 모양을 보세요.' },
  { type: 'ox', q: 'F 학점도 졸업 학점에 포함된다.', answer: false, hint: '힌트: F는 이수 학점이 아닙니다.' },
  { type: 'ox', q: '모서리에서는 대각선 지름길을 선택할 수 있다.', answer: true, hint: '힌트: 게임 규칙' },
  { type: 'ox', q: '윷에서 모가 나오면 5칸 이동한다.', answer: true, hint: '힌트: 윷 규칙' },
  { type: 'ox', q: '퀴즈 오답이면 학점이 오른다.', answer: false, hint: '힌트: 오답의 결과' }
];

const PROFESSOR_LINES = [
  '학생, 왜 지각했죠?',
  '이번 과제는 정말 좋았어요.',
  '졸업이 그렇게 쉽지는 않지.',
  '과제 제출 기한은 지켜야지.',
  '자네, 출석은 했나?',
  '이번 학기에는 꼭 졸업하게.',
  '논문은 어디까지 썼나?',
  '수업 시간에 자면 안 되네.',
  '다음엔 더 잘해 보게.',
  '허허, 젊음이 좋군.',
  '학점은 정직하게.',
  '자네 덕분에 연구실이 시끄럽군.',
  '오늘은 왜 이렇게 늦었나?',
  '과제는 혼자 했나?'
];

/* =========================================================
   상태
   ========================================================= */
let playerNode = 0;
let profNode = 0;
let playerOnDiagonal = false;
let credits = START_CREDITS;
let retakes = 0;
let remaining = TIME_LIMIT;
let state = 'intro'; // intro | camera | idle | route | rolling | modal | professor | over
let skipNext = false;
let pendingExtra = false;
let hintActive = false;
let globalTimer = null;
let quizTimerId = null;
let playerTurns = 0;
let professorDelay = PROFESSOR_DELAY;
let profBubbleTimer = null;
let lastProfessorLine = '';

let studentPhoto = null;
let professorPhoto = FALLBACK_PROFESSOR_IMAGE;
let cameraStream = null;
let cameraRunId = 0;

/* =========================================================
   DOM
   ========================================================= */
const tileLayer = document.getElementById('tileLayer');
const studentPiece = document.getElementById('studentPiece');
const professorPiece = document.getElementById('professorPiece');
const rollBtn = document.getElementById('rollBtn');
const turnText = document.getElementById('turnText');
const sticksEl = document.getElementById('sticks');
const logEl = document.getElementById('log');
const overlay = document.getElementById('overlay');
const modalEl = document.getElementById('modal');
const timerEl = document.getElementById('timer');
const timerStat = document.getElementById('timerStat');
const creditsEl = document.getElementById('credits');
const retakesEl = document.getElementById('retakes');
const soundBtn = document.getElementById('soundBtn');

/* =========================================================
   유틸
   ========================================================= */
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const formatTime = (sec) => {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
};

function normalizeAnswer(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[.,!?~'"()[\]{}]/g, '');
}

function isShortCorrect(value, answers) {
  const normalized = normalizeAnswer(value);
  if (!normalized) return false;
  return answers.some((answer) => normalizeAnswer(answer) === normalized);
}

function shakeScreen() {
  const app = document.querySelector('.app');
  if (!app) return;
  app.classList.remove('shake');
  void app.offsetWidth;
  app.classList.add('shake');
  setTimeout(() => app.classList.remove('shake'), 450);
}

function flashBad() {
  const flash = document.createElement('div');
  flash.className = 'bad-flash';
  document.body.appendChild(flash);
  setTimeout(() => flash.remove(), 450);
}

function badImpact() {
  GameAudio.sfx('impact');
  shakeScreen();
  flashBad();
  if (modalEl) {
    modalEl.classList.remove('bad-shake');
    void modalEl.offsetWidth;
    modalEl.classList.add('bad-shake');
  }
}

function effectLines(ev) {
  const lines = [];
  if (ev.credits) lines.push(`학점 ${ev.credits > 0 ? '+' : ''}${ev.credits}`);
  if (ev.move) lines.push(`${Math.abs(ev.move)}칸 ${ev.move > 0 ? '전진' : '후퇴'}`);
  if (ev.skip) lines.push('다음 턴 쉼');
  if (ev.extraRoll) lines.push('한 번 더');
  if (ev.hint) lines.push('다음 퀴즈 힌트');
  if (ev.profMove) lines.push(`교수님 ${Math.abs(ev.profMove)}칸 ${ev.profMove > 0 ? '다가옴' : '물러남'}`);
  return lines;
}

/* =========================================================
   말판 렌더링
   ========================================================= */
function tilePercent(index) {
  const [x, y] = NODE_COORDS[index];
  return { x, y };
}

function buildBoard() {
  tileLayer.innerHTML = '';
  NODE_TYPES.forEach((type, i) => {
    const { x, y } = tilePercent(i);
    const tile = document.createElement('div');
    tile.className = `tile ${type}`;
    tile.dataset.index = String(i);
    tile.style.left = `${x}%`;
    tile.style.top = `${y}%`;

    const emoji = i === 0 ? '🏫' : i === GOAL_NODE ? '🎓' : '';
    tile.innerHTML = `
      <span class="flame" aria-hidden="true"></span>
      ${emoji ? `<span class="tile-emoji">${emoji}</span>` : ''}
    `;

    tileLayer.appendChild(tile);
  });
}

function renderTokens() {
  const player = tilePercent(playerNode);
  const professor = tilePercent(profNode);
  const sameTile = playerNode === profNode;
  const offset = 3.2;

  studentPiece.style.left = `${player.x + (sameTile ? -offset : 0)}%`;
  studentPiece.style.top = `${player.y + (sameTile ? -offset : 0)}%`;
  professorPiece.style.left = `${professor.x + (sameTile ? offset : 0)}%`;
  professorPiece.style.top = `${professor.y + (sameTile ? offset : 0)}%`;

  document.querySelectorAll('.tile.active').forEach((tile) => tile.classList.remove('active'));
  const active = document.querySelector(`.tile[data-index="${playerNode}"]`);
  if (active) active.classList.add('active');

  positionProfBubble();
}

function positionProfBubble() {
  const el = document.getElementById('profBubble');
  if (!el || !el.classList.contains('show')) return;

  const { x, y } = tilePercent(profNode);
  const toLeft = x > 62;
  const below = y < 24;

  el.style.left = `${x + (toLeft ? -7 : 7)}%`;
  el.style.top = `${y + (below ? 7 : -7)}%`;
  el.style.transform = `translate(${toLeft ? '-100%' : '0'}, ${below ? '0' : '-100%'})`;
  el.classList.toggle('left', toLeft);
  el.classList.toggle('below', below);
}

function hideProfessorBubble() {
  if (profBubbleTimer) {
    clearTimeout(profBubbleTimer);
    profBubbleTimer = null;
  }
  const el = document.getElementById('profBubble');
  if (el) el.classList.remove('show');
}

function showProfessorBubble(line) {
  const el = document.getElementById('profBubble');
  if (!el) return;

  el.innerHTML = `
    <div class="prof-bubble-card">
      <img src="${PROFESSOR_IMAGE}" alt="" onerror="this.style.display='none'" />
      <span class="prof-bubble-text">${line}</span>
    </div>
  `;
  el.classList.add('show');
  positionProfBubble();

  if (profBubbleTimer) clearTimeout(profBubbleTimer);
  profBubbleTimer = setTimeout(() => {
    el.classList.remove('show');
    profBubbleTimer = null;
  }, 3800);

  addLog(`교수님: "${line}"`, 'prof');
}

function maybeProfessorBubble() {
  hideProfessorBubble();
  if (Math.random() > 0.38) return;

  let line = pick(PROFESSOR_LINES);
  if (line === lastProfessorLine) {
    line = pick(PROFESSOR_LINES.filter((candidate) => candidate !== lastProfessorLine));
  }
  lastProfessorLine = line;
  showProfessorBubble(line);
}

function setStudentPhoto(dataUrl) {
  studentPhoto = dataUrl;
  const photo = studentPiece.querySelector('.piece-photo');
  if (photo) {
    photo.innerHTML = `<img src="${dataUrl}" alt="학생" onerror="this.src='${FALLBACK_PROFESSOR_IMAGE}'" />`;
  }
}

function setProfessorPhoto(src) {
  professorPhoto = src;
  const photo = professorPiece.querySelector('.piece-photo');
  if (photo) {
    photo.innerHTML = `<img src="${src}" alt="교수님" onerror="this.parentElement.textContent='👨‍🏫'" />`;
  }
}

function loadProfessorImage() {
  const img = new Image();
  img.onload = () => setProfessorPhoto(PROFESSOR_IMAGE);
  img.onerror = () => { /* assets/professor.png가 없으면 기본 SVG 유지 */ };
  img.src = PROFESSOR_IMAGE;
}

function renderSticks(fronts) {
  sticksEl.innerHTML = fronts
    .map(
      (flat) => `
        <span class="stick ${flat ? 'flat' : 'round'}">
          <span class="stick-face">
            <span class="stick-spark">✦</span>
            <span class="stick-eyes"><i class="stick-eye"></i><i class="stick-eye"></i></span>
            <span class="stick-mouth"></span>
            <span class="stick-blush left"></span>
            <span class="stick-blush right"></span>
          </span>
        </span>
      `
    )
    .join('');
}

function updateHUD() {
  timerEl.textContent = formatTime(remaining);
  creditsEl.textContent = `${credits} / ${REQUIRED_CREDITS}`;
  retakesEl.textContent = `${retakes} / ${MAX_RETAKES}`;
  timerStat.classList.toggle('warning', remaining <= 30);
}

function updateControls() {
  rollBtn.disabled = state !== 'idle';
  rollBtn.textContent = state === 'idle' && skipNext ? '턴 넘기기' : '윷 던지기';
}

function updateTurnText() {
  const messages = {
    intro: '준비 중...',
    camera: '카메라 준비 중...',
    idle: skipNext
      ? '이번 턴은 휴식입니다. 버튼을 눌러 넘어가세요.'
      : '당신의 차례입니다. 윷을 던지세요.',
    route: '이동 경로를 선택하세요.',
    rolling: '윷을 던지는 중...',
    modal: '이벤트 확인 중...',
    professor: '교수님이 가장 가까운 길로 다가옵니다...',
    over: '게임 종료'
  };
  turnText.textContent = messages[state] || '';
}

function addLog(text, type = 'system') {
  const item = document.createElement('div');
  item.className = `log-item ${type}`;
  item.textContent = text;
  logEl.appendChild(item);
  while (logEl.children.length > 40) {
    logEl.removeChild(logEl.firstChild);
  }
  logEl.scrollTop = logEl.scrollHeight;
}

/* =========================================================
   타이머
   ========================================================= */
function startTimer() {
  clearInterval(globalTimer);
  globalTimer = setInterval(() => {
    if (state === 'over') return;
    remaining -= 1;
    updateHUD();
    if (remaining <= 0) {
      remaining = 0;
      updateHUD();
      finishGame('timeout');
    }
  }, 1000);
}

/* =========================================================
   윷
   ========================================================= */
function rollYut() {
  const fronts = [0, 0, 0, 0].map(() => Math.random() < 0.5);
  const count = fronts.filter(Boolean).length;
  const table = [
    { name: '모', steps: 5, extra: true },
    { name: '도', steps: 1, extra: false },
    { name: '개', steps: 2, extra: false },
    { name: '걸', steps: 3, extra: false },
    { name: '윷', steps: 4, extra: true }
  ];
  return { ...table[count], fronts };
}

async function animateRoll() {
  for (let i = 0; i < 8; i += 1) {
    renderSticks([0, 0, 0, 0].map(() => Math.random() < 0.5));
    await sleep(65);
  }
  const result = rollYut();
  renderSticks(result.fronts);
  await sleep(300);
  return result;
}

/* =========================================================
   이동
   ========================================================= */
function nextPlayerNode() {
  if (playerOnDiagonal) return NEXT_DIAG[playerNode] ?? GOAL_NODE;
  return (playerNode + 1) % OUTER_COUNT;
}

async function movePlayer(steps) {
  if (!steps) return;
  const dir = Math.sign(steps);

  for (let i = 0; i < Math.abs(steps); i += 1) {
    if (state === 'over') return;
    if (playerNode === GOAL_NODE) break;

    playerNode = dir > 0 ? nextPlayerNode() : prevNode(playerNode);
    playerOnDiagonal = playerNode >= 20 && playerNode <= 27;

    renderTokens();
    await sleep(STEP_MS);
  }
}

async function advanceProfessor(steps) {
  const path = shortestPath(profNode, playerNode);
  if (path.length <= 1) return;

  // 이벤트로 다가오는 것은 즉시 잡지 않고 한 칸 앞에서 멈춘다.
  const max = Math.min(steps, Math.max(0, path.length - 2));
  for (let i = 1; i <= max; i += 1) {
    profNode = path[i];
    renderTokens();
    await sleep(STEP_MS);
  }
}

async function retreatProfessor(steps) {
  for (let i = 0; i < steps; i += 1) {
    const dist = distancesFrom(playerNode);
    const current = dist[profNode];
    let best = profNode;
    let bestDist = current;

    ADJ[profNode].forEach((next) => {
      if (dist[next] > bestDist) {
        best = next;
        bestDist = dist[next];
      }
    });

    if (best === profNode) break;
    profNode = best;
    renderTokens();
    await sleep(STEP_MS);
  }
}

/* =========================================================
   졸업식 도착 처리
   ========================================================= */
async function resolveGoal() {
  if (playerNode !== GOAL_NODE) return false;

  renderTokens();
  await sleep(300);

  if (credits >= REQUIRED_CREDITS) {
    finishGame('graduate');
    return true;
  }

  retakes += 1;
  GameAudio.sfx('goal-fail');
  shakeScreen();
  flashBad();
  updateHUD();
  addLog(
    `졸업 요건 미달 (${credits}/${REQUIRED_CREDITS}). 첫 칸으로 돌아갑니다. 재수강 ${retakes}/${MAX_RETAKES}`,
    'bad'
  );

  if (retakes >= MAX_RETAKES) {
    finishGame('retake');
    return true;
  }

  await showSimpleModal({
    tag: 'bad',
    tagText: '📄 요건 미달',
    title: '졸업 요건 미달',
    desc: `졸업식에 도착했지만 ${credits}/${REQUIRED_CREDITS}학점입니다.\n첫 칸(입학)으로 돌아가 다시 달립니다.\n재수강 카운트: ${retakes}/${MAX_RETAKES}`,
    button: '다시 달리기'
  });

  playerNode = 0;
  playerOnDiagonal = false;
  renderTokens();
  addLog('입학 칸으로 이동했습니다. 다시 졸업식을 향해 출발!', 'system');
  return false;
}

/* =========================================================
   경로 선택 (모서리)
   ========================================================= */
function needsRouteChoice() {
  return !playerOnDiagonal && isCorner(playerNode);
}

function chooseRoute() {
  return new Promise((resolve) => {
    state = 'route';
    updateControls();
    updateTurnText();

    overlay.classList.remove('hidden');
    modalEl.innerHTML = `
      <div class="modal-tag common">🧭 모서리</div>
      <h2>이동 경로 선택</h2>
      <p>모서리에 도착했습니다. 이번 턴의 경로를 고르세요.</p>
      <div class="route-options">
        <button class="route-btn" id="outerRouteBtn" type="button">
          <strong>외곽길</strong>
          <span>이벤트와 학점을 더 챙기지만 멀리 돌아갑니다.</span>
        </button>
        <button class="route-btn" id="diagRouteBtn" type="button">
          <strong>대각선 지름길</strong>
          <span>졸업식까지 3칸. 이벤트가 적습니다.</span>
        </button>
      </div>
    `;

    document.getElementById('outerRouteBtn').onclick = () => {
      GameAudio.sfx('click');
      overlay.classList.add('hidden');
      playerOnDiagonal = false;
      state = 'idle';
      updateControls();
      updateTurnText();
      addLog('외곽길을 선택했습니다.', 'system');
      resolve('outer');
    };

    document.getElementById('diagRouteBtn').onclick = () => {
      GameAudio.sfx('click');
      overlay.classList.add('hidden');
      playerOnDiagonal = true;
      state = 'idle';
      updateControls();
      updateTurnText();
      addLog('대각선 지름길을 선택했습니다. 졸업식까지 3칸!', 'system');
      resolve('diag');
    };
  });
}

/* =========================================================
   학기 공통 이벤트
   ========================================================= */
async function triggerCommonEvent() {
  const ev = pick(COMMON_EVENTS);
  GameAudio.sfx('common');
  state = 'modal';
  updateControls();
  updateTurnText();

  const lines = effectLines(ev);
  overlay.classList.remove('hidden');
  modalEl.innerHTML = `
    <div class="modal-tag common">📢 학기 이벤트</div>
    <h2>${ev.title}</h2>
    <p>${ev.desc}</p>
    <p class="effect">${lines.length ? lines.join(' · ') : '특별한 변화 없음'}</p>
    <button class="btn primary" id="commonBtn" type="button">확인</button>
  `;

  await new Promise((resolve) => {
    document.getElementById('commonBtn').onclick = async () => {
      overlay.classList.add('hidden');
      await applyCommonEffects(ev);
      resolve();
    };
  });
}

async function applyCommonEffects(ev) {
  if (ev.credits) credits = Math.max(0, credits + ev.credits);
  if (ev.profMove > 0) await advanceProfessor(ev.profMove);
  else if (ev.profMove < 0) await retreatProfessor(-ev.profMove);
  if (ev.extraRoll) pendingExtra = true;

  updateHUD();
  renderTokens();

  if (ev.move) {
    await movePlayer(ev.move);
    if (playerNode === GOAL_NODE) await resolveGoal();
  }

  const lines = effectLines(ev);
  addLog(`[학기 이벤트] ${ev.title}${lines.length ? ` — ${lines.join(', ')}` : ''}`, 'system');
}

/* =========================================================
   플레이어 턴
   ========================================================= */
async function handlePlayerRoll() {
  if (state !== 'idle') return;

  if (skipNext) {
    skipNext = false;
    updateControls();
    addLog('이번 턴은 쉬어갑니다. (과제와 발표에 치임...)', 'bad');
    await professorTurn();
    return;
  }

  playerTurns += 1;
  if (playerTurns % COMMON_EVERY === 0) {
    await triggerCommonEvent();
    if (state === 'over') return;
    if (playerNode === GOAL_NODE) {
      if (await resolveGoal()) return;
    }
  }

  if (needsRouteChoice()) {
    await chooseRoute();
    if (state === 'over') return;
  }

  state = 'rolling';
  updateControls();
  updateTurnText();
  GameAudio.sfx('roll');

  const result = await animateRoll();
  if (state === 'over') return;

  credits += result.steps;
  updateHUD();
  addLog(`나: ${result.name} — ${result.steps}칸, 학점 +${result.steps}`, 'player');
  if (result.extra) pendingExtra = true;

  await movePlayer(result.steps);
  if (state === 'over') return;
  if (await resolveGoal()) return;

  await handleLanding();
  if (state === 'over') return;

  if (pendingExtra) {
    pendingExtra = false;
    addLog('윷/모! 한 번 더 던집니다.', 'luck');
    state = 'idle';
    updateControls();
    updateTurnText();
    return;
  }

  await professorTurn();
}

/* =========================================================
   발판 이벤트
   ========================================================= */
async function handleLanding() {
  const type = NODE_TYPES[playerNode];
  if (!type || type === 'start' || type === 'goal') return;

  if (type === 'quiz') {
    GameAudio.sfx('land-quiz');
    await openQuiz();
    return;
  }

  GameAudio.sfx(`land-${type}`);
  const ev = pick(EVENTS[type]);
  await openEvent(type, ev);
}

function openEvent(type, ev) {
  return new Promise((resolve) => {
    state = 'modal';
    updateControls();
    updateTurnText();

    const meta = TILE_META[type];
    const lines = effectLines(ev);

    overlay.classList.remove('hidden');
    modalEl.innerHTML = `
      <div class="modal-tag ${type}">${meta.icon} ${meta.label}</div>
      <h2>${ev.title}</h2>
      <p>${ev.desc}</p>
      <p class="effect">${lines.length ? lines.join(' · ') : '특별한 변화 없음'}</p>
      <button class="btn primary" id="modalBtn" type="button">확인</button>
    `;

    if (type === 'bad') badImpact();

    document.getElementById('modalBtn').onclick = async () => {
      overlay.classList.add('hidden');
      await applyEffects(ev, type);
      resolve();
    };
  });
}

async function applyEffects(ev, type) {
  if (ev.credits) credits = Math.max(0, credits + ev.credits);
  if (ev.skip) skipNext = true;
  if (ev.hint) hintActive = true;
  if (ev.extraRoll) pendingExtra = true;

  if (ev.profMove > 0) await advanceProfessor(ev.profMove);
  else if (ev.profMove < 0) await retreatProfessor(-ev.profMove);

  updateHUD();
  renderTokens();

  if (ev.move) {
    await movePlayer(ev.move);
    if (await resolveGoal()) return;
  }

  const lines = effectLines(ev);
  addLog(`${ev.title}${lines.length ? ` — ${lines.join(', ')}` : ''}`, type);
}

/* =========================================================
   퀴즈
   ========================================================= */
function openQuiz() {
  return new Promise((resolve) => {
    state = 'modal';
    updateControls();
    updateTurnText();

    const quiz = pick(QUIZ_BANK);
    const typeLabels = { choice: '객관식', number: '번호 입력', short: '서술형', ox: 'O/X' };
    const typeLabel = typeLabels[quiz.type] || '퀴즈';
    const useHint = hintActive;
    hintActive = false;

    let answered = false;
    let left = quiz.type === 'short' ? 12 : quiz.type === 'number' ? 11 : QUIZ_TIME;
    let hidden = -1;
    if (useHint && quiz.type === 'choice') {
      const wrongIndexes = quiz.options.map((_, i) => i).filter((i) => i !== quiz.answer);
      hidden = pick(wrongIndexes);
    }

    overlay.classList.remove('hidden');
    modalEl.innerHTML = `
      <div class="modal-tag quiz">❓ 퀴즈 · ${typeLabel}</div>
      <h2 class="quiz-question">${quiz.q}</h2>
      <p class="quiz-timer" id="quizTimer">${left}초</p>
      ${useHint && quiz.type !== 'choice' ? `<p class="quiz-hint">${quiz.hint || '힌트: 문제를 잘 읽어보세요.'}</p>` : ''}
      <div id="quizArea"></div>
      <p class="quiz-result" id="quizResult"></p>
    `;

    const area = document.getElementById('quizArea');
    const timerEl = document.getElementById('quizTimer');
    const resultEl = document.getElementById('quizResult');

    if (quiz.type === 'choice') {
      area.classList.add('options');
      quiz.options.forEach((opt, i) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'option';
        button.textContent = `${i + 1}. ${opt}`;
        if (i === hidden) {
          button.classList.add('hidden-option');
          button.disabled = true;
        }
        button.onclick = () => submitAnswer(i);
        area.appendChild(button);
      });
    } else if (quiz.type === 'number') {
      const list = document.createElement('ol');
      list.className = 'quiz-number-list';
      quiz.options.forEach((opt) => {
        const li = document.createElement('li');
        li.textContent = opt;
        list.appendChild(li);
      });
      area.appendChild(list);

      const row = document.createElement('div');
      row.className = 'quiz-input-row';
      row.innerHTML = `
        <input id="quizInput" class="quiz-input" type="number" min="1" max="${quiz.options.length}" inputmode="numeric" placeholder="정답 번호" />
        <button id="quizSubmit" class="btn primary quiz-submit" type="button">제출</button>
      `;
      area.appendChild(row);

      const input = document.getElementById('quizInput');
      const submit = document.getElementById('quizSubmit');
      submit.onclick = () => submitAnswer(input.value);
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') submitAnswer(input.value);
      });
      setTimeout(() => input.focus(), 50);
    } else if (quiz.type === 'short') {
      const row = document.createElement('div');
      row.className = 'quiz-input-row';
      row.innerHTML = `
        <input id="quizInput" class="quiz-input" type="text" maxlength="30" autocomplete="off" placeholder="정답을 입력하세요" />
        <button id="quizSubmit" class="btn primary quiz-submit" type="button">제출</button>
      `;
      area.appendChild(row);

      const input = document.getElementById('quizInput');
      const submit = document.getElementById('quizSubmit');
      submit.onclick = () => submitAnswer(input.value);
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') submitAnswer(input.value);
      });
      setTimeout(() => input.focus(), 50);
    } else {
      const row = document.createElement('div');
      row.className = 'ox-row';
      [true, false].forEach((value) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'ox-btn';
        button.textContent = value ? 'O' : 'X';
        button.dataset.value = value ? 'O' : 'X';
        button.onclick = () => submitAnswer(value);
        row.appendChild(button);
      });
      area.appendChild(row);
    }

    quizTimerId = setInterval(() => {
      left -= 1;
      timerEl.textContent = `${left}초`;
      if (left <= 0) {
        clearInterval(quizTimerId);
        quizTimerId = null;
        submitAnswer(null);
      }
    }, 1000);

    function submitAnswer(value) {
      if (answered) return;
      answered = true;
      if (quizTimerId) {
        clearInterval(quizTimerId);
        quizTimerId = null;
      }

      let correct = false;
      let answerText = '';

      if (quiz.type === 'choice') {
        correct = value === quiz.answer;
        answerText = `${quiz.answer + 1}. ${quiz.options[quiz.answer]}`;
        [...area.children].forEach((button, i) => {
          button.disabled = true;
          if (i === quiz.answer) button.classList.add('correct');
          else if (i === value) button.classList.add('wrong');
        });
      } else if (quiz.type === 'number') {
        correct = Number(value) === quiz.answer;
        answerText = `${quiz.answer}. ${quiz.options[quiz.answer - 1]}`;
        const input = document.getElementById('quizInput');
        const submit = document.getElementById('quizSubmit');
        if (input) {
          input.disabled = true;
          input.classList.add(correct ? 'correct' : 'wrong');
        }
        if (submit) submit.disabled = true;
      } else if (quiz.type === 'short') {
        correct = isShortCorrect(value, quiz.answers);
        answerText = quiz.explain || quiz.answers[0];
        const input = document.getElementById('quizInput');
        const submit = document.getElementById('quizSubmit');
        if (input) {
          input.disabled = true;
          input.classList.add(correct ? 'correct' : 'wrong');
        }
        if (submit) submit.disabled = true;
      } else {
        correct = value === quiz.answer;
        answerText = quiz.answer ? 'O' : 'X';
        const submitted = value === true ? 'O' : value === false ? 'X' : null;
        [...area.querySelectorAll('.ox-btn')].forEach((button) => {
          button.disabled = true;
          if ((button.dataset.value === 'O') === quiz.answer) button.classList.add('correct');
          else if (submitted && button.dataset.value === submitted) button.classList.add('wrong');
        });
      }

      GameAudio.sfx(correct ? 'quiz-good' : 'quiz-bad');
      if (correct) {
        resultEl.textContent = '정답! 학점 +10, 2칸 전진';
        resultEl.className = 'quiz-result good';
      } else {
        resultEl.textContent = `오답... 1칸 후퇴\n정답: ${answerText}`;
        resultEl.className = 'quiz-result bad';
      }

      const next = document.createElement('button');
      next.type = 'button';
      next.className = 'btn primary';
      next.textContent = '계속';
      next.onclick = async () => {
        overlay.classList.add('hidden');
        if (correct) {
          credits += 10;
          updateHUD();
          await movePlayer(2);
        } else {
          await movePlayer(-1);
        }
        addLog(
          `퀴즈(${typeLabel}) ${correct ? '정답' : '오답'} — ${correct ? '학점 +10, 2칸 전진' : '1칸 후퇴'}`,
          correct ? 'luck' : 'bad'
        );
        await resolveGoal();
        resolve();
      };
      modalEl.appendChild(next);
    }
  });
}

/* =========================================================
   교수님 턴
   ========================================================= */
async function professorTurn() {
  if (state === 'over') return;

  state = 'professor';
  updateControls();
  updateTurnText();

  if (professorDelay > 0) {
    professorDelay -= 1;
    addLog('교수님이 서류를 챙기느라 아직 움직이지 않습니다. (다음 턴부터 추격)', 'prof');
    await sleep(600);
    state = 'idle';
    updateControls();
    updateTurnText();
    return;
  }

  await sleep(450);
  if (state === 'over') return;

  const result = await animateRoll();
  if (state === 'over') return;

  const steps = result.steps + PROFESSOR_BONUS;
  addLog(`교수님: ${result.name} — ${steps}칸, 가장 가까운 길로 추격`, 'prof');
  maybeProfessorBubble();

  let caught = false;

  if (profNode === playerNode) {
    caught = true;
  } else {
    const path = shortestPath(profNode, playerNode);
    const max = Math.min(steps, path.length - 1);
    for (let i = 1; i <= max; i += 1) {
      if (state === 'over') return;
      profNode = path[i];
      renderTokens();
      await sleep(STEP_MS);
      if (profNode === playerNode) {
        caught = true;
        break;
      }
    }
  }

  if (caught) {
    await handleCaught();
    if (state === 'over') return;
  }

  state = 'idle';
  updateControls();
  updateTurnText();
}

async function handleCaught() {
  retakes += 1;
  GameAudio.sfx('catch');
  shakeScreen();
  flashBad();
  updateHUD();
  await movePlayer(-2);

  // 잡힌 뒤 바로 또 잡히지 않도록 학생이 지나온 길 기준 5칸 뒤로 보낸다.
  let away = playerNode;
  for (let i = 0; i < 5; i += 1) away = prevNode(away);
  profNode = away;
  if (profNode === playerNode) profNode = 5;

  renderTokens();
  addLog(`교수님이 따라잡았습니다! 2칸 후퇴, 재수강 ${retakes}/${MAX_RETAKES}`, 'bad');

  if (retakes >= MAX_RETAKES) {
    finishGame('retake');
    return;
  }

  await showSimpleModal({
    tag: 'bad',
    tagText: '⚠️ 재수강',
    title: '교수님이 따라잡았습니다!',
    desc: `"자네, 졸업 요건 확인해 보게."\n2칸 후퇴하고 재수강 카운트가 1 늘었습니다. (${retakes}/${MAX_RETAKES})`,
    button: '정신 차리기'
  });
}

function showSimpleModal({ tag, tagText, title, desc, button }) {
  return new Promise((resolve) => {
    const prevState = state;
    state = 'modal';
    updateControls();
    updateTurnText();

    overlay.classList.remove('hidden');
    modalEl.innerHTML = `
      <div class="modal-tag ${tag}">${tagText}</div>
      <h2>${title}</h2>
      <p class="pre">${desc}</p>
      <button class="btn primary" id="modalBtn" type="button">${button}</button>
    `;

    if (tag === 'bad') {
      modalEl.classList.remove('bad-shake');
      void modalEl.offsetWidth;
      modalEl.classList.add('bad-shake');
    }

    document.getElementById('modalBtn').onclick = () => {
      overlay.classList.add('hidden');
      state = prevState;
      resolve();
    };
  });
}

/* =========================================================
   카메라 (학생 얼굴 촬영)
   ========================================================= */
function startCameraFlow() {
  const runId = ++cameraRunId;
  state = 'camera';
  updateControls();
  updateTurnText();

  overlay.classList.remove('hidden');
  modalEl.innerHTML = `
    <div class="modal-tag start">📷 학생 얼굴</div>
    <h2>학생 얼굴 촬영</h2>
    <p>카메라를 준비합니다. 3초 후 자동으로 촬영됩니다.</p>
    <div class="camera-box">
      <video id="cameraVideo" autoplay playsinline muted></video>
      <div id="cameraCountdown" class="camera-countdown"></div>
    </div>
    <p class="camera-status" id="cameraStatus">카메라 권한을 허용해 주세요.</p>
    <div class="modal-actions">
      <button class="btn ghost" id="skipCamBtn" type="button">카메라 없이 시작</button>
    </div>
  `;

  const video = document.getElementById('cameraVideo');
  const countdownEl = document.getElementById('cameraCountdown');
  const statusEl = document.getElementById('cameraStatus');
  const skipBtn = document.getElementById('skipCamBtn');

  skipBtn.onclick = () => {
    cameraRunId += 1;
    stopCamera();
    startGame();
  };

  prepareCamera(runId, video, countdownEl, statusEl);
}

async function prepareCamera(runId, video, countdownEl, statusEl) {
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('이 브라우저에서는 카메라를 사용할 수 없습니다.');
    }

    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 640 } },
      audio: false
    });

    if (runId !== cameraRunId) {
      stopCamera();
      return;
    }

    video.srcObject = cameraStream;
    await video.play();
    if (runId !== cameraRunId) {
      stopCamera();
      return;
    }

    statusEl.textContent = '3초 후 자동 촬영합니다.';
    for (let n = 3; n > 0; n -= 1) {
      if (runId !== cameraRunId) {
        stopCamera();
        return;
      }
      countdownEl.textContent = String(n);
      await sleep(1000);
    }

    if (runId !== cameraRunId) {
      stopCamera();
      return;
    }

    countdownEl.textContent = '찰칵!';
    await sleep(280);
    if (!video.videoWidth) await sleep(400);

    const dataUrl = captureFromVideo(video);
    stopCamera();
    if (runId !== cameraRunId) return;
    showCapturedPreview(dataUrl);
  } catch (error) {
    stopCamera();
    if (runId !== cameraRunId) return;
    showCameraError(error);
  }
}

function captureFromVideo(video) {
  const size = Math.min(video.videoWidth || 480, video.videoHeight || 480);
  const out = 480;
  const canvas = document.createElement('canvas');
  canvas.width = out;
  canvas.height = out;
  const ctx = canvas.getContext('2d');
  const sx = ((video.videoWidth || size) - size) / 2;
  const sy = ((video.videoHeight || size) - size) / 2;

  ctx.translate(out, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, sx, sy, size, size, 0, 0, out, out);
  return canvas.toDataURL('image/jpeg', 0.9);
}

function showCapturedPreview(dataUrl) {
  modalEl.innerHTML = `
    <div class="modal-tag start">📷 촬영 완료</div>
    <h2>이 얼굴로 시작할까요?</h2>
    <img class="captured-preview" src="${dataUrl}" alt="촬영된 학생 얼굴" />
    <p class="hint">촬영한 사진은 이 브라우저 안에서만 사용됩니다.</p>
    <div class="modal-actions">
      <button class="btn primary" id="useFaceBtn" type="button">이 얼굴로 시작</button>
      <button class="btn ghost" id="retakeBtn" type="button">다시 찍기</button>
    </div>
  `;

  document.getElementById('useFaceBtn').onclick = () => {
    setStudentPhoto(dataUrl);
    startGame();
  };
  document.getElementById('retakeBtn').onclick = () => startCameraFlow();
}

function showCameraError(error) {
  modalEl.innerHTML = `
    <div class="modal-tag bad">📷 카메라 오류</div>
    <h2>카메라를 사용할 수 없습니다</h2>
    <p>${error && error.message ? error.message : '권한이 거부되었거나 카메라가 없습니다.'}</p>
    <p class="hint">카메라 없이 이모지 학생 말로 시작할 수 있습니다.</p>
    <div class="modal-actions">
      <button class="btn primary" id="emojiStartBtn" type="button">이모지로 시작</button>
      <button class="btn ghost" id="retryCamBtn" type="button">다시 시도</button>
    </div>
  `;

  document.getElementById('emojiStartBtn').onclick = () => startGame();
  document.getElementById('retryCamBtn').onclick = () => startCameraFlow();
}

function stopCamera() {
  if (cameraStream) {
    cameraStream.getTracks().forEach((track) => track.stop());
    cameraStream = null;
  }
}

/* =========================================================
   게임 시작 / 종료
   ========================================================= */
function startGame() {
  cameraRunId += 1;
  stopCamera();
  hideProfessorBubble();
  overlay.classList.add('hidden');
  state = 'idle';
  updateControls();
  updateTurnText();
  renderTokens();
  startTimer();
  logEl.innerHTML = '';
  GameAudio.init();
  if (GameAudio.isEnabled()) GameAudio.startBGM();
  GameAudio.sfx('start');
  addLog('졸업까지 2분 30초. 윷 결과만큼 학점도 쌓입니다!', 'system');
}

function finishGame(reason) {
  if (state === 'over') return;
  state = 'over';

  clearInterval(globalTimer);
  globalTimer = null;
  if (quizTimerId) {
    clearInterval(quizTimerId);
    quizTimerId = null;
  }
  stopCamera();
  hideProfessorBubble();
  GameAudio.stopBGM();

  updateHUD();
  updateControls();
  updateTurnText();
  renderTokens();

  if (reason === 'graduate') {
    GameAudio.sfx('win');
    showEndModal(reason);
    return;
  }

  GameAudio.sfx('fail');
  overlay.classList.add('hidden');
  FailureCinematic.play({
    studentPhoto: studentPhoto || PROFESSOR_IMAGE,
    professorPhoto: PROFESSOR_IMAGE,
    onDone: () => showEndModal(reason)
  });
}

function showEndModal(reason) {
  updateHUD();
  updateControls();
  updateTurnText();
  renderTokens();

  let tag = 'bad';
  let tagText = '🏁 종료';
  let title = '';
  let desc = '';

  if (reason === 'graduate') {
    if (credits >= REQUIRED_CREDITS) {
      tag = 'goal';
      tagText = '🎓 졸업';
      title = '졸업 성공!';
      desc = `축하합니다! ${credits}학점으로 졸업 요건을 채우고 무사히 졸업했습니다.\n교수님의 추격을 뿌리치고 졸업장을 손에 넣었습니다.`;
    } else {
      tag = 'bad';
      tagText = '📄 졸업 유예';
      title = '졸업 유예';
      desc = `졸업식에는 도착했지만 ${credits}/${REQUIRED_CREDITS}학점.\n한 학기 학비 500만원을 내고 다시 다니게 됩니다.`;
    }
  } else if (reason === 'timeout') {
    tag = 'bad';
    tagText = '⏰ 시간 초과';
    title = '시간 초과';
    desc = '2분 30초가 지났습니다.\n한 학기 학비 500만원을 내고 다시 다니게 됩니다.';
  } else {
    tag = 'bad';
    tagText = '📚 재수강 3회';
    title = '졸업 실패';
    desc = '재수강 카운트가 3회에 도달했습니다.\n한 학기 학비 500만원을 내고 다시 다니게 됩니다.';
  }

  overlay.classList.remove('hidden');
  modalEl.innerHTML = `
    <div class="modal-tag ${tag}">${tagText}</div>
    <h2>${title}</h2>
    <p class="pre">${desc}</p>
    <div class="end-stats">
      <div><span>최종 학점</span><strong>${credits} / ${REQUIRED_CREDITS}</strong></div>
      <div><span>재수강</span><strong>${retakes} / ${MAX_RETAKES}</strong></div>
      <div><span>남은 시간</span><strong>${formatTime(remaining)}</strong></div>
    </div>
    <div class="modal-actions">
      <button class="btn primary" id="restartBtn" type="button">다시 도전하기</button>
      ${reason !== 'graduate' ? '<button class="btn ghost" id="replayEndingBtn" type="button">교수님 영상 다시 보기</button>' : ''}
    </div>
  `;
  document.getElementById('restartBtn').onclick = () => location.reload();

  if (reason !== 'graduate') {
    document.getElementById('replayEndingBtn').onclick = () => {
      overlay.classList.add('hidden');
      FailureCinematic.play({
        studentPhoto: studentPhoto || PROFESSOR_IMAGE,
        professorPhoto: PROFESSOR_IMAGE,
        onDone: () => showEndModal(reason)
      });
    };
  }
}

/* =========================================================
   인트로
   ========================================================= */
function showIntro() {
  overlay.classList.remove('hidden');
  modalEl.innerHTML = `
    <div class="modal-tag start">🔥 서울예술대학교 · 4학년 2학기</div>
    <h2>졸업까지 2분 30초</h2>
    <p>졸업까지 <strong>50학점</strong>이 남았습니다. 오늘이 마지막 기회입니다.</p>
    <ul class="rules">
      <li>29칸 정사각형 윷판을 돌아 <strong>가운데 졸업식</strong>에 도착하세요.</li>
      <li>윷 결과만큼 <strong>학점도 추가</strong>로 쌓입니다. (도 +1 ~ 모 +5)</li>
      <li>모서리에서는 <strong>외곽길 / 대각선 지름길</strong>을 선택할 수 있습니다.</li>
      <li><strong>3턴마다 학기 공통 이벤트</strong>가 발생합니다.</li>
      <li>퀴즈는 <strong>객관식 · 번호 입력 · 서술형 · O/X</strong>로 출제됩니다.</li>
      <li>졸업식에서 <strong>150학점</strong> 이상이면 졸업, 미만이면 첫 칸으로 돌아갑니다.</li>
      <li>발판 색은 <strong>서울예대 학부 색</strong>을 따릅니다. (공연·디자인·문예·영상)</li>
      <li>교수님 추격! 재수강 3회 또는 시간 초과 시 실패.</li>
    </ul>
    <div class="modal-actions">
      <button class="btn primary" id="startBtn" type="button">촬영하고 시작</button>
      <button class="btn ghost" id="skipBtn" type="button">카메라 없이 시작</button>
    </div>
  `;

  document.getElementById('startBtn').onclick = () => startCameraFlow();
  document.getElementById('skipBtn').onclick = () => startGame();
}

/* =========================================================
   초기화
   ========================================================= */
buildBoard();
setProfessorPhoto(FALLBACK_PROFESSOR_IMAGE);
loadProfessorImage();
renderSticks([true, false, true, false]);
renderTokens();
updateHUD();
updateControls();
updateTurnText();
showIntro();

rollBtn.addEventListener('click', handlePlayerRoll);

soundBtn.addEventListener('click', () => {
  const on = GameAudio.toggle();
  soundBtn.textContent = on ? '🔊' : '🔇';
  if (on) {
    GameAudio.sfx('click');
    if (!['intro', 'camera', 'over'].includes(state)) GameAudio.startBGM();
  }
});

document.addEventListener('keydown', (event) => {
  if ((event.code === 'Space' || event.key === 'Enter') && state === 'idle') {
    event.preventDefault();
    handlePlayerRoll();
  }
});
