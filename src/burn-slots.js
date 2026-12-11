import { CELLS, MAX_LOGS } from './constants.js';
import { dot } from './vector.js';

// Fresh surface cells: temperature, fuel, moisture, char
export function freshCells(moisture, fuel = 1) {
  const cells = new Float32Array(CELLS * 4);
  for (let i = 0; i < CELLS; i++) cells.set([0, fuel, moisture * (0.7 + 0.6 * Math.random()), 0], i * 4);
  return cells;
}

// Keeps a reference direction perpendicular to the axis, so the burn pattern does not spin around the log
function updateReference(log) {
  const axis = log.b.map((v, i) => (v - log.a[i]) / log.L);
  const previous = log.ref || (Math.abs(axis[1]) < 0.8 ? [0, 1, 0] : [1, 0, 0]);
  const along = dot(previous, axis);
  const reference = previous.map((v, i) => v - axis[i] * along);
  const length = Math.hypot(...reference) || 1;
  log.ref = reference.map((v) => v / length);
}

// Gives every log a fixed slot on the GPU, so that the burn state sticks to its log
export function createBurnSlots(writeCells) {
  const free = Array.from({ length: MAX_LOGS }, (_, i) => MAX_LOGS - 1 - i);
  const owners = new Map();

  return function assignSlots(logs, frame) {
    const present = new Set(logs);
    for (const [log, slot] of owners)
      if (!present.has(log)) {
        owners.delete(log);
        free.push(slot);
      }
    for (const log of logs) {
      if (log.slot < 0) {
        log.slot = free.pop();
        log.born = frame;
        owners.set(log, log.slot);
        // Negative moisture: the wax in a firelighter
        writeCells(log.slot, log.firelighter ? freshCells(-9, 0.45) : freshCells(log.base ? 0.25 : 0.45));
      }
      updateReference(log);
    }
  };
}
