// Room geometry and ray tracing

const M_FLOOR = 1u;
const M_WALL = 2u;
const M_BREAST = 3u;
const M_CEIL = 4u;
const M_FBOX = 5u;
const M_STONE = 6u;
const M_OAK = 7u;
const M_IRON = 8u;
const M_LOG = 9u;
const M_COAL = 10u;
const M_WOOD = 11u;
const M_BRASS = 12u;
const M_WAX = 13u;
const M_BOOK = 14u;
const M_RUG = 15u;
const M_PAINT = 16u;
const M_WIN = 17u;
const M_VASE = 18u;
const M_CHAIR = 19u;
const M_LEAF = 20u;
const RX = 2.9;
const RY = 2.7;
const RZ = 4.6;
const WZ = -.45;
const BX = 1.25; // room, back wall, chimney breast
const HW = .62;
const FY = .22;
const AYC = -.261;
const AR = 1.281;
const ZP = -.12;
const ZB = -.62;
const TOP = 1.6;
const SPL = .36; // firebox with segmental arch
const WLO = vec2f(1.60, .95);
const WHI = vec2f(2.44, 2.15);

struct Hit {
  t: f32,
  n: vec3f,
  m: u32,
  id: i32,
}

fn prof(p: vec2f) -> bool {
  let q = p - vec2f(0, AYC);
  return abs(p.x) < HW && p.y > FY && dot(q, q) < AR * AR;
}

fn roomExit(ro: vec3f, rd: vec3f) -> Hit {
  let s = select(vec3f(-1), vec3f(1), rd > vec3f(0));
  let hi = select(vec3f(-RX, 0, WZ), vec3f(RX, RY, RZ), rd > vec3f(0));
  let t = (hi - ro) / rd;
  if (t.y < t.x && t.y < t.z) {
    return Hit(t.y, vec3f(0, -s.y, 0), select(M_FLOOR, M_CEIL, s.y > 0.), -1);
  }
  if (t.x < t.z) {
    return Hit(t.x, vec3f(-s.x, 0, 0), M_WALL, -1);
  }
  let p = ro + rd * t.z;
  var m = M_WALL;
  if (s.z < 0. && all(p.xy > WLO) && all(p.xy < WHI)) {
    m = M_WIN;
  }
  return Hit(t.z, vec3f(0, 0, -s.z), m, -1);
}

fn shell(ro: vec3f, rd: vec3f) -> Hit {
  var reg = 0;
  if (ro.z < 0. && abs(ro.x) < HW + .01) {
    reg = select(2, 1, ro.z > ZP);
  }
  if (reg == 0) {
    var h = roomExit(ro, rd);
    if (rd.z < 0. && ro.z > 0.) {
      let t = -ro.z / rd.z;
      let p = ro + rd * t;
      if (t < h.t && abs(p.x) < BX) {
        if (!prof(p.xy)) {
          return Hit(t, vec3f(0, 0, 1), M_BREAST, -1);
        }
        reg = 1;
      }
    }
    if (reg == 0) {
      let s = sign(ro.x);
      let t = (s * BX - ro.x) / rd.x;
      if (abs(ro.x) > BX && t > 0. && t < h.t && ro.z + rd.z * t < 0.) {
        h = Hit(t, vec3f(s, 0, 0), M_BREAST, -1);
      }
      return h;
    }
  }
  for (var i = 0; i < 3; i++) {
    if (reg == 0) {
      return roomExit(ro, rd);
    }
    let sx = select(-1., 1., rd.x > 0.);
    let tf = select(1e9, (FY - ro.y) / rd.y, rd.y < 0.);
    if (reg == 1) {
      var h = Hit((sx * HW - ro.x) / rd.x, vec3f(-sx, 0, 0), M_FBOX, -1);
      if (tf < h.t) {
        h = Hit(tf, vec3f(0, 1, 0), M_FBOX, -1);
      }
      let oc = ro.xy - vec2f(0, AYC);
      let a = dot(rd.xy, rd.xy) + 1e-9;
      let b = dot(oc, rd.xy);
      let c = dot(oc, oc) - AR * AR;
      let ta = (-b + sqrt(max(b * b - a * c, 0.))) / a;
      if (ta < h.t) {
        h = Hit(ta, vec3f(-(oc + rd.xy * ta) / AR, 0), M_FBOX, -1);
      }
      let tz = (select(ZP, 0., rd.z > 0.) - ro.z) / rd.z;
      if (h.t < tz) {
        return h;
      }
      reg = select(2, 0, rd.z > 0.);
    } else {
      var h = Hit(1e9, vec3f(0, 0, 1), M_FBOX, -1);
      if (rd.z < 0.) {
        h.t = (ZB - ro.z) / rd.z;
      }
      for (var k = -1.; k < 2.; k += 2.) {
        let den = k * rd.x - SPL * rd.z;
        if (den > 0.) {
          let t = -(k * ro.x - SPL * ro.z - (HW - SPL * ZP)) / den;
          if (t < h.t) {
            h = Hit(t, normalize(vec3f(-k, 0, SPL)), M_FBOX, -1);
          }
        }
      }
      if (tf < h.t) {
        h = Hit(tf, vec3f(0, 1, 0), M_FBOX, -1);
      }
      if (rd.y > 0.) {
        let t = (TOP - ro.y) / rd.y;
        if (t < h.t) {
          h = Hit(t, vec3f(0, -1, 0), M_FBOX, -1);
        }
      }
      if (rd.z > 0.) {
        let t = (ZP - ro.z) / rd.z;
        if (t < h.t) {
          if (prof((ro + rd * t).xy)) {
            reg = 1;
            continue;
          }
          h = Hit(t, vec3f(0, 0, -1), M_FBOX, -1);
        }
      }
      return h;
    }
  }
  return Hit(9., vec3f(0, 0, 1), M_FBOX, -1);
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

fn primT(i: i32, ro: vec3f, rd: vec3f) -> f32 {
  let q = prims[i];
  if (q.b.w < .5) {
    return rbox(roty(ro - q.a.xyz, q.c.xy), roty(rd, q.c.xy), q.b.xyz - q.c.w, q.c.w);
  }
  if (q.b.w < 1.5) {
    return cyl(ro, rd, q.a.xyz, q.b.xyz, q.c.x).x;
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

fn avgAlb(m: u32) -> vec3f {
  switch (m) {
    case 1u: {
      return vec3f(.21, .11, .055);
    }
    case 2u: {
      return vec3f(.56, .49, .40);
    }
    case 3u: {
      return vec3f(.36, .21, .15);
    }
    case 4u: {
      return vec3f(.48, .43, .36);
    }
    case 5u: {
      return vec3f(.15, .09, .065);
    }
    case 6u: {
      return vec3f(.24, .22, .20);
    }
    case 7u: {
      return vec3f(.20, .11, .055);
    }
    case 15u: {
      return vec3f(.28, .08, .06);
    }
    case 11u: {
      return vec3f(.30, .20, .12);
    }
    case 17u: {
      return vec3f(0);
    }
    case 19u: {
      return vec3f(.12, .16, .12);
    }
    default: {
      return vec3f(.08, .06, .05);
    }
  }
}
