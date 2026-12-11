// Ray tracing of primitives and logs. The scene adds its own surroundings with shell()

struct Hit {
  t: f32,
  n: vec3f,
  m: u32,
  id: i32,
}

fn rbox(ro0: vec3f, rd0: vec3f, size: vec3f, rad: f32) -> f32 {
  let m = 1. / rd0;
  let n = m * ro0;
  let k = abs(m) * (size + rad);
  let t1 = -n - k;
  let t2 = -n + k;
  let tN = max(max(t1.x, t1.y), t1.z);
  let tF = min(min(t2.x, t2.y), t2.z);
  if (tN > tF || tF < 0.) {
    return -1.;
  }
  var pos = ro0 + tN * rd0;
  let s = select(vec3f(-1), vec3f(1), pos > vec3f(0));
  let ro = ro0 * s;
  let rd = rd0 * s;
  pos = pos * s - size;
  pos = max(pos, pos.yzx);
  if (min(min(pos.x, pos.y), pos.z) < 0.) {
    return tN;
  }
  let oc = ro - size;
  let dd = rd * rd;
  let oo = oc * oc;
  let od = oc * rd;
  let r2 = rad * rad;
  var t = 1e20;
  {
    let b = od.x + od.y + od.z;
    let h = b * b - (oo.x + oo.y + oo.z - r2);
    if (h > 0.) {
      t = -b - sqrt(h);
    }
  }
  {
    let a = dd.y + dd.z;
    let b = od.y + od.z;
    var h = b * b - a * (oo.y + oo.z - r2);
    if (h > 0.) {
      h = (-b - sqrt(h)) / a;
      if (h > 0. && h < t && abs(ro.x + rd.x * h) < size.x) {
        t = h;
      }
    }
  }
  {
    let a = dd.z + dd.x;
    let b = od.z + od.x;
    var h = b * b - a * (oo.z + oo.x - r2);
    if (h > 0.) {
      h = (-b - sqrt(h)) / a;
      if (h > 0. && h < t && abs(ro.y + rd.y * h) < size.y) {
        t = h;
      }
    }
  }
  {
    let a = dd.x + dd.y;
    let b = od.x + od.y;
    var h = b * b - a * (oo.x + oo.y - r2);
    if (h > 0.) {
      h = (-b - sqrt(h)) / a;
      if (h > 0. && h < t && abs(ro.z + rd.z * h) < size.z) {
        t = h;
      }
    }
  }
  return select(t, -1., t > 1e19);
}

fn cyl(ro: vec3f, rd: vec3f, a: vec3f, b: vec3f, r: f32) -> vec4f {
  let ba = b - a;
  let oc = ro - a;
  let bb = dot(ba, ba);
  let bd = dot(ba, rd);
  let bo = dot(ba, oc);
  let k2 = max(bb - bd * bd, 1e-7);
  let k1 = bb * dot(oc, rd) - bo * bd;
  let k0 = bb * dot(oc, oc) - bo * bo - r * r * bb;
  var h = k1 * k1 - k2 * k0;
  if (h < 0.) {
    return vec4f(-1);
  }
  h = sqrt(h);
  let t = (-k1 - h) / k2;
  let y = bo + t * bd;
  if (y > 0. && y < bb) {
    return vec4f(t, (oc + t * rd - ba * y / bb) / r);
  }
  let t2 = (select(bb, 0., y < 0.) - bo) / bd;
  if (abs(k1 + k2 * t2) < h) {
    return vec4f(t2, ba * sign(y) / sqrt(bb));
  }
  return vec4f(-1);
}

fn roty(v: vec3f, cs: vec2f) -> vec3f {
  return vec3f(cs.x * v.x - cs.y * v.z, v.y, cs.y * v.x + cs.x * v.z);
}

// Triangular prism on the ground: b = half width, height, half length
fn tent(q: Prim, ro: vec3f, rd: vec3f) -> f32 {
  let roof = normalize(q.b.yx);
  let N = array(vec3f(roof, 0), vec3f(-roof.x, roof.y, 0), vec3f(0, -1, 0), vec3f(0, 0, 1), vec3f(0, 0, -1));
  let D = array(q.b.x * roof.x, q.b.x * roof.x, 0., q.b.z, q.b.z);
  var t = vec2f(-1e9, 1e9);
  for (var i = 0; i < 5; i++) {
    let den = dot(N[i], rd);
    let num = D[i] - dot(N[i], ro);
    if (den < 0.) {
      t.x = max(t.x, num / den);
    } else if (den > 0.) {
      t.y = min(t.y, num / den);
    } else if (num < 0.) {
      return -1.;
    }
  }
  return select(-1., t.x, t.x < t.y);
}

