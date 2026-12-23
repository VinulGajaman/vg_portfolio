/**
 * About: a black sea at night under a moon that is far too close.
 * The moon is real: NASA's photographs (LROC) and measured heights (LOLA) of the near side, lit per pixel.
 * The pointer carries the sun around it. Hold: gravity goes and the sea rises in drops; let go and it all falls.
 * Lengths in metres, time in seconds. Waves follow deep-water dispersion, w² = g·k + (surface tension)·k³.
 */
import {
  BackSide, BufferAttribute, BufferGeometry, CustomBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry,
  Matrix3, Mesh, NoBlending, OneFactor, PerspectiveCamera, Scene, ShaderMaterial, SphereGeometry, Vector2, Vector3, ZeroFactor,
} from "three";
import type { Chapter, Ctx } from "../types";
import { Spray } from "../spray";
import { PlanarMirror } from "../mirror";
import { Ripples } from "../ripples";
import { NOISE } from "../glsl";
import { clamp, damp, flipAngle, lerp, rng, ss } from "../util";

export const G = 9.81;
const AREA = 20; // square of simulated ripples …
const OZ = -11; // … centred here
const RAD = Math.PI / 180;

/** The moon, the air around it and the light it gives. Shared by the sky, the sea and every drop. */
export const MOON = /* glsl */ `
uniform sampler2D tMC,tMS,tMH; uniform vec3 uM,uSun,uSunC; uniform mat3 uF,uLib; uniform float uMR,uLit,uTime;
vec2 lonlat(vec3 l){ return vec2(atan(l.x,l.z)*.2864789+.5,asin(clamp(l.y,-1.,1.))*.3183099+.5); }
float slope(float e){ e=e*2.-1.; return e*abs(e)*.8; }
vec3 ext(float y){ return exp(-vec3(.75,1.5,2.9)*.030/(max(y,0.)+.034)); }
/* Albedo with the contrast and the near-neutral grey the eye sees. */
vec3 rock(vec3 c){ float l=dot(c,vec3(.3,.59,.11)); return pow(mix(vec3(l),c,.45),vec3(1.55))*3.; }
/* Soft moon for reflections and refractions. blur: radians. */
vec4 moonLo(vec3 d,float blur){
  float s=sin(uMR); vec2 q=vec2(dot(d,uF[0]),dot(d,uF[1]))/s; float r=length(q), b=blur/s+.004;
  float a=(1.-smoothstep(1.-b,1.+b,r))*step(0.,dot(d,uM)); if(a<=0.) return vec4(0.);
  q*=min(1.,.999/max(r,1e-4)); vec3 v=uLib*vec3(q,sqrt(1.-dot(q,q)));
  vec3 c=textureLod(tMC,lonlat(v),clamp(log2(blur*700.+1.),0.,8.)).rgb; float e=dot(v,uSun);
  return vec4(rock(c)*smoothstep(-.04-b*.5,.34+b*.5,e)*uSunC*ext(d.y),a);
}
vec3 air(vec3 d){
  float y=max(d.y,0.), o=max(acos(clamp(dot(d,uM),-1.,1.))-uMR,0.);
  vec3 c=mix(vec3(.022,.013,.010),vec3(.0022,.0019,.0022),pow(y,.42))*(.35+.85*uLit);
  // The ember behind the hero, now behind the moon.
  c+=(.4+.6*uLit)*(vec3(.52,.125,.016)*exp(-o*11.)+vec3(.105,.024,.005)*exp(-o*2.7)+vec3(.40,.105,.018)*exp(-y*17.-o*1.5));
  return c;
}
vec3 skyLo(vec3 d,float blur){ vec4 m=moonLo(d,blur); return air(d)*(1.-m.a*.5)+m.rgb*m.a; }
`;

