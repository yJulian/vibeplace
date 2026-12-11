// Rasterizes the nearest log into the grid

@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) g: vec3u) {
  if (out(g)) {
    return;
  }
  let h = cell3();
  textureStore(oV, g, nearLog(wp(vec3i(g)), max(.05, 2. * max(h.x, max(h.y, h.z))), -1));
}
