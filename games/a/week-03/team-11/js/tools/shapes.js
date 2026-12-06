/* =====================================================================
   tools/shapes.js — 도형 그리기
   기본: 선 / 사각형 / 원 / 화살표
   특수: 삼각형 / 마름모 / 오각형 / 별 / 하트
   드래그 중에는 스냅샷을 복원한 뒤 다시 그려 미리보기를 구현한다.
   ===================================================================== */
(function (global) {
  'use strict';

  const BaseTool = global.VP.BaseTool;

  // 도형 서브 툴 정의 + 아이콘
  const TYPES = [
    { id: 'line', label: '선',
      icon: '<svg viewBox="0 0 24 24"><line x1="4" y1="20" x2="20" y2="4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>' },
    { id: 'rect', label: '사각형',
      icon: '<svg viewBox="0 0 24 24"><rect x="4" y="6" width="16" height="12" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>' },
    { id: 'ellipse', label: '원',
      icon: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="12" rx="8" ry="6" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>' },
    { id: 'arrow', label: '화살표',
      icon: '<svg viewBox="0 0 24 24"><line x1="4" y1="20" x2="17" y2="7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M10 7h7v7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>' },
    { id: 'triangle', label: '삼각형',
      icon: '<svg viewBox="0 0 24 24"><polygon points="12,4 21,20 3,20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>' },
    { id: 'diamond', label: '마름모',
      icon: '<svg viewBox="0 0 24 24"><polygon points="12,3 21,12 12,21 3,12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>' },
    { id: 'pentagon', label: '오각형',
      icon: '<svg viewBox="0 0 24 24"><polygon points="12,3 21,9.6 17.6,20 6.4,20 3,9.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>' },
    { id: 'star', label: '별',
      icon: '<svg viewBox="0 0 24 24"><polygon points="12,3 14.9,9.2 21.5,9.9 16.6,14.3 18,20.8 12,17.3 6,20.8 7.4,14.3 2.5,9.9 9.1,9.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>' },
    { id: 'heart', label: '하트',
      icon: '<svg viewBox="0 0 24 24"><path d="M12 21C5 15 2 11.5 2 8.2 2 5.3 4.2 3 7 3c1.8 0 3.4.9 5 2.7C13.6 3.9 15.2 3 17 3c2.8 0 5 2.3 5 5.2 0 3.3-3 6.8-10 12.8z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>' },
  ];

  function ShapeTool(editor) {
    BaseTool.call(this, editor);
    this.name = 'shape';
    this.label = '도형';
    this.cursor = 'crosshair';
    this.drawing = false;
    this.start = null;
    this.snapshot = null;
  }
  ShapeTool.prototype = Object.create(BaseTool.prototype);
  ShapeTool.prototype.constructor = ShapeTool;

  /** Shift 제약: 선/화살표는 45° 스냅, 나머지는 정비율 */
  function constrain(type, a, b) {
    let x1 = b.x;
    let y1 = b.y;
    if (type === 'line' || type === 'arrow') {
      const dx = x1 - a.x;
      const dy = y1 - a.y;
      const len = Math.hypot(dx, dy);
      const step = Math.PI / 4;
      const snapped = Math.round(Math.atan2(dy, dx) / step) * step;
      x1 = a.x + Math.cos(snapped) * len;
      y1 = a.y + Math.sin(snapped) * len;
    } else {
      const size = Math.max(Math.abs(x1 - a.x), Math.abs(y1 - a.y));
      x1 = a.x + (x1 - a.x < 0 ? -size : size);
      y1 = a.y + (y1 - a.y < 0 ? -size : size);
    }
    return { x: x1, y: y1 };
  }

  ShapeTool.prototype._arrowHead = function (ctx, x0, y0, x1, y1, width) {
    const angle = Math.atan2(y1 - y0, x1 - x0);
    const head = Math.max(10, width * 3.5);
    const spread = Math.PI / 7;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 - head * Math.cos(angle - spread), y1 - head * Math.sin(angle - spread));
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 - head * Math.cos(angle + spread), y1 - head * Math.sin(angle + spread));
    ctx.stroke();
  };

  /** 정다각형/별 경로를 박스에 맞춰 그린다 */
  ShapeTool.prototype._radialPath = function (ctx, cx, cy, rx, ry, spikes, innerRatio) {
    const total = spikes * 2;
    ctx.beginPath();
    for (let i = 0; i < total; i++) {
      const r = (i % 2 === 0) ? 1 : innerRatio;
      const a = -Math.PI / 2 + i * Math.PI / spikes;
      const px = cx + Math.cos(a) * rx * r;
      const py = cy + Math.sin(a) * ry * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  };

  ShapeTool.prototype._polygonPath = function (ctx, cx, cy, rx, ry, sides) {
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = -Math.PI / 2 + i * 2 * Math.PI / sides;
      const px = cx + Math.cos(a) * rx;
      const py = cy + Math.sin(a) * ry;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  };

  ShapeTool.prototype._heartPath = function (ctx, x, y, w, h) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5 * w, y + 1.0 * h);
    ctx.bezierCurveTo(x + 0.1 * w, y + 0.75 * h, x + 0.0 * w, y + 0.35 * h, x + 0.25 * w, y + 0.15 * h);
    ctx.bezierCurveTo(x + 0.40 * w, y + 0.02 * h, x + 0.5 * w, y + 0.10 * h, x + 0.5 * w, y + 0.25 * h);
    ctx.bezierCurveTo(x + 0.5 * w, y + 0.10 * h, x + 0.60 * w, y + 0.02 * h, x + 0.75 * w, y + 0.15 * h);
    ctx.bezierCurveTo(x + 1.0 * w, y + 0.35 * h, x + 0.9 * w, y + 0.75 * h, x + 0.5 * w, y + 1.0 * h);
    ctx.closePath();
  };

  ShapeTool.prototype._drawShape = function (a, b, shiftKey) {
    const editor = this.editor;
    const ctx = editor.ctx;
    const state = editor.state;
    const style = editor.getPaintStyle();

    ctx.lineWidth = state.brushSize;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = style;
    ctx.fillStyle = style;

    if (shiftKey) b = constrain(state.shape, a, b);

    const left = Math.min(a.x, b.x);
    const top = Math.min(a.y, b.y);
    const w = Math.abs(b.x - a.x);
    const h = Math.abs(b.y - a.y);
    const cx = left + w / 2;
    const cy = top + h / 2;
    const fill = state.fillShape;

    switch (state.shape) {
      case 'line':
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        break;

      case 'rect':
        if (fill) ctx.fillRect(left, top, w, h);
        ctx.strokeRect(left, top, w, h);
        break;

      case 'ellipse':
        ctx.beginPath();
        ctx.ellipse(cx, cy, w / 2, h / 2, 0, 0, Math.PI * 2);
        if (fill) ctx.fill();
        ctx.stroke();
        break;

      case 'arrow':
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        this._arrowHead(ctx, a.x, a.y, b.x, b.y, state.brushSize);
        break;

      case 'triangle':
        ctx.beginPath();
        ctx.moveTo(cx, top);
        ctx.lineTo(left + w, top + h);
        ctx.lineTo(left, top + h);
        ctx.closePath();
        if (fill) ctx.fill();
        ctx.stroke();
        break;

      case 'diamond':
        ctx.beginPath();
        ctx.moveTo(cx, top);
        ctx.lineTo(left + w, cy);
        ctx.lineTo(cx, top + h);
        ctx.lineTo(left, cy);
        ctx.closePath();
        if (fill) ctx.fill();
        ctx.stroke();
        break;

      case 'pentagon':
        this._polygonPath(ctx, cx, cy, w / 2, h / 2, 5);
        if (fill) ctx.fill();
        ctx.stroke();
        break;

      case 'star':
        this._radialPath(ctx, cx, cy, w / 2, h / 2, 5, 0.45);
        if (fill) ctx.fill();
        ctx.stroke();
        break;

      case 'heart':
        this._heartPath(ctx, left, top, w, h);
        if (fill) ctx.fill();
        ctx.stroke();
        break;
    }
  };

  ShapeTool.prototype.onPointerDown = function (point) {
    const canvas = this.editor.canvas;
    this.drawing = true;
    this.start = point;
    this.snapshot = this.editor.ctx.getImageData(0, 0, canvas.width, canvas.height);
  };

  ShapeTool.prototype.onPointerMove = function (point, e) {
    if (!this.drawing) return;
    const ctx = this.editor.ctx;
    ctx.putImageData(this.snapshot, 0, 0);
    this._drawShape(this.start, point, e && e.shiftKey);
  };

  ShapeTool.prototype.onPointerUp = function (point, e) {
    if (!this.drawing) return;
    const ctx = this.editor.ctx;
    this.drawing = false;
    ctx.putImageData(this.snapshot, 0, 0);
    this._drawShape(this.start, point, e && e.shiftKey);
    this.snapshot = null;
    this.editor.commit();
  };

  /** 핀치 등으로 취소되면 미리보기 스냅샷을 되돌린다 */
  ShapeTool.prototype.onCancel = function () {
    if (!this.drawing) return;
    if (this.snapshot) this.editor.ctx.putImageData(this.snapshot, 0, 0);
    this.snapshot = null;
    this.drawing = false;
  };

  /** 도형 선택 UI 렌더링 */
  function renderShapes(container, activeId, onSelect) {
    container.innerHTML = '';
    TYPES.forEach(function (def) {
      const btn = document.createElement('button');
      btn.className = 'shape';
      btn.title = def.label;
      btn.dataset.shape = def.id;
      if (def.id === activeId) btn.classList.add('is-active');
      btn.innerHTML = def.icon;
      btn.addEventListener('click', function () {
        container.querySelectorAll('.shape').forEach(function (b) {
          b.classList.remove('is-active');
        });
        btn.classList.add('is-active');
        onSelect(def.id);
      });
      container.appendChild(btn);
    });
  }

  global.VP = global.VP || {};
  global.VP.ShapeTool = ShapeTool;
  global.VP.shapes = { TYPES, renderShapes };
})(window);
