/**
 * Output chain: scene → half-float target (MSAA) → handover between two chapters → bloom → ACES.
 * The final pass writes alpha, so the very first handover can flood the DOM hero underneath.
 */
import {
  CustomBlending, OneFactor,
  BufferGeometry, Float32BufferAttribute, GLSL3, HalfFloatType, LinearFilter, Mesh, NoBlending, OrthographicCamera,
  RawShaderMaterial, Scene, Vector2, Vector3, Vector4, WebGLRenderTarget, type IUniform, type Material, type WebGL3DRenderTarget, type WebGLRenderer,
} from "three";

export type Handover = "flood" | "drain" | "fade" | "lens" | "flip" | "cut";
const TYPES: Record<Handover, number> = { flood: 0, drain: 1, fade: 2, lens: 3, flip: 4, cut: 5 };

const VERT = `in vec3 position; out vec2 vUv; void main(){ vUv = position.xy*.5+.5; gl_Position = vec4(position.xy,0.,1.); }`;
const HEAD = `precision highp float; in vec2 vUv; out vec4 o;`;

const MIX = `${HEAD}
uniform sampler2D tA,tB; uniform float uMix,uAspect,uTime,uEmptyA; uniform int uType; uniform vec3 uLens;
vec4 A(vec2 u){ return uEmptyA>.5?vec4(0.):vec4(texture(tA,clamp(u,.001,.999)).rgb,1.); }
vec4 B(vec2 u){ return vec4(texture(tB,clamp(u,.001,.999)).rgb,1.); }
float wave(float x){ float a=uTime; return sin(x*5.+a*1.7)*.012+sin(x*11.-a*2.3)*.006+sin(x*23.+a*3.1)*.0025; }
void main(){
  vec2 u=vUv;
  if(uType==2){ o=mix(A(u),B(u),smoothstep(0.,1.,uMix)); return; }
  if(uType==3){
    vec2 d=(u-(uLens.xy*.5+.5))*vec2(uAspect,1.); float r=uLens.z*.5, k=length(d)/max(r,1e-4);
    float edge=smoothstep(1.,1.-.012/max(r,.02),k);
    // Inside the sphere: the whole next world, bent like a real reflection, straightening as we enter.
    float s=smoothstep(.55,2.2,r); vec2 q=d/max(r,1e-4); float z=sqrt(max(0.,1.-min(1.,dot(q,q))));
    vec2 bent=.5+q*(1.-z*.55)*.62; vec4 b=B(mix(bent,u,s));
    b.rgb*=mix(1.,.35+.65*z,1.-s); float show=smoothstep(.0,.25,uMix);
    o=mix(A(u),b,edge*show); return;
  }
  if(uType==4){
    // The world turns over around the horizon; the water half becomes the next world.
    float t=clamp((uMix-.1)/.76,0.,1.); float th=3.14159265*t*t*(3.-2.*t);
    vec2 q=(u-(uLens.xy*.5+.5))*vec2(uAspect,1.); vec2 n=vec2(-sin(th),-cos(th)), l=vec2(-n.y,n.x);
    float d=dot(q,n)+wave(dot(q,l)+.5)*.55*smoothstep(0.,.2,uMix)+smoothstep(.5,1.,uMix)*1.7*max(uAspect,1.);
    float band=exp(-abs(d)*30.)*smoothstep(0.,.2,uMix); vec2 off=n*vec2(1./uAspect,1.)*band*.045;
    float m=smoothstep(-.0016,.0016,d)*smoothstep(.04,.42,uMix);
    float rim=exp(-abs(d)*240.)*smoothstep(.05,.3,uMix);
    o=mix(A(u+off),B(u-off),m); o.rgb+=vec3(.55,.42,.34)*rim*.5+vec3(1.,.36,.06)*rim*rim*.5; return;
  }
  // Water line crossing the lens.
  float amp=smoothstep(0.,.15,uMix)*smoothstep(1.,.85,uMix);
  float h=uType==0?mix(-.06,1.06,uMix):mix(1.06,-.06,uMix);
  float y=h+wave(u.x*uAspect)*(.35+amp);
  float d=(u.y-y)*(uType==0?-1.:1.); // >0: next world
  float px=.0016;
  float m=smoothstep(-px,px,d);
  float band=exp(-abs(d)*42.);            // meniscus: light bends hard close to the line
  vec2 off=vec2(cos(u.x*uAspect*9.+uTime*2.)*.006,(d>0.?-1.:1.)*.05)*band;
  vec4 a=A(u+off), b=B(u+off);
  float rim=exp(-abs(d)*260.);
  o=mix(a,b,m);
  vec3 lit=vec3(.55,.42,.34)*rim*.55+vec3(1.,.36,.06)*rim*rim*.5;
  float cover=max(o.a,rim*.85); o=vec4(o.rgb+lit*cover,cover);
}`;

