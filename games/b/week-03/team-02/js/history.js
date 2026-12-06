/**
 * 캔버스 스냅샷 기반 실행 취소/다시 실행.
 *
 * 512×342×4 ≈ 700KB 한 장. 최대 20장 ≈ 14MB.
 * 단순하지만 예측 가능하고, 페인트 앱에는 충분하다.
 */
export class History {
  constructor(canvas, { limit = 20, onChange = null } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { willReadFrequently: true });
    this.limit = limit;
    this.undoStack = [];
    this.redoStack = [];
    this.onChange = onChange;
  }

  get canUndo() {
    return this.undoStack.length > 0;
  }

  get canRedo() {
    return this.redoStack.length > 0;
  }

  /** 변경 직전에 호출한다. 현재 화면을 undo 스택에 쌓는다. */
  snapshot() {
    this.undoStack.push(this.#capture());
    if (this.undoStack.length > this.limit) this.undoStack.shift();
    this.redoStack.length = 0;
    this.#notify();
  }

  undo() {
    if (!this.undoStack.length) return false;
    this.redoStack.push(this.#capture());
    this.#restore(this.undoStack.pop());
    this.#notify();
    return true;
  }

  redo() {
    if (!this.redoStack.length) return false;
    this.undoStack.push(this.#capture());
    if (this.undoStack.length > this.limit) this.undoStack.shift();
    this.#restore(this.redoStack.pop());
    this.#notify();
    return true;
  }

  /** 새 문서를 시작할 때 기록을 모두 버린다. */
  reset() {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    this.#notify();
  }

  #capture() {
    return this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height);
  }

  #restore(imageData) {
    this.ctx.putImageData(imageData, 0, 0);
  }

  #notify() {
    this.onChange?.(this);
  }
}
