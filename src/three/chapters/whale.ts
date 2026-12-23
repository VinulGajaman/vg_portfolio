/**
 * About, second version: the moonlit sea with a humpback whale in it.
 * It follows the pointer under the surface, seen by the plankton it stirs, and comes up to breathe.
 * Hold: it leaps across the moon and time slows down around it. Let go and thirty tonnes come down.
 * Lengths in metres, time in seconds. The leap is ballistic: 9.2 m/s at the surface, g = 9.81.
 * The animal is our own sculpture (journey-assets/whale/whale.py): 13 m, nose at x = 0, tail at x = 13.
 */
import {
  AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, CustomBlending, DynamicDrawUsage, GLSL3, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry,
  Matrix3, Mesh, NoBlending, OneFactor, OneMinusSrcAlphaFactor, PerspectiveCamera, RawShaderMaterial, Scene, ShaderMaterial, SphereGeometry, Vector2, Vector3, Vector4, WebGLRenderTarget, ZeroFactor,
} from "three";
import type { Chapter, Ctx, Tier } from "../types";
import { Fullscreen } from "../post";
import { PlanarMirror } from "../mirror";
import { Ripples } from "../ripples";
import { NOISE as SHARED } from "../glsl";
import { clamp, damp, flipAngle, lerp, rng, ss } from "../util";
import { DROP_FRAG, DROP_VERT, f, G, MOON, SKY_FRAG, waves, type Wave } from "./moon";

const RAD = Math.PI / 180;
const NOISE = SHARED.replace("f=fract(p)", "f=p-i");
/** Square of simulated water, glowing plankton and foam. */
const AREA = 40;
const OZ = -21;
/** Centre of mass, metres behind the nose. */
const MID = 6;
const LAUNCH = 9.2;
const UNDER = 0.952; // seconds from the deep to the surface
/** Body cut in slices along its length: metres behind the nose, radius. Each meets the water on its own. */
const SLICE = [[0.8, 0.75], [2.3, 1.15], [3.8, 1.35], [5.3, 1.35], [6.8, 1.2], [8.3, 0.85], [9.8, 0.5], [11.3, 0.35]];
const MASS = SLICE.map(([, r]) => r * r);
const TOTAL = MASS.reduce((a, b) => a + b, 0);
const COM = SLICE.reduce((a, [x], i) => a + x * MASS[i], 0) / TOTAL;
/** Tips of the flippers and flukes: they slap the water by themselves. */
const TIP = [[5.6, 4], [5.6, -4], [12.5, 1.8], [12.5, -1.8]];
/** Seconds each slice keeps feeding its sheet of water. */
const FEED = 0.5;

export async function loadWhale(tier: Tier): Promise<BufferGeometry> {
  const r = await fetch(`/models/whale${tier === "high" ? "" : "_s"}.bin`);
  if (!r.ok) throw new Error(`whale: ${r.status}`);
  const b = await r.arrayBuffer();
  const [n, m] = new Int32Array(b, 0, 2);
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Int16Array(b, 8, n * 4), 4));
  g.setAttribute("normal", new BufferAttribute(new Int8Array(b, 8 + n * 8, n * 4), 4, true));
  g.setIndex(new BufferAttribute(n < 65536 ? new Uint16Array(b, 8 + n * 12, m) : new Uint32Array(b, 8 + n * 12, m), 1));
  return g;
}

/**
 * Bends the resting animal. The tail beats up and down: a wave that runs backwards and grows, one hinge at the flukes.
 * Spine, tail stroke and flippers. `skin` below is the same in TypeScript.
 */
export const POSE = /* glsl */ `
uniform vec2 uBend; uniform vec2 uStroke; uniform vec2 uFlap;
varying vec3 vP,vRest,vN,vT;
void pose(){
  vec3 q=position.xyz*.001, n=normal; float s=${MID.toFixed(1)}-q.x; float out1=max(abs(q.z)-1.05,0.)*step(q.x,8.)*step(2.5,q.x);
  q.y+=out1*uFlap.x; s-=out1*uFlap.y; n=normalize(n+vec3(0.,0.,-sign(q.z)*uFlap.x*n.y)*step(.001,out1));
  float tail=max(q.x-4.5,0.)/8.5; float ph=uStroke.y-q.x*.30, hinge=max(q.x-11.4,0.); float lift=uStroke.x*(tail*tail*sin(ph)-.24*hinge*cos(ph));
  float k=uBend.x+1e-4, a=-k*s+uStroke.x*(-.235*tail*sin(ph)+(.30*tail*tail+.24*min(hinge*2.,1.))*cos(ph)); vec2 c=vec2(sin(k*s)/k,-(1.-cos(k*s))/k+lift); vec2 u=vec2(-sin(a),cos(a)), t=vec2(cos(a),sin(a));
  vec3 l=vec3(c+u*q.y,-q.z+uBend.y*s*s*.5); vec3 nl=vec3(t*(-n.x)+u*n.y,-n.z); vec3 tl=cross(nl,vec3(t,0.));
  vRest=position.xyz*.001; vP=(modelMatrix*vec4(l,1.)).xyz; vN=mat3(modelMatrix)*nl; vT=mat3(modelMatrix)*tl;
  gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
}`;

const SKIN = /* glsl */ `
varying vec3 vP,vRest,vN,vT; uniform float uWet; ${NOISE}${MOON}
void main(){
  vec3 V=cameraPosition-vP; float dist=length(V); V/=dist; vec3 n=normalize(vN), T=normalize(vT); vec3 r=vRest; vec3 A=normalize(cross(n,T));
  float px=length(fwidth(r))*1.2; float body=step(abs(r.z),1.5);
  // Throat pleats from the chin to the navel.
  float ang=atan(abs(r.z),-(r.y+.15)); float below=smoothstep(2.05,1.8,ang)*smoothstep(.12,.5,r.x)*smoothstep(7.4,6.2,r.x)*body; float pl=ang*7.6*6.2832/1.95;
  float fine=smoothstep(.22,.05,px); n+=T*sign(r.z)*sin(pl)*.62*below*fine; float groove=mix(1.,.55+.45*cos(pl),below*fine);
  // Knobs on the snout, each with one hair in life; barnacle roughness on the leading edges.
  vec2 kc=vec2(r.x*3.1,r.z*3.4+.5), ki=floor(kc); vec2 kf=kc-ki-.5-(vec2(h21(ki),h21(ki+5.))-.5)*.4; float kn=exp(-dot(kf,kf)*26.)*smoothstep(2.9,2.3,r.x)*smoothstep(-.25,.0,r.y)*step(.35,h21(ki+2.)); n+=(A*kf.x*-1.+T*kf.y)*kn*5.*smoothstep(.12,.03,px);
  n+=(vec3(vn(r.xy*9.+r.z*3.),vn(r.yz*9.+r.x*3.),vn(r.zx*9.+r.y*3.))-.5)*.16; 
  // Water still running off.
  vec2 fl=vec2(r.x*5.+r.z*2.,r.y*1.6+uTime*1.7); n+=(vec3(vn(fl),vn(fl+7.),vn(fl+13.))-.5)*.34*uWet; n=normalize(n);
  float mot=vn(r.xz*2.1+r.y)*.6+vn(r.xz*6.3+4.)*.4; float fin=smoothstep(1.35,2.,abs(r.z))*step(r.x,8.5);
  float white=max(smoothstep(.42,.60,mot+.25*below)*smoothstep(-.35,-1.,r.y)*.55*body,fin*smoothstep(.30,.5,mot+.12)*.85); white=max(white,step(8.5,r.x)*smoothstep(.0,-.6,vN.y)*smoothstep(.35,.6,mot)*.6);
  vec3 al=mix(vec3(.034,.031,.030),vec3(.46,.42,.38),white)*groove; al*=.75+.5*vn(r.xz*17.+r.y*9.);
  float eye=length((r-vec3(3.05,-.42,sign(r.z)*1.18))*vec3(1.,1.4,.6)); al*=smoothstep(.05,.09,eye);
  vec3 S=uSunC*uLit; float ml=max(dot(n,uM),0.), wrap=max(dot(n,uM)*.6+.4,0.);
  vec3 c=al*(S*ml*2.6+S*vec3(1.,.55,.32)*wrap*wrap*.22+air(normalize(vec3(n.x,abs(n.y)*.6+.05,n.z)))*3.2+vec3(.030,.021,.017)*(.55+.45*n.y)*(.5+uLit)+vec3(.62,.43,.31)*uLit*pow(max(dot(n,normalize(vec3(-.62,.42,.66)))*.75+.25,0.),1.5));
  // Wet skin mirrors the sky.
  float nv=max(dot(n,V),0.), F=.022+.978*pow(1.-nv,5.); vec3 R=reflect(-V,n); vec3 sk=R.y>0.?skyLo(R,.10):air(vec3(R.x,-R.y,R.z))*.5; c+=sk*F*1.5*groove+S*pow(max(dot(R,uM),0.),60.)*.55*groove;
  // White water where it cuts the surface, and running back down in streams.
  float wl=smoothstep(.75,.0,vP.y+.35*vn(vP.xz*2.3))*uWet; float run=smoothstep(.62,.86,vn(vec2(r.x*4.+r.z*3.,r.y*.8+uTime*1.3))*.7+vn(vec2(r.x*13.,r.y*2.+uTime*2.6))*.3)*.35*uWet; c=mix(c,vec3(.62,.56,.52)*(S*(.12+.5*wrap)+vec3(.022,.014,.011)),clamp(wl*smoothstep(.3,.7,vn(vP.xz*5.+uTime*.6)+wl*.3)*.7+run,0.,.8));
  // Light through the spray at the edges.
  c+=S*vec3(1.,.62,.38)*pow(1.-nv,3.5)*max(dot(-V,uM),0.)*.30;
  c=mix(c,air(-V),smoothstep(30.,400.,dist)*.6); gl_FragColor=vec4(max(c,0.),1.);
}`;

