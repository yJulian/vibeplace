import { CELLS, GRID, MAX_LOGS, SPARKS } from '../constants.js';

const PRESSURE_ITERATIONS = 18;

// Flow, combustion, burning wood, light clusters and sparks
export function createSimulation(device, { bind }, passes, buffers) {
  const createVolume = (format) =>
    device
      .createTexture({
        size: GRID,
        dimension: '3d',
        format,
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING,
      })
      .createView();
  const pair = (create) => [create(), create()];
  const velocity = pair(() => createVolume('rgba16float'));
  const gas = pair(() => createVolume('rgba16float'));
  const pressure = pair(() => createVolume('r32float'));
  const divergence = createVolume('r32float');
  const curl = createVolume('rgba16float');
  const solids = createVolume('rgba16float');

  const { cells, previousCells, lights, sparks, stats } = buffers;
  const perGas = [0, 1].map((i) => ({
    advect: bind(passes.advect, velocity[0], gas[i], curl, solids, velocity[1], gas[1 - i], cells),
    burn: bind(passes.burn, gas[1 - i], previousCells, cells),
    lightSum: bind(passes.lightSum, gas[1 - i], lights),
  }));
  const groups = {
    solids: bind(passes.solids, solids),
    divergence: bind(passes.divergence, velocity[1], divergence),
    pressure: [0, 1].map((i) => bind(passes.pressure, pressure[i], divergence, pressure[1 - i])),
    project: bind(passes.project, velocity[1], pressure[0], velocity[0]),
    curl: bind(passes.curl, velocity[0], curl),
    lightResolve: bind(passes.lightResolve, lights),
    sparks: bind(passes.sparks, velocity[0], sparks, cells),
    logStats: bind(passes.logStats, cells, stats),
  };
  const perCell = GRID.map((v) => Math.ceil(v / 4));
  const perLightCell = GRID.map((v) => Math.ceil(v / 8));

  const simulation = {
    gas,
    currentGas: 0,

    // Moves the gas. Has to run before the previous burn state is copied for burnAndSolve
    advect(dispatch, solidsChanged) {
      if (solidsChanged) dispatch(passes.solids, groups.solids, ...perCell);
      dispatch(passes.advect, perGas[simulation.currentGas].advect, ...perCell);
    },

    burnAndSolve(dispatch, logCount, withStats) {
      const current = perGas[simulation.currentGas];
      dispatch(passes.burn, current.burn, CELLS / 64, logCount + 1);
      if (withStats) dispatch(passes.logStats, groups.logStats, Math.ceil((MAX_LOGS + 1) / 16));
      dispatch(passes.divergence, groups.divergence, ...perCell);
      for (let i = 0; i < PRESSURE_ITERATIONS; i++)
        dispatch(passes.pressure, groups.pressure[i & 1], ...perCell);
      dispatch(passes.project, groups.project, ...perCell);
      dispatch(passes.curl, groups.curl, ...perCell);
      dispatch(passes.lightSum, current.lightSum, ...perLightCell);
      dispatch(passes.lightResolve, groups.lightResolve, 1);
      dispatch(passes.sparks, groups.sparks, Math.ceil(SPARKS / 64));
      simulation.currentGas = 1 - simulation.currentGas;
    },
  };
  return simulation;
}
