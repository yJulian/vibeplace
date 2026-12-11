// Flames: ray marching through the simulated volume

@fragment
fn fs(i: VO) -> @location(0) vec4f {
  let ro = U.pos.xyz;
  let rd = camRay(i.p.xy);
  let b = boxT(ro, rd, U.d0.xyz, U.d0.xyz + U.d1.xyz);
  let t0 = max(b.x, 0.);
  let t1 = min(b.y, bitcast<f32>(textureLoad(gb0, vec2i(i.p.xy), 0).x));
  if (t1 <= t0) {
    return vec4f(0, 0, 0, 1);
  }
  let hm = U.d1.xyz / vec3f(GRID);
  let n = clamp(ceil((t1 - t0) / (1.15 * max(hm.x, hm.z))), 4., 130.);
  let st = (t1 - t0) / n;
  let j = rnd3(vec3u(vec2u(i.p.xy), u32(U.tm.z))).x;
  var e = vec3f(0);
  var T = 1.;
  let tt = U.tm.x;
  for (var k = 0.; k < n; k += 1.) {
    let p = ro + rd * (t0 + st * (k + j));
    let u = (p - U.d0.xyz) / U.d1.xyz;
    let hh = .85;
    let w = nz(p * vec3f(24., 13., 24.) - vec3f(0, tt * 17., 0)).xyz - .5;
    let w2 = nz(p * vec3f(62., 30., 62.) - vec3f(3., tt * 42., 0)).xyz - .5;
    let s = textureSampleLevel(sca, lin, u + (w * .038 + w2 * .018) * hh / U.d1.xyz, 0.);
    let y = s.x * (1. + w2.x * .35 * hh);
    let d = flameDen(y);
    if (d < .001 && s.y < .01) {
      continue;
    }
    var fade = smoothstep(1., .86, u.y) * smoothstep(0., .05, 1. - u.z);
    if (OPEN_AIR) {
      fade *= smoothstep(0., .05, min(u.z, min(u.x, 1. - u.x)));
    }
    var c = flameCol(y) * d * FLAME;
    c +=
      vec3f(.05, .16, 1.)
        * smoothstep(.55, .8, y)
        * smoothstep(.16, .02, p.y - HEARTH)
        * step(HEARTH - .02, p.y)
        * .35; // bluish flame base
    e += T * c * st * fade;
    T *= exp(-(d * 7. + s.y * .5) * st * fade);
  }
  e /= 1. + .30 * max(e.x, max(e.y, e.z));
  return vec4f(e, T); // soft shoulder so that large flames stay orange
}
