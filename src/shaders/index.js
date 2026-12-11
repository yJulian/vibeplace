// WGSL sources, assembled per pass. Bindings are declared by the pass builder.
import common from './common.wgsl?raw';
import scene from './render/scene.wgsl?raw';
import woodState from './render/wood-state.wgsl?raw';
import materials from './render/materials.wgsl?raw';
import gbuffer from './render/gbuffer.wgsl?raw';
import lighting from './render/lighting.wgsl?raw';
import denoise from './render/denoise.wgsl?raw';
import fullscreen from './render/fullscreen.wgsl?raw';
import shade from './render/shade.wgsl?raw';
import taa from './render/taa.wgsl?raw';
import flames from './render/flames.wgsl?raw';
import renderSparks from './render/sparks.wgsl?raw';
import composite from './render/composite.wgsl?raw';
import bloomDown from './render/bloom-down.wgsl?raw';
import bloomUp from './render/bloom-up.wgsl?raw';
import output from './render/output.wgsl?raw';
import simCommon from './sim/common.wgsl?raw';
import simAdvect from './sim/advect.wgsl?raw';
import simSolids from './sim/solids.wgsl?raw';
import simBurn from './sim/burn.wgsl?raw';
import simLogStats from './sim/log-stats.wgsl?raw';
import simDivergence from './sim/divergence.wgsl?raw';
import simPressureCommon from './sim/pressure-common.wgsl?raw';
import simPressure from './sim/pressure.wgsl?raw';
import simProject from './sim/project.wgsl?raw';
import simCurl from './sim/curl.wgsl?raw';
import simLightSum from './sim/light-sum.wgsl?raw';
import simLightResolve from './sim/light-resolve.wgsl?raw';
import simSparks from './sim/sparks.wgsl?raw';

export { common };

export const renderShaders = {
  gbuffer: scene + woodState + materials + gbuffer,
  lighting: scene + lighting,
  denoise,
  shade: fullscreen + scene + woodState + shade,
  taa: fullscreen + taa,
  flames: fullscreen + flames,
  sparks: renderSparks,
  composite: fullscreen + composite,
  bloomDown: fullscreen + bloomDown,
  bloomUp: fullscreen + bloomUp,
  output: fullscreen + output,
};

export const simShaders = {
  advect: simCommon + simAdvect,
  burn: simCommon + simBurn,
  logStats: simLogStats,
  solids: simCommon + simSolids,
  divergence: simCommon + simDivergence,
  pressure: simCommon + simPressureCommon + simPressure,
  project: simCommon + simPressureCommon + simProject,
  curl: simCommon + simCurl,
  lightSum: simCommon + simLightSum,
  lightResolve: simCommon + simLightResolve,
  sparks: simSparks,
};
