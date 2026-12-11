// WGSL sources, assembled per pass. Bindings are declared by the pass builder.
import { MATERIALS } from '../scenes/materials.js';
import common from './common.wgsl?raw';
import geometry from './render/geometry.wgsl?raw';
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

const vector = (v) => `vec${v.length}f(${v.join()})`;

// Values that the scenes define in JavaScript and the shaders need as well
function sceneConstants({ fire }) {
  return [
    ...Object.entries(MATERIALS).map(([name, id]) => `const M_${name.toUpperCase()} = ${id}u;`),
    `const M_HEARTH = M_${fire.hearthMaterial.toUpperCase()}; // what the ember bed lies on`,
    `const HEARTH: f32 = ${fire.hearth}; // height of the ember bed`,
    `const BED_LO = ${vector(fire.bed.lo)};`,
    `const BED_SIZE = ${vector(fire.bed.size)};`,
    `const FIRE_CENTER = ${vector(fire.center)};`,
    `const ORIGIN = ${vector(fire.origin)}; // corner of the 6 m cube in which flames can light the scene`,
    `const OPEN_AIR = ${fire.openAir}; // flames may leave the simulation on every side`,
    `const FIRELIGHT: f32 = ${fire.lightGain}; // eyes adapt to the dark outdoors, where no walls return the light`,
    `const GAS: f32 = ${fire.gas}; // how much gas burning wood releases`,
    `const SPARK_DECAY: f32 = ${fire.sparkDecay};`,
    '',
  ].join('\n');
}

// A scene provides three WGSL modules:
// world: shell(), foliage(), sky(), atmosphere(), moonE(), sceneAlb() and SKY_FILL
// materials: sceneHgt() and sceneSurface()
// simulation: solid(), inFire(), draft(), sparkSource(), sparkForce() and confineSpark()
export function createShaders(scene) {
  const { world, materials: sceneMaterials, simulation } = scene.shaders;
  const traced = geometry + world;
  return {
    common: common + sceneConstants(scene),
    render: {
      gbuffer: traced + woodState + materials + sceneMaterials + gbuffer,
      lighting: traced + lighting,
      denoise,
      shade: fullscreen + traced + woodState + shade,
      taa: fullscreen + taa,
      flames: fullscreen + flames,
      sparks: renderSparks,
      composite: fullscreen + composite,
      bloomDown: fullscreen + bloomDown,
      bloomUp: fullscreen + bloomUp,
      output: fullscreen + output,
    },
    sim: {
      advect: simCommon + simulation + simAdvect,
      burn: simCommon + simBurn,
      logStats: simLogStats,
      solids: simCommon + simSolids,
      divergence: simCommon + simDivergence,
      pressure: simCommon + simPressureCommon + simPressure,
      project: simCommon + simPressureCommon + simProject,
      curl: simCommon + simCurl,
      lightSum: simCommon + simLightSum,
      lightResolve: simCommon + simLightResolve,
      sparks: simulation + simSparks,
    },
  };
}