/** Under water: what the plankton shows of it. */
const GHOST = /* glsl */ `
varying vec3 vP,vRest,vN,vT; uniform float uGlow,uTime,uLit; uniform vec3 uSunC; ${NOISE}
void main(){
  if(vP.y>.04) discard; vec3 V=normalize(cameraPosition-vP); vec3 n=normalize(vN); float d=-vP.y; float nv=max(dot(n,V),0.); vec3 r=vRest;
  float sp=vn(r.xz*5.+vec2(uTime*1.1,r.y*3.))*.5+vn(r.xz*13.+vec2(uTime*2.3,r.y*9.))*.5; float edge=pow(1.-nv,2.6); float dots=step(.93,h21(floor(r.xz*9.)+floor(r.y*9.)))*(.5+.5*sin(uTime*3.+r.x*7.));
  float tip=smoothstep(1.3,4.5,abs(r.z))+smoothstep(10.5,12.8,r.x)*.8+smoothstep(.9,.0,r.x)*.6;
  float g=((edge*1.25+.05+tip*.35)*(.35+1.5*sp*sp)+dots*.5)*uGlow; vec3 c=vec3(1.,.43,.115)*g*2.1*exp(-d*.24)*smoothstep(-.04,.45,d)+uSunC*uLit*vec3(.05,.032,.022)*max(n.y,0.)*exp(-d*.6);
  gl_FragColor=vec4(c,1.);
}`;

/**
 * White water. Each grain left the hull at its own moment, with the speed that slice hit the sea at, and has flown
 * since under gravity and air drag: its place at any time is worked out here, nothing is stored. The last quarter is
 * the jet that shoots up when the hole behind the body closes.
 */
const SPRAY_VERT = /* glsl */ `
attribute vec4 iR; attribute vec2 iS; uniform vec4 uHit[8]; uniform vec2 uAxis; uniform float uRad[8],uSmall; varying vec2 vq; varying vec3 vW; varying vec4 vS; ${NOISE}
void main(){
  bool jet=iS.y>.76; float phi=iR.x*6.28318, s=jet?iR.x*.8:.5-.5*cos(phi), side=sin(phi), k=min(s*7.,6.999); int i=int(k); float t=k-float(i);
  vec4 h=mix(uHit[i],uHit[i+1],t); float R=mix(uRad[i],uRad[i+1],t), T=${f(FEED)}; float tau=jet?.42+.34*iR.y:T*iR.y*iR.y, e=h.z-tau; vec2 Q=vec2(s*11.5+20.,side*1.4+20.);
  // Fingers: the crown never rises evenly.
  float fing=.42+.60*vn(Q*.8)+.38*vn(Q*2.6)+.18*vn(Q*7.);
  vec2 n=vec2(-uAxis.y,uAxis.x), o=n*side+uAxis*cos(phi)*.5; vec3 v; vec2 b;
  if(jet){ v=vec3((iR.z-.5)*1.5,h.w*(.18+.75*pow(iR.w,1.6)),(iS.x-.5)*1.5); b=h.xy+(vec2(iR.w,iR.z)-.5)*1.5; }
  else { float q=h.w*fing*pow(max(1.-tau/T,0.),.55)*(.38+.80*sqrt(iR.z)); float lean=.26+.46*iR.w; v=vec3(o.x*lean,1.12,o.y*lean)*q; v.xz+=(vec2(iS.x,iR.w)-.5)*.7; b=h.xy+o*(R*.95+.5*tau); }
  float soft=step(.70,fract(iS.y*7.13)); float r=soft>.5?.07+.17*iS.x:.007+.026*pow(iS.x,5.); float kd=soft>.5?1.1:.10+.25*(1.-iS.x);
  float E=(1.-exp(-kd*e))/kd; vec3 w=vec3(b.x,0.,b.y)+vec3(v.x*E,((v.y+9.81/kd)*(1.-exp(-kd*e))-9.81*e)/kd,v.z*E); vec3 now=vec3(v.x,v.y+9.81/kd,v.z)*exp(-kd*e)-vec3(0.,9.81/kd,0.);
  bool on=e>0.&&h.w>1.&&w.y>-.05&&h.z<3.5; if(soft>.5) r*=1.+1.5*e;
  // Seen for a fiftieth of a second, a fast drop is a short streak.
  vec4 c=viewMatrix*vec4(w,1.); vec2 m=(mat3(viewMatrix)*now).xy; float L=length(m); vec2 d=L>.01?m/L:vec2(0.,1.); float px=-c.z*uSmall; float rr=max(r,px*.55); float st=soft>.5?0.:L*.010;
  c.xy+=d*position.y*(rr+st)+vec2(d.y,-d.x)*position.x*rr; vq=position.xy; vW=w; vS=vec4(soft,r*r/(rr*rr)*rr/(rr+st*.6),e,iR.w*30.); gl_Position=on?projectionMatrix*c:vec4(2.,2.,2.,1.);
}`;
const SPRAY_FRAG = /* glsl */ `
varying vec2 vq; varying vec3 vW; varying vec4 vS; ${NOISE}${MOON}
void main(){
  float r=dot(vq,vq); if(r>1.) discard; vec3 V=normalize(vW-cameraPosition); float fw=pow(max(dot(V,uM),0.),6.); vec3 S=uSunC*uLit; float a,lum;
  if(vS.x>.5){ float n=vn(vq*2.1+vS.w)*.6+vn(vq*5.3+vS.w)*.4; a=(1.-r)*smoothstep(.30,.75,n+.25*(1.-r))*.34/(1.+vS.z*vS.z*2.2); lum=.30+1.05*n; }
  else { a=smoothstep(1.,.35,r)*clamp(vS.y,.10,1.); lum=.8+1.1*(1.-r); }
  a*=smoothstep(-.05,.18,vW.y); vec3 c=vec3(.84,.72,.62)*(S*(.24+.85*fw)+vec3(.030,.018,.012))*lum; gl_FragColor=vec4(c*a,a);
}`;

type Drop = { x: number; y: number; z: number; vx: number; vy: number; vz: number; r: number; on: boolean; amp: number; ph: number };
type Puff = { x: number; y: number; z: number; vx: number; vy: number; vz: number; r: number; grow: number; a: number; t: number; life: number };

export class Whale implements Chapter {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(38, 1, 0.1, 3000);
  readonly fov = 38;
  held = false;
  /** Speed of time. Read by the tests and, later, the sound. */
  flow = 1;
  mode: "swim" | "leap" = "swim";
  /** Seconds into the breath cycle or the leap. */
  t = 0;
  readonly at = new Vector3(4, -2, -20);
  yaw = 2.6;
  pitch = 0;
  roll = 0;
  splashes = 0;
  readonly drops: Drop[] = [];
  private puffs: Puff[] = [];
  private u;
  private sky: Mesh<SphereGeometry, ShaderMaterial>;
  private sea: Mesh<BufferGeometry, ShaderMaterial>;
  private body: Mesh<BufferGeometry, ShaderMaterial>;
  private skinM: ShaderMaterial;
  private ghostM: ShaderMaterial;
  private mist: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private sheet: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private fog: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private under: WebGLRenderTarget;
  private pool: WebGLRenderTarget[];
  private mPool: RawShaderMaterial;
  private fs = new Fullscreen();
  private i = 0;
  private mirror: PlanarMirror;
  private ripples: Ripples;
  private pose = { uBend: { value: new Vector2() }, uStroke: { value: new Vector2(0.35, 0) }, uFlap: { value: new Vector2(0, 0.1) } };
  private rand = rng(17);
  private points: Float32Array;
  private wet: Float32Array;
  private prev = new Float32Array(0);
  private next = 0;
  private hand = 0;
  private shake = 0;
  private slammed = false;
  private surged = false;
  /** x, z, seconds since it touched, speed it touched at. */
  private hits = SLICE.map(() => new Vector4());
  private low = new Float32Array(SLICE.length + TIP.length);
  private clear = new Uint8Array(SLICE.length + TIP.length);
  private vy = 0;
  private spin = 0;
  private crash = 0;
  private falling = false;
  private blown = false;
  private nextUp = 2.5;
  private speed = 2;
  private lead = new Vector2(4, -18);
  private from = new Vector3();
  private way = 1;
  private apex = 1;
  private dt = 0;
  private dir = new Vector3();
  private hit = new Vector3();
  private last = new Vector2();
  private lastBody = [new Vector3(), new Vector3()];
  private size = new Vector2();
  private v = new Vector3();
  private w = new Vector3();
  private right = new Vector3();
  private up = new Vector3();

