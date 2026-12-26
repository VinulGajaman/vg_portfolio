/**
 * Tech Stack: a stone giant, seventy-seven metres from the water to its crown, comes up out of the same sea that the
 * visitor has just left, before the same sun. The water runs off it in free fall. Its eyes open and follow the pointer.
 * Slabs of polished black stone rise before it, with the names of the stack cut into them, one group on each: the
 * scroll takes the visitor from one to the next, and the giant looks where they look. Hold: it breathes in, its cracks
 * and the letters fill with fire; let go and it blows a storm over the sea. Last, the scroll flies into its eye and on
 * to the next section.
 * Lengths in metres, time in seconds, g = 9.81. All that moves without being computed step by step (falls, mist, birds,
 * sparks) is a function of time in the vertex shader.
 */
import {
  AlwaysDepth, BufferAttribute, BufferGeometry, CustomBlending, DepthTexture, DoubleSide, Euler, Float32BufferAttribute, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry, LessEqualCompare, LinearFilter,
  Matrix4, Mesh, OneFactor, OneMinusSrcAlphaFactor, OrthographicCamera, PerspectiveCamera, Points, Scene, ShaderMaterial, SphereGeometry, Vector2, Vector3, Vector4, UnsignedIntType, ZeroFactor, WebGLRenderTarget, type Material, type Object3D,
} from "three";
import type { Chapter, Ctx } from "../types";
import { air, NOISE, Ocean, SEA, SKY, TILE } from "../ocean";
import { Fog } from "../fog";
import { SCREENS } from "../script";
import { SLAB_SEA, Slabs, type SkillSet } from "../slabs";
import { clamp, damp, f, G, lerp, rng, ss } from "../util";

const RAD = Math.PI / 180;
/** Seconds of its past that still run over the sea. */
const RINGS = 40;
/** How far away it stands. */
const FAR = 156;
/** It turns its head about this height, over the collar bones. */
const NECK = 10;
/** Depth at which it waits. */
const SUNK = 84;
/** Middle of the galaxy, metres behind the pupil. */
export const CORE = 36;
/** Screens into the section, in sixths: the slabs rise, the first one is read, how long each takes, and the start of the flight. */
const CALL = 0.28;
const SPEAK = 0.345;
const EACH = 0.581 / 4;
const FLY = 0.94;

export type GiantModel = { mesh: BufferGeometry; falls: Float32Array; eyes: [Vector3, Vector3]; radius: number };

/** Packed by journey-assets/giant/giant.py: differences, byte planes, gzip. */
export async function loadGiant(file: Promise<Response>, rest: () => Promise<void>): Promise<GiantModel> {
  const r = await file;
  if (!r.ok || !r.body) throw new Error(`giant: ${r.status}`);
  const b = await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const [n, m, e] = new Int32Array(b, 0, 4);
  const h = new Float32Array(b, 16, 8);
  const falls = new Float32Array(b, 48, e * 4);
  const raw = new Uint8Array(b, 48 + e * 16);
  const pos = new Int16Array(n * 4);
  const lid = new Int8Array(n * 4);
  const nor = new Int8Array(n * 4);
  for (let k = 0; k < 4; k++) {
    if (k === 2) await rest();
    let [p, l, q] = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const o = k * n + i;
      p += raw[o] | (raw[o + n * 4] << 8);
      l += raw[n * 8 + o];
      q += raw[n * 12 + o];
      pos[i * 4 + k] = p;
      lid[i * 4 + k] = l;
      nor[i * 4 + k] = q;
    }
  }
  const at = n * 16;
  const index = n < 65536 ? new Uint16Array(m) : new Uint32Array(m);
  await rest();
  let v = 0;
  for (let i = 0; i < m; i++) {
    const z = (raw[at + i] | (raw[at + m + i] << 8) | (raw[at + m * 2 + i] << 16) | (raw[at + m * 3 + i] << 24)) >>> 0;
    v += (z >>> 1) ^ -(z & 1);
    index[i] = v;
  }
  const mesh = new BufferGeometry();
  mesh.setAttribute("position", new BufferAttribute(pos, 4));
  mesh.setAttribute("aLid", new BufferAttribute(lid, 4));
  mesh.setAttribute("normal", new BufferAttribute(nor, 4, true));
  // three.js hands over three numbers of these two; the fourth (crack, shade) comes through these names.
  mesh.setAttribute("aRock", mesh.getAttribute("position"));
  mesh.setAttribute("aFace", mesh.getAttribute("normal"));
  mesh.setIndex(new BufferAttribute(index, 1));
  return { mesh, falls, eyes: [new Vector3(h[0], h[1], h[2]), new Vector3(h[3], h[4], h[5])], radius: h[6] };
}

