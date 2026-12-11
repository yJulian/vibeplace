// Per-log averages for the wood physics on the CPU

@compute @workgroup_size(16)
fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x > u32(BED)) {
    return;
  }
  var a = vec4f(0);
  for (var i = 0; i < NC; i++) {
    let z = st[i32(g.x) * NC + i];
    let b = smoothstep(.42, .60, z.x);
    a += vec4f(z.y, z.x, b, 0.);
    a.w = max(a.w, z.x);
  }
  stat[g.x] = vec4f(a.xyz / f32(NC), a.w);
}