const DOWN = `${HEAD} uniform sampler2D t; uniform vec2 px; uniform float uFirst;
void main(){ vec3 c=texture(t,vUv).rgb*4.; c+=texture(t,vUv+px).rgb+texture(t,vUv-px).rgb+texture(t,vUv+vec2(px.x,-px.y)).rgb+texture(t,vUv+vec2(-px.x,px.y)).rgb; c/=8.;
 if(uFirst>.5){ c=min(c,vec3(24.)); float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.75,1.6,l); } o=vec4(c,1.); }`;
const UP = `${HEAD} uniform sampler2D t; uniform vec2 px;
void main(){ vec3 c=vec3(0.); c+=texture(t,vUv+vec2(-2.*px.x,0.)).rgb+texture(t,vUv+vec2(2.*px.x,0.)).rgb+texture(t,vUv+vec2(0.,2.*px.y)).rgb+texture(t,vUv-vec2(0.,2.*px.y)).rgb;
 c+=2.*(texture(t,vUv+px).rgb+texture(t,vUv-px).rgb+texture(t,vUv+vec2(px.x,-px.y)).rgb+texture(t,vUv+vec2(-px.x,px.y)).rgb); o=vec4(c/12.,1.); }`;
/** The light of the whole picture, one for everything that is drawn. */
/** The look of the film, which a scene may change for its own frames. */
export const FILM_A = new Vector4(0.66, 1, 0.45, 0.72);
export const GRADE = { uExposure: { value: 1 }, uLift: { value: 0 }, uFilm: { value: 0 }, uFilmA: { value: FILM_A.clone() } };
/** Scene light → what the screen shows; v: place on the screen, 0…1. */
export const TONE = `uniform float uAspect,uExposure,uLift,uFilm; uniform vec4 uFilmA;
vec3 aces(vec3 v){ v*=.6; const mat3 a=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777); const mat3 b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
 v=a*v; v=(v*(v+.0245786)-.000090537)/(v*(.983729*v+.4329510)+.238081); return clamp(b*v,0.,1.); }
/* uFilm: colour as film sees it. Only what is lit strongly keeps the full ember; shade is a warm, faintly violet grey, so that the light has something to stand out against. Strong light goes from ember to white without passing through yellow. */
vec3 film(vec3 c){ if(uFilm<=0.) return aces(c); float l=dot(c,vec3(.2126,.7152,.0722)), m=max(c.r,max(c.g,c.b))+1e-5; float pure=smoothstep(uFilmA.w,uFilmA.w+.22,1.-min(c.g*.35+c.b*.65,c.r)/m)*smoothstep(.02,.22,m); c=mix(c,vec3(1.045,.965,1.17)*l,uFilm*uFilmA.x*exp(-l*uFilmA.y)*(1.-pure)); c*=pow((dot(c,vec3(.2126,.7152,.0722))+.004)/.13,.11*uFilm); vec3 a=aces(c); m=max(c.r,max(c.g,c.b))+1e-5; float t=aces(vec3(m)).r; vec3 p=mix(c/m*t,vec3(1.,.94,.84)*t,.85*smoothstep(1.2,12.,m)); return mix(a,p,uFilm*uFilmA.z); }
/* uLift opens the shadows: colour is kept, black stays black, what is lit already is left alone. */
vec3 shown(vec3 c,vec2 v){ vec2 d=(v-.5)*vec2(min(uAspect,1.),1.); c*=1.-dot(d,d)*(.7-uLift); c*=max(1.,pow(.3/(max(c.r,max(c.g,c.b))+.012),uLift)); c=film(c*uExposure); return mix(c*12.92,1.055*pow(max(c,vec3(.0031308)),vec3(1./2.4))-.055,step(.0031308,c)); }`;
const FINAL = `${HEAD} uniform sampler2D t,tBloom; uniform float uBloom; uniform vec3 uSize;
${TONE}
/* Enlarged with a cubic curve (Catmull-Rom in five taps): edges and letters stay firm. */
vec4 large(vec2 v){ vec2 p=v*uSize.xy, c=floor(p-.5)+.5, f=p-c, w0=f*(-.5+f*(1.-.5*f)), w1=1.+f*f*(-2.5+1.5*f), w2=f*(.5+f*(2.-1.5*f)), w3=f*f*(-.5+.5*f), w=w1+w2, a=(c-1.)/uSize.xy, m=(c+w2/w)/uSize.xy, b=(c+2.)/uSize.xy;
 vec4 s=textureLod(t,m,0.), k=s*w.x*w.y; k+=textureLod(t,vec2(m.x,a.y),0.)*w.x*w0.y+textureLod(t,vec2(m.x,b.y),0.)*w.x*w3.y+textureLod(t,vec2(a.x,m.y),0.)*w0.x*w.y+textureLod(t,vec2(b.x,m.y),0.)*w3.x*w.y; k/=w.x*w.y+w.x*(w0.y+w3.y)+w.y*(w0.x+w3.x); return vec4(clamp(k.rgb,s.rgb*.5,s.rgb*2.+.02),clamp(k.a,0.,1.)); }
void main(){ vec4 s=uSize.z>.5?large(vUv):texture(t,vUv);
 // A lens does not bring all colours to the same place: towards the corners they part a little.
 if(uFilm>0.){ vec2 e=vUv-.5; e*=dot(e,e)*.0075*uFilm; vec3 m=texture(t,vUv).rgb; s.r=max(s.r+texture(t,vUv+e).r-m.r,0.); s.b=max(s.b+texture(t,vUv-e).b-m.b,0.); }
 vec3 c=shown(s.rgb+texture(tBloom,vUv).rgb*uBloom,vUv);
 // Half a step of ordered dither: dark gradients would band otherwise. Not visible as grain.
 float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); c+=(n-.5)/255.;
 o=vec4(c*s.a,s.a); }`;

