// Turns the summed clusters into light intensities and positions

@compute @workgroup_size(1)
fn main() {
  let h = cell3();
  let vol = h.x * h.y * h.z * 1e6;
  var big = 0u;
  var bi = -1.;
  var tot = 0.;
  for (var k = 0u; k < 4u; k++) {
    if (L.I[k] > bi) {
      bi = L.I[k];
      big = k;
    }
  }
  for (var k = 0u; k < 4u; k++) {
    let n = f32(atomicExchange(&L.acc[k * 4u], 0u));
    let x = f32(atomicExchange(&L.acc[k * 4u + 1u], 0u));
    let y = f32(atomicExchange(&L.acc[k * 4u + 2u], 0u));
    let z = f32(atomicExchange(&L.acc[k * 4u + 3u], 0u));
    let e = n / 16. * vol;
    L.I[k] = mix(L.I[k], LIGHTK * pow(e, .45), .30);
    if (n > 0.) {
      L.P[k] = vec4f(mix(L.P[k].xyz, vec3f(x, y, z) / (n * 64.) - vec3f(3., 0., 1.), .12), n);
    } else {
      for (var i = 0u; i < 32u; i++) {
        atomicStore(&L.smp[k * 32u + i], 0u);
      }
      let s = atomicLoad(&L.smp[big * 32u + u32(U.tm.z) % 32u]);
      if (s != 0u) {
        L.P[k] = vec4f(unpackPos(s), 0.);
      }
    }
  }
}