export const SKY_FRAG = (steps: number, oct: number) => /* glsl */ `
varying vec3 vd; ${NOISE}${MOON}
float fb(vec2 p){ float a=.5,s=0.; for(int i=0;i<${oct};i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
float H(vec3 l){ return (textureLod(tMH,lonlat(l),0.).r*18.-9.)*(1.5/1737.4); }
void main(){
  vec3 d=normalize(vd); vec3 c=air(d);
  // Stars, each in its own cell.
  vec2 g=d.xz/(1.+abs(d.y))*150.; vec2 id=floor(g); float st=h21(id); vec2 at=vec2(h21(id+7.1),h21(id+3.7))*.6+.2;
  float sr=length(fract(g)-at); float star=step(.972,st)*smoothstep(.16,.02,sr)*pow(h21(id+1.3),3.)*(.75+.25*sin(uTime*(1.+st*3.)+st*400.));
  // Moon disc.
  vec2 q=vec2(dot(d,uF[0]),dot(d,uF[1]))/sin(uMR); float r=length(q), w=fwidth(r)*1.4+1e-5;
  float a=(1.-smoothstep(1.-w,1.,r))*step(0.,dot(d,uM));
  vec2 k=q*min(1.,.9995/max(r,1e-4)); float vz=sqrt(1.-dot(k,k)); vec3 v=uLib*vec3(k,vz);
  vec2 uv=lonlat(v), dx=dFdx(uv), dy=dFdy(uv);
  float o=max(acos(clamp(dot(d,uM),-1.,1.))-uMR,0.);
  c+=star*(1.-a)*vec3(.9,.95,1.1)*(1.3-uLit*.6)*smoothstep(.02,.22,d.y)*smoothstep(0.,.35,o+.1*(1.-uLit));
  if(a>0.){
    vec3 alb=textureGrad(tMC,uv,dx,dy).rgb; vec2 hy=vec2(1.,.5);
    float sx=slope(textureGrad(tMS,uv*hy+vec2(0.,.5),dx*hy,dy*hy).r), sy=slope(textureGrad(tMS,uv*hy,dx*hy,dy*hy).r);
    float cl=max(sqrt(1.-v.y*v.y),1e-3); vec3 E=vec3(v.z,0.,-v.x)/cl, Nn=cross(v,E);
    // Relief flattens towards the limb, where one pixel covers whole mountain ranges.
    float limb=smoothstep(0.,.3,vz); vec3 n=normalize(v-(E*sx+Nn*sy)*1.9*limb);
    float el=dot(v,uSun), m0=max(dot(n,uSun),0.), sh=1.;
    if(el>-.13&&el<.5&&m0>0.){
      // Walk from this point towards the sun over the measured relief: long shadows across crater floors.
      vec3 T=normalize(uSun-v*el); float h0=H(v)+.00025, te=el/sqrt(1.-el*el), t=.0045;
      for(int i=0;i<${steps};i++){ float hr=h0+t*te+.5*t*t; sh=min(sh,1.-smoothstep(-.35,1.,(H(normalize(v+T*t))-hr)/(t*.03+.0002))); t*=1.5; }
    } else if(el<=-.13) sh=0.;
    m0*=mix(smoothstep(-.02,.06,el),sh,limb); float ls=2.*m0/(m0+vz+.08);
    vec3 lit=rock(alb)*mix(ls,m0*1.5,.38);
    vec3 mo=lit*uSunC*ext(d.y)+alb*vec3(.022,.014,.011)*(1.1-uLit);
    c=mix(c,mo+air(d)*.42,a);
  }
  // Thin high cloud, drawn out by the wind, silver where the moon stands behind it.
  if(d.y>.004){
    vec2 u=d.xz/(d.y+.16); u=vec2(u.x*.75,u.y*1.9)+vec2(uTime*.011,uTime*.003); float wv=fb(u*.9+4.);
    float n=fb(u*1.5+vec2(wv*2.4,wv)); float cl=smoothstep(.47,.86,n)*smoothstep(.004,.07,d.y)*smoothstep(1.,.25,d.y);
    float edge=cl*(1.-cl)*4.; vec3 s=uSunC*uLit*ext(d.y);
    vec3 cc=air(d)*.75+(s*vec3(1.,.72,.5)*(.02+.16*exp(-o*7.))+vec3(.62,.16,.025)*uLit*exp(-o*3.4)*.5)*(.35+.65*edge)*(.6+.8*fb(u*4.+9.));
    c=mix(c,cc,cl*.55);
  }
  gl_FragColor=vec4(max(c,0.),1.);
}`;

export type Wave = { x: number; y: number; k: number; w: number; a: number; ph: number };