  constructor(private ctx: Ctx, geometry: BufferGeometry) {
    const low = ctx.tier === "low";
    const t = ctx.textures;
    const u = (this.u = {
      tMC: { value: t.moon_c }, tMS: { value: t.moon_s }, tMH: { value: t.moon_h },
      uM: { value: new Vector3(0, 0.2, -1) }, uSun: { value: new Vector3(0, 0, 1) }, uSunC: { value: new Vector3(1, 1, 1) },
      uF: { value: new Matrix3() }, uLib: { value: new Matrix3() }, uMR: { value: 0.24 }, uLit: { value: 1 }, uTime: { value: 0 },
    });
    this.sky = new Mesh(
      new SphereGeometry(2000, 32, 24),
      new ShaderMaterial({
        side: BackSide, depthWrite: false, depthTest: false, uniforms: u,
        vertexShader: "varying vec3 vd; void main(){ vd=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
        fragmentShader: SKY_FRAG(low ? 5 : 9, low ? 4 : 5),
      }),
    );
    this.sky.renderOrder = -1;

    this.mirror = new PlanarMirror(0, low ? 0.35 : 0.5);
    this.under = new WebGLRenderTarget(4, 4, { type: HalfFloatType });
    this.ripples = new Ripples(low ? 224 : 384, AREA, 3.1, 0.42);
    this.pool = [0, 1].map(() => new WebGLRenderTarget(low ? 256 : 384, low ? 256 : 384, { type: HalfFloatType, depthBuffer: false }));
    // r: plankton that has been stirred and glows. g: foam.
    this.mPool = new RawShaderMaterial({
      glslVersion: GLSL3, depthTest: false, depthWrite: false, blending: NoBlending,
      uniforms: { t: { value: null }, uDt: { value: 0 }, uSeg: { value: Array.from({ length: 4 }, () => new Vector4()) }, uAdd: { value: Array.from({ length: 4 }, () => new Vector3()) } },
      vertexShader: "in vec3 position; out vec2 v; void main(){ v=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }",
      fragmentShader: `precision highp float; in vec2 v; out vec4 o; uniform sampler2D t; uniform float uDt; uniform vec4 uSeg[4]; uniform vec3 uAdd[4];
      void main(){ vec2 px=1./vec2(textureSize(t,0)); vec2 c=texture(t,v).rg; vec2 b=.25*(texture(t,v+vec2(px.x,0.)).rg+texture(t,v-vec2(px.x,0.)).rg+texture(t,v+vec2(0.,px.y)).rg+texture(t,v-vec2(0.,px.y)).rg);
        c=mix(c,b,min(uDt*vec2(2.2,3.),vec2(.6)))*exp(-uDt*vec2(.55,.24)); vec2 p=(v-.5)*${f(AREA)};
        for(int i=0;i<4;i++){ vec2 ab=uSeg[i].zw-uSeg[i].xy, ap=p-uSeg[i].xy; float s=clamp(dot(ap,ab)/max(dot(ab,ab),1e-5),0.,1.); float d=length(ap-ab*s)/max(uAdd[i].z,.01); c+=uAdd[i].xy*exp(-d*d*1.6); }
        vec2 e=min(v,1.-v); o=vec4(min(c,vec2(1.2,1.5))*smoothstep(0.,.06,min(e.x,e.y)),0.,1.); }`,
    });

    const W = waves(rng(3));
    const vec = (w: Wave) => `vec2(${f(w.x * w.k)},${f(w.y * w.k)})`;
    const uv = `vec2(v0.x,v0.y-(${f(OZ)}))/${f(AREA)}+.5`;
    const rows = low ? 130 : 240;
    const cols = low ? 100 : 210;
    const p = new Float32Array((rows + 1) * (cols + 1) * 3);
    const idx: number[] = [];
    for (let a = 0; a <= rows; a++)
      for (let b = 0; b <= cols; b++) {
        const r = 1.5 * Math.pow(1600 / 1.5, a / rows);
        const q = (b / cols - 0.5) * 2.3;
        const o = a * (cols + 1) + b;
        p.set([Math.sin(q) * r, 0, -Math.cos(q) * r], o * 3);
        if (a < rows && b < cols) idx.push(o, o + 1, o + cols + 1, o + 1, o + cols + 2, o + cols + 1);
      }
    const sheet = new BufferGeometry();
    sheet.setAttribute("position", new BufferAttribute(p, 3));
    sheet.setIndex(idx);
    this.sea = new Mesh(
      sheet,
      new ShaderMaterial({
        uniforms: {
          ...u, tRip: { value: null }, tPool: { value: null }, tUnder: { value: this.under.texture }, tMirror: { value: this.mirror.target.texture }, uMat: { value: this.mirror.matrix },
          uWT: { value: 0 }, uSwell: { value: 1 }, uPx: { value: 0.001 }, uUp: { value: 0 }, uTexel: { value: 1 / this.ripples.n }, uRes: { value: new Vector2(1, 1) },
        },
        vertexShader: `varying vec3 w; varying vec2 v0; varying vec4 m; uniform mat4 uMat; uniform float uWT,uSwell; uniform sampler2D tRip;
        void main(){
          vec4 p=modelMatrix*vec4(position,1.); v0=p.xz; float far=1./(1.+dot(p.xz,p.xz)*.0002);
          ${W.slice(0, 7).map((q) => `{ float a=dot(v0,${vec(q)})-uWT*${f(q.w)}+${f(q.ph)}; p.y+=cos(a)*${f(q.a)}*uSwell*far; p.xz-=vec2(${f(q.x)},${f(q.y)})*sin(a)*${f(q.a)}*uSwell*far; }`).join("\n")}
          vec2 r=${uv}; vec2 e=min(r,1.-r); if(min(e.x,e.y)>0.) p.y+=clamp(textureLod(tRip,r,0.).x,-.8,.9);
          w=p.xyz; m=uMat*vec4(p.x,0.,p.z,1.); gl_Position=projectionMatrix*viewMatrix*p; }`,
        fragmentShader: `varying vec3 w; varying vec2 v0; varying vec4 m; uniform sampler2D tRip,tMirror,tPool,tUnder; uniform float uWT,uSwell,uPx,uUp,uTexel; uniform vec2 uRes; ${NOISE}${MOON}
        vec2 g; float var; float gust;
        /* One wave train: its slope, or its share of the roughness once it is finer than a pixel. */
        void wave(vec2 k,float om,float ph,float s,vec2 fx,vec2 fz){
          float px=length(vec2(dot(k,fx),dot(k,fz))), f=smoothstep(3.,.7,px); g-=normalize(k)*sin(dot(v0,k)-uWT*om+ph)*s*f; var+=s*s*.5*(1.-f*f);
        }
        void main(){
          vec3 V=cameraPosition-w; float dist=length(V); V/=dist; g=vec2(0.); var=.00004;
          vec2 fx=dFdx(v0), fz=dFdy(v0);
          gust=.45+1.1*smoothstep(.25,.8,vn(v0*vec2(.10,.05)+vec2(uWT*.05,uWT*.09))*.6+vn(v0*.31-uWT*.11)*.4);
          ${W.map((q, i) => `wave(${vec(q)},${f(q.w)},${f(q.ph)},${f(q.a * q.k)}*uSwell${i > 6 ? "*gust" : ""},fx,fz);`).join("\n")}
          vec2 r=${uv}; vec2 e=min(r,1.-r); float in1=smoothstep(0.,.03,min(e.x,e.y));
          vec2 rg=vec2(texture2D(tRip,r+vec2(uTexel,0.)).x-texture2D(tRip,r-vec2(uTexel,0.)).x,texture2D(tRip,r+vec2(0.,uTexel)).x-texture2D(tRip,r-vec2(0.,uTexel)).x)/(2.*${f(AREA)}*uTexel)*in1;
          g+=rg/(1.+length(rg)*1.2); vec2 pool=in1>0.?texture2D(tPool,r).rg*in1:vec2(0.);
          // Foam: a lace of bubbles, thinning as it dies.
          float fo=0.; if(pool.y>.01){ vec2 q=v0*1.7+g*.6; float a=vn(q)*.5+vn(q*2.7+3.)*.3+vn(q*6.7-uWT*.3)*.2; fo=smoothstep(.72-pool.y*.62,.88-pool.y*.35,a)*min(1.,pool.y*2.); g+=(vec2(vn(q*5.),vn(q*5.+8.))-.5)*fo*.5; var+=fo*.02; }
          vec3 N=normalize(vec3(-g.x,1.,-g.y)); float sg=sqrt(var); vec2 h=normalize(V.xz);
          vec3 c=vec3(0.); float tw=0.;
          // The unresolved ripples smear the reflection up and down: the moon becomes a path of light.
          for(int i=-2;i<=2;i++){
            float t=float(i)*.85; vec3 n=normalize(N+vec3(h.x,0.,h.y)*t*sg); float nv=dot(n,V); if(nv<.03){ n=normalize(n+V*(.03-nv)); nv=.03; }
            vec3 R=reflect(-V,n); if(R.y<0.) R.y=-R.y*.6; float F=.02+.98*pow(1.-nv,5.); F*=1./(1.+var*6.);
            float k=exp(-.5*t*t)*nv; c+=skyLo(normalize(R),sg*1.1+uPx*3.)*F*k; tw+=k;
          }
          c/=max(tw,1e-4); float nv=max(dot(N,V),0.), F1=.02+.98*pow(1.-nv,5.);
          vec2 mu=m.xy/m.w+N.xz*vec2(-1.,1.)*(.03+.5/(1.+dist*.35));
          if(uUp>.001){ vec4 dr=texture2D(tMirror,clamp(mu,.002,.998)); c=mix(c,dr.rgb*F1/max(dr.a,.01),min(dr.a,1.)*.88); }
          // Through the surface: the whale, bent by the waves, and the plankton it lights.
          vec2 su=gl_FragCoord.xy/uRes+N.xz*vec2(1.,-1.)*(.55/(4.+dist)); vec3 gh=texture2D(tUnder,clamp(su,.002,.998)).rgb; float cells=vn(v0*9.)*vn(v0*23.+uWT*.4)*2.6+step(.985,h21(floor(v0*26.)))*2.4;
          c+=(gh*(1.-F1)*1.15+vec3(1.,.58,.27)*pool.x*pool.x*(.05+.42*cells)*.55*(1.-F1*.8));
          float crest=smoothstep(.0,.16,w.y); c+=vec3(.0026,.0018,.0015)+vec3(.034,.015,.006)*uSunC*uLit*(.10+crest*.55)*(1.-pow(1.-nv,3.));
          c=mix(c,vec3(.62,.56,.52)*(uSunC*uLit*(.34+.55*pow(max(dot(-V,uM),0.),4.))*.6+vec3(.022,.014,.011)),fo*(.35+.5*vn(v0*5.+g)));
          vec3 hz=air(normalize(vec3(-V.x,.004,-V.z))); c=mix(c,hz,smoothstep(60.,1100.,dist)*.8);
          gl_FragColor=vec4(max(c,0.),1.); }`,
      }),
    );

    this.skinM = new ShaderMaterial({ uniforms: { ...u, ...this.pose, uWet: { value: 0 } }, vertexShader: `${POSE} void main(){ pose(); }`, fragmentShader: SKIN });
    this.ghostM = new ShaderMaterial({ uniforms: { ...u, ...this.pose, uGlow: { value: 1 } }, vertexShader: `${POSE} void main(){ pose();
      // Seen across the water at a low angle, refraction lifts everything close to the surface.
      gl_Position=projectionMatrix*viewMatrix*vec4(vP.x,vP.y<0.?vP.y*.30:vP.y,vP.z,1.); }`, fragmentShader: GHOST });
    this.body = new Mesh(geometry, this.skinM);
    this.body.rotation.order = "YZX";

    // Skin the water runs off: a sample of the surface.
    const P = geometry.attributes.position.array;
    const count = low ? 420 : 1100;
    this.points = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const k = Math.floor(this.rand() * (P.length / 4)) * 4;
      this.points.set([P[k] / 1000, P[k + 1] / 1000, P[k + 2] / 1000], i * 3);
    }
    this.wet = new Float32Array(count);
    this.prev = new Float32Array(count * 3);

