import './style.css';
import { common, renderShaders, simShaders } from './shaders/index.js';

/* ───────────────────────── Build the scene ───────────────────────── */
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
let seed = 20261;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const prims = [],
  groups = [];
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
const box = (m, c, h, r = 0.006, yaw = 0, sd = rand()) => {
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
const cyl = (m, a, b, r, sd = rand()) =>
  prims.push({
    d: [...a, m, ...b, 1, r, 0, sd, 0],
    lo: a.map((v, i) => Math.min(v, b[i]) - r),
    hi: a.map((v, i) => Math.max(v, b[i]) + r),
  });
const ball = (m, c, r) =>
  prims.push({ d: [...c, m, r, 0, 0, 2, 0, 0, rand(), 0], lo: c.map((v) => v - r), hi: c.map((v) => v + r) });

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
      r = 0.05 + 0.06 * rand(),
      y = 1.74 + 0.16 * rand(),
      e = [0.96 + Math.cos(a) * r * 1.5, y, 0.12 + Math.sin(a) * r * 0.6];
    cyl(M.leaf, [0.96, 1.57, 0.12], e, 0.0022);
    ball(M.leaf, e, 0.013 + 0.008 * rand());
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
    const a = rand() * 6.283,
      q = Math.sqrt(rand()),
      r = 0.017 + 0.021 * rand();
    ball(
      M.coal,
      [Math.cos(a) * q * 0.36, 0.222 + r * 0.55 + 0.035 * (1 - q), -0.3 + Math.sin(a) * q * 0.155],
      r,
    );
  }
});
const STACK = []; // Wood stack on the left: real, burnable logs
for (let row = 0; row < 7; row++)
  for (let i = 0; i < 10 - (row % 2); i++) {
    const q = 0.058 + 0.008 * rand(),
      x = -2.8 + (i + 0.5 * (row % 2)) * 0.139,
      y = 0.067 + row * 0.112,
      z = -0.02 + 0.07 * rand();
    STACK.push([[x, y, -0.385], [x + 0.01 * (rand() - 0.5), y, z - 0.04], q]);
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

/* ───────────────────────── Wood physics ─────────────────────────
   Each log is a rod of two point masses (position-based dynamics) with capsule collision, friction and a sleep state. */
const Wood = (() => {
  const HW = 0.62,
    FY = 0.22,
    AYC = -0.261,
    AR = 1.281,
    ZP = -0.12,
    ZB = -0.62,
    H = 1 / 150;
  const list = [],
    fixed = [],
    BASE = [];
  let acc = 0,
    sd = 0;
  const mk = (a, b, r, o = {}) => ({
    a,
    b,
    pa: [...a],
    pb: [...b],
    r,
    r0: r,
    rw: r,
    L: Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
    seed: (sd += 5.7) % 180,
    age: 0,
    fuel: 1,
    slot: -1,
    ref: null,
    awake: true,
    still: 0,
    up: 0,
    fix: false,
    hit: 0,
    ...o,
  });
  // Base logs, andirons, fireplace tools
  for (const [a, b, r] of [
    [[-0.43, 0.378, -0.41], [0.41, 0.368, -0.42], 0.072],
    [[-0.39, 0.36, -0.19], [0.43, 0.362, -0.17], 0.06],
    [[-0.3, 0.465, -0.35], [0.31, 0.478, -0.23], 0.052],
  ])
    BASE.push([a, b, r]);
  for (const s of [-1, 1]) {
    fixed.push(
      mk([s * 0.4, 0.22, -0.06], [s * 0.4, 0.48, -0.06], 0.022, { fix: true, awake: false }),
      mk([s * 0.4, 0.29, -0.06], [s * 0.368, 0.29, -0.5], 0.012, { fix: true, awake: false }),
    );
  }
  fixed.push(mk([1.02, 0.22, 0.27], [1.02, 0.87, 0.27], 0.05, { fix: true, awake: false }));
  for (const z of [-0.36, -0.06])
    fixed.push(mk([-1.42, 0, z], [-1.42, 0.98, z], 0.018, { fix: true, awake: false }));
  // Rotated boxes: center, half extents, cos, sin
  const ca = Math.cos(0.78),
    sa = Math.sin(0.78);
  const boxes = [
    [0, -0.39, -0.05, 1.32, 0.61, 0.65, 1, 0],
    [0, 1.3, 0.115, 1.2, 0.075, 0.125, 1, 0],
    [2.02, 0.25, 1.42, 0.43, 0.38, 0.4, ca, sa],
    [2.02 + 0.33 * sa, 0.6, 1.42 + 0.33 * ca, 0.35, 0.48, 0.1, ca, sa],
    [-0.1, -0.49, 1.5, 1.2, 0.504, 0.72, 1, 0],
  ];
  // Moves point s (0..1) of the rod by depth d along n and applies tangential friction
  function push(l, s, nx, ny, nz, d, mu) {
    const u = 1 - s,
      k = d / (u * u + s * s);
    l.a[0] += nx * k * u;
    l.a[1] += ny * k * u;
    l.a[2] += nz * k * u;
    l.b[0] += nx * k * s;
    l.b[1] += ny * k * s;
    l.b[2] += nz * k * s;
    let tx = (l.a[0] - l.pa[0]) * u + (l.b[0] - l.pb[0]) * s,
      ty = (l.a[1] - l.pa[1]) * u + (l.b[1] - l.pb[1]) * s,
      tz = (l.a[2] - l.pa[2]) * u + (l.b[2] - l.pb[2]) * s;
    const n = tx * nx + ty * ny + tz * nz;
    tx -= n * nx;
    ty -= n * ny;
    tz -= n * nz;
    const L = Math.hypot(tx, ty, tz);
    if (L > 1e-7) {
      const f = Math.min(1, (mu * d) / L) / (u * u + s * s);
      l.a[0] -= tx * f * u;
      l.a[1] -= ty * f * u;
      l.a[2] -= tz * f * u;
      l.b[0] -= tx * f * s;
      l.b[1] -= ty * f * s;
      l.b[2] -= tz * f * s;
    }
  }
  function world(l) {
    const r = l.r,
      M = 0.6;
    for (let i = 0; i < 7; i++) {
      const s = i / 6;
      let x, y, z;
      const P = () => {
        x = l.a[0] + (l.b[0] - l.a[0]) * s;
        y = l.a[1] + (l.b[1] - l.a[1]) * s;
        z = l.a[2] + (l.b[2] - l.a[2]) * s;
      };
      P();
      if (y < r) {
        push(l, s, 0, 1, 0, r - y, M);
        P();
      }
      if (y > 2.7 - r) {
        push(l, s, 0, -1, 0, y - 2.7 + r, M);
        P();
      }
      if (Math.abs(x) > 2.9 - r) {
        push(l, s, -Math.sign(x), 0, 0, Math.abs(x) - 2.9 + r, M);
        P();
      }
      if (z > 4.6 - r) {
        push(l, s, 0, 0, -1, z - 4.6 + r, M);
        P();
      }
      for (const b of boxes) {
        const dx = x - b[0],
          dy = y - b[1],
          dz = z - b[2],
          lx = b[6] * dx - b[7] * dz,
          lz = b[7] * dx + b[6] * dz,
          qx = Math.abs(lx) - b[3],
          qy = Math.abs(dy) - b[4],
          qz = Math.abs(lz) - b[5];
        if (qx > r || qy > r || qz > r) continue;
        let nx = 0,
          ny = 0,
          nz = 0,
          d;
        const mx = Math.max(qx, 0),
          my = Math.max(qy, 0),
          mz = Math.max(qz, 0),
          o = Math.hypot(mx, my, mz);
        if (o > 1e-6) {
          if (o >= r) continue;
          nx = (mx / o) * Math.sign(lx);
          ny = (my / o) * Math.sign(dy);
          nz = (mz / o) * Math.sign(lz);
          d = r - o;
        } else {
          const m = Math.max(qx, qy, qz);
          d = r - m;
          if (m === qy) ny = Math.sign(dy);
          else if (m === qx) nx = Math.sign(lx);
          else nz = Math.sign(lz);
        }
        push(l, s, b[6] * nx + b[7] * nz, ny, -b[7] * nx + b[6] * nz, d, M);
        P();
      }
      if (z < r) {
        const ax = Math.abs(x);
        if (ax < 1.25 + r) {
          const R = Math.hypot(x, y - AYC),
            ex = ax - (HW - r),
            ey = R - (AR - r); // overlap beyond the arch opening
          if (z > ZP - r) {
            if (ex > 0 || ey > 0) {
              const dz = r - z,
                dp = Math.max(ex, ey);
              if (z < ZP && ex <= 0 && z + r - ZP < ey) push(l, s, 0, 0, -1, z + r - ZP, M);
              else if (dz < dp) push(l, s, 0, 0, 1, dz, M);
              else {
                if (ex > 0) {
                  push(l, s, -Math.sign(x), 0, 0, Math.min(ex, 0.05), M);
                }
                if (ey > 0) push(l, s, -x / R, -(y - AYC) / R, 0, Math.min(ey, 0.05), M);
              }
              P();
            }
          }
          const w = HW + 0.36 * (z - ZP) - r;
          if (z < ZP && Math.abs(x) > w) {
            push(l, s, -Math.sign(x), 0, 0, Math.min(0.05, Math.abs(x) - w), M);
            P();
          }
          if (z < ZB + r) push(l, s, 0, 0, 1, ZB + r - z, M);
        } else if (z < -0.45 + r) push(l, s, 0, 0, 1, -0.45 + r - z, M);
      }
    }
  }
  const cl = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  function pair(p, q, first) {
    // closest points of two segments
    const ux = p.b[0] - p.a[0],
      uy = p.b[1] - p.a[1],
      uz = p.b[2] - p.a[2],
      vx = q.b[0] - q.a[0],
      vy = q.b[1] - q.a[1],
      vz = q.b[2] - q.a[2],
      wx = p.a[0] - q.a[0],
      wy = p.a[1] - q.a[1],
      wz = p.a[2] - q.a[2];
    const A = ux * ux + uy * uy + uz * uz,
      E = vx * vx + vy * vy + vz * vz,
      F = vx * wx + vy * wy + vz * wz,
      C = ux * wx + uy * wy + uz * wz,
      B = ux * vx + uy * vy + uz * vz,
      D = A * E - B * B;
    let s = D > 1e-6 * A * E ? cl((B * F - C * E) / D) : 0.5,
      t = (B * s + F) / E;
    if (t < 0) {
      t = 0;
      s = cl(-C / A);
    } else if (t > 1) {
      t = 1;
      s = cl((B - C) / A);
    }
    let nx = wx + ux * s - vx * t,
      ny = wy + uy * s - vy * t,
      nz = wz + uz * s - vz * t,
      d = Math.hypot(nx, ny, nz);
    const R = p.r + q.r;
    if (d >= R) return;
    if (d < 1e-5) {
      nx = 0;
      ny = 1;
      nz = 0;
      d = 1;
    }
    nx /= d;
    ny /= d;
    nz /= d;
    const pen = Math.min(R - d, 0.03);
    if (first && !q.awake && !q.fix && p.sp > 0.35) {
      q.awake = true;
      q.still = 0;
      q.up = 0;
    }
    if (first && !p.awake && !p.fix && q.sp > 0.35) {
      p.awake = true;
      p.still = 0;
      p.up = 0;
    }
    const wp = p.awake ? 1 : 0,
      wq = q.awake ? 1 : 0,
      W = wp + wq;
    if (!W) return;
    if (wp) push(p, s, nx, ny, nz, (pen * wp) / W, 0.38);
    if (wq) push(q, t, -nx, -ny, -nz, (pen * wq) / W, 0.38);
  }
  function step() {
    const act = list.filter((l) => l.awake);
    if (!act.length) return 0;
    let knock = 0;
    for (const l of act) {
      let sp = 0;
      for (const [x, p] of [
        [l.a, l.pa],
        [l.b, l.pb],
      ]) {
        let vx = (x[0] - p[0]) * 0.996,
          vy = (x[1] - p[1]) * 0.996,
          vz = (x[2] - p[2]) * 0.996;
        const v = Math.hypot(vx, vy, vz),
          m = 4.5 * H;
        if (v > m) {
          vx *= m / v;
          vy *= m / v;
          vz *= m / v;
        }
        sp = Math.max(sp, Math.min(v, m) / H);
        p[0] = x[0];
        p[1] = x[1];
        p[2] = x[2];
        x[0] += vx;
        x[1] += vy - 9.81 * H * H;
        x[2] += vz;
      }
      if (l.sp - sp > 0.9) knock = Math.max(knock, l.sp - sp);
      l.sp = sp;
    }
    const all = list.filter((l) => !l.fly).concat(fixed),
      P = [];
    for (const p of act)
      for (const q of all) {
        if (q === p || (q.awake && q.seed < p.seed)) continue;
        const R = (p.L + q.L) * 0.5 + p.r + q.r + 0.03,
          dx = p.a[0] + p.b[0] - q.a[0] - q.b[0],
          dy = p.a[1] + p.b[1] - q.a[1] - q.b[1],
          dz = p.a[2] + p.b[2] - q.a[2] - q.b[2];
        if (dx * dx + dy * dy + dz * dz < 4 * R * R) P.push(p, q);
      }
    for (let it = 0; it < 5; it++) {
      for (let i = 0; i < P.length; i += 2) pair(P[i], P[i + 1], !it);
      for (const l of act) {
        world(l);
        const x = l.b[0] - l.a[0],
          y = l.b[1] - l.a[1],
          z = l.b[2] - l.a[2],
          d = Math.hypot(x, y, z) || 1,
          k = (0.5 * (d - l.L)) / d;
        l.a[0] += x * k;
        l.a[1] += y * k;
        l.a[2] += z * k;
        l.b[0] -= x * k;
        l.b[1] -= y * k;
        l.b[2] -= z * k;
      }
    }
    for (const l of act) {
      l.up += H;
      const m =
        Math.max(
          Math.hypot(l.a[0] - l.pa[0], l.a[1] - l.pa[1], l.a[2] - l.pa[2]),
          Math.hypot(l.b[0] - l.pb[0], l.b[1] - l.pb[1], l.b[2] - l.pb[2]),
        ) / H;
      l.still = m < 0.09 || (l.up > 5 && m < 0.3) ? l.still + 1 : 0;
      if (l.still > 30) {
        l.awake = false;
        l.sp = 0;
        l.pa = [...l.a];
        l.pb = [...l.b];
      }
    }
    return knock;
  }
  function fly(l, dt) {
    const f = l.fly;
    f.t += dt / (f.fa ? 1.1 : 0.5);
    if (f.fa && f.t < 1) {
      const t = f.t * f.t * (3 - 2 * f.t),
        u = 1 - t;
      for (const [p, s, q] of [
        [l.a, f.fa, f.a],
        [l.b, f.fb, f.b],
      ])
        for (let i = 0; i < 3; i++)
          p[i] =
            u * u * s[i] +
            2 * u * t * (i === 0 ? q[0] : i === 1 ? 0.82 : 0.5 + (q[2] - f.a[2])) +
            t * t * q[i];
      return;
    }
    const k = Math.max(0, 1 - f.t),
      z = 1.05 * k,
      y = 0.3 * k + 0.22 * Math.sin(Math.PI * k) * k; // arc through the opening
    const top = Math.min(f.a[1] + y, f.a[2] + z > -0.2 && f.a[2] + z < 0.3 ? 0.9 : 9);
    for (const [p, q, o] of [
      [l.a, f.a, 1],
      [l.b, f.b, -1],
    ]) {
      p[0] = q[0] * (1 - 0.4 * k);
      p[1] = top + o * 0.05 * k;
      p[2] = q[2] + z;
    }
    if (f.t >= 1) {
      l.a = [...f.a];
      l.b = [...f.b];
      l.L = Math.hypot(...l.a.map((v, i) => v - l.b[i]));
      l.pa = [...l.a];
      l.pb = [...l.b];
      l.pa[1] += 1.2 * H;
      l.pb[1] += 1.2 * H;
      l.fly = null;
      l.awake = true;
    }
  }
  const inside = (l) => !l.fly && l.a[2] + l.b[2] < -0.06 && Math.abs(l.a[0] + l.b[0]) < 1.3;
  const wakeNear = (l) => {
    for (const q of list)
      if (
        !q.fix &&
        !q.fly &&
        Math.hypot(
          q.a[0] + q.b[0] - l.a[0] - l.b[0],
          q.a[1] + q.b[1] - l.a[1] - l.b[1],
          q.a[2] + q.b[2] - l.a[2] - l.b[2],
        ) < 1.1
      ) {
        q.awake = true;
        q.still = 0;
        q.up = 0;
      }
  };
  // Height at which a log would come to rest at this spot
  function rest(a, b, r, y) {
    for (const l of list) {
      const p = l.fly ? l.fly.a : l.a,
        q = l.fly ? l.fly.b : l.b,
        ux = q[0] - p[0],
        uz = q[2] - p[2],
        uu = ux * ux + uz * uz + 1e-6,
        R = r + l.r + 0.004;
      for (let i = 0; i < 7; i++) {
        const x = a[0] + ((b[0] - a[0]) * i) / 6,
          z = a[2] + ((b[2] - a[2]) * i) / 6,
          s = Math.max(0, Math.min(1, ((x - p[0]) * ux + (z - p[2]) * uz) / uu)),
          d2 = (x - p[0] - ux * s) ** 2 + (z - p[2] - uz * s) ** 2;
        if (d2 < R * R) y = Math.max(y, p[1] + (q[1] - p[1]) * s + Math.sqrt(R * R - d2));
      }
    }
    return y;
  }
  // While the firebox has room the log flies in; after that it drops onto the heap in front and rolls into the room
  const at = (x, z, w, y0, r, L) => {
    const cx = (Math.cos(w) * L) / 2,
      cz = (Math.sin(w) * L) / 2,
      a = [x - cx, 0, z - cz],
      b = [x + cx, 0, z + cz];
    a[1] = b[1] = rest(a, b, r, y0);
    return { a, b, y: a[1] };
  };
  function place(r, L) {
    // lowest free spot in the firebox
    let best = null;
    for (let i = 0; i < 14; i++) {
      const z = -0.48 + 0.34 * Math.random(),
        m = 0.6 + 0.36 * Math.min(0, z + 0.12) - L / 2 - r - 0.02,
        s = at((Math.random() * 2 - 1) * Math.max(0, m), z, (Math.random() - 0.5) * 0.36, FY + r, r, L);
      if (!best || s.y < best.y) best = s;
    }
    return best;
  }
  // Wood from the room moves up as soon as the firebox has space: topmost log of the heap first
  function refill() {
    let l = null;
    for (const q of list)
      if (
        !q.awake &&
        !q.fly &&
        !q.pile &&
        !(q.warm > 0.2) &&
        !inside(q) &&
        (!l || q.a[1] + q.b[1] > l.a[1] + l.b[1])
      )
        l = q;
    if (!l) return;
    const s = place(l.r, l.L);
    if (s.y + l.r > 0.93) return;
    if (l.a[0] > l.b[0]) [s.a, s.b] = [s.b, s.a];
    l.fly = { a: s.a, b: s.b, t: 0, fa: [...l.a], fb: [...l.b] };
    l.hit = 0;
    l.age = 0;
    wakeNear(l);
  }
  function add() {
    const r = 0.04 + 0.016 * Math.random(),
      L = 0.38 + 0.13 * Math.random(),
      spot = (x, z, w, y0) => at(x, z, w, y0, r, L),
      best = place(r, L);
    let l;
    if (best.y + r < 0.93) {
      l = mk([...best.a], [...best.b], r, { awake: false, sp: 0, fly: { a: best.a, b: best.b, t: 0 } });
      fly(l, 0);
    } else {
      const s = spot(
        (Math.random() - 0.5) * 0.9,
        0.4 + 0.22 * Math.random(),
        (Math.random() - 0.5) * 1.1,
        0.45,
      );
      s.a[1] = s.b[1] = Math.min(2.6, s.y + 0.16);
      s.a[1] += 0.05 * (Math.random() - 0.5);
      l = mk(s.a, s.b, r, { sp: 1 });
      const vx = (Math.random() - 0.5) * 0.6 * H,
        vz = (Math.random() * 0.9 - 0.25) * H;
      for (const p of [l.pa, l.pb]) {
        p[0] -= vx;
        p[2] -= vz;
      }
    }
    if (list.filter((q) => !q.pile).length >= 300) {
      const o = list.find((q) => !q.base && !q.pile) || list[0];
      list.splice(list.indexOf(o), 1);
      wakeNear(o);
    } // the oldest logs crumble to ash
    list.push(l);
  }
  function stack() {
    for (const [a, b, r] of BASE) {
      const k = (0.75 * r) / Math.hypot(...a.map((v, i) => v - b[i])),
        m = (p, q) => p.map((v, i) => v + (q[i] - v) * k);
      list.push(mk(m(a, b), m(b, a), r, { age: 1, hit: 1, sp: 0, base: true }));
    }
    list.push(mk([-0.29, 0.6, -0.22], [0.18, 0.6, -0.36], 0.046, { age: 1, hit: 1, sp: 0, base: true }));
  }
  const pile = () => {
    for (const [a, b, q] of STACK)
      list.push(mk([...a], [...b], q, { awake: false, age: 1, hit: 1, sp: 0, pile: true }));
  };
  stack();
  pile();
  return {
    list,
    add,
    refill,
    inside,
    stack,
    clear() {
      for (let i = list.length - 1; i >= 0; i--) if (!list[i].base) list.splice(i, 1);
      pile();
    },
    update(dt) {
      const e = { moving: false, knock: 0, landed: null, gone: 0 };
      acc = Math.min(acc + dt, H * 5);
      while (acc >= H) {
        acc -= H;
        e.knock = Math.max(e.knock, step());
      }
      for (let i = list.length - 1; i >= 0; i--) {
        const l = list[i];
        if (l.fly) {
          fly(l, dt);
          e.moving = true;
          continue;
        }
        if (l.awake) e.moving = true;
        if (l.fix) continue;
        if (inside(l)) {
          if (!l.hit && l.sp < 1.2) {
            l.hit = 1;
            if (!l.age) e.landed = l;
          }
          l.age += dt;
        }
        l.r = l.r0 * (1 - 0.42 * (1 - l.fuel) ** 1.5) * Math.min(1, 0.25 + (0.75 * (l.fuel - 0.05)) / 0.2);
        if (l.rw - l.r > 0.0025) {
          l.rw = l.r;
          wakeNear(l);
        }
        if (l.fuel < 0.06) {
          list.splice(i, 1);
          wakeNear(l);
          e.gone++;
        }
      }
      return e;
    },
  };
})();

/* ───────────────────────── Start ───────────────────────── */
const $ = (id) => document.getElementById(id);
const cv = $('c'),
  msg = $('msg');
function fail(h, p) {
  msg.hidden = false;
  msg.firstElementChild.textContent = h;
  msg.lastElementChild.textContent = p;
  document.body.classList.remove('idle');
}

async function start() {
  if (!navigator.gpu)
    return fail(
      'This browser does not support WebGPU',
      'Open this page in a current version of Chrome, Edge or Safari (26 or later). On Linux, WebGPU may need to be enabled first.',
    );
  const ad = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!ad)
    return fail(
      'No suitable graphics card found',
      'WebGPU is available but cannot access the GPU. Check that hardware acceleration is enabled in your browser.',
    );
  const dev = await ad.requestDevice();
  let dead = false;
  dev.lost.then((i) => {
    dead = true;
    if (i.reason !== 'destroyed')
      fail('Lost connection to the graphics card', 'Reload the page to light the fire again.');
  });
  dev.onuncapturederror = (e) => console.error(e.error.message);
  const ctx = cv.getContext('webgpu'),
    fmt = navigator.gpu.getPreferredCanvasFormat();
  ctx.configure({ device: dev, format: fmt, alphaMode: 'opaque' });

  const BU = GPUBufferUsage,
    TU = GPUTextureUsage,
    ALL = GPUShaderStage.COMPUTE | GPUShaderStage.FRAGMENT | GPUShaderStage.VERTEX,
    CF = GPUShaderStage.COMPUTE | GPUShaderStage.FRAGMENT;
  const buf = (data, usage) => {
    const b = dev.createBuffer({ size: data.byteLength, usage: usage | BU.COPY_DST });
    dev.queue.writeBuffer(b, 0, data);
    return b;
  };
  const ub = buf(new Float32Array(80), BU.UNIFORM);
  const pb = buf(new Float32Array(prims.flatMap((p) => p.d)), BU.STORAGE),
    gbf = buf(new Float32Array(groups.flat()), BU.STORAGE);
  const lightB = buf(
      new Float32Array([
        0,
        0,
        0,
        0,
        -0.2,
        0.5,
        -0.2,
        0,
        0.2,
        0.5,
        -0.2,
        0,
        0,
        0.5,
        -0.3,
        0,
        0,
        0.75,
        -0.3,
        0,
        ...new Array(16 + 128).fill(0),
      ]),
      BU.STORAGE,
    ),
    NPART = 640,
    partB = buf(new Float32Array(NPART * 8), BU.STORAGE);
  const G = [144, 96, 104];
  const tex3 = (format) =>
    dev
      .createTexture({ size: G, dimension: '3d', format, usage: TU.TEXTURE_BINDING | TU.STORAGE_BINDING })
      .createView();
  const nt = dev.createTexture({
    size: [32, 32, 32],
    dimension: '3d',
    format: 'rgba8unorm',
    usage: TU.TEXTURE_BINDING | TU.COPY_DST,
  });
  dev.queue.writeTexture(
    { texture: nt },
    new Uint8Array(32 * 32 * 32 * 4).map(() => rand() * 256),
    { bytesPerRow: 128, rowsPerImage: 32 },
    [32, 32, 32],
  );
  const samp = (m) =>
    dev.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      addressModeU: m,
      addressModeV: m,
      addressModeW: m,
    });

  const MAXL = 384,
    logArr = new Float32Array(MAXL * 16),
    nodeArr = new Float32Array(MAXL * 16),
    logB = buf(logArr, BU.STORAGE),
    nodeB = buf(nodeArr, BU.STORAGE);
  const CELLS = 128,
    st0 = new Float32Array((MAXL + 1) * CELLS * 4),
    stB = buf(st0, BU.STORAGE | BU.COPY_SRC),
    oldB = buf(st0, BU.STORAGE),
    statB = buf(new Float32Array((MAXL + 1) * 4), BU.STORAGE | BU.COPY_SRC),
    readB = dev.createBuffer({ size: (MAXL + 1) * 16, usage: BU.MAP_READ | BU.COPY_DST });
  const L0 = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: ALL, buffer: { type: 'uniform' } },
      { binding: 1, visibility: CF, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: CF, buffer: { type: 'read-only-storage' } },
      { binding: 3, visibility: CF, texture: { viewDimension: '3d' } },
      { binding: 4, visibility: CF, sampler: {} },
      { binding: 5, visibility: CF, sampler: {} },
      { binding: 6, visibility: CF, buffer: { type: 'read-only-storage' } },
      { binding: 7, visibility: CF, buffer: { type: 'read-only-storage' } },
    ],
  });
  const B0 = dev.createBindGroup({
    layout: L0,
    entries: [ub, pb, gbf]
      .map((buffer, binding) => ({ binding, resource: { buffer } }))
      .concat([
        { binding: 3, resource: nt.createView() },
        { binding: 4, resource: samp('repeat') },
        { binding: 5, resource: samp('clamp-to-edge') },
        { binding: 6, resource: { buffer: logB } },
        { binding: 7, resource: { buffer: nodeB } },
      ]),
  });

  // Compact binding description: "name:type" yields both the layout and the WGSL declaration
  const LS = 'struct Lights{I:vec4f,P:array<vec4f,4>,acc:array<atomic<u32>,16>,smp:array<atomic<u32>,128>}\n',
    LR = 'struct Lights{I:vec4f,P:array<vec4f,4>,acc:array<u32,16>,smp:array<u32,128>}\n',
    PS = 'struct Part{p:vec4f,v:vec4f}\n';
  const T = {
    tf: ['var $:texture_2d<f32>;', { texture: {} }],
    tu: ['var $:texture_2d<u32>;', { texture: { sampleType: 'uint' } }],
    t3: ['var $:texture_3d<f32>;', { texture: { viewDimension: '3d' } }],
    t3r: ['var $:texture_3d<f32>;', { texture: { viewDimension: '3d', sampleType: 'unfilterable-float' } }],
    w2: ['var $:texture_storage_2d<rgba16float,write>;', { storageTexture: { format: 'rgba16float' } }],
    wu: ['var $:texture_storage_2d<rgba32uint,write>;', { storageTexture: { format: 'rgba32uint' } }],
    w3: [
      'var $:texture_storage_3d<rgba16float,write>;',
      { storageTexture: { format: 'rgba16float', viewDimension: '3d' } },
    ],
    w3r: [
      'var $:texture_storage_3d<r32float,write>;',
      { storageTexture: { format: 'r32float', viewDimension: '3d' } },
    ],
    lw: ['var<storage,read_write> $:Lights;', { buffer: { type: 'storage' } }, LS],
    lr: ['var<storage,read> $:Lights;', { buffer: { type: 'read-only-storage' } }, LR],
    sr: ['var<storage,read> $:array<vec4f>;', { buffer: { type: 'read-only-storage' } }],
    sw: ['var<storage,read_write> $:array<vec4f>;', { buffer: { type: 'storage' } }],
    pw: ['var<storage,read_write> $:array<Part>;', { buffer: { type: 'storage' } }, PS],
    pr: ['var<storage,read> $:array<Part>;', { buffer: { type: 'read-only-storage' } }, PS],
  };
  const jobs = [];
  function pass(name, spec, code, render) {
    const vis = render
        ? render.vs
          ? GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT
          : GPUShaderStage.FRAGMENT
        : GPUShaderStage.COMPUTE,
      b = spec.split(' ').map((s) => s.split(':'));
    const layout = dev.createBindGroupLayout({
      label: name,
      entries: b.map(([, t], binding) => ({
        binding,
        visibility: t === 'tu' && render ? GPUShaderStage.FRAGMENT : vis,
        ...T[t][1],
      })),
    });
    const decl =
      [...new Set(b.map(([, t]) => T[t][2] || ''))].join('') +
      b.map(([n, t], i) => `@group(1) @binding(${i}) ` + T[t][0].replace('$', n)).join('\n') +
      '\n';
    const module = dev.createShaderModule({ label: name, code: common + decl + code }),
      pl = dev.createPipelineLayout({ bindGroupLayouts: [L0, layout] }),
      o = { layout, name };
    module
      .getCompilationInfo()
      .then((i) =>
        i.messages.forEach((m) => m.type === 'error' && console.error(name, m.lineNum, m.message)),
      );
    jobs.push(
      (render
        ? dev.createRenderPipelineAsync({
            label: name,
            layout: pl,
            vertex: { module, entryPoint: 'vs' },
            fragment: {
              module,
              entryPoint: 'fs',
              targets: [{ format: render.fmt || 'rgba16float', blend: render.blend }],
            },
            primitive: { topology: render.top || 'triangle-list' },
          })
        : dev.createComputePipelineAsync({ label: name, layout: pl, compute: { module, entryPoint: 'main' } })
      ).then((p) => (o.p = p)),
    );
    return o;
  }
  const bind = (o, ...r) =>
    dev.createBindGroup({
      label: o.name,
      layout: o.layout,
      entries: r.map((x, binding) => ({ binding, resource: x instanceof GPUBuffer ? { buffer: x } : x })),
    });
  const add = {
      color: { srcFactor: 'one', dstFactor: 'one' },
      alpha: { srcFactor: 'zero', dstFactor: 'one' },
    },
    mixA = {
      color: { srcFactor: 'src-alpha', dstFactor: 'one' },
      alpha: { srcFactor: 'zero', dstFactor: 'one' },
    };
  const gbufP = pass('gbuffer', 'outG:wu st:sr', renderShaders.gbuffer),
    lightP = pass(
      'light',
      'gb0:tu gb1:tu hA:tf hB:tf hC:tf oA:w2 oB:w2 oC:w2 lights:lr',
      renderShaders.lighting,
    ),
    denP = pass('denoise', 'gb0:tu hA:tf hB:tf hC:tf oA:w2 oB:w2 oC:w2', renderShaders.denoise);
  const shadeP = pass('shading', 'gb0:tu fA:tf fB:tf fC:tf sca:t3 lights:lr st:sr', renderShaders.shade, {}),
    taaP = pass('taa', 'gb0:tu litT:tf hist:tf', renderShaders.taa, {}),
    fireP = pass('flames', 'gb0:tu sca:t3', renderShaders.flames, {});
  const sparkP = pass('sparks', 'gb0:tu parts:pr', renderShaders.sparks, {
      vs: 1,
      blend: add,
      top: 'triangle-strip',
    }),
    combP = pass('composite', 'surfT:tf fireT:tf sca:t3', renderShaders.composite, {});
  const downP = pass('bloom-down', 'src:tf', renderShaders.bloomDown, {}),
    upP = pass('bloom-up', 'src:tf', renderShaders.bloomUp, { blend: mixA }),
    finP = pass('output', 'hdrT:tf bloomT:tf', renderShaders.output, { fmt });
  const advS = pass('advect', 'vel:t3 sca:t3 curl:t3 sol:t3 oV:w3 oS:w3 st:sr', simShaders.advect),
    surS = pass('burn', 'sca:t3 old:sr st:sw', simShaders.burn),
    staS = pass('log-stats', 'st:sr stat:sw', simShaders.logStats),
    solS = pass('solids', 'oV:w3', simShaders.solids),
    divS = pass('divergence', 'vel:t3 oD:w3r', simShaders.divergence),
    jacS = pass('pressure', 'pre:t3r dvg:t3r oP:w3r', simShaders.pressure),
    proS = pass('project', 'vel:t3 pre:t3r oV:w3', simShaders.project);
  const curS = pass('curl', 'vel:t3 oV:w3', simShaders.curl),
    sumS = pass('light-sum', 'sca:t3 L:lw', simShaders.lightSum),
    litS = pass('light-resolve', 'L:lw', simShaders.lightResolve),
    spaS = pass('spark-motion', 'vel:t3 parts:pw st:sr', simShaders.sparks);
  await Promise.all(jobs);

  const vel = [tex3('rgba16float'), tex3('rgba16float')],
    sca = [tex3('rgba16float'), tex3('rgba16float')],
    pre = [tex3('r32float'), tex3('r32float')],
    dvg = tex3('r32float'),
    curl = tex3('rgba16float'),
    sol = tex3('rgba16float');
  const sim = [0, 1].map((i) => ({
    adv: bind(advS, vel[0], sca[i], curl, sol, vel[1], sca[1 - i], stB),
    sur: bind(surS, sca[1 - i], oldB, stB),
    sum: bind(sumS, sca[1 - i], lightB),
  }));
  const bSol = bind(solS, sol),
    bDiv = bind(divS, vel[1], dvg),
    bJac = [0, 1].map((i) => bind(jacS, pre[i], dvg, pre[1 - i])),
    bPro = bind(proS, vel[1], pre[0], vel[0]),
    bCur = bind(curS, vel[0], curl),
    bLit = bind(litS, lightB),
    bSpa = bind(spaS, vel[0], partB, stB),
    bSta = bind(staS, stB, statB);

  /* Resolution-dependent resources */
  let W = 0,
    H = 0,
    R = null,
    quality = 1,
    fresh = true;
  const LV = 6;
  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2),
      cw = Math.max(2, Math.round(cv.clientWidth * dpr)),
      ch = Math.max(2, Math.round(cv.clientHeight * dpr));
    const s = Math.min(1, Math.sqrt(2.1e6 / (cw * ch))) * quality,
      w = Math.max(64, Math.round(cw * s)),
      h = Math.max(64, Math.round(ch * s));
    if (cv.width !== cw || cv.height !== ch) {
      cv.width = cw;
      cv.height = ch;
    }
    if (w === W && h === H) return;
    R && R.all.forEach((t) => t.destroy());
    W = w;
    H = h;
    fresh = true;
    const all = [];
    const t = (format, u, ww = w, hh = h) => {
      const x = dev.createTexture({ size: [ww, hh], format, usage: TU.TEXTURE_BINDING | u });
      all.push(x);
      return x.createView();
    };
    const S = TU.STORAGE_BINDING,
      A = TU.RENDER_ATTACHMENT,
      f = 'rgba16float';
    const gb = [0, 1].map(() => t('rgba32uint', S)),
      acc = [0, 1].map(() => [0, 1, 2].map(() => t(f, S))),
      den = [0, 1, 2].map(() => t(f, S)),
      lit = t(f, A),
      taa = [t(f, A), t(f, A)],
      fire = t(f, A),
      hdr = t(f, A);
    const bl = [];
    for (let i = 0; i < LV; i++) bl.push(t(f, A, Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1))));
    R = {
      all,
      lit,
      taa,
      fire,
      hdr,
      bl,
      gb: [0, 1].map((i) => bind(gbufP, gb[i], stB)),
      light: [0, 1].map((i) => bind(lightP, gb[i], gb[1 - i], ...acc[1 - i], ...acc[i], lightB)),
      den: [0, 1].map((i) => bind(denP, gb[i], ...acc[i], ...den)),
      shade: [0, 1].map((i) => [0, 1].map((s) => bind(shadeP, gb[i], ...den, sca[s], lightB, stB))),
      taaB: [0, 1].map((i) => bind(taaP, gb[i], lit, taa[1 - i])),
      fireB: [0, 1].map((i) => [0, 1].map((s) => bind(fireP, gb[i], sca[s]))),
      spark: [0, 1].map((i) => bind(sparkP, gb[i], partB)),
      comb: [0, 1].map((i) => [0, 1].map((s) => bind(combP, taa[i], fire, sca[s]))),
      down: bl.map((_, i) => bind(downP, i ? bl[i - 1] : hdr)),
      up: bl.map((b) => bind(upP, b)),
      fin: bind(finP, hdr, bl[0]),
    };
  }

  /* Camera, logs, input */
  const cam = { yaw: -0.16, pitch: 0.085, dist: 3.5 },
    goal = { ...cam },
    LIM = { yaw: 0.72, pmin: -0.1, pmax: 0.62, dmin: 1.0, dmax: 3.9 };
  let logsDirty = true,
    pokeAmt = 0,
    pokePos = [0, 0.42, -0.25],
    boost = 0,
    settle = 0,
    burst = 0;
  const val = (id) => +$(id).value / 100;
  function poke(at, k = 1) {
    pokePos = at;
    pokeAmt = 1.5 * k;
    boost = Math.min(1.4, boost + 1.1 * k);
    burst = Math.max(burst, 1.2 * k);
    snd.poke(k);
  }
  function addLog() {
    Wood.add();
  }
  /* Sort logs, build and upload the BVH */
  const free = Array.from({ length: MAXL }, (_, i) => MAXL - 1 - i),
    owner = new Map();
  const cells = (moist) => {
    const a = new Float32Array(CELLS * 4);
    for (let i = 0; i < CELLS; i++) a.set([0, 1, moist * (0.7 + 0.6 * Math.random()), 0], i * 4);
    return a;
  };
  function slots() {
    // fixed slots so that the burn state sticks to its log
    const now = new Set(Wood.list);
    for (const [l, s] of owner)
      if (!now.has(l)) {
        owner.delete(l);
        free.push(s);
      }
    for (const l of Wood.list) {
      if (l.slot < 0) {
        l.slot = free.pop();
        l.born = fr;
        owner.set(l, l.slot);
        dev.queue.writeBuffer(stB, l.slot * CELLS * 16, cells(l.base ? 0.25 : 0.45));
      }
      const ax = l.b.map((v, i) => (v - l.a[i]) / l.L);
      let q = l.ref || (Math.abs(ax[1]) < 0.8 ? [0, 1, 0] : [1, 0, 0]);
      const d = q[0] * ax[0] + q[1] * ax[1] + q[2] * ax[2];
      q = q.map((v, i) => v - ax[i] * d);
      const m = Math.hypot(...q) || 1;
      l.ref = q.map((v) => v / m);
    }
  }
  let reading = false,
    ember = 0,
    load = 0,
    burning = 0,
    wasLit = false,
    quench = 0,
    ignT = 0,
    ignPos = [0, 0, 0];
  function readStats() {
    const at = fr;
    reading = true;
    readB.mapAsync(GPUMapMode.READ).then(
      () => {
        const a = new Float32Array(readB.getMappedRange());
        let w = 0,
          wo = 0;
        for (const l of Wood.list)
          if (l.slot >= 0 && l.born < at - 1) {
            l.fuel = a[l.slot * 4];
            l.hot = a[l.slot * 4 + 2];
            l.warm = a[l.slot * 4 + 3];
            if (Wood.inside(l)) w += l.hot * 0.55;
            else wo += l.hot * 0.55;
          }
        const e = a[MAXL * 4 + 2] * 0.8 + w + wo;
        burning += (w - burning) * 0.3;
        ember += (Math.min(1.6, e) - ember) * 0.3;
        load += (e - load) * 0.3;
        readB.unmap();
        reading = false;
      },
      () => {
        reading = false;
      },
    );
  }
  /* Extinguish, pick ignition point, ignite */
  const HELP = $('help').innerHTML,
    KEY = 'vibeplace-ignition-point';
  let picking = false,
    spot = [-0.24, 0.41, -0.14];
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (Array.isArray(s) && s.length === 3 && s.every(Number.isFinite)) spot = s;
  } catch {
    // Storage may be blocked, the choice is then simply not remembered
  }
  function ignite(p) {
    ignPos = snap(p) || p;
    ignT = 2.6;
    snd.match();
  }
  function snap(p) {
    let best = null,
      bd = 0.6;
    for (const l of Wood.list) {
      if (l.fly) continue;
      const b = l.b.map((v, i) => v - l.a[i]),
        q = p.map((v, i) => v - l.a[i]),
        s = Math.max(0.04, Math.min(0.96, (q[0] * b[0] + q[1] * b[1] + q[2] * b[2]) / (l.L * l.L))),
        c = l.a.map((v, i) => v + b[i] * s),
        d = p.map((v, i) => v - c[i]),
        m = Math.hypot(...d) || 1,
        o = c.map((v, i) => v + (d[i] / m) * (l.r + 0.006));
      if (m - l.r < bd) {
        bd = m - l.r;
        best = o;
      }
    }
    return best;
  }
  function pickAt(x, y) {
    // first hit on wood, in the fireplace or in the room
    const d = rayAt(x, y);
    let t = 0.15;
    for (let i = 0; i < 160; i++) {
      const p = B.pos.map((o, k) => o + d[k] * t),
        X = Math.abs(p[0]),
        c = Math.min(0.1, clearance(p));
      if (c < 0.004) return snap(p);
      if (
        p[1] < 0 ||
        X > 2.9 ||
        p[2] < -0.62 ||
        (p[1] < 0.215 && X < 1.32 && p[2] < 0.6) ||
        (p[2] < 0 && X < 1.25 && (X > 0.62 || Math.hypot(p[0], p[1] + 0.261) > 1.281)) ||
        (p[2] < -0.45 && X > 1.25)
      )
        return null;
      t += c;
    }
    return null;
  }
  function restock() {
    const n = Wood.list.filter((l) => Wood.inside(l) && l.fuel > 0.3).length;
    if (!Wood.list.some(Wood.inside)) Wood.stack();
    else for (let i = n; i < 3; i++) Wood.add();
    forced = true;
  }
  function pick(on) {
    picking = on;
    $('bIgn').setAttribute('aria-pressed', on);
    cv.classList.toggle('pick', on);
    $('mark').hidden = true;
    if (on) {
      ignT = 0;
      quench = 0.9;
      dev.queue.writeBuffer(stB, MAXL * CELLS * 16, cells(0.2));
      wasLit = false;
      restock();
      snd.hiss();
      $('help').textContent =
        'The fire is out. Click any piece of wood to light it: in the fireplace, in the room or in the stack.';
      document.body.classList.remove('idle');
    } else $('help').innerHTML = HELP;
  }
  dev.queue.writeBuffer(stB, MAXL * CELLS * 16, cells(0.2));
  function upload() {
    slots();
    const it = Wood.list.map((l) => {
      const u = l.b.map((v, i) => ((v - l.a[i]) / l.L) * l.r * 0.75),
        a = l.a.map((v, i) => v - u[i]),
        b = l.b.map((v, i) => v + u[i]),
        m = l.r * 1.08 + 0.007;
      return {
        l,
        a,
        b,
        lo: a.map((v, i) => Math.min(v, b[i]) - m),
        hi: a.map((v, i) => Math.max(v, b[i]) + m),
        c: a.map((v, i) => v + b[i]),
      };
    });
    let nl = 0,
      nn = 0;
    const build = (s) => {
      const me = nn++,
        lo = [9, 9, 9],
        hi = [-9, -9, -9],
        cl = [99, 99, 99],
        ch = [-99, -99, -99];
      for (const o of s)
        for (let k = 0; k < 3; k++) {
          lo[k] = Math.min(lo[k], o.lo[k]);
          hi[k] = Math.max(hi[k], o.hi[k]);
          cl[k] = Math.min(cl[k], o.c[k]);
          ch[k] = Math.max(ch[k], o.c[k]);
        }
      let code = -1;
      if (s.length <= 3) {
        code = nl * 8 + s.length;
        for (const o of s)
          logArr.set([...o.a, o.l.r, ...o.b, 0, o.l.seed, 0, 0, 0, ...o.l.ref, o.l.slot], 16 * nl++);
      } else {
        const e = ch.map((v, k) => v - cl[k]),
          k = e.indexOf(Math.max(...e));
        s.sort((p, q) => p.c[k] - q.c[k]);
        const h = s.length >> 1;
        build(s.slice(0, h));
        build(s.slice(h));
      }
      nodeArr.set([...lo, code, ...hi, nn], me * 8);
    };
    build(it);
    dev.queue.writeBuffer(logB, 0, logArr, 0, nl * 16);
    dev.queue.writeBuffer(nodeB, 0, nodeArr, 0, nn * 8);
    nNodes = nn;
  }
  let nNodes = 0,
    lastSlow = 0,
    lastFill = 0;
  /* The single simulation volume always encloses everything hot: just the firebox at first, half the room later */
  const HOME = { lo: [-0.63, 0.22, -0.62], hi: [0.63, 1.26, 0.12] },
    ROOM = { lo: [-2.89, 0, -0.62], hi: [2.89, 1.9, 4.2] },
    dom = { lo: [...HOME.lo], hi: [...HOME.hi] };
  let domP = null;
  function growDomain(dt) {
    const lo = [...HOME.lo],
      hi = [...HOME.hi],
      add = (p, m, up) => {
        if (p[2] < -0.02 && Math.abs(p[0]) < 0.62) return;
        for (let i = 0; i < 3; i++) {
          lo[i] = Math.min(lo[i], p[i] - m);
          hi[i] = Math.max(hi[i], p[i] + (i === 1 ? up : m));
        }
        lo[1] = 0;
      };
    for (const l of Wood.list)
      if (l.warm > 0.2) {
        add(l.a, 0.26, 0.75);
        add(l.b, 0.26, 0.75);
      }
    if (ignT > 0) add(ignPos, 0.35, 0.7);
    for (let i = 0; i < 3; i++) {
      const a = Math.max(ROOM.lo[i], Math.floor(lo[i] * 10 - 0.01) / 10),
        b = Math.min(ROOM.hi[i], Math.ceil(hi[i] * 10 + 0.01) / 10),
        L = lo[i] >= HOME.lo[i] ? HOME.lo[i] : a,
        R = hi[i] <= HOME.hi[i] ? HOME.hi[i] : b;
      for (const [o, g, s] of [
        [dom.lo, L, -1],
        [dom.hi, R, 1],
      ]) {
        const d = g - o[i];
        if (Math.abs(d) < 0.002) {
          if (d) {
            o[i] = g;
            logsDirty = true;
          }
          continue;
        }
        o[i] += d * Math.min(1, dt * (d * s > 0 ? 3 : 0.35));
        logsDirty = true;
      }
    }
  }
  function clearance(p) {
    let d = 1;
    for (const l of Wood.list) {
      const b = l.b.map((v, i) => v - l.a[i]),
        q = p.map((v, i) => v - l.a[i]),
        s = Math.max(0, Math.min(1, (q[0] * b[0] + q[1] * b[1] + q[2] * b[2]) / (l.L * l.L)));
      d = Math.min(d, Math.hypot(...q.map((v, i) => v - b[i] * s)) - l.r);
    }
    return d;
  }
  function wood(dt) {
    const e = Wood.update(dt);
    if (e.knock) snd.knock(e.knock);
    if (e.landed && boost < 1 && ember > 0.1) {
      const l = e.landed;
      poke(
        [(l.a[0] + l.b[0]) / 2, Math.min(0.8, (l.a[1] + l.b[1]) / 2), Math.min(-0.12, (l.a[2] + l.b[2]) / 2)],
        0.55,
      );
    }
    if (e.gone) {
      burst = 0.7;
      boost += 0.4;
    }
    if (
      burning > 0.25 &&
      time - lastFill > 1.5 &&
      Wood.list.reduce((n, l) => n + (l.fly || (Wood.inside(l) && l.fuel > 0.2) ? 1 : 0), 0) < 8
    ) {
      lastFill = time;
      Wood.refill();
    }
    const slow = time - lastSlow > 0.25;
    if (e.moving || e.gone || slow || !nNodes || forced) {
      upload();
      logsDirty = true;
      if (e.moving || e.gone || forced) {
        settle = 8;
      }
      if (slow) lastSlow = time;
      forced = false;
    }
    growDomain(dt);
  }
  let forced = false;
  const pts = new Map();
  let moved = 0,
    pinch = 0;
  const rayAt = (x, y) => {
    const r = cv.getBoundingClientRect(),
      nx = ((((x - r.left) / r.width) * 2 - 1) * B.tan * r.width) / r.height,
      ny = (1 - ((y - r.top) / r.height) * 2) * B.tan;
    return B.F.map((f, i) => f + nx * B.R[i] + ny * B.U[i]);
  };
  const fireAt = (x, y) => {
    const d = rayAt(x, y),
      t = (-0.22 - B.pos[2]) / d[2],
      p = B.pos.map((o, i) => o + d[i] * t);
    return t > 0 && Math.abs(p[0]) < 0.56 && p[1] > 0.2 && p[1] < 1
      ? [p[0], Math.min(0.62, Math.max(0.28, p[1])), -0.25]
      : null;
  };
  cv.addEventListener('pointerdown', (e) => {
    cv.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 1) moved = 0;
    else moved = 99;
    pinch = 0;
    cv.classList.add('drag');
  });
  cv.addEventListener('pointermove', (e) => {
    if (picking) mark(e.clientX, e.clientY);
    const p = pts.get(e.pointerId);
    if (!p) {
      cv.classList.toggle('fire', !!fireAt(e.clientX, e.clientY));
      return;
    }
    const dx = e.clientX - p[0],
      dy = e.clientY - p[1];
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 1) {
      moved += Math.abs(dx) + Math.abs(dy);
      if (moved > 5) {
        goal.yaw -= dx * 0.0042;
        goal.pitch += dy * 0.0035;
      }
    } else {
      const [a, b] = [...pts.values()],
        d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) goal.dist *= pinch / d;
      pinch = d;
    }
    lim();
  });
  const up = (e) => {
    if (!pts.delete(e.pointerId)) return;
    pinch = 0;
    if (!pts.size) cv.classList.remove('drag');
    if (e.type === 'pointerup' && moved <= 5) {
      if (picking) {
        const q = pickAt(e.clientX, e.clientY);
        if (q) {
          spot = q;
          try {
            localStorage.setItem(KEY, JSON.stringify(q));
          } catch {
            // Storage may be blocked, the choice is then simply not remembered
          }
          pick(false);
          ignite(q);
        }
        return;
      }
      const p = fireAt(e.clientX, e.clientY);
      p && poke(p);
    }
  };
  function mark(x, y) {
    const q = pickAt(x, y),
      m = $('mark');
    m.hidden = !q;
    if (!q) return;
    const v = q.map((c, i) => c - B.pos[i]),
      dot = (a) => v[0] * a[0] + v[1] * a[1] + v[2] * a[2],
      z = dot(B.F),
      w = cv.clientWidth,
      h = cv.clientHeight;
    m.style.transform = `translate(${((dot(B.R) / ((z * B.tan * w) / h)) * 0.5 + 0.5) * w}px,${(0.5 - (dot(B.U) / (z * B.tan)) * 0.5) * h}px)`;
  }
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  cv.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      goal.dist *= Math.exp(Math.max(-120, Math.min(120, e.deltaY)) * 0.0011);
      lim();
    },
    { passive: false },
  );
  cv.addEventListener('keydown', (e) => {
    const k = {
      ArrowLeft: () => (goal.yaw -= 0.08),
      ArrowRight: () => (goal.yaw += 0.08),
      ArrowUp: () => (goal.pitch += 0.05),
      ArrowDown: () => (goal.pitch -= 0.05),
      '+': () => (goal.dist *= 0.92),
      '-': () => (goal.dist *= 1.08),
    }[e.key];
    if (k) {
      k();
      lim();
      e.preventDefault();
    }
  });
  function lim() {
    goal.yaw = Math.max(-LIM.yaw, Math.min(LIM.yaw, goal.yaw));
    goal.pitch = Math.max(LIM.pmin, Math.min(LIM.pmax, goal.pitch));
    goal.dist = Math.max(LIM.dmin, Math.min(LIM.dmax, goal.dist));
  }
  for (const i of document.querySelectorAll('input[type=range]')) {
    const f = () => i.style.setProperty('--v', i.value + '%');
    i.addEventListener('input', f);
    f();
  }
  {
    // Click: one log. Hold: keep adding
    const b = $('bLog');
    let h = 0,
      skip = false;
    const stop = () => {
      clearInterval(h);
      clearTimeout(h);
      h = 0;
    };
    b.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      stop();
      skip = true;
      addLog();
      h = setTimeout(() => {
        h = setInterval(addLog, 130);
      }, 350);
    });
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave', 'blur']) b.addEventListener(ev, stop);
    addEventListener('blur', stop);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    b.onclick = () => {
      if (!skip) addLog();
      skip = false;
    };
  }
  $('bClr').onclick = () => {
    Wood.clear();
    forced = true;
  };
  $('bIgn').onclick = () => {
    if (picking) {
      pick(false);
      ignite(spot);
    } else pick(true);
  };
  addEventListener('keydown', (e) => {
    if (picking && e.key === 'Escape') {
      pick(false);
      ignite(spot);
    }
  });
  $('bPoke').onclick = () => poke([(Math.random() - 0.5) * 0.4, 0.4, -0.25], 1.1);
  let idleT;
  const wake = () => {
    document.body.classList.remove('idle');
    clearTimeout(idleT);
    idleT = setTimeout(() => picking || document.body.classList.add('idle'), 6000);
  };
  for (const ev of ['pointermove', 'pointerdown', 'keydown', 'focusin', 'wheel'])
    addEventListener(ev, wake, { passive: true });
  wake();

  /* Sound: rumble, hiss and crackle, fully synthesized */
  const snd = (() => {
    let ac = null,
      master,
      bed,
      noise,
      next = 0,
      kn = 0,
      on = false;
    const burstAt = (t, f, q, g, d) => {
      const s = ac.createBufferSource(),
        b = ac.createBiquadFilter(),
        v = ac.createGain(),
        p = ac.createStereoPanner();
      s.buffer = noise;
      b.type = 'bandpass';
      b.frequency.value = f;
      b.Q.value = q;
      p.pan.value = Math.random() * 1.2 - 0.6;
      v.gain.setValueAtTime(g, t);
      v.gain.exponentialRampToValueAtTime(1e-4, t + d);
      s.connect(b).connect(v).connect(p).connect(master);
      s.start(t, Math.random() * 3, d + 0.02);
    };
    const init = () => {
      ac = new AudioContext();
      master = ac.createGain();
      master.gain.value = 0;
      master.connect(ac.destination);
      bed = ac.createGain();
      bed.gain.value = 0;
      bed.connect(master);
      noise = ac.createBuffer(1, ac.sampleRate * 4, ac.sampleRate);
      const brown = ac.createBuffer(1, ac.sampleRate * 6, ac.sampleRate),
        n = noise.getChannelData(0),
        b = brown.getChannelData(0);
      let l = 0;
      for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
      for (let i = 0; i < b.length; i++) {
        l = (l + 0.02 * (Math.random() * 2 - 1)) / 1.02;
        b[i] = l * 3.5;
      }
      for (let i = 0, e = 4000; i < e; i++) {
        const k = i / e;
        b[b.length - e + i] = b[b.length - e + i] * (1 - k) + b[i] * k;
      }
      const loop = (bf, type, f, g, lf) => {
        const s = ac.createBufferSource(),
          q = ac.createBiquadFilter(),
          v = ac.createGain(),
          o = ac.createOscillator(),
          og = ac.createGain();
        s.buffer = bf;
        s.loop = true;
        if (bf === brown) s.loopStart = 4000 / ac.sampleRate;
        q.type = type;
        q.frequency.value = f;
        v.gain.value = g;
        o.frequency.value = lf;
        og.gain.value = g * 0.35;
        o.connect(og).connect(v.gain);
        o.start();
        s.connect(q).connect(v).connect(bed);
        s.start();
      };
      loop(brown, 'lowpass', 210, 0.55, 0.37);
      loop(brown, 'bandpass', 480, 0.3, 0.83);
      loop(noise, 'highpass', 5200, 0.006, 0.21);
      next = ac.currentTime;
    };
    return {
      toggle() {
        if (!ac) init();
        ac.resume();
        on = !on;
        master.gain.setTargetAtTime(on ? 0.8 : 0, ac.currentTime, 0.25);
        return on;
      },
      tick(str, lvl) {
        if (ac) bed.gain.setTargetAtTime(Math.min(1.1, lvl), ac.currentTime, 0.4);
        if (!on || ac.state !== 'running') return;
        const t = ac.currentTime;
        if (next < t - 0.5) next = t;
        while (next < t + 0.15) {
          const big = Math.random() < 0.09;
          burstAt(
            next + 0.01,
            big ? 700 + Math.random() * 900 : 1800 + Math.random() * 4200,
            big ? 1.2 : 2.5,
            (big ? 0.5 : 0.22) * (0.3 + Math.random()),
            big ? 0.05 + 0.05 * Math.random() : 0.006 + 0.02 * Math.random(),
          );
          next += -Math.log(1 - Math.random()) / (0.15 + 14 * str);
        }
      },
      match() {
        if (!on) return;
        const t = ac.currentTime;
        burstAt(t, 3200, 0.7, 0.5, 0.35);
        burstAt(t + 0.12, 1400, 0.6, 0.35, 0.7);
      },
      hiss() {
        if (!on) return;
        const t = ac.currentTime;
        burstAt(t, 5200, 0.5, 0.5, 1.3);
        burstAt(t, 2600, 0.6, 0.3, 0.9);
      },
      knock(v) {
        if (!on || ac.currentTime < kn) return;
        const t = ac.currentTime,
          g = Math.min(1, v / 3);
        kn = t + 0.05;
        burstAt(t, 210 + Math.random() * 160, 3, 1.5 * g, 0.09);
        burstAt(t, 650 + Math.random() * 350, 4, 0.55 * g, 0.05);
      },
      poke(k) {
        if (!on) return;
        const t = ac.currentTime;
        burstAt(t, 160, 0.8, 1.1 * k, 0.16);
        for (let i = 0; i < 14; i++)
          burstAt(t + Math.random() * 0.6, 1500 + Math.random() * 4500, 2, 0.3 * Math.random() * k, 0.02);
      },
    };
  })();
  $('bSnd').onclick = () => {
    let on = false;
    try {
      on = snd.toggle();
    } catch (e) {
      console.warn(e);
    }
    $('bSnd').textContent = on ? 'Sound off' : 'Sound on';
    $('bSnd').setAttribute('aria-pressed', on);
  };

  /* Frame */
  const u = new Float32Array(80),
    B = { pos: [0, 0, 0], R: [1, 0, 0], U: [0, 1, 0], F: [0, 0, -1], tan: 0.4 };
  let prev = null,
    pj = [0, 0];
  const hal = (i, b) => {
    let f = 1,
      r = 0;
    while (i) {
      f /= b;
      r += f * (i % b);
      i = Math.floor(i / b);
    }
    return r;
  };
  function camera(dt) {
    const k = 1 - Math.exp(-dt * 9);
    let mv = 0;
    for (const n of ['yaw', 'pitch', 'dist']) {
      const d = (goal[n] - cam[n]) * k;
      if (Math.abs(d) < 2e-5) cam[n] = goal[n];
      else {
        cam[n] += d;
        mv = 1;
      }
    }
    const c = Math.cos(cam.pitch),
      z = (cam.dist - LIM.dmin) / (LIM.dmax - LIM.dmin),
      tg = [0, 0.6 + 0.2 * z, -0.12 * (1 - z)];
    B.pos = [
      tg[0] + Math.sin(cam.yaw) * c * cam.dist,
      Math.max(0.12, tg[1] + Math.sin(cam.pitch) * cam.dist),
      tg[2] + Math.cos(cam.yaw) * c * cam.dist,
    ];
    const F = B.pos.map((v, i) => tg[i] - v),
      l = Math.hypot(...F);
    B.F = F.map((v) => v / l);
    const r = [-B.F[2], 0, B.F[0]],
      q = Math.hypot(...r);
    B.R = r.map((v) => v / q);
    const [a, b] = [B.R, B.F];
    B.U = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const asp = W / H;
    B.tan = Math.max(0.385, 0.31 / asp);
    return mv;
  }
  let fr = 0,
    si = 0,
    time = 0,
    last = 0,
    inflight = 0,
    ema = 16,
    tune = 0,
    shown = false;
  function frame(now) {
    if (dead) return;
    requestAnimationFrame(frame);
    if (inflight > 1 || now - last < 10.5) return; // at most ~90 fps, saves power and keeps the simulation even
    const raw = last ? now - last : 16;
    last = now;
    const dt = Math.min(0.033, Math.max(0.004, raw / 1000));
    time += dt;
    if (raw < 200) ema += (raw - ema) * 0.05;
    if (++tune > 90 && !document.hidden) {
      if (ema > 25 && quality > 0.45) {
        quality = Math.max(0.45, quality * 0.82);
        tune = 0;
      } else if (ema < 17.5 && quality < 1 && tune > 900) {
        quality = Math.min(1, quality * 1.12);
        tune = 0;
      }
    }
    resize();
    const mv = camera(dt),
      g = fr & 1,
      str = Math.sqrt(val('sFire')) * 1.15 + 0.12 * boost;
    wood(dt);
    quench -= dt;
    if (!picking) ignT -= dt;
    if (ember > 0.15 && !picking && !wasLit) {
      wasLit = true;
      $('help').innerHTML = HELP;
    }
    if (wasLit && ember < 0.012 && ignT < 0) {
      wasLit = false;
      $('help').textContent = 'The fire has burned down. “Relight” stacks fresh wood.';
      wake();
    }
    if (fr === 25 && !picking) ignite(spot);
    boost *= Math.exp(-dt * 0.8);
    burst = Math.max(0, burst - dt * 2.2);
    settle = Math.max(0, settle - 1);
    const j = [hal((fr % 16) + 1, 2) - 0.5, hal((fr % 16) + 1, 3) - 0.5],
      now4 = [...B.pos, 0, ...B.R, 0, ...B.U, 0, ...B.F, 0];
    u.set(now4, 0);
    u.set(prev || now4, 16);
    u.set(
      [
        W,
        H,
        1 / W,
        1 / H,
        ...j,
        ...pj,
        time,
        dt,
        fresh ? 0 : fr + 2,
        fresh ? 0 : settle ? 7 : mv ? 48 : 320,
        str,
        val('sWind'),
        (0.05 + 0.42 * str) * Math.min(1.5, ember * 1.6) + burst * 9 * Math.min(1, ember * 4),
        val('sMoon'),
        ...pokePos,
        pokeAmt,
        nNodes,
        B.tan,
        W / H,
        boost,
      ],
      32,
    );
    u[3] = burning;
    u.set(
      [
        Wood.list.length,
        ember,
        quench > 0 ? 1 : 0,
        1.25 / (1 + 0.72 * Math.max(0, load - 0.5) ** 0.42),
        ...ignPos,
        ignT > 0 && quench <= 0 ? Math.min(1, ignT * 2) : 0,
      ],
      56,
    );
    const d0 = dom.lo,
      d1 = dom.hi.map((v, i) => v - d0[i]);
    u.set(domP || [...d0, 0, ...d1, 0], 72);
    domP = [...d0, 0, ...d1, 0];
    u.set(domP, 64);
    dev.queue.writeBuffer(ub, 0, u);
    prev = now4;
    pj = j;
    pokeAmt = 0;
    fresh = false;
    snd.tick(Math.min(1.2, str * ember * 1.5), ember);

    const en = dev.createCommandEncoder();
    let cp = en.beginComputePass();
    cp.setBindGroup(0, B0);
    const run = (o, b, x, y = 1, z = 1) => {
        cp.setPipeline(o.p);
        cp.setBindGroup(1, b);
        cp.dispatchWorkgroups(x, y, z);
      },
      g3 = G.map((v) => Math.ceil(v / 4)),
      gh = G.map((v) => Math.ceil(v / 8)),
      wx = Math.ceil(W / 8),
      wy = Math.ceil(H / 8);
    if (logsDirty) {
      run(solS, bSol, ...g3);
      logsDirty = false;
    }
    run(advS, sim[si].adv, ...g3);
    cp.end();
    en.copyBufferToBuffer(stB, 0, oldB, 0, st0.byteLength);
    cp = en.beginComputePass();
    cp.setBindGroup(0, B0);
    run(surS, sim[si].sur, CELLS / 64, Wood.list.length + 1);
    const rd = !reading && fr % 8 === 0;
    if (rd) run(staS, bSta, Math.ceil((MAXL + 1) / 16));
    run(divS, bDiv, ...g3);
    for (let i = 0; i < 18; i++) run(jacS, bJac[i & 1], ...g3);
    run(proS, bPro, ...g3);
    run(curS, bCur, ...g3);
    run(sumS, sim[si].sum, ...gh);
    run(litS, bLit, 1);
    run(spaS, bSpa, Math.ceil(NPART / 64));
    si = 1 - si;
    run(gbufP, R.gb[g], wx, wy);
    run(lightP, R.light[g], wx, wy);
    run(denP, R.den[g], wx, wy);
    cp.end();
    if (rd) en.copyBufferToBuffer(statB, 0, readB, 0, (MAXL + 1) * 16);
    const draw = (o, b, view, load, more) => {
      const p = en.beginRenderPass({
        colorAttachments: [{ view, loadOp: load || 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
      });
      p.setBindGroup(0, B0);
      p.setPipeline(o.p);
      p.setBindGroup(1, b);
      p.draw(3);
      more && more(p);
      p.end();
    };
    draw(shadeP, R.shade[g][si], R.lit);
    draw(taaP, R.taaB[g], R.taa[g]);
    draw(fireP, R.fireB[g][si], R.fire, 0, (p) => {
      p.setPipeline(sparkP.p);
      p.setBindGroup(1, R.spark[g]);
      p.draw(4, NPART);
    });
    draw(combP, R.comb[g][si], R.hdr);
    for (let i = 0; i < LV; i++) draw(downP, R.down[i], R.bl[i]);
    for (let i = LV - 1; i > 0; i--) draw(upP, R.up[i], R.bl[i - 1], 'load');
    draw(finP, R.fin, ctx.getCurrentTexture().createView());
    inflight++;
    dev.queue.submit([en.finish()]);
    if (rd) readStats();
    dev.queue.onSubmittedWorkDone().then(
      () => inflight--,
      () => {},
    );
    fr++;
    if (!shown && fr > 20) {
      shown = true;
      msg.hidden = true;
    }
  }
  requestAnimationFrame(frame);
}
start().catch((e) => {
  console.error(e);
  fail('The fire could not be lit', String(e.message || e));
});
