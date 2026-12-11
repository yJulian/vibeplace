// Materials every scene can use. Scenes add their own with sceneHgt() and sceneSurface()

var<private> grain: vec3f; // direction of the fibers in M_WOOD

// Height of the surface relief
fn hgt(p: vec3f, n: vec3f, m: u32) -> f32 {
  switch (m) {
    case M_OAK: {
      return fbm(vec3f(p.x * 4., p.y * 38., p.z * 38.)) * .006 + fbm(p * vec3f(10., 90., 90.)) * .0015;
    }
    case M_IRON: {
      return fbm(p * 130.) * .0012;
    }
    case M_COAL: {
      return fbm(p * 70.) * .018;
    }
    case M_WOOD: {
      // Furrows along the trunk
      let q = (p - grain * dot(p, grain) * .86) * 19.;
      return abs(nz(q + nz(p * 4.).xyz * 1.6).x - .5) * .045 + fbm(p * 45.) * .008;
    }
    default: {
      return sceneHgt(p, n, m);
    }
  }
}

struct Surf {
  alb: vec3f,
  rough: f32,
  n: vec3f,
}

fn surface(p: vec3f, h: Hit) -> Surf {
  var s = Surf(vec3f(.3), .8, h.n);
  let m = h.m;
  let n = h.n;
  if (m == M_WOOD) {
    grain = normalize(prims[h.id].b.xyz - prims[h.id].a.xyz);
  }
  let e = .0011;
  let h0 = hgt(p, n, m);
  let g =
    vec3f(hgt(p + vec3f(e, 0, 0), n, m), hgt(p + vec3f(0, e, 0), n, m), hgt(p + vec3f(0, 0, e), n, m)) - h0;
  let gr = g / e;
  s.n = normalize(n - (gr - n * dot(gr, n)) * .8);
  let f = fbm(p * 7.);
  let ff = fbm(p * 42.);
  switch (m) {
    case M_OAK: {
      let q = prims[h.id];
      let gnr = fbm(vec3f(p.x * 3. + q.c.z * 50., p.y * 30., p.z * 30.));
      s.alb = mix(vec3f(.075, .034, .015), vec3f(.27, .145, .07), gnr);
      s.rough = .5;
    }
    case M_IRON: {
      s.alb = vec3f(.035, .032, .030) * (.7 + .6 * ff);
      s.rough = .42;
    }
    case M_LOG: {
      let l = logs[h.id];
      let ax = normalize(l.b.xyz - l.a.xyz);
      let cap = step(.8, abs(dot(n, ax)));
      let z = logState(l, p);
      let ch = clamp(z.w * 1.5 - .35 * (nz(p * 13.).x), 0., 1.);
      let w = nz(vec3f(p.x * 8., p.y * 60., p.z * 60.)).x;
      let bark = mix(vec3f(.10, .055, .03), vec3f(.25, .16, .10), w);
      let dd = p - l.a.xyz;
      let rr = length(dd - ax * dot(dd, ax)) / l.a.w;
      var cut =
        mix(
          vec3f(.50, .34, .19),
          vec3f(.33, .195, .10),
          nz(vec3f(rr * 13. + l.c.x * 3. + nz(dd * 22.).x * 1.6, 0., 0.)).x,
        );
      cut = mix(cut, vec3f(.11, .07, .045), smoothstep(.84, .92, rr));
      s.alb =
        mix(
          mix(bark, cut, cap),
          vec3f(.018, .015, .014) + vec3f(.24, .23, .22) * smoothstep(
            .80 - .45 * (1. - z.y),
            1.05 - .45 * (1. - z.y),
            ff,
          ),
          ch,
        );
      s.alb *= 1. - .45 * clamp(-z.z, 0., 1.); // soaked
      s.rough = .9;
      if (l.c.y > 0.) {
        s.alb = mix(vec3f(.60, .52, .40) * (.8 + .3 * ff), vec3f(.02), ch * .9); // firelighter
      }
    }
    case M_COAL: {
      s.alb = mix(vec3f(.02), vec3f(.30, .28, .26), smoothstep(.45, .75, ff + .35 * n.y - .15));
      s.rough = .95;
    }
    case M_WOOD: {
      // Cut logs to sit on
      let q = prims[h.id];
      let ax = normalize(q.b.xyz - q.a.xyz);
      let d = p - q.a.xyz;
      if (abs(dot(h.n, ax)) > .8) {
        let r = length(d - ax * dot(d, ax)) / q.c.x;
        let ring = nz(vec3f(r * 13. + q.c.z * 31. + nz(d * 22.).x * 1.6, 0., 0.)).x;
        s.alb = mix(vec3f(.50, .34, .19), vec3f(.33, .195, .10), ring) * (.6 + .5 * ff);
        s.alb = mix(s.alb, vec3f(.11, .07, .045), smoothstep(.90, .95, r));
      } else {
        let furrow = abs(nz((p - ax * dot(p, ax) * .86) * 19. + nz(p * 4.).xyz * 1.6).x - .5);
        s.alb =
          mix(vec3f(.045, .030, .022), vec3f(.19, .135, .095), smoothstep(.0, .30, furrow) * .7 + .3 * ff);
      }
      s.rough = .9;
    }
    case M_BRASS: {
      s.alb = vec3f(.50, .32, .11);
      s.rough = .24;
    }
    case M_GLASS: {
      s.alb = vec3f(.05, .12, .16);
      s.rough = .16;
    }
    case M_LEAF: {
      s.alb = vec3f(.09, .075, .035);
      s.rough = .8;
    }
    default: {
      s = sceneSurface(s, p, h, f, ff);
    }
  }
  return s;
}
