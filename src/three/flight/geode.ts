/**
 * The hollow heart of the rock: a cave full of amber crystals over a lake of liquid metal, and the drop that rises from it
 * and beats. Light goes through every crystal as through a real one: in, from face to face, and out again, losing its
 * blue and green on the way. Metres; the middle of the cave is the origin.
 */
import {
  BackSide, BufferAttribute, BufferGeometry, CubeCamera, Float32BufferAttribute, HalfFloatType, InstancedBufferAttribute, InstancedMesh, LinearMipmapLinearFilter, Matrix4, Mesh, Quaternion, Scene, ShaderMaterial, SphereGeometry,
  Vector3, Vector4, WebGLCubeRenderTarget, type IUniform, type Material, type WebGLRenderer,
} from "three";
import { NOISE } from "../glsl";
import { AIRY_PART, AIRY_RAW, FLAME, SKYDOME } from "../plasma";
import { rng } from "../util";

/** Height of the lake; middle of the heart, and its radius. */
export const LAKE = -8;
export const HEART = new Vector3(0, 0.5, 0);
export const BEAT = 2.1;
/** The sun as it falls in through the hole. */
export const SKYLIGHT = new Vector3(0.25, 0.93, -0.28).normalize();
/** Where rays from inside are taken to end. */
const WALL = 13;
const FACES = 13;
const KINDS = 5;
export const DROPS = 7;

/** The body that a set of planes leaves over: flat faces with their own normals. */
function solid(planes: Vector4[]) {
  const at: number[] = [];
  const nor: number[] = [];
  planes.forEach((pl, i) => {
    const n = new Vector3(pl.x, pl.y, pl.z);
    const u = new Vector3(Math.abs(n.y) > 0.9 ? 1 : 0, Math.abs(n.y) > 0.9 ? 0 : 1, 0).cross(n).normalize();
    const v = n.clone().cross(u);
    let poly = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => n.clone().multiplyScalar(pl.w).addScaledVector(u, a * 40).addScaledVector(v, b * 40));
    planes.forEach((q, j) => {
      if (i === j) return;
      const side = (p: Vector3) => p.x * q.x + p.y * q.y + p.z * q.z - q.w;
      const next: Vector3[] = [];
      poly.forEach((p, k) => {
        const o = poly[(k + 1) % poly.length];
        const [a, b] = [side(p), side(o)];
        if (a <= 0) next.push(p);
        if (a * b < 0) next.push(p.clone().lerp(o, a / (a - b)));
      });
      poly = next;
    });
    for (let k = 1; k < poly.length - 1; k++)
      for (const p of [poly[0], poly[k], poly[k + 1]]) {
        at.push(p.x, p.y, p.z);
        nor.push(n.x, n.y, n.z);
      }
  });
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(at, 3));
  g.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  return g;
}

/** Five habits of quartz: six sides that lean together a little, six faces of a crooked point. */
function habits() {
  const r = rng(23);
  return Array.from({ length: KINDS }, (_, k) => {
    const long = [4.2, 5.4, 6.8, 3.4, 8][k];
    const pl: Vector4[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + (r() - 0.5) * 0.08;
      const lean = 0.012 + r() * 0.03;
      const l = Math.hypot(1, lean);
      pl.push(new Vector4(Math.cos(a) / l, lean / l, Math.sin(a) / l, (0.78 + r() * 0.34) / l));
    }
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + (r() - 0.5) * 0.1;
      pl.push(new Vector4(Math.cos(a) * 0.785, 0.62, Math.sin(a) * 0.785, long * 0.62 - r() * r() * 0.75));
    }
    pl.push(new Vector4(0, -1, 0, 0.4));
    return { long, planes: pl, geo: solid(pl) };
  });
}

