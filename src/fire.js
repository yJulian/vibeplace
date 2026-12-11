import { createBurnSlots, freshCells } from './burn-slots.js';
import { EMBER_BED } from './constants.js';
import { packLogs } from './log-packing.js';
import { nearestSurface } from './picking.js';
import { createSimulationVolume } from './simulation-volume.js';
import { sound } from './sound.js';
import { wood } from './wood.js';

const STORAGE_KEY = 'vibeplace-ignition-point';

function loadIgnitionPoint() {
  try {
    const point = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (Array.isArray(point) && point.length === 3 && point.every(Number.isFinite)) return point;
  } catch {
    // Storage may be blocked, use the default
  }
  return [-0.24, 0.41, -0.14];
}

function saveIgnitionPoint(point) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(point));
  } catch {
    // Storage may be blocked, the choice is then simply not remembered
  }
}

// State of the fire on the CPU: connects the wood physics with the burn simulation on the GPU.
// onLit and onBurnedDown report when the fire has caught or gone out by itself.
export function createFire(renderer, { onLit, onBurnedDown }) {
  const volume = createSimulationVolume();
  const assignSlots = createBurnSlots(renderer.writeCells);
  let ignitionPoint = loadIgnitionPoint();
  let lit = false;
  let woodChanged = false;
  let lastUpload = 0;
  let lastRefill = 0;

  const fire = {
    volume,
    ember: 0, // glow of logs and ember bed, 0 to 1.6
    burning: 0, // burning logs inside the firebox
    load: 0, // everything that burns and competes for air
    boost: 0, // extra ember glow after stirring
    burst: 0, // extra sparks
    settle: 0, // frames until the lighting may accumulate again
    quench: 0, // seconds left of extinguishing
    ignition: { time: 0, point: [0, 0, 0] },
    impulse: { point: [0, 0.42, -0.25], strength: 0 },
    awaitingIgnition: false,
    nodeCount: 0,
    solidsChanged: true,

    poke(point, strength = 1) {
      fire.impulse = { point, strength: 1.5 * strength };
      fire.boost = Math.min(1.4, fire.boost + 1.1 * strength);
      fire.burst = Math.max(fire.burst, 1.2 * strength);
      sound.poke(strength);
    },

    // Puts the fire out, stacks fresh wood if needed and waits for ignite()
    extinguish() {
      fire.awaitingIgnition = true;
      fire.ignition.time = 0;
      fire.quench = 0.9;
      renderer.writeCells(EMBER_BED, freshCells(0.2));
      lit = false;
      restock();
      sound.hiss();
    },

    // Lights the given point, or the last one used
    ignite(point) {
      if (point) {
        ignitionPoint = point;
        saveIgnitionPoint(point);
      }
      fire.awaitingIgnition = false;
      fire.ignition = { time: 2.6, point: nearestSurface(wood.list, ignitionPoint) || ignitionPoint };
      sound.match();
    },

    tidyUp() {
      wood.clear();
      woodChanged = true;
    },

    update(dt, time, frame) {
      updateWood(dt, time, frame);
      const { ignition } = fire;
      if (volume.update(dt, wood.list, ignition.time > 0 && ignition.point)) fire.solidsChanged = true;
      fire.quench -= dt;
      if (!fire.awaitingIgnition) ignition.time -= dt;
      if (fire.ember > 0.15 && !fire.awaitingIgnition && !lit) {
        lit = true;
        onLit();
      }
      if (lit && fire.ember < 0.012 && ignition.time < 0) {
        lit = false;
        onBurnedDown();
      }
      fire.boost *= Math.exp(-dt * 0.8);
      fire.burst = Math.max(0, fire.burst - dt * 2.2);
      fire.settle = Math.max(0, fire.settle - 1);
    },

    // Per-log averages from the GPU: fuel, temperature, burning share, maximum temperature
    applyStats(stats, frame) {
      let inside = 0;
      let outside = 0;
      for (const log of wood.list)
        if (log.slot >= 0 && log.born < frame - 1) {
          log.fuel = stats[log.slot * 4];
          log.hot = stats[log.slot * 4 + 2];
          log.warm = stats[log.slot * 4 + 3];
          if (wood.inside(log)) inside += log.hot * 0.55;
          else outside += log.hot * 0.55;
        }
      const total = stats[EMBER_BED * 4 + 2] * 0.8 + inside + outside;
      fire.burning += (inside - fire.burning) * 0.3;
      fire.ember += (Math.min(1.6, total) - fire.ember) * 0.3;
      fire.load += (total - fire.load) * 0.3;
    },
  };

  function restock() {
    const usable = wood.list.filter((log) => wood.inside(log) && log.fuel > 0.3).length;
    if (!wood.list.some(wood.inside)) wood.stack();
    else for (let i = usable; i < 3; i++) wood.add();
    woodChanged = true;
  }

  function updateWood(dt, time, frame) {
    const events = wood.update(dt);
    if (events.knock) sound.knock(events.knock);
    if (events.landed && fire.boost < 1 && fire.ember > 0.1) {
      const [x, y, z] = events.landed.a.map((v, i) => (v + events.landed.b[i]) / 2);
      fire.poke([x, Math.min(0.8, y), Math.min(-0.12, z)], 0.55);
    }
    if (events.gone) {
      fire.burst = 0.7;
      fire.boost += 0.4;
    }
    const supply = wood.list.filter((log) => log.fly || (wood.inside(log) && log.fuel > 0.2)).length;
    if (fire.burning > 0.25 && time - lastRefill > 1.5 && supply < 8) {
      lastRefill = time;
      wood.refill();
    }
    // Resting logs still shrink while they burn, so upload now and then even without motion
    const moved = events.moving || events.gone || woodChanged;
    const due = time - lastUpload > 0.25;
    if (moved || due || !fire.nodeCount) {
      assignSlots(wood.list, frame);
      const packed = packLogs(wood.list);
      renderer.writeLogs(packed);
      fire.nodeCount = packed.nodeCount;
      fire.solidsChanged = true;
      if (moved) fire.settle = 8;
      if (due) lastUpload = time;
      woodChanged = false;
    }
  }

  renderer.writeCells(EMBER_BED, freshCells(0.2));
  return fire;
}
