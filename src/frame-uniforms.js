import { UNIFORM_FLOATS } from './gpu/shared-resources.js';
import { sub } from './vector.js';

const JITTER_LENGTH = 16;

// Low-discrepancy sequence for the sub-pixel jitter
function halton(index, base) {
  let fraction = 1;
  let result = 0;
  while (index) {
    fraction /= base;
    result += fraction * (index % base);
    index = Math.floor(index / base);
  }
  return result;
}

// How many samples the lighting may accumulate: few while things move, many at rest
function maxSamples(historyLost, settling, cameraMoving) {
  if (historyLost) return 0;
  if (settling) return 7;
  return cameraMoving ? 48 : 320;
}

// Fills the Frame struct of shaders/common.wgsl, including last frame's values for reprojection
export function createFrameUniforms() {
  const data = new Float32Array(UNIFORM_FLOATS);
  let previousCamera = null;
  let previousVolume = null;
  let previousJitter = [0, 0];

  return function pack({
    view,
    cameraMoving,
    fire,
    bottle,
    flames,
    settings,
    width,
    height,
    time,
    dt,
    frame,
    historyLost,
  }) {
    const { position, right, up, forward } = view;
    const camera = [...position, 0, ...right, 0, ...up, 0, ...forward, 0];
    const step = (frame % JITTER_LENGTH) + 1;
    const jitter = [halton(step, 2) - 0.5, halton(step, 3) - 0.5];
    const sparkRate =
      (0.05 + 0.42 * flames) * Math.min(1.5, fire.ember * 1.6) + fire.burst * 9 * Math.min(1, fire.ember * 4);
    const airPerLog = 1.25 / (1 + 0.72 * Math.max(0, fire.load - 0.5) ** 0.42);
    const { ignition, impulse, volume } = fire;
    const extinguishing = fire.quench > 0;
    const ignitionStrength = ignition.time > 0 && !extinguishing ? Math.min(1, ignition.time * 2) : 0;
    const bounds = [...volume.lo, 0, ...sub(volume.hi, volume.lo), 0];

    data.set([
      ...camera,
      ...(previousCamera ?? camera),
      ...[width, height, 1 / width, 1 / height],
      ...jitter,
      ...previousJitter,
      ...[time, dt, historyLost ? 0 : frame + 2, maxSamples(historyLost, fire.settle, cameraMoving)],
      ...[flames, settings.draft, sparkRate, settings.moonlight],
      ...[...impulse.point, impulse.strength],
      ...[fire.nodeCount, view.tan, width / height, fire.boost],
      ...[fire.wood.list.length, fire.ember, extinguishing ? 1 : 0, airPerLog],
      ...[...ignition.point, ignitionStrength],
      ...bounds,
      ...(previousVolume ?? bounds),
      ...[...bottle.target, bottle.flow],
      ...[...bottle.mouth, 0],
    ]);
    data[3] = fire.burning; // fourth component of the camera position
    previousCamera = camera;
    previousVolume = bounds;
    previousJitter = jitter;
    return data;
  };
}
