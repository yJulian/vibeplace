import { MAX_LOGS } from './constants.js';

// Log and BVH node layout as declared in shaders/common.wgsl
const logData = new Float32Array(MAX_LOGS * 16);
const nodeData = new Float32Array(MAX_LOGS * 16);

// Capsules become cylinders that reach a little beyond the ends, so touching logs look connected
function toCylinder(log) {
  const extension = log.b.map((v, i) => ((v - log.a[i]) / log.L) * log.r * 0.75);
  const a = log.a.map((v, i) => v - extension[i]);
  const b = log.b.map((v, i) => v + extension[i]);
  const margin = log.r * 1.08 + 0.007;
  return {
    log,
    a,
    b,
    lo: a.map((v, i) => Math.min(v, b[i]) - margin),
    hi: a.map((v, i) => Math.max(v, b[i]) + margin),
    center: a.map((v, i) => v + b[i]),
  };
}

// Sorts the logs into a pre-order BVH with skip links
export function packLogs(logs) {
  let logCount = 0;
  let nodeCount = 0;

  function build(items) {
    const node = nodeCount++;
    const lo = [9, 9, 9];
    const hi = [-9, -9, -9];
    const centerLo = [99, 99, 99];
    const centerHi = [-99, -99, -99];
    for (const item of items)
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], item.lo[k]);
        hi[k] = Math.max(hi[k], item.hi[k]);
        centerLo[k] = Math.min(centerLo[k], item.center[k]);
        centerHi[k] = Math.max(centerHi[k], item.center[k]);
      }
    let leaf = -1;
    if (items.length <= 3) {
      leaf = logCount * 8 + items.length;
      for (const { log, a, b } of items)
        logData.set(
          [...a, log.r, ...b, 0, log.seed, log.firelighter ? 1 : 0, 0, 0, ...log.ref, log.slot],
          16 * logCount++,
        );
    } else {
      const extent = centerHi.map((v, k) => v - centerLo[k]);
      const axis = extent.indexOf(Math.max(...extent));
      items.sort((p, q) => p.center[axis] - q.center[axis]);
      const half = items.length >> 1;
      build(items.slice(0, half));
      build(items.slice(half));
    }
    nodeData.set([...lo, leaf, ...hi, nodeCount], node * 8);
  }

  build(logs.map(toCylinder));
  return {
    logData: logData.subarray(0, logCount * 16),
    nodeData: nodeData.subarray(0, nodeCount * 8),
    nodeCount,
  };
}
