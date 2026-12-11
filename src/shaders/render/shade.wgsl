// Combines light transport, live intensities, reflections and embers

const FIRE = vec3f(1., .41, .125);
const MOON = vec3f(.30, .50, 1.);

fn glow(p: vec3f, k: f32) -> vec3f {
  // embers: slowly drifting, breathing cells
  let t = U.tm.x;
  let a = nz(p * 26. + vec3f(0, t * .10, 0)).x;
  let b = nz(p * 61. + vec3f(t * .13, 0, 0)).y;
  let pulse = .65 + .7 * nz(vec3f(p.x * 6., p.z * 6., t * .55)).z;
  let h = clamp((a * .65 + b * .35) * pulse * k, 0., 1.4);
  let e = pow(smoothstep(.20, .95, h), 1.6);
  return mix(vec3f(1., .08, .006), vec3f(1., .36, .07), smoothstep(.25, 1., h)) * e * 5.;
}

fn window_(p: vec2f, rd: vec3f) -> vec3f {
  let t = U.tm.x;
  let d = rd.xy / max(-rd.z, .2);
  let s = p + d * 9.;
  var c = mix(vec3f(.050, .085, .17), vec3f(.012, .026, .075), smoothstep(0., 6., s.y));
  let mq = length(p + d * 1.6 - vec2f(2.45, 2.20));
  c += vec3f(.22, .30, .46) * exp(-mq * 1.6) * .35;
  for (var i = 0.; i < 3.; i += 1.) {
    let z = 12. - i * 3.5;
    let q = p + d * z;
    let w = 1.6 - i * .25;
    let id = floor(q.x / w);
    let r = h21(vec2f(id, i * 7. + 2.));
    let x = (fract(q.x / w) - .5) * w + (r - .5) * .5;
    let H = 2.2 - i * .65 + r * 1.7;
    let y = (H - q.y) / H;
    let k = fract(y * 8. + r + 2.2 * abs(x));
    let saw = .13 * k * k + .03 * nz(vec3f(q * 9., i)).x;
    let tree = step(abs(x), (y * .40 + saw * min(y * 4., 1.)) * .60) * step(0., y);
    let sn = smoothstep(.25, .0, k) * smoothstep(.35, .65, nz(vec3f(q * 6., i + 4.)).x);
    c =
      mix(
        c,
        mix(vec3f(.020, .036, .062), vec3f(.010, .018, .030), i * .5) + vec3f(.035, .055, .09) * sn,
        tree,
      );
  }
  c =
    mix(
      c,
      vec3f(.075, .115, .20),
      smoothstep(.06, -.06, (p + d * 6.).y - .15 - .15 * nz(vec3f(p.x * 2., 0, 0)).x),
    );
  for (var i = 0.; i < 4.; i += 1.) {
    let z = 1. + i * 1.4;
    var q = (p + d * z) * (5. - i * .4);
    q.y += t * (1.1 - .12 * i) * 2.;
    q.x += sin(t * .5 + i * 2. + q.y * .4) * .5;
    let id = floor(q);
    let r = rnd3(vec3u(vec3i(vec2i(id) + 900, i32(i))));
    let f = fract(q) - .25 - .5 * r.xy;
    c += vec3f(.22, .27, .36) * smoothstep(.055, .015, length(f)) * step(.42, r.z);
  }
  let frost =
    smoothstep(
      .16,
      .0,
      min(p.y - WLO.y, min(p.x - WLO.x, WHI.x - p.x)) + .12 * fbm(vec3f(p * 24., 0.)) - .02,
    );
  return (c + vec3f(.05, .075, .12) * frost) * (.25 + 1.6 * U.fire.w);
}

fn ggx(n: vec3f, v: vec3f, l: vec3f, r: f32) -> f32 {
  let h = normalize(v + l);
  let a = r * r;
  let a2 = a * a;
  let nh = max(dot(n, h), 0.);
  let d = nh * nh * (a2 - 1.) + 1.;
  let k = (r + 1.) * (r + 1.) * .125;
  let nl = max(dot(n, l), 0.);
  let nv = max(dot(n, v), .02);
  return a2 / (PI * d * d) / (4. * (nl * (1. - k) + k) * (nv * (1. - k) + k));
}

