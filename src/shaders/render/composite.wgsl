// Puts the flames over the room, with heat haze

@fragment
fn fs(i: VO) -> @location(0) vec4f {
  let rd = camRay(i.p.xy);
  var uv = i.uv;
  let t = dot(FIRE_CENTER - U.pos.xyz, U.F.xyz) / dot(rd, U.F.xyz); // plane through the fire that faces the camera
  let p = U.pos.xyz + rd * t;
  let u = (p - U.d0.xyz) / U.d1.xyz; // heat haze
  if (t > 0. && all(u.xy > vec2f(0)) && all(u.xy < vec2f(1))) {
    let h =
      textureSampleLevel(sca, lin, u - vec3f(0, .06, 0), 0.).x
        * smoothstep(.0, .2, u.y)
        * smoothstep(1., .8, u.y);
    uv += (nz(p * 30. - vec3f(0, U.tm.x * 14., 0)).xy - .5) * h * .0055 / (t * U.misc.y);
  }
  let f = textureLoad(fireT, vec2i(i.p.xy), 0);
  return vec4f(textureSampleLevel(surfT, lin, uv, 0.).xyz * f.w + f.xyz, 1);
}
