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

// First hit of a ray on wood. solid(point) tells what else is in the way
export function pickWood(logs, solid, origin, direction) {
  let t = 0.15;
  for (let i = 0; i < 160; i++) {
    const point = origin.map((v, k) => v + direction[k] * t);
    const step = Math.min(0.1, clearance(logs, point));
    if (step < 0.004) return nearestSurface(logs, point);
    if (solid(point)) return null;
    t += step;
  }
  return null;
}

// The seat a ray hits first, leaving out the one that is taken
export function pickSeat(seats, origin, direction, taken) {
  let best = null;
  let bestDistance = Infinity;
  for (const seat of seats) {
    const t = seat === taken ? Infinity : boxDistance(seat.bounds, origin, direction);
    if (t < bestDistance) {
      bestDistance = t;
      best = seat;
    }
  }
  return best;
}

function boxDistance({ lo, hi }, origin, direction) {
  let enter = 0;
  let leave = Infinity;
  for (let i = 0; i < 3; i++) {
    const a = (lo[i] - origin[i]) / direction[i];
    const b = (hi[i] - origin[i]) / direction[i];
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
  }
  return enter < leave ? enter : Infinity;
}