const CRYSTAL_V = /* glsl */ `
attribute float aLit; uniform vec3 uEye; varying vec3 vO,vP; flat varying vec3 vE,vNl,vRx,vRy,vRz; flat varying float vLit,vSeed,vS;
void main(){ mat4 M=modelMatrix*instanceMatrix; vec3 x=M[0].xyz, y=M[1].xyz, z=M[2].xyz; float s=max(length(x),1e-4); vS=s; vRx=x/s; vRy=y/s; vRz=z/s; vec3 e=(uEye-M[3].xyz)/s; vE=vec3(dot(e,vRx),dot(e,vRy),dot(e,vRz)); vO=position; vNl=normal; vLit=aLit; vSeed=fract(dot(M[3].xyz,vec3(.731,.417,.293)))*17.; vec4 w=M*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;

const crystal = (low: boolean) => /* glsl */ `
#define BOUNCES ${low ? 3 : 5}
varying vec3 vO,vP; flat varying vec3 vE,vNl,vRx,vRy,vRz; flat varying float vLit,vSeed,vS;
uniform vec4 uPl[${FACES}]; uniform samplerCube tCave; uniform float uOut,uPulse,uTime,uFlash,uFire; uniform vec3 uEye; uniform vec4 uLamp; uniform highp sampler2DShadow tCast; uniform mat4 uCastM;
${NOISE}${SKYDOME}${FLAME}${AIRY_RAW}
vec3 out3(vec3 v){ return vRx*v.x+vRy*v.y+vRz*v.z; }
vec3 env(vec3 d,vec3 p){ if(uOut>.5) return dome(d)*1.7+vec3(1.,.47,.2)*pow(max(dot(d,uS),0.),420.)*22.+vec3(1.,.19,.022)*uFire*.9*exp(-dot(p.xy,p.xy)/500.)*(.4+.6*max(-dot(d,normalize(p)),0.));
  float b=dot(p,d), c=dot(p,p)-${(WALL * WALL).toFixed(1)}; float t=-b+sqrt(max(b*b-c,0.)); vec3 q=p+d*t; vec3 l=textureCube(tCave,q).rgb; vec3 k=uLamp.xyz-p; float kd=length(k); l=l*1.35+vec3(1.,.66,.40)*smoothstep(.955,.985,dot(d,uS))*9.+vec3(1.,.60,.34)*smoothstep(.94,.965,dot(d,vec3(-.66,.42,.62)))*2.3+vec3(1.,.46,.18)*smoothstep(.90,.93,dot(d,vec3(.80,.10,.59)))*1.1; return l+vec3(1.,.52,.26)*uLamp.w*(pow(max(dot(d,k/kd),0.),90.)*7./(1.+kd*.18)); }
