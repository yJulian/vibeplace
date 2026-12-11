// Materials of the outdoor scenes

// Scattered leaves: random ellipses in a grid. x = height, y = random, z = coverage
fn leaves(p: vec2f, size: f32) -> vec3f {
  var best = vec3f(0);
  let g = p / size;
  for (var i = 0; i < 9; i++) {
    let c = floor(g) + vec2f(f32(i % 3 - 1), f32(i / 3 - 1));
    let r = rnd3(vec3u(vec3i(vec2i(c) + 4096, 5)));
    let a = r.z * 2. * PI;
    let q = g - c - r.xy;
    let l = vec2f(dot(q, vec2f(cos(a), sin(a))), dot(q, vec2f(-sin(a), cos(a))));
    let d = abs(l.x) / .62 + l.y * l.y * 9.;
    let z = fract(r.z * 77.) + .01;
    if (d < 1. && z > best.x) {
      best = vec3f(z, fract(r.x * 53.), smoothstep(.06, .12, abs(l.y)) * .4 + .6);
    }
  }
  return best;
}

fn ash(p: vec2f) -> f32 {
  return smoothstep(.56, .34, length(p) + .14 * (nz(vec3f(p * 9., 2.)).x - .5));
}

fn sceneHgt(p: vec3f, n: vec3f, m: u32) -> f32 {
  switch (m) {
    case M_GROUND: {
      var litter = 0.;
      if (LEAVES > 0. && distance(p, U.pos.xyz) < 6.) {
        litter = leaves(p.xz, LEAF_SIZE).x * .006 * (1. - ash(p.xz));
      }
      return fbm(p * 5.) * .030 + fbm(p * 31.) * .012 + litter;
    }
    case M_ROCK: {
      return fbm(p * 8.) * .05 + fbm(p * 47.) * .008;
    }
    case M_BARK: {
      let q = p * vec3f(17., 2.6, 17.);
      return abs(nz(q + nz(p * 3.).xyz * 2.).x - .5) * .050 + fbm(p * vec3f(50., 16., 50.)) * .010;
    }
    case M_NEEDLES: {
      return fbm(p * 30.) * .10;
    }
    case M_CANVAS: {
      return fbm(p * 2.2) * .05 + nz(p * 160.).x * .0006;
    }
    case M_FABRIC: {
      return nz(p * 190.).x * .0008 + fbm(p * 7.) * .012;
    }
    default: {
      return 0.;
    }
  }
}

// f, ff = coarse and fine noise
fn sceneSurface(s0: Surf, p: vec3f, h: Hit, f: f32, ff: f32) -> Surf {
  var s = s0;
  s.rough = .95;
  switch (h.m) {
    case M_GROUND: {
      let burnt = ash(p.xz);
      s.alb = groundCol(p, f, ff);
      let grey = vec3f(.23, .215, .20) * (.35 + ff) * mix(.35, 1., smoothstep(.45, .6, f));
      s.alb = mix(s.alb, grey, burnt);
      s.alb *= 1. - .55 * smoothstep(.85, .5, length(p.xz)) * (1. - burnt); // scorched rim
    }
    case M_GRASS: {
      let r = fract(f32(h.id) * .618);
      let high = clamp(p.y / GRASS_H, 0., 1.);
      s.alb = mix(GRASS_DARK, GRASS_LIGHT, r) * mix(.18, 1.1, high);
    }
    case M_ROCK: {
      s.alb = mix(vec3f(.13, .125, .12), vec3f(.30, .28, .255), f) * (.6 + .7 * ff);
      let soot = smoothstep(.62, .46, length(p.xz)) * smoothstep(.0, .05, p.y);
      s.alb *= 1. - .6 * soot;
      s.rough = .8;
    }
    case M_BARK: {
      let ridge = nz(p * vec3f(17., 2.6, 17.) + nz(p * 3.).xyz * 2.).x;
      s.alb =
        mix(
          vec3f(.045, .032, .025),
          vec3f(.20, .145, .105),
          smoothstep(.0, .35, abs(ridge - .5)) * .7 + .3 * ff,
        );
      s.alb = mix(s.alb, vec3f(.07, .095, .035), smoothstep(.55, .75, f) * smoothstep(1.6, .0, p.y) * .8); // moss
    }
    case M_NEEDLES: {
      s.alb = mix(vec3f(.012, .028, .012), vec3f(.055, .095, .035), ff) * (.6 + .6 * f);
    }
    case M_CANVAS: {
      let q = prims[h.id];
      let l = roty(p - q.a.xyz, q.c.xy);
      s.alb = vec3f(.40, .29, .15) * (.75 + .35 * f + .1 * ff);
      if (abs(h.n.y) < .1) {
        // Entrance with a dark gap between the flaps
        let gap = .30 * (1. - l.y / q.b.y) * (.8 + .4 * f);
        s.alb *= mix(.06, 1., smoothstep(gap - .01, gap + .01, abs(l.x)));
        s.alb *= 1. - .5 * smoothstep(.03, .0, abs(abs(l.x) - gap - .03));
      } else {
        s.alb *= 1. - .35 * smoothstep(.012, .0, abs(abs(l.z) - q.b.z * .5)); // seams
      }
      s.rough = .85;
    }
    case M_FABRIC: {
      let k = prims[h.id].c.z;
      s.alb = mix(vec3f(.17, .045, .03), vec3f(.04, .085, .075), step(.5, k)) * (.8 + .4 * ff);
      s.rough = .9;
    }
    default: {}
  }
  return s;
}
