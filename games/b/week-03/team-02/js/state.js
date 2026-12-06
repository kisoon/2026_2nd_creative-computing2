/**
 * PicoPaint 앱 상태.
 * UI는 state를 직접 수정하지 않고 setState()를 통해서만 바꾼다.
 */

export const TOOL_LABELS = {
  select: "선택",
  hand: "손",
  bucket: "페인트",
  pen: "펜",
  eraser: "지우개",
  line: "선",
  rect: "사각형",
  roundRect: "둥근 사각형",
  ellipse: "타원",
};

export const TOOL_SHORTCUTS = {
  v: "select",
  h: "hand",
  g: "bucket",
  p: "pen",
  e: "eraser",
  l: "line",
  r: "rect",
  u: "roundRect",
  o: "ellipse",
};

export const SIZES = [1, 2, 4];
export const ZOOMS = [1, 2, 3, 4];

/** 귀여운 12색. `check`는 활성 체크 표시의 대비색. */
export const COLORS = [
  { name: "검정", value: "#111111", check: "#ffffff" },
  { name: "회색", value: "#6f6f6f", check: "#ffffff" },
  { name: "흰색", value: "#ffffff", check: "#111111" },
  { name: "빨강", value: "#d94a4a", check: "#ffffff" },
  { name: "주황", value: "#e9822e", check: "#111111" },
  { name: "노랑", value: "#e8b92e", check: "#111111" },
  { name: "초록", value: "#3f9d63", check: "#ffffff" },
  { name: "하늘", value: "#3d9bc4", check: "#ffffff" },
  { name: "파랑", value: "#3f63c8", check: "#ffffff" },
  { name: "보라", value: "#8757c9", check: "#ffffff" },
  { name: "분홍", value: "#e05a92", check: "#ffffff" },
  { name: "갈색", value: "#8a5a3c", check: "#ffffff" },
];

export function getColorName(value) {
  return COLORS.find((color) => color.value === value)?.name ?? value;
}

export const state = {
  tool: "pen",
  size: 1,
  ink: "#111111",
  fill: "heart", // none | solid | 패턴 id
  zoom: 2,
  dirty: false,
};

const listeners = new Set();

/** 상태를 갱신하고 구독자(UI)에게 알린다. */
export function setState(patch) {
  let changed = false;
  for (const key of Object.keys(patch)) {
    if (state[key] !== patch[key]) {
      state[key] = patch[key];
      changed = true;
    }
  }
  if (changed) {
    for (const listener of listeners) listener(state);
  }
  return changed;
}

/** 구독 등록. 해제 함수를 반환한다. */
export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** 다음 굵기/이전 굵기 */
export function stepSize(direction) {
  const index = SIZES.indexOf(state.size);
  const next = Math.min(SIZES.length - 1, Math.max(0, index + direction));
  setState({ size: SIZES[next] });
}
