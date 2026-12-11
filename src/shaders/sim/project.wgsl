// Subtracts the pressure gradient

@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) g: vec3u) {
  if (out(g)) {
    return;
  }
  let c = vec3i(g);
  textureStore(
    oV,
    g,
    vec4f(
      textureLoad(vel, c, 0).xyz - .5
        / cell3()
        * vec3f(
          P(c + vec3i(1, 0, 0)) - P(c - vec3i(1, 0, 0)),
          P(c + vec3i(0, 1, 0)) - P(c - vec3i(0, 1, 0)),
          P(c + vec3i(0, 0, 1)) - P(c - vec3i(0, 0, 1)),
        ),
      0,
    ),
  );
}
