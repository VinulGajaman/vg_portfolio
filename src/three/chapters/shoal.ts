/**
 * About, third version: nine metres down in the open sea at sunset, inside a shoal of silver fish.
 * The pointer is a hunter: the shoal parts and flows round it. Hold: it packs into a spinning ball that shuts out the
 * sun; let go and it bursts. At the end the camera comes up, half in air, half in water, and the world turns over.
 * Lengths in metres, time in seconds. The surface obeys Snell's law (n = 1.333): the sky squeezed into a window
 * 97° wide, a dark mirror around it. Light shafts are the sun focused by the same waves. Every fish steers itself:
 * it lines up with its neighbours, keeps clear of crowds, swims at its own reaction speed and banks into its turns.
 */
import {
  BufferGeometry, CustomBlending, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, GLSL3, HalfFloatType, InstancedBufferAttribute,
  InstancedBufferGeometry, Matrix4, Mesh, NoBlending, OneFactor, OneMinusSrcAlphaFactor, PerspectiveCamera, RawShaderMaterial,
  Scene, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget, ZeroFactor,
} from "three";
import type { Chapter, Ctx } from "../types";
import { Fullscreen } from "../post";
import { clamp, damp, flipAngle, lerp, rng, ss } from "../util";
import { air, NOISE, Ocean, SEA, SKY, TILE } from "../ocean";
import { LIQUID, type Liquid, SHADOW, VIEW } from "../liquid";
import { f } from "./moon";
import { POSE } from "./whale";

const RAD = Math.PI / 180;
const DEEP = -9;
/** Size of the whale, 1 = full grown. */
const SMALL = 0.8;
/** Cells of one metre in which the fish feel each other. */
const NX = 34;
const NY = 22;
const NZ = 34;

/** Body of the fish in unit lengths, nose at +x. */
function fishGeometry(low: boolean) {
  const T = low ? [0, 0.07, 0.22, 0.45, 0.7, 0.88, 1] : [0, 0.03, 0.1, 0.22, 0.4, 0.6, 0.78, 0.9, 1];
  const ring = 6;
  const at = (t: number, k: number[][]) => {
    for (let i = 1; i < k.length; i++) if (t <= k[i][0]) return lerp(k[i - 1][1], k[i][1], ss(k[i - 1][0], k[i][0], t) * 0.5 + 0.5 * ((t - k[i - 1][0]) / (k[i][0] - k[i - 1][0])));
    return k[k.length - 1][1];
  };
  const top = [[0, 0.004], [0.09, 0.062], [0.25, 0.108], [0.42, 0.118], [0.7, 0.07], [0.9, 0.022], [1, 0.02]];
  const wide = [[0, 0.004], [0.09, 0.036], [0.25, 0.054], [0.45, 0.052], [0.7, 0.03], [0.9, 0.009], [1, 0.005]];
  const P: number[] = [];
  const N: number[] = [];
  const K: number[] = [];
  const I: number[] = [];
  T.forEach((t, i) => {
    const [h, w] = [at(t, top), at(t, wide)];
    const e = 0.02;
    const dh = (at(Math.min(1, t + e), top) - at(Math.max(0, t - e), top)) / (2 * e * 0.8);
    for (let j = 0; j <= ring; j++) {
      const a = (j / ring) * 2 * Math.PI;
      P.push(0.5 - t * 0.8, Math.sin(a) * h * (Math.sin(a) < 0 ? 1.12 : 0.95), Math.cos(a) * w);
      const n = [dh * 0.8, Math.sin(a) / Math.max(h, 0.01), Math.cos(a) / Math.max(w, 0.006)];
      const l = Math.hypot(n[1], n[2]);
      const m = Math.hypot(n[0], 1);
      N.push(n[0] / m, n[1] / l / m, n[2] / l / m);
      K.push(0);
      if (i && j) {
        const o = i * (ring + 1) + j;
        I.push(o, o - 1, o - ring - 2, o, o - ring - 2, o - ring - 1);
      }
    }
  });
  const fin = (pts: number[][]) => {
    const o = P.length / 3;
    for (const [x, y, z] of pts) {
      P.push(x, y, z);
      N.push(0, 0, 1);
      K.push(1);
    }
    for (let i = 2; i < pts.length; i++) I.push(o, o + i - 1, o + i);
  };
  fin([[-0.285, 0.014, 0], [-0.4, 0.075, 0], [-0.5, 0.15, 0], [-0.42, 0.05, 0], [-0.385, 0, 0]]);
  fin([[-0.285, -0.014, 0], [-0.385, 0, 0], [-0.42, -0.05, 0], [-0.5, -0.155, 0], [-0.4, -0.078, 0]]);
  fin([[0.1, 0.108, 0], [0.03, 0.175, 0], [-0.03, 0.12, 0], [-0.24, 0.035, 0]]);
  fin([[-0.02, -0.12, 0], [-0.07, -0.17, 0], [-0.1, -0.115, 0], [-0.24, -0.035, 0]]);
  for (const s of [-1, 1]) fin([[0.27, -0.03, 0.05 * s], [0.16, -0.075, 0.085 * s], [0.13, -0.055, 0.075 * s], [0.22, -0.01, 0.055 * s]]);
  return { P, N, K, I };
}

