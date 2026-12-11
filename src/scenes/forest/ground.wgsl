// Ground of the forest. f, ff = coarse and fine noise

fn groundCol(p: vec3f, f: f32, ff: f32) -> vec3f {
  let l = leaves(p.xz, LEAF_SIZE);
  let soil = mix(vec3f(.040, .027, .018), vec3f(.095, .062, .038), ff);
  let needles = mix(soil, vec3f(.15, .085, .042), smoothstep(.5, .7, nz(p * vec3f(90., 0., 35.)).x) * .7);
  let leaf = mix(mix(vec3f(.20, .10, .04), vec3f(.27, .17, .07), l.y), vec3f(.12, .05, .028), step(.7, l.y));
  var c = mix(needles, leaf * l.z, step(.42, l.x) * .85);
  let moss = smoothstep(.56, .70, nz(vec3f(p.xz * .8, 5.)).z * .75 + .25 * f) * untrodden(p.xz);
  c = mix(c, mix(vec3f(.035, .055, .014), vec3f(.085, .115, .030), ff), moss * .85);
  return c;
}
