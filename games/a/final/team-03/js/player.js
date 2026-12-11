/* Two co-op players on the garden board. */
(function () {
  const MG = (window.MG = window.MG || {});

  const BOUNDS = { minX: 0.045, maxX: 0.9, minY: 0.12, maxY: 0.88 };
  const SPEED_X = 0.2;
  const SPEED_Y = 0.3;
  const FINISH_X = 0.86;

  function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
  }

  function create(id, start) {
    let el = null;
    let x = start.x;
    let y = start.y;

    function render() {
      if (!el) el = document.getElementById('player-' + id);
      if (!el) return;
      el.style.left = (x * 100).toFixed(3) + '%';
      el.style.top = (y * 100).toFixed(3) + '%';
    }

    function reset() {
      x = start.x;
      y = start.y;
      render();
    }

    function update(dt, ax, ay) {
      if (!ax && !ay) {
        render();
        return;
      }
      const len = Math.hypot(ax, ay) || 1;
      x = clamp(x + (ax / len) * SPEED_X * dt, BOUNDS.minX, BOUNDS.maxX);
      y = clamp(y + (ay / len) * SPEED_Y * dt, BOUNDS.minY, BOUNDS.maxY);
      render();
    }

    function progress() {
      return clamp((x - start.x) / (FINISH_X - start.x), 0, 1);
    }

    function pos() {
      return { x: x, y: y };
    }

    return { id: id, reset: reset, update: update, render: render, progress: progress, pos: pos, start: start };
  }

  const A = create('a', { x: 0.06, y: 0.46 });
  const B = create('b', { x: 0.06, y: 0.64 });

  function list() {
    return [A, B];
  }

  function resetAll() {
    A.reset();
    B.reset();
  }

  function progress() {
    return Math.min(A.progress(), B.progress());
  }

  MG.Players = {
    A: A,
    B: B,
    list: list,
    resetAll: resetAll,
    progress: progress,
    FINISH_X: FINISH_X,
  };
})();
