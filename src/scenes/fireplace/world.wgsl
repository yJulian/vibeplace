// The room: walls, chimney breast, firebox and the window with the winter night outside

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
    m = M_SKY;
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

// Nothing grows in the living room
fn foliage(ro: vec3f, rd: vec3f, h: Hit) -> Hit {
  return h;
}

// No haze indoors
fn atmosphere(c: vec3f, rd: vec3f, t: f32) -> vec3f {
  return c;
}

const SKY_FILL = 0.; // moonE covers the whole window

fn moonE(p: vec3f, n: vec3f, r: vec2f) -> f32 {
  let q = vec3f(mix(WLO, WHI, r), WZ + .004);
  let d = q - p;
  let L = length(d);
  let w = d / L;
  let e = max(dot(n, w), 0.) * max(-w.z, 0.) * 1.0 / max(L * L, .03);
  if (e <= 1e-6) {
    return 0.;
  }
  if (occl(p, w, L - .01, 0.)) {
    return 0.;
  }
  return e;
}

// The view through the window
fn sky(p0: vec3f, rd: vec3f) -> vec3f {
  let p = p0.xy;
  let t = U.tm.x;
  let d = rd.xy / max(-rd.z, .2);
  let s = p + d * 9.;
  var c = mix(vec3f(.050, .085, .17), vec3f(.012, .026, .075), smoothstep(0., 6., s.y));
  let mq = length(p + d * 1.6 - vec2f(2.45, 2.20));
  c += vec3f(.22, .30, .46) * exp(-mq * 1.6) * .35;
  for (var i = 0.; i < 3.; i += 1.) {
    let z = 12. - i * 3.5;
    let q = p + d * z;
    let w = 1.6 - i * .25;
    let id = floor(q.x / w);
    let r = h21(vec2f(id, i * 7. + 2.));
    let x = (fract(q.x / w) - .5) * w + (r - .5) * .5;
    let H = 2.2 - i * .65 + r * 1.7;
    let y = (H - q.y) / H;
    let k = fract(y * 8. + r + 2.2 * abs(x));
    let saw = .13 * k * k + .03 * nz(vec3f(q * 9., i)).x;
    let tree = step(abs(x), (y * .40 + saw * min(y * 4., 1.)) * .60) * step(0., y);
    let sn = smoothstep(.25, .0, k) * smoothstep(.35, .65, nz(vec3f(q * 6., i + 4.)).x);
    c =
      mix(
        c,
        mix(vec3f(.020, .036, .062), vec3f(.010, .018, .030), i * .5) + vec3f(.035, .055, .09) * sn,
        tree,
      );
  }
  c =
    mix(
      c,
      vec3f(.075, .115, .20),
      smoothstep(.06, -.06, (p + d * 6.).y - .15 - .15 * nz(vec3f(p.x * 2., 0, 0)).x),
    );
  for (var i = 0.; i < 4.; i += 1.) {
    let z = 1. + i * 1.4;
    var q = (p + d * z) * (5. - i * .4);
    q.y += t * (1.1 - .12 * i) * 2.;
    q.x += sin(t * .5 + i * 2. + q.y * .4) * .5;
    let id = floor(q);
    let r = rnd3(vec3u(vec3i(vec2i(id) + 900, i32(i))));
    let f = fract(q) - .25 - .5 * r.xy;
    c += vec3f(.22, .27, .36) * smoothstep(.055, .015, length(f)) * step(.42, r.z);
  }
  let frost =
    smoothstep(
      .16,
      .0,
      min(p.y - WLO.y, min(p.x - WLO.x, WHI.x - p.x)) + .12 * fbm(vec3f(p * 24., 0.)) - .02,
    );
  return (c + vec3f(.05, .075, .12) * frost) * (.25 + 1.6 * U.fire.w);
}

fn sceneAlb(m: u32) -> vec3f {
  switch (m) {
    case M_FLOOR: {
      return vec3f(.21, .11, .055);
    }
    case M_WALL: {
      return vec3f(.56, .49, .40);
    }
    case M_BREAST: {
      return vec3f(.36, .21, .15);
    }
    case M_CEIL: {
      return vec3f(.48, .43, .36);
    }
    case M_FBOX: {
      return vec3f(.15, .09, .065);
    }
    case M_STONE: {
      return vec3f(.24, .22, .20);
    }
    case M_RUG: {
      return vec3f(.28, .08, .06);
    }
    case M_CHAIR: {
      return vec3f(.12, .16, .12);
    }
    default: {
      return vec3f(.08, .06, .05);
    }
  }
}
