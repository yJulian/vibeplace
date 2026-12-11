// One Jacobi iteration of the pressure solve

@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) g: vec3u) {
  if (out(g)) {
    return;
  }
  let c = vec3i(g);
  let w = 1. / (cell3() * cell3());
  textureStore(
    oP,
    g,
    vec4f(
      (w.x * (P(c + vec3i(1, 0, 0)) + P(c - vec3i(1, 0, 0)))
        + w.y * (P(c + vec3i(0, 1, 0)) + P(c - vec3i(0, 1, 0)))
        + w.z * (P(c + vec3i(0, 0, 1)) + P(c - vec3i(0, 0, 1)))
        - textureLoad(dvg, c, 0).x) / (2. * (w.x + w.y + w.z)),
      0,
      0,
      0,
    ),
  );
}
