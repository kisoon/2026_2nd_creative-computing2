/* Watcher turn-taking: automatic cadence or player B manual control. */
(function () {
  const MG = (window.MG = window.MG || {});

  let mode = 'auto';
  let cfg = {
    away: [2.4, 3.8],
    look: [1.7, 2.8],
    warn: 0.6,
    loss: 18,
  };
  let phase = 'away'; // away | warning | looking
  let timer = null;
  let gen = 0;
  let paused = false;
  let onPhase = null;

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  function emit(next) {
    phase = next;
    if (typeof onPhase === 'function') onPhase(next);
  }

  function clearTimer() {
    gen += 1;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function later(fn, ms) {
    const g = gen;
    timer = setTimeout(() => {
      if (g !== gen) return;
      timer = null;
      fn();
    }, ms);
  }

  function cycleAway() {
    clearTimer();
    emit('away');
    later(() => {
      if (paused || mode !== 'auto') return;
      emit('warning');
      later(() => {
        if (paused || mode !== 'auto') return;
        emit('looking');
        later(() => {
          if (!paused && mode === 'auto') cycleAway();
        }, rand(cfg.look[0], cfg.look[1]) * 1000);
      }, cfg.warn * 1000);
    }, rand(cfg.away[0], cfg.away[1]) * 1000);
  }

  function start() {
    paused = false;
    clearTimer();
    if (mode === 'manual') {
      emit('away');
      return;
    }
    cycleAway();
  }

  function toggle() {
    if (mode !== 'manual' || paused) return;
    clearTimer();
    if (phase === 'away') {
      emit('warning');
      later(() => {
        if (!paused && mode === 'manual') emit('looking');
      }, cfg.warn * 1000);
    } else {
      emit('away');
    }
  }

  function pause() {
    if (paused) return;
    paused = true;
    clearTimer();
  }

  function resume() {
    if (!paused) return;
    paused = false;
    if (mode === 'manual') {
      emit(phase);
      return;
    }
    if (phase === 'looking') {
      later(() => {
        if (!paused && mode === 'auto') cycleAway();
      }, rand(cfg.look[0], cfg.look[1]) * 1000);
    } else {
      cycleAway();
    }
  }

  function stop() {
    paused = true;
    clearTimer();
    phase = 'away';
  }

  function force(next) {
    paused = true;
    clearTimer();
    phase = next;
  }

  function configure(nextMode, nextCfg) {
    mode = nextMode === 'manual' ? 'manual' : 'auto';
    if (nextCfg) cfg = nextCfg;
  }

  MG.Watcher = {
    configure: configure,
    setHandler: function (fn) { onPhase = fn; },
    start: start,
    toggle: toggle,
    pause: pause,
    resume: resume,
    stop: stop,
    force: force,
    getMode: function () { return mode; },
    getPhase: function () { return phase; },
    isPaused: function () { return paused; },
  };
})();
