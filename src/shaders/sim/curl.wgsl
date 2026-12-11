// Vorticity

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
  let x = (V(c + vec3i(1, 0, 0)) - V(c - vec3i(1, 0, 0))) * h.x;
  let y = (V(c + vec3i(0, 1, 0)) - V(c - vec3i(0, 1, 0))) * h.y;
  let z = (V(c + vec3i(0, 0, 1)) - V(c - vec3i(0, 0, 1))) * h.z;
  textureStore(oV, g, vec4f(y.z - z.y, z.x - x.z, x.y - y.x, 0));
}