const mat = (fragmentShader: string, uniforms: Record<string, IUniform>) =>
  new RawShaderMaterial({ glslVersion: GLSL3, vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: NoBlending });

export class Fullscreen {
  private scene = new Scene();
  private cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private mesh: Mesh;
  constructor() {
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.mesh = new Mesh(g);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }
  /** Has the driver make these shaders beside everything else. */
  static ready(r: WebGLRenderer, all: Material[]) {
    const one = new Fullscreen();
    one.scene.remove(one.mesh);
    for (const m of all) one.scene.add(new Mesh(one.mesh.geometry, m));
    return r.compileAsync(one.scene, one.cam);
  }
  draw(r: WebGLRenderer, m: RawShaderMaterial, target: WebGLRenderTarget | null) {
    this.mesh.material = m;
    r.setRenderTarget(target);
    r.render(this.scene, this.cam);
  }
  /** One layer of a block. */
  sheet(r: WebGLRenderer, m: RawShaderMaterial, target: WebGL3DRenderTarget, layer: number) {
    this.mesh.material = m;
    r.setRenderTarget(target, layer);
    r.render(this.scene, this.cam);
  }
}

const LEVELS = 5;

export class Post {
  readonly a: WebGLRenderTarget;
  readonly b: WebGLRenderTarget;
  /** Instead of either, for a chapter that needs no smoothing of edges. */
  readonly flat: WebGLRenderTarget;
  private mixed: WebGLRenderTarget;
  private chain: WebGLRenderTarget[] = [];
  readonly fs = new Fullscreen();
  readonly lens = new Vector3(0, 0, 0.2);
  private mMix; private mDown; private mUp; private mFinal;