/** Rest pose → world. `Giant.place` below is the same in TypeScript. uTurn: base yaw, head yaw, head pitch. */
const PLACE = /* glsl */ `
uniform vec3 uG,uTurn;
vec3 spin(vec3 v,float k){ float b=uTurn.z*k, a=uTurn.x+uTurn.y*k; v=vec3(v.x,v.y*cos(b)+v.z*sin(b),v.z*cos(b)-v.y*sin(b)); return vec3(v.x*cos(a)+v.z*sin(a),v.y,v.z*cos(a)-v.x*sin(a)); }
float loose(vec3 p){ return smoothstep(-2.,22.,p.y); }
vec3 place(vec3 p){ vec3 o=vec3(0.,${f(NECK)},0.); return spin(p-o,loose(p))+o+uG; }
`;
/** What the giant does to light and air: haze, breath, its own shadow. */
const HAZE = /* glsl */ `
uniform float uFog;
vec3 fog(vec3 c,vec3 d,float t){ return mix(c,vec3(.105,.066,.050)+uSunC*.05*pow(max(dot(d,uS),0.),6.),1.-exp(-t*.02*uFog)); }
vec3 haze(vec3 c,vec3 d,float t){ return fog(mix(c,sky(normalize(vec3(d.x,.012+.35*max(d.y,0.),d.z))),1.-exp(-t*.0012)),d,t); }
/* Rock between this point of the head and the sun: light does not leak through it. */
float through(vec3 p){ vec3 r=vec3(17.5,37.,20.), q=(p-uG-vec3(0.,37.,2.))/r, l=uS/r; float a=dot(l,l), b=dot(q,l)/a, h=b*b-(dot(q,q)-1.)/a; if(h<=0.) return 1.; h=sqrt(h); return smoothstep(9.,1.5,max(h-b,0.)-max(-b-h,0.)); }
/* The sun behind its head. */
float shade(vec3 p){ vec3 r=vec3(20.,41.,24.), q=(p-uG-vec3(0.,37.,2.))/r, l=uS/r; float b=-dot(q,l)/dot(l,l); return b<0.?1.:smoothstep(.86,1.08,length(q+l*b)); }
`;
/** Fog before what is drawn here; four soft taps enlarge the small picture. */
const VEILED = /* glsl */ `
uniform sampler2D tNear,tFar; uniform vec2 uScreen,uSoft; uniform float uVeil;
vec3 veiled(vec3 c,sampler2D t){ if(uVeil<.5) return c; vec2 u=gl_FragCoord.xy/uScreen, e=uSoft*.8, k=vec2(e.x,-e.y); vec4 f=(textureLod(t,u+e,0.)+textureLod(t,u-e,0.)+textureLod(t,u+k,0.)+textureLod(t,u-k,0.))*.25; return c*(1.-f.a)+f.rgb; }
`;
const giantSea = (low: boolean) => /* glsl */ `
uniform float uSwell,uGust,uFront,uChurn,uTop,uAge; uniform float uRing[${RINGS}]; uniform float uPx; uniform sampler2D tMir; uniform mat4 uMirM; float hitT=1e6;
/* How hard the rock moved when the ring that is here now left it: every length of wave travels at its own group speed. */
float ring(float r,float cg){ float a=(r-34.)/cg+uAge; if(a<0.||a>${f(RINGS - 1.01)}) return 0.; int i=int(a); return mix(uRing[i],uRing[i+1],a-float(i))*sqrt(34./max(r,34.)); }
/* Long swell, each length with its own true speed (omega^2 = g k), and the rings: slope x, slope z, height. */
vec3 more(vec2 p){
  vec3 m=vec3(0.); vec2 k; float s,a,c;
  k=vec2(.052,.090); a=.46; s=dot(p,k)-1.0098*uTime; m+=vec3(-k*sin(s),cos(s))*a;
  k=vec2(-.060,.142); a=.27; s=dot(p,k)-1.2298*uTime+2.; m+=vec3(-k*sin(s),cos(s))*a;
  k=vec2(.168,.131); a=.17; s=dot(p,k)-1.4458*uTime+4.; m+=vec3(-k*sin(s),cos(s))*a;
  k=vec2(.110,.330); a=.095; s=dot(p,k)-1.8472*uTime+1.; m+=vec3(-k*sin(s),cos(s))*a;
  k=vec2(-.270,.410); a=.060; s=dot(p,k)-2.1945*uTime+5.; m+=vec3(-k*sin(s),cos(s))*a;
  m*=uSwell;
  if(uTop>.001){ vec2 q=p-uG.xz; float r=length(q); q/=max(r,1.); a=.55*ring(r,3.20); s=r*.24-1.5344*uTime; m+=vec3(-q*.24*sin(s),cos(s))*a; a=.85*ring(r,5.37); s=r*.085-.9131*uTime; m+=vec3(-q*.085*sin(s),cos(s))*a; }
  return m;
}
float around(vec2 p){ return length((p-uG.xz-vec2(0.,3.))/vec2(46.,25.)); }
/* Path of light on the water from one of its eyes: the share of facets that throw it to the lens. */
uniform vec3 uE0,uE1; uniform float uGlow;${SLAB_SEA}
float path(vec3 e,vec3 q,vec3 d,vec2 s,float v){ vec3 l=normalize(e-q), h=normalize(l-d); vec2 a=normalize(e.xz-uEye.xz), z=h.xz/h.y+s*.7; z=vec2(dot(z,vec2(-a.y,a.x))*3.2,dot(z,a)*.75); return exp(-dot(z,z)/(2.*v))/(6.2832*v); }
/* A facet of the water shows what stands in the direction it reflects: follow that ray to the giant. Waves smear it into a column. */
vec3 mirrored(vec3 r,vec2 p,vec2 s,float sg,float t){
  // What is this tall is mirrored by the long waves; ripples only fray its edges.
  vec3 d=normalize(vec3(p.x,0.,p.y)-uEye), n=normalize(vec3(-s.x*.42,1.,-s.y*.42)), r0=r; r=reflect(d,normalize(n-d*max(dot(n,d)+.015,0.))); r.y=abs(r.y)+sg*.16;
  float z=uG.z+16.; vec4 c=vec4(0.); float near=max(z-p.y,-400.);
  if(r.z<-.05&&p.y>z) for(int i=0;i<6;i++){ float j=(float(i)-2.2)*.42; vec3 q=vec3(r.x+j*sg*.10,max(abs(r.y)+j*sg*.9,.004),r.z); vec4 m=uMirM*vec4(p.x+q.x*near/q.z,q.y*near/q.z,z,1.); vec2 u=m.xy/m.w; c+=textureLod(tMir,u,0.)*smoothstep(.5,.36,abs(u.x-.5))*step(abs(u.y-.5),.5); }
  c/=6.; vec3 q=vec3(p.x,0.,p.y); float v=sg*sg+.0035; vec3 w=vec3(p.x+r.x*near/min(r.z,-.05),abs(r.y)*near/min(r.z,-.05),z+12.); vec4 h=uView*vec4(w,1.); vec2 k=h.xy/h.w*.5+.5; vec4 F=uVeil>.5&&r.z<-.05&&p.y>z?textureLod(tFar,clamp(k,0.,1.),0.)*smoothstep(.5,.44,abs(k.x-.5))*smoothstep(1.,.9,k.y):vec4(0.);
  vec3 o=(sky(r0)*(1.-c.a*.94)+c.rgb*1.5)*(1.-F.a)+F.rgb+vec3(1.,.225,.030)*uGlow*uSwell*min(path(uE0,q,d,s,v)+path(uE1,q,d,s,v),60.)*.095;
  if(uSlabs>.5){ vec4 S=slabs(r,p,sg); o=o*(1.-S.a)+S.rgb*1.15; } return o;
}
void froth(inout vec3 c,vec2 p,float t){
  float e=around(p), k=uChurn*smoothstep(1.75,.96,e); float g=uGust*smoothstep(uFront+14.,uFront-30.,length(p-uG.xz)); k=max(k,g*.30); /* The side of a slab that one sees lies in its own shadow; there the foam is fine and dim. */ float lee=0.; if(uSlabs>.5){ vec2 b=beside(p); lee=1.-smoothstep(.2,2.6,b.x); k=max(k,smoothstep(.35+1.9*b.y,.0,b.x)*(.25+.7*b.y)); } if(k<.004) return;
  float px=t*uPx*6.; float n=mix(vn(p*.42+uTime*.13)*.55+vn(p*1.5-uTime*.21)*.30+vn(p*5.1)*.15,.5,smoothstep(.4,3.,px)); if(lee>.01) n=mix(n,n*.45+(vn(p*vec2(9.,13.)+uTime*.3)*.55+vn(p*27.)*.45)*.55,lee*(1.-smoothstep(.4,3.,px))); float o=smoothstep(.62-.42*k,.80-.22*k,n)*min(1.,k*1.5);
  c=mix(c,vec3(.085,.066,.056)+uSunC*vec3(.20,.105,.055)*shade(vec3(p.x,0.,p.y))*(1.-lee),o*.85*(1.-.62*lee));
}
float lod(float t,float h,float T);
float level(vec2 p,float t){ return textureLod(tW,p/${f(TILE)},lod(t,max(uEye.y,.05),${f(TILE)})*.6).a*.8*exp(-t*.012)+more(p).z; }
#define TOP (.42+uSwell*1.06+uTop)
#define WALK ${low ? 26 : 40}
#define STEP(t,g,d) t+=max(g/(.42-d.y)*.95,t*${low ? ".105" : ".062"}+.04);
#define REFINE(a,b,t,ga,gb) for(int k=0;k<3;k++){ vec3 q=e+d*t; float gm=q.y-level(q.xz,t); if(gm<0.){ b=t; gb=gm; } else { a=t; ga=gm; } t=mix(a,b,clamp(ga/max(ga-gb,1e-5),.1,.9)); }
#define MORE_H(p,t) more(p).z
#define MORE_S(p,t,s) { s+=more(p).xy; float g=uGust*smoothstep(uFront+14.,uFront-30.,length(p-uG.xz)); s+=(textureLod(tW,(p.yx*3.1+uTime*2.3)/${f(TILE)},lod(t,hy,${f(TILE / 3.1)})).rg)*1.2*g; }
#define MIRROR(r,p,s,sg,t) mirrored(r,p,s,sg,t)
#define SHADE(p) mix(1.,shade(vec3(p.x,0.,p.y)),min(uSwell*4.,1.))
#define FOAM(c,p,t,s) froth(c,p,t);
#define HIT(t) hitT=t;
#define VEIL mix(.0045,.0013,uSwell)
#define SOFT sqrt(uSwell)*1.5
`;
/** The dark behind the pupil. d in the frame of the flight: right, up, forward. */
export const VOID = /* glsl */ `
uniform mat3 uIn;
vec3 inner(vec3 w){ vec3 d=w*uIn; vec2 q=d.xy/max(.25,d.z+.6); float a=vn(q*2.3+uTime*.02), b=vn(q*mat2(1.6,1.2,-1.2,1.6)*2.6-uTime*.03+a*2.); float n=a*.6+b*.4; float band=exp(-pow((q.y-q.x*.32)*2.6+(a-.5)*.7,2.)); return vec3(.0065,.0055,.0058)+vec3(.075,.0185,.0035)*n*n*n*band*2.2+vec3(.018,.006,.003)*n*n; }
`;

/** Rest pose of a point, lids included. */
const BODY = /* glsl */ `attribute vec4 aRock,aLid,aFace; uniform float uShut; ${PLACE} vec3 body(out vec3 l){ l=aLid.xyz/32.; return aRock.xyz/256.+l*uShut; }`;
/** Direction of the soft light from the clouds: from the left and above, along the face, so that all relief throws shadows. */
const KEY = new Vector3(-0.8, 0.46, 0.4).normalize();
/** Half the size of the shadow picture, metres. */
const CAST = 52;
const turned = (a: number, b: number, c: number) => {
  const e = new Matrix4().makeRotationFromEuler(new Euler(a, b, c)).elements;
  return `mat3(${[e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10]].map(f).join(",")})`;
};
/** Broken stone from three sides. Gives the tilt of the surface and its height. */
const STONE = /* glsl */ `
uniform sampler2D tG;
#define TURN_A ${turned(0.5, 0.35, 0.9)}
#define TURN_B ${turned(-0.4, 0.8, 2.3)}
vec4 chips(mat3 M,vec3 p,vec3 n,float s,float o){ vec3 q=M*p*s+o, w=abs(M*n); w*=w; w*=w; w/=w.x+w.y+w.z; vec3 a=texture2D(tG,q.zy).xyz, b=texture2D(tG,q.xz).xyz, c=texture2D(tG,q.xy).xyz; vec2 x=a.xy*2.-1., y=b.xy*2.-1., z=c.xy*2.-1.; return vec4((vec3(0.,x.y,x.x)*w.x+vec3(y.x,0.,y.y)*w.y+vec3(z.x,z.y,0.)*w.z)*M,a.z*w.x+b.z*w.y+c.z*w.z); }
`;
/** Share of the clouds' light that reaches a point; their size makes the edge of a shadow soft. */
const SHADOW = (low: boolean) => /* glsl */ `
uniform sampler2DShadow tCast; uniform mat4 uCastM; uniform vec3 uKey;
const vec3 KEYC=vec3(2.45,1.52,1.02);
float lit2(vec3 p,vec3 m){ vec4 q=uCastM*vec4(p-uG+m*.30,1.); vec3 u=q.xyz*.5+.5; u.z-=.0016; float r=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))*6.2832, s=0.; for(int i=0;i<${low ? 4 : 8};i++){ float g=float(i), a=r+g*2.39996, l=sqrt((g+.5)/${low ? "4." : "8."})*.0085; s+=texture(tCast,vec3(u.xy+vec2(cos(a),sin(a))*l,u.z)); } return s/${low ? "4." : "8."}; }
`;

const OVER = { transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor } as const;

/** Where the visitor stands to read a stone: each has a move of its own. Metres and degrees; h over the usual height, yaw to the left; right: the stone stands on the right. */
type Stand = { x: number; z: number; yaw: number; h: number; pitch: number; roll: number; right?: boolean };
/** Along the water; over the top and down; round to the other side; low over the waves, looking up. */
const TOUR: Stand[] = [
  { x: 0, z: -9, yaw: 0, h: 0, pitch: 9.4, roll: 0 },
  { x: 7, z: -16, yaw: 0, h: 4.1, pitch: 4, roll: 0 },
  { x: 14, z: -26, yaw: -22, h: 0.4, pitch: 9, roll: 0, right: true },
  { x: 13, z: -42, yaw: 2.6, h: -1.1, pitch: 13.5, roll: 1.5 },
];
const WAYS = ["x", "z", "yaw", "h", "pitch", "roll"] as const;
/** What the way to the next one adds in its middle. */
const PATH: Omit<Stand, "right">[] = [
  { x: 1, z: 1.5, yaw: 1, h: 1.4, pitch: -2, roll: 0 },
  { x: 3, z: 1.5, yaw: -3, h: 0.5, pitch: -0.5, roll: 1 },
  { x: -1.5, z: 0, yaw: 2, h: 1, pitch: -1, roll: -1 },
];

