/**
 * The open sea at sunset: waves, sky and sun, shared by the scenes that stand in it, so that one runs into the next
 * without a seam. Lengths in metres, time in seconds.
 */
import {
  GLSL3, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, NoBlending, RawShaderMaterial, RepeatWrapping, Vector3, Vector4, WebGLRenderTarget, type WebGLRenderer,
} from "three";
import { Fullscreen } from "./post";
import { NOISE as SHARED } from "./glsl";
import { f, G, lerp, rng } from "./util";

const RAD = Math.PI / 180;
export const NOISE = SHARED.replace("f=fract(p)", "f=p-i");
/** The waves repeat every so many metres. */
export const TILE = 22;
/** Height of the sun over the horizon. */
const SUN = 13 * RAD;

/** Sea and sky, shared by everything in the picture. tW: slope x, slope z, focused light, height. */
export const SEA = /* glsl */ `
uniform sampler2D tW; uniform vec3 uS,uL,uSunC; uniform vec4 uBall; uniform float uTime,uPack,uTall,uLift; uniform vec3 uEye;
float focus(vec3 p,float lod){ float s=-p.y/uL.y; vec2 q=p.xz+uL.xz*s; return textureLod(tW,q/${f(TILE)},lod).b*.6+textureLod(tW,(q.yx*vec2(1.,-1.)+uTime*.12)/${f(TILE * 1.63)},lod).b*.4; }
/* The shoal stands between the sun and this point. */
float behind(vec3 p){ vec3 o=p-uBall.xyz; float b=dot(o,uL), c=dot(o,o)-uBall.w*uBall.w, h=b*b-c; if(h<=0.||-b+sqrt(h)<0.) return 1.; h=sqrt(h); return exp(-uPack*(h-b-max(-b-h,0.))); }
vec3 ext(float d){ return exp(-d*vec3(.060,.064,.070)); }
/* Radiance of the water itself, far away in direction d, seen from depth y. */
vec3 murk(vec3 d,float y){ float m=max(dot(d,uL),0.); return (vec3(.0300,.0235,.0230)*(.56+.95*max(d.y+.25,0.))+vec3(.058,.0165,.0040)*(pow(m,4.)*.5+pow(m,18.)*1.0)*(.45+.55*smoothstep(-.5,.7,d.y)))*exp(y*.035)*uLift; }
`;
const SKY_PAINT = /* glsl */ `
float fb(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
vec3 sky(vec3 d){
  float y=max(d.y,0.), o=acos(clamp(dot(d,uS),-1.,1.)); vec3 c=mix(vec3(.058,.034,.026),vec3(.0070,.0075,.0100),pow(y,.45));
  c+=vec3(1.05,.32,.05)*exp(-o*8.)*.5+vec3(.22,.070,.018)*exp(-o*2.2)+vec3(.60,.20,.050)*exp(-y*9.-o*1.3);
  if(d.y>.003){ vec2 q=d.xz/(d.y+.12); q=vec2(q.x*.5,q.y*1.4)+vec2(uTime*.01,0.); float n=fb(q*1.3+fb(q*.8+4.)*2.); float cl=smoothstep(.44,.82,n)*smoothstep(.003,.06,d.y); c=mix(c,c*.35+uSunC*(vec3(1.,.50,.24)*exp(-o*4.5)*.55+vec3(.28,.095,.030)*exp(-o*1.8)*.55)*(.3+3.6*cl*(1.-cl)),cl*.75); }
  return c*vec3(1.08,.66,.42);
}
`;
export const SKY = /* glsl */ `
uniform sampler2D tSky;
vec3 sky(vec3 d){ return textureLod(tSky,vec2(atan(d.x,-d.z)/3.8+.5,sqrt(max(d.y,0.))),0.).rgb; }
vec3 disc(vec3 d){ float o=acos(clamp(dot(d,uS),-1.,1.)); return uSunC*11.*smoothstep(.0165,.0145,o)+uSunC*.9*exp(-o*42.); }
/* The lens is half in the water when the camera comes up. */
float wetness(vec3 d){ vec3 q=uEye+d*.42; return smoothstep(.0032,-.0032,q.y-textureLod(tW,q.xz/${f(TILE)},0.).a*.8-textureLod(tW,q.xz/${f(TILE * 0.12)},1.).a*.03); }
`;
/** `air(d)`: what the eye sees above the water in direction d. The macros let a scene add swell, foam and reflections. */
export const air = (low: boolean) => /* glsl */ `
      #define RES ${f(low ? 256 : 512)}
      float lod(float t,float h,float T){ return clamp(log2(uPx*max(t,t*t/h*.35)*RES/T),0.,8.); }
      /* Share of the usual roughness that the water has here. */
      #ifndef CALM
      #define CALM(p) 1.
      #endif
      #ifndef TOP
      #define WALK ${low ? 26 : 40}
      /* How much higher than usual a passing wave may stand. */
      #ifndef PEAK
      #define PEAK 0.
      #endif
      #define TOP (.42+PEAK)
      #define STEP(t,g,d) t+=max(g/(.42-d.y)*.95,t*${low ? ".105" : ".062"}+.04);
      #define REFINE(a,b,t,ga,gb) for(int k=0;k<3;k++){ vec3 q=e+d*t; float gm=q.y-textureLod(tW,q.xz/${f(TILE)},lod(t,hy,${f(TILE)})*.6).a*.8*exp(-t*.012)-MORE_H(q.xz,t); if(gm<0.){ b=t; gb=gm; } else { a=t; ga=gm; } t=mix(a,b,clamp(ga/max(ga-gb,1e-5),.1,.9)); }
      #ifndef MORE_H
      #define MORE_H(p,t) 0.
      #endif
      #ifndef MORE_S
      #define MORE_S(p,t,s)
      #endif
      #ifndef MIRROR
      #define MIRROR(r,p,s,sg,t) sky(r)
      #define SHADE(p) 1.
      #endif
      #ifndef FOAM
      #define FOAM(c,p,t,s)
      #endif
      #ifndef HIT
      #define HIT(t)
      #endif
      #define VEIL .0045
      #define SOFT 0.
      #endif
      /* Waves hide one another: walk along the ray until it goes under the water, then reflect the sky from facets, near, and from their statistics, far. */
      vec3 air(vec3 d){
        vec3 up=sky(d)+disc(d); if(d.y>.05) return up; float hy=max(uEye.y,.05); float t=max(.3,(uEye.y-TOP)/max(-d.y,.02)), t0=t, g0=1., hit=0.; vec3 e=uEye;
        for(int i=0;i<WALK;i++){ vec3 p=e+d*t; float g=p.y-textureLod(tW,p.xz/${f(TILE)},lod(t,hy,${f(TILE)})*.6).a*.8*exp(-t*.012)-MORE_H(p.xz,t); if(g<0.){ float a=t0, b=t; t=mix(a,b,g0/(g0-g)); REFINE(a,b,t,g0,g) hit=1.; break; } g0=g; t0=t; STEP(t,g,d) }
        if(hit<.5){ if(d.y>-.0004) return up; t=max(hy/-d.y,t0); }
        vec2 p=e.xz+d.xz*t; float l=lod(t,hy,${f(TILE)}); vec4 w=textureLod(tW,p/${f(TILE)},l); vec2 s=w.rg*.8+textureLod(tW,(p.yx*vec2(1.,-1.)+uTime*.2)/${f(TILE * 0.31)},lod(t,hy,${f(TILE * 0.31)})+SOFT*.5).rg*.55+textureLod(tW,(p*mat2(.8,.6,-.6,.8)-uTime*.13)/${f(TILE * 0.083)},lod(t,hy,${f(TILE * 0.083)})+SOFT).rg*.46;
        MORE_S(p,t,s) float v=.0011+.021*smoothstep(0.,6.5,l)+.004*smoothstep(0.,5.,lod(t,hy,${f(TILE * 0.083)})); v*=CALM(p); float sg=sqrt(v);
        vec3 n=normalize(vec3(-s.x,1.,-s.y)); n=normalize(n-d*max(dot(n,d)+.015,0.)); float cv=max(dot(-d,n),.015); float F=.02+.98*pow(1.-cv,5.*exp(-2.69*sg))/(1.+22.7*pow(sg,1.5));
        vec3 r=reflect(d,n); r.y=abs(r.y)+sg*.55; r=normalize(r); vec3 h=normalize(uS-d); vec2 z=h.xz/h.y+s; float P=exp(-dot(z,z)/(2.*v))/(6.2832*v);
        vec3 a_; vec3 lit=normalize(vec3(uS.x,0.,uS.z)); float crest=smoothstep(-.12,.30,w.a)*pow(max(dot(normalize(vec3(d.x,0.,d.z)),lit),0.),6.);
        float sh=SHADE(p); a_=MIRROR(r,p,s,sg,t)*F+(vec3(.0085,.0070,.0060)+uSunC*vec3(.055,.017,.0045)*crest*sh)*(1.-F)+min(uSunC*P*F*.0042/max(cv,.10),vec3(9.))*sh; FOAM(a_,p,t,s) HIT(t) return mix(a_,sky(normalize(vec3(d.x,.004,d.z))),1.-exp(-t*VEIL));
      }
`;

