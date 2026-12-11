// Bloom: upsampling

@fragment
fn fs(i: VO) -> @location(0) vec4f {
  let d = 1. / vec2f(textureDimensions(src));
  var c = textureSampleLevel(src, lin, i.uv, 0.).xyz * 4.;
  for (var k = 0; k < 4; k++) {
    let a = f32(k) * PI * .5;
    let o = vec2f(cos(a), sin(a));
    c += textureSampleLevel(src, lin, i.uv + d * o, 0.).xyz * 2.;
    c += textureSampleLevel(src, lin, i.uv + d * vec2f(o.x - o.y, o.x + o.y), 0.).xyz;
  }
  return vec4f(c / 16., .62);
}
