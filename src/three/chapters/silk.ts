/**
 * Expertise: a sheet of black silk in the dark. It opens on the spiral that ends the flight into the giant's eye:
 * the same turn, now in folds of cloth lit from their middle. Then the folds unroll and the visitor glides low over them.
 *
 * The cloth is simulated on the graphics card: every point is drawn towards the draped shape (T, a function of place and
 * time), and between that and the visitor's hand its threads keep their length. What is stored is the way each point is
 * away from T (D), so that nothing depends on how long the page has been open.
 */
import {
  BufferGeometry, Float32BufferAttribute, FloatType, GLSL3, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, NearestFilter, NoBlending,
  PerspectiveCamera, RawShaderMaterial, Scene, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget, type IUniform, type WebGLRenderer,
} from "three";
import { Fullscreen } from "../post";
import type { Chapter, Ctx } from "../types";
import { clamp, damp, lerp, ss } from "../util";

/** Half the width of the sheet; how much closer its threads are in the middle. */
const WIDE = 15;
const DENSE = 2.1;
/** Near edge, length, and how much closer the threads are at the near edge. */
const NEAR = 7;
const LONG = 40;
const TIGHT = 1.5;
/** Middle of the spiral. */
const MID = -5;
const f = (n: number) => n.toFixed(5);

/** Place on the sheet (0…1) → metres, and back. */
const MAP = /* glsl */ `
vec2 rest(vec2 s){ float a=(s.x*2.-1.)*${f(DENSE)}; return vec2(${f(WIDE / Math.sinh(DENSE))}*sinh(a),${f(NEAR)}-${f(LONG / (Math.exp(TIGHT) - 1))}*(exp(s.y*${f(TIGHT)})-1.)); }
vec2 sheet(vec2 r){ return vec2(asinh(r.x*${f(Math.sinh(DENSE) / WIDE)})/${f(DENSE * 2)}+.5,log(max((${f(NEAR)}-r.y)*${f((Math.exp(TIGHT) - 1) / LONG)}+1.,.05))/${f(TIGHT)}); }
`;

/** How it lies. Long folds that run away from the visitor, broad above and narrow below as cloth falls; or the spiral. */
const DRAPE = /* glsl */ `
uniform float uTime,uGo,uTurn,uCoil;
vec3 along(vec2 r){
  float x=r.x, z=r.y-uGo, t=uTime;
  float w=1.15*sin(z*.19+x*.11+t*.09)+.62*sin(z*.43-x*.19+1.7-t*.12)+.24*sin(z*.95+x*.5+t*.17);
  float a=x*1.75+w*1.55, b=x*4.3+w*2.6+1.2*sin(z*.52+t*.21)+1.3, c=x*10.5+w*4.4+1.5*sin(z*.9-x*.8-t*.3);
  float A=.36*(.66+.34*sin(z*.17+x*.31+2.+t*.06)), g=.5+.5*sin(z*.29-x*.62+t*.1), B=.150*(.30+.70*g), C=.036*smoothstep(.25,1.,.5+.5*sin(z*.41+x*1.1+t*.13+2.*g));
  return vec3(x-(A*.95*cos(a)+B*.95*cos(b)+C*.9*cos(c)),A*sin(a)+B*sin(b)+C*sin(c)+.17*sin(z*.34+x*.09+t*.23),r.y);
}
vec3 coil(vec2 r){
  vec2 q=r-vec2(0.,${f(MID)}); float l=length(q)+1e-4, th=atan(q.y,q.x), g=log(l+.12); vec2 o=q/l;
  float s=smoothstep(0.,.9,l), a=3.*(th-1.9*g)+uTurn*3., b=8.*(th-1.75*g)+uTurn*8.+.8*sin(g*3.+uTime*.2), c=19.*(th-1.6*g)+uTurn*19.;
  float A=min(.115*l,.42)*s, B=min(.034*l,.13)*s*(.6+.4*sin(th*2.+g*2.)), C=min(.010*l,.036)*s*(.5+.5*sin(th*3.-g*4.+1.));
  vec2 k=normalize(vec2(-o.y,o.x)-1.9*o);
  vec2 p=q-k*(A*.62*cos(a)+B*.70*cos(b)+C*.7*cos(c));
  return vec3(p.x,A*sin(a)+B*sin(b)+C*sin(c)-1.5*exp(-l*1.05),p.y+${f(MID)});
}
vec3 drape(vec2 r){ return uCoil<=0.?along(r):uCoil>=1.?coil(r):mix(along(r),coil(r),uCoil); }
`;

