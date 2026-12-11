import { addBottle } from '../../bottle.js';
import { createCampfire } from '../campfire/index.js';
import { createGeometry } from '../geometry.js';
import { MATERIALS as M } from '../materials.js';
import ground from './ground.wgsl?raw';
import world from './world.wgsl?raw';

const TREES = 24;
const SECTORS = 10;

// Spruce: bare trunk with dead twigs below, rings of branches above
function plantTree({ group, cylinder, branches, random }, x, z) {
  const radius = 0.13 + 0.12 * random();
  const height = 9 + 5 * random();
  const lean = [x + 0.5 * (random() - 0.5), height, z + 0.5 * (random() - 0.5)];
  const firstBranches = 2.5 + 1.6 * random();
  const at = (y) => [x + ((lean[0] - x) * y) / height, y, z + ((lean[2] - z) * y) / height];
  group(() => {
    cylinder(M.bark, [x, -0.1, z], at(firstBranches + 1.5), radius);
    // Roots
    for (let i = 0; i < 4; i++) {
      const a = (i + random()) * 1.57;
      const reach = radius * (2.2 + random());
      const end = [x + Math.cos(a) * reach, -0.04, z + Math.sin(a) * reach];
      cylinder(
        M.bark,
        [x + Math.cos(a) * radius * 0.5, 0.16, z + Math.sin(a) * radius * 0.5],
        end,
        radius * 0.36,
      );
    }
    for (let i = 0; i < 7; i++) {
      const y = 1.1 + (firstBranches - 0.6) * random();
      const a = random() * 6.28;
      const reach = radius + 0.2 + 0.7 * random();
      const start = at(y);
      const end = [start[0] + Math.cos(a) * reach, y - 0.25 * reach, start[2] + Math.sin(a) * reach];
      cylinder(M.bark, start, end, 0.008 + 0.007 * random());
    }
  });
  group(() => {
    const rings = 9;
    for (let i = 0; i < rings; i++) {
      const k = i / rings;
      const spread = (1.75 + 0.3 * random()) * (1 - k) + 0.25;
      const y = firstBranches + (height - firstBranches) * k;
      branches(M.needles, at(y), ((height - firstBranches) / rings) * 1.55, spread, spread * 0.22);
    }
  });
}

function plantSapling({ group, branches, random }, x, z) {
  const height = 0.9 + 1.5 * random();
  group(() => {
    for (let i = 0; i < 5; i++) {
      const k = i / 5;
      const spread = height * 0.34 * (1 - k) + 0.04;
      branches(M.needles, [x, 0.04 + height * k, z], height * 0.36, spread, spread * 0.1);
    }
  });
}

export const forest = {
  id: 'forest',
  name: 'Forest',
  label: '3D campfire in a forest',
  overflowHint: 'Hold “Add wood” for a proper bonfire',

  build() {
    const geometry = createGeometry(4711);
    const { group, cluster, box, random } = geometry;
    const campfire = createCampfire(geometry);
    campfire.bench(1.2);
    campfire.bench(-1.15, 1.9, 1.7);
    campfire.stump(2.75);
    campfire.woodpile(-2.35, 2.2);

    // Things around the clearing, planted by direction so that rays can skip most of them
    const sectors = Array.from({ length: SECTORS }, () => []);
    const put = (angle, distance, create) => {
      const sector = Math.floor((angle / (2 * Math.PI) + 1) * SECTORS) % SECTORS;
      sectors[sector].push(() => create(Math.sin(angle) * distance, Math.cos(angle) * distance));
    };
    const trees = [];
    const isFree = (angle, distance, gap) =>
      trees.every(
        ([a, d]) =>
          Math.hypot(
            Math.sin(a) * d - Math.sin(angle) * distance,
            Math.cos(a) * d - Math.cos(angle) * distance,
          ) > gap,
      );
    for (let tries = 0; trees.length < TREES && tries < 2000; tries++) {
      const angle = random() * 2 * Math.PI;
      const distance = 5.7 + 6.5 * random() ** 1.3;
      if (!isFree(angle, distance, 2.1)) continue;
      trees.push([angle, distance]);
      put(angle, distance, (x, z) => plantTree(geometry, x, z));
    }
    for (let i = 0; i < 9; i++) {
      const angle = random() * 2 * Math.PI;
      const distance = 4.9 + 3.5 * random();
      if (isFree(angle, distance, 0.9)) put(angle, distance, (x, z) => plantSapling(geometry, x, z));
    }
    for (const [angle, distance, size] of [
      [0.75, 4.3, 0.5],
      [0.9, 4.9, 0.3],
      [-2.9, 4.6, 0.65],
      [-0.55, 4.7, 0.35],
    ])
      put(angle, distance, (x, z) =>
        group(() =>
          box(M.rock, [x, size * 0.25, z], [size, size * 0.6, size * 0.75], size * 0.45, random() * 3),
        ),
      );
    for (const sector of sectors) cluster(() => sector.forEach((create) => create()));

    const bottle = [1.02, 0, 0.98];
    addBottle(geometry, bottle);
    return campfire.finish({ geometry, bottle, world, ground, ambience: 'forest' });
  },
};
