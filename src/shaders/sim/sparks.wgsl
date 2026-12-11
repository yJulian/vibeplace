// Spark emission and motion

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x;
  var s = parts[i];
  let dt = U.tm.y;
  let r = rnd3(vec3u(i, u32(U.tm.z), 7u));
  let r2 = rnd3(vec3u(i, u32(U.tm.z), 19u));
  if (s.p.w <= 0.) {
    if (U.pour.w > 0. && r.z < U.pour.w * dt * 2.2) {
      // A drop of spirit, marked by a negative size
      s.p = vec4f(U.mouth.xyz + (r2 - .5) * .008, 1.);
      s.v = vec4f((r2 - .5) * .12 + vec3f(0, -.4 - .5 * r.y, 0), -.5);
    } else if (r.x < U.fire.z * dt) {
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
        if (!sparkSource(q)) {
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
  } else if (s.v.w < 0.) {
    s.v.y -= 9.8 * dt;
    s.p = vec4f(s.p.xyz + s.v.xyz * dt, select(s.p.w - dt, 0., s.p.y < U.pour.y));
  } else {
    let u = (s.p.xyz - U.d0.xyz) / U.d1.xyz;
    var a = vec3f(0, -1.1, 0);
    if (all(u > vec3f(0)) && all(u < vec3f(1))) {
      let f = textureSampleLevel(vel, lin, u, 0.).xyz;
      a = (f * 1.15 - s.v.xyz) * 3.2;
    }
    a += (nz(s.p.xyz * 14. + vec3f(0, 0, U.tm.x * 2. + f32(i))).xyz - .5) * 16.;
    a += sparkForce(s.p.xyz);
    var v = s.v.xyz + a * dt;
    var p = s.p.xyz + v * dt;
    if (confineSpark(s.p.xyz, &p, &v)) {
      s.p.w = 0.;
    }
    s.p = vec4f(p, s.p.w - dt * SPARK_DECAY * (.55 + .5 * fract(f32(i) * .618)));
    s.v = vec4f(v, s.v.w);
  }
  parts[i] = s;
}
