import { W, H } from './state.js';
import { createPattern } from './patterns.js';

/** 화면 좌표를 512×342 논리 픽셀 좌표로 변환한다. */
export function toCanvasPoint(event, canvas) {
  const rect = canvas.getBoundingClientRect();
  // CSS 배율이 정수가 아닐 때 생기는 부동소수 오차를 보정한다.
  const eps = 1e-6;
  return {
    x: Math.floor((event.clientX - rect.left) * canvas.width / rect.width + eps),
    y: Math.floor((event.clientY - rect.top) * canvas.height / rect.height + eps),
  };
}

export function clearCanvas(ctx) {
  ctx.clearRect(0, 0, W, H);
}

/** Bresenham으로 정수 픽셀 선을 그린다. plot(x, y)이 실제 그리기를 담당. */
export function pixelLine(x0, y0, x1, y1, plot) {
  let x = x0;
  let y = y0;
  const dx = Math.abs(x1 - x0);
  const sx = x0 < x1 ? 1 : -1;
  const dy = -Math.abs(y1 - y0);
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;

  for (;;) {
    plot(x, y);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}

/** Shift 제약을 적용한 끝점을 반환한다. */
export function constrainPoint(type, anchor, current, shift) {
  if (!shift) return current;

  const dx = current.x - anchor.x;
  const dy = current.y - anchor.y;

  if (type === 'line') {
    const adx = Math.abs(dx);
    const ady = Math.abs(dy);
    if (adx > ady * 2) return { x: current.x, y: anchor.y };
    if (ady > adx * 2) return { x: anchor.x, y: current.y };
    const size = Math.max(adx, ady);
    return {
      x: anchor.x + (dx === 0 ? 0 : Math.sign(dx) * size),
      y: anchor.y + (dy === 0 ? 0 : Math.sign(dy) * size),
    };
  }

  // 사각형/타원은 정사각형·정원으로
  const size = Math.max(Math.abs(dx), Math.abs(dy));
  return {
    x: anchor.x + (dx === 0 ? 0 : Math.sign(dx) * size),
    y: anchor.y + (dy === 0 ? 0 : Math.sign(dy) * size),
  };
}

function inclusiveRect(a, b) {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    w: Math.abs(b.x - a.x) + 1,
    h: Math.abs(b.y - a.y) + 1,
  };
}

function fillWithPattern(ctx, pathFn, patternIndex) {
  // 패턴의 빈 픽셀은 흰 종이가 보이도록 먼저 흰색으로 채운다.
  ctx.fillStyle = '#fff';
  pathFn();
  ctx.fill();

  if (patternIndex !== 0) {
    const pattern = createPattern(ctx, patternIndex);
    if (pattern) {
      ctx.fillStyle = pattern;
      pathFn();
      ctx.fill();
    }
  }
}

/**
 * 도형을 그린다. 미리보기(overlay)와 확정(base) 양쪽에서 같은 함수를 쓴다.
 * a = 앵커, b = 현재점 (Shift 제약은 여기서 적용).
 */
export function drawShape(ctx, type, a, b, patternIndex, shift) {
  const end = constrainPoint(type, a, b, shift);

  if (type === 'line') {
    ctx.fillStyle = '#000';
    pixelLine(a.x, a.y, end.x, end.y, (x, y) => ctx.fillRect(x, y, 1, 1));
    return;
  }

  const rect = inclusiveRect(a, end);
  const { x, y, w, h } = rect;

  if (type === 'rect') {
    fillWithPattern(ctx, () => ctx.fillRect(x, y, w, h), patternIndex);
    ctx.fillStyle = '#000';
    ctx.fillRect(x, y, w, 1);
    ctx.fillRect(x, y + h - 1, w, 1);
    ctx.fillRect(x, y, 1, h);
    ctx.fillRect(x + w - 1, y, 1, h);
    return;
  }

  if (type === 'oval') {
    const cx = x + w / 2;
    const cy = y + h / 2;
    const rx = Math.max(0.5, w / 2);
    const ry = Math.max(0.5, h / 2);
    const path = () => {
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    };

    fillWithPattern(ctx, path, patternIndex);
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1;
    path();
    ctx.stroke();
  }
}

/** 두 점으로 만든 선택 사각형 (양 끝 포함). */
export function rectFromPoints(a, b) {
  return inclusiveRect(a, b);
}

/** 마퀴 점선. 검정/흰색 대시를 겹쳐 어떤 배경에서도 보이게 한다. */
export function drawMarquee(ctx, rect, offset = 0) {
  if (!rect || rect.w <= 0 || rect.h <= 0) return;

  const x = Math.floor(rect.x) + 0.5;
  const y = Math.floor(rect.y) + 0.5;
  const w = Math.max(0, Math.floor(rect.w) - 1);
  const h = Math.max(0, Math.floor(rect.h) - 1);

  ctx.save();
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);

  ctx.strokeStyle = '#000';
  ctx.lineDashOffset = offset;
  ctx.strokeRect(x, y, w, h);

  ctx.strokeStyle = '#fff';
  ctx.lineDashOffset = offset + 4;
  ctx.strokeRect(x, y, w, h);

  ctx.restore();
}

/** 지우개 위치를 보여주는 8×8 사각 커서. */
export function drawEraserCursor(ctx, point) {
  const x = point.x - 4;
  const y = point.y - 4;

  ctx.save();
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#fff';
  ctx.strokeRect(x - 0.5, y - 0.5, 9, 9);
  ctx.strokeStyle = '#000';
  ctx.strokeRect(x + 0.5, y + 0.5, 8, 8);
  ctx.restore();
}