  constructor(samples: number) {
    const rt = (s = 0, depth = false) =>
      new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: s, depthBuffer: depth, resolveDepthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
    this.a = rt(samples, true);
    this.b = rt(samples, true);
    this.flat = rt();
    this.mixed = rt();
    for (let i = 0; i < LEVELS; i++) this.chain.push(rt());
    this.mMix = mat(MIX, {
      tA: { value: this.a.texture }, tB: { value: this.b.texture }, uMix: { value: 0 }, uAspect: { value: 1 },
      uTime: { value: 0 }, uEmptyA: { value: 0 }, uType: { value: 0 }, uLens: { value: this.lens },
    });
    this.mDown = mat(DOWN, { t: { value: null }, px: { value: new Vector2() }, uFirst: { value: 0 } });
    this.mUp = mat(UP, { t: { value: null }, px: { value: new Vector2() } });
    this.mUp.blending = CustomBlending;
    this.mUp.blendSrc = OneFactor;
    this.mUp.blendDst = OneFactor;
    this.mFinal = mat(FINAL, { t: { value: null }, tBloom: { value: this.chain[0].texture }, uBloom: { value: 0.55 }, uAspect: { value: 1 }, ...GRADE, uSize: { value: new Vector3(1, 1, 0) } });
  }

  /** Has its shaders made beside everything else. */
  async ready(r: WebGLRenderer) {
    r.setRenderTarget(this.a);
    const inner = Fullscreen.ready(r, [this.mMix, this.mDown, this.mUp]);
    r.setRenderTarget(null);
    await Promise.all([inner, Fullscreen.ready(r, [this.mFinal])]);
  }

  /** `larger`: the canvas has more pixels than the scene. */
  setSize(w: number, h: number, larger: boolean) {
    this.mFinal.uniforms.uSize.value.set(w, h, larger ? 1 : 0);
    this.a.setSize(w, h);
    this.b.setSize(w, h);
    this.flat.setSize(w, h);
    this.mixed.setSize(w, h);
    this.chain.forEach((c, i) => c.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
    this.mMix.uniforms.uAspect.value = this.mFinal.uniforms.uAspect.value = w / h;
  }

  /** `mix` 0 = only A, 1 = only B. `emptyA`: A is the DOM behind the canvas. */
  output(r: WebGLRenderer, time: number, mix: number, type: Handover, emptyA: boolean, a = this.a, b = this.b) {
    let src = mix >= 1 ? b.texture : a.texture;
    if (mix > 0 && mix < 1) {
      const u = this.mMix.uniforms;
      u.tA.value = a.texture;
      u.tB.value = b.texture;
      u.uMix.value = mix;
      u.uTime.value = time;
      u.uType.value = TYPES[type];
      u.uEmptyA.value = emptyA ? 1 : 0;
      this.fs.draw(r, this.mMix, this.mixed);
      src = this.mixed.texture;
    }
    let from = src;
    for (let i = 0; i < LEVELS; i++) {
      const c = this.chain[i];
      this.mDown.uniforms.t.value = from;
      this.mDown.uniforms.px.value.set(0.5 / c.width, 0.5 / c.height);
      this.mDown.uniforms.uFirst.value = i === 0 ? 1 : 0;
      this.fs.draw(r, this.mDown, c);
      from = c.texture;
    }
    for (let i = LEVELS - 1; i > 0; i--) {
      const c = this.chain[i];
      this.mUp.uniforms.t.value = c.texture;
      this.mUp.uniforms.px.value.set(0.5 / c.width, 0.5 / c.height);
      this.fs.draw(r, this.mUp, this.chain[i - 1]);
    }
    this.mFinal.uniforms.t.value = src;
    this.fs.draw(r, this.mFinal, null);
  }

  dispose() {
    [this.a, this.b, this.flat, this.mixed, ...this.chain].forEach((t) => t.dispose());
    [this.mMix, this.mDown, this.mUp, this.mFinal].forEach((m) => m.dispose());
  }
}
