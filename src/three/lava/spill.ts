/**
 * All that is thrown up and pours down: the crown of water round every body that goes under, its drops, the lava that
 * runs into the sea, sparks. All of it are throws: a grain that left at time e with speed v is, at time t, at v (t - e)
 * - g (t - e)^2 / 2, worked out by the graphics card. Metres, seconds.
 */
import { CustomBlending, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Float32BufferAttribute, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, Vector2, Vector3, Vector4, ZeroFactor, type Object3D } from "three";
import { NOISE, SEA, SKY } from "../ocean";
import { f, G, rng } from "../util";
import { HEAT, SWELL } from "./glsl";
import type { Shared, Stones } from "./stones";

export const OVER = { transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor } as const;
export const THREADS = 4;
/** So many crowns can stand at once. */
export const BIG = 48;

/** A sheet of points, u to the right, v up, both 0 … 1. */
function sheet(nx: number, ny: number, count: number) {
  const g = new InstancedBufferGeometry();
  const at: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      at.push(i / nx, j / ny, 0);
      const k = j * (nx + 1) + i;
      if (i < nx && j < ny) index.push(k, k + 1, k + nx + 2, k, k + nx + 2, k + nx + 1);
    }
  g.setAttribute("position", new Float32BufferAttribute(at, 3));
  g.setIndex(index);
  g.setAttribute("aN", new InstancedBufferAttribute(Float32Array.from({ length: count }, (_, i) => i), 1));
  g.instanceCount = count;
  return g;
}

/** The crown: a thin sheet of water that the body presses out. The first to leave flies fastest. */
const CROWN = /* glsl */ `
uniform vec4 uBig[${BIG}]; uniform float uFast[${BIG}];
/* e: when it left; T: now; k: chance of its own. Returns outwards, upwards, seconds in the air. */
vec3 thrown(float e,float T,float a,float U,float k){ float w=a/U, x=e/(3.6*w); float up=U*(.42+.24*a)*pow(max(1.-x,0.),1.25)*(.30+1.25*k)+.25, out_=U*(.36-.10*x)*(.70+.6*k), t=max(T-e,0.); float R=a*(.92+.62*sqrt(max(min(e,T),0.)*U/a)*.55); return vec3(R+out_*t*exp(-.18*t),up*t-${f(G / 2)}*t*t,t); }
`;

export class Spill {
  readonly parts: Mesh<InstancedBufferGeometry, ShaderMaterial>[] = [];
  readonly crown; readonly drops; readonly threads; readonly sparks;
  readonly own = {
    uBig: { value: Array.from({ length: BIG }, () => new Vector4()) }, uFast: { value: new Float32Array(BIG) }, uShown: { value: 1 },
    uFrom: { value: Array.from({ length: THREADS }, () => new Vector4()) }, uFlow: { value: new Vector2(0, 0) }, uSpark: { value: new Vector4() }, uAim: { value: new Vector4() }, uClock: { value: 0 }, uBlow: { value: new Vector3() },
  };

