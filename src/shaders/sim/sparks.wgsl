// Spark emission and motion

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x;
  var s = parts[i];
  let dt = U.tm.y;
  let r = rnd3(vec3u(i, u32(U.tm.z), 7u));
  let r2 = rnd3(vec3u(i, u32(U.tm.z), 19u));
  if (s.p.w <= 0.) {
    if (r.x < U.fire.z * dt) {
      let nl = u32(U.par.x);
      for (var k = 0u; k < 8u && nl > 0u; k++) {
        let h = pcg3(vec3u(i, u32(U.tm.z), 31u + k));
        let l = logs[h.x % max(nl, 1u)];
        let c = i32(h.y % u32(NC));
        if (st[i32(l.d.w) * NC + c].x < .60) {
          continue;
        }
        let a = (f32(c % NR) + .5) / f32(NR) * 2. * PI;
        let nn = cos(a) * l.d.xyz + sin(a) * cross(normalize(l.b.xyz - l.a.xyz), l.d.xyz);
        let q = mix(l.a.xyz, l.b.xyz, (f32(c / NR) + r2.x) / f32(NA)) + nn * (l.a.w + .004);
        if (q.z > -.05 || abs(q.x) > .61) {
          continue;
        }
        s.p = vec4f(q, .5 + r.y * .9);
        s.v = vec4f(nn * .5 + vec3f((r.z - .5) * .6, .5 + r2.y * 1.1, (r2.z - .6) * .5), r.y * r.y);
        if (U.misc.w > .5) {
          s.v = vec4f(s.v.xyz * 1.5, s.v.w);
        }
        break;
      }
    }
  } else {
    let u = (s.p.xyz - U.d0.xyz) / U.d1.xyz;
    var a = vec3f(0, -1.1, 0);
    if (all(u > vec3f(0)) && all(u < vec3f(1))) {
      let f = textureSampleLevel(vel, lin, u, 0.).xyz;
      a = (f * 1.15 - s.v.xyz) * 3.2;
    }
    a += (nz(s.p.xyz * 14. + vec3f(0, 0, U.tm.x * 2. + f32(i))).xyz - .5) * 16.;
    a.z -=
      smoothstep(-.22, -.06, s.p.z) * 9. + smoothstep(.65, .95, s.p.y) * smoothstep(-.34, -.14, s.p.z) * 14.;
    a.y += smoothstep(.75, 1., s.p.y) * 3.; // chimney draft
    var v = s.v.xyz + a * dt;
    var p = s.p.xyz + v * dt;
    if (p.y < .225) {
      p.y = .225;
      v = v * vec3f(.6, -.3, .6);
    }
    if (p.z < -.61) {
      p.z = -.61;
      v.z = abs(v.z) * .3;
    }
    let front = select(-.03, -.14, p.y > .80);
    if (p.z > front) {
      p.z = max(front, s.p.z - .03);
      v.z = -abs(v.z) * .4;
    }
    let wall = min(.62, .62 + .36 * (p.z + .12)) - .01;
    if (abs(p.x) > wall) {
      p.x = sign(p.x) * wall;
      v.x *= -.3;
    }
    if (p.y > 1.5) {
      s.p.w = 0.;
    }
    s.p = vec4f(p, s.p.w - dt * (.55 + .5 * fract(f32(i) * .618)));
    s.v = vec4f(v, s.v.w);
  }
  parts[i] = s;
}
