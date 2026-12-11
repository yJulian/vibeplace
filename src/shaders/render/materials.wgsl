// Procedural materials

fn brick(uv0: vec2f, bond: f32) -> vec4f {
  // x: 1 = brick, 0 = mortar, y: random, zw: cell
  let sz = vec2f(.215, .071);
  var uv = uv0;
  let row = floor(uv.y / sz.y);
  uv.x += bond * .5 * sz.x * (row - 2. * floor(row * .5));
  let c = vec2f(floor(uv.x / sz.x), row);
  let f = fract(uv / sz);
  let e = min(f, 1. - f) * sz;
  let d = min(e.x, e.y);
  return vec4f(smoothstep(.0028, .0085, d + (nz(vec3f(uv * 70., 1.)).x - .5) * .004), h21(c + 17.3), c);
}

fn brickAt(p: vec3f, n: vec3f, m: u32) -> vec4f {
  if (m == M_BREAST && n.z > .5) {
    let q = p.xy - vec2f(0, AYC);
    let r = length(q);
    let a = atan2(q.x, q.y);
    if (r < AR + .222 && abs(a) < .507) {
      let k = brick(vec2f(clamp(r - AR + .0005, .0, .2145), (a + .5045) * (AR + .11) * .993), 0.);
      return k;
    }
    return brick(p.xy + vec2f(.1075, .0), 1.);
  }
  if (abs(n.y) > .75) {
    return brick(p.xz, 1.);
  }
  if (abs(n.x) > .6) {
    return brick(p.zy, 1.);
  }
  if (m == M_FBOX && n.y < -.2) {
    return brick(p.zx, 1.);
  }
  return brick(p.xy, 1.);
}

fn plank(p: vec3f) -> vec4f {
  let w = .145;
  let c = floor(p.x / w);
  let z = p.z + h21(vec2f(c, 3.)) * 2.;
  let L = 1.7;
  let cz = floor(z / L);
  let fx = fract(p.x / w);
  let fz = fract(z / L);
  let e = min(min(fx, 1. - fx) * w, min(fz, 1. - fz) * L);
  return vec4f(smoothstep(.0006, .003, e), h21(vec2f(c, cz)), c, cz);
}

fn flag(p: vec2f) -> vec4f {
  let c = floor(p.x / .52 + .5);
  let f = fract(p.x / .52 + .5);
  let e = min(f, 1. - f) * .52;
  return vec4f(smoothstep(.002, .006, e), h21(vec2f(c, 9.)), c, 0);
}

fn hgt(p: vec3f, n: vec3f, m: u32) -> f32 {
  switch (m) {
    case 3u: {
      if (n.z > .5 && p.y > 1.33) {
        return fbm(p * 14.) * .004;
      }
      let b = brickAt(p, n, m);
      return b.x * .006 + fbm(p * 45.) * .005 * b.x + fbm(p * 90.) * .0015;
    }
    case 5u: {
      let b = brickAt(p, n, m);
      return b.x * .006 + fbm(p * 38.) * .006;
    }
    case 2u: {
      return fbm(p * 9.) * .006;
    }
    case 1u: {
      let k = plank(p);
      return k.x * .0022 + nz(vec3f(p.x * 90., k.y * 40., p.z * 5.)).x * .0005;
    }
    case 6u: {
      let k = flag(p.xz);
      return k.x * .004 + fbm(p * 16.) * .010 + fbm(p * 60.) * .0018;
    }
    case 7u: {
      return fbm(vec3f(p.x * 4., p.y * 38., p.z * 38.)) * .006 + fbm(p * vec3f(10., 90., 90.)) * .0015;
    }
    case 8u: {
      return fbm(p * 130.) * .0012;
    }
    case 10u: {
      return fbm(p * 70.) * .018;
    }
    case 11u: {
      return fbm(vec3f(p.xy * 75., p.z * 9.)) * .006;
    }
    case 15u: {
      return nz(p * vec3f(260., 0., 260.)).x * .0012;
    }
    case 19u: {
      return nz(p * 95.).x * .0016 + fbm(p * 9.) * .010;
    }
    default: {
      return 0.;
    }
  }
}

struct Surf {
  alb: vec3f,
  rough: f32,
  n: vec3f,
}

