export const W = 512;
export const H = 342;
export const MAX_UNDO = 20;

export const TOOLS = [
  { id: 'text', label: '텍스트', key: 'T' },
  { id: 'select', label: '선택', key: 'V' },
  { id: 'pen', label: '펜', key: 'P' },
  { id: 'eraser', label: '지우개', key: 'E' },
  { id: 'line', label: '선', key: 'L' },
  { id: 'rect', label: '사각형', key: 'R' },
  { id: 'oval', label: '타원', key: 'O' },
];

export const state = {
  tool: 'pen',
  pattern: 0,
  selection: null,
  drag: null,
  textSession: null,
  undo: [],
  pointer: { x: 0, y: 0 },
  hovering: false,
};

export function pushUndo(ctx) {
  const snapshot = ctx.getImageData(0, 0, W, H);
  state.undo.push(snapshot);
  if (state.undo.length > MAX_UNDO) state.undo.shift();
}

export function popUndo(ctx) {
  const snapshot = state.undo.pop();
  if (!snapshot) return false;
  ctx.putImageData(snapshot, 0, 0);
  return true;
}