  constructor(low: boolean, shared: Shared, stones: Stones) {
    const u = { ...shared, ...stones.own, ...this.own };
    const light = /* glsl */ `uniform vec4 uBody; uniform float uHeat; vec3 glow(vec3 p){ vec3 o=p-uBody.xyz; return vec3(1.,.17,.018)*uHeat*9.*smoothstep(-6.,-1.,uBody.y)/(4.+dot(o,o)); }`;
    const add = (name: Mesh<InstancedBufferGeometry, ShaderMaterial>, order: number) => {
      name.frustumCulled = false;
      name.renderOrder = order;
      this.parts.push(name);
      return name;
    };
    /** Two curtains to every crown: a steep one that goes high, and a wide low one before it. */
    this.crown = add(new Mesh(sheet(low ? 48 : 110, low ? 9 : 17, BIG * 2), new ShaderMaterial({
      ...OVER, side: DoubleSide, uniforms: u,
      vertexShader: /* glsl */ `attribute float aN; varying vec3 vP,vC; varying vec4 vR; ${HEAT}${SWELL}${CROWN} void main(){ float lay=step(${f(BIG - 0.5)},aN); int i=int(aN-lay*${f(BIG)}+.5); vec4 H=uBig[i]; float U=uFast[i]; if(H.w<.01||H.z<=0.||H.z>2.8){ gl_Position=vec4(2.,2.,2.,1.); return; }
        float a=position.x*6.283185, Te=min(H.z,3.4*H.w/U), s=position.y, e=Te*(1.-s); vec2 c=vec2(cos(a),sin(a)); float own=float(i)*3.7+lay*11.; float k=mix(.5,n3(vec3(c*1.5,own))*.62+n3(vec3(c*6.5,own*1.3))*.38,smoothstep(.0,.55,s)); vec3 t=thrown(e,H.z,H.w,U,k); t.x+=lay*t.z*U*.20; t.y=(t.y+${f(G / 2)}*t.z*t.z)*mix(1.,.62,lay)-${f(G / 2)}*t.z*t.z; vR=vec4(s,t.z*U/H.w,position.x,e*U/H.w); vC=vec3(c*H.w,own);
        vP=vec3(H.x+c.x*t.x,0.,H.y+c.y*t.x); vP.y=max(t.y,-.35)+swell(vP.xz).x*smoothstep(1.2,0.,t.y); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      fragmentShader: /* glsl */ `varying vec3 vP,vC; varying vec4 vR; uniform float uShown; uniform sampler2D tNet; ${NOISE}${SEA}${SKY}${HEAT}${light}
        /* The pattern belongs to the water itself: it is drawn out as the curtain is. */
        float web(vec2 u){ return texture2D(tNet,u*1.3).r*.30+texture2D(tNet,u*vec2(1.9,1.7)+.37).g*.34+n3(vec3(u*vec2(46.,30.),vC.z*3.))*.22+n3(vec3(u*vec2(110.,70.),vC.z*5.))*.14; }
        void main(){
          float old=vR.y, a=length(vC.xy), s=vR.x; vec2 u=vec2(vR.z*floor(3.+a*1.6),vR.w*.40+vC.z*.13); float h=web(u), hx=web(u+vec2(.006,0.))-h, hy=web(u+vec2(0.,.006))-h; float big=n3(vec3(vC.xy/a*3.1,vR.w*1.1+vC.z)), top=smoothstep(.35,1.,s);
          /* Whole only at the root and only at first. */
          float ask=mix(.22,.90,clamp(.075*old+.50*top+.70*(big-.5)+.14,0.,1.)); float w=max(fwidth(h)*1.1,.02), hit=smoothstep(ask-w,ask+w,h); { vec3 q=normalize(vP-uEye); float h2=web(u*1.31+.43+q.xy*.12); hit=max(hit,.62*smoothstep(ask-w,ask+w,h2-.03)); } float mist=smoothstep(.10,.55,big+.15*top)*smoothstep(1.,.25,s)*.42; float fade=smoothstep(-.10,.40,vP.y)*smoothstep(0.,.05,s)*smoothstep(14.,8.,old); float near=smoothstep(.8,2.6,distance(vP,uEye));
          /* Seen along its skin a curtain would show an edge: spray has none. */
          vec3 V=normalize(vP-uEye), G0=normalize(cross(dFdx(vP),dFdy(vP))); float flat_=abs(dot(G0,V)); mist*=smoothstep(.10,.95,flat_)*exp(-max(vP.y,0.)/(a*1.15+.2)); hit*=smoothstep(.02,.30,flat_);
          float A=max(hit*mix(.90,.62,top),mist)*fade*near*uShown; if(A<.01) discard;
          vec3 n=G0; vec3 X=normalize(vec3(-vC.y,0.,vC.x)); n=normalize(n-(X*hx+vec3(0.,1.,0.)*hy)*9.); if(dot(n,V)>0.) n=n-2.*dot(n,V)*V; float nv=max(-dot(n,V),0.), F=.03+.97*pow(1.-nv,4.); vec3 r=reflect(V,n); r.y=abs(r.y)+.02;
          float back=pow(max(dot(V,uS),0.),3.), thin=smoothstep(ask,ask+.30,h); vec3 white=vec3(.150,.122,.108)*(.6+.55*thin)+uSunC*vec3(.31,.185,.115)*(.18+1.15*back)*mix(1.15,.55,thin);
          vec3 c=white*mix(.75,1.15,big)+sky(normalize(r))*F*1.1*hit+glow(vP)*(.5+.4*thin)+min(disc(r),vec3(6.))*F*.35*hit; gl_FragColor=vec4(c*A,A); }`,
    })), 3);
    const each = low ? 34 : 150;
    const g = sheet(1, 1, BIG * each);
    this.drops = add(new Mesh(g, new ShaderMaterial({
      ...OVER, side: DoubleSide, uniforms: u,
      vertexShader: /* glsl */ `attribute float aN; varying vec2 vU; varying vec3 vP; varying float vA; uniform vec3 uEye; uniform float uPx; ${NOISE}${CROWN} void main(){ int i=int(aN/${f(each)}); float j=aN-float(i)*${f(each)}; vec4 H=uBig[i]; gl_Position=vec4(2.,2.,2.,1.); if(H.w<.01||H.z<=0.) return;
        float U=uFast[i], r1=h21(vec2(j,3.+float(i))), r2=h21(vec2(j,17.)), r3=h21(vec2(j,31.+float(i))), r4=h21(vec2(j,47.)); float e=r2*r2*2.6*H.w/U, a=r1*6.283185; vec3 t=thrown(e,H.z,H.w,U,.35+.95*r3), b=thrown(e,H.z+.025,H.w,U,.35+.95*r3); if(H.z<e||t.y<-.05) return;
        /* Some come later, thrown up where the hole closes. */ if(r4>.80){ float t0=2.1*sqrt(H.w/${f(G)}), q=H.z-t0; if(q<0.) return; float up=U*(.35+.55*r3); t=vec3(H.w*.35*r2+q*.5*r1,up*q-${f(G / 2)}*q*q,q); q+=.025; b=vec3(H.w*.35*r2+q*.5*r1,up*q-${f(G / 2)}*q*q,q); if(t.y<-.05) return; }
        vec2 c=vec2(cos(a),sin(a)); vec3 p=vec3(H.x+c.x*t.x,t.y,H.y+c.y*t.x), p2=vec3(H.x+c.x*b.x,b.y,H.y+c.y*b.x); float s=mix(.006,.036,r4*r4*r1)*sqrt(H.w)*1.2; vec3 V=normalize(p-uEye), way=p2-p; float L=length(way); way/=max(L,1e-4); vec3 side=normalize(cross(way,V)); float px=uPx*distance(p,uEye); float wide=max(s,px*.6); vA=min(1.,s/(px*.6))*smoothstep(1.2,4.,distance(p,uEye)); vU=position.xy*2.-1.; vP=p; vec3 w=p+side*vU.x*wide+way*vU.y*(wide+L*.55); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
      fragmentShader: /* glsl */ `varying vec2 vU; varying vec3 vP; varying float vA; uniform float uShown; ${NOISE}${SEA}${light} void main(){ float r=dot(vU,vU); if(r>1.) discard; float s=exp(-dot(vU-vec2(-.25,.3),vU-vec2(-.25,.3))*7.), b=pow(max(dot(normalize(vP-uEye),uS),0.),3.), A=(1.-r*r)*.62*vA*uShown; gl_FragColor=vec4((vec3(.10,.080,.068)+uSunC*vec3(.32,.18,.10)*(.25+1.3*b)*(.4+1.6*s)+glow(vP)*(.4+s))*A,A); }`,
    })), 4);
    // The lava falls as a jet: it gets faster, so it gets thinner, and low down it breaks into lumps.
    this.threads = add(new Mesh(sheet(low ? 8 : 14, low ? 48 : 110, THREADS), new ShaderMaterial({
      uniforms: { ...u, uFlip: shared.uFlip },
      vertexShader: /* glsl */ `attribute float aN; varying vec3 vP,vN; varying vec4 vF; uniform vec4 uFrom[${THREADS}]; uniform vec2 uFlow; uniform float uTime,uFlip; ${HEAT} void main(){ int i=int(aN+.5); vec4 A=uFrom[i]; float v0=.9, T=(-v0+sqrt(v0*v0+${f(2 * G)}*(A.y+.35)))/${f(G)}, late=.10*aN; float a=clamp(uFlow.x*1.45-late,0.,1.), b=clamp(uFlow.y*1.45-late,0.,1.); if(a<=b+.001){ gl_Position=vec4(2.,2.,2.,1.); return; }
        float t=mix(b,a,position.y)*T, v=v0+${f(G)}*t, born=uTime-t; float y=A.y-v0*t-${f(G / 2)}*t*t; float low_=smoothstep(.15,1.,t/T);
        float lump=n3(vec3(born*5.2,aN*7.,1.))*.65+n3(vec3(born*12.,aN*3.,5.))*.35; float r=A.w*sqrt(v0/v)*(.72+.56*n3(vec3(born*1.7,aN*5.,9.)))*mix(1.,.25+1.75*lump,low_*.85); float end=smoothstep(0.,.03,position.y)*smoothstep(1.,.985,position.y); r*=mix(1.,end,step(.001,b)); if(a<.999) r*=sqrt(1.-smoothstep(.80,1.,position.y));
        vec3 c=vec3(A.x+.30*(n3(vec3(born*1.1,aN*9.,3.))-.5)*t/T*1.6,y,A.z+.30*(n3(vec3(born*1.1,aN*9.,23.))-.5)*t/T*1.6); float q=position.x*6.283185; vN=vec3(cos(q),0.,sin(q)); vP=c+vN*r*(1.+.25*(n3(vec3(vN.xz*1.6,born*7.+aN))-.5)); vF=vec4(born,t/T,r,q); vec3 w=vP; w.y*=uFlip; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
      fragmentShader: /* glsl */ `varying vec3 vP,vN; varying vec4 vF; uniform float uFlip,uHeat; ${NOISE}${SEA}${SKY}${HEAT} void main(){ if(uFlip<0.&&vP.y<-.05) discard; vec3 E=vec3(uEye.x,uEye.y*uFlip,uEye.z), V=normalize(vP-E); float nv=max(-dot(normalize(vN),V),0.); float s=smoothstep(.40,.66,n3(vec3(vN.xz*1.9,vF.x*6.))*.6+n3(vec3(vN.xz*4.,vF.x*15.))*.4); float k=mix(.98,.42,s*mix(.55,1.,vF.y))*(.82+.22*nv); gl_FragColor=vec4(ember(k*uHeat)+vec3(.02,.014,.011)*s,1.); }`,
      side: DoubleSide,
    })), 1);
    const many = low ? 90 : 300;
    const rand = rng(9);
    const sg = sheet(1, 1, many);
    sg.setAttribute("aR", new InstancedBufferAttribute(Float32Array.from({ length: many * 4 }, () => rand()), 4));
    this.sparks = add(new Mesh(sg, new ShaderMaterial({
      ...OVER, blendDst: OneFactor, side: DoubleSide, uniforms: u,
      vertexShader: /* glsl */ `attribute float aN; attribute vec4 aR; varying vec2 vU; varying float vK; uniform vec4 uSpark,uAim,uBody; uniform vec3 uEye,uBlow; uniform float uClock,uTime,uPx; void main(){
        /* uSpark: how many, how fast, upwards, how long; uAim: whence most of them come, and how many of them. uClock runs with the burst. */
        gl_Position=vec4(2.,2.,2.,1.); if(aR.w>uSpark.x) return; float L=uSpark.w*(.5+.9*aR.z), n=(uTime+uClock)/L+aR.x*17.; float t=fract(n)*L, id=floor(n); vec4 R=fract(aR*vec4(1.,7.13,3.7,5.31)+id*vec4(.618,.7549,.5698,.4142)); float z=R.x*2.-1., a=R.y*6.283185; vec3 d=vec3(sqrt(max(1.-z*z,0.))*vec2(cos(a),sin(a)),z).xzy; d=normalize(mix(d,uAim.xyz+d*.72,step(R.z,uAim.w)));
        float sp=uSpark.y*(.35+R.w*R.w*1.3); vec3 v=d*sp+vec3((R.z-.5)*1.4,uSpark.z*(.3+R.y),(R.x-.5)*1.4); float D=.55; float e=(1.-exp(-D*t))/D, e2=(1.-exp(-D*(t+.03)))/D; vec3 p0=uBody.xyz+d*3.15, g=vec3(0.,-${f(G * 0.62)},0.); vec3 p=p0+v*e+.5*g*t*t, q=p0+v*e2+.5*g*(t+.03)*(t+.03); if(p.y<0.) return;
        vec3 way=q-p, V=normalize(p-uEye); float l=length(way); way/=max(l,1e-4); vec3 side=normalize(cross(way,V)); float px=uPx*distance(p,uEye), s=.008+.016*R.z, w=max(s,px*.62); vK=pow(1.-t/L,1.5)*min(1.,s/(px*.62))*smoothstep(0.,.05,t); vU=position.xy*2.-1.; gl_Position=projectionMatrix*viewMatrix*vec4(p+side*vU.x*w+way*vU.y*(w+l*.6),1.); }`,
      fragmentShader: "varying vec2 vU; varying float vK; void main(){ float r=dot(vU,vU); if(r>1.) discard; float a=(1.-r)*(1.-r)*vK; gl_FragColor=vec4(vec3(4.2,1.05,.20)*a,0.); }",
    })), 6);
  }

  add(to: Object3D) {
    to.add(...this.parts);
  }

  dispose() {
    for (const p of this.parts) {
      p.geometry.dispose();
      p.material.dispose();
    }
  }
}
