import { renderShaders, simShaders } from '../shaders/index.js';

const keepAlpha = { srcFactor: 'zero', dstFactor: 'one' };
const ADD = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: keepAlpha };
const ADD_WEIGHTED = { color: { srcFactor: 'src-alpha', dstFactor: 'one' }, alpha: keepAlpha };

export function createRenderPasses({ compute, render }, canvasFormat) {
  const s = renderShaders;
  const transport = { hA: 'texture', hB: 'texture', hC: 'texture' };
  const outTransport = { oA: 'outTexture', oB: 'outTexture', oC: 'outTexture' };
  return {
    gbuffer: compute('gbuffer', { outG: 'outTextureUint', st: 'vectors' }, s.gbuffer),
    lighting: compute(
      'lighting',
      { gb0: 'textureUint', gb1: 'textureUint', ...transport, ...outTransport, lights: 'lights' },
      s.lighting,
    ),
    denoise: compute('denoise', { gb0: 'textureUint', ...transport, ...outTransport }, s.denoise),
    shade: render(
      'shade',
      {
        gb0: 'textureUint',
        fA: 'texture',
        fB: 'texture',
        fC: 'texture',
        sca: 'volume',
        lights: 'lights',
        st: 'vectors',
      },
      s.shade,
    ),
    taa: render('taa', { gb0: 'textureUint', litT: 'texture', hist: 'texture' }, s.taa),
    flames: render('flames', { gb0: 'textureUint', sca: 'volume' }, s.flames),
    sparks: render('sparks', { gb0: 'textureUint', parts: 'sparks' }, s.sparks, {
      vertexBindings: true,
      blend: ADD,
      topology: 'triangle-strip',
    }),
    composite: render('composite', { surfT: 'texture', fireT: 'texture', sca: 'volume' }, s.composite),
    bloomDown: render('bloom-down', { src: 'texture' }, s.bloomDown),
    bloomUp: render('bloom-up', { src: 'texture' }, s.bloomUp, { blend: ADD_WEIGHTED }),
    output: render('output', { hdrT: 'texture', bloomT: 'texture' }, s.output, { format: canvasFormat }),
  };
}

export function createSimPasses({ compute }) {
  const s = simShaders;
  return {
    advect: compute(
      'advect',
      {
        vel: 'volume',
        sca: 'volume',
        curl: 'volume',
        sol: 'volume',
        oV: 'outVolume',
        oS: 'outVolume',
        st: 'vectors',
      },
      s.advect,
    ),
    burn: compute('burn', { sca: 'volume', old: 'vectors', st: 'outVectors' }, s.burn),
    logStats: compute('log-stats', { st: 'vectors', stat: 'outVectors' }, s.logStats),
    solids: compute('solids', { oV: 'outVolume' }, s.solids),
    divergence: compute('divergence', { vel: 'volume', oD: 'outVolumeR32' }, s.divergence),
    pressure: compute('pressure', { pre: 'volumeR32', dvg: 'volumeR32', oP: 'outVolumeR32' }, s.pressure),
    project: compute('project', { vel: 'volume', pre: 'volumeR32', oV: 'outVolume' }, s.project),
    curl: compute('curl', { vel: 'volume', oV: 'outVolume' }, s.curl),
    lightSum: compute('light-sum', { sca: 'volume', L: 'outLights' }, s.lightSum),
    lightResolve: compute('light-resolve', { L: 'outLights' }, s.lightResolve),
    sparks: compute('spark-motion', { vel: 'volume', parts: 'outSparks', st: 'vectors' }, s.sparks),
  };
}
