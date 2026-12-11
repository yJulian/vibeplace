// Builds the ray-traced primitives of a scene, grouped by bounding box.
// Layout as in the Prim and Grp structs of shaders/common.wgsl. The seed keeps a scene the same on every visit.
export function createGeometry(seed) {
  const prims = [];
  const groups = [];
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  const group = (fn) => {
    const start = prims.length;
    fn();
    groups.push(packGroup(prims.slice(start), start));
  };
  // Puts all groups made by fn into one more bounding box, so that most rays skip them together
  const cluster = (fn) => {
    const header = groups.push(null) - 1;
    fn();
    const members = groups.slice(header + 1);
    if (!members.length) return groups.pop();
    const lo = [0, 1, 2].map((k) => Math.min(...members.map((m) => m[k])));
    const hi = [4, 5, 6].map((k) => Math.max(...members.map((m) => m[k])));
    groups[header] = [...lo, -1, ...hi, members.length];
  };
  // Center, half extents, corner radius, rotation around the vertical axis
  const box = (material, c, h, r = 0.006, yaw = 0, variation = random()) => {
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const ex = Math.abs(cos) * h[0] + Math.abs(sin) * h[2];
    const ez = Math.abs(sin) * h[0] + Math.abs(cos) * h[2];
    prims.push({
      d: [...c, material, ...h, 0, cos, sin, variation, Math.min(r, ...h.map((v) => v * 0.98))],
      lo: [c[0] - ex, c[1] - h[1], c[2] - ez],
      hi: [c[0] + ex, c[1] + h[1], c[2] + ez],
    });
  };
  const cylinder = (material, a, b, r, variation = random()) =>
    prims.push(packCylinder(material, a, b, r, variation));
  const ball = (material, c, r) =>
    prims.push({
      d: [...c, material, r, 0, 0, 2, 0, 0, random(), 0],
      lo: c.map((v) => v - r),
      hi: c.map((v) => v + r),
    });
  // Triangular prism standing at c
  const tent = (material, c, [halfWidth, height, halfLength], yaw = 0) => {
    const reach = Math.hypot(halfWidth, halfLength);
    prims.push({
      d: [...c, material, halfWidth, height, halfLength, 3, Math.cos(yaw), Math.sin(yaw), random(), 0],
      lo: [c[0] - reach, c[1], c[2] - reach],
      hi: [c[0] + reach, c[1] + height, c[2] + reach],
    });
  };
  // One ring of conifer branches: cone from the lower radius at c up to the upper radius
  const branches = (material, c, height, lower, upper) =>
    prims.push({
      d: [...c, material, lower, c[1] + height, upper, 4, 0, 0, random(), 0],
      lo: [c[0] - lower, c[1], c[2] - lower],
      hi: [c[0] + lower, c[1] + height, c[2] + lower],
    });

  return { prims, groups, random, group, cluster, box, cylinder, ball, tent, branches };
}

export const packCylinder = (material, a, b, r, variation) => ({
  d: [...a, material, ...b, 1, r, 0, variation, 0],
  lo: a.map((v, i) => Math.min(v, b[i]) - r),
  hi: a.map((v, i) => Math.max(v, b[i]) + r),
});

export function packGroup(prims, start) {
  const lo = [0, 1, 2].map((k) => Math.min(...prims.map((p) => p.lo[k])) - 0.001);
  const hi = [0, 1, 2].map((k) => Math.max(...prims.map((p) => p.hi[k])) + 0.001);
  return [...lo, start, ...hi, prims.length];
}
