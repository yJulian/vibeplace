// Pressure lookup with open boundaries

fn P(c: vec3i) -> f32 {
  if (any(c >= GRID) || c.x < 0 || c.z < 0) {
    return 0.;
  }
  return textureLoad(pre, cl(c), 0).x;
}
