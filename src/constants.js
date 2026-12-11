// Sizes shared with the shaders, see shaders/common.wgsl
export const GRID = [144, 96, 104]; // cells of the simulation volume
export const MAX_LOGS = 384; // burn state slots; the one after the last log is the ember bed
export const EMBER_BED = MAX_LOGS;
export const CELLS = 128; // surface cells per log
export const SPARKS = 640;
