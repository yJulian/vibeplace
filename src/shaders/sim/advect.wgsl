// Advection, combustion and forces

fn CL(c: vec3i, x: i32, y: i32, z: i32) -> f32 {
  return length(textureLoad(curl, cl(c + vec3i(x, y, z)), 0).xyz);
}

@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) g: vec3u) {
  if (out(g)) {
    return;
  }
  let c = vec3i(g);
  let dt = U.tm.y;
  let t = U.tm.x;
  let p = wp(c);
  let u = (vec3f(c) + .5) / vec3f(GRID);
  let hm = cell3();
  let hx = max(hm.x, max(hm.y, hm.z));
  // The old fields live in the previous frame's volume; advection resamples them along the way
  let o0 = U.d0P.xyz;
  let o1 = U.d1P.xyz;
  let uo = (p - o0) / o1;
  let v0 = textureSampleLevel(vel, lin, uo, 0.).xyz;
  let q = (p - textureSampleLevel(vel, lin, (p - v0 * dt * .5 - o0) / o1, 0.).xyz * dt - o0) / o1;
  var v = textureSampleLevel(vel, lin, q, 0.).xyz;
  var s = textureSampleLevel(sca, lin, q, 0.);
  if (any(q < vec3f(0)) || any(q > vec3f(1))) {
    v = vec3f(0);
    s = vec4f(0, 0, 0, 1);
  }
  if (solid(p)) {
    textureStore(oV, g, vec4f(0));
    textureStore(oS, g, vec4f(0, 0, 0, 1));
    return;
  }
  let inside = inFire(p);
  let str = U.fire.x;
  let air = str * select(max(U.par.w, 2.), U.par.w, inside); // the more wood burns, the less air each log gets
  let ld = textureLoad(sol, c, 0);
  let d = ld.x;
  let top = mix(.30, 1., smoothstep(-.35, .75, ld.y));
  // Gas phase: s = temperature, soot, wood gas, oxygen
  let n1 = nz(vec3f(p.x * 8., p.y * 5. - t * .5, p.z * 9. + t * .35)).x;
  let n2 = nz(vec3f(p.x * 21., p.y * 9. - t * 1.6, p.z * 21.)).y;
  let gate = smoothstep(.30, .66, n1 * .66 + n2 * .34);
  let SH = max(.026, 1.5 * hx);
  if (ld.z >= 0. && d < SH) {
    let z = st[i32(ld.z) * NC + i32(ld.w)];
    let sh = smoothstep(SH, .22 * SH, d) * step(-.5 * SH, d);
    let soak = clamp(-z.z, 0., 1.);
    // Pyrolysis: hot, dry wood releases gas. Spirit evaporates long before that
    let gas =
      mix(smoothstep(.42, .66, z.x), .08 + 3. * smoothstep(.12, .45, z.x), soak)
        * sqrt(z.y)
        * (1. - .8 * max(z.z, 0.));
    s.z += dt * sh * gas * GAS * PYRO * (.026 / SH) * air * top * mix(.04, 1.2, gate);
    s.x = max(s.x, sh * smoothstep(.36, .75, z.x) * .40);
  }
  let bu = bedUV(p);
  let by = smoothstep(.055, .012, p.y - HEARTH);
  if (by > 0. && all(bu > vec2f(0)) && all(bu < vec2f(1))) {
    let z = st[BED * NC + i32(bu.x * f32(NA)) * NR + i32(bu.y * f32(NR))];
    let e = smoothstep(1.05, .6, length(bu * 2. - 1.));
    s.z += dt * by * e * smoothstep(.42, .8, z.x) * sqrt(z.y) * GAS * PYRO * .42 * air * gate;
    s.x = max(s.x, by * e * smoothstep(.36, .8, z.x) * .40);
  }
  if (U.ign.w > 0.) {
    let k = p - U.ign.xyz;
    let e = exp(-dot(k, k) / (hx * hx * 4. + .0003)) * U.ign.w;
    s.z += dt * e * 16.;
    s.x = max(s.x, e * .6);
  }
  if (U.pour.w > 0.) {
    let k = p - U.pour.xyz;
    s.z += dt * U.pour.w * 13. * exp(-dot(k, k) / (hx * hx * 4. + .0016));
  }
  let R = min(min(s.z, s.w * .8), s.z * dt * BURN * smoothstep(.14, .30, s.x)); // the reaction needs gas, oxygen and ignition temperature
  s.z = (s.z - R) * exp(-dt * .5);
  s.w = s.w - R * .55;
  s.w += (1. - s.w) * dt * 1.8;
  if (c.z >= GRID.z - 2) {
    s.w = 1.;
  }
  s.x = min(max(s.x + R * HEAT - dt * (.10 + .9 * s.x + 1.7 * s.x * s.x), 0.), 1.25);
  s.y = max(s.y * exp(-dt * 1.5) + R * .35 + dt * .25 * s.z * smoothstep(.25, .05, s.x), 0.);
  if (U.par.z > 0.) {
    s = vec4f(s.x * exp(-dt * 14.), s.y, 0., 1.);
  }
  // Forces: buoyancy, vorticity confinement, turbulence, draft
  v.y += dt * s.x * (8.5 + 3. * str);
  let oc = vec3i(uo * vec3f(GRID));
  let gw =
    vec3f(
      CL(oc, 1, 0, 0) - CL(oc, -1, 0, 0),
      CL(oc, 0, 1, 0) - CL(oc, 0, -1, 0),
      CL(oc, 0, 0, 1) - CL(oc, 0, 0, -1),
    );
  v += dt * .24 * cross(gw / (length(gw) + 1e-3), textureLoad(curl, cl(oc), 0).xyz);
  let tn = nz(p * vec3f(15., 9., 15.) - vec3f(0, t * 6., t)).xyz - .5;
  v += tn * dt * (7. + 16. * U.fire.y) * smoothstep(.04, .4, s.x);
  let gust = (nz(vec3f(t * .9, 2., 5.)).x - .5) * 2.6 + (nz(vec3f(t * 2.7, 8., 1.)).y - .5) * 1.4;
  v += dt * draft(p, s, gust);
  if (U.poke.w > 0.) {
    let k = p - U.poke.xyz;
    v += (normalize(k + 1e-4) * .8 + vec3f(0, 1.3, 0)) * exp(-dot(k, k) * 90.) * U.poke.w;
    s.w = 1.;
  }
  v *= exp(-dt * (.55 + 1.2 * (1. - smoothstep(0., .1, s.x))));
  let sp = length(v);
  v *= min(1., 4. / max(sp, 1e-4));
  if (d < 0.) {
    v = vec3f(0);
    s.y = 0.;
    s.z = 0.;
  }
  if (c.y == 0) {
    v.y = max(v.y, 0.);
  }
  textureStore(oV, g, vec4f(v, 0));
  textureStore(oS, g, s);
}
