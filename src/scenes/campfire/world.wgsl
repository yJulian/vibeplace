// Open ground under the night sky, shared by the outdoor scenes. Each of them defines MOON_DIR, SKY_FILL, GRASS_H,
// GROUND_ALB, grassAt(), sky() and atmosphere()

const FAR = 200.;
const GRASS_CELL = .055;
const GRASS_RANGE = 9.; // meters around the camera with real blades of grass

fn shell(ro: vec3f, rd: vec3f) -> Hit {
  let t = -ro.y / rd.y;
  if (rd.y < 0. && t < FAR * .7) {
    return Hit(max(t, 0.), vec3f(0, 1, 0), M_GROUND, -1);
  }
  return Hit(FAR, -rd, M_SKY, -1);
}

// Moonlight reaches everything the moon can see, slightly blurred
fn moonE(p: vec3f, n: vec3f, r: vec2f) -> f32 {
  let d = normalize(MOON_DIR + vec3f(r.x - .5, 0, r.y - .5) * .035);
  let e = max(dot(n, d), 0.);
  if (e <= 0. || occl(p, d, 60., 0.)) {
    return 0.;
  }
  return e * .62;
}

// How much is left of the grass: trampled around the fire
fn untrodden(p: vec2f) -> f32 {
  let r = length(p) + .5 * (nz(vec3f(p * 1.7, 4.)).x - .5);
  return smoothstep(.95, 2.0, r);
}

// Blades of grass as leaning cones, one or two in each cell that the ray crosses
fn foliage(ro: vec3f, rd: vec3f, h0: Hit) -> Hit {
  var h = h0;
  if (rd.y > -.004) {
    return h;
  }
  let enter = max((GRASS_H - ro.y) / rd.y, 0.);
  let leave = min(h.t, -ro.y / rd.y);
  if (enter > GRASS_RANGE || enter > leave) {
    return h;
  }
  let pixel = U.misc.y * 2. * U.res.w; // width of a pixel at a distance of 1 m
  var t = enter + 1e-4;
  for (var i = 0; i < 36 && t < leave; i++) {
    let cell = floor((ro.xz + rd.xz * t) / GRASS_CELL);
    let edge = (cell + step(vec2f(0), rd.xz)) * GRASS_CELL;
    let out_ = (edge - ro.xz) / rd.xz;
    let high = grassAt((cell + .5) * GRASS_CELL) * smoothstep(GRASS_RANGE, GRASS_RANGE * .6, t);
    if (high > .008) {
      for (var k = 0u; k < 2u; k++) {
        let id = vec3u(vec3i(vec2i(cell) + 4096, i32(k)));
        let r = rnd3(id);
        let r2 = rnd3(id + vec3u(0, 0, 7));
        let root = vec3f((cell + .15 + .7 * r.xy) * GRASS_CELL, 0.).xzy;
        let sway = (nz(vec3f(root.xz * 1.3 + U.tm.x * .7, U.tm.x * .25)).xy - .5) * (.05 + .5 * U.fire.y);
        let blade =
          vec3f(r2.x - .5 + sway.x, 1., r2.y - .5 + sway.y).xyz
            * vec3f(.7, 1., .7)
            * high
            * (.45 + .55 * r.z);
        // Closest approach of ray and blade
        let w = ro - root;
        let b = dot(rd, blade);
        let c = dot(blade, blade);
        let e = dot(blade, w);
        let s = clamp((e - b * dot(rd, w)) / max(c - b * b, 1e-6), 0., 1.);
        let q = dot(blade * s - w, rd);
        let gap = w + rd * q - blade * s;
        let width = max(.0032 * (1. - s), pixel * q * .45 * (1. - .6 * s));
        if (q > 0. && q < h.t && dot(gap, gap) < width * width) {
          let side = normalize(vec3f(-rd.x, .0, -rd.z));
          h =
            Hit(
              q,
              normalize(vec3f(0, 1, 0) + side * .55 + vec3f(r2.x - .5, 0, r2.y - .5) * .5),
              M_GRASS,
              i32(id.x * 31u + id.y * 17u + k) & 1023,
            );
        }
      }
      if (h.m == M_GRASS) {
        return h;
      }
    }
    t = min(out_.x, out_.y) + 1e-4;
  }
  return h;
}

