/* Per-player memory shards: each player answers the same 3 questions independently. */
(function () {
  const MG = (window.MG = window.MG || {});

  const DATA = [
    {
      id: 0,
      label: '좋아했던 것',
      glyph: '✿',
      pos: { x: 0.33, y: 0.72 },
      kicker: '첫 번째 기억',
      title: '내가 좋아했던 것',
      question: '어린 시절, 당신이 가장 좋아했던 것은 무엇이었나요?',
      placeholder: '예: 딸기 우유, 낡은 그림책, 비 오는 날의 냄새…',
      desc: '좋아하는 마음은 사라지지 않는다. 다만 잠시 잊혔을 뿐이다.',
      line: '“좋아하는 것들을 떠올리는 순간, 나의 윤곽이 조금씩 돌아온다.”',
    },
    {
      id: 1,
      label: '꿈꾸던 미래',
      glyph: '❀',
      pos: { x: 0.56, y: 0.31 },
      kicker: '두 번째 기억',
      title: '내가 꿈꾸던 미래',
      question: '어릴 적, 당신이 꿈꾸던 미래는 어떤 모습이었나요?',
      placeholder: '예: 바다가 보이는 집, 사람을 돕는 일, 그림을 그리는 삶…',
      desc: '아직 도착하지 않았을 뿐, 꿈은 사라진 것이 아니다.',
      line: '“내가 그려 본 장면은 아직 나를 기다리고 있다.”',
    },
    {
      id: 2,
      label: '행복했던 순간',
      glyph: '✦',
      pos: { x: 0.75, y: 0.7 },
      kicker: '세 번째 기억',
      title: '가장 행복했던 순간',
      question: '당신이 가장 행복했던 순간은 언제였나요?',
      placeholder: '예: 할머니와 걷던 골목, 친구와 웃던 밤, 처음 해낸 일…',
      desc: '그 온도는 여전히 손끝에 남아 있다.',
      line: '“행복했던 순간은 나를 나답게 만든 증거다.”',
    },
  ];

  const PLAYERS = ['a', 'b'];
  let states = { a: ['unfound', 'unfound', 'unfound'], b: ['unfound', 'unfound', 'unfound'] };
  let answers = { a: ['', '', ''], b: ['', '', ''] };
  let lockedUntil = { a: [0, 0, 0], b: [0, 0, 0] };

  function reset() {
    states = { a: ['unfound', 'unfound', 'unfound'], b: ['unfound', 'unfound', 'unfound'] };
    answers = { a: ['', '', ''], b: ['', '', ''] };
    lockedUntil = { a: [0, 0, 0], b: [0, 0, 0] };
  }

  function canCollect(player, index) {
    if (!states[player] || index < 0 || index >= 3) return false;
    return states[player][index] !== 'found' && Date.now() >= lockedUntil[player][index];
  }

  function stateOf(player, index) {
    return states[player] ? states[player][index] : 'unfound';
  }

  function collect(player, index) {
    if (!states[player] || index < 0 || index >= 3) return false;
    if (states[player][index] === 'found') return false;
    states[player][index] = 'found';
    return true;
  }

  function setAnswer(player, index, text) {
    if (!answers[player] || index < 0 || index >= 3) return;
    answers[player][index] = String(text || '').trim().slice(0, 80);
  }

  function getAnswer(player, index) {
    return answers[player] ? answers[player][index] || '' : '';
  }

  function loseOne(player) {
    if (!states[player]) return null;
    const found = states[player]
      .map((state, index) => (state === 'found' ? index : -1))
      .filter((index) => index >= 0);
    if (!found.length) return null;
    const pick = found[(Math.random() * found.length) | 0];
    states[player][pick] = 'lost';
    lockedUntil[player][pick] = Date.now() + 4000;
    return DATA[pick];
  }

  function count(player) {
    return states[player] ? states[player].filter((state) => state === 'found').length : 0;
  }

  function lostCount(player) {
    return states[player] ? states[player].filter((state) => state === 'lost').length : 0;
  }

  function allAnswered(player) {
    return count(player) >= 3;
  }

  function totalCount() {
    return count('a') + count('b');
  }

  MG.Memory = {
    data: DATA,
    players: PLAYERS,
    reset: reset,
    stateOf: stateOf,
    canCollect: canCollect,
    collect: collect,
    setAnswer: setAnswer,
    getAnswer: getAnswer,
    loseOne: loseOne,
    count: count,
    lostCount: lostCount,
    allAnswered: allAnswered,
    totalCount: totalCount,
    states: function (player) { return states[player].slice(); },
    answers: function (player) { return answers[player].slice(); },
  };
})();
