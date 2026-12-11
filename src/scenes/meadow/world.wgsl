// Meadow under a wide sky, with hills and a line of trees in the distance

const MOON_DIR = vec3f(.5494, .3923, -.7377);
const SKY_FILL = .22;
const GRASS_H = .15;
const GRASS_DARK = vec3f(.045, .085, .022);
const GRASS_LIGHT = vec3f(.16, .17, .060);
const GROUND_ALB = vec3f(.07, .085, .035);
const LEAVES = 0.;
const LEAF_SIZE = .07;

fn grassAt(p: vec2f) -> f32 {
  let height = .55 + .45 * smoothstep(.3, .7, nz(vec3f(p * .7, 1.)).x * .6 + nz(vec3f(p * 2.3, 8.)).y * .4);
  return GRASS_H * height * untrodden(p);
}

fn haze() -> vec3f {
  return vec3f(.032, .048, .082) * (.22 + 1.1 * U.fire.w);
}

fn sky(p: vec3f, rd: vec3f) -> vec3f {
  let a = atan2(rd.x, rd.z);
  let slope = rd.y / max(length(rd.xz), 1e-3);
  let ring = vec2f(sin(a), cos(a)); // closes the horizon without a seam
  var c = nightSky(rd);
  let far_ = .085 + .10 * (fbm(vec3f(ring * 1.3, 2.)) - .4) + .02 * fbm(vec3f(ring * 6., 4.));
  c = mix(c, haze() * .62, smoothstep(.0, .004, far_ - slope));
  let near_ = .030 + .07 * (fbm(vec3f(ring * 1.9, 9.)) - .4);
  c = mix(c, haze() * .34, smoothstep(.0, .003, near_ - slope));
  let edge = smoothstep(.35, .6, nz(vec3f(ring * 1.5, 6.)).x); // gaps in the tree line
  c = mix(c, haze() * .15, conifers(a, slope, 150., .05, .135, 17.) * edge);
  c = mix(c, haze() * .13, smoothstep(.0, .004, .022 + .02 * fbm(vec3f(ring * 22., 3.)) - slope));
  return c + haze() * .5 * exp(-max(slope, 0.) * 26.); // ground mist
}

fn atmosphere(c: vec3f, rd: vec3f, t: f32) -> vec3f {
  return mix(haze() * .6, c, exp(-max(t - 6., 0.) * .022));
}
