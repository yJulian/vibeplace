// Bindings, constants and helpers shared by every pass

struct Log {
  a: vec4f,
  b: vec4f,
  c: vec4f,
  d: vec4f,
} // a = end 1 + radius, b = end 2, c = random seed + firelighter flag, d = reference direction + state slot

struct Prim {
  a: vec4f,
  b: vec4f,
  c: vec4f,
} // b.w: 0 = rounded box, 1 = cylinder, 2 = sphere, 3 = tent, 4 = conifer branches, see scenes/geometry.js

struct Grp {
  lo: vec4f,
  hi: vec4f,
} // AABB, lo.w = start, hi.w = count. Cluster: lo.w = -1, hi.w = number of groups that follow in it

struct Frame {
  pos: vec4f,
  R: vec4f,
  U: vec4f,
  F: vec4f,
  pPos: vec4f,
  pR: vec4f,
  pU: vec4f,
  pF: vec4f,
  res: vec4f,
  jit: vec4f,
  tm: vec4f, // time, dt, frame, max. samples
  fire: vec4f, // strength, draft, spark rate, moonlight
  poke: vec4f, // position, impulse
  misc: vec4f, // BVH node count, tan(fov/2), aspect ratio, ember boost
  par: vec4f, // log count, ember level, extinguish, air per log
  ign: vec4f, // ignition point, strength
  d0: vec4f,
  d1: vec4f,
  d0P: vec4f,
  d1P: vec4f, // simulation volume (corner, size), now and in the previous frame: grows with the fire
  pour: vec4f, // where spirit lands, strength
  mouth: vec4f, // mouth of the bottle
}

@group(0) @binding(0) var<uniform> U: Frame;
@group(0) @binding(1) var<storage, read> prims: array<Prim>;
@group(0) @binding(2) var<storage, read> grps: array<Grp>;
@group(0) @binding(3) var noiseT: texture_3d<f32>;
@group(0) @binding(4) var rep: sampler;
@group(0) @binding(5) var lin: sampler;
@group(0) @binding(6) var<storage, read> logs: array<Log>;
@group(0) @binding(7) var<storage, read> nodes: array<Grp>; // pre-order BVH: lo.w = start*8+count (or -1), hi.w = skip target

const PI = 3.14159265;
const GRID = vec3i(144, 96, 104);

fn nz(p: vec3f) -> vec4f {
  let i = floor(p);
  let f = fract(p);
  return textureSampleLevel(noiseT, rep, (i + f * f * (3. - 2. * f) + .5) / 32., 0.);
}

fn fbm(p: vec3f) -> f32 {
  return nz(p).x * .55 + nz(p * 2.03 + 7.1).y * .28 + nz(p * 4.1 + 3.7).z * .17;
}

fn h21(p: vec2f) -> f32 {
  var q = fract(vec3f(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

fn pcg3(v0: vec3u) -> vec3u {
  var v = v0 * 1664525u + 1013904223u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v ^= v >> vec3u(16u);
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  return v;
}

fn rnd3(v: vec3u) -> vec3f {
  return vec3f(pcg3(v) >> vec3u(8u)) / 16777216.;
}

fn ign(p: vec2f) -> f32 {
  return fract(52.9829189 * fract(dot(p, vec2f(.06711056, .00583715))));
}

fn camRay(px: vec2f) -> vec3f {
  let n = (px * U.res.zw * 2. - 1.) * vec2f(1, -1) * U.misc.y;
  return normalize(U.F.xyz + n.x * U.misc.z * U.R.xyz + n.y * U.U.xyz);
}

fn prevRay(px: vec2f) -> vec3f {
  let n = (px * U.res.zw * 2. - 1.) * vec2f(1, -1) * U.misc.y;
  return normalize(U.pF.xyz + n.x * U.misc.z * U.pR.xyz + n.y * U.pU.xyz);
}

fn prevPx(p: vec3f) -> vec3f {
  let v = p - U.pPos.xyz;
  let z = dot(v, U.pF.xyz);
  let n = vec2f(dot(v, U.pR.xyz) / U.misc.z, dot(v, U.pU.xyz)) / (z * U.misc.y);
  return vec3f((n * vec2f(.5, -.5) + .5) * U.res.xy, z);
}

fn octE(n: vec3f) -> vec2f {
  let a = n.xy / (abs(n.x) + abs(n.y) + abs(n.z));
  let w = (1. - abs(a.yx)) * select(vec2f(-1), vec2f(1), a >= vec2f(0));
  return select(a, w, n.z < 0.);
}

fn octD(e: vec2f) -> vec3f {
  var n = vec3f(e, 1. - abs(e.x) - abs(e.y));
  let t = max(-n.z, 0.);
  n.x += select(t, -t, n.x >= 0.);
  n.y += select(t, -t, n.y >= 0.);
  return normalize(n);
}

// Flame color from the reaction field: red outside, yellow-white inside
fn flameCol(y: f32) -> vec3f {
  let a = mix(vec3f(1., .085, .006), vec3f(1., .23, .022), smoothstep(.16, .50, y));
  return mix(a, vec3f(1., .37, .065), smoothstep(.50, 1.05, y));
}

fn flameDen(y: f32) -> f32 {
  let e = smoothstep(.17, .80, y);
  return e * e;
}

// Wood surface: NA x NR cells per log (lengthwise x around), cell = temperature, fuel, moisture, char. Slot BED is the ember bed.
// Negative moisture is fuel soaked into the surface: spirit, or the wax of a firelighter.
const NA = 16;
const NR = 8;
const NC = 128;
const BED = 384;

fn bedUV(p: vec3f) -> vec2f {
  return (p.xz - BED_LO) / BED_SIZE;
}

fn packPos(p: vec3f) -> u32 {
  let q = vec3u(clamp((p - ORIGIN) / 6., vec3f(0), vec3f(1)) * vec3f(2047., 1023., 2046.));
  return q.x | (q.y << 11u) | ((q.z + 1u) << 21u);
}

fn unpackPos(u: u32) -> vec3f {
  return
    vec3f(
      f32(u & 2047u) / 2047.,
      f32((u >> 11u) & 1023u) / 1023.,
      (f32(u >> 21u) - 1.) / 2046.,
    ) * 6. + ORIGIN;
}

fn boxT(ro: vec3f, rd: vec3f, lo: vec3f, hi: vec3f) -> vec2f {
  let a = (lo - ro) / rd;
  let b = (hi - ro) / rd;
  let mn = min(a, b);
  let mx = max(a, b);
  return vec2f(max(max(mn.x, mn.y), mn.z), min(min(mx.x, mx.y), mx.z));
}

// Tuning: flame brightness, light intensity, exposure, pyrolysis, reaction rate, heat release, burn time in seconds
const FLAME = 15.;
const LIGHTK = .50;
const EXPO = 1.25;
const PYRO = 10.;
const BURN = 7.;
const HEAT = 1.7;
const BURNTIME = 170.;
