import './style.css';

/* ───────────────────────── WGSL: shared code ───────────────────────── */
const COMMON = /* wgsl */`
struct Log{a:vec4f,b:vec4f,c:vec4f,d:vec4f}  // a = end 1 + radius, b = end 2, c = random seed, d = reference direction + state slot
struct Prim{a:vec4f,b:vec4f,c:vec4f} // b.w: 0 = rounded box, 1 = cylinder, 2 = sphere
struct Grp{lo:vec4f,hi:vec4f}        // AABB, lo.w = start, hi.w = count
struct Frame{
  pos:vec4f,R:vec4f,U:vec4f,F:vec4f, pPos:vec4f,pR:vec4f,pU:vec4f,pF:vec4f,
  res:vec4f, jit:vec4f,
  tm:vec4f,     // time, dt, frame, max. samples
  fire:vec4f,   // strength, draft, spark rate, moonlight
  poke:vec4f,   // position, impulse
  misc:vec4f,   // BVH node count, tan(fov/2), aspect ratio, ember boost
  par:vec4f,         // log count, ember level, extinguish, air per log
  ign:vec4f,         // ignition point, strength
  d0:vec4f,d1:vec4f,d0P:vec4f,d1P:vec4f, // simulation volume (corner, size), now and in the previous frame: grows with the fire
}
@group(0) @binding(0) var<uniform> U:Frame;
@group(0) @binding(1) var<storage,read> prims:array<Prim>;
@group(0) @binding(2) var<storage,read> grps:array<Grp>;
@group(0) @binding(3) var noiseT:texture_3d<f32>;
@group(0) @binding(4) var rep:sampler;
@group(0) @binding(5) var lin:sampler;
@group(0) @binding(6) var<storage,read> logs:array<Log>;
@group(0) @binding(7) var<storage,read> nodes:array<Grp>;  // pre-order BVH: lo.w = start*8+count (or -1), hi.w = skip target

const PI=3.14159265;
const GRID=vec3i(144,96,104);

fn nz(p:vec3f)->vec4f{ let i=floor(p); let f=fract(p); return textureSampleLevel(noiseT,rep,(i+f*f*(3.-2.*f)+.5)/32.,0.); }
fn fbm(p:vec3f)->f32{ return nz(p).x*.55+nz(p*2.03+7.1).y*.28+nz(p*4.1+3.7).z*.17; }
fn h21(p:vec2f)->f32{ var q=fract(vec3f(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
fn pcg3(v0:vec3u)->vec3u{ var v=v0*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>vec3u(16u); v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return v; }
fn rnd3(v:vec3u)->vec3f{ return vec3f(pcg3(v)>>vec3u(8u))/16777216.; }
fn ign(p:vec2f)->f32{ return fract(52.9829189*fract(dot(p,vec2f(.06711056,.00583715)))); }

fn camRay(px:vec2f)->vec3f{ let n=(px*U.res.zw*2.-1.)*vec2f(1,-1)*U.misc.y; return normalize(U.F.xyz+n.x*U.misc.z*U.R.xyz+n.y*U.U.xyz); }
fn prevRay(px:vec2f)->vec3f{ let n=(px*U.res.zw*2.-1.)*vec2f(1,-1)*U.misc.y; return normalize(U.pF.xyz+n.x*U.misc.z*U.pR.xyz+n.y*U.pU.xyz); }
fn prevPx(p:vec3f)->vec3f{ let v=p-U.pPos.xyz; let z=dot(v,U.pF.xyz); let n=vec2f(dot(v,U.pR.xyz)/U.misc.z,dot(v,U.pU.xyz))/(z*U.misc.y); return vec3f((n*vec2f(.5,-.5)+.5)*U.res.xy,z); }
fn octE(n:vec3f)->vec2f{ let a=n.xy/(abs(n.x)+abs(n.y)+abs(n.z)); let w=(1.-abs(a.yx))*select(vec2f(-1),vec2f(1),a>=vec2f(0)); return select(a,w,n.z<0.); }
fn octD(e:vec2f)->vec3f{ var n=vec3f(e,1.-abs(e.x)-abs(e.y)); let t=max(-n.z,0.); n.x+=select(t,-t,n.x>=0.); n.y+=select(t,-t,n.y>=0.); return normalize(n); }

// Flame color from the reaction field: red outside, yellow-white inside
fn flameCol(y:f32)->vec3f{
  let a=mix(vec3f(1.,.085,.006),vec3f(1.,.23,.022),smoothstep(.16,.50,y));
  return mix(a,vec3f(1.,.37,.065),smoothstep(.50,1.05,y));
}
fn flameDen(y:f32)->f32{ let e=smoothstep(.17,.80,y); return e*e; }
// Wood surface: NA x NR cells per log (lengthwise x around), cell = temperature, fuel, moisture, char. Slot BED is the ember bed.
const NA=16; const NR=8; const NC=128; const BED=384;
fn bedUV(p:vec3f)->vec2f{ return vec2f((p.x+.40)/.80,(p.z+.47)/.34); }
fn packPos(p:vec3f)->u32{ let q=vec3u(clamp((p+vec3f(3.,0.,1.))/6.,vec3f(0),vec3f(1))*vec3f(2047.,1023.,2046.)); return q.x|(q.y<<11u)|((q.z+1u)<<21u); }
fn unpackPos(u:u32)->vec3f{ return vec3f(f32(u&2047u)/2047.,f32((u>>11u)&1023u)/1023.,(f32(u>>21u)-1.)/2046.)*6.-vec3f(3.,0.,1.); }
fn boxT(ro:vec3f,rd:vec3f,lo:vec3f,hi:vec3f)->vec2f{ let a=(lo-ro)/rd; let b=(hi-ro)/rd; let mn=min(a,b); let mx=max(a,b); return vec2f(max(max(mn.x,mn.y),mn.z),min(min(mx.x,mx.y),mx.z)); }
`;

/* ───────────────────────── WGSL: scene + ray tracing ───────────────────────── */
const SCENE = /* wgsl */`
const M_FLOOR=1u; const M_WALL=2u; const M_BREAST=3u; const M_CEIL=4u; const M_FBOX=5u; const M_STONE=6u; const M_OAK=7u; const M_IRON=8u;
const M_LOG=9u; const M_COAL=10u; const M_WOOD=11u; const M_BRASS=12u; const M_WAX=13u; const M_BOOK=14u; const M_RUG=15u; const M_PAINT=16u;
const M_WIN=17u; const M_VASE=18u; const M_CHAIR=19u; const M_LEAF=20u;
const RX=2.9; const RY=2.7; const RZ=4.6; const WZ=-.45; const BX=1.25;   // room, back wall, chimney breast
const HW=.62; const FY=.22; const AYC=-.261; const AR=1.281; const ZP=-.12; const ZB=-.62; const TOP=1.6; const SPL=.36; // firebox with segmental arch
const WLO=vec2f(1.60,.95); const WHI=vec2f(2.44,2.15);

struct Hit{t:f32,n:vec3f,m:u32,id:i32}

fn prof(p:vec2f)->bool{ let q=p-vec2f(0,AYC); return abs(p.x)<HW&&p.y>FY&&dot(q,q)<AR*AR; }
fn roomExit(ro:vec3f,rd:vec3f)->Hit{
  let s=select(vec3f(-1),vec3f(1),rd>vec3f(0));
  let hi=select(vec3f(-RX,0,WZ),vec3f(RX,RY,RZ),rd>vec3f(0));
  let t=(hi-ro)/rd;
  if(t.y<t.x&&t.y<t.z){ return Hit(t.y,vec3f(0,-s.y,0),select(M_FLOOR,M_CEIL,s.y>0.),-1); }
  if(t.x<t.z){ return Hit(t.x,vec3f(-s.x,0,0),M_WALL,-1); }
  let p=ro+rd*t.z; var m=M_WALL;
  if(s.z<0.&&all(p.xy>WLO)&&all(p.xy<WHI)){ m=M_WIN; }
  return Hit(t.z,vec3f(0,0,-s.z),m,-1);
}
fn shell(ro:vec3f,rd:vec3f)->Hit{
  var reg=0;
  if(ro.z<0.&&abs(ro.x)<HW+.01){ reg=select(2,1,ro.z>ZP); }
  if(reg==0){
    var h=roomExit(ro,rd);
    if(rd.z<0.&&ro.z>0.){
      let t=-ro.z/rd.z; let p=ro+rd*t;
      if(t<h.t&&abs(p.x)<BX){ if(!prof(p.xy)){ return Hit(t,vec3f(0,0,1),M_BREAST,-1); } reg=1; }
    }
    if(reg==0){
      let s=sign(ro.x); let t=(s*BX-ro.x)/rd.x;
      if(abs(ro.x)>BX&&t>0.&&t<h.t&&ro.z+rd.z*t<0.){ h=Hit(t,vec3f(s,0,0),M_BREAST,-1); }
      return h;
    }
  }
  for(var i=0;i<3;i++){
    if(reg==0){ return roomExit(ro,rd); }
    let sx=select(-1.,1.,rd.x>0.);
    let tf=select(1e9,(FY-ro.y)/rd.y,rd.y<0.);
    if(reg==1){
      var h=Hit((sx*HW-ro.x)/rd.x,vec3f(-sx,0,0),M_FBOX,-1);
      if(tf<h.t){ h=Hit(tf,vec3f(0,1,0),M_FBOX,-1); }
      let oc=ro.xy-vec2f(0,AYC); let a=dot(rd.xy,rd.xy)+1e-9; let b=dot(oc,rd.xy); let c=dot(oc,oc)-AR*AR;
      let ta=(-b+sqrt(max(b*b-a*c,0.)))/a;
      if(ta<h.t){ h=Hit(ta,vec3f(-(oc+rd.xy*ta)/AR,0),M_FBOX,-1); }
      let tz=(select(ZP,0.,rd.z>0.)-ro.z)/rd.z;
      if(h.t<tz){ return h; }
      reg=select(2,0,rd.z>0.);
    }else{
      var h=Hit(1e9,vec3f(0,0,1),M_FBOX,-1);
      if(rd.z<0.){ h.t=(ZB-ro.z)/rd.z; }
      for(var k=-1.;k<2.;k+=2.){
        let den=k*rd.x-SPL*rd.z;
        if(den>0.){ let t=-(k*ro.x-SPL*ro.z-(HW-SPL*ZP))/den; if(t<h.t){ h=Hit(t,normalize(vec3f(-k,0,SPL)),M_FBOX,-1); } }
      }
      if(tf<h.t){ h=Hit(tf,vec3f(0,1,0),M_FBOX,-1); }
      if(rd.y>0.){ let t=(TOP-ro.y)/rd.y; if(t<h.t){ h=Hit(t,vec3f(0,-1,0),M_FBOX,-1); } }
      if(rd.z>0.){ let t=(ZP-ro.z)/rd.z; if(t<h.t){ if(prof((ro+rd*t).xy)){ reg=1; continue; } h=Hit(t,vec3f(0,0,-1),M_FBOX,-1); } }
      return h;
    }
  }
  return Hit(9.,vec3f(0,0,1),M_FBOX,-1);
}

fn rbox(ro0:vec3f,rd0:vec3f,size:vec3f,rad:f32)->f32{
  let m=1./rd0; let n=m*ro0; let k=abs(m)*(size+rad);
  let t1=-n-k; let t2=-n+k;
  let tN=max(max(t1.x,t1.y),t1.z); let tF=min(min(t2.x,t2.y),t2.z);
  if(tN>tF||tF<0.){ return -1.; }
  var pos=ro0+tN*rd0; let s=select(vec3f(-1),vec3f(1),pos>vec3f(0));
  let ro=ro0*s; let rd=rd0*s; pos=pos*s-size; pos=max(pos,pos.yzx);
  if(min(min(pos.x,pos.y),pos.z)<0.){ return tN; }
  let oc=ro-size; let dd=rd*rd; let oo=oc*oc; let od=oc*rd; let r2=rad*rad; var t=1e20;
  { let b=od.x+od.y+od.z; let h=b*b-(oo.x+oo.y+oo.z-r2); if(h>0.){ t=-b-sqrt(h); } }
  { let a=dd.y+dd.z; let b=od.y+od.z; var h=b*b-a*(oo.y+oo.z-r2); if(h>0.){ h=(-b-sqrt(h))/a; if(h>0.&&h<t&&abs(ro.x+rd.x*h)<size.x){ t=h; } } }
  { let a=dd.z+dd.x; let b=od.z+od.x; var h=b*b-a*(oo.z+oo.x-r2); if(h>0.){ h=(-b-sqrt(h))/a; if(h>0.&&h<t&&abs(ro.y+rd.y*h)<size.y){ t=h; } } }
  { let a=dd.x+dd.y; let b=od.x+od.y; var h=b*b-a*(oo.x+oo.y-r2); if(h>0.){ h=(-b-sqrt(h))/a; if(h>0.&&h<t&&abs(ro.z+rd.z*h)<size.z){ t=h; } } }
  return select(t,-1.,t>1e19);
}
fn cyl(ro:vec3f,rd:vec3f,a:vec3f,b:vec3f,r:f32)->vec4f{
  let ba=b-a; let oc=ro-a; let bb=dot(ba,ba); let bd=dot(ba,rd); let bo=dot(ba,oc);
  let k2=max(bb-bd*bd,1e-7); let k1=bb*dot(oc,rd)-bo*bd; let k0=bb*dot(oc,oc)-bo*bo-r*r*bb;
  var h=k1*k1-k2*k0; if(h<0.){ return vec4f(-1); }
  h=sqrt(h); let t=(-k1-h)/k2; let y=bo+t*bd;
  if(y>0.&&y<bb){ return vec4f(t,(oc+t*rd-ba*y/bb)/r); }
  let t2=(select(bb,0.,y<0.)-bo)/bd;
  if(abs(k1+k2*t2)<h){ return vec4f(t2,ba*sign(y)/sqrt(bb)); }
  return vec4f(-1);
}
fn roty(v:vec3f,cs:vec2f)->vec3f{ return vec3f(cs.x*v.x-cs.y*v.z,v.y,cs.y*v.x+cs.x*v.z); }
fn primT(i:i32,ro:vec3f,rd:vec3f)->f32{
  let q=prims[i];
  if(q.b.w<.5){ return rbox(roty(ro-q.a.xyz,q.c.xy),roty(rd,q.c.xy),q.b.xyz-q.c.w,q.c.w); }
  if(q.b.w<1.5){ return cyl(ro,rd,q.a.xyz,q.b.xyz,q.c.x).x; }
  let oc=ro-q.a.xyz; let b=dot(oc,rd); let h=b*b-dot(oc,oc)+q.b.x*q.b.x;
  return select(-1.,-b-sqrt(max(h,0.)),h>0.);
}
fn primN(i:i32,p:vec3f,ro:vec3f,rd:vec3f)->vec3f{
  let q=prims[i];
  if(q.b.w<.5){ let l=roty(p-q.a.xyz,q.c.xy); let e=max(abs(l)-(q.b.xyz-q.c.w),vec3f(0)); return roty(normalize(sign(l)*e+1e-7),vec2f(q.c.x,-q.c.y)); }
  if(q.b.w<1.5){ return normalize(cyl(ro,rd,q.a.xyz,q.b.xyz,q.c.x).yzw); }
  return normalize(p-q.a.xyz);
}
// Burning logs: bark as a distance field inside a bounding cylinder
fn sdLog(p:vec3f,i:i32)->f32{
  let l=logs[i]; let d=l.b.xyz-l.a.xyz; let L=length(d); let ax=d/L; let q=p-l.a.xyz; let y=dot(q,ax); let w=q-ax*y; let r=l.a.w;
  let u=normalize(w+1e-6)*1.6; let s=l.c.x;
  let lump=nz(vec3f(y*5.+s,0,0)+u.xyz*.7).x-.5;
  let bark=nz(vec3f(u*3.2)+ax*y*11.+s).y*.65+nz(vec3f(u*7.)+ax*y*26.+s).z*.35;
  return max(length(w)-r*(.97+.16*lump-.17*bark),abs(y-L*.5)-L*.5-.004*nz(p*90.).x);
}
fn logsT(ro:vec3f,rd:vec3f,tmax:f32,detail:bool)->vec2f{
  var best=vec2f(tmax,-1);
  var nd=0; let nn=i32(U.misc.x);
  while(nd<nn){
    let Q=nodes[nd]; let bb=boxT(ro,rd,Q.lo.xyz,Q.hi.xyz);
    if(bb.x>bb.y||bb.y<0.||bb.x>best.x){ nd=i32(Q.hi.w); continue; }
    nd++; if(Q.lo.w<0.){ continue; }
    let code=i32(Q.lo.w); let s0=code>>3u;
    for(var i=s0;i<s0+(code&7);i++){
      let l=logs[i]; let e=normalize(l.b.xyz-l.a.xyz)*.006;
      let c=cyl(ro,rd,l.a.xyz-e,l.b.xyz+e,l.a.w*select(.93,1.06,detail));
      if(c.x<=0.||c.x>best.x){ continue; }
      if(!detail){ best=vec2f(c.x,f32(i)); continue; }
      var t=c.x;
      for(var k=0;k<28;k++){ let s=sdLog(ro+rd*t,i); if(s<.0006){ if(t<best.x){ best=vec2f(t,f32(i)); } break; } t+=s*.75; if(t>c.x+.35){ break; } }
    }
  }
  return best;
}
fn logN(p:vec3f,i:i32)->vec3f{ let e=vec2f(.0016,-.0016); return normalize(e.xyy*sdLog(p+e.xyy,i)+e.yyx*sdLog(p+e.yyx,i)+e.yxy*sdLog(p+e.yxy,i)+e.xxx*sdLog(p+e.xxx,i)); }

fn trace(ro:vec3f,rd:vec3f,detail:bool)->Hit{
  var h=shell(ro,rd); var idx=-1;
  for(var g=0;g<i32(arrayLength(&grps));g++){
    let G=grps[g]; let b=boxT(ro,rd,G.lo.xyz,G.hi.xyz);
    if(b.x>b.y||b.y<0.||b.x>h.t){ continue; }
    let s=i32(G.lo.w); let e=s+i32(G.hi.w);
    for(var i=s;i<e;i++){ let t=primT(i,ro,rd); if(t>1e-4&&t<h.t){ h.t=t; idx=i; } }
  }
  if(idx>=0){ h.id=idx; h.m=u32(prims[idx].a.w); h.n=primN(idx,ro+rd*h.t,ro,rd); }
  let l=logsT(ro,rd,h.t,detail);
  if(l.y>=0.){ h.t=l.x; h.id=i32(l.y); h.m=M_LOG; let p=ro+rd*h.t;
    if(detail){ h.n=logN(p,h.id); }else{ let L=logs[h.id]; h.n=normalize(cyl(ro,rd,L.a.xyz,L.b.xyz,L.a.w).yzw+vec3f(0,1e-5,0)); } }
  return h;
}
fn occl(ro:vec3f,rd:vec3f,tmax:f32,logFree:f32)->bool{
  if(shell(ro,rd).t<tmax-.002){ return true; }
  for(var g=0;g<i32(arrayLength(&grps));g++){
    let G=grps[g]; let b=boxT(ro,rd,G.lo.xyz,G.hi.xyz);
    if(b.x>b.y||b.y<0.||b.x>tmax){ continue; }
    let s=i32(G.lo.w); let e=s+i32(G.hi.w);
    for(var i=s;i<e;i++){ let t=primT(i,ro,rd); if(t>1e-4&&t<tmax){ return true; } }
  }
  return logsT(ro,rd,tmax-logFree,false).y>=0.;
}
fn avgAlb(m:u32)->vec3f{
  switch(m){
    case 1u:{return vec3f(.21,.11,.055);} case 2u:{return vec3f(.56,.49,.40);} case 3u:{return vec3f(.36,.21,.15);} case 4u:{return vec3f(.48,.43,.36);}
    case 5u:{return vec3f(.15,.09,.065);} case 6u:{return vec3f(.24,.22,.20);} case 7u:{return vec3f(.20,.11,.055);} case 15u:{return vec3f(.28,.08,.06);}
    case 11u:{return vec3f(.30,.20,.12);} case 17u:{return vec3f(0);} case 19u:{return vec3f(.12,.16,.12);} default:{return vec3f(.08,.06,.05);}
  }
}
`;