fn rug(p: vec2f) -> vec3f {
  let h = vec2f(1.2, .72);
  let d = min(h.x - abs(p.x), h.y - abs(p.y));
  let red = vec3f(.19, .030, .024);
  let blue = vec3f(.035, .05, .10);
  let cream = vec3f(.38, .29, .18);
  var c = red;
  if (d < .20) {
    c = blue;
    let s = select(p.x, p.y, h.x - abs(p.x) < h.y - abs(p.y));
    let f = abs(fract(s / .12) - .5) + abs((d - .11) / .12);
    c = mix(c, cream, step(f, .30));
    c = mix(c, red, step(f, .14));
  }
  if (abs(d - .205) < .010 || abs(d - .028) < .008) {
    c = cream;
  }
  if (d > .215) {
    let q = abs(p) / vec2f(.74, .40);
    let r = q.x + q.y;
    c = mix(c, blue, step(r, 1.));
    c = mix(c, cream, step(abs(r - 1.), .035));
    c = mix(c, red, step(r, .6));
    c = mix(c, cream, step(abs(r - .6), .03));
    c = mix(c, blue, step(r, .25));
    let g = abs(fract(p / .13) - .5);
    c = mix(c, cream, step(g.x + g.y, .13) * step(1.08, r) * .8);
  }
  return c;
}

fn painting(p: vec2f) -> vec3f {
  // p in 0..1
  var c = mix(vec3f(.62, .36, .20), vec3f(.10, .17, .27), smoothstep(.35, 1., p.y));
  c = mix(c, vec3f(.85, .62, .36), smoothstep(.075, .06, length((p - vec2f(.68, .62)) * vec2f(1.4, 1.))));
  for (var i = 0.; i < 4.; i += 1.) {
    let y = .60 - i * .13 + .22 * (fbm(vec3f(p.x * (3. + i * 1.5) + i * 9., i * 4., 0.)) - .5) * 2.;
    c = mix(c, mix(vec3f(.30, .27, .30), vec3f(.025, .04, .035), i / 3.), smoothstep(0., .012, y - p.y));
  }
  return c * (.85 + .3 * nz(vec3f(p * 60., 2.)).x);
}

