/**
 * Steam: a body of vapour in space, not a picture of one. A coarse picture is drawn by walking through it along every
 * ray, as far as the stone or the water behind it; the melt lights it from below, the evening sun from behind. Up to
 * SOURCES places give it off; it is taken upwards and by the wind, spreads and gets thin.
 */
import { GLSL3, HalfFloatType, LinearFilter, Mesh, BufferGeometry, Float32BufferAttribute, NearestFilter, NoBlending, RawShaderMaterial, RedFormat, Scene, ShaderMaterial, Vector2, Vector4, WebGLRenderTarget, type PerspectiveCamera, type WebGLRenderer } from "three";
import { Fullscreen } from "../post";
import { HEAT } from "./glsl";
import { OVER } from "./spill";
import type { Shared, Stones } from "./stones";

export const SOURCES = 10;

export class Steam {
  readonly quad: Mesh<BufferGeometry, ShaderMaterial>;
  readonly mat: RawShaderMaterial;
  /** x, z, radius, how dense; foot, height, how fast it rises, how much it is spread already. */
  readonly a = Array.from({ length: SOURCES }, () => new Vector4());
  readonly b = Array.from({ length: SOURCES }, () => new Vector4());
  readonly u;
  private image: WebGLRenderTarget;
  private deep: WebGLRenderTarget;
  private fs = new Fullscreen();
  readonly scene = new Scene();
  private on = false;

