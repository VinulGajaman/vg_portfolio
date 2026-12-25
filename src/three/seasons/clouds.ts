/**
 * The sea of clouds round the rock: real depth, marched along every line of sight at half the size, lit by the same sun.
 * It is laid into the finished world by its own distance, so rocks stand in it and edges in front of it stay sharp.
 */
import {
  BufferGeometry, CustomBlending, Data3DTexture, Float32BufferAttribute, GLSL3, HalfFloatType, LinearFilter, Mesh, NoBlending, OneFactor, OneMinusSrcAlphaFactor, RawShaderMaterial, RedFormat, RepeatWrapping,
  ShaderMaterial, UnsignedByteType, Vector2, WebGLRenderTarget, ZeroFactor, type WebGLRenderer,
} from "three";
import type { U } from "../drive/world";
import { NOISE } from "../glsl";
import { Fullscreen } from "../post";
import { SEAT, SPACE } from "../studio/space";
import { f, rng } from "../util";
import { CLOUD, YEAR } from "./year";

/** Billows that repeat every 64 cells. */
function billows() {
  const n = 64;
  const out = new Uint8Array(n * n * n);
  const sum = new Float32Array(n * n * n);
  for (const [cells, a, seed] of [[4, 0.52, 1], [8, 0.28, 2], [16, 0.14, 3], [32, 0.06, 4]]) {
    const r = rng(seed);
    const v = Float32Array.from({ length: cells ** 3 }, r);
    const k = cells / n;
    const lo = new Int32Array(n);
    const hi = new Int32Array(n);
    const w = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = i * k;
      lo[i] = Math.floor(x);
      hi[i] = (lo[i] + 1) % cells;
      const t = x - lo[i];
      w[i] = t * t * (3 - 2 * t);
    }
    const c2 = cells * cells;
    for (let z = 0, i = 0; z < n; z++)
      for (let y = 0; y < n; y++) {
        const [z0, z1, y0, y1] = [lo[z] * c2, hi[z] * c2, lo[y] * cells, hi[y] * cells];
        for (let x = 0; x < n; x++, i++) {
          const [a0, a1, u] = [lo[x], hi[x], w[x]];
          const p = (o: number) => v[o + a0] + (v[o + a1] - v[o + a0]) * u;
          const q0 = p(z0 + y0) + (p(z0 + y1) - p(z0 + y0)) * w[y];
          const q1 = p(z1 + y0) + (p(z1 + y1) - p(z1 + y0)) * w[y];
          sum[i] += a * (1 - Math.abs((q0 + (q1 - q0) * w[z]) * 2 - 1));
        }
      }
  }
  for (let i = 0; i < out.length; i++) out[i] = Math.max(0, Math.min(255, (sum[i] - 0.15) * 1.3 * 255));
  const t = new Data3DTexture(out, n, n, n);
  t.format = RedFormat;
  t.type = UnsignedByteType;
  t.minFilter = t.magFilter = LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = RepeatWrapping;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

export class Clouds {
  readonly target: WebGLRenderTarget;
  readonly mat: RawShaderMaterial;
  /** Colour, and once more only how far away it is. */
  readonly meshes: Mesh[];
  private fs = new Fullscreen();
  private noise = billows();

