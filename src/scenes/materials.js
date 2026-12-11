// Material ids of all scenes. The shaders get them as M_* constants
export const MATERIALS = {
  // Shared, see shaders/render/materials.wgsl
  sky: 17, // anything behind the geometry, shaded by the sky() function of the scene
  oak: 7,
  iron: 8,
  log: 9,
  coal: 10,
  wood: 11,
  brass: 12,
  leaf: 20,
  glass: 21,
  grass: 22,
  // Fireplace
  floor: 1,
  wall: 2,
  breast: 3,
  ceil: 4,
  fbox: 5,
  stone: 6,
  wax: 13,
  book: 14,
  rug: 15,
  paint: 16,
  vase: 18,
  chair: 19,
  // Outdoors
  ground: 23,
  rock: 24,
  bark: 25,
  needles: 26,
  canvas: 27,
  fabric: 28,
};
