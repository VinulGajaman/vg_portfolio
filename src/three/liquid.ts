/**
 * A house-sized drop of black magnetic liquid that hangs over the sea. It is one implicit surface, traced per pixel, so
 * that it can open, stretch and close without ever being swapped for something else. The ocean before it and the scene
 * itself draw it with the same code. Lengths in metres.
 */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, Matrix3, Matrix4, Quaternion, RepeatWrapping, Texture, Vector2, Vector3, Vector4 } from "three";
import { TILE, type Ocean } from "./ocean";
import { TONE } from "./post";
import { clamp, damp, f, lerp, ss } from "./util";

/** Radius of the resting ball. */
export const BALL = 3.6;
const VOLUME = (4 / 3) * Math.PI * BALL ** 3;
/** No spike is taller than this. */
const TALLEST = 1.1;

/** Nine veins grow out of it, and each can carry a drop at its end. K: how softly all of it flows together. */
export const MANY = 9;
const K = 1 / 0.35;

const volume = (R: number, r: number) =>
  R >= r ? 2 * Math.PI ** 2 * R * r * r : (2 / 3) * Math.PI * (2 * r * r + R * R) * Math.sqrt(r * r - R * R) + Math.PI * r * r * R * (Math.PI + 2 * Math.atan(R / Math.sqrt(r * r - R * R)));

/** Thickness of the ring of radius R that holds exactly as much liquid as the ball. */
export function thick(R: number) {
  let [a, b] = [0.2, BALL + 0.01];
  for (let i = 0; i < 26; i++) {
    const m = (a + b) / 2;
    if (volume(R, m) > VOLUME) b = m;
    else a = m;
  }
  return (a + b) / 2;
}

const VEINS = /* glsl */ `/* Three veins at once. Each is a chord F from the middle with a bow A over it; it is there as far as g.
   Where on it one is nearest: first by the chord, then once more by its own direction. Returns that place, and the distance. */
void three(vec3 q,vec3 Fx,vec3 Fy,vec3 Fz,vec3 Ax,vec3 Ay,vec3 Az,vec3 l,vec3 g,out vec3 t,out vec3 d){
  t=clamp((q.x*Fx+q.y*Fy+q.z*Fz)*l,vec3(0.),g); vec3 b=4.*t*(1.-t), k=4.-8.*t; vec3 X=Fx+Ax*k, Y=Fy+Ay*k, Z=Fz+Az*k;
  t=clamp(t+((q.x-Fx*t-Ax*b)*X+(q.y-Fy*t-Ay*b)*Y+(q.z-Fz*t-Az*b)*Z)/(X*X+Y*Y+Z*Z+1e-4),vec3(0.),g); b=4.*t*(1.-t); X=q.x-Fx*t-Ax*b; Y=q.y-Fy*t-Ay*b; Z=q.z-Fz*t-Az*b; d=sqrt(X*X+Y*Y+Z*Z); }
/* How thick a vein is there: strong at the root, thin at the tip, and a lump runs along it with every beat. uArm: root, vein, drop at its end, heart. */
vec3 girth(vec3 t,vec3 g){ vec3 u=1.-t, v=u*u, a=(t-uLump.x)*8., b=(t-uLump.y)*8.; a=max(1.-a*a*.22,0.); b=max(1.-b*b*.22,0.); return (uArm.y+(uArm.x-uArm.y)*v*v*u+uLump.z*(a*a+b*b*.6))*(1.-.74*smoothstep(g-.55,g,t)*(1.-uLump.w)); }
mat3 gaps2(vec3 q){ mat3 a=mat3(q.x,q.x,q.x,q.x,q.x,q.x,q.x,q.x,q.x)-uBx, b=mat3(q.y,q.y,q.y,q.y,q.y,q.y,q.y,q.y,q.y)-uBy, c=mat3(q.z,q.z,q.z,q.z,q.z,q.z,q.z,q.z,q.z)-uBz; return matrixCompMult(a,a)+matrixCompMult(b,b)+matrixCompMult(c,c); }
float many(vec3 q){ vec3 t,d,e=vec3(0.); float s=exp((uArm.w-length(q))*${f(K)});
  for(int i=0;i<uN-1;i++){ three(q,uFx[i],uFy[i],uFz[i],uAx[i],uAy[i],uAz[i],uFl[i],uFg[i],t,d); e+=exp((girth(t,uFg[i])-d)*${f(K)}); }
  if(uArm.z>.01){ mat3 D=gaps2(q); e+=exp((uArm.z-sqrt(D[0]))*${f(K)})+exp((uArm.z-sqrt(D[1]))*${f(K)})+exp((uArm.z-sqrt(D[2]))*${f(K)}); }
  return -log(max(s+e.x+e.y+e.z,1e-36))*${f(1 / K)}*.94; }`;
const HOLLOW = /* glsl */ `/* Hollow: a chamber with a mouth before and one behind, along z. uCave: chamber, mouth in front, mouth behind, how far it is a ring already. */
float hollow(vec3 q,float ring){ float l=length(q.xy), r=length(q), a=r-uCave.x, b=l-mix(uCave.z,uCave.y,smoothstep(-1.,1.,q.z)); float h=clamp(.5+.5*(b-a)/.7,0.,1.), c=mix(b,a,h)-.7*h*(1.-h), o=r-uForm.y, k=clamp(.5-.5*(o+c)/.4,0.,1.); return mix(mix(o,-c,k)+.4*k*(1.-k),ring,uCave.w); }`;

/**
 * Which part of the story a program can draw: only the ball at rest, for the ocean before; ball and ring; heart and
 * veins; the open heart until it is a ring; or any of them. Several small programs are made side by side in a fraction
 * of the time that a great one needs. Where one takes over from another both draw the same.
 */
