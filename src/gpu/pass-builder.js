import { common } from '../shaders/index.js';

const { COMPUTE, FRAGMENT, VERTEX } = GPUShaderStage;

const lights = (u32) =>
  `struct Lights{I:vec4f,P:array<vec4f,4>,acc:array<${u32},16>,smp:array<${u32},128>}\n`;
const PART = 'struct Part{p:vec4f,v:vec4f}\n';

// Binding types: WGSL declaration, layout entry and the struct it needs
const TYPES = {
  texture: ['var $:texture_2d<f32>;', { texture: {} }],
  textureUint: ['var $:texture_2d<u32>;', { texture: { sampleType: 'uint' } }],
  volume: ['var $:texture_3d<f32>;', { texture: { viewDimension: '3d' } }],
  volumeR32: [
    'var $:texture_3d<f32>;',
    { texture: { viewDimension: '3d', sampleType: 'unfilterable-float' } },
  ],
  outTexture: ['var $:texture_storage_2d<rgba16float,write>;', { storageTexture: { format: 'rgba16float' } }],
  outTextureUint: [
    'var $:texture_storage_2d<rgba32uint,write>;',
    { storageTexture: { format: 'rgba32uint' } },
  ],
  outVolume: [
    'var $:texture_storage_3d<rgba16float,write>;',
    { storageTexture: { format: 'rgba16float', viewDimension: '3d' } },
  ],
  outVolumeR32: [
    'var $:texture_storage_3d<r32float,write>;',
    { storageTexture: { format: 'r32float', viewDimension: '3d' } },
  ],
  lights: ['var<storage,read> $:Lights;', { buffer: { type: 'read-only-storage' } }, lights('u32')],
  outLights: ['var<storage,read_write> $:Lights;', { buffer: { type: 'storage' } }, lights('atomic<u32>')],
  vectors: ['var<storage,read> $:array<vec4f>;', { buffer: { type: 'read-only-storage' } }],
  outVectors: ['var<storage,read_write> $:array<vec4f>;', { buffer: { type: 'storage' } }],
  sparks: ['var<storage,read> $:array<Part>;', { buffer: { type: 'read-only-storage' } }, PART],
  outSparks: ['var<storage,read_write> $:array<Part>;', { buffer: { type: 'storage' } }, PART],
};

// Builds pipelines from a compact binding list such as { vel: 'volume', oV: 'outVolume' },
// which yields both the bind group layout and the WGSL declarations of group 1.
export function createPassBuilder(device, sharedLayout) {
  const pending = [];

  function prepare(name, bindings, code, visibility) {
    const entries = Object.entries(bindings);
    const layout = device.createBindGroupLayout({
      label: name,
      entries: entries.map(([, type], binding) => ({
        binding,
        // Integer textures are only ever read in the fragment stage of render passes
        visibility: type === 'textureUint' && visibility !== COMPUTE ? FRAGMENT : visibility,
        ...TYPES[type][1],
      })),
    });
    const structs = new Set(entries.map(([, type]) => TYPES[type][2] ?? ''));
    const declarations = entries.map(
      ([variable, type], i) => `@group(1) @binding(${i}) ${TYPES[type][0].replace('$', variable)}\n`,
    );
    const module = device.createShaderModule({
      label: name,
      code: common + [...structs, ...declarations].join('') + code,
    });
    module.getCompilationInfo().then(({ messages }) => {
      for (const m of messages) if (m.type === 'error') console.error(name, m.lineNum, m.message);
    });
    const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [sharedLayout, layout] });
    return { pass: { name, layout, pipeline: null }, module, pipelineLayout };
  }

  function finish(pass, pipeline) {
    pending.push(pipeline.then((p) => (pass.pipeline = p)));
    return pass;
  }

  return {
    compute(name, bindings, code) {
      const { pass, module, pipelineLayout } = prepare(name, bindings, code, COMPUTE);
      return finish(
        pass,
        device.createComputePipelineAsync({
          label: name,
          layout: pipelineLayout,
          compute: { module, entryPoint: 'main' },
        }),
      );
    },

    render(name, bindings, code, options = {}) {
      const { format = 'rgba16float', blend, topology = 'triangle-list', vertexBindings = false } = options;
      const visibility = vertexBindings ? VERTEX | FRAGMENT : FRAGMENT;
      const { pass, module, pipelineLayout } = prepare(name, bindings, code, visibility);
      return finish(
        pass,
        device.createRenderPipelineAsync({
          label: name,
          layout: pipelineLayout,
          vertex: { module, entryPoint: 'vs' },
          fragment: { module, entryPoint: 'fs', targets: [{ format, blend }] },
          primitive: { topology },
        }),
      );
    },

    // Resources in the order of the pass's binding list
    bind: (pass, ...resources) =>
      device.createBindGroup({
        label: pass.name,
        layout: pass.layout,
        entries: resources.map((r, binding) => ({
          binding,
          resource: r instanceof GPUBuffer ? { buffer: r } : r,
        })),
      }),

    ready: () => Promise.all(pending),
  };
}