const SURF = /* wgsl */`
fn cellAt(sl:i32,i:i32,j:i32)->vec4f{ return st[sl*NC+clamp(i,0,NA-1)*NR+((j+NR)%NR)]; }
fn logState(l:Log,p:vec3f)->vec4f{
  let d=l.b.xyz-l.a.xyz; let L2=dot(d,d); let q=p-l.a.xyz; let h=dot(q,d)/L2; let w=q-d*h; let e2=cross(d/sqrt(L2),l.d.xyz);
  let u=vec2f(h*f32(NA)-.5,fract(atan2(dot(w,e2),dot(w,l.d.xyz))/(2.*PI)+1.)*f32(NR)-.5)+(nz(p*34.).xy-.5)*vec2f(1.1,1.3);
  let b=floor(u); let f=u-b; let i=i32(b.x); let j=i32(b.y); let s=i32(l.d.w);
  return mix(mix(cellAt(s,i,j),cellAt(s,i+1,j),f.x),mix(cellAt(s,i,j+1),cellAt(s,i+1,j+1),f.x),f.y);
}
fn bedState(p:vec3f)->vec4f{ let u=bedUV(p)*vec2f(f32(NA),f32(NR))-.5+(nz(p*40.).xy-.5)*1.2; let b=floor(u); let f=u-b; let i=i32(b.x); let j=clamp(i32(b.y),0,NR-1); let k=clamp(j+1,0,NR-1);
  return mix(mix(cellAt(BED,i,j),cellAt(BED,i+1,j),f.x),mix(cellAt(BED,i,k),cellAt(BED,i+1,k),f.x),f.y); }
`;

/* ───────────────────────── WGSL: materials ───────────────────────── */
const MATERIAL = /* wgsl */`
fn brick(uv0:vec2f,bond:f32)->vec4f{ // x: 1 = brick, 0 = mortar, y: random, zw: cell
  let sz=vec2f(.215,.071); var uv=uv0; let row=floor(uv.y/sz.y); uv.x+=bond*.5*sz.x*(row-2.*floor(row*.5));
  let c=vec2f(floor(uv.x/sz.x),row); let f=fract(uv/sz); let e=min(f,1.-f)*sz; let d=min(e.x,e.y);
  return vec4f(smoothstep(.0028,.0085,d+(nz(vec3f(uv*70.,1.)).x-.5)*.004),h21(c+17.3),c);
}
fn brickAt(p:vec3f,n:vec3f,m:u32)->vec4f{
  if(m==M_BREAST&&n.z>.5){
    let q=p.xy-vec2f(0,AYC); let r=length(q); let a=atan2(q.x,q.y);
    if(r<AR+.222&&abs(a)<.507){ let k=brick(vec2f(clamp(r-AR+.0005,.0,.2145),(a+.5045)*(AR+.11)*.993),0.); return k; }
    return brick(p.xy+vec2f(.1075,.0),1.);
  }
  if(abs(n.y)>.75){ return brick(p.xz,1.); }
  if(abs(n.x)>.6){ return brick(p.zy,1.); }
  if(m==M_FBOX&&n.y<-.2){ return brick(p.zx,1.); }
  return brick(p.xy,1.);
}
fn plank(p:vec3f)->vec4f{ let w=.145; let c=floor(p.x/w); let z=p.z+h21(vec2f(c,3.))*2.; let L=1.7; let cz=floor(z/L); let fx=fract(p.x/w); let fz=fract(z/L);
  let e=min(min(fx,1.-fx)*w,min(fz,1.-fz)*L); return vec4f(smoothstep(.0006,.003,e),h21(vec2f(c,cz)),c,cz); }
fn flag(p:vec2f)->vec4f{ let c=floor(p.x/.52+.5); let f=fract(p.x/.52+.5); let e=min(f,1.-f)*.52; return vec4f(smoothstep(.002,.006,e),h21(vec2f(c,9.)),c,0); }
fn hgt(p:vec3f,n:vec3f,m:u32)->f32{
  switch(m){
    case 3u:{ if(n.z>.5&&p.y>1.33){ return fbm(p*14.)*.004; } let b=brickAt(p,n,m); return b.x*.006+fbm(p*45.)*.005*b.x+fbm(p*90.)*.0015; }
    case 5u:{ let b=brickAt(p,n,m); return b.x*.006+fbm(p*38.)*.006; }
    case 2u:{ return fbm(p*9.)*.006; }
    case 1u:{ let k=plank(p); return k.x*.0022+nz(vec3f(p.x*90.,k.y*40.,p.z*5.)).x*.0005; }
    case 6u:{ let k=flag(p.xz); return k.x*.004+fbm(p*16.)*.010+fbm(p*60.)*.0018; }
    case 7u:{ return fbm(vec3f(p.x*4.,p.y*38.,p.z*38.))*.006+fbm(p*vec3f(10.,90.,90.))*.0015; }
    case 8u:{ return fbm(p*130.)*.0012; }
    case 10u:{ return fbm(p*70.)*.018; }
    case 11u:{ return fbm(vec3f(p.xy*75.,p.z*9.))*.006; }
    case 15u:{ return nz(p*vec3f(260.,0.,260.)).x*.0012; }
    case 19u:{ return nz(p*95.).x*.0016+fbm(p*9.)*.010; }
    default:{ return 0.; }
  }
}
struct Surf{alb:vec3f,rough:f32,n:vec3f}
fn rug(p:vec2f)->vec3f{
  let h=vec2f(1.2,.72); let d=min(h.x-abs(p.x),h.y-abs(p.y));
  let red=vec3f(.19,.030,.024); let blue=vec3f(.035,.05,.10); let cream=vec3f(.38,.29,.18);
  var c=red;
  if(d<.20){ c=blue; let s=select(p.x,p.y,h.x-abs(p.x)<h.y-abs(p.y)); let f=abs(fract(s/.12)-.5)+abs((d-.11)/.12); c=mix(c,cream,step(f,.30)); c=mix(c,red,step(f,.14)); }
  if(abs(d-.205)<.010||abs(d-.028)<.008){ c=cream; }
  if(d>.215){
    let q=abs(p)/vec2f(.74,.40); let r=q.x+q.y; c=mix(c,blue,step(r,1.)); c=mix(c,cream,step(abs(r-1.),.035)); c=mix(c,red,step(r,.6)); c=mix(c,cream,step(abs(r-.6),.03)); c=mix(c,blue,step(r,.25));
    let g=abs(fract(p/.13)-.5); c=mix(c,cream,step(g.x+g.y,.13)*step(1.08,r)*.8);
  }
  return c;
}
fn painting(p:vec2f)->vec3f{ // p in 0..1
  var c=mix(vec3f(.62,.36,.20),vec3f(.10,.17,.27),smoothstep(.35,1.,p.y));
  c=mix(c,vec3f(.85,.62,.36),smoothstep(.075,.06,length((p-vec2f(.68,.62))*vec2f(1.4,1.))));
  for(var i=0.;i<4.;i+=1.){ let y=.60-i*.13+.22*(fbm(vec3f(p.x*(3.+i*1.5)+i*9.,i*4.,0.))-.5)*2.; c=mix(c,mix(vec3f(.30,.27,.30),vec3f(.025,.04,.035),i/3.),smoothstep(0.,.012,y-p.y)); }
  return c*(.85+.3*nz(vec3f(p*60.,2.)).x);
}
fn surface(p:vec3f,h:Hit)->Surf{
  var s=Surf(vec3f(.3),.8,h.n); let m=h.m; let n=h.n;
  let e=.0011; let h0=hgt(p,n,m);
  let g=vec3f(hgt(p+vec3f(e,0,0),n,m),hgt(p+vec3f(0,e,0),n,m),hgt(p+vec3f(0,0,e),n,m))-h0;
  let gr=g/e; s.n=normalize(n-(gr-n*dot(gr,n))*.8);
  let f=fbm(p*7.); let ff=fbm(p*42.);
  switch(m){
    case 1u:{ let k=plank(p); let gnr=nz(vec3f(p.x*55.+k.y*30.,k.y*91.,p.z*2.6)).x*.6+nz(vec3f(p.x*140.,k.y*51.,p.z*7.)).y*.4;
      s.alb=mix(vec3f(.13,.06,.028),vec3f(.31,.165,.08),gnr*.7+k.y*.4)*(.25+.75*k.x); s.rough=.30+.22*gnr; }
    case 2u:{ s.alb=vec3f(.56,.49,.40)*(.82+.32*f); s.rough=.95; }
    case 3u:{ if(n.z>.5&&p.y>1.33){ s.alb=vec3f(.56,.49,.40)*(.82+.32*f); s.rough=.95; }
      else{ let b=brickAt(p,n,m); var c=mix(vec3f(.24,.075,.042),vec3f(.46,.20,.115),b.y); c=mix(c,vec3f(.15,.075,.06),step(.84,b.y)); c*=.65+.7*ff;
        s.alb=mix(vec3f(.36,.31,.26)*(.7+.5*ff),c,b.x); s.rough=.86;
        let q=p.xy-vec2f(0,AYC); let soot=smoothstep(.36,.0,length(q)-AR)*smoothstep(.65,.15,abs(p.x))*step(.8,p.y); s.alb*=1.-.72*soot*(.6+.6*f); } }
    case 4u:{ s.alb=vec3f(.48,.43,.36); s.rough=.95; }
    case 5u:{ let b=brickAt(p,n,m); let c=mix(vec3f(.20,.085,.055),vec3f(.34,.18,.12),b.y); s.alb=mix(vec3f(.21,.18,.155),c,b.x)*(.6+.8*ff);
      let soot=smoothstep(.25,1.05,p.y+.5*(f-.5))*smoothstep(.75,.1,abs(p.x)); s.alb*=.42*mix(1.,.16,soot); 
      if(n.y>.5){ s.alb=mix(s.alb,vec3f(.30,.28,.26)*(.4+ff),smoothstep(.62,.25,length((p.xz-vec2f(0,-.3))*vec2f(1.,1.7))+.3*(f-.5))); } s.rough=.95; }
    case 6u:{ let k=flag(p.xz); s.alb=mix(vec3f(.17,.155,.14),vec3f(.31,.285,.255),f*.7+k.y*.35)*(.4+.6*k.x)*(.75+.5*ff); s.rough=.46+.25*ff; }
    case 7u:{ let q=prims[h.id]; let gnr=fbm(vec3f(p.x*3.+q.c.z*50.,p.y*30.,p.z*30.)); s.alb=mix(vec3f(.075,.034,.015),vec3f(.27,.145,.07),gnr); s.rough=.5; }
    case 8u:{ s.alb=vec3f(.035,.032,.030)*(.7+.6*ff); s.rough=.42; }
    case 9u:{ let l=logs[h.id]; let ax=normalize(l.b.xyz-l.a.xyz); let cap=step(.8,abs(dot(n,ax)));
      let z=logState(l,p); let ch=clamp(z.w*1.5-.35*(nz(p*13.).x),0.,1.); let w=nz(vec3f(p.x*8.,p.y*60.,p.z*60.)).x;
      let bark=mix(vec3f(.10,.055,.03),vec3f(.25,.16,.10),w); let dd=p-l.a.xyz; let rr=length(dd-ax*dot(dd,ax))/l.a.w; var cut=mix(vec3f(.50,.34,.19),vec3f(.33,.195,.10),nz(vec3f(rr*13.+l.c.x*3.+nz(dd*22.).x*1.6,0.,0.)).x); cut=mix(cut,vec3f(.11,.07,.045),smoothstep(.84,.92,rr));
      s.alb=mix(mix(bark,cut,cap),vec3f(.018,.015,.014)+vec3f(.24,.23,.22)*smoothstep(.80-.45*(1.-z.y),1.05-.45*(1.-z.y),ff),ch); s.rough=.9; }
    case 10u:{ s.alb=mix(vec3f(.02),vec3f(.30,.28,.26),smoothstep(.45,.75,ff+.35*n.y-.15)); s.rough=.95; }
    case 11u:{ let q=prims[h.id]; 
      if(abs(n.z)>.8){ let d=p.xy-q.a.xy; let r=length(d)/q.c.x; let ring=nz(vec3f(r*13.+q.c.z*31.+nz(vec3f(d*22.,q.c.z*9.)).x*1.6,0.,0.)).x; let crack=smoothstep(.05,.0,abs(sin(atan2(d.y,d.x)*1.5+q.c.z*20.))*r-.0)*step(q.c.z,.55);
        s.alb=mix(vec3f(.50,.34,.19),vec3f(.33,.195,.10),ring)*(.8+.35*q.c.z)*(1.-.7*crack); s.alb=mix(s.alb,vec3f(.11,.07,.045),smoothstep(.86,.93,r)); }
      else{ s.alb=vec3f(.14,.095,.065)*(.5+ff); } s.rough=.9; }
    case 12u:{ s.alb=vec3f(.50,.32,.11); s.rough=.24; }
    case 13u:{ s.alb=vec3f(.68,.60,.47); s.rough=.5; }
    case 14u:{ let q=prims[h.id]; let k=q.c.z; s.alb=mix(mix(vec3f(.22,.035,.03),vec3f(.03,.085,.075),step(.3,k)),mix(vec3f(.27,.17,.06),vec3f(.04,.05,.12),step(.8,k)),step(.55,k)); s.rough=.6;
      let y=(p.y-q.a.y)/q.b.y; if(abs(abs(y)-.7)<.035&&n.z>.5){ s.alb=vec3f(.50,.34,.12); s.rough=.3; } if(n.y>.8){ s.alb=vec3f(.55,.48,.36); } }
    case 15u:{ let q=prims[h.id]; s.alb=rug(p.xz-q.a.xz)*(.75+.5*nz(p*vec3f(150.,0.,150.)).x); s.rough=1.; }
    case 16u:{ let q=prims[h.id]; s.alb=painting((p.xy-q.a.xy)/q.b.xy*.5+.5); s.rough=.45; }
    case 18u:{ s.alb=vec3f(.06,.13,.14)*(.8+.4*f); s.rough=.18; }
    case 19u:{ s.alb=vec3f(.085,.125,.085)*(.75+.5*ff); s.rough=.85; }
    case 20u:{ s.alb=vec3f(.09,.075,.035); s.rough=.8; }
    default:{}
  }
  return s;
}`;

const P_GBUF = /* wgsl */`
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) g:vec3u){
  if(any(vec2f(g.xy)>=U.res.xy)){ return; }
  let ro=U.pos.xyz; let rd=camRay(vec2f(g.xy)+.5+U.jit.xy);
  let h=trace(ro,rd,true); var s=surface(ro+rd*h.t,h);
  if(dot(s.n,rd)>-.02){ s.n=normalize(s.n-rd*(dot(s.n,rd)+.03)); }
  textureStore(outG,g.xy,vec4u(bitcast<u32>(h.t),pack2x16snorm(octE(s.n)),pack4x8unorm(vec4f(sqrt(clamp(s.alb,vec3f(0),vec3f(1))),s.rough)),h.m|(u32(h.id+1)<<8u)));
}`;

/* Light transport: separate visibility for each of the four flame zones (A), indirect firelight (B), moonlight (C).
   The transport terms converge over many frames, the intensities come live from the simulation. */
