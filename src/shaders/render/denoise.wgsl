// Spatial filter for the light transport terms

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) g: vec3u) {
  if (any(vec2f(g.xy) >= U.res.xy)) {
    return;
  }
  let px = vec2i(g.xy);
  let gb = textureLoad(gb0, px, 0);
  let m = gb.w & 255u;
  var A = textureLoad(hA, px, 0);
  var B = textureLoad(hB, px, 0);
  var C = textureLoad(hC, px, 0);
  let N = C.w;
  let t = bitcast<f32>(gb.x);
  let n = octD(unpack2x16snorm(gb.y));
  let hp = U.pos.xyz + camRay(vec2f(px) + .5 + U.jit.xy) * t;
  let flatness = select(140., 12., m == M_GRASS); // blades of grass share their light
  let lo = 1. - clamp(N / 28., 0., 1.);
  let rA = mix(1.6, 15., lo);
  let rB = mix(22., 3.5, clamp(N / 160., 0., 1.));
  let rot = ign(vec2f(px) + 5.588 * f32(u32(U.tm.z) % 32u)) * 2. * PI;
  var wa = 1.;
  var wb = 1.;
  for (var i = 0; i < 14; i++) {
    let a = f32(i) * 2.39996 + rot;
    let rr = sqrt((f32(i) + .5) / 14.);
    let dir = vec2f(cos(a), sin(a)) * rr;
    for (var j = 0; j < 2; j++) {
      if (j == 0 && i > 7 && lo <= 0.) {
        continue;
      }
      let q = px + vec2i(round(dir * select(rB, rA, j == 0)));
      if (any(q < vec2i(0)) || any(vec2f(q) >= U.res.xy) || all(q == px)) {
        continue;
      }
      let h = textureLoad(gb0, q, 0);
      if ((h.w & 255u) != m) {
        continue;
      }
      let d = U.pos.xyz + camRay(vec2f(q) + .5 + U.jit.xy) * bitcast<f32>(h.x) - hp;
      let nn = max(dot(n, octD(unpack2x16snorm(h.y))), 0.);
      let w = exp(-abs(dot(d, n)) * flatness / (1. + t)) * (1. - .6 * rr);
      if (j == 0) {
        let k = w * pow(nn, mix(24., 5., lo));
        A += k * textureLoad(hA, q, 0);
        wa += k;
      } else {
        let k = w * pow(nn, 5.);
        B += k * textureLoad(hB, q, 0);
        C += k * textureLoad(hC, q, 0);
        wb += k;
      }
    }
  }
  textureStore(oA, g.xy, A / wa);
  textureStore(oB, g.xy, B / wb);
  textureStore(oC, g.xy, C / wb);
}