const FISH_VERT = /* glsl */ `
attribute float aFin; attribute vec4 iA,iB,iC,iL; varying vec3 vP,vN,vSide,vR; varying vec4 vI; varying float vFin;
void main(){
  // Swimming: a wave runs down the body and grows towards the tail.
  vec3 p=position; float t=.5-p.x; float amp=.012+.085*t*t; float ph=iB.w-t*5.2; float z=amp*sin(ph)*iA.w+iC.y*(t-.25)*(t-.25)*.55; float dz=(amp*5.2*cos(ph)*iA.w-.17*t*sin(ph)*iA.w-iC.y*1.1*(t-.25)); p.z+=z; vec3 n=normalize(normal+vec3(-dz*normal.z,0.,dz*normal.x));
  vec3 F=iB.xyz, S0=normalize(cross(F,vec3(0.,1.,0.))+vec3(1e-4,0.,0.)), U0=cross(S0,F); float c=cos(iC.x), s=sin(iC.x); vec3 U=U0*c+S0*s, S=S0*c-U0*s; mat3 M=mat3(F,U,S);
  vP=iA.xyz+M*p*iC.z; vN=M*n; vSide=S*sign(position.z+1e-5); vR=position; vI=vec4(iC.w,iA.w,iL.x,0.); vFin=aFin; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
}`;
const FISH_FRAG = /* glsl */ `
varying vec3 vP,vN,vSide,vR; varying vec4 vI; varying float vFin; uniform sampler2D tVol; uniform vec2 uRes; ${NOISE}${SEA}${SKY}
/* What a mirror sees down here: the bright window above, dark below. */
vec3 around(vec3 d){ float m=max(dot(d,uL),0.); return murk(d,vP.y)*2.4+vec3(1.,.50,.20)*(pow(m,4.)*.62+pow(m,40.)*2.8)+vec3(.30,.285,.250)*smoothstep(.10,.85,d.y)+vec3(.050,.045,.043); }
void main(){
  vec3 V=vP-uEye; float dist=length(V); V/=dist; if(wetness(V)<.5||vP.y>-.02) discard; vec3 n=normalize(vN); if(vFin>.5&&dot(n,V)>0.) n=-n; vec3 r=vR;
  float px=dist*.0011; float close=smoothstep(.012,.003,px);
  // Silver flanks are stacks of upright mirrors: they reflect sideways whatever the curve of the body, until the fish rolls.
  vec3 q=normalize(mix(n,normalize(vSide),.72)); vec2 sc=vec2(r.x*62.,r.y*74.); sc.x+=.5*mod(floor(sc.y),2.); vec2 cf=fract(sc)-.5; q=normalize(q+(vSide.yzx*cf.x+vec3(0.,1.,0.)*cf.y)*.16*close*(1.-vFin)+(h21(floor(sc)+floor(vI.x*99.))-.5)*.10*close);
  float light=vI.z; vec3 R=reflect(V,q); vec3 mir=around(R)*(1.+uTall); float back=smoothstep(.015,.085,r.y+.012*sin(r.x*34.+vI.x*20.)*step(.02,r.y)); float cau=focus(vP,1.)*1.0;
  vec3 dir=uSunC*vec3(1.,.58,.32)*ext(-vP.y/uL.y)*light*cau; float nl=max(dot(n,uL),0.);
  vec3 c=mix(mir*vec3(.92,.88,.84)*(.35+.65*light),vec3(.020,.024,.024)*(.6+nl)+mir*.10,back*.85); c+=dir*nl*mix(vec3(.30,.27,.24),vec3(.035,.035,.032),back)*1.15; c+=dir*pow(max(dot(reflect(V,n),uL),0.),24.)*.7;
  // Eye, gill, side line.
  float e=length((r.xy-vec2(.405,.012))*vec2(1.,1.)); float in1=step(vFin,.5); c=mix(c,vec3(.004),in1*smoothstep(.0165,.0125,e)); c+=in1*mir*.8*smoothstep(.0215,.018,e)*smoothstep(.0135,.016,e); c*=1.-in1*.45*smoothstep(.006,.0,abs(length(r.xy-vec2(.375,-.01))-.09))*step(r.x,.34)*close; c*=1.-in1*.25*smoothstep(.005,.0,abs(r.y-.02-.05*r.x))*close;
  if(vFin>.5) c*=1.-.7*step(.1,r.x)*step(r.y,.0); if(vFin>.5) c=mix(c*.35+dir*vec3(.16,.13,.09)+vec3(.010,.011,.011),vec3(.24,.16,.08)*dir,smoothstep(-.30,-.42,r.x)*.6);
  // Light through the thin edge of the body, against the sun.
  c+=dir*vec3(1.,.55,.28)*pow(1.-abs(dot(n,V)),3.)*pow(max(dot(V,uL),0.),2.)*.55;
  vec3 T=ext(dist); vec3 vol=texture2D(tVol,gl_FragCoord.xy/uRes).rgb; c=c*T+vol*(1.-exp(-dist*.075)); gl_FragColor=vec4(max(c,0.),1.);
}`;

export class Shoal implements Chapter {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(38, 1, 0.08, 400);
  readonly fov = 38;
  held = false;
  /** 0 roaming … 1 packed into a ball. */
  pack = 0;
  /** 1 at the moment the ball bursts, then dying away. */
  burst = 0;
  bursts = 0;
  readonly count: number;
  readonly pos: Float32Array;
  readonly vel: Float32Array;
  /** Middle of the shoal, and the hunter. */
  readonly mid = new Vector3(3.6, -5.2, -12.5);
  readonly hunter = new Vector3(20, -5, -12);
  hand = 0;
  private dir: Float32Array;
  private look: Float32Array;
  private A: InstancedBufferAttribute;
  private B: InstancedBufferAttribute;
  private C: InstancedBufferAttribute;
  private light: InstancedBufferAttribute;
  private cells = new Float32Array(NX * NY * NZ * 4);
  private u;
  private fish: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private back: Mesh<BufferGeometry, ShaderMaterial>;
  private snow: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  /** A young humpback: curious, it circles whatever the hand points at. */
  readonly whale = { at: new Vector3(-9, -5, -14), yaw: 0.1, pitch: 0, turn: 0, roll: 0, speed: 2.4, round: 2.6, lunge: 0, glide: 0, strokes: 0, nod: 0 };
  readonly body: Mesh<BufferGeometry, ShaderMaterial>;
  private aim = new Vector3();
  private dash = new Vector3();
  private pose = { uBend: { value: new Vector2(0, 0) }, uStroke: { value: new Vector2(1, 0) }, uFlap: { value: new Vector2(-0.1, 0.35) } };
  private vol: WebGLRenderTarget;
  private raw: WebGLRenderTarget;
  /** The lens is clear of the water: nothing below needs working out. */
  private dry = false;
  private odd = 0;
  private mVol: RawShaderMaterial;
  private mSoft: RawShaderMaterial;
  private fs = new Fullscreen();
  private rand = rng(41);
  private size = new Vector2();
  private v = new Vector3();
  private w = new Vector3();
  private axis = new Vector3(0, 1, 0);
  private drift = new Vector3();
  private last = new Vector3();
  private chase = new Vector3();
  private sight = new Vector3(0, 0, -1);
  private weight = 0;
  private time = 0;
  private fresh = true;
  private armed = false;