const P_LIGHT = /* wgsl */`
fn geomE(p:vec3f,n:vec3f,q:vec3f)->f32{ let d=q-p; let r2=max(dot(d,d),.045); return max(dot(n,d),0.)/(sqrt(r2)*r2); }
fn fireE(p:vec3f,n:vec3f,k:u32,r:vec3f)->f32{ let s=lights.smp[k*32u+min(u32(r.x*32.),31u)]; if(s==0u||lights.I[k]<.002){ return 0.; } let q=unpackPos(s)+(vec3f(fract(r.x*32.),r.yz)-.5)*.03; let e=geomE(p,n,q); if(e<=1e-5){ return 0.; } let d=q-p; let L=length(d); if(occl(p,d/L,L,.02)){ return 0.; } return e; }
fn moonE(p:vec3f,n:vec3f,r:vec2f)->f32{ let q=vec3f(mix(WLO,WHI,r),WZ+.004); let d=q-p; let L=length(d); let w=d/L; let e=max(dot(n,w),0.)*max(-w.z,0.)*1.0/max(L*L,.03); if(e<=1e-6){ return 0.; } if(occl(p,w,L-.01,0.)){ return 0.; } return e; }
fn cosDir(n:vec3f,r:vec2f)->vec3f{ let z=r.x*2.-1.; let a=r.y*2.*PI; return normalize(n*1.002+vec3f(sqrt(max(1.-z*z,0.))*vec2f(cos(a),sin(a)),z)); }
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) g:vec3u){
  if(any(vec2f(g.xy)>=U.res.xy)){ return; }
  let px=vec2i(g.xy); let gb=textureLoad(gb0,px,0); let m=gb.w&255u; let t=bitcast<f32>(gb.x);
  if(m==M_WIN){ textureStore(oA,g.xy,vec4f(0)); textureStore(oB,g.xy,vec4f(0)); textureStore(oC,g.xy,vec4f(0)); return; }
  let c=vec2f(px)+.5+U.jit.xy; let rd=camRay(c); let hp=U.pos.xyz+rd*t; let n=octD(unpack2x16snorm(gb.y));
  // Reproject history
  let pp=prevPx(hp); let hx=vec2f(px)+(pp.xy-c); var A=vec4f(0); var B=vec4f(0); var C=vec4f(0); var w=0.;
  if(pp.z>0.){
    let b=floor(hx+.001); let f=clamp(hx-b,vec2f(0),vec2f(1));
    for(var pass_=0;pass_<2;pass_++){
      for(var i=0;i<select(4,9,pass_==1);i++){
        var o:vec2i; var ww=1.;
        if(pass_==0){ o=vec2i(i&1,i>>1); ww=select(1.-f.x,f.x,o.x==1)*select(1.-f.y,f.y,o.y==1); if(ww<.004){ continue; } }else{ o=vec2i(i%3-1,i/3-1); }
        let q=vec2i(b)+o; if(any(q<vec2i(0))||any(vec2f(q)>=U.res.xy)){ continue; }
        let pg=textureLoad(gb1,q,0); if((pg.w&255u)!=m){ continue; }
        let pt=bitcast<f32>(pg.x); let wp=U.pPos.xyz+prevRay(vec2f(q)+.5+U.jit.zw)*pt; let dv=wp-hp;
        if(abs(dot(dv,n))>.006+.006*t||dot(dv,dv)>.0004+.0003*t*t||dot(n,octD(unpack2x16snorm(pg.y)))<.55){ continue; }
        A+=ww*textureLoad(hA,q,0); B+=ww*textureLoad(hB,q,0); C+=ww*textureLoad(hC,q,0); w+=ww;
      }
      if(w>.02){ break; } A=vec4f(0); B=vec4f(0); C=vec4f(0); w=0.;
    }
  }
  if(w>0.){ A/=w; B/=w; C/=w; }
  let N=min(C.w,U.tm.w); let fr=u32(U.tm.z); let p=hp+n*.0025;
  let r0=rnd3(vec3u(g.xy,fr*3u)); let r1=rnd3(vec3u(g.xy,fr*3u+1u)); let r2=rnd3(vec3u(g.xy,fr*3u+2u));
  let k=(fr+g.x+2u*g.y)&3u;
  if(N<.5){ for(var q=0u;q<4u;q++){ A[q]=.5*(fireE(p,n,q,r0)+fireE(p,n,q,1.-r0)); } }else{ A[k]=mix(A[k],fireE(p,n,k,r0),1./(min(N*.25,40.)+1.)); }
  let bd=cosDir(n,r1.xy); let h=trace(p,bd,false); let q=p+bd*h.t; let qn=select(h.n,-h.n,dot(h.n,bd)>0.); let qp=q+qn*.003; let alb=avgAlb(h.m);
  let a2=1./(N*.5+1.);
  if(((fr>>2u)+g.x+g.y)%2u==0u||N<.5){ var v=0.; if(h.m!=M_WIN){ let I=lights.I; let z=r1.z*(I.x+I.y+I.z+I.w); var kk=3u; if(z<I.x){ kk=0u; }else if(z<I.x+I.y){ kk=1u; }else if(z<I.x+I.y+I.z){ kk=2u; } v=fireE(qp,qn,kk,r2); } B=vec4f(mix(B.xyz,min(alb*v,vec3f(3.)),1./(min(N*.5,60.)+1.)),1.); }
  if(((fr>>2u)+g.x+g.y)%2u==1u||N<.5){ var v=vec3f(moonE(p,n,r0.xy)); if(h.m!=M_WIN){ v+=alb*moonE(qp,qn,r2.xy); } C=vec4f(mix(C.xyz,v,a2),0.); }
  C.w=N+1.;
  textureStore(oA,g.xy,A); textureStore(oB,g.xy,B); textureStore(oC,g.xy,C);
}`;

const P_DENOISE = /* wgsl */`
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) g:vec3u){
  if(any(vec2f(g.xy)>=U.res.xy)){ return; }
  let px=vec2i(g.xy); let gb=textureLoad(gb0,px,0); let m=gb.w&255u; var A=textureLoad(hA,px,0); var B=textureLoad(hB,px,0); var C=textureLoad(hC,px,0); let N=C.w;
  let t=bitcast<f32>(gb.x); let n=octD(unpack2x16snorm(gb.y)); let hp=U.pos.xyz+camRay(vec2f(px)+.5+U.jit.xy)*t;
  let lo=1.-clamp(N/28.,0.,1.); let rA=mix(1.6,15.,lo); let rB=mix(22.,3.5,clamp(N/160.,0.,1.)); let rot=ign(vec2f(px)+5.588*f32(u32(U.tm.z)%32u))*2.*PI;
  var wa=1.; var wb=1.;
  for(var i=0;i<14;i++){
    let a=f32(i)*2.39996+rot; let rr=sqrt((f32(i)+.5)/14.); let dir=vec2f(cos(a),sin(a))*rr;
    for(var j=0;j<2;j++){
      if(j==0&&i>7&&lo<=0.){ continue; }
      let q=px+vec2i(round(dir*select(rB,rA,j==0))); if(any(q<vec2i(0))||any(vec2f(q)>=U.res.xy)||all(q==px)){ continue; }
      let h=textureLoad(gb0,q,0); if((h.w&255u)!=m){ continue; }
      let d=U.pos.xyz+camRay(vec2f(q)+.5+U.jit.xy)*bitcast<f32>(h.x)-hp; let nn=max(dot(n,octD(unpack2x16snorm(h.y))),0.);
      let w=exp(-abs(dot(d,n))*140./(1.+t))*(1.-.6*rr);
      if(j==0){ let k=w*pow(nn,mix(24.,5.,lo)); A+=k*textureLoad(hA,q,0); wa+=k; }else{ let k=w*pow(nn,5.); B+=k*textureLoad(hB,q,0); C+=k*textureLoad(hC,q,0); wb+=k; }
    }
  }
  textureStore(oA,g.xy,A/wa); textureStore(oB,g.xy,B/wb); textureStore(oC,g.xy,C/wb);
}`;

const FSQ = /* wgsl */`
struct VO{@builtin(position) p:vec4f,@location(0) uv:vec2f}
@vertex fn vs(@builtin(vertex_index) i:u32)->VO{ let q=vec2f(f32((i<<1u)&2u),f32(i&2u)); return VO(vec4f(q*2.-1.,0,1),vec2f(q.x,1.-q.y)); }
`;

const P_SHADE = /* wgsl */`
const FIRE=vec3f(1.,.41,.125); const MOON=vec3f(.30,.50,1.);
fn glow(p:vec3f,k:f32)->vec3f{ // embers: slowly drifting, breathing cells
  let t=U.tm.x; let a=nz(p*26.+vec3f(0,t*.10,0)).x; let b=nz(p*61.+vec3f(t*.13,0,0)).y; let pulse=.65+.7*nz(vec3f(p.x*6.,p.z*6.,t*.55)).z;
  let h=clamp((a*.65+b*.35)*pulse*k,0.,1.4); let e=pow(smoothstep(.20,.95,h),1.6);
  return mix(vec3f(1.,.08,.006),vec3f(1.,.36,.07),smoothstep(.25,1.,h))*e*5.;
}
fn window_(p:vec2f,rd:vec3f)->vec3f{
  let t=U.tm.x; let d=rd.xy/max(-rd.z,.2); let s=p+d*9.;
  var c=mix(vec3f(.050,.085,.17),vec3f(.012,.026,.075),smoothstep(0.,6.,s.y));
  let mq=length(p+d*1.6-vec2f(2.45,2.20)); c+=vec3f(.22,.30,.46)*exp(-mq*1.6)*.35;
  for(var i=0.;i<3.;i+=1.){ let z=12.-i*3.5; let q=p+d*z; let w=1.6-i*.25; let id=floor(q.x/w); let r=h21(vec2f(id,i*7.+2.)); let x=(fract(q.x/w)-.5)*w+(r-.5)*.5; let H=2.2-i*.65+r*1.7; let y=(H-q.y)/H;
    let k=fract(y*8.+r+2.2*abs(x)); let saw=.13*k*k+.03*nz(vec3f(q*9.,i)).x; let tree=step(abs(x),(y*.40+saw*min(y*4.,1.))*.60)*step(0.,y); let sn=smoothstep(.25,.0,k)*smoothstep(.35,.65,nz(vec3f(q*6.,i+4.)).x); c=mix(c,mix(vec3f(.020,.036,.062),vec3f(.010,.018,.030),i*.5)+vec3f(.035,.055,.09)*sn,tree); }
  c=mix(c,vec3f(.075,.115,.20),smoothstep(.06,-.06,(p+d*6.).y-.15-.15*nz(vec3f(p.x*2.,0,0)).x));
  for(var i=0.;i<4.;i+=1.){ let z=1.+i*1.4; var q=(p+d*z)*(5.-i*.4); q.y+=t*(1.1-.12*i)*2.; q.x+=sin(t*.5+i*2.+q.y*.4)*.5; let id=floor(q); let r=rnd3(vec3u(vec3i(vec2i(id)+900,i32(i)))); let f=fract(q)-.25-.5*r.xy; c+=vec3f(.22,.27,.36)*smoothstep(.055,.015,length(f))*step(.42,r.z); }
  let frost=smoothstep(.16,.0,min(p.y-WLO.y,min(p.x-WLO.x,WHI.x-p.x))+.12*fbm(vec3f(p*24.,0.))-.02); 
  return (c+vec3f(.05,.075,.12)*frost)*(.25+1.6*U.fire.w);
}
fn ggx(n:vec3f,v:vec3f,l:vec3f,r:f32)->f32{ let h=normalize(v+l); let a=r*r; let a2=a*a; let nh=max(dot(n,h),0.); let d=nh*nh*(a2-1.)+1.; let k=(r+1.)*(r+1.)*.125; let nl=max(dot(n,l),0.); let nv=max(dot(n,v),.02); return a2/(PI*d*d)/(4.*(nl*(1.-k)+k)*(nv*(1.-k)+k)); }
@fragment fn fs(i:VO)->@location(0) vec4f{
  let px=vec2i(i.p.xy); let g=textureLoad(gb0,px,0); let m=g.w&255u; let t=bitcast<f32>(g.x); let rd=camRay(vec2f(px)+.5+U.jit.xy); let p=U.pos.xyz+rd*t;
  if(m==M_WIN){ return vec4f(window_(p.xy,rd),1); }
  let n=octD(unpack2x16snorm(g.y)); let ar=unpack4x8unorm(g.z); let alb=ar.xyz*ar.xyz; let rough=max(ar.w,.14);
  let A=textureLoad(fA,px,0); let B=textureLoad(fB,px,0).xyz; let C=textureLoad(fC,px,0).xyz; var near:vec4f; for(var k=0;k<4;k++){ near[k]=mix(.026,1.,smoothstep(.27,1.4,distance(p,lights.P[k].xyz))); } let I=lights.I*near; let Is=dot(I,vec4f(.25));
  let metal=m==M_BRASS; let dif=select(alb,vec3f(0),metal); let f0=select(vec3f(.04),alb,metal);
  let moon=MOON*U.fire.w*.42;
  let dark=1.-min(U.par.y,1.);   // without a fire the eye adapts to the moonlight
  var c=dif/PI*(vec3f(.22,.29,.48)*(.35+U.fire.w)*dark*dark*(.45+.35*n.z+.2*n.y)+dot(A,I)*FIRE+B*Is*4.*FIRE*1.35+C*moon+vec3f(.0035,.0045,.008)*(.4+U.fire.w)+FIRE*(.05*min(U.par.y,1.)+.012*Is));
  let v=-rd; let nv=max(dot(n,v),0.); let fres=f0+(1.-f0)*pow(1.-nv,5.)*(1.-rough*.8);
  if(rough<.75){
    for(var k=0u;k<4u;k++){ let d=lights.P[k].xyz-p; let r2=max(dot(d,d),.012); let l=d/sqrt(r2); let nl=max(dot(n,l),0.); let vis=clamp(A[k]/max(nl/r2,1e-4),0.,1.); c+=fres*min(ggx(n,v,l,max(rough,.30)),14.)*nl*vis*I[k]/r2*FIRE*select(1.,.35,rough<.5); }
    // Reflection of the flames in the floor, on stone and brass
    if(rough<.62){
      let r3=rnd3(vec3u(vec2u(px),u32(U.tm.z)))-.5; let r=normalize(reflect(rd,normalize(n+r3*rough*rough*.55))); let b=boxT(p,r,U.d0.xyz,U.d0.xyz+U.d1.xyz);
      if(b.y>max(b.x,0.)&&dot(r,n)>0.){ let q=p+n*.003; if(!occl(q,r,max(b.x,0.)+.03,0.)){ var e=vec3f(0); let st=(b.y-max(b.x,0.))/20.; for(var k=0.;k<20.;k+=1.){ let s=p+r*(max(b.x,0.)+st*(k+.5+r3.x)); let y=textureSampleLevel(sca,lin,(s-U.d0.xyz)/U.d1.xyz,0.).x; e+=flameCol(y)*flameDen(y)*st*FLAME; } c+=fres*e*1.6; } }
      c+=fres*(B*Is*4.*FIRE+C*moon)*.25;
    }
  }
  if(m==M_LOG){
    let z=logState(logs[(g.w>>8u)-1u],p); let hot=smoothstep(.34,.95,z.x);
    c+=glow(p,(.52+.40*hot+.40*(1.-z.y)+U.misc.w*.2)*smoothstep(0.,.45,hot))*(.25+.75*hot)*(.22+.48*(1.-z.y));
    c+=vec3f(1.,.12,.012)*smoothstep(.10,.0,abs(z.x-.46))*z.y*.22*nz(p*55.).x;   // smoldering burn front
  }
  if(m==M_COAL){ let z=bedState(p); let hot=smoothstep(.28,.95,z.x); c+=glow(p+3.,1.62*(.9+.3*U.misc.w)*hot*(1.02-.34*n.y))*.6; }
  if(m==M_FBOX&&n.y>.5){ let u=bedUV(p); if(all(u>vec2f(-.06))&&all(u<vec2f(1.06))){ let e=smoothstep(1.05,.55,length(u*2.-1.)); c+=glow(p*1.7+9.,1.35*e*smoothstep(.28,.95,bedState(p).x)*(.9+.5*U.misc.w))*.45; } }
  return vec4f(min(c,vec3f(40)),1);
}`;

const P_TAA = /* wgsl */`
fn tm(c:vec3f)->vec3f{ return c/(1.+max(c.x,max(c.y,c.z))); }
fn itm(c:vec3f)->vec3f{ return c/max(1.-max(c.x,max(c.y,c.z)),.004); }
@fragment fn fs(i:VO)->@location(0) vec4f{
  let px=vec2i(i.p.xy); let mx=vec2i(U.res.xy)-1; let cur=tm(textureLoad(litT,px,0).xyz);
  var m1=vec3f(0); var m2=vec3f(0); var near=1e9; var bp=px;
  for(var y=-1;y<=1;y++){ for(var x=-1;x<=1;x++){ let q=clamp(px+vec2i(x,y),vec2i(0),mx); let s=tm(textureLoad(litT,q,0).xyz); m1+=s; m2+=s*s; let d=bitcast<f32>(textureLoad(gb0,q,0).x); if(d<near){ near=d; bp=q; } } }
  m1/=9.; let sd=sqrt(max(m2/9.-m1*m1,vec3f(0)));
  let c=vec2f(bp)+.5+U.jit.xy; let p=U.pos.xyz+camRay(c)*near; let pp=prevPx(p); let uv=(vec2f(px)+.5+pp.xy-c)*U.res.zw;
  if(pp.z<=0.||any(uv<vec2f(0))||any(uv>vec2f(1))||U.tm.z<2.){ return vec4f(itm(cur),1); }
  let h=clamp(tm(textureSampleLevel(hist,lin,uv,0.).xyz),m1-sd*1.35,m1+sd*1.35);
  return vec4f(itm(mix(h,cur,.09)),1);
}`;

/* Flames: ray marching through the simulated volume */
const P_FIRE = /* wgsl */`
@fragment fn fs(i:VO)->@location(0) vec4f{
  let ro=U.pos.xyz; let rd=camRay(i.p.xy); let b=boxT(ro,rd,U.d0.xyz,U.d0.xyz+U.d1.xyz); let t0=max(b.x,0.);
  let t1=min(b.y,bitcast<f32>(textureLoad(gb0,vec2i(i.p.xy),0).x));
  if(t1<=t0){ return vec4f(0,0,0,1); }
  let hm=U.d1.xyz/vec3f(GRID); let n=clamp(ceil((t1-t0)/(1.15*max(hm.x,hm.z))),4.,130.); let st=(t1-t0)/n; let j=rnd3(vec3u(vec2u(i.p.xy),u32(U.tm.z))).x; var e=vec3f(0); var T=1.; let tt=U.tm.x;
  for(var k=0.;k<n;k+=1.){
    let p=ro+rd*(t0+st*(k+j)); let u=(p-U.d0.xyz)/U.d1.xyz; let hh=.85;
    let w=nz(p*vec3f(24.,13.,24.)-vec3f(0,tt*17.,0)).xyz-.5; let w2=nz(p*vec3f(62.,30.,62.)-vec3f(3.,tt*42.,0)).xyz-.5;
    let s=textureSampleLevel(sca,lin,u+(w*.038+w2*.018)*hh/U.d1.xyz,0.);
    let y=s.x*(1.+w2.x*.35*hh); let d=flameDen(y); if(d<.001&&s.y<.01){ continue; }
    let fade=smoothstep(1.,.86,u.y)*smoothstep(0.,.05,1.-u.z);
    var c=flameCol(y)*d*FLAME;
    c+=vec3f(.05,.16,1.)*smoothstep(.55,.8,y)*smoothstep(.16,.02,p.y-.22)*step(.2,p.y)*.35;   // bluish flame base
    e+=T*c*st*fade; T*=exp(-(d*7.+s.y*.5)*st*fade);
  }
  e/=1.+.30*max(e.x,max(e.y,e.z)); return vec4f(e,T);   // soft shoulder so that large flames stay orange
}`;

