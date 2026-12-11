// Temporal anti-aliasing

fn tm(c: vec3f) -> vec3f {
  return c / (1. + max(c.x, max(c.y, c.z)));
}

fn itm(c: vec3f) -> vec3f {
  return c / max(1. - max(c.x, max(c.y, c.z)), .004);
}

@fragment
fn fs(i: VO) -> @location(0) vec4f {
  let px = vec2i(i.p.xy);
  let mx = vec2i(U.res.xy) - 1;
  let cur = tm(textureLoad(litT, px, 0).xyz);
  var m1 = vec3f(0);
  var m2 = vec3f(0);
  var near = 1e9;
  var bp = px;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let q = clamp(px + vec2i(x, y), vec2i(0), mx);
      let s = tm(textureLoad(litT, q, 0).xyz);
      m1 += s;
      m2 += s * s;
      let d = bitcast<f32>(textureLoad(gb0, q, 0).x);
      if (d < near) {
        near = d;
        bp = q;
      }
    }
  }
  m1 /= 9.;
  let sd = sqrt(max(m2 / 9. - m1 * m1, vec3f(0)));
  let c = vec2f(bp) + .5 + U.jit.xy;
  let p = U.pos.xyz + camRay(c) * near;
  let pp = prevPx(p);
  let uv = (vec2f(px) + .5 + pp.xy - c) * U.res.zw;
  if (pp.z <= 0. || any(uv < vec2f(0)) || any(uv > vec2f(1)) || U.tm.z < 2.) {
    return vec4f(itm(cur), 1);
  }
  let h = clamp(tm(textureSampleLevel(hist, lin, uv, 0.).xyz), m1 - sd * 1.35, m1 + sd * 1.35);
  return vec4f(itm(mix(h, cur, .09)), 1);
}