// Ring of conifer branches: open cone with a ragged lower edge. b = lower radius, upper end, upper radius
fn branches(q: Prim, ro: vec3f, rd: vec3f) -> f32 {
  let H = q.b.y - q.a.y;
  let k = (q.b.z - q.b.x) / H;
  let o = ro - q.a.xyz;
  let r = q.b.x + k * o.y;
  let a = dot(rd.xz, rd.xz) - k * k * rd.y * rd.y;
  let b = dot(o.xz, rd.xz) - r * k * rd.y;
  let d = b * b - a * (dot(o.xz, o.xz) - r * r);
  if (d < 0.) {
    return -1.;
  }
  let s = sqrt(d) * sign(a);
  for (var i = -1.; i < 2.; i += 2.) {
    let t = (-b + i * s) / a;
    let p = o + rd * t;
    if (t < 1e-4 || p.y < 0. || p.y > H) {
      continue;
    }
    let u = normalize(p.xz);
    let edge = nz(vec3f(u * 4., q.c.z * 32.)).x * .55 + nz(vec3f(u * 17., q.c.z * 32. + p.y)).y * .45;
    if (p.y > H * (edge * 1.5 - .38)) {
      return t;
    }
  }
  return -1.;
}

fn primT(i: i32, ro: vec3f, rd: vec3f) -> f32 {
  let q = prims[i];
  if (q.b.w < .5) {
    return rbox(roty(ro - q.a.xyz, q.c.xy), roty(rd, q.c.xy), q.b.xyz - q.c.w, q.c.w);
  }
  if (q.b.w < 1.5) {
    return cyl(ro, rd, q.a.xyz, q.b.xyz, q.c.x).x;
  }
  if (q.b.w > 3.5) {
    return branches(q, ro, rd);
  }
  if (q.b.w > 2.5) {
    return tent(q, roty(ro - q.a.xyz, q.c.xy), roty(rd, q.c.xy));
  }
  let oc = ro - q.a.xyz;
  let b = dot(oc, rd);
  let h = b * b - dot(oc, oc) + q.b.x * q.b.x;
  return select(-1., -b - sqrt(max(h, 0.)), h > 0.);
}

fn primN(i: i32, p: vec3f, ro: vec3f, rd: vec3f) -> vec3f {
  let q = prims[i];
  if (q.b.w < .5) {
    let l = roty(p - q.a.xyz, q.c.xy);
    let e = max(abs(l) - (q.b.xyz - q.c.w), vec3f(0));
    return roty(normalize(sign(l) * e + 1e-7), vec2f(q.c.x, -q.c.y));
  }
  if (q.b.w < 1.5) {
    return normalize(cyl(ro, rd, q.a.xyz, q.b.xyz, q.c.x).yzw);
  }
  if (q.b.w > 3.5) {
    let o = p - q.a.xyz;
    let n = normalize(vec3f(normalize(o.xz), (q.b.x - q.b.z) / (q.b.y - q.a.y)).xzy);
    return select(n, -n, dot(n, rd) > 0.);
  }
  if (q.b.w > 2.5) {
    let l = roty(p - q.a.xyz, q.c.xy);
    let roof = normalize(q.b.yx);
    let d = vec2f(dot(vec2f(abs(l.x), l.y), roof) - q.b.x * roof.x, abs(l.z) - q.b.z);
    return
      roty(
        select(vec3f(0, 0, sign(l.z)), vec3f(sign(l.x) * roof.x, roof.y, 0), d.x > d.y),
        vec2f(q.c.x, -q.c.y),
      );
  }
  return normalize(p - q.a.xyz);
}

// Burning logs: bark as a distance field inside a bounding cylinder
fn sdLog(p: vec3f, i: i32) -> f32 {
  let l = logs[i];
  let d = l.b.xyz - l.a.xyz;
  let L = length(d);
  let ax = d / L;
  let q = p - l.a.xyz;
  let y = dot(q, ax);
  let w = q - ax * y;
  let r = l.a.w;
  if (l.c.y > 0.) {
    // firelighters are small blocks
    let e =
      abs(vec3f(y - L * .5, dot(w, l.d.xyz), dot(w, cross(ax, l.d.xyz))))
        - vec3f(L * .5, r * .7, r * .7)
        + .003;
    return length(max(e, vec3f(0))) + min(max(e.x, max(e.y, e.z)), 0.) - .003;
  }
  let u = normalize(w + 1e-6) * 1.6;
  let s = l.c.x;
  let lump = nz(vec3f(y * 5. + s, 0, 0) + u.xyz * .7).x - .5;
  let bark = nz(vec3f(u * 3.2) + ax * y * 11. + s).y * .65 + nz(vec3f(u * 7.) + ax * y * 26. + s).z * .35;
  return
    max(length(w) - r * (.97 + .16 * lump - .17 * bark), abs(y - L * .5) - L * .5 - .004 * nz(p * 90.).x);
}