  constructor(private low: boolean, shared: Shared, private stones: Stones) {
    this.image = new WebGLRenderTarget(4, 4, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
    this.deep = new WebGLRenderTarget(4, 4, { type: HalfFloatType, format: RedFormat, depthBuffer: true, minFilter: NearestFilter, magFilter: NearestFilter });
    this.u = { ...shared, uBody: stones.own.uBody, uHeat: stones.own.uHeat, tDeep: { value: this.deep.texture }, uSrcA: { value: this.a }, uSrcB: { value: this.b }, uN: { value: 0 }, uBall: { value: new Vector4(0, 4, 0, 20) }, tSteam: { value: this.image.texture }, uScreen: { value: new Vector2(1, 1) }, uSoft: { value: new Vector2(1, 1) } };
    const steps = low ? 14 : 30;
    this.mat = new RawShaderMaterial({
      glslVersion: GLSL3, depthTest: false, depthWrite: false, blending: NoBlending, uniforms: this.u,
      vertexShader: "in vec3 position; out vec3 vd; uniform mat4 uInv,uCam; void main(){ vec4 q=uInv*vec4(position.xy,1.,1.); vd=(uCam*vec4(q.xyz/q.w,0.)).xyz; gl_Position=vec4(position.xy,0.,1.); }",
      fragmentShader: `precision highp float; precision highp sampler3D; in vec3 vd; out vec4 o; uniform sampler2D tDeep; uniform vec3 uEye,uS,uSunC; uniform float uTime,uHeat; uniform vec4 uBody,uBall,uSrcA[${SOURCES}],uSrcB[${SOURCES}]; uniform int uN; ${HEAT}
      float thick(vec3 p){ float s=0.; for(int i=0;i<uN;i++){ vec4 A=uSrcA[i], B=uSrcB[i]; float y=p.y-B.x; if(y<-.4||y>B.y*2.6) continue; vec2 q=p.xz-A.xy-vec2(-.20,.05)*max(y,0.)*(1.+.08*y); float R=A.z*(.75+.30*max(y,0.)/(1.+.04*max(y,0.))+B.w); float d=A.w*exp(-dot(q,q)/(R*R)-max(y,0.)*max(y,0.)/(B.y*B.y))*smoothstep(-.4,.5,y); s+=d; }
        if(s<.004) return 0.; /* All of it rises at one speed: were it faster here than there, time would shear it into rings. */ vec3 w=p*.42; w.y-=uTime*.72; float e=n3(w*.8+vec3(0.,0.,uTime*.05)); float n=n3(w+e*1.4)*.52+n3(w*2.3+vec3(e*2.,-uTime*.25,0.))*.30+n3(w*5.1+vec3(0.,-uTime*.45,e*3.))*.18; return s*smoothstep(.34,.70,n+min(s,1.)*.10-.05); }
      void main(){ vec3 d=normalize(vd); float far=texelFetch(tDeep,ivec2(gl_FragCoord.xy),0).r; if(far<=0.) far=200.; if(d.y<0.) far=min(far,(uEye.y+.05)/-d.y); vec3 q=uEye-uBall.xyz; float b=dot(q,d), h=b*b-dot(q,q)+uBall.w*uBall.w; o=vec4(0.); if(h<=0.||uN==0) return; h=sqrt(h); float t0=max(-b-h,.25), t1=min(far,-b+h); if(t1<=t0) return;
        float dt=(t1-t0)/${steps}., j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); float T=1.; vec3 L=vec3(0.); float m=max(dot(d,uS),0.); vec3 sun=uSunC*vec3(1.,.60,.40)*(.17+.36*pow(m,3.)+.30*pow(m,14.));
        for(int i=0;i<${steps};i++){ float t=t0+(float(i)+j)*dt; vec3 p=uEye+d*t; float k=thick(p); if(k>.002){ k*=smoothstep(.2,2.2,t); vec3 c=p-uBody.xyz; float s=exp(-k*dt*.95), y=max(p.y,0.); float up=thick(p+uS*1.25+vec3(0.,.35,0.)); vec3 l=vec3(.098,.076,.067)*(.40+.10*min(y,6.))*exp(-up*.35)+sun*exp(-k*.5-up*1.7)+vec3(1.,.165,.018)*uHeat*(1.9*smoothstep(-7.,-1.,uBody.y)/(5.+dot(c,c)*.9)); L+=T*(1.-s)*l; T*=s; if(T<.02) break; } } o=vec4(L,1.-T); }`,
    });
    const tri = new BufferGeometry();
    tri.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quad = new Mesh(tri, new ShaderMaterial({
      ...OVER, depthTest: false, uniforms: this.u, vertexShader: "void main(){ gl_Position=vec4(position.xy,0.,1.); }",
      fragmentShader: "uniform sampler2D tSteam; uniform vec2 uScreen,uSoft; void main(){ vec2 u=gl_FragCoord.xy/uScreen, e=uSoft*.75, k=vec2(e.x,-e.y); gl_FragColor=(textureLod(tSteam,u+e,0.)+textureLod(tSteam,u-e,0.)+textureLod(tSteam,u+k,0.)+textureLod(tSteam,u-k,0.)+textureLod(tSteam,u,0.))*.2; }",
    }));
    this.quad.frustumCulled = false;
    this.quad.renderOrder = 5;
    // The stones once more, only as distances.
    for (const [m, mat] of [[stones.mesh, stones.far], [stones.core, stones.farCore]] as const) {
      const c = new Mesh(m.geometry, mat);
      c.frustumCulled = false;
      c.matrixAutoUpdate = false;
      this.scene.add(c);
    }
  }

  /** How many places give it off now. */
  set count(n: number) {
    this.u.uN.value = n;
    this.on = n > 0;
    this.quad.visible = this.on;
  }

  pass(r: WebGLRenderer, cam: PerspectiveCamera, w: number, h: number) {
    this.u.uScreen.value.set(w, h);
    if (!this.on) return;
    const k = this.low ? 0.25 : 0.4;
    const [x, y] = [Math.max(2, Math.round(w * k)), Math.max(2, Math.round(h * k))];
    if (this.image.width !== x || this.image.height !== y) {
      this.image.setSize(x, y);
      this.deep.setSize(x, y);
      this.u.uSoft.value.set(1 / x, 1 / y);
    }
    const [a, b] = this.scene.children;
    a.visible = this.stones.mesh.visible;
    b.visible = this.stones.core.visible;
    b.matrixWorld.copy(this.stones.core.matrixWorld);
    b.matrix.copy(this.stones.core.matrixWorld);
    r.setRenderTarget(this.deep);
    r.setClearColor(0, 0);
    r.clear();
    r.render(this.scene, cam);
    this.fs.draw(r, this.mat, this.image);
  }

  dispose() {
    for (const o of [this.image, this.deep, this.mat, this.quad.material, this.quad.geometry]) o.dispose();
  }
}
