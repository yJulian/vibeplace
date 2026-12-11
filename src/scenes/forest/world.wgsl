// Clearing in a spruce forest

const MOON_DIR = vec3f(-.4716, .7336, -.4891);
const SKY_FILL = .10;
const GRASS_H = .17;
const GRASS_DARK = vec3f(.028, .055, .016);
const GRASS_LIGHT = vec3f(.085, .115, .035);
const GROUND_ALB = vec3f(.10, .065, .04);
const LEAVES = 1.;
const LEAF_SIZE = .07;

// Tufts between the trees
fn grassAt(p: vec2f) -> f32 {
  let patches = smoothstep(.52, .66, nz(vec3f(p * .9, 1.)).x * .7 + nz(vec3f(p * 2.9, 8.)).y * .3);
  return GRASS_H * patches * untrodden(p);
}

fn sky(p: vec3f, rd: vec3f) -> vec3f {
  let a = atan2(rd.x, rd.z);
  let slope = rd.y / max(length(rd.xz), 1e-3);
  let mist = vec3f(.016, .026, .044) * (.25 + 1.3 * U.fire.w);
  var c = nightSky(rd);
  c = mix(c, mist * .75, conifers(a, slope, 46., .50, .85, 5.));
  c = mix(c, mist * .42, conifers(a, slope, 34., .75, 1.25, 23.));
  c = mix(c, mist * .18, conifers(a, slope, 23., .95, 1.7, 41.));
  // Between the trunks the forest is dark, with a little mist over the ground
  let ring = vec2f(sin(a), cos(a));
  var depth = vec3f(1);
  for (var i = 0.; i < 3.; i += 1.) {
    let k = nz(vec3f(ring * (9. + 8. * i) + slope * .12 * ring.yx, i * 5. + 2.)).x;
    depth *= mix(.42 + .16 * i, 1., smoothstep(.47, .50, k + .02 * nz(vec3f(ring * 60., slope * 30.)).y));
  }
  depth = mix(vec3f(1), depth, smoothstep(.0, .10, slope)); // the ground mist swallows the trunks
  let low = smoothstep(.55, .12, slope);
  return mix(c, mist * mix(.62, .12, smoothstep(.0, .42, slope)) * depth, low);
}

fn atmosphere(c: vec3f, rd: vec3f, t: f32) -> vec3f {
  let mist = vec3f(.016, .026, .044) * (.25 + 1.3 * U.fire.w) * .62;
  return mix(mist, c, exp(-max(t - 4., 0.) * .05));
}
