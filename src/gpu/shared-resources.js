import { CELLS, MAX_LOGS, SPARKS } from '../constants.js';

export const UNIFORM_FLOATS = 88;
const NOISE_SIZE = 32;

function createNoise(device, random) {
  const size = [NOISE_SIZE, NOISE_SIZE, NOISE_SIZE];
  const texture = device.createTexture({
    size,
    dimension: '3d',
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  device.queue.writeTexture(
    { texture },
    new Uint8Array(NOISE_SIZE ** 3 * 4).map(() => random() * 256),
    { bytesPerRow: NOISE_SIZE * 4, rowsPerImage: NOISE_SIZE },
    size,
  );
  return texture.createView();
}

// Buffers of the whole app and bind group 0, which every pass shares (see shaders/common.wgsl)
export function createSharedResources(device, scene) {
  const { prims, groups, random } = scene.geometry;
  const { UNIFORM, STORAGE, COPY_SRC, COPY_DST, MAP_READ } = GPUBufferUsage;
  const createBuffer = (data, usage) => {
    const buffer = device.createBuffer({ size: data.byteLength, usage: usage | COPY_DST });
    device.queue.writeBuffer(buffer, 0, data);
    return buffer;
  };
  const uniforms = createBuffer(new Float32Array(UNIFORM_FLOATS), UNIFORM);
  const primitives = createBuffer(new Float32Array(prims.flatMap((p) => p.d)), STORAGE);
  const primitiveGroups = createBuffer(new Float32Array(groups.flat()), STORAGE);
  // Intensities, initial positions of the four light clusters, then accumulators and samples
  const lightData = new Float32Array(4 + 4 * 4 + 16 + 128);
  const [x, y, z] = scene.fire.center;
  lightData.set([x - 0.2, y + 0.08, z + 0.05, 0, x + 0.2, y + 0.08, z + 0.05, 0], 4);
  lightData.set([x, y + 0.08, z - 0.05, 0, x, y + 0.33, z - 0.05, 0], 12);
  const lights = createBuffer(lightData, STORAGE);
  const sparks = createBuffer(new Float32Array(SPARKS * 8), STORAGE);
  const noise = createNoise(device, random);

  const logs = createBuffer(new Float32Array(MAX_LOGS * 16), STORAGE);
  const nodes = createBuffer(new Float32Array(MAX_LOGS * 16), STORAGE);
  const cellData = new Float32Array((MAX_LOGS + 1) * CELLS * 4);
  const cells = createBuffer(cellData, STORAGE | COPY_SRC);
  const previousCells = createBuffer(cellData, STORAGE);
  const stats = createBuffer(new Float32Array((MAX_LOGS + 1) * 4), STORAGE | COPY_SRC);
  const statsReadback = device.createBuffer({ size: stats.size, usage: MAP_READ | COPY_DST });

  const { COMPUTE, FRAGMENT, VERTEX } = GPUShaderStage;
  const visibility = COMPUTE | FRAGMENT;
  const storage = { type: 'read-only-storage' };
  const layout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: visibility | VERTEX, buffer: { type: 'uniform' } },
      { binding: 1, visibility, buffer: storage },
      { binding: 2, visibility, buffer: storage },
      { binding: 3, visibility, texture: { viewDimension: '3d' } },
      { binding: 4, visibility, sampler: {} },
      { binding: 5, visibility, sampler: {} },
      { binding: 6, visibility, buffer: storage },
      { binding: 7, visibility, buffer: storage },
    ],
  });
  const createSampler = (mode) =>
    device.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      addressModeU: mode,
      addressModeV: mode,
      addressModeW: mode,
    });
  const bindGroup = device.createBindGroup({
    layout,
    entries: [
      { buffer: uniforms },
      { buffer: primitives },
      { buffer: primitiveGroups },
      noise,
      createSampler('repeat'),
      createSampler('clamp-to-edge'),
      { buffer: logs },
      { buffer: nodes },
    ].map((resource, binding) => ({ binding, resource })),
  });

  return {
    layout,
    bindGroup,
    buffers: {
      uniforms,
      primitives,
      primitiveGroups,
      lights,
      sparks,
      logs,
      nodes,
      cells,
      previousCells,
      stats,
      statsReadback,
    },
  };
}
