// Velocity divergence

fn V(c: vec3i) -> vec3f {
  return textureLoad(vel, cl(c), 0).xyz;
}

@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) g: vec3u) {
  if (out(g)) {
    return;
  }
  let c = vec3i(g);
  let h = .5 / cell3();
  textureStore(
    oD,
    g,
    vec4f(
      (V(c + vec3i(1, 0, 0)).x - V(c - vec3i(1, 0, 0)).x) * h.x
        + (V(c + vec3i(0, 1, 0)).y - V(c - vec3i(0, 1, 0)).y) * h.y
        + (V(c + vec3i(0, 0, 1)).z - V(c - vec3i(0, 0, 1)).z) * h.z,
      0,
      0,
      0,
    ),
  );
}
