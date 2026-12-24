/**
 * Expertise: the last flight of a mountain of stone. It sleeps in space, before the planet; the air sets it on fire; inside it
 * there is a cave of crystals with a drop of liquid metal that beats; the drop stops and the rock bursts; five pieces fall
 * through a thunderstorm into the sea, and out of the water come the five steel spheres of the next scene.
 * All times here are in screens of scrolling, s: 0 … LENGTH + 1. The first and the last screen are the handovers.
 * Fire, clouds and spray: ../plasma.ts. Cave: ../flight/geode.ts. Words in the picture: ../flight/titles.ts.
 */
import {
  AdditiveBlending, BufferAttribute, Euler, type Material, BufferGeometry, Color, DepthTexture, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Line3,
  LessEqualCompare, LinearFilter, Matrix4, Mesh, OrthographicCamera, PerspectiveCamera, Quaternion, Scene, ShaderMaterial, UnsignedIntType, Vector2, Vector3, Vector4, WebGLRenderTarget, type WebGLRenderer,
} from "three";
import { NOISE } from "../glsl";
import { AIRY_RAW as AIRY, BODIES, FLAME, Plasma, SKYDOME } from "../plasma";
import { expertiseRows } from "@/content/expertise";
import { DROPS, Geode, HEART, LAKE, BEAT, SKYLIGHT } from "../flight/geode";
import { Titles, type Pose, type Sign } from "../flight/titles";
import type { Ocean } from "../ocean";
import { LENGTH } from "../script";
import type { Chapter, Ctx } from "../types";
import { clamp, damp, lerp, rng, ss } from "../util";
import { cradleView, type Cradle } from "./cradle";
import type { Piece } from "./meteor";

const SUN = new Vector3(-0.38, 0.21, -0.9).normalize();
/** Half the size of the shadow picture. */
const CAST = 24;
/** The story: into the cave, the break, the fall into the storm, the first piece in the water. */
const IN = 3.41;
const BREAK = 6;
const FALL = 7.16;
const HIT = [8.34, 8.45, 8.55, 8.63, 8.74];
/** Where the pieces go into the sea, and how they fly before that. */
const SPOTS = [[-10, 16], [14, 2], [-24, -10], [34, -16], [6, -34]];
const FORM = [[-13, 3, -4], [10, 9, 6], [1, -6, 12], [18, -2, -14], [-5, -11, -20]];
/** The five spheres at the end: how much larger than in the next scene, and where. */
const K = 6;
const HOME = new Vector3(0, -8, 0);
/** Height of the water at the end: the floor of the next scene. */
const SEA = -8 - K * 0.4;
/** Length of a stroke of lightning: points of the main channel. */
const BOLT = 48;
const TWIGS = 5;

/** s, place of the lens x y z, what it looks at x y z, roll, lens angle, turn round the axis of flight. Everything flies with the rock; the wind blows to -z. */
const OUT: number[][] = [
  [0, 0.5, 0.6, 52, 0, 0, 0, 0, 40, 0],
  [0.5, 2, 1.2, 47, 0, -0.5, 0, 0.03, 40, 0],
  [1.15, 24, 1, 36, 0, -5, -2, 0.09, 40, 0],
  [1.7, 34, 4, 22, -2, -4, -8, 0.05, 41, 0],
  [2.05, 27, 9, 20, -2, 1, -5, 0, 43, 0.05],
  [2.35, 8, 15.4, 17.5, 0.5, 5, -1, 0, 46, 1.2],
  [2.65, 3, 15.2, 14, 0.5, 7, -4, 0, 48, 3.7],
  [2.93, 5, 14.7, 11.4, 0.5, 7.4, -4, 0, 47, 6.05],
  [3.12, 3, 13.2, 4.6, 1.6, 6.5, -0.5, 0, 48, 6.2832],
  [3.166, 2.52, 12, 3.25, 0.97, 4.96, -2.39, 0.02, 49.76, 6.2832],
  [3.2125, 2.13, 9.97, 2.06, 0.35, 2.88, -4.42, 0.05, 52.59, 6.2832],
  [3.259, 1.6, 7.96, 1.18, -0.46, 1.08, -6.32, 0.05, 55.65, 6.2832],
  [3.305, 0.91, 5.82, 0.53, -2.27, -0.64, -7.79, 0.05, 59.13, 6.2832],
  [3.3515, 0.3, 4.2, 0.26, -4.99, -1.76, -8.2, 0.05, 61.04, 6.2832],
  [3.42, -0.2, 2.99, 0.07, -7.63, -2.43, -8.01, 0.04, 61.94, 6.2832],
];
/** In the cave. */
const INSIDE: number[][] = [
  [IN, -9.2, -3.4, 5.6, -3, -2.4, 0, 0.1, 56, 0],
  [3.75, -6.6, -2.4, 7, 1, -1, -2, 0.02, 54, 0],
  [4.05, -1.8, -3.6, 8, 3.4, 0.6, -2.4, -0.04, 54, 0],
  [4.3, 3, -5.4, 5.6, 1.8, 6, -1.4, 0.05, 58, 0],
  [4.48, 4.3, -6.1, 4.2, 1.4, 11, -2, 0.12, 60, 0],
  [4.7, 5.9, -5.1, 4.5, 0.8, 1.6, -1, 0.07, 55, 0],
  [4.92, 7.1, -3, 3.4, 0.2, -3.2, 0, 0, 51, 0],
  [5.14, 7.6, -0.8, 1.6, 0, 0.2, 0, -0.03, 50, 0],
  [5.36, 4.8, 1.6, -5.6, 0, 0.6, 0, -0.05, 48, 0],
  [5.6, -1.8, 1.8, -6, 0, 0.5, 0, -0.02, 46, 0],
  [5.8, -4.4, 1, -3.2, 0, 0.5, 0, 0.02, 44, 0],
  [BREAK, -4, 0.8, -2.6, 0, 0.5, 0, 0.02, 40, 0],
];
/** From the break to the sea. */
const AFTER: number[][] = [
  [BREAK, 25, 6.3, -26.8, 0, 0, 0, -0.04, 42, 0],
  [6.14, 25.5, 5.8, -22.7, 0, 0, 0, -0.03, 42, 0],
  [6.54, 12.4, 2, -7.6, 0, 0, 0, 0.03, 50, 0],
  [6.84, 10.5, 0.9, 5.5, 0, 0, 0, 0.04, 50, 0],
  [7.18, 11.2, 0.5, 30.6, 0, 0, 2, 0, 46, 0],
  [7.48, -5, 10, 45, 0, -2, 0, 0.2, 44, 0],
  [7.78, -29, 14, 30, 2, -7, -8, -0.22, 48, 0],
  [8.05, -36, 8, 44, 2, -12, -6, -0.05, 46, 0],
  [8.35, -46, -3, 64, 0, -3, 0, 0.02, 42, 0],
  [8.7, -54, -6, 72, 1, 3, 0, 0, 40, 0],
  [9.2, -63, -4.6, 75, 0, 1.6, 0, 0, 38, 0],
  [10, -72, 14, 78, 0, 4, 0, 0, 36, 0],
];
const lane = OUT[0].length - 1;
/** Slopes that never swing past a key. */
const slopes = (path: number[][]) =>
  path.map((k, i) =>
    Array.from({ length: lane }, (_, j) => {
      const a = path[i - 1];
      const b = path[i + 1];
      if (!a || !b) return 0;
      const l = (k[j + 1] - a[j + 1]) / (k[0] - a[0]);
      const r = (b[j + 1] - k[j + 1]) / (b[0] - k[0]);
      return l * r <= 0 ? 0 : (2 * l * r) / (l + r);
    }),
  );
const PARTS = [OUT, INSIDE, AFTER].map((path) => ({ path, slope: slopes(path) }));
const way = (s: number, out: number[], part = s < IN ? 0 : s < BREAK ? 1 : 2) => {
  const { path, slope } = PARTS[part];
  let i = 0;
  while (i < path.length - 2 && s > path[i + 1][0]) i++;
  const [a, b] = [path[i], path[i + 1]];
  const h = b[0] - a[0];
  const t = clamp((s - a[0]) / h);
  const [t2, t3] = [t * t, t * t * t];
  for (let j = 0; j < lane; j++) out[j] = (2 * t3 - 3 * t2 + 1) * a[j + 1] + (t3 - 2 * t2 + t) * h * slope[i][j] + (3 * t2 - 2 * t3) * b[j + 1] + (t3 - t2) * h * slope[i + 1][j];
};
/** Turned round the axis of flight. */
const round = (v: Vector3, a: number) => v.set(v.x * Math.cos(a) + v.y * Math.sin(a), v.y * Math.cos(a) - v.x * Math.sin(a), v.z);

/** The titles as they stand in the content, in small letters. */
const NAMES: Record<string, string> = { ai: "AI", devops: "DevOps", web3: "Web3" };
const calmly = (t: string) => {
  const s = t.toLowerCase().replace(/[a-z0-9]+/g, (w) => NAMES[w] ?? w);
  return s[0].toUpperCase() + s.slice(1);
};
const halves = (t: string, at: string) => {
  const i = t.indexOf(at) + at.length;
  return [t.slice(0, i).trim(), t.slice(i).trim()];
};
const names = expertiseRows.map((r) => calmly(r.title));
const SIGNS: Sign[] = [
  { lines: ["Engineering", "across", "the stack"], from: 0.72, to: 1.98, hold: 0.05, wide: { x: -0.9, y: 0.82, tall: 0.14, far: 70 }, phone: { x: -0.9, y: 0.8, tall: 0.09, far: 62 } },
  { lines: halves(names[0], "&"), narrow: ["Backend &", "real-time", "systems"], from: 2.3, to: 3.12, hold: 0.05, wide: { x: -0.9, y: 0.84, tall: 0.14, far: 8 }, phone: { x: -0.9, y: 0.8, tall: 0.08, far: 8 } },
  { lines: halves(names[1], "Mobile"), from: 3.62, to: 4.5, hold: 0.03, wide: { x: -0.9, y: 0.34, tall: 0.14, far: 7 }, phone: { x: -0.9, y: -0.1, tall: 0.085, far: 7 } },
  { lines: halves(names[2], "Web"), from: 4.94, to: 5.68, hold: 0.03, wide: { x: -0.9, y: 0.78, tall: 0.13, far: 9.5 }, phone: { x: -0.9, y: 0.8, tall: 0.09, far: 9.5 } },
  { lines: halves(names[3], "&"), narrow: ["Web3 &", "wallet", "security"], from: 6.16, to: 7.14, hold: 0.05, wide: { x: -0.9, y: 0.78, tall: 0.14, far: 5 }, phone: { x: -0.9, y: 0.78, tall: 0.08, far: 5 } },
  { lines: halves(names[4], ","), narrow: ["Cloud,", "DevOps", "& AI"], from: 7.36, to: 8.24, hold: 0.015, wide: { x: -0.9, y: 0.78, tall: 0.14, far: 15 }, phone: { x: -0.9, y: 0.8, tall: 0.08, far: 15 } },
];

