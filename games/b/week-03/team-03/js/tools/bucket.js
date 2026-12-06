import { DOC, markDirty } from "../state.js";
import { docCtx } from "../canvas.js";

function floodFill(startX, startY, erase) {
  const width = DOC.width;
  const height = DOC.height;
  const image = docCtx.getImageData(0, 0, width, height);
  const data = image.data;
  const startIndex = (startY * width + startX) * 4;

  const targetR = data[startIndex];
  const targetG = data[startIndex + 1];
  const targetB = data[startIndex + 2];
  const targetA = data[startIndex + 3];
  const fill = erase ? 255 : 0;

  if (
    targetR === fill &&
    targetG === fill &&
    targetB === fill &&
    targetA === 255
  ) {
    return false;
  }

  const matches = (index) =>
    data[index] === targetR &&
    data[index + 1] === targetG &&
    data[index + 2] === targetB &&
    data[index + 3] === targetA;

  const paint = (index) => {
    data[index] = fill;
    data[index + 1] = fill;
    data[index + 2] = fill;
    data[index + 3] = 255;
  };

  const stack = [[startX, startY]];

  while (stack.length) {
    const [seedX, seedY] = stack.pop();
    let x = seedX;
    const rowStart = seedY * width;

    if (!matches((rowStart + x) * 4)) continue;

    let left = x;
    while (left > 0 && matches((rowStart + left - 1) * 4)) {
      left -= 1;
    }

    let right = x;
    while (right < width - 1 && matches((rowStart + right + 1) * 4)) {
      right += 1;
    }

    for (x = left; x <= right; x += 1) {
      paint((rowStart + x) * 4);
    }

    for (const y of [seedY - 1, seedY + 1]) {
      if (y < 0 || y >= height) continue;

      const neighborRow = y * width;
      let inRun = false;

      for (x = left; x <= right; x += 1) {
        const filled = matches((neighborRow + x) * 4);

        if (filled && !inRun) {
          stack.push([x, y]);
          inRun = true;
        } else if (!filled) {
          inRun = false;
        }
      }
    }
  }

  docCtx.putImageData(image, 0, 0);
  return true;
}

export const bucket = {
  id: "bucket",

  onDown(p) {
    if (floodFill(p.x, p.y, p.alt)) {
      markDirty();
    }
  },

  onMove() {},
  onUp() {},
  onCancel() {},
};