export class Ocean {
  /** Seconds the sea has been moving. Both scenes that show it read the same clock. */
  time = 0;
  readonly u = {
    tW: { value: null as unknown }, uS: { value: new Vector3() }, uL: { value: new Vector3() }, uSunC: { value: new Vector3(1.75, 0.92, 0.42) }, uBall: { value: new Vector4(0, 0, 0, 1) }, uPack: { value: 0 }, uTall: { value: 0 }, uLift: { value: 1 },
    uTime: { value: 0 }, tSky: { value: null as unknown }, uPx: { value: 0.001 },
  };
  private waves: WebGLRenderTarget;
  private heaven: WebGLRenderTarget;
  private mWaves: RawShaderMaterial;
  private mHeaven: RawShaderMaterial;
  private painted = 0;
  private fs = new Fullscreen();
  /** The same waves as in the shader: kx, kz, frequency, phase, height. */
  private train: number[][] = [];

  constructor(low: boolean) {
    const { u } = this;
    // The surface: wave trains that fit the tile, deep-water dispersion, and the light they focus five metres down.
    const rows: string[] = [];
    const wr = rng(8);
    for (let i = 0; i < 26; i++) {
      const k = 1.2 * Math.pow(26, i / 25);
      const a = 0.5 + (wr() - 0.5) * lerp(1.6, 4.2, i / 25);
      const x = Math.round(Math.cos(a) * k);
      const z = Math.round(Math.sin(a) * k);
      if (!x && !z) continue;
      const kk = (2 * Math.PI * Math.hypot(x, z)) / TILE;
      const amp = lerp(0.045, 0.034, i / 25) / kk;
      const ph = wr() * 6.28;
      this.train.push([(x * 2 * Math.PI) / TILE, (z * 2 * Math.PI) / TILE, Math.sqrt(G * kk + 7.3e-5 * kk ** 3), ph, amp]);
      rows.push(`w(vec2(${f(x)},${f(z)}),${f(Math.sqrt(G * kk + 7.3e-5 * kk ** 3))},${f(ph)},${f(amp)});`);
    }
    this.waves = new WebGLRenderTarget(low ? 256 : 512, low ? 256 : 512, { type: HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping });
    this.heaven = new WebGLRenderTarget(low ? 1024 : 1536, 256, { type: HalfFloatType, depthBuffer: false });
    u.tSky.value = this.heaven.texture;
    u.tW.value = this.waves.texture;
    this.mHeaven = new RawShaderMaterial({
      glslVersion: GLSL3, depthTest: false, depthWrite: false, blending: NoBlending, uniforms: { ...u, uEye: { value: new Vector3() } },
      vertexShader: "in vec3 position; out vec2 v; void main(){ v=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }",
      fragmentShader: `precision highp float; in vec2 v; out vec4 o; ${NOISE}${SEA}${SKY_PAINT} void main(){ float a=(v.x-.5)*3.8, y=v.y*v.y, h=sqrt(max(1.-y*y,0.)); o=vec4(sky(vec3(sin(a)*h,y,-cos(a)*h)),1.); }`,
    });
    this.mWaves = new RawShaderMaterial({
      glslVersion: GLSL3, depthTest: false, depthWrite: false, blending: NoBlending, uniforms: { uTime: u.uTime },
      vertexShader: "in vec3 position; out vec2 v; void main(){ v=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }",
      fragmentShader: `precision highp float; in vec2 v; out vec4 o; uniform float uTime; vec2 g; vec3 H; float h;
      void w(vec2 n,float om,float ph,float a){ vec2 k=n*${f((2 * Math.PI) / TILE)}; float s=dot(v*${f(TILE)},k)-om*uTime+ph, S=sin(s), C=cos(s); h+=a*C; g-=a*k*S; H-=a*C*vec3(k.x*k.x,k.y*k.y,k.x*k.y); }
      void main(){ g=vec2(0.); H=vec3(0.); h=0.; ${rows.join("")} float D=5.*.25*1.35; float det=(1.+D*H.x)*(1.+D*H.y)-D*D*H.z*H.z; o=vec4(g,min(1./(abs(det)+.13),6.)*.62,h); }`,
    });
    this.light(0);
  }