/** The planet from outside: day and night on its clouds, and the thin shell of burning air at its edge. */
const PLANET = /* glsl */ `
uniform float uSpace;
vec3 space(vec3 d){ float k=max(dot(d,uS),0.);
  vec3 c=vec3(.0065,.0042,.0050)+vec3(.050,.0125,.0030)*pow(k,2.2)+vec3(1.,.36,.10)*(pow(k,40.)*.26+pow(k,420.)*1.5);
  float band=dot(d,normalize(vec3(.35,.62,.42))); float mw=exp(-band*band*9.)*fbm(d.xy*3.+d.z*2.); c+=vec3(.060,.020,.0085)*mw*mw*1.6;
  vec3 g=d*210.; vec3 i=floor(g); float h=h21(i.xy+i.z*17.3); vec3 f=fract(g)-.5; c+=step(.9972,h)*smoothstep(.42,.0,length(f))*vec3(1.,.74,.56)*(.25+3.*fract(h*7777.))*(.8+.2*sin(uTime*2.+h*900.));
  // Its middle sinks and comes nearer as the rock falls towards it.
  float D=mix(1.0008,1.085,uSpace*uSpace); vec3 dn=normalize(vec3(-.10,-1.,-.12)); float b=dot(d,dn)*D, q=b*b-(D*D-1.);
  float low=sqrt(max(D*D-b*b,0.)); vec3 near=normalize(d*b-dn*D);
  float day=smoothstep(-.34,.30,dot(near,uS)); float toward=.35+.65*pow(max(dot(normalize(vec3(d.x,0.,d.z)),normalize(vec3(uS.x,0.,uS.z))),0.),2.);
  if(b>0.){ float a=max(low-1.,0.); vec3 rim=vec3(1.,.36,.075)*exp(-a*150.)*1.5+vec3(1.,.13,.012)*exp(-a*46.)*.62; if(q<0.) c+=rim*(day*.85+.15)*toward*1.5*smoothstep(0.,.30,b); }
  // The edge is as fine as the picture allows, and softer the deeper the rock is in the air.
  float soft=fwidth(q)+.10*uSpace*uSpace*uSpace*uSpace, on=smoothstep(-soft,soft,q);
  if(b>0.&&on>0.){ float t=b-sqrt(max(q,0.)); vec3 n=normalize(d*t-dn*D); float l=dot(n,uS); float lit=smoothstep(-.10,.36,l); vec2 u=n.xz*9.+vec2(0.,uTime*.0016); float w=fbm(u*1.1+3.); float m=fbm(u*vec2(2.1,3.4)+w*2.8); float fine=fbm(u*13.+m*5.); float cl=smoothstep(.40,.74,m*.72+fine*.34);
    float cs=max(dot(-d,n),0.); vec3 s=mix(vec3(.045,.0125,.0055),vec3(.80,.325,.135),cl*(.55+.6*fine))*lit*1.35+vec3(.018,.0050,.0022)*(.4+cl); s+=vec3(1.,.105,.010)*smoothstep(.55,.80,fbm(u*2.3-7.))*.05*(1.-lit)*(1.-cl);
    float haze=pow(1.-cs,3.2); s=mix(s,vec3(1.,.26,.045)*(.10+1.05*lit)*toward,haze*.9); c=mix(c,s,on); }
  c+=vec3(1.,.70,.46)*smoothstep(.99955,.99975,k)*30.*(b>0.&&q>=0.?0.:1.);
  return c; }`;

/** The sea under the storm: the same waves as in the sections before, larger, and with what falls into it. */
const SEA_F = /* glsl */ `
uniform sampler2D tW; uniform float uSea,uPx,uOrbHot,uStill,uFlash; uniform vec3 uEye,uBolt; uniform vec4 uHit[5],uDeep[5],uOrb[5],uRip[6]; uniform samplerCube tEnv;
float lodW(float t,float h,float T){ return clamp(log2(uPx*max(t,t*t/h*.35)*512./T),0.,8.); }
vec3 under(vec3 r){ vec3 c=dome(r)*vec3(.95,.85,.8); vec2 q=r.xz/(r.y+.16); float n=fbm(q*.8+uTime*.01), m=fbm(q*2.3+n*2.); float cl=smoothstep(.02,.20,r.y); float k=max(dot(r,uS),0.); return mix(c,vec3(.030,.0095,.0048)+vec3(.24,.066,.016)*pow(n*.6+m*.55,2.4)*(1.+3.*pow(k,3.)),cl*.88); }
vec3 water(vec3 d,out float t){ float hy=max(uEye.y-uSea,.4); t=hy/-d.y; vec2 p=uEye.xz+d.xz*t; vec2 q=p+vec2(0.,uTime*1.5);
  float l1=lodW(t,hy,96.), l2=lodW(t,hy,33.), l3=lodW(t,hy,10.5); vec4 w=textureLod(tW,q/96.,l1); vec2 s=w.rg*.62+textureLod(tW,(q.yx*vec2(1.,-1.)+uTime*.6)/33.,l2).rg*.50+textureLod(tW,(q*mat2(.8,.6,-.6,.8)-uTime*.4)/10.5,l3).rg*.40; s*=1.-.72*uStill; float foam=0.;
  for(int i=0;i<5;i++){ float a=uHit[i].w; if(a>0.&&a<2.){ vec2 e=p-uHit[i].xz; float r=length(e); float fr=4.+26.*a; float g=(r-fr)/(2.5+7.*a); s+=e/max(r,.1)*sin((r-fr)*1.15)*exp(-g*g)*.62*exp(-a*1.1); float R=2.6+13.5*(1.-exp(-a*2.7)); foam+=smoothstep(R*1.25,R*.7,r)*exp(-a*1.2)+exp(-pow((r-fr*.8)/3.,2.))*.35*exp(-a*1.6); } }
  for(int i=0;i<6;i++){ float a=uRip[i].z; if(a<3.5){ vec2 e=p-uRip[i].xy; float r=length(e); float g=(r-1.-a*6.)/(1.2+a*1.6); s+=e/max(r,.1)*sin((r-a*6.)*2.6)*exp(-g*g)*uRip[i].w*.42*exp(-a*.9); } }
  float v=.0012+.020*smoothstep(0.,6.5,l1)+.006*smoothstep(0.,5.,l3); v*=1.-.8*uStill; float sg=sqrt(v); vec3 n=normalize(vec3(-s.x,1.,-s.y)); n=normalize(n-d*max(dot(n,d)+.015,0.)); float cv=max(dot(-d,n),.015); float F=.02+.98*pow(1.-cv,5.*exp(-2.69*sg))/(1.+22.7*pow(sg,1.5));
  vec3 r=reflect(d,n); r.y=abs(r.y)+sg*.5; r=normalize(r); vec3 P=vec3(p.x,uSea,p.y); vec3 m=under(r);
  // Spray and spheres, as the water shows them.
  for(int i=0;i<5;i++){ float a=uHit[i].w; if(a>0.&&a<1.6){ vec2 e=uHit[i].xz-p; float ll=max(dot(r.xz,r.xz),1e-4), tc=max(dot(e,r.xz)/ll,0.); float y=r.y*tc; vec2 z=e-r.xz*tc; float R=4.+12.*(1.-exp(-a*2.7)), H=25.*max(4.*(a/1.1)*(1.-a/1.1),0.)+4.; float g=exp(-dot(z,z)/(R*R))*smoothstep(H,H*.3,y)*smoothstep(1.6,.8,a); m=mix(m,vec3(.62,.235,.082)+vec3(1.,.20,.025)*exp(-a*3.)*1.2,g*.8); } }
  for(int i=0;i<5;i++){ if(uOrb[i].w<.05) continue; vec3 o=P-uOrb[i].xyz; float b=dot(o,r), c=dot(o,o)-uOrb[i].w*uOrb[i].w, h=b*b-c; if(h>0.&&-b-sqrt(h)>0.){ vec3 z=normalize(o+r*(-b-sqrt(h))); vec3 rr=reflect(r,z); m=mix(textureCube(tEnv,rr).rgb*.8+dome(rr)*.2,vec3(1.,.22,.03)*2.6,uOrbHot); } else m+=vec3(1.,.20,.025)*uOrbHot*exp(-sqrt(max(-h,0.))*.32)*.5; }
  vec3 h=normalize(uS-d); vec2 z=h.xz/h.y+s; float G=exp(-dot(z,z)/(2.*v))/(6.2832*v);
  float crest=smoothstep(-.12,.30,w.a)*pow(max(dot(normalize(vec3(d.x,0.,d.z)),normalize(vec3(uS.x,0.,uS.z))),0.),4.);
  vec3 body=vec3(.0125,.0052,.0032)+vec3(.105,.026,.0055)*crest;
  // Stones that still burn under the surface.
  for(int i=0;i<5;i++) if(uDeep[i].w>.01){ vec3 e=P-uDeep[i].xyz; float k=dot(e,e); body+=(vec3(1.,.175,.020)*3.4/(1.+k*.040)+vec3(1.,.40,.10)*5./(1.+k*.24))*uDeep[i].w*(.75+.5*(s.x+s.y)); }
  vec3 c=m*F+body*(1.-F)+min(vec3(1.,.42,.14)*G*F*.0065/max(cv,.10),vec3(7.))+vec3(1.,.62,.40)*uFlash*F*.5;
  float fn=vn(p*.9+uTime*.2)*.5+vn(p*2.7-uTime*.3)*.3+vn(p*7.1)*.2; float fo=smoothstep(.45,.85,foam*(1.1)-(1.-fn)*.62); c=mix(c,vec3(.50,.185,.070)*(.6+.6*fn),clamp(fo,0.,1.)*.85);
  return mix(c,dome(normalize(vec3(d.x,.004,d.z))),1.-exp(-t*.0016)); }`;

/** The roof of the cave is open towards the sun. */
const HOLE = `${NOISE}uniform vec3 uS; uniform float uShell; void hole(vec3 p){ if(uShell<.5) return; vec3 d=normalize(p); if(dot(d,uS)>.978+(vn(d.xz*11.)-.5)*.026+(vn(d.xz*37.)-.5)*.009) discard; }`;

/** Broken stone from three sides: tilt of the surface, and its height. */
const STONE = /* glsl */ `
uniform sampler2D tG;
const mat3 TA=mat3(.584,.735,-.343,-.798,.419,-.434,-.175,.527,.832), TB=mat3(-.464,.520,.717,-.852,-.471,-.227,.219,-.713,.666);
vec4 chips(mat3 M,vec3 p,vec3 n,float s,float o){ vec3 q=M*p*s+o, w=abs(M*n); w*=w; w*=w; w/=w.x+w.y+w.z; vec3 a=texture2D(tG,q.zy).xyz, b=texture2D(tG,q.xz).xyz, c=texture2D(tG,q.xy).xyz; vec2 x=a.xy*2.-1., y=b.xy*2.-1., z=c.xy*2.-1.; return vec4((vec3(0.,x.y,x.x)*w.x+vec3(y.x,0.,y.y)*w.y+vec3(z.x,z.y,0.)*w.z)*M,a.z*w.x+b.z*w.y+c.z*w.z); }
float ggx(vec3 n,vec3 v,vec3 l,float r,float f0){ vec3 h=normalize(l+v); float a=r*r, nh=max(dot(n,h),0.), d=nh*nh*(a*a-1.)+1., nl=max(dot(n,l),0.), nv=max(dot(n,v),.05), k=a*.5+.06; return nl*a*a/(12.566*d*d)/((nl*(1.-k)+k)*(nv*(1.-k)+k))*(f0+(1.-f0)*pow(1.-max(dot(h,l),0.),5.))*3.14; }
`;

