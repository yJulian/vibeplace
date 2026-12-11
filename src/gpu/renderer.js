import { CELLS, SPARKS } from '../constants.js';
import { packGroup } from '../scenes/geometry.js';
import { createShaders } from '../shaders/index.js';
import { createPassBuilder } from './pass-builder.js';
import { createRenderPasses, createSimPasses } from './passes.js';
import { createRenderTargets } from './render-targets.js';
import { createSharedResources } from './shared-resources.js';
import { createSimulation } from './simulation.js';

const MAX_PIXELS = 2.1e6;
const STATS_INTERVAL = 8; // frames

export async function createRenderer(device, canvas, scene) {
  const { queue } = device;
  const context = canvas.getContext('webgpu');
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: 'opaque' });

  const shared = createSharedResources(device, scene);
  const { buffers } = shared;
  const shaders = createShaders(scene);
  const builder = createPassBuilder(device, shared.layout, shaders.common);
  const passes = createRenderPasses(builder, shaders.render, format);
  const simPasses = createSimPasses(builder, shaders.sim);
  await builder.ready();

  const simulation = createSimulation(device, builder, simPasses, buffers);
  let targets = null;
  let readingStats = false;
  let framesInFlight = 0;

  function beginCompute(encoder) {
    const pass = encoder.beginComputePass();
    pass.setBindGroup(0, shared.bindGroup);
    const dispatch = ({ pipeline }, group, x, y = 1, z = 1) => {
      pass.setPipeline(pipeline);
      pass.setBindGroup(1, group);
      pass.dispatchWorkgroups(x, y, z);
    };
    return { dispatch, end: () => pass.end() };
  }

  // Full-screen pass; extra can draw more into the same target
  function draw(encoder, { pipeline }, group, view, { loadOp = 'clear', extra } = {}) {
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view, loadOp, storeOp: 'store', clearValue: [0, 0, 0, 1] }],
    });
    pass.setBindGroup(0, shared.bindGroup);
    pass.setPipeline(pipeline);
    pass.setBindGroup(1, group);
    pass.draw(3);
    extra?.(pass);
    pass.end();
  }

  function drawFrame(encoder, phase) {
    const { views, groups } = targets;
    const gas = simulation.currentGas;
    draw(encoder, passes.shade, groups.shade[phase][gas], views.lit);
    draw(encoder, passes.taa, groups.taa[phase], views.taa[phase]);
    draw(encoder, passes.flames, groups.flames[phase][gas], views.flames, {
      extra(pass) {
        pass.setPipeline(passes.sparks.pipeline);
        pass.setBindGroup(1, groups.sparks[phase]);
        pass.draw(4, SPARKS);
      },
    });
    draw(encoder, passes.composite, groups.composite[phase][gas], views.hdr);
    views.bloom.forEach((view, i) => draw(encoder, passes.bloomDown, groups.bloomDown[i], view));
    for (let i = views.bloom.length - 1; i > 0; i--)
      draw(encoder, passes.bloomUp, groups.bloomUp[i], views.bloom[i - 1], { loadOp: 'load' });
    draw(encoder, passes.output, groups.output, context.getCurrentTexture().createView());
  }

  function readStats(onStats) {
    readingStats = true;
    buffers.statsReadback.mapAsync(GPUMapMode.READ).then(
      () => {
        onStats(new Float32Array(buffers.statsReadback.getMappedRange()));
        buffers.statsReadback.unmap();
        readingStats = false;
      },
      // Only fails when the device was lost, which is reported separately
      () => {},
    );
  }

  const renderer = {
    width: 0,
    height: 0,

    // True while the GPU is too far behind to accept another frame
    get busy() {
      return framesInFlight > 1;
    },

    // Adapts to the canvas size. Returns whether the history of previous frames was lost
    resize(quality) {
      const ratio = Math.min(devicePixelRatio || 1, 2);
      const canvasWidth = Math.max(2, Math.round(canvas.clientWidth * ratio));
      const canvasHeight = Math.max(2, Math.round(canvas.clientHeight * ratio));
      if (canvas.width !== canvasWidth || canvas.height !== canvasHeight) {
        canvas.width = canvasWidth;
        canvas.height = canvasHeight;
      }
      const scale = Math.min(1, Math.sqrt(MAX_PIXELS / (canvasWidth * canvasHeight))) * quality;
      const width = Math.max(64, Math.round(canvasWidth * scale));
      const height = Math.max(64, Math.round(canvasHeight * scale));
      if (width === renderer.width && height === renderer.height) return false;
      targets?.destroy();
      targets = createRenderTargets(device, builder, passes, buffers, simulation.gas, width, height);
      renderer.width = width;
      renderer.height = height;
      return true;
    },

    writeUniforms: (data) => queue.writeBuffer(buffers.uniforms, 0, data),
    writeCells: (slot, data) => queue.writeBuffer(buffers.cells, slot * CELLS * 16, data),
    writeLogs({ logData, nodeData }) {
      queue.writeBuffer(buffers.logs, 0, logData);
      queue.writeBuffer(buffers.nodes, 0, nodeData);
    },

    // Replaces one group of primitives, for things that move
    writeGroup(index, start, prims) {
      queue.writeBuffer(buffers.primitives, start * 48, new Float32Array(prims.flatMap((p) => p.d)));
      queue.writeBuffer(buffers.primitiveGroups, index * 32, new Float32Array(packGroup(prims, start)));
    },

    // Simulates and draws one frame. onStats receives per-log averages every few frames
    render({ frame, logCount, solidsChanged, onStats }) {
      const phase = frame & 1;
      const withStats = !readingStats && frame % STATS_INTERVAL === 0;
      const encoder = device.createCommandEncoder();

      let compute = beginCompute(encoder);
      simulation.advect(compute.dispatch, solidsChanged);
      compute.end();
      encoder.copyBufferToBuffer(buffers.cells, 0, buffers.previousCells, 0, buffers.cells.size);

      compute = beginCompute(encoder);
      simulation.burnAndSolve(compute.dispatch, logCount, withStats);
      const { groups } = targets;
      const tiles = [Math.ceil(renderer.width / 8), Math.ceil(renderer.height / 8)];
      compute.dispatch(passes.gbuffer, groups.gbuffer[phase], ...tiles);
      compute.dispatch(passes.lighting, groups.lighting[phase], ...tiles);
      compute.dispatch(passes.denoise, groups.denoise[phase], ...tiles);
      compute.end();
      if (withStats)
        encoder.copyBufferToBuffer(buffers.stats, 0, buffers.statsReadback, 0, buffers.stats.size);

      drawFrame(encoder, phase);

      framesInFlight++;
      queue.submit([encoder.finish()]);
      if (withStats) readStats(onStats);
      queue.onSubmittedWorkDone().then(
        () => framesInFlight--,
        () => {},
      );
    },
  };
  return renderer;
}