export class Giant implements Chapter {
  /** Beats of the heart so far, given by the tale. */
  beats = 0;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(38, 1, 0.3, 900);
  readonly fov = 38;
  held = false;
  /** Air in its chest, 0…1, and the blow that follows. */
  lungs = 0;
  blow = 0;
  blows = 0;
  /** 0 shut … 1 open. */
  open = 0;
  /** Direction of its eyes. */
  readonly gaze = new Vector3(0, 0, 1);
  /** The camera is behind the pupil. */
  inside = false;
  hand = 0;
  private u;
  private back: Mesh<BufferGeometry, ShaderMaterial>;
  private rock: Mesh<BufferGeometry, ShaderMaterial>;
  private balls: Mesh<SphereGeometry, ShaderMaterial>[] = [];
  private falls: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  /** The air round it: its breath, the steam at its feet, the fog on the water. */
  private fog: Fog;
  private haze = 1;
  private stale = true;
  private step = 0;
  /** How hard the rock has been moving, second by second: the rings carry it outwards. */
  private rings = new Float32Array(RINGS);
  private age = 0;
  private birds: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private dark: Mesh<BufferGeometry, ShaderMaterial>;
  private sparks: Points<BufferGeometry, ShaderMaterial>;
  /** The whole giant as the water sees it, from water to crown. */
  private mirror: WebGLRenderTarget;
  /** Its own shadow, as the lit clouds see it. */
  private shadow: WebGLRenderTarget;
  private caster = new Scene();
  private sunlens = new OrthographicCamera(-CAST, CAST, CAST, -CAST, 10, 160);
  private seer = new PerspectiveCamera(40, 1.15, 1, 900);
  private seen = new Matrix4();
  private rand = rng(77);
  private rise = -SUNK;
  private speed = 0;
  private wet = 0;
  private gust = 0;
  private front = 0;
  /** Enough air for a storm. */
  private full = false;
  private blink = 0;
  private nextBlink = 4;
  /** Height of the sea as the lens feels it. */
  private swim = 0;
  /** Where it is on its tour. */
  private lane = { x: 0, z: 0, yaw: 0, h: 0, pitch: 0, roll: 0 };
  /** How much it is going under, and what is left of its smoke. */
  private ebb = 0;
  private smoke = 0;
  /** The visitor has scrolled back past its scene. */
  hurry = false;
  private fresh = true;
  readonly slabs: Slabs;
  /** The point of the world where this scene begins: the lens of the scene before ends there. */
  readonly base = new Vector3();
  /** Slab that is read, 0…6, and how far the visitor is among them. */
  private slab = 0;
  private read = 0;
  /** It has seen the visitor to the slabs with one breath of its own. */
  private called = false;
  private auto = false;
  /** Seconds for which it still looks at the slab that has just come. */
  private regard = 0;
  private push = 0;
  private burst = 0;
  private v = new Vector3();
  private w = new Vector3();
  private aim = new Vector3();
  private from = new Vector3();
  private eye = new Vector3();
  private aside = new Vector3();
  private ahead = new Vector3(0, 0, -1);
  private side = new Vector3(1, 0, 0);
  private up = new Vector3(0, 1, 0);

  constructor(private ctx: Ctx, private ocean: Ocean, private model: GiantModel, groups: SkillSet[]) {
    const low = ctx.tier === "low";
    this.mirror = new WebGLRenderTarget(low ? 230 : 460, low ? 200 : 400, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter });
    const side = low ? 640 : 1280;
    const depth = new DepthTexture(side, side, UnsignedIntType);
    depth.compareFunction = LessEqualCompare;
    depth.minFilter = depth.magFilter = LinearFilter;
    this.shadow = new WebGLRenderTarget(side, side, { depthTexture: depth });
    const u = (this.u = {
      ...ocean.u,
      uEye: { value: this.camera.position }, uInv: { value: new Matrix4() }, uCam: { value: new Matrix4() }, uClip: { value: new Vector2(this.camera.near, this.camera.far) },
      uG: { value: new Vector3(0, -SUNK, -FAR) }, uTurn: { value: new Vector3() }, uFog: { value: 0 }, uSwell: { value: 0 }, uTop: { value: 0 }, uAge: { value: 0 }, uRing: { value: this.rings }, uGust: { value: 0 }, uFront: { value: 0 }, uChurn: { value: 0 },
      tMir: { value: this.mirror.texture }, uMirM: { value: this.seen }, uShut: { value: 1 }, uPour: { value: 0 }, uHeat: { value: 0 }, uHeart: { value: new Vector2() }, uGlow: { value: 0 }, uE0: { value: new Vector3() }, uE1: { value: new Vector3() },
      uDeep: { value: 0 }, uVeil: { value: 0 }, tNear: { value: null as unknown }, tFar: { value: null as unknown }, uScreen: { value: new Vector2(1, 1) }, uSoft: { value: new Vector2(1, 1) }, uView: { value: new Matrix4() },
      tG: { value: ctx.textures.rock_g }, tCast: { value: this.shadow.depthTexture }, uCastM: { value: new Matrix4() }, uKey: { value: KEY }, uGaze: { value: this.gaze }, uPupil: { value: 0.17 }, uIn: { value: null as unknown }, uWind: { value: 0 }, uMouth: { value: new Vector3() }, uOut: { value: new Vector3(0, 0, 1) },
      uHole: { value: new Vector4(0, 0, 0, 1) }, uAspect: { value: 1 }, uCore: { value: 0 }, uBlast: { value: 0 }, uDots: { value: 1000 }, uShow: { value: 0 },
      uO: { value: this.eye }, uBall2: { value: model.radius * 0.975 }, uGale: { value: 0 },
    });
    const basis = (this.basis = new Float32Array(9));
    u.uIn.value = basis;

    const tri = new BufferGeometry();
    tri.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const bv = "varying vec3 vd; uniform mat4 uInv,uCam; void main(){ vec4 q=uInv*vec4(position.xy,1.,1.); vd=(uCam*vec4(q.xyz/q.w,0.)).xyz; gl_Position=vec4(position.xy,1.,1.); }";
    const lit = `${NOISE}${SEA}${SKY}${PLACE}${HAZE}`;
    this.slabs = new Slabs(low, groups, u, lit);
    Object.assign(u, this.slabs.sea);
    // The sea writes its true depth: the waves cover and uncover whatever stands in it.
    this.back = new Mesh(tri, new ShaderMaterial({
      depthFunc: AlwaysDepth, side: DoubleSide, uniforms: u, vertexShader: bv,
      fragmentShader: `varying vec3 vd; uniform mat4 uCam; uniform vec2 uClip; ${NOISE}${SEA}${SKY}uniform vec3 uG;${HAZE}${VEILED}${giantSea(low)}${air(low)}
      void main(){ vec3 d=normalize(vd); vec3 c=air(d); float z=hitT*dot(d,-uCam[2].xyz); if(uFog>.001) c=fog(c,d,min(hitT,300.)); c=veiled(c,tFar); gl_FragDepth=hitT>9e5?1.:(1./uClip.x-1./max(z,uClip.x))/(1./uClip.x-1./uClip.y); gl_FragColor=vec4(max(c,0.),1.); }`,
    }));
    this.back.renderOrder = -2;