const QUAD = "in vec3 position; void main(){ gl_Position=vec4(position.xy,0.,1.); }";

export class Silk implements Chapter {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(42, 1, 0.05, 90);
  readonly fov = 42;
  private n: number;
  private rounds: number;
  private u: Record<string, IUniform>;
  private goal: WebGLRenderTarget[];
  private off: WebGLRenderTarget[];
  private place: WebGLRenderTarget;
  private look: WebGLRenderTarget;
  private m: Record<"drape" | "move" | "hold" | "add" | "skin", RawShaderMaterial>;
  private cloth: Mesh<BufferGeometry, ShaderMaterial>;
  private fs = new Fullscreen();
  private fresh = true;
  private held = false;
  private dt = 0;
  private time = 0;
  private hand = new Vector3(0, 0, -4);
  private was = new Vector3(0, 0, -4);
  /** Without a mouse nothing rests on the cloth. */
  private finger = window.matchMedia("(hover: none)").matches;
  private touch = 0;
  private hold = 0;
  private lean = 0;
  private a = new Vector3();
  private b = new Vector3();

  constructor(private ctx: Ctx) {
    const low = ctx.tier === "low";
    const n = (this.n = low ? 160 : 256);
    this.rounds = low ? 6 : 8;
    const exact = ctx.renderer.extensions.has("EXT_color_buffer_float") ? FloatType : HalfFloatType;
    const rt = (type: typeof FloatType | typeof HalfFloatType, filter: typeof NearestFilter | typeof LinearFilter) =>
      new WebGLRenderTarget(n, n, { type, depthBuffer: false, minFilter: filter, magFilter: filter });
    this.goal = [rt(exact, NearestFilter), rt(exact, NearestFilter)];
    // xyz: way from the drape; the speed is kept beside it.
    const pair = () => new WebGLRenderTarget(n, n, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter, count: 2 });
    this.off = [pair(), pair()];
    this.place = rt(exact, NearestFilter);
    this.look = new WebGLRenderTarget(n, n, { type: HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
    const u = (this.u = {
      tT: { value: null }, tT0: { value: null }, tD: { value: null }, tV: { value: null }, tP: { value: this.place.texture }, tN: { value: this.look.texture },
      uTime: { value: 0 }, uGo: { value: 0 }, uTurn: { value: 0 }, uCoil: { value: 1 }, uDt: { value: 0 }, uSlide: { value: 0 },
      uHand: { value: this.hand }, uSweep: { value: new Vector3() }, uTouch: { value: new Vector2() }, uPalm: { value: new Vector2(0.5, 0.7) },
      uGlow: { value: 1 }, uRun: { value: new Vector4() }, uKey: { value: 1 }, uPortrait: { value: 0 },
    });
    const head = `precision highp float; precision highp int; const int N=${n}; ${MAP}`;
    const make = (body: string) => new RawShaderMaterial({ glslVersion: GLSL3, depthTest: false, depthWrite: false, blending: NoBlending, uniforms: u, vertexShader: QUAD, fragmentShader: `${head}${body}` });
    // The hand is solid: open, a ball that the cloth cannot pass; closed, it holds the piece it has taken where it is.
    const HAND = `uniform vec3 uHand; uniform vec2 uTouch,uPalm;
      vec3 hand(vec3 P){ vec2 h=P.xz-uHand.xz; float k=dot(h,h), R=uPalm.x*uTouch.x; if(k<R*R) P.y=min(P.y,uHand.y+R*.42-sqrt(R*R-k)+(1.-uTouch.x)*.3); float j=k/(uPalm.x*uPalm.x), g=exp(-j*j/.05)*uTouch.y; P.y=mix(P.y,max(P.y,uHand.y+uPalm.y*(1.-j*.5)),g); return P; }`;
    const at = "ivec2 at(ivec2 c){ return clamp(c,ivec2(0),ivec2(N-1)); }";
    this.m = {
      drape: make(`out vec4 o; ${DRAPE} void main(){ o=vec4(drape(rest(gl_FragCoord.xy/float(N))),1.); }`),
      // One step in time: drawn back to the drape, slowed by the air, pushed or lifted by the hand.
      move: make(`layout(location=0) out vec4 o; layout(location=1) out vec4 v; uniform sampler2D tT,tT0,tD,tV; uniform float uDt,uSlide,uTime; uniform vec3 uSweep; ${HAND}
        void main(){
          ivec2 c=ivec2(gl_FragCoord.xy); vec2 s=gl_FragCoord.xy/float(N), r=rest(s); vec2 from=sheet(r-vec2(0.,uSlide));
          vec3 T=texelFetch(tT,c,0).xyz, d=texture(tD,from).xyz, a=texture(tV,from).xyz;
          // The drape itself has moved on: cloth is slow to follow.
          vec3 late=T-texelFetch(tT0,c,0).xyz; float q=length(late); d-=late*min(.5,.06/(q+1e-4))*step(q,.4);
          vec3 P=T+d, h=P-uHand; float k=dot(h.xz,h.xz);
          float wide2=exp(-k/(uPalm.x*uPalm.x*4.)); vec3 F=-mix(11.,2.6,uTouch.y*wide2)*d-mix(1.25,2.6,uTouch.y*wide2)*a;
          // An open hand presses it down and drags it along; what is pushed aside swells up around it.
          float q2=k/(uPalm.x*uPalm.x), near=exp(-q2), wide=exp(-q2/4.); F+=uTouch.x*(vec3(0.,6.*(wide-near),0.)+(uSweep*1.3-a*.4)*near*6.);
          // A closed one lifts it, and gathers it in.
          float grab=exp(-q2*q2/.1), pull=exp(-q2/2.), ring=smoothstep(.12,.9,q2)*exp(-q2/4.5), an=atan(h.z,h.x);
          F+=uTouch.y*(-vec3(h.x,0.,h.z)*11.*pull*(1.-grab)+vec3(0.,6.*pull,0.)); a*=1.-.10*grab*uTouch.y;
          // Taut from the hand outwards: the cloth between falls into folds.
          F.y+=uTouch.y*ring*uPalm.x*(48.*sin(an*7.+sin(an*2.+1.)*1.6)-10.);
          // Air under it.
          F.y+=.42*sin(r.x*.9+uTime*1.1+sin(r.y*.5-uTime*.6)*1.4)*sin(r.y*.7+uTime*.8);
          a=clamp(a+F*uDt,-9.,9.); d+=a*uDt; vec3 free=T+d, kept=hand(free); kept=mix(free,kept,1.-exp(-uDt*16.)); a+=(kept-free)/max(uDt,.004)*.12; d=kept-T; vec2 e=min(s,1.-s); float in1=smoothstep(0.,.04,min(e.x,e.y));
          o=vec4(clamp(d*in1,-2.4,2.4),1.); v=vec4(a*in1,1.); }`),
      // The threads keep their length: eight neighbours, and every second one against sharp kinks.
      hold: make(`layout(location=0) out vec4 o; layout(location=1) out vec4 v; uniform sampler2D tT,tD,tV; uniform float uDt; ${HAND} ${at}
        vec3 T0,d0; vec3 pull(ivec2 c,float k){ c=at(c); vec3 r=texelFetch(tT,c,0).xyz-T0, w=r+texelFetch(tD,c,0).xyz-d0; float l=length(r), m=length(w)+1e-5, e=m>l?max(m-l*1.42,0.):m-l; return w*(e/m)*k*(m>l?1.:.25); }
        void main(){ ivec2 c=ivec2(gl_FragCoord.xy); T0=texelFetch(tT,c,0).xyz; d0=texelFetch(tD,c,0).xyz; vec3 g=vec3(0.); const ivec2 x=ivec2(1,0), y=ivec2(0,1);
          g+=pull(c+x,1.)+pull(c-x,1.)+pull(c+y,1.)+pull(c-y,1.); g+=(pull(c+x+y,1.)+pull(c-x-y,1.)+pull(c+x-y,1.)+pull(c-x+y,1.))*.45; g+=(pull(c+x+x,1.)+pull(c-x-x,1.)+pull(c+y+y,1.)+pull(c-y-y,1.))*.40;
          float step=min(uDt*60.,2.); g*=min(.15*step,.19); vec3 n=(texelFetch(tD,at(c+x),0).xyz+texelFetch(tD,at(c-x),0).xyz+texelFetch(tD,at(c+y),0).xyz+texelFetch(tD,at(c-y),0).xyz)*.25-d0; g+=n*.040*step; { vec2 h=T0.xz+d0.xz-uHand.xz; float k=dot(h,h); float j=k/(uPalm.x*uPalm.x); g*=1.-uTouch.y*exp(-j*j/.05); float R=uPalm.x*uTouch.x; if(k<R*R*.8) g.y=min(g.y,0.); }
          o=vec4(d0+g,1.); v=vec4(texelFetch(tV,c,0).xyz+g/max(uDt,.004)*.85,1.); }`),
      add: make(`out vec4 o; uniform sampler2D tT,tD; void main(){ ivec2 c=ivec2(gl_FragCoord.xy); o=vec4(texelFetch(tT,c,0).xyz+texelFetch(tD,c,0).xyz,1.); }`),
      skin: make(`out vec4 o; uniform sampler2D tP; ${at} vec3 P(ivec2 c){ return texelFetch(tP,at(c),0).xyz; }
        void main(){ ivec2 c=ivec2(gl_FragCoord.xy); const ivec2 x=ivec2(1,0), y=ivec2(0,1); vec3 n=normalize(cross(P(c+x)-P(c-x),P(c+y)-P(c-y))); o=vec4(n,P(c).y); }`),
    };

    const g = new BufferGeometry();
    const p = new Float32Array(n * n * 3);
    const idx = new Uint32Array((n - 1) * (n - 1) * 6);
    for (let j = 0, i = 0; j < n; j++) for (let k = 0; k < n; k++) p.set([k, j, 0], 3 * i++);
    for (let j = 0, i = 0; j < n - 1; j++)
      for (let k = 0; k < n - 1; k++) {
        const v = j * n + k;
        idx.set([v, v + 1, v + n, v + n, v + 1, v + n + 1], i);
        i += 6;
      }
    g.setAttribute("position", new Float32BufferAttribute(p, 3));
    g.setIndex(Array.from(idx));
    this.cloth = new Mesh(g, new ShaderMaterial({
      side: 2, uniforms: u,
      vertexShader: `uniform highp sampler2D tP; varying vec3 vP; varying vec2 vS; void main(){ vP=texelFetch(tP,ivec2(position.xy),0).xyz; vS=(position.xy+.5)/${f(n)}; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      fragmentShader: `varying vec3 vP; varying vec2 vS; uniform sampler2D tN; uniform float uGlow,uKey,uCoil,uTime,uGo; uniform vec4 uRun; uniform vec3 uHand; uniform vec2 uTouch; uniform float uPortrait; ${MAP}
      float way(float z){ return .98+(3.-z)*.050+sin(z*.42+.9)*.34-uPortrait*.85; }
      const float N=${f(n)};
      // Soft between the points of the grid: a mirror-like cloth shows every corner.
      vec4 soft(vec2 s){ vec2 p=s*N-.5, i=floor(p), q=p-i, w0=(1.-q)*(1.-q)*(1.-q)/6., w1=(4.+q*q*(3.*q-6.))/6., w3=q*q*q/6., w2=1.-w0-w1-w3, a=w0+w1, b=w2+w3, x=(i-.5+w1/a)/N, y=(i+1.5+w3/b)/N;
        return (textureLod(tN,vec2(x.x,x.y),0.)*a.x+textureLod(tN,vec2(y.x,x.y),0.)*b.x)*a.y+(textureLod(tN,vec2(x.x,y.y),0.)*a.x+textureLod(tN,vec2(y.x,y.y),0.)*b.x)*b.y; }
      // Satin: long threads, so its shine is drawn out across them.
      float satin(vec3 n,vec3 t,vec3 b,vec3 v,vec3 l,float ax,float ay){ vec3 h=normalize(v+l); float x=dot(h,t)/ax, y=dot(h,b)/ay, z=dot(h,n), d=x*x+y*y+z*z, nl=max(dot(n,l),0.), nv=max(dot(n,v),.02);
        return nl/(3.14159*ax*ay*d*d)*.25/mix(nl*nv,1.,.35)*(.05+.95*pow(1.-max(dot(v,h),0.),5.)); }
      // How much of the light the other folds take away.
      float shade(vec3 p,vec3 l,float reach){ float s=1.; for(int i=1;i<=6;i++){ float t=reach*float(i)*float(i)/36.; vec3 q=p+l*t; vec2 k=sheet(q.xz); float h=textureLod(tN,k,0.).a; s=min(s,1.-smoothstep(-.02,.05+t*.10,h-q.y)); } return s; }
      void main(){
        vec4 k=soft(vS); vec3 n=normalize(k.xyz), V=cameraPosition-vP; float dist=length(V); V/=dist; if(dot(n,V)<0.) n=normalize(n-V*dot(n,V)*1.02);
        vec2 r=rest(vS); r.y-=uGo;
        // Fine creases, gone before they are smaller than a pixel.
        float px=max(length(dFdx(r)),length(dFdy(r))); float fine=(1.-uCoil)*smoothstep(.05,.008,px);
        float ph=r.x*21.+3.*sin(r.y*.7+r.x*.9)+1.5*sin(r.y*1.9-r.x*2.); n=normalize(n+vec3(.020*cos(ph)*(.5+.5*sin(r.y*.8+r.x*1.7)),0.,0.)*fine);
        vec3 t=normalize(cross(n,vec3(1.,0.,.12))), b=cross(t,n);
        // Hollows see little light.
        float deep=k.a-textureLod(tN,vS,4.).a, ao=clamp(.62+deep*2.1,.10,1.), hollow=smoothstep(.02,-.30,deep);
        vec3 ember=vec3(1.,.235,.036), c=vec3(0.);
        // The light it all comes from: low, far ahead.
        vec3 L=normalize(vec3(.34,.30,-1.)); float s=shade(vP,L,2.6);
        float spread=length(fwidth(n))*.7; float ax=.17+spread, ay=.40+spread;
        vec3 hot=vec3(1.,.27,.060); c+=uKey*s*(ember*(satin(n,b,t,V,L,ax*1.7,ay*1.3)*9.+max(dot(n,L),0.)*.05)+hot*satin(n,b,t,V,L,.075+spread,.26+spread)*3.2);
        // Through the cloth, where it stands up against the light.
        c+=vec3(1.,.13,.012)*uKey*pow(max(dot(-V,L),0.),3.)*max(-dot(n,L),0.)*.32;
        // A second, soft one from above and behind, so that every fold has a shape.
        vec3 M=normalize(vec3(-.55,.75,.30)); c+=vec3(1.,.34,.14)*(satin(n,b,t,V,M,.20,.55)*2.1+max(dot(n,M),0.)*.022)*ao; vec3 K=normalize(vec3(.75,.55,-.25)); c+=vec3(1.,.30,.09)*satin(n,b,t,V,K,.14,.50)*1.3*ao;
        // The fire in the middle of the spiral.
        if(uGlow>0.){ vec3 G=vec3(0.,.55,${f(MID)})-vP; float g=length(G); G/=g; c+=ember*uGlow*(satin(n,normalize(cross(vec3(0.,1.,0.),G)+1e-4),normalize(G-n*dot(n,G)+1e-4),V,G,.40,.26)*16.+max(dot(n,G),0.)*.22)*mix(.35,1.,ao)/(.35+g*g*.26)+vec3(1.,.27,.060)*uGlow*satin(n,normalize(cross(vec3(0.,1.,0.),G)+1e-4),normalize(G-n*dot(n,G)+1e-4),V,G,.22,.12)*5.*ao/(.35+g*g*.26); c+=vec3(1.,.30,.05)*uGlow*1.5*exp(-g*g*1.15); }
        // Warmth of the hand.
        { vec3 G=uHand+vec3(0.,.34+.62*uTouch.y,.30)-vP; float g=length(G); G/=g; float w=(uTouch.x*1.1+uTouch.y*1.6)*(1.-uCoil*.5)/(.30+g*g); c+=w*(vec3(1.,.27,.060)*satin(n,b,t,V,G,.17,.36)*1.5+ember*max(dot(n,G),0.)*.075); }
        // A light that runs beside the visitor, under the cloth: it shows through.
        { vec3 G=uRun.xyz-vP; float g=length(G); G/=g; float w=uRun.w/(.16+g*g); float z=vP.z-uRun.z, x=vP.x-way(vP.z), tail=smoothstep(-.25,.15,z)*exp(-max(z,0.)*(.34+uPortrait*.5)); c+=uRun.w*tail*(vec3(1.,.27,.060)*exp(-x*x*420.)*3.4+ember*exp(-x*x*14.)*.42); c+=ember*w*(.13*(.35+.65*abs(dot(n,G)))*(.45+.55*hollow)+satin(n,b,t,V,normalize(G+vec3(0.,.35,0.)),.26,.40)*.55); }
        c*=ao; 
        // Threads, close by.
        float near=smoothstep(.0032,.0009,px); if(near>0.) c*=1.+near*.16*sin(r.x*1500.)*sin(r.y*1500.);
        // Edges of cloth catch light in their finest fibres.
        c+=ember*uKey*.035*pow(1.-max(dot(n,V),0.),3.)*ao;
        // Never brighter than glowing ember: a white-hot shine would turn yellow.
        c*=1./(1.+max(c.r-.55,0.)*.62);
        float far=1.-exp(-max(dist-3.,0.)*mix(.085,.03,uCoil)); vec3 dark=vec3(.0055,.0042,.0040)+ember*.042*uKey*pow(max(dot(-V,normalize(vec3(.30,.02,-1.))),0.),18.);
        gl_FragColor=vec4(mix(c,dark,far),1.); }`,
    }));
    this.cloth.frustumCulled = false;

    // The dark behind it, with the place where the light comes from.
    const tri = new BufferGeometry();
    tri.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const back = new Mesh(tri, new ShaderMaterial({
      depthTest: false, depthWrite: false, uniforms: { ...u, uInv: { value: this.camera.projectionMatrixInverse }, uCam: { value: this.camera.matrixWorld } },
      vertexShader: "varying vec3 vd; uniform mat4 uInv,uCam; void main(){ vec4 q=uInv*vec4(position.xy,1.,1.); vd=(uCam*vec4(q.xyz/q.w,0.)).xyz; gl_Position=vec4(position.xy,1.,1.); }",
      fragmentShader: `varying vec3 vd; uniform float uKey,uTime;
      void main(){ vec3 d=normalize(vd); vec3 L=normalize(vec3(.30,.02,-1.)); float a=max(dot(d,L),0.); float y=d.y-.02; float haze=exp(-abs(y)*9.)*pow(a,10.); gl_FragColor=vec4(vec3(.0055,.0042,.0040)+vec3(1.,.235,.036)*uKey*(.042*pow(a,18.)+.16*haze+.55*pow(a,220.)*exp(-abs(y)*22.)),1.); }`,
    }));
    back.frustumCulled = false;
    back.renderOrder = -1;
    this.scene.add(back, this.cloth);
  }

  get passes() {
    return Object.values(this.m);
  }

  /** Height of the drape, as in the shader without its smallest folds: for the hand, and for the camera that rides over it. */
  private height(x: number, z0: number) {
    const { uTime, uGo, uTurn, uCoil } = this.u;
    const t = uTime.value as number;
    const z = z0 - uGo.value;
    const w = 1.15 * Math.sin(z * 0.19 + x * 0.11 + t * 0.09) + 0.62 * Math.sin(z * 0.43 - x * 0.19 + 1.7 - t * 0.12) + 0.24 * Math.sin(z * 0.95 + x * 0.5 + t * 0.17);
    const y = 0.36 * (0.66 + 0.34 * Math.sin(z * 0.17 + x * 0.31 + 2 + t * 0.06)) * Math.sin(x * 1.75 + w * 1.55) + 0.17 * Math.sin(z * 0.34 + x * 0.09 + t * 0.23);
    const k = uCoil.value as number;
    if (k <= 0) return y;
    const l = Math.hypot(x, z0 - MID) + 1e-4;
    const c = Math.min(0.115 * l, 0.42) * ss(0, 0.9, l) * Math.sin(3 * (Math.atan2(z0 - MID, x) - 1.9 * Math.log(l + 0.12)) + uTurn.value * 3) - 1.5 * Math.exp(-l * 1.05);
    return lerp(y, c, k);
  }

  press() {
    this.held = true;
    return true;
  }
  release() {
    this.held = false;
  }
  enter() {
    this.fresh = true;
    this.held = false;
  }

  update(p: number, dt: number, time: number) {
    const { u, camera: cam, a, b } = this;
    const { pointer, portrait } = this.ctx;
    const first = this.fresh;
    this.dt = dt;
    this.time = time % 3600;
    u.uTime.value = this.time;
    // From the spiral to the long folds while the heading is on.
    const open = ss(0.13, 0.30, p);
    const down = ss(0.10, 0.29, p);
    u.uCoil.value = 1 - open;
    u.uTurn.value = this.time * 0.11 + p * 9;
    const go = Math.max(0, p - 0.2) * 26 + this.time * 0.16;
    u.uSlide.value = first ? 0 : clamp(go - u.uGo.value, -0.8, 0.8);
    u.uGo.value = go;
    u.uGlow.value = (0.35 + 0.65 * ss(0, 0.07, p)) * (1 - ss(0.15, 0.29, p));
    u.uKey.value = ss(0.13, 0.27, p);
    u.uPortrait.value = portrait;

    // Low over the folds, leaning into them like a bird.
    const sway = Math.sin(go * 0.33) * 0.75;
    const low = this.height(sway, 1.2) * 0.35 + this.height(sway, -0.5) * 0.25;
    this.lean = first ? low : damp(this.lean, low, 1.6, dt);
    const h = 1.08 + this.lean + portrait * 0.35;
    const top = 8.6 - p * 14;
    const fall = down * down * (3 - 2 * down);
    cam.position.set(lerp(0, sway, down) + pointer.x * 0.22, lerp(top, h, Math.pow(down, 0.72)) + pointer.y * 0.10, lerp(MID + 0.02, 1.6, ss(0, 0.85, down)));
    const pitch = lerp(-Math.PI / 2, -0.235 - portrait * 0.1, fall) + pointer.y * 0.02;
    const yaw = (0.16 * (1 - portrait) - Math.cos(go * 0.33) * 0.07) * fall - pointer.x * 0.035;
    // The spiral goes on turning the way it did behind the eye.
    const roll = lerp(-this.time * 0.02 - p * 2.2, 0, fall);
    cam.rotation.set(pitch, yaw, (Math.cos(go * 0.33) * 0.055 - pointer.x * 0.02) * fall + (down < 1 ? roll * (1 - fall) : 0), "YXZ");
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();

    // Where the hand touches the cloth.
    const own = pointer.touch || this.finger ? (this.held || pointer.down ? 1 : 0) : clamp(pointer.active);
    a.set(pointer.x, pointer.y, 0.5).unproject(cam).sub(cam.position).normalize();
    let s = 0.4;
    for (let i = 0; i < 48; i++) {
      b.copy(cam.position).addScaledVector(a, s);
      const gap = b.y - this.height(b.x, b.z) - this.hold * clamp(s * 0.22, 0.3, 0.85);
      if (gap < 0.03 || s > 11) break;
      s += Math.max(0.03, gap * 0.45);
    }
    const hit = s <= 11;
    // Near by a fingertip, far away an arm: about the same on the screen.
    const palm = u.uPalm.value as Vector2;
    palm.set(clamp(s * 0.16, 0.24, 0.8), clamp(s * 0.22, 0.3, 0.85));
    b.y -= this.hold * palm.y;
    if (first) this.hand.copy(b);
    this.was.copy(this.hand);
    // A closed hand keeps the fold it has taken; it does not run off to the horizon.
    this.hand.lerp(b, 1 - Math.exp(-(this.held ? 7 : 16) * dt));
    const v = u.uSweep.value as Vector3;
    v.copy(this.hand).sub(this.was).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 5);
    this.touch = first ? 0 : damp(this.touch, hit && !this.held ? own : 0, 7, dt);
    this.hold = first ? 0 : damp(this.hold, hit && this.held ? 1 : 0, this.held ? 5 : 11, dt);
    (u.uTouch.value as Vector2).set(this.touch, this.hold);

    // The light that runs beside the visitor, along one fold and out of sight, again and again.
    const run = (this.time * 0.13 + p * 2.4) % 1;
    const rz = lerp(3, -21, run);
    const rx = 0.98 + (3 - rz) * 0.05 + Math.sin(rz * 0.42 + 0.9) * 0.34 - portrait * 0.85;
    (u.uRun.value as Vector4).set(rx, this.height(rx, rz) + 0.14, rz, 1.0 * ss(0.24, 0.31, p) * ss(0, 0.1, run) * lerp(1, ss(-1.5, -4.5, rz), portrait) * ss(1, 0.75, run));
  }

  prerender() {
    const { u, m, fs, goal, off } = this;
    const r: WebGLRenderer = this.ctx.renderer;
    if (this.fresh) {
      r.setClearColor(0, 0);
      for (const t of off) {
        r.setRenderTarget(t);
        r.clear();
      }
    }
    goal.reverse();
    fs.draw(r, m.drape, goal[0]);
    u.tT.value = goal[0].texture;
    u.tT0.value = this.fresh ? goal[0].texture : goal[1].texture;
    this.fresh = false;
    const pass = (k: "move" | "hold") => {
      u.tD.value = off[0].textures[0];
      u.tV.value = off[0].textures[1];
      fs.draw(r, m[k], off[1]);
      off.reverse();
    };
    u.uDt.value = Math.min(this.dt, 1 / 30);
    if (this.dt > 0) {
      pass("move");
      for (let i = 0; i < this.rounds; i++) pass("hold");
    }
    u.tD.value = off[0].textures[0];
    fs.draw(r, m.add, this.place);
    fs.draw(r, m.skin, this.look);
  }

  dispose() {
    for (const o of [...this.goal, ...this.off, this.place, this.look, ...Object.values(this.m)]) o.dispose();
    this.cloth.geometry.dispose();
    this.cloth.material.dispose();
  }
}