export type Kind = "rest" | "ball" | "veins" | "hollow" | "any";
/** Its bare shape, needs nothing else. uN is always four: a loop whose end the compiler does not know stays a loop, and is not written out. */
const BODY = (kind: Kind) => /* glsl */ `uniform int uN;
uniform vec3 uC,uM,uMx,uMy,uMz,uWx,uWy,uWz,uTo,uTx,uTy,uTz,uText; uniform vec4 uForm,uMag,uAll; uniform float uGait,uShK; uniform mat3 uTurn; uniform vec3 uPulse; uniform sampler2D tText; uniform mat3 uBx,uBy,uBz; /* Lists, not matrices: a graphics card reads those ten times faster by a running number. */ uniform vec3 uFx[3],uFy[3],uFz[3],uAx[3],uAy[3],uAz[3],uFl[3],uFg[3]; uniform vec4 uArm,uCave,uLump; uniform vec2 uLife; uniform float uMany,uBound,uDip,uPer,uCaveR; uniform vec4 uRun,uThump; float hitT=1e6, dropT=0.;
/* Four corners, for the slope of a surface. */ vec3 corner(int i){ return i==0?vec3(1.,-1.,-1.):i==1?vec3(-1.,-1.,1.):i==2?vec3(-1.,1.,-1.):vec3(1.); }
vec3 local(vec3 p){ vec3 q=p-uC; q.y*=1.-uForm.w; q.xz*=1.+.5*uForm.w; return uTurn*q; }
${kind === "veins" || kind === "any" ? VEINS : ""}${kind === "hollow" || kind === "any" ? HOLLOW : ""}
/* The bare body: a ring of radius uForm.x, thickness uForm.y; radius 0 is the ball. Or nine balls. */
float body(vec3 p){ vec3 q=local(p); ${kind === "veins" ? "return many(q);" : `${kind === "any" ? "if(uMany>.5) return many(q); " : ""}float a=sqrt(dot(q.xy,q.xy)+uForm.z*uForm.z); ${kind === "hollow" ? "return hollow(q,length(vec2(a-uForm.x,q.z))-uCaveR);" : `${kind === "any" ? "if(uCave.x>0.) return hollow(q,length(vec2(a-uForm.x,q.z))-uCaveR); " : ""}return length(vec2(a-uForm.x,q.z))-uForm.y;`}`} }
`;
/** Needs NOISE, SEA and SKY before it, and `air` after it. */
/** `rest`: only the ball at rest, for the ocean before: a fraction of the work for the graphics card's compiler. */
export const LIQUID = (low: boolean, kind: Kind) => {
  const rest = kind === "rest";
  /** Without needles: there the fire gathers under the hand instead. */
  const plain = rest || kind === "veins" || kind === "hollow";
  return /* glsl */ `
${BODY(kind)}${kind === "veins" ? `/* The ball next to this point: its number, and the way from its middle. */
vec4 bit(vec3 p){ vec3 q=local(p); mat3 d=gaps2(q); vec3 l=min(d[0],min(d[1],d[2])); vec3 m=vec3(min(l.x,min(l.y,l.z))+1e-5); mat3 w=mat3(step(d[0],m),step(d[1],m),step(d[2],m));
  mat3 X=matrixCompMult(w,uBx), Y=matrixCompMult(w,uBy), Z=matrixCompMult(w,uBz); vec3 e=vec3(1.); return vec4(q-vec3(dot(X[0]+X[1]+X[2],e),dot(Y[0]+Y[1]+Y[2],e),dot(Z[0]+Z[1]+Z[2],e)),dot(w[0],vec3(0.,1.,2.))+dot(w[1],vec3(3.,4.,5.))+dot(w[2],vec3(6.,7.,8.))); }
/* Place in the print. With uPer every ball carries its own name: the print is then three by three. */
/* Each name faces the visitor who stands 1/uPer metres before the cloud. */
vec2 named(vec3 p){ vec4 b=bit(p); vec3 q=local(p)-b.xyz, z=normalize(vec3((uEye.xy-uC.xy-q.xy)*uPer,1.)), x=normalize(vec3(z.z,0.,-z.x)); b.xy=vec2(dot(b.xyz,x),dot(b.xyz,cross(z,x))); return (vec2(mod(b.w,3.),2.-floor(b.w/3.+.01))+.5+clamp(b.xy*3./uText.x,-.495,.495))/3.; }
` : ""}vec2 page(vec3 p){ vec3 o=p-uTo; return vec2(dot(o,uTx),dot(o,uTy))/uText.x+.5; }
/* Asked at the root of a spike, so that a tip never stands without its foot. */
float calm(vec3 p){ if(dot(p-uTo,uTz)<-2.6) return 1.; vec2 u=abs(page(p)-.5); return mix(1.,smoothstep(.40,.56,max(u.x,u.y)),smoothstep(0.,.55,uText.y)); }
/* Spikes stand on a hexagonal lattice and point along the field, at the magnet M. m: height, width of the field, distance, pitch. */
float beyond=0.; // metres to where the first of them could stand
vec2 tall=vec2(0.), close=vec2(0.); // height of the spikes and of the needles here, and how near their axis is: 0 between them, 1 on it
float spikes(vec3 p,float b0,vec3 M,vec3 X,vec3 Y,vec3 Z,vec4 m,float reach){
  tall.x=close.x=0.; beyond=m.x<.004?9.:0.; if(m.x<.004) return 0.; vec3 v=p-M; float k=-dot(v,Z); if(k<.1) return 0.; vec2 u=vec2(dot(v,X),dot(v,Y))*m.z/k/m.w; beyond=(length(u)*m.w-2.3*m.y)*k/m.z*.6; if(beyond>0.) return 0.;
  vec2 A=mod(u,vec2(1.,1.732))-vec2(.5,.866), B=mod(u-vec2(.5,.866),vec2(1.,1.732))-vec2(.5,.866); vec2 g=dot(A,A)<dot(B,B)?A:B; vec2 c=(u-g)*m.w;
  /* Only where the field leaves the skin: along it nothing rises. */
  vec3 o=normalize(M-p); float up=(body(p+o*.25)-b0)*4.;
  float s=smoothstep(.42,.86,up)*exp(-dot(c,c)/(m.y*m.y))*(1.-smoothstep(m.z+reach*.35,m.z+reach,k)); float t=max(1.-sqrt(dot(g,g)+.0008)/.56,0.); s*=m.x*calm(p-o*b0/max(up,.4)); tall.x=s; close.x=t; return s*t*t*(.45+.55*t);
}
/* The magnet inside the ball: needles stand straight out all round, the lattice wrapped over it from the pole uWz. */
float needles(vec3 p){
  tall.y=close.y=0.; if(uAll.x<.004) return 0.; vec3 v=normalize(p-uC); float c0=dot(v,uWz), a=acos(clamp(c0,-1.,1.)); vec2 h=vec2(dot(v,uWx),dot(v,uWy)); vec2 u=h/max(length(h),1e-4)*a*${f(BALL)}/uAll.w;
  vec2 A=mod(u,vec2(1.,1.732))-vec2(.5,.866), B=mod(u-vec2(.5,.866),vec2(1.,1.732))-vec2(.5,.866); vec2 g=dot(A,A)<dot(B,B)?A:B; vec2 c=u-g; float r=fract(sin(dot(floor(c*vec2(2.,1.1547)+.5),vec2(12.9898,78.233)))*43758.5453);
  float t=max(1.-sqrt(dot(g,g)+.0008)/.56,0.), s=uAll.x*(.78+.22*sin(uTime*1.3+r*6.28))*(1.-smoothstep(1.9,2.5,a))*calm(uC+v*${f(BALL)}); tall.y=s; close.y=t; return s*t*t*(.45+.55*t);
}
/* How far one may go from here, g over the skin, without stepping over a tip: as far as the flanks allow that can be reached
   with that step, not the steepest there is. Over smooth skin that is five times as far. */
float stride(float g){
  vec2 w=.56*vec2(uMag.w,uAll.w), most=vec2(uMag.x,uAll.x); float l=g*.9; vec2 t=min(close+l/w,1.), a=min(tall*1.05+most*min(l*.45+.005,1.),most), k=a*t*(.9+1.65*t)/w; return min(l,g*.92/(1.+max(k.x,k.y)));
}
/* First the skin goes calm, then the names come. */
float shown(){ return smoothstep(.45,1.,uText.y); }
float skin(vec3 p,float d){ ${plain ? "" : "float h=max(uMag.x,uAll.x); if(d>h+.25) return d-h; "}${plain ? "return d;" : "float s=max(spikes(p,d,uM,uMx,uMy,uMz,uMag,4.),needles(p)); return d-s;"} }
float liquid(vec3 p){ return skin(p,body(p)); }
/* Shadow that the drop throws on this point of the water: seen from the sun it is a ring, or a disc. */
float shaded(vec3 p){ vec3 o=p-uC; float b=dot(o,uS); if(b>0.) return 1.; ${rest ? "if(false)" : kind === "ball" ? "if(uForm.x>.05)" : "if(true)"}{ float m=9.,t=max(-b-uBound,0.); for(int i=0;i<uN+5;i++){ float g=body(p+uS*t); m=min(m,g); t+=max(g,.25); if(m<0.||t>-b+uBound) break; } return mix(1.,smoothstep(-.1,.5,m),uShK); } o-=uS*b; float l=abs(length(o)-uForm.x)-uForm.y; return mix(1.,smoothstep(-.35,.45,l),uShK); }
/* Under the drop its field lies on the water: it smooths the small waves, and every change of its strength runs outwards as a ring. */
float smoothed(vec2 p){ float r=length(p-uC.xz); return uPulse.z*(1.-smoothstep(26.,75.,r)); }
void still(vec2 p,inout vec2 s){ vec2 o=p-uC.xz; float r=length(o); s*=mix(1.,.085,smoothed(p)); if(uPulse.y>.002) s+=o/max(r,.4)*uPulse.y*sin(r*2.2-uPulse.x)*exp(-r*.13)*smoothstep(.3,2.5,r)*.10;
${rest ? "" : `if(uThump.y+uThump.w>.001){ /* Every beat runs out over the water as a ring. */ vec2 x=vec2(r)-uThump.xz, a=uThump.yw*exp(-x*x*.55)*sin(x*2.1)*exp(-r*.020); s+=o/max(r,.4)*(a.x+a.y); }`}
  if(uRun.w>.001){ o=p-uRun.xy; r=length(o); float x=r-uRun.z; s+=o/max(r,.4)*uRun.w*exp(-x*x/60.)*sqrt(6./max(r,6.))*(-.55*sin(.55*x)-x/30.*cos(.55*x)); } }
/* The one great wave that runs out when the drop goes under: uRun is its middle, how far it has come, and its height. */
float running(vec2 p){ if(uRun.w<.001) return 0.; float r=length(p-uRun.xy), x=r-uRun.z; return uRun.w*exp(-x*x/60.)*sqrt(6./max(r,6.))*cos(.55*x); }
/* What the liquid mirrors: sky, sun, and the sea under it. */
/* Behind the visitor the evening sky glows too, softer: without it the near side would mirror nothing. */
vec3 heaven(vec3 r){ float k=smoothstep(-.15,.45,r.z); vec3 b=normalize(vec3(r.x*.8+.25,r.y*.9,-abs(r.z)-.05)); return vec3(.040,.0105,.0024)*exp(-abs(r.y-.08)*5.)+mix(sky(r),sky(b)*1.15+vec3(.075,.020,.0045)*exp(-abs(r.y-.10)*7.),k); }
/* cone: how fast the reflections in neighbouring pixels spread. */
vec3 around(vec3 p,vec3 r,float cone){
  if(r.y>0.) return heaven(r)+min(disc(r),vec3(7.))/(1.+cone*30.); float t=max(p.y,.1)/max(-r.y,.004); vec2 q=p.xz+r.xz*min(t,400.); float l=clamp(log2(t*(.05+cone*23.*(1.+t/max(p.y,.5)))+1.),0.,8.); float wide=1./(1.+cone*40.); vec2 s=textureLod(tW,q/${f(TILE)},l).rg*.8+textureLod(tW,(q.yx*vec2(1.,-1.)+uTime*.2)/${f(TILE * 0.31)},l+1.).rg*.55;
  vec3 n=normalize(vec3(-s.x,1.,-s.y)), v=reflect(r,n); v.y=abs(v.y)+.03; v=normalize(v); float F=.02+.98*pow(1.-max(dot(-r,n),0.),5.); vec3 c=heaven(v)*F*1.6+vec3(.0085,.0070,.0060)+min(uSunC*pow(max(dot(v,uS),0.),420.*wide+20.)*3.*wide,vec3(4.))*F; return mix(c,heaven(normalize(vec3(r.x,.004,r.z))),1.-exp(-t*.013));
}
/* The fire inside: branching veins under the skin (tVein: thick ones, their glow, fine ones), and the light that runs with every beat. */
uniform sampler2D tVein;
vec3 veins(vec3 q,float l){ vec3 w=q*q; w*=w; w/=w.x+w.y+w.z+1e-5; return textureLod(tVein,q.zy*.118+.31,l).rgb*w.x+textureLod(tVein,q.xz*.118+.67,l).rgb*w.y+textureLod(tVein,q.xy*.118+.05,l).rgb*w.z; }
/* v: the way of the ray through the glass; the fine ones lie deeper than the thick ones. */
vec3 fire(vec3 q,vec3 v,float l,float k){ vec3 a=veins(q+v*.30,l), b=veins(q*1.7+v*1.3+2.,l+1.), g=veins(q*.6+v*1.6,l+3.5); return vec3(1.,.165,.014)*k*(a.g*.30+a.r*.75+b.b*.16+g.g*.22)+vec3(1.,.36,.085)*k*a.r*a.r*.62; }
vec3 inner(vec3 p,vec3 n,vec3 V,float nv){
  if(uLife.x<.002) return vec3(0.); vec3 q=local(p), v=uTurn*V; float deep=uCave.x>0.?step(length(q),uForm.y*.93)*(1.-uCave.w):0.;
  float beat=uLife.y, l=clamp(log2(uPx*length(p-uEye)*.118*512./max(nv,.15)),0.,6.); vec3 c=fire(q*mix(1.,1.25,deep),v*mix(1.,.25,deep),l,(mix(.20,.62,deep)+mix(1.15,.62,deep)*beat)*uLife.x)*mix(pow(nv,1.5),.35+.65*nv,deep);
  c+=vec3(1.,.13,.010)*(.016+.060*beat)*uLife.x*mix(nv*nv,.9,deep);
  ${kind === "veins" ? `{ float w=smoothstep(.05,1.1,length(q)-uArm.w); if(w>0.){ vec3 t,e,W=vec3(1e-5),R=vec3(0.); for(int i=0;i<uN-1;i++){ three(q,uFx[i],uFy[i],uFz[i],uAx[i],uAy[i],uAz[i],uFl[i],uFg[i],t,e); e=exp(-max(e-girth(t,uFg[i]),-.5)*7.); vec3 x=(t-uLump.x)*8., y=(t-uLump.y)*8.; W+=e; R+=e*(exp(-x*x)+exp(-y*y)*.55); }
    float run=dot(R,vec3(1.))/dot(W,vec3(1.)); /* A drop only smoulders in its middle: its name is read. */ float core=uArm.z>.01?smoothstep(uArm.z*1.35,uArm.z*.9,length(bit(p).xyz))*uLump.w:0.; run*=1.-.86*core; c+=(vec3(1.,.165,.014)*(.22+pow(nv,1.3))*1.35+vec3(1.,.36,.085)*pow(nv,5.)*.7*(1.-core))*run*w*uLife.x; } }` : ""}${kind === "veins" || kind === "hollow" ? " vec3 m=p-uM+uMz*uMag.z; c+=vec3(1.,.165,.014)*exp(-dot(m,m)*1.1)*(.25+.55*nv)*uMag.x*(.8+uLife.y);" : ""}
  return c; }
float heading(vec2 u){ if(uPer>0.) return step(u.x,.3333)*step(.6667,u.y); return smoothstep(.770,.776,u.y); }
vec3 letters(vec2 u,float l){ float s=textureLod(tText,u,l).g, g=textureLod(tText,u,l+4.).g*.6+textureLod(tText,u,l+5.5).g*.4; vec3 hot=mix(vec3(1.,.60,.34)*(.95+.55*uText.z),vec3(1.,.26,.035)*(1.05+.5*uText.z),heading(u)); return (hot*s+vec3(1.,.20,.020)*g*(.16+.40*uText.z))*shown(); }
vec3 lit(vec3 p,vec3 n,vec3 V,float t){
  float px=uPx*t; vec2 u=page(p); bool ahead=dot(p-uTo,uTz)>-2.6; ${kind === "veins" ? "if(uPer>0.&&uText.y>.01) u=named(p);" : ""} float on=shown()*(ahead?1.:0.)*smoothstep(.12,.3,dot(n,uTz))*smoothstep(.04,.28,-dot(n,V))*step(max(abs(u.x-.5),abs(u.y-.5)),.5); float l=max(log2(px/uText.x*1024.),0.); vec3 e=vec3(0.); float press=0.;
  ${rest ? "if(false)" : "if(on>.001)"}{ float h=max(px/uText.x,.0022); vec2 g=vec2(textureLod(tText,u+vec2(h,0.),l+1.).g-textureLod(tText,u-vec2(h,0.),l+1.).g,textureLod(tText,u+vec2(0.,h),l+1.).g-textureLod(tText,u-vec2(0.,h),l+1.).g); n=normalize(n+(uTx*g.x+uTy*g.y)*.8*on); e=letters(u,l)*on; press=textureLod(tText,u,l).g*on; }
  float nv=max(-dot(n,V),0.); vec3 r=reflect(V,n); float F=.44+.56*pow(1.-nv,5.);
  /* It mirrors itself too: whatever the ray meets close by is black liquid. */
  vec3 glow=${rest ? "vec3(0.)" : "inner(p,n,V,nv)"}; float o=1., s=.12; for(int i=0;i<uN${low ? "" : "+2"};i++){ o=min(o,.5+.5*liquid(p+r*s)/(s*.22)); s*=1.9; } o=clamp(o,0.,1.); o=o*o*(3.-2.*o);
  vec3 c=around(p,r,px*1.2/max(nv,.10))*F*mix(.12,1.,o)*vec3(1.,.93,.88);
  /* The warm light in the visitor's hand, a wide soft one. */
  vec3 L=uM-uMz*(uMag.z-3.8)+vec3(0.,1.8,0.)-p; float D=dot(L,L); L/=sqrt(D); vec3 H=normalize(L-V); float nh=max(dot(n,H),0.); c+=vec3(1.,.40,.13)*(pow(nh,260.)*2.6+pow(nh,34.)*.16)*o*smoothstep(-.1,.2,dot(n,L))*9./(D+5.)*smoothstep(0.,.3,uMag.x)*(1.-.85*smoothstep(0.,.55,uText.y)*(ahead?1.:0.)*smoothstep(.60,.42,max(abs(u.x-.5),abs(u.y-.5))));
  c+=vec3(.0065,.0045,.0038)*(.5+.5*n.y); ${plain ? "" : "/* The far edge of a needle looks at the next needle, not at the sun. */ float b0=body(p); c*=mix(1.,smoothstep(.01,.20,-dot(n,V)),smoothstep(.02,.15,b0)); if(uAll.x>.004) c=mix(c,min(c,vec3(.50,.17,.055)),smoothstep(.02,.10,b0));"} ${kind !== "hollow" ? "" : "if(uCave.x>0.){ /* In there the walls see one another, hardly the sky. */ vec3 q=local(p); float deep=step(length(q),uForm.y*.93)*(1.-uCave.w); if(deep>0.){ vec3 x=uTurn*r; float gate=smoothstep(.80,.97,abs(x.z)); c*=mix(.16,1.,gate); vec3 w=normalize(q+x*(uCave.x*1.35))*uCave.x; c+=(fire(w*1.25,vec3(0.),2.5,(.5+.62*uLife.y)*uLife.x)*.6+vec3(1.,.13,.010)*.02*uLife.x*(.4+uLife.y))*F*deep*(1.-gate); } } "}glow*=1.-.80*shown()*${kind === "veins" ? "mix((ahead?1.:0.)*smoothstep(.62,.30,max(abs(u.x-.5),abs(u.y-.5)*.92)),smoothstep(uArm.z*1.5,uArm.z*.85,length(bit(p).xyz)),step(1e-6,uPer))" : "(ahead?1.:0.)*smoothstep(.62,.30,max(abs(u.x-.5),abs(u.y-.5)*.92))"}*step(0.,dot(n,uTz)); return mix(c,c*.25,press)+e+glow;
}
/* The drop along a ray, with how much of the pixel it covers. */
${kind === "veins" ? "uniform sampler2D tLead; varying vec2 vLead;\n" : ""}vec4 drop(vec3 d){
  dropT=1e5; vec3 o=uEye-uC; float B=uBound+${f(TALLEST)}, b=dot(o,d), h=b*b-dot(o,o)+B*B; if(h<0.) return vec4(0.); h=sqrt(h); float t=max(-b-h,.02), T=-b+h;${kind === "veins" ? " /* The scout has been here: so far there is nothing. */ if(d.y<0.&&uDip<.5) T=min(T,(uEye.y+.5)/-d.y); t=max(t,textureLod(tLead,vLead,0.).r);" : ""} if(T<t) return vec4(0.);
  float m=1e3, tm=t; bool hit=false; for(int i=0;i<${low ? 170 : 300};i++){ float far=body(uEye+d*t), top=max(uMag.x,uAll.x); if(far>top+.25){ t+=(far-top)*.95; if(t>T) break; continue; } beyond=9.; float g=skin(uEye+d*t,far), w=g/(uPx*t); if(w<m){ m=w; tm=t; } if(w<.35){ hit=true; break; } t+=max(max(${plain ? "g*uGait" : "max(max(g*uGait,stride(g)),(far-top)*.95)"},${plain ? "0." : "uAll.x<.004?min(g*.95,beyond):0."}),uPx*t*.3); if(t>T) break; }
  float a=hit?1.:clamp(1.2-m,0.,1.)*step(m,1.2); if(a<=0.) return vec4(0.); dropT=tm; vec3 p=uEye+d*tm; float e=max(.0035,uPx*tm*.75); vec3 n=vec3(0.); for(int i=0;i<uN;i++){ vec3 k=corner(i); n+=k*liquid(p+k*e); } n=normalize(n+1e-9); n=normalize(n-d*max(dot(n,d)+.01,0.)); return vec4(lit(p,n,d,tm),a);
}
/* The same, seen in the water: the true image of the drop, softened by whatever small waves are left there. */
vec3 mirrored(vec3 o,vec3 r,float sg){
  vec3 up=sky(r); vec3 q=o-uC; float B=uBound+1.5, b=dot(q,r), h=b*b-dot(q,q)+B*B; if(h<0.) return up; h=sqrt(h); float t=max(-b-h,.05), T=-b+h, m=9., tm=t; if(T<t) return up;
  for(int i=0;i<${low ? 16 : 26};i++){ float g=body(o+r*t)-uAll.x*.38, w=g/(t*(.004+sg*.8)); if(w<m){ m=w; tm=t; } if(g<.02||t>T) break; t+=max(g*.95,.05); } float a=1.-smoothstep(-.2,1.,m); if(a<=0.) return up;
  vec3 p=o+r*tm; vec3 n=vec3(0.); for(int i=0;i<uN;i++){ vec3 k=corner(i); n+=k*body(p+k*.02); } n=normalize(n+1e-7); float nv=max(-dot(n,r),0.); vec3 v=reflect(r,n); v.y=abs(v.y);
  vec3 c=vec3(.004,.003,.0026)+heaven(normalize(v))*(.40+.6*pow(1.-nv,5.))*.9${rest ? "" : "+inner(p,n,r,nv)*.8"}; vec2 u=page(p); bool ahead=dot(p-uTo,uTz)>-2.6; ${kind === "veins" ? "if(uPer>0.&&uText.y>.01) u=named(p);" : ""} if(${rest ? "false" : "ahead"}&&max(abs(u.x-.5),abs(u.y-.5))<.5) c+=letters(u,1.+sg*24.)*smoothstep(.1,.35,dot(n,uTz))*1.5; return mix(up,c,a);
}
#define MORE_S(p,t,s) still(p,s);
#define CALM(p) mix(1.,.012,smoothed(p))
#define MIRROR(r,p,s,sg,t) mirrored(vec3(p.x,0.,p.y),r,sg)
#define SHADE(p) shaded(vec3(p.x,0.,p.y))
#define PEAK uRun.w
#define MORE_H(p,t) running(p)
#define HIT(t) hitT=t;
${rest ? "" : `/* What has gone under still shines through the water: how near the bent ray comes to it, and how much water lies between. */
uniform vec4 uSunk; vec3 below(vec2 p,vec3 d,vec3 n){ vec2 o=p-uSunk.xz; float x=length(p-uRun.xy)-uRun.z; o.y*=o.y>0.?.24:.7; float r2=dot(o,o), k=1.+uSunk.y*uSunk.y*.05, up=clamp(.30+dot(n,normalize(vec3(-d.x,0.,-d.z)))*3.,0.,1.5); return (vec3(1.,.15,.012)*exp(-r2/(120.*k))*.30+vec3(1.,.24,.04)*exp(-r2/(16.*k))*.8+vec3(1.,.17,.016)*exp(-x*x/26.)*.42)*up*uSunk.w; }
#define FOAM(c,p,t,s) if(uSunk.w>.001) c+=below(p,d,n);
`}`;
};
/**
 * The names once more, over the finished picture, with every pixel of the screen: a sheet that lies on the skin where the
 * name is, so that phones may draw the heavy scene coarser and the letters stay sharp. aCell: ball of the cloud.
 */
