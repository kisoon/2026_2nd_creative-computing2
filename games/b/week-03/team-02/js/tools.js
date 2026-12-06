import { state } from "./state.js";
import { getFillOption } from "./patterns.js";

const PAPER = "#ffffff";
const PAPER_RGBA = [255, 255, 255, 255];

function hexToRgba(hex) {
  let value = hex.replace("#", "");
  if (value.length === 3) {
    value = value
      .split("")
      .map((character) => character + character)
      .join("");
  }
  const number = Number.parseInt(value, 16);
  if (!Number.isFinite(number)) return [17, 17, 17, 255];
  return [(number >> 16) & 255, (number >> 8) & 255, number & 255, 255];
}

function currentFill() {
  const option = getFillOption(state.fill);
  return { ...option, ink: hexToRgba(state.ink) };
}

const BRUSH_TOOLS = new Set(["pen", "eraser"]);
const SHAPE_TOOLS = new Set(["line", "rect", "roundRect", "ellipse"]);
const ENABLED_TOOLS = new Set([...BRUSH_TOOLS, ...SHAPE_TOOLS, "bucket"]);

/**
 * PicoPaint의 그리기 엔진.
 *
 * - 펜/지우개: base 캔버스에 선택한 색으로 즉시 그린다. (지우개는 흰 종이)
 * - 선: overlay에 미리보기를 그린 뒤 pointerup에서 확정한다.
 * - 도형: 채우기 팔레트(외곽선만/단색/패턴)를 그대로 적용해 자동으로 채운다.
 * - 페인트 통: 연결된 같은 색 영역을 현재 색/패턴으로 덮는다.
 *
 * 도형은 Canvas의 안티앨리어싱된 stroke 대신, 픽셀 마스크를 직접 만들어
 * MacPaint처럼 각진 픽셀 결과를 낸다.
 */
