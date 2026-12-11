import { clamp, dot, sub } from './vector.js';

// Point slightly above the surface of the nearest log, or null if none is close
export function nearestSurface(logs, point) {
  let best = null;
  let bestDistance = 0.6;
  for (const log of logs) {
    if (log.fly) continue;
    const axis = sub(log.b, log.a);
    const s = clamp(dot(sub(point, log.a), axis) / (log.L * log.L), 0.04, 0.96);
    const center = log.a.map((v, i) => v + axis[i] * s);
    const out = sub(point, center);
    const length = Math.hypot(...out) || 1;
    if (length - log.r < bestDistance) {
      bestDistance = length - log.r;
      best = center.map((v, i) => v + (out[i] / length) * (log.r + 0.006));
    }
  }
  return best;
}

// Distance from a point to the nearest log, at most 1
function clearance(logs, point) {
  let distance = 1;
  for (const log of logs) {
    const axis = sub(log.b, log.a);
    const offset = sub(point, log.a);
    const s = clamp(dot(offset, axis) / (log.L * log.L), 0, 1);
    distance = Math.min(distance, Math.hypot(...offset.map((v, i) => v - axis[i] * s)) - log.r);
  }
  return distance;
}

function insideMasonry([x, y, z]) {
  const ax = Math.abs(x);
  return (
    y < 0 ||
    ax > 2.9 ||
    z < -0.62 ||
    (y < 0.215 && ax < 1.32 && z < 0.6) ||
    (z < 0 && ax < 1.25 && (ax > 0.62 || Math.hypot(x, y + 0.261) > 1.281)) ||
    (z < -0.45 && ax > 1.25)
  );
}

// First hit of a ray on wood, in the fireplace or in the room
export function pickWood(logs, origin, direction) {
  let t = 0.15;
  for (let i = 0; i < 160; i++) {
    const point = origin.map((v, k) => v + direction[k] * t);
    const step = Math.min(0.1, clearance(logs, point));
    if (step < 0.004) return nearestSurface(logs, point);
    if (insideMasonry(point)) return null;
    t += step;
  }
  return null;
}

// Where a ray crosses the fire, or null if it misses the firebox
export function pickFire(origin, direction) {
  const t = (-0.22 - origin[2]) / direction[2];
  const [x, y] = origin.map((v, i) => v + direction[i] * t);
  return t > 0 && Math.abs(x) < 0.56 && y > 0.2 && y < 1 ? [x, clamp(y, 0.28, 0.62), -0.25] : null;
}