export const NAMES = {
  vertex: /* glsl */ `${BODY("any")}
uniform vec3 uEye; attribute float aCell; varying vec2 vU; varying float vOn;
vec3 out_(vec3 q){ q=q*uTurn; q.y/=1.-uForm.w; q.xz/=1.+.5*uForm.w; return q+uC; }
void main(){
  vec2 g=position.xy; vec3 p; float h=1.6; vOn=smoothstep(.45,1.,uText.y); gl_Position=vec4(2.,2.,2.,1.);
  if(uPer>0.){
    int i=int(aCell+.5), k=i/3, r=i-k*3; vec3 c=vec3(uBx[k][r],uBy[k][r],uBz[k][r]), z=normalize(vec3((uEye.xy-uC.xy-c.xy)*uPer,1.)), x=normalize(vec3(z.z,0.,-z.x)), y=cross(z,x); vec2 b=g*uText.x/3.; h=2.6;
    for(int j=0;j<12;j++) h-=body(out_(c+x*b.x+y*b.y+z*h))*.95;
    p=out_(c+x*b.x+y*b.y+z*h); vU=(vec2(float(r),2.-float(k))+.5+g)/3.;
  } else { if(aCell>.5) return; vec2 b=g*uText.x; for(int j=0;j<18;j++){ p=uTo+uTx*b.x+uTy*b.y+uTz*h; h-=body(p)*.95; } if(h<-2.6||body(p)>.05) vOn=0.; vU=g+.5; }
  vec3 n=vec3(0.); for(int j=0;j<uN;j++){ vec3 k=corner(j); n+=k*body(p+k*.02); } n=normalize(n+1e-7); vec3 d=p-uEye; float T=length(d), t=0.; d/=T;
  vOn*=smoothstep(.12,.3,dot(n,uTz))*smoothstep(.04,.28,-dot(n,d));
  // Behind another ball, or behind the drop itself: not to be seen.
  for(int j=0;j<24;j++){ float e=body(uEye+d*t); if(t>T-.35) break; if(e<.03){ vOn=0.; break; } t+=max(e,.05); }
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`,
  fragment: /* glsl */ `uniform sampler2D tText; uniform vec3 uText; uniform float uPer; uniform vec2 uView; varying vec2 vU; varying float vOn; ${TONE}
void main(){
  if(vOn<=.002) discard; float r=texture2D(tText,vU).r, a=clamp(r/max(fwidth(r),1e-6)+.5,0.,1.)*vOn; if(a<=.002) discard;
  float h=uPer>0.?step(vU.x,.3333)*step(.6667,vU.y):smoothstep(.770,.776,vU.y); vec3 c=mix(vec3(1.,.60,.34)*(.95+.55*uText.z),vec3(1.,.26,.035)*(1.05+.5*uText.z),h);
  gl_FragColor=vec4(shown(c*1.75,gl_FragCoord.xy/uView)*a,a);
}`,
};

