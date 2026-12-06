export const DOC = Object.freeze({ width: 576, height: 720 });

export const SIZES = Object.freeze([1, 2, 3, 4, 6, 8, 12, 16]);

export const TOOLS = Object.freeze([
  { id: "select", name: "선택", key: "V" },
  { id: "hand", name: "손", key: "H" },
  { id: "bucket", name: "페인트 통", key: "K" },
  { id: "pen", name: "펜", key: "P" },
  { id: "brush", name: "붓", key: "B" },
  { id: "eraser", name: "지우개", key: "E" },
  { id: "line", name: "선", key: "L" },
  { id: "rect", name: "사각형", key: "R" },
  { id: "ellipse", name: "타원", key: "O" },
  { id: "roundRect", name: "둥근 사각형", key: "U" },
]);

export const state = {
  tool: "pen",
  sizeIndex: 1,
  zoom: 1,
  selection: null,
  floating: null,
  dirty: false,
  pointer: {
    active: false,
    inside: false,
    x: 0,
    y: 0,
    startX: 0,
    startY: 0,
    shift: false,
    alt: false,
  },
};

const listeners = new Set();

export function on(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function emit(type, detail) {
  for (const fn of listeners) {
    fn(type, detail);
  }
}

export function markDirty() {
  state.dirty = true;
}

export function markClean() {
  state.dirty = false;
}
