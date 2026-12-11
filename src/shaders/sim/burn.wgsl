// Spread across the wood: heat from the gas, from touching logs and along the surface

fn P(sl: i32, i: i32, j: i32) -> f32 {
  return old[sl * NC + clamp(i, 0, NA - 1) * NR + ((j + NR) % NR)].x;
}

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) g: vec3u) {
  let li = i32(g.y);
  let nl = i32(U.par.x);
  let cell = i32(g.x);
  if (cell >= NC || li > nl) {
    return;
  }
  let i = cell / NR;
  let j = cell % NR;
  let dt = U.tm.y;
  let bed = li == nl;
  var sl = BED;
  var p: vec3f;
  var n = vec3f(0, 1, 0);
  if (bed) {
    p =
      vec3f(
        BED_LO.x + BED_SIZE.x * (f32(i) + .5) / f32(NA),
        HEARTH + .025,
        BED_LO.y + BED_SIZE.y * (f32(j) + .5) / f32(NR),
      );
  } else {
    let l = logs[li];
    sl = i32(l.d.w);
    let a = (f32(j) + .5) / f32(NR) * 2. * PI;
    let e2 = cross(normalize(l.b.xyz - l.a.xyz), l.d.xyz);
    n = cos(a) * l.d.xyz + sin(a) * e2;
    p = mix(l.a.xyz, l.b.xyz, (f32(i) + .5) / f32(NA)) + n * l.a.w;
  }
  var z = old[sl * NC + cell];
  let T = z.x;
  var q = 0.;
  // Flames sweep over the surface
  let h3 = cell3();
  let u = (p + n * max(.016, .8 * max(h3.x, h3.z)) - U.d0.xyz) / U.d1.xyz;
  if (all(u > vec3f(0)) && all(u < vec3f(1))) {
    q += .27 * max(textureSampleLevel(sca, lin, u, 0.).x * 1.15 - T, 0.);
  }
  // Neighboring logs: contact and short-range radiation
  {
    let m = nearLog(p + select(n * .018, vec3f(0, .06, 0), bed), .05, select(li, -1, bed));
    let lim = select(.034, .05, bed);
    if (m.z >= 0. && m.x < lim) {
      let other = old[i32(m.z) * NC + i32(m.w)];
      q +=
        select(.26, .12, bed)
          * smoothstep(lim, lim * .4, m.x)
          * max(other.x - T, 0.)
          * (1. + 4. * clamp(-other.z, 0., 1.)); // soaked surfaces and firelighters burn hotter
    }
  }
  if (!bed && p.y < HEARTH + .14) {
    let b = bedUV(p);
    if (all(b > vec2f(0)) && all(b < vec2f(1))) {
      q +=
        .26
          * smoothstep(HEARTH + .14, HEARTH + .04, p.y)
          * max(-n.y, 0.)
          * max(old[BED * NC + i32(b.x * f32(NA)) * NR + i32(b.y * f32(NR))].x - T, 0.);
    }
  }
  // Creeping burn front
  let up = select(P(sl, i, j - 1), 0., bed && j == 0);
  let dn = select(P(sl, i, j + 1), 0., bed && j == NR - 1);
  q +=
    .20
      * max(max(max(P(sl, i - 1, j), P(sl, i + 1, j)), max(up, dn) * .95) - T, 0.)
      * (.6 + .8 * nz(vec3f(p * 21.)).x);
  if (U.ign.w > 0.) {
    let k = p - U.ign.xyz;
    q += 1.6 * U.ign.w * exp(-dot(k, k) * 420.);
  }
  // Spirit runs down from where it lands and soaks in
  if (U.pour.w > 0.) {
    let k = p - U.pour.xyz;
    let e = exp(-dot(k.xz, k.xz) * 110.) * smoothstep(.05, .0, k.y) * smoothstep(-.30, -.05, k.y);
    z.z = min(z.z, max(z.z - dt * U.pour.w * e * 3. * (.5 + .5 * n.y), -1.5));
  }
  // Moisture delays, soaked surfaces flash over. Burning wood heats itself
  let soak = clamp(-z.z, 0., 1.);
  q *= 1. - .72 * max(z.z, 0.) + 12. * soak;
  if (z.z > 0.) {
    z.z = max(z.z - dt * smoothstep(.08, .5, T) * .22, 0.);
  } else {
    z.z = min(z.z + dt * (.012 + .16 * smoothstep(.25, .5, T)), 0.);
  }
  let fire = smoothstep(.42, .60, T) * smoothstep(0., .10, z.y);
  z.x = clamp(T + dt * (q + fire * .75 * max(1.05 - T, 0.) - (.075 + .10 * (1. - z.y)) * T), 0., 1.2);
  z.y = max(z.y - dt * fire * (.35 + .65 * U.fire.x) / BURNTIME, 0.);
  if (bed) {
    z.y = min(z.y + dt * .022 * min(U.pos.w, 1.), 1.);
  } // burning logs feed the ember bed, otherwise it fades
  if (U.par.z > 0.) {
    z.x *= exp(-dt * 14.);
  }
  z.w = max(z.w, smoothstep(.22, .62, z.x));
  st[sl * NC + cell] = z;
}
