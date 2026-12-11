import { addBottle } from '../../bottle.js';
import { createCampfire } from '../campfire/index.js';
import { createGeometry } from '../geometry.js';
import { MATERIALS as M } from '../materials.js';
import ground from './ground.wgsl?raw';
import world from './world.wgsl?raw';

export const meadow = {
  id: 'meadow',
  name: 'Meadow',
  label: '3D campfire on a meadow',
  overflowHint: 'Hold “Add wood” for a proper bonfire',

  build() {
    const geometry = createGeometry(90125);
    const { group, box, cylinder, tent, random } = geometry;
    const campfire = createCampfire(geometry);
    campfire.chair(1.05, 1.85, 0.2);
    campfire.chair(1.75, 1.9, 0.8);
    campfire.bench(-1.2, 1.85, 1.6);
    campfire.woodpile(-2.2, 2.2, 6, 4);

    // Tent with its poles and guy lines, the entrance towards the fire
    group(() => {
      const angle = 2.75;
      const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
      const at = (x, y, z) => [sin * 5.4 + cos * x + sin * z, y, cos * 5.4 - sin * x + cos * z];
      tent(M.canvas, at(0, 0, 0), [1.05, 1.45, 1.25], angle);
      for (const s of [-1, 1]) {
        cylinder(M.oak, at(0, 0, s * 1.27), at(0, 1.5, s * 1.27), 0.017);
        cylinder(M.fabric, at(0, 1.46, s * 1.27), at(0, 0, s * 2.1), 0.004);
      }
    });
    for (let i = 0; i < 7; i++)
      group(() => {
        const angle = random() * 2 * Math.PI;
        const distance = 4.6 + 7 * random();
        const size = 0.12 + 0.3 * random() ** 2;
        const at = [Math.sin(angle) * distance, size * 0.2, Math.cos(angle) * distance];
        box(M.rock, at, [size, size * 0.6, size * 0.8], size * 0.42, random() * 3);
      });

    const bottle = [1.12, 0, 1.18];
    addBottle(geometry, bottle);
    return campfire.finish({ geometry, bottle, world, ground, ambience: 'meadow' });
  },
};