export class Flight implements Chapter {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(42, 1, 0.08, 4000);
  readonly fov = 42;
  /** One picture of every part, drawn behind the splash. */
  readonly shots = [1.2, 2.8, 4.6, 5.3, 6.5, 7.5, 8.9].map((s) => s / (LENGTH.expertise + 1));
  /** The next scene, for the last picture. */
  next: Cradle | null = null;
  private u;
  private plasma: Plasma;
  private pieces: { mesh: Mesh; c: Vector3; to: Vector3; axis: Vector3; speed: number; spin: number; drag: number; reach: number; push: Vector3; pushed: Vector3; melt: number }[] = [];
  private stones: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private seeds: { at: Vector3; to: Vector3; axis: Vector3; spin: number; speed: number; size: number; loose: number; phase: number }[] = [];
  private sparks: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private bolt: Mesh<BufferGeometry, ShaderMaterial>;
  private drops: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private veil: Mesh<BufferGeometry, ShaderMaterial>;
  private geode: Geode;
  private titles: Titles;
  /** Everything that has a distance and throws a shadow, with the plain shaders for the two. */
  private solids: { mesh: Mesh; own: Material; far: Material; cast: Material }[] = [];
  private thrown: { to: Vector3; axis: Vector3; at: Vector3; spin: number; speed: number; size: number }[] = [];
  private phase = 0;
  private pull = 0;
  private pullV = 0;
  private rip = 0;
  private last = new Vector3(1e3, 0, 0);
  private baseUp = new Vector3();
  private spin = new Quaternion();
  private look = new Vector3();
  private euler = new Euler();
  private sunAt = new Vector3();
  private back: Mesh;
  private shadow: WebGLRenderTarget;
  private sunlens = new OrthographicCamera(-CAST, CAST, CAST, -CAST, 1, 110);
  private at = 0;
  private fresh = true;
  private flow = 0;
  private drift = new Vector3();
  private bend = new Vector2();
  private flare = 0;
  private flash = 0;
  private wait = 1.5;
  private strikes = 0;
  private held = false;
  private rand = rng(41);
  private key = new Array<number>(lane).fill(0);
  private theta = new Float32Array(5);
  private a = new Vector3();
  private b = new Vector3();
  private c = new Vector3();
  private d = new Vector3();
  private q = new Quaternion();
  private m = new Matrix4();
  private one = new Vector3(1, 1, 1);
  private sky = new Color(9999, 9999, 9999);