/** Eighteen wave trains from 11 m down to 8 cm, fanning out around the wind as they get shorter. */
export function waves(rand: () => number): Wave[] {
  return Array.from({ length: 18 }, (_, i) => {
    const f = i / 17;
    const len = 11 * Math.pow(0.08 / 11, f) * (0.9 + rand() * 0.2);
    const k = (2 * Math.PI) / len;
    const dir = 1.95 + (rand() - 0.5) * lerp(0.7, 3, Math.pow(f, 0.7));
    return { x: Math.cos(dir), y: Math.sin(dir), k, w: Math.sqrt(G * k + 7.3e-5 * k ** 3), a: lerp(0.034, 0.066, f) / k, ph: rand() * 6.283 };
  });
}
export const f = (x: number) => x.toFixed(5);

export const DROP_VERT = /* glsl */ `
attribute vec4 iPos; attribute vec2 iWob; varying vec2 vq; varying vec3 vR,vU,vB,vC; varying vec2 vS; varying float vr;
void main(){
  vec4 c=viewMatrix*vec4(iPos.xyz,1.); vec3 b=-normalize(c.xyz), r=normalize(cross(vec3(0.,1.,0.),b)), u=cross(b,r);
  vS=vec2(1.+iWob.x*sin(iWob.y),1.-iWob.x*sin(iWob.y)); vq=position.xy*1.04; vr=iPos.w;
  vec3 p=c.xyz+(r*vq.x*vS.x+u*vq.y*vS.y)*iPos.w; mat3 W=transpose(mat3(viewMatrix)); vR=W*r; vU=W*u; vB=W*b; vC=iPos.xyz;
  gl_Position=iPos.w<=0.?vec4(2.,2.,2.,1.):projectionMatrix*vec4(p,1.);
}`;
export const DROP_FRAG = /* glsl */ `
varying vec2 vq; varying vec3 vR,vU,vB,vC; varying vec2 vS; varying float vr; ${MOON}
/* What a drop sees: sky above, dark sea with the moon's glitter below. */
vec3 around(vec3 d,float b){
  vec3 up=skyLo(vec3(d.x,abs(d.y),d.z),b)*1.25;
  vec3 r=vec3(d.x,-d.y,d.z); float F=.03+.97*pow(1.-r.y,5.); vec4 m=moonLo(normalize(vec3(r.x,r.y*.55+.05,r.z)),.12);
  vec3 down=vec3(.0055,.0035,.0027)*(.4+uLit)+(air(r)*1.4+m.rgb*m.a*.42)*min(1.,F*2.);
  return mix(down,up,smoothstep(-.02,.02,d.y));
}
void main(){
  float r2=dot(vq,vq), r=sqrt(r2), w=fwidth(r); float a=1.-smoothstep(1.-w,1.,r); if(a<=.01) discard;
  vec2 q=vq*min(1.,.999/max(r,1e-4)); float z=sqrt(1.-dot(q,q));
  vec3 p=vR*q.x+vU*q.y+vB*z; vec3 n=normalize(vR*q.x/vS.x+vU*q.y/vS.y+vB*z);
  vec3 I=normalize(vC+p*vr-cameraPosition);
  // In through the front, across the drop, out through the back. A softer index than real water (1.33): the
  // moon in each drop comes out larger and the dark ring round it thinner, as in a long exposure.
  vec3 t1=refract(I,n,1./1.2); vec3 p2=n+t1*(-2.*dot(n,t1)); vec3 t2=refract(t1,-p2,1.2); if(dot(t2,t2)<.1) t2=reflect(t1,-p2);
  float blur=clamp(length(fwidth(t2))*.6,.002,.25);
  float F=.03+.97*pow(1.-max(dot(n,-I),0.),4.);
  vec3 rf=reflect(I,n); vec3 c=around(t2,blur)*(1.-F)*.97+around(rf,.03)*F;
  // Pin-sharp glint of the moon on the skin.
  c+=uSunC*uLit*pow(max(dot(rf,uM),0.),300.)*1.6+uSunC*uLit*vec3(.085,.045,.025)*pow(1.-z,2.5);
  gl_FragColor=vec4(c,a);
}`;

type Drop = { x: number; y: number; z: number; vx: number; vy: number; vz: number; r: number; hx: number; hz: number; wait: number; up: boolean; amp: number; ph: number };

