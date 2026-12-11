import { packCylinder } from './scenes/geometry.js';
import { MATERIALS as M } from './scenes/materials.js';

const HEIGHT_ABOVE_TARGET = 0.3;
const PARTS = 3;

const unit = (v) => {
  const length = Math.hypot(...v);
  return v.map((x) => x / length);
};

// Cylinders of a bottle that stands at base and points along axis
function build(base, axis) {
  const at = (h) => base.map((v, i) => v + axis[i] * h);
  return [
    packCylinder(M.glass, at(0), at(0.17), 0.036, 0.2),
    packCylinder(M.glass, at(0.17), at(0.225), 0.014, 0.2),
    packCylinder(M.brass, at(0.05), at(0.12), 0.0366, 0.5), // label
  ];
}

// Adds the standing bottle to the geometry of a scene, as its last group
export function addBottle({ prims, group }, position) {
  group(() => prims.push(...build(position, [0, 1, 0])));
}

// The bottle of spirit: waits at its place, or floats over the fire and pours
export function createBottle(scene, renderer) {
  const { prims, groups } = scene.geometry;
  const home = { base: scene.bottle, axis: [0, 1, 0] };
  let base = [...home.base];
  let axis = [...home.axis];
  let wanted = null;

  const bottle = {
    target: [...scene.fire.center], // where the spirit lands
    mouth: [0, 0, 0],
    flow: 0, // 0 to 1

    // Starts pouring onto a point, or stops without one
    pour(point) {
      wanted = point;
    },

    // Returns whether the bottle moved
    update(dt, eye) {
      let goal = home;
      if (wanted) {
        // Hold it from the side of the viewer, tilted just over the horizontal
        const toEye = unit([eye[0] - wanted[0], 0, eye[2] - wanted[2]]);
        const side = [toEye[2], 0, -toEye[0]];
        const tilted = unit([-side[0] * 0.8 - toEye[0] * 0.3, -0.42, -side[2] * 0.8 - toEye[2] * 0.3]);
        const mouth = [wanted[0], wanted[1] + HEIGHT_ABOVE_TARGET, wanted[2]];
        goal = { base: mouth.map((v, i) => v - tilted[i] * 0.225), axis: tilted };
      }
      const distance = Math.hypot(...goal.base.map((v, i) => v - base[i]));
      const turn = Math.hypot(...goal.axis.map((v, i) => v - axis[i]));
      const pouring = wanted && distance < 0.08;
      if (pouring) bottle.target = [...wanted];
      bottle.flow = pouring ? Math.min(1, bottle.flow + dt * 5) : Math.max(0, bottle.flow - dt * 8);
      if (distance + turn < 1e-4) return false;
      const k = distance + turn < 0.002 ? 1 : 1 - Math.exp(-dt * 8);
      base = base.map((v, i) => v + (goal.base[i] - v) * k);
      axis = unit(axis.map((v, i) => v + (goal.axis[i] - v) * k));
      bottle.mouth = base.map((v, i) => v + axis[i] * 0.23);
      renderer.writeGroup(groups.length - 1, prims.length - PARTS, build(base, axis));
      return true;
    },
  };
  return bottle;
}
