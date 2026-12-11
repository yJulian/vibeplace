// Static furniture and masonry as ray-traced primitives, grouped by bounding box

// Material ids, matching the M_* constants in shaders/render/scene.wgsl
const M = {
  stone: 6,
  oak: 7,
  iron: 8,
  coal: 10,
  wood: 11,
  brass: 12,
  wax: 13,
  book: 14,
  rug: 15,
  paint: 16,
  vase: 18,
  chair: 19,
  leaf: 20,
};
// Fixed seed, so the room looks the same on every visit
let seed = 20261;
export const seededRandom = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
export const prims = [];
export const groups = [];
function group(fn) {
  const s = prims.length;
  fn();
  const lo = [9, 9, 9],
    hi = [-9, -9, -9];
  for (const p of prims.slice(s))
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], p.lo[k] - 0.001);
      hi[k] = Math.max(hi[k], p.hi[k] + 0.001);
    }
  groups.push([...lo, s, ...hi, prims.length - s]);
}
const box = (m, c, h, r = 0.006, yaw = 0, sd = seededRandom()) => {
  const co = Math.cos(yaw),
    si = Math.sin(yaw),
    ex = Math.abs(co) * h[0] + Math.abs(si) * h[2],
    ez = Math.abs(si) * h[0] + Math.abs(co) * h[2];
  prims.push({
    d: [...c, m, ...h, 0, co, si, sd, Math.min(r, ...h.map((v) => v * 0.98))],
    lo: [c[0] - ex, c[1] - h[1], c[2] - ez],
    hi: [c[0] + ex, c[1] + h[1], c[2] + ez],
  });
};
const cyl = (m, a, b, r, sd = seededRandom()) =>
  prims.push({
    d: [...a, m, ...b, 1, r, 0, sd, 0],
    lo: a.map((v, i) => Math.min(v, b[i]) - r),
    hi: a.map((v, i) => Math.max(v, b[i]) + r),
  });
const ball = (m, c, r) =>
  prims.push({
    d: [...c, m, r, 0, 0, 2, 0, 0, seededRandom(), 0],
    lo: c.map((v) => v - r),
    hi: c.map((v) => v + r),
  });

group(() => {
  box(M.stone, [0, 0.09, 0.3], [1.32, 0.13, 0.3], 0.014);
});
group(() => {
  box(M.oak, [0, 1.3, 0.115], [1.2, 0.075, 0.125], 0.016);
  for (const s of [-1, 1]) {
    box(M.oak, [s * 0.96, 1.165, 0.07], [0.06, 0.06, 0.07], 0.012);
    box(M.oak, [s * 0.96, 1.06, 0.04], [0.05, 0.05, 0.04], 0.012);
  }
});
group(() => {
  // Mantel: books, candles, vase
  let x = -1.02;
  for (const [w, h] of [
    [0.022, 0.115],
    [0.016, 0.1],
    [0.027, 0.125],
    [0.019, 0.108],
    [0.023, 0.12],
  ]) {
    box(M.book, [x + w, 1.375 + h, 0.1], [w, h, 0.075], 0.004);
    x += 2 * w + 0.002;
  }
  box(M.book, [x + 0.1, 1.392, 0.11], [0.1, 0.016, 0.07], 0.004, 0.12);
  box(M.book, [x + 0.1, 1.42, 0.11], [0.085, 0.012, 0.062], 0.004, -0.1);
  for (const [cx, h] of [
    [0.52, 0.19],
    [0.63, 0.13],
  ]) {
    cyl(M.brass, [cx, 1.375, 0.12], [cx, 1.385, 0.12], 0.042);
    cyl(M.brass, [cx, 1.385, 0.12], [cx, 1.42, 0.12], 0.012);
    cyl(M.brass, [cx, 1.42, 0.12], [cx, 1.43, 0.12], 0.026);
    cyl(M.wax, [cx, 1.43, 0.12], [cx, 1.43 + h, 0.12], 0.014);
    cyl(M.iron, [cx, 1.43 + h, 0.12], [cx + 0.002, 1.445 + h, 0.12], 0.0015);
  }
  ball(M.vase, [0.96, 1.45, 0.12], 0.078);
  cyl(M.vase, [0.96, 1.5, 0.12], [0.96, 1.575, 0.12], 0.03);
  cyl(M.vase, [0.96, 1.57, 0.12], [0.96, 1.58, 0.12], 0.037);
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4,
      r = 0.05 + 0.06 * seededRandom(),
      y = 1.74 + 0.16 * seededRandom(),
      e = [0.96 + Math.cos(a) * r * 1.5, y, 0.12 + Math.sin(a) * r * 0.6];
    cyl(M.leaf, [0.96, 1.57, 0.12], e, 0.0022);
    ball(M.leaf, e, 0.013 + 0.008 * seededRandom());
    ball(M.leaf, [(0.96 + e[0]) / 2 + 0.01, y - 0.09, (0.12 + e[2]) / 2], 0.01);
  }
});
group(() => {
  const y = 1.86;
  box(M.paint, [0, y, 0.012], [0.4, 0.27, 0.01], 0.002);
  for (const s of [-1, 1]) {
    box(M.oak, [s * 0.425, y, 0.02], [0.028, 0.326, 0.02], 0.008);
    box(M.oak, [0, y + s * 0.298, 0.02], [0.41, 0.028, 0.02], 0.008);
  }
});
group(() => {
  // Andirons
  for (const s of [-1, 1]) {
    const x = s * 0.4;
    cyl(M.iron, [x, 0.22, -0.06], [x, 0.47, -0.06], 0.013);
    ball(M.brass, [x, 0.495, -0.06], 0.03);
    cyl(M.iron, [x - 0.07, 0.228, -0.03], [x, 0.27, -0.06], 0.01);
    cyl(M.iron, [x + 0.07, 0.228, -0.03], [x, 0.27, -0.06], 0.01);
    cyl(M.iron, [x, 0.29, -0.06], [x * 0.92, 0.29, -0.5], 0.011);
    cyl(M.iron, [x * 0.92, 0.22, -0.5], [x * 0.92, 0.3, -0.5], 0.011);
  }
});
group(() => {
  for (let i = 0; i < 46; i++) {
    const a = seededRandom() * 6.283,
      q = Math.sqrt(seededRandom()),
      r = 0.017 + 0.021 * seededRandom();
    ball(
      M.coal,
      [Math.cos(a) * q * 0.36, 0.222 + r * 0.55 + 0.035 * (1 - q), -0.3 + Math.sin(a) * q * 0.155],
      r,
    );
  }
});