const P_SPARK = /* wgsl */`
struct VO{@builtin(position) p:vec4f,@location(0) q:vec2f,@location(1) c:vec3f,@location(2) @interpolate(flat) d:f32}
fn proj(p:vec3f)->vec3f{ let v=p-U.pos.xyz; let z=dot(v,U.F.xyz); return vec3f(dot(v,U.R.xyz)/(U.misc.z*U.misc.y),dot(v,U.U.xyz)/U.misc.y,z); }
@vertex fn vs(@builtin(vertex_index) vi:u32,@builtin(instance_index) ii:u32)->VO{
  let s=parts[ii]; var o:VO; o.p=vec4f(2,2,2,1); o.c=vec3f(0); if(s.p.w<=0.){ return o; }
  let q=vec2f(f32(vi&1u),f32(vi>>1u))*2.-1.; let a=proj(s.p.xyz); let b=proj(s.p.xyz-s.v.xyz*.016); if(a.z<.05||b.z<.05){ return o; }
  let asp=vec2f(U.misc.z,1.); let A=a.xy/a.z*asp; let B=b.xy/b.z*asp; let L=length(A-B); let dir=select(vec2f(0,1),(A-B)/max(L,1e-6),L>1e-5); let per=vec2f(-dir.y,dir.x);
  let w=max((.0011+.0011*s.v.w)/(a.z*U.misc.y),1.1*U.res.w); let c=(A+B)*.5+dir*q.y*(L*.5+w)+per*q.x*w;
  let f=clamp(s.p.w,0.,1.); o.p=vec4f(c/asp,.5,1); o.q=q; o.d=length(s.p.xyz-U.pos.xyz); o.c=mix(vec3f(1.,.12,.01),vec3f(1.,.50,.14),f)*f*(6.+10.*s.v.w); return o;
}
@fragment fn fs(i:VO)->@location(0) vec4f{ if(bitcast<f32>(textureLoad(gb0,vec2i(i.p.xy),0).x)<i.d){ discard; } let k=max(1.-dot(i.q,i.q),0.); return vec4f(i.c*k*k,0); }`;

const P_COMB = /* wgsl */`
@fragment fn fs(i:VO)->@location(0) vec4f{
  let rd=camRay(i.p.xy); var uv=i.uv; let t=(-.16-U.pos.z)/rd.z; let p=U.pos.xyz+rd*t; let u=(p-U.d0.xyz)/U.d1.xyz;   // heat haze
  if(t>0.&&all(u.xy>vec2f(0))&&all(u.xy<vec2f(1))){ let h=textureSampleLevel(sca,lin,u-vec3f(0,.06,0),0.).x*smoothstep(.0,.2,u.y)*smoothstep(1.,.8,u.y); uv+=(nz(p*30.-vec3f(0,U.tm.x*14.,0)).xy-.5)*h*.0055/(t*U.misc.y); }
  let f=textureLoad(fireT,vec2i(i.p.xy),0);
  return vec4f(textureSampleLevel(surfT,lin,uv,0.).xyz*f.w+f.xyz,1);
}`;
const P_DOWN = /* wgsl */`
@fragment fn fs(i:VO)->@location(0) vec4f{ let d=1./vec2f(textureDimensions(src)); var c=textureSampleLevel(src,lin,i.uv,0.).xyz*.25;
  for(var y=-1.;y<2.;y+=2.){ for(var x=-1.;x<2.;x+=2.){ c+=textureSampleLevel(src,lin,i.uv+d*vec2f(x,y),0.).xyz*.125; c+=textureSampleLevel(src,lin,i.uv+d*2.*select(vec2f(x,0),vec2f(0,x),y>0.),0.).xyz*.0625; } } return vec4f(min(c,vec3f(30)),1); }`;
const P_UP = /* wgsl */`
@fragment fn fs(i:VO)->@location(0) vec4f{ let d=1./vec2f(textureDimensions(src)); var c=textureSampleLevel(src,lin,i.uv,0.).xyz*4.;
  for(var k=0;k<4;k++){ let a=f32(k)*PI*.5; let o=vec2f(cos(a),sin(a)); c+=textureSampleLevel(src,lin,i.uv+d*o,0.).xyz*2.; c+=textureSampleLevel(src,lin,i.uv+d*vec2f(o.x-o.y,o.x+o.y),0.).xyz; } return vec4f(c/16.,.62); }`;
const P_FINAL = /* wgsl */`
fn aces(x:vec3f)->vec3f{ return clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),vec3f(0),vec3f(1)); }
@fragment fn fs(i:VO)->@location(0) vec4f{
  let d=U.res.zw; let m=textureSampleLevel(hdrT,lin,i.uv,0.).xyz; let bl=textureSampleLevel(hdrT,lin,i.uv+vec2f(d.x,0),0.).xyz+textureSampleLevel(hdrT,lin,i.uv-vec2f(d.x,0),0.).xyz+textureSampleLevel(hdrT,lin,i.uv+vec2f(0,d.y),0.).xyz+textureSampleLevel(hdrT,lin,i.uv-vec2f(0,d.y),0.).xyz;
  var c=max(m+(m-bl*.25)*.22*step(max(m.x,bl.x*.25),2.),vec3f(0));
  c=mix(c,textureSampleLevel(bloomT,lin,i.uv,0.).xyz*.5,.11);
  let q=(i.uv-.5)*vec2f(min(U.misc.z,1.4),1.); c*=1.-.62*smoothstep(.15,1.0,length(q)); c*=EXPO;
  let l=dot(c,vec3f(.3,.6,.1)); c=mix(vec3f(l),c,.94); c=aces(c);
  c=select(1.055*pow(c,vec3f(1./2.4))-.055,c*12.92,c<vec3f(.0031308)); c+=(rnd3(vec3u(vec2u(i.p.xy),u32(U.tm.z)))-.5)*.014;
  return vec4f(c,1);
}`;

/* ───────────────────────── WGSL: fluid simulation ───────────────────────── */
const SIM = /* wgsl */`
fn cell3()->vec3f{ return U.d1.xyz/vec3f(GRID); }
fn wp(c:vec3i)->vec3f{ return U.d0.xyz+(vec3f(c)+.5)*cell3(); }
fn cl(c:vec3i)->vec3i{ return clamp(c,vec3i(0),GRID-1); }
fn out(c:vec3u)->bool{ return any(vec3i(c)>=GRID); }
// Nearest log to a point: distance, top/bottom position, state slot, surface cell
fn nearLog(p:vec3f,marg:f32,skip:i32)->vec4f{
  var d=vec4f(9.,0.,-1.,0.); var nd=0; let nn=i32(U.misc.x);
  while(nd<nn){
    let Q=nodes[nd]; if(any(p<Q.lo.xyz-marg)||any(p>Q.hi.xyz+marg)){ nd=i32(Q.hi.w); continue; }
    nd++; if(Q.lo.w<0.){ continue; } let code=i32(Q.lo.w); let s0=code>>3u;
    for(var i=s0;i<s0+(code&7);i++){ if(i==skip){ continue; } let l=logs[i]; let q=p-l.a.xyz; let b=l.b.xyz-l.a.xyz; let h=dot(q,b)/dot(b,b); let w=q-b*clamp(h,0.,1.); let e=length(w)-l.a.w; if(e<d.x){ let e2=cross(normalize(b),l.d.xyz);
        let j=i32(floor(fract(atan2(dot(w,e2),dot(w,l.d.xyz))/(2.*PI)+1.)*f32(NR)))%NR; d=vec4f(e,w.y/l.a.w,l.d.w,f32(clamp(i32(h*f32(NA)),0,NA-1)*NR+j)); } }
  }
  return d;
}
// Masonry, hearth and mantel as solid obstacles
fn masonry(p:vec3f)->bool{
  let x=abs(p.x); if(p.y<.22&&x<1.32&&p.z<.6){ return true; } if(x<1.2&&p.y>1.225&&p.y<1.375&&p.z<.24&&p.z>0.){ return true; }
  if(p.z<0.&&x<1.25){ if(p.z>-.12){ let q=vec2f(p.x,p.y+.261); return x>.612||dot(q,q)>1.62; } return x>.612+.36*(p.z+.12)||p.z<-.612; }
  return p.z<-.44;
}
`;
const S_ADV = SIM + /* wgsl */`
fn CL(c:vec3i,x:i32,y:i32,z:i32)->f32{ return length(textureLoad(curl,cl(c+vec3i(x,y,z)),0).xyz); }
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) g:vec3u){
  if(out(g)){ return; }
  let c=vec3i(g); let dt=U.tm.y; let t=U.tm.x; let p=wp(c); let u=(vec3f(c)+.5)/vec3f(GRID);
  let hm=cell3(); let hx=max(hm.x,max(hm.y,hm.z));
  // The old fields live in the previous frame's volume; advection resamples them along the way
  let o0=U.d0P.xyz; let o1=U.d1P.xyz; let uo=(p-o0)/o1; let v0=textureSampleLevel(vel,lin,uo,0.).xyz; let q=(p-textureSampleLevel(vel,lin,(p-v0*dt*.5-o0)/o1,0.).xyz*dt-o0)/o1;
  var v=textureSampleLevel(vel,lin,q,0.).xyz; var s=textureSampleLevel(sca,lin,q,0.); if(any(q<vec3f(0))||any(q>vec3f(1))){ v=vec3f(0); s=vec4f(0,0,0,1); }
  if(masonry(p)){ textureStore(oV,g,vec4f(0)); textureStore(oS,g,vec4f(0,0,0,1)); return; }
  let inside=p.z<.02&&abs(p.x)<.63;
  let str=U.fire.x; let air=str*select(max(U.par.w,2.),U.par.w,inside);   // the more wood burns, the less air each log gets
  let ld=textureLoad(sol,c,0); let d=ld.x; let top=mix(.30,1.,smoothstep(-.35,.75,ld.y));
  // Gas phase: s = temperature, soot, wood gas, oxygen
  let n1=nz(vec3f(p.x*8.,p.y*5.-t*.5,p.z*9.+t*.35)).x; let n2=nz(vec3f(p.x*21.,p.y*9.-t*1.6,p.z*21.)).y; let gate=smoothstep(.30,.66,n1*.66+n2*.34);
  let SH=max(.026,1.5*hx);
  if(ld.z>=0.&&d<SH){
    let z=st[i32(ld.z)*NC+i32(ld.w)]; let sh=smoothstep(SH,.22*SH,d)*step(-.5*SH,d);
    let gas=smoothstep(.42,.66,z.x)*sqrt(z.y)*(1.-.8*z.z);                        // pyrolysis: hot, dry wood releases gas
    s.z+=dt*sh*gas*PYRO*(.026/SH)*air*top*mix(.04,1.2,gate); s.x=max(s.x,sh*smoothstep(.36,.75,z.x)*.40);
  }
  let bu=bedUV(p); let by=smoothstep(.055,.012,p.y-FLOOR);
  if(by>0.&&all(bu>vec2f(0))&&all(bu<vec2f(1))){ let z=st[BED*NC+i32(bu.x*f32(NA))*NR+i32(bu.y*f32(NR))]; let e=smoothstep(1.05,.6,length(bu*2.-1.)); s.z+=dt*by*e*smoothstep(.42,.8,z.x)*sqrt(z.y)*PYRO*.42*air*gate; s.x=max(s.x,by*e*smoothstep(.36,.8,z.x)*.40); }
  if(U.ign.w>0.){ let k=p-U.ign.xyz; let e=exp(-dot(k,k)/(hx*hx*4.+.0003))*U.ign.w; s.z+=dt*e*16.; s.x=max(s.x,e*.6); }
  let R=min(min(s.z,s.w*.8),s.z*dt*BURN*smoothstep(.14,.30,s.x));                    // the reaction needs gas, oxygen and ignition temperature
  s.z=(s.z-R)*exp(-dt*.5); s.w=s.w-R*.55; s.w+=(1.-s.w)*dt*1.8; if(c.z>=GRID.z-2){ s.w=1.; }
  s.x=min(max(s.x+R*HEAT-dt*(.10+.9*s.x+1.7*s.x*s.x),0.),1.25);
  s.y=max(s.y*exp(-dt*1.5)+R*.35+dt*.25*s.z*smoothstep(.25,.05,s.x),0.);
  if(U.par.z>0.){ s=vec4f(s.x*exp(-dt*14.),s.y,0.,1.); }
  // Forces: buoyancy, vorticity confinement, turbulence, draft
  v.y+=dt*s.x*(8.5+3.*str);
  let oc=vec3i(uo*vec3f(GRID)); let gw=vec3f(CL(oc,1,0,0)-CL(oc,-1,0,0),CL(oc,0,1,0)-CL(oc,0,-1,0),CL(oc,0,0,1)-CL(oc,0,0,-1));
  v+=dt*.24*cross(gw/(length(gw)+1e-3),textureLoad(curl,cl(oc),0).xyz);
  let tn=nz(p*vec3f(15.,9.,15.)-vec3f(0,t*6.,t)).xyz-.5; v+=tn*dt*(7.+16.*U.fire.y)*smoothstep(.04,.4,s.x);
  let gust=(nz(vec3f(t*.9,2.,5.)).x-.5)*2.6+(nz(vec3f(t*2.7,8.,1.)).y-.5)*1.4; v.x+=dt*gust*U.fire.y*9.; if(p.z<.3&&abs(p.x)<.75){ v.z-=dt*(.5*s.x+abs(gust)*U.fire.y*1.5); }
  if(inside){ v.x-=dt*p.x*2.2*smoothstep(.48,1.15,p.y); }   // chimney draft
  if(U.poke.w>0.){ let k=p-U.poke.xyz; v+=(normalize(k+1e-4)*.8+vec3f(0,1.3,0))*exp(-dot(k,k)*90.)*U.poke.w; s.w=1.; }
  v*=exp(-dt*(.55+1.2*(1.-smoothstep(0.,.1,s.x))));
  let sp=length(v); v*=min(1.,4./max(sp,1e-4));
  if(d<0.){ v=vec3f(0); s.y=0.; s.z=0.; }
  if(c.y==0){ v.y=max(v.y,0.); }
  textureStore(oV,g,vec4f(v,0)); textureStore(oS,g,s);
}`.replaceAll('FLOOR','.22');
const S_SOLID = SIM + /* wgsl */`
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) g:vec3u){ if(out(g)){ return; }
  let h=cell3(); textureStore(oV,g,nearLog(wp(vec3i(g)),max(.05,2.*max(h.x,max(h.y,h.z))),-1)); }`;
/* Spread across the wood: heat from the gas, from touching logs and along the surface */
const S_SURF = SIM + /* wgsl */`
fn P(sl:i32,i:i32,j:i32)->f32{ return old[sl*NC+clamp(i,0,NA-1)*NR+((j+NR)%NR)].x; }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g:vec3u){
  let li=i32(g.y); let nl=i32(U.par.x); let cell=i32(g.x); if(cell>=NC||li>nl){ return; }
  let i=cell/NR; let j=cell%NR; let dt=U.tm.y; let bed=li==nl; var sl=BED; var p:vec3f; var n=vec3f(0,1,0);
  if(bed){ p=vec3f(-.40+.80*(f32(i)+.5)/f32(NA),.245,-.47+.34*(f32(j)+.5)/f32(NR)); }
  else{ let l=logs[li]; sl=i32(l.d.w); let a=(f32(j)+.5)/f32(NR)*2.*PI; let e2=cross(normalize(l.b.xyz-l.a.xyz),l.d.xyz); n=cos(a)*l.d.xyz+sin(a)*e2; p=mix(l.a.xyz,l.b.xyz,(f32(i)+.5)/f32(NA))+n*l.a.w; }
  var z=old[sl*NC+cell]; let T=z.x; var q=0.;
  // Flames sweep over the surface
  let h3=cell3(); let u=(p+n*max(.016,.8*max(h3.x,h3.z))-U.d0.xyz)/U.d1.xyz; if(all(u>vec3f(0))&&all(u<vec3f(1))){ q+=.27*max(textureSampleLevel(sca,lin,u,0.).x*1.15-T,0.); }
  // Neighboring logs: contact and short-range radiation
  { let m=nearLog(p+select(n*.018,vec3f(0,.06,0),bed),.05,select(li,-1,bed)); let lim=select(.034,.05,bed); if(m.z>=0.&&m.x<lim){ q+=select(.26,.12,bed)*smoothstep(lim,lim*.4,m.x)*max(old[i32(m.z)*NC+i32(m.w)].x-T,0.); } }
  if(!bed&&p.y<.36){ let b=bedUV(p); if(all(b>vec2f(0))&&all(b<vec2f(1))){ q+=.26*smoothstep(.36,.26,p.y)*max(-n.y,0.)*max(old[BED*NC+i32(b.x*f32(NA))*NR+i32(b.y*f32(NR))].x-T,0.); } }
  // Creeping burn front
  let up=select(P(sl,i,j-1),0.,bed&&j==0); let dn=select(P(sl,i,j+1),0.,bed&&j==NR-1);
  q+=.20*max(max(max(P(sl,i-1,j),P(sl,i+1,j)),max(up,dn)*.95)-T,0.)*(.6+.8*nz(vec3f(p*21.)).x);
  if(U.ign.w>0.){ let k=p-U.ign.xyz; q+=1.6*U.ign.w*exp(-dot(k,k)*420.); }
  // Moisture delays, burning wood heats itself
  q*=1.-.72*z.z; z.z=max(z.z-dt*smoothstep(.08,.5,T)*.22,0.);
  let fire=smoothstep(.42,.60,T)*smoothstep(0.,.10,z.y);
  z.x=clamp(T+dt*(q+fire*.75*max(1.05-T,0.)-(.075+.10*(1.-z.y))*T),0.,1.2);
  z.y=max(z.y-dt*fire*(.35+.65*U.fire.x)/BURNTIME,0.);
  if(bed){ z.y=min(z.y+dt*.022*min(U.pos.w,1.),1.); }                                  // burning logs feed the ember bed, otherwise it fades
  if(U.par.z>0.){ z.x*=exp(-dt*14.); }
  z.w=max(z.w,smoothstep(.22,.62,z.x));
  st[sl*NC+cell]=z;
}`;
/* Per-log averages for the wood physics on the CPU */
const S_STAT = /* wgsl */`
@compute @workgroup_size(16) fn main(@builtin(global_invocation_id) g:vec3u){ if(g.x>u32(BED)){ return; } var a=vec4f(0); for(var i=0;i<NC;i++){ let z=st[i32(g.x)*NC+i]; let b=smoothstep(.42,.60,z.x); a+=vec4f(z.y,z.x,b,0.); a.w=max(a.w,z.x); } stat[g.x]=vec4f(a.xyz/f32(NC),a.w); }`;
const S_DIV = SIM + /* wgsl */`
fn V(c:vec3i)->vec3f{ return textureLoad(vel,cl(c),0).xyz; }
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) g:vec3u){ if(out(g)){ return; } let c=vec3i(g);
  let h=.5/cell3(); textureStore(oD,g,vec4f((V(c+vec3i(1,0,0)).x-V(c-vec3i(1,0,0)).x)*h.x+(V(c+vec3i(0,1,0)).y-V(c-vec3i(0,1,0)).y)*h.y+(V(c+vec3i(0,0,1)).z-V(c-vec3i(0,0,1)).z)*h.z,0,0,0)); }`;
