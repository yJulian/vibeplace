// Grid helpers and obstacles shared by the simulation passes

fn cell3() -> vec3f {
  return U.d1.xyz / vec3f(GRID);
}

fn wp(c: vec3i) -> vec3f {
  return U.d0.xyz + (vec3f(c) + .5) * cell3();
}

fn cl(c: vec3i) -> vec3i {
  return clamp(c, vec3i(0), GRID - 1);
}

fn out(c: vec3u) -> bool {
  return any(vec3i(c) >= GRID);
}

// Nearest log to a point: distance, top/bottom position, state slot, surface cell
fn nearLog(p: vec3f, marg: f32, skip: i32) -> vec4f {
  var d = vec4f(9., 0., -1., 0.);
  var nd = 0;
  let nn = i32(U.misc.x);
  while (nd < nn) {
    let Q = nodes[nd];
    if (any(p < Q.lo.xyz - marg) || any(p > Q.hi.xyz + marg)) {
      nd = i32(Q.hi.w);
      continue;
    }
    nd++;
    if (Q.lo.w < 0.) {
      continue;
    }
    let code = i32(Q.lo.w);
    let s0 = code >> 3u;
    for (var i = s0; i < s0 + (code & 7); i++) {
      if (i == skip) {
        continue;
      }
      let l = logs[i];
      let q = p - l.a.xyz;
      let b = l.b.xyz - l.a.xyz;
      let h = dot(q, b) / dot(b, b);
      let w = q - b * clamp(h, 0., 1.);
      let e = length(w) - l.a.w;
      if (e < d.x) {
        let e2 = cross(normalize(b), l.d.xyz);
        let j = i32(floor(fract(atan2(dot(w, e2), dot(w, l.d.xyz)) / (2. * PI) + 1.) * f32(NR))) % NR;
        d = vec4f(e, w.y / l.a.w, l.d.w, f32(clamp(i32(h * f32(NA)), 0, NA - 1) * NR + j));
      }
    }
  }
  return d;
}

// Masonry, hearth and mantel as solid obstacles
fn masonry(p: vec3f) -> bool {
  let x = abs(p.x);
  if (p.y < .22 && x < 1.32 && p.z < .6) {
    return true;
  }
  if (x < 1.2 && p.y > 1.225 && p.y < 1.375 && p.z < .24 && p.z > 0.) {
    return true;
  }
  if (p.z < 0. && x < 1.25) {
    if (p.z > -.12) {
      let q = vec2f(p.x, p.y + .261);
      return x > .612 || dot(q, q) > 1.62;
    }
    return x > .612 + .36 * (p.z + .12) || p.z < -.612;
  }
  return p.z < -.44;
}
