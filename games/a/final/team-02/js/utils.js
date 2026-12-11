export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (cur, target, dt, tau) =>
  cur + (target - cur) * (1 - Math.exp(-dt / Math.max(1e-4, tau)));
export const rnd = (a = 0, b = 1) => a + Math.random() * (b - a);
export const mix = (a, b, t) =>
  a.map((v, i) => Math.round(v + (b[i] - v) * clamp(t, 0, 1)));
export const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
export const easeOut = (t) => 1 - Math.pow(1 - t, 3);
