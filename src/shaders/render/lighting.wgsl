// Light transport: separate visibility for each of the four flame zones (A), indirect firelight (B), moonlight (C).
// The transport terms converge over many frames, the intensities come live from the simulation.

fn geomE(p: vec3f, n: vec3f, q: vec3f) -> f32 {
  let d = q - p;
  let r2 = max(dot(d, d), .045);
  return max(dot(n, d), 0.) / (sqrt(r2) * r2);
}

fn fireE(p: vec3f, n: vec3f, k: u32, r: vec3f) -> f32 {
  let s = lights.smp[k * 32u + min(u32(r.x * 32.), 31u)];
  if (s == 0u || lights.I[k] < .002) {
    return 0.;
  }
  let q = unpackPos(s) + (vec3f(fract(r.x * 32.), r.yz) - .5) * .03;
  let e = geomE(p, n, q);
  if (e <= 1e-5) {
    return 0.;
  }
  let d = q - p;
  let L = length(d);
  if (occl(p, d / L, L, .02)) {
    return 0.;
  }
  return e;
}

fn moonE(p: vec3f, n: vec3f, r: vec2f) -> f32 {
  let q = vec3f(mix(WLO, WHI, r), WZ + .004);
  let d = q - p;
  let L = length(d);
  let w = d / L;
  let e = max(dot(n, w), 0.) * max(-w.z, 0.) * 1.0 / max(L * L, .03);
  if (e <= 1e-6) {
    return 0.;
  }
  if (occl(p, w, L - .01, 0.)) {
    return 0.;
  }
  return e;
}

fn cosDir(n: vec3f, r: vec2f) -> vec3f {
  let z = r.x * 2. - 1.;
  let a = r.y * 2. * PI;
  return normalize(n * 1.002 + vec3f(sqrt(max(1. - z * z, 0.)) * vec2f(cos(a), sin(a)), z));
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) g: vec3u) {
  if (any(vec2f(g.xy) >= U.res.xy)) {
    return;
  }
  let px = vec2i(g.xy);
  let gb = textureLoad(gb0, px, 0);
  let m = gb.w & 255u;
  let t = bitcast<f32>(gb.x);
  if (m == M_WIN) {
    textureStore(oA, g.xy, vec4f(0));
    textureStore(oB, g.xy, vec4f(0));
    textureStore(oC, g.xy, vec4f(0));
    return;
  }
  let c = vec2f(px) + .5 + U.jit.xy;
  let rd = camRay(c);
  let hp = U.pos.xyz + rd * t;
  let n = octD(unpack2x16snorm(gb.y));
  // Reproject history
  let pp = prevPx(hp);
  let hx = vec2f(px) + (pp.xy - c);
  var A = vec4f(0);
  var B = vec4f(0);
  var C = vec4f(0);
  var w = 0.;
  if (pp.z > 0.) {
    let b = floor(hx + .001);
    let f = clamp(hx - b, vec2f(0), vec2f(1));
    for (var pass_ = 0; pass_ < 2; pass_++) {
      for (var i = 0; i < select(4, 9, pass_ == 1); i++) {
        var o: vec2i;
        var ww = 1.;
        if (pass_ == 0) {
          o = vec2i(i & 1, i >> 1);
          ww = select(1. - f.x, f.x, o.x == 1) * select(1. - f.y, f.y, o.y == 1);
          if (ww < .004) {
            continue;
          }
        } else {
          o = vec2i(i % 3 - 1, i / 3 - 1);
        }
        let q = vec2i(b) + o;
        if (any(q < vec2i(0)) || any(vec2f(q) >= U.res.xy)) {
          continue;
        }
        let pg = textureLoad(gb1, q, 0);
        if ((pg.w & 255u) != m) {
          continue;
        }
        let pt = bitcast<f32>(pg.x);
        let wp = U.pPos.xyz + prevRay(vec2f(q) + .5 + U.jit.zw) * pt;
        let dv = wp - hp;
        if
          (abs(dot(dv, n)) > .006 + .006 * t
            || dot(dv, dv) > .0004 + .0003 * t * t
            || dot(n, octD(unpack2x16snorm(pg.y))) < .55)
        {
          continue;
        }
        A += ww * textureLoad(hA, q, 0);
        B += ww * textureLoad(hB, q, 0);
        C += ww * textureLoad(hC, q, 0);
        w += ww;
      }
      if (w > .02) {
        break;
      }
      A = vec4f(0);
      B = vec4f(0);
      C = vec4f(0);
      w = 0.;
    }
  }
  if (w > 0.) {
    A /= w;
    B /= w;
    C /= w;
  }
  let N = min(C.w, U.tm.w);
  let fr = u32(U.tm.z);
  let p = hp + n * .0025;
  let r0 = rnd3(vec3u(g.xy, fr * 3u));
  let r1 = rnd3(vec3u(g.xy, fr * 3u + 1u));
  let r2 = rnd3(vec3u(g.xy, fr * 3u + 2u));
  let k = (fr + g.x + 2u * g.y) & 3u;
  if (N < .5) {
    for (var q = 0u; q < 4u; q++) {
      A[q] = .5 * (fireE(p, n, q, r0) + fireE(p, n, q, 1. - r0));
    }
  } else {
    A[k] = mix(A[k], fireE(p, n, k, r0), 1. / (min(N * .25, 40.) + 1.));
  }
  let bd = cosDir(n, r1.xy);
  let h = trace(p, bd, false);
  let q = p + bd * h.t;
  let qn = select(h.n, -h.n, dot(h.n, bd) > 0.);
  let qp = q + qn * .003;
  let alb = avgAlb(h.m);
  let a2 = 1. / (N * .5 + 1.);
  if (((fr >> 2u) + g.x + g.y) % 2u == 0u || N < .5) {
    var v = 0.;
    if (h.m != M_WIN) {
      let I = lights.I;
      let z = r1.z * (I.x + I.y + I.z + I.w);
      var kk = 3u;
      if (z < I.x) {
        kk = 0u;
      } else if (z < I.x + I.y) {
        kk = 1u;
      } else if (z < I.x + I.y + I.z) {
        kk = 2u;
      }
      v = fireE(qp, qn, kk, r2);
    }
    B = vec4f(mix(B.xyz, min(alb * v, vec3f(3.)), 1. / (min(N * .5, 60.) + 1.)), 1.);
  }
  if (((fr >> 2u) + g.x + g.y) % 2u == 1u || N < .5) {
    var v = vec3f(moonE(p, n, r0.xy));
    if (h.m != M_WIN) {
      v += alb * moonE(qp, qn, r2.xy);
    }
    C = vec4f(mix(C.xyz, v, a2), 0.);
  }
  C.w = N + 1.;
  textureStore(oA, g.xy, A);
  textureStore(oB, g.xy, B);
  textureStore(oC, g.xy, C);
}