fn surface(p: vec3f, h: Hit) -> Surf {
  var s = Surf(vec3f(.3), .8, h.n);
  let m = h.m;
  let n = h.n;
  let e = .0011;
  let h0 = hgt(p, n, m);
  let g =
    vec3f(hgt(p + vec3f(e, 0, 0), n, m), hgt(p + vec3f(0, e, 0), n, m), hgt(p + vec3f(0, 0, e), n, m)) - h0;
  let gr = g / e;
  s.n = normalize(n - (gr - n * dot(gr, n)) * .8);
  let f = fbm(p * 7.);
  let ff = fbm(p * 42.);
  switch (m) {
    case 1u: {
      let k = plank(p);
      let gnr =
        nz(vec3f(p.x * 55. + k.y * 30., k.y * 91., p.z * 2.6)).x * .6 + nz(
          vec3f(p.x * 140., k.y * 51., p.z * 7.),
        ).y * .4;
      s.alb = mix(vec3f(.13, .06, .028), vec3f(.31, .165, .08), gnr * .7 + k.y * .4) * (.25 + .75 * k.x);
      s.rough = .30 + .22 * gnr;
    }
    case 2u: {
      s.alb = vec3f(.56, .49, .40) * (.82 + .32 * f);
      s.rough = .95;
    }
    case 3u: {
      if (n.z > .5 && p.y > 1.33) {
        s.alb = vec3f(.56, .49, .40) * (.82 + .32 * f);
        s.rough = .95;
      } else {
        let b = brickAt(p, n, m);
        var c = mix(vec3f(.24, .075, .042), vec3f(.46, .20, .115), b.y);
        c = mix(c, vec3f(.15, .075, .06), step(.84, b.y));
        c *= .65 + .7 * ff;
        s.alb = mix(vec3f(.36, .31, .26) * (.7 + .5 * ff), c, b.x);
        s.rough = .86;
        let q = p.xy - vec2f(0, AYC);
        let soot = smoothstep(.36, .0, length(q) - AR) * smoothstep(.65, .15, abs(p.x)) * step(.8, p.y);
        s.alb *= 1. - .72 * soot * (.6 + .6 * f);
      }
    }
    case 4u: {
      s.alb = vec3f(.48, .43, .36);
      s.rough = .95;
    }
    case 5u: {
      let b = brickAt(p, n, m);
      let c = mix(vec3f(.20, .085, .055), vec3f(.34, .18, .12), b.y);
      s.alb = mix(vec3f(.21, .18, .155), c, b.x) * (.6 + .8 * ff);
      let soot = smoothstep(.25, 1.05, p.y + .5 * (f - .5)) * smoothstep(.75, .1, abs(p.x));
      s.alb *= .42 * mix(1., .16, soot);
      if (n.y > .5) {
        s.alb =
          mix(
            s.alb,
            vec3f(.30, .28, .26) * (.4 + ff),
            smoothstep(.62, .25, length((p.xz - vec2f(0, -.3)) * vec2f(1., 1.7)) + .3 * (f - .5)),
          );
      }
      s.rough = .95;
    }
    case 6u: {
      let k = flag(p.xz);
      s.alb =
        mix(vec3f(.17, .155, .14), vec3f(.31, .285, .255), f * .7 + k.y * .35)
          * (.4 + .6 * k.x)
          * (.75 + .5 * ff);
      s.rough = .46 + .25 * ff;
    }
    case 7u: {
      let q = prims[h.id];
      let gnr = fbm(vec3f(p.x * 3. + q.c.z * 50., p.y * 30., p.z * 30.));
      s.alb = mix(vec3f(.075, .034, .015), vec3f(.27, .145, .07), gnr);
      s.rough = .5;
    }
    case 8u: {
      s.alb = vec3f(.035, .032, .030) * (.7 + .6 * ff);
      s.rough = .42;
    }
    case 9u: {
      let l = logs[h.id];
      let ax = normalize(l.b.xyz - l.a.xyz);
      let cap = step(.8, abs(dot(n, ax)));
      let z = logState(l, p);
      let ch = clamp(z.w * 1.5 - .35 * (nz(p * 13.).x), 0., 1.);
      let w = nz(vec3f(p.x * 8., p.y * 60., p.z * 60.)).x;
      let bark = mix(vec3f(.10, .055, .03), vec3f(.25, .16, .10), w);
      let dd = p - l.a.xyz;
      let rr = length(dd - ax * dot(dd, ax)) / l.a.w;
      var cut =
        mix(
          vec3f(.50, .34, .19),
          vec3f(.33, .195, .10),
          nz(vec3f(rr * 13. + l.c.x * 3. + nz(dd * 22.).x * 1.6, 0., 0.)).x,
        );
      cut = mix(cut, vec3f(.11, .07, .045), smoothstep(.84, .92, rr));
      s.alb =
        mix(
          mix(bark, cut, cap),
          vec3f(.018, .015, .014) + vec3f(.24, .23, .22) * smoothstep(
            .80 - .45 * (1. - z.y),
            1.05 - .45 * (1. - z.y),
            ff,
          ),
          ch,
        );
      s.rough = .9;
    }
    case 10u: {
      s.alb = mix(vec3f(.02), vec3f(.30, .28, .26), smoothstep(.45, .75, ff + .35 * n.y - .15));
      s.rough = .95;
    }
    case 11u: {
      let q = prims[h.id];
      if (abs(n.z) > .8) {
        let d = p.xy - q.a.xy;
        let r = length(d) / q.c.x;
        let ring = nz(vec3f(r * 13. + q.c.z * 31. + nz(vec3f(d * 22., q.c.z * 9.)).x * 1.6, 0., 0.)).x;
        let crack =
          smoothstep(.05, .0, abs(sin(atan2(d.y, d.x) * 1.5 + q.c.z * 20.)) * r - .0) * step(q.c.z, .55);
        s.alb =
          mix(vec3f(.50, .34, .19), vec3f(.33, .195, .10), ring) * (.8 + .35 * q.c.z) * (1. - .7 * crack);
        s.alb = mix(s.alb, vec3f(.11, .07, .045), smoothstep(.86, .93, r));
      } else {
        s.alb = vec3f(.14, .095, .065) * (.5 + ff);
      }
      s.rough = .9;
    }
    case 12u: {
      s.alb = vec3f(.50, .32, .11);
      s.rough = .24;
    }
    case 13u: {
      s.alb = vec3f(.68, .60, .47);
      s.rough = .5;
    }
    case 14u: {
      let q = prims[h.id];
      let k = q.c.z;
      s.alb =
        mix(
          mix(vec3f(.22, .035, .03), vec3f(.03, .085, .075), step(.3, k)),
          mix(vec3f(.27, .17, .06), vec3f(.04, .05, .12), step(.8, k)),
          step(.55, k),
        );
      s.rough = .6;
      let y = (p.y - q.a.y) / q.b.y;
      if (abs(abs(y) - .7) < .035 && n.z > .5) {
        s.alb = vec3f(.50, .34, .12);
        s.rough = .3;
      }
      if (n.y > .8) {
        s.alb = vec3f(.55, .48, .36);
      }
    }
    case 15u: {
      let q = prims[h.id];
      s.alb = rug(p.xz - q.a.xz) * (.75 + .5 * nz(p * vec3f(150., 0., 150.)).x);
      s.rough = 1.;
    }
    case 16u: {
      let q = prims[h.id];
      s.alb = painting((p.xy - q.a.xy) / q.b.xy * .5 + .5);
      s.rough = .45;
    }
    case 18u: {
      s.alb = vec3f(.06, .13, .14) * (.8 + .4 * f);
      s.rough = .18;
    }
    case 19u: {
      s.alb = vec3f(.085, .125, .085) * (.75 + .5 * ff);
      s.rough = .85;
    }
    case 20u: {
      s.alb = vec3f(.09, .075, .035);
      s.rough = .8;
    }
    default: {}
  }
  return s;
}
