// Full-screen triangle

struct VO {
  @builtin(position) p: vec4f,
  @location(0) uv: vec2f,
}

@vertex
fn vs(@builtin(vertex_index) i: u32) -> VO {
  let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return VO(vec4f(q * 2. - 1., 0, 1), vec2f(q.x, 1. - q.y));
}
