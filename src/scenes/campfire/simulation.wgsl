// How the open air shapes the fire

fn solid(p: vec3f) -> bool {
  return p.y < 0.;
}

// Where logs share their air
fn inFire(p: vec3f) -> bool {
  return dot(p.xz, p.xz) < .42;
}

// Acceleration of the gas (s) by gusts of wind
fn draft(p: vec3f, s: vec4f, gust: f32) -> vec3f {
  let wind = U.fire.y * smoothstep(0., .5, p.y);
  let side = (nz(vec3f(U.tm.x * .6, 11., 3.)).z - .5) * 2.6;
  // Air streams in from all sides and pulls the flames together
  return
    vec3f((gust + .25) * 4.5, 0, side * 4.) * wind - vec3f(p.x, 0, p.z)
      * 1.4
      * smoothstep(.1, .8, p.y)
      * min(s.x * 2., 1.);
}

// Whether sparks may start here
fn sparkSource(p: vec3f) -> bool {
  return dot(p.xz, p.xz) < .4;
}

// Above the simulated volume sparks keep rising on the warm air and drift with the wind
fn sparkForce(p: vec3f) -> vec3f {
  let high = smoothstep(.9, 1.6, p.y);
  return vec3f((.3 + 2. * U.fire.y) * high, 1.9 * high + .4, .3 * high);
}

// Sparks bounce off the ground. Returns whether the spark is gone
fn confineSpark(before: vec3f, pos: ptr<function, vec3f>, vel_: ptr<function, vec3f>) -> bool {
  if ((*pos).y < .008) {
    (*pos).y = .008;
    *vel_ = *vel_ * vec3f(.5, -.3, .5);
  }
  return (*pos).y > 5.5;
}
