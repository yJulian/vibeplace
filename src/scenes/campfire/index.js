import { clamp } from '../../vector.js';
import { MATERIALS as M } from '../materials.js';
import sharedMaterials from './materials.wgsl?raw';
import simulation from './simulation.wgsl?raw';
import sharedWorld from './world.wgsl?raw';

// Campfire with everything around it that outdoor scenes have in common. Directions are angles around the fire:
// 0 = towards the viewer's starting point, positive = to the right.

const RING = 0.56; // radius of the stone ring
const REACH = 2.75; // nothing rolls further away than this

const around = (angle, radius, y = 0) => [Math.sin(angle) * radius, y, Math.cos(angle) * radius];
const between = (lo, hi) => lo + (hi - lo) * Math.random();

const bounds = (center, radius, height) => ({
  lo: [center[0] - radius, 0, center[2] - radius],
  hi: [center[0] + radius, height, center[2] + radius],
});

export function createCampfire({ group, box, cylinder, ball, random }) {
  const rods = [];
  const boxes = [];
  const seats = [];
  const pile = [];

  group(() => {
    for (let i = 0; i < 14; i++) {
      const angle = ((i + 0.3 * random()) / 14) * 2 * Math.PI;
      const size = [0.085 + 0.03 * random(), 0.05 + 0.025 * random(), 0.06 + 0.02 * random()];
      const at = around(angle, RING + 0.03 * random(), size[1] * 0.75);
      box(M.rock, at, size, 0.048, angle + 0.4 * (random() - 0.5));
      const along = [Math.cos(angle) * 0.04, 0, -Math.sin(angle) * 0.04];
      rods.push([at.map((v, k) => v - along[k]), at.map((v, k) => v + along[k]), size[1] * 1.1]);
    }
  });
  group(() => {
    for (let i = 0; i < 52; i++) {
      const q = Math.sqrt(random());
      const r = 0.014 + 0.02 * random();
      ball(M.coal, around(random() * 2 * Math.PI, q * 0.31, r * 0.5 + 0.03 * (1 - q)), r);
    }
  });

  const seat = (name, center, eyeHeight, radius, height) =>
    seats.push({
      name,
      position: [center[0], eyeHeight, center[2]],
      target: [0, 0.3, 0],
      turn: Math.PI,
      bounds: bounds(center, radius, height),
    });

  return {
    seats,

    // A trunk lying across the direction of the fire
    bench(angle, radius = 1.85, length = 1.5) {
      const r = 0.19;
      const center = around(angle, radius, r - 0.02);
      const side = [(Math.cos(angle) * length) / 2, 0, (-Math.sin(angle) * length) / 2];
      const a = center.map((v, i) => v - side[i]);
      const b = center.map((v, i) => v + side[i]);
      group(() => cylinder(M.wood, a, b, r));
      rods.push([a, b, r]);
      seat('log', center, 1.04, 0.6, 0.4);
    },

    stump(angle, radius = 1.7) {
      const center = around(angle, radius);
      group(() => cylinder(M.wood, [center[0], -0.05, center[2]], [center[0], 0.42, center[2]], 0.21));
      rods.push([[center[0], 0, center[2]], [center[0], 0.22, center[2]], 0.21]);
      seat('stump', center, 1.1, 0.24, 0.45);
    },

    chair(angle, radius = 1.85, color = random()) {
      const center = around(angle, radius);
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      // Sideways, up, away from the fire
      const at = (x, y, z) => [center[0] + cos * x + sin * z, y, center[2] - sin * x + cos * z];
      group(() => {
        box(M.fabric, at(0, 0.4, 0), [0.25, 0.018, 0.23], 0.015, angle, color);
        box(M.fabric, at(0, 0.7, 0.24), [0.25, 0.22, 0.016], 0.014, angle, color);
        for (const s of [-1, 1]) {
          cylinder(M.iron, at(s * 0.27, 0, 0.26), at(s * 0.27, 0.95, 0.26), 0.011);
          cylinder(M.iron, at(s * 0.27, 0, -0.24), at(s * 0.27, 0.6, -0.24), 0.011);
          cylinder(M.iron, at(s * 0.27, 0.39, -0.24), at(s * 0.27, 0.39, 0.26), 0.011);
          box(M.oak, at(s * 0.27, 0.61, 0), [0.03, 0.012, 0.27], 0.008, angle);
        }
        cylinder(M.iron, at(-0.27, 0.03, -0.24), at(0.27, 0.39, -0.24), 0.008);
        cylinder(M.iron, at(0.27, 0.03, -0.24), at(-0.27, 0.39, -0.24), 0.008);
      });
      boxes.push([center[0], 0.21, center[2], 0.28, 0.21, 0.26, cos, sin]);
      seat('camp chair', center, 1.14, 0.36, 0.95);
    },

    // Firewood between two pairs of stakes, with the cut ends facing the fire
    woodpile(angle, radius = 2.2, columns = 7, rows = 5) {
      const center = around(angle, radius);
      const out = around(angle, 1);
      const side = [Math.cos(angle), 0, -Math.sin(angle)];
      const at = (x, y, z) => center.map((v, i) => v + side[i] * x + out[i] * z + (i === 1 ? y : 0));
      const width = columns * 0.066 + 0.02;
      group(() => {
        for (const s of [-1, 1])
          for (const z of [-0.12, 0.12]) {
            const stake = [at(s * width, 0, z), at(s * width, rows * 0.115 + 0.12, z)];
            cylinder(M.bark, ...stake, 0.018);
            rods.push([...stake, 0.018]);
          }
      });
      for (let row = 0; row < rows; row++)
        for (let i = 0; i < columns - (row % 2); i++) {
          const x = (i - (columns - 1) / 2 + 0.5 * (row % 2)) * 0.132;
          const y = 0.062 + row * 0.113;
          pile.push([
            at(x, y, -0.2 + 0.04 * random()),
            at(x, y, 0.2 + 0.04 * random()),
            0.055 + 0.008 * random(),
          ]);
        }
    },

    // Scene properties that depend on the campfire. more = what the scene adds or changes
    finish({ world, ground, ...more }) {
      return {
        seats,
        shaders: { world: world + sharedWorld, materials: sharedMaterials + ground, simulation },
        camera: {
          start: { yaw: -0.2, pitch: 0.16, distance: 3.6 },
          limits: {
            yaw: Infinity,
            minPitch: -0.08,
            maxPitch: 0.6,
            minDistance: 1.3,
            maxDistance: 3.9,
            minHeight: 0.3,
          },
          near: [0, 0.35, 0],
          far: [0, 0.72, 0],
        },
        physics: {
          rods,
          boxes,
          pile,
          collide(p, r, hit) {
            const distance = Math.hypot(p[0], p[2]);
            const over = distance + r - REACH;
            if (over > 0) hit(-p[0] / distance, 0, -p[2] / distance, over);
          },
          // Two layers crosswise and a lid
          base: [
            [[-0.31, 0.06, -0.14], [0.31, 0.06, -0.13], 0.056],
            [[-0.3, 0.058, 0.14], [0.31, 0.058, 0.13], 0.054],
            [[-0.15, 0.165, -0.27], [-0.14, 0.165, 0.27], 0.05],
            [[0.13, 0.165, -0.28], [0.15, 0.165, 0.27], 0.05],
            [[-0.26, 0.265, -0.06], [0.26, 0.265, 0.05], 0.046],
          ],
          holds: ([x, , z]) => Math.hypot(x, z) < 0.46,
          fillHeight: 0.55,
          spot(r) {
            const angle = between(0, 2 * Math.PI);
            const distance = 0.17 * Math.sqrt(Math.random());
            const x = Math.sin(angle) * distance;
            return { x, z: Math.cos(angle) * distance, angle: between(0, Math.PI), y: r };
          },
          overflow() {
            const angle = between(0, 2 * Math.PI);
            const [x, , z] = around(angle, between(0.1, 0.4));
            const speed = between(0, 0.6);
            return {
              x,
              z,
              angle: between(0, Math.PI),
              y: 0.3,
              vx: Math.sin(angle) * speed,
              vz: Math.cos(angle) * speed,
            };
          },
          ceiling: 2.6,
          flyHeight: () => Infinity,
          via: (to) => [to[0], 0.95, to[2]],
        },
        fire: {
          openAir: true,
          center: [0, 0.22, 0],
          front: Infinity,
          hearth: 0,
          hearthMaterial: 'ground',
          bed: { lo: [-0.34, -0.34], size: [0.68, 0.68] },
          origin: [-3, 0, -3],
          home: { lo: [-0.66, 0, -0.6], hi: [0.66, 1.55, 0.6] },
          room: { lo: [-2.95, 0, -2.95], hi: [2.95, 2.2, 2.95] },
          contains: ([x, , z]) => Math.hypot(x, z) < 0.42,
          defaultIgnition: [-0.02, 0.12, -0.07],
          sparkDecay: 0.42,
          lightGain: 2.4,
          gas: 1.9,
          pick(origin, direction) {
            // Where the ray passes the axis of the fire
            const t =
              -(origin[0] * direction[0] + origin[2] * direction[2]) /
              (direction[0] ** 2 + direction[2] ** 2);
            const [x, y, z] = origin.map((v, i) => v + direction[i] * t);
            const ground = -origin[1] / direction[1];
            const floor = origin.map((v, i) => v + direction[i] * ground);
            if (t > 0 && Math.hypot(x, z) < 0.42 && y > 0 && y < 0.95) return [x, clamp(y, 0.1, 0.45), z];
            return ground > 0 && Math.hypot(floor[0], floor[2]) < 0.45 ? [floor[0], 0.1, floor[2]] : null;
          },
        },
        solid: ([, y]) => y < 0,
        ...more,
      };
    },
  };
}