// Wood stack on the left: real, burnable logs as [end 1, end 2, radius]
export const WOOD_STACK = [];
for (let row = 0; row < 7; row++)
  for (let i = 0; i < 10 - (row % 2); i++) {
    const q = 0.058 + 0.008 * seededRandom(),
      x = -2.8 + (i + 0.5 * (row % 2)) * 0.139,
      y = 0.067 + row * 0.112,
      z = -0.02 + 0.07 * seededRandom();
    WOOD_STACK.push([[x, y, -0.385], [x + 0.01 * (seededRandom() - 0.5), y, z - 0.04], q]);
  }
group(() => {
  for (const z of [-0.36, -0.06]) cyl(M.iron, [-1.42, 0, z], [-1.42, 0.98, z], 0.011);
  cyl(M.iron, [-1.42, 0.98, -0.36], [-1.42, 0.98, -0.06], 0.011);
});
group(() => {
  // Fireplace tools
  const x = 1.02,
    z = 0.27;
  cyl(M.iron, [x, 0.22, z], [x, 0.235, z], 0.085);
  cyl(M.iron, [x, 0.23, z], [x, 0.86, z], 0.009);
  ball(M.brass, [x, 0.885, z], 0.026);
  cyl(M.iron, [x - 0.09, 0.77, z], [x + 0.09, 0.77, z], 0.006);
  for (const s of [-1, 1]) {
    cyl(M.iron, [x + s * 0.085, 0.31, z + 0.012], [x + s * 0.085, 0.8, z + 0.012], 0.0055);
    cyl(M.brass, [x + s * 0.085, 0.8, z + 0.012], [x + s * 0.085, 0.89, z + 0.012], 0.011);
  }
  box(M.iron, [x - 0.085, 0.295, z + 0.012], [0.042, 0.055, 0.006], 0.005);
  cyl(M.iron, [x + 0.085, 0.31, z + 0.012], [x + 0.12, 0.335, z + 0.012], 0.0055);
});
group(() => {
  // Window frame
  const x = 2.02,
    y = 1.55,
    z = -0.43;
  for (const s of [-1, 1]) {
    box(M.oak, [x + s * 0.445, y, z], [0.035, 0.66, 0.035], 0.006);
    box(M.oak, [x, y + s * 0.625, z], [0.42, 0.035, 0.035], 0.006);
  }
  box(M.oak, [x, y, z], [0.016, 0.6, 0.016], 0.004);
  for (const s of [-0.2, 0.2]) box(M.oak, [x, y + s, z], [0.42, 0.012, 0.014], 0.004);
  box(M.oak, [x, 0.895, -0.4], [0.53, 0.022, 0.085], 0.008);
});
group(() => {
  box(M.rug, [-0.1, 0.007, 1.5], [1.2, 0.007, 0.72], 0.005);
});
group(() => {
  // Armchair
  const o = [2.02, 1.42],
    a = 0.78,
    c = Math.cos(a),
    s = Math.sin(a),
    P = (x, y, z) => [o[0] + c * x + s * z, y, o[1] - s * x + c * z];
  box(M.chair, P(0, 0.24, 0), [0.36, 0.12, 0.36], 0.05, a);
  box(M.chair, P(0, 0.41, -0.04), [0.275, 0.075, 0.34], 0.06, a);
  box(M.chair, P(0, 0.66, 0.33), [0.35, 0.42, 0.1], 0.09, a);
  box(M.chair, P(0, 0.72, 0.22), [0.26, 0.27, 0.07], 0.065, a);
  for (const q of [-1, 1]) {
    box(M.chair, P(q * 0.36, 0.37, -0.02), [0.085, 0.25, 0.385], 0.075, a);
    for (const r of [-1, 1]) cyl(M.oak, P(q * 0.31, 0, r * 0.3), P(q * 0.3, 0.14, r * 0.29), 0.02);
  }
});
