(function () {
  "use strict";

  // ───────────── 게임 설정 ─────────────
  const CONFIG = {
    maxHp: 100,
    kickDamage: 10,
    profAttackDamage: 80,
    blocksToCharge: 5,
    fallDamage: 10,
    kickWindup: 0.35,
    kickCooldown: 0.55,
    profAttackWindup: 0.6,
    profAttackStun: 1.2,
    kickStagger: 0.4,
    moveSpeedX: 0.75,
    moveSpeedZ: 0.62,
    driftMaxX: 0.34,
    driftMaxZ: 0.28,
    fallStun: 1.25,
    dangerRadius: 0.84,
    attackRange: 120, // 화면 기준 접촉 거리(px)
  };

  const $ = (id) => document.getElementById(id);
  const ui = {
    ring: $("ring"),
    profFighter: $("profFighter"),
    studFighter: $("studFighter"),
    profChar: $("profChar"),
    studChar: $("studChar"),
    profBubble: $("profBubble"),
    studBubble: $("studBubble"),
    profHpFill: $("profHpFill"),
    profHpText: $("profHpText"),
    studHpFill: $("studHpFill"),
    studHpText: $("studHpText"),
    profPips: $("profPips"),
    profStatus: $("profStatus"),
    studStatus: $("studStatus"),
    toast: $("toast"),
    introOverlay: $("introOverlay"),
    introBody: $("introBody"),
    introStartBtn: $("introStartBtn"),
    introHint: $("introHint"),
    endingOverlay: $("endingOverlay"),
    endingSplit: $("endingSplit"),
    endingTitle: $("endingTitle"),
    endingRestart: $("endingRestart"),
    profPane: $("profPane"),
    studPane: $("studPane"),
    profEndingChar: $("profEndingChar"),
    studEndingChar: $("studEndingChar"),
    profFx: $("profFx"),
    studFx: $("studFx"),
    partyCrowd: $("partyCrowd"),
    profEndingBubble: $("profEndingBubble"),
    studEndingBubble: $("studEndingBubble"),
    crowdProf: $("crowdProf"),
    crowdStud: $("crowdStud"),
  };

  const rand = (min, max) => min + Math.random() * (max - min);
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

  // ───────────── 캐릭터 마크업 ─────────────
  const FLAME_SVG =
    '<svg viewBox="0 0 24 28" aria-hidden="true">' +
    '<path d="M12 1c1 3.8-1.2 5.3-1.2 7.6 0 1.5 1 2.5 2.4 2.5 1.7 0 2.7-1.5 2.3-3.5 2.5 1.9 4 4.4 4 7 0 4.4-3.6 8-7.9 8s-7.9-3.6-7.9-8c0-3.5 2.2-5.9 4.4-8.4C10 3.9 11.4 2.4 12 1Z" fill="#ff5c3b"/>' +
    '<path d="M12 13c.5 1.9-.7 2.7-.7 3.9 0 .9.7 1.5 1.5 1.5.9 0 1.5-.8 1.2-1.9 1.4 1.1 2.2 2.5 2.2 4 0 2.4-1.9 4.3-4.2 4.3s-4.2-1.9-4.2-4.3c0-2 1.3-3.3 2.4-4.6.8-.9 1.5-1.8 1.8-2.9Z" fill="#ffd166"/>' +
    "</svg>";

  function charPartsHTML(type) {
    const isProf = type === "prof";
    return (
      '<div class="leg-stand"></div>' +
      '<div class="leg-bent"><div class="thigh"></div><div class="shin"></div></div>' +
      '<div class="arm arm-far"></div>' +
      '<div class="arm arm-near"></div>' +
      '<div class="hand hand-far"></div>' +
      '<div class="hand hand-near"></div>' +
      '<div class="body">' +
      (isProf
        ? '<div class="collar"></div><div class="tie"></div>'
        : '<div class="flame">' + FLAME_SVG + '</div><div class="shirt-text">서울예대</div>') +
      "</div>" +
      '<div class="head">' +
      '<div class="scalp"></div>' +
      '<div class="hair"></div>' +
      '<div class="face">' +
      '<span class="eye eye-l"></span>' +
      '<span class="eye eye-r"></span>' +
      '<span class="blush blush-l"></span>' +
      '<span class="blush blush-r"></span>' +
      (isProf ? "" : '<span class="bandaid"></span>') +
      '<span class="mouth"></span>' +
      "</div>" +
      (isProf
        ? '<div class="glasses"><i></i><i></i></div>'
        : '<div class="cap"></div>') +
      "</div>"
    );
  }

  document.querySelector("#profChar .bob").innerHTML = charPartsHTML("prof");
  document.querySelector("#studChar .bob").innerHTML = charPartsHTML("stud");

  function fillEndingFigure(id, type) {
    const el = document.getElementById(id);
    el.innerHTML =
      '<div class="flip" style="--dir:' + (type === "stud" ? -1 : 1) + '">' +
      '<div class="char"><div class="bob">' + charPartsHTML(type) + "</div></div>" +
      "</div>";
  }
  fillEndingFigure("profEndingChar", "prof");
  fillEndingFigure("studEndingChar", "stud");

  function createFighter(x, z) {
    return {
      hp: CONFIG.maxHp,
      x: x,
      z: z,
      driftX: 0,
      driftZ: 0,
      driftTimer: 0.7,
      stun: 0,
      blocks: 0,
      charges: 0,
      guarding: false,
      attacking: false,
      attackTimer: 0,
      kicking: false,
      kickTimer: 0,
      cooldown: 0,
      moving: false,
      dir: 1,
    };
  }

  const state = {
    running: false,
    over: false,
    winner: null,
    time: 0,
    prof: createFighter(-0.55, 0),
    stud: createFighter(0.55, 0),
  };

  const pressed = new Set();
  let audioCtx = null;
  let lastTs = performance.now();
  let toastTimer = null;
  let overlayTimer = null;
  let introDone = false;
  const speechTimers = [];

  // ───────────── 응원단 ─────────────
  const minis = { prof: [], stud: [] };
  const CHEER_LINES = {
    prof: ["와아!", "짝짝짝!", "역시 교수님!", "F다!", "교수님 최고!"],
    stud: ["와아!", "줴줴이야!", "짝짝짝!", "멋져!", "이겨라!"],
  };
  function makeCrowdSide(dir) {
    const rows = [
      { y: 33.5, s: 0.31, off: 0 },
      { y: 37.8, s: 0.335, off: 2.1 },
      { y: 42.1, s: 0.36, off: 1.0 },
      { y: 46.4, s: 0.385, off: 2.8 },
      { y: 50.7, s: 0.41, off: 0.7 },
      { y: 55.0, s: 0.44, off: 2.3 },
    ];
    const cols = [3.5, 8, 12.5, 17, 21.5];
    const list = [];
    rows.forEach((row, r) => {
      cols.forEach((cx, c) => {
        const jx = (((((r * 7 + c * 11) % 5) + 5) % 5) - 2) * 0.55;
        const jy = (((((r * 11 + c * 7) % 5) + 5) % 5) - 2) * 0.45;
        const scale = row.s * (1 + (((((r * 5 + c * 3) % 5) + 5) % 5) - 2) * 0.02);
        const tilt = (((((r * 13 + c * 17) % 7) + 7) % 7) - 3) * 0.9;
        list.push({
          x: dir > 0 ? cx + row.off + jx : 100 - cx - row.off - jx,
          y: row.y + jy,
          s: scale,
          tilt: tilt,
          dir: dir,
        });
      });
    });
    return list;
  }

  const CROWD_LAYOUT = {
    prof: makeCrowdSide(1),
    stud: makeCrowdSide(-1),
  };

  function buildCrowd() {
    Object.keys(CROWD_LAYOUT).forEach((type) => {
      const container = type === "prof" ? ui.crowdProf : ui.crowdStud;
      CROWD_LAYOUT[type].forEach((pos) => {
        const el = document.createElement("div");
        el.className = "mini " + type;
        el.style.left = pos.x + "%";
        el.style.top = pos.y + "%";
        el.style.transform =
          "translate(-50%, -100%) scale(" + pos.s + ") rotate(" + pos.tilt + "deg)";
        el.style.zIndex = String(Math.round(pos.y * 10));
        el.innerHTML =
          '<div class="mini-bubble"></div>' +
          '<div class="shadow"></div>' +
          '<div class="flip" style="--dir:' + pos.dir + '">' +
          '<div class="char"><div class="bob">' + charPartsHTML(type) + "</div></div>" +
          "</div>";
        container.appendChild(el);
        minis[type].push(el);
      });
    });
  }
  buildCrowd();

  // ───────────── 사운드 / 음성 ─────────────
  function ensureAudio() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
  }

  function tone(freq, dur, type, vol, slideTo) {
    if (!audioCtx) return;
    try {
      const t0 = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type || "sine";
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(vol || 0.05, t0 + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    } catch (err) {
      /* 무시 */
    }
  }

  // 교수: 느리고 낮은 할아버지 목소리 / 학생: 젊은 남성 목소리
  function speak(text, who) {
    if (!("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "ko-KR";

      if (who === "prof") {
        utterance.pitch = 0.9;
        utterance.rate = 0.82;
      } else if (who === "stud") {
        utterance.pitch = 1.3;
        utterance.rate = 1.15;
      } else {
        utterance.pitch = 1.05;
        utterance.rate = 1.02;
      }

      const koVoices = window.speechSynthesis
        .getVoices()
        .filter((v) => v.lang && v.lang.toLowerCase().indexOf("ko") === 0);
      if (koVoices.length) {
        if (who === "prof") utterance.voice = koVoices[0];
        else if (who === "stud") utterance.voice = koVoices[koVoices.length - 1];
      }

      window.speechSynthesis.speak(utterance);
    } catch (err) {
      /* 음성 미지원 시 화면 말풍선으로 대체 */
    }
  }

  function speakLater(text, ms, who) {
    const id = setTimeout(() => speak(text, who), ms);
    speechTimers.push(id);
  }

  function clearSpeechTimers() {
    speechTimers.forEach(clearTimeout);
    speechTimers.length = 0;
  }

  function crowdSwell(vol, freq, delay) {
    if (!audioCtx) return;
    try {
      const dur = 0.95;
      const len = Math.floor(audioCtx.sampleRate * dur);
      const buffer = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const env = Math.sin((i / len) * Math.PI);
        const wobble = 0.72 + 0.28 * Math.sin((i / len) * Math.PI * 14);
        data[i] = (Math.random() * 2 - 1) * env * wobble;
      }
      const src = audioCtx.createBufferSource();
      src.buffer = buffer;
      const filter = audioCtx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = freq;
      filter.Q.value = 0.7;
      const gain = audioCtx.createGain();
      const t0 = audioCtx.currentTime + (delay || 0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(vol, t0 + 0.07);
      gain.gain.setValueAtTime(vol, t0 + dur * 0.68);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(filter).connect(gain).connect(audioCtx.destination);
      src.start(t0);
      src.stop(t0 + dur + 0.05);
    } catch (err) {
      /* 무시 */
    }
  }

  function cheerSound() {
    // 30명이 한꺼번에 지르는 큰 환호성
    crowdSwell(0.34, 650, 0);
    crowdSwell(0.26, 1050, 0.05);
    crowdSwell(0.18, 1600, 0.1);
    [700, 880, 1100, 1320].forEach((f, i) =>
      setTimeout(() => tone(f, 0.12, "triangle", 0.07), i * 55)
    );
  }

  function playChargeSound() {
    [520, 700, 940].forEach((f, i) => setTimeout(() => tone(f, 0.12, "square", 0.05), i * 90));
  }

  function victoryMelody() {
    [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.18, "triangle", 0.06), i * 140));
  }

  function defeatMelody() {
    [330, 262, 196, 147].forEach((f, i) => setTimeout(() => tone(f, 0.25, "sawtooth", 0.05), i * 180));
  }

  // ───────────── 화면 헬퍼 ─────────────
  function toast(text) {
    ui.toast.textContent = text;
    ui.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => ui.toast.classList.remove("show"), 1600);
  }

  function flashClass(node, name, ms) {
    if (!node) return;
    node.classList.remove(name);
    void node.offsetWidth;
    node.classList.add(name);
    setTimeout(() => node.classList.remove(name), ms);
  }

  function spark(el, big) {
    const node = document.createElement("div");
    node.className = "spark" + (big ? " big" : "");
    el.appendChild(node);
    setTimeout(() => node.remove(), 560);
  }

  function shout(who, text, sayText) {
    const bubble = who === "prof" ? ui.profBubble : ui.studBubble;
    bubble.textContent = text;
    bubble.classList.add("show");
    clearTimeout(bubble._hideTimer);
    bubble._hideTimer = setTimeout(() => bubble.classList.remove("show"), 1200);
    if (sayText) speak(sayText, who);
  }

  function resetDown(fighterEl, charEl) {
    fighterEl.classList.remove("down");
    charEl.classList.remove("fallen");
  }

  function cheerCrowd(type) {
    const group = minis[type];
    if (!group.length) return;

    group.forEach((el, i) => {
      el.classList.remove("cheer");
      void el.offsetWidth;
      setTimeout(() => {
        el.classList.add("cheer");
        setTimeout(() => el.classList.remove("cheer"), 900);
      }, i * 20);
    });

    const chosen = group.filter(() => Math.random() < 0.35).slice(0, 6);
    const list = chosen.length ? chosen : [group[Math.floor(Math.random() * group.length)]];
    list.forEach((el, i) => {
      const bubble = el.querySelector(".mini-bubble");
      bubble.textContent = CHEER_LINES[type][Math.floor(Math.random() * CHEER_LINES[type].length)];
      setTimeout(() => {
        bubble.classList.add("show");
        setTimeout(() => bubble.classList.remove("show"), 1000);
      }, 100 + i * 60);
    });

    cheerSound();
  }

  // ───────────── 거리 판정 ─────────────
  function attackDistance() {
    const rect = ui.ring.getBoundingClientRect();
    const dx = (state.prof.x - state.stud.x) * 0.38 * rect.width;
    const dz = (state.prof.z - state.stud.z) * 0.3 * rect.height;
    return Math.hypot(dx, dz);
  }

  function isInReach() {
    return attackDistance() <= CONFIG.attackRange;
  }

  // ───────────── 게임 시작 / 종료 ─────────────
  function startGame() {
    ensureAudio();
    clearTimeout(overlayTimer);
    clearSpeechTimers();
    stopEndingScreen();

    state.prof = createFighter(-0.55, 0);
    state.stud = createFighter(0.55, 0);
    state.running = true;
    state.over = false;
    state.winner = null;
    state.time = 0;
    pressed.clear();

    resetDown(ui.profFighter, ui.profChar);
    resetDown(ui.studFighter, ui.studChar);
    ui.profFighter.querySelector(".flip").style.setProperty("--dir", "1");
    ui.studFighter.querySelector(".flip").style.setProperty("--dir", "-1");
    ui.profChar.classList.remove("block");
    ui.profBubble.classList.remove("show");
    ui.studBubble.classList.remove("show");

    ui.introOverlay.classList.add("hidden");

    toast("닭치고 종강 시작! 상대에게 붙어야 공격이 통한다!");
    render();
  }

  // ───────────── 게임 설명 읽기 게이트 ─────────────
  function markIntroRead() {
    if (introDone) return;
    introDone = true;
    ui.introStartBtn.disabled = false;
    ui.introStartBtn.textContent = "시작하기 (Space)";
    ui.introHint.textContent = "설명을 다 읽었어요! 이제 시작할 수 있어요.";
    ui.introHint.classList.remove("shake");
    ui.introHint.classList.add("done");
  }

  function checkIntroRead() {
    if (introDone) return;
    const el = ui.introBody;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 20) {
      markIntroRead();
    }
  }

  function nudgeIntro() {
    ui.introHint.textContent = "설명을 끝까지 읽어야 시작할 수 있어요!";
    ui.introHint.classList.remove("shake");
    void ui.introHint.offsetWidth;
    ui.introHint.classList.add("shake");
  }

  ui.introBody.addEventListener("scroll", checkIntroRead, { passive: true });
  window.addEventListener("resize", checkIntroRead);
  ui.introStartBtn.addEventListener("click", () => {
    if (!introDone) return;
    ui.introStartBtn.blur();
    startGame();
  });

  requestAnimationFrame(() => {
    checkIntroRead();
    setTimeout(checkIntroRead, 300);
  });

  function endGame(winner) {
    if (state.over) return;
    state.over = true;
    state.running = false;
    state.winner = winner;
    pressed.clear();

    const loserEl = winner === "student" ? ui.profFighter : ui.studFighter;
    const loserChar = winner === "student" ? ui.profChar : ui.studChar;
    const loserF = winner === "student" ? state.prof : state.stud;
    loserF.stun = 999;

    loserEl.classList.add("down");
    loserChar.classList.add("fallen");

    state.prof.guarding = false;
    ui.profChar.classList.remove("block");

    if (winner === "student") {
      victoryMelody();
    } else {
      defeatMelody();
      shout("stud", "엄...");
    }

    clearTimeout(overlayTimer);
    overlayTimer = setTimeout(() => {
      if (!state.over) return;
      showEnding(winner);
    }, 900);
  }

  // ───────────── 엔딩 화면 ─────────────
  let endingActive = false;
  let fireworkTimer = null;
  let partyTimer = null;
  let partyStep = 0;
  let partyNextTime = 0;
  let rainNode = null;
  let noiseCache = null;

  function showEnding(winner) {
    if (!state.over) return;
    stopEndingScreen();
    endingActive = true;

    const studentWin = winner === "student";
    ui.endingOverlay.classList.remove("hidden");
    ui.endingTitle.textContent = studentWin ? "학생 승리 — 종강!" : "교수 승리 — 재수강!";
    ui.endingTitle.className = "ending-result " + (studentWin ? "win" : "lose");

    ui.profEndingBubble.textContent = studentWin ? "아이고 종강이야!" : "F를 가져가";
    ui.studEndingBubble.textContent = studentWin ? "방학이다!락앤롤" : "엄...";

    if (studentWin) {
      ui.studPane.classList.add("party");
      ui.profPane.classList.add("raining");
      buildPartyCrowd();
      addPartyNotes(ui.studFx);
      startRain(ui.profFx);
      startPartyMusic();
      startRainSound();
    } else {
      ui.studPane.classList.add("raining");
      startFireworks();
      startRain(ui.studFx);
      startRainSound();
    }

    requestAnimationFrame(() => {
      if (!endingActive) return;
      ui.profEndingBubble.classList.add("show");
      ui.studEndingBubble.classList.add("show");
    });

    if (studentWin) {
      speakLater("아이고 종강이야!", 400, "prof");
      speakLater("방학이다! 락앤롤!", 1700, "stud");
    } else {
      speakLater("F를 가져가", 400, "prof");
      speakLater("엄...", 1500, "stud");
    }
  }

  function stopEndingScreen() {
    if (!ui.endingOverlay) return;
    ui.endingOverlay.classList.add("hidden");
    endingActive = false;
    if (fireworkTimer) { clearTimeout(fireworkTimer); fireworkTimer = null; }
    stopPartyMusic();
    stopRainSound();
    ui.profFx.innerHTML = "";
    ui.studFx.innerHTML = "";
    ui.partyCrowd.innerHTML = "";
    ui.profPane.classList.remove("raining");
    ui.studPane.classList.remove("raining");
    ui.studPane.classList.remove("party");
    ui.profEndingBubble.classList.remove("show");
    ui.studEndingBubble.classList.remove("show");
    ui.profEndingBubble.textContent = "";
    ui.studEndingBubble.textContent = "";
  }

  function buildPartyCrowd() {
    const row = ui.partyCrowd;
    row.innerHTML = "";
    const specs = [
      { s: 0.5, y: 0 }, { s: 0.58, y: 2 }, { s: 0.62, y: 0 },
      { s: 0.62, y: 0 }, { s: 0.58, y: 2 }, { s: 0.5, y: 0 },
    ];
    specs.forEach((spec, i) => {
      const el = document.createElement("div");
      el.className = "mini stud";
      el.style.setProperty("--del", i * 0.045 + "s");
      el.style.transform = "scale(" + spec.s + ") translateY(" + spec.y + "px)";
      el.style.zIndex = String(10 - Math.abs(i - 2));
      el.innerHTML =
        '<div class="shadow"></div>' +
        '<div class="flip" style="--dir:-1"><div class="char"><div class="bob">' +
        charPartsHTML("stud") +
        "</div></div></div>";
      row.appendChild(el);
    });
  }

  function addPartyNotes(fx) {
    for (let i = 0; i < 8; i++) {
      const note = document.createElement("span");
      note.className = "music-note";
      note.textContent = i % 2 ? "♪" : "♫";
      note.style.left = rand(8, 92) + "%";
      note.style.fontSize = rand(18, 32) + "px";
      note.style.animationDelay = rand(0, 2.4) + "s";
      note.style.animationDuration = rand(2.4, 3.8) + "s";
      fx.appendChild(note);
    }
  }

  function startRain(fx) {
    for (let i = 0; i < 38; i++) {
      const drop = document.createElement("span");
      drop.className = "raindrop";
      drop.style.left = rand(0, 100) + "%";
      drop.style.height = rand(10, 24) + "px";
      drop.style.animationDuration = rand(0.55, 1.15) + "s";
      drop.style.animationDelay = rand(-1.2, 0) + "s";
      drop.style.opacity = rand(0.25, 0.6);
      fx.appendChild(drop);
    }
  }

  function startFireworks() {
    if (!endingActive) return;
    spawnFirework();
    if (Math.random() < 0.55) spawnFirework();
    if (Math.random() < 0.6) fireworkPop();
    fireworkTimer = setTimeout(startFireworks, rand(450, 800));
  }

  function spawnFirework() {
    const el = document.createElement("div");
    el.className = "firework";
    el.style.left = rand(12, 88) + "%";
    el.style.top = rand(12, 55) + "%";
    const palette = ["#ffd166", "#ff8a5c", "#8ecae6", "#ff5d5d", "#c9a7ff", "#7bf1a8"];
    const color = palette[Math.floor(Math.random() * palette.length)];
    for (let i = 0; i < 10; i++) {
      const ray = document.createElement("i");
      ray.style.setProperty("--a", i * 36 + "deg");
      ray.style.setProperty("--c", color);
      el.appendChild(ray);
    }
    ui.profFx.appendChild(el);
    setTimeout(() => el.remove(), 1300);
  }

  function getNoiseBuffer() {
    if (!noiseCache && audioCtx) {
      const len = Math.floor(audioCtx.sampleRate * 0.4);
      noiseCache = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      const data = noiseCache.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    return noiseCache;
  }

  function toneAt(freq, dur, type, vol, at, slideTo) {
    if (!audioCtx) return;
    try {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, at);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), at + dur);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.linearRampToValueAtTime(vol, at + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(at);
      osc.stop(at + dur + 0.02);
    } catch (err) { /* 무시 */ }
  }

  function noiseAt(dur, vol, at, type, freq) {
    if (!audioCtx) return;
    try {
      const src = audioCtx.createBufferSource();
      src.buffer = getNoiseBuffer();
      const filter = audioCtx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = freq;
      const gain = audioCtx.createGain();
      gain.gain.setValueAtTime(vol, at);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      src.connect(filter).connect(gain).connect(audioCtx.destination);
      src.start(at);
      src.stop(at + dur + 0.03);
    } catch (err) { /* 무시 */ }
  }

  function fireworkPop() {
    if (!audioCtx) return;
    const t = audioCtx.currentTime;
    noiseAt(0.22, 0.05, t, "bandpass", 1100);
    toneAt(80, 0.18, "sine", 0.04, t, 40);
  }

  // 파티 음악 (WebAudio 간단 신스 루프)
  const PARTY_BPM = 132;
  const PARTY_STEP = 60 / PARTY_BPM / 2;
  const PARTY_BASS = [55, 55, 65.41, 49, 55, 73.42, 65.41, 55];
  const PARTY_LEAD = [523, 587, 659, 784, 659, 587, 523, 659, 523, 587, 698, 880, 784, 659, 587, 523];

  function startPartyMusic() {
    stopPartyMusic();
    if (!audioCtx) return;
    partyStep = 0;
    partyNextTime = audioCtx.currentTime + 0.1;
    partyTimer = setInterval(() => {
      if (!audioCtx || !endingActive) return;
      while (partyNextTime < audioCtx.currentTime + 0.25) {
        schedulePartyStep(partyStep, partyNextTime);
        partyNextTime += PARTY_STEP;
        partyStep = (partyStep + 1) % 32;
      }
    }, 25);
  }

  function stopPartyMusic() {
    if (partyTimer) { clearInterval(partyTimer); partyTimer = null; }
  }

  function schedulePartyStep(step, t) {
    if (step % 4 === 0) toneAt(140, 0.16, "sine", 0.075, t, 45);
    if (step % 8 === 4) noiseAt(0.1, 0.035, t, "highpass", 1500);
    if (step % 2 === 0) noiseAt(0.04, 0.018, t, "highpass", 6500);
    if (step % 4 === 0) toneAt(PARTY_BASS[Math.floor(step / 4) % 8], 0.22, "square", 0.028, t);
    if (step % 2 === 0) toneAt(PARTY_LEAD[Math.floor(step / 2) % 16], 0.1, "triangle", 0.022, t);
  }

  function startRainSound() {
    stopRainSound();
    if (!audioCtx) return;
    try {
      const len = Math.floor(audioCtx.sampleRate * 2);
      const buffer = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const src = audioCtx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const filter = audioCtx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 900;
      const gain = audioCtx.createGain();
      gain.gain.value = 0.028;
      src.connect(filter).connect(gain).connect(audioCtx.destination);
      src.start();
      rainNode = src;
    } catch (err) { /* 무시 */ }
  }

  function stopRainSound() {
    if (rainNode) {
      try { rainNode.stop(); } catch (err) { /* 무시 */ }
      rainNode = null;
    }
  }

  // ───────────── 입력 ─────────────
  // 한글/영어 자판과 무관하게 물리 키 위치(event.code)로 판별
  function getKeyId(event) {
    switch (event.code) {
      case "Space": return "space";
      case "Enter":
      case "NumpadEnter": return "Enter";
      case "ArrowLeft": return "ArrowLeft";
      case "ArrowRight": return "ArrowRight";
      case "ArrowUp": return "ArrowUp";
      case "ArrowDown": return "ArrowDown";
      case "KeyA": return "a";
      case "KeyD": return "d";
      case "KeyW": return "w";
      case "KeyS": return "s";
      case "KeyQ": return "q";
      case "KeyE": return "e";
      default: break;
    }
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (key === " " || key === "Spacebar") return "space";
    if (key === "NumpadEnter") return "Enter";
    return key;
  }

  const MOVE_KEYS = new Set(["a", "d", "w", "s", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]);

  function profAttack() {
    const p = state.prof;
    if (p.stun > 0 || p.attacking || p.charges <= 0) return;
    if (p.guarding || pressed.has("q")) {
      toast("방어 중에는 공격할 수 없다! Q를 떼고 E를 누르자.");
      return;
    }
    if (!isInReach()) {
      toast("너무 멀다! 상대에게 붙어서 공격해야 한다.");
      tone(260, 0.12, "triangle", 0.03, 180);
      return;
    }
    p.charges = 0;
    p.attacking = true;
    p.attackTimer = CONFIG.profAttackWindup;
    flashClass(ui.profChar, "windup", 600);
    toast("교수, 일격을 준비한다!");
    tone(200, 0.3, "sawtooth", 0.05, 120);
  }

  function studentKick() {
    const s = state.stud;
    if (s.stun > 0 || s.kicking || s.cooldown > 0) return;
    s.kicking = true;
    s.kickTimer = CONFIG.kickWindup;
    s.cooldown = CONFIG.kickCooldown;
    flashClass(ui.studChar, "kick", 400);
    tone(420, 0.06, "triangle", 0.03, 620);
  }

  window.addEventListener("keydown", (event) => {
    const key = getKeyId(event);

    if (key === "space" || key === "Enter" || key.startsWith("Arrow")) {
      event.preventDefault();
    }

    if (key === "space") {
      if (!state.running) {
        if (!introDone) {
          nudgeIntro();
          return;
        }
        startGame();
      }
      return;
    }

    if (!state.running) return;

    if (MOVE_KEYS.has(key) || key === "q") {
      pressed.add(key);
    }

    if (event.repeat) return;

    if (key === "q") {
      tone(720, 0.05, "square", 0.03, 950);
    } else if (key === "e") profAttack();
    else if (key === "Enter") studentKick();
  });

  window.addEventListener("keyup", (event) => {
    const key = getKeyId(event);
    pressed.delete(key);
  });

  window.addEventListener("blur", () => pressed.clear());

  ui.endingRestart.addEventListener("click", () => {
    ui.endingRestart.blur();
    startGame();
  });

  // ───────────── 업데이트 ─────────────
  function update(dt) {
    const p = state.prof;
    const s = state.stud;
    state.time += dt;

    if (p.stun > 0) {
      p.stun = Math.max(0, p.stun - dt);
      if (p.stun === 0) resetDown(ui.profFighter, ui.profChar);
    }
    if (s.stun > 0) {
      s.stun = Math.max(0, s.stun - dt);
      if (s.stun === 0) resetDown(ui.studFighter, ui.studChar);
    }

    s.cooldown = Math.max(0, s.cooldown - dt);

    const guarding = pressed.has("q") && p.stun <= 0 && !p.attacking;
    if (guarding !== p.guarding) {
      p.guarding = guarding;
      ui.profChar.classList.toggle("block", guarding);
    }

    if (p.attacking) {
      p.attackTimer -= dt;
      if (p.attackTimer <= 0) {
        resolveProfAttack();
        if (!state.running) return;
      }
    }

    if (s.kicking) {
      s.kickTimer -= dt;
      if (s.kickTimer <= 0) {
        resolveStudentKick();
        if (!state.running) return;
      }
    }

    if (state.over) return;

    const profDx = (pressed.has("d") ? 1 : 0) - (pressed.has("a") ? 1 : 0);
    const profDz = (pressed.has("s") ? 1 : 0) - (pressed.has("w") ? 1 : 0);
    const studDx = (pressed.has("ArrowRight") ? 1 : 0) - (pressed.has("ArrowLeft") ? 1 : 0);
    const studDz = (pressed.has("ArrowDown") ? 1 : 0) - (pressed.has("ArrowUp") ? 1 : 0);

    moveFighter(p, dt, profDx, profDz, true);
    if (!state.running) return;
    moveFighter(s, dt, studDx, studDz, false);
  }

  function moveFighter(f, dt, dx, dz, isProf) {
    f.moving = false;
    if (f.stun > 0) return;

    const len = Math.hypot(dx, dz);
    let vx = 0;
    let vz = 0;
    if (len > 0) {
      vx = (dx / len) * CONFIG.moveSpeedX;
      vz = (dz / len) * CONFIG.moveSpeedZ;
      f.moving = true;
    }

    f.driftTimer -= dt;
    if (f.driftTimer <= 0) {
      f.driftX = rand(-CONFIG.driftMaxX, CONFIG.driftMaxX);
      f.driftZ = rand(-CONFIG.driftMaxZ, CONFIG.driftMaxZ);
      f.driftTimer = rand(0.8, 1.6);
    }

    f.x += (vx + f.driftX) * dt;
    f.z += (vz + f.driftZ) * dt;

    if (Math.hypot(f.x, f.z) > 1) {
      doFall(f, isProf);
    }
  }

  function doFall(f, isProf) {
    f.hp = Math.max(0, f.hp - CONFIG.fallDamage);
    f.stun = CONFIG.fallStun;
    f.attacking = false;
    f.kicking = false;
    f.x = isProf ? -0.3 : 0.3;
    f.z = rand(-0.14, 0.14);
    f.driftX = 0;
    f.driftZ = 0;
    f.driftTimer = 1;

    const fighterEl = isProf ? ui.profFighter : ui.studFighter;
    const charEl = isProf ? ui.profChar : ui.studChar;
    fighterEl.classList.add("down");
    charEl.classList.add("fallen");

    spark(fighterEl, false);
    tone(300, 0.35, "sine", 0.07, 70);
    toast(
      isProf
        ? "교수가 링 밖으로 휘청! HP −" + CONFIG.fallDamage
        : "학생이 링 밖으로 휘청! HP −" + CONFIG.fallDamage
    );

    if (f.hp <= 0) endGame(isProf ? "student" : "prof");
  }

  function resolveStudentKick() {
    const p = state.prof;
    const s = state.stud;
    s.kicking = false;

    if (!isInReach()) {
      toast("학생의 킥이 빗나갔다! 상대와 붙어야 통한다.");
      tone(280, 0.12, "triangle", 0.03, 160);
      return;
    }

    if (p.guarding) {
      tone(950, 0.07, "square", 0.05, 1200);

      if (p.charges === 0) {
        p.blocks += 1;
        if (p.blocks >= CONFIG.blocksToCharge) {
          p.blocks = 0;
          p.charges = 1;
          toast("방어 5회 성공! 공격권 획득 — E로 공격!");
          playChargeSound();
        } else {
          toast("교수 방어 성공! (" + p.blocks + "/" + CONFIG.blocksToCharge + ")");
        }
      } else {
        toast("교수 방어 성공! (공격권 보유 중)");
      }
      return;
    }

    p.hp = Math.max(0, p.hp - CONFIG.kickDamage);
    p.stun = Math.max(p.stun, CONFIG.kickStagger);
    spark(ui.profFighter, false);
    flashClass(ui.profChar, "hit", 320);
    tone(170, 0.14, "sawtooth", 0.07, 70);
    toast("학생의 정강이 킥 명중! 교수 HP −" + CONFIG.kickDamage);
    shout("stud", "줴줴이야!", "줴줴이야");
    cheerCrowd("stud");

    if (p.hp <= 0) endGame("student");
  }

  function resolveProfAttack() {
    const p = state.prof;
    const s = state.stud;
    p.attacking = false;

    if (!isInReach()) {
      toast("교수의 일격이 빗나갔다! 상대와 붙어야 통한다.");
      tone(260, 0.16, "triangle", 0.03, 140);
      return;
    }

    s.hp = Math.max(0, s.hp - CONFIG.profAttackDamage);
    s.stun = CONFIG.profAttackStun;
    s.kicking = false;

    flashClass(ui.profChar, "strike", 480);
    flashClass(ui.studChar, "hit", 420);
    spark(ui.studFighter, true);
    tone(140, 0.28, "sawtooth", 0.09, 50);
    toast("교수의 일격! 학생 HP −" + CONFIG.profAttackDamage);
    shout("prof", "F를 가져가!", "F를 가져가");
    cheerCrowd("prof");
    shout("stud", "엄...");

    if (s.hp <= 0) {
      endGame("prof");
    } else {
      speakLater("엄...", 1100, "stud");
    }
  }

  // ───────────── 렌더링 ─────────────
  function setHp(fill, text, hp) {
    fill.style.width = clamp(hp, 0, 100) + "%";
    fill.classList.toggle("low", hp <= 30);
    text.textContent = Math.round(hp);
  }

  function updateFacing(el, f, other) {
    const dir = other.x >= f.x ? 1 : -1;
    if (f.dir !== dir) {
      f.dir = dir;
      el.querySelector(".flip").style.setProperty("--dir", String(dir));
    }
  }

  function placeFighter(el, f) {
    const depth = (f.z + 1) / 2;
    const scale = 0.78 + depth * 0.32;
    el.style.left = 50 + f.x * 38 + "%";
    el.style.top = 50 + f.z * 30 + "%";
    el.style.transform = "translate(-50%, -100%) scale(" + scale.toFixed(3) + ")";
    el.style.zIndex = String(10 + Math.round(f.z * 8));
    el.classList.toggle("moving", f.moving && f.stun <= 0);
    el.classList.toggle("danger", Math.hypot(f.x, f.z) > CONFIG.dangerRadius);
    el.classList.toggle("is-dizzy", f.stun > 0);
  }

  function render() {
    const p = state.prof;
    const s = state.stud;

    setHp(ui.profHpFill, ui.profHpText, p.hp);
    setHp(ui.studHpFill, ui.studHpText, s.hp);

    updateFacing(ui.profFighter, p, s);
    updateFacing(ui.studFighter, s, p);
    placeFighter(ui.profFighter, p);
    placeFighter(ui.studFighter, s);

    const inReach = isInReach();
    ui.profFighter.classList.toggle("in-reach", inReach);
    ui.studFighter.classList.toggle("in-reach", inReach);

    const pips = ui.profPips.children;
    for (let i = 0; i < pips.length; i++) {
      pips[i].classList.toggle("on", i < p.blocks || p.charges > 0);
    }
    ui.profPips.classList.toggle("ready", p.charges > 0);

    if (p.charges > 0) {
      ui.profStatus.textContent = p.guarding
        ? "방어 중 · Q 떼고 E!"
        : "공격권! E를 누르세요";
    } else if (p.stun > 0) {
      ui.profStatus.textContent = "휘청...";
    } else if (p.guarding) {
      ui.profStatus.textContent = "방어 중 (Q 홀드)";
    } else {
      ui.profStatus.textContent = "방어(Q) " + p.blocks + " / " + CONFIG.blocksToCharge;
    }

    if (s.stun > 0) {
      ui.studStatus.textContent = "휘청...";
    } else if (!inReach) {
      ui.studStatus.textContent = "더 가까이!";
    } else if (s.cooldown > 0) {
      ui.studStatus.textContent = "킥 재정비 중";
    } else {
      ui.studStatus.textContent = "킥 준비";
    }
  }

  // ───────────── 메인 루프 ─────────────
  function loop(ts) {
    const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;
    if (state.running) update(dt);
    render();
    requestAnimationFrame(loop);
  }

  requestAnimationFrame(loop);
})();