float vein3(vec3 p){ return vn(p.xy+p.z*.7)*.5+vn(p.yz*1.7-p.x)*.3+vn(p.zx*3.1+p.y*1.3)*.2; }
void main(){
  vec3 d=normalize(vO-vE), N=vNl; float dist=distance(vP,uEye);
  // Lines of growth across the sides, and a little unevenness everywhere.
  float side=1.-smoothstep(.1,.4,abs(N.y)); float fine=smoothstep(16.,3.,dist); float ln=vn(vec2(vO.y*11.+vSeed*7.,vSeed+dot(N.xz,vec2(3.,5.))))-.5; N.y+=side*ln*.16*fine; vec2 wob=vec2(vn(vO.xy*1.9+vSeed)-.5,vn(vO.zy*2.1-vSeed)-.5); N=normalize(N+vec3(wob.x,0.,wob.y)*.055);
  float cs=max(-dot(d,N),0.02); float F=.042+.958*pow(1.-cs,5.);
  vec3 c0=env(out3(reflect(d,N)),vP);
  vec3 r=refract(d,N,1./1.46), o=vO; vec3 T=vec3(1.), c=vec3(0.); float near=exp(-dot(vP-uLamp.xyz,vP-uLamp.xyz)*.055)*uLamp.w; float lit=vLit*(.75+.25*uPulse)+near*1.15;
  const vec3 AB=vec3(.018,.215,.66);
  for(int k=0;k<BOUNCES;k++){ float t=1e6; vec3 n=vec3(0.,1.,0.);
    for(int j=0;j<${FACES};j++){ float dn=dot(uPl[j].xyz,r); if(dn>1e-4){ float q=(uPl[j].w-dot(uPl[j].xyz,o))/dn; if(q<t){ t=q; n=uPl[j].xyz; } } } t=max(t,0.);
    float way=t*vS; vec3 mid=o+r*t*.5;
    // Healed cracks and clouds inside catch the light.
    float veil=smoothstep(.56,.74,vein3(mid*vec3(1.6,.75,1.6)+vSeed*3.))*(k<2?1.:0.);
    float root=smoothstep(2.6,-.3,mid.y);
    c+=T*(1.-exp(-way*.62))*(vec3(1.,.250,.030)*lit*(.45+.95*veil)*1.35+vec3(1.,.30,.06)*veil*.10+vec3(1.,.16,.014)*root*(.10+.34*uPulse)*(1.-uOut));
    T*=exp(-AB*way*(.75+.5*root))*(1.-.35*veil); o+=r*t;
    vec3 g=refract(r,-n,1.46); float fr=1.; if(dot(g,g)>.01){ float a=max(dot(r,n),0.); fr=.042+.958*pow(1.-max(dot(g,n),0.),5.); c+=T*(1.-fr)*env(out3(g),vP+out3(o-vO)*vS); }
    T*=fr; r=reflect(r,-n); if(max(T.r,T.g)<.02) break; }
  c+=T*vec3(.20,.045,.008);
  vec4 cq=uCastM*vec4(vP+out3(vNl)*.12,1.); vec3 cu=cq.xyz*.5+.5; float sun=texture(tCast,vec3(cu.xy,cu.z-.0015)); vec3 W=out3(N), V=normalize(uEye-vP);
  c=mix(c,c0,F); vec3 h=normalize(uS+V); c+=vec3(1.,.55,.28)*sun*(pow(max(dot(W,h),0.),340.)*22.+max(dot(W,uS),0.)*.055);
  vec3 lk=normalize(uLamp.xyz-vP); c+=vec3(1.,.55,.3)*uLamp.w*pow(max(dot(W,normalize(lk+V)),0.),260.)*8.*exp(-distance(vP,uLamp.xyz)*.12);
  // Edges are never sharp: a thin bright line where two faces meet.
  float a=1e3,b=1e3; for(int j=0;j<${FACES};j++){ float q=uPl[j].w-dot(uPl[j].xyz,vO); if(q<a){ b=a; a=q; } else if(q<b) b=q; } float e=exp(-pow(b/max(.018,fwidth(b)*.9),2.)); c+=e*(c0*.35+vec3(1.,.34,.09)*(.07+.5*lit+.5*sun))*.8;
  // The root is grown into the rock: rough and dull.
  float foot=smoothstep(2.15,.75,vO.y+(vn(vO.xz*4.+vO.y*3.)-.5)*1.0)*(1.-uOut); c=mix(c,vec3(.10,.036,.012)*(.5+vn(vO.xz*9.+vO.y*6.))*(.6+.6*lit),foot*.93);
  c+=vec3(1.,.72,.55)*uFlash*.05*uOut;
  gl_FragColor=vec4(airy(max(c,0.),dist),1.); }`;

const HEART_F = /* glsl */ `
varying vec3 vP; uniform vec3 uEye; uniform mat4 projectionMatrix; uniform samplerCube tRoom; uniform vec4 uDrop[${DROPS}],uPull,uLamp; uniform float uTime,uBody,uBeat,uSpike,uCrack,uPx; uniform vec4 uRing[4];
uniform sampler2D tSign; uniform mat4 uSignM; uniform float uSign;
${NOISE}${FLAME}${SKYDOME}${AIRY_RAW}${AIRY_PART}
float smin(float a,float b,float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }
float body(vec3 p){ vec3 q=p-vec3(0.,${HEART.y},0.); float l=length(q); if(uBody<.02) return 1e3; if(l>5.) return l-3.6; vec3 e=q/max(l,1e-3);
  float r=uBody*(1.+uBeat*.085); r+=uBody*(.050*sin(e.x*3.1+uTime*1.1)*sin(e.y*2.7-uTime*.9+e.z*2.)+.030*sin(e.z*5.3+e.x*3.+uTime*1.7));
  r+=uPull.w*exp(-(1.-dot(e,uPull.xyz))*11.)*1.25-uPull.w*.12; if(uSpike>.01){ vec3 k=abs(sin(e*7.4+vec3(0.,uTime*.4,0.))); r+=uSpike*(pow(k.x*k.y*k.z,1.4)*1.5-.10); }
  return (l-r)*.72; }