  constructor(private ctx: Ctx, private ocean: Ocean, whale: BufferGeometry, private liquid: Liquid | null = null) {
    const low = ctx.tier === "low";
    const n = (this.count = low ? 2800 : 10000);
    const u = (this.u = {
      ...this.ocean.u, ...liquid?.s, tVol: { value: null as unknown }, uEye: { value: this.camera.position }, uRes: { value: new Vector2(1, 1) }, uInv: { value: new Matrix4() }, uCam: { value: new Matrix4() }, uProj: { value: new Matrix4() },
    });

    this.vol = new WebGLRenderTarget(4, 4, { type: HalfFloatType, depthBuffer: false });
    this.raw = this.vol.clone();
    this.mSoft = new RawShaderMaterial({
      glslVersion: GLSL3, depthTest: false, depthWrite: false, blending: NoBlending, uniforms: { t: { value: this.raw.texture } },
      vertexShader: "in vec3 position; out vec2 v; void main(){ v=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }",
      fragmentShader: "precision highp float; in vec2 v; out vec4 o; uniform sampler2D t; void main(){ vec2 p=1./vec2(textureSize(t,0)); vec3 c=vec3(0.); for(int i=0;i<9;i++) c+=texture(t,v+p*(vec2(i%3,i/3)-1.)*2.+p*.5).rgb; o=vec4(c/9.,1.); }",
    });
    u.tVol.value = this.vol.texture;
    const ray = "in vec3 position; out vec3 vd; uniform mat4 uInv,uCam; void main(){ vec4 q=uInv*vec4(position.xy,1.,1.); vd=(uCam*vec4(q.xyz/q.w,0.)).xyz; gl_Position=vec4(position.xy,0.,1.); }";
    this.mVol = new RawShaderMaterial({
      glslVersion: GLSL3, depthTest: false, depthWrite: false, blending: NoBlending, uniforms: u, vertexShader: ray,
      fragmentShader: `precision highp float; in vec3 vd; out vec4 o; ${SEA}${liquid ? SHADOW : ""}
      void main(){ vec3 d=normalize(vd); vec3 e=uEye; e.y=min(e.y,-.02); float far=d.y>.001?min(-e.y/d.y,42.):42.; const int N=${low ? 13 : 18}; float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); float m=dot(d,uL); float hg=.19/pow(1.81-1.8*m*.999,1.5)*.36+.012; vec3 c=vec3(0.); float t0=0.;
        for(int i=0;i<N;i++){ float a=(float(i)+1.)/float(N); float t1=far*a*a; float t=mix(t0,t1,j), dt=t1-t0; t0=t1; vec3 p=e+d*t; float s=-p.y/uL.y; float b=focus(p,2.2-min(t*.02,.6)); b=b*b*1.05+.03; c+=ext(t+s*.75)*b*behind(p)${liquid ? "*under(p+uL*s)" : ""}*dt; }
        vec3 mist=murk(d,e.y)*(1.-exp(-far*.075))*mix(1.,behind(e+d*min(far,uBall.w*2.+length(uBall.xyz-e))),.35); o=vec4(mix(1.,mix(2.5,1.1,smoothstep(.0,.42,d.y)),uTall)*mist+mix(1.,mix(3.4,.85,smoothstep(.0,.42,d.y)),uTall)*uLift*c*uSunC*vec3(1.,.50,.22)*hg*.0235,1.); }`,
    });
    const tri = new BufferGeometry();
    tri.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const bv = "varying vec3 vd; uniform mat4 uInv,uCam; void main(){ vec4 q=uInv*vec4(position.xy,1.,1.); vd=(uCam*vec4(q.xyz/q.w,0.)).xyz; gl_Position=vec4(position.xy,1.,1.); }";
    this.back = new Mesh(tri, new ShaderMaterial({
      depthTest: false, depthWrite: false, side: DoubleSide, uniforms: u, vertexShader: bv,
      fragmentShader: `varying vec3 vd; uniform sampler2D tVol; uniform vec2 uRes; uniform mat4 uCam,uProj; uniform float uPx; ${NOISE}${SEA}${SKY}${liquid ? LIQUID(low, true) + air(low) + VIEW : air(low)}
      vec4 surf(vec2 p,float d,float h){ float k=uPx*23.; float l=clamp(.25*log2(d*k+1.)+.75*log2(d*d/h*k+1.),0.,7.); return textureLod(tW,p/${f(TILE)},l)+textureLod(tW,(p.yx*vec2(1.,-1.)+uTime*.2)/${f(TILE * 0.37)},l+.6)*vec4(.55,.55,0.,0.); }
      void main(){
        vec3 d=normalize(vd); float wet=wetness(d); vec3 c=vec3(0.);
        if(wet>.002){
          vec3 e=uEye; e.y=min(e.y,-.02); vec3 a=texture2D(tVol,gl_FragCoord.xy/uRes).rgb;
          if(d.y>.004){
            float t=-e.y/d.y; vec2 p=e.xz+d.xz*t; vec4 s=surf(p,t,-e.y); vec3 n=normalize(vec3(s.x,-1.,s.y)); vec3 T=refract(d,n,1.333); float ci=max(-dot(d,n),0.);
            vec3 r=reflect(d,n); r.y=-abs(r.y); vec3 q=vec3(p.x,0.,p.y); vec3 low=murk(r,-1.)*1.3; vec3 rr=normalize(vec3(r.x,r.y*mix(.22,1.,smoothstep(.4,4.,-e.y)),r.z)); vec4 k=uProj*vec4(transpose(mat3(uCam))*rr,1.); vec2 ku=k.xy/k.w*.5+.5; if(k.w>0.) low=mix(low,texture2D(tVol,clamp(ku,.01,.99)).rgb*1.12+uSunC*vec3(.05,.017,.004)*pow(max(dot(d,uL),0.),2.)*(1.-smoothstep(.4,4.,-e.y))*(.5+s.x*2.),smoothstep(-.25,.02,ku.y));
            // The shoal in the mirror of the surface.
            vec3 o=q-uBall.xyz; float b=dot(o,r), h=b*b-dot(o,o)+uBall.w*uBall.w; if(h>0.&&b<0.) low=mix(low,murk(d,-3.)*.35+vec3(.030,.017,.010)*(.4+vn(p*7.+uTime)),(1.-exp(-uPack*2.*sqrt(h)))*.8);
            vec3 up=vec3(0.); float F=1.; if(dot(T,T)>.1){ float ct=max(T.y,0.); float rs=(1.333*ci-ct)/(1.333*ci+ct), rp=(ci-1.333*ct)/(ci+1.333*ct); F=clamp(.5*(rs*rs+rp*rp),0.,1.); T.y=max(T.y,.0); up=min(sky(normalize(T))+disc(normalize(T)),vec3(3.))*.22*(1.-.35*uTall);${liquid ? " vec3 bo=q-uC; float bb=dot(bo,normalize(T)); up*=mix(.12,1.,max(step(0.,bb),smoothstep(-.3,.5,sqrt(max(dot(bo,bo)-bb*bb,0.))-uForm.y)));" : ""} }
            a+=mix(up*1.15,low,F)*ext(t)*exp(-t*.012);
          }
          c=a*wet;
        }
        if(wet<.998){
          vec3 a=${liquid ? "view" : "air"}(d);
          c+=a*(1.-wet);
        }
        // Water clinging to the glass along the line.
        c*=1.-1.4*wet*(1.-wet); c+=vec3(.34,.17,.08)*pow(4.*wet*(1.-wet),3.)*.35; gl_FragColor=vec4(max(c,0.),1.); }`,
    }));
    this.back.renderOrder = -1;

    // Fish.
    const g = fishGeometry(low);
    const fg = new InstancedBufferGeometry();
    fg.setAttribute("position", new Float32BufferAttribute(g.P, 3));
    fg.setAttribute("normal", new Float32BufferAttribute(g.N, 3));
    fg.setAttribute("aFin", new Float32BufferAttribute(g.K, 1));
    fg.setIndex(g.I);
    fg.instanceCount = n;
    const inst = (name: string) => {
      const a = new InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(DynamicDrawUsage);
      fg.setAttribute(name, a);
      return a;
    };
    this.A = inst("iA");
    this.B = inst("iB");
    this.C = inst("iC");
    this.light = inst("iL");
    this.fish = new Mesh(fg, new ShaderMaterial({ side: DoubleSide, uniforms: u, vertexShader: FISH_VERT, fragmentShader: FISH_FRAG }));
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.dir = new Float32Array(n * 3);
    // roll, bend, reaction, shell, size, phase
    this.look = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) {
      const q = this.v.set(this.rand() - 0.5, this.rand() - 0.5, this.rand() - 0.5).normalize();
      const s = Math.cbrt(0.06 + 0.94 * this.rand());
      this.pos.set([this.mid.x + q.x * 6 * s, this.mid.y + q.y * 2.4 * s, this.mid.z + q.z * 4.6 * s], i * 3);
      this.vel.set([-q.z * 2, 0, q.x * 2], i * 3);
      this.dir.set([-q.z, 0, q.x + 0.01], i * 3);
      this.look.set([0, 0, 1.7 + this.rand() * 2.2, s, (low ? 0.42 : 0.29) * (0.8 + 0.4 * this.rand()), this.rand() * 6.28], i * 6);
    }

