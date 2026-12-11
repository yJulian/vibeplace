import { addBottle } from '../../bottle.js';
import { clamp } from '../../vector.js';
import { createGeometry } from '../geometry.js';
import { furnish } from './furniture.js';
import { physics } from './physics.js';
import materials from './materials.wgsl?raw';
import simulation from './simulation.wgsl?raw';
import world from './world.wgsl?raw';

export const fireplace = {
  id: 'fireplace',
  name: 'Fireplace',
  label: '3D fireplace',
  overflowHint: 'Hold “Add wood” until the fireplace overflows',

  build() {
    const geometry = createGeometry(20261);
    const pile = furnish(geometry);
    const bottle = [-1.14, 0.22, 0.3];
    addBottle(geometry, bottle);
    return {
      geometry,
      bottle,
      shaders: { world, materials, simulation },
      physics: { ...physics, pile },
      ambience: null,
      camera: {
        start: { yaw: -0.16, pitch: 0.085, distance: 3.5 },
        limits: {
          yaw: 0.72,
          minPitch: -0.1,
          maxPitch: 0.62,
          minDistance: 1,
          maxDistance: 3.9,
          minHeight: 0.12,
        },
        near: [0, 0.6, -0.12],
        far: [0, 0.8, 0],
      },
      seats: [
        {
          name: 'armchair',
          position: [1.97, 1.13, 1.37],
          target: [0, 0.62, -0.1],
          turn: 1.7,
          bounds: { lo: [1.5, 0.05, 0.9], hi: [2.6, 1.08, 2] },
        },
      ],
      fire: {
        openAir: false,
        center: [0, 0.42, -0.25],
        front: -0.12, // nothing stirs the gas in front of this z
        hearth: 0.22,
        hearthMaterial: 'fbox',
        bed: { lo: [-0.4, -0.47], size: [0.8, 0.34] },
        origin: [-3, 0, -1],
        home: { lo: [-0.63, 0.22, -0.62], hi: [0.63, 1.26, 0.12] },
        room: { lo: [-2.89, 0, -0.62], hi: [2.89, 1.9, 4.2] },
        contains: ([x, , z]) => z < -0.02 && Math.abs(x) < 0.62,
        defaultIgnition: [-0.24, 0.41, -0.14],
        sparkDecay: 1,
        lightGain: 1,
        gas: 1,
        // Where a ray crosses the fire, or null if it misses the firebox
        pick(origin, direction) {
          const t = (-0.22 - origin[2]) / direction[2];
          const [x, y] = origin.map((v, i) => v + direction[i] * t);
          const hit = t > 0 && Math.abs(x) < 0.56 && y > 0.2 && y < 1;
          return hit ? [x, clamp(y, 0.28, 0.62), -0.25] : null;
        },
      },
      // What hides wood from the pointer
      solid([x, y, z]) {
        const ax = Math.abs(x);
        return (
          y < 0 ||
          ax > 2.9 ||
          z < -0.62 ||
          (y < 0.215 && ax < 1.32 && z < 0.6) ||
          (z < 0 && ax < 1.25 && (ax > 0.62 || Math.hypot(x, y + 0.261) > 1.281)) ||
          (z < -0.45 && ax > 1.25)
        );
      },
    };
  },
};