  constructor(private ctx: Ctx, private ocean: Ocean, model: Piece[]) {
    const low = ctx.tier === "low";
    const side = low ? 768 : 1536;
    const depth = new DepthTexture(side, side, UnsignedIntType);
    depth.compareFunction = LessEqualCompare;
    depth.minFilter = depth.magFilter = LinearFilter;
    this.shadow = new WebGLRenderTarget(side, side, { depthTexture: depth });
    this.sunlens.position.copy(SUN).multiplyScalar(55);
    this.sunlens.lookAt(0, 0, 0);
    this.sunlens.updateMatrixWorld();
    const { camera } = this;
    const u = (this.u = {
      uS: { value: SUN }, uTime: { value: 0 }, uEye: { value: camera.position }, uInv: { value: camera.projectionMatrixInverse }, uCam: { value: camera.matrixWorld },
      tCast: { value: depth }, uCastM: { value: new Matrix4().multiplyMatrices(this.sunlens.projectionMatrix, this.sunlens.matrixWorldInverse) }, tG: { value: ctx.textures.rock_g },
      uDrift: { value: this.drift }, uFlow: { value: 0 }, uBend: { value: this.bend }, uDeck: { value: -60 }, uCloud: { value: 1 },
      uB: { value: Array.from({ length: BODIES }, () => new Vector4()) }, uHot: { value: new Float32Array(BODIES) }, uFire: { value: 1 }, uShaft: { value: 0 }, uCore: { value: 0 }, uSwirl: { value: 0 },
      uBolt: { value: new Vector3(0, -80, -60) }, uFlash: { value: 0 }, uHeat: { value: 1 }, uSteel: { value: 0 }, tEnv: { value: null as unknown },
      uShell: { value: 0 }, uIn: { value: 0 }, uMelt: { value: 0 }, uC: { value: new Vector3() }, uGlow: { value: 0 }, uHand: { value: new Vector3() }, uAspect: { value: 1 }, uStreak: { value: 1 }, uPx: { value: 0.001 }, uBroken: { value: 0 },
      uWake: { value: 0 }, uSpace: { value: 1 }, uSea: { value: -1e4 }, uMist: { value: 0 }, uWide: { value: 22 }, uUnder: { value: 0 }, uRaw: { value: 0 }, uMotes: { value: 0 }, uVeil: { value: new Vector4() }, uStill: { value: 0 },
      uHit: { value: Array.from({ length: 5 }, () => new Vector4()) }, uDeep: { value: Array.from({ length: 5 }, () => new Vector4()) }, uOrb: { value: Array.from({ length: 5 }, () => new Vector4()) }, uOrbHot: { value: 1 }, uRip: { value: Array.from({ length: 6 }, () => new Vector4(0, 0, 9, 0)) }, tW: ocean.u.tW,
      uLamp: { value: new Vector4() }, uPulse: { value: 0 }, tCave: { value: null as unknown }, tRoom: { value: null as unknown }, uDrop: { value: Array.from({ length: DROPS }, () => new Vector4()) }, uPull: { value: new Vector4(0, 1, 0, 0) }, uBody: { value: 0 }, uBeat: { value: 0 }, uSpike: { value: 0 }, uCrack: { value: 0 },
      uRing: { value: Array.from({ length: 4 }, () => new Vector4(0, 0, 9, 0)) }, tSign: { value: null as unknown }, uSignM: { value: new Matrix4() }, uSign: { value: 0 },
    });
    this.plasma = new Plasma(low, u, true);

    const tri = new BufferGeometry();
    tri.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.back = new Mesh(tri, new ShaderMaterial({
      uniforms: u, depthTest: false, depthWrite: false,
      vertexShader: "varying vec3 vD; uniform mat4 uInv,uCam; void main(){ vec4 q=uInv*vec4(position.xy,1.,1.); vD=(uCam*vec4(q.xyz/q.w,0.)).xyz; gl_Position=vec4(position.xy,1.,1.); }",
      fragmentShader: `varying vec3 vD; uniform float uTime,uIn; ${NOISE}${SKYDOME}${AIRY}${SEA_F}${PLANET}
      void main(){ vec3 d=normalize(vD); if(uSea>-900.&&d.y<-.0004){ float t; vec3 w=water(d,t); gl_FragColor=vec4(airy(w,t),1.); return; }
        vec3 c=dome(d); float k=max(dot(d,uS),0.);
        // Ice clouds very high up, drawn out by the wind.
        if(d.y>.0){ vec2 q=d.xz/(d.y+.16); float n=fbm(vec2(q.x*.9+q.y*.22,q.y*.16)+vec2(0.,uTime*.006)), m=fbm(vec2(q.x*3.1-q.y*.5,q.y*.42)+n*1.7); float s=smoothstep(.44,.86,n*.62+m*.42)*smoothstep(.0,.16,d.y); c+=vec3(1.,.21,.035)*s*(.13+.55*pow(k,5.)); }
        c+=vec3(1.,.62,.36)*smoothstep(.99955,.99975,k)*26.;
        if(uSpace>.002) c=mix(c,space(d),uSpace);
        // From the cave the day outside is only light.
        c+=vec3(1.,.55,.25)*uIn*(3.+9.*smoothstep(.95,1.,k));
        gl_FragColor=vec4(airy(c,9999.),1.); }`,
    }));
    this.back.frustumCulled = false;
    this.back.renderOrder = -10;
    this.scene.add(this.back);

    // Place of a point: rock, or, for the great pieces, on the way to a drop.
    const place = "attribute vec4 aAt,aN,aK; uniform float uMelt; uniform vec3 uC; vec3 place(out vec3 l,out vec3 n){ l=aAt.xyz*32.-16.; vec3 r=l-uC; vec3 s=normalize(r); n=normalize(mix(normalize(aN.xyz),s,uMelt)); return mix(r,s*3.,uMelt); }";
    const lamp = /* glsl */ `uniform highp sampler2DShadow tCast; uniform mat4 uCastM; uniform vec3 uBolt; uniform float uTime,uFire,uFlash,uFlow,uHeat,uBroken;
      const vec3 SUNC=vec3(1.,.47,.20)*5.2;
      float lit(vec3 p,vec3 n){ vec4 q=uCastM*vec4(p+n*.09,1.); vec3 u=q.xyz*.5+.5; if(max(abs(u.x-.5),abs(u.y-.5))>.495) return 1.; u.z-=.0012; float r=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))*6.2832, s=0.; for(int i=0;i<${low ? 4 : 7};i++){ float g=float(i), a=r+g*2.39996, l=sqrt((g+.5)/${low ? "4." : "7."})*.0032; s+=texture(tCast,vec3(u.xy+vec2(cos(a),sin(a))*l,u.z)); } return s/${low ? "4." : "7."}; }`;
    const rock = new ShaderMaterial({
      uniforms: u,
      vertexShader: `${place} varying vec3 vP,vL,vN,vM; varying vec4 vK; void main(){ vec3 l,n; vec3 p=place(l,n); vL=l; vN=n; vK=aK; mat3 R=mat3(modelMatrix); vM=R*n; vec4 w=modelMatrix*vec4(p,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `varying vec3 vP,vL,vN,vM; varying vec4 vK; uniform vec3 uEye; uniform float uMelt,uSteel,uGlow,uWake,uSpace,uSea,uPulse; uniform vec4 uLamp; uniform samplerCube tEnv; uniform mat4 modelMatrix; ${NOISE}${SKYDOME}${FLAME}${AIRY}${STONE}${lamp}${HOLE.replace(NOISE, "").replace("uniform vec3 uS;", "")}
      void main(){ hole(vP); if(vP.y<uSea+.14*sin(vP.x*1.3+uTime)+.10*sin(vP.z*1.9-uTime*1.3)) discard;
        vec3 V=uEye-vP; float dist=length(V); V/=dist; mat3 R=mat3(modelMatrix); vec3 n0=normalize(vN);
        float cr=vK.y*2.55, deep=vK.z*12.75, cave=smoothstep(.2,.45,vK.w)*smoothstep(.85,.6,vK.w), torn=smoothstep(.75,.95,vK.w);
        vec4 a=chips(TA,vL,n0,.085,.13), b=chips(TB,vL,n0,.27,.61); vec3 bump=a.xyz*1.05+b.xyz*1.; float hh=a.w*.5+b.w*.5;
        float near=smoothstep(26.,7.,dist); if(near>.01){ vec4 c=chips(TA,vL.zxy,n0.zxy,.93,.37); bump+=c.yzx*.62*near; hh+=(c.w-.5)*.42*near; }
        float close=smoothstep(7.,2.,dist); if(close>.01){ vec4 c=chips(TB,vL.yzx,n0.yzx,3.1,.21); bump+=c.zxy*.5*close; hh+=(c.w-.5)*.22*close; }
        bump*=1.-uMelt; vec3 n=normalize(R*normalize(n0+bump)), m=normalize(vM);
        float big=vn(vL.xy*.21+vL.z*.17), mid=vn(vL.zy*.74+vL.x*.5+9.), fine=vn(vL.xz*2.3+vL.y*1.7);
        float ao=vK.x; float cav=smoothstep(.2,.68,hh), occ=ao*mix(.35,1.,cav);
        // Black crust that has been molten, iron stains, paler stone where it is broken.
        vec3 al=mix(vec3(.026,.023,.022),vec3(.090,.076,.068),smoothstep(.3,.75,big*.5+cav*.5)); al=mix(al,vec3(.170,.068,.030),smoothstep(.52,.8,mid*.6+big*.4)*.55); al=mix(al,vec3(.17,.135,.11),torn*.65*cav); al*=.6+.7*cav; al*=.8+.4*fine;
        float iron=smoothstep(.70,.92,fine*.5+cav*.5)*(1.-cave); float rough=mix(.86,.56,iron); float f0=mix(.035,.16,iron);
        // Heat: the bow is worn away by the air, molten stone runs back from it in threads; cracks and breaks show what is inside.
        float front=dot(m,vec3(0.,0.,1.)); float bow=smoothstep(.18,1.02,front+.22*(big-.5))*(1.-cave)*(1.-torn);
        float ang=atan(vP.y,vP.x)*9.; float run=vn(vec2(ang*1.1+mid*1.5,(vP.z+uFlow*.22)*.16))*.6+vn(vec2(ang*3.7,(vP.z+uFlow*.34)*.30))*.4;
        float t=bow*(.04+1.05*pow(1.-cav,3.)+.26*run)*uHeat; t+=smoothstep(.60,.88,run)*smoothstep(-.75,.25,front)*(1.-cave)*(1.-torn)*.42*uHeat*(1.-.6*cav);
        float seam=exp(-pow(cr/.15,2.))*(1.-torn)*smoothstep(.25,.6,vn(vL.xy*.42+vL.z*.35)+.15*uBroken); t+=seam*(.86+.2*sin(uTime*1.7+vL.x))*(1.-cave*.3);
        // In the cave lava stands in the hollows and creeps through the veins.
        float vein=1.-abs(vn(vL.xy*.55+vL.zx*.31+vec2(uTime*.02,0.))*2.-1.); float pool=smoothstep(.52,.12,hh+(vn(vL.xz*.33+4.)-.5)*.7); t+=cave*(pow(vein,7.)*.72+pool*.80)*(.8+.2*sin(uTime*.9+vL.z*1.3+vL.x))*(1.+.5*uPulse); t*=uWake;
        // The wall of the great cave is dark: lava only low, round the lake, and in a few thin threads.
        float down=smoothstep(-3.6,-8.6,vP.y+(big-.5)*3.); if(uShell>.5) t*=down*.8+.55*smoothstep(.72,.95,vein)*smoothstep(.62,.8,big+.25*down);
        // A fresh break: white in the middle, crusts of black over it.
        float heart=smoothstep(.3,6.5,deep); float crust=smoothstep(.36,.62,hh*.65+vn(vL.yz*.8+vL.x*.6)*.42); t+=torn*(.24+.86*heart)*mix(1.,.10,crust)*uGlow;
        // Molten all through.
        float film=vn(vL.xy*.9+vec2(uTime*.13,vL.z*.7))*.6+vn(vL.zy*2.1-uTime*.11)*.4; t=mix(t,(.10+.92*smoothstep(.36,.74,film))*(1.-uSteel*1.15),smoothstep(.15,.9,uMelt));
        vec3 E=mix(vec3(.105,.026,.0062),vec3(.040,.017,.014),m.y*.5+.5)*1.5*occ+vec3(.30,.075,.016)*pow(max(-m.y,0.),1.5)*occ;
        float sun=lit(vP,m)*smoothstep(-.02,.2,dot(m,uS)); E+=SUNC*max(dot(n,uS),0.)*sun;
        // The fire round it lights its flanks; it is never still.
        float flick=.75+.5*vn(vec2(vP.z*.22+uFlow*.09,ang*.35)); float open=1.-cave; E+=vec3(1.,.185,.022)*uFire*flick*open*occ*(1.5*pow(max(n.z*.6+.4,0.),2.)+1.15*smoothstep(4.,-8.,vP.z)*(.45+.55*max(dot(n,normalize(vec3(vP.xy,-3.))),0.)));
        E+=cave*vec3(1.,.170,.018)*(.62+.42*max(-n.y,0.))*(.25+.75*ao)*2.5*(.75+.6*uPulse)*(uShell>.5?.20+.75*down+.16*max(-m.y,0.):1.); E+=vec3(1.,.225,.04)*uSpace*(.34*pow(max(-m.y*.75+.25,0.),1.4)+.045);
        if(uLamp.w>.01){ vec3 k=uLamp.xyz-vP; float kd=length(k); E+=vec3(1.,.50,.24)*uLamp.w*max(dot(n,k/kd)*.8+.2,0.)*26./(2.5+kd*kd); }
        E+=torn*vec3(1.,.17,.02)*uGlow*.55*(.3+.7*ao);
        vec3 bl=uBolt-vP; float bd=length(bl); E+=vec3(1.,.72,.55)*uFlash*max(dot(n,bl/bd)*.7+.3,0.)*(5200./(1400.+bd*bd))*open;
        vec3 c=al*E; vec3 F=reflect(-V,n); float fr=f0+(1.-f0)*pow(1.-max(dot(n,V),0.),5.)*(1.-rough*.7);
        c+=SUNC*sun*ggx(n,V,uS,rough,f0)*.8; c+=(dome(F)*open+vec3(1.,.17,.02)*.5*cave)*fr*occ*(1.-rough*.5);
        c+=vec3(1.,.2,.026)*uFire*open*fr*.9*occ*smoothstep(.0,.9,F.z*.5+.3);
        c+=flame(t)*(1.-.45*cav*(1.-uMelt))*.72;
        if(uMelt>.01){ // A drop: skin of liquid metal, then steel.
          vec3 g=normalize(vM+.10*(1.-uSteel)*(vec3(vn(vL.yz*.8+uTime*.3),vn(vL.zx*.8-uTime*.26),vn(vL.xy*.8+uTime*.2))-.5)); vec3 r=reflect(-V,g); float cs=max(dot(g,V),0.); vec3 room=mix(dome(r)*vec3(1.6,1.3,1.2)+SUNC*pow(max(dot(r,uS),0.),260.)*3.,textureCube(tEnv,r).rgb,uSteel); vec3 st=room*mix(vec3(.80,.79,.785),vec3(1.),pow(1.-cs,5.))+flame(t*1.0)*(1.-uSteel); c=mix(c,st,smoothstep(.35,.95,uMelt)); }
        gl_FragColor=vec4(airy(max(c,0.),dist),1.); }`,
    });
    const by = rng(7);
    const each = (r: WebGLRenderer, s: Scene, c: unknown, g: BufferGeometry, m: unknown, i: number) => {
      const o = this.pieces[i];
      const mt = m as ShaderMaterial;
      mt.uniforms.uMelt.value = o.melt;
      mt.uniforms.uShell.value = 0;
      (mt.uniforms.uC.value as Vector3).copy(o.c);
      mt.uniformsNeedUpdate = true;
    };
    model.slice(0, -1).forEach((o, i) => {
      const mesh = new Mesh(o.geo, rock);
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.matrix.makeTranslation(o.c);
      mesh.onBeforeRender = (r, s, c, g, m) => each(r, s as Scene, c, g, m, i);
      this.scene.add(mesh);
      // Thrown outwards from the axis more than along it: the middle opens for the visitor. Small pieces fly faster, and the air holds them back more.
      const to = o.c.clone().multiply(new Vector3(1, 1, 0.75)).normalize();
      const speed = 13 * Math.pow(6 / o.reach, 1.4) * (0.85 + by() * 0.3);
      this.pieces.push({ mesh, c: o.c, to, axis: new Vector3(by() - 0.5, by() - 0.5, by() - 0.5).normalize(), speed, spin: (0.5 + by() * 0.7) * (by() < 0.5 ? -1 : 1), drag: 6 / o.reach, reach: o.reach, push: new Vector3(), pushed: new Vector3(), melt: 0 });
    });
    const deep = `varying vec3 vP; uniform vec3 uEye; uniform float uSea; ${HOLE} void main(){ if(vP.y<uSea) discard; hole(vP); gl_FragColor=vec4(length(vP-uEye)); }`;
    const shut = `varying vec3 vP; ${HOLE} void main(){ hole(vP); gl_FragColor=vec4(1.); }`;
    const pair = (at: string) => [
      new ShaderMaterial({ uniforms: u, side: DoubleSide, vertexShader: `${place} varying vec3 vP; void main(){ vec3 l,n; vec4 w=${at}; vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`, fragmentShader: deep }),
      new ShaderMaterial({ uniforms: u, side: DoubleSide, colorWrite: false, vertexShader: `${place} varying vec3 vP; void main(){ vec3 l,n; vec4 w=${at}; vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`, fragmentShader: shut }),
    ];
    const [far, cast] = pair("modelMatrix*vec4(place(l,n),1.)");
    const [farI, castI] = pair("modelMatrix*instanceMatrix*vec4(position,1.)");
    this.pieces.forEach((o) => this.solids.push({ mesh: o.mesh, own: rock, far, cast }));

    // The cave, with room for the lens on its way.
    const lens: Vector3[] = [];
    for (let i = 0; i <= 90; i++) {
      way(lerp(IN, BREAK - 0.01, i / 90), this.key);
      lens.push(new Vector3(this.key[0], this.key[1], this.key[2]));
    }
    const line = new Line3();
    this.geode = new Geode(u, rock, low, (a, b) => {
      line.set(a, b);
      return Math.min(...lens.map((p) => line.closestPointToPoint(p, true, this.a).distanceTo(p)));
    });
    const { geode } = this;
    geode.shell.onBeforeRender = (r, s, c, g, m) => {
      const mt = m as unknown as ShaderMaterial;
      mt.uniforms.uMelt.value = 0;
      mt.uniforms.uShell.value = 1;
      (mt.uniforms.uC.value as Vector3).set(0, 0, 0);
      mt.uniformsNeedUpdate = true;
    };
    this.solids.push({ mesh: geode.shell, own: rock, far, cast });
    const flat = (r: WebGLRenderer, s: unknown, c: unknown, g: unknown, m: Material) => {
      const mt = m as ShaderMaterial;
      if (mt.uniforms.uShell.value) {
        mt.uniforms.uShell.value = 0;
        mt.uniformsNeedUpdate = true;
      }
    };
    for (const o of [...geode.crystals, geode.shards]) o.onBeforeRender = flat;
    for (const o of [...geode.crystals, geode.shards]) this.solids.push({ mesh: o, own: o.material as Material, far: farI, cast: castI });
    this.scene.add(geode.shell, ...geode.crystals, geode.shards, geode.heart);
    for (let i = 0; i < geode.shardCount; i++) {
      const to = new Vector3(by() - 0.5, by() - 0.5, (by() - 0.5) * 0.8).normalize();
      this.thrown.push({ to, axis: new Vector3(by() - 0.5, by() - 0.5, by() - 0.5).normalize(), at: to.clone().multiplyScalar(2 + by() * 4), spin: 1 + by() * 2, speed: 13 + by() * 26, size: 0.16 + by() * by() * 0.5 });
    }

    // Small stones: a few always fly along, the others come out of the break.
    const pebble = model[model.length - 1].geo;
    const count = low ? 110 : 260;
    const sg = new InstancedBufferGeometry();
    sg.index = pebble.index;
    for (const k of ["aAt", "aN"]) sg.setAttribute(k, pebble.getAttribute(k));
    sg.instanceCount = count;
    for (const k of ["aX", "aY", "aZ"]) {
      const b = new InstancedBufferAttribute(new Float32Array(count * 4), 4);
      b.setUsage(DynamicDrawUsage);
      sg.setAttribute(k, b);
    }
    for (let i = 0; i < count; i++) {
      const loose = i % 7 === 0 ? 1 : 0;
      const a = by() * 6.283;
      const h = by() * 2 - 1;
      const f = Math.sqrt(1 - h * h);
      const to = new Vector3(Math.cos(a) * f, Math.sin(a) * f, h * 0.8);
      const at = loose ? new Vector3(Math.cos(a) * (12 + by() * 9), Math.sin(a) * (11 + by() * 8), -16 - by() * 50) : to.clone().multiplyScalar(2 + by() * 5.5);
      this.seeds.push({ at, to, loose, axis: new Vector3(by() - 0.5, by() - 0.5, by() - 0.5).normalize(), spin: (0.8 + by() * 2.6) * (by() < 0.5 ? -1 : 1), speed: 14 + by() * by() * 34, size: loose ? 0.25 + by() * by() * 1.1 : 0.07 + Math.pow(by(), 3.2) * 1.15, phase: by() * 6.283 });
    }
    this.stones = new Mesh(sg, new ShaderMaterial({
      uniforms: u,
      vertexShader: "attribute vec4 aAt,aN,aX,aY,aZ; varying vec3 vP,vL,vN,vR; varying float vH; void main(){ vec3 l=aAt.xyz*32.-16.; vec4 h=vec4(l,1.); vec3 p=vec3(dot(aX,h),dot(aY,h),dot(aZ,h)); vP=p; vL=l; vR=aN.xyz; float s=length(aX.xyz); vN=vec3(dot(aX.xyz,aN.xyz),dot(aY.xyz,aN.xyz),dot(aZ.xyz,aN.xyz))/max(s,1e-4); vH=fract(aX.w*7.3+aY.w); vL+=vH*9.; gl_Position=s<.001?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(p,1.); }",
      fragmentShader: `varying vec3 vP,vL,vN,vR; varying float vH; uniform vec3 uEye; uniform float uGlow,uWake; ${NOISE}${SKYDOME}${FLAME}${AIRY}${STONE}${lamp}
      void main(){ vec3 V=uEye-vP; float dist=length(V); V/=dist; vec3 n0=normalize(vN); vec4 a=chips(TA,vL,normalize(vR),.55,.2); vec3 n=normalize(n0+a.xyz*.9); float hh=a.w;
        vec3 al=mix(vec3(.04,.034,.03),vec3(.13,.10,.082),hh); vec3 E=mix(vec3(.15,.038,.009),vec3(.05,.021,.017),n.y*.5+.5)+vec3(1.,.47,.20)*5.2*max(dot(n,uS),0.)*lit(vP,n0)+vec3(1.,.185,.022)*uFire*1.3*pow(max(n.z*.5+.5,0.),2.);
        vec3 bl=uBolt-vP; float bd=length(bl); E+=vec3(1.,.72,.55)*uFlash*max(dot(n,bl/bd)*.7+.3,0.)*(5200./(1400.+bd*bd));
        float t=smoothstep(.62,.2,hh)*(.25+.75*vH*vH)*(.35+uGlow)+.45*uFire*pow(max(n0.z,0.),2.)*.6; t*=uWake; vec3 c=al*E+vec3(1.,.47,.2)*3.*ggx(n,V,uS,.55,.06)+flame(t*.8);
        gl_FragColor=vec4(airy(c,dist),1.); }`,
    }));
    this.stones.frustumCulled = false;
    this.scene.add(this.stones);

    // Sparks: threads as long as their way while the shutter is open.
    const N = low ? 420 : 1300;
    const pg = new InstancedBufferGeometry();
    pg.setAttribute("position", new Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
    pg.setIndex([0, 1, 2, 2, 1, 3]);
    const s = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) s.set([by(), by(), by(), by()], i * 4);
    pg.setAttribute("aS", new InstancedBufferAttribute(s, 4));
    pg.instanceCount = N;
    this.sparks = new Mesh(pg, new ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, blending: AdditiveBlending, premultipliedAlpha: true, side: DoubleSide,
      vertexShader: `attribute vec4 aS; uniform float uFlow,uTime,uStreak,uPx,uAspect,uSwirl,uMotes,uShaft; uniform vec2 uBend; uniform vec3 uHand; varying vec2 vQ; varying float vA,vT; ${NOISE}
      vec3 way(float back){ float v=.75+aS.w*.6; float z=mod(aS.z*150.-(uFlow-back)*v,150.); z=z-104.; float r=mix(6.,30.,pow(aS.x,1.7))+max(-z,0.)*.02; float a=aS.y*6.2832+uSwirl*(-z)*.03+.25*sin(z*.05+aS.w*9.); vec2 q=vec2(cos(a),sin(a))*r; q+=vec2(sin(z*.21+aS.x*40.),cos(z*.17+aS.y*40.))*.55; q+=uBend*max(-z,0.)*max(-z,0.)*.0022; return vec3(q,z); }
      void main(){ vec3 a=way(0.), b=way(uStreak); if(abs(a.z-b.z)>60.) b=a+vec3(0.,0.,.01); vec4 A=projectionMatrix*viewMatrix*vec4(a,1.), B=projectionMatrix*viewMatrix*vec4(b,1.); if(min(A.w,B.w)<.3||uShaft>.6){ gl_Position=vec4(2.,2.,2.,1.); return; }
        vec2 h=A.xy/A.w-uHand.xy; h.x*=uAspect; float push=exp(-dot(h,h)*9.)*uHand.z*.16; vec2 o=normalize(h+1e-4)*push/vec2(uAspect,1.); A.xy+=o*A.w; B.xy+=o*B.w;
        vec2 s=(B.xy/B.w-A.xy/A.w)*vec2(uAspect,1.); float l=length(s); vec2 t=l>1e-5?s/l:vec2(1.,0.), m=vec2(-t.y,t.x); float w=(.022+.05*aS.w*aS.w)/A.w*2.4; float thin=max(w,uPx*1.3); vec4 P=position.y<.5?A:B; vec2 k=m*position.x*thin+t*(position.y*2.-1.)*thin; P.xy+=k/vec2(uAspect,1.)*P.w; P.z=min(P.z,P.w*.99999); gl_Position=P;
        vQ=vec2(position.x,position.y); float dim=min(1.,w/thin); vA=dim*dim*smoothstep(-104.,-70.,a.z)*smoothstep(46.,30.,a.z)*smoothstep(.3,2.5,A.w)*(.35+.65*vn(vec2(uTime*3.+aS.x*90.,aS.y*50.)))*uMotes/(1.+l*9.); vT=.45+.55*aS.w; }`,
      fragmentShader: `varying vec2 vQ; varying float vA,vT; ${FLAME} void main(){ float s=exp(-vQ.x*vQ.x*3.2)-.04; gl_FragColor=vec4(flame(vT)*max(s,0.)*smoothstep(0.,.12,vQ.y)*smoothstep(1.,.45,vQ.y)*vA*3.2,0.); }`,
    }));
    this.sparks.frustumCulled = false;
    this.sparks.renderOrder = 6;
    this.scene.add(this.sparks);

    // Lightning: one channel and its twigs, drawn new for every stroke.
    const seg = (BOLT - 1) * (1 + TWIGS * 0.5);
    const bg = new BufferGeometry();
    for (const k of ["aA", "aB"]) bg.setAttribute(k, new BufferAttribute(new Float32Array(seg * 4 * 4), 4).setUsage(DynamicDrawUsage));
    bg.setAttribute("position", new BufferAttribute(new Float32Array(seg * 12).map((_, i) => [-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0][i % 12]), 3));
    bg.setIndex(Array.from({ length: seg }, (_, i) => [0, 1, 2, 2, 1, 3].map((k) => k + i * 4)).flat());
    this.bolt = new Mesh(bg, new ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, blending: AdditiveBlending, premultipliedAlpha: true, side: DoubleSide,
      vertexShader: "attribute vec4 aA,aB; uniform float uAspect,uPx; varying float vX,vW,vD; void main(){ vec4 A=projectionMatrix*viewMatrix*vec4(aA.xyz,1.), B=projectionMatrix*viewMatrix*vec4(aB.xyz,1.); if(min(A.w,B.w)<1.){ gl_Position=vec4(2.,2.,2.,1.); return; } vec2 s=normalize((B.xy/B.w-A.xy/A.w)*vec2(uAspect,1.)+1e-6), m=vec2(-s.y,s.x); vec4 P=position.y<.5?A:B; vW=aA.w; float w=max(2.2*aA.w/P.w,uPx*3.); P.xy+=m*position.x*w/vec2(uAspect,1.)*P.w; vX=position.x; vD=P.w; gl_Position=P; }",
      fragmentShader: `varying float vX,vW,vD; uniform float uFlash; ${AIRY} void main(){ float s=exp(-vX*vX*26.)*1.+exp(-vX*vX*4.)*.10-.0018; float a=volume(vD).a; gl_FragColor=vec4(vec3(1.,.74,.52)*max(s,0.)*uFlash*uFlash*(6.+26.*vW)*(.12+.88*a),0.); }`,
    }));
    this.bolt.frustumCulled = false;
    this.bolt.renderOrder = 5;
    this.bolt.visible = false;
    this.scene.add(this.bolt);

    // Water that flies: every drop on its own arc, as long as its way while the shutter is open.
    const M = low ? 700 : 2400;
    const dg = new InstancedBufferGeometry();
    dg.setAttribute("position", pg.getAttribute("position"));
    dg.setIndex([0, 1, 2, 2, 1, 3]);
    const ds = new Float32Array(M * 4);
    for (let i = 0; i < M; i++) ds.set([by(), by(), by(), i % 5], i * 4);
    dg.setAttribute("aS", new InstancedBufferAttribute(ds, 4));
    dg.instanceCount = M;
    this.drops = new Mesh(dg, new ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, blending: AdditiveBlending, premultipliedAlpha: true, side: DoubleSide,
      vertexShader: `attribute vec4 aS; uniform vec4 uHit[5]; uniform float uSea,uAspect,uPx; uniform vec3 uEye,uS; varying float vX,vA; varying vec2 vQ;
      vec3 arc(vec4 h,float a){ float k=1.-exp(-a*2.7); float g=aS.x*6.2832+aS.z*3.; vec2 e=vec2(cos(g),sin(g)); float jet=step(.72,aS.z); float r=mix((2.6+13.5*k)*(.85+.9*aS.y*k),aS.y*aS.y*7.*k,jet); float T=mix(.55,1.35,aS.y*.5+aS.z*.5); float q=a/T; float y=mix(13.,30.,jet)*(.35+.9*aS.y)*4.*q*(1.-q); return vec3(h.x+e.x*r,uSea+y,h.z+e.y*r); }
      void main(){ vec4 h=uHit[int(aS.w)]; if(h.w<=0.||h.w>1.6){ gl_Position=vec4(2.,2.,2.,1.); return; } vec3 a=arc(h,h.w), b=arc(h,h.w-.012); if(a.y<uSea){ gl_Position=vec4(2.,2.,2.,1.); return; } vec4 A=projectionMatrix*viewMatrix*vec4(a,1.), B=projectionMatrix*viewMatrix*vec4(b,1.); if(min(A.w,B.w)<.5){ gl_Position=vec4(2.,2.,2.,1.); return; }
        vec2 s=(B.xy/B.w-A.xy/A.w)*vec2(uAspect,1.); float l=length(s); vec2 t=l>1e-5?s/l:vec2(1.,0.), m=vec2(-t.y,t.x); float w=(.035+.12*fract(aS.x*37.)*aS.y)/A.w*2.2, thin=max(w,uPx*1.2); vec4 P=position.y<.5?A:B; P.xy+=(m*position.x*thin+t*(position.y*2.-1.)*thin)/vec2(uAspect,1.)*P.w; gl_Position=P; vQ=position.xy;
        float dim=min(1.,w/thin); vA=dim*dim/(1.+l*18.)*smoothstep(1.6,1.1,h.w)*(.35+2.6*pow(max(dot(normalize(a-uEye),uS),0.),4.)+1.2*exp(-(a.y-uSea)*.16)*exp(-h.w*2.)); }`,
      fragmentShader: "varying vec2 vQ; varying float vX,vA; void main(){ float s=exp(-vQ.x*vQ.x*3.2)-.04; gl_FragColor=vec4(vec3(1.,.52,.27)*max(s,0.)*vA*1.6,0.); }",
    }));
    this.drops.frustumCulled = false;
    this.drops.renderOrder = 6;
    this.scene.add(this.drops);

    // Light so strong that nothing else is seen: it hides the way into the cave and out of it.
    this.veil = new Mesh(tri, new ShaderMaterial({
      uniforms: u, transparent: true, depthTest: false, depthWrite: false,
      vertexShader: "varying vec2 v; void main(){ v=position.xy; gl_Position=vec4(position.xy,0.,1.); }",
      fragmentShader: "varying vec2 v; uniform vec4 uVeil; void main(){ float r=dot(v,v)*.5; float a=clamp(uVeil.w*1.9-r*(1.-uVeil.w)*1.5,0.,1.); gl_FragColor=vec4(uVeil.rgb*(1.-.35*r),a*a*(3.-2.*a)); }",
    }));
    this.veil.frustumCulled = false;
    this.veil.renderOrder = 50;
    this.scene.add(this.veil);

    this.titles = new Titles(u, SIGNS, 3, low);
    u.tSign.value = this.titles.mirror.texture;
    this.scene.add(this.titles.group);
  }

  get passes() {
    return Object.values(this.plasma.m);
  }

  enter() {
    this.fresh = true;
  }

  press() {
    this.held = true;
    // A click calls the lightning at once.
    if (this.at > 7 && this.at < 9 && this.wait > 0.25) this.wait = -1;
    return true;
  }
  release() {
    this.held = false;
  }

  /** A stroke between two places: halves the way again and again, each time a little off. */
  private strike(from: Vector3, to: Vector3) {
    const { rand } = this;
    const A = this.bolt.geometry.getAttribute("aA") as BufferAttribute;
    const B = this.bolt.geometry.getAttribute("aB") as BufferAttribute;
    let n = 0;
    const line = (a: Vector3, b: Vector3, count: number, wide: number) => {
      const pts = [a.clone(), b.clone()];
      let off = a.distanceTo(b) * 0.16;
      while (pts.length < count) {
        for (let i = pts.length - 1; i > 0; i--) {
          const m = pts[i].clone().add(pts[i - 1]).multiplyScalar(0.5);
          m.add(this.d.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(off));
          pts.splice(i, 0, m);
        }
        off *= 0.54;
      }
      for (let i = 0; i < count - 1 && n < A.count / 4; i++, n++)
        for (let k = 0; k < 4; k++) {
          const w = wide * (1 - (i / count) * 0.6);
          A.setXYZW(n * 4 + k, pts[i].x, pts[i].y, pts[i].z, w);
          B.setXYZW(n * 4 + k, pts[i + 1].x, pts[i + 1].y, pts[i + 1].z, w);
        }
      return pts;
    };
    const main = line(from, to, BOLT, 1);
    const dir = to.clone().sub(from);
    for (let i = 0; i < TWIGS; i++) {
      const a = main[Math.floor((0.12 + rand() * 0.6) * BOLT)];
      const b = a.clone().addScaledVector(dir, 0.18 + rand() * 0.2).add(new Vector3(rand() - 0.5, (rand() - 0.5) * 0.5, rand() - 0.5).multiplyScalar(dir.length() * 0.42));
      line(a, b, Math.floor(BOLT / 2), 0.28);
    }
    this.bolt.geometry.setDrawRange(0, n * 6);
    A.needsUpdate = B.needsUpdate = true;
  }

  /** Where the lens stands at a place of the story, without hand and breath. */
  private place(s: number, at: Vector3, to: Vector3, up: Vector3) {
    const { key } = this;
    way(s, key);
    at.set(key[0], key[1], key[2]);
    to.set(key[3], key[4], key[5]);
    round(at, key[8]);
    round(to, key[8]);
    up.set(Math.sin(key[8]), Math.cos(key[8]), 0);
    // Tall screens stand further back, except in the narrow places.
    const far = s > IN && s < BREAK ? 0.1 : (1 - ss(2.1, 2.7, s) * ss(BREAK + 0.1, BREAK, s)) * (1 - ss(6.34, 6.6, s) * ss(7.4, 7.1, s));
    this.d.copy(at).sub(to);
    at.addScaledVector(this.d, this.ctx.portrait * 0.42 * far);
  }

  private angle(deg: number, aspect: number) {
    return (Math.atan(Math.tan((deg * Math.PI) / 360) * Math.max(1, Math.min(1.75, 1.05 / aspect))) * 360) / Math.PI;
  }

  private pose = (s: number, out: Pose) => {
    this.place(s, out.at, this.b, this.c);
    this.m.lookAt(out.at, this.b, this.c);
    out.turn.setFromRotationMatrix(this.m).multiply(this.q.setFromAxisAngle(this.d.set(0, 0, 1), this.key[6]));
    out.fov = this.angle(this.key[7], this.ctx.size.x / this.ctx.size.y);
  };

  /** Two strokes of a heart, 0 … 1; `t` in beats. */
  private beat(t: number) {
    const f = t - Math.floor(t);
    return Math.exp(-(((f - 0.12) / 0.07) ** 2)) + 0.62 * Math.exp(-(((f - 0.36) / 0.09) ** 2));
  }

  update(goal: number, dt: number, time: number) {
    const { u, camera: cam, ctx, pieces, geode } = this;
    const { pointer, portrait } = ctx;
    const END = LENGTH.expertise;
    const first = this.fresh;
    this.fresh = false;
    goal *= END + 1;
    // Close behind the scroll both ways; at the two ends without any delay, where the neighbours' pictures must fit.
    this.at = first ? goal : damp(this.at, goal, 7 + 30 * (ss(0.9, 0.2, goal) + ss(END - 0.3, END + 0.2, goal)), dt);
    const s = this.at;
    const cave = s >= IN && s < BREAK;
    const since = Math.max(0, s - BREAK) / 10;
    const broken = ss(0, 0.004, since);
    const calm = ss(BREAK - 0.1, BREAK + 0.2, s) * ss(FALL + 0.3, FALL - 0.2, s);
    const tunnel = ss(3.15, 3.3, s) * (s < IN ? 1 : 0);
    const inside = cave ? 1 : tunnel;
    const wake = ss(1.76, 2.2, s);
    const space = 1 - ss(1.7, 2.3, s);
    const storm = ss(FALL - 0.02, FALL + 0.55, s);
    const end = ss(9.12, 9.94, s);
    const { x: w, y: h } = ctx.size;
    const aspect = w / h;
    // Time itself slows down while the pieces hang in the air.
    const pace = lerp(lerp(0.05, 1, wake), 0.07, calm) * (cave ? 0.2 : 1);
    u.uTime.value = time;
    this.flow += dt * 62 * pace * (1 + this.flare * 0.6);
    u.uFlow.value = this.flow;
    this.drift.z += dt * 46 * lerp(pace, 0.4, end);
    this.drift.y -= dt * 60 * storm * (1 - ss(8, 8.35, s));
    u.uStreak.value = 5.2 * pace;
    this.flare = damp(this.flare, this.held || pointer.down ? 1 : 0, this.held ? 2.5 : 4, dt);
    const own = pointer.active * (1 - inside);
    this.bend.set(damp(this.bend.x, (pointer.x * 0.9 + clamp(pointer.vx * 0.22, -1, 1)) * own + Math.sin(time * 0.31) * 0.22, 2.2, dt), damp(this.bend.y, (pointer.y * 0.8 + clamp(pointer.vy * 0.22, -1, 1)) * own + 0.25 + 1.5 * storm + Math.sin(time * 0.23 + 2) * 0.18, 2.2, dt));
    const wild = clamp(Math.hypot(pointer.vx, pointer.vy) * 0.5 + this.flare);
    u.uHand.value.set(pointer.x, pointer.y, damp(u.uHand.value.z, 0.35 + wild, 5, dt));
    const breath = 1 + 0.10 * Math.sin(time * 2.1) + 0.06 * Math.sin(time * 5.3 + 1);
    const fire = wake * breath * (1 + this.flare * 0.55) * (1 - ss(8.6, 8.95, s));
    u.uFire.value = cave ? 0 : fire;
    u.uMotes.value = Math.max(cave ? 0 : fire, 0.85 * ss(1.5, 0.4, s));
    u.uWake.value = wake;
    u.uIn.value = cave ? 1 : 0;
    u.uSpace.value = space;
    u.uHeat.value = 0.92 + this.flare * 0.5;
    u.uShaft.value = cave ? 0.5 : tunnel;
    u.uSwirl.value = 1.7 * ss(1.4, 0.0, s) + 0.12;
    u.uCore.value = since > 0 ? clamp(ss(0, 0.05, since) * 0.8 + since * 1.4) * (since < 0.13 ? 1 : 0) : 0;
    u.uWide.value = s > BREAK ? 34 : 22;
    u.uGlow.value = broken * lerp(1.15, 0.62, ss(0.0, 0.1, since)) * (1 + 0.35 * this.flare);
    u.uBroken.value = cave ? 0 : ss(2.9, 3.2, s);
    u.uSteel.value = ss(9.3, 9.85, s);
    u.uStill.value = ss(9.3, 10.2, s);
    u.uOrbHot.value = 1 - ss(9.25, 9.75, s);
    // The clouds: far below, then the fall takes everything through them.
    u.uDeck.value = lerp(-64, -50, ss(2, 2.6, s)) + lerp(0, 82, ss(7.02, 7.6, s)) + 62 * ss(7.6, 8.2, s);
    u.uCloud.value = cave ? 0 : ss(1.9, 2.4, s) * lerp(1, 0.16, ss(7.02, 7.3, s) * ss(7.95, 7.7, s));
    const fall = clamp((s - 7.62) / 0.72);
    u.uSea.value = s > 7.62 ? SEA - 430 * Math.pow(1 - fall, 2.2) : -1e4;
    u.uMist.value = ss(8.36, 8.8, s) * (1 - 0.75 * ss(9.4, 10.2, s));

    // The sun: a hand moves it a little while the rock sleeps; in the cave it falls in from above.
    this.sunAt.copy(cave ? SKYLIGHT : SUN);
    if (space > 0 && !cave) this.sunAt.applyAxisAngle(this.d.set(0, 1, 0), -0.28 * pointer.x * space * pointer.active);
    if (this.sunAt.distanceToSquared(u.uS.value) > 1e-9 || first) {
      u.uS.value.copy(this.sunAt);
      this.sunlens.position.copy(this.sunAt).multiplyScalar(55);
      this.sunlens.up.set(0, 0, 1);
      this.sunlens.lookAt(0, 0, 0);
      this.sunlens.updateMatrixWorld();
      u.uCastM.value.multiplyMatrices(this.sunlens.projectionMatrix, this.sunlens.matrixWorldInverse);
    }

    // The break: one blow, then everything hangs; a little drift is always left.
    const tau = since > 0 ? 0.62 * (1 - Math.exp(-since / 0.010)) + since * 3.4 : 0;
    this.a.set(pointer.x, pointer.y, 0.5).unproject(cam).sub(cam.position).normalize();
    const pc = Math.max(0, s - END) / 6;
    const live = s > END - 0.01 && this.next;
    // Asleep it turns, and follows the hand; when the air takes it, it stands as the way over it needs it.
    const free = 1 - ss(1.35, 2, s);
    this.euler.set(-pointer.y * 0.35 * free * pointer.active, (-1.5 + time * 0.0) * free + pointer.x * 0.5 * free * pointer.active + Math.sin(time * 0.14) * 0.12 * free, 0.3 * free);
    this.spin.setFromEuler(this.euler);
    const orbs = u.uOrb.value;
    pieces.forEach((o, i) => {
      const great = i < 5;
      this.b.copy(o.c).addScaledVector(o.to, o.speed * tau);
      const late = tau + Math.max(0, s - FALL) * 0.9;
      this.b.z -= o.drag * (great ? 1.1 : 2.2) * tau * tau + (great ? 0 : late * late * o.drag * 110 * ss(FALL, FALL + 0.5, s));
      this.b.y += broken * 0.35 * Math.sin(time * 0.4 + i * 1.7);
      // The hand pushes away what is near its line of sight; it comes back slowly.
      this.c.copy(this.b).sub(cam.position);
      const k = this.c.dot(this.a);
      this.c.addScaledVector(this.a, -k);
      const l = this.c.length();
      const f = k > 0 ? broken * ss(8.2, 7.9, s) * (1.6 + 2.2 * this.flare) * Math.exp(-(l * l) / 60) * pointer.active : 0;
      o.push.addScaledVector(this.c, (f * 5 * dt) / Math.max(l, 0.5));
      o.push.addScaledVector(o.pushed, -4 * dt).multiplyScalar(Math.exp(-2.6 * dt));
      o.pushed.addScaledVector(o.push, dt * 3);
      const wet = great && s > HIT[i];
      if (great) {
        // Side by side through the storm, then down one after the other.
        const [x, y, z] = FORM[i];
        this.d.set(x + Math.sin(time * 0.31 + i * 2) * 0.8, y + Math.sin(time * 0.43 + i) * 0.9, z + Math.cos(time * 0.27 + i * 3) * 0.8);
        this.b.lerp(this.d, storm);
        const d = clamp((s - 7.92) / (HIT[i] - 7.92));
        if (d > 0) {
          this.b.x = lerp(this.b.x, SPOTS[i][0], d);
          this.b.z = lerp(this.b.z, SPOTS[i][1], d);
          this.b.y = lerp(this.b.y, SEA - 2, d * d);
        }
        if (wet) {
          const th = (this.theta[i] = live ? this.next!.sim.theta[i] : damp(this.theta[i], 0, 6, dt));
          this.c.set(i - 2 + Math.sin(th) * 4, 5 - Math.cos(th) * 4, 0).multiplyScalar(K).add(HOME);
          const home = ss(8.92, 9.34, s);
          const up = ss(9.24 + i * 0.05, 9.76 + i * 0.045, s);
          const sunk = SEA - 4.6 - 2.4 * ss(HIT[i], HIT[i] + 0.25, s) + 1.4 * home;
          this.b.set(lerp(SPOTS[i][0], this.c.x, home), lerp(sunk, this.c.y, up), lerp(SPOTS[i][1], this.c.z, home));
        }
      }
      o.melt = wet ? 1 : 0;
      this.b.add(this.d.copy(o.pushed).multiplyScalar(broken * ss(8.3, 8, s)));
      this.q.setFromAxisAngle(o.axis, o.spin * (tau * 0.9 + Math.max(0, s - FALL) * 2.6) + broken * Math.sin(time * 0.13 + i) * 0.16);
      if (free > 0) {
        this.b.applyQuaternion(this.spin);
        this.q.premultiply(this.spin);
      }
      o.mesh.matrix.compose(this.b, this.q, this.one);
      o.mesh.matrixWorldNeedsUpdate = true;
      o.mesh.visible = !cave && (great || s < 8.2);
      if (great) {
        const burn = broken * ss(HIT[i] + 0.03, HIT[i] - 0.03, s);
        (u.uB.value[i + 1] as Vector4).set(this.b.x, this.b.y, this.b.z, burn * o.reach * 0.62);
        (u.uHot.value as Float32Array)[i + 1] = ss(0.004, 0.03, since) * 0.95;
        const a = s - HIT[i];
        (u.uHit.value[i] as Vector4).set(SPOTS[i][0], SEA, SPOTS[i][1], a > 0 ? a / 1.02 + 0.004 : 0);
        (u.uDeep.value[i] as Vector4).set(this.b.x, this.b.y, this.b.z, wet ? ss(0, 0.08, a) * (1 - ss(9.35, 9.85, s)) : 0);
        orbs[i].set(this.b.x, this.b.y, this.b.z, s > 7.9 ? 3 : 0);
      }
    });
    (u.uB.value[0] as Vector4).set(0, 0, 0, since > 0.03 || cave ? 0 : 9.9);
    (u.uHot.value as Float32Array)[0] = 1 - ss(0.0, 0.03, since);

    const [X, Y, Z] = ["aX", "aY", "aZ"].map((k) => this.stones.geometry.getAttribute(k) as InstancedBufferAttribute);
    this.stones.visible = !cave && s < 8.2;
    if (this.stones.visible) {
      const gone = Math.max(0, s - FALL) / 10;
      this.seeds.forEach((o, i) => {
        let size = o.size;
        if (o.loose) {
          this.b.copy(o.at);
          this.b.y += Math.sin(time * 0.35 + o.phase) * 0.9;
          this.b.x += Math.cos(time * 0.28 + o.phase) * 0.9;
          this.b.z -= gone * 900;
          size *= 1 - inside;
        } else {
          this.b.copy(o.at).addScaledVector(o.to, o.speed * tau);
          this.b.z -= (0.35 / (o.size + 0.12)) * tau * tau * 6 + gone * 1100;
          size *= ss(0.0005, 0.004, since);
        }
        this.q.setFromAxisAngle(o.axis, o.phase + o.spin * (tau * 1.5 + (o.loose ? time * 0.25 * Math.max(pace, 0.2) : time * 0.05)));
        const e = this.m.compose(this.b, this.q, this.d.setScalar(size)).elements;
        X.setXYZW(i, e[0], e[4], e[8], e[12]);
        Y.setXYZW(i, e[1], e[5], e[9], e[13]);
        Z.setXYZW(i, e[2], e[6], e[10], e[14]);
      });
      X.needsUpdate = Y.needsUpdate = Z.needsUpdate = true;
    }

    // Camera.
    this.place(s, cam.position, this.look, this.baseUp);
    const [roll, lens] = [this.key[6], this.key[7]];
    const tight = cave ? 1 : ss(3.1, 3.22, s) * (s < IN ? 1 : 0);
    const free2 = (1 - tight) * (1 - end);
    this.c.copy(cam.position).sub(this.look);
    const reach = Math.min(this.c.length() * 0.07, 2.2) * free2 + tight * (cave ? 0.34 : 0.24);
    const low = s > 8.2 ? ss(8.2, 8.5, s) * (1 - end) : 0;
    this.d.crossVectors(this.c, this.baseUp).normalize();
    const sway = Math.sin(time * 0.37) * (0.35 * free2 + (cave ? 0.1 : 0));
    cam.position.addScaledVector(this.d, -pointer.x * reach + sway * 0.5);
    cam.position.addScaledVector(this.baseUp, (pointer.y * reach * 0.7 + sway) * (1 - low * 0.75));
    if (end > 0) {
      cradleView(pc, time, ctx, this.c, this.d);
      cam.position.lerp(this.c.multiplyScalar(K).add(HOME), end);
      this.look.lerp(this.d.multiplyScalar(K).add(HOME), end);
    }
    cam.up.copy(this.baseUp);
    cam.lookAt(this.look);
    cam.rotateZ(roll * (1 - end));
    // The same lens as the next scene at the end; until then the picture stands in the middle, a little to the right in the open.
    cam.fov = this.angle(lerp(lens, 36, end), aspect);
    cam.aspect = aspect;
    const shift = lerp(lerp(0.5, 0.2, portrait) * ss(6.1, 6.3, s) * ss(7.0, 6.8, s) + lerp(0.95, 0.4, portrait) * ss(7.0, 7.35, s) * ss(8.6, 8.2, s) + lerp(1.2, -0.45, portrait) * ss(0.5, 1.05, s) * ss(2.3, 1.8, s) + lerp(0.62, 0.05, portrait) * ss(4.9, 5.1, s) * ss(5.95, 5.8, s) * (cave ? 1 : 0), 1.05, end);
    cam.setViewOffset(w, h, -w * 0.17 * shift * (1 - portrait), h * 0.17 * shift * portrait, w, h);
    cam.updateMatrixWorld();
    u.uAspect.value = aspect;
    u.uPx.value = 1 / h;
    if (this.next) u.tEnv.value = this.next.cube.renderTarget.texture;

    // The cave. The heart beats before it is seen, faster and faster, and stops.
    geode.show(cave);
    const rush = ss(5.15, 5.8, s);
    this.phase += dt * lerp(0.62, 2.7, rush);
    const dead = ss(5.83, 5.87, s);
    const pulse = cave ? this.beat(this.phase) * ss(3.9, 4.3, s) * (1 - dead) : 0;
    u.uPulse.value = pulse;
    if (cave) {
      this.a.set(pointer.x, pointer.y, 0.5).unproject(cam).sub(cam.position).normalize();
      this.b.copy(cam.position).addScaledVector(this.a, 5.2);
      const lamp = u.uLamp.value as Vector4;
      const k = first ? 1 : 1 - Math.exp(-9 * dt);
      lamp.set(lerp(lamp.x, this.b.x, k), lerp(lamp.y, Math.max(this.b.y, LAKE + 0.8), k), lerp(lamp.z, this.b.z, k), damp(lamp.w, (pointer.active ? 1.35 : 0.5) * (1 + 0.8 * this.flare) * (1 - dead), 5, dt));
      const base = (0.05 + 0.26 * ss(3.8, 4.7, s)) * (1 - dead);
      for (const o of geode.stones) {
        this.c.copy(o.at).sub(cam.position);
        const far = this.c.dot(this.a);
        this.c.addScaledVector(this.a, -far);
        const side = Math.min(this.c.lengthSq(), this.d.copy(o.tip).sub(cam.position).addScaledVector(this.a, -this.d.dot(this.a)).lengthSq());
        const touch = far > 0 ? Math.exp(-side * 0.24) * pointer.active : 0;
        const goal = Math.max(base * (0.5 + 0.5 * Math.sin(o.at.x * 1.7 + o.at.z * 2.3 + time * 0.5)), touch * 1.9 * (1 - dead));
        o.lit = damp(o.lit, goal, goal > o.lit ? 9 : dead ? 14 : 0.55, dt);
        (geode.crystals[o.kind].geometry.getAttribute("aLit") as InstancedBufferAttribute).setX(o.index, o.lit);
      }
      for (const m of geode.crystals) m.geometry.getAttribute("aLit").needsUpdate = true;
      // Drops rise out of the lake and become one; three of them go on circling it.
      let whole = 0;
      const drops = u.uDrop.value;
      const ring = u.uRing.value;
      for (let i = 0; i < DROPS; i++) {
        const from = 4.6 + i * 0.05;
        const t = clamp((s - from) / 0.36);
        const g = i * 2.4 + 0.6;
        const rad = 0.52 + (i % 3) * 0.13;
        const e = t * t * (3 - 2 * t);
        const out = 2.9 - (i % 2) * 1.1;
        drops[i].set(Math.cos(g + e * 2) * out * (1 - e), lerp(LAKE - 1.2, HEART.y, e * (0.35 + 0.65 * t)), Math.sin(g + e * 2) * out * (1 - e), t > 0 && t < 1 ? rad * ss(0, 0.12, t) : 0);
        whole += t * t * t;
        if (i > 3 && t >= 1) {
          const o = ss(5.0, 5.25, s) * (1 - ss(5.68, 5.82, s));
          const a = time * (0.55 + 0.13 * i) + i * 2.1;
          const d = (BEAT + 0.95 + 0.25 * Math.sin(time * 0.7 + i)) * o;
          drops[i].set(HEART.x + Math.cos(a) * d, HEART.y + Math.sin(a * 0.8 + i) * d * 0.45, HEART.z + Math.sin(a) * d, o > 0.02 ? 0.42 : 0);
        }
      }
      u.uBody.value = BEAT * Math.cbrt(whole / DROPS) * (1 - 0.1 * dead);
      u.uBeat.value = pulse - 0.55 * dead;
      // The hand draws the metal towards it, with the swing of something soft.
      this.b.copy(cam.position).addScaledVector(this.a, Math.max(0.5, cam.position.distanceTo(HEART) - BEAT)).sub(HEART);
      const near = Math.exp(-Math.pow(Math.max(0, this.b.length() - BEAT) / 2.2, 2)) * pointer.active * (1 - dead);
      this.pullV += ((near * (0.42 + Math.min(0.5, Math.hypot(pointer.vx, pointer.vy) * 0.25)) - this.pull) * 60 - this.pullV * 5) * dt;
      this.pull += this.pullV * dt;
      const pl = u.uPull.value as Vector4;
      this.c.set(pl.x, pl.y, pl.z).lerp(this.b.normalize(), 1 - Math.exp(-7 * dt)).normalize();
      pl.set(this.c.x, this.c.y, this.c.z, clamp(this.pull, -0.3, 1.1));
      u.uSpike.value = damp(u.uSpike.value, this.flare * 0.9 * (1 - dead), 7, dt) + 0;
      u.uCrack.value = ss(5.86, 5.985, s);
      // Rings on the lake, where the hand passes over it.
      ring.forEach((o) => (o.z += dt));
      if (this.a.y < -0.05) {
        this.c.copy(cam.position).addScaledVector(this.a, (LAKE - cam.position.y) / this.a.y);
        if (this.c.distanceTo(this.last) > 1.4 && this.c.length() < 14 && pointer.active) {
          this.last.copy(this.c);
          ring[this.rip++ % 4].set(this.c.x, this.c.z, 0, 1);
        }
      }
    } else (u.uLamp.value as Vector4).w = 0;

    // Two moments of light that hide a change of place.
    const into = ss(3.3, 3.402, s) * ss(3.58, 3.42, s);
    const out = ss(5.955, 5.997, s) * ss(6.11, 6.004, s);
    if (out > into) u.uVeil.value.set(4.6, 1.9, 0.72, out);
    else u.uVeil.value.set(1.9, 0.36, 0.04, into);
    this.veil.visible = u.uVeil.value.w > 0.001;

    // Splinters of crystal fly with the stones.
    const { shards } = geode;
    shards.visible = since > 0 && s < 8;
    if (shards.visible)
      this.thrown.forEach((o, i) => {
        this.b.copy(o.at).addScaledVector(o.to, o.speed * tau);
        this.b.z -= tau * tau * 3 + Math.max(0, s - FALL) * 90;
        this.q.setFromAxisAngle(o.axis, i + o.spin * (tau * 2 + time * 0.06));
        shards.setMatrixAt(i, this.m.compose(this.b, this.q, this.d.setScalar(o.size * ss(0.0005, 0.005, since))));
      });
    if (shards.visible) shards.instanceMatrix.needsUpdate = true;

    // Rings on the sea.
    const rip = u.uRip.value;
    rip.forEach((o) => (o.z += dt));
    if (s > 8.2 && pointer.active) {
      this.a.set(pointer.x, pointer.y, 0.5).unproject(cam).sub(cam.position).normalize();
      if (this.a.y < -0.01) {
        const t = (u.uSea.value - cam.position.y) / this.a.y;
        this.c.copy(cam.position).addScaledVector(this.a, t);
        if (t < 220 && this.c.distanceTo(this.last) > 2 + t * 0.03) {
          this.last.copy(this.c);
          rip[this.rip++ % 6].set(this.c.x, this.c.z, 0, 1 + Math.min(1.4, Math.hypot(pointer.vx, pointer.vy) * 0.5));
        }
      }
    }
    this.drops.visible = s > HIT[0] && s < HIT[4] + 1.7;
    this.sparks.visible = u.uMotes.value > 0.01;

    // The words that stand in the picture.
    this.titles.update(s, aspect, portrait, 0.34 * shift * (1 - portrait), 0.34 * shift * portrait, cam, this.pose, (i, m) => {
      const un = m.uniforms;
      un.uGlowT.value = i === 1 || i === 4 ? 0.55 * wake : i === 5 ? 0.25 : i === 0 ? 0.12 : 0.3;
      un.uSpark.value = i === 5 ? 0.3 : 0.1;
      un.uCut.value = i === 4 ? 0.11 * (1 - ss(6.3, 6.62, s)) : 0;
    });
    u.uSign.value = cave ? this.titles.mirror.show : 0;
    if (cave) u.uSignM.value.copy(this.titles.mirror.into);

    // Lightning in the clouds, more often when everything falls through them. Holding calls it.
    const among = ss(7.0, 7.4, s) * ss(9.3, 8.9, s);
    this.wait -= dt * (1 + among * 1.6 + this.flare * 2.4) * (1 - inside) * lerp(1, 0.5, calm);
    if (this.wait < 0 && s > 2.3 && s < 9.1 && !cave) {
      const { rand } = this;
      this.wait = 1.6 + rand() * 3.4;
      this.strikes = 1 + Math.floor(rand() * 3);
      this.flash = 1;
      cam.getWorldDirection(this.a);
      this.d.crossVectors(this.a, cam.up).normalize();
      const below = ss(7.9, 8.2, s);
      const far = lerp(lerp(150 + rand() * 90, 70 + rand() * 50, among), 260 + rand() * 160, below);
      this.b.copy(cam.position).addScaledVector(this.a, far).addScaledVector(this.d, (rand() - 0.5) * far * (0.9 + 0.5 * aspect) * (1 - 0.7 * this.flare) + pointer.x * far * 0.55 * pointer.active);
      this.b.y = lerp(lerp(u.uDeck.value - 12, cam.position.y + 10 + rand() * 24, among), 62, below);
      u.uBolt.value.copy(this.b);
      this.c.copy(this.b).add(this.d.multiplyScalar((rand() - 0.5) * 90)).add(this.a.set((rand() - 0.5) * 40, -55 - rand() * 40, (rand() - 0.5) * 40));
      if (below > 0.5) this.c.y = u.uSea.value;
      this.a.copy(this.b);
      this.a.y += 34;
      this.strike(this.a, this.c);
    }
    // A stroke flickers: two or three times through the same channel.
    this.flash = damp(this.flash, 0, 9, dt);
    if (this.strikes > 0 && this.flash < 0.22) {
      this.strikes--;
      this.flash = 0.45 + this.rand() * 0.5;
    }
    u.uFlash.value = this.flash < 0.01 || cave ? 0 : this.flash;
    this.bolt.visible = u.uFlash.value > 0;
  }

  prerender() {
    const r = this.ctx.renderer;
    const { scene, back, stones, sparks, bolt, veil, drops, titles, geode, solids } = this;
    const { heart } = geode;
    const extra = [back, stones, sparks, bolt, veil, drops, titles.group, heart];
    const shown = extra.map((o) => o.visible);
    extra.forEach((o) => (o.visible = false));
    if (this.u.uSea.value > -900) {
      this.ocean.advance(1 / 60);
      this.ocean.pass(r);
    }
    solids.forEach((o) => (o.mesh.material = o.cast));
    r.setRenderTarget(this.shadow);
    r.clear();
    r.render(scene, this.sunlens);
    solids.forEach((o) => (o.mesh.material = o.far));
    r.setRenderTarget(this.plasma.fit(this.ctx.size));
    r.setClearColor(this.sky, 1);
    r.clear();
    r.render(scene, this.camera);
    r.setClearColor(0, 1);
    solids.forEach((o) => (o.mesh.material = o.own));
    extra.forEach((o, i) => (o.visible = shown[i]));
    if (geode.shell.visible) geode.bake(r, scene, [stones, sparks, bolt, veil, drops, titles.group, geode.shards]);
    this.plasma.run(r);
  }

  dispose() {
    this.plasma.dispose();
    this.geode.dispose();
    this.shadow.dispose();
    this.scene.traverse((o) => {
      const m = o as Mesh;
      m.geometry?.dispose();
      (m.material as ShaderMaterial | undefined)?.dispose?.();
    });
  }
}
