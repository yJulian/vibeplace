const MIN_QUALITY = 0.45;

// Lowers the resolution when frames take too long and raises it again when there is headroom
export function createAdaptiveQuality() {
  let quality = 1;
  let average = 16; // ms per frame
  let framesSinceChange = 0;

  return function update(frameTime) {
    if (frameTime < 200) average += (frameTime - average) * 0.05;
    if (++framesSinceChange > 90 && !document.hidden) {
      if (average > 25 && quality > MIN_QUALITY) {
        quality = Math.max(MIN_QUALITY, quality * 0.82);
        framesSinceChange = 0;
      } else if (average < 17.5 && quality < 1 && framesSinceChange > 900) {
        quality = Math.min(1, quality * 1.12);
        framesSinceChange = 0;
      }
    }
    return quality;
  };
}
