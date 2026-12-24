/**
 * A house-sized drop of black magnetic liquid that hangs over the sea. It is one implicit surface, traced per pixel, so
 * that it can open, stretch and close without ever being swapped for something else. The ocean before it and the scene
 * itself draw it with the same code. Lengths in metres.
 */
import { Matrix3, Matrix4, Quaternion, Texture, Vector3, Vector4 } from "three";
import { TILE, type Ocean } from "./ocean";
import { TONE } from "./post";
import { clamp, damp, f, lerp, ss } from "./util";

/** Radius of the resting ball. */
export const BALL = 3.6;
const VOLUME = (4 / 3) * Math.PI * BALL ** 3;
/** No spike is taller than this. */
const TALLEST = 1.1;

/** It can also be nine balls of one size that flow into one another where they touch. K: how softly. */
export const MANY = 9;
const K = 1 / 0.35;
/** How much thinner a neck gets with every metre. */
const TAPER = 0.24;
/** From one to the next when they stand in a row. */
const ROW = 1.85;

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

/** Its bare shape, needs nothing else. */
const BODY = (rest: boolean) => /* glsl */ `
uniform vec3 uC,uM,uMx,uMy,uMz,uWx,uWy,uWz,uTo,uTx,uTy,uTz,uText; uniform vec4 uForm,uMag,uAll; uniform float uGait,uShK; uniform mat3 uTurn; uniform vec3 uPulse; uniform sampler2D tText; uniform mat3 uBx,uBy,uBz,uBl,uRx,uRz,uRa; uniform float uPool; float pool=1.; uniform float uMany,uBitR,uBound,uDip,uPer; uniform vec4 uRun; float hitT=1e6, dropT=0.;
vec3 local(vec3 p){ vec3 q=p-uC; q.y*=1.-uForm.w; q.xz*=1.+.5*uForm.w; return uTurn*q; }
/* Three columns of three: x, y and z of the balls. No loop, or the graphics card needs half a minute to prepare this. */
mat3 gaps2(vec3 q){ mat3 a=mat3(q.x,q.x,q.x,q.x,q.x,q.x,q.x,q.x,q.x)-uBx, b=mat3(q.y,q.y,q.y,q.y,q.y,q.y,q.y,q.y,q.y)-uBy, c=mat3(q.z,q.z,q.z,q.z,q.z,q.z,q.z,q.z,q.z)-uBz; return matrixCompMult(a,a)+matrixCompMult(b,b)+matrixCompMult(c,c); }
/* While they come out of the sea each hangs on a neck of liquid, thinner the longer it gets, and the skin of the water rises to meet it. uBl: length of the necks. */
float many(vec3 q,float y){ mat3 a=mat3(q.x,q.x,q.x,q.x,q.x,q.x,q.x,q.x,q.x)-uBx, b=mat3(q.y,q.y,q.y,q.y,q.y,q.y,q.y,q.y,q.y)-uBy, c=mat3(q.z,q.z,q.z,q.z,q.z,q.z,q.z,q.z,q.z)-uBz; mat3 t=mat3(clamp(-b[0],vec3(0.),uBl[0]),clamp(-b[1],vec3(0.),uBl[1]),clamp(-b[2],vec3(0.),uBl[2])); b+=t; mat3 d=matrixCompMult(a,a)+matrixCompMult(b,b)+matrixCompMult(c,c); t*=${f(TAPER)};
  vec3 s=exp(-(sqrt(d[0])+t[0])*${f(K)})+exp(-(sqrt(d[1])+t[1])*${f(K)})+exp(-(sqrt(d[2])+t[2])*${f(K)}); s.x+=pool*uPool*exp(-max(y+uBitR+.12+(1.-uPool)*2.5,-2.)*${f(K)}); return -log(max(s.x+s.y+s.z,1e-36))*${f(1 / K)}-uBitR; }
/* The bare body: a ring of radius uForm.x, thickness uForm.y; radius 0 is the ball. Or nine balls. */
float body(vec3 p){ vec3 q=local(p); ${rest ? "" : "if(uMany>.5) return many(q,p.y); "}float a=sqrt(dot(q.xy,q.xy)+uForm.z*uForm.z); return length(vec2(a-uForm.x,q.z))-uForm.y; }
`;
/** Needs NOISE, SEA and SKY before it, and `air` after it. */
/** `rest`: only the ball at rest, for the ocean before: a fraction of the work for the graphics card's compiler. */
export const LIQUID = (low: boolean, rest = false) => /* glsl */ `
${BODY(rest)}/* The ball next to this point: its number, and the way from its middle. */
vec4 bit(vec3 p){ vec3 q=local(p); mat3 d=gaps2(q); vec3 l=min(d[0],min(d[1],d[2])); vec3 m=vec3(min(l.x,min(l.y,l.z))+1e-5); mat3 w=mat3(step(d[0],m),step(d[1],m),step(d[2],m));
  mat3 X=matrixCompMult(w,uBx), Y=matrixCompMult(w,uBy), Z=matrixCompMult(w,uBz); vec3 e=vec3(1.); return vec4(q-vec3(dot(X[0]+X[1]+X[2],e),dot(Y[0]+Y[1]+Y[2],e),dot(Z[0]+Z[1]+Z[2],e)),dot(w[0],vec3(0.,1.,2.))+dot(w[1],vec3(3.,4.,5.))+dot(w[2],vec3(6.,7.,8.))); }
/* Place in the print. With uPer every ball carries its own name: the print is then three by three. */
/* Each name faces the visitor who stands 1/uPer metres before the cloud. */
vec2 named(vec3 p){ vec4 b=bit(p); vec3 q=local(p)-b.xyz, z=normalize(vec3((uEye.xy-uC.xy-q.xy)*uPer,1.)), x=normalize(vec3(z.z,0.,-z.x)); b.xy=vec2(dot(b.xyz,x),dot(b.xyz,cross(z,x))); return (vec2(mod(b.w,3.),2.-floor(b.w/3.+.01))+.5+clamp(b.xy*3./uText.x,-.495,.495))/3.; }
vec2 page(vec3 p){ vec3 o=p-uTo; return vec2(dot(o,uTx),dot(o,uTy))/uText.x+.5; }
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
float skin(vec3 p,float d){ ${rest ? "" : "float h=max(uMag.x,uAll.x); if(d>h+.25) return d-h; "}${rest ? "return d;" : "float s=max(spikes(p,d,uM,uMx,uMy,uMz,uMag,4.),needles(p)); return d-s;"} }
float liquid(vec3 p){ return skin(p,body(p)); }
/* Shadow that the drop throws on this point of the water: seen from the sun it is a ring, or a disc. */
float shaded(vec3 p){ pool=0.; vec3 o=p-uC; float b=dot(o,uS); if(b>0.) return 1.; if(uForm.x>.05||uMany>.5){ float m=9.,t=max(-b-uBound,0.); for(int i=0;i<9;i++){ float g=body(p+uS*t); m=min(m,g); t+=max(g,.25); if(m<0.||t>-b+uBound) break; } return mix(1.,smoothstep(-.1,.5,m),uShK); } o-=uS*b; float l=abs(length(o)-uForm.x)-uForm.y; return mix(1.,smoothstep(-.35,.45,l),uShK); }
/* Under the drop its field lies on the water: it smooths the small waves, and every change of its strength runs outwards as a ring. */
float smoothed(vec2 p){ float r=length(p-uC.xz); return uPulse.z*(1.-smoothstep(26.,75.,r)); }
void still(vec2 p,inout vec2 s){ vec2 o=p-uC.xz; float r=length(o); s*=mix(1.,.085,smoothed(p)); if(uPulse.y>.002) s+=o/max(r,.4)*uPulse.y*sin(r*2.2-uPulse.x)*exp(-r*.13)*smoothstep(.3,2.5,r)*.10;
${rest ? "" : `if(uMany>.5){ /* Rings round each of them, where it leaves the water. */ mat3 X=mat3(p.x,p.x,p.x,p.x,p.x,p.x,p.x,p.x,p.x)-uRx, Z=mat3(p.y,p.y,p.y,p.y,p.y,p.y,p.y,p.y,p.y)-uRz; vec3 e=vec3(1.); float w=uTime*5.2;
    for(int i=0;i<3;i++){ vec3 R=sqrt(X[i]*X[i]+Z[i]*Z[i])+.05, A=uRa[i]*sin(R*2.75-w)*exp(-R*.42)*smoothstep(vec3(.3),vec3(1.6),R)/R; s+=vec2(dot(X[i]*A,e),dot(Z[i]*A,e)); } }`}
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
float heading(vec2 u){ if(uPer>0.) return step(u.x,.3333)*step(.6667,u.y); return smoothstep(.770,.776,u.y); }
vec3 letters(vec2 u,float l){ float s=textureLod(tText,u,l).g, g=textureLod(tText,u,l+4.).g*.6+textureLod(tText,u,l+5.5).g*.4; vec3 hot=mix(vec3(1.,.60,.34)*(.95+.55*uText.z),vec3(1.,.26,.035)*(1.05+.5*uText.z),heading(u)); return (hot*s+vec3(1.,.20,.020)*g*(.16+.40*uText.z))*shown(); }
vec3 lit(vec3 p,vec3 n,vec3 V,float t){
  float px=uPx*t; vec2 u=page(p); bool ahead=dot(p-uTo,uTz)>-2.6; ${rest ? "" : "if(uPer>0.&&uText.y>.01) u=named(p);"} float on=shown()*(ahead?1.:0.)*smoothstep(.12,.3,dot(n,uTz))*smoothstep(.04,.28,-dot(n,V))*step(max(abs(u.x-.5),abs(u.y-.5)),.5); float l=max(log2(px/uText.x*1024.),0.); vec3 e=vec3(0.); float press=0.;
  ${rest ? "if(false)" : "if(on>.001)"}{ float h=max(px/uText.x,.0022); vec2 g=vec2(textureLod(tText,u+vec2(h,0.),l+1.).g-textureLod(tText,u-vec2(h,0.),l+1.).g,textureLod(tText,u+vec2(0.,h),l+1.).g-textureLod(tText,u-vec2(0.,h),l+1.).g); n=normalize(n+(uTx*g.x+uTy*g.y)*.8*on); e=letters(u,l)*on; press=textureLod(tText,u,l).g*on; }
  float nv=max(-dot(n,V),0.); vec3 r=reflect(V,n); float F=.44+.56*pow(1.-nv,5.);
  /* It mirrors itself too: whatever the ray meets close by is black liquid. */
  float o=1., s=.12; for(int i=0;i<${low ? 4 : 6};i++){ o=min(o,.5+.5*liquid(p+r*s)/(s*.22)); s*=1.9; } o=clamp(o,0.,1.); o=o*o*(3.-2.*o);
  vec3 c=around(p,r,px*1.2/max(nv,.10))*F*mix(.12,1.,o)*vec3(1.,.93,.88);
  /* The warm light in the visitor's hand, a wide soft one. */
  vec3 L=uM-uMz*(uMag.z-3.8)+vec3(0.,1.8,0.)-p; float D=dot(L,L); L/=sqrt(D); vec3 H=normalize(L-V); float nh=max(dot(n,H),0.); c+=vec3(1.,.40,.13)*(pow(nh,260.)*2.6+pow(nh,34.)*.16)*o*smoothstep(-.1,.2,dot(n,L))*9./(D+5.)*smoothstep(0.,.3,uMag.x)*(1.-.85*smoothstep(0.,.55,uText.y)*(ahead?1.:0.)*smoothstep(.60,.42,max(abs(u.x-.5),abs(u.y-.5))));
  c+=vec3(.0065,.0045,.0038)*(.5+.5*n.y); /* The far edge of a needle looks at the next needle, not at the sun. */ c*=mix(1.,smoothstep(.01,.20,-dot(n,V)),smoothstep(.02,.15,body(p))); if(uAll.x>.004) c=mix(c,min(c,vec3(.50,.17,.055)),smoothstep(.02,.10,body(p))); return mix(c,c*.25,press)+e;
}
/* The drop along a ray, with how much of the pixel it covers. */
vec4 drop(vec3 d){
  dropT=1e5; vec3 o=uEye-uC; float B=uBound+${f(TALLEST)}, b=dot(o,d), h=b*b-dot(o,o)+B*B; if(h<0.) return vec4(0.); h=sqrt(h); float t=max(-b-h,.02), T=-b+h; if(uPool>.002&&d.y<0.) T=min(T,(uEye.y+.06)/-d.y); if(T<t) return vec4(0.);
  float m=1e3, tm=t; bool hit=false; for(int i=0;i<${low ? 170 : 300};i++){ float far=body(uEye+d*t), top=max(uMag.x,uAll.x); if(far>top+.25){ t+=(far-top)*.95; if(t>T) break; continue; } beyond=9.; float g=skin(uEye+d*t,far), w=g/(uPx*t); if(w<m){ m=w; tm=t; } if(w<.35){ hit=true; break; } t+=max(max(${rest ? "g*uGait" : "max(max(g*uGait,stride(g)),(far-top)*.95)"},uAll.x<.004?min(g*.95,beyond):0.),uPx*t*.3); if(t>T) break; }
  float a=hit?1.:clamp(1.2-m,0.,1.)*step(m,1.2); if(a<=0.) return vec4(0.); dropT=tm; vec3 p=uEye+d*tm; float e=max(.0035,uPx*tm*.75); vec2 k=vec2(1.,-1.);
  vec3 n=normalize(k.xyy*liquid(p+k.xyy*e)+k.yyx*liquid(p+k.yyx*e)+k.yxy*liquid(p+k.yxy*e)+k.xxx*liquid(p+k.xxx*e)); n=normalize(n-d*max(dot(n,d)+.01,0.)); return vec4(lit(p,n,d,tm),a);
}
/* The same, seen in the water: the true image of the drop, softened by whatever small waves are left there. */
vec3 mirrored(vec3 o,vec3 r,float sg){
  pool=0.;   vec3 up=sky(r); vec3 q=o-uC; float B=uBound+1.5, b=dot(q,r), h=b*b-dot(q,q)+B*B; if(h<0.) return up; h=sqrt(h); float t=max(-b-h,.05), T=-b+h, m=9., tm=t; if(T<t) return up;
  for(int i=0;i<${low ? 16 : 26};i++){ float g=body(o+r*t)-uAll.x*.38, w=g/(t*(.004+sg*.8)); if(w<m){ m=w; tm=t; } if(g<.02||t>T) break; t+=max(g*.95,.05); } float a=1.-smoothstep(-.2,1.,m); if(a<=0.) return up;
  vec3 p=o+r*tm; vec2 k=vec2(.02,0.); vec3 n=normalize(vec3(body(p+k.xyy)-body(p-k.xyy),body(p+k.yxy)-body(p-k.yxy),body(p+k.yyx)-body(p-k.yyx))+1e-5); float nv=max(-dot(n,r),0.); vec3 v=reflect(r,n); v.y=abs(v.y);
  vec3 c=vec3(.004,.003,.0026)+heaven(normalize(v))*(.40+.6*pow(1.-nv,5.))*.9; vec2 u=page(p); bool ahead=dot(p-uTo,uTz)>-2.6; ${rest ? "" : "if(uPer>0.&&uText.y>.01) u=named(p);"} if(${rest ? "false" : "ahead"}&&max(abs(u.x-.5),abs(u.y-.5))<.5) c+=letters(u,1.+sg*24.)*smoothstep(.1,.35,dot(n,uTz))*1.5; return mix(up,c,a);
}
#define MORE_S(p,t,s) still(p,s);
#define CALM(p) mix(1.,.012,smoothed(p))
#define MIRROR(r,p,s,sg,t) mirrored(vec3(p.x,0.,p.y),r,sg)
#define SHADE(p) shaded(vec3(p.x,0.,p.y))
#define PEAK uRun.w
#define MORE_H(p,t) running(p)
#define HIT(t) hitT=t;
`;
/**
 * The names once more, over the finished picture, with every pixel of the screen: a sheet that lies on the skin where the
 * name is, so that phones may draw the heavy scene coarser and the letters stay sharp. aCell: ball of the cloud.
 */
