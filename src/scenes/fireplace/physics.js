// Firebox dimensions in meters, matching world.wgsl
const HW = 0.62; // half width
const FY = 0.22; // floor height
const AYC = -0.261; // center height of the arch
const AR = 1.281; // radius of the arch
const ZP = -0.12; // back of the arch opening
const ZB = -0.62; // back wall
const SPLAY = 0.36; // how far the sides lean in

const between = (lo, hi) => lo + (hi - lo) * Math.random();

// Immovable rods as [end 1, end 2, radius]: andirons, fireplace tools and wood rack
const rods = [];
for (const s of [-1, 1])
  rods.push(
    [[s * 0.4, 0.22, -0.06], [s * 0.4, 0.48, -0.06], 0.022],
    [[s * 0.4, 0.29, -0.06], [s * 0.368, 0.29, -0.5], 0.012],
  );
rods.push([[1.02, 0.22, 0.27], [1.02, 0.87, 0.27], 0.05]);
for (const z of [-0.36, -0.06]) rods.push([[-1.42, 0, z], [-1.42, 0.98, z], 0.018]);

// Room and firebox for a sphere at point p, which hit() keeps up to date
function collide(p, r, hit) {
  if (p[1] > 2.7 - r) hit(0, -1, 0, p[1] - 2.7 + r);
  if (Math.abs(p[0]) > 2.9 - r) hit(-Math.sign(p[0]), 0, 0, Math.abs(p[0]) - 2.9 + r);
  if (p[2] > 4.6 - r) hit(0, 0, -1, p[2] - 4.6 + r);
  const [x, y, z] = p;
  if (z >= r) return;
  if (Math.abs(x) >= 1.25 + r) {
    if (z < -0.45 + r) hit(0, 0, 1, -0.45 + r - z);
    return;
  }
  // Overlap beyond the arch opening
  const R = Math.hypot(x, y - AYC);
  const ex = Math.abs(x) - (HW - r);
  const ey = R - (AR - r);
  if (z > ZP - r && (ex > 0 || ey > 0)) {
    const dz = r - z;
    if (z < ZP && ex <= 0 && z + r - ZP < ey) hit(0, 0, -1, z + r - ZP);
    else if (dz < Math.max(ex, ey)) hit(0, 0, 1, dz);
    else {
      if (ex > 0) hit(-Math.sign(x), 0, 0, Math.min(ex, 0.05));
      if (ey > 0) hit(-x / R, -(y - AYC) / R, 0, Math.min(ey, 0.05));
    }
  }
  const w = HW + SPLAY * (p[2] - ZP) - r;
  if (p[2] < ZP && Math.abs(p[0]) > w) hit(-Math.sign(p[0]), 0, 0, Math.min(0.05, Math.abs(p[0]) - w));
  if (p[2] < ZB + r) hit(0, 0, 1, ZB + r - p[2]);
}

const [cos, sin] = [Math.cos(0.78), Math.sin(0.78)];

export const physics = {
  rods,
  // Boxes as [center, half extents, cos, sin]: hearth, mantel, armchair and rug
  boxes: [
    [0, -0.39, -0.05, 1.32, 0.61, 0.65, 1, 0],
    [0, 1.3, 0.115, 1.2, 0.075, 0.125, 1, 0],
    [2.02, 0.25, 1.42, 0.43, 0.38, 0.4, cos, sin],
    [2.02 + 0.33 * sin, 0.6, 1.42 + 0.33 * cos, 0.35, 0.48, 0.1, cos, sin],
    [-0.1, -0.49, 1.5, 1.2, 0.504, 0.72, 1, 0],
  ],
  collide,

  // Logs the fire starts with, as [end 1, end 2, radius]
  base: [
    [[-0.43, 0.378, -0.41], [0.41, 0.368, -0.42], 0.072],
    [[-0.39, 0.36, -0.19], [0.43, 0.362, -0.17], 0.06],
    [[-0.3, 0.465, -0.35], [0.31, 0.478, -0.23], 0.052],
    [[-0.323, 0.6, -0.21], [0.213, 0.6, -0.37], 0.046],
  ],

  // Whether a log with this center lies in the fire
  holds: ([x, , z]) => z < -0.03 && Math.abs(x) < 0.65,
  fillHeight: 0.93,

  // Random spot in the fire for a log of this radius and length: position, direction and lowest height
  spot(r, L) {
    const z = between(-0.48, -0.14);
    const reach = HW - 0.02 + SPLAY * Math.min(0, z - ZP) - L / 2 - r;
    return { x: between(-1, 1) * Math.max(0, reach), z, angle: between(-0.18, 0.18), y: FY + r };
  },
  // Where logs drop once the fire is full: onto the heap in front, from where they roll into the room
  overflow: () => ({
    x: between(-0.45, 0.45),
    z: between(0.4, 0.62),
    angle: between(-0.55, 0.55),
    y: 0.45,
    vx: between(-0.3, 0.3),
    vz: between(-0.25, 0.65),
  }),
  ceiling: 2.6,
  // Logs on their way into the fire pass below the arch
  flyHeight: (z) => (z > -0.2 && z < 0.3 ? 0.9 : 9),
  // Point above which logs from the room arc into the fire; to = end of the log, at = its goal
  via: (to, at) => [to[0], 0.82, 0.5 + (to[2] - at[2])],
};
