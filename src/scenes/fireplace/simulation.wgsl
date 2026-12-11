// How the fireplace shapes the fire

// Masonry, hearth and mantel as solid obstacles
fn solid(p: vec3f) -> bool {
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

// Where logs share the air that the chimney draws in
fn inFire(p: vec3f) -> bool {
  return p.z < .02 && abs(p.x) < .63;
}

// Acceleration of the gas (s) by gusts and the chimney
fn draft(p: vec3f, s: vec4f, gust: f32) -> vec3f {
  var a = vec3f(gust * U.fire.y * 9., 0, 0);
  if (p.z < .3 && abs(p.x) < .75) {
    a.z -= .5 * s.x + abs(gust) * U.fire.y * 1.5;
  }
  if (inFire(p)) {
    a.x -= p.x * 2.2 * smoothstep(.48, 1.15, p.y);
  }
  return a;
}

// Whether sparks may start here
fn sparkSource(p: vec3f) -> bool {
  return p.z <= -.05 && abs(p.x) <= .61;
}

fn sparkForce(p: vec3f) -> vec3f {
  return
    vec3f(
      0,
      smoothstep(.75, 1., p.y) * 3.,
      -smoothstep(-.22, -.06, p.z) * 9. - smoothstep(.65, .95, p.y) * smoothstep(-.34, -.14, p.z) * 14.,
    );
}

// Keeps sparks inside the firebox. Returns whether the spark left through the chimney
fn confineSpark(before: vec3f, pos: ptr<function, vec3f>, vel_: ptr<function, vec3f>) -> bool {
  var p = *pos;
  var v = *vel_;
  if (p.y < .225) {
    p.y = .225;
    v = v * vec3f(.6, -.3, .6);
  }
  if (p.z < -.61) {
    p.z = -.61;
    v.z = abs(v.z) * .3;
  }
  let front = select(-.03, -.14, p.y > .80);
  if (p.z > front) {
    p.z = max(front, before.z - .03);
    v.z = -abs(v.z) * .4;
  }
  let wall = min(.62, .62 + .36 * (p.z + .12)) - .01;
  if (abs(p.x) > wall) {
    p.x = sign(p.x) * wall;
    v.x *= -.3;
  }
  *pos = p;
  *vel_ = v;
  return p.y > 1.5;
}
