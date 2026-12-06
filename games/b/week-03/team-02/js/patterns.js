/**
 * PicoPaint 패턴 10종.
 *
 * 모든 패턴은 8×8 1비트 타일이다.
 *   X = 잉크, . = 종이
 *
 * 타일은 반복되었을 때 이음새가 보이지 않도록 가장자리를 비워 둔다.
 * 같은 데이터를 스와치 미리보기, 도형 채우기, 페인트 통이 함께 쓴다.
 * 잉크 색은 패턴마다 고정하지 않고, 현재 선택한 색으로 렌더링한다.
 */

const HEART = [
  ".XX.XX..",
  ".XXXXXX.",
  ".XXXXXX.",
  "..XXXX..",
  "...XX...",
  "........",
  "........",
  "........",
];

const SPARKLE = [
  "........",
  ".X...X..",
  "XXX.XXX.",
  ".X...X..",
  "........",
  "...X....",
  "..XXX...",
  "...X....",
];

const SNOWMAN = [
  "..XXX...",
  ".X...X..",
  ".X...X..",
  "..XXX...",
  ".XXXXX..",
  ".X.X.X..",
  ".X.X.X..",
  "..XXX...",
];

const FLOWER = [
  "..XXX...",
  ".X...X..",
  "X..X..X.",
  "X.XXX.X.",
  "X..X..X.",
  ".X...X..",
  "..XXX...",
  "........",
];

const CLOUD = [
  "........",
  "...XX...",
  "..X..X..",
  ".X....X.",
  ".X....X.",
  "..XXXX..",
  "........",
  "........",
];

const CHERRY = [
  "...XX...",
  "..X..X..",
  "..X..X..",
  "...XX...",
  "..X.X...",
  ".X...X..",
  ".X...X..",
  "..XXX...",
];

const RIBBON = [
  "........",
  ".X...X..",
  "..XXX...",
  "...X....",
  "..XXX...",
  ".X...X..",
  "........",
  "........",
];

const DROPLET = [
  "...X....",
  "...X....",
  "..XXX...",
  ".XXXXX..",
  ".XXXXX..",
  "..XXX...",
  "........",
  "........",
];

const MOON = [
  "..XXX...",
  ".X...X..",
  ".X......",
  ".X......",
  ".X......",
  ".X...X..",
  "..XXX...",
  "........",
];

const CLOVER = [
  ".XX.XX..",
  ".X...X..",
  "..X.X...",
  ".X...X..",
  ".XX.XX..",
  "........",
  "........",
  "........",
];

function compile(rows) {
  const bits = new Uint8Array(64);
  for (let y = 0; y < 8; y += 1) {
    const row = rows[y];
    if (row.length !== 8) {
      throw new Error(`패턴 행은 8자여야 해요: "${row}"`);
    }
    for (let x = 0; x < 8; x += 1) {
      bits[y * 8 + x] = row[x] === "X" ? 1 : 0;
    }
  }
  return bits;
}

export const PATTERNS = [
  { id: "heart", name: "하트", rows: HEART },
  { id: "sparkle", name: "별빛", rows: SPARKLE },
  { id: "snowman", name: "눈사람", rows: SNOWMAN },
  { id: "flower", name: "꽃", rows: FLOWER },
  { id: "cloud", name: "구름", rows: CLOUD },
  { id: "cherry", name: "체리", rows: CHERRY },
  { id: "ribbon", name: "리본", rows: RIBBON },
  { id: "droplet", name: "물방울", rows: DROPLET },
  { id: "moon", name: "초승달", rows: MOON },
  { id: "clover", name: "네잎클로버", rows: CLOVER },
].map((pattern) => ({ ...pattern, bits: compile(pattern.rows) }));

const BY_ID = new Map(PATTERNS.map((pattern) => [pattern.id, pattern]));

/** 채우기 팔레트: 외곽선만 / 단색 / 패턴 10종 */
export const FILL_OPTIONS = [
  { id: "none", name: "외곽선만", kind: "none" },
  { id: "solid", name: "단색", kind: "solid" },
  ...PATTERNS.map((pattern) => ({
    id: pattern.id,
    name: pattern.name,
    kind: "pattern",
    pattern,
  })),
];

const FILL_BY_ID = new Map(FILL_OPTIONS.map((option) => [option.id, option]));

export function getPattern(id) {
  return BY_ID.get(id) ?? null;
}

export function getFillOption(id) {
  return FILL_BY_ID.get(id) ?? FILL_BY_ID.get("heart");
}

export function getFillName(id) {
  return getFillOption(id).name;
}

/**
 * 8×8 타일을 캔버스 크기에 맞춰 정수배로 그린다.
 * 스와치는 32×32(4배), 이후 페인트 통은 8×8 원본을 쓴다.
 */
export function renderPatternSwatch(pattern, canvas, ink = "#111111", paper = "#ffffff") {
  const ctx = canvas.getContext("2d");
  const scale = Math.max(1, Math.floor(canvas.width / 8));
  const size = scale * 8;

  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = ink;

  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      if (pattern.bits[y * 8 + x]) {
        ctx.fillRect(x * scale, y * scale, scale, scale);
      }
    }
  }

  // 8의 배수가 아닌 캔버스에서도 미리보기가 잘리지 않게 정렬 보정
  if (size !== canvas.width) {
    ctx.fillStyle = paper;
    ctx.fillRect(size, 0, canvas.width - size, canvas.height);
    ctx.fillRect(0, size, canvas.width, canvas.height - size);
  }
}

/**
 * 채우기 팔레트 한 칸을 그린다.
 * 외곽선만은 빈 사각형, 단색은 현재 색, 패턴은 현재 색으로 된 타일.
 */
export function renderFillSwatch(option, canvas, ink = "#111111", paper = "#ffffff") {
  if (option.kind === "pattern") {
    renderPatternSwatch(option.pattern, canvas, ink, paper);
    return;
  }

  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (option.kind === "solid") {
    ctx.fillStyle = ink;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    return;
  }

  // 외곽선만: 색과 무관하게 읽히도록 고정된 진한 회색 사각형 테두리
  const pad = 9;
  const thickness = 2;
  const length = canvas.width - pad * 2;

  ctx.fillStyle = "#111111";
  ctx.fillRect(pad, pad, length, thickness);
  ctx.fillRect(pad, canvas.height - pad - thickness, length, thickness);
  ctx.fillRect(pad, pad, thickness, canvas.height - pad * 2);
  ctx.fillRect(canvas.width - pad - thickness, pad, thickness, canvas.height - pad * 2);
}