const PRES = /* wgsl */`fn P(c:vec3i)->f32{ if(any(c>=GRID)||c.x<0||c.z<0){ return 0.; } return textureLoad(pre,cl(c),0).x; }`;
const S_JAC = SIM + PRES + /* wgsl */`
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) g:vec3u){ if(out(g)){ return; } let c=vec3i(g);
  let w=1./(cell3()*cell3()); textureStore(oP,g,vec4f((w.x*(P(c+vec3i(1,0,0))+P(c-vec3i(1,0,0)))+w.y*(P(c+vec3i(0,1,0))+P(c-vec3i(0,1,0)))+w.z*(P(c+vec3i(0,0,1))+P(c-vec3i(0,0,1)))-textureLoad(dvg,c,0).x)/(2.*(w.x+w.y+w.z)),0,0,0)); }`;
const S_PROJ = SIM + PRES + /* wgsl */`
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) g:vec3u){ if(out(g)){ return; } let c=vec3i(g);
  textureStore(oV,g,vec4f(textureLoad(vel,c,0).xyz-.5/cell3()*vec3f(P(c+vec3i(1,0,0))-P(c-vec3i(1,0,0)),P(c+vec3i(0,1,0))-P(c-vec3i(0,1,0)),P(c+vec3i(0,0,1))-P(c-vec3i(0,0,1))),0)); }`;
const S_CURL = SIM + /* wgsl */`
fn V(c:vec3i)->vec3f{ return textureLoad(vel,cl(c),0).xyz; }
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) g:vec3u){ if(out(g)){ return; } let c=vec3i(g);
  let h=.5/cell3(); let x=(V(c+vec3i(1,0,0))-V(c-vec3i(1,0,0)))*h.x; let y=(V(c+vec3i(0,1,0))-V(c-vec3i(0,1,0)))*h.y; let z=(V(c+vec3i(0,0,1))-V(c-vec3i(0,0,1)))*h.z;
  textureStore(oV,g,vec4f(y.z-z.y,z.x-x.z,x.y-y.x,0)); }`;
/* Light: every glowing cell belongs to the nearest of four clusters (k-means). Clusters provide intensity and centroid,
   plus 32 random real flame positions each that the ray tracer aims its shadow rays at. */
const S_SUM = SIM + /* wgsl */`
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) g:vec3u){ let r=rnd3(vec3u(g.xy,g.z+1024u*u32(U.tm.z))); let c=vec3i(g)*2+vec3i(r*1.999); if(any(vec3i(g)*2>=GRID)||any(c>=GRID)){ return; }
  let f=flameDen(textureLoad(sca,c,0).x); let e=u32(f*16.+r.x); if(e==0u){ return; } let p=wp(c);
  var k=0u; var b=1e9; for(var i=0u;i<4u;i++){ let d=distance(p,L.P[i].xyz); if(d<b){ b=d; k=i; } }
  atomicAdd(&L.acc[k*4u],e); let q=vec3u((p+vec3f(3.,0.,1.))*64.)*e; atomicAdd(&L.acc[k*4u+1u],q.x); atomicAdd(&L.acc[k*4u+2u],q.y); atomicAdd(&L.acc[k*4u+3u],q.z);
  if(r.y<f*.5){ atomicStore(&L.smp[k*32u+min(u32(r.z*32.),31u)],packPos(p)); } }`;
const S_LIT = SIM + /* wgsl */`
@compute @workgroup_size(1) fn main(){ let h=cell3(); let vol=h.x*h.y*h.z*1e6; var big=0u; var bi=-1.; var tot=0.;
  for(var k=0u;k<4u;k++){ if(L.I[k]>bi){ bi=L.I[k]; big=k; } }
  for(var k=0u;k<4u;k++){ let n=f32(atomicExchange(&L.acc[k*4u],0u)); let x=f32(atomicExchange(&L.acc[k*4u+1u],0u)); let y=f32(atomicExchange(&L.acc[k*4u+2u],0u)); let z=f32(atomicExchange(&L.acc[k*4u+3u],0u));
    let e=n/16.*vol; L.I[k]=mix(L.I[k],LIGHTK*pow(e,.45),.30);
    if(n>0.){ L.P[k]=vec4f(mix(L.P[k].xyz,vec3f(x,y,z)/(n*64.)-vec3f(3.,0.,1.),.12),n); }
    else{ for(var i=0u;i<32u;i++){ atomicStore(&L.smp[k*32u+i],0u); } let s=atomicLoad(&L.smp[big*32u+u32(U.tm.z)%32u]); if(s!=0u){ L.P[k]=vec4f(unpackPos(s),0.); } } } }`;
const S_SPARK = /* wgsl */`
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g:vec3u){
  let i=g.x; var s=parts[i]; let dt=U.tm.y; let r=rnd3(vec3u(i,u32(U.tm.z),7u)); let r2=rnd3(vec3u(i,u32(U.tm.z),19u));
  if(s.p.w<=0.){
    if(r.x<U.fire.z*dt){ let nl=u32(U.par.x);
      for(var k=0u;k<8u&&nl>0u;k++){ let h=pcg3(vec3u(i,u32(U.tm.z),31u+k)); let l=logs[h.x%max(nl,1u)]; let c=i32(h.y%u32(NC)); if(st[i32(l.d.w)*NC+c].x<.60){ continue; }
        let a=(f32(c%NR)+.5)/f32(NR)*2.*PI; let nn=cos(a)*l.d.xyz+sin(a)*cross(normalize(l.b.xyz-l.a.xyz),l.d.xyz); let q=mix(l.a.xyz,l.b.xyz,(f32(c/NR)+r2.x)/f32(NA))+nn*(l.a.w+.004); if(q.z>-.05||abs(q.x)>.61){ continue; }
        s.p=vec4f(q,.5+r.y*.9); s.v=vec4f(nn*.5+vec3f((r.z-.5)*.6,.5+r2.y*1.1,(r2.z-.6)*.5),r.y*r.y); if(U.misc.w>.5){ s.v=vec4f(s.v.xyz*1.5,s.v.w); } break; } }
  }else{
    let u=(s.p.xyz-U.d0.xyz)/U.d1.xyz; var a=vec3f(0,-1.1,0);
    if(all(u>vec3f(0))&&all(u<vec3f(1))){ let f=textureSampleLevel(vel,lin,u,0.).xyz; a=(f*1.15-s.v.xyz)*3.2; }
    a+=(nz(s.p.xyz*14.+vec3f(0,0,U.tm.x*2.+f32(i))).xyz-.5)*16.;
    a.z-=smoothstep(-.22,-.06,s.p.z)*9.+smoothstep(.65,.95,s.p.y)*smoothstep(-.34,-.14,s.p.z)*14.; a.y+=smoothstep(.75,1.,s.p.y)*3.;   // chimney draft
    var v=s.v.xyz+a*dt; var p=s.p.xyz+v*dt;
    if(p.y<.225){ p.y=.225; v=v*vec3f(.6,-.3,.6); }
    if(p.z<-.61){ p.z=-.61; v.z=abs(v.z)*.3; }
    let front=select(-.03,-.14,p.y>.80); if(p.z>front){ p.z=max(front,s.p.z-.03); v.z=-abs(v.z)*.4; }
    let wall=min(.62,.62+.36*(p.z+.12))-.01; if(abs(p.x)>wall){ p.x=sign(p.x)*wall; v.x*=-.3; }
    if(p.y>1.5){ s.p.w=0.; }
    s.p=vec4f(p,s.p.w-dt*(.55+.5*fract(f32(i)*.618))); s.v=vec4f(v,s.v.w);
  }
  parts[i]=s;
}`;

/* ───────────────────────── Build the scene ───────────────────────── */
const M = {stone:6,oak:7,iron:8,coal:10,wood:11,brass:12,wax:13,book:14,rug:15,paint:16,vase:18,chair:19,leaf:20};
let seed = 20261;
const rand = () => (seed = seed*16807%2147483647)/2147483647;
const prims = [], groups = [];
function group(fn){
  const s = prims.length; fn();
  const lo = [9,9,9], hi = [-9,-9,-9];
  for(const p of prims.slice(s)) for(let k=0;k<3;k++){ lo[k]=Math.min(lo[k],p.lo[k]-.001); hi[k]=Math.max(hi[k],p.hi[k]+.001); }
  groups.push([...lo,s,...hi,prims.length-s]);
}
const box = (m,c,h,r=.006,yaw=0,sd=rand()) => { const co=Math.cos(yaw),si=Math.sin(yaw),ex=Math.abs(co)*h[0]+Math.abs(si)*h[2],ez=Math.abs(si)*h[0]+Math.abs(co)*h[2];
  prims.push({d:[...c,m,...h,0,co,si,sd,Math.min(r,...h.map(v=>v*.98))],lo:[c[0]-ex,c[1]-h[1],c[2]-ez],hi:[c[0]+ex,c[1]+h[1],c[2]+ez]}); };
const cyl = (m,a,b,r,sd=rand()) => prims.push({d:[...a,m,...b,1,r,0,sd,0],lo:a.map((v,i)=>Math.min(v,b[i])-r),hi:a.map((v,i)=>Math.max(v,b[i])+r)});
const ball = (m,c,r) => prims.push({d:[...c,m,r,0,0,2,0,0,rand(),0],lo:c.map(v=>v-r),hi:c.map(v=>v+r)});

group(()=>{ box(M.stone,[0,.09,.30],[1.32,.13,.30],.014); });
group(()=>{ box(M.oak,[0,1.30,.115],[1.20,.075,.125],.016); for(const s of [-1,1]){ box(M.oak,[s*.96,1.165,.07],[.06,.06,.07],.012); box(M.oak,[s*.96,1.06,.04],[.05,.05,.04],.012); } });
group(()=>{ // Mantel: books, candles, vase
  let x=-1.02; for(const [w,h] of [[.022,.115],[.016,.10],[.027,.125],[.019,.108],[.023,.12]]){ box(M.book,[x+w,1.375+h,.10],[w,h,.075],.004); x+=2*w+.002; }
  box(M.book,[x+.10,1.392,.11],[.10,.016,.07],.004,.12); box(M.book,[x+.10,1.42,.11],[.085,.012,.062],.004,-.1);
  for(const [cx,h] of [[.52,.19],[.63,.13]]){ cyl(M.brass,[cx,1.375,.12],[cx,1.385,.12],.042); cyl(M.brass,[cx,1.385,.12],[cx,1.42,.12],.012); cyl(M.brass,[cx,1.42,.12],[cx,1.43,.12],.026); cyl(M.wax,[cx,1.43,.12],[cx,1.43+h,.12],.014); cyl(M.iron,[cx,1.43+h,.12],[cx+.002,1.445+h,.12],.0015); }
  ball(M.vase,[.96,1.45,.12],.078); cyl(M.vase,[.96,1.50,.12],[.96,1.575,.12],.030); cyl(M.vase,[.96,1.57,.12],[.96,1.58,.12],.037);
  for(let i=0;i<7;i++){ const a=i*2.4,r=.05+.06*rand(),y=1.74+.16*rand(),e=[.96+Math.cos(a)*r*1.5,y,.12+Math.sin(a)*r*.6]; cyl(M.leaf,[.96,1.57,.12],e,.0022); ball(M.leaf,e,.013+.008*rand()); ball(M.leaf,[(.96+e[0])/2+.01,y-.09,(.12+e[2])/2],.010); }
});
group(()=>{ const y=1.86; box(M.paint,[0,y,.012],[.40,.27,.010],.002); for(const s of [-1,1]){ box(M.oak,[s*.425,y,.020],[.028,.326,.020],.008); box(M.oak,[0,y+s*.298,.020],[.41,.028,.020],.008); } });
group(()=>{ // Andirons
  for(const s of [-1,1]){ const x=s*.40; cyl(M.iron,[x,.22,-.06],[x,.47,-.06],.013); ball(M.brass,[x,.495,-.06],.030); cyl(M.iron,[x-.07,.228,-.03],[x,.27,-.06],.010); cyl(M.iron,[x+.07,.228,-.03],[x,.27,-.06],.010); cyl(M.iron,[x,.29,-.06],[x*.92,.29,-.50],.011); cyl(M.iron,[x*.92,.22,-.50],[x*.92,.30,-.50],.011); }
});
group(()=>{ for(let i=0;i<46;i++){ const a=rand()*6.283,q=Math.sqrt(rand()),r=.017+.021*rand(); ball(M.coal,[Math.cos(a)*q*.36,.222+r*.55+.035*(1-q),-.30+Math.sin(a)*q*.155],r); } });
const STACK=[]; // Wood stack on the left: real, burnable logs
for(let row=0;row<7;row++) for(let i=0;i<10-row%2;i++){ const q=.058+.008*rand(),x=-2.80+(i+.5*(row%2))*.139,y=.067+row*.112,z=-.02+.07*rand(); STACK.push([[x,y,-.385],[x+.01*(rand()-.5),y,z-.04],q]); }
group(()=>{ for(const z of [-.36,-.06]) cyl(M.iron,[-1.42,0,z],[-1.42,.98,z],.011); cyl(M.iron,[-1.42,.98,-.36],[-1.42,.98,-.06],.011); });
group(()=>{ // Fireplace tools
  const x=1.02,z=.27; cyl(M.iron,[x,.22,z],[x,.235,z],.085); cyl(M.iron,[x,.23,z],[x,.86,z],.009); ball(M.brass,[x,.885,z],.026); cyl(M.iron,[x-.09,.77,z],[x+.09,.77,z],.006);
  for(const s of [-1,1]){ cyl(M.iron,[x+s*.085,.31,z+.012],[x+s*.085,.80,z+.012],.0055); cyl(M.brass,[x+s*.085,.80,z+.012],[x+s*.085,.89,z+.012],.011); }
  box(M.iron,[x-.085,.295,z+.012],[.042,.055,.006],.005); cyl(M.iron,[x+.085,.31,z+.012],[x+.12,.335,z+.012],.0055);
});
group(()=>{ // Window frame
  const x=2.02,y=1.55,z=-.43; for(const s of [-1,1]){ box(M.oak,[x+s*.445,y,z],[.035,.66,.035],.006); box(M.oak,[x,y+s*.625,z],[.42,.035,.035],.006); } box(M.oak,[x,y,z],[.016,.60,.016],.004); for(const s of [-.2,.2]) box(M.oak,[x,y+s,z],[.42,.012,.014],.004); box(M.oak,[x,.895,-.40],[.53,.022,.085],.008);
});
group(()=>{ box(M.rug,[-.1,.007,1.50],[1.2,.007,.72],.005); });
group(()=>{ // Armchair
  const o=[2.02,1.42],a=.78,c=Math.cos(a),s=Math.sin(a),P=(x,y,z)=>[o[0]+c*x+s*z,y,o[1]-s*x+c*z];
  box(M.chair,P(0,.24,0),[.36,.12,.36],.05,a); box(M.chair,P(0,.41,-.04),[.275,.075,.34],.06,a); box(M.chair,P(0,.66,.33),[.35,.42,.10],.09,a); box(M.chair,P(0,.72,.22),[.26,.27,.07],.065,a);
  for(const q of [-1,1]){ box(M.chair,P(q*.36,.37,-.02),[.085,.25,.385],.075,a); for(const r of [-1,1]) cyl(M.oak,P(q*.31,0,r*.30),P(q*.30,.14,r*.29),.020); }
});

/* ───────────────────────── Wood physics ─────────────────────────
   Each log is a rod of two point masses (position-based dynamics) with capsule collision, friction and a sleep state. */