    // The big shape in the distance.
    const wm = new Mesh(whale, new ShaderMaterial({
      uniforms: { ...u, ...this.pose }, vertexShader: `${POSE} void main(){ pose(); }`,
      fragmentShader: `varying vec3 vP,vRest,vN,vT; uniform sampler2D tVol; uniform vec2 uRes; ${NOISE}${SEA}${SKY}
      void main(){
        vec3 V=vP-uEye; float dist=length(V); V/=dist; if(wetness(V)<.5) discard; vec3 n=normalize(vN), T=normalize(vT), r=vRest; vec3 A=normalize(cross(n,T)); float px=length(fwidth(r))*1.2, body=step(abs(r.z),1.5);
        // Pleats of the throat, knobs on the snout.
        float ang=atan(abs(r.z),-(r.y+.15)), below=smoothstep(2.05,1.8,ang)*smoothstep(.12,.5,r.x)*smoothstep(7.4,6.2,r.x)*body, pl=ang*24.4, fine=smoothstep(.22,.05,px);
        n+=T*sign(r.z)*sin(pl)*.62*below*fine; float groove=mix(1.,.5+.5*cos(pl),below*fine);
        vec2 kc=vec2(r.x*3.1,r.z*3.4+.5), ki=floor(kc), kf=kc-ki-.5-(vec2(h21(ki),h21(ki+5.))-.5)*.4; float kn=exp(-dot(kf,kf)*26.)*smoothstep(2.9,2.3,r.x)*smoothstep(-.25,.0,r.y)*step(.35,h21(ki+2.)); n+=(T*kf.y-A*kf.x)*kn*5.*smoothstep(.12,.03,px);
        n=normalize(n+(vec3(vn(r.xy*9.+r.z*3.),vn(r.yz*9.+r.x*3.),vn(r.zx*9.+r.y*3.))-.5)*.14);
        float mot=vn(r.xz*2.1+r.y)*.6+vn(r.xz*6.3+4.)*.4, fin=smoothstep(1.35,2.,abs(r.z))*step(r.x,8.5); float white=max(smoothstep(.40,.58,mot+.25*below)*smoothstep(-.30,-.95,r.y)*.75*body,fin*smoothstep(.28,.5,mot+.14)*.9);
        vec3 al=mix(vec3(.060,.064,.066),vec3(.36,.355,.33),white)*groove*(.72+.55*vn(r.xz*17.+r.y*9.)); al=mix(al,vec3(.34,.33,.29),smoothstep(.72,.80,vn(r.xz*23.+r.y*11.))*.35*smoothstep(5.,1.,r.x)); al*=smoothstep(.05,.09,length((r-vec3(3.05,-.42,sign(r.z)*1.18))*vec3(1.,1.4,.6)));
        // Light: the sun through the waves, dancing on the back; daylight from above; glow of the water all round.
        float cau=min(focus(vP,.0),1.5), sh=mix(1.,behind(vP),.6); vec3 sun=uSunC*vec3(1.,.58,.32)*ext(-vP.y/uL.y)*sh; float nv=max(-dot(n,V),0.);
        vec3 c=al*(sun*(max(dot(n,uL),0.)*cau*cau*1.9+max(n.y,0.)*cau*cau*.85+.16)+vec3(.38,.33,.30)*(.5+.5*n.y)*(.35+.65*sh)*exp(vP.y*.05)+murk(n,vP.y)*3.)*uLift;
        vec3 R=reflect(V,n); c+=(murk(R,vP.y)*2.+vec3(.20,.19,.16)*smoothstep(.3,.9,R.y))*(.03+.5*pow(1.-nv,4.))*groove; c+=sun*cau*pow(1.-nv,2.6)*(.10+.5*pow(max(dot(V,uL),0.),2.));
        c=c*ext(dist*.75)+texture2D(tVol,gl_FragCoord.xy/uRes).rgb*(1.-exp(-dist*.034)); gl_FragColor=vec4(max(c,0.),1.); }`,
    }));
    wm.rotation.order = "YZX";
    wm.scale.setScalar(SMALL);
    this.body = wm;