float field(vec3 p){ float d=body(p); for(int i=0;i<${DROPS};i++) if(uDrop[i].w>.01) d=smin(d,length((p-uDrop[i].xyz)*vec3(1.,.82,1.))-uDrop[i].w,1.05); return d; }
float map(vec3 p){ return smin(field(p),p.y+${(-LAKE).toFixed(1)},1.5); }
vec3 slope(vec3 p,float e){ vec2 k=vec2(1.,-1.); return normalize(k.xyy*map(p+k.xyy*e)+k.yyx*map(p+k.yyx*e)+k.yxy*map(p+k.yxy*e)+k.xxx*map(p+k.xxx*e)); }
vec3 room(vec3 p,vec3 d){ float t; float dim=1.; if(d.y<0.){ t=(${LAKE.toFixed(1)}-p.y)/d.y; vec3 q=p+d*t; if(length(q.xz)<12.){ p=q; d.y=-d.y; d=normalize(d+vec3(.03*sin(q.x*2.+uTime),0.,.03*sin(q.z*2.3-uTime))); dim=.72; } }
  float b=dot(p,d), c=dot(p,p)-${(WALL * WALL).toFixed(1)}; t=-b+sqrt(max(b*b-c,0.)); vec3 l=textureCube(tRoom,p+d*t).rgb; vec3 k=normalize(uLamp.xyz-p); l+=vec3(1.,.55,.3)*uLamp.w*pow(max(dot(d,k),0.),500.)*16.; l+=vec3(1.,.6,.33)*smoothstep(.985,.9975,dot(d,uS))*9.;
  // The words stand in the room too, so the metal shows them.
  if(uSign>.01){ vec4 a=uSignM*vec4(p,1.), e=uSignM*vec4(d,0.); float h=-a.z/e.z; vec2 u=a.xy+e.xy*h+.5; if(h>0.&&u.x>0.&&u.x<1.&&u.y>0.&&u.y<1.) l=mix(l,vec3(1.5,1.18,.98),texture2D(tSign,u).a*uSign); }
  return l*dim; }
