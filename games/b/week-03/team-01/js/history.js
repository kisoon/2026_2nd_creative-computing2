// PicoPaint - undo / redo snapshots
// One pointer gesture = one history transaction.

import { state } from './state.js';

let pending = null;

function buffersEqual(a, b) {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function begin() {
  if (pending) return;
  pending = state.buffer.slice();
}

export function commit() {
  if (!pending) return false;

  const snapshot = pending;
  pending = null;

  if (buffersEqual(snapshot, state.buffer)) return false;

  state.history.past.push(snapshot);
  if (state.history.past.length > state.history.limit) {
    state.history.past.shift();
  }
  state.history.future.length = 0;
  state.dirty = true;
  return true;
}

export function cancel() {
  if (!pending) return;
  state.buffer.set(pending);
  pending = null;
}

export function undo() {
  const { past, future } = state.history;
  if (!past.length) return false;

  future.push(state.buffer.slice());
  state.buffer.set(past.pop());
  state.dirty = true;
  return true;
}

export function redo() {
  const { past, future } = state.history;
  if (!future.length) return false;

  past.push(state.buffer.slice());
  if (past.length > state.history.limit) past.shift();
  state.buffer.set(future.pop());
  state.dirty = true;
  return true;
}

export function reset() {
  state.history.past.length = 0;
  state.history.future.length = 0;
  pending = null;
}

export function canUndo() {
  return state.history.past.length > 0;
}

export function canRedo() {
  return state.history.future.length > 0;
}