@fragment
fn fs(i: VO) -> @location(0) vec4f {
  let px = vec2i(i.p.xy);
  let g = textureLoad(gb0, px, 0);
  let m = g.w & 255u;
  let t = bitcast<f32>(g.x);
  let rd = camRay(vec2f(px) + .5 + U.jit.xy);
  let p = U.pos.xyz + rd * t;
  if (m == M_WIN) {
    return vec4f(window_(p.xy, rd), 1);
  }
  let n = octD(unpack2x16snorm(g.y));
  let ar = unpack4x8unorm(g.z);
  let alb = ar.xyz * ar.xyz;
  let rough = max(ar.w, .14);
  let A = textureLoad(fA, px, 0);
  let B = textureLoad(fB, px, 0).xyz;
  let C = textureLoad(fC, px, 0).xyz;
  var near: vec4f;
  for (var k = 0; k < 4; k++) {
    near[k] = mix(.026, 1., smoothstep(.27, 1.4, distance(p, lights.P[k].xyz)));
  }
  let I = lights.I * near;
  let Is = dot(I, vec4f(.25));
  let metal = m == M_BRASS;
  let dif = select(alb, vec3f(0), metal);
  let f0 = select(vec3f(.04), alb, metal);
  let moon = MOON * U.fire.w * .42;
  let dark = 1. - min(U.par.y, 1.); // without a fire the eye adapts to the moonlight
  var c =
    dif
      / PI
      * (vec3f(.22, .29, .48) * (.35 + U.fire.w) * dark * dark * (.45 + .35 * n.z + .2 * n.y)
        + dot(A, I) * FIRE
        + B * Is * 4. * FIRE * 1.35
        + C * moon
        + vec3f(.0035, .0045, .008) * (.4 + U.fire.w)
        + FIRE * (.05 * min(U.par.y, 1.) + .012 * Is));
  let v = -rd;
  let nv = max(dot(n, v), 0.);
  let fres = f0 + (1. - f0) * pow(1. - nv, 5.) * (1. - rough * .8);
  if (rough < .75) {
    for (var k = 0u; k < 4u; k++) {
      let d = lights.P[k].xyz - p;
      let r2 = max(dot(d, d), .012);
      let l = d / sqrt(r2);
      let nl = max(dot(n, l), 0.);
      let vis = clamp(A[k] / max(nl / r2, 1e-4), 0., 1.);
      c +=
        fres
          * min(ggx(n, v, l, max(rough, .30)), 14.)
          * nl
          * vis
          * I[k]
          / r2
          * FIRE
          * select(1., .35, rough < .5);
    }
    // Reflection of the flames in the floor, on stone and brass
    if (rough < .62) {
      let r3 = rnd3(vec3u(vec2u(px), u32(U.tm.z))) - .5;
      let r = normalize(reflect(rd, normalize(n + r3 * rough * rough * .55)));
      let b = boxT(p, r, U.d0.xyz, U.d0.xyz + U.d1.xyz);
      if (b.y > max(b.x, 0.) && dot(r, n) > 0.) {
        let q = p + n * .003;
        if (!occl(q, r, max(b.x, 0.) + .03, 0.)) {
          var e = vec3f(0);
          let st = (b.y - max(b.x, 0.)) / 20.;
          for (var k = 0.; k < 20.; k += 1.) {
            let s = p + r * (max(b.x, 0.) + st * (k + .5 + r3.x));
            let y = textureSampleLevel(sca, lin, (s - U.d0.xyz) / U.d1.xyz, 0.).x;
            e += flameCol(y) * flameDen(y) * st * FLAME;
          }
          c += fres * e * 1.6;
        }
      }
      c += fres * (B * Is * 4. * FIRE + C * moon) * .25;
    }
  }
  if (m == M_LOG) {
    let z = logState(logs[(g.w >> 8u) - 1u], p);
    let hot = smoothstep(.34, .95, z.x);
    c +=
      glow(p, (.52 + .40 * hot + .40 * (1. - z.y) + U.misc.w * .2) * smoothstep(0., .45, hot))
        * (.25 + .75 * hot)
        * (.22 + .48 * (1. - z.y));
    c += vec3f(1., .12, .012) * smoothstep(.10, .0, abs(z.x - .46)) * z.y * .22 * nz(p * 55.).x; // smoldering burn front
  }
  if (m == M_COAL) {
    let z = bedState(p);
    let hot = smoothstep(.28, .95, z.x);
    c += glow(p + 3., 1.62 * (.9 + .3 * U.misc.w) * hot * (1.02 - .34 * n.y)) * .6;
  }
  if (m == M_FBOX && n.y > .5) {
    let u = bedUV(p);
    if (all(u > vec2f(-.06)) && all(u < vec2f(1.06))) {
      let e = smoothstep(1.05, .55, length(u * 2. - 1.));
      c += glow(p * 1.7 + 9., 1.35 * e * smoothstep(.28, .95, bedState(p).x) * (.9 + .5 * U.misc.w)) * .45;
    }
  }
  return vec4f(min(c, vec3f(40)), 1);
}
