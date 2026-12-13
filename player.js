const params = new URLSearchParams(location.search);
const game = GAMES.find(g => g.id === params.get('game'));
const frame = document.querySelector('#game');
const version = document.querySelector('#version');
const loading = document.querySelector('#loading');
const nameLabel = document.querySelector('#name');

function setupProjects() {
  const picker = document.querySelector('#project');
  const isFinal = game.round === 5;
  const classOnly = isFinal && params.get('class') === game.classroom;
  const peers = GAMES.filter(g =>
    g.id !== game.id && g.category === game.category &&
    (!isFinal || g.round === game.round) &&
    (!classOnly || g.classroom === game.classroom)
  );
  picker.disabled = !peers.length;
  const scope = [classOnly && game.classroom + '반', isFinal && '기말 결과물', game.category]
    .filter(Boolean).join(' · ');
  picker.title = scope + ' · 다른 프로젝트 선택';
  picker.setAttribute('aria-label', picker.title);
  if (!peers.length) {
    picker.options[0].textContent = '같은 장르의 다른 작품 없음';
    return;
  }
  for (const g of peers) {
    const round = ARCHIVE.rounds.find(r => r.id === g.round);
    picker.add(new Option(`${g.title} · ${g.classroom}반 · ${round.label}`, g.id));
  }

  picker.addEventListener('change', () => {
    const id = picker.value;
    picker.selectedIndex = 0;
    if (!peers.some(g => g.id === id)) return;
    const query = new URLSearchParams({ game: id });
    if (classOnly) query.set('class', game.classroom);
    location.assign('play.html?' + query);
  });
}

function launch() {
  const current = game.versions[Number(version.value)];
  document.querySelector('#controls').textContent = (current.controls || game.controls)
    + (game.camera ? ' · 카메라 권한을 허용해 주세요. 모델 로딩에 시간이 걸릴 수 있어요.' : '');
  loading.textContent = '게임을 불러오고 있어요.';
  loading.hidden = false;
  frame.src = current.path;
  document.querySelector('#direct').href = frame.src;
}

if (!game) {
  document.querySelector('#error').hidden = false;
  frame.hidden = loading.hidden = true;
  document.querySelectorAll('.player-bar button, .player-bar select, #version, #direct').forEach(e => e.hidden = true);
  nameLabel.textContent = '게임을 찾을 수 없어요';
} else {
  document.title = game.title + ' · 플레이 아카이브';
  nameLabel.textContent = game.title;
  frame.title = game.title + ' 실행 화면';
  setupProjects();
  if (game.external) document.querySelector('#direct').textContent = '원본 열기 ↗';
  if (game.slides) {
    const slides = document.querySelector('#slides');
    slides.href = game.slides;
    slides.hidden = false;
  }
  version.replaceChildren(...game.versions.map((v, i) => new Option(v.label, i)));
  version.hidden = game.versions.length === 1;
  const requested = Number(params.get('version'));
  version.value = Number.isInteger(requested) && requested >= 0 && requested < game.versions.length ? requested : 0;
  frame.addEventListener('load', () => {
    loading.hidden = !game.external;
    if (game.external) {
      loading.textContent = 'p5.js 화면이 비어 있으면 상단의 ‘원본 열기’를 눌러 주세요.';
    }
    frame.focus();
  });
  version.addEventListener('change', () => {
    const url = new URL(location.href);
    url.searchParams.set('version', version.value);
    history.replaceState(null, '', url);
    launch();
  });
  document.querySelector('#restart').addEventListener('click', launch);
  document.querySelector('#fullscreen').addEventListener('click', async () => {
    try {
      await frame.requestFullscreen();
      frame.focus();
    } catch {
      loading.textContent = '전체 화면을 사용할 수 없으면 새 탭에서 실행해 주세요.';
      loading.hidden = false;
    }
  });
  launch();
}
