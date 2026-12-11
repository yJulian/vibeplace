const HOME = { lo: [-0.63, 0.22, -0.62], hi: [0.63, 1.26, 0.12] };
const ROOM = { lo: [-2.89, 0, -0.62], hi: [2.89, 1.9, 4.2] };

// The single simulation volume always encloses everything hot: just the firebox at first, half the room later
export function createSimulationVolume() {
  const lo = [...HOME.lo];
  const hi = [...HOME.hi];

  // Bounds of everything hot: points with a margin around and a larger one above for the flames
  function hotBounds(logs, ignition) {
    const bounds = { lo: [...HOME.lo], hi: [...HOME.hi] };
    const add = (point, margin, above) => {
      if (point[2] < -0.02 && Math.abs(point[0]) < 0.62) return;
      for (let i = 0; i < 3; i++) {
        bounds.lo[i] = Math.min(bounds.lo[i], point[i] - margin);
        bounds.hi[i] = Math.max(bounds.hi[i], point[i] + (i === 1 ? above : margin));
      }
      bounds.lo[1] = 0;
    };
    for (const log of logs)
      if (log.warm > 0.2) {
        add(log.a, 0.26, 0.75);
        add(log.b, 0.26, 0.75);
      }
    if (ignition) add(ignition, 0.35, 0.7);
    return bounds;
  }

  return {
    lo,
    hi,

    // Grows quickly and shrinks slowly. Returns whether the volume changed
    update(dt, logs, ignition) {
      const hot = hotBounds(logs, ignition);
      let changed = false;
      const approach = (edge, i, goal, outwards) => {
        const step = goal - edge[i];
        if (step === 0) return;
        if (Math.abs(step) < 0.002) edge[i] = goal;
        else edge[i] += step * Math.min(1, dt * (step * outwards > 0 ? 3 : 0.35));
        changed = true;
      };
      for (let i = 0; i < 3; i++) {
        const outerLo = Math.max(ROOM.lo[i], Math.floor(hot.lo[i] * 10 - 0.01) / 10);
        const outerHi = Math.min(ROOM.hi[i], Math.ceil(hot.hi[i] * 10 + 0.01) / 10);
        approach(lo, i, hot.lo[i] >= HOME.lo[i] ? HOME.lo[i] : outerLo, -1);
        approach(hi, i, hot.hi[i] <= HOME.hi[i] ? HOME.hi[i] : outerHi, 1);
      }
      return changed;
    },
  };
}