fn logsT(ro: vec3f, rd: vec3f, tmax: f32, detail: bool) -> vec2f {
  var best = vec2f(tmax, -1);
  var nd = 0;
  let nn = i32(U.misc.x);
  while (nd < nn) {
    let Q = nodes[nd];
    let bb = boxT(ro, rd, Q.lo.xyz, Q.hi.xyz);
    if (bb.x > bb.y || bb.y < 0. || bb.x > best.x) {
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
      let l = logs[i];
      let e = normalize(l.b.xyz - l.a.xyz) * .006;
      let c = cyl(ro, rd, l.a.xyz - e, l.b.xyz + e, l.a.w * select(.93, 1.06, detail));
      if (c.x <= 0. || c.x > best.x) {
        continue;
      }
      if (!detail) {
        best = vec2f(c.x, f32(i));
        continue;
      }
      var t = c.x;
      for (var k = 0; k < 28; k++) {
        let s = sdLog(ro + rd * t, i);
        if (s < .0006) {
          if (t < best.x) {
            best = vec2f(t, f32(i));
          }
          break;
        }
        t += s * .75;
        if (t > c.x + .35) {
          break;
        }
      }
    }
  }
  return best;
}

fn logN(p: vec3f, i: i32) -> vec3f {
  let e = vec2f(.0016, -.0016);
  return
    normalize(
      e.xyy * sdLog(p + e.xyy, i)
        + e.yyx * sdLog(p + e.yyx, i)
        + e.yxy * sdLog(p + e.yxy, i)
        + e.xxx * sdLog(p + e.xxx, i),
    );
}

fn trace(ro: vec3f, rd: vec3f, detail: bool) -> Hit {
  var h = shell(ro, rd);
  var idx = -1;
  for (var g = 0; g < i32(arrayLength(&grps)); g++) {
    let G = grps[g];
    let b = boxT(ro, rd, G.lo.xyz, G.hi.xyz);
    if (b.x > b.y || b.y < 0. || b.x > h.t) {
      g += select(0, i32(G.hi.w), G.lo.w < 0.); // skip everything in a missed cluster
      continue;
    }
    if (G.lo.w < 0.) {
      continue;
    }
    let s = i32(G.lo.w);
    let e = s + i32(G.hi.w);
    for (var i = s; i < e; i++) {
      let t = primT(i, ro, rd);
      if (t > 1e-4 && t < h.t) {
        h.t = t;
        idx = i;
      }
    }
  }
  if (idx >= 0) {
    h.id = idx;
    h.m = u32(prims[idx].a.w);
    h.n = primN(idx, ro + rd * h.t, ro, rd);
  }
  let l = logsT(ro, rd, h.t, detail);
  if (l.y >= 0.) {
    h.t = l.x;
    h.id = i32(l.y);
    h.m = M_LOG;
    let p = ro + rd * h.t;
    if (detail) {
      h.n = logN(p, h.id);
    } else {
      let L = logs[h.id];
      h.n = normalize(cyl(ro, rd, L.a.xyz, L.b.xyz, L.a.w).yzw + vec3f(0, 1e-5, 0));
    }
  }
  return h;
}

fn occl(ro: vec3f, rd: vec3f, tmax: f32, logFree: f32) -> bool {
  if (shell(ro, rd).t < tmax - .002) {
    return true;
  }
  for (var g = 0; g < i32(arrayLength(&grps)); g++) {
    let G = grps[g];
    let b = boxT(ro, rd, G.lo.xyz, G.hi.xyz);
    if (b.x > b.y || b.y < 0. || b.x > tmax) {
      g += select(0, i32(G.hi.w), G.lo.w < 0.); // skip everything in a missed cluster
      continue;
    }
    if (G.lo.w < 0.) {
      continue;
    }
    let s = i32(G.lo.w);
    let e = s + i32(G.hi.w);
    for (var i = s; i < e; i++) {
      let t = primT(i, ro, rd);
      if (t > 1e-4 && t < tmax) {
        return true;
      }
    }
  }
  return logsT(ro, rd, tmax - logFree, false).y >= 0.;
}

// Average albedo for indirect light
fn avgAlb(m: u32) -> vec3f {
  switch (m) {
    case M_SKY: {
      return vec3f(0);
    }
    case M_OAK: {
      return vec3f(.20, .11, .055);
    }
    case M_WOOD: {
      return vec3f(.30, .20, .12);
    }
    default: {
      return sceneAlb(m);
    }
  }
}
