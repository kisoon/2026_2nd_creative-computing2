/* ============================================================
   꼬여야 산다 (Tangled Shapes)
   ------------------------------------------------------------
   2인 웹캠 실뜨기 협동 인터랙티브 아트
   - 전통 한지 · 쪽빛 · 오방색 실 스타일
   - MediaPipe Hands(CDN) + Canvas 2D + Web Audio API
   - 빌드 없이 정적 서버에서 바로 실행
   - D 키: 마우스 테스트 모드
   ============================================================ */

(() => {
  "use strict";

  /* ----------------------------------------------------------
     DOM
     ---------------------------------------------------------- */
  const $ = (id) => document.getElementById(id);
  const canvas = $("scene");
  const ctx = canvas.getContext("2d", { alpha: false });
  const videoEl = $("inputVideo");

  let W = 0;
  let H = 0;
  let DPR = 1;

  /* ----------------------------------------------------------
     색 — 한지, 먹, 오방색
     ---------------------------------------------------------- */
  const INK = "#2b2318";
  const PAPER = "#f2e8d5";
  const STAGE_COLORS = [
    "#2f5f8f", // 청(쪽빛)
    "#b23b2e", // 적(연지)
    "#c8922c", // 황(황토)
    "#3f7d5c", // 녹(쪽빛풀)
    "#8f66d9", // 보라(자주)
  ];

  // MediaPipe 손끝 landmark: 엄지·검지·중지·약지·새끼
  const TIPS = [4, 8, 12, 16, 20];
  const FINGER_COLORS = {
    4: "#e5484d", // 엄지
    8: "#f07a2e", // 검지
    12: "#e6b325", // 중지
    16: "#3fa34d", // 약지
    20: "#2f7fd1", // 새끼
  };
  const FINGER_NAMES = {
    4: "엄지",
    8: "검지",
    12: "중지",
    16: "약지",
    20: "새끼",
  };

  const OHAENG = ["#b23b2e", "#2f5f8f", "#c8922c", "#3f7d5c", "#efe3c8"];
  const BUNDLE = [
    "#e5484d",
    "#f07a2e",
    "#f2b01e",
    "#3fa34d",
    "#2f7fd1",
    "#8f66d9",
    "#d94fb0",
  ];

  /* ----------------------------------------------------------
     난이도 3단계
     - 같은 5개 도안을 난이도별 시간/판정으로 다시 엮는다
     - 초보: 넉넉함 / 중급: 빠듯함 / 고수: 아주 짧고 좁음
     ---------------------------------------------------------- */
  const LEVELS = {
    beginner: {
      key: "beginner",
      short: "초보",
      label: "1단계 · 초보",
      reach: 1,
      times: [45, 60, 60, 75, 100],
      note: "손 모양이 작고 단순합니다. 시간도 넉넉합니다.",
    },
    intermediate: {
      key: "intermediate",
      short: "중급",
      label: "2단계 · 중급",
      reach: 1,
      times: [32, 45, 45, 55, 75],
      note: "손을 더 크게 벌리고, 실이 더 많이 교차합니다.",
    },
    expert: {
      key: "expert",
      short: "고수",
      label: "3단계 · 고수",
      reach: 1,
      times: [22, 30, 30, 38, 52],
      note: "손을 최대한 벌리고 많이 꼬아야 합니다. 시간도 아주 짧습니다.",
    },
  };

  /* ----------------------------------------------------------
     실제 손 모양에서 출발하는 도안 생성
     - 손끝 5개를 손 크기 안에 배치해야 인체로 만들 수 있다
     ---------------------------------------------------------- */
  const HAND_LOCAL = {
    4: { x: -0.95, y: 0.2 },
    8: { x: -0.52, y: -0.55 },
    12: { x: -0.18, y: -0.78 },
    16: { x: 0.2, y: -0.64 },
    20: { x: 0.58, y: -0.28 },
  };

  function makeHand(cx, cy, rot, mirror, tips, sx, sy) {
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    return tips.map((tip) => {
      const p = HAND_LOCAL[tip];
      const x0 = p.x * (mirror ? -1 : 1);
      const y0 = p.y;
      const rx = x0 * c - y0 * s;
      const ry = x0 * s + y0 * c;
      return {
        x: Math.max(0.035, Math.min(0.965, cx + rx * sx)),
        y: Math.max(0.03, Math.min(0.97, cy + ry * sy)),
        tip,
      };
    });
  }

  function buildHands(defs, sx, sy) {
    const nodes = [];
    const clusters = [];

    defs.forEach((d, k) => {
      const list = makeHand(
        d.cx,
        d.cy,
        d.rot || 0,
        !!d.mirror,
        d.tips,
        sx,
        sy
      );
      const start = nodes.length;
      list.forEach((n) => nodes.push(n));
      clusters.push({
        start,
        count: list.length,
        label: d.label || `손 ${k + 1}`,
      });
    });

    return { nodes, clusters };
  }

  /* ----------------------------------------------------------
     난이도별 도안 구성
     - 판정 범위는 모든 난이도에서 동일
     - 난이도는 '손을 얼마나 크게 벌리는가 / 실이 얼마나 꼬이는가'로 만든다
     ---------------------------------------------------------- */
  const LEVEL_STYLE = {
    beginner: { sx: 0.13, sy: 0.22, spread: 0, tilt: 0, extra: 0 },
    intermediate: { sx: 0.155, sy: 0.255, spread: 0.06, tilt: 0.1, extra: 2 },
    expert: { sx: 0.175, sy: 0.29, spread: 0.11, tilt: 0.2, extra: 4 },
  };

  const STAGE1_NODES = {
    beginner: [
      [0.18, 0.16],
      [0.82, 0.84],
      [0.82, 0.16],
      [0.18, 0.84],
    ],
    intermediate: [
      [0.5, 0.1],
      [0.9, 0.5],
      [0.5, 0.9],
      [0.1, 0.5],
    ],
    expert: [
      [0.84, 0.1],
      [0.12, 0.3],
      [0.88, 0.66],
      [0.1, 0.9],
    ],
  };

  // [cx, cy, rot, mirror]
  const STAGE2_CLUSTERS = [
    [0.16, 0.36, -0.1, 0],
    [0.38, 0.64, 0.1, 1],
    [0.62, 0.36, 0.1, 0],
    [0.84, 0.64, -0.1, 1],
  ];
  const STAGE3_CLUSTERS = [
    [0.27, 0.47, 0.16, 0],
    [0.73, 0.53, -0.16, 1],
  ];
  const STAGE4_CLUSTERS = [
    [0.27, 0.48, 0.1, 0],
    [0.73, 0.52, -0.1, 1],
  ];
  const STAGE5_CLUSTERS = [
    [0.18, 0.3, -0.12, 0],
    [0.4, 0.68, 0.12, 1],
    [0.6, 0.28, 0.12, 0],
    [0.82, 0.68, -0.12, 1],
  ];

  const STAGE_META = [
    {
      id: 1,
      stageNo: "첫째 마당",
      name: "어색한 평행선",
      story: "같은 방향을 보던 두 사람이, 처음으로 팔을 엇갈린다.",
      hint: "검지 끝 네 개를 매듭 자리에 맞추세요.",
      tips: [8],
      threshold: 0.9,
      reach: 1.1,
      timeLimit: 60,
      edges: [
        [0, 1],
        [1, 2],
        [2, 3],
        [3, 0],
      ],
    },
    {
      id: 2,
      stageNo: "둘째 마당",
      name: "엇갈린 다리",
      story: "건너가려면, 누군가 먼저 손을 내밀어야 한다.",
      hint: "엄지와 검지를 손 모양 그대로 여덟 매듭에.",
      tips: [4, 8],
      threshold: 0.9,
      reach: 1,
      timeLimit: 60,
      edges: [
        [0, 2], [2, 4], [4, 6],
        [1, 3], [3, 5], [5, 7],
        [0, 3], [2, 5], [4, 7],
        [1, 2], [3, 4], [5, 6],
      ],
      extra: [
        [1, 4], [3, 6], [0, 5], [2, 7], [0, 6], [2, 4],
      ],
    },
    {
      id: 3,
      stageNo: "셋째 마당",
      name: "혼자선 못 만드는 별",
      story: "별은 서로의 몸을 통과할 때 비로소 생긴다.",
      hint: "두 손을 마주 보게 두고, 검지부터 새끼까지.",
      tips: [8, 12, 16, 20],
      threshold: 0.9,
      reach: 1,
      timeLimit: 60,
      edges: [
        [0, 1], [1, 2], [2, 3],
        [4, 5], [5, 6], [6, 7],
        [0, 4], [1, 5], [2, 6], [3, 7],
        [0, 7], [1, 6], [2, 5], [3, 4],
      ],
      extra: [
        [0, 5], [1, 6], [2, 7], [3, 4], [0, 6], [1, 7],
      ],
    },
    {
      id: 4,
      stageNo: "넷째 마당",
      name: "다섯 손가락의 꽃",
      story: "손가락 하나하나가 꽃잎이 되어, 다섯이 모여 피어난다.",
      hint: "한 손을 활짝 펴서 다섯 매듭에 맞추세요.",
      tips: TIPS,
      threshold: 0.9,
      reach: 1,
      timeLimit: 60,
      edges: [
        [0, 1], [1, 2], [2, 3], [3, 4],
        [5, 6], [6, 7], [7, 8], [8, 9],
        [0, 5], [1, 6], [2, 7], [3, 8], [4, 9],
        [0, 6], [1, 7], [2, 8], [3, 9],
        [1, 5], [2, 6], [3, 7], [4, 8],
      ],
      extra: [
        [0, 6], [1, 7], [2, 8], [3, 9], [4, 5], [0, 9],
      ],
    },
    {
      id: 5,
      stageNo: "다섯째 마당",
      name: "열 손가락의 그물",
      story: "열 손가락이 그물이 되어, 두 사람 사이를 붙잡는다.",
      hint: "두 사람이 양손을 펴고, 네 손 모양 자리에.",
      tips: TIPS,
      threshold: 0.9,
      reach: 0.9,
      timeLimit: 60,
      edges: [
        [0, 1], [1, 2], [2, 3], [3, 4],
        [5, 6], [6, 7], [7, 8], [8, 9],
        [10, 11], [11, 12], [12, 13], [13, 14],
        [15, 16], [16, 17], [17, 18], [18, 19],
        [0, 5], [1, 6], [2, 7], [3, 8], [4, 9],
        [5, 10], [6, 11], [7, 12], [8, 13], [9, 14],
        [10, 15], [11, 16], [12, 17], [13, 18], [14, 19],
        [0, 14], [4, 10], [5, 19], [9, 15],
      ],
      extra: [
        [0, 10], [4, 14], [5, 15], [9, 19],
        [2, 16], [3, 17], [7, 11], [8, 12],
      ],
    },
  ];

  function buildStages(levelKey) {
    const style = LEVEL_STYLE[levelKey] || LEVEL_STYLE.beginner;
    const stages = STAGE_META.map((m) => ({
      ...m,
      nodes: [],
      clusters: [],
    }));

    const levelNodes = STAGE1_NODES[levelKey] || STAGE1_NODES.beginner;
    stages[0].nodes = levelNodes.map(([x, y]) => ({ x, y, tip: 8 }));

    const makeClusters = (centers, tips) => {
      const defs = centers.map((d, i) => {
        const [cx, cy, rot, mirror] = d;
        const dx = (cx - 0.5) * style.spread;
        const dy = (i % 2 === 0 ? -1 : 1) * style.spread * 0.7;
        return {
          cx: cx + dx,
          cy: cy + dy,
          rot: rot + (i % 2 === 0 ? -style.tilt : style.tilt),
          mirror: !!mirror,
          tips,
        };
      });
      return buildHands(defs, style.sx, style.sy);
    };

    const h2 = makeClusters(STAGE2_CLUSTERS, [4, 8]);
    stages[1].nodes = h2.nodes;
    stages[1].clusters = h2.clusters;

    const h3 = makeClusters(STAGE3_CLUSTERS, [8, 12, 16, 20]);
    stages[2].nodes = h3.nodes;
    stages[2].clusters = h3.clusters;

    const h4 = makeClusters(STAGE4_CLUSTERS, [4, 8, 12, 16, 20]);
    stages[3].nodes = h4.nodes;
    stages[3].clusters = h4.clusters;

    const h5 = makeClusters(STAGE5_CLUSTERS, [4, 8, 12, 16, 20]);
    stages[4].nodes = h5.nodes;
    stages[4].clusters = h5.clusters;

    stages.forEach((st) => {
      if (st.extra && style.extra > 0) {
        st.edges = st.edges.concat(st.extra.slice(0, style.extra));
      }
      delete st.extra;
    });

    return stages;
  }

  let STAGES = buildStages("beginner");

  /* ----------------------------------------------------------
     Web Audio (외부 오디오 파일 없이 합성)
     ---------------------------------------------------------- */
  const Audio = {
    ctx: null,
    master: null,
    filter: null,
    droneGain: null,
    o1: null,
    o2: null,
    ready: false,

    init() {
      if (this.ctx) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.5;
        this.master.connect(this.ctx.destination);

        this.filter = this.ctx.createBiquadFilter();
        this.filter.type = "lowpass";
        this.filter.frequency.value = 900;
        this.filter.Q.value = 3;

        this.droneGain = this.ctx.createGain();
        this.droneGain.gain.value = 0;
        this.droneGain.connect(this.master);
        this.filter.connect(this.droneGain);

        this.o1 = this.ctx.createOscillator();
        this.o1.type = "triangle";
        this.o1.frequency.value = 98;
        this.o1.connect(this.filter);

        this.o2 = this.ctx.createOscillator();
        this.o2.type = "sine";
        this.o2.frequency.value = 147;
        this.o2.connect(this.filter);

        this.o1.start();
        this.o2.start();
        this.ready = true;
      } catch (err) {
        this.ready = false;
      }
    },

    resume() {
      if (this.ctx && this.ctx.state !== "running") {
        this.ctx.resume().catch(() => {});
      }
    },

    // 실의 팽팽함(0~1) → 현악기 같은 지속음
    tension(t) {
      if (!this.ready) return;
      const now = this.ctx.currentTime;
      // t=0이면 완전히 멈춘다 (지속되는 '우우웅' 소리 제거)
      this.droneGain.gain.setTargetAtTime(t * 0.032, now, 0.1);
      this.o1.frequency.setTargetAtTime(120 + t * 140, now, 0.15);
      this.o2.frequency.setTargetAtTime(180 + t * 210, now, 0.15);
      this.filter.frequency.setTargetAtTime(900 + t * 2400, now, 0.12);
    },

    silence() {
      if (!this.ready) return;
      this.droneGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3);
    },

    // 마지막 10초: 초침 소리 (째각)
    tick(tock, strong) {
      if (!this.ready) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(tock ? 980 : 1480, t);

      const hp = this.ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 520;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(
        strong ? 0.06 : 0.038,
        t + 0.004
      );
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);

      osc.connect(hp);
      hp.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.08);
    },

    // 점 매칭: 나무를 톡 두드리는 소리
    match(freq) {
      if (!this.ready) return;
      const t = this.ctx.currentTime;
      const base = 420 + (freq % 400) * 0.5;

      [1, 1.62].forEach((mul, i) => {
        const osc = this.ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(base * mul, t);
        osc.frequency.exponentialRampToValueAtTime(
          base * mul * 0.82,
          t + 0.07
        );

        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(
          i ? 0.026 : 0.075,
          t + 0.004
        );
        g.gain.exponentialRampToValueAtTime(0.0001, t + (i ? 0.09 : 0.16));

        osc.connect(g);
        g.connect(this.master);
        osc.start(t);
        osc.stop(t + 0.2);
      });
    },

    // 스테이지 클리어 화음 (궁상각치우 계열)
    chord() {
      if (!this.ready) return;
      const notes = [523.25, 587.33, 659.25, 783.99, 880.0];
      notes.forEach((f, i) => {
        const t = this.ctx.currentTime + i * 0.08;
        const osc = this.ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.value = f;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.08, t + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
        osc.connect(g);
        g.connect(this.master);
        osc.start(t);
        osc.stop(t + 1.5);
      });
    },
  };

  /* ----------------------------------------------------------
     게임 상태
     ---------------------------------------------------------- */
  const state = {
    mode: "title", // title | preview | play | clear | ending | timeout
    selectedLevel: "beginner",
    levelKey: "beginner",
    level: LEVELS.beginner,
    stageIndex: 0,
    previewStart: 0,
    playStart: 0,
    clearStart: 0,
    hold: 0,
    ratio: 0,
    matched: new Map(),
    pointNodes: new Map(),
    points: [],
    stageTimes: [],
    totalTime: 0,
    threshold: 0.9,
    remaining: 0,
    stageLimit: 60,
    lastTickSec: -1,
    beatTimer: 0,
    timeoutStart: 0,
    debug: false,
    virtualPoints: [],
    dragIndex: -1,
    camera: "idle",
  };

  let latestHands = [];
  let handsInstance = null;
  let cameraInstance = null;
  let lastPluckAt = 0;
  let paperCanvas = null;

  const particles = [];

  /* ----------------------------------------------------------
     유틸
     ---------------------------------------------------------- */
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const easeOutCubic = (x) => 1 - Math.pow(1 - x, 3);

  function hexToRgba(hex, a) {
    const h = hex.replace("#", "");
    const n = parseInt(h, 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    return `rgba(${r},${g},${b},${a})`;
  }

  function playArea() {
    const mx = W * 0.07;
    const top = H * 0.245;
    const bottom = H * 0.86;
    return { x: mx, y: top, w: W - mx * 2, h: bottom - top };
  }

  // 손끝을 대면 연결되는 넉넉한 판정 반경 (아이들도 편하게)
  function nodeRadius() {
    const stage = STAGES[state.stageIndex];
    const stageReach = stage && stage.reach ? stage.reach : 1;
    const levelReach = state.level ? state.level.reach : 1;
    return (
      Math.max(56, Math.min(122, W * 0.084)) * stageReach * levelReach
    );
  }

  // 화면에 그리는 목표 링은 판정 반경보다 작게 (겹침 방지)
  function visualNodeRadius() {
    return nodeRadius() * 0.6;
  }

  // 45도 위에서 내려다본 탁자 위의 좌표로 투영
  // - 위(먼 곳)는 좁고, 아래(가까운 곳)는 넓다
  function nodeScreen(n) {
    const a = playArea();
    const depth = 0.72 + 0.28 * n.y;
    return {
      x: W / 2 + (n.x - 0.5) * a.w * depth,
      y: a.y + a.h * (0.03 + 0.94 * n.y),
    };
  }

  function tableCorners() {
    return [
      nodeScreen({ x: 0, y: 0 }),
      nodeScreen({ x: 1, y: 0 }),
      nodeScreen({ x: 1, y: 1 }),
      nodeScreen({ x: 0, y: 1 }),
    ];
  }

  function formatTime(sec) {
    const s = Math.max(0, sec);
    const m = Math.floor(s / 60);
    const r = Math.round(s % 60);
    if (m <= 0) return `${r}초`;
    if (r === 60) return `${m + 1}분`;
    return `${m}분 ${r}초`;
  }

  // 선분 교차: t, u는 각 선분 위의 매개변수
  function segIntersect(p1, p2, p3, p4) {
    const d =
      (p2.x - p1.x) * (p4.y - p3.y) - (p2.y - p1.y) * (p4.x - p3.x);
    if (Math.abs(d) < 1e-6) return null;
    const t =
      ((p3.x - p1.x) * (p4.y - p3.y) - (p3.y - p1.y) * (p4.x - p3.x)) / d;
    const u =
      ((p3.x - p1.x) * (p2.y - p1.y) - (p3.y - p1.y) * (p2.x - p1.x)) / d;
    if (t <= 0.03 || t >= 0.97 || u <= 0.03 || u >= 0.97) return null;
    return { t, u, x: p1.x + (p2.x - p1.x) * t, y: p1.y + (p2.y - p1.y) * t };
  }

  /* ----------------------------------------------------------
     캔버스 크기 / 한지 텍스처
     ---------------------------------------------------------- */
  function resize() {
    const oldW = W;
    const oldH = H;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    canvas.style.width = W + "px";
    canvas.style.height = H + "px";
    paperCanvas = null;

    // 마우스 테스트 모드에서 창 크기가 바뀌면 가상 손가락도 같은 비율로 옮긴다
    if (oldW > 0 && oldH > 0 && (oldW !== W || oldH !== H)) {
      const sx = W / oldW;
      const sy = H / oldH;
      for (const p of state.virtualPoints) {
        p.x *= sx;
        p.y *= sy;
      }
    }
  }

  window.addEventListener("resize", resize);
  resize();

  function buildPaperTexture() {
    const c = document.createElement("canvas");
    const pw = Math.max(1, Math.round(W));
    const ph = Math.max(1, Math.round(H));
    c.width = pw;
    c.height = ph;
    const g = c.getContext("2d");

    // 한지 바탕
    const bg = g.createLinearGradient(0, 0, pw, ph);
    bg.addColorStop(0, "#fdfaf3");
    bg.addColorStop(0.5, "#faf5ea");
    bg.addColorStop(1, "#f2e8d7");
    g.fillStyle = bg;
    g.fillRect(0, 0, pw, ph);

    // 얼룩과 결
    for (let i = 0; i < 80; i++) {
      const x = Math.random() * pw;
      const y = Math.random() * ph;
      const r = 20 + Math.random() * Math.min(pw, ph) * 0.2;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(132,108,70,${0.018 + Math.random() * 0.024})`);
      gr.addColorStop(1, "rgba(132,108,70,0)");
      g.fillStyle = gr;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }

    // 섬유
    const fiberCount = Math.min(2600, Math.round((pw * ph) / 2600));
    for (let i = 0; i < fiberCount; i++) {
      const x = Math.random() * pw;
      const y = Math.random() * ph;
      const vertical = Math.random() < 0.55;
      const len = 8 + Math.random() * 110;
      g.strokeStyle = `rgba(120,100,68,${0.012 + Math.random() * 0.03})`;
      g.lineWidth = 0.7;
      g.beginPath();
      g.moveTo(x, y);
      if (vertical) g.lineTo(x + (Math.random() - 0.5) * 4, y + len);
      else g.lineTo(x + len, y + (Math.random() - 0.5) * 4);
      g.stroke();
    }

    // 책장 같은 이중 테두리
    g.strokeStyle = "rgba(43,35,24,0.16)";
    g.lineWidth = 1.4;
    g.strokeRect(20, 20, pw - 40, ph - 40);
    g.strokeStyle = "rgba(43,35,24,0.08)";
    g.lineWidth = 1;
    g.strokeRect(27, 27, pw - 54, ph - 54);

    // 모서리 장식
    const cl = 26;
    const m = 20;
    g.strokeStyle = "rgba(43,35,24,0.14)";
    g.lineWidth = 1.2;
    [
      [m, m, 1, 1],
      [pw - m, m, -1, 1],
      [m, ph - m, 1, -1],
      [pw - m, ph - m, -1, -1],
    ].forEach(([x, y, sx, sy]) => {
      g.beginPath();
      g.moveTo(x, y + sy * cl);
      g.lineTo(x, y);
      g.lineTo(x + sx * cl, y);
      g.stroke();
    });

    // 가장자리 그늘
    const vg = g.createRadialGradient(
      pw / 2,
      ph / 2,
      Math.min(pw, ph) * 0.32,
      pw / 2,
      ph / 2,
      Math.max(pw, ph) * 0.78
    );
    vg.addColorStop(0, "rgba(90,68,38,0)");
    vg.addColorStop(1, "rgba(90,68,38,0.14)");
    g.fillStyle = vg;
    g.fillRect(0, 0, pw, ph);

    paperCanvas = c;
  }

  /* ----------------------------------------------------------
     웹캠 + MediaPipe
     ---------------------------------------------------------- */
  function videoMap() {
    const vw = videoEl.videoWidth || 1280;
    const vh = videoEl.videoHeight || 720;
    const scale = Math.max(W / vw, H / vh);
    const dw = vw * scale;
    const dh = vh * scale;
    return { dw, dh, ox: (W - dw) / 2, oy: (H - dh) / 2 };
  }

  async function prepareCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showFallback("이 브라우저에서는 카메라를 사용할 수 없습니다.");
      return false;
    }
    if (!window.Hands || !window.Camera) {
      showFallback(
        "손 추적 라이브러리를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요."
      );
      return false;
    }

    try {
      if (!handsInstance) {
        handsInstance = new window.Hands({
          locateFile: (file) =>
            `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
        });
        handsInstance.setOptions({
          maxNumHands: 4,
          modelComplexity: 0,
          minDetectionConfidence: 0.55,
          minTrackingConfidence: 0.55,
          selfieMode: false,
        });
        handsInstance.onResults((results) => {
          latestHands = results.multiHandLandmarks || [];
        });

        cameraInstance = new window.Camera(videoEl, {
          onFrame: async () => {
            if (state.debug) return;
            try {
              await handsInstance.send({ image: videoEl });
            } catch (err) {
              /* 프레임 하나 정도는 무시 */
            }
          },
          width: 1280,
          height: 720,
        });
      }

      await cameraInstance.start();
      state.camera = "ready";
      return true;
    } catch (err) {
      state.camera = "idle";
      showFallback(
        "웹캠을 켤 수 없습니다. 권한이 거부되었거나 카메라를 찾지 못했습니다."
      );
      return false;
    }
  }

  /* ----------------------------------------------------------
     화면 전환
     ---------------------------------------------------------- */
  function hideAllScreens() {
    $("titleScreen").classList.add("hidden");
    $("endScreen").classList.add("hidden");
    $("aboutScreen").classList.add("hidden");
    $("fallbackScreen").classList.add("hidden");
  }

  function showHud(on) {
    $("hud").classList.toggle("hidden", !on);
  }

  function showFallback(msg) {
    state.mode = "title";
    $("fallbackMsg").textContent =
      msg || "웹캠 권한이 거부되었거나 카메라를 찾지 못했습니다.";
    hideAllScreens();
    showHud(false);
    $("debugBadge").classList.add("hidden");
    $("fallbackScreen").classList.remove("hidden");
    Audio.silence();
  }

  let toastTimer = 0;

  function showToast(title, body, ms) {
    const el = $("toast");
    el.querySelector(".t1").textContent = title;
    el.querySelector(".t2").textContent = body;
    el.classList.remove("hidden");
    void el.offsetWidth;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      el.classList.remove("show");
      window.setTimeout(() => el.classList.add("hidden"), 380);
    }, ms || 2200);
  }

  function hideToast() {
    clearTimeout(toastTimer);
    const el = $("toast");
    el.classList.remove("show");
    el.classList.add("hidden");
  }

  /* ----------------------------------------------------------
     스테이지 흐름
     ---------------------------------------------------------- */
  function beginPreview() {
    const stage = STAGES[state.stageIndex];
    state.mode = "preview";
    state.previewStart = performance.now();
    state.playStart = 0;
    state.hold = 0;
    state.ratio = 0;
    state.threshold = stage.threshold || 0.9;
    state.stageLimit =
      (state.level.times && state.level.times[state.stageIndex]) ||
      stage.timeLimit ||
      60;
    state.remaining = state.stageLimit;
    state.lastTickSec = -1;
    state.beatTimer = 0;
    state.matched = new Map();
    state.pointNodes = new Map();
    state.points = [];
    state.dragIndex = -1;

    $("stageNo").textContent = stage.stageNo;
    $("stageName").textContent = stage.name;
    $("stageLevel").textContent = state.level.label;
    $("storyLine").textContent = stage.story;
    $("hint").textContent = stage.hint;

    if (state.debug) initVirtualPoints();
    Audio.tension(0);
    hideToast();
  }

  function beginPlay() {
    state.mode = "play";
    state.playStart = performance.now();
    state.hold = 0;
    state.beatTimer = 0;
    state.remaining = state.stageLimit;
    state.lastTickSec = -1;
    const stage = STAGES[state.stageIndex];
    const need = Math.round(state.threshold * 100);
    $("hint").textContent = `${stage.hint} · 일치도 ${need}% 이상을 2초 유지`;
  }

  function timeOut() {
    if (state.mode !== "play") return;
    state.mode = "timeout";
    state.timeoutStart = performance.now();
    state.hold = 0;
    state.matched = new Map();
    state.pointNodes = new Map();

    Audio.silence();
    showToast("시간 초과", "이번 도안은 다시 엮어 봅시다", 2200);
  }

  function clearStage() {
    state.mode = "clear";
    state.clearStart = performance.now();
    state.hold = 2;
    state.stageTimes[state.stageIndex] =
      (performance.now() - state.playStart) / 1000;

    Audio.chord();
    Audio.silence();
    showToast("완성", STAGES[state.stageIndex].story, 2300);
  }

  function advanceStage() {
    hideToast();
    if (state.stageIndex >= STAGES.length - 1) {
      finishGame();
      return;
    }
    state.stageIndex += 1;
    beginPreview();
  }

  function finishGame() {
    state.mode = "ending";
    state.totalTime = state.stageTimes.reduce((a, b) => a + (b || 0), 0);
    Audio.silence();
    showHud(false);

    const art = buildArtwork();
    let url = "";
    try {
      url = art.toDataURL("image/png");
    } catch (err) {
      url = "";
    }

    const img = $("artImg");
    img.src = url;
    const dl = $("downloadBtn");
    dl.href = url || "#";
    dl.download = "tangled-shapes.png";

    $("statTotal").textContent = formatTime(state.totalTime);

    let hardest = 0;
    for (let i = 1; i < state.stageTimes.length; i++) {
      if ((state.stageTimes[i] || 0) > (state.stageTimes[hardest] || 0)) {
        hardest = i;
      }
    }
    $("statHard").textContent = `${STAGES[hardest].name} · ${formatTime(
      state.stageTimes[hardest] || 0
    )}`;
    $("statLevel").textContent = state.level.label;

    hideAllScreens();
    $("endScreen").classList.remove("hidden");
  }

  function restartGame() {
    hideAllScreens();
    showHud(true);
    hideToast();
    state.stageIndex = 0;
    state.stageTimes = [];
    state.hold = 0;
    state.ratio = 0;
    state.matched = new Map();
    state.points = [];
    state.dragIndex = -1;
    beginPreview();
  }

  async function startGame(asDebug) {
    Audio.init();
    Audio.resume();

    const useDebug = !!asDebug;
    state.debug = useDebug;
    state.levelKey = state.selectedLevel;
    state.level = LEVELS[state.levelKey] || LEVELS.beginner;
    STAGES = buildStages(state.levelKey);

    const startBtn = $("startBtn");
    if (!useDebug) {
      startBtn.disabled = true;
      startBtn.textContent = "카메라 연결 중...";
      const ok = await prepareCamera();
      startBtn.disabled = false;
      startBtn.textContent = "웹캠으로 시작하기";
      if (!ok) return;
    }

    $("debugBadge").classList.toggle("hidden", !useDebug);
    hideAllScreens();
    showHud(true);
    hideToast();

    state.stageIndex = 0;
    state.stageTimes = [];
    state.hold = 0;
    state.ratio = 0;
    state.matched = new Map();
    state.points = [];
    state.dragIndex = -1;

    if (useDebug) initVirtualPoints();
    beginPreview();
  }

  /* ----------------------------------------------------------
     마우스 테스트용 가상 손가락
     ---------------------------------------------------------- */
  function initVirtualPoints() {
    const stage = STAGES[state.stageIndex];
    const radius = nodeRadius();
    const pts = [];

    // 목표 노드 하나에 손끝 하나씩 (최대 20개)
    for (let i = 0; i < stage.nodes.length; i++) {
      const node = nodeScreen(stage.nodes[i]);
      const tip = stage.tips[i % stage.tips.length];
      const ang = i * 2.399 + 0.7;
      const off = radius * 1.4;

      pts.push({
        x: clamp(node.x + Math.cos(ang) * off, 26, W - 26),
        y: clamp(node.y + Math.sin(ang) * off * 0.78, 26, H - 26),
        tip,
        label: String(i + 1),
        visible: true,
      });
    }

    state.virtualPoints = pts;
  }

  function toggleDebug() {
    if (
      state.mode === "title" ||
      state.mode === "ending" ||
      !$("aboutScreen").classList.contains("hidden") ||
      !$("fallbackScreen").classList.contains("hidden")
    ) {
      startGame(true);
      return;
    }

    state.debug = !state.debug;
    state.matched = new Map();
    state.hold = 0;
    state.dragIndex = -1;
    $("debugBadge").classList.toggle("hidden", !state.debug);

    if (state.debug) {
      initVirtualPoints();
      $("hint").textContent = "가상 손가락을 끌어다 매듭 자리에 맞추세요.";
    } else {
      const stage = STAGES[state.stageIndex];
      $("hint").textContent = stage.hint;
    }
  }

  /* ----------------------------------------------------------
     손끝 수집 + 탐욕(Greedy) 매칭
     ---------------------------------------------------------- */
  function collectFingers() {
    const stage = STAGES[state.stageIndex];
    const out = [];

    if (state.debug) {
      for (const p of state.virtualPoints) {
        if (!p.visible) continue;
        out.push({ x: p.x, y: p.y, tip: p.tip });
      }
      return out;
    }

    if (state.camera !== "ready") return out;

    const m = videoMap();
    for (const lm of latestHands) {
      if (!Array.isArray(lm)) continue;
      for (const idx of stage.tips) {
        const p = lm[idx];
        if (!p) continue;
        const x = m.ox + (1 - p.x) * m.dw;
        const y = m.oy + p.y * m.dh;
        if (x < -60 || x > W + 60 || y < -60 || y > H + 60) continue;
        out.push({ x, y, tip: idx });
      }
    }
    return out;
  }

  function computeMatch() {
    const stage = STAGES[state.stageIndex];
    const area = playArea();
    const radius = nodeRadius();
    const nodes = stage.nodes.map((n) => ({
      x: area.x + n.x * area.w,
      y: area.y + n.y * area.h,
    }));
    const pts = collectFingers();

    const pairs = [];
    for (let i = 0; i < pts.length; i++) {
      for (let j = 0; j < nodes.length; j++) {
        const dx = pts[i].x - nodes[j].x;
        const dy = pts[i].y - nodes[j].y;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d <= radius) pairs.push({ i, j, d });
      }
    }
    pairs.sort((a, b) => a.d - b.d);

    const usedP = new Set();
    const usedN = new Set();
    const matched = new Map();
    const pointNodes = new Map();

    for (const pr of pairs) {
      if (usedP.has(pr.i) || usedN.has(pr.j)) continue;
      usedP.add(pr.i);
      usedN.add(pr.j);
      matched.set(pr.j, pts[pr.i]);
      pointNodes.set(pts[pr.i], pr.j);
    }

    const prev = state.matched;
    const now = performance.now();
    for (const [j, p] of matched) {
      if (!prev.has(j) && now - lastPluckAt > 55) {
        lastPluckAt = now;
        const freq = [392, 440, 494, 587, 659, 784, 880, 1046][j % 8];
        Audio.match(freq);
        burst(p.x, p.y);
      }
    }

    state.matched = matched;
    state.pointNodes = pointNodes;
    state.points = pts;
    state.ratio = matched.size / stage.nodes.length;
  }

  /* ----------------------------------------------------------
     파티클 — 한지 조각 / 실밥
     ---------------------------------------------------------- */
  function burst(x, y) {
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 30 + Math.random() * 110;
      particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0.45 + Math.random() * 0.55,
        color: OHAENG[Math.floor(Math.random() * OHAENG.length)],
        r: 1.2 + Math.random() * 2,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 8,
        square: Math.random() < 0.5,
      });
    }
    if (particles.length > 350) particles.splice(0, particles.length - 350);
  }

  function drawParticles() {
    for (const p of particles) {
      ctx.save();
      ctx.globalAlpha = clamp(p.life, 0, 1);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.square) {
        ctx.fillRect(-p.r, -p.r * 0.7, p.r * 2, p.r * 1.4);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  /* ----------------------------------------------------------
     업데이트 (게임 로직)
     ---------------------------------------------------------- */
  function update(now, dt) {
    if (state.mode === "preview") {
      if (now - state.previewStart >= 3200) beginPlay();
    } else if (state.mode === "play") {
      computeMatch();
      state.remaining = Math.max(0, state.remaining - dt);

      if (state.remaining <= 0) {
        timeOut();
      } else {
        if (state.ratio >= state.threshold - 1e-6) {
          state.hold = Math.min(2, state.hold + dt);
          if (state.hold >= 2) clearStage();
        } else {
          state.hold = Math.max(0, state.hold - dt * 1.2);
        }

        // 마지막 10초: 초침 소리 (째각)
        if (state.remaining <= 10) {
          const sec = Math.ceil(state.remaining);
          if (sec !== state.lastTickSec) {
            state.lastTickSec = sec;
            Audio.tick(sec % 2 === 0, state.remaining <= 5);
          }
        }

        // 현 소리는 실을 당겨 매듭이 조여질 때만
        if (state.hold > 0.01) {
          Audio.tension(0.35 + state.ratio * 0.45);
        } else {
          Audio.tension(0);
        }
      }
    } else if (state.mode === "clear") {
      if (now - state.clearStart >= 2400) advanceStage();
    } else if (state.mode === "timeout") {
      if (now - state.timeoutStart >= 2200) {
        hideToast();
        beginPreview();
      }
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
      p.vy *= 0.96;
      p.rot += p.vr * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
  }

  /* ----------------------------------------------------------
     HUD
     ---------------------------------------------------------- */
  function updateHud(now) {
    if (state.mode === "title" || state.mode === "ending") return;

    $("matchValue").textContent = Math.round(state.ratio * 100) + "%";
    $("matchFill").style.width = (state.ratio * 100).toFixed(1) + "%";
    $("holdFill").style.width = ((state.hold / 2) * 100).toFixed(1) + "%";
    $("holdValue").textContent = state.hold.toFixed(1) + "s";

    const stage = STAGES[state.stageIndex];
    const limit = state.stageLimit || stage.timeLimit || 60;
    const left = Math.max(0, state.remaining);
    const totalSec = Math.ceil(left);
    const mm = Math.floor(totalSec / 60);
    const ss = String(totalSec % 60).padStart(2, "0");

    $("timeValue").textContent = `${mm}:${ss}`;
    $("timeFill").style.width = Math.max(0, (left / limit) * 100) + "%";

    const urgent =
      (state.mode === "play" || state.mode === "timeout") && left <= 10;
    $("timeValue").classList.toggle("danger", urgent);
    $("hud").classList.toggle("urgent", urgent);
    $("timeFill").classList.toggle("danger", urgent);

    if (state.mode === "preview") {
      const cd = Math.max(
        0,
        Math.ceil((3200 - (now - state.previewStart)) / 1000)
      );
      $("hint").textContent = `${stage.hint} · ${cd}`;
    }
  }

  /* ----------------------------------------------------------
     실 그리기 — 꼬임, 꿰매기, 매듭
     ---------------------------------------------------------- */
  function drawBundleSeg(A, B, t0, t1, seed, alpha) {
    if (t1 - t0 < 0.001) return;

    const dx = B.x - A.x;
    const dy = B.y - A.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;

    // 종이 위에 드리운 실 그림자
    ctx.save();
    ctx.strokeStyle = `rgba(60,45,25,${0.09 * alpha})`;
    ctx.lineWidth = 18;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(A.x + dx * t0 + 1.6, A.y + dy * t0 + 2.6);
    ctx.lineTo(A.x + dx * t1 + 1.6, A.y + dy * t1 + 2.6);
    ctx.stroke();
    ctx.restore();

    // 색실 묶음: 양 끝(매듭)에서 모이고 가운데에서 살짝 벌어진다
    const K = 6;
    for (let k = 0; k < K; k++) {
      const color = BUNDLE[(seed * 2 + k) % BUNDLE.length];
      const base = (k - (K - 1) / 2) * 2.6;
      const wob = Math.sin(k * 2.3 + seed * 1.7) * 2.1;
      const steps = 11;

      ctx.beginPath();
      for (let s = 0; s <= steps; s++) {
        const t = t0 + (t1 - t0) * (s / steps);
        const taper = Math.sin(Math.PI * t);
        const off =
          taper * (base + wob) +
          Math.sin(t * Math.PI * 2 + k * 1.7 + seed) * 1.7 * taper;
        const x = A.x + dx * t + nx * off;
        const y = A.y + dy * t + ny * off;
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = hexToRgba(color, 0.95 * alpha);
      ctx.lineWidth = k === 2 ? 1.8 : 1.3;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.stroke();
    }
  }

  function drawStitchGuide(now) {
    const stage = STAGES[state.stageIndex];

    ctx.save();
    ctx.lineCap = "round";

    // 아주 옅은 실선
    ctx.strokeStyle = "rgba(43,35,24,0.09)";
    ctx.lineWidth = 0.8;
    for (const [a, b] of stage.edges) {
      const A = nodeScreen(stage.nodes[a]);
      const B = nodeScreen(stage.nodes[b]);
      ctx.beginPath();
      ctx.moveTo(A.x, A.y);
      ctx.lineTo(B.x, B.y);
      ctx.stroke();
    }

    // 바느질 점선
    ctx.strokeStyle = "rgba(43,35,24,0.3)";
    ctx.lineWidth = 1.15;
    for (const [a, b] of stage.edges) {
      const A = nodeScreen(stage.nodes[a]);
      const B = nodeScreen(stage.nodes[b]);
      const len = Math.hypot(B.x - A.x, B.y - A.y) || 1;
      const ang = Math.atan2(B.y - A.y, B.x - A.x);
      const dx = Math.cos(ang) * 2.4;
      const dy = Math.sin(ang) * 2.4;
      const n = Math.max(2, Math.floor(len / 12));
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        const x = A.x + (B.x - A.x) * t;
        const y = A.y + (B.y - A.y) * t;
        ctx.beginPath();
        ctx.moveTo(x - dx, y - dy);
        ctx.lineTo(x + dx, y + dy);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  function drawPreviewThread(progress, now) {
    const stage = STAGES[state.stageIndex];
    const total = progress * stage.edges.length;

    ctx.save();
    ctx.lineCap = "round";

    for (let i = 0; i < stage.edges.length; i++) {
      const t = clamp(total - i, 0, 1);
      if (t <= 0) break;

      const [a, b] = stage.edges[i];
      const A = nodeScreen(stage.nodes[a]);
      const B = nodeScreen(stage.nodes[b]);
      const ex = A.x + (B.x - A.x) * t;
      const ey = A.y + (B.y - A.y) * t;

      drawBundleSeg(A, B, 0, t, i * 2, 0.98);

      if (t < 1) {
        // 실 묶음의 끝(당겨지는 지점)
        ctx.beginPath();
        ctx.arc(ex, ey, 4.2, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255,252,244,0.95)";
        ctx.fill();
        ctx.strokeStyle = "rgba(60,45,25,0.3)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  function drawThread(now, boost) {
    const stage = STAGES[state.stageIndex];
    const b = boost || 1;

    const edges = [];
    stage.edges.forEach(([a, bb], idx) => {
      if (!state.matched.has(a) || !state.matched.has(bb)) return;
      edges.push({
        idx,
        A: nodeScreen(stage.nodes[a]),
        B: nodeScreen(stage.nodes[bb]),
      });
    });
    if (!edges.length) return;

    // 교차점 계산: 홀/짝으로 위/아래를 정해 직조
    const cuts = edges.map(() => []);
    for (let i = 0; i < edges.length; i++) {
      for (let j = i + 1; j < edges.length; j++) {
        const hit = segIntersect(
          edges[i].A,
          edges[i].B,
          edges[j].A,
          edges[j].B
        );
        if (!hit) continue;
        const over = (edges[i].idx + edges[j].idx) % 2 === 0;
        cuts[i].push({ t: hit.t, over });
        cuts[j].push({ t: hit.u, over: !over });
      }
    }

    ctx.save();
    ctx.lineCap = "round";

    edges.forEach((e, i) => {
      const len = Math.hypot(e.B.x - e.A.x, e.B.y - e.A.y) || 1;
      const gapT = 7 / len;
      const under = cuts[i]
        .filter((c) => !c.over)
        .map((c) => c.t)
        .sort((x, y) => x - y);

      let intervals = [[0, 1]];
      for (const t of under) {
        const next = [];
        for (const [s0, s1] of intervals) {
          if (t <= s0 || t >= s1) {
            next.push([s0, s1]);
            continue;
          }
          if (t - gapT > s0) next.push([s0, Math.max(s0, t - gapT)]);
          if (t + gapT < s1) next.push([Math.min(s1, t + gapT), s1]);
        }
        intervals = next;
      }

      for (const [s0, s1] of intervals) {
        if (s1 - s0 < 0.012) continue;
        drawBundleSeg(e.A, e.B, s0, s1, e.idx * 2, 0.95 * b);
      }
    });

    // 위로 지나가는 실의 교차 표시 (매듭처럼 밝게)
    edges.forEach((e, i) => {
      cuts[i]
        .filter((c) => c.over)
        .forEach((c) => {
          const x = e.A.x + (e.B.x - e.A.x) * c.t;
          const y = e.A.y + (e.B.y - e.A.y) * c.t;
          ctx.fillStyle = `rgba(255,250,238,${0.8 * b})`;
          ctx.beginPath();
          ctx.arc(x, y, 1.7, 0, Math.PI * 2);
          ctx.fill();
        });
    });

    ctx.restore();
  }

  function drawKnots(stage, now, boost) {
    const b = boost || 1;
    const compact = !!stage.clusters;
    const r = compact
      ? Math.max(12, Math.min(17, W * 0.019))
      : nodeRadius() * 0.6;

    stage.nodes.forEach((n, j) => {
      if (!state.matched.has(j)) return;
      const s = nodeScreen(n);

      // 실이 지나가는 방향을 구해 고리를 그 방향에 맞춤
      let rot = 0.6;
      for (const [a, b2] of stage.edges) {
        if (a !== j && b2 !== j) continue;
        const other = a === j ? b2 : a;
        const q = nodeScreen(stage.nodes[other]);
        rot = Math.atan2(q.y - s.y, q.x - s.x) + Math.PI / 2;
        break;
      }

      ctx.save();

      // 레퍼런스처럼 여러 색실이 엉킨 매듭 고리
      const loops = 6;
      for (let k = 0; k < loops; k++) {
        const color = BUNDLE[(j * 2 + k) % BUNDLE.length];
        const ang = rot + (k - (loops - 1) / 2) * 0.26;
        const rr = r * (0.6 + 0.055 * ((k * 3 + j) % 4));
        const ox = Math.cos(k * 2.1 + j * 1.3) * r * 0.13;
        const oy = Math.sin(k * 1.7 + j * 0.9) * r * 0.13;

        ctx.beginPath();
        ctx.ellipse(s.x + ox, s.y + oy, rr, rr * 0.46, ang, 0, Math.PI * 2);
        ctx.strokeStyle = hexToRgba(color, 0.9 * b);
        ctx.lineWidth = 1.55;
        ctx.stroke();
      }

      // 안쪽의 잔매듭
      ctx.strokeStyle = hexToRgba(BUNDLE[j % BUNDLE.length], 0.9 * b);
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.ellipse(s.x, s.y, r * 0.3, r * 0.16, rot + 0.9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(s.x, s.y, r * 0.28, r * 0.14, rot - 0.8, 0, Math.PI * 2);
      ctx.stroke();

      // 삐져나온 실 끝 (레퍼런스의 느슨한 고리)
      for (let k = 0; k < 2; k++) {
        const col = BUNDLE[(j + 2 + k * 2) % BUNDLE.length];
        const from = rot + (k === 0 ? -1.3 : 1.1);
        ctx.beginPath();
        ctx.arc(
          s.x,
          s.y,
          r * (0.74 + 0.16 * k),
          from,
          from + Math.PI * 1.25
        );
        ctx.strokeStyle = hexToRgba(col, 0.82 * b);
        ctx.lineWidth = 1.35;
        ctx.stroke();
      }

      // 매듭 구슬
      ctx.beginPath();
      ctx.arc(s.x, s.y, 2.8, 0, Math.PI * 2);
      ctx.fillStyle = "#fdf8ec";
      ctx.fill();
      ctx.strokeStyle = "rgba(43,35,24,0.45)";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.restore();
    });
  }

  function drawTargetNodes(now) {
    const stage = STAGES[state.stageIndex];
    const stageColor = STAGE_COLORS[state.stageIndex];
    const compact = !!stage.clusters;
    const radius = compact
      ? Math.max(13, Math.min(19, W * 0.017))
      : visualNodeRadius();
    const reach = nodeRadius();

    // 손 모양 자리 윤곽
    if (compact) {
      stage.clusters.forEach((cl) => {
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;

        for (let k = 0; k < cl.count; k++) {
          const p = nodeScreen(stage.nodes[cl.start + k]);
          minX = Math.min(minX, p.x);
          maxX = Math.max(maxX, p.x);
          minY = Math.min(minY, p.y);
          maxY = Math.max(maxY, p.y);
        }

        const cx = (minX + maxX) / 2;
        const cy = (minY + maxY) / 2;
        const rx = Math.max(34, (maxX - minX) / 2 + 18);
        const ry = Math.max(30, (maxY - minY) / 2 + 18);

        ctx.save();
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.setLineDash([3, 9]);
        ctx.strokeStyle = "rgba(43,35,24,0.13)";
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.font = '500 10px "AppleMyungjo","Nanum Myeongjo",serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(43,35,24,0.34)";
        ctx.fillText(cl.label, cx, maxY + 28);
        ctx.restore();
      });
    }

    stage.nodes.forEach((n, j) => {
      const s = nodeScreen(n);
      const col = FINGER_COLORS[n.tip] || stageColor;
      const pulse = 0.5 + 0.5 * Math.sin(now / 620 + j * 0.9);

      ctx.save();

      if (!compact) {
        // 넉넉한 판정 범위 (아주 옅게)
        ctx.beginPath();
        ctx.ellipse(s.x, s.y, reach, reach * 0.82, 0, 0, Math.PI * 2);
        ctx.setLineDash([1, 16]);
        ctx.lineDashOffset = now / 220;
        ctx.strokeStyle = hexToRgba(col, 0.1);
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // 목표 자리
      ctx.beginPath();
      ctx.ellipse(s.x, s.y, radius, radius * 0.82, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,252,244,0.55)";
      ctx.fill();
      ctx.setLineDash(compact ? [2, 4] : [2, 8]);
      ctx.strokeStyle = hexToRgba(col, 0.6 + 0.18 * pulse);
      ctx.lineWidth = compact ? 1.5 : 1.7;
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.arc(s.x, s.y, 2.2, 0, Math.PI * 2);
      ctx.fillStyle = hexToRgba(col, 0.8);
      ctx.fill();

      // 숫자 (20점 스테이지는 생략)
      if (stage.nodes.length <= 10) {
        ctx.font = compact
          ? '600 8px "AppleMyungjo","Nanum Myeongjo",serif'
          : '600 12px "AppleMyungjo","Nanum Myeongjo",serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(43,35,24,0.46)";
        ctx.fillText(
          String(j + 1),
          s.x,
          s.y - radius - (compact ? 9 : 13)
        );
      }

      ctx.restore();
    });
  }

  function drawHoldRing(now) {
    const area = playArea();
    const cx = W / 2;
    const cy = area.y - 40;
    const r = 36;
    const p = clamp(state.hold / 2, 0, 1);
    const full = p >= 0.999;
    const color = full ? "#ffd166" : STAGE_COLORS[state.stageIndex];
    const pulse = 0.5 + 0.5 * Math.sin(now / 160);

    ctx.save();

    // 바탕 고리
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(43,35,24,0.14)";
    ctx.lineWidth = 6;
    ctx.stroke();

    if (p > 0) {
      // 채워지는 게이지
      ctx.beginPath();
      ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.lineWidth = 6;
      ctx.lineCap = "round";
      ctx.shadowColor = color;
      ctx.shadowBlur = 18 + 12 * pulse * p;
      ctx.stroke();
      ctx.shadowBlur = 0;

      // 꿰맨 자국
      const ticks = Math.max(2, Math.floor(p * 32));
      for (let k = 0; k < ticks; k++) {
        const ang = -Math.PI / 2 + (k / 32) * Math.PI * 2 * p;
        const x1 = cx + Math.cos(ang) * (r - 6);
        const y1 = cy + Math.sin(ang) * (r - 6);
        const x2 = cx + Math.cos(ang) * (r + 6);
        const y2 = cy + Math.sin(ang) * (r + 6);
        ctx.strokeStyle = hexToRgba(color, 0.5);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      if (full) {
        ctx.beginPath();
        ctx.arc(cx, cy, r + 9, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255,209,102,${0.3 + 0.35 * pulse})`;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    if (p > 0.001) {
      ctx.font = '600 19px "AppleMyungjo","Nanum Myeongjo",serif';
      ctx.fillStyle = full ? "#b23b2e" : "rgba(43,35,24,0.78)";
      ctx.fillText(state.hold.toFixed(1), cx, cy - 3);

      ctx.font = '500 9px "AppleMyungjo","Nanum Myeongjo",serif';
      ctx.fillStyle = full ? "rgba(178,59,46,0.8)" : "rgba(43,35,24,0.45)";
      ctx.fillText("초", cx, cy + 13);
    } else {
      ctx.font = '500 11px "AppleMyungjo","Nanum Myeongjo",serif';
      ctx.fillStyle = "rgba(43,35,24,0.45)";
      ctx.fillText("묶기", cx, cy + 0.5);
    }

    ctx.restore();
  }

  // 홀드 게이지가 차오르는 것을 화면 전체로 보여 주는 빛
  function drawHoldGlow(now) {
    if (state.mode !== "play" || state.hold <= 0.01) return;

    const p = clamp(state.hold / 2, 0, 1);
    const rgb = p >= 0.999 ? "255,209,102" : "125,255,212";

    const g = ctx.createRadialGradient(
      W / 2,
      H / 2,
      Math.min(W, H) * 0.3,
      W / 2,
      H / 2,
      Math.max(W, H) * 0.72
    );
    g.addColorStop(0, `rgba(${rgb},0)`);
    g.addColorStop(1, `rgba(${rgb},${0.05 + 0.16 * p})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    const inset = 7 + (1 - p) * 5;
    ctx.strokeStyle = `rgba(${rgb},${0.08 + 0.42 * p})`;
    ctx.lineWidth = 2 + 6 * p;
    ctx.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
  }

  // 마지막 10초의 긴박 효과
  function drawUrgency(now) {
    if (state.mode !== "play" || state.remaining > 10) return;

    const k = 1 - clamp(state.remaining / 10, 0, 1);
    const beat = state.remaining <= 5 ? 100 : 170;
    const pulse = 0.5 + 0.5 * Math.sin(now / beat);
    const a = 0.08 + 0.2 * k + 0.1 * pulse * k;

    const g = ctx.createRadialGradient(
      W / 2,
      H / 2,
      Math.min(W, H) * 0.24,
      W / 2,
      H / 2,
      Math.max(W, H) * 0.74
    );
    g.addColorStop(0, "rgba(178,59,46,0)");
    g.addColorStop(0.55, `rgba(178,59,46,${a * 0.35})`);
    g.addColorStop(1, `rgba(178,59,46,${a})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = `rgba(178,59,46,${0.3 + 0.55 * pulse * k})`;
    ctx.lineWidth = 5 + 9 * pulse * k;
    ctx.strokeRect(4, 4, W - 8, H - 8);

    // 남은 초를 화면 중앙 위쪽에 크게
    if (state.remaining <= 5) {
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = '600 26px "AppleMyungjo","Nanum Myeongjo",serif';
      ctx.fillStyle = `rgba(178,59,46,${0.5 + 0.4 * pulse})`;
      ctx.fillText("서두르세요", W / 2, H - 84);
      ctx.restore();
    }
  }

  function drawPreviewCountdown(now) {
    const elapsed = now - state.previewStart;
    const left = Math.ceil((3200 - elapsed) / 1000);
    if (left <= 0) return;

    const area = playArea();

    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = '500 18px "AppleMyungjo","Nanum Myeongjo",serif';
    ctx.fillStyle = "rgba(43,35,24,0.45)";
    ctx.fillText("도안 미리보기", W / 2, area.y - 78);

    ctx.font = '600 44px "AppleMyungjo","Nanum Myeongjo",serif';
    ctx.fillStyle = "rgba(43,35,24,0.72)";
    ctx.fillText(String(left), W / 2, area.y - 38);
    ctx.restore();
  }

  function drawVirtual(now) {
    if (!state.debug) return;

    state.virtualPoints.forEach((p, i) => {
      if (!p.visible) return;

      const active = state.dragIndex === i;
      const r = active ? 18 : 15;
      const col = FINGER_COLORS[p.tip] || "#2f5f8f";

      ctx.save();

      // 부드러운 받침
      ctx.beginPath();
      ctx.arc(p.x, p.y, r + 5, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(253,249,241,0.65)";
      ctx.fill();

      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = "#fffcf4";
      ctx.fill();
      ctx.lineWidth = active ? 3 : 2.2;
      ctx.strokeStyle = col;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(p.x, p.y, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();

      ctx.font = '600 10px "AppleMyungjo","Nanum Myeongjo",serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(43,35,24,0.8)";
      ctx.fillText(p.label, p.x, p.y + 0.5);

      if (active) {
        const finger = FINGER_NAMES[p.tip] || "";
        ctx.font = '500 12px "Pretendard","Apple SD Gothic Neo",sans-serif';
        ctx.fillStyle = col;
        ctx.fillText(`${finger} 손끝`, p.x, p.y - r - 14);
      }

      ctx.restore();
    });
  }

  /* ----------------------------------------------------------
     배경 / 화면
     ---------------------------------------------------------- */
  function drawPaperBase() {
    if (!paperCanvas) buildPaperTexture();
    ctx.drawImage(paperCanvas, 0, 0, W, H);
  }

  // 45도로 내려다보는 탁자 면
  function drawTablePlane(now) {
    const a = playArea();
    const c = tableCorners();

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(c[0].x, c[0].y);
    for (let i = 1; i < c.length; i++) ctx.lineTo(c[i].x, c[i].y);
    ctx.closePath();

    ctx.shadowColor = "rgba(70,50,25,0.26)";
    ctx.shadowBlur = 34;
    ctx.shadowOffsetY = 20;
    ctx.fillStyle = "rgba(255,252,245,0.16)";
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    const g = ctx.createLinearGradient(0, a.y, 0, a.y + a.h);
    g.addColorStop(0, "rgba(255,253,247,0.08)");
    g.addColorStop(1, "rgba(236,223,200,0.12)");
    ctx.fillStyle = g;
    ctx.fill();

    ctx.strokeStyle = "rgba(43,35,24,0.16)";
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // 원근 격자
    ctx.strokeStyle = "rgba(43,35,24,0.045)";
    ctx.lineWidth = 1;
    for (let i = 1; i < 6; i++) {
      const u = i / 6;
      const p1 = nodeScreen({ x: u, y: 0.04 });
      const p2 = nodeScreen({ x: u, y: 0.96 });
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }
    for (let j = 1; j < 5; j++) {
      const v = 0.04 + 0.92 * (j / 5);
      const p1 = nodeScreen({ x: 0.02, y: v });
      const p2 = nodeScreen({ x: 0.98, y: v });
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }

    ctx.restore();
  }

  // 화면 한쪽에 놓인 작은 실뭉치 (레퍼런스의 엉킨 실타래)
  function drawSpool(now) {
    if (state.debug || W < 760) return;
    const x = 86;
    const y = H - 96;
    const breathe = 1 + 0.03 * Math.sin(now / 900);

    ctx.save();
    ctx.globalAlpha = 0.8;

    for (let k = 0; k < 18; k++) {
      const color = BUNDLE[k % BUNDLE.length];
      const ang = (k / 18) * Math.PI + now / 16000 + k * 0.45;
      const rx = (22 + (k % 5) * 4) * breathe;
      const ry = (13 + (k % 4) * 3) * breathe;

      ctx.beginPath();
      ctx.ellipse(
        x + Math.cos(k * 1.7) * 3,
        y + Math.sin(k * 2.3) * 2,
        rx,
        ry,
        ang,
        0,
        Math.PI * 2
      );
      ctx.strokeStyle = hexToRgba(color, 0.5);
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // 가운데 매듭
    ctx.strokeStyle = "rgba(60,45,25,0.35)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, 3.2, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  function drawVideo() {
    if (state.camera !== "ready") return;
    if (videoEl.readyState < 2 || !videoEl.videoWidth) return;

    const m = videoMap();
    ctx.save();
    ctx.globalAlpha = 0.64;
    if ("filter" in ctx) {
      ctx.filter =
        "sepia(0.46) saturate(0.82) contrast(1.03) brightness(1.05)";
    }
    ctx.translate(W, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(videoEl, m.ox, m.oy, m.dw, m.dh);
    ctx.restore();

    // 한지 너머로 비치는 듯한 워시
    ctx.fillStyle = "rgba(252,247,238,0.24)";
    ctx.fillRect(0, 0, W, H);
  }

  function drawFingerMarkers() {
    const stage = STAGES[state.stageIndex];
    const mr = Math.max(5.5, Math.min(8.5, W * 0.0075));

    for (const p of state.points) {
      const col = FINGER_COLORS[p.tip] || "#2f5f8f";
      const nodeIdx = state.pointNodes.get(p);
      const matched = nodeIdx !== undefined;

      ctx.save();

      // 연결된 손끝 → 매듭까지 이어지는 짧은 실
      if (matched) {
        const n = nodeScreen(stage.nodes[nodeIdx]);
        ctx.setLineDash([2, 3]);
        ctx.strokeStyle = hexToRgba(col, 0.55);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(n.x, n.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // 밝은 받침 + 색 고리
      ctx.beginPath();
      ctx.arc(p.x, p.y, mr + 4, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(253,249,241,0.6)";
      ctx.fill();

      ctx.beginPath();
      ctx.arc(p.x, p.y, mr, 0, Math.PI * 2);
      ctx.fillStyle = "#fffcf4";
      ctx.fill();
      ctx.lineWidth = matched ? 2.8 : 2.1;
      ctx.strokeStyle = col;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.4, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();

      if (matched) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, mr + 3.5, 0, Math.PI * 2);
        ctx.strokeStyle = hexToRgba(col, 0.35);
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  function drawStage(now) {
    if (state.mode === "preview") {
      const p = easeOutCubic(clamp((now - state.previewStart) / 2400, 0, 1));
      drawTargetNodes(now);
      drawPreviewThread(p, now);
      drawPreviewCountdown(now);
    } else if (state.mode === "play") {
      drawTargetNodes(now);
      drawStitchGuide(now);
      drawThread(now, 1);
      drawKnots(STAGES[state.stageIndex], now, 1);
      drawHoldRing(now);
      drawFingerMarkers();
    } else if (state.mode === "clear") {
      const pulse = 0.9 + 0.1 * Math.sin(now / 190);
      drawTargetNodes(now);
      drawThread(now, pulse);
      drawKnots(STAGES[state.stageIndex], now, pulse);
      drawFingerMarkers();
    }
  }

  function render(now) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, W, H);

    drawPaperBase();
    drawVideo();

    if (
      state.mode === "preview" ||
      state.mode === "play" ||
      state.mode === "clear" ||
      state.mode === "timeout"
    ) {
      drawTablePlane(now);
    }

    if (
      state.mode === "preview" ||
      state.mode === "play" ||
      state.mode === "clear"
    ) {
      drawSpool(now);

      // 마지막 5초에는 실이 아주 살짝 떨린다
      let sx = 0;
      let sy = 0;
      if (state.mode === "play" && state.remaining <= 5) {
        const amp = 0.6 + 1.6 * (1 - state.remaining / 5);
        sx = Math.sin(now / 40) * amp;
        sy = Math.cos(now / 33) * amp;
      }

      ctx.save();
      ctx.translate(sx, sy);
      drawStage(now);
      ctx.restore();
    }

    if (state.mode === "play") {
      drawHoldGlow(now);
      drawUrgency(now);
    }

    drawParticles();
    drawVirtual(now);
    updateHud(now);
  }

  /* ----------------------------------------------------------
     엔딩 아트워크 — 한지 위에 겹친 세 도안
     ---------------------------------------------------------- */
  function paintCord(g, A, B, seed) {
    const dx = B.x - A.x;
    const dy = B.y - A.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;

    g.strokeStyle = "rgba(70,52,30,0.1)";
    g.lineWidth = 20;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(A.x + 2, A.y + 3);
    g.lineTo(B.x + 2, B.y + 3);
    g.stroke();

    // 여러 색실이 함께 늘어난 묶음
    const K = 6;
    for (let k = 0; k < K; k++) {
      const color = BUNDLE[(seed * 2 + k) % BUNDLE.length];
      const base = (k - (K - 1) / 2) * 5.4;
      const wob = Math.sin(k * 2.2 + seed * 1.9) * 4.4;
      const steps = 14;

      g.beginPath();
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const taper = Math.sin(Math.PI * t);
        const off =
          taper * (base + wob) +
          Math.sin(t * Math.PI * 2 + k * 1.7 + seed) * 3.4 * taper;
        const x = A.x + dx * t + nx * off;
        const y = A.y + dy * t + ny * off;
        if (s === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.strokeStyle = color;
      g.lineWidth = k === 2 ? 5.5 : 4.2;
      g.lineCap = "round";
      g.lineJoin = "round";
      g.stroke();
    }
  }

  function paintPattern(g, stage, cx, cy, radius, rotation, color, alpha) {
    const nodes = stage.nodes.map((n) => {
      const dx = (n.x - 0.5) * 2;
      const dy = (n.y - 0.5) * 2;
      const c = Math.cos(rotation);
      const s = Math.sin(rotation);
      return {
        x: cx + (dx * c - dy * s) * radius,
        y: cy + (dx * s + dy * c) * radius,
      };
    });

    g.save();
    g.globalAlpha = alpha;

    stage.edges.forEach(([a, b], idx) => {
      paintCord(g, nodes[a], nodes[b], idx + stage.id * 5);
    });

    // 색실이 엉킨 매듭
    nodes.forEach((n, j) => {
      g.save();
      for (let k = 0; k < 6; k++) {
        g.beginPath();
        g.ellipse(
          n.x + Math.cos(k * 2.1 + j) * 2,
          n.y + Math.sin(k * 1.7 + j) * 2,
          12 - (k % 3) * 1.8,
          5.2 - (k % 2) * 0.9,
          0.5 + (k - 2.5) * 0.22 + j * 0.15,
          0,
          Math.PI * 2
        );
        g.strokeStyle = BUNDLE[(j * 2 + k) % BUNDLE.length];
        g.lineWidth = 2.8;
        g.stroke();
      }
      g.beginPath();
      g.arc(n.x, n.y, 3.2, 0, Math.PI * 2);
      g.fillStyle = "#fdf8ec";
      g.fill();
      g.strokeStyle = "rgba(43,35,24,0.4)";
      g.lineWidth = 1.6;
      g.stroke();
      g.restore();
    });

    g.restore();
  }

  function drawSeal(g, x, y, size, text) {
    g.save();
    g.translate(x, y);
    g.rotate(-0.05);
    g.fillStyle = "rgba(178,59,46,0.92)";
    g.fillRect(-size / 2, -size / 2, size, size);
    g.strokeStyle = "rgba(255,244,226,0.55)";
    g.lineWidth = 2;
    g.strokeRect(-size / 2 + 4, -size / 2 + 4, size - 8, size - 8);
    g.fillStyle = "rgba(255,244,226,0.95)";
    g.font = `600 ${Math.round(size * 0.5)}px "AppleMyungjo","Nanum Myeongjo",serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, 0, 3);
    g.restore();
  }

  function buildArtwork() {
    const size = 1400;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const g = c.getContext("2d");

    // 한지 바탕
    const bg = g.createLinearGradient(0, 0, size, size);
    bg.addColorStop(0, "#fdfaf3");
    bg.addColorStop(0.55, "#faf5ea");
    bg.addColorStop(1, "#eee2cd");
    g.fillStyle = bg;
    g.fillRect(0, 0, size, size);

    for (let i = 0; i < 120; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const r = 20 + Math.random() * 220;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(132,108,70,${0.014 + Math.random() * 0.022})`);
      gr.addColorStop(1, "rgba(132,108,70,0)");
      g.fillStyle = gr;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }

    for (let i = 0; i < 900; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const vertical = Math.random() < 0.55;
      const len = 10 + Math.random() * 90;
      g.strokeStyle = `rgba(120,100,68,${0.012 + Math.random() * 0.028})`;
      g.lineWidth = 0.7;
      g.beginPath();
      g.moveTo(x, y);
      if (vertical) g.lineTo(x + (Math.random() - 0.5) * 4, y + len);
      else g.lineTo(x + len, y + (Math.random() - 0.5) * 4);
      g.stroke();
    }

    // 겹친 다섯 도안
    const artConfig = [
      { scale: 0.46, rot: -0.08, alpha: 0.78 },
      { scale: 0.34, rot: 0.55, alpha: 0.72 },
      { scale: 0.27, rot: -0.75, alpha: 0.8 },
      { scale: 0.22, rot: 1.15, alpha: 0.85 },
      { scale: 0.17, rot: -1.35, alpha: 0.92 },
    ];

    STAGES.forEach((st, i) => {
      const cfg = artConfig[i] || artConfig[artConfig.length - 1];
      paintPattern(
        g,
        st,
        size / 2,
        size / 2,
        size * cfg.scale,
        cfg.rot,
        STAGE_COLORS[i],
        cfg.alpha
      );
    });

    // 테두리
    g.strokeStyle = "rgba(43,35,24,0.22)";
    g.lineWidth = 2;
    g.strokeRect(26, 26, size - 52, size - 52);
    g.strokeStyle = "rgba(43,35,24,0.1)";
    g.lineWidth = 1;
    g.strokeRect(34, 34, size - 68, size - 68);

    // 캡션
    g.textAlign = "center";
    g.fillStyle = "rgba(43,35,24,0.82)";
    g.font =
      '600 32px "AppleMyungjo","Nanum Myeongjo","Noto Serif KR",serif';
    g.fillText("꼬여야 산다", size / 2, size - 104);

    g.fillStyle = "rgba(43,35,24,0.4)";
    g.font =
      '500 17px "AppleMyungjo","Nanum Myeongjo","Noto Serif KR",serif';
    g.fillText("두 사람이 꿰매어 만든 하나의 실", size / 2, size - 68);

    drawSeal(g, size - 96, size - 96, 52, "結");

    return c;
  }

  /* ----------------------------------------------------------
     입력
     ---------------------------------------------------------- */
  function pointerPos(e) {
    const r = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) * (W / r.width),
      y: (e.clientY - r.top) * (H / r.height),
    };
  }

  function hitVirtual(p, x, y, limit) {
    const dx = p.x - x;
    const dy = p.y - y;
    return dx * dx + dy * dy <= limit * limit;
  }

  canvas.addEventListener("pointerdown", (e) => {
    if (!state.debug) return;
    if (state.mode === "title" || state.mode === "ending") return;

    const { x, y } = pointerPos(e);
    let best = -1;
    let bestD = Infinity;

    state.virtualPoints.forEach((p, i) => {
      if (!p.visible) return;
      if (!hitVirtual(p, x, y, 52)) return;
      const d = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });

    if (best >= 0) {
      state.dragIndex = best;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch (err) {
        /* 합성 이벤트 등 캡처가 불가능한 환경 */
      }
      e.preventDefault();
    }
  });

  function onPointerMove(e) {
    if (state.dragIndex < 0) return;
    const { x, y } = pointerPos(e);
    const p = state.virtualPoints[state.dragIndex];
    if (!p) return;
    p.x = clamp(x, 16, W - 16);
    p.y = clamp(y, 16, H - 16);
  }

  window.addEventListener("pointermove", onPointerMove);

  function endDrag() {
    state.dragIndex = -1;
  }

  window.addEventListener("pointerup", endDrag);
  window.addEventListener("pointercancel", endDrag);

  window.addEventListener("keydown", (e) => {
    if (e.key === "d" || e.key === "D") {
      e.preventDefault();
      toggleDebug();
    }
  });

  /* ----------------------------------------------------------
     버튼 연결
     ---------------------------------------------------------- */
  const levelButtons = Array.from(document.querySelectorAll(".levelBtn"));
  levelButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.level;
      if (!LEVELS[key]) return;
      state.selectedLevel = key;
      levelButtons.forEach((b) => b.classList.toggle("active", b === btn));
      $("levelNote").textContent = LEVELS[key].note;
    });
  });

  $("startBtn").addEventListener("click", () => startGame(false));
  $("mouseBtn").addEventListener("click", () => startGame(true));
  $("aboutBtn").addEventListener("click", () => {
    hideAllScreens();
    $("aboutScreen").classList.remove("hidden");
  });
  $("aboutBack").addEventListener("click", () => {
    hideAllScreens();
    $("titleScreen").classList.remove("hidden");
  });
  $("aboutStart").addEventListener("click", () => startGame(false));
  $("aboutMouse").addEventListener("click", () => startGame(true));
  $("fallbackMouseBtn").addEventListener("click", () => startGame(true));
  $("fallbackRetryBtn").addEventListener("click", () => location.reload());
  $("replayBtn").addEventListener("click", restartGame);

  /* ----------------------------------------------------------
     메인 루프
     ---------------------------------------------------------- */
  let lastFrame = performance.now();

  function frame(now) {
    const dt = clamp((now - lastFrame) / 1000, 0, 0.05);
    lastFrame = now;
    update(now, dt);
    render(now);
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);

  // 개발/테스트용 최소 훅 (게임 로직에는 영향 없음)
  window.__tangled = {
    state,
    get STAGES() {
      return STAGES;
    },
    nodeScreen,
    nodeRadius,
    beginPreview,
    finishGame,
  };
})();
