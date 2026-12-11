// Bloom: downsampling

@fragment
fn fs(i: VO) -> @location(0) vec4f {
  let d = 1. / vec2f(textureDimensions(src));
  var c = textureSampleLevel(src, lin, i.uv, 0.).xyz * .25;
  for (var y = -1.; y < 2.; y += 2.) {
    for (var x = -1.; x < 2.; x += 2.) {
      c += textureSampleLevel(src, lin, i.uv + d * vec2f(x, y), 0.).xyz * .125;
      c +=
        textureSampleLevel(
          src,
          lin,
          i.uv + d * 2. * select(vec2f(x, 0), vec2f(0, x), y > 0.),
          0.,
        ).xyz * .0625;
    }
  }
  return vec4f(min(c, vec3f(30)), 1);
}
