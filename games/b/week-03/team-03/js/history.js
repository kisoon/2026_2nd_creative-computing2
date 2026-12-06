import { DOC, emit } from "./state.js";
import { docCtx, binarize } from "./canvas.js";

class History {
  constructor(ctx, limit = 30) {
    this.ctx = ctx;
    this.limit = limit;
    this.undoStack = [];
    this.redoStack = [];
    this.pending = null;
  }

  get canUndo() {
    return this.undoStack.length > 0;
  }

  get canRedo() {
    return this.redoStack.length > 0;
  }

  begin() {
    this.pending = this.ctx.getImageData(0, 0, DOC.width, DOC.height);
  }

  commit() {
    if (!this.pending) return false;

    binarize();
    this.undoStack.push(this.pending);
    this.pending = null;

    while (this.undoStack.length > this.limit) {
      this.undoStack.shift();
    }

    this.redoStack.length = 0;
    emit("history");
    return true;
  }

  cancel() {
    this.pending = null;
  }

  restorePending() {
    if (!this.pending) return false;

    this.ctx.putImageData(this.pending, 0, 0);
    this.pending = null;
    return true;
  }

  undo() {
    if (!this.undoStack.length) return false;

    this.redoStack.push(this.ctx.getImageData(0, 0, DOC.width, DOC.height));
    while (this.redoStack.length > this.limit) {
      this.redoStack.shift();
    }

    const previous = this.undoStack.pop();
    this.ctx.putImageData(previous, 0, 0);
    emit("history");
    return true;
  }

  redo() {
    if (!this.redoStack.length) return false;

    this.undoStack.push(this.ctx.getImageData(0, 0, DOC.width, DOC.height));
    while (this.undoStack.length > this.limit) {
      this.undoStack.shift();
    }

    const next = this.redoStack.pop();
    this.ctx.putImageData(next, 0, 0);
    emit("history");
    return true;
  }

  clear() {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    this.pending = null;
    emit("history");
  }
}

export const history = new History(docCtx, 30);