  get passes() {
    return [this.mWaves, this.mHeaven];
  }

  advance(dt: number) {
    this.time += dt;
    this.u.uTime.value = this.time;
    return this.time;
  }

  /** Where the sun stands: nearly straight ahead on phones, or it would be outside the narrow picture. */
  light(portrait: number) {
    const az = lerp(0.36, 0.1, portrait);
    const under = Math.acos(Math.cos(SUN) / 1.333);
    this.u.uS.value.set(Math.sin(az) * Math.cos(SUN), Math.sin(SUN), -Math.cos(az) * Math.cos(SUN));
    this.u.uL.value.set(Math.sin(az) * Math.cos(under), Math.sin(under), -Math.cos(az) * Math.cos(under));
  }

  /** Height of the water at a place, for whatever floats there. */
  wave(x: number, z: number) {
    let h = 0;
    for (const [kx, kz, om, ph, a] of this.train) h += a * Math.cos(kx * x + kz * z - om * this.time + ph);
    return h * 0.8;
  }

  /** Once a frame, by the scene that is on. */
  pass(r: WebGLRenderer) {
    this.fs.draw(r, this.mWaves, this.waves);
    if (this.painted-- <= 0) {
      this.fs.draw(r, this.mHeaven, this.heaven);
      this.painted = 6;
    }
  }

  dispose() {
    for (const o of [this.mWaves, this.mHeaven, this.waves, this.heaven]) o.dispose();
  }
}
