import { fireplace } from './fireplace/index.js';
import { forest } from './forest/index.js';
import { meadow } from './meadow/index.js';

// Every scene in the order of the menu
export const scenes = [fireplace, forest, meadow];

// Geometry and textures are only built for the scene on display
export function buildScene({ build, ...info }) {
  return { ...info, ...build() };
}
