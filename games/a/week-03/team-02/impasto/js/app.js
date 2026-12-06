/* ============================================================================
   Impasto — Oil Painting Studio
   ----------------------------------------------------------------------------
   1. 유틸리티 / 상수
   2. 상태
   3. 캔버스 + 린넨 텍스처
   4. 히스토리
   5. 색 유틸리티
   6. 브러시 엔진 (강모 다발 + 임파스토)
   7. 붓 커서
   8. 팔레트 / 도구 UI
   9. 세척(오일) 애니메이션
  10. 포인터로 그리기
  11. 저장 / 지우기 / 단축키
  12. ml5 손 인식
  13. 부트스트랩
   ========================================================================== */

(() => {
  'use strict';

  /* ==========================================================================
     1. 유틸리티 / 상수
     ========================================================================== */

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const DOC_W = 880;
  const DOC_H = 586;
  const DPR = Math.min(window.devicePixelRatio || 1, 2);

  const PIGMENTS = [
    { key: 'white',     name: '티타늄 화이트', en: 'Titanium White',  hex: '#f3ecdb', x: 23, y: 34, s: 52, rot: -8 },
    { key: 'naples',    name: '네이플스 옐로', en: 'Naples Yellow',   hex: '#f0cf7a', x: 27, y: 57, s: 48, rot: 7 },
    { key: 'yellow',    name: '카드뮴 옐로',   en: 'Cadmium Yellow',  hex: '#f2b52c', x: 31, y: 27, s: 50, rot: -4 },
    { key: 'ochre',     name: '옐로 오커',     en: 'Yellow Ochre',    hex: '#c58a42', x: 35, y: 48, s: 54, rot: 10 },
    { key: 'orange',    name: '카드뮴 오렌지', en: 'Cadmium Orange',  hex: '#e8752f', x: 39, y: 68, s: 47, rot: -6 },
    { key: 'red',       name: '카드뮴 레드',   en: 'Cadmium Red',     hex: '#c62f3c', x: 43, y: 32, s: 56, rot: 3 },
    { key: 'alizarin',  name: '알리자린 크림슨', en: 'Alizarin Crimson', hex: '#8d2130', x: 47, y: 54, s: 50, rot: -9 },
    { key: 'sienna',    name: '버른 시에나',   en: 'Burnt Sienna',    hex: '#9c4b2a', x: 51, y: 26, s: 45, rot: 8 },
    { key: 'umber',     name: '로 우버',       en: 'Raw Umber',       hex: '#6c4a2f', x: 55, y: 46, s: 48, rot: -3 },
    { key: 'sap',       name: '샙 그린',       en: 'Sap Green',       hex: '#5d7b3c', x: 59, y: 67, s: 52, rot: 6 },
    { key: 'viridian',  name: '비리디언',      en: 'Viridian',        hex: '#1e6a58', x: 63, y: 30, s: 47, rot: -7 },
    { key: 'ultra',     name: '울트라마린',    en: 'Ultramarine',     hex: '#2a4a93', x: 67, y: 52, s: 54, rot: 4 },
    { key: 'prussian',  name: '프러시안 블루', en: 'Prussian Blue',   hex: '#17364f', x: 70, y: 36, s: 45, rot: -5 },
    { key: 'black',     name: '아이보리 블랙', en: 'Ivory Black',     hex: '#211d1a', x: 66, y: 69, s: 49, rot: 9 },
  ];

  const TOOLS = [
    { id: 'filbert', short: '필버트', name: '필버트 브러시', key: '1' },
    { id: 'flat',    short: '플랫',   name: '플랫 브러시',   key: '2' },
    { id: 'round',   short: '라운드', name: '라운드 브러시', key: '3' },
    { id: 'knife',   short: '나이프', name: '팔레트 나이프', key: '4' },
    { id: 'rag',     short: '헝겊',   name: '헝겊',          key: '5' },
  ];

  const TOOL_DEFS = {
    filbert: { density: 0.56, mix: 0.22, head: 'filbert' },
    flat:    { density: 0.74, mix: 0.18, head: 'flat' },
    round:   { density: 0.42, mix: 0.26, head: 'round' },
    knife:   { density: 0.5,  mix: 0.5 },
    rag:     { density: 0.5,  mix: 0 },
  };

  const HEAD_PATHS = {
    filbert: 'M61 289 C57 330 62 368 75 390 C88 368 93 330 89 289 Z',
    flat: 'M59 289 L91 289 L91 378 Q75 386 59 378 Z',
    round: 'M63 289 C53 332 62 374 75 390 C88 374 97 332 87 289 Z',
  };

  const ML5_URL = 'https://cdn.jsdelivr.net/npm/ml5@1.5.1/dist/ml5.min.js';

  /* ==========================================================================
     2. 상태
     ========================================================================== */

  const state = {
    tool: 'filbert',
    size: 46,
    load: 0.82,
    pigment: PIGMENTS[5],
    color: PIGMENTS[5].hex,
    washing: false,
    handMode: false,
    handReady: false,
    handPresent: false,
    pinching: false,
    pointerDown: false,
  };

  /* ==========================================================================
     3. 캔버스 + 린넨 텍스처
     ========================================================================== */

  let textureCanvas;
  let paintCanvas;
  let textureCtx;
  let paintCtx;
  let frameEl;

  function initCanvases() {
    textureCanvas = $('#texture');
    paintCanvas = $('#paint');
    frameEl = $('#canvasFrame');

    for (const canvas of [textureCanvas, paintCanvas]) {
      canvas.width = Math.round(DOC_W * DPR);
      canvas.height = Math.round(DOC_H * DPR);
    }

    textureCtx = textureCanvas.getContext('2d');
    paintCtx = paintCanvas.getContext('2d');

    for (const ctx of [textureCtx, paintCtx]) {
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      ctx.imageSmoothingEnabled = true;
    }

    paintCtx.lineCap = 'round';
    paintCtx.lineJoin = 'round';

    paintLinen();
  }

  // 안정적인 린넨 질감을 위한 시드 난수
  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeLinenTile() {
    const S = 512;
    const canvas = document.createElement('canvas');
    canvas.width = S;
    canvas.height = S;
    const g = canvas.getContext('2d');
    const rnd = mulberry32(20240612);

    g.fillStyle = '#f3f0e8';
    g.fillRect(0, 0, S, S);

    // 큰 얼룩 (물감이 스민 자국처럼)
    for (let i = 0; i < 16; i++) {
      const x = rnd() * S;
      const y = rnd() * S;
      const r = 40 + rnd() * 150;
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, `rgba(168, 165, 155, ${0.025 + rnd() * 0.03})`);
      grad.addColorStop(1, 'rgba(168, 165, 155, 0)');
      g.fillStyle = grad;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }

    // 날실 · 씨실
    for (let y = 0; y < S; y += 3) {
      const dark = y % 9 < 3;
      g.fillStyle = `rgba(112, 110, 102, ${dark ? 0.05 : 0.024})`;
      g.fillRect(0, y, S, 1);
      g.fillStyle = 'rgba(255, 255, 252, 0.04)';
      g.fillRect(0, y + 1, S, 1);
    }
    for (let x = 0; x < S; x += 3) {
      const dark = x % 9 < 3;
      g.fillStyle = `rgba(112, 110, 102, ${dark ? 0.044 : 0.022})`;
      g.fillRect(x, 0, 1, S);
      g.fillStyle = 'rgba(255, 255, 252, 0.045)';
      g.fillRect(x + 1, 0, 1, S);
    }

    // 섬유 보풀
    for (let i = 0; i < 420; i++) {
      const x = rnd() * S;
      const y = rnd() * S;
      const len = 2 + rnd() * 11;
      const vertical = rnd() > 0.5;
      g.strokeStyle = rnd() > 0.45
        ? `rgba(255, 254, 248, ${0.06 + rnd() * 0.12})`
        : `rgba(106, 103, 94, ${0.03 + rnd() * 0.08})`;
      g.lineWidth = 0.6 + rnd() * 1.3;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(vertical ? x + rand(-1.5, 1.5) : x + len, vertical ? y + len : y + rand(-1.5, 1.5));
      g.stroke();
    }

    // 픽셀 노이즈
    const image = g.getImageData(0, 0, S, S);
    const d = image.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (rnd() - 0.5) * 9;
      d[i] = clamp(d[i] + n, 0, 255);
      d[i + 1] = clamp(d[i + 1] + n, 0, 255);
      d[i + 2] = clamp(d[i + 2] + n, 0, 255);
    }
    g.putImageData(image, 0, 0);

    return canvas;
  }

  function paintLinen() {
    const tile = makeLinenTile();
    const pattern = textureCtx.createPattern(tile, 'repeat');

    textureCtx.save();
    textureCtx.fillStyle = pattern;
    textureCtx.fillRect(0, 0, DOC_W, DOC_H);
    textureCtx.restore();

    // 빛과 비네트
    const light = textureCtx.createRadialGradient(
      DOC_W * 0.34, DOC_H * 0.28, 20,
      DOC_W * 0.5, DOC_H * 0.5, DOC_W * 0.82
    );
    light.addColorStop(0, 'rgba(255, 255, 252, 0.22)');
    light.addColorStop(0.55, 'rgba(255, 255, 252, 0.02)');
    light.addColorStop(1, 'rgba(62, 58, 48, 0.1)');
    textureCtx.fillStyle = light;
    textureCtx.fillRect(0, 0, DOC_W, DOC_H);

    // 아주 옅은 가장자리
    textureCtx.strokeStyle = 'rgba(104, 100, 90, 0.12)';
    textureCtx.lineWidth = 2;
    textureCtx.strokeRect(1, 1, DOC_W - 2, DOC_H - 2);
  }

  /* ==========================================================================
     4. 히스토리
     ========================================================================== */

  class PaintHistory {
    constructor(canvas, limit = 10) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.limit = limit;
      this.undoStack = [];
      this.redoStack = [];
      this.pending = null;
      this.maxBytes = 110 * 1024 * 1024;
    }

    #snapshot() {
      return this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height);
    }

    capture() {
      if (this.pending) return;
      this.pending = this.#snapshot();
    }

    commit() {
      if (!this.pending) return;
      this.undoStack.push(this.pending);
      this.pending = null;
      this.redoStack.length = 0;
      this.#trim();
      this.sync();
    }

    revert() {
      if (!this.pending) return;
      this.ctx.putImageData(this.pending, 0, 0);
      this.pending = null;
    }

    #trim() {
      const bytes = (s) => s.width * s.height * 4;
      let total = this.undoStack.reduce((sum, s) => sum + bytes(s), 0);
      while (
        this.undoStack.length > this.limit ||
        (total > this.maxBytes && this.undoStack.length > 1)
      ) {
        total -= bytes(this.undoStack.shift());
      }
    }

    undo() {
      if (!this.undoStack.length) return false;
      this.redoStack.push(this.#snapshot());
      this.ctx.putImageData(this.undoStack.pop(), 0, 0);
      this.sync();
      return true;
    }

    redo() {
      if (!this.redoStack.length) return false;
      this.undoStack.push(this.#snapshot());
      this.ctx.putImageData(this.redoStack.pop(), 0, 0);
      this.sync();
      return true;
    }

    clearStacks() {
      this.undoStack.length = 0;
      this.redoStack.length = 0;
      this.pending = null;
      this.sync();
    }

    sync() {
      const undoBtn = $('#undoBtn');
      const redoBtn = $('#redoBtn');
      if (undoBtn) undoBtn.disabled = this.undoStack.length === 0;
      if (redoBtn) redoBtn.disabled = this.redoStack.length === 0;
    }
  }

  let history = null;

  /* ==========================================================================
     5. 색 유틸리티
     ========================================================================== */

  const rgbCache = new Map();

  function hexToRgb(hex) {
    const key = hex.toLowerCase();
    if (rgbCache.has(key)) return rgbCache.get(key);
    const n = parseInt(hex.slice(1), 16);
    const rgb = { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
    rgbCache.set(key, rgb);
    return rgb;
  }

  // amt > 0: 흰색 쪽으로, amt < 0: 검은색 쪽으로
  function shade(rgb, amt) {
    const target = amt >= 0 ? 255 : 0;
    const p = Math.min(1, Math.abs(amt));
    return {
      r: Math.round(rgb.r + (target - rgb.r) * p),
      g: Math.round(rgb.g + (target - rgb.g) * p),
      b: Math.round(rgb.b + (target - rgb.b) * p),
    };
  }

  function mixRgb(a, b, t) {
    return {
      r: Math.round(lerp(a.r, b.r, t)),
      g: Math.round(lerp(a.g, b.g, t)),
      b: Math.round(lerp(a.b, b.b, t)),
    };
  }

  function css(rgb, a = 1) {
    return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${a})`;
  }

  function toHex(rgb) {
    return '#' + [rgb.r, rgb.g, rgb.b]
      .map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0'))
      .join('');
  }

  /* ==========================================================================
     6. 브러시 엔진
     ========================================================================== */

  let stroke = null;

  function brushProfile(tool, c) {
    const a = Math.abs(c);
    switch (tool) {
      case 'round':
        return Math.sqrt(Math.max(0, 1 - c * c));
      case 'flat':
        return 1 - Math.pow(a, 12);
      case 'knife':
        return 1 - Math.pow(a, 4);
      default:
        return 1 - Math.pow(a, 2.3);
    }
  }

  function makeBristles(size, tool) {
    const def = TOOL_DEFS[tool];
    const count = clamp(Math.round(size * def.density), 4, 68);
    const bristles = [];

    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const c = t * 2 - 1;
      const profile = brushProfile(tool, c);
      if (Math.random() > 0.3 + profile * 0.7) continue;

      bristles.push({
        c: c + rand(-0.01, 0.01),
        w: clamp(size * 0.03 * rand(0.55, 1.5), 0.55, 4.4),
        a: (0.17 + profile * 0.72) * rand(0.55, 1) * (0.75 + state.load * 0.4),
        light: rand(-0.14, 0.14) + (c < 0 ? 0.03 : -0.03),
        jitter: rand(-1, 1) * size * 0.012,
        skip: Math.random() < 0.035,
      });
    }

    return bristles;
  }

  function toDocPoint(ev) {
    const rect = paintCanvas.getBoundingClientRect();
    const pressure = ev.pointerType === 'pen'
      ? clamp(ev.pressure || 0.5, 0.12, 1)
      : 1;
    return {
      x: (ev.clientX - rect.left) / rect.width * DOC_W,
      y: (ev.clientY - rect.top) / rect.height * DOC_H,
      p: pressure,
    };
  }

  function clampDoc(p) {
    return { x: clamp(p.x, 0, DOC_W - 1), y: clamp(p.y, 0, DOC_H - 1), p: p.p ?? 1 };
  }

  function setCompositeFor(tool) {
    paintCtx.globalCompositeOperation = tool === 'rag' ? 'destination-out' : 'source-over';
    paintCtx.lineCap = tool === 'flat' || tool === 'knife' ? 'butt' : 'round';
    paintCtx.lineJoin = 'round';
  }

  function beginStroke(point, source) {
    if (!point || state.washing) return;
    if (stroke) endStroke();

    const p = clampDoc(point);
    const def = TOOL_DEFS[state.tool];
    history.capture();

    stroke = {
      tool: state.tool,
      size: state.size,
      load: state.load,
      color: hexToRgb(state.color),
      mix: hexToRgb(state.color),
      bristles: makeBristles(state.size, state.tool),
      last: { x: p.x, y: p.y, p: p.p },
      lastSample: performance.now(),
      sampleX: p.x,
      sampleY: p.y,
      distance: 0,
      angle: 18,
      source,
      def,
    };

    if (source === 'pointer') state.pointerDown = true;
    setCompositeFor(state.tool);
    paintCtx.globalAlpha = 1;

    drawDab(p);
  }

  function maybeSampleColor(p) {
    if (stroke.tool === 'rag') return;
    const now = performance.now();
    if (now - stroke.lastSample < 90) return;
    if (Math.hypot(p.x - stroke.sampleX, p.y - stroke.sampleY) < stroke.size * 0.42) return;

    stroke.lastSample = now;
    stroke.sampleX = p.x;
    stroke.sampleY = p.y;

    const px = clamp(Math.round(p.x * DPR), 0, paintCanvas.width - 1);
    const py = clamp(Math.round(p.y * DPR), 0, paintCanvas.height - 1);
    let data;
    try {
      data = paintCtx.getImageData(px, py, 1, 1).data;
    } catch {
      return;
    }
    if (data[3] < 35) return;

    const sampled = { r: data[0], g: data[1], b: data[2] };
    const amount = stroke.tool === 'knife' ? 0.5 : stroke.def.mix;
    stroke.mix = mixRgb(stroke.mix, sampled, amount);
  }

  function drawDab(p) {
    const s = stroke;
    if (!s) return;

    paintCtx.save();
    paintCtx.translate(p.x, p.y);
    paintCtx.rotate((s.angle * Math.PI) / 180);
    paintCtx.globalCompositeOperation = s.tool === 'rag' ? 'destination-out' : 'source-over';

    if (s.tool === 'rag') {
      paintCtx.fillStyle = 'rgba(0,0,0,1)';
      for (let i = 0; i < 7; i++) {
        paintCtx.globalAlpha = rand(0.05, 0.16);
        paintCtx.beginPath();
        paintCtx.ellipse(
          rand(-s.size * 0.35, s.size * 0.35),
          rand(-s.size * 0.3, s.size * 0.3),
          rand(s.size * 0.12, s.size * 0.3),
          rand(s.size * 0.1, s.size * 0.24),
          rand(0, Math.PI), 0, Math.PI * 2
        );
        paintCtx.fill();
      }
    } else if (s.tool === 'knife') {
      paintCtx.globalAlpha = 0.55;
      paintCtx.fillStyle = css(s.mix);
      paintCtx.beginPath();
      paintCtx.ellipse(0, 0, s.size * 0.5, s.size * 0.12, 0, 0, Math.PI * 2);
      paintCtx.fill();
    } else {
      const h = s.tool === 'round' ? s.size * 0.44 : s.size * 0.2;
      paintCtx.globalAlpha = 0.28 + s.load * 0.3;
      paintCtx.fillStyle = css(s.mix);
      paintCtx.beginPath();
      paintCtx.ellipse(0, 0, s.size * 0.48, h, 0, 0, Math.PI * 2);
      paintCtx.fill();

      paintCtx.globalAlpha = 0.2;
      paintCtx.strokeStyle = css(shade(s.mix, 0.35));
      paintCtx.lineWidth = 1;
      for (let i = -2; i <= 2; i++) {
        paintCtx.beginPath();
        paintCtx.moveTo(i * s.size * 0.16, -h);
        paintCtx.lineTo(i * s.size * 0.16, h);
        paintCtx.stroke();
      }
    }

    paintCtx.restore();
    paintCtx.globalAlpha = 1;
  }

  function drawBristleSegment(from, to) {
    const s = stroke;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.01) return;

    const nx = -dy / len;
    const ny = dx / len;
    const pressure = (from.p + to.p) / 2;
    const width = s.size * (0.7 + pressure * 0.3);
    const scale = width / s.size;
    const ctx = paintCtx;

    // 1) 몸통: 강모 사이를 메우는 얇은 베일
    ctx.globalAlpha = 0.07 + s.load * 0.06;
    ctx.strokeStyle = css(s.mix);
    ctx.lineWidth = width * 0.92;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();

    // 2) 강모 하나하나
    for (const b of s.bristles) {
      if (b.skip) continue;
      const offset = (b.c + b.jitter / Math.max(1, s.size)) * width * 0.5;
      const ox = nx * offset;
      const oy = ny * offset;
      const col = shade(s.mix, b.light);
      const alpha = b.a * (0.55 + pressure * 0.45) * (0.78 + s.load * 0.28);

      ctx.globalAlpha = clamp(alpha, 0.015, 0.95);
      ctx.strokeStyle = css(col);
      ctx.lineWidth = Math.max(0.5, b.w * scale);
      ctx.beginPath();
      ctx.moveTo(from.x + ox, from.y + oy);
      ctx.lineTo(to.x + ox, to.y + oy);
      ctx.stroke();
    }

    // 3) 임파스토: 한쪽은 빛, 반대쪽은 그림자
    if (s.size > 16) {
      ctx.globalAlpha = 0.05 + s.load * 0.05;
      ctx.lineWidth = Math.max(0.8, width * 0.045);

      ctx.strokeStyle = css(shade(s.mix, 0.5));
      let ox = nx * width * -0.42;
      let oy = ny * width * -0.42;
      ctx.beginPath();
      ctx.moveTo(from.x + ox, from.y + oy);
      ctx.lineTo(to.x + ox, to.y + oy);
      ctx.stroke();

      ctx.strokeStyle = css(shade(s.mix, -0.5));
      ox = nx * width * 0.42;
      oy = ny * width * 0.42;
      ctx.beginPath();
      ctx.moveTo(from.x + ox, from.y + oy);
      ctx.lineTo(to.x + ox, to.y + oy);
      ctx.stroke();
    }

    // 4) 마른 붓 느낌의 결
    if (s.load < 0.6) {
      ctx.globalAlpha = 0.06;
      ctx.strokeStyle = css(shade(s.mix, -0.25));
      ctx.lineWidth = Math.max(0.6, width * 0.03);
      for (let i = 0; i < 3; i++) {
        const o = rand(-0.46, 0.46) * width;
        ctx.beginPath();
        ctx.moveTo(from.x + nx * o, from.y + ny * o);
        ctx.lineTo(to.x + nx * o, to.y + ny * o);
        ctx.stroke();
      }
    }
  }

  function drawKnifeSegment(from, to) {
    const s = stroke;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.01) return;

    const nx = -dy / len;
    const ny = dx / len;
    const pressure = (from.p + to.p) / 2;
    const width = s.size * (0.82 + pressure * 0.18);
    const ctx = paintCtx;

    ctx.globalAlpha = 0.92;
    ctx.fillStyle = css(s.mix);
    ctx.beginPath();
    ctx.moveTo(from.x + nx * width * 0.5, from.y + ny * width * 0.5);
    ctx.lineTo(to.x + nx * width * 0.5, to.y + ny * width * 0.5);
    ctx.lineTo(to.x - nx * width * 0.5, to.y - ny * width * 0.5);
    ctx.lineTo(from.x - nx * width * 0.5, from.y - ny * width * 0.5);
    ctx.closePath();
    ctx.fill();

    // 긁힌 자국
    ctx.globalAlpha = 0.12;
    ctx.strokeStyle = css(shade(s.mix, 0.4));
    ctx.lineWidth = 1;
    for (let i = -2; i <= 2; i++) {
      const o = (i / 2) * width * 0.36;
      ctx.beginPath();
      ctx.moveTo(from.x + nx * o, from.y + ny * o);
      ctx.lineTo(to.x + nx * o, to.y + ny * o);
      ctx.stroke();
    }

    // 금속 날의 하이라이트
    ctx.globalAlpha = 0.28;
    ctx.strokeStyle = 'rgba(255, 255, 248, 0.85)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(from.x + nx * width * 0.46, from.y + ny * width * 0.46);
    ctx.lineTo(to.x + nx * width * 0.46, to.y + ny * width * 0.46);
    ctx.stroke();
  }

  function drawRagSegment(from, to) {
    const s = stroke;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.01) return;

    const ctx = paintCtx;
    const width = s.size * 0.95;

    ctx.globalAlpha = 0.16;
    ctx.strokeStyle = '#000';
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();

    // 헝겊의 얼룩
    for (let i = 0; i < 5; i++) {
      ctx.globalAlpha = rand(0.04, 0.13);
      ctx.beginPath();
      ctx.ellipse(
        to.x + rand(-width * 0.42, width * 0.42),
        to.y + rand(-width * 0.4, width * 0.4),
        rand(width * 0.08, width * 0.24),
        rand(width * 0.06, width * 0.2),
        rand(0, Math.PI), 0, Math.PI * 2
      );
      ctx.fillStyle = '#000';
      ctx.fill();
    }
  }

  function moveStroke(point) {
    if (!stroke) return;
    const p = clampDoc(point);
    const s = stroke;
    const last = s.last;
    const dx = p.x - last.x;
    const dy = p.y - last.y;
    const distance = Math.hypot(dx, dy);
    if (distance < 0.25) return;

    maybeSampleColor(p);

    const step = Math.max(0.85, s.size * 0.05);
    const steps = Math.min(160, Math.ceil(distance / step));
    let prev = last;

    for (let i = 1; i <= steps; i++) {
      const q = {
        x: lerp(last.x, p.x, i / steps),
        y: lerp(last.y, p.y, i / steps),
        p: p.p,
      };

      if (s.tool === 'rag') drawRagSegment(prev, q);
      else if (s.tool === 'knife') drawKnifeSegment(prev, q);
      else drawBristleSegment(prev, q);

      prev = q;
    }

    s.last = { x: p.x, y: p.y, p: p.p };
    s.distance += distance;

    const targetAngle = 18 + clamp(-dx * 0.55, -7, 7);
    brushAngle = lerp(brushAngle, targetAngle, 0.2);
  }

  function endStroke() {
    if (!stroke) return;
    stroke = null;
    paintCtx.globalCompositeOperation = 'source-over';
    paintCtx.globalAlpha = 1;
    state.pointerDown = false;
    history.commit();
  }

  function cancelStroke() {
    if (!stroke) return;
    stroke = null;
    paintCtx.globalCompositeOperation = 'source-over';
    paintCtx.globalAlpha = 1;
    state.pointerDown = false;
    history.revert();
  }

  /* ==========================================================================
     7. 붓 커서
     ========================================================================== */

  const TIP = { x: 75, y: 390 };
  let brushEl;
  let brushHead;
  let brushTexture;
  let ringEl;
  let tipDot;

  let pointer = { x: -1000, y: -1000 };
  let brushX = window.innerWidth * 0.5;
  let brushY = window.innerHeight * 0.5;
  let brushAngle = 18;
  let brushVisible = false;
  let brushFlying = false;
  const brushScale = () => (window.innerWidth < 700 ? 0.48 : 0.6);

  function setBrushTransform(x, y, angle) {
    brushX = x;
    brushY = y;
    brushAngle = angle;
    const scale = brushScale();
    brushEl.style.transform =
      `translate3d(${x - TIP.x}px, ${y - TIP.y}px, 0) rotate(${angle}deg) scale(${scale})`;
  }

  function showBrush() {
    if (brushVisible) return;
    brushVisible = true;
    brushEl.style.display = 'block';
    tipDot.style.display = 'block';
  }

  function hideBrush() {
    if (!brushVisible) return;
    brushVisible = false;
    brushEl.style.display = 'none';
    ringEl.style.display = 'none';
    tipDot.style.display = 'none';
  }

  function setBristlePaint(color, opacity = 1) {
    brushHead.style.fill = color;
    brushHead.style.opacity = String(clamp(opacity, 0.15, 1));
    brushTexture.style.opacity = String(clamp(0.4 + opacity * 0.6, 0.4, 1));
  }

  function syncBrushColor() {
    setBristlePaint(state.color, 1);
  }

  function updateRing(clientX, clientY, visible) {
    if (!visible) {
      ringEl.style.display = 'none';
      return;
    }
    const rect = paintCanvas.getBoundingClientRect();
    const diameter = state.size * (rect.width / DOC_W);
    ringEl.style.width = `${diameter}px`;
    ringEl.style.height = `${diameter}px`;
    ringEl.style.left = `${clientX}px`;
    ringEl.style.top = `${clientY}px`;
    ringEl.style.display = 'block';
  }

  function isOver(el, x, y) {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }

  function updateBrushVisibility() {
    const handDriven = state.handMode && state.handPresent;
    const overCanvas = isOver(frameEl, pointer.x, pointer.y);
    const overPalette = isOver($('#palette'), pointer.x, pointer.y);
    const show = handDriven || state.washing || state.pointerDown || overCanvas || overPalette;

    if (show) showBrush();
    else hideBrush();

    if (overCanvas && !handDriven) {
      updateRing(pointer.x, pointer.y, true);
      tipDot.style.left = `${pointer.x}px`;
      tipDot.style.top = `${pointer.y}px`;
    } else if (!handDriven) {
      ringEl.style.display = 'none';
      if (!show) tipDot.style.display = 'none';
    }
  }

  /* ==========================================================================
     8. 팔레트 / 도구 UI
     ========================================================================== */

  const paletteEl = () => $('#palette');
  const mixEl = () => $('#mix');

  const mixColors = [];
  let dragPigmentKey = null;
  let lastDragEnd = 0;

  function buildTools() {
    const host = $('#toolset');
    for (const tool of TOOLS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tool';
      btn.dataset.tool = tool.id;
      btn.textContent = tool.short;
      btn.title = `${tool.name} (${tool.key})`;
      btn.setAttribute('aria-label', `${tool.name} (단축키 ${tool.key})`);
      btn.setAttribute('aria-pressed', String(state.tool === tool.id));
      btn.addEventListener('click', () => setTool(tool.id));
      host.appendChild(btn);
    }
  }

  function buildPigments() {
    const host = $('#pigments');

    for (const pigment of PIGMENTS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pigment';
      btn.dataset.key = pigment.key;

      const base = hexToRgb(pigment.hex);
      btn.style.setProperty('--x', pigment.x);
      btn.style.setProperty('--y', pigment.y);
      btn.style.setProperty('--s', pigment.s);
      btn.style.setProperty('--rot', `${pigment.rot}deg`);
      btn.style.setProperty('--c', pigment.hex);
      btn.style.setProperty('--light', toHex(shade(base, 0.24)));
      btn.style.setProperty('--dark', toHex(shade(base, -0.3)));

      btn.title = `${pigment.name} · ${pigment.en} — 믹싱 웰로 끌어다 놓기`;
      btn.setAttribute('aria-label', `${pigment.name} (${pigment.en})`);
      btn.setAttribute('aria-description', '믹싱 웰로 끌어다 놓으면 섞입니다');
      btn.setAttribute('aria-pressed', String(state.pigment.key === pigment.key));

      btn.draggable = true;

      btn.addEventListener('click', (ev) => {
        if (ev.shiftKey) {
          addToMix(pigment);
          return;
        }
        // 드래그 직후 브라우저가 보내는 클릭은 무시
        if (performance.now() - lastDragEnd < 350) return;
        choosePigment(pigment, btn);
      });

      btn.addEventListener('dragstart', (ev) => {
        dragPigmentKey = pigment.key;
        if (ev.dataTransfer) {
          ev.dataTransfer.setData('text/plain', pigment.key);
          ev.dataTransfer.effectAllowed = 'copy';
        }
        document.body.classList.add('dragging-pigment');
      });

      btn.addEventListener('dragend', () => {
        dragPigmentKey = null;
        lastDragEnd = performance.now();
        document.body.classList.remove('dragging-pigment');
        mixEl()?.classList.remove('is-over');
        updateBrushVisibility();
      });

      host.appendChild(btn);
    }
  }

  function mixAverage() {
    if (!mixColors.length) return null;
    let r = 0;
    let g = 0;
    let b = 0;
    for (const pigment of mixColors) {
      const c = hexToRgb(pigment.hex);
      r += c.r;
      g += c.g;
      b += c.b;
    }
    const n = mixColors.length;
    return { r: Math.round(r / n), g: Math.round(g / n), b: Math.round(b / n) };
  }

  function renderMix() {
    const well = mixEl();
    const paint = $('#mixPaint');
    const dots = $('#mixDots');
    const clear = $('#mixClear');
    const avg = mixAverage();

    if (!avg) {
      well.classList.remove('has-paint');
      well.setAttribute('aria-disabled', 'true');
      well.setAttribute('aria-label', '믹싱 웰. 팔레트의 물감을 끌어다 놓으세요.');
      clear.hidden = true;
      dots.replaceChildren();
      return;
    }

    const hex = toHex(avg);
    well.classList.add('has-paint');
    well.setAttribute('aria-disabled', 'false');
    well.style.setProperty('--c', hex);
    well.style.setProperty('--light', toHex(shade(avg, 0.22)));
    well.style.setProperty('--dark', toHex(shade(avg, -0.24)));
    well.setAttribute(
      'aria-label',
      `믹싱 웰. ${mixColors.length}가지 색을 섞은 ${hex}. 클릭하면 붓에 묻힙니다.`
    );

    clear.hidden = false;
    dots.replaceChildren(...mixColors.map((pigment) => {
      const dot = document.createElement('i');
      dot.style.background = pigment.hex;
      dot.title = pigment.name;
      return dot;
    }));
  }

  function addToMix(pigment) {
    mixColors.push(pigment);
    if (mixColors.length > 6) mixColors.shift();
    renderMix();

    const well = mixEl();
    well.classList.remove('is-plop');
    void well.offsetWidth;
    well.classList.add('is-plop');
  }

  function adoptMix() {
    if (!mixColors.length) {
      toast('물감을 믹싱 웰로 끌어다 놓으세요 (Shift+클릭도 가능)');
      return;
    }
    if (state.washing) return;

    const avg = mixAverage();
    const hex = toHex(avg);
    choosePigment({ key: `mix-${hex}`, name: '혼합색', en: 'Mixed', hex }, mixEl());
  }

  function initMix() {
    const well = mixEl();

    well.addEventListener('click', (ev) => {
      if (ev.target.closest('.mix-clear')) return;
      adoptMix();
    });

    well.addEventListener('keydown', (ev) => {
      if (ev.target !== well) return;
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        adoptMix();
      }
    });

    well.addEventListener('dragover', (ev) => {
      ev.preventDefault();
      if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'copy';
      well.classList.add('is-over');
    });

    well.addEventListener('dragleave', (ev) => {
      if (!well.contains(ev.relatedTarget)) well.classList.remove('is-over');
    });

    well.addEventListener('drop', (ev) => {
      ev.preventDefault();
      well.classList.remove('is-over');
      document.body.classList.remove('dragging-pigment');

      const key =
        (ev.dataTransfer && ev.dataTransfer.getData('text/plain')) ||
        dragPigmentKey;
      const pigment = PIGMENTS.find((p) => p.key === key);

      if (pigment) {
        addToMix(pigment);
        toast(`${pigment.name}을 믹싱 웰에 담았어요`);
      }

      dragPigmentKey = null;
      lastDragEnd = performance.now();
      updateBrushVisibility();
    });

    $('#mixClear').addEventListener('click', (ev) => {
      ev.stopPropagation();
      mixColors.length = 0;
      renderMix();
      toast('믹싱 웰을 비웠어요');
    });

    renderMix();
  }

  function setTool(id) {
    if (!TOOL_DEFS[id]) return;
    if (state.washing) {
      toast('붓을 씻는 중이에요');
      return;
    }
    if (stroke) endStroke();
    state.tool = id;

    for (const btn of $$('#toolset .tool')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.tool === id));
    }

    brushEl.dataset.tool = id;
    const head = TOOL_DEFS[id].head;
    if (head) brushHead.setAttribute('d', HEAD_PATHS[head]);

    $('#captionTool').textContent = TOOLS.find((t) => t.id === id)?.name || '';
  }

  function setSize(value) {
    state.size = clamp(Math.round(value), 6, 180);
    const range = $('#sizeRange');
    if (range) range.value = String(state.size);
    $('#sizeOut').textContent = String(state.size);
    updateRing(pointer.x, pointer.y, isOver(frameEl, pointer.x, pointer.y));
  }

  function setLoad(value) {
    state.load = clamp(value / 100, 0.2, 1);
    $('#loadOut').textContent = String(Math.round(state.load * 100));
    if (brushTexture) {
      brushTexture.style.opacity = String(0.45 + state.load * 0.55);
    }
  }

  function syncPigmentUI() {
    for (const btn of $$('#pigments .pigment')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.key === state.pigment.key));
    }

    const name = state.pigment.name;
    $('#activeName').textContent = name;
    $('#activeChip').style.background = state.color;
    $('#captionDot').style.background = state.color;
    $('#captionPigment').textContent = name;
    setBristlePaint(state.color, 1);
  }

  /* ==========================================================================
     9. 세척 애니메이션
     ========================================================================== */

  let washToken = 0;

  const jarEl = () => $('#jar');
  const washNote = () => $('#washNote');

  function jarAnchor() {
    const r = jarEl().getBoundingClientRect();
    // 액체 표면 근처까지 붓을 담근다.
    return { x: r.left + r.width / 2, y: r.top + r.height * 0.45 };
  }

  function showWashNote() {
    const note = washNote();
    const frame = frameEl.getBoundingClientRect();
    note.style.top = `${frame.top + 14}px`;
    note.classList.add('show');
  }

  function hideWashNote() {
    washNote().classList.remove('show');
  }

  function anchorPoint(fallbackEl) {
    if (state.handMode && state.handPresent) return docToClient(handPos.x, handPos.y);
    if (pointer.x > 0 && pointer.x < window.innerWidth && pointer.y > 0 && pointer.y < window.innerHeight) {
      return { x: pointer.x, y: pointer.y };
    }
    if (fallbackEl) {
      const r = fallbackEl.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }
    const r = frameEl.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  function docToClient(x, y) {
    const r = paintCanvas.getBoundingClientRect();
    return {
      x: r.left + (x / DOC_W) * r.width,
      y: r.top + (y / DOC_H) * r.height,
    };
  }

  async function flyTo(x, y, angle, duration) {
    brushFlying = true;
    const to = `translate3d(${x - TIP.x}px, ${y - TIP.y}px, 0) rotate(${angle}deg) scale(${brushScale()})`;
    const from = brushEl.style.transform || to;

    try {
      const anim = brushEl.animate(
        [{ transform: from }, { transform: to }],
        { duration: REDUCED ? 60 : duration, easing: 'cubic-bezier(.35,.06,.25,1)', fill: 'forwards' }
      );
      await anim.finished;
      anim.cancel();
    } catch {
      /* 애니메이션 실패 시 즉시 이동 */
    }

    brushX = x;
    brushY = y;
    brushAngle = angle;
    brushEl.style.transform = to;
    brushFlying = false;
  }

  async function dip(depth, duration) {
    const base = brushEl.style.transform;
    const down = `translate3d(${brushX - TIP.x}px, ${brushY - TIP.y + depth}px, 0) rotate(${brushAngle}deg) scale(${brushScale()})`;

    try {
      const anim = brushEl.animate(
        [{ transform: base }, { transform: down }, { transform: base }],
        { duration: REDUCED ? 60 : duration, easing: 'ease-in-out' }
      );
      await anim.finished;
    } catch {
      /* noop */
    }
  }

  async function choosePigment(pigment, el) {
    if (state.washing) return;
    if (pigment.key === state.pigment.key) {
      syncPigmentUI();
      return;
    }

    if (stroke) endStroke();
    state.washing = true;
    const token = ++washToken;

    if (!brushVisible) {
      const r = el.getBoundingClientRect();
      setBrushTransform(r.left + r.width / 2, r.top + r.height / 2, 16);
      showBrush();
    }

    el.classList.add('is-pending');
    const jar = jarAnchor();

    try {
      await flyTo(jar.x, jar.y, 8, 400);
      if (token !== washToken) return;

      jarEl().classList.add('is-washing');
      showWashNote();

      const old = hexToRgb(state.color);
      setBristlePaint(css(mixRgb(old, { r: 150, g: 140, b: 112 }, 0.6)), 0.6);
      await dip(15, 190);
      setBristlePaint('#c9c0ab', 0.35);
      await sleep(REDUCED ? 80 : 340);

      setBristlePaint(pigment.hex, 1);
      await sleep(REDUCED ? 60 : 170);

      jarEl().classList.remove('is-washing');
      hideWashNote();

      const blob = el.getBoundingClientRect();
      await flyTo(blob.left + blob.width / 2, blob.top + blob.height / 2, -14, 270);
      await dip(5, 110);

      const back = anchorPoint(el);
      await flyTo(back.x, back.y, 18, 320);

      state.pigment = pigment;
      state.color = pigment.hex;
      syncPigmentUI();
    } finally {
      el.classList.remove('is-pending');
      jarEl().classList.remove('is-washing');
      hideWashNote();
      if (token === washToken) {
        state.washing = false;
        updateBrushVisibility();
      }
    }
  }

  /* ==========================================================================
     10. 포인터로 그리기
     ========================================================================== */

  function onPaintPointerDown(ev) {
    if (ev.button !== 0) return;
    if (state.washing) return;
    if (state.handMode && state.handPresent) return;

    if (stroke) endStroke();
    pointer = { x: ev.clientX, y: ev.clientY };
    try { paintCanvas.setPointerCapture(ev.pointerId); } catch { /* noop */ }
    ev.preventDefault();

    setBrushTransform(pointer.x, pointer.y, brushAngle);
    showBrush();
    updateRing(pointer.x, pointer.y, true);

    beginStroke(toDocPoint(ev), 'pointer');
  }

  function onPaintPointerMove(ev) {
    if (!stroke || stroke.source !== 'pointer') return;
    const events = typeof ev.getCoalescedEvents === 'function'
      ? ev.getCoalescedEvents()
      : [ev];

    if (events && events.length) {
      for (const e of events) moveStroke(toDocPoint(e));
    } else {
      moveStroke(toDocPoint(ev));
    }
  }

  function onPaintPointerUp() {
    if (stroke && stroke.source === 'pointer') endStroke();
  }

  function bindPointer() {
    paintCanvas.addEventListener('pointerdown', onPaintPointerDown);
    paintCanvas.addEventListener('pointermove', onPaintPointerMove);
    paintCanvas.addEventListener('pointerup', onPaintPointerUp);
    paintCanvas.addEventListener('pointercancel', onPaintPointerUp);
    paintCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
    paintCanvas.addEventListener('dragstart', (e) => e.preventDefault());

    window.addEventListener('pointerup', onPaintPointerUp);
    window.addEventListener('pointercancel', onPaintPointerUp);

    window.addEventListener('pointermove', (ev) => {
      pointer = { x: ev.clientX, y: ev.clientY };

      const handDriven = state.handMode && state.handPresent;
      if (!brushFlying && !handDriven && !state.washing) {
        const target = 18 + clamp(-(ev.movementX || 0) * 0.6, -8, 8);
        setBrushTransform(pointer.x, pointer.y, lerp(brushAngle, target, 0.18));
      }
      updateBrushVisibility();
    });

    window.addEventListener('pointerdown', (ev) => {
      if (ev.pointerType === 'touch') {
        pointer = { x: ev.clientX, y: ev.clientY };
        updateBrushVisibility();
      }
    });

    window.addEventListener('resize', () => {
      updateRing(pointer.x, pointer.y, isOver(frameEl, pointer.x, pointer.y));
      if (state.handMode && state.handPresent) {
        const c = docToClient(handPos.x, handPos.y);
        setBrushTransform(c.x, c.y, brushAngle);
      }
    });
  }

  /* ==========================================================================
     11. 저장 / 지우기 / 단축키 / 토스트
     ========================================================================== */

  let toastTimer = 0;

  function toast(message) {
    const el = $('#toast');
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 1900);
  }

  function savePng() {
    if (stroke) endStroke();

    const out = document.createElement('canvas');
    out.width = paintCanvas.width;
    out.height = paintCanvas.height;
    const ctx = out.getContext('2d');
    ctx.drawImage(textureCanvas, 0, 0);
    ctx.drawImage(paintCanvas, 0, 0);

    out.toBlob((blob) => {
      if (!blob) {
        toast('저장하지 못했어요');
        return;
      }
      const link = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
      link.download = `impasto-${stamp}.png`;
      link.href = URL.createObjectURL(blob);
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 5000);
      toast('캔버스를 저장했어요');
    }, 'image/png');
  }

  function clearCanvas() {
    if (!confirm('새 캔버스를 시작할까요? 지금까지의 그림은 사라집니다.')) return;
    if (stroke) endStroke();
    history.capture();
    paintCtx.save();
    paintCtx.globalCompositeOperation = 'source-over';
    paintCtx.globalAlpha = 1;
    paintCtx.clearRect(0, 0, DOC_W, DOC_H);
    paintCtx.restore();
    history.commit();
    handCooldown = performance.now() + 550;
    toast('새 캔버스');
  }

  function undo() {
    if (state.washing) return;
    if (stroke) endStroke();
    handCooldown = performance.now() + 550;
    if (history.undo()) toast('되돌렸어요');
  }

  function redo() {
    if (state.washing) return;
    if (stroke) endStroke();
    handCooldown = performance.now() + 550;
    if (history.redo()) toast('다시 실행');
  }

  function bindKeyboard() {
    window.addEventListener('keydown', (ev) => {
      const tag = ev.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const mod = ev.metaKey || ev.ctrlKey;

      if (mod && ev.key.toLowerCase() === 'z') {
        ev.preventDefault();
        if (ev.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && ev.key.toLowerCase() === 's') {
        ev.preventDefault();
        savePng();
        return;
      }
      if (mod) return;

      if (ev.key === 'Escape') {
        if (stroke) cancelStroke();
        return;
      }

      const index = Number(ev.key) - 1;
      if (index >= 0 && index < TOOLS.length) {
        setTool(TOOLS[index].id);
        return;
      }

      if (ev.key === '[') {
        ev.preventDefault();
        setSize(state.size - 6);
        return;
      }
      if (ev.key === ']') {
        ev.preventDefault();
        setSize(state.size + 6);
        return;
      }
      if (ev.key.toLowerCase() === 'h') {
        toggleHandMode();
      }
    });
  }

  /* ==========================================================================
     12. ml5 손 인식
     ========================================================================== */

  let handPose = null;
  let handStream = null;
  let handSession = 0;
  let ml5Promise = null;
  let handCooldown = 0;

  const handData = {
    present: false,
    pinching: false,
    lastSeen: 0,
    target: null,
    connections: null,
  };

  const handPos = { x: DOC_W / 2, y: DOC_H / 2 };
  const handTarget = { x: DOC_W / 2, y: DOC_H / 2 };
  let handHasPoint = false;

  function ensureMl5() {
    if (window.ml5) return Promise.resolve();
    if (!ml5Promise) {
      ml5Promise = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = ML5_URL;
        s.async = true;
        s.onload = () => resolve();
        s.onerror = () => {
          ml5Promise = null;
          s.remove();
          reject(new Error('ml5-load'));
        };
        document.head.appendChild(s);
      });
    }
    return ml5Promise;
  }

  function setHandStatus(message, kind) {
    const status = $('#handStatus');
    const badge = $('#handBadge');
    if (status.textContent !== message) status.textContent = message;
    if (kind === 'error') {
      badge.dataset.state = 'error';
      badge.textContent = '오류';
    } else if (kind === 'drawing') {
      badge.dataset.state = 'drawing';
      badge.textContent = '그리는 중';
    } else if (kind === 'ok') {
      badge.dataset.state = 'ready';
      badge.textContent = '인식 중';
    } else {
      badge.dataset.state = '';
      badge.textContent = '대기';
    }
  }

  async function toggleHandMode() {
    if (state.handMode) {
      disableHandMode();
      return;
    }
    await enableHandMode();
  }

  async function enableHandMode() {
    const session = ++handSession;
    state.handMode = true;
    state.handPresent = false;
    handHasPoint = false;
    handData.present = false;
    handData.pinching = false;

    const btn = $('#handBtn');
    btn.setAttribute('aria-pressed', 'true');
    $('#handPanel').hidden = false;
    setHandStatus('카메라를 준비하는 중…');

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('camera-unsupported');
      }

      if (!window.ml5) {
        setHandStatus('ml5 손 인식 모델을 불러오는 중…');
        await ensureMl5();
      }
      if (session !== handSession) return;

      if (!handPose) {
        setHandStatus('손 인식 모델을 준비하는 중… (처음에는 조금 걸립니다)');
        // ml5 빌드에 따라 인스턴스 또는 Promise를 돌려준다. 둘 다 지원한다.
        const created = window.ml5.handPose({
          maxHands: 1,
          flipHorizontal: true,
          modelType: 'lite',
        });
        handPose = created && typeof created.then === 'function'
          ? await created
          : created;
        if (handPose?.ready) await handPose.ready;
      }
      if (!handPose || typeof handPose.detectStart !== 'function') {
        throw new Error('handpose-api');
      }
      if (session !== handSession) return;

      setHandStatus('카메라를 켜는 중…');
      handStream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480, facingMode: 'user' },
        audio: false,
      });
      if (session !== handSession) {
        handStream.getTracks().forEach((t) => t.stop());
        handStream = null;
        return;
      }

      const video = $('#handVideo');
      video.srcObject = handStream;
      await video.play();

      handPose.detectStart(video, onHands);
      state.handReady = true;
      setHandStatus('손을 찾는 중… 손바닥을 카메라에 보여 주세요', 'ok');
    } catch (err) {
      console.error('[Impasto] hand mode failed:', err);
      if (session !== handSession) return;

      state.handMode = false;
      state.handReady = false;
      btn.setAttribute('aria-pressed', 'false');

      let message = '손 인식을 시작하지 못했어요.';
      if (err.message === 'ml5-load') {
        message = 'ml5를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.';
      } else if (err.message === 'camera-unsupported') {
        message = '이 브라우저는 카메라를 지원하지 않아요.';
      } else if (err.message === 'handpose-api') {
        message = 'ml5 손 인식 API를 초기화하지 못했어요. 새로고침 후 다시 시도해 주세요.';
      } else if (err.name === 'NotAllowedError') {
        message = '카메라 권한이 거부되었어요. 주소창의 카메라 아이콘에서 허용해 주세요.';
      } else if (err.name === 'NotFoundError') {
        message = '카메라를 찾지 못했어요. 연결을 확인해 주세요.';
      } else if (err.name === 'NotReadableError') {
        message = '카메라를 다른 앱이 사용 중이에요.';
      } else if (location.protocol === 'file:') {
        message = '카메라는 http://localhost 또는 https에서 열어야 해요. 터미널에서 python3 -m http.server 를 실행해 주세요.';
      }

      if (location.protocol === 'file:') {
        message += ' (카메라는 http://localhost 에서만 열려요. 프로젝트 폴더의 serve.command를 더블클릭하거나, 터미널에서 python3 -m http.server 8000 을 실행한 뒤 http://localhost:8000/impasto/ 로 여세요.)';
      }
      setHandStatus(message, 'error');

      if (handPose) {
        try { handPose.detectStop(); } catch { /* noop */ }
      }
      if (handStream) {
        handStream.getTracks().forEach((t) => t.stop());
        handStream = null;
      }
    }
  }

  function disableHandMode() {
    handSession++;
    state.handMode = false;
    state.handReady = false;
    state.handPresent = false;
    state.pinching = false;
    handData.present = false;
    handData.pinching = false;
    handHasPoint = false;

    $('#handBtn').setAttribute('aria-pressed', 'false');
    $('#handPanel').hidden = true;

    if (stroke && stroke.source === 'hand') endStroke();
    if (handPose) {
      try { handPose.detectStop(); } catch { /* noop */ }
    }
    if (handStream) {
      handStream.getTracks().forEach((t) => t.stop());
      handStream = null;
    }
    const video = $('#handVideo');
    if (video) video.srcObject = null;

    const hc = $('#handCanvas').getContext('2d');
    hc.clearRect(0, 0, 240, 180);

    setBrushTransform(pointer.x, pointer.y, 18);
    updateBrushVisibility();
  }

  function normalizePoint(value, dimension) {
    return value <= 1.5 ? value : value / dimension;
  }

  function keypoint(hand, name, index) {
    if (hand[name]) return hand[name];
    return hand.keypoints?.[index] || null;
  }

  function onHands(results) {
    if (!state.handMode) return;

    const video = $('#handVideo');
    const canvas = $('#handCanvas');
    const ctx = canvas.getContext('2d');

    if (!results || !results.length) {
      handData.present = false;
      handData.pinching = false;
      state.pinching = false;
      setHandStatus('손을 찾는 중… 손바닥을 카메라에 보여 주세요', 'ok');
      drawHandPreview(ctx, canvas, null, null, null);
      return;
    }

    const hand = results[0];
    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 480;

    const indexTip = keypoint(hand, 'index_finger_tip', 8);
    const thumbTip = keypoint(hand, 'thumb_tip', 4);
    const wrist = keypoint(hand, 'wrist', 0);

    if (!indexTip || !thumbTip || !wrist) return;

    handData.present = true;
    handData.lastSeen = performance.now();

    const nx = normalizePoint(indexTip.x, vw);
    const ny = normalizePoint(indexTip.y, vh);
    const tx = normalizePoint(thumbTip.x, vw);
    const ty = normalizePoint(thumbTip.y, vh);
    const wx = normalizePoint(wrist.x, vw);
    const wy = normalizePoint(wrist.y, vh);

    // 핀치 비율 = 엄지-검지 거리 / 손 크기
    const pinchDist = Math.hypot(nx - tx, ny - ty);
    const handSpan = Math.max(0.06, Math.hypot(nx - wx, ny - wy));
    const ratio = pinchDist / handSpan;

    const wasPinching = handData.pinching;
    handData.pinching = wasPinching
      ? ratio < 0.6 && pinchDist < 0.11
      : ratio < 0.4 && pinchDist < 0.075;

    state.pinching = handData.pinching;

    // 캔버스로 매핑 (가장자리까지 더 닿게 1.12배)
    const mirrored = $('#mirrorCheck').checked ? 1 - nx : nx;
    const u = clamp((mirrored - 0.5) * 1.12 + 0.5, 0, 1);
    const v = clamp((ny - 0.5) * 1.12 + 0.5, 0, 1);

    handTarget.x = u * DOC_W;
    handTarget.y = v * DOC_H;
    handData.target = { ...handTarget };

    if (!handHasPoint) {
      handPos.x = handTarget.x;
      handPos.y = handTarget.y;
      handHasPoint = true;
    }

    setHandStatus(
      handData.pinching ? '그리는 중 — 손을 떼면 선이 끝납니다' : '핀치해서 그리세요',
      handData.pinching ? 'drawing' : 'ok'
    );

    drawHandPreview(ctx, canvas, hand, { nx, ny }, { tx, ty });
  }

  function drawHandPreview(ctx, canvas, hand, index, thumb) {
    const w = canvas.width;
    const h = canvas.height;
    const video = $('#handVideo');

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0d0906';
    ctx.fillRect(0, 0, w, h);

    if (video.readyState >= 2) {
      ctx.save();
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, 0, 0, w, h);
      ctx.restore();
    } else {
      ctx.fillStyle = 'rgba(243,236,221,.35)';
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('카메라 준비 중…', w / 2, h / 2);
      return;
    }

    if (!hand) {
      ctx.fillStyle = 'rgba(243,236,221,.4)';
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('손을 찾는 중…', w / 2, h - 12);
      return;
    }

    // 키포인트는 ml5가 이미 좌우 반전해서 반환한다.
    const pts = hand.keypoints || [];
    if (!handData.connections && handPose?.getConnections) {
      try { handData.connections = handPose.getConnections(); } catch { handData.connections = null; }
    }

    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 480;
    const toPreview = (p) => ({
      x: normalizePoint(p.x, vw) * w,
      y: normalizePoint(p.y, vh) * h,
    });

    if (handData.connections && pts.length) {
      ctx.strokeStyle = 'rgba(143, 216, 160, 0.55)';
      ctx.lineWidth = 1;
      for (const [a, b] of handData.connections) {
        const p1 = pts[a];
        const p2 = pts[b];
        if (!p1 || !p2) continue;
        const a1 = toPreview(p1);
        const a2 = toPreview(p2);
        ctx.beginPath();
        ctx.moveTo(a1.x, a1.y);
        ctx.lineTo(a2.x, a2.y);
        ctx.stroke();
      }
    }

    for (const p of pts) {
      const pos = toPreview(p);
      ctx.beginPath();
      ctx.arc(
        pos.x,
        pos.y,
        p.name === 'index_finger_tip' || p.name === 'thumb_tip' ? 3.2 : 1.6,
        0, Math.PI * 2
      );
      ctx.fillStyle = p.name === 'index_finger_tip'
        ? '#f0cf7a'
        : p.name === 'thumb_tip'
          ? '#e8896a'
          : 'rgba(243,236,221,.55)';
      ctx.fill();
    }
  }

  function handTick() {
    requestAnimationFrame(handTick);

    if (!state.handMode) return;

    const now = performance.now();
    const fresh = handData.present && now - handData.lastSeen < 650;

    if (!fresh) {
      if (state.handPresent) {
        state.handPresent = false;
        if (stroke && stroke.source === 'hand') endStroke();
      }
      if (!brushFlying && !state.washing) {
        setBrushTransform(pointer.x, pointer.y, brushAngle);
        updateBrushVisibility();
      }
      return;
    }

    state.handPresent = true;
    handPos.x = lerp(handPos.x, handTarget.x, 0.4);
    handPos.y = lerp(handPos.y, handTarget.y, 0.4);

    const client = docToClient(handPos.x, handPos.y);
    if (!brushFlying && !state.washing) {
      setBrushTransform(client.x, client.y, 16);
      showBrush();
      updateRing(client.x, client.y, true);
      tipDot.style.left = `${client.x}px`;
      tipDot.style.top = `${client.y}px`;
    }

    if (state.washing) return;
    if (performance.now() < handCooldown) return;

    if (handData.pinching) {
      if (!stroke || stroke.source !== 'hand') {
        if (stroke) endStroke();
        beginStroke({ x: handPos.x, y: handPos.y, p: 1 }, 'hand');
      } else {
        moveStroke({ x: handPos.x, y: handPos.y, p: 1 });
      }
    } else if (stroke && stroke.source === 'hand') {
      endStroke();
    }
  }

  /* ==========================================================================
     13. 부트스트랩
     ========================================================================== */

  function init() {
    initCanvases();
    history = new PaintHistory(paintCanvas);
    history.sync();

    brushEl = $('#brushCursor');
    brushHead = $('#bristleHead');
    brushTexture = $('#bristleTexture');
    ringEl = $('#sizeRing');
    tipDot = $('#tipDot');

    buildTools();
    buildPigments();
    initMix();
    setTool(state.tool);
    syncPigmentUI();

    setBristlePaint(state.color, 1);
    setSize(state.size);
    setLoad(state.load * 100);

    $('#sizeRange').addEventListener('input', (e) => setSize(e.target.value));
    $('#loadRange').addEventListener('input', (e) => setLoad(e.target.value));

    $('#undoBtn').addEventListener('click', undo);
    $('#redoBtn').addEventListener('click', redo);
    $('#saveBtn').addEventListener('click', savePng);
    $('#clearBtn').addEventListener('click', clearCanvas);
    $('#handBtn').addEventListener('click', toggleHandMode);
    $('#handStop').addEventListener('click', disableHandMode);
    $('#mirrorCheck').addEventListener('change', () => {
      toast($('#mirrorCheck').checked ? '손 인식 좌우를 반전했어요' : '손 인식 좌우를 기본값으로 되돌렸어요');
    });

    bindPointer();
    bindKeyboard();

    setBrushTransform(pointer.x, pointer.y, 18);
    requestAnimationFrame(handTick);

    // 디버깅/교육용
    window.Impasto = {
      state,
      get history() { return history; },
      choosePigment,
      setTool,
      savePng,
      clearCanvas,
      // 손 인식 파이프라인을 카메라 없이 점검하기 위한 최소 훅
      __debug: { onHands, handData, handPos, handTarget },
    };

    console.info('[Impasto] ready');
  }

  init();
})();
