// Sparks as motion-stretched quads

struct VO {
  @builtin(position) p: vec4f,
  @location(0) q: vec2f,
  @location(1) c: vec3f,
  @location(2) @interpolate(flat) d: f32,
}

fn proj(p: vec3f) -> vec3f {
  let v = p - U.pos.xyz;
  let z = dot(v, U.F.xyz);
  return vec3f(dot(v, U.R.xyz) / (U.misc.z * U.misc.y), dot(v, U.U.xyz) / U.misc.y, z);
}

@vertex
fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  let s = parts[ii];
  var o: VO;
  o.p = vec4f(2, 2, 2, 1);
  o.c = vec3f(0);
  if (s.p.w <= 0.) {
    return o;
  }
  let q = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2. - 1.;
  let a = proj(s.p.xyz);
  let b = proj(s.p.xyz - s.v.xyz * .016);
  if (a.z < .05 || b.z < .05) {
    return o;
  }
  let asp = vec2f(U.misc.z, 1.);
  let A = a.xy / a.z * asp;
  let B = b.xy / b.z * asp;
  let L = length(A - B);
  let dir = select(vec2f(0, 1), (A - B) / max(L, 1e-6), L > 1e-5);
  let per = vec2f(-dir.y, dir.x);
  let w = max((.0011 + .0011 * abs(s.v.w)) / (a.z * U.misc.y), 1.1 * U.res.w);
  let c = (A + B) * .5 + dir * q.y * (L * .5 + w) + per * q.x * w;
  let f = clamp(s.p.w, 0., 1.);
  o.p = vec4f(c / asp, .5, 1);
  o.q = q;
  o.d = length(s.p.xyz - U.pos.xyz);
  o.c = mix(vec3f(1., .12, .01), vec3f(1., .50, .14), f) * f * (6. + 10. * s.v.w);
  if (s.v.w < 0.) {
    o.c = vec3f(.45, .55, .75) * (.12 + .5 * min(U.par.y, 1.)); // spirit glints in the firelight
  }
  return o;
}

@fragment
fn fs(i: VO) -> @location(0) vec4f {
  if (bitcast<f32>(textureLoad(gb0, vec2i(i.p.xy), 0).x) < i.d) {
    discard;
  }
  let k = max(1. - dot(i.q, i.q), 0.);
  return vec4f(i.c * k * k, 0);
}