export class Moon implements Chapter {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(38, 1, 0.1, 3000);
  readonly fov = 38;
  /** Gravity now, m/s². Read by the tests and, later, the sound. */
  gravity = G;
  held = false;
  /** Sun's angle round the moon from the visitor's side: 0 full, ±PI new. */
  phase = -2.7;
  tilt = 0.2;
  readonly drops: Drop[] = [];
  private u;
  private sky: Mesh<SphereGeometry, ShaderMaterial>;
  private sea: Mesh<BufferGeometry, ShaderMaterial>;
  private mist: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private pos: InstancedBufferAttribute;
  private wob: InstancedBufferAttribute;
  private mirror: PlanarMirror;
  private ripples: Ripples;
  private spray: Spray;
  private rand = rng(11);
  private hand = 0;
  private since = 0;
  private wasUp = false;
  private hit = new Vector3(0, 0, -9);
  private dir = new Vector3();
  private last = new Vector2();
  private size = new Vector2();
  private v = new Vector3();
  private right = new Vector3();
  private up = new Vector3();
  private shake = 0;
  private quiet = 0;

  constructor(private ctx: Ctx) {
    const { scene } = this;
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
    this.sky.frustumCulled = false;

    this.mirror = new PlanarMirror(0, low ? 0.35 : 0.5);
    this.ripples = new Ripples(low ? 192 : 288, AREA, 1.9, 0.5);
    const W = waves(rng(3));
    const vec = (w: Wave) => `vec2(${f(w.x * w.k)},${f(w.y * w.k)})`;
    // Fan-shaped sheet: fine near the camera, coarse at the horizon.
    const rows = low ? 110 : 190;
    const cols = low ? 90 : 170;
    const p = new Float32Array((rows + 1) * (cols + 1) * 3);
    const idx: number[] = [];
    for (let i = 0; i <= rows; i++)
      for (let j = 0; j <= cols; j++) {
        const r = 1.5 * Math.pow(1600 / 1.5, i / rows);
        const a = (j / cols - 0.5) * 2.5;
        const o = i * (cols + 1) + j;
        p.set([Math.sin(a) * r, 0, -Math.cos(a) * r], o * 3);
        if (i < rows && j < cols) idx.push(o, o + 1, o + cols + 1, o + 1, o + cols + 2, o + cols + 1);
      }
    const sheet = new BufferGeometry();
    sheet.setAttribute("position", new BufferAttribute(p, 3));
    sheet.setIndex(idx);
    this.sea = new Mesh(
      sheet,
      new ShaderMaterial({
        uniforms: { ...u, tRip: { value: null }, tMirror: { value: this.mirror.target.texture }, uMat: { value: this.mirror.matrix }, uWT: { value: 0 }, uSwell: { value: 1 }, uPx: { value: 0.001 }, uUp: { value: 0 }, uTexel: { value: 1 / this.ripples.n } },
        vertexShader: `varying vec3 w; varying vec2 v0; varying vec4 m; uniform mat4 uMat; uniform float uWT,uSwell; uniform sampler2D tRip;
        void main(){
          vec4 p=modelMatrix*vec4(position,1.); v0=p.xz; float far=1./(1.+dot(p.xz,p.xz)*.0002);
          ${W.slice(0, 7).map((q) => `{ float a=dot(v0,${vec(q)})-uWT*${f(q.w)}+${f(q.ph)}; p.y+=cos(a)*${f(q.a)}*uSwell*far; p.xz-=vec2(${f(q.x)},${f(q.y)})*sin(a)*${f(q.a)}*uSwell*far; }`).join("\n")}
          vec2 r=vec2(v0.x,v0.y-(${f(OZ)}))/${f(AREA)}+.5; vec2 e=min(r,1.-r); if(min(e.x,e.y)>0.) p.y+=clamp(textureLod(tRip,r,0.).x,-.2,.2);
          w=p.xyz; m=uMat*vec4(p.x,0.,p.z,1.); gl_Position=projectionMatrix*viewMatrix*p; }`,
        fragmentShader: `varying vec3 w; varying vec2 v0; varying vec4 m; uniform sampler2D tRip,tMirror; uniform float uWT,uSwell,uPx,uUp,uTexel; ${NOISE}${MOON}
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
          vec2 r=vec2(v0.x,v0.y-(${f(OZ)}))/${f(AREA)}+.5; vec2 e=min(r,1.-r); float in1=smoothstep(0.,.03,min(e.x,e.y));
          vec2 rg=vec2(texture2D(tRip,r+vec2(uTexel,0.)).x-texture2D(tRip,r-vec2(uTexel,0.)).x,texture2D(tRip,r+vec2(0.,uTexel)).x-texture2D(tRip,r-vec2(0.,uTexel)).x)/(2.*${f(AREA)}*uTexel)*in1;
          g+=rg/(1.+length(rg)*1.6);
          vec3 N=normalize(vec3(-g.x,1.,-g.y)); float sg=sqrt(var); vec2 h=normalize(V.xz);
          vec3 c=vec3(0.); float tw=0.;
          // The unresolved ripples smear the reflection up and down: the moon becomes a path of light.
          for(int i=-2;i<=2;i++){
            float t=float(i)*.85; vec3 n=normalize(N+vec3(h.x,0.,h.y)*t*sg); float nv=dot(n,V); if(nv<.03){ n=normalize(n+V*(.03-nv)); nv=.03; }
            vec3 R=reflect(-V,n); if(R.y<0.) R.y=-R.y*.6; float F=.02+.98*pow(1.-nv,5.); F*=1./(1.+var*6.);
            float k=exp(-.5*t*t)*nv; c+=skyLo(normalize(R),sg*1.1+uPx*3.)*F*k; tw+=k;
          }
          c/=max(tw,1e-4);
          vec2 mu=m.xy/m.w+N.xz*vec2(-1.,1.)*(.05+.5/(1.+dist*.35));
          if(uUp>.001){ vec4 dr=texture2D(tMirror,clamp(mu,.002,.998)); float F=.02+.98*pow(1.-max(dot(N,V),0.),5.); c=mix(c,dr.rgb*F/max(dr.a,.01),min(dr.a,1.)*.85); }
          // Light that went into the water and came back out through the thin crests.
          float crest=smoothstep(.0,.16,w.y); c+=vec3(.0026,.0018,.0015)+vec3(.034,.015,.006)*uSunC*uLit*(.10+crest*.55)*(1.-pow(1.-max(dot(N,V),0.),3.));
          vec3 hz=air(normalize(vec3(-V.x,.004,-V.z))); c=mix(c,hz,smoothstep(60.,1100.,dist)*.8);
          gl_FragColor=vec4(max(c,0.),1.); }`,
      }),
    );
    this.sea.frustumCulled = false;

    // The drops: one camera-facing square each, ray-traced as a sphere of water in the fragment shader.
    const n = low ? 900 : 2800;
    const quad = new InstancedBufferGeometry();
    quad.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    quad.setIndex([0, 1, 2, 0, 2, 3]);
    quad.instanceCount = n;
    this.pos = new InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
    this.wob = new InstancedBufferAttribute(new Float32Array(n * 2), 2).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
    quad.setAttribute("iPos", this.pos);
    quad.setAttribute("iWob", this.wob);
    this.mist = new Mesh(quad, new ShaderMaterial({ uniforms: u, vertexShader: DROP_VERT, fragmentShader: DROP_FRAG, alphaToCoverage: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: ZeroFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor }));
    this.mist.frustumCulled = false;
    this.mist.visible = false;
    for (let i = 0; i < n; i++) {
      const near = this.rand() < 0.16;
      const d = near ? lerp(2.4, 6, this.rand()) : 5 + 24 * Math.pow(this.rand(), 1.5);
      const a = (this.rand() - 0.5) * (near ? 1.7 : 1.25);
      const big = this.rand() < 0.014;
      const r = big ? lerp(0.13, 0.24, this.rand()) : 0.008 + 0.1 * Math.pow(this.rand(), 4);
      this.drops.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: near ? Math.min(r, 0.07) : r, hx: Math.sin(a) * d, hz: -Math.cos(a) * d, wait: this.rand(), up: false, amp: 0, ph: 0 });
    }

    scene.add(this.sky, this.sea, this.mist);
    this.spray = new Spray(ctx, scene, this.ripples, this.rand, 0.03, [0.14, 0.008], OZ);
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

  update(p: number, dt: number, time: number) {
    const { u } = this;
    const { pointer, portrait } = this.ctx;
    const end = ss(0.62, 0.82, p);
    const free = p > 0.655;
    const lift = this.held || free;

    // Gravity: gone at once when let go of, back at once when wanted. Past the end the moon's own pull takes over.
    const g = lift ? lerp(-0.12, -3.2, ss(0.8, 0.95, p)) : G;
    this.gravity = lift ? damp(this.gravity, g, 5, dt) : G;
    if (lift && !this.wasUp) this.since = 0;
    if (!lift && this.wasUp) this.quiet = 0;
    this.wasUp = lift;
    this.since += dt;

    // The sun, carried by the pointer; by the scroll and the clock when nobody carries it.
    this.hand = damp(this.hand, pointer.touch ? (pointer.down ? 1 : 0) : pointer.active, 1.6, dt);
    const auto = -lerp(2.75, 0.62, ss(0.1, 0.62, p)) + Math.sin(time * 0.17) * 0.13;
    // Full a little right of the middle, so that most places give the craters a shadow.
    const c = clamp(pointer.x * 1.06, -1, 1) - 0.3;
    const carried = c * (c < 0 ? 2.2 : 3.9);
    this.phase = damp(this.phase, lerp(auto, carried, this.hand), 2.6, dt);
    this.tilt = damp(this.tilt, lerp(0.24, pointer.y * 0.62, this.hand), 2.6, dt);
    const ct = Math.cos(this.tilt);
    const lit = (1 + Math.cos(this.phase) * ct) / 2;
    const k = ss(0.03, 0.5, lit);
    // Thin: copper, and the eye opens up. Full: silver.
    u.uSunC.value.set(lerp(2.1, 1.2, k), lerp(0.62, 1.12, k), lerp(0.17, 1.02, k)).multiplyScalar(lerp(1, 0.6, ss(0.3, 0.9, lit)));
    u.uLit.value = lerp(0.1, 1, Math.pow(lit, 0.8));
    u.uTime.value = time;

    // The moon comes up out of the sea, then comes closer than it should.
    const rise = ss(0.0, 0.36, p);
    const half = Math.tan((this.camera.fov * RAD) / 2);
    const R = lerp(lerp(15, 16, rise), 21, end) * RAD * (1 + 0.004 * Math.sin(time * 0.5));
    // Horizon height in NDC, below the middle. Upright screens keep the top for the copy: the moon's upper edge
    // sits just under the last line, and the sea below stays open.
    const low = 0.46;
    let up = 12.2;
    if (portrait > 0) {
      const type = clamp(window.innerWidth * 0.057, 19, 40);
      const under = 1 - (2 * (126 + 8.7 * type)) / window.innerHeight;
      up = lerp(up, clamp((Math.atan(half * low) + Math.atan(half * under)) / RAD - R / RAD, -9, 12.2), portrait);
    }
    const el = lerp(lerp(-3 - 9 * portrait, up, rise), 11, end) * RAD;
    // Beside the copy on wide screens; in the middle on phones, and for the finale.
    const az = Math.atan(0.47 * half * this.camera.aspect) * (1 - end) * (1 - portrait);
    const M = u.uM.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    const roll = -0.42;
    this.right.set(0, 1, 0).cross(M).negate().normalize();
    this.up.copy(this.right).cross(M);
    const [cr, sr] = [Math.cos(roll), Math.sin(roll)];
    const [r, q] = [this.right, this.up];
    u.uF.value.set(r.x * cr + q.x * sr, q.x * cr - r.x * sr, -M.x, r.y * cr + q.y * sr, q.y * cr - r.y * sr, -M.y, r.z * cr + q.z * sr, q.z * cr - r.z * sr, -M.z);
    u.uMR.value = R;
    // Libration: the slow nod that makes it a ball and not a disc.
    const lo = Math.sin(time * 0.07) * 0.09;
    const la = Math.sin(time * 0.053 + 1) * 0.07;
    const [cl, sl, ca, sa] = [Math.cos(lo), Math.sin(lo), Math.cos(la), Math.sin(la)];
    u.uLib.value.set(cl, 0, sl, sl * sa, ca, -cl * sa, -sl * ca, sa, cl * ca);
    // Sun as seen on the screen, turned into the moon's own frame.
    const sx = Math.sin(this.phase) * ct;
    const sy = Math.sin(this.tilt);
    u.uSun.value.set(sx * cr + sy * sr, sy * cr - sx * sr, Math.cos(this.phase) * ct).applyMatrix3(u.uLib.value).normalize();

    // Camera: low over the water, breathing with the swell.
    const cam = this.camera;
    this.shake = damp(this.shake, 0, 3.2, dt);
    const sk = this.shake * 0.02;
    cam.position.set(pointer.x * 0.35 * this.hand, 1.25 + Math.sin(time * 0.62) * 0.06 + end * 0.5 + Math.sin(time * 47) * sk, 0);
    const pitch = Math.atan(half * lerp(low, 0, ss(0.62, 0.83, p))) + pointer.y * 0.012 * this.hand;
    cam.rotation.set(pitch + Math.sin(time * 39) * sk * 0.12, -pointer.x * 0.02 * this.hand, Math.sin(time * 0.41) * 0.006, "YXZ");
    if (p > 5 / 6) cam.rotateZ(flipAngle(p * 6 - 5));
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    this.sky.position.copy(cam.position);

    this.touch();
    this.fly(dt, p);
    this.spray.step(dt);
    this.ripples.step(this.ctx, dt);
    const s = this.sea.material.uniforms;
    s.tRip.value = this.ripples.texture;
    // Slower, rounder waves while gravity is weak.
    s.uWT.value += dt * Math.sqrt(clamp(Math.abs(this.gravity) / G, 0.02, 1));
    s.uSwell.value = damp(s.uSwell.value, lift ? 1.35 : 1 + this.shake * 0.5, 1.8, dt);
    s.uPx.value = (2 * half) / Math.max(1, this.ctx.renderer.domElement.height);
    this.spray.points.material.uniforms.uTint.value.set(u.uSunC.value.x, u.uSunC.value.y, u.uSunC.value.z).multiplyScalar(0.15 + 0.85 * lit);
  }

  /** The pointer on the water: a wake where it moves, and the middle of the lift when held. */
  private touch() {
    const { pointer } = this.ctx;
    const cam = this.camera;
    this.dir.set(pointer.x, pointer.y, 0.5).unproject(cam).sub(cam.position).normalize();
    if (this.dir.y > -0.02) {
      this.hit.set(this.dir.x * 9, 0, -9);
      return;
    }
    const t = -cam.position.y / this.dir.y;
    this.hit.set(cam.position.x + this.dir.x * t, 0, this.dir.z * t);
    const moved = Math.hypot(this.hit.x - this.last.x, this.hit.z - this.last.y);
    if (moved > 0.14) {
      if (moved < 5 && this.hand > 0.2) this.ripples.drop(this.hit.x, this.hit.z - OZ, 0.36, Math.min(0.03, moved * 0.03));
      this.last.set(this.hit.x, this.hit.z);
    }
  }

  private fly(dt: number, p: number) {
    const lift = this.wasUp;
    const g = this.gravity;
    const cam = this.camera.position;
    const { pointer } = this.ctx;
    const pull = this.held ? 1 : 0.35 * this.hand;
    const P = this.pos.array;
    const Q = this.wob.array;
    // A hand near the horizon points far out to sea: the lift still starts within reach.
    const near = Math.min(1, 12 / Math.max(1, Math.hypot(this.hit.x, this.hit.z)));
    let any = 0;
    let hits = 0;
    let hard = 0;
    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i];
      if (!d.up) {
        // The lift spreads outwards from the hand.
        const far = Math.hypot(d.hx - this.hit.x * near, d.hz - this.hit.z * near);
        if (lift && this.since > far * 0.07 + d.wait * 2.2) {
          d.up = true;
          d.x = d.hx + cam.x;
          d.z = d.hz;
          d.y = -d.r;
          d.vx = (this.rand() - 0.5) * 0.12;
          d.vz = (this.rand() - 0.5) * 0.12;
          d.vy = 0.28 + this.rand() * 0.75 + 0.012 / (d.r + 0.02);
          d.amp = 0.17;
          d.ph = this.rand() * 6;
          this.ripples.drop(d.x, d.z - OZ, 0.2 + d.r * 1.6, 0.004 + d.r * 0.09);
        } else {
          P[i * 4 + 3] = 0;
          continue;
        }
      }
      // Quadratic air drag on a sphere: a = 3·Cd·rho_air/(8·rho_water·r)·v²
      const v = Math.hypot(d.vx, d.vy, d.vz);
      const drag = Math.min(1, ((2.1e-4 / d.r) * v + (lift ? 0.22 : 0)) * dt);
      d.vx -= d.vx * drag;
      d.vy -= (d.vy - (lift ? 0.3 : 0)) * drag;
      d.vz -= d.vz * drag;
      d.vy -= g * dt;
      if (lift && pull > 0.02) {
        // Drawn to the line of sight through the pointer, and round it.
        const depth = -(d.z - cam.z);
        const k = depth / Math.max(0.2, -this.dir.z);
        const ox = cam.x + this.dir.x * k - d.x;
        const oy = Math.max(0.5, cam.y + this.dir.y * k) - d.y;
        const o = Math.hypot(ox, oy) / Math.max(1, depth * 0.18);
        if (o < 2.4) {
          const a = (pull * 1.5 * Math.exp(-o * o * 0.7) * dt * Math.min(1, depth * 0.16)) / Math.max(o, 0.3);
          d.vx += (ox * 0.5 - oy * 0.65) * a;
          d.vy += (oy * 0.5 + ox * 0.65) * a;
          d.vx += pointer.vx * 0.25 * a;
          d.vy += pointer.vy * 0.25 * a;
        }
      }
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      // Lowest free oscillation of a drop: w² = 8·sigma/(rho·r³)
      d.ph += Math.min(14, Math.sqrt(5.76e-4 / d.r ** 3)) * dt;
      d.amp = damp(d.amp, lift ? 0.03 : 0.01, 0.9, dt);
      if (d.vy < 0 && d.y < -d.r * 0.4) {
        d.up = false;
        P[i * 4 + 3] = 0;
        const s = -d.vy;
        this.ripples.drop(d.x, d.z - OZ, 0.2 + d.r * 2.4, Math.min(0.04, d.r * s * 0.055));
        if (d.r > 0.02) this.spray.splash(d.x, d.z, s * 0.5, d.r * 2.2, 2);
        hits++;
        hard += d.r * s;
        continue;
      }
      // Lost to the sky: the sea sends another one up.
      if (d.y > 11 + d.wait * 5 || Math.abs(d.x) > 26) {
        d.up = false;
        if (p > 0.8) d.wait = 9;
        P[i * 4 + 3] = 0;
        continue;
      }
      any++;
      P.set([d.x, d.y, d.z, d.r * ss(-d.r, d.r * 1.5, d.y)], i * 4);
      Q[i * 2] = d.amp;
      Q[i * 2 + 1] = d.ph;
    }
    if (p < 0.7) for (const d of this.drops) if (d.wait > 1) d.wait = this.rand();
    this.mist.visible = any > 0;
    this.pos.needsUpdate = this.wob.needsUpdate = true;
    this.shake = Math.min(1, this.shake + hard * 0.03);
    this.quiet -= dt;
    if (hits > 3 && this.quiet <= 0) {
      this.ctx.emit("splash", clamp(hard / 6));
      this.quiet = 0.12;
    }
  }

  prerender() {
    const r = this.ctx.renderer;
    this.sea.material.uniforms.uUp.value = this.mist.visible ? 1 : 0;
    if (!this.mist.visible) return;
    const t = r.getDrawingBufferSize(this.size);
    if (this.mirror.target.width !== Math.round(t.x * this.mirror.scale)) this.mirror.setSize(t.x, t.y);
    // Only the drops: sky and moon are worked out exactly in the sea's own shader. Alpha says where a drop is.
    r.setClearColor(0, 0);
    this.mist.material.blending = NoBlending;
    this.mirror.render(r, this.scene, this.camera, [this.sky, this.sea, this.spray.points]);
    this.mist.material.blending = CustomBlending;
  }

  dispose() {
    for (const m of [this.sky, this.sea, this.mist]) {
      m.geometry.dispose();
      m.material.dispose();
    }
    this.spray.dispose();
    this.mirror.dispose();
    this.ripples.dispose();
  }
}
