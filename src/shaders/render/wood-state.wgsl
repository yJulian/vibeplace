// Lookup of the burn state on logs and ember bed

fn cellAt(sl: i32, i: i32, j: i32) -> vec4f {
  return st[sl * NC + clamp(i, 0, NA - 1) * NR + ((j + NR) % NR)];
}

fn logState(l: Log, p: vec3f) -> vec4f {
  let d = l.b.xyz - l.a.xyz;
  let L2 = dot(d, d);
  let q = p - l.a.xyz;
  let h = dot(q, d) / L2;
  let w = q - d * h;
  let e2 = cross(d / sqrt(L2), l.d.xyz);
  let u =
    vec2f(h * f32(NA) - .5, fract(atan2(dot(w, e2), dot(w, l.d.xyz)) / (2. * PI) + 1.) * f32(NR) - .5) + (nz(
      p * 34.,
    ).xy - .5) * vec2f(1.1, 1.3);
  let b = floor(u);
  let f = u - b;
  let i = i32(b.x);
  let j = i32(b.y);
  let s = i32(l.d.w);
  return
    mix(
      mix(cellAt(s, i, j), cellAt(s, i + 1, j), f.x),
      mix(cellAt(s, i, j + 1), cellAt(s, i + 1, j + 1), f.x),
      f.y,
    );
}

fn bedState(p: vec3f) -> vec4f {
  let u = bedUV(p) * vec2f(f32(NA), f32(NR)) - .5 + (nz(p * 40.).xy - .5) * 1.2;
  let b = floor(u);
  let f = u - b;
  let i = i32(b.x);
  let j = clamp(i32(b.y), 0, NR - 1);
  let k = clamp(j + 1, 0, NR - 1);
  return
    mix(
      mix(cellAt(BED, i, j), cellAt(BED, i + 1, j), f.x),
      mix(cellAt(BED, i, k), cellAt(BED, i + 1, k), f.x),
      f.y,
    );
}
