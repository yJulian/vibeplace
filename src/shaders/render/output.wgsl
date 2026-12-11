// Sharpening, bloom, vignette and tone mapping

fn aces(x: vec3f) -> vec3f {
  return clamp(x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14), vec3f(0), vec3f(1));
}

@fragment
fn fs(i: VO) -> @location(0) vec4f {
  let d = U.res.zw;
  let m = textureSampleLevel(hdrT, lin, i.uv, 0.).xyz;
  let bl =
    textureSampleLevel(hdrT, lin, i.uv + vec2f(d.x, 0), 0.).xyz
      + textureSampleLevel(hdrT, lin, i.uv - vec2f(d.x, 0), 0.).xyz
      + textureSampleLevel(hdrT, lin, i.uv + vec2f(0, d.y), 0.).xyz
      + textureSampleLevel(hdrT, lin, i.uv - vec2f(0, d.y), 0.).xyz;
  var c = max(m + (m - bl * .25) * .22 * step(max(m.x, bl.x * .25), 2.), vec3f(0));
  c = mix(c, textureSampleLevel(bloomT, lin, i.uv, 0.).xyz * .5, .11);
  let q = (i.uv - .5) * vec2f(min(U.misc.z, 1.4), 1.);
  c *= 1. - .62 * smoothstep(.15, 1.0, length(q));
  c *= EXPO;
  let l = dot(c, vec3f(.3, .6, .1));
  c = mix(vec3f(l), c, .94);
  c = aces(c);
  c = select(1.055 * pow(c, vec3f(1. / 2.4)) - .055, c * 12.92, c < vec3f(.0031308));
  c += (rnd3(vec3u(vec2u(i.p.xy), u32(U.tm.z))) - .5) * .014;
  return vec4f(c, 1);
}