    // Drifting plankton, some of it close to the lens and out of focus.
    const m = low ? 700 : 2400;
    const sg = new InstancedBufferGeometry();
    sg.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    sg.setIndex([0, 1, 2, 0, 2, 3]);
    sg.instanceCount = m;
    sg.setAttribute("iR", new InstancedBufferAttribute(new Float32Array(m * 4).map(() => this.rand()), 4));
    this.snow = new Mesh(sg, new ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
      vertexShader: `attribute vec4 iR; varying vec2 q; varying float a; varying vec3 vP; uniform float uTime,uPx; uniform vec3 uEye;
      void main(){ vec3 B=vec3(14.,11.,14.); vec3 p=iR.xyz*B+vec3(uTime*.10+.25*sin(uTime*.4+iR.w*40.),-uTime*.035+.12*sin(uTime*.5+iR.x*50.),.25*cos(uTime*.33+iR.y*40.)); p=mod(p-uEye+B*.5,B)-B*.5+uEye; q=position.xy; vP=p; vec4 v=viewMatrix*vec4(p,1.); float z=-v.z; float r=.0016+.0055*pow(iR.w,7.); float blur=abs(1./max(z,.2)-1./7.)*.010*z; float s=max(r+blur,z*uPx*.75); a=min(1.,r*r/(s*s)*2.2)*smoothstep(.25,.7,z)*smoothstep(7.,5.,length(p-uEye)); v.xy+=q*s; gl_Position=p.y>-.05?vec4(2.,2.,2.,1.):projectionMatrix*v; }`,
      fragmentShader: `varying vec2 q; varying float a; varying vec3 vP; ${NOISE}${SEA}${SKY}
      void main(){ float r=dot(q,q); if(r>1.) discard; vec3 V=normalize(vP-uEye); if(wetness(V)<.5) discard; float m=max(dot(V,uL),0.); float k=a*smoothstep(1.,.55,r); vec3 c=(uSunC*vec3(1.,.58,.32)*(.05+.55*pow(m,5.))*ext(-vP.y)*focus(vP,1.4)+vec3(.006,.008,.008)); gl_FragColor=vec4(c*k,k*.35); }`,
    }));
    this.snow.renderOrder = 3;

    this.scene.add(this.back, wm, this.fish, this.snow);
    for (const o of [this.back, wm, this.fish, this.snow]) o.frustumCulled = false;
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
    this.fresh = true;
  }

  lens(out: Vector3) {
    const c = this.camera;
    c.getWorldDirection(this.v);
    this.v.y = 0;
    this.v.normalize().multiplyScalar(300);
    this.v.add(c.position).project(c);
    out.set(this.v.x, this.v.y, 0.2);
  }

  update(p: number, dt: number, time: number) {
    const { pointer } = this.ctx;
    this.time = this.ocean.advance(dt);
    this.hand = damp(this.hand, pointer.touch ? (pointer.down ? 1 : 0) : pointer.active, 2, dt);
    this.stage(p, dt, time);
    if (this.liquid) {
      // Its shadow falls into the water only on the way up.
      this.liquid.step(dt, this.ctx.portrait);
      this.liquid.s.uShK.value = ss(0.6, 0.76, p);
      this.liquid.s.uMag.value.x = this.liquid.s.uAll.value.x = this.liquid.s.uText.value.y = 0;
      this.liquid.gait();
    }
    this.hunt(dt);
    this.cruise(p, dt);

    // Packed while held; the last stretch of the scroll packs it too, so that it is seen without touching anything.
    const hold = this.held || (p > 0.56 && p < 0.74);
    const was = this.pack;
    this.pack = hold ? Math.min(1, this.pack + dt / 1.8) : damp(this.pack, 0, 2.4, dt);
    if (!hold && was > 0.55 && this.burst < 0.05 && this.armed) {
      this.burst = 1;
      this.bursts++;
      this.armed = false;
      this.ctx.emit("splash", 0.8);
      // The whale takes its chance and charges through the middle.
      this.whale.lunge = 4.4;
      this.dash.copy(this.mid).sub(this.whale.at).setY(0).normalize().multiplyScalar(13).add(this.mid);
      this.dash.z = Math.min(this.dash.z, -13.5);
    }
    if (this.pack >= 0.98) this.armed = true;
    this.burst = this.burst < 0.01 ? 0 : this.burst * Math.exp(-dt * 1.5);
    // One step a frame, however slow the frame: a machine that is behind must not be given more to do.
    this.dry = this.camera.position.y > 0.62 || p > 0.86;
    this.fish.visible = this.snow.visible = !this.dry;
    if (!this.dry && dt > 0) {
      this.swim(Math.min(dt, 1 / 30));
      this.draw(dt);
    }
  }

  private stage(p: number, dt: number, time: number) {
    const { u, camera: cam } = this;
    const { pointer, portrait } = this.ctx;
    const down = ss(0, 0.34, p);
    const end = ss(0.62, 0.83, p);
    u.uTall.value = portrait;
    // Close under the surface there is far more light.
    u.uLift.value = 1 + 1.3 * ss(0.63, 0.75, p);
    this.ocean.light(portrait);
    // Under, then slowly back up until the lens stands in the surface.
    const y = lerp(lerp(-2.4, DEEP, down), 0, ss(0.6, 0.77, p)) + 0.42 * ss(0.765, 0.83, p) + this.ocean.wave(0, 0) * ss(0.66, 0.76, p);
    cam.position.set(pointer.x * 0.5 * this.hand * (1 - end) + Math.sin(time * 0.31) * 0.18 * (1 - end), y + Math.sin(time * 0.47) * 0.14 * (1 - end), Math.sin(time * 0.23) * 0.15);
    const pitch = lerp(lerp(13, 21, down) - 25 * portrait, 0, end) * RAD + pointer.y * 0.02 * this.hand * (1 - end);
    cam.rotation.set(pitch, -pointer.x * 0.025 * this.hand * (1 - end), Math.sin(time * 0.37) * 0.012 * (1 - end), "YXZ");
    if (p > 5 / 6) cam.rotateZ(flipAngle(p * 6 - 5));
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    u.uInv.value.copy(cam.projectionMatrixInverse);
    u.uCam.value.copy(cam.matrixWorld);
    u.uProj.value.copy(cam.projectionMatrix);
    u.uPx.value = (2 * Math.tan((cam.fov * RAD) / 2)) / Math.max(1, this.ctx.size.y);

    // The shoal wanders, always in the picture.
    this.last.copy(this.mid);
    const t = this.time;
    const free = (1 - this.pack) * (1 - end);
    const wide = lerp(1, 0.35, portrait);
    const half = Math.tan((cam.fov * RAD) / 2);
    const x = lerp(0.4 * half * cam.aspect * 12.8, 0, Math.max(portrait, end));
    this.v.set(x + Math.sin(t * 0.19) * 1.5 * free * wide, Math.min(-3.3, lerp(y + lerp(3.9, -1.9, portrait) * down, -4.6, ss(0.68, 0.83, p))) + Math.sin(t * 0.27 + 1) * 0.6 * free - (1 - down) * 0.6, -12.8 + Math.sin(t * 0.15) * 1.3 * free);
    this.mid.lerp(this.v, this.fresh ? 1 : 1 - Math.exp(-dt * 1.4));
    this.drift.copy(this.mid).sub(this.last).divideScalar(Math.max(dt, 1e-3));
    if (this.fresh) {
      // Coming back: carry the fish along instead of letting them chase.
      const d = this.v.copy(this.mid).sub(this.last);
      for (let i = 0; i < this.count; i++) {
        this.pos[i * 3] += d.x;
        this.pos[i * 3 + 1] += d.y;
        this.pos[i * 3 + 2] += d.z;
      }
      this.drift.set(0, 0, 0);
      this.fresh = false;
    }
    this.axis.set(0.42 * Math.sin(t * 0.13), 1, 0.42 * Math.cos(t * 0.17)).normalize();
  }

  /** The visitor's hand, or, left alone, something unseen that makes a pass now and then. */
  private hunt(dt: number) {
    const { pointer } = this.ctx;
    const cam = this.camera;
    const d = this.w.set(pointer.x, pointer.y, 0.5).unproject(cam).sub(cam.position).normalize();
    const k = (this.mid.z + 0.6 - cam.position.z) / Math.min(-0.15, d.z);
    this.chase.copy(cam.position).addScaledVector(d, clamp(k, 3, 26));
    const t = (this.time % 11) / 3.2;
    const alone = t < 1 ? Math.sin(t * Math.PI) : 0;
    const side = Math.floor(this.time / 11) % 2 ? 1 : -1;
    const idle = this.v.set(this.mid.x + side * lerp(-9, 9, clamp(t)), this.mid.y + Math.sin(t * 3) * 0.8, this.mid.z + side * lerp(3, -2, clamp(t)));
    const own = this.hand > 0.25;
    this.sight.copy(this.hunter).sub(cam.position).normalize();
    this.hunter.lerp(own ? this.chase : idle, 1 - Math.exp(-dt * (own ? 8 : 30)));
    this.weight = damp(this.weight, (own ? this.hand : alone * 0.85) * (1 - this.pack), 6, dt);
  }

  private swim(step: number) {
    const { pos: X, vel: Vv, dir: D, look: K, cells: Q, mid, axis, hunter, drift, count: n, pack, burst, time: t } = this;
    Q.fill(0);
    const ox = mid.x - NX / 2;
    const oy = mid.y - NY / 2;
    const oz = mid.z - NZ / 2;
    const cell = (x: number, y: number, z: number) => {
      const a = Math.min(NX - 2, Math.max(1, Math.floor(x - ox)));
      const b = Math.min(NY - 2, Math.max(1, Math.floor(y - oy)));
      const c = Math.min(NZ - 2, Math.max(1, Math.floor(z - oz)));
      return (a + NX * (b + NY * c)) * 4;
    };
    for (let i = 0; i < n; i++) {
      const j = i * 3;
      const q = cell(X[j], X[j + 1], X[j + 2]);
      Q[q]++;
      Q[q + 1] += Vv[j];
      Q[q + 2] += Vv[j + 1];
      Q[q + 3] += Vv[j + 2];
    }
    const low = this.ctx.tier === "low";
    const few = lerp(low ? 0.72 : 1, low ? 0.55 : 0.62, this.ctx.portrait);
    const rx = lerp(5.4 + Math.sin(t * 0.31) * 1.0, 2.75, pack) * few;
    const ry = lerp(2.5 + Math.sin(t * 0.43 + 2) * 0.6, 3.1, pack) * few;
    const rz = lerp(4.6 + Math.sin(t * 0.37 + 4) * 0.9, 2.75, pack) * few;
    const speed = lerp(2.0, 3.8, pack);
    const hug = lerp(0.95, 4.2, pack);
    const burstv = burst * 8.5;
    const R = lerp(3.3, 2.3, this.ctx.portrait);
    const W = this.whale.at;
    const wx = Math.cos(this.whale.yaw) * Math.cos(this.whale.pitch);
    const wy = Math.sin(this.whale.pitch);
    const wz = -Math.sin(this.whale.yaw) * Math.cos(this.whale.pitch);
    const { x: gx, y: gy, z: gz } = this.sight;
    const px = 4;
    const [sy, sz] = [NX * 4, NX * NY * 4];
    const half = (this.odd ^= 1);
    const one = step;
    const dt = step * 2;
    const press = (low ? 0.1 : 0.034) * lerp(1, 0.3, pack);
    for (let i = 0; i < n; i++) {
      const j = i * 3;
      const l = i * 6;
      if ((i & 1) !== half) {
        // Its turn comes next frame; until then it swims on.
        X[j] += Vv[j] * one;
        X[j + 1] = Math.min(-0.15, X[j + 1] + Vv[j + 1] * one);
        X[j + 2] += Vv[j + 2] * one;
        K[l + 5] += one * Math.min(70, 9 + 13 * Math.sqrt(Vv[j] ** 2 + Vv[j + 1] ** 2 + Vv[j + 2] ** 2));
        continue;
      }
      const x = X[j];
      const y = X[j + 1];
      const z = X[j + 2];
      const ex = (x - mid.x) / rx;
      const ey = (y - mid.y) / ry;
      const ez = (z - mid.z) / rz;
      const r = Math.sqrt(ex * ex + ey * ey + ez * ez) + 1e-4;
      // Round the axis …
      let tx = axis.y * ez * rz - axis.z * ey * ry;
      let ty = axis.z * ex * rx - axis.x * ez * rz;
      let tz = axis.x * ey * ry - axis.y * ex * rx;
      const tl = 1 / (Math.sqrt(tx * tx + ty * ty + tz * tz) + 0.3);
      const s = speed * (0.75 + 0.5 * K[l + 3]);
      tx *= tl * s;
      ty *= tl * s;
      tz *= tl * s;
      // … in its own shell, with slow swells running through the whole shoal.
      const away = Math.sqrt((x - mid.x) ** 2 + (y - mid.y) ** 2 + (z - mid.z) ** 2) + 1e-3;
      // The last term holds the fish on its circle: centripetal v²/r, divided by how fast it answers.
      const pull = (Math.max(-9, ((K[l + 3] - r) / r) * away * hug) + burstv * (0.6 + 0.5 * K[l + 3]) - Math.min(4, (tl * tl * (tx * tx + ty * ty + tz * tz) * s * s) / (away + 0.4) / K[l + 2])) / away;
      const wob = (1 - pack * 0.7) * 0.75;
      let ax = tx + (x - mid.x) * pull + drift.x + wob * Math.sin(y * 0.9 + z * 0.35 + t * 0.9);
      let ay = ty + (y - mid.y) * pull + drift.y + wob * 0.7 * Math.sin(x * 0.7 - t * 1.1 + z * 0.3);
      let az = tz + (z - mid.z) * pull + drift.z + wob * Math.sin(x * 0.45 + y * 0.8 - t * 0.8);
      const q = cell(x, y, z);
      const c = Q[q];
      const al = 0.38;
      ax += (Q[q + 1] / c - ax) * al - (Q[q + px] - Q[q - px]) * press;
      ay += (Q[q + 2] / c - ay) * al - (Q[q + sy] - Q[q - sy]) * press;
      az += (Q[q + 3] / c - az) * al - (Q[q + sz] - Q[q - sz]) * press;
      let quick = K[l + 2] * (1 + burst * 2.2 + pack * 0.8);
      // Round the hunter: away from it and past it, closing up behind, as a stream round a stone.
      let hx = x - hunter.x;
      let hy = y - hunter.y;
      let hz = z - hunter.z;
      const along = (hx * gx + hy * gy + hz * gz) * 0.68;
      hx -= along * gx;
      hy -= along * gy;
      hz -= along * gz;
      const h2 = hx * hx + hy * hy + hz * hz;
      if (h2 < R * R && this.weight > 0.02) {
        const h = Math.sqrt(h2) + 1e-3;
        const k = (1 - h / R) * this.weight;
        const e = (13 * k + 9 * k * k) / h;
        ax += hx * e;
        ay += hy * e;
        az += hz * e;
        quick *= 1 + 3.2 * k;
      }
      const bx = x - W.x;
      const bz = z - W.z;
      if (bx * bx + bz * bz < 90) {
        // Nearest point on its spine.
        const by = y - W.y;
        const a = clamp(bx * wx + by * wy + bz * wz, -5, 4.2);
        const qx = bx - a * wx;
        const qy = by - a * wy;
        const qz = bz - a * wz;
        const d2 = qx * qx + qy * qy + qz * qz;
        if (d2 < 10.9) {
          const d = Math.sqrt(d2) + 1e-3;
          const k = 1 - d / 3.3;
          const e = (16 * k + 10 * k * k) / d;
          ax += qx * e;
          ay += qy * e;
          az += qz * e;
          quick *= 1 + 3 * k;
        }
      }
      if (y > -0.7) ay -= (y + 0.7) * 6;
      let fx = (ax - Vv[j]) * quick;
      let fy = (ay - Vv[j + 1]) * quick;
      let fz = (az - Vv[j + 2]) * quick;
      const fl = Math.sqrt(fx * fx + fy * fy + fz * fz);
      const most = 46;
      if (fl > most) {
        fx *= most / fl;
        fy *= most / fl;
        fz *= most / fl;
      }
      const vx = (Vv[j] += fx * dt);
      const vy = (Vv[j + 1] += fy * dt);
      const vz = (Vv[j + 2] += fz * dt);
      X[j] += vx * one;
      X[j + 1] = Math.min(-0.15, y + vy * one);
      X[j + 2] += vz * one;
      const v = Math.sqrt(vx * vx + vy * vy + vz * vz) + 1e-3;
      // The body turns after the motion; a fish banks into the turn and curls its back.
      const a = 1 - Math.exp(-dt * 11);
      let dx = D[j] + (vx / v - D[j]) * a;
      let dy = D[j + 1] + ((vy / v) * 0.85 - D[j + 1]) * a;
      let dz = D[j + 2] + (vz / v - D[j + 2]) * a;
      const dl = 1 / (Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-5);
      dx *= dl;
      dy *= dl;
      dz *= dl;
      const side = (fx * -dz + fz * dx) / Math.max(0.8, Math.hypot(dx, dz));
      K[l] += (clamp(side * 0.085, -1.25, 1.25) - K[l]) * (1 - Math.exp(-dt * 7));
      K[l + 1] += (clamp(((D[j] * dz - D[j + 2] * dx) / dt) * -0.16, -1, 1) - K[l + 1]) * (1 - Math.exp(-dt * 9));
      K[l + 5] = (K[l + 5] + one * Math.min(70, 9 + v * 13)) % 62831.853;
      D[j] = dx;
      D[j + 1] = dy;
      D[j + 2] = dz;
    }
    // Rest light: how many fish stand between each one and the sun.
    const L = this.u.uL.value;
    const S = this.light.array as Float32Array;
    const dense = low ? 0.05 : 0.021;
    for (let i = half; i < n; i += 2) {
      const j = i * 3;
      let m = 0;
      for (const d of [0.9, 1.9, 3.1, 4.5]) m += Q[cell(X[j] + L.x * d, X[j + 1] + L.y * d, X[j + 2] + L.z * d)] * (0.7 + d * 0.1);
      S[i * 4] = Math.exp(-m * dense);
    }
  }

  private draw(dt: number) {
    const { pos: X, vel: V, dir: D, look: K, count: n, mid } = this;
    const [A, B, C] = [this.A.array, this.B.array, this.C.array];
    let far = 0;
    for (let i = 0; i < n; i++) {
      const [j, k, l] = [i * 3, i * 4, i * 6];
      A[k] = X[j];
      A[k + 1] = X[j + 1];
      A[k + 2] = X[j + 2];
      A[k + 3] = Math.min(1.5, 0.55 + 0.17 * Math.hypot(V[j], V[j + 1], V[j + 2]));
      B[k] = D[j];
      B[k + 1] = D[j + 1];
      B[k + 2] = D[j + 2];
      B[k + 3] = K[l + 5] % 6.2831853;
      C[k] = K[l];
      C[k + 1] = K[l + 1];
      C[k + 2] = K[l + 4];
      C[k + 3] = (i * 0.61803) % 1;
      far += Math.hypot(X[j] - mid.x, X[j + 1] - mid.y, X[j + 2] - mid.z);
    }
    this.A.needsUpdate = this.B.needsUpdate = this.C.needsUpdate = this.light.needsUpdate = true;
    this.spread = far / n;
    const r = this.spread * 1.32;
    this.u.uBall.value.set(mid.x, mid.y, mid.z, damp(this.u.uBall.value.w, r, 8, dt));
    // Beer's law: fish per cubic metre × their silhouette.
    const mean = this.ctx.tier === "low" ? 0.009 : 0.0042;
    this.u.uPack.value = Math.min(1.4, (n / (4.19 * r * r * r)) * mean * 1.6);
  }
  /** Mean distance of the fish from the middle. */
  spread = 4;

  private cruise(p: number, dt: number) {
    const w = this.whale;
    const { mid, aim, v } = this;
    const cam = this.camera;
    const { portrait } = this.ctx;
    const own = this.hand > 0.25;
    const packed = this.pack > 0.4;
    let rx = lerp(7, 3.6, portrait);
    let rz = 3.4;
    aim.set(mid.x * 0.75, mid.y + lerp(0.5, 0.6, portrait), -13.2);
    if (packed) {
      rx = lerp(5, 3.6, portrait);
      aim.set(mid.x, mid.y + 0.8, mid.z - 4.5);
    } else if (own) {
      // Where the hand points, on a plane among the fish.
      const { pointer } = this.ctx;
      v.set(clamp(pointer.x, lerp(-0.45, -0.5, portrait), lerp(0.55, 0.4, portrait)), clamp(pointer.y, -0.5, lerp(0.5, 0.2, portrait)), 0.5).unproject(cam).sub(cam.position).normalize();
      aim.copy(cam.position).addScaledVector(v, clamp((-14.5 - cam.position.z) / Math.min(-0.2, v.z), 8, 24));
      rx = 3.6;
      rz = 3;
    }
    w.lunge = Math.max(0, w.lunge - dt);
    if (w.lunge > 0) aim.copy(this.dash);
    else {
      aim.x += Math.cos(w.round) * rx;
      aim.y += Math.sin(w.round * 0.7) * 0.7;
      aim.z += Math.sin(w.round) * rz;
    }
    // Always clear of the surface: back and flukes need two metres.
    aim.y = clamp(aim.y, -13, -2.4);
    v.copy(aim).sub(w.at);
    const far = v.length();
    const flat = Math.hypot(v.x, v.z);
    const climb = v.y;
    if (far < 7) w.round += (dt * w.speed) / Math.max(rx, 4);
    let off = Math.atan2(-v.z, v.x) - w.yaw;
    off = Math.atan2(Math.sin(off), Math.cos(off));
    // Tonnes do not turn on the spot: at cruising speed the tightest circle is about a body length across.
    v.copy(w.at).project(cam);
    const out = ss(0.4, 0.9, Math.abs(v.x));
    const hard = w.lunge > 0 ? 0.75 : lerp(0.48, 0.8, out);
    w.turn = damp(w.turn, clamp(off * 0.8, -hard, hard) * Math.min(1, w.speed / 1.5), w.lunge > 0 ? 2 : 1.1, dt);
    w.yaw += w.turn * dt;
    const p0 = w.pitch;
    w.pitch = damp(w.pitch, clamp(Math.atan2(climb, Math.max(4, flat)), -0.36, 0.36), 0.8, dt);
    const { uBend, uStroke, uFlap } = this.pose;
    // A few strokes, then a glide. Strouhal number f·A/U = 0.28, as in every whale measured; flukes sweep a fifth of its length.
    const cruise = w.lunge > 0 ? 5.6 : clamp(1.7 + far * 0.2, 1.9, 3.6) * (1 - 0.25 * Math.min(1, Math.abs(off)));
    w.glide = w.lunge > 0 ? 0 : Math.max(0, w.glide - dt);
    uStroke.value.x = damp(uStroke.value.x, w.glide > 0 ? 0.14 : w.lunge > 0 ? 1.5 : 1.15, w.glide > 0 ? 1 : 1.5, dt);
    const rate = Math.max(1.5, (2 * Math.PI * 0.28 * Math.max(w.speed, cruise * 0.8)) / (2.4 * SMALL));
    uStroke.value.y += dt * rate;
    w.strokes += dt * rate;
    if (w.strokes > 6 * Math.PI && w.speed > cruise * 0.85) {
      w.strokes = 0;
      w.glide = 1.4 + this.rand() * 1.6;
    }
    // Thrust comes twice a beat, while the flukes sweep; drag grows with the square of speed.
    const sweep = Math.cos(uStroke.value.y - 3.75);
    w.speed = clamp(w.speed + 0.22 * (cruise * cruise * 1.3 * (uStroke.value.x / 1.2) * 2 * sweep * sweep - w.speed * w.speed) * Math.min(dt, 0.05), 0.9, 7);
    // The head answers every stroke of the tail; the spine follows the curve of the path, in turns and in climbs.
    w.nod = damp(w.nod, uStroke.value.x * 0.05 * Math.sin(uStroke.value.y - 2.2), 6, dt);
    w.roll = damp(w.roll, -w.turn * 1.1 + Math.sin(this.time * 0.23) * 0.1, 1.1, dt);
    uBend.value.y = damp(uBend.value.y, clamp((-w.turn / Math.max(1.5, w.speed)) * 0.42, -0.075, 0.075), 1.4, dt);
    uBend.value.x = damp(uBend.value.x, clamp((-(w.pitch - p0) / Math.max(dt, 1e-3) / Math.max(1.5, w.speed)) * 0.6, -0.05, 0.05), 1.4, dt);
    uFlap.value.set(damp(uFlap.value.x, -0.08 + Math.sin(this.time * 0.55) * 0.09 + Math.abs(w.turn) * 0.35, 1.5, dt), damp(uFlap.value.y, w.glide > 0 ? 0.15 : 0.42, 0.9, dt));
    const c = Math.cos(w.pitch);
    w.at.x += Math.cos(w.yaw) * c * w.speed * dt;
    w.at.y = Math.min(-1.9, w.at.y + Math.sin(w.pitch) * w.speed * dt);
    w.at.z = clamp(w.at.z - Math.sin(w.yaw) * c * w.speed * dt, -30, -9.5);
    this.body.position.copy(w.at);
    this.body.position.y -= uStroke.value.x * 0.07 * Math.sin(uStroke.value.y - 3.4);
    this.body.rotation.set(w.roll, w.yaw, w.pitch + w.nod, "YZX");
    this.body.visible = !this.dry;
  }

  get passes() {
    return [...this.ocean.passes, this.mVol, this.mSoft];
  }

  prerender() {
    const r = this.ctx.renderer;
    const t = this.size.copy(this.ctx.size);
    this.u.uRes.value.copy(t);
    // The haze is soft: 540 lines are plenty on any screen.
    const k = Math.min(this.ctx.tier === "low" ? 0.4 : 0.5, 540 / t.y);
    const [w, h] = [Math.max(2, Math.round(t.x * k)), Math.max(2, Math.round(t.y * k))];
    if (this.vol.width !== w || this.vol.height !== h) {
      this.vol.setSize(w, h);
      this.raw.setSize(w, h);
    }
    this.ocean.pass(r);
    if (this.dry) return;
    this.fs.draw(r, this.mVol, this.raw);
    this.fs.draw(r, this.mSoft, this.vol);
  }

  dispose() {
    for (const m of [this.back, this.fish, this.snow, this.body]) {
      m.geometry.dispose();
      m.material.dispose();
    }
    this.mVol.dispose();
    this.mSoft.dispose();
    this.raw.dispose();
    this.vol.dispose();
  }
}
