'use strict';

/* 실패 엔딩: 촬영한 학생 사진 + 교수님 사진 + 하트 애니메이션 */
const FailureCinematic = (() => {
  const LINE = '한 학기 더 같이 다니게 됐네. 허허';
  const CAPTION = '한 학기 학비 500만원을 내고 다시 다니게 됩니다.';

  let timer = null;
  let typeTimer = null;
  let done = null;
  let finished = false;

  function play({ studentPhoto, professorPhoto, onDone }) {
    const el = document.getElementById('cinematic');
    if (!el) {
      onDone();
      return;
    }

    done = onDone;
    finished = false;

    const hearts = [
      { x: 33, y: 48, d: 0.0, s: 24 },
      { x: 27, y: 60, d: 0.35, s: 19 },
      { x: 39, y: 55, d: 0.7, s: 27 },
      { x: 30, y: 42, d: 1.0, s: 18 },
      { x: 42, y: 66, d: 1.35, s: 21 },
      { x: 35, y: 72, d: 1.7, s: 23 }
    ];

    el.innerHTML = `
      <div class="cine-panel">
        <div class="cine-bar">
          <span class="cine-rec"><i></i> REC</span>
          <span class="cine-title">한 학기 더 · SEOUL ARTS</span>
          <span class="cine-code">02:30 → ∞</span>
        </div>
        <div class="cine-stage">
          <div class="cine-photo">
            <img class="cine-student" src="${studentPhoto}" alt="학생" />
            <div class="cine-hearts">
              ${hearts
                .map(
                  (h) =>
                    `<span style="--x:${h.x}%;--y:${h.y}%;--delay:${h.d}s;--size:${h.s}px">💗</span>`
                )
                .join('')}
            </div>
            <div class="cine-prof">
              <img src="${professorPhoto}" alt="교수님" />
              <span class="cine-prof-heart">💗</span>
            </div>
            <div class="cine-bubble"><span class="cine-line"></span></div>
            <div class="cine-stamp">한 학기 더</div>
          </div>
        </div>
        <div class="cine-caption">${CAPTION}</div>
        <div class="cine-bottom">
          <div class="cine-progress"><i></i></div>
          <button class="cine-skip" type="button">건너뛰기 ▶</button>
        </div>
      </div>
    `;

    el.classList.remove('hidden');

    const lineEl = el.querySelector('.cine-line');
    let i = 0;
    typeTimer = setInterval(() => {
      if (finished) return;
      i += 1;
      lineEl.textContent = LINE.slice(0, i);
      if (i >= LINE.length) {
        clearInterval(typeTimer);
        typeTimer = null;
      }
    }, 65);

    if (window.GameAudio) window.GameAudio.sfx('heart');
    timer = setTimeout(finish, 7200);
    el.querySelector('.cine-skip').addEventListener('click', finish);
  }

  function finish() {
    if (finished) return;
    finished = true;

    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (typeTimer) {
      clearInterval(typeTimer);
      typeTimer = null;
    }

    const el = document.getElementById('cinematic');
    if (el) {
      el.classList.add('hidden');
      el.innerHTML = '';
    }

    if (done) {
      const callback = done;
      done = null;
      callback();
    }
  }

  return { play };
})();