// Stars, denser along the milky way
fn stars(rd: vec3f) -> vec3f {
  let band = dot(rd, normalize(vec3f(.62, .25, .55)));
  let milky = exp(-band * band * 14.);
  var c = vec3f(.040, .046, .062) * milky * smoothstep(.28, .75, fbm(rd * 5.) + .18 * fbm(rd * 17.));
  for (var i = 0.; i < 2.; i += 1.) {
    let q = rd * (95. + 90. * i);
    let id = floor(q);
    let r = rnd3(vec3u(vec3i(id) + 2048));
    let d = length(normalize(id + .3 + .4 * r.yzx) - rd) * 1000.; // milliradians
    let on = step(.978 - .07 * milky, r.x);
    let bright = pow(fract(r.x * 331.), 6.) * 2.4 + .10;
    let twinkle = .75 + .5 * nz(vec3f(r.yz * 30., U.tm.x * 2.)).x;
    c += on * bright * twinkle * exp(-d * d * 1.3) * mix(vec3f(.75, .85, 1.1), vec3f(1.1, .9, .7), r.z);
  }
  return c;
}

// Gradient, stars and moon
fn nightSky(rd: vec3f) -> vec3f {
  let up = max(rd.y, 0.);
  let light = .30 + 1.2 * U.fire.w;
  var c = mix(vec3f(.030, .047, .085), vec3f(.0045, .009, .026), pow(up, .55)) * light;
  let m = dot(rd, MOON_DIR);
  c += vec3f(.10, .13, .19) * exp((m - 1.) * 45.) * U.fire.w;
  let disc = smoothstep(.99955, .99965, m); // a little larger than in reality
  c += stars(rd) * (1. - disc) * (1.15 - .75 * U.fire.w) * smoothstep(-.02, .25, rd.y);
  let mare = fbm(rd * 55.);
  return c + disc * vec3f(1.0, .97, .88) * (.55 + .9 * mare) * (.5 + 1.1 * U.fire.w);
}

// Silhouettes of conifers on the horizon: azimuth a, slope of the view ray, trees around the whole horizon,
// slope at which their tops lie. Returns the coverage
fn conifers(a: f32, slope: f32, count: f32, lo: f32, hi: f32, seed: f32) -> f32 {
  let u = (a / (2. * PI) + .5) * count;
  var cover = 0.;
  for (var i = -1.; i < 2.; i += 1.) {
    let cell = floor(u) + i;
    let id = cell - count * floor(cell / count);
    let r = h21(vec2f(id + 3., seed));
    let r2 = h21(vec2f(id + 91., seed));
    let top = mix(lo, hi, r);
    let k = (top - slope) / top; // 0 at the top, 1 at eye level
    if (k < 0.) {
      continue;
    }
    let x = abs(u - cell - .5 - (r2 - .5) * .8) / count * 2. * PI / top;
    let saw = fract(k * (11. + 5. * r2) + r + x * 2.);
    let ragged = nz(vec3f(x * 60., k * 55., id * 7.3)).x * .05;
    let w = min(k * .19, .15) * (.55 + .55 * saw) + ragged * min(k * 8., 1.) - .012;
    cover = max(cover, smoothstep(.0, .006, w - x));
  }
  return cover;
}

fn sceneAlb(m: u32) -> vec3f {
  switch (m) {
    case M_GROUND: {
      return GROUND_ALB;
    }
    case M_ROCK: {
      return vec3f(.20, .19, .175);
    }
    case M_CANVAS: {
      return vec3f(.34, .26, .15);
    }
    case M_BARK: {
      return vec3f(.10, .07, .05);
    }
    case M_NEEDLES: {
      return vec3f(.03, .05, .025);
    }
    default: {
      return vec3f(.08, .06, .05);
    }
  }
}
