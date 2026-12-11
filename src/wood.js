import { WOOD_STACK } from './room.js';

// Wood physics: each log is a rod of two point masses (position-based dynamics)
// with capsule collision, friction and a sleep state.

// Firebox dimensions in meters, matching shaders/render/scene.wgsl
const HW = 0.62; // half width
const FY = 0.22; // floor height
const AYC = -0.261; // center height of the arch
const AR = 1.281; // radius of the arch
const ZP = -0.12; // back of the arch opening
const ZB = -0.62; // back wall
const H = 1 / 150; // physics time step in seconds

// Logs the fire starts with, as [end 1, end 2, radius]
const BASE = [
  [[-0.43, 0.378, -0.41], [0.41, 0.368, -0.42], 0.072],
  [[-0.39, 0.36, -0.19], [0.43, 0.362, -0.17], 0.06],
  [[-0.3, 0.465, -0.35], [0.31, 0.478, -0.23], 0.052],
];

const list = [];
const fixed = [];
let acc = 0;
let sd = 0;

// a, b = ends, pa, pb = their previous positions, r = current radius, r0 = initial radius, rw = radius at the last wake-up,
// L = length, slot = index of the burn state on the GPU, ref = reference direction around the axis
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
// Andirons, fireplace tools and wood rack as immovable rods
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
          u * u * s[i] + 2 * u * t * (i === 0 ? q[0] : i === 1 ? 0.82 : 0.5 + (q[2] - f.a[2])) + t * t * q[i];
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
  // The oldest logs crumble to ash
  if (list.filter((q) => !q.pile).length >= 300) {
    const o = list.find((q) => !q.base && !q.pile) || list[0];
    list.splice(list.indexOf(o), 1);
    wakeNear(o);
  }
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
  for (const [a, b, q] of WOOD_STACK)
    list.push(mk([...a], [...b], q, { awake: false, age: 1, hit: 1, sp: 0, pile: true }));
};
stack();
pile();
export const wood = {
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