const Wood = (()=>{
  const HW=.62,FY=.22,AYC=-.261,AR=1.281,ZP=-.12,ZB=-.62,H=1/150;
  const list=[], fixed=[], BASE=[]; let acc=0, sd=0;
  const mk=(a,b,r,o={})=>({a,b,pa:[...a],pb:[...b],r,r0:r,rw:r,L:Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]),seed:(sd+=5.7)%180,age:0,fuel:1,slot:-1,ref:null,awake:true,still:0,up:0,fix:false,hit:0,...o});
  // Base logs, andirons, fireplace tools
  for(const [a,b,r] of [[[-.43,.378,-.41],[.41,.368,-.42],.072],[[-.39,.360,-.19],[.43,.362,-.17],.060],[[-.30,.465,-.35],[.31,.478,-.23],.052]]) BASE.push([a,b,r]);
  for(const s of [-1,1]){ fixed.push(mk([s*.4,.22,-.06],[s*.4,.48,-.06],.022,{fix:true,awake:false}),mk([s*.4,.29,-.06],[s*.368,.29,-.5],.012,{fix:true,awake:false})); }
  fixed.push(mk([1.02,.22,.27],[1.02,.87,.27],.05,{fix:true,awake:false}));
  for(const z of [-.36,-.06]) fixed.push(mk([-1.42,0,z],[-1.42,.98,z],.018,{fix:true,awake:false}));
  // Rotated boxes: center, half extents, cos, sin
  const ca=Math.cos(.78),sa=Math.sin(.78);
  const boxes=[[0,-.39,-.05,1.32,.61,.65,1,0],[0,1.30,.115,1.2,.075,.125,1,0],[2.02,.25,1.42,.43,.38,.40,ca,sa],[2.02+.33*sa,.6,1.42+.33*ca,.35,.48,.10,ca,sa],[-.1,-.49,1.5,1.2,.504,.72,1,0]];
  // Moves point s (0..1) of the rod by depth d along n and applies tangential friction
  function push(l,s,nx,ny,nz,d,mu){
    const u=1-s,k=d/(u*u+s*s); l.a[0]+=nx*k*u; l.a[1]+=ny*k*u; l.a[2]+=nz*k*u; l.b[0]+=nx*k*s; l.b[1]+=ny*k*s; l.b[2]+=nz*k*s;
    let tx=(l.a[0]-l.pa[0])*u+(l.b[0]-l.pb[0])*s,ty=(l.a[1]-l.pa[1])*u+(l.b[1]-l.pb[1])*s,tz=(l.a[2]-l.pa[2])*u+(l.b[2]-l.pb[2])*s; const n=tx*nx+ty*ny+tz*nz; tx-=n*nx; ty-=n*ny; tz-=n*nz;
    const L=Math.hypot(tx,ty,tz); if(L>1e-7){ const f=Math.min(1,mu*d/L)/(u*u+s*s); l.a[0]-=tx*f*u; l.a[1]-=ty*f*u; l.a[2]-=tz*f*u; l.b[0]-=tx*f*s; l.b[1]-=ty*f*s; l.b[2]-=tz*f*s; }
  }
  function world(l){
    const r=l.r,M=.6;
    for(let i=0;i<7;i++){
      const s=i/6; let x,y,z; const P=()=>{ x=l.a[0]+(l.b[0]-l.a[0])*s; y=l.a[1]+(l.b[1]-l.a[1])*s; z=l.a[2]+(l.b[2]-l.a[2])*s; }; P();
      if(y<r){ push(l,s,0,1,0,r-y,M); P(); } if(y>2.7-r){ push(l,s,0,-1,0,y-2.7+r,M); P(); }
      if(Math.abs(x)>2.9-r){ push(l,s,-Math.sign(x),0,0,Math.abs(x)-2.9+r,M); P(); } if(z>4.6-r){ push(l,s,0,0,-1,z-4.6+r,M); P(); }
      for(const b of boxes){
        const dx=x-b[0],dy=y-b[1],dz=z-b[2],lx=b[6]*dx-b[7]*dz,lz=b[7]*dx+b[6]*dz,qx=Math.abs(lx)-b[3],qy=Math.abs(dy)-b[4],qz=Math.abs(lz)-b[5]; if(qx>r||qy>r||qz>r) continue;
        let nx=0,ny=0,nz=0,d; const mx=Math.max(qx,0),my=Math.max(qy,0),mz=Math.max(qz,0),o=Math.hypot(mx,my,mz);
        if(o>1e-6){ if(o>=r) continue; nx=mx/o*Math.sign(lx); ny=my/o*Math.sign(dy); nz=mz/o*Math.sign(lz); d=r-o; } else { const m=Math.max(qx,qy,qz); d=r-m; if(m===qy) ny=Math.sign(dy); else if(m===qx) nx=Math.sign(lx); else nz=Math.sign(lz); }
        push(l,s,b[6]*nx+b[7]*nz,ny,-b[7]*nx+b[6]*nz,d,M); P();
      }
      if(z<r){
        const ax=Math.abs(x);
        if(ax<1.25+r){
          const R=Math.hypot(x,y-AYC), ex=ax-(HW-r), ey=R-(AR-r); // overlap beyond the arch opening
          if(z>ZP-r){ if(ex>0||ey>0){ const dz=r-z, dp=Math.max(ex,ey);
              if(z<ZP&&ex<=0&&z+r-ZP<ey) push(l,s,0,0,-1,z+r-ZP,M);
              else if(dz<dp) push(l,s,0,0,1,dz,M); else { if(ex>0){ push(l,s,-Math.sign(x),0,0,Math.min(ex,.05),M); } if(ey>0) push(l,s,-x/R,-(y-AYC)/R,0,Math.min(ey,.05),M); } P(); } }
          const w=HW+.36*(z-ZP)-r; if(z<ZP&&Math.abs(x)>w){ push(l,s,-Math.sign(x),0,0,Math.min(.05,Math.abs(x)-w),M); P(); }
          if(z<ZB+r) push(l,s,0,0,1,ZB+r-z,M);
        } else if(z<-.45+r) push(l,s,0,0,1,-.45+r-z,M);
      }
    }
  }
  const cl=v=>v<0?0:v>1?1:v;
  function pair(p,q,first){ // closest points of two segments
    const ux=p.b[0]-p.a[0],uy=p.b[1]-p.a[1],uz=p.b[2]-p.a[2],vx=q.b[0]-q.a[0],vy=q.b[1]-q.a[1],vz=q.b[2]-q.a[2],wx=p.a[0]-q.a[0],wy=p.a[1]-q.a[1],wz=p.a[2]-q.a[2];
    const A=ux*ux+uy*uy+uz*uz,E=vx*vx+vy*vy+vz*vz,F=vx*wx+vy*wy+vz*wz,C=ux*wx+uy*wy+uz*wz,B=ux*vx+uy*vy+uz*vz,D=A*E-B*B;
    let s=D>1e-6*A*E?cl((B*F-C*E)/D):.5,t=(B*s+F)/E; if(t<0){ t=0; s=cl(-C/A); } else if(t>1){ t=1; s=cl((B-C)/A); }
    let nx=wx+ux*s-vx*t,ny=wy+uy*s-vy*t,nz=wz+uz*s-vz*t,d=Math.hypot(nx,ny,nz); const R=p.r+q.r; if(d>=R) return;
    if(d<1e-5){ nx=0; ny=1; nz=0; d=1; } nx/=d; ny/=d; nz/=d; const pen=Math.min(R-d,.03);
    if(first&&!q.awake&&!q.fix&&p.sp>.35){ q.awake=true; q.still=0; q.up=0; } if(first&&!p.awake&&!p.fix&&q.sp>.35){ p.awake=true; p.still=0; p.up=0; }
    const wp=p.awake?1:0,wq=q.awake?1:0,W=wp+wq; if(!W) return;
    if(wp) push(p,s,nx,ny,nz,pen*wp/W,.38); if(wq) push(q,t,-nx,-ny,-nz,pen*wq/W,.38);
  }
  function step(){
    const act=list.filter(l=>l.awake); if(!act.length) return 0; let knock=0;
    for(const l of act){ let sp=0; for(const [x,p] of [[l.a,l.pa],[l.b,l.pb]]){ let vx=(x[0]-p[0])*.996,vy=(x[1]-p[1])*.996,vz=(x[2]-p[2])*.996; const v=Math.hypot(vx,vy,vz),m=4.5*H; if(v>m){ vx*=m/v; vy*=m/v; vz*=m/v; } sp=Math.max(sp,Math.min(v,m)/H);
        p[0]=x[0]; p[1]=x[1]; p[2]=x[2]; x[0]+=vx; x[1]+=vy-9.81*H*H; x[2]+=vz; }
      if(l.sp-sp>.9) knock=Math.max(knock,l.sp-sp); l.sp=sp; }
    const all=list.filter(l=>!l.fly).concat(fixed), P=[];
    for(const p of act) for(const q of all){ if(q===p||(q.awake&&q.seed<p.seed)) continue; const R=(p.L+q.L)*.5+p.r+q.r+.03,dx=p.a[0]+p.b[0]-q.a[0]-q.b[0],dy=p.a[1]+p.b[1]-q.a[1]-q.b[1],dz=p.a[2]+p.b[2]-q.a[2]-q.b[2]; if(dx*dx+dy*dy+dz*dz<4*R*R) P.push(p,q); }
    for(let it=0;it<5;it++){
      for(let i=0;i<P.length;i+=2) pair(P[i],P[i+1],!it);
      for(const l of act){ world(l); const x=l.b[0]-l.a[0],y=l.b[1]-l.a[1],z=l.b[2]-l.a[2],d=Math.hypot(x,y,z)||1,k=.5*(d-l.L)/d; l.a[0]+=x*k; l.a[1]+=y*k; l.a[2]+=z*k; l.b[0]-=x*k; l.b[1]-=y*k; l.b[2]-=z*k; }
    }
    for(const l of act){ l.up+=H; const m=Math.max(Math.hypot(l.a[0]-l.pa[0],l.a[1]-l.pa[1],l.a[2]-l.pa[2]),Math.hypot(l.b[0]-l.pb[0],l.b[1]-l.pb[1],l.b[2]-l.pb[2]))/H;
      l.still=m<.09||(l.up>5&&m<.3)?l.still+1:0; if(l.still>30){ l.awake=false; l.sp=0; l.pa=[...l.a]; l.pb=[...l.b]; } }
    return knock;
  }
  function fly(l,dt){ const f=l.fly; f.t+=dt/(f.fa?1.1:.5); if(f.fa&&f.t<1){ const t=f.t*f.t*(3-2*f.t),u=1-t; for(const [p,s,q] of [[l.a,f.fa,f.a],[l.b,f.fb,f.b]]) for(let i=0;i<3;i++) p[i]=u*u*s[i]+2*u*t*(i===0?q[0]:i===1?.82:.5+(q[2]-f.a[2]))+t*t*q[i]; return; }
    const k=Math.max(0,1-f.t),z=1.05*k,y=.30*k+.22*Math.sin(Math.PI*k)*k; // arc through the opening
    const top=Math.min(f.a[1]+y,f.a[2]+z>-.2&&f.a[2]+z<.3?.90:9); for(const [p,q,o] of [[l.a,f.a,1],[l.b,f.b,-1]]){ p[0]=q[0]*(1-.4*k); p[1]=top+o*.05*k; p[2]=q[2]+z; }
    if(f.t>=1){ l.a=[...f.a]; l.b=[...f.b]; l.L=Math.hypot(...l.a.map((v,i)=>v-l.b[i])); l.pa=[...l.a]; l.pb=[...l.b]; l.pa[1]+=1.2*H; l.pb[1]+=1.2*H; l.fly=null; l.awake=true; } }
  const inside=l=>!l.fly&&l.a[2]+l.b[2]<-.06&&Math.abs(l.a[0]+l.b[0])<1.3;
  const wakeNear=l=>{ for(const q of list) if(!q.fix&&!q.fly&&Math.hypot(q.a[0]+q.b[0]-l.a[0]-l.b[0],q.a[1]+q.b[1]-l.a[1]-l.b[1],q.a[2]+q.b[2]-l.a[2]-l.b[2])<1.1){ q.awake=true; q.still=0; q.up=0; } };
  // Height at which a log would come to rest at this spot
  function rest(a,b,r,y){
    for(const l of list){ const p=l.fly?l.fly.a:l.a,q=l.fly?l.fly.b:l.b,ux=q[0]-p[0],uz=q[2]-p[2],uu=ux*ux+uz*uz+1e-6,R=r+l.r+.004;
      for(let i=0;i<7;i++){ const x=a[0]+(b[0]-a[0])*i/6,z=a[2]+(b[2]-a[2])*i/6,s=Math.max(0,Math.min(1,((x-p[0])*ux+(z-p[2])*uz)/uu)),d2=(x-p[0]-ux*s)**2+(z-p[2]-uz*s)**2; if(d2<R*R) y=Math.max(y,p[1]+(q[1]-p[1])*s+Math.sqrt(R*R-d2)); } }
    return y;
  }
  // While the firebox has room the log flies in; after that it drops onto the heap in front and rolls into the room
  const at=(x,z,w,y0,r,L)=>{ const cx=Math.cos(w)*L/2,cz=Math.sin(w)*L/2,a=[x-cx,0,z-cz],b=[x+cx,0,z+cz]; a[1]=b[1]=rest(a,b,r,y0); return {a,b,y:a[1]}; };
  function place(r,L){ // lowest free spot in the firebox
    let best=null; for(let i=0;i<14;i++){ const z=-.48+.34*Math.random(),m=.60+.36*Math.min(0,z+.12)-L/2-r-.02,s=at((Math.random()*2-1)*Math.max(0,m),z,(Math.random()-.5)*.36,FY+r,r,L); if(!best||s.y<best.y) best=s; } return best; }
  // Wood from the room moves up as soon as the firebox has space: topmost log of the heap first
  function refill(){
    let l=null; for(const q of list) if(!q.awake&&!q.fly&&!q.pile&&!(q.warm>.2)&&!inside(q)&&(!l||q.a[1]+q.b[1]>l.a[1]+l.b[1])) l=q; if(!l) return;
    const s=place(l.r,l.L); if(s.y+l.r>.93) return; if(l.a[0]>l.b[0]) [s.a,s.b]=[s.b,s.a];
    l.fly={a:s.a,b:s.b,t:0,fa:[...l.a],fb:[...l.b]}; l.hit=0; l.age=0; wakeNear(l);
  }
  function add(){
    const r=.040+.016*Math.random(),L=.38+.13*Math.random(),spot=(x,z,w,y0)=>at(x,z,w,y0,r,L),best=place(r,L);
    let l; if(best.y+r<.93){ l=mk([...best.a],[...best.b],r,{awake:false,sp:0,fly:{a:best.a,b:best.b,t:0}}); fly(l,0); }
    else{ const s=spot((Math.random()-.5)*.9,.40+.22*Math.random(),(Math.random()-.5)*1.1,.45); s.a[1]=s.b[1]=Math.min(2.6,s.y+.16); s.a[1]+=.05*(Math.random()-.5); l=mk(s.a,s.b,r,{sp:1}); const vx=(Math.random()-.5)*.6*H,vz=(Math.random()*.9-.25)*H; for(const p of [l.pa,l.pb]){ p[0]-=vx; p[2]-=vz; } }
    if(list.filter(q=>!q.pile).length>=300){ const o=list.find(q=>!q.base&&!q.pile)||list[0]; list.splice(list.indexOf(o),1); wakeNear(o); } // the oldest logs crumble to ash
    list.push(l);
  }
  function stack(){ for(const [a,b,r] of BASE){ const k=.75*r/Math.hypot(...a.map((v,i)=>v-b[i])),m=(p,q)=>p.map((v,i)=>v+(q[i]-v)*k); list.push(mk(m(a,b),m(b,a),r,{age:1,hit:1,sp:0,base:true})); } list.push(mk([-.29,.60,-.22],[.18,.60,-.36],.046,{age:1,hit:1,sp:0,base:true})); }
  const pile=()=>{ for(const [a,b,q] of STACK) list.push(mk([...a],[...b],q,{awake:false,age:1,hit:1,sp:0,pile:true})); };
  stack(); pile();
  return { list, add, refill, inside, stack,
    clear(){ for(let i=list.length-1;i>=0;i--) if(!list[i].base) list.splice(i,1); pile(); },
    update(dt){ const e={moving:false,knock:0,landed:null,gone:0};
      acc=Math.min(acc+dt,H*5); while(acc>=H){ acc-=H; e.knock=Math.max(e.knock,step()); }
      for(let i=list.length-1;i>=0;i--){ const l=list[i]; if(l.fly){ fly(l,dt); e.moving=true; continue; } if(l.awake) e.moving=true; if(l.fix) continue;
        if(inside(l)){ if(!l.hit&&l.sp<1.2){ l.hit=1; if(!l.age) e.landed=l; } l.age+=dt; } l.r=l.r0*(1-.42*(1-l.fuel)**1.5)*Math.min(1,.25+.75*(l.fuel-.05)/.2); if(l.rw-l.r>.0025){ l.rw=l.r; wakeNear(l); } if(l.fuel<.06){ list.splice(i,1); wakeNear(l); e.gone++; } }
      return e; } };
})();

/* ───────────────────────── Start ───────────────────────── */
const $ = id => document.getElementById(id);
const cv = $('c'), msg = $('msg');
function fail(h,p){ msg.hidden=false; msg.firstChild.textContent=h; msg.lastChild.textContent=p; document.body.classList.remove('idle'); }

