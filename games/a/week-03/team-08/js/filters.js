// PicoPaint — image filters.

import { W, H } from './state.js';

// Full-canvas 1-bit inversion. Black ↔ white.
export function invert(ctx) {
  const img = ctx.getImageData(0, 0, W, H);
  const data = img.data;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 255 - data[i];
    data[i + 1] = 255 - data[i + 1];
    data[i + 2] = 255 - data[i + 2];
  }
  ctx.putImageData(img, 0, 0);
}