/** Lines of the scout's picture. */
export const LEAD = 90;
/** The scout: a tiny picture that says for every small field of the great one how far one may go before anything can be there. */
export const SCOUT = `varying vec3 vd; uniform vec3 uEye; uniform float uLeadK; ${BODY("veins")}
void main(){ vec3 d=normalize(vd), o=uEye-uC; float b=dot(o,d), h=b*b-dot(o,o)+uBound*uBound; if(h<0.){ gl_FragColor=vec4(1e4); return; } h=sqrt(h); float t=max(-b-h,.02), T=-b+h; for(int i=0;i<110;i++){ float g=body(uEye+d*t)*.92-t*uLeadK; if(g<.004) break; t+=g; if(t>T){ t=1e4; break; } } gl_FragColor=vec4(t*.997-.03); }`;

/** After `air`: everything over the water. */
export const VIEW = "vec3 view(vec3 d){ vec4 c=drop(d); if(uDip<.5&&c.a>.995) return c.rgb; vec3 w=air(d); return dropT>hitT?w:mix(w,c.rgb,c.a); }";

/** Under water: how much sun the drop leaves over this point of the surface. */
export const SHADOW = "uniform vec3 uC; uniform vec4 uForm; uniform float uShK; float under(vec3 p){ vec3 o=p-uC; float b=dot(o,uS); if(b>0.) return 1.; o-=uS*b; return mix(1.,smoothstep(-.8,.9,length(o)-uForm.y),uShK*.75); }";

