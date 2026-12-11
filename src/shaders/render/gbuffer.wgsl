// Primary rays: depth, normal, albedo, roughness and material

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) g: vec3u) {
  if (any(vec2f(g.xy) >= U.res.xy)) {
    return;
  }
  let ro = U.pos.xyz;
  let rd = camRay(vec2f(g.xy) + .5 + U.jit.xy);
  let h = foliage(ro, rd, trace(ro, rd, true));
  var s = surface(ro + rd * h.t, h);
  if (dot(s.n, rd) > -.02) {
    s.n = normalize(s.n - rd * (dot(s.n, rd) + .03));
  }
  textureStore(
    outG,
    g.xy,
    vec4u(
      bitcast<u32>(h.t),
      pack2x16snorm(octE(s.n)),
      pack4x8unorm(vec4f(sqrt(clamp(s.alb, vec3f(0), vec3f(1))), s.rough)),
      h.m | (u32(h.id + 1) << 8u),
    ),
  );
}