vec3 metal(vec3 p,vec3 d,vec3 n){ float cs=max(-dot(d,n),0.); return room(p+n*.02,reflect(d,n))*mix(vec3(.93,.80,.69),vec3(1.),pow(1.-cs,5.)); }
void main(){ vec3 d=normalize(vP-uEye); float t=.05, end=distance(vP,uEye), m=1., cov=1., best=1e3, tb=0.; bool hit=false;
  for(int i=0;i<STEPS;i++){ vec3 p=uEye+d*t; m=map(p); if(m<.0012*t+.0004){ hit=true; break; } if(m/t<best&&t>.6){ best=m/t; tb=t; } t+=m*.94; if(t>end) break; }
  if(!hit&&d.y<0.){ t=(${LAKE.toFixed(1)}-uEye.y)/d.y; hit=t<end; } if(!hit){ cov=clamp(1.15-best/(uPx*1.1),0.,1.); if(cov<.06) discard; t=tb; }
  vec3 p=uEye+d*t; float f=field(p); float lake=smoothstep(.55,1.5,f); vec3 n=slope(p,.0016*t+.002);
  if(lake>0.){ vec2 s=vec2(vn(p.xz*.8+uTime*.21)-.5,vn(p.zx*.8-uTime*.19+4.)-.5)*.075+vec2(vn(p.xz*2.7-uTime*.3)-.5,vn(p.zx*2.7+uTime*.33)-.5)*.034;
    for(int i=0;i<4;i++){ vec2 q=p.xz-uRing[i].xy; float r=length(q), a=uRing[i].z; s+=q/max(r,.1)*sin((r-a*3.4)*5.)*exp(-pow((r-a*3.4)*1.1,2.))*uRing[i].w*.22; }
    n=normalize(n+vec3(s.x,0.,s.y)*lake); }
  vec3 c; if(lake>.5){ vec3 r=reflect(d,n); r.y=abs(r.y); vec3 q=p+n*.05; float u=.0; bool h2=false; if(uBody>.05||uDrop[0].w>.01) for(int i=0;i<${"{HOPS}"};i++){ float k=field(q+r*u); if(k<.02){ h2=true; break; } u+=k; if(u>20.) break; }
      float F=mix(.78,1.,pow(1.-max(-dot(d,n),0.),5.)); if(h2){ vec3 z=q+r*u; vec2 k=vec2(1.,-1.); vec3 w=normalize(k.xyy*field(z+k.xyy*.02)+k.yyx*field(z+k.yyx*.02)+k.yxy*field(z+k.yxy*.02)+k.xxx*field(z+k.xxx*.02)); c=metal(z,r,w)*F*.9; } else c=room(q,r)*F*vec3(.96,.82,.70);
      // At the shore the metal is still hot, with skins of slag.
      float shore=smoothstep(7.4,12.,length(p.xz)+(vn(p.xz*.6)-.5)*3.); float slag=smoothstep(.45,.62,vn(p.xz*1.3+3.)*.6+vn(p.xz*4.1)*.4); c=mix(c,c*.25+flame(.35+.6*(1.-slag))*.8,shore*.85); }
  else { c=metal(p,d,n); float rim=pow(1.-max(-dot(d,n),0.),3.); c+=flame(.42+.3*uBeat)*rim*.16; }
  if(uCrack>.0){ vec3 q=p-vec3(0.,${HEART.y},0.); float v=1.-abs(vn(q.xy*1.9+q.z*1.3+3.)*2.-1.), w=1.-abs(vn(q.zy*2.6-q.x*1.7)*2.-1.); float k=pow(max(v,w),mix(60.,5.,uCrack)); c=mix(c,flame(1.3)*3.4,clamp(k*uCrack*1.6,0.,1.)*(1.-lake)); }
  vec4 g=projectionMatrix*viewMatrix*vec4(p,1.); gl_FragDepth=clamp(g.z/g.w*.5+.5,0.,1.);
  gl_FragColor=vec4(airyIn(max(c,0.),t),cov); }`;

/** Smooth noise in space, 0 … 1, for the shape of the wall. */
function lumps() {
  const h = (x: number, y: number, z: number) => {
    const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  return (x: number, y: number, z: number) => {
    const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
    const [u, v, w] = [x - i, y - j, z - k].map((t) => t * t * (3 - 2 * t));
    let r = 0;
    for (let c = 0; c < 8; c++) {
      const [a, b, d] = [c & 1, (c >> 1) & 1, (c >> 2) & 1];
      r += h(i + a, j + b, k + d) * (a ? u : 1 - u) * (b ? v : 1 - v) * (d ? w : 1 - w);
    }
    return r;
  };
}

type Uniforms = Record<string, IUniform>;

export class Geode {
  readonly shell: Mesh;
  readonly heart: Mesh<SphereGeometry, ShaderMaterial>;
  readonly crystals: InstancedMesh[] = [];
  /** Splinters of the same crystals, for the time after the break. */
  readonly shards: InstancedMesh;
  readonly shardCount: number;
  /** Middle, light now, how early the wave of light reaches it. */
  readonly stones: { at: Vector3; tip: Vector3; kind: number; index: number; lit: number }[] = [];
  private cave: CubeCamera;
  private room: CubeCamera;
  private baked = false;

  /** `rock`: the stone of the meteor; `clear(point)`: distance to the way of the lens. */
  constructor(private u: Uniforms, rock: Material, low: boolean, clear: (a: Vector3, b: Vector3) => number) {
    // The wall, in the same packing as the pieces of the rock.
    const noise = lumps();
    const [U, V] = low ? [96, 64] : [168, 112];
    const at = new Uint16Array((U + 1) * (V + 1) * 4);
    const nn = new Int8Array(at.length);
    const kk = new Uint8Array(at.length);
    const lots0: { a: Vector3; s: number }[] = [];
    const place = (d: Vector3, mounds = true) => {
      const big = noise(d.x * 1.7 + 9, d.y * 1.7 + 5, d.z * 1.7 + 7);
      const mid = noise(d.x * 4.3 + 19, d.y * 4.3 + 15, d.z * 4.3 + 17);
      const small = noise(d.x * 11 + 39, d.y * 11 + 35, d.z * 11 + 37);
      let up = 0;
      if (mounds) for (const m of lots0) up = Math.max(up, m.s * Math.exp(-(1 - d.dot(m.a)) / (0.014 + 0.018 * m.s)));
      return 12 - up * 1.25 + big * 2.2 + Math.abs(mid - 0.5) * 2.4 + small * 0.55;
    };
    const dir = (i: number, j: number, o: Vector3) => {
      const a = (i / U) * Math.PI * 2;
      const b = (j / V) * Math.PI;
      return o.set(Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a));
    };
    // Crystals grow in clusters out of mounds in the wall: where, and how large.
    const r = rng(77);
    while (lots0.length < (low ? 20 : 30)) {
      const a = new Vector3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1);
      if (a.lengthSq() > 1 || a.lengthSq() < 0.05) continue;
      a.normalize();
      if (a.dot(SKYLIGHT) > 0.88 || a.y < -0.8 || lots0.some((o) => o.a.dot(a) > 0.93)) continue;
      lots0.push({ a, s: 0.75 + r() * r() * 0.95 });
    }
    const [d, e1, e2, n] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
    for (let j = 0; j <= V; j++)
      for (let i = 0; i <= U; i++) {
        const o = (j * (U + 1) + i) * 4;
        dir(i % U, j, d);
        const far = place(d);
        const side = e1.set(0.3, 0.5, 0.81).cross(d).normalize();
        const up = e2.copy(d).cross(side);
        const g = [side, up].map((t) => {
          const q = n.copy(d).addScaledVector(t, 0.03).normalize();
          return (place(q) - far) / (0.03 * far);
        });
        n.copy(d).addScaledVector(side, -g[0]).addScaledVector(up, -g[1]).normalize().negate();
        [d.x, d.y, d.z].forEach((v, k) => (at[o + k] = Math.round(((v * Math.min(far, 15.9)) / 32 + 0.5) * 65535)));
        [n.x, n.y, n.z].forEach((v, k) => (nn[o + k] = Math.round(v * 127)));
        kk.set([Math.round(255 * Math.min(1, 0.35 + (15.5 - far) * 0.26)), 255, 60, 153], o);
      }
    const idx: number[] = [];
    for (let j = 0; j < V; j++)
      for (let i = 0; i < U; i++) {
        const a = j * (U + 1) + i;
        const b = a + U + 1;
        for (const t of [[a, b, a + 1], [b, b + 1, a + 1]]) idx.push(...t);
      }
    const g = new BufferGeometry();
    g.setAttribute("aAt", new BufferAttribute(at, 4, true));
    g.setAttribute("aN", new BufferAttribute(nn, 4, true));
    g.setAttribute("aK", new BufferAttribute(kk, 4, true));
    g.setIndex(idx);
    this.shell = new Mesh(g, rock);
    this.shell.frustumCulled = false;

    const kinds = habits();
    const lots: Matrix4[][] = kinds.map(() => []);
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const many = low ? 8 : 13;
    const [b, c, base] = [new Vector3(), new Vector3(), new Vector3()];
    const feet: { d: Vector3; w: number }[] = [];
    // One great crystal in the middle of each, smaller ones close around it, leaning away.
    for (const { a, s: main } of lots0) {
      const lean = b.set(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(1.1).sub(a).normalize().clone();
      const side = new Vector3(0.31, 0.52, 0.79).cross(a).normalize();
      const over = a.clone().cross(side);
      const turn = r() * 6.28;
      for (let k = 0; k < many; k++) {
        const s = main * (k ? Math.max(0.13, 0.66 - 0.05 * k) * (0.65 + r() * 0.6) : 1);
        const kind = Math.floor(r() * KINDS);
        const long = kinds[kind].long * s;
        const away = k ? Math.sqrt(k + 0.3) * (0.9 + r() * 0.25) : 0;
        c.copy(side).multiplyScalar(Math.cos(turn + k * 2.4)).addScaledVector(over, Math.sin(turn + k * 2.4));
        base.copy(a).addScaledVector(c, away * 0.043 * Math.sqrt(main)).normalize();
        // Its foot stands in the stone, under the mound.
        base.multiplyScalar(place(base) + 0.7 * s);
        const foot = base.clone().normalize();
        const axis = lean.clone().addScaledVector(c, away * (0.17 + r() * 0.12)).normalize();
        const tip = base.clone().addScaledVector(axis, long);
        if (tip.length() > 13.4 || clear(base, tip) < s * 1.15 + 0.62) continue;
        // The heart and the way of its drops stay free.
        const mid = base.clone().lerp(tip, 0.5);
        if ([tip, mid].some((p) => Math.hypot(p.x, p.z) < 4.4 && p.y < 5)) continue;
        q.setFromUnitVectors(up, axis);
        q.multiply(new Quaternion().setFromAxisAngle(up, r() * 6.28));
        lots[kind].push(new Matrix4().compose(base, q, new Vector3(s, s, s)));
        feet.push({ d: foot, w: (s * 1.15) / 13 });
        this.stones.push({ at: mid, tip, kind, index: lots[kind].length - 1, lit: 0 });
      }
    }
    // The stone is dark where they stand in it.
    for (let j = 0; j <= V; j++)
      for (let i = 0; i <= U; i++) {
        dir(i % U, j, d);
        let dark = 0;
        for (const m of lots0) dark = Math.max(dark, 0.55 * Math.exp(-(1 - d.dot(m.a)) / 0.02));
        for (const f of feet) dark = Math.max(dark, Math.exp(-Math.max(0, Math.acos(Math.min(1, d.dot(f.d))) - f.w * 0.7) / (f.w * 0.9)) * Math.min(1, f.w * 14));
        kk[(j * (U + 1) + i) * 4] *= 1 - 0.8 * dark;
      }
    const make = (k: number, count: number) => {
      const mesh = new InstancedMesh(kinds[k].geo.clone(), new ShaderMaterial({ uniforms: { ...u, uPl: { value: kinds[k].planes }, uOut: { value: 0 } }, vertexShader: CRYSTAL_V, fragmentShader: crystal(low) }), count);
      mesh.geometry.setAttribute("aLit", new InstancedBufferAttribute(new Float32Array(count), 1));
      mesh.frustumCulled = false;
      return mesh;
    };
    lots.forEach((l, k) => {
      const mesh = make(k, Math.max(1, l.length));
      mesh.count = l.length;
      l.forEach((m, i) => mesh.setMatrixAt(i, m));
      this.crystals.push(mesh);
    });
    this.shardCount = low ? 26 : 64;
    this.shards = make(0, this.shardCount);
    (this.shards.material as ShaderMaterial).uniforms.uOut.value = 1;

    this.heart = new Mesh(new SphereGeometry(12.6, 48, 32), new ShaderMaterial({
      uniforms: u, side: BackSide, alphaToCoverage: true, defines: { STEPS: low ? 56 : 88 },
      vertexShader: "varying vec3 vP; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }",
      fragmentShader: HEART_F.replace("{HOPS}", low ? "14" : "26"),
    }));
    this.heart.frustumCulled = false;

    const cube = (n: number) => new CubeCamera(0.1, 60, new WebGLCubeRenderTarget(n, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter }));
    this.cave = cube(low ? 128 : 256);
    this.room = cube(low ? 192 : 384);
    this.room.position.copy(HEART);
    u.tCave.value = this.cave.renderTarget.texture;
    u.tRoom.value = this.room.renderTarget.texture;
  }

  /** What the crystals see (the wall) and what the metal sees (the wall and the crystals). Neither moves: once is enough. */
  bake(r: WebGLRenderer, scene: Scene, hide: { visible: boolean }[]) {
    if (this.baked) return;
    this.baked = true;
    const { u } = this;
    const eye = u.uEye.value;
    const was = hide.map((o) => o.visible);
    hide.forEach((o) => (o.visible = false));
    this.heart.visible = false;
    u.uRaw.value = 1;
    const auto = r.autoClear;
    r.autoClear = true;
    for (const [cam, show] of [[this.cave, false], [this.room, true]] as const) {
      this.crystals.forEach((o) => (o.visible = show));
      u.uEye.value = cam.position;
      cam.updateMatrixWorld();
      cam.update(r, scene);
    }
    r.autoClear = auto;
    u.uRaw.value = 0;
    u.uEye.value = eye;
    this.heart.visible = true;
    hide.forEach((o, i) => (o.visible = was[i]));
  }

  show(on: boolean) {
    this.shell.visible = this.heart.visible = on;
    this.crystals.forEach((o) => (o.visible = on));
  }

  dispose() {
    this.cave.renderTarget.dispose();
    this.room.renderTarget.dispose();
  }
}