    this.fog = new Fog(low, u, lit);
    [u.tNear.value, u.tFar.value] = this.fog.textures;
    this.rock = new Mesh(model.mesh, new ShaderMaterial({
      uniforms: u,
      vertexShader: `${BODY} varying vec3 vP,vL,vN; varying vec4 vK; varying float vF;
      void main(){ vec3 l; vec3 p=body(l); vL=p; vN=normal; vF=length(l)*uShut; vK=vec4(aRock.w/4000.,aLid.w/127.,aFace.w,0.); vP=place(p); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      fragmentShader: `varying vec3 vP,vL,vN; varying vec4 vK; varying float vF; uniform float uPour,uHeat,uGlow,uDeep; uniform vec2 uHeart; uniform vec3 uE0,uE1; ${lit}${VEILED}${STONE}
      /* Boom, boom, and a rest: as in liquid.ts. */
      float beat(float k){ k=fract(k); float a=k/.11, b=max(k-.29,0.)/.12; return a*a*exp(2.-2.*a)+.72*b*b*exp(2.-2.*b); }${SHADOW(low)}
      /* Highlight of a rough surface (GGX). */
      float shine(vec3 n,vec3 V,vec3 l,float r){ vec3 h=normalize(l-V); float a=r*r, nh=max(dot(n,h),0.), d=nh*nh*(a*a-1.)+1., nl=max(dot(n,l),0.), nv=max(-dot(n,V),.05), k=a*.5+.06; return nl*a*a/(12.566*d*d)/((nl*(1.-k)+k)*(nv*(1.-k)+k))*(.04+.96*pow(1.-max(dot(h,l),0.),5.)); }
      void main(){
        vec3 V=vP-uEye; float dist=length(V); V/=dist; float k=loose(vL); if(uDeep>.5){ gl_FragColor=vec4(dist); return; }
        vec3 n0=normalize(vN); if(vF>.08){ vec3 g=normalize(cross(dFdx(vL),dFdy(vL))); n0=normalize(mix(n0,g*sign(dot(g,n0)+.2),smoothstep(.1,.9,vF))); }
        // Three sizes of broken stone, each turned another way: nothing repeats in step.
        float near=smoothstep(75.,15.,dist); vec4 a=chips(TURN_A,vL,n0,.047,.13), b=chips(TURN_B,vL,n0,.171,.61); vec3 bump=a.xyz*1.05+b.xyz*.72; float hh=a.w*.55+b.w*.45;
        if(near>.01){ vec4 c=chips(TURN_A,vL.zxy,n0.zxy,.83,.37); bump+=c.yzx*.55*near; hh+=(c.w-.5)*.35*near; }
        vec3 n=normalize(spin(normalize(n0+bump),k)), m=normalize(spin(n0,k));
        float ao=vK.z; ao*=ao; float cav=smoothstep(.12,.62,hh), cr=exp(-pow(vK.x/.30,2.)); float occ=ao*mix(.32,1.,cav)*(1.-.8*cr);
        // Beds of ash and basalt, iron that has run out of them, salt, lichen.
        vec2 rq=vec2(atan(vL.x,vL.z+8.)*24.,vL.y); float big=vn(vL.xy*.085+vL.z*.06), mid=vn(vL.zy*.31+vL.x*.23+9.), bed=vn(vec2(vL.y*.55+big*2.6,rq.x*.02)), fine=vn(vec2(vL.y*2.3+big*7.+mid*1.5,rq.x*.05));
        float streak=vn(vec2(rq.x*1.15+mid*.8,vL.y*.07))*.62+vn(vec2(rq.x*3.7,vL.y*.13+4.))*.38;
        vec3 al=mix(vec3(.052,.049,.047),vec3(.150,.134,.118),smoothstep(.25,.78,bed*.62+big*.38)); al=mix(al,vec3(.205,.182,.156),smoothstep(.62,.84,fine)*.38);
        float rust=smoothstep(.50,.80,mid*.45+streak*.55+cr*.18); al=mix(al,vec3(.165,.066,.027),rust*.62);
        al=mix(al,vec3(.082,.080,.046),smoothstep(.56,.78,vn(vL.xz*.47+vL.y*.19)*.7+hh*.3)*smoothstep(-.05,.55,m.y)*.55);
        al=mix(al,al*.36,smoothstep(.56,.80,streak)*.75);                                                      // where water always runs it is black
        al*=mix(.52,1.28,cav)*(.86+.28*vn(vL.xy*5.3+vL.z*4.1));
        float lime=smoothstep(.72,.93,vn(vec2(rq.x*2.3+3.,vL.y*.055)))*smoothstep(.35,.75,cav)*(1.-vK.y*.5); al=mix(al,vec3(.34,.305,.262),lime*.40);
        // Wet rock: darker and shining, first in the hollows. Weed and salt where the swell reaches.
        float tide=smoothstep(9.,1.,vP.y+3.*streak); float wet=clamp(max(tide,uPour*(.45+.75*streak))+.10+.22*(1.-cav),0.,1.); al*=mix(1.,.44,wet); al=mix(al,vec3(.020,.023,.012),tide*smoothstep(5.,1.,vP.y)*.7);
        float run=vn(vec2(rq.x*3.4,(rq.y+uTime*10.)*.13))*.55+vn(vec2(rq.x*9.1+5.,(rq.y+uTime*14.)*.21))*.45; float way=vn(vec2(rq.x*.42+3.,rq.y*.035)); run=smoothstep(.56,.80,run+.10*uPour)*smoothstep(.62-.42*uPour,.86-.36*uPour,way)*min(1.,uPour*1.6)*(1.-abs(m.y)*.6);
        n=normalize(mix(n,m,run*.55)); float rough=mix(mix(.86,.66,cav),mix(.34,.56,smoothstep(40.,150.,dist)),wet*.85);
        float open=smoothstep(.0,.75,ao)*through(vP), key=lit2(vP,m); vec3 S=normalize(vec3(uS.x,0.,uS.z)); vec3 sun=uSunC*vec3(1.,.55,.30);
        vec3 E=sun*max(dot(n,uS),0.)*smoothstep(-.02,.22,dot(m,uS))*open*mix(.5,1.,cav)*6.5;
        E+=vec3(1.,.34,.11)*pow(max(dot(n,S)*.5+.5,0.),4.)*.46*occ;                                  // the burning horizon behind it
        E+=KEYC*max(dot(n,uKey),0.)*smoothstep(-.05,.25,dot(m,uKey))*key*mix(.45,1.,cav);             // lit clouds on the other side: low, along the rock
        E+=mix(vec3(.140,.092,.070),vec3(.185,.182,.190),n.y*.5+.5)*occ*(1.+.8*al);                   // the rest of the sky
        E+=vec3(.120,.052,.022)*max(-n.y,0.)*occ*smoothstep(50.,0.,vP.y);                              // light off the water
        for(int i=0;i<2;i++){ vec3 l=(i==0?uE0:uE1)-vP; float d=length(l); E+=vec3(1.,.21,.028)*uGlow*max(dot(n,l/d)*.8+.2,0.)*34./(8.+d*d)*smoothstep(3.0,4.6,d+1.)*(.25+.75*occ); }
        vec3 c=al*E;
        float nv=max(-dot(n,V),0.), fr=.04+.96*pow(1.-nv,5.)*(1.-rough*.75); vec3 R=reflect(V,n);
        c+=sky(vec3(R.x,abs(R.y),R.z))*fr*mix(.18,1.,wet)*occ; c+=min(sun*open*shine(n,V,uS,rough)*smoothstep(-.05,.15,dot(m,uS))*3.+KEYC*key*occ*shine(n,V,uKey,rough)*3.1416,vec3(.55,.42,.34));
        c=mix(c,vec3(.105,.082,.072)*occ+KEYC*key*.030+sun*(.05+.60*pow(max(dot(V,uS),0.),4.))*open*.5,run*.34);
        // Its breath fans the fire inside.
        float vein=exp(-pow(vK.x/.20,2.))*smoothstep(.35,.7,vn(vL.xy*.23+vL.z*.2)); c+=vec3(1.,.20,.022)*vein*uHeat*(1.1+.5*sin(uTime*5.+vL.y*.8));
        // The fire that fell into the sea is in it now: with every beat it climbs through the cracks from below.
        if(uHeart.y>.002){ float climb=length(vec3(vL.x*.8,vL.y+34.,vL.z)), go=beat(uHeart.x-climb*.0052), open2=smoothstep(.30,.62,vn(vL.xy*.115+vL.z*.09)); c+=(vec3(1.,.165,.014)*(exp(-pow(vK.x/.62,2.))*.20+exp(-pow(vK.x/.17,2.))*1.25)+vec3(1.,.36,.085)*exp(-pow(vK.x/.08,2.))*.8)*open2*(.16+go)*uHeart.y; }
        gl_FragColor=vec4(max(veiled(haze(c,V,dist),tNear),0.),1.); }`,
    }));
    // What the lit clouds see of it: the picture in which every point of the rock looks up whether it lies in shadow.
    const cast = new Mesh(model.mesh, new ShaderMaterial({ uniforms: u, side: DoubleSide, colorWrite: false, vertexShader: `${BODY} uniform mat4 uCastM; void main(){ vec3 l; vec3 p=body(l); gl_Position=uCastM*vec4(place(p)-uG,1.); }`, fragmentShader: "void main(){ gl_FragColor=vec4(1.); }" }));
    cast.frustumCulled = false;
    this.caster.add(cast);

    // Eyes: black glass over a slow fire.
    const ball = new SphereGeometry(model.radius * 0.975, low ? 40 : 64, low ? 28 : 44);
    for (let i = 0; i < 2; i++) {
      const b = new Mesh(ball, new ShaderMaterial({
        uniforms: u,
        vertexShader: "varying vec3 vP,vN; void main(){ vN=position; vec4 q=modelMatrix*vec4(position,1.); vP=q.xyz; gl_Position=projectionMatrix*viewMatrix*q; }",
        fragmentShader: `varying vec3 vP,vN; uniform vec3 uGaze; uniform float uPupil,uGlow,uHeat; uniform vec3 uKey; ${lit}${VOID}${VEILED}
        void main(){
          vec3 V=vP-uEye; float dist=length(V); V/=dist; vec3 n=normalize(vN), a=normalize(cross(uGaze,vec3(0.,1.,0.))), b=cross(a,uGaze); float o=acos(clamp(dot(n,uGaze),-1.,1.)); vec2 q=vec2(dot(n,a),dot(n,b)); float th=atan(q.y,q.x);
          float I=.56, x=(o-uPupil)/(I-uPupil); vec2 e=normalize(q+1e-5);
          // The fire lies deep under the glass: a second layer, seen through the first, moves behind it.
          vec2 q2=q+vec2(dot(V,a),dot(V,b))*.10; vec2 e2=normalize(q2+1e-5); float o2=length(q2), t=uTime;
          float warp=vn(q*9.+t*.05)*1.6; float f1=vn(e*21.+vec2(o*3.+warp,-o*2.)), f2=vn(e*58.+vec2(warp,o*5.)), f3=vn(e2*11.+vec2(o2*4.-t*.16,t*.09)), pit=smoothstep(.62,.80,vn(q*17.+4.));
          float fibre=pow(f1*.40+f2*.60,1.7)*1.9, coal=smoothstep(.30,.85,f3); float ring=exp(-pow((x-.12-.16*(f3-.5))/.17,2.));
          vec3 iris=mix(vec3(.16,.022,.0030),vec3(.95,.140,.0120),coal)*(.42+.8*fibre)*mix(1.2,.40,smoothstep(.15,1.,x)); iris+=vec3(1.,.205,.022)*(ring*(.50+.62*fibre)+pow(fibre*coal,2.)*.10)*(1.+.8*uHeat); iris*=1.-.75*pit*smoothstep(.1,.4,x); iris*=smoothstep(1.02,.74,x)*smoothstep(-.03,.09,x)*1.55;
          float vein=pow(1.-abs(vn(n.xy*5.+n.z*3.+warp*.3)*2.-1.),14.); vec3 white=vec3(.016,.012,.010)*(.5+vn(n.xy*12.))+vec3(1.,.13,.010)*vein*.16*smoothstep(1.5,1.,x);
          vec3 c=mix(iris,white,smoothstep(.95,1.10,x))*uGlow; c=mix(c,inner(V),smoothstep(.02,-.02,x));
          vec3 R=reflect(V,n); float fr=.04+.96*pow(1.-max(-dot(n,V),0.),5.); c+=(sky(vec3(R.x,abs(R.y),R.z))*fr*1.3+vec3(1.,.62,.40)*pow(max(dot(R,uKey),0.),260.)*1.6)*smoothstep(-.06,.06,x);
          c*=mix(.12,1.,smoothstep(.95,.12,n.y))*mix(.45,1.,smoothstep(-.75,-.25,n.y)); // shadow of the lid
          gl_FragColor=vec4(max(veiled(haze(c,V,dist*.5),tNear),0.),1.); }`,
      }));
      this.balls.push(b);
    }

    // Water leaving the rock: ribbons in free fall. v along the ribbon, u across it.
    const F = model.falls.length / 4;
    const steps = low ? 6 : 10;
    const fg = new InstancedBufferGeometry();
    const fp: number[] = [];
    const fi: number[] = [];
    for (let i = 0; i <= steps; i++) fp.push(-1, i / steps, 0, 1, i / steps, 0);
    for (let i = 0; i < steps; i++) fi.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    fg.setAttribute("position", new Float32BufferAttribute(fp, 3));
    fg.setIndex(fi);
    fg.instanceCount = F;
    fg.setAttribute("iE", new InstancedBufferAttribute(model.falls, 4));
    fg.setAttribute("iS", new InstancedBufferAttribute(new Float32Array(F * 4).map(() => this.rand()), 4));
    this.falls = new Mesh(fg, new ShaderMaterial({
      uniforms: u, side: DoubleSide, ...OVER,
      vertexShader: `attribute vec4 iE,iS; varying vec4 vA; varying vec3 vP; varying float vW,vD; uniform float uPour,uTime,uWind; uniform vec3 uEye,uOut; ${PLACE}
      void main(){ vec3 T=place(iE.xyz); float s=max(T.y,.0)+.4, end=sqrt(2.*s/${f(G)}), t=position.y*end; vec2 h=normalize(T.xz-uG.xz+1e-3); float w=(.35+1.5*iS.x*iS.x)*(.55+.45*uPour)*(1.+t*.55)*smoothstep(-.05,.45,t); vec3 r=normalize(vec3(uEye.z-T.z,0.,T.x-uEye.x));
        vec3 p=T; p.y-=.5*${f(G)}*t*t; p.xz+=h*(.5+1.6*iS.y)*t+uOut.xz*uWind*t*t*3.; p+=r*position.x*w; vA=vec4(position.x,t,iS.z,smoothstep(iS.w*.75,iS.w*.75+.3,uPour)); vW=w; vD=smoothstep(.02,.40,position.y); vP=p; gl_Position=T.y<.6||vA.w<.004?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: `varying vec4 vA; varying vec3 vP; varying float vW,vD; ${lit}${VEILED}
      void main(){ vec3 V=vP-uEye; float dist=length(V); V/=dist; float b=(uTime-vA.y)*2.6+vA.z*50.; float x=vA.x*vW; float n=vn(vec2(x*2.3+vA.z*90.,b))*.6+vn(vec2(x*6.+vA.z*30.,b*2.6))*.4; float th=.30+.10*vA.y; float a=smoothstep(th,th+.34,n*(1.-vA.x*vA.x*.75))*vA.w*vD*exp(-vA.y*.42)*.46; if(a<.003) discard;
        vec3 c=vec3(.135,.106,.094)+uSunC*vec3(1.,.55,.30)*(.05+.75*pow(max(dot(V,uS),0.),5.))*mix(.35,1.,shade(vP)); gl_FragColor=vec4(veiled(haze(c,V,dist),tNear)*a,a); }`,
    }));
    this.falls.renderOrder = 2;

    // Gulls: they give the size away.
    const N = low ? 22 : 46;
    const bg = new InstancedBufferGeometry();
    bg.setAttribute("position", new Float32BufferAttribute([0.35, 0, 0, -0.4, 0, 0, -0.02, 0, 0.52, 0.1, 0, 0.5, -0.3, 0, 1.25, 0.35, 0, 0, -0.4, 0, 0, -0.02, 0, -0.52, 0.1, 0, -0.5, -0.3, 0, -1.25], 3));
    bg.setIndex([0, 1, 2, 0, 2, 3, 3, 2, 4, 5, 6, 7, 5, 7, 8, 8, 7, 9]);
    bg.instanceCount = N;
    bg.setAttribute("iR", new InstancedBufferAttribute(new Float32Array(N * 4).map(() => this.rand()), 4));
    this.birds = new Mesh(bg, new ShaderMaterial({
      uniforms: u, side: DoubleSide,
      vertexShader: `attribute vec4 iR; varying vec3 vP; uniform float uTime,uGale; uniform vec3 uG,uEye;
      vec3 path(float t){ float a=iR.x*6.2832+t*(.13+.07*iR.y)*(iR.w>.3?1.:-1.); float r=30.+24.*iR.z+uGale*26.; return vec3(uG.x+cos(a)*r,46.+34.*iR.y+5.*sin(t*.31+iR.w*30.)+uGale*12.*iR.x,uG.z+6.+sin(a)*r*.8); }
      void main(){ vec3 p=path(uTime), F=normalize(path(uTime+.2)-p), S=normalize(cross(F,vec3(0.,1.,0.))), U=cross(S,F); float glide=smoothstep(-.2,.4,sin(uTime*.5+iR.x*50.)); float b=sin(uTime*(8.+3.*iR.w)+iR.y*40.-abs(position.z)*1.1)*.75*(1.-glide*.85*(1.-min(uGale,1.)))+.12; float z=abs(position.z); vec3 q=F*position.x+S*position.z*cos(b*.8)+U*z*sin(b)*(.6+.4*z); vP=p+q*1.15*smoothstep(22.,48.,distance(p,uEye)); gl_Position=uG.y<-70.?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      fragmentShader: `varying vec3 vP; ${lit} void main(){ vec3 V=vP-uEye; float t=length(V); V/=t; gl_FragColor=vec4(haze(vec3(.016,.012,.011),V,t),1.); }`,
    }));

    // Behind the pupil.
    this.dark = new Mesh(tri, new ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: u, vertexShader: bv, fragmentShader: `varying vec3 vd; uniform float uTime; ${NOISE}${VOID} void main(){ gl_FragColor=vec4(inner(normalize(vd)),1.); }` }));
    this.dark.renderOrder = -1;
    const all = low ? 6000 : 22000;
    const A = new Float32Array(all * 4);
    for (let i = 0; i < all; i++) {
      // Two arms, thinning outwards.
      const r = 1.2 + 19 * Math.pow(this.rand(), 0.72);
      const arm = (Math.floor(this.rand() * 2) * Math.PI) + Math.log(r) * 2.3 + (this.rand() + this.rand() - 1) * 0.75;
      A.set([r, arm, (this.rand() + this.rand() - 1) * (0.5 + 3 / r), this.rand()], i * 4);
    }
    const sg = new BufferGeometry();
    sg.setAttribute("position", new Float32BufferAttribute(new Float32Array(all * 3), 3));
    sg.setAttribute("iA", new BufferAttribute(A, 4));
    this.sparks = new Points(sg, new ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
      vertexShader: `attribute vec4 iA; varying vec4 vC; uniform float uTime,uCore,uBlast,uDots,uShow,uAspect; uniform mat3 uIn; uniform vec3 uO,uEye; uniform float uBall2; uniform vec4 uHole;
      void main(){
        float a=iA.y-uTime*.55/(1.+iA.x*.16), n=fract(iA.w*7.31); vec3 g=vec3(cos(a)*iA.x,iA.z,sin(a)*iA.x); g=vec3(g.x,g.y*.56-g.z*.83,g.y*.83+g.z*.56); vec3 p=vec3(g.x*.94-g.y*.34,g.x*.34+g.y*.94,g.z+${f(CORE)});
        // Breathing in draws everything together; breathing out throws it apart.
        vec3 c=vec3(0.,0.,${f(CORE - 4)}); vec3 o=p-c; float t=uCore*uCore; float sw=t*(3.+3.*iA.w); o.xy=mat2(cos(sw),-sin(sw),sin(sw),cos(sw))*o.xy; p=c+o*(1.-t*(.90+.08*iA.w)); p+=normalize(o+.01)*uBlast*(5.+9.*iA.w);
        vec3 w=uO+uIn*p; vec4 v=viewMatrix*vec4(w,1.); float z=max(-v.z,.01); gl_Position=projectionMatrix*v; float s=.060*(.5+1.5*n*n*n)*uDots/z; float tw=.72+.28*sin(uTime*(2.+5.*iA.w)+iA.w*80.);
        float l=uShow*tw*min(1.,s*s/1.6)*smoothstep(.6,3.,z)*(1.5+1.3*smoothstep(9.,1.5,iA.x))*(1.+.4*uCore); s=clamp(s,1.3,26.); vC=vec4(mix(vec3(1.,.225,.030),vec3(1.,.58,.36),step(.80,iA.w)*.8)*l*1.25,1.); gl_PointSize=s;
        if(uHole.w<.5){ vec2 q=(gl_Position.xy/gl_Position.w-uHole.xy)*vec2(uAspect,1.); vC.rgb*=smoothstep(uHole.z,uHole.z*.86,length(q));
          // Seen through the pupil: as near as the glass of the eye, so that the lids cover them.
          vec3 rd=normalize(w-uEye), oc=uEye-uO; float b=dot(oc,rd), hh=b*b-dot(oc,oc)+uBall2*uBall2; vec4 cz=projectionMatrix*viewMatrix*vec4(uEye+rd*((-b-sqrt(max(hh,0.)))*.997-.02),1.); gl_Position.z=cz.z/cz.w*gl_Position.w; }
        if(-v.z<.5) gl_Position=vec4(2.,2.,2.,1.); }`,
      fragmentShader: "varying vec4 vC; void main(){ vec2 q=gl_PointCoord*2.-1.; float r=dot(q,q); if(r>1.) discard; gl_FragColor=vec4(vC.rgb*(1.-r)*(1.-r)*1.8,0.); }",
    }));
    this.sparks.renderOrder = 5;

    this.scene.add(...this.slabs.meshes, this.back, this.rock, ...this.balls, this.falls, this.birds, this.dark, this.sparks);
    this.scene.traverse((o) => (o.frustumCulled = false));
  }
  private basis: Float32Array;

  /** Deep enough to be out of sight, and the sea quiet again. */
  get gone() {
    return this.rise < -SUNK + 1 && this.u.uTop.value < 0.02;
  }

  press() {
    this.held = true;
    return true;
  }
  release() {
    this.held = false;
  }
  enter() {
    this.held = this.full = false;
    this.lungs = this.blow = this.burst = this.regard = 0;
    this.auto = this.called = false;
    this.fresh = true;
  }

  /** Rest pose → world, for its eyes and mouth (they turn with the whole head). */
  private place = (out: Vector3, x: number, y: number, z: number) => {
    const g = this.u.uG.value;
    const t = this.u.uTurn.value;
    const k = ss(-2, 22, y);
    const [b, a] = [t.z * k, t.x + t.y * k];
    const h = y - NECK;
    const y1 = h * Math.cos(b) + z * Math.sin(b);
    const z1 = z * Math.cos(b) - h * Math.sin(b);
    return out.set(x * Math.cos(a) + z1 * Math.sin(a), y1 + NECK, z1 * Math.cos(a) - x * Math.sin(a)).add(g);
  };

  /** Long swell under the lens, as in the shader. */
  private swell(x: number, z: number, k: number) {
    const t = this.ocean.time;
    return k * (0.46 * Math.cos(0.052 * x + 0.09 * z - 1.0098 * t) + 0.27 * Math.cos(-0.06 * x + 0.142 * z - 1.2298 * t + 2) + 0.17 * Math.cos(0.168 * x + 0.131 * z - 1.4458 * t + 4) + 0.095 * Math.cos(0.11 * x + 0.33 * z - 1.8472 * t + 1) + 0.06 * Math.cos(-0.27 * x + 0.41 * z - 2.1945 * t + 5));
  }

  update(story: number, dt: number, time: number) {
    // Screens since the section came in, in sixths.
    const p = (story * (SCREENS.stack + 1)) / 6;
    const { u, camera: cam, ocean, fog } = this;
    const { pointer, portrait } = this.ctx;
    const t = ocean.advance(dt);
    const first = this.fresh;
    this.fresh = false;
    const near = (a: number, b: number, k: number) => (first ? b : damp(a, b, k, dt));
    this.hand = damp(this.hand, pointer.touch ? (pointer.down ? 1 : 0) : pointer.active, 2, dt);
    ocean.light(portrait);
    u.uTall.value = portrait;
    u.uLift.value = 1;

    // Up out of the sea: tonnes that follow the scroll with a delay.
    const was = this.rise;
    this.rise = near(this.rise, -SUNK * (1 - ss(0.015, 0.27, p)), this.hurry ? 7 : 2.2);
    this.speed = dt > 0 && !first && !this.hurry ? damp(this.speed, Math.abs(this.rise - was) / dt, 3, dt) : 0;
    const up = clamp(1 + this.rise / SUNK);
    const moving = clamp(this.speed / 14) * ss(0.02, 0.12, up);
    this.wet = first ? 0.22 * up : this.wet < moving ? damp(this.wet, moving, 4, dt) : damp(this.wet, 0.22 * up, 0.22, dt);
    u.uPour.value = this.wet;
    // Strong while it wakes; quiet once it speaks.
    u.uHeart.value.set(this.beats % 1, 1 - 0.72 * ss(CALL - 0.03, SPEAK, p));
    if (first) this.rings.fill(0);
    // Newest first; a new entry every second, sliding smoothly in between.
    this.age += dt;
    if (this.age >= 1) {
      this.age %= 1;
      this.rings.copyWithin(1, 0);
      this.rings[0] = this.rings[1];
    }
    this.rings[0] = first ? 0 : damp(this.rings[0], moving, 1.6, dt);
    // Nothing of the giant may be left on the water where the scene before takes over.
    if (p < 0.03) this.rings.forEach((v, i) => (this.rings[i] = v * Math.exp(-dt * (this.hurry ? 14 : 5))));
    u.uAge.value = this.age;
    u.uTop.value = 1.4 * Math.max(...this.rings);
    u.uChurn.value = near(u.uChurn.value, Math.max(moving, 0.24 * ss(0.05, 0.3, up)), moving > u.uChurn.value ? 3 : 0.5);

    u.uG.value.set(this.base.x + lerp(34, 1, portrait), this.rise, this.base.z - FAR);

    // Breath: once by itself, before the slabs come; from then on the visitor's.
    const out = this.inside;
    const go = clamp((p - FLY) / 0.165);
    const awake = first ? p > 0.262 : this.open > 0.5;
    if (p < 0.26) this.called = false;
    if (first && p > SPEAK) this.called = true;
    if (this.held || !awake || out || go > 0) this.auto = false;
    else if (p > CALL && !this.called) this.auto = this.called = true;
    if ((this.held || this.auto) && (awake || out)) {
      this.lungs = Math.min(1, this.lungs + dt / (this.auto ? 1.1 : 1.9));
      this.full = this.lungs > 0.45;
      if (this.lungs >= 1) this.auto = false;
    }
    const hold = this.held || this.auto;
    if (!hold) {
      if (this.full) {
        this.full = false;
        this.blow = 1;
        this.blows++;
        this.front = 20;
        this.burst = out ? 1 : 0;
        this.ctx.emit("impact", 0.9);
      }
      this.lungs = damp(this.lungs, 0, 3, dt);
    }
    this.blow = this.blow < 0.01 ? 0 : this.blow * Math.exp(-dt * 0.62);
    this.burst = this.burst < 0.01 ? 0 : this.burst * Math.exp(-dt * 1.9);
    const idle = Math.sin(t * 0.62);
    const go0 = ss(FLY - 0.02, FLY + 0.03, p);
    const wind = hold && awake ? -0.62 : this.blow > 0.02 ? 0.15 + 1.1 * this.blow : awake ? 0.075 * (idle > 0 ? idle : idle * 0.6) * (1 - go0) : 0;
    u.uWind.value = near(u.uWind.value, wind * (1 - go0), this.blow > 0.9 ? 9 : 2.4);
    u.uHeat.value = near(u.uHeat.value, this.lungs + this.blow * 0.3, 3);
    // The gust runs over the water at the speed of the air.
    this.front += dt * 62;
    const here = this.front > FAR ? this.blow : 0;
    this.gust = near(this.gust, this.blow * 0.95, 4);
    u.uGust.value = this.gust;
    u.uFront.value = this.front;
    u.uFog.value = near(u.uFog.value, here * 0.13, here > 0 ? 3 : 1.2);
    u.uGale.value = near(u.uGale.value, this.blow, 1.6);

    // The camera: exactly where the last scene leaves it, then low over the swell, then into the eye.
    const calm = ss(0.02, 0.2, p);
    u.uSwell.value = calm;
    // Along the slabs: it waits before each, then glides to the next.
    const half = Math.tan((cam.fov * RAD) / 2);
    const frac = clamp((p - SPEAK) / EACH, 0, this.slabs.meshes.length);
    this.read = ss(CALL, SPEAK, p);
    const s = Math.min(this.slabs.meshes.length - 1, Math.floor(frac) + ss(0.2, 1, frac % 1));
    // The lens is heavy: it comes softly after the place where it should be.
    const goal = this.stand(s);
    for (const k of WAYS) this.lane[k] = near(this.lane[k], goal[k], 2.5);
    if (Math.round(s) !== Math.round(this.slab)) this.regard = 2.4;
    this.slab = s;
    this.regard = Math.max(0, this.regard - dt);
    this.slabs.place({ t: s, frac, show: ss(CALL + 0.018, SPEAK + 0.012, p), end: ss(FLY - 0.012, FLY + 0.022, p), portrait, half, aspect: cam.aspect, stop: this.stop, right: (k) => !!TOUR[k].right, dt, first });
    const heading = this.stop(s, this.w, this.lane);
    const [wx, wz] = [this.w.x, -9 * ss(0.05, SPEAK, p) + this.w.z + 9];
    // While it reads, the lens follows the swell only a little.
    const calmer = lerp(1, 0.3, this.read);
    const high = portrait * this.read * Math.max(0, 5 - 0.12 * half * this.slabs.deep(half, cam.aspect, portrait));
    const way = this.lane;
    // On phones the stone stands before the visitor: the moves are there, but smaller.
    const own1 = this.read * lerp(1, 0.4, portrait);
    const sea = ocean.wave(wx, wz) + this.swell(wx, wz, calm);
    // A heavy lens: gliding over the water it follows the long swell, not every wave that it crosses.
    this.swim = near(this.swim, sea, 1.1);
    const height0 = 0.42 + lerp(sea, this.swim, calm) * calmer + 1.9 * calm + high + way.h * own1;
    const over = height0 - sea - 0.42;
    const height = lerp(Math.max(height0, sea + 0.42), sea + 0.42 + (over + Math.sqrt(over * over + 0.12)) / 2, this.read);
    const own = calm * this.hand;
    this.from.set(wx + (pointer.x * 5 - 2) * own * (1 - portrait * 0.6) * lerp(1, 0.2 - 0.1 * portrait, this.read) + Math.sin(t * 0.11) * lerp(3, 0.5 - 0.42 * portrait, this.read) * calm, height, wz + Math.sin(time * 0.23) * 0.15);
    this.look(p, dt, first, go);
    // Every second covers the same share of the way that is left.
    const share = (Math.exp(-4.6 * go * go * (1.6 - 0.6 * go)) - Math.exp(-4.6)) / (1 - Math.exp(-4.6));
    const R = this.model.radius;
    u.uPupil.value = lerp(0.17 + 0.03 * Math.sin(t * 0.9) - 0.03 * this.lungs, 0.5, ss(0.35, 0.95, go));
    const rim = R * 0.975 * Math.cos(u.uPupil.value);
    this.ahead.copy(this.eye).sub(this.from);
    const whole = this.ahead.length();
    this.ahead.divideScalar(whole);
    const left = rim + 0.9 + (whole - rim - 0.9) * share;
    cam.position.copy(this.eye).addScaledVector(this.ahead, -left);
    // Down towards the water first, then up along the face.
    cam.position.y = Math.max(go > 0 ? 1.6 : -9, cam.position.y - 9 * Math.sin(Math.PI * Math.min(1, go * 1.25)) * (1 - ss(0.5, 0.8, go)));
    this.v.copy(this.eye).sub(cam.position);
    const flat = Math.hypot(this.v.x, this.v.z);
    const pitch0 = lerp(lerp(9.4, way.pitch, this.read), 0.5 + (way.pitch - 9.4) * 0.35 * this.read, portrait) * RAD * ss(0.05, 0.26, p) + pointer.y * 0.02 * own;
    const yaw0 = heading - pointer.x * 0.03 * own;
    const turn = ss(0, 0.45, go);
    const [yaw1, pitch1] = [Math.atan2(-this.v.x, -this.v.z), Math.atan2(this.v.y, flat)];
    cam.rotation.set(lerp(pitch0, pitch1, turn), lerp(yaw0, yaw1, turn), (Math.sin(t * 0.37) * 0.008 * calm + way.roll * RAD * own1) * (1 - turn) + Math.sin(go * Math.PI) * 0.1 * (1 - portrait * 0.5), "YXZ");

    // The frame of the world inside: straight on along the flight.
    this.ahead.copy(this.v).normalize();
    this.side.crossVectors(this.ahead, this.w.set(0, 1, 0)).normalize();
    this.up.crossVectors(this.side, this.ahead);
    this.basis.set([this.side.x, this.side.y, this.side.z, this.up.x, this.up.y, this.up.z, this.ahead.x, this.ahead.y, this.ahead.z]);
    const hole = (R * 0.975 * Math.sin(u.uPupil.value)) / Math.max(0.05, this.v.length() - rim) / half;
    this.inside = go > 0.9 && hole > Math.hypot(1, cam.aspect) * 1.12;
    this.within(p, dt, first, own);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    u.uInv.value.copy(cam.projectionMatrixInverse);
    u.uCam.value.copy(cam.matrixWorld);
    u.uPx.value = (2 * half) / Math.max(1, this.ctx.size.y);
    u.uAspect.value = cam.aspect;
    this.v.copy(this.eye).addScaledVector(this.gaze, rim).project(cam);
    u.uHole.value.set(this.v.x, this.v.y, hole, this.inside ? 1 : 0);
    u.uDots.value = this.ctx.size.y / (2 * half);
    u.uShow.value = this.inside ? 1 : ss(0.45, 0.85, go);

    const at = pointer.touch ? this.hand : pointer.active;
    const burn = this.lungs * (1 - ss(0, 0.05, go));
    this.slabs.light(cam, pointer.x, pointer.y, clamp(at), burn * this.read, t, dt, first);

    const outside = !this.inside;
    for (const o of [this.back, this.rock, ...this.balls, this.falls, this.birds]) o.visible = outside;
    this.rock.visible = this.balls[0].visible = this.balls[1].visible = this.falls.visible = outside && this.rise > -SUNK + 0.5;
    this.birds.visible = outside && this.rise > -60;
    if (first) this.stale = true;
    // Its smoke outlives it: when it has gone under nothing feeds it any more, and it drifts off and thins out.
    this.ebb = first ? 0 : damp(this.ebb, up < 0.9 && this.rise < was - 1e-4 || up <= 0.01 ? 1 : 0, this.hurry ? 9 : 2, dt);
    const had = this.smoke;
    this.smoke = up > 0.01 ? 1 : first ? 0 : Math.max(0, had - dt / 2);
    if (had > 0 && this.smoke === 0) this.stale = true;
    fog.thin = this.ebb * (this.hurry ? 5 : 1.3);
    this.step = outside && this.smoke > 0 ? dt : 0;
    this.haze = (1 - ss(0.2, 0.6, go)) * ss(0, 0.6, this.smoke);
    this.air(portrait, idle, awake, go, half);
    this.dark.visible = this.inside;
    this.sparks.visible = u.uShow.value > 0.001;
  }

  /** What moves the air: its breath, and the hand of the visitor. */
  private air(portrait: number, idle: number, awake: boolean, go: number, half: number) {
    const { u, fog, v, w, rand } = this;
    const { pointer } = this.ctx;
    const g = u.uG.value;
    const out = u.uOut.value;
    const t = this.ocean.time;
    const calm = 1 - ss(0, 0.2, go);
    const breath = awake && !this.held && this.lungs < 0.05 && this.blow < 0.2 ? Math.max(0, idle) * calm : 0;
    const [n0, n1, mouth] = fog.jets;
    // Out through the nose: thin and warm, never quite even.
    [n0, n1].forEach((j, i) => {
      const s = i ? 1 : -1;
      this.place(j.at, s * 2.4, 27.6, 34);
      j.v.set(s * 3 + Math.sin(t * 2.1 + i * 2), -9, 7).multiplyScalar(0.4 + breath);
      Object.assign(j, { r: 2.1, smoke: breath * (5 + 2.6 * Math.sin(t * 5.3 + i)), heat: 0.12 });
    });
    // The storm: one burst out of the mouth, down onto the water and away over it.
    const power = this.blow > 0.3 ? ss(0.28, 0.8, this.blow) * calm : 0;
    this.place(w, 0, 23, 34);
    mouth.at.copy(w);
    mouth.v.set(out.x * 0.6 + 0.55 * Math.sin(t * 7.3) + (rand() - 0.5) * 0.5, -0.6 + 0.3 * Math.sin(t * 11.7), out.z * 0.72).multiplyScalar(64 * power);
    Object.assign(mouth, { r: 4.6, smoke: power * 13, heat: 0.22 });
    if (power > 0)
      [n0, n1].forEach((j, i) => {
        const s = i ? 1 : -1;
        // Off the water it fans out to both sides.
        this.place(j.at, s * 7, 17, 38);
        j.v.set(s * (58 + 14 * Math.sin(t * 6.7 + i * 2)), -16 + 12 * Math.sin(t * 9.1 + i), 16 + 14 * Math.sin(t * 5.3 + i * 3)).multiplyScalar(power);
        Object.assign(j, { r: 6, smoke: power * 9, heat: 0.16 });
      });
    const draws = awake && u.uWind.value < -0.15 && this.lungs > 0.01;
    fog.sink.set(w.x, w.y, w.z, draws ? 5.5 * calm : 0);
    // The hand reaches into the fog half way between the rock and the visitor.
    const cam = this.camera;
    v.set(pointer.x * half * cam.aspect, pointer.y * half, -1).applyQuaternion(cam.quaternion);
    const d = (g.z + 38 - cam.position.z) / Math.min(-0.2, v.z);
    fog.hand.copy(cam.position).addScaledVector(v, d);
    fog.hand.y = clamp(fog.hand.y, 4, 46);
    const k = d * half * this.hand * calm * lerp(0.55, 0.9, portrait);
    fog.sweep.set(clamp(pointer.vx * k * cam.aspect, -34, 34), clamp(pointer.vy * k, -20, 20) + 5 * clamp(Math.abs(pointer.vx) * k * 0.05), 0);
  }

  /** Head, lids, eyes. */
  private look(p: number, dt: number, first: boolean, go: number) {
    const { u } = this;
    const { pointer, portrait } = this.ctx;
    const t = this.ocean.time;
    const near = (a: number, b: number, k: number) => (first ? b : damp(a, b, k, dt));
    const g = u.uG.value;
    const way = this.stop(this.slab, this.w, this.lane);
    const [wx, wz] = [this.w.x, this.w.z + 9];
    const base = Math.atan2(wx + (this.from.x - wx) * 0.3 - g.x, wz - g.z);
    // What it looks at: the hand, a plane some way in front of the visitor; left alone, now the horizon, now the visitor.
    const wander = go > 0 ? 0 : 1 - this.hand;
    const [ax, ay] = [Math.sin(t * 0.37) + 0.5 * Math.sin(t * 0.83 + 1), Math.sin(t * 0.29 + 2)];
    const half = Math.tan((this.camera.fov * RAD) / 2);
    // A slab that has just come draws its eyes, then the hand has them again.
    const drawn = this.read * (1 - ss(0, 0.05, go)) * Math.max(ss(0, 0.6, this.regard), wander);
    this.v.copy(this.slabs.meshes[Math.round(this.slab)].position).setY(3).project(this.camera);
    const px = lerp(pointer.x * this.hand * (1 - ss(0, 0.2, go)), clamp(this.v.x, -1, 1), drawn);
    const py = lerp(pointer.y * this.hand * (1 - ss(0, 0.2, go)), clamp(this.v.y, -1, 1), drawn);
    this.aim.set(this.from.x + px * half * this.camera.aspect * 62 * lerp(1, 2.6, portrait) - way * 62 + ax * 14 * wander * (1 - 0.8 * drawn), this.from.y + (py * half + Math.tan(lerp(9, 0, portrait) * RAD) * Math.max(this.hand, drawn) * (1 - ss(0, 0.2, go))) * 62 + (ay * 7 + 3) * wander * (1 - drawn), this.from.z - 62 * (1 - ss(0, 0.25, go)));
    const toX = this.aim.x - g.x;
    const toZ = this.aim.z - g.z;
    const off = clamp(Math.atan2(toX, toZ) - base, -0.6, 0.6);
    const lift = clamp(Math.atan2(this.aim.y - 38, Math.hypot(toX, toZ)), -0.5, 0.35);
    const turn = u.uTurn.value;
    turn.x = base;
    turn.y = near(turn.y, off * 0.55 * this.open, 0.9);
    // Chin up while it rises, back when it fills its chest, forward when it blows.
    turn.z = near(turn.z, 0.1 * ss(0.3, 0.12, p) + lift * 0.28 * this.open + this.lungs * 0.1 - this.blow * 0.09 + Math.sin(t * 0.62) * 0.008, this.blow > 0.5 ? 2.4 : 0.9);
    const [e0, e1] = this.model.eyes;
    this.place(u.uE0.value, e0.x, e0.y, e0.z);
    this.place(u.uE1.value, e1.x, e1.y, e1.z);
    // The eye on the visitor's side of the picture is the way in.
    this.eye.copy(u.uE1.value);

    // Lids: heavy, once awake they blink now and then.
    const wake = p > 0.262;
    this.open = first ? (wake ? 1 : 0) : clamp(this.open + (wake ? dt / 2.1 : -dt / 0.8));
    if (t > this.nextBlink && go <= 0) {
      this.blink = 1;
      this.nextBlink = t + 4 + this.rand() * 5;
    }
    this.blink = Math.max(0, this.blink - dt / 0.42);
    const lids = ss(0, 1, this.open);
    u.uShut.value = clamp(1 - lids + Math.sin(this.blink * Math.PI) * 0.96 * (go > 0 ? 0 : 1) + 0.12 * this.lungs * (1 - ss(0, 0.2, go)) - 0.22 * ss(0.3, 0.9, go), -0.3, 1);
    u.uGlow.value = near(u.uGlow.value, lids * (0.9 + 0.55 * this.lungs + 0.06 * Math.sin(t * 7.3) * Math.sin(t * 3.1)), 5);

    this.v.copy(this.aim).sub(this.eye);
    if (go > 0) this.v.lerp(this.w.copy(this.camera.position).sub(this.eye).normalize().multiplyScalar(this.v.length()), ss(0, 0.2, go));
    this.v.normalize();
    // An eye turns some thirty degrees in its socket, no more.
    this.w.set(Math.sin(turn.x + turn.y) * Math.cos(turn.z), Math.sin(turn.z), Math.cos(turn.x + turn.y) * Math.cos(turn.z));
    const c = this.v.dot(this.w);
    const max = Math.cos(0.5);
    if (c < max && go < 0.1) {
      this.v.addScaledVector(this.w, -c).normalize().multiplyScalar(Math.sin(0.5)).addScaledVector(this.w, max);
    }
    this.gaze.lerp(this.v, first || go > 0.15 ? 1 : 1 - Math.exp(-dt * 7)).normalize();
    this.balls[0].position.copy(u.uE0.value);
    this.balls[1].position.copy(u.uE1.value);

    this.place(u.uMouth.value, 0, 24.4, 32);
    u.uOut.value.copy(this.from).setY(0).sub(u.uMouth.value);
    // It blows down onto the water; the gust reaches the visitor along the surface.
    u.uOut.value.y = -24 * lerp(1.6, 0.6, clamp(-u.uWind.value * 2 + 0.2));
    u.uOut.value.normalize();
  }

  /** Place on the tour, between two stones too. */
  private stand(s: number) {
    const T = TOUR;
    const i = clamp(Math.floor(s), 0, T.length - 1);
    const [a, b, w, f] = [T[i], T[Math.min(i + 1, T.length - 1)], PATH[Math.min(i, PATH.length - 1)], s - i];
    const c = f > 0 ? Math.sin(Math.PI * f) ** 2 : 0;
    const at = (k: (typeof WAYS)[number]) => lerp(a[k], b[k], f) + w[k] * c;
    return { x: at("x"), z: at("z"), yaw: at("yaw"), h: at("h"), pitch: at("pitch"), roll: at("roll") };
  }

  /** Where the visitor stands to read slab k; returns the heading (to the left) that keeps the giant in its place. */
  private stop = (k: number, out: Vector3, w = this.stand(k)) => {
    const portrait = this.ctx.portrait;
    out.set(this.base.x + w.x * (1 - portrait), 0, this.base.z + lerp(w.z, -9 - 3 * k, portrait));
    return w.yaw * RAD * (1 - portrait);
  };

  /** The galaxy as it is now, for a scene that goes on with it: its sparks, their time, and how the lens stands before it. */
  get spiral() {
    return { geometry: this.sparks.geometry, time: this.u.uTime as { value: number }, rim: this.model.radius * 0.975 * Math.cos(0.5), hand: this.aside };
  }
  /** Time goes on in there while another scene shows it. */
  passing(dt: number) {
    this.ocean.advance(dt);
  }

  /** The world behind the pupil: a galaxy of sparks, and on through it. */
  private within(p: number, dt: number, first: boolean, own: number) {
    const { u, camera: cam, v } = this;
    const { pointer } = this.ctx;
    const near = (a: number, b: number, k: number) => (first ? b : damp(a, b, k, dt));
    u.uCore.value = near(u.uCore.value, this.inside ? ss(0, 1, this.lungs) : 0, 6);
    u.uBlast.value = this.inside ? this.burst : 0;
    const speed = Math.hypot(pointer.vx * cam.aspect, pointer.vy);
    this.push = damp(this.push, clamp(speed * 0.7, 0, 1.6), speed * 0.7 > this.push ? 12 : 2.2, dt);
    if (this.inside) {
      const start = -v.copy(this.eye).sub(cam.position).length();
      const z = lerp(start, CORE + 4, ss(FLY + 0.15, 1.36, p));
      this.aside.set(pointer.x * 1.1 * own, pointer.y * 0.7 * own, 0);
      cam.position.copy(this.eye).addScaledVector(this.ahead, z).addScaledVector(this.side, this.aside.x).addScaledVector(this.up, this.aside.y);
    }
  }

  get passes() {
    return [...this.ocean.passes, ...this.fog.passes];
  }

  prerender() {
    if (this.inside) return;
    const r = this.ctx.renderer;
    this.ocean.pass(r);
    const { u, fog, camera: cam } = this;
    const g = u.uG.value;
    const hide: Object3D[] = [this.back, this.birds, this.dark, this.sparks, ...this.slabs.meshes];
    const was = hide.map((o) => o.visible);
    hide.forEach((o) => (o.visible = false));
    u.uView.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    if (this.rock.visible) {
      this.v.set(0, 34, 0);
      const c = this.sunlens;
      c.position.copy(this.v).addScaledVector(KEY, 80);
      c.lookAt(this.v);
      c.updateMatrixWorld();
      u.uCastM.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
      r.setRenderTarget(this.shadow);
      r.clear();
      r.render(this.caster, c);
    }
    if (this.stale) {
      this.stale = false;
      fog.clear(r);
    }
    const veil = this.step > 0 && this.haze > 0;
    if (veil) {
      u.uScreen.value.copy(this.ctx.size);
      fog.resize(cam.aspect, u.uScreen.value.y);
      u.uSoft.value.set(1 / fog.seen.width, 1 / fog.seen.height);
      fog.step(r, this.step, this.ocean.time, g.x - 14 * (1 - this.ctx.portrait), g.z - 32, Math.min(this.speed, 30), ss(0.05, 0.6, 1 + this.rise / SUNK) * (1 - this.ebb));
      const falls = this.falls.visible;
      this.falls.visible = this.balls[0].visible = this.balls[1].visible = false;
      u.uVeil.value = 0;
      u.uDeep.value = 1;
      r.setClearColor(0, 0);
      r.setRenderTarget(fog.deep);
      r.clear();
      r.render(this.scene, cam);
      u.uDeep.value = 0;
      this.falls.visible = this.balls[0].visible = this.balls[1].visible = falls;
      fog.look(r, this.haze);
    }
    this.reflect(g);
    hide.forEach((o, i) => (o.visible = was[i]));
    u.uVeil.value = veil ? 1 : 0;
    this.slabs.reflect(r, cam, this.ctx.size.x, this.ctx.size.y);
  }

  /** The giant as the water sees it. */
  private reflect(g: Vector3) {
    const { u } = this;
    const r = this.ctx.renderer;
    u.uVeil.value = 0;
    r.setClearColor(0, 0);
    const { seer, seen } = this;
    seer.position.copy(this.camera.position);
    seer.lookAt(g.x, 40, g.z + 16);
    seer.fov = Math.min(110, (2 * Math.atan(47 / Math.max(20, seer.position.z - g.z - 16))) / RAD);
    seer.updateProjectionMatrix();
    seer.updateMatrixWorld();
    seen.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(seer.projectionMatrix).multiply(seer.matrixWorldInverse);
    r.setRenderTarget(this.mirror);
    r.clear();
    r.render(this.scene, seer);
  }

  dispose() {
    this.scene.traverse((o) => {
      const m = o as Mesh;
      m.geometry?.dispose();
      (m.material as Material | undefined)?.dispose();
    });
    this.mirror.dispose();
    this.shadow.dispose();
    this.caster.traverse((o) => ((o as Mesh).material as Material | undefined)?.dispose());
    this.fog.dispose();
    this.slabs.dispose();
  }
}
