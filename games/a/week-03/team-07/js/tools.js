/* PicoPaint — 포인터 입력과 도구 동작 (다중 포인터 · 컬러 + 패턴)
   두 손/두 포인터가 동시에 그려도 각자의 획 상태를 유지한다. */
(function (PP) {
  'use strict';

  const C = PP.canvas;

  let view = null;
  let viewport = null;

  const pointers = new Map(); // pointerId -> context
  let sprayRaf = 0;

  function init() {
    view = C.view;
    viewport = C.viewport;

    view.addEventListener('pointerdown', onDown);
    view.addEventListener('pointermove', onMove);
    view.addEventListener('pointerup', onUp);
    view.addEventListener('pointercancel', onUp);
    view.addEventListener('pointerleave', onLeave);
    view.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  function S() { return PP.state; }
  function ui() { return PP.ui; }

  function updateCoords(p) {
    if (ui() && ui().updateCoords) ui().updateCoords(p);
  }

  function inSelection(p) {
    const sel = S().selection;
    return !!sel && p.x >= sel.x && p.x < sel.x + sel.w && p.y >= sel.y && p.y < sel.y + sel.h;
  }

  function hexToRgb(hex) {
    const h = hex.replace('#', '');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }

  function capture(id) {
    try { view.setPointerCapture(id); } catch (err) { /* 합성 이벤트 등 */ }
  }

  function release(id) {
    try {
      if (view.hasPointerCapture && view.hasPointerCapture(id)) view.releasePointerCapture(id);
    } catch (err) { /* ignore */ }
  }

  /* ── 굵기 있는 브러시 ─────────────────────────────── */

  function sizeOf(tool) {
    const size = S().sizes && S().sizes[tool];
    return Math.max(1, Math.min(40, size || 1));
  }

  /* 원형 스탬프를 스캔라인으로 그린다 (안티앨리어싱 없음) */
  function stampAt(ctx, p, size, style) {
    const n = Math.max(1, size | 0);
    ctx.fillStyle = style;

    if (n === 1) {
      ctx.fillRect(p.x, p.y, 1, 1);
      return;
    }

    const off = Math.floor(n / 2);
    const radius = n / 2;
    for (let row = 0; row < n; row++) {
      const dy = row + 0.5 - radius;
      const half = Math.sqrt(Math.max(0, radius * radius - dy * dy));
      const x0 = Math.round(p.x + 0.5 - half);
      const x1 = Math.round(p.x + 0.5 + half) - 1;
      if (x1 >= x0) {
        ctx.fillRect(x0, p.y - off + row, x1 - x0 + 1, 1);
      }
    }
  }

  function stampStroke(ctx, a, b, size, style) {
    const n = Math.max(1, size | 0);
    const distance = Math.hypot(b.x - a.x, b.y - a.y);
    const spacing = Math.max(1, n / 3);
    const steps = Math.max(1, Math.ceil(distance / spacing));

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      stampAt(ctx, {
        x: Math.round(a.x + (b.x - a.x) * t),
        y: Math.round(a.y + (b.y - a.y) * t),
      }, n, style);
    }
  }

  function brushStyle() {
    return PP.getPattern(C.dctx, S().pattern, S().color);
  }

  /* ── 스프레이 ─────────────────────────────────────── */

  function emitSpray(pc) {
    if (!pc.sprayPos) return;
    const ctx = C.dctx;
    const state = S();

    if (state.sprayPattern) {
      if (Math.random() < 0.62) {
        const angle = Math.random() * Math.PI * 2;
        const radius = Math.random() * 18;
        const x = Math.round((pc.sprayPos.x + Math.cos(angle) * radius) / 8) * 8;
        const y = Math.round((pc.sprayPos.y + Math.sin(angle) * radius) / 8) * 8;
        ctx.drawImage(PP.patterns.getTile(state.pattern, state.color), x, y);
      }
    } else {
      ctx.fillStyle = state.color;
      for (let i = 0; i < 5; i++) {
        const angle = Math.random() * Math.PI * 2;
        const radius = Math.random() * 13;
        const x = Math.round(pc.sprayPos.x + Math.cos(angle) * radius);
        const y = Math.round(pc.sprayPos.y + Math.sin(angle) * radius);
        ctx.fillRect(x, y, 1, 1);
      }
    }
    C.render();
  }

  function ensureSprayLoop() {
    if (!sprayRaf) sprayRaf = requestAnimationFrame(sprayLoop);
  }

  function sprayLoop() {
    let active = false;
    for (const pc of pointers.values()) {
      if (pc.spraying) {
        emitSpray(pc);
        active = true;
      }
    }
    sprayRaf = active ? requestAnimationFrame(sprayLoop) : 0;
  }

  /* ── 지우개 ───────────────────────────────────────── */

  function eraseAt(p) {
    stampAt(C.dctx, p, sizeOf('eraser'), '#ffffff');
  }

  function eraseStroke(a, b) {
    stampStroke(C.dctx, a, b, sizeOf('eraser'), '#ffffff');
  }

  /* ── 채우기 (플러드 필) ───────────────────────────── */

  function bucketFillAt(p) {
    const W = C.W;
    const H = C.H;
    const ctx = C.dctx;
    const img = ctx.getImageData(0, 0, W, H);
    const d = img.data;
    const startIdx = (p.y * W + p.x) * 4;

    const tr = d[startIdx];
    const tg = d[startIdx + 1];
    const tb = d[startIdx + 2];
    const ta = d[startIdx + 3];

    const [r, g, b] = hexToRgb(S().color);
    const patternId = S().pattern;
    const solid = patternId === 0;

    const visited = new Uint8Array(W * H);
    const stack = [p.y * W + p.x];
    let changed = false;

    while (stack.length) {
      const q = stack.pop();
      if (visited[q]) continue;
      visited[q] = 1;

      const i = q * 4;
      if (d[i] !== tr || d[i + 1] !== tg || d[i + 2] !== tb || d[i + 3] !== ta) continue;

      const x = q % W;
      const y = (q / W) | 0;

      if (solid || PP.patterns.bit(patternId, x, y)) {
        d[i] = r;
        d[i + 1] = g;
        d[i + 2] = b;
        d[i + 3] = 255;
        changed = true;
      }

      if (x > 0) stack.push(q - 1);
      if (x < W - 1) stack.push(q + 1);
      if (y > 0) stack.push(q - W);
      if (y < H - 1) stack.push(q + W);
    }

    if (!changed) return false;

    PP.history.push();
    ctx.putImageData(img, 0, 0);
    S().dirty = true;
    return true;
  }

  /* ── 선택 이동 ────────────────────────────────────── */

  function startMove(pc, p) {
    const base = { ...S().selection };
    const img = C.dctx.getImageData(base.x, base.y, base.w, base.h);

    const tmp = document.createElement('canvas');
    tmp.width = base.w;
    tmp.height = base.h;
    tmp.getContext('2d').putImageData(img, 0, 0);

    pc.moving = { tmp, base, origin: p, dx: 0, dy: 0, cleared: false };
    pc.mode = 'selectMove';
    C.pctx.clearRect(0, 0, C.W, C.H);
    C.pctx.drawImage(tmp, base.x, base.y);
    C.render();
  }

  function updateMove(pc, p) {
    const m = pc.moving;
    if (!m) return;
    m.dx = p.x - m.origin.x;
    m.dy = p.y - m.origin.y;

    if (!m.cleared && (m.dx !== 0 || m.dy !== 0)) {
      PP.history.push();
      S().dirty = true;
      C.dctx.fillStyle = '#ffffff';
      C.dctx.fillRect(m.base.x, m.base.y, m.base.w, m.base.h);
      m.cleared = true;
    }

    C.pctx.clearRect(0, 0, C.W, C.H);
    C.pctx.drawImage(m.tmp, m.base.x + m.dx, m.base.y + m.dy);
    S().selection = {
      x: m.base.x + m.dx,
      y: m.base.y + m.dy,
      w: m.base.w,
      h: m.base.h,
    };
    C.render();
  }

  function commitMove(pc) {
    const m = pc.moving;
    if (!m) return;
    if (m.cleared) {
      C.dctx.drawImage(m.tmp, m.base.x + m.dx, m.base.y + m.dy);
      S().selection = {
        x: m.base.x + m.dx,
        y: m.base.y + m.dy,
        w: m.base.w,
        h: m.base.h,
      };
      S().dirty = true;
    } else {
      S().selection = { ...m.base };
    }
    C.pctx.clearRect(0, 0, C.W, C.H);
    pc.moving = null;
  }

  /* ── 도형 ─────────────────────────────────────────── */

  function geometry(pc, p, shift) {
    let end = { x: p.x, y: p.y };
    const dx = end.x - pc.start.x;
    const dy = end.y - pc.start.y;

    if (shift) {
      if (S().shape === 'line') {
        const adx = Math.abs(dx);
        const ady = Math.abs(dy);
        if (adx >= ady * 2) {
          end = { x: end.x, y: pc.start.y };
        } else if (ady >= adx * 2) {
          end = { x: pc.start.x, y: end.y };
        } else {
          const side = Math.round((adx + ady) / 2);
          end = {
            x: pc.start.x + Math.sign(dx || 1) * side,
            y: pc.start.y + Math.sign(dy || 1) * side,
          };
        }
      } else {
        const side = Math.max(Math.abs(dx), Math.abs(dy));
        end = {
          x: pc.start.x + Math.sign(dx) * side,
          y: pc.start.y + Math.sign(dy) * side,
        };
      }
    }

    return {
      end,
      box: {
        x0: Math.min(pc.start.x, end.x),
        y0: Math.min(pc.start.y, end.y),
        x1: Math.max(pc.start.x, end.x),
        y1: Math.max(pc.start.y, end.y),
      },
    };
  }

  function paintShape(target, pc, p, shift) {
    const g = geometry(pc, p, shift);
    const kind = S().shape;
    const color = S().color;

    if (kind === 'line') {
      target.fillStyle = color;
      PP.shapes.line(target, pc.start.x, pc.start.y, g.end.x, g.end.y);
    } else if (kind === 'rect' || kind === 'ellipse' || kind === 'roundRect') {
      target.fillStyle = color;
      PP.shapes.draw(kind, target, g.box);
    } else {
      const style = PP.getPattern(target, S().pattern, color);
      PP.shapes.draw(kind, target, g.box, style);
    }
    return g;
  }

  function redrawShapePreviews() {
    C.pctx.clearRect(0, 0, C.W, C.H);
    let any = false;
    for (const pc of pointers.values()) {
      if (pc.mode === 'shape' && pc.drawing) {
        paintShape(C.pctx, pc, pc.last, pc.shift);
        any = true;
      }
    }
    if (any) C.render();
  }

  function commitShape(pc, p, shift) {
    const g = geometry(pc, p, shift);
    if (g.box.x0 === g.box.x1 && g.box.y0 === g.box.y1) return;
    PP.history.push();
    S().dirty = true;
    paintShape(C.dctx, pc, p, shift);
  }

  /* ── 포인터 이벤트 ────────────────────────────────── */

  function onDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.cancelable) e.preventDefault();
    if (pointers.has(e.pointerId)) return;

    const p = C.toLogical(e);
    const tool = e._handTool || S().tool;

    // 선택 도구는 한 번에 하나만
    if (tool === 'select') {
      for (const other of pointers.values()) {
        if (other.mode === 'selectNew' || other.mode === 'selectMove') return;
      }
    }

    const pc = {
      drawing: true,
      mode: tool,
      tool,
      start: p,
      last: p,
      shift: !!e.shiftKey,
      pan: null,
      moving: null,
      spraying: false,
      sprayPos: null,
    };
    pointers.set(e.pointerId, pc);
    updateCoords(p);

    if (tool === 'hand' || S().spaceHand) {
      pc.mode = 'pan';
      pc.pan = {
        x: e.clientX,
        y: e.clientY,
        left: viewport.scrollLeft,
        top: viewport.scrollTop,
      };
      capture(e.pointerId);
      view.style.cursor = 'grabbing';
      return;
    }

    capture(e.pointerId);

    if (tool === 'pencil') {
      PP.history.push();
      S().dirty = true;
      stampAt(C.dctx, p, sizeOf('pencil'), S().color);
    } else if (tool === 'eraser') {
      PP.history.push();
      S().dirty = true;
      eraseAt(p);
    } else if (tool === 'brush') {
      PP.history.push();
      S().dirty = true;
      stampAt(C.dctx, p, sizeOf('brush'), brushStyle());
    } else if (tool === 'spray') {
      PP.history.push();
      S().dirty = true;
      pc.spraying = true;
      pc.sprayPos = p;
      emitSpray(pc);
      ensureSprayLoop();
    } else if (tool === 'bucket') {
      pc.mode = 'bucket';
      bucketFillAt(p);
    } else if (tool === 'select') {
      if (S().selection && inSelection(p)) {
        startMove(pc, p);
      } else {
        pc.mode = 'selectNew';
        S().selection = { x: p.x, y: p.y, w: 0, h: 0 };
      }
    } else if (tool === 'shape') {
      pc.mode = 'shape';
      C.pctx.clearRect(0, 0, C.W, C.H);
    }

    C.render();
  }

  function onMove(e) {
    const p = C.toLogical(e);
    updateCoords(p);

    const pc = pointers.get(e.pointerId);
    if (!pc || !pc.drawing) return;

    if (pc.mode === 'pan') {
      viewport.scrollLeft = pc.pan.left - (e.clientX - pc.pan.x);
      viewport.scrollTop = pc.pan.top - (e.clientY - pc.pan.y);
      return;
    }

    if (pc.tool === 'pencil') {
      stampStroke(C.dctx, pc.last, p, sizeOf('pencil'), S().color);
      pc.last = p;
      C.render();
    } else if (pc.tool === 'eraser') {
      eraseStroke(pc.last, p);
      pc.last = p;
      C.render();
    } else if (pc.tool === 'brush') {
      stampStroke(C.dctx, pc.last, p, sizeOf('brush'), brushStyle());
      pc.last = p;
      C.render();
    } else if (pc.tool === 'spray') {
      pc.sprayPos = p;
    } else if (pc.tool === 'shape') {
      pc.last = p;
      pc.shift = !!e.shiftKey;
      redrawShapePreviews();
    } else if (pc.mode === 'selectNew') {
      S().selection = {
        x: Math.min(pc.start.x, p.x),
        y: Math.min(pc.start.y, p.y),
        w: Math.abs(p.x - pc.start.x) + 1,
        h: Math.abs(p.y - pc.start.y) + 1,
      };
      C.render();
    } else if (pc.mode === 'selectMove') {
      updateMove(pc, p);
    }
  }

  function onUp(e) {
    const pc = pointers.get(e.pointerId);
    if (!pc) return;

    const p = C.toLogical(e);

    if (pc.mode === 'shape') {
      commitShape(pc, p, e.shiftKey);
    } else if (pc.mode === 'selectNew') {
      if (!S().selection || S().selection.w < 2 || S().selection.h < 2) {
        S().selection = null;
      }
    } else if (pc.mode === 'selectMove') {
      commitMove(pc);
    } else if (pc.spraying) {
      pc.spraying = false;
    }

    pc.drawing = false;
    pointers.delete(e.pointerId);
    release(e.pointerId);

    refreshCursor();
    C.render();
    if (ui() && ui().updateHistoryButtons) ui().updateHistoryButtons();
  }

  function onLeave() {
    updateCoords(null);
  }

  /* ── 공개 API ─────────────────────────────────────── */

  function refreshCursor() {
    if (!view) return;
    if (S().tool === 'hand' || S().spaceHand) {
      view.style.cursor = 'grab';
    } else if (S().tool === 'select') {
      view.style.cursor = 'default';
    } else if (S().tool === 'bucket') {
      view.style.cursor = 'copy';
    } else {
      view.style.cursor = 'crosshair';
    }
  }

  function clearSelection() {
    if (!S().selection) return;
    S().selection = null;
    C.render();
  }

  function deleteSelection() {
    const sel = S().selection;
    if (!sel || sel.w < 1 || sel.h < 1) return;
    PP.history.push();
    C.dctx.fillStyle = '#ffffff';
    C.dctx.fillRect(sel.x, sel.y, sel.w, sel.h);
    S().dirty = true;
    C.render();
    if (ui() && ui().updateHistoryButtons) ui().updateHistoryButtons();
  }

  PP.tools = { init, refreshCursor, clearSelection, deleteSelection };
})(window.PP = window.PP || {});
