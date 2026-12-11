// Light: every glowing cell belongs to the nearest of four clusters (k-means). Clusters provide intensity and centroid,
// plus 32 random real flame positions each that the ray tracer aims its shadow rays at.

@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) g: vec3u) {
  let r = rnd3(vec3u(g.xy, g.z + 1024u * u32(U.tm.z)));
  let c = vec3i(g) * 2 + vec3i(r * 1.999);
  if (any(vec3i(g) * 2 >= GRID) || any(c >= GRID)) {
    return;
  }
  let f = flameDen(textureLoad(sca, c, 0).x);
  let e = u32(f * 16. + r.x);
  if (e == 0u) {
    return;
  }
  let p = wp(c);
  var k = 0u;
  var b = 1e9;
  for (var i = 0u; i < 4u; i++) {
    let d = distance(p, L.P[i].xyz);
    if (d < b) {
      b = d;
      k = i;
    }
  }
  atomicAdd(&L.acc[k * 4u], e);
  let q = vec3u((p + vec3f(3., 0., 1.)) * 64.) * e;
  atomicAdd(&L.acc[k * 4u + 1u], q.x);
  atomicAdd(&L.acc[k * 4u + 2u], q.y);
  atomicAdd(&L.acc[k * 4u + 3u], q.z);
  if (r.y < f * .5) {
    atomicStore(&L.smp[k * 32u + min(u32(r.z * 32.), 31u)], packPos(p));
  }
}