export function createTools({
  canvas,
  overlayCanvas,
  hitArea,
  history,
  onPointer,
  onCommit,
  onNotice,
}) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const octx = overlayCanvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  octx.imageSmoothingEnabled = false;

  const width = canvas.width;
  const height = canvas.height;
  let active = null;

  /* ── 좌표 / 브러시 ───────────────────────────────────── */

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function toCanvasPoint(event) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: 0, y: 0 };

    const x = Math.floor(((event.clientX - rect.left) / rect.width) * width);
    const y = Math.floor(((event.clientY - rect.top) / rect.height) * height);

    return {
      x: clamp(x, 0, width - 1),
      y: clamp(y, 0, height - 1),
    };
  }

  function paintAt(target, x, y, color, size) {
    const offset = Math.floor((size - 1) / 2);
    target.fillStyle = color;
    target.fillRect(x - offset, y - offset, size, size);
  }

  function paintLine(target, from, to, color, size) {
    let x0 = from.x;
    let y0 = from.y;
    const x1 = to.x;
    const y1 = to.y;

    const dx = Math.abs(x1 - x0);
    const sx = x0 < x1 ? 1 : -1;
    const dy = -Math.abs(y1 - y0);
    const sy = y0 < y1 ? 1 : -1;
    let error = dx + dy;

    for (;;) {
      paintAt(target, x0, y0, color, size);
      if (x0 === x1 && y0 === y1) break;

      const doubled = 2 * error;
      if (doubled >= dy) {
        error += dy;
        x0 += sx;
      }
      if (doubled <= dx) {
        error += dx;
        y0 += sy;
      }
    }
  }

  function brushColor(tool) {
    return tool === "eraser" ? PAPER : state.ink;
  }

  function clearOverlay() {
    octx.clearRect(0, 0, width, height);
  }

  function releaseCapture(pointerId) {
    if (pointerId !== null && hitArea.hasPointerCapture?.(pointerId)) {
      hitArea.releasePointerCapture(pointerId);
    }
  }

  /* ── 도형 기하 ───────────────────────────────────────── */

  function constrainLine(start, end, shift) {
    let x = clamp(end.x, 0, width - 1);
    let y = clamp(end.y, 0, height - 1);
    if (!shift) return { x, y };

    const dx = x - start.x;
    const dy = y - start.y;
    const length = Math.hypot(dx, dy);
    const step = Math.PI / 4;
    const angle = Math.round(Math.atan2(dy, dx) / step) * step;

    x = clamp(Math.round(start.x + Math.cos(angle) * length), 0, width - 1);
    y = clamp(Math.round(start.y + Math.sin(angle) * length), 0, height - 1);
    return { x, y };
  }

  function constrainShape(start, end, shift) {
    const x = clamp(end.x, 0, width - 1);
    const y = clamp(end.y, 0, height - 1);
    if (!shift) return { x, y };

    const dx = x - start.x;
    const dy = y - start.y;
    const size = Math.max(Math.abs(dx), Math.abs(dy));
    const sx = dx < 0 ? -1 : 1;
    const sy = dy < 0 ? -1 : 1;

    return {
      x: clamp(start.x + sx * size, 0, width - 1),
      y: clamp(start.y + sy * size, 0, height - 1),
    };
  }

  function makeOutline(mask, w, h, thickness) {
    let eroded = mask;

    for (let pass = 0; pass < thickness; pass += 1) {
      const next = new Uint8Array(mask.length);
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) {
          const i = y * w + x;
          if (!eroded[i]) continue;
          if (x === 0 || y === 0 || x === w - 1 || y === h - 1) continue;
          if (eroded[i - 1] && eroded[i + 1] && eroded[i - w] && eroded[i + w]) {
            next[i] = 1;
          }
        }
      }
      eroded = next;
    }

    const outline = new Uint8Array(mask.length);
    for (let i = 0; i < mask.length; i += 1) {
      if (mask[i] && !eroded[i]) outline[i] = 1;
    }
    return outline;
  }

  function makeShape(tool, start, end, thickness) {
    const left = Math.min(start.x, end.x);
    const right = Math.max(start.x, end.x);
    const top = Math.min(start.y, end.y);
    const bottom = Math.max(start.y, end.y);
    const w = right - left + 1;
    const h = bottom - top + 1;

    const mask = new Uint8Array(w * h);

    if (tool === "rect") {
      mask.fill(1);
    } else if (tool === "ellipse") {
      const cx = (left + right + 1) / 2;
      const cy = (top + bottom + 1) / 2;
      const rx = w / 2;
      const ry = h / 2;

      for (let y = 0; y < h; y += 1) {
        const ny = (top + y + 0.5 - cy) / ry;
        for (let x = 0; x < w; x += 1) {
          const nx = (left + x + 0.5 - cx) / rx;
          if (nx * nx + ny * ny <= 1.000001) mask[y * w + x] = 1;
        }
      }
    } else if (tool === "roundRect") {
      const radius = Math.min(4, Math.floor(Math.min(w, h) / 2));

      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) {
          const px = x + 0.5;
          const py = y + 0.5;
          const cx = clamp(px, radius, w - radius);
          const cy = clamp(py, radius, h - radius);
          const dx = px - cx;
          const dy = py - cy;
          if (dx * dx + dy * dy <= radius * radius + 0.000001) {
            mask[y * w + x] = 1;
          }
        }
      }
    }

    return {
      left,
      top,
      w,
      h,
      mask,
      outline: makeOutline(mask, w, h, Math.max(1, thickness)),
    };
  }

  function paintShapeData(pixels, shape, fill) {
    const { left, top, w, h, mask, outline } = shape;

    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const i = y * w + x;
        const offset = i * 4;

        if (fill.kind !== "none" && mask[i]) {
          let color = fill.ink;
          if (fill.kind === "pattern") {
            const ink = fill.pattern.bits[((top + y) & 7) * 8 + ((left + x) & 7)] === 1;
            if (!ink) color = PAPER_RGBA;
          }
          pixels[offset] = color[0];
          pixels[offset + 1] = color[1];
          pixels[offset + 2] = color[2];
          pixels[offset + 3] = 255;
        }

        if (outline[i]) {
          pixels[offset] = fill.ink[0];
          pixels[offset + 1] = fill.ink[1];
          pixels[offset + 2] = fill.ink[2];
          pixels[offset + 3] = 255;
        }
      }
    }
  }

  function renderShapePreview(session) {
    clearOverlay();
    const end = constrainShape(session.start, session.current, session.shift);
    const shape = makeShape(session.tool, session.start, end, state.size);
    const image = octx.createImageData(shape.w, shape.h);
    paintShapeData(image.data, shape, currentFill());
    octx.putImageData(image, shape.left, shape.top);
  }

  function commitShape(session) {
    const end = constrainShape(session.start, session.current, session.shift);
    const shape = makeShape(session.tool, session.start, end, state.size);

    history.snapshot();
    const image = ctx.getImageData(shape.left, shape.top, shape.w, shape.h);
    paintShapeData(image.data, shape, currentFill());
    ctx.putImageData(image, shape.left, shape.top);
  }

  /* ── 페인트 통 ───────────────────────────────────────── */

  function floodFill(point, fill) {
    if (fill.kind === "none") return false;

    const image = ctx.getImageData(0, 0, width, height);
    const data = image.data;
    const startIndex = point.y * width + point.x;
    const startOffset = startIndex * 4;

    const target = [
      data[startOffset],
      data[startOffset + 1],
      data[startOffset + 2],
      data[startOffset + 3],
    ];

    const matches = (index) => {
      const offset = index * 4;
      return (
        data[offset] === target[0] &&
        data[offset + 1] === target[1] &&
        data[offset + 2] === target[2] &&
        data[offset + 3] === target[3]
      );
    };

    const mask = new Uint8Array(width * height);
    const stack = [startIndex];
    mask[startIndex] = 1;

    while (stack.length) {
      const index = stack.pop();
      const x = index % width;
      const y = (index - x) / width;

      if (x > 0) {
        const next = index - 1;
        if (!mask[next] && matches(next)) {
          mask[next] = 1;
          stack.push(next);
        }
      }
      if (x < width - 1) {
        const next = index + 1;
        if (!mask[next] && matches(next)) {
          mask[next] = 1;
          stack.push(next);
        }
      }
      if (y > 0) {
        const next = index - width;
        if (!mask[next] && matches(next)) {
          mask[next] = 1;
          stack.push(next);
        }
      }
      if (y < height - 1) {
        const next = index + width;
        if (!mask[next] && matches(next)) {
          mask[next] = 1;
          stack.push(next);
        }
      }
    }

    let changed = false;

    for (let i = 0; i < mask.length; i += 1) {
      if (!mask[i]) continue;

      const x = i % width;
      const y = (i - x) / width;
      let color = fill.ink;

      if (fill.kind === "pattern") {
        const ink = fill.pattern.bits[((y & 7) << 3) + (x & 7)] === 1;
        if (!ink) color = PAPER_RGBA;
      }

      const offset = i * 4;

      if (
        data[offset] !== color[0] ||
        data[offset + 1] !== color[1] ||
        data[offset + 2] !== color[2] ||
        data[offset + 3] !== 255
      ) {
        changed = true;
        data[offset] = color[0];
        data[offset + 1] = color[1];
        data[offset + 2] = color[2];
        data[offset + 3] = 255;
      }
    }

    if (!changed) return false;

    history.snapshot();
    ctx.putImageData(image, 0, 0);
    return true;
  }

  /* ── 포인터 파이프라인 ───────────────────────────────── */

  function beginBrush(session) {
    history.snapshot();
    paintAt(ctx, session.start.x, session.start.y, brushColor(session.tool), state.size);
    session.prev = session.start;
  }

  function updateBrush(session, point) {
    if (point.x === session.prev.x && point.y === session.prev.y) return;
    paintLine(ctx, session.prev, point, brushColor(session.tool), state.size);
    session.prev = point;
  }

  function handlePointerDown(event) {
    if (active) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;

    const tool = state.tool;
    if (!ENABLED_TOOLS.has(tool)) return;

    event.preventDefault();
    canvas.focus({ preventScroll: true });
    const point = toCanvasPoint(event);
    onPointer?.(point);

    if (tool === "bucket") {
      const fill = currentFill();
      if (fill.kind === "none") {
        onNotice?.("먼저 채울 색이나 패턴을 골라 주세요");
        return;
      }
      if (floodFill(point, fill)) onCommit?.();
      return;
    }

    active = {
      pointerId: event.pointerId,
      tool,
      mode: tool === "line" ? "line" : BRUSH_TOOLS.has(tool) ? "brush" : "shape",
      start: point,
      current: point,
      prev: point,
      shift: event.shiftKey,
    };

    try {
      hitArea.setPointerCapture(event.pointerId);
    } catch {
      /* 포인터 캡처가 실패해도 그리기는 계속한다. */
    }

    if (active.mode === "brush") {
      beginBrush(active);
    } else if (active.mode === "shape") {
      renderShapePreview(active);
    }
  }

  function handlePointerMove(event) {
    const point = toCanvasPoint(event);
    onPointer?.(point);

    if (!active || event.pointerId !== active.pointerId) return;
    event.preventDefault();

    active.current = point;
    active.shift = event.shiftKey;

    if (active.mode === "brush") {
      updateBrush(active, point);
    } else if (active.mode === "line") {
      clearOverlay();
      const end = constrainLine(active.start, point, active.shift);
      paintLine(octx, active.start, end, state.ink, state.size);
    } else {
      renderShapePreview(active);
    }
  }

  function handlePointerUp(event) {
    if (!active || event.pointerId !== active.pointerId) return;
    event.preventDefault();

    const session = active;
    active = null;
    releaseCapture(session.pointerId);

    if (session.mode === "brush") {
      onCommit?.();
      return;
    }

    session.current = toCanvasPoint(event);
    session.shift = event.shiftKey;
    clearOverlay();

    if (session.mode === "line") {
      const end = constrainLine(session.start, session.current, session.shift);
      history.snapshot();
      paintLine(ctx, session.start, end, state.ink, state.size);
      onCommit?.();
      return;
    }

    commitShape(session);
    onCommit?.();
  }

  function handlePointerCancel(event) {
    if (!active || event.pointerId !== active.pointerId) return;

    const session = active;
    active = null;
    releaseCapture(session.pointerId);
    clearOverlay();

    // 펜/지우개는 이미 캔버스에 닿았으므로 남기고, 도형은 미리보기만 버린다.
    if (session.mode === "brush") onCommit?.();
  }

  function cancelActive() {
    if (!active) return;
    const session = active;
    active = null;
    releaseCapture(session.pointerId);
    clearOverlay();
    if (session.mode === "brush") onCommit?.();
  }

  function handlePointerLeave() {
    if (!active) onPointer?.(null);
  }

  function refreshPreview() {
    if (!active || active.mode === "brush") return;

    if (active.mode === "line") {
      clearOverlay();
      const end = constrainLine(active.start, active.current, active.shift);
      paintLine(octx, active.start, end, state.ink, state.size);
    } else {
      renderShapePreview(active);
    }
  }

  function handleKeyDown(event) {
    if (!active) return;

    if (event.key === "Escape") {
      if (active.mode === "brush") return;
      event.preventDefault();
      cancelActive();
      return;
    }

    if (event.key === "Shift") {
      active.shift = event.shiftKey;
      refreshPreview();
    }
  }

  function handleKeyUp(event) {
    if (!active || event.key !== "Shift") return;
    active.shift = event.shiftKey;
    refreshPreview();
  }

  function handleWindowBlur() {
    if (active && active.mode !== "brush") cancelActive();
  }

  function handleLostCapture() {
    if (!active) return;
    const session = active;
    active = null;
    clearOverlay();
    if (session.mode === "brush") onCommit?.();
  }

  function handleContextMenu(event) {
    event.preventDefault();
  }

  function handleDragStart(event) {
    event.preventDefault();
  }

  hitArea.addEventListener("pointerdown", handlePointerDown);
  hitArea.addEventListener("pointermove", handlePointerMove);
  hitArea.addEventListener("pointerup", handlePointerUp);
  hitArea.addEventListener("pointercancel", handlePointerCancel);
  hitArea.addEventListener("pointerleave", handlePointerLeave);
  hitArea.addEventListener("lostpointercapture", handleLostCapture);
  hitArea.addEventListener("contextmenu", handleContextMenu);
  hitArea.addEventListener("dragstart", handleDragStart);
  window.addEventListener("keydown", handleKeyDown);
  window.addEventListener("keyup", handleKeyUp);
  window.addEventListener("blur", handleWindowBlur);

  return {
    cancelActive,
    destroy() {
      hitArea.removeEventListener("pointerdown", handlePointerDown);
      hitArea.removeEventListener("pointermove", handlePointerMove);
      hitArea.removeEventListener("pointerup", handlePointerUp);
      hitArea.removeEventListener("pointercancel", handlePointerCancel);
      hitArea.removeEventListener("pointerleave", handlePointerLeave);
      hitArea.removeEventListener("lostpointercapture", handleLostCapture);
      hitArea.removeEventListener("contextmenu", handleContextMenu);
      hitArea.removeEventListener("dragstart", handleDragStart);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleWindowBlur);
    },
  };
}
