import { panBy } from "../canvas.js";

let lastPoint = null;

export const hand = {
  id: "hand",

  onDown(p) {
    lastPoint = { x: p.clientX, y: p.clientY };
  },

  onMove(p) {
    if (!lastPoint) return;

    const dx = p.clientX - lastPoint.x;
    const dy = p.clientY - lastPoint.y;

    panBy(dx, dy);
    lastPoint = { x: p.clientX, y: p.clientY };
  },

  onUp() {
    lastPoint = null;
  },

  onCancel() {
    lastPoint = null;
  },
};