  constructor(private u: U, low: boolean) {
    this.target = new WebGLRenderTarget(4, 4, { count: 2, type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
    Object.assign(u, { tN3: { value: this.noise }, tClA: { value: this.target.textures[0] }, tClB: { value: this.target.textures[1] }, uClPx: { value: new Vector2() }, uMoat: { value: 200 }, uThick: { value: 0 }, uHall: u.uHall ?? { value: 0 }, uPin: u.uPin ?? { value: 0 }, uSeat: { value: SEAT } });
    const N = low ? 18 : 34;
    this.mat = new RawShaderMaterial({
      glslVersion: GLSL3, uniforms: u, depthTest: false, depthWrite: false, blending: NoBlending,
      vertexShader: "in vec3 position; out vec3 vD; uniform mat4 uInv,uCam; void main(){ vec4 q=uInv*vec4(position.xy,1.,1.); vD=(uCam*vec4(q.xyz/q.w,0.)).xyz; gl_Position=vec4(position.xy,0.,1.); }",
      fragmentShader: `precision highp float; precision highp sampler3D;
#define texture2D texture
in vec3 vD; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; uniform vec3 uEye; uniform float uTime,uMoat,uThick; uniform sampler3D tN3; ${NOISE}${YEAR}${SPACE}
      const float Y0=${f(CLOUD - 17)}, Y1=${f(CLOUD + 7)};
      /* Metres from the foot of the tree. big: the long swell of it, which costs little. */
      float top(vec2 p){ float a=vn(p*.0068+uTime*.004), b=vn(p*.021-uTime*.006+7.); return ${f(CLOUD)}+(a-.5)*17.+(b-.5)*7.; }
      float dens(vec3 p,float lod,float hi){ float h=p.y-hi; if(h>7.) return 0.; vec3 q=p+vec3(uTime*.35,0.,uTime*.16); float n=textureLod(tN3,q*.0125,0.).r; float d=-h*.16+(n-.52)*2.3; if(lod<1.5) d+=(textureLod(tN3,q*.047+n*.06,0.).r-.5)*1.05; if(lod<.6) d+=(textureLod(tN3,q*.16,0.).r-.5)*.36;
        float m=length(p.xz); d-=smoothstep(uMoat+26.,uMoat-10.,m+(n-.5)*22.)*7.; return clamp(d,0.,1.4)*uThick; }
      /* From e on in direction d, but not before s0. */
      void march(vec3 e,vec3 d,float s0){ if(abs(d.y)<1e-4) d.y=-1e-4;
        // Under them it is hazy down to the sea.
        float zs=(-uFoot.y-e.y)/d.y, z2=max((Y0+7.-e.y)/d.y,0.), low2=d.y<0.?uAloft*(1.-exp(-(zs-z2)*.020)):0.; vec3 cl=mix(mix(uHor,uGnd,.4),dome(normalize(vec3(d.x,.012,d.z))),1.-exp(-max(zs,0.)*.0022)); zs=d.y<0.?min(zs*.92,880.):880.; o0=vec4(cl*low2,low2); o1=vec4(zs); float t0=0., t1=2600.; float a=(Y0-e.y)/d.y, b=(Y1-e.y)/d.y; if(a>b){ float s=a; a=b; b=s; } t0=max(max(t0,a),s0); t1=min(t1,b); if(t1<=t0) return;
        ivec2 b4=ivec2(gl_FragCoord.xy)&3; float j=(float(((b4.x^b4.y)&1)*8+(b4.y&1)*4+(((b4.x^b4.y)>>1)&1)*2+((b4.y>>1)&1))+.5)/16.;
        float mu=dot(d,uS), hg=.40+.80*pow(max(mu,0.),5.)+1.7*pow(max(mu,0.),28.), T=1., seen=0., wsum=0.; vec3 c=vec3(0.); float t=t0, far=1.-exp(-t0*.004); float dt=max((t1-t0)/${N}.,.55); dt=min(dt,1.1+t0*.030); t+=dt*j;
        vec3 sky1=mix(uHor,uZen,.5), low1=uGnd*.62;
        for(int i=0;i<${N};i++){ if(t>t1||T<.02) break; vec3 p=e+d*t; float hi=top(p.xz), lod=t*.0075; float s=dens(p,lod,hi); if(s>.004){ float k=s*.17; float sh=0.; vec3 l=uS; l.y=max(l.y,.10); l=normalize(l); sh+=dens(p+l*2.2,lod+.6,top(p.xz+l.xz*2.2))*2.6; sh+=dens(p+l*6.5,2.,top(p.xz+l.xz*6.5))*5.; ${low ? "" : "sh+=dens(p+l*15.,2.,top(p.xz+l.xz*15.))*9.; "}
            // Light that has gone round inside it many times, and the blue of its valleys.
            float sun=exp(-sh*.30)*.72+exp(-sh*.075)*.30; float up=clamp((p.y-hi+9.)/12.,0.,1.); vec3 li=uSunL*sun*hg*.42*(1.-.55*exp(-s*5.)*(1.-max(mu,0.)))+mix(low1,sky1*1.05+uGlowL*.10,up*up)*(.75+.25*up); float ab=1.-exp(-k*dt*1.6); c+=T*ab*li; seen+=T*ab*t; wsum+=T*ab; T*=1.-ab; t+=dt; } else t+=dt*mix(1.35,1.,smoothstep(8.,3.,p.y-hi)); dt*=1.045; }
        float A=1.-T; if(A<.004) return; float z=seen/max(wsum,1e-4); c+=T*low2*cl; z=min(mix(z,zs,T*low2/max(A+T*low2,1e-3)),zs); A=1.-T*(1.-low2);
        // Beyond the steps there is more of it: it closes towards the horizon and goes over into the air.
        if(d.y<0.){ float zc=(${f(CLOUD - 3)}-e.y)/d.y; float close1=smoothstep(140.,420.,zc); vec3 mean=mix(sky1*.9+low1*.25,uHor,.35)+uSunL*.115*hg*(.65+.5*vn((e+d*zc).xz*.012)*vn((e+d*zc).xz*.034+3.)*2.); c=mix(c,mean*max(A,close1),close1*.75*(1.-A*.35)); A=max(A,close1); z=mix(z,zc,close1*.5); }
        float air=1.-exp(-max(z-30.,0.)*.00155); vec3 h=dome(normalize(vec3(d.x,.012,d.z))); c=mix(c,h*A,air); o0=vec4(c,A); o1=vec4(min(z,890.)); }
      void main(){ vec3 d=normalize(vD), e=uEye-uFoot; o0=vec4(0.); o1=vec4(900.); if(uThick<.01) return; if(uHall<.5){ march(e,d,0.); return; }
        // In the studio they are only on the light wall, painted for one seat.
        vec3 es=into(e), ds=into(d); float tw=onwall(es,ds,2.); if(tw<0.) return; vec3 P=es+ds*tw, E=mix(es,uSeat,uPin); float s0=length(P-E); march(outof(E),outof((P-E)/s0),s0); o1=vec4(tw*.9985); }`,
    });
    const tri = new BufferGeometry();
    tri.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const pull = `varying vec2 v; varying vec3 vD; uniform sampler2D tClA,tClB; uniform vec2 uClPx; uniform mat4 uVP; uniform vec3 uEye;
      vec4 four(sampler2D t){ vec2 c=(floor(v/uClPx-.5)+1.)*uClPx; return (texture2D(t,c+uClPx)+texture2D(t,c-uClPx)+texture2D(t,c+uClPx*vec2(1.,-1.))+texture2D(t,c+uClPx*vec2(-1.,1.)))*.25; }
      void main(){ vec4 a=four(tClA); if(a.a<.012) discard; float z=four(tClB).r; vec4 q=uVP*vec4(uEye+normalize(vD)*z,1.); gl_FragDepth=clamp(q.z/q.w*.5+.5,0.,.99998);`;
    const mat = (end: string, blend: object, order: number) => {
      const o = new Mesh(tri, new ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: CustomBlending, vertexShader: "varying vec2 v; varying vec3 vD; uniform mat4 uInv,uCam; void main(){ v=position.xy*.5+.5; vec4 q=uInv*vec4(position.xy,1.,1.); vD=(uCam*vec4(q.xyz/q.w,0.)).xyz; gl_Position=vec4(position.xy,0.,1.); }", fragmentShader: pull + end, ...blend }));
      o.frustumCulled = false;
      o.renderOrder = order;
      return o;
    };
    this.meshes = [
      mat("gl_FragColor=a; }", { blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor }, 13),
      mat("if(a.a<.4) discard; gl_FragColor=vec4(0.,0.,0.,z); }", { blendSrc: ZeroFactor, blendDst: OneFactor, blendSrcAlpha: OneFactor, blendDstAlpha: ZeroFactor }, 14),
    ];
  }

  /** Into another picture, with whatever lens is set. */
  into(r: WebGLRenderer, target: WebGLRenderTarget) {
    this.fs.draw(r, this.mat, target);
  }

  pass(r: WebGLRenderer, w: number, h: number) {
    const [x, y] = [Math.ceil(w / 2), Math.ceil(h / 2)];
    if (this.target.width !== x || this.target.height !== y) {
      this.target.setSize(x, y);
      (this.u.uClPx.value as Vector2).set(1 / x, 1 / y);
    }
    this.fs.draw(r, this.mat, this.target);
  }

  dispose() {
    this.target.dispose();
    this.noise.dispose();
    this.mat.dispose();
  }
}