export const NAMES = {
  vertex: /* glsl */ `${BODY(false)}
uniform vec3 uEye; attribute float aCell; varying vec2 vU; varying float vOn;
vec3 out_(vec3 q){ q=q*uTurn; q.y/=1.-uForm.w; q.xz/=1.+.5*uForm.w; return q+uC; }
void main(){
  vec2 g=position.xy; vec3 p; float h=1.6; vOn=smoothstep(.45,1.,uText.y); gl_Position=vec4(2.,2.,2.,1.);
  if(uPer>0.){
    int i=int(aCell+.5), k=i/3, r=i-k*3; vec3 c=vec3(uBx[k][r],uBy[k][r],uBz[k][r]), z=normalize(vec3((uEye.xy-uC.xy-c.xy)*uPer,1.)), x=normalize(vec3(z.z,0.,-z.x)), y=cross(z,x); vec2 b=g*uText.x/3.; h=2.6;
    for(int j=0;j<12;j++) h-=body(out_(c+x*b.x+y*b.y+z*h))*.95;
    p=out_(c+x*b.x+y*b.y+z*h); vU=(vec2(float(r),2.-float(k))+.5+g)/3.;
  } else { if(aCell>.5) return; vec2 b=g*uText.x; for(int j=0;j<18;j++){ p=uTo+uTx*b.x+uTy*b.y+uTz*h; h-=body(p)*.95; } if(h<-2.6||body(p)>.05) vOn=0.; vU=g+.5; }
  vec2 k=vec2(1.,-1.)*.02; vec3 n=normalize(k.xyy*body(p+k.xyy)+k.yyx*body(p+k.yyx)+k.yxy*body(p+k.yxy)+k.xxx*body(p+k.xxx)+1e-7), d=p-uEye; float T=length(d), t=0.; d/=T;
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

/** After `air`: everything over the water. */
export const VIEW = "vec3 view(vec3 d){ vec4 c=drop(d); if(uDip<.5&&c.a>.995) return c.rgb; vec3 w=air(d); return dropT>hitT?w:mix(w,c.rgb,c.a); }";

/** Under water: how much sun the drop leaves over this point of the surface. */
export const SHADOW = "uniform vec3 uC; uniform vec4 uForm; uniform float uShK; float under(vec3 p){ vec3 o=p-uC; float b=dot(o,uS); if(b>0.) return 1.; o-=uS*b; return mix(1.,smoothstep(-.8,.9,length(o)-uForm.y),uShK*.75); }";

/** Where the nine balls are, relative to the middle, on their way 0 one ball → 1 a loose cloud → 2 a column → 3 one ball. */
const CLOUD: number[][][] = [
  [[-5.9, 2.15, 0.5], [-1.9, 2.75, -1.1], [1.95, 2.0, 0.7], [6.0, 2.5, -0.6], [-7.8, -1.6, -0.7], [-3.75, -1.35, 0.6], [0.3, -2.15, -0.5], [4.35, -1.95, 0.4], [8.2, -1.35, -0.9]],
  [[-0.1, 7.5, 0.2], [-2.15, 3.85, -0.4], [2.1, 3.65, 0.4], [-2.05, 0.1, 0.4], [2.2, -0.1, -0.4], [-2.2, -3.65, -0.3], [2.1, -3.8, 0.3], [-2.05, -7.35, 0.3], [2.2, -7.5, -0.3]],
];
const ORDER = CLOUD.map((c) => {
  const by = c.map((_, i) => i).sort((a, b) => c[b][1] - c[a][1] || a - b);
  return c.map((_, i) => by.indexOf(i));
});
export function place(i: number, way: number, tall: number, out: Vector3) {
  const [x, y, z] = CLOUD[tall][i];
  const h = ORDER[tall][i] / (MANY - 1);
  if (way <= 1) return out.set(x, y, z).multiplyScalar(ss(0.22 * h, 0.78 + 0.22 * h, way));
  const row = (4 - ORDER[tall][i]) * ROW;
  if (way <= 2) {
    const e = ss(0.2 * h, 0.8 + 0.2 * h, way - 1);
    return out.set(x * (1 - e), lerp(y, row, e), z * (1 - e));
  }
  return out.set(0, row * (1 - ss(0, 1, way - 2)), 0);
}
/** Size of the balls all along that way, so that together they always hold the same liquid: measured, not guessed. */
const STEPS = 14;
function* measure(tall: number) {
  const all = new Float32Array(3 * STEPS + 1);
  const at = Array.from({ length: MANY }, () => new Vector3());
  const d = new Float32Array(MANY);
  const c = 0.4;
  for (let k = 0; k <= 3 * STEPS; k++) {
    if (k === 0 || k === 3 * STEPS) {
      all[k] = BALL - Math.log(MANY) / K;
      continue;
    }
    at.forEach((o, i) => place(i, k / STEPS, tall, o));
    const e = [0, 1, 2].map((a) => Math.max(...at.map((o) => Math.abs(o.getComponent(a)))) + BALL + 0.3);
    const v: number[] = [];
    for (let x = -e[0]; x < e[0]; x += c)
      for (let y = -e[1]; y < e[1]; y += c)
        for (let z = -e[2]; z < e[2]; z += c) {
          let m = 1e6;
          for (let i = 0; i < MANY; i++) {
            const o = at[i];
            d[i] = Math.sqrt((x - o.x) ** 2 + (y - o.y) ** 2 + (z - o.z) ** 2);
            if (d[i] < m) m = d[i];
          }
          if (m > BALL + 0.3) continue;
          let s = 0;
          for (let i = 0; i < MANY; i++) s += Math.exp((m - d[i]) * K);
          v.push(m - Math.log(s) / K);
        }
    const sorted = Float32Array.from(v).sort();
    all[k] = sorted[Math.min(sorted.length - 1, Math.round(VOLUME / c ** 3))];
    yield;
  }
  return all;
}
function sizes(tall: number) {
  const work = measure(tall);
  for (;;) {
    const { done, value } = work.next();
    if (done) return value;
  }
}

/** What one step of the drop needs. ring: its radius; lift: metres higher than at rest; x, z: metres away from its place; kick: a push on its shape; free: it may touch the sea; quiet: the rings on the water die away; rise: how many of the nine are out of the sea, 0 none … 1 all. */
export type Pose = { ring?: number; way?: number; lift?: number; x?: number; z?: number; kick?: number; stir?: number; calm?: number; free?: number; quiet?: number; rise?: number };

const v3 = () => ({ value: new Vector3() });

export class Liquid {
  readonly home = new Vector3();
  readonly s = {
    uC: v3(), uM: v3(), uMx: v3(), uMy: v3(), uMz: v3(), uWx: v3(), uWy: v3(), uWz: v3(), uTo: v3(), uTx: v3(), uTy: v3(), uTz: v3(),
    uText: { value: new Vector3(4.4, 0, 0) }, uForm: { value: new Vector4(0, BALL, 0, 0) }, uMag: { value: new Vector4(0, 1, 2.2, 0.46) }, uAll: { value: new Vector4(0, 0, 0, 0.60) },
    uGait: { value: 0.9 }, uTurn: { value: new Matrix3() }, uPulse: { value: new Vector3() }, uBx: { value: new Matrix3() }, uBy: { value: new Matrix3() }, uBz: { value: new Matrix3() }, uBl: { value: new Matrix3() }, uRx: { value: new Matrix3() }, uRz: { value: new Matrix3() }, uRa: { value: new Matrix3() }, uPool: { value: 0 }, uMany: { value: 0 }, uBitR: { value: 1 }, uBound: { value: BALL + 0.5 }, uDip: { value: 0 }, uPer: { value: 0 }, uRun: { value: new Vector4() }, uShK: { value: 1 }, tText: { value: new Texture() as Texture },
  };
  /** Flattening of the drop, a damped oscillation, and its slow breathing up and down. */
  readonly wob = { a: 0, v: 0 };
  /** How the body is turned, and back. */
  readonly turn = new Quaternion();
  private back = new Quaternion();
  private radii: (Float32Array | null)[] = [null, null];
  private stir = 0;
  /** Metres by which each ball is drawn out of its place by the hand. */
  readonly bits = Array.from({ length: MANY }, () => new Vector3());
  readonly drawn = Array.from({ length: MANY }, () => new Vector3());
  private m4 = new Matrix4();
  private gaps = new Float32Array(MANY);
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

  /** Measures both ways, once, while the page loads: a little in every frame. */
  async prepare(rest: () => Promise<void>) {
    for (const k of [0, 1]) {
      const work = measure(k);
      for (let i = 0; !this.radii[k]; i++) {
        const { done, value } = work.next();
        if (done) this.radii[k] = value;
        else await rest();
      }
    }
  }

  /** Its place at rest. */
  settle(portrait: number) {
    this.home.set(lerp(3.4, -0.6, portrait), 5.3, lerp(-26, -30, portrait));
  }

  step(dt: number, portrait: number, pose: Pose = {}) {
    const { ring = 0, way = 0, lift = 0, kick = 0, stir = 0, calm = 0, free = 0, quiet = 1, rise = 1 } = pose;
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
    // Nine balls.
    const several = way > 0 && way < 3;
    s.uMany.value = several ? 1 : 0;
    let reach = ring + thick(ring);
    let foot = 0;
    if (several) {
      const tall = portrait > 0.5 ? 1 : 0;
      const R = (this.radii[tall] ??= sizes(tall));
      const at = way * STEPS;
      const i = Math.min(3 * STEPS - 1, Math.floor(at));
      s.uBitR.value = lerp(R[i], R[i + 1], at - i);
      const apart = ss(0.6, 1, way) * (1 - ss(1, 1.25, way));
      reach = foot = 0;
      this.bits.forEach((b, k) => {
        place(k, way, tall, b);
        b.addScaledVector(this.drawn[k], apart);
        // A slow swell goes through them.
        b.y += apart * 0.2 * Math.sin(t * 0.8 - b.x * 0.42);
        foot = Math.max(foot, -this.y.copy(b).applyQuaternion(this.turn).y);
        // Out of the sea, one after the other from left to right.
        const h = 0.42 * ((b.x + 9) / 18) + 0.1 * Math.sin(k * 2.4);
        const e = rise >= 1 ? 1 : ss(0, 0.52, rise - Math.max(0, h));
        const w = this.y.copy(b).applyQuaternion(this.turn);
        const high = Math.max(0.5, home.y + lift + w.y);
        const down = (1 - e) * (high + s.uBitR.value + 1.2);
        const over = Math.max(0, high - down + 1);
        s.uRx.value.elements[k] = home.x + (pose.x ?? 0) + w.x;
        s.uRz.value.elements[k] = home.z + (pose.z ?? 0) + w.z;
        s.uRa.value.elements[k] = apart * (0.045 + 0.30 * ss(0.05, 0.3, e) * (1 - ss(0.75, 1, e)));
        // The neck holds on, then lets go and is drawn up into the drop.
        s.uBl.value.elements[k] = over * (1 - ss(0.72, 0.99, e));
        b.add(w.set(0, -down, 0).applyQuaternion(this.back));
        s.uBx.value.elements[k] = b.x;
        s.uBy.value.elements[k] = b.y;
        s.uBz.value.elements[k] = b.z;
        reach = Math.max(reach, b.length());
      });
      const size = s.uBitR.value + Math.log(MANY) / K;
      reach += size;
      foot += lerp(size, s.uBitR.value + 0.1, apart);
    }
    s.uPool.value = several && rise < 1 ? 1 - ss(0.9, 1, rise) : 0;
    s.uBound.value = reach + 0.6;
    // However it is tilted, its lowest point keeps clear of the waves.
    const up = this.y.set(0, 0, 1).applyQuaternion(this.turn).y;
    const deep = (several ? foot : ring * Math.sqrt(Math.max(0, 1 - up * up)) + thick(ring)) / (1 - Math.abs(wob.a));
    const least = deep + 0.75 - 40 * free;
    const over = home.y + lift + 0.16 * Math.sin(t * 0.42) - least;
    s.uC.value.set(home.x + (pose.x ?? 0), least + (over + Math.sqrt(over * over + 0.05)) / 2, home.z + (pose.z ?? 0));
    s.uDip.value = s.uC.value.y - deep < 0.7 || s.uPool.value > 0 ? 1 : 0;
    s.uForm.value.set(ring, thick(ring), Math.min(0.5, ring * 0.35) * (1 - clamp((ring - 2.4) / 1.6)), wob.a + 0.012 * Math.sin(t * 0.9));
  }

  /** The bare body, for the hand. */
  body(p: Vector3) {
    const { x: R, y: r, z: e, w } = this.s.uForm.value;
    const c = this.s.uC.value;
    const [x, y, z] = [(p.x - c.x) * (1 + w / 2), (p.y - c.y) * (1 - w), (p.z - c.z) * (1 + w / 2)];
    const v = this.y.set(x, y, z).applyQuaternion(this.back);
    if (this.s.uMany.value) {
      let m = 1e6;
      const d = this.gaps;
      this.bits.forEach((b, i) => {
        d[i] = b.distanceTo(v);
        if (d[i] < m) m = d[i];
      });
      let sum = 0;
      for (let i = 0; i < MANY; i++) sum += Math.exp((m - d[i]) * K);
      return m - Math.log(sum) / K - this.s.uBitR.value;
    }
    return Math.hypot(Math.sqrt(v.x * v.x + v.y * v.y + e * e) - R, v.z) - r;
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
    s.uGait.value = 0.92 / (1 + 2.45 * Math.max(s.uMag.value.x / (0.56 * s.uMag.value.w), s.uAll.value.x / (0.56 * s.uAll.value.w))) * (s.uPool.value > 0 ? 0.95 : 1);
  }
}