async function start(){
  if(!navigator.gpu) return fail('This browser does not support WebGPU','Open this page in a current version of Chrome, Edge or Safari (26 or later). On Linux, WebGPU may need to be enabled first.');
  const ad = await navigator.gpu.requestAdapter({powerPreference:'high-performance'});
  if(!ad) return fail('No suitable graphics card found','WebGPU is available but cannot access the GPU. Check that hardware acceleration is enabled in your browser.');
  const dev = await ad.requestDevice();
  let dead = false;
  dev.lost.then(i=>{ dead=true; if(i.reason!=='destroyed') fail('Lost connection to the graphics card','Reload the page to light the fire again.'); });
  dev.onuncapturederror = e => console.error(e.error.message);
  const ctx = cv.getContext('webgpu'), fmt = navigator.gpu.getPreferredCanvasFormat();
  ctx.configure({device:dev,format:fmt,alphaMode:'opaque'});

  const BU=GPUBufferUsage, TU=GPUTextureUsage, ALL=GPUShaderStage.COMPUTE|GPUShaderStage.FRAGMENT|GPUShaderStage.VERTEX, CF=GPUShaderStage.COMPUTE|GPUShaderStage.FRAGMENT;
  const buf = (data,usage)=>{ const b=dev.createBuffer({size:data.byteLength,usage:usage|BU.COPY_DST}); dev.queue.writeBuffer(b,0,data); return b; };
  const ub = buf(new Float32Array(80),BU.UNIFORM);
  const pb = buf(new Float32Array(prims.flatMap(p=>p.d)),BU.STORAGE), gbf = buf(new Float32Array(groups.flat()),BU.STORAGE);
  const lightB = buf(new Float32Array([0,0,0,0, -.2,.5,-.2,0, .2,.5,-.2,0, 0,.5,-.3,0, 0,.75,-.3,0, ...new Array(16+128).fill(0)]),BU.STORAGE), NPART=640, partB = buf(new Float32Array(NPART*8),BU.STORAGE);
  const G=[144,96,104];
  const tex3 = format => dev.createTexture({size:G,dimension:'3d',format,usage:TU.TEXTURE_BINDING|TU.STORAGE_BINDING}).createView();
  const nt = dev.createTexture({size:[32,32,32],dimension:'3d',format:'rgba8unorm',usage:TU.TEXTURE_BINDING|TU.COPY_DST});
  dev.queue.writeTexture({texture:nt},new Uint8Array(32*32*32*4).map(()=>rand()*256),{bytesPerRow:128,rowsPerImage:32},[32,32,32]);
  const samp = m => dev.createSampler({magFilter:'linear',minFilter:'linear',addressModeU:m,addressModeV:m,addressModeW:m});

  const MAXL=384, logArr=new Float32Array(MAXL*16), nodeArr=new Float32Array(MAXL*16), logB=buf(logArr,BU.STORAGE), nodeB=buf(nodeArr,BU.STORAGE);
  const CELLS=128, st0=new Float32Array((MAXL+1)*CELLS*4), stB=buf(st0,BU.STORAGE|BU.COPY_SRC), oldB=buf(st0,BU.STORAGE), statB=buf(new Float32Array((MAXL+1)*4),BU.STORAGE|BU.COPY_SRC), readB=dev.createBuffer({size:(MAXL+1)*16,usage:BU.MAP_READ|BU.COPY_DST});
  const L0 = dev.createBindGroupLayout({entries:[
    {binding:0,visibility:ALL,buffer:{type:'uniform'}},{binding:1,visibility:CF,buffer:{type:'read-only-storage'}},{binding:2,visibility:CF,buffer:{type:'read-only-storage'}},
    {binding:3,visibility:CF,texture:{viewDimension:'3d'}},{binding:4,visibility:CF,sampler:{}},{binding:5,visibility:CF,sampler:{}},{binding:6,visibility:CF,buffer:{type:'read-only-storage'}},{binding:7,visibility:CF,buffer:{type:'read-only-storage'}}]});
  const B0 = dev.createBindGroup({layout:L0,entries:[ub,pb,gbf].map((buffer,binding)=>({binding,resource:{buffer}})).concat([{binding:3,resource:nt.createView()},{binding:4,resource:samp('repeat')},{binding:5,resource:samp('clamp-to-edge')},{binding:6,resource:{buffer:logB}},{binding:7,resource:{buffer:nodeB}}])});

  // Compact binding description: "name:type" yields both the layout and the WGSL declaration
  const LS='struct Lights{I:vec4f,P:array<vec4f,4>,acc:array<atomic<u32>,16>,smp:array<atomic<u32>,128>}\n', LR='struct Lights{I:vec4f,P:array<vec4f,4>,acc:array<u32,16>,smp:array<u32,128>}\n', PS='struct Part{p:vec4f,v:vec4f}\n';
  const T = {
    tf:['var $:texture_2d<f32>;',{texture:{}}], tu:['var $:texture_2d<u32>;',{texture:{sampleType:'uint'}}], t3:['var $:texture_3d<f32>;',{texture:{viewDimension:'3d'}}],
    t3r:['var $:texture_3d<f32>;',{texture:{viewDimension:'3d',sampleType:'unfilterable-float'}}],
    w2:['var $:texture_storage_2d<rgba16float,write>;',{storageTexture:{format:'rgba16float'}}], wu:['var $:texture_storage_2d<rgba32uint,write>;',{storageTexture:{format:'rgba32uint'}}],
    w3:['var $:texture_storage_3d<rgba16float,write>;',{storageTexture:{format:'rgba16float',viewDimension:'3d'}}], w3r:['var $:texture_storage_3d<r32float,write>;',{storageTexture:{format:'r32float',viewDimension:'3d'}}],
    lw:['var<storage,read_write> $:Lights;',{buffer:{type:'storage'}},LS], lr:['var<storage,read> $:Lights;',{buffer:{type:'read-only-storage'}},LR],
    sr:['var<storage,read> $:array<vec4f>;',{buffer:{type:'read-only-storage'}}], sw:['var<storage,read_write> $:array<vec4f>;',{buffer:{type:'storage'}}],
    pw:['var<storage,read_write> $:array<Part>;',{buffer:{type:'storage'}},PS], pr:['var<storage,read> $:array<Part>;',{buffer:{type:'read-only-storage'}},PS]};
  const CONST = 'const FLAME=15.;const LIGHTK=.50;const EXPO=1.25;const PYRO=10.;const BURN=7.;const HEAT=1.7;const BURNTIME=170.;\n';
  const jobs=[];
  function pass(name,spec,code,render){
    const vis = render?(render.vs?GPUShaderStage.VERTEX|GPUShaderStage.FRAGMENT:GPUShaderStage.FRAGMENT):GPUShaderStage.COMPUTE, b=spec.split(' ').map(s=>s.split(':'));
    const layout = dev.createBindGroupLayout({label:name,entries:b.map(([,t],binding)=>({binding,visibility:t==='tu'&&render?GPUShaderStage.FRAGMENT:vis,...T[t][1]}))});
    const decl = [...new Set(b.map(([,t])=>T[t][2]||''))].join('')+b.map(([n,t],i)=>`@group(1) @binding(${i}) `+T[t][0].replace('$',n)).join('\n')+'\n';
    const module = dev.createShaderModule({label:name,code:COMMON+CONST+decl+code}), pl=dev.createPipelineLayout({bindGroupLayouts:[L0,layout]}), o={layout,name};
    module.getCompilationInfo().then(i=>i.messages.forEach(m=>m.type==='error'&&console.error(name,m.lineNum,m.message)));
    jobs.push((render?dev.createRenderPipelineAsync({label:name,layout:pl,vertex:{module,entryPoint:'vs'},fragment:{module,entryPoint:'fs',targets:[{format:render.fmt||'rgba16float',blend:render.blend}]},primitive:{topology:render.top||'triangle-list'}})
      :dev.createComputePipelineAsync({label:name,layout:pl,compute:{module,entryPoint:'main'}})).then(p=>o.p=p));
    return o;
  }
  const bind = (o,...r)=>dev.createBindGroup({label:o.name,layout:o.layout,entries:r.map((x,binding)=>({binding,resource:x instanceof GPUBuffer?{buffer:x}:x}))});
  const add={color:{srcFactor:'one',dstFactor:'one'},alpha:{srcFactor:'zero',dstFactor:'one'}}, mixA={color:{srcFactor:'src-alpha',dstFactor:'one'},alpha:{srcFactor:'zero',dstFactor:'one'}};
  const gbufP=pass('gbuffer','outG:wu st:sr',SCENE+SURF+MATERIAL+P_GBUF), lightP=pass('light','gb0:tu gb1:tu hA:tf hB:tf hC:tf oA:w2 oB:w2 oC:w2 lights:lr',SCENE+P_LIGHT), denP=pass('denoise','gb0:tu hA:tf hB:tf hC:tf oA:w2 oB:w2 oC:w2',P_DENOISE);
  const shadeP=pass('shading','gb0:tu fA:tf fB:tf fC:tf sca:t3 lights:lr st:sr',FSQ+SCENE+SURF+P_SHADE,{}), taaP=pass('taa','gb0:tu litT:tf hist:tf',FSQ+P_TAA,{}), fireP=pass('flames','gb0:tu sca:t3',FSQ+P_FIRE,{});
  const sparkP=pass('sparks','gb0:tu parts:pr',P_SPARK,{vs:1,blend:add,top:'triangle-strip'}), combP=pass('composite','surfT:tf fireT:tf sca:t3',FSQ+P_COMB,{});
  const downP=pass('bloom-down','src:tf',FSQ+P_DOWN,{}), upP=pass('bloom-up','src:tf',FSQ+P_UP,{blend:mixA}), finP=pass('output','hdrT:tf bloomT:tf',FSQ+P_FINAL,{fmt});
  const advS=pass('advect','vel:t3 sca:t3 curl:t3 sol:t3 oV:w3 oS:w3 st:sr',S_ADV), surS=pass('burn','sca:t3 old:sr st:sw',S_SURF), staS=pass('log-stats','st:sr stat:sw',S_STAT), solS=pass('solids','oV:w3',S_SOLID), divS=pass('divergence','vel:t3 oD:w3r',S_DIV), jacS=pass('pressure','pre:t3r dvg:t3r oP:w3r',S_JAC), proS=pass('project','vel:t3 pre:t3r oV:w3',S_PROJ);
  const curS=pass('curl','vel:t3 oV:w3',S_CURL), sumS=pass('light-sum','sca:t3 L:lw',S_SUM), litS=pass('light-resolve','L:lw',S_LIT), spaS=pass('spark-motion','vel:t3 parts:pw st:sr',S_SPARK);
  await Promise.all(jobs);

  const vel=[tex3('rgba16float'),tex3('rgba16float')], sca=[tex3('rgba16float'),tex3('rgba16float')], pre=[tex3('r32float'),tex3('r32float')], dvg=tex3('r32float'), curl=tex3('rgba16float'), sol=tex3('rgba16float');
  const sim=[0,1].map(i=>({adv:bind(advS,vel[0],sca[i],curl,sol,vel[1],sca[1-i],stB), sur:bind(surS,sca[1-i],oldB,stB),sum:bind(sumS,sca[1-i],lightB)}));
  const bSol=bind(solS,sol), bDiv=bind(divS,vel[1],dvg), bJac=[0,1].map(i=>bind(jacS,pre[i],dvg,pre[1-i])), bPro=bind(proS,vel[1],pre[0],vel[0]), bCur=bind(curS,vel[0],curl), bLit=bind(litS,lightB), bSpa=bind(spaS,vel[0],partB,stB), bSta=bind(staS,stB,statB);

  /* Resolution-dependent resources */
  let W=0,H=0,R=null,quality=1,fresh=true; const LV=6;
  function resize(){
    const dpr=Math.min(devicePixelRatio||1,2), cw=Math.max(2,Math.round(cv.clientWidth*dpr)), ch=Math.max(2,Math.round(cv.clientHeight*dpr));
    const s=Math.min(1,Math.sqrt(2.1e6/(cw*ch)))*quality, w=Math.max(64,Math.round(cw*s)), h=Math.max(64,Math.round(ch*s));
    if(cv.width!==cw||cv.height!==ch){ cv.width=cw; cv.height=ch; }
    if(w===W&&h===H) return;
    R&&R.all.forEach(t=>t.destroy()); W=w; H=h; fresh=true; const all=[];
    const t=(format,u,ww=w,hh=h)=>{ const x=dev.createTexture({size:[ww,hh],format,usage:TU.TEXTURE_BINDING|u}); all.push(x); return x.createView(); };
    const S=TU.STORAGE_BINDING,A=TU.RENDER_ATTACHMENT, f='rgba16float';
    const gb=[0,1].map(()=>t('rgba32uint',S)), acc=[0,1].map(()=>[0,1,2].map(()=>t(f,S))), den=[0,1,2].map(()=>t(f,S)), lit=t(f,A), taa=[t(f,A),t(f,A)], fire=t(f,A), hdr=t(f,A);
    const bl=[]; for(let i=0;i<LV;i++) bl.push(t(f,A,Math.max(1,w>>(i+1)),Math.max(1,h>>(i+1))));
    R={all,lit,taa,fire,hdr,bl,
      gb:[0,1].map(i=>bind(gbufP,gb[i],stB)), light:[0,1].map(i=>bind(lightP,gb[i],gb[1-i],...acc[1-i],...acc[i],lightB)), den:[0,1].map(i=>bind(denP,gb[i],...acc[i],...den)),
      shade:[0,1].map(i=>[0,1].map(s=>bind(shadeP,gb[i],...den,sca[s],lightB,stB))), taaB:[0,1].map(i=>bind(taaP,gb[i],lit,taa[1-i])), fireB:[0,1].map(i=>[0,1].map(s=>bind(fireP,gb[i],sca[s]))),
      spark:[0,1].map(i=>bind(sparkP,gb[i],partB)), comb:[0,1].map(i=>[0,1].map(s=>bind(combP,taa[i],fire,sca[s]))),
      down:bl.map((_,i)=>bind(downP,i?bl[i-1]:hdr)), up:bl.map(b=>bind(upP,b)), fin:bind(finP,hdr,bl[0])};
  }

  /* Camera, logs, input */
  const cam={yaw:-.16,pitch:.085,dist:3.5}, goal={...cam}, LIM={yaw:.72,pmin:-.10,pmax:.62,dmin:1.0,dmax:3.9};
  let logsDirty=true,pokeAmt=0,pokePos=[0,.42,-.25],boost=0,settle=0,burst=0;
  const val=id=>+$(id).value/100;
  function poke(at,k=1){ pokePos=at; pokeAmt=1.5*k; boost=Math.min(1.4,boost+1.1*k); burst=Math.max(burst,1.2*k); snd.poke(k); }
  function addLog(){ Wood.add(); }
  /* Sort logs, build and upload the BVH */
  const free=Array.from({length:MAXL},(_,i)=>MAXL-1-i), owner=new Map();
  const cells=moist=>{ const a=new Float32Array(CELLS*4); for(let i=0;i<CELLS;i++) a.set([0,1,moist*(.7+.6*Math.random()),0],i*4); return a; };
  function slots(){ // fixed slots so that the burn state sticks to its log
    const now=new Set(Wood.list); for(const [l,s] of owner) if(!now.has(l)){ owner.delete(l); free.push(s); }
    for(const l of Wood.list){ if(l.slot<0){ l.slot=free.pop(); l.born=fr; owner.set(l,l.slot); dev.queue.writeBuffer(stB,l.slot*CELLS*16,cells(l.base?.25:.45)); }
      const ax=l.b.map((v,i)=>(v-l.a[i])/l.L); let q=l.ref||(Math.abs(ax[1])<.8?[0,1,0]:[1,0,0]); const d=q[0]*ax[0]+q[1]*ax[1]+q[2]*ax[2]; q=q.map((v,i)=>v-ax[i]*d); const m=Math.hypot(...q)||1; l.ref=q.map(v=>v/m); }
  }
  let reading=false,ember=0,load=0,burning=0,wasLit=false,quench=0,ignT=0,ignPos=[0,0,0];
  function readStats(){ const at=fr; reading=true; readB.mapAsync(GPUMapMode.READ).then(()=>{ const a=new Float32Array(readB.getMappedRange()); let w=0,wo=0; for(const l of Wood.list) if(l.slot>=0&&l.born<at-1){ l.fuel=a[l.slot*4]; l.hot=a[l.slot*4+2]; l.warm=a[l.slot*4+3]; if(Wood.inside(l)) w+=l.hot*.55; else wo+=l.hot*.55; } const e=a[MAXL*4+2]*.8+w+wo; burning+=(w-burning)*.3; ember+=(Math.min(1.6,e)-ember)*.3; load+=(e-load)*.3; readB.unmap(); reading=false; },()=>{ reading=false; }); }
  /* Extinguish, pick ignition point, ignite */
  const HELP=$('help').innerHTML, KEY='vibeplace-ignition-point'; let picking=false, spot=[-.24,.41,-.14];
  try{ const s=JSON.parse(localStorage.getItem(KEY)); if(Array.isArray(s)&&s.length===3&&s.every(Number.isFinite)) spot=s; }catch{}
  function ignite(p){ ignPos=snap(p)||p; ignT=2.6; snd.match(); }
  function snap(p){ let best=null,bd=.6; for(const l of Wood.list){ if(l.fly) continue; const b=l.b.map((v,i)=>v-l.a[i]),q=p.map((v,i)=>v-l.a[i]),s=Math.max(.04,Math.min(.96,(q[0]*b[0]+q[1]*b[1]+q[2]*b[2])/(l.L*l.L))),c=l.a.map((v,i)=>v+b[i]*s),d=p.map((v,i)=>v-c[i]),m=Math.hypot(...d)||1,o=c.map((v,i)=>v+d[i]/m*(l.r+.006)); if(m-l.r<bd){ bd=m-l.r; best=o; } } return best; }
  function pickAt(x,y){ // first hit on wood, in the fireplace or in the room
    const d=rayAt(x,y); let t=.15;
    for(let i=0;i<160;i++){ const p=B.pos.map((o,k)=>o+d[k]*t),X=Math.abs(p[0]),c=Math.min(.1,clearance(p)); if(c<.004) return snap(p);
      if(p[1]<0||X>2.9||p[2]<-.62||(p[1]<.215&&X<1.32&&p[2]<.6)||(p[2]<0&&X<1.25&&(X>.62||Math.hypot(p[0],p[1]+.261)>1.281))||(p[2]<-.45&&X>1.25)) return null; t+=c; } return null; }
  function restock(){ const n=Wood.list.filter(l=>Wood.inside(l)&&l.fuel>.3).length; if(!Wood.list.some(Wood.inside)) Wood.stack(); else for(let i=n;i<3;i++) Wood.add(); forced=true; }
  function pick(on){ picking=on; $('bIgn').setAttribute('aria-pressed',on); cv.classList.toggle('pick',on); $('mark').hidden=true;
    if(on){ ignT=0; quench=.9; dev.queue.writeBuffer(stB,MAXL*CELLS*16,cells(.2)); wasLit=false; restock(); snd.hiss(); $('help').textContent='The fire is out. Click any piece of wood to light it: in the fireplace, in the room or in the stack.'; document.body.classList.remove('idle'); }
    else $('help').innerHTML=HELP; }
  dev.queue.writeBuffer(stB,MAXL*CELLS*16,cells(.2));
  function upload(){
    slots();
    const it=Wood.list.map(l=>{ const u=l.b.map((v,i)=>(v-l.a[i])/l.L*l.r*.75),a=l.a.map((v,i)=>v-u[i]),b=l.b.map((v,i)=>v+u[i]),m=l.r*1.08+.007; return {l,a,b,lo:a.map((v,i)=>Math.min(v,b[i])-m),hi:a.map((v,i)=>Math.max(v,b[i])+m),c:a.map((v,i)=>v+b[i])}; });
    let nl=0,nn=0;
    const build=s=>{ const me=nn++,lo=[9,9,9],hi=[-9,-9,-9],cl=[99,99,99],ch=[-99,-99,-99]; for(const o of s) for(let k=0;k<3;k++){ lo[k]=Math.min(lo[k],o.lo[k]); hi[k]=Math.max(hi[k],o.hi[k]); cl[k]=Math.min(cl[k],o.c[k]); ch[k]=Math.max(ch[k],o.c[k]); }
      let code=-1; if(s.length<=3){ code=nl*8+s.length; for(const o of s) logArr.set([...o.a,o.l.r,...o.b,0,o.l.seed,0,0,0,...o.l.ref,o.l.slot],16*nl++); }
      else{ const e=ch.map((v,k)=>v-cl[k]),k=e.indexOf(Math.max(...e)); s.sort((p,q)=>p.c[k]-q.c[k]); const h=s.length>>1; build(s.slice(0,h)); build(s.slice(h)); }
      nodeArr.set([...lo,code,...hi,nn],me*8); };
    build(it); dev.queue.writeBuffer(logB,0,logArr,0,nl*16); dev.queue.writeBuffer(nodeB,0,nodeArr,0,nn*8); nNodes=nn;
  }
  let nNodes=0, lastSlow=0, lastFill=0;
  /* The single simulation volume always encloses everything hot: just the firebox at first, half the room later */
  const HOME={lo:[-.63,.22,-.62],hi:[.63,1.26,.12]}, ROOM={lo:[-2.89,0,-.62],hi:[2.89,1.9,4.2]}, dom={lo:[...HOME.lo],hi:[...HOME.hi]}; let domP=null;
  function growDomain(dt){
    const lo=[...HOME.lo],hi=[...HOME.hi],add=(p,m,up)=>{ if(p[2]<-.02&&Math.abs(p[0])<.62) return; for(let i=0;i<3;i++){ lo[i]=Math.min(lo[i],p[i]-m); hi[i]=Math.max(hi[i],p[i]+(i===1?up:m)); } lo[1]=0; };
    for(const l of Wood.list) if(l.warm>.2){ add(l.a,.26,.75); add(l.b,.26,.75); } if(ignT>0) add(ignPos,.35,.7);
    for(let i=0;i<3;i++){ const a=Math.max(ROOM.lo[i],Math.floor(lo[i]*10-.01)/10),b=Math.min(ROOM.hi[i],Math.ceil(hi[i]*10+.01)/10),L=lo[i]>=HOME.lo[i]?HOME.lo[i]:a,R=hi[i]<=HOME.hi[i]?HOME.hi[i]:b;
      for(const [o,g,s] of [[dom.lo,L,-1],[dom.hi,R,1]]){ const d=g-o[i]; if(Math.abs(d)<.002){ if(d){ o[i]=g; logsDirty=true; } continue; } o[i]+=d*Math.min(1,dt*(d*s>0?3:.35)); logsDirty=true; } } }
  function clearance(p){ let d=1; for(const l of Wood.list){ const b=l.b.map((v,i)=>v-l.a[i]),q=p.map((v,i)=>v-l.a[i]),s=Math.max(0,Math.min(1,(q[0]*b[0]+q[1]*b[1]+q[2]*b[2])/(l.L*l.L))); d=Math.min(d,Math.hypot(...q.map((v,i)=>v-b[i]*s))-l.r); } return d; }
  function wood(dt){
    const e=Wood.update(dt); if(e.knock) snd.knock(e.knock);
    if(e.landed&&boost<1&&ember>.1){ const l=e.landed; poke([(l.a[0]+l.b[0])/2,Math.min(.8,(l.a[1]+l.b[1])/2),Math.min(-.12,(l.a[2]+l.b[2])/2)],.55); } if(e.gone){ burst=.7; boost+=.4; }
    if(burning>.25&&time-lastFill>1.5&&Wood.list.reduce((n,l)=>n+(l.fly||Wood.inside(l)&&l.fuel>.2?1:0),0)<8){ lastFill=time; Wood.refill(); }
    const slow=time-lastSlow>.25; if(e.moving||e.gone||slow||!nNodes||forced){ upload(); logsDirty=true; if(e.moving||e.gone||forced){ settle=8; } if(slow) lastSlow=time; forced=false; }
    growDomain(dt);
  }
  let forced=false;
  const pts=new Map(); let moved=0,pinch=0;
  const rayAt=(x,y)=>{ const r=cv.getBoundingClientRect(),nx=((x-r.left)/r.width*2-1)*B.tan*r.width/r.height,ny=(1-(y-r.top)/r.height*2)*B.tan; return B.F.map((f,i)=>f+nx*B.R[i]+ny*B.U[i]); };
  const fireAt=(x,y)=>{ const d=rayAt(x,y),t=(-.22-B.pos[2])/d[2],p=B.pos.map((o,i)=>o+d[i]*t); return t>0&&Math.abs(p[0])<.56&&p[1]>.2&&p[1]<1?[p[0],Math.min(.62,Math.max(.28,p[1])),-.25]:null; };
  cv.addEventListener('pointerdown',e=>{ cv.setPointerCapture(e.pointerId); pts.set(e.pointerId,[e.clientX,e.clientY]); if(pts.size===1) moved=0; else moved=99; pinch=0; cv.classList.add('drag'); });
  cv.addEventListener('pointermove',e=>{ if(picking) mark(e.clientX,e.clientY); const p=pts.get(e.pointerId); if(!p){ cv.classList.toggle('fire',!!fireAt(e.clientX,e.clientY)); return; }
    const dx=e.clientX-p[0],dy=e.clientY-p[1]; pts.set(e.pointerId,[e.clientX,e.clientY]);
    if(pts.size===1){ moved+=Math.abs(dx)+Math.abs(dy); if(moved>5){ goal.yaw-=dx*.0042; goal.pitch+=dy*.0035; } }
    else{ const [a,b]=[...pts.values()],d=Math.hypot(a[0]-b[0],a[1]-b[1]); if(pinch) goal.dist*=pinch/d; pinch=d; } lim(); });
  const up=e=>{ if(!pts.delete(e.pointerId)) return; pinch=0; if(!pts.size) cv.classList.remove('drag'); if(e.type==='pointerup'&&moved<=5){ if(picking){ const q=pickAt(e.clientX,e.clientY); if(q){ spot=q; try{ localStorage.setItem(KEY,JSON.stringify(q)); }catch{} pick(false); ignite(q); } return; } const p=fireAt(e.clientX,e.clientY); p&&poke(p); } };
  function mark(x,y){ const q=pickAt(x,y),m=$('mark'); m.hidden=!q; if(!q) return; const v=q.map((c,i)=>c-B.pos[i]),dot=a=>v[0]*a[0]+v[1]*a[1]+v[2]*a[2],z=dot(B.F),w=cv.clientWidth,h=cv.clientHeight; m.style.transform=`translate(${(dot(B.R)/(z*B.tan*w/h)*.5+.5)*w}px,${(.5-dot(B.U)/(z*B.tan)*.5)*h}px)`; }
  cv.addEventListener('pointerup',up); cv.addEventListener('pointercancel',up);
  cv.addEventListener('wheel',e=>{ e.preventDefault(); goal.dist*=Math.exp(Math.max(-120,Math.min(120,e.deltaY))*.0011); lim(); },{passive:false});
  cv.addEventListener('keydown',e=>{ const k={ArrowLeft:()=>goal.yaw-=.08,ArrowRight:()=>goal.yaw+=.08,ArrowUp:()=>goal.pitch+=.05,ArrowDown:()=>goal.pitch-=.05,'+':()=>goal.dist*=.92,'-':()=>goal.dist*=1.08}[e.key]; if(k){ k(); lim(); e.preventDefault(); } });
  function lim(){ goal.yaw=Math.max(-LIM.yaw,Math.min(LIM.yaw,goal.yaw)); goal.pitch=Math.max(LIM.pmin,Math.min(LIM.pmax,goal.pitch)); goal.dist=Math.max(LIM.dmin,Math.min(LIM.dmax,goal.dist)); }
  for(const i of document.querySelectorAll('input[type=range]')){ const f=()=>i.style.setProperty('--v',i.value+'%'); i.addEventListener('input',f); f(); }
  { // Click: one log. Hold: keep adding
    const b=$('bLog'); let h=0,skip=false; const stop=()=>{ clearInterval(h); clearTimeout(h); h=0; };
    b.addEventListener('pointerdown',e=>{ if(e.button) return; stop(); skip=true; addLog(); h=setTimeout(()=>{ h=setInterval(addLog,130); },350); });
    for(const ev of ['pointerup','pointercancel','pointerleave','blur']) b.addEventListener(ev,stop); addEventListener('blur',stop); b.addEventListener('contextmenu',e=>e.preventDefault());
    b.onclick=()=>{ if(!skip) addLog(); skip=false; }; }
  $('bClr').onclick=()=>{ Wood.clear(); forced=true; }; $('bIgn').onclick=()=>{ if(picking){ pick(false); ignite(spot); } else pick(true); };
  addEventListener('keydown',e=>{ if(picking&&e.key==='Escape'){ pick(false); ignite(spot); } });
  $('bPoke').onclick=()=>poke([(Math.random()-.5)*.4,.40,-.25],1.1);
  let idleT; const wake=()=>{ document.body.classList.remove('idle'); clearTimeout(idleT); idleT=setTimeout(()=>picking||document.body.classList.add('idle'),6000); };
  for(const ev of ['pointermove','pointerdown','keydown','focusin','wheel']) addEventListener(ev,wake,{passive:true}); wake();

  /* Sound: rumble, hiss and crackle, fully synthesized */
  const snd=(()=>{ let ac=null,master,bed,noise,next=0,kn=0,on=false;
    const burstAt=(t,f,q,g,d)=>{ const s=ac.createBufferSource(),b=ac.createBiquadFilter(),v=ac.createGain(),p=ac.createStereoPanner(); s.buffer=noise; b.type='bandpass'; b.frequency.value=f; b.Q.value=q; p.pan.value=Math.random()*1.2-.6; v.gain.setValueAtTime(g,t); v.gain.exponentialRampToValueAtTime(1e-4,t+d); s.connect(b).connect(v).connect(p).connect(master); s.start(t,Math.random()*3,d+.02); };
    const init=()=>{ ac=new AudioContext(); master=ac.createGain(); master.gain.value=0; master.connect(ac.destination); bed=ac.createGain(); bed.gain.value=0; bed.connect(master);
      noise=ac.createBuffer(1,ac.sampleRate*4,ac.sampleRate); const brown=ac.createBuffer(1,ac.sampleRate*6,ac.sampleRate),n=noise.getChannelData(0),b=brown.getChannelData(0); let l=0;
      for(let i=0;i<n.length;i++) n[i]=Math.random()*2-1; for(let i=0;i<b.length;i++){ l=(l+.02*(Math.random()*2-1))/1.02; b[i]=l*3.5; } for(let i=0,e=4000;i<e;i++){ const k=i/e; b[b.length-e+i]=b[b.length-e+i]*(1-k)+b[i]*k; }
      const loop=(bf,type,f,g,lf)=>{ const s=ac.createBufferSource(),q=ac.createBiquadFilter(),v=ac.createGain(),o=ac.createOscillator(),og=ac.createGain(); s.buffer=bf; s.loop=true; if(bf===brown) s.loopStart=4000/ac.sampleRate; q.type=type; q.frequency.value=f; v.gain.value=g; o.frequency.value=lf; og.gain.value=g*.35; o.connect(og).connect(v.gain); o.start(); s.connect(q).connect(v).connect(bed); s.start(); };
      loop(brown,'lowpass',210,.55,.37); loop(brown,'bandpass',480,.30,.83); loop(noise,'highpass',5200,.006,.21); next=ac.currentTime; };
    return { toggle(){ if(!ac) init(); ac.resume(); on=!on; master.gain.setTargetAtTime(on?.8:0,ac.currentTime,.25); return on; },
      tick(str,lvl){ if(ac) bed.gain.setTargetAtTime(Math.min(1.1,lvl),ac.currentTime,.4); if(!on||ac.state!=='running') return; const t=ac.currentTime; if(next<t-.5) next=t; while(next<t+.15){ const big=Math.random()<.09; burstAt(next+.01,big?700+Math.random()*900:1800+Math.random()*4200,big?1.2:2.5,(big?.5:.22)*(.3+Math.random()),big?.05+.05*Math.random():.006+.02*Math.random()); next+=-Math.log(1-Math.random())/(.15+14*str); } },
      match(){ if(!on) return; const t=ac.currentTime; burstAt(t,3200,.7,.5,.35); burstAt(t+.12,1400,.6,.35,.7); },
      hiss(){ if(!on) return; const t=ac.currentTime; burstAt(t,5200,.5,.5,1.3); burstAt(t,2600,.6,.3,.9); },
      knock(v){ if(!on||ac.currentTime<kn) return; const t=ac.currentTime,g=Math.min(1,v/3); kn=t+.05; burstAt(t,210+Math.random()*160,3,1.5*g,.09); burstAt(t,650+Math.random()*350,4,.55*g,.05); },
      poke(k){ if(!on) return; const t=ac.currentTime; burstAt(t,160,.8,1.1*k,.16); for(let i=0;i<14;i++) burstAt(t+Math.random()*.6,1500+Math.random()*4500,2,.3*Math.random()*k,.02); } }; })();
  $('bSnd').onclick=()=>{ let on=false; try{ on=snd.toggle(); }catch(e){ console.warn(e); } $('bSnd').textContent=on?'Sound off':'Sound on'; $('bSnd').setAttribute('aria-pressed',on); };

  /* Frame */
  const u=new Float32Array(80), B={pos:[0,0,0],R:[1,0,0],U:[0,1,0],F:[0,0,-1],tan:.4}; let prev=null,pj=[0,0];
  const hal=(i,b)=>{ let f=1,r=0; while(i){ f/=b; r+=f*(i%b); i=Math.floor(i/b); } return r; };
  function camera(dt){
    const k=1-Math.exp(-dt*9); let mv=0; for(const n of ['yaw','pitch','dist']){ const d=(goal[n]-cam[n])*k; if(Math.abs(d)<2e-5) cam[n]=goal[n]; else{ cam[n]+=d; mv=1; } }
    const c=Math.cos(cam.pitch),z=(cam.dist-LIM.dmin)/(LIM.dmax-LIM.dmin),tg=[0,.60+.20*z,-.12*(1-z)];
    B.pos=[tg[0]+Math.sin(cam.yaw)*c*cam.dist,Math.max(.12,tg[1]+Math.sin(cam.pitch)*cam.dist),tg[2]+Math.cos(cam.yaw)*c*cam.dist];
    const F=B.pos.map((v,i)=>tg[i]-v),l=Math.hypot(...F); B.F=F.map(v=>v/l); const r=[-B.F[2],0,B.F[0]],q=Math.hypot(...r); B.R=r.map(v=>v/q);
    const [a,b]=[B.R,B.F]; B.U=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]; const asp=W/H; B.tan=Math.max(.385,.31/asp); return mv;
  }
  let fr=0,si=0,time=0,last=0,inflight=0,ema=16,tune=0,shown=false;
  function frame(now){
    if(dead) return; requestAnimationFrame(frame);
    if(inflight>1||now-last<10.5) return; // at most ~90 fps, saves power and keeps the simulation even
    const raw=last?now-last:16; last=now; const dt=Math.min(.033,Math.max(.004,raw/1000)); time+=dt;
    if(raw<200) ema+=(raw-ema)*.05;
    if(++tune>90&&!document.hidden){ if(ema>25&&quality>.45){ quality=Math.max(.45,quality*.82); tune=0; } else if(ema<17.5&&quality<1&&tune>900){ quality=Math.min(1,quality*1.12); tune=0; } }
    resize(); const mv=camera(dt), g=fr&1, str=Math.sqrt(val('sFire'))*1.15+.12*boost;
    wood(dt); quench-=dt; if(!picking) ignT-=dt; if(ember>.15&&!picking&&!wasLit){ wasLit=true; $('help').innerHTML=HELP; } if(wasLit&&ember<.012&&ignT<0){ wasLit=false; $('help').textContent='The fire has burned down. “Relight” stacks fresh wood.'; wake(); } if(fr===25&&!picking) ignite(spot); boost*=Math.exp(-dt*.8); burst=Math.max(0,burst-dt*2.2); settle=Math.max(0,settle-1);
    const j=[hal(fr%16+1,2)-.5,hal(fr%16+1,3)-.5], now4=[...B.pos,0,...B.R,0,...B.U,0,...B.F,0];
    u.set(now4,0); u.set(prev||now4,16); u.set([W,H,1/W,1/H,...j,...pj,time,dt,fresh?0:fr+2,fresh?0:settle?7:mv?48:320,str,val('sWind'),(.05+.42*str)*Math.min(1.5,ember*1.6)+burst*9*Math.min(1,ember*4),val('sMoon'),...pokePos,pokeAmt,nNodes,B.tan,W/H,boost],32); u[3]=burning; u.set([Wood.list.length,ember,quench>0?1:0,1.25/(1+.72*Math.max(0,load-.5)**.42),...ignPos,ignT>0&&quench<=0?Math.min(1,ignT*2):0],56);
    const d0=dom.lo,d1=dom.hi.map((v,i)=>v-d0[i]); u.set(domP||[...d0,0,...d1,0],72); domP=[...d0,0,...d1,0]; u.set(domP,64);
    dev.queue.writeBuffer(ub,0,u); prev=now4; pj=j; pokeAmt=0; fresh=false; snd.tick(Math.min(1.2,str*ember*1.5),ember);

    const en=dev.createCommandEncoder(); let cp=en.beginComputePass(); cp.setBindGroup(0,B0);
    const run=(o,b,x,y=1,z=1)=>{ cp.setPipeline(o.p); cp.setBindGroup(1,b); cp.dispatchWorkgroups(x,y,z); }, g3=G.map(v=>Math.ceil(v/4)), gh=G.map(v=>Math.ceil(v/8)), wx=Math.ceil(W/8), wy=Math.ceil(H/8);
    if(logsDirty){ run(solS,bSol,...g3); logsDirty=false; }
    run(advS,sim[si].adv,...g3); cp.end(); en.copyBufferToBuffer(stB,0,oldB,0,st0.byteLength); cp=en.beginComputePass(); cp.setBindGroup(0,B0); run(surS,sim[si].sur,CELLS/64,Wood.list.length+1);
    const rd=!reading&&fr%8===0; if(rd) run(staS,bSta,Math.ceil((MAXL+1)/16)); run(divS,bDiv,...g3); for(let i=0;i<18;i++) run(jacS,bJac[i&1],...g3); run(proS,bPro,...g3); run(curS,bCur,...g3);
    run(sumS,sim[si].sum,...gh); run(litS,bLit,1); run(spaS,bSpa,Math.ceil(NPART/64)); si=1-si;
    run(gbufP,R.gb[g],wx,wy); run(lightP,R.light[g],wx,wy); run(denP,R.den[g],wx,wy); cp.end(); if(rd) en.copyBufferToBuffer(statB,0,readB,0,(MAXL+1)*16);
    const draw=(o,b,view,load,more)=>{ const p=en.beginRenderPass({colorAttachments:[{view,loadOp:load||'clear',storeOp:'store',clearValue:[0,0,0,1]}]}); p.setBindGroup(0,B0); p.setPipeline(o.p); p.setBindGroup(1,b); p.draw(3); more&&more(p); p.end(); };
    draw(shadeP,R.shade[g][si],R.lit); draw(taaP,R.taaB[g],R.taa[g]);
    draw(fireP,R.fireB[g][si],R.fire,0,p=>{ p.setPipeline(sparkP.p); p.setBindGroup(1,R.spark[g]); p.draw(4,NPART); });
    draw(combP,R.comb[g][si],R.hdr); for(let i=0;i<LV;i++) draw(downP,R.down[i],R.bl[i]); for(let i=LV-1;i>0;i--) draw(upP,R.up[i],R.bl[i-1],'load');
    draw(finP,R.fin,ctx.getCurrentTexture().createView());
    inflight++; dev.queue.submit([en.finish()]); if(rd) readStats(); dev.queue.onSubmittedWorkDone().then(()=>inflight--,()=>{}); fr++;
    if(!shown&&fr>20){ shown=true; msg.hidden=true; }
  }
  requestAnimationFrame(frame);
}
start().catch(e=>{ console.error(e); fail('The fire could not be lit',String(e.message||e)); });