/** Tips of the veins from the middle of the heart, and the bow of each: first they stream past the visitor on all sides, then each hangs with its drop in two rows (on tall screens in two columns). */
type Vein = { to: number[]; bow: number[] };
const SIDE = [[3, 2, 1, 0, 4, 5, 6, 7, 8], [4, 2, 0, 1, 3, 5, 7, 8, 6]];
const STREAM: Vein[][] = [0, 1].map((tall) =>
  Array.from({ length: MANY }, (_, i) => {
    const a = ((SIDE[tall].indexOf(i) + 0.5) / MANY) * 2 * Math.PI + 0.35 * Math.sin(i * 2.6);
    /* Around the visitor, each on the side where its drop will hang. */ const [w, h] = tall ? [4.4, 7.0] : [9.6, 6.2];
    const [x, y] = [Math.cos(a), Math.sin(a)];
    // They wind a little round the way of the lens.
    const [p, q] = [0.34 * Math.sin(i * 1.9), 0.9 + 0.25 * Math.sin(i * 3.7)];
    return { to: [w * x * q, Math.max(-4.4, h * y * q), 21 + 6 * Math.sin(i * 5.1)], bow: [w * ((tall ? 0.6 : 0.34) * x - p * y), Math.max(-1.2, h * ((tall ? 0.42 : 0.34) * y + p * x)), tall ? -4.4 : -3.2] };
  }),
);
const HANG: Vein[][] = [
  [[-6.7, 2.3, 1.2], [-2.5, 4.0, 0.6], [2.5, 3.2, 1.8], [6.4, 2.7, 0.4], [-8.1, -1.5, 1.6], [-4.6, -3.1, 2.2], [-0.4, -3.8, 1.6], [3.8, -2.6, 2.4], [7.9, -1.4, 0.8]],
  [[-0.5, 7.4, 1.2], [-2.3, 4.5, 0.8], [2.0, 5.0, 1.4], [-2.2, 1.0, 2.2], [2.35, 1.8, 1.6], [-2.35, -2.4, 1.8], [2.1, -1.6, 2.4], [-1.7, -5.8, 1.0], [2.3, -5.0, 1.6]],
].map((row) =>
  row.map(([x, y, z], i) => {
    // Each bends its own way, as vessels do; nothing is the mirror of anything.
    const r = Math.hypot(x, y);
    const a = [0.9, -0.55, 0.8, 1.0, -1.15, 0.7, -0.75, 0.95, -1.05][i] * Math.min(1, r / 6);
    return { to: [x, y, z], bow: [(-y / r) * a, (x / r) * a, [1.2, 0.3, 0.9, -0.6, 0.4, 1.0, 0.2, 0.7, 1.1][i]] };
  }),
);