    const square = (n: number, names: [string, number][]) => {
      const g = new InstancedBufferGeometry();
      g.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      g.instanceCount = n;
      for (const [name, s] of names) g.setAttribute(name, new InstancedBufferAttribute(new Float32Array(n * s), s).setUsage(DynamicDrawUsage));
      return g;
    };
    const n = low ? 1300 : 4200;
    this.mist = new Mesh(square(n, [["iPos", 4], ["iWob", 2]]), new ShaderMaterial({ uniforms: u, vertexShader: DROP_VERT, fragmentShader: DROP_FRAG, alphaToCoverage: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: ZeroFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor }));
    for (let i = 0; i < n; i++) this.drops.push({ x: 0, y: -9, z: 0, vx: 0, vy: 0, vz: 0, r: 0, on: false, amp: 0, ph: 0 });
    // Breath and spray too fine to see as drops.
    const m = low ? 70 : 170;
    this.fog = new Mesh(
      square(m, [["iPos", 4], ["iFog", 2]]),
      new ShaderMaterial({
        uniforms: u, transparent: true, depthWrite: false, blending: AdditiveBlending,
        vertexShader: "attribute vec4 iPos; attribute vec2 iFog; varying vec2 q; varying vec2 a; varying vec3 c; void main(){ q=position.xy; a=iFog; c=iPos.xyz; vec4 v=viewMatrix*vec4(iPos.xyz,1.); v.xy+=position.xy*iPos.w; gl_Position=iPos.w<=0.?vec4(2.,2.,2.,1.):projectionMatrix*v; }",
        fragmentShader: `varying vec2 q; varying vec2 a; varying vec3 c; ${NOISE}${MOON}
        void main(){ float r=dot(q,q); if(r>1.) discard; vec2 p=q*1.6+a.y*9.; float n=vn(p+vn(p*2.)*1.2)*.6+vn(p*3.1)*.4; float d=smoothstep(1.,.1,r)*smoothstep(.28,.8,n+.18*(1.-r)); vec3 V=normalize(c-cameraPosition);
          float back=pow(max(dot(V,uM),0.),10.); gl_FragColor=vec4((uSunC*uLit*vec3(1.,.80,.64)*(.05+.42*back)+vec3(.02,.009,.004))*d*a.x,1.); gl_FragColor.a=1.; }`,
      }),
    );
    (this.fog.material as ShaderMaterial).blending = CustomBlending;
    Object.assign(this.fog.material, { blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor });
    for (let i = 0; i < m; i++) this.puffs.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 0, grow: 0, a: 0, t: 9, life: 1 });

    const grains = low ? 7000 : 26000;
    const sg = square(grains, [["iR", 4], ["iS", 2]]);
    for (const k of ["iR", "iS"]) (sg.attributes[k].array as Float32Array).forEach((_, i, A) => (A[i] = this.rand()));
    this.sheet = new Mesh(sg, new ShaderMaterial({
      uniforms: { ...u, uHit: { value: this.hits }, uAxis: { value: new Vector2(1, 0) }, uRad: { value: SLICE.map(([, r]) => r) }, uSmall: { value: 0.001 } },
      vertexShader: SPRAY_VERT, fragmentShader: SPRAY_FRAG, transparent: true, depthWrite: false,
      blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
    }));
    this.sheet.visible = false;
    this.sheet.renderOrder = 2;

    for (const o of [this.sky, this.sea, this.body, this.mist, this.fog, this.sheet]) o.frustumCulled = false;
    this.fog.renderOrder = 3;
    this.scene.add(this.sky, this.body, this.sea, this.mist, this.sheet, this.fog);
  }

  press() {
    this.held = true;
    return true;
  }
  release() {
    this.held = false;
  }
  enter() {
    this.held = false;
  }

  /** Where the horizon crosses the middle of the picture: the world turns over around it. */
  lens(out: Vector3) {
    const c = this.camera;
    c.getWorldDirection(this.v);
    this.v.y = 0;
    this.v.normalize().multiplyScalar(500);
    this.v.add(c.position).project(c);
    out.set(this.v.x, this.v.y, 0.2);
  }

  /** A point of the resting body, in the world. Same as POSE. */
  skin(x: number, y: number, z: number, out: Vector3) {
    const { uBend, uStroke, uFlap } = this.pose;
    const o = x > 2.5 && x < 8 ? Math.max(Math.abs(z) - 1.05, 0) : 0;
    const s = MID - x - o * uFlap.value.y;
    const h = y + o * uFlap.value.x;
    const tail = Math.max(x - 4.5, 0) / 8.5;
    const ph = uStroke.value.y - x * 0.3;
    const hinge = Math.max(x - 11.4, 0);
    const k = uBend.value.x + 1e-4;
    const a = -k * s + uStroke.value.x * (-0.235 * tail * Math.sin(ph) + (0.3 * tail * tail + 0.24 * Math.min(hinge * 2, 1)) * Math.cos(ph));
    out.set(Math.sin(k * s) / k - Math.sin(a) * h, -(1 - Math.cos(k * s)) / k + uStroke.value.x * (tail * tail * Math.sin(ph) - 0.24 * hinge * Math.cos(ph)) + Math.cos(a) * h, -z + uBend.value.y * s * s * 0.5);
    return out.applyMatrix4(this.body.matrixWorld);
  }

  private drop(x: number, y: number, z: number, vx: number, vy: number, vz: number, r: number) {
    const d = this.drops[this.next];
    this.next = (this.next + 1) % this.drops.length;
    Object.assign(d, { x, y, z, vx, vy, vz, r, on: true, amp: 0.16, ph: this.rand() * 6 });
  }

  private puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, r: number, grow: number, a: number, life: number) {
    const p = this.puffs.reduce((o, q) => (q.t / q.life > o.t / o.life ? q : o));
    Object.assign(p, { x, y, z, vx, vy, vz, r, grow, a, t: 0, life });
  }

  update(p: number, dt0: number, time: number) {
    const { pointer } = this.ctx;
    const finale = p > 0.655;
    this.hand = damp(this.hand, pointer.touch ? (pointer.down ? 1 : 0) : pointer.active, 1.6, dt0);
    this.light(p, dt0, time);
    this.aim();

    // Time: slow once it is out of the water, all but stopped at the top, for as long as it is held.
    const hold = this.held || finale;
    const air = this.t - 0.4 - UNDER;
    const leap = this.mode === "leap";
    const want = leap && hold && air > 0.05 && air < 1.35 ? lerp(0.42, 0.035, ss(0.15, 0.78, air)) : leap && air > 1.45 && air < 2.5 ? 0.62 : 1;
    this.flow = damp(this.flow, want, want < this.flow ? 9 : 5, dt0);
    const dt = (this.dt = dt0 * this.flow);

    if (!leap && hold && this.t > 0.2) this.start();
    if (this.mode === "leap") this.leap(dt);
    else this.swim(dt);
    this.body.position.copy(this.at);
    this.body.rotation.set(this.roll, this.yaw, this.pitch + this.nod, "YZX");
    this.body.updateMatrixWorld();

    this.touch(dt);
    this.shed(dt);
    this.fly(dt);
    this.stir(dt);
    this.ripples.step(this.ctx, dt);
    this.shake = damp(this.shake, 0, 2.6, dt0);
    const s = this.sea.material.uniforms;
    s.tRip.value = this.ripples.texture;
    s.uWT.value += dt;
    s.uSwell.value = 1 + this.shake * 0.4;
    this.sheet.material.uniforms.uSmall.value = s.uPx.value = (2 * Math.tan((this.camera.fov * RAD) / 2)) / Math.max(1, this.ctx.renderer.domElement.height);
  }

  /** Moon, its light and the camera: the first version's staging, with the moon kept behind the whale. */
  private light(p: number, dt: number, time: number) {
    const { u, camera: cam } = this;
    const { pointer, portrait } = this.ctx;
    const end = ss(0.62, 0.82, p);
    const rise = ss(0.0, 0.36, p);
    const phase = -lerp(1.8, 0.78, ss(0.05, 0.5, p)) + Math.sin(time * 0.11) * 0.08;
    const tilt = 0.24;
    const ct = Math.cos(tilt);
    const lit = (1 + Math.cos(phase) * ct) / 2;
    const k = ss(0.03, 0.5, lit);
    u.uSunC.value.set(lerp(2.1, 1.2, k), lerp(0.62, 1.1, k), lerp(0.17, 0.98, k)).multiplyScalar(lerp(1, 0.62, ss(0.3, 0.9, lit)));
    u.uLit.value = lerp(0.1, 1, Math.pow(lit, 0.8));
    u.uTime.value = time;
    const half = Math.tan((cam.fov * RAD) / 2);
    const R = lerp(lerp(15, 16, rise), 18.5, end) * RAD;
    const low = 0.46;
    let up = 12.2;
    if (portrait > 0) {
      const type = clamp(window.innerWidth * 0.057, 19, 40);
      const under = 1 - (2 * (126 + 8.7 * type)) / window.innerHeight;
      up = lerp(up, clamp((Math.atan(half * low) + Math.atan(half * under)) / RAD - R / RAD, -9, 12.2), portrait);
    }
    const el = lerp(lerp(-3 - 9 * portrait, up, rise), 10, end) * RAD;
    const az = Math.atan(0.47 * half * cam.aspect) * (1 - end) * (1 - portrait);
    const M = u.uM.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    const [cr, sr] = [Math.cos(-0.42), Math.sin(-0.42)];
    const r = this.right.set(0, 1, 0).cross(M).negate().normalize();
    const q = this.up.copy(r).cross(M);
    u.uF.value.set(r.x * cr + q.x * sr, q.x * cr - r.x * sr, -M.x, r.y * cr + q.y * sr, q.y * cr - r.y * sr, -M.y, r.z * cr + q.z * sr, q.z * cr - r.z * sr, -M.z);
    u.uMR.value = R;
    const lo = Math.sin(time * 0.07) * 0.09;
    const la = Math.sin(time * 0.053 + 1) * 0.07;
    const [cl, sl, ca, sa] = [Math.cos(lo), Math.sin(lo), Math.cos(la), Math.sin(la)];
    u.uLib.value.set(cl, 0, sl, sl * sa, ca, -cl * sa, -sl * ca, sa, cl * ca);
    const [sx, sy] = [Math.sin(phase) * ct, Math.sin(tilt)];
    u.uSun.value.set(sx * cr + sy * sr, sy * cr - sx * sr, Math.cos(phase) * ct).applyMatrix3(u.uLib.value).normalize();

    const sk = this.shake * 0.03;
    cam.position.set(pointer.x * 0.35 * this.hand, 1.55 + Math.sin(time * 0.62) * 0.06 + end * 0.3 + Math.sin(time * 47) * sk, 0);
    const pitch = Math.atan(half * lerp(low, 0, ss(0.62, 0.83, p))) + pointer.y * 0.012 * this.hand;
    cam.rotation.set(pitch + Math.sin(time * 39) * sk * 0.12, -pointer.x * 0.02 * this.hand, Math.sin(time * 0.41) * 0.006, "YXZ");
    if (p > 5 / 6) cam.rotateZ(flipAngle(p * 6 - 5));
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    this.sky.position.copy(cam.position);
    this.apex = Math.tan(az);
    if (dt > 0.2) this.shake = 0;
  }

  /** Where the pointer touches the sea, and where the whale should go. */
  private aim() {
    const { pointer, portrait } = this.ctx;
    const cam = this.camera;
    this.dir.set(pointer.x, pointer.y, 0.5).unproject(cam).sub(cam.position).normalize();
    const flat = Math.min(this.dir.y, -0.03);
    const t = clamp(-cam.position.y / flat, 3, 40);
    this.hit.set(cam.position.x + this.dir.x * t, 0, this.dir.z * t);
    const moved = Math.hypot(this.hit.x - this.last.x, this.hit.z - this.last.y);
    if (moved > 0.16) {
      if (moved < 6 && this.hand > 0.2 && this.dir.y < -0.03) this.ripples.drop(this.hit.x, this.hit.z - OZ, 0.5, Math.min(0.035, moved * 0.03));
    }
    const s = this.sim;
    const wide = lerp(1, 0.45, portrait);
    const ax = this.apex * 15 + Math.sin(s * 0.21) * 6 * wide;
    const az = -15 + Math.cos(s * 0.17) * 4;
    this.lead.set(lerp(ax, clamp(this.hit.x, -9 * wide, 11 * wide), this.hand), lerp(az, clamp(this.hit.z, -25, -15), this.hand));
  }
  private sim = 0;
  /** The body answers each stroke of the tail. */
  private nod = 0;
  private strokes = 0;
  private glide = 0;

  private swim(dt: number) {
    this.sim += dt;
    this.t += dt;
    const { uBend, uStroke, uFlap } = this.pose;
    // Steer the head towards the lead, no tighter than a whale can turn.
    const [hx, hz] = [this.at.x + Math.cos(this.yaw) * 5, this.at.z - Math.sin(this.yaw) * 5];
    let d = Math.atan2(-(this.lead.y - hz), this.lead.x - hx) - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    const far = Math.hypot(this.lead.x - hx, this.lead.y - hz);
    const turn = clamp(d * 1.1, -0.85, 0.85) * ss(0.5, 3, far) * Math.min(1, this.speed / 1.4);
    const cruise = clamp(1.8 + far * 0.3, 2.2, 4.6) * (1 - 0.35 * ss(0.3, 1.6, Math.abs(d)));
    // One breath: up, blow, the long roll of the back, tail in the air, down.
    const c = this.t - this.nextUp;
    const up = ss(-1.6, 0.3, c) * (1 - ss(1.6, 4.4, c));
    const dive = ss(1.3, 3.6, c) * (1 - ss(4.6, 7, c));
    const depth = -1.95 + up * 1.5 - dive * 1.1;
    const want = up * 0.10 * (1 - ss(0.4, 1.6, c)) - ss(0.8, 3.4, c) * (1 - ss(3.8, 5.6, c)) * 0.72;
    if (c > 8.5) {
      this.nextUp = this.t + 4 + this.rand() * 3;
      this.blown = false;
    }
    const y0 = this.at.y;
    this.at.y = damp(this.at.y, depth, 1.5, dt);
    // It goes where its nose points, except in the roll of the dive, when the back leads.
    const path = dt > 1e-5 ? Math.atan2((this.at.y - y0) / dt, Math.max(this.speed, 1)) : this.pitch;
    this.pitch = damp(this.pitch, lerp(clamp(path, -0.35, 0.13), want, ss(0.3, 1.2, c) * (1 - ss(4.6, 6.2, c))), 2, dt);
    this.roll = damp(this.roll, -turn * 0.7, 1.5, dt);
    this.yaw += turn * dt;
    uBend.value.x = damp(uBend.value.x, ss(0.5, 1.8, c) * (1 - ss(3.4, 5.4, c)) * 0.115, 2.4, dt);
    uBend.value.y = damp(uBend.value.y, -turn * 0.09, 1.5, dt);
    // A few strokes, then a glide. Strouhal number f·A/U = 0.28, as in every whale measured; flukes sweep a fifth of its length.
    const beat = this.glide > 0 ? 0.12 : 1.2 * (1 - dive * 0.75) * (1 - up * 0.35);
    const rate = Math.max(1.35, (2 * Math.PI * 0.28 * Math.max(this.speed, cruise * 0.8)) / 2.4);
    this.glide = Math.max(0, this.glide - dt);
    uStroke.value.x = damp(uStroke.value.x, beat, this.glide > 0 ? 1.1 : 1.6, dt);
    uStroke.value.y += dt * rate;
    this.strokes += dt * rate;
    if (this.strokes > 6 * Math.PI && this.speed > cruise * 0.85) {
      this.strokes = 0;
      this.glide = 1.3 + this.rand() * 1.5;
    }
    // Thrust comes twice a beat, while the flukes sweep; drag grows with the square of speed.
    const sweep = Math.cos(uStroke.value.y - 12.5 * 0.3);
    const force = 0.2 * (cruise * cruise * 1.3 * (uStroke.value.x / 1.2) * 2 * sweep * sweep - this.speed * this.speed);
    this.speed = Math.max(0.9, this.speed + force * dt);
    this.nod = damp(this.nod, uStroke.value.x * 0.05 * Math.sin(uStroke.value.y - 2.2), 6, dt);
    uFlap.value.set(damp(uFlap.value.x, Math.sin(this.sim * 0.7) * 0.10 - 0.05, 2, dt), damp(uFlap.value.y, 0.35, 1.5, dt));
    this.at.x += Math.cos(this.yaw) * this.speed * dt;
    this.at.z -= Math.sin(this.yaw) * this.speed * dt;
    this.at.z = Math.min(this.at.z, -13);
    this.ghostM.uniforms.uGlow.value = damp(this.ghostM.uniforms.uGlow.value, 1, 1.4, dt);

    // The blow: warm breath, four metres high.
    this.skin(2.75, 0.62, 0, this.w);
    if (!this.blown && c > -0.6 && this.w.y > 0.02) {
      this.blown = true;
      this.ctx.emit("splash", 0.3);
      for (let i = 0; i < (this.ctx.tier === "low" ? 12 : 24); i++) {
        const v = 3 + this.rand() * 6.5;
        this.puff(this.w.x, this.w.y + 0.1, this.w.z, (this.rand() - 0.5) * 1.1, v, (this.rand() - 0.5) * 1.1, 0.14, 0.5 + this.rand() * 0.6, 0.9, 1.6 + this.rand() * 1.8);
      }
      for (let i = 0; i < 90; i++) this.drop(this.w.x, this.w.y + 0.1, this.w.z, (this.rand() - 0.5) * 1.8, 3 + this.rand() * 5, (this.rand() - 0.5) * 1.8, 0.006 + this.rand() * 0.014);
    }
  }

  private start() {
    const { portrait } = this.ctx;
    this.mode = "leap";
    this.t = 0;
    this.slammed = this.surged = this.falling = false;
    this.hits.forEach((h) => h.set(0, 0, 0, 0));
    this.clear.fill(0);
    this.wet.fill(1);
    const z = -lerp(21, 25, portrait);
    const mid = this.apex * -z;
    const x = this.hand > 0.2 ? clamp((this.dir.x / Math.max(0.2, -this.dir.z)) * -z, mid - 1 * (1 - portrait), mid + 3.5 * (1 - portrait)) : mid;
    // It falls towards the middle of the picture, so the crash is seen whole.
    this.way = portrait > 0.5 && this.at.x < x ? 1 : -1;
    this.from.set(x + 1.6 * (1 - portrait) - this.way * 3.2 * portrait, 0, z);
  }

  private leap(dt: number) {
    this.t += dt;
    this.nod = damp(this.nod, 0, 5, dt);
    const { uBend, uStroke, uFlap } = this.pose;
    const glow = this.ghostM.uniforms.uGlow;
    // It drops out of sight first …
    if (this.t < 0.4) {
      this.at.y -= dt * 7;
      this.pitch = damp(this.pitch, -0.5, 4, dt);
      glow.value = damp(glow.value, 0, 12, dt);
      return;
    }
    // … then comes straight up from below. Ballistic from the moment its weight is out of the water.
    const t = this.t - 0.4;
    const a = t - UNDER;
    const x = a / (LAUNCH / G);
    const top = LAUNCH / G;
    const down = 1.5;
    glow.value = t < UNDER ? ss(0, 0.5, t) * 1.7 : lerp(1.2, 0.05, ss(1.5, 1.75, a)); // foam hides what is under it
    const go = 2.3 * (a - top);
    uFlap.value.set(lerp(-0.25, 0.62, ss(0.1, 1.1, x)) * (1 - ss(1.75, 3.1, a)) + Math.sin(a * 5) * 0.05, lerp(0.75, 0.02, ss(0.05, 0.9, x)) + ss(1.9, 3.4, a) * 0.3);
    uStroke.value.y += dt * (a < 0 ? 9 : 1.2 + 5 * ss(1.6, 1.8, a) * (1 - ss(2.4, 3.6, a)));
    if (a > down) {
      this.sink(dt, a);
      uBend.value.x = damp(uBend.value.x, 0.028 * Math.sin((a - down) * 7) * Math.exp(-(a - down) * 1.5), 7, dt);
      uStroke.value.x = damp(uStroke.value.x, 0.34, 3, dt);
      if (a > down + 3.7) this.settle();
      return;
    }
    const y = a < 0 ? -1 + LAUNCH * a : -1 + LAUNCH * a - 0.5 * G * a * a;
    this.at.set(this.from.x + this.way * go, y, this.from.z + 0.25 * go);
    this.vy = LAUNCH - G * a;
    this.spin = (-(13 + 29 * Math.max(x, 0)) / top) * RAD;
    this.crash = 0;
    const q = clamp(x, 0, 1.95);
    this.yaw = this.way > 0 ? -0.24 : Math.PI + 0.24;
    this.pitch = (75 - 13 * q - 14.5 * q * q) * RAD;
    this.roll = this.way * (24 * q + 17 * q * q) * RAD;
    uBend.value.set(lerp(0, -0.062, ss(-0.2, 1, x)) * (1 - ss(1.3, 1.9, x)), 0);
    uStroke.value.x = lerp(0.55, 0.12, ss(-0.4, 0.4, x));

    // The sea swells before it breaks.
    if (a > -0.42 && a < 0.12) this.ripples.drop(this.from.x - this.way * 2.4, this.from.z - OZ, 2.1, -0.055);
    if (a > -0.28 && a < 0.75) this.burst(dt, a);
  }

  /**
   * In the water again: weight, buoyancy and drag on each slice, for as much of it as is under.
   * A whale weighs what the water it displaces weighs; lungs full, a little less.
   */
  private sink(dt: number, a: number) {
    const steps = Math.max(1, Math.ceil(dt * 240));
    const h = dt / steps;
    const ahead = MID - COM;
    if (this.crash === 0 && !this.falling) {
      this.falling = true;
      this.vy += this.spin * Math.cos(this.pitch) * ahead;
    }
    let y = this.at.y + Math.sin(this.pitch) * ahead;
    const lift = G * lerp(1.05, 0.93, ss(2.6, 3.6, a));
    for (let j = 0; j < steps; j++) {
      const cp = Math.cos(this.pitch);
      const sp = Math.sin(this.pitch);
      let [F, T, I, wet] = [0, 0, 0, 0];
      SLICE.forEach(([x, r], i) => {
        const arm = COM - x;
        const deep = clamp((r - y - sp * arm) / (2 * r), 0, 1);
        const v = this.vy + this.spin * cp * arm;
        // Drag of a cylinder falling broadside: ½·Cd·ρ·2r·v² over ρ·π·r², and the water it has to drag along.
        const f = MASS[i] * deep * (lift - v * (0.9 + (0.42 / r) * Math.abs(v)));
        F += f;
        T += f * arm * cp;
        I += MASS[i] * (arm * arm + r * r * 0.5);
        wet += MASS[i] * deep;
      });
      wet /= TOTAL;
      this.vy += (F / TOTAL - G) * h;
      this.spin += (T / I - this.spin * wet * 1.5) * h;
      y += this.vy * h;
      this.pitch += this.spin * h;
      this.crash += h * wet;
    }
    this.at.y = y - Math.sin(this.pitch) * ahead;
    // Forward speed and roll die away in the water.
    const k = Math.exp(-this.crash * 1.1);
    this.at.x += this.way * 2.3 * k * dt;
    this.at.z += 0.25 * 2.3 * k * dt;
    this.roll += this.way * 1.4 * Math.exp(-this.crash * 3) * dt;
  }

  private settle() {
    this.mode = "swim";
    this.t = 0;
    this.nextUp = 4.5;
    this.blown = false;
    this.speed = 1.5;
    this.roll = Math.atan2(Math.sin(this.roll), Math.cos(this.roll));
    this.ghostM.uniforms.uGlow.value = 0.2;
  }

  /** Water thrown aside where the body comes through. */
  private burst(dt: number, a: number) {
    this.due += dt * (this.ctx.tier === "low" ? 420 : 1500) * (1 - ss(0.3, 0.75, a));
    const cx = this.from.x - this.way * 2.0;
    const cz = this.from.z - 0.4;
    while (this.due > 1) {
      this.due--;
      const h = this.rand() * 6.283;
      const r = 1.0 + this.rand() * 0.7;
      const v = 1.2 + this.rand() * 2.6;
      this.drop(cx + Math.cos(h) * r, 0.02, cz + Math.sin(h) * r, Math.cos(h) * v, 1.8 + this.rand() * 5.2, Math.sin(h) * v, 0.006 + 0.05 * Math.pow(this.rand(), 3.6));
      if (this.rand() < 0.03) this.puff(cx + Math.cos(h) * r, 0.3, cz + Math.sin(h) * r, Math.cos(h) * v * 0.6, 1 + this.rand() * 2.4, Math.sin(h) * v * 0.6, 0.5, 0.9, 0.5, 1.6 + this.rand());
    }
  }
  private due = 0;

  /** Which parts meet the water in this frame, and what each throws up. */
  private touch(dt: number) {
    const a = this.t - 0.4 - UNDER;
    const low = this.ctx.tier === "low";
    const leap = this.mode === "leap" && a > 0.3;
    let live = false;
    [...SLICE, ...TIP].forEach(([x, r], i) => {
      const slice = i < SLICE.length;
      const w = this.skin(x, 0, slice ? 0 : r, this.w);
      const y = w.y - (slice ? r : 0);
      const v = dt > 1e-5 ? (this.low[i] - y) / dt : 0;
      this.low[i] = y;
      if (y > 0.15) this.clear[i] = 1;
      const hit = leap && a > 1 && y <= 0 && this.clear[i] === 1;
      if (y <= 0) this.clear[i] = 0;
      if (!slice) {
        if (hit && v > 1.5) this.slap(w, Math.min(v, 9));
        return;
      }
      const h = this.hits[i];
      // Its neighbours' spray blends towards this place, so it has to be right before the hit as well.
      if (h.w === 0) h.set(w.x, w.z, 0, 0);
      if (h.w > 0) {
        h.z += dt;
        if (h.z < FEED) this.feed(i, dt, low);
        if (h.z < 3.5) live = true;
      } else if (hit && v > 0.8) {
        h.set(w.x, w.z, 0, Math.min(v, 9.5));
        live = true;
        this.shake = Math.max(this.shake, Math.min(1, v / 7));
        // It punches a trough; the rim of it runs outwards.
        this.ripples.drop(w.x, w.z - OZ, 0.7 + r * 0.7, -0.017 * h.w);
        for (let j = 0; j < (low ? 3 : 9); j++) {
          const side = this.rand() < 0.5 ? -1 : 1;
          this.puff(w.x + (this.rand() - 0.5) * 1.5, 0.3, w.z + side * r, (this.rand() - 0.5) * 2, h.w * (0.35 + this.rand() * 0.55), side * h.w * 0.25 * this.rand(), 0.5, 1.3, 0.5, 1.8 + this.rand() * 2);
        }
        if (!this.slammed && r > 0.8) {
          this.slammed = true;
          this.splashes++;
          this.ctx.emit("splash", 1);
        }
      }
    });
    if (this.slammed && !this.surged && this.crash > 0.55) this.surge(low);
    this.sheet.visible = live;
    this.sheet.material.uniforms.uAxis.value.set(Math.cos(this.yaw), -Math.sin(this.yaw));
  }

  /** Drops torn from the edge of the sheet: they leave with its speed. */
  private feed(i: number, dt: number, low: boolean) {
    const h = this.hits[i];
    const r = SLICE[i][1];
    const left = Math.pow(1 - h.z / FEED, 0.6);
    this.due += (dt * (low ? 260 : 950) * h.w) / 7;
    const [ax, az] = [Math.cos(this.yaw), -Math.sin(this.yaw)];
    while (this.due > 1) {
      this.due--;
      const side = this.rand() < 0.5 ? -1 : 1;
      const v = h.w * left * (0.55 + this.rand() * 0.85);
      const o = side * r * 0.95;
      const s = (this.rand() - 0.5) * 1.6;
      const u = side * v * (0.3 + this.rand() * 0.45);
      const e = (this.rand() - 0.5) * 1.6;
      this.drop(h.x + ax * s - az * o, 0.03, h.y + az * s + ax * o, ax * e - az * u, v * 1.1, az * e + ax * u, 0.004 + 0.026 * Math.pow(this.rand(), 4));
    }
  }

  /** The hole it left closes and the water has nowhere to go but up. */
  private surge(low: boolean) {
    this.surged = true;
    this.hits.forEach((h, i) => {
      if (h.w <= 0 || i > 6) return;
      this.ripples.drop(h.x, h.y - OZ, 1.3, 0.02 * h.w);
      for (let j = 0; j < (low ? 14 : 60); j++) {
        const v = h.w * (0.25 + 0.6 * this.rand());
        this.drop(h.x + (this.rand() - 0.5) * 1.6, 0.05, h.y + (this.rand() - 0.5) * 1.6, (this.rand() - 0.5) * 1.8, v, (this.rand() - 0.5) * 1.8, 0.004 + 0.03 * Math.pow(this.rand(), 4));
      }
      for (let j = 0; j < (low ? 2 : 5); j++) this.puff(h.x, 0.2, h.y, (this.rand() - 0.5) * 2, 1 + this.rand() * 2.6, (this.rand() - 0.5) * 2, 0.7, 1, 0.4, 2 + this.rand() * 1.5);
    });
  }

  /** A flipper or a fluke smacks the surface. */
  private slap(w: Vector3, v: number) {
    this.ripples.drop(w.x, w.z - OZ, 0.8, -0.022 * v);
    for (let j = 0; j < (this.ctx.tier === "low" ? 25 : 90); j++) {
      const h = this.rand() * 6.283;
      const k = v * (0.2 + this.rand() * 0.5);
      this.drop(w.x + Math.cos(h) * 0.35, 0.03, w.z + Math.sin(h) * 0.35, Math.cos(h) * k * 0.7, k, Math.sin(h) * k * 0.7, 0.004 + 0.02 * Math.pow(this.rand(), 4));
    }
  }

  /** Water running off the skin. */
  private shed(dt: number) {
    const n = this.wet.length;
    const { points: P, prev: L, wet } = this;
    let out = 0;
    for (let i = 0; i < n; i++) {
      const w = this.skin(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], this.w);
      if (w.y < 0.05) wet[i] = Math.min(1, wet[i] + dt * 4);
      else {
        out++;
        const leap = this.mode === "leap";
        if (dt > 0 && this.rand() < dt * (leap ? 5 : 1.6) * wet[i] * wet[i]) {
          const k = 0.92 / dt;
          this.drop(w.x, w.y, w.z, clamp((w.x - L[i * 3]) * k, -7, 7) + (this.rand() - 0.5) * 0.7, clamp((w.y - L[i * 3 + 1]) * k, -9, 9), clamp((w.z - L[i * 3 + 2]) * k, -7, 7) + (this.rand() - 0.5) * 0.7, 0.004 + 0.017 * Math.pow(this.rand(), 4));
        }
        wet[i] *= Math.exp(-dt * 0.75);
      }
      L[i * 3] = w.x;
      L[i * 3 + 1] = w.y;
      L[i * 3 + 2] = w.z;
    }
    this.skinM.uniforms.uWet.value = damp(this.skinM.uniforms.uWet.value, out > 0 ? 1 : 0, 2, dt);
  }

  private fly(dt: number) {
    const pos = this.mist.geometry.attributes.iPos as BufferAttribute;
    const wob = this.mist.geometry.attributes.iWob as BufferAttribute;
    const [P, Q] = [pos.array, wob.array];
    let any = 0;
    let rings = 0;
    this.drops.forEach((d, i) => {
      if (!d.on) {
        P[i * 4 + 3] = 0;
        return;
      }
      // Quadratic air drag on a sphere: a = 3·Cd·rho_air/(8·rho_water·r)·v²
      const drag = Math.min(1, (2.1e-4 / d.r) * Math.hypot(d.vx, d.vy, d.vz) * dt);
      d.vx -= d.vx * drag;
      d.vy -= d.vy * drag + G * dt;
      d.vz -= d.vz * drag;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      if (d.y < -d.r && d.vy < 0) {
        d.on = false;
        P[i * 4 + 3] = 0;
        if (d.r > 0.02 && rings++ < 6) this.ripples.drop(d.x, d.z - OZ, 0.3 + d.r * 2.4, Math.min(0.03, d.r * -d.vy * 0.05));
        return;
      }
      any++;
      d.ph += Math.min(14, Math.sqrt(5.76e-4 / d.r ** 3)) * dt;
      d.amp = damp(d.amp, 0.02, 0.9, dt);
      P[i * 4] = d.x;
      P[i * 4 + 1] = d.y;
      P[i * 4 + 2] = d.z;
      P[i * 4 + 3] = d.r;
      Q[i * 2] = d.amp;
      Q[i * 2 + 1] = d.ph;
    });
    this.mist.visible = any > 0;
    pos.needsUpdate = wob.needsUpdate = true;

    const fp = this.fog.geometry.attributes.iPos as BufferAttribute;
    const fa = this.fog.geometry.attributes.iFog as BufferAttribute;
    let some = false;
    this.puffs.forEach((q, i) => {
      q.t += dt;
      const k = q.t / q.life;
      if (k >= 1) return void fp.setW(i, 0);
      some = true;
      const drag = Math.exp(-dt * 1.9);
      q.vx = (q.vx - 0.5) * drag + 0.5;
      q.vy = (q.vy + 0.35) * drag - 0.35;
      q.vz *= drag;
      q.x += q.vx * dt;
      q.y = Math.max(0.1, q.y + q.vy * dt);
      q.z += q.vz * dt;
      q.r += q.grow * dt * (1 - k * 0.6);
      fp.setXYZW(i, q.x, q.y, q.z, q.r);
      fa.setXY(i, q.a * ss(0, 0.06, k) * (1 - k) * (1 - k), i * 0.37);
    });
    this.fog.visible = some;
    fp.needsUpdate = fa.needsUpdate = true;
  }

  /** Plankton and foam on the water. */
  private stir(dt: number) {
    const seg = this.mPool.uniforms.uSeg.value as Vector4[];
    const add = this.mPool.uniforms.uAdd.value as Vector3[];
    const moved = Math.hypot(this.hit.x - this.last.x, this.hit.z - this.last.y);
    seg[0].set(this.last.x, this.last.y - OZ, this.hit.x, this.hit.z - OZ);
    add[0].set(moved < 6 ? this.hand * Math.min(0.10, moved * 0.10) : 0, 0, 0.55);
    this.last.set(this.hit.x, this.hit.z);
    [10.5, 3.5].forEach((x, i) => {
      const w = this.skin(x, 0, 0, this.w);
      const l = this.lastBody[i];
      const near = Math.exp(-Math.abs(w.y) * 0.75);
      const cut = Math.exp(-Math.pow(w.y - (i ? 0 : 0), 2) * 1.2);
      seg[i + 1].set(l.x, l.z - OZ, w.x, w.z - OZ);
      const ok = Math.hypot(w.x - l.x, w.z - l.z) < 2 ? 1 : 0;
      add[i + 1].set(ok * dt * near * 1.1, ok * dt * cut * (this.mode === "leap" ? 1.6 : 0.10), i ? 1.5 : 1.0);
      l.copy(w);
    });
    const a = this.t - 0.4 - UNDER;
    const boil = this.mode === "leap" ? (a > -0.2 && a < 0.7 ? 1.4 : a > 1.6 && a < 3.3 ? 2.6 : 0) : 0;
    if (a > 1.4) {
      const h = this.skin(1.5, 0, 0, this.v);
      seg[3].set(h.x, h.z - OZ, 0, 0);
      this.skin(10, 0, 0, this.w);
      seg[3].z = this.w.x;
      seg[3].w = this.w.z - OZ;
    } else seg[3].set(this.from.x - this.way * 2.6, this.from.z - OZ, this.from.x - this.way * 1.2, this.from.z - OZ);
    add[3].set(boil * dt * 0.5, boil * dt, a > 1.4 ? 2.0 + ss(1.6, 3.3, a) * 1.2 : 2.3);
  }

  prerender() {
    const r = this.ctx.renderer;
    const s = this.sea.material.uniforms;
    const m = this.mPool.uniforms;
    if (this.dt > 0) {
      m.t.value = this.pool[this.i].texture;
      m.uDt.value = this.dt;
      this.fs.draw(r, this.mPool, this.pool[1 - this.i]);
      this.i = 1 - this.i;
    }
    s.tPool.value = this.pool[this.i].texture;
    const t = r.getDrawingBufferSize(this.size);
    s.uRes.value.copy(t);
    const [w, h] = [Math.round(t.x * 0.5), Math.round(t.y * 0.5)];
    if (this.under.width !== w || this.under.height !== h) {
      this.under.setSize(w, h);
      this.mirror.setSize(t.x, t.y);
    }
    const rest = [this.sky, this.sea, this.mist, this.fog, this.sheet];
    const seen = rest.map((o) => o.visible);
    r.setClearColor(0, 0);
    // The whale under water, seen from here.
    rest.forEach((o) => (o.visible = false));
    this.body.material = this.ghostM;
    r.setRenderTarget(this.under);
    r.clear();
    r.render(this.scene, this.camera);
    this.body.material = this.skinM;
    rest.forEach((o, i) => (o.visible = seen[i]));
    // What stands above the water, for its reflection. Alpha says where something is.
    this.mist.material.blending = NoBlending;
    const sheet = this.sheet.material;
    sheet.blendSrcAlpha = OneFactor;
    sheet.blendDstAlpha = OneMinusSrcAlphaFactor;
    this.mirror.render(r, this.scene, this.camera, [this.sky, this.sea, this.fog]);
    this.mist.material.blending = CustomBlending;
    sheet.blendSrcAlpha = ZeroFactor;
    sheet.blendDstAlpha = OneFactor;
    s.uUp.value = 1;
  }

  dispose() {
    for (const m of [this.sky, this.sea, this.mist, this.fog, this.sheet]) {
      m.geometry.dispose();
      m.material.dispose();
    }
    this.body.geometry.dispose();
    this.skinM.dispose();
    this.ghostM.dispose();
    this.mPool.dispose();
    this.under.dispose();
    this.pool.forEach((t) => t.dispose());
    this.mirror.dispose();
    this.ripples.dispose();
  }
}
