// Ground of the meadow. f, ff = coarse and fine noise

fn groundCol(p: vec3f, f: f32, ff: f32) -> vec3f {
  let soil = mix(vec3f(.060, .042, .026), vec3f(.125, .090, .055), ff);
  let turf = mix(vec3f(.030, .050, .014), vec3f(.085, .105, .036), ff * .6 + f * .4);
  let grown = smoothstep(.0, .5, untrodden(p.xz) + .5 * (f - .5));
  // Further out, where there are no blades, the meadow is as bright as their tips
  return mix(soil, turf * mix(.5, 1.15, smoothstep(3., 8., distance(p, U.pos.xyz))), grown);
}