/**
 * What one step of the drop needs. ring: its radius; heart: radius of the body; lift: metres higher than at rest; x, z: metres away from its place; kick: a push on its shape;
 * free: it may touch the sea; quiet: the rings on the water die away; grow: how far the veins are out; hang: 0 they stream past the visitor, 1 they hang with their drops;
 * drops: size of those; cave: chamber, mouth in front, mouth behind, ring; life: how much of its fire is seen; quick: how fast it beats.
 */
export const PULSE = 0.74;
export type Pose = { ring?: number; heart?: number; lift?: number; x?: number; z?: number; kick?: number; stir?: number; calm?: number; free?: number; quiet?: number; grow?: number; hang?: number; drops?: number; cave?: readonly number[]; life?: number; quick?: number };

/** Vessels, for a picture that repeats: cells whose borders bend, and of the borders only some, each with its own strength; so they branch and end. Red: thick, green: their glow, blue: fine ones. */
function vessels(N = 512) {
  const data = new Uint8Array(N * N * 4);
  const rnd = (x: number, y: number) => {
    const a = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return a - Math.floor(a);
  };
  const w = 2 * Math.PI;
  /** n by n cells. Writes to two channels: the vessel itself, and what glows round it. */
  const layer = (n: number, seed: number, none: number, wide: number, halo: number, a: number, b: number) => {
    const X = Float32Array.from({ length: n * n }, (_, i) => 0.08 + 0.84 * rnd(i, seed));
    const Y = Float32Array.from({ length: n * n }, (_, i) => 0.08 + 0.84 * rnd(i, seed + 1));
    const S = Float32Array.from({ length: n ** 4 }, (_, i) => {
      const [p, q] = [Math.floor(i / (n * n)), i % (n * n)];
      const k = rnd(Math.min(p, q), Math.max(p, q) + seed + 2);
      return k < none ? 0 : 0.35 + 0.65 * k;
    });
    const [nx, ny, nc] = [new Float32Array(9), new Float32Array(9), new Int32Array(9)];
    for (let y = 0, o = 0; y < N; y++)
      for (let x = 0; x < N; x++, o += 4) {
        const [u, v] = [x / N, y / N];
        const px = (u + 0.020 * Math.sin(w * (3 * v + u)) + 0.011 * Math.sin(w * (7 * v - 2 * u) + 1)) * n;
        const py = (v + 0.020 * Math.sin(w * (3 * u - v) + 2) + 0.011 * Math.sin(w * (6 * u + 3 * v))) * n;
        const [i, j] = [Math.floor(px), Math.floor(py)];
        let [near, best] = [9, 0];
        for (let k = 0; k < 9; k++) {
          const [cx, cy] = [i + (k % 3) - 1, j + Math.floor(k / 3) - 1];
          const c = ((cy + n) % n) * n + ((cx + n) % n);
          nc[k] = c;
          nx[k] = cx + X[c] - px;
          ny[k] = cy + Y[c] - py;
          const d = nx[k] ** 2 + ny[k] ** 2;
          if (d < near) [near, best] = [d, k];
        }
        // Every border of this cell counts, not only the nearest: so nothing jumps.
        let [line, glow] = [0, 0];
        for (let k = 0; k < 9; k++) {
          const e = S[nc[best] * n * n + nc[k]];
          if (k === best || !e) continue;
          const d = (nx[k] ** 2 + ny[k] ** 2 - near) / (2 * Math.hypot(nx[k] - nx[best], ny[k] - ny[best]));
          line = Math.max(line, e * Math.exp(-((d / (wide * (0.4 + 0.6 * e * e))) ** 2)));
          glow = Math.max(glow, e * Math.exp(-d / halo));
        }
        data[o + a] = 255 * line;
        if (b !== a) data[o + b] = 255 * glow;
      }
  };
  layer(4, 3, 0.22, 0.062, 0.13, 0, 1);
  layer(11, 17, 0.38, 0.075, 0.13, 2, 2);
  const t = new DataTexture(data, N, N);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

const triple = () => ({ value: [new Vector3(), new Vector3(), new Vector3()] });
const v3 = () => ({ value: new Vector3() });

export class Liquid {
  readonly home = new Vector3();
  readonly s = {
    uC: v3(), uM: v3(), uMx: v3(), uMy: v3(), uMz: v3(), uWx: v3(), uWy: v3(), uWz: v3(), uTo: v3(), uTx: v3(), uTy: v3(), uTz: v3(),
    uText: { value: new Vector3(4.4, 0, 0) }, uForm: { value: new Vector4(0, BALL, 0, 0) }, uMag: { value: new Vector4(0, 1, 2.2, 0.46) }, uAll: { value: new Vector4(0, 0, 0, 0.60) },
    uN: { value: 4 }, tLead: { value: null as Texture | null }, uLeadK: { value: 0 }, uGait: { value: 0.9 }, uTurn: { value: new Matrix3() }, uPulse: { value: new Vector3() }, uBx: { value: new Matrix3() }, uBy: { value: new Matrix3() }, uBz: { value: new Matrix3() }, uFx: triple(), uFy: triple(), uFz: triple(), uAx: triple(), uAy: triple(), uAz: triple(), uFl: triple(), uFg: triple(),
    /** Root, vein, drop, heart; and the two lumps on their way, how high, and whether a drop hangs there. */
    uArm: { value: new Vector4(1.1, 0.34, 0, BALL) }, uLump: { value: new Vector4(-1, -1, 0, 0) }, uCave: { value: new Vector4() }, uCaveR: { value: BALL }, uLife: { value: new Vector2() }, tVein: { value: vessels() }, uThump: { value: new Vector4() }, uSunk: { value: new Vector4(0, -9, 0, 0) },
    uMany: { value: 0 }, uBound: { value: BALL + 0.5 }, uDip: { value: 0 }, uPer: { value: 0 }, uRun: { value: new Vector4() }, uShK: { value: 1 }, tText: { value: new Texture() as Texture },
  };
  /** Flattening of the drop, a damped oscillation, and its slow breathing up and down. */
  readonly wob = { a: 0, v: 0 };
  /** How the body is turned, and back. */
  readonly turn = new Quaternion();
  private back = new Quaternion();
  /** Beats so far; the last whole number of them; time since the last two; strength of what one feels now. */
  beats = 0;
  private since = [9, 9];
  thump = 0;
  private stir = 0;
  /** Of each vein: its way, its bow, one over the square of its length, how far it has grown. */
  private veins = Array.from({ length: MANY }, () => new Float32Array(8));
  /** Where the drops are, and metres by which each is drawn out of its place by the hand. */
  readonly bits = Array.from({ length: MANY }, () => new Vector3());
  readonly drawn = Array.from({ length: MANY }, () => new Vector3());
  private m4 = new Matrix4();
  private w = new Vector3();
  private y = new Vector3();
  private x = new Vector3();
  private n = new Vector3();

  constructor(private ocean: Ocean) {
    this.frame(new Vector3(0, 0, 1), this.s.uMx.value, this.s.uMy.value, this.s.uMz.value);
    this.frame(new Vector3(0, 0, 1), this.s.uWx.value, this.s.uWy.value, this.s.uWz.value);
    this.frame(new Vector3(0, 0, 1), this.s.uTx.value, this.s.uTy.value, this.s.uTz.value);
  }

  /** Upright axes that look along n. */
  frame(n: Vector3, X: Vector3, Y: Vector3, Z: Vector3) {
    Z.copy(n).normalize();
    X.set(0, 1, 0).cross(Z).normalize();
    Y.crossVectors(Z, X);
  }

  /** Height of the great wave at a place, as in the shader. */
  running(x: number, z: number) {
    const { x: cx, y: cz, z: front, w } = this.s.uRun.value;
    if (w < 0.001) return 0;
    const r = Math.hypot(x - cx, z - cz);
    const d = r - front;
    return w * Math.exp((-d * d) / 60) * Math.sqrt(6 / Math.max(r, 6)) * Math.cos(0.55 * d);
  }

  /** Its place at rest. */
  settle(portrait: number) {
    this.home.set(lerp(3.4, -0.6, portrait), 5.3, lerp(-26, -30, portrait));
  }

  step(dt: number, portrait: number, pose: Pose = {}) {
    const { ring = 0, heart = BALL, lift = 0, kick = 0, stir = 0, calm = 0, free = 0, quiet = 1, grow = 0, hang = 0, drops = 0, cave, life = 0, quick = 1 } = pose;
    const { s, wob, home } = this;
    this.settle(portrait);
    for (let left = Math.min(dt, 0.05); left > 1e-6; left -= 1 / 120) {
      const d = Math.min(left, 1 / 120);
      // Period 2.6 s, gone after three or four swings.
      wob.v += (-5.8 * wob.a - 0.75 * wob.v + kick) * d;
      wob.a = clamp(wob.a + wob.v * d, -0.16, 0.16);
    }
    const t = this.ocean.time;
    this.back.copy(this.turn).invert();
    s.uTurn.value.setFromMatrix4(this.m4.makeRotationFromQuaternion(this.back));
    // Rings on the water run out at the speed that waves of that length have.
    const P = s.uPulse.value;
    this.stir = damp(this.stir, stir, stir > this.stir ? 5 : 0.9, dt);
    P.set((t * Math.sqrt(9.81 * 2.2)) % (Math.PI * 200), this.stir * quiet, calm);
    // The heart: boom, boom, and a rest. Every beat pushes liquid into the veins and a ring out over the sea.
    const was = Math.floor(this.beats);
    this.beats += dt * PULSE * quick;
    this.since[0] += dt;
    this.since[1] += dt;
    if (Math.floor(this.beats) > was) this.since = [0, this.since[0]];
    const k = this.beats % 1;
    const hit = (at: number, w: number) => {
      const x = k - at;
      // It swells, it does not flash.
      return x < 0 ? 0 : (x / w) ** 2 * Math.exp(2 - (2 * x) / w);
    };
    this.thump = hit(0, 0.11) + 0.72 * hit(0.29, 0.12);
    s.uLife.value.set(life, this.thump);
    const [r0, r1] = this.since;
    const ringed = (x: number) => 0.34 * life * quiet * ss(0, 0.25, x) * Math.exp(-x * 0.42);
    s.uThump.value.set(2 + 6.2 * r0, ringed(r0), 2 + 6.2 * r1, ringed(r1));
    const swell = 1 + 0.035 * life * this.thump;
    // Nine veins.
    const several = grow > 0;
    const body = heart * swell;
    s.uMany.value = several ? 1 : 0;
    const hollowed = cave && cave[0] > 0;
    s.uCave.value.set(cave?.[0] ?? 0, cave?.[1] ?? -9, cave?.[2] ?? -9, cave?.[3] ?? 0);
    s.uCaveR.value = thick(ring);
    const girth = hollowed || ring < 0.01 ? body : thick(ring);
    let reach = Math.max(ring + thick(ring), body);
    let foot = body;
    if (several) {
      const tall = portrait > 0.5 ? 1 : 0;
      s.uArm.value.set(lerp(0.78, 0.62, hang), lerp(0.24, 0.11, hang), drops * swell, body);
      s.uLump.value.set(k * 1.9 - 0.12, (k - 0.29) * 1.9 - 0.12, lerp(0.20, 0.13, hang) * life, clamp(drops));
      const e = this.w;
      for (let i = 0; i < MANY; i++) {
        const [A, B] = [STREAM[tall][i], HANG[tall][i]];
        // One after the other.
        const h = ss(0.14 * Math.abs(Math.sin(i * 2.4)), 0.86 + 0.14 * Math.abs(Math.sin(i * 2.4)), hang);
        // They come one after the other, and all go home together.
        const late = 0.16 * Math.abs(Math.sin(i * 4.1)) * (1 - hang);
        const g = Math.max(0.002, ss(late, 0.84 + late, grow));
        const sway = 1 - hang;
        const F = [0, 1, 2].map((j) => lerp(A.to[j], B.to[j], h));
        F[0] += sway * 0.55 * Math.sin(t * 0.7 + i * 1.7) + this.drawn[i].x * hang;
        F[1] += sway * 0.45 * Math.cos(t * 0.6 + i * 2.3) + hang * 0.2 * Math.sin(t * 0.8 - F[0] * 0.42) + this.drawn[i].y * hang;
        F[2] += this.drawn[i].z * hang;
        const W = [0, 1, 2].map((j) => lerp(A.bow[j], B.bow[j], h));
        W[0] += sway * 0.5 * Math.sin(t * 0.9 + i);
        W[1] += sway * 0.4 * Math.sin(t * 1.1 + i * 2);
        const at = this.bits[i].set(F[0] * g + W[0] * 4 * g * (1 - g), F[1] * g + W[1] * 4 * g * (1 - g), F[2] * g + W[2] * 4 * g * (1 - g));
        const row = this.veins[i];
        row.set([F[0], F[1], F[2], W[0], W[1], W[2], 1 / (F[0] ** 2 + F[1] ** 2 + F[2] ** 2), g]);
        [s.uFx, s.uFy, s.uFz, s.uAx, s.uAy, s.uAz, s.uFl, s.uFg].forEach((m, j) => m.value[Math.floor(i / 3)].setComponent(i % 3, row[j]));
        for (const [m, v] of [[s.uBx, at.x], [s.uBy, at.y], [s.uBz, at.z]] as const) m.value.elements[i] = v;
        reach = Math.max(reach, at.length() + Math.max(drops, 0.6) + 0.6, g * Math.hypot(...F) * 0.6 + Math.hypot(...W) * 1.1);
        foot = Math.max(foot, (drops + 0.1) * ss(0.2, 0.8, hang) - e.copy(at).applyQuaternion(this.turn).y);
      }
    }
    s.uBound.value = reach + 0.6;
    // However it is tilted, its lowest point keeps clear of the waves.
    const up = this.y.set(0, 0, 1).applyQuaternion(this.turn).y;
    const deep = (several ? foot : Math.max(ring * Math.sqrt(Math.max(0, 1 - up * up)) + thick(ring), ring < 0.01 || hollowed ? body : 0)) / (1 - Math.abs(wob.a));
    const least = deep + 0.75 - 40 * free;
    const over = home.y + lift + 0.16 * Math.sin(t * 0.42) - least;
    s.uC.value.set(home.x + (pose.x ?? 0), least + (over + Math.sqrt(over * over + 0.05)) / 2, home.z + (pose.z ?? 0));
    s.uDip.value = s.uC.value.y - deep < 0.7 ? 1 : 0;
    s.uForm.value.set(ring, girth, Math.min(0.5, ring * 0.35) * (1 - clamp((ring - 2.4) / 1.6)), wob.a + 0.012 * Math.sin(t * 0.9));
  }

  /** The bare body, for the hand. */
  body(p: Vector3) {
    const { x: R, y: r, z: e, w } = this.s.uForm.value;
    const c = this.s.uC.value;
    const [x, y, z] = [(p.x - c.x) * (1 + w / 2), (p.y - c.y) * (1 - w), (p.z - c.z) * (1 + w / 2)];
    const v = this.y.set(x, y, z).applyQuaternion(this.back);
    if (this.s.uMany.value) {
      let sum = Math.exp((this.s.uArm.value.w - v.length()) * K);
      const { x: root, y: thin, z: drop } = this.s.uArm.value;
      const q = [v.x, v.y, v.z];
      for (let i = 0; i < MANY; i++) {
        const o = this.veins[i];
        let t = clamp((q[0] * o[0] + q[1] * o[1] + q[2] * o[2]) * o[6], 0, o[7]);
        let [up, down] = [0, 1e-4];
        for (let j = 0; j < 3; j++) {
          const d = o[j] + o[3 + j] * (4 - 8 * t);
          up += (q[j] - o[j] * t - o[3 + j] * 4 * t * (1 - t)) * d;
          down += d * d;
        }
        t = clamp(t + up / down, 0, o[7]);
        let d = 0;
        for (let j = 0; j < 3; j++) d += (q[j] - o[j] * t - o[3 + j] * 4 * t * (1 - t)) ** 2;
        d = Math.sqrt(d);
        sum += Math.exp((thin + (root - thin) * (1 - t) ** 5 - d) * K);
        if (drop > 0.01) sum += Math.exp((drop - this.bits[i].distanceTo(v)) * K);
      }
      return (-Math.log(Math.max(sum, 1e-36)) / K) * 0.94;
    }
    const across = Math.hypot(v.x, v.y);
    const cave = this.s.uCave.value;
    if (cave.x > 0) {
      // Open: the chamber with its two mouths, on its way to being a ring.
      const l = v.length();
      const a = l - cave.x;
      const b = across - lerp(cave.z, cave.y, ss(-1, 1, v.z));
      const h = clamp(0.5 + (0.5 * (b - a)) / 0.7);
      const c = lerp(b, a, h) - 0.7 * h * (1 - h);
      const o = l - r;
      const k = clamp(0.5 - (0.5 * (o + c)) / 0.4);
      return lerp(lerp(o, -c, k) + 0.4 * k * (1 - k), Math.hypot(across - R, v.z) - this.s.uCaveR.value, cave.w);
    }
    return Math.hypot(Math.sqrt(across * across + e * e) - R, v.z) - r;
  }

  /** Where a ray meets the body, or comes nearest to it. Returns the distance left over. */
  touch(from: Vector3, d: Vector3, at: Vector3, n: Vector3) {
    const p = this.x.copy(from);
    let best = 1e9;
    let t = 0;
    for (let i = 0; i < 60 && t < 90; i++) {
      p.copy(from).addScaledVector(d, t);
      const g = this.body(p);
      if (g < best) {
        best = g;
        at.copy(p);
      }
      if (g < 0.01) break;
      t += Math.max(0.02, g * 0.9);
    }
    const e = 0.02;
    const q = this.n;
    const g = (x: number, y: number, z: number) => this.body(q.copy(at).add(p.set(x, y, z)));
    n.set(g(e, 0, 0) - g(-e, 0, 0), g(0, e, 0) - g(0, -e, 0), g(0, 0, e) - g(0, 0, -e)).normalize();
    at.addScaledVector(n, -Math.max(best, 0));
    return Math.max(best, 0);
  }

  /** The magnet stands before the surface point `at`. */
  magnet(at: Vector3, n: Vector3, height: number, wide: number, far = 2.2) {
    const { s } = this;
    this.frame(n, s.uMx.value, s.uMy.value, s.uMz.value);
    s.uMag.value.set(Math.min(height, TALLEST), wide, far, 0.46);
    s.uM.value.copy(at).addScaledVector(s.uMz.value, far);
  }

  /** The whole ball bristles; n is the pole of the lattice. */
  field(n: Vector3, height: number) {
    const { s } = this;
    this.frame(this.y.copy(n), s.uWx.value, s.uWy.value, s.uWz.value);
    for (const o of [s.uWx, s.uWy, s.uWz]) o.value.applyQuaternion(this.turn);
    s.uAll.value.x = Math.min(height, TALLEST);
  }

  /** Page of names: its middle, relative to the drop, which way it faces, how wide it is. */
  page(at: Vector3, n: Vector3, wide: number, shown: number, heat: number, per = 0) {
    const { s } = this;
    s.uPer.value = per;
    this.frame(n, s.uTx.value, s.uTy.value, s.uTz.value);
    for (const o of [s.uTx, s.uTy, s.uTz]) o.value.applyQuaternion(this.turn);
    s.uTo.value.copy(at).applyQuaternion(this.turn).add(s.uC.value);
    s.uText.value.set(wide, shown, heat);
  }

  /** Steps of the tracer: as long as the steepest flank of a spike allows, so that no thin tip is ever stepped over. */
  gait() {
    const { s } = this;
    s.uGait.value = s.uMany.value ? 0.88 : 0.92 / (1 + 2.45 * Math.max(s.uMag.value.x / (0.56 * s.uMag.value.w), s.uAll.value.x / (0.56 * s.uAll.value.w)));
  }
}
