/**
 * The pointer: a point of light. White-hot in its middle, with the ember of the site round it; when it moves it draws
 * a fine line of light behind itself, as a lamp does in a long exposure. Over whatever can be pressed a thin ring of
 * light opens round it; over what can be turned the ring parts into two arcs that circle, over what can be drawn
 * sideways into two arcs that pull to the left and to the right. Where one writes it is a line of light, where it has
 * a word to say the ring stands round the word.
 * A small canvas of its own that follows the pointer: it lies over the page, not only over the 3D world.
 */
import { BufferGeometry, Float32BufferAttribute, GLSL3, Mesh, NoBlending, OrthographicCamera, RawShaderMaterial, Scene, Vector2, Vector3, Vector4, WebGLRenderer } from "three";

/** Side of the canvas, in points; the pointer is its middle. */
export const SIDE = 232;
const REACH = SIDE / 2 - 14;
/** Pieces of the line of light, and how fast each follows the one before it. */
const LINKS = 9;
const FOLLOW = 62;

const FRAGMENT = `precision highp float; in vec2 v; out vec4 o;
uniform vec2 uPath[${LINKS + 1}]; uniform vec4 uPoint,uRing,uArc; uniform vec3 uWave; uniform float uPx,uFar;
/* uPoint: radius, half its length when it is a line, light, glow. uRing: radius, light, how dark it is inside, half its width. uArc: how far it is parted, angle, how much light runs round it, how far the arcs are pulled apart. */
float line(float d,float w){ return smoothstep(w+uPx*.5,w-uPx*.5,d)*min(1.,(w*2.+.15)/uPx); }
void main(){
  vec2 p=v; float r=length(p);
  /* The path: thinner and darker the older it is. */
  float trail=0., haze=0.;
  if(uFar>.4) for(int i=0;i<${LINKS};i++){ vec2 a=uPath[i], b=uPath[i+1]-a; float l=dot(b,b); if(l<.0004) continue; float h=clamp(dot(p-a,b)/l,0.,1.), age=(float(i)+h)/${LINKS}.; float d=length(p-a-b*h), k=1.-age, w=max(uPoint.x*.62*k*k,.18); trail=max(trail,exp(-d*d/(w*w+uPx*uPx*.3))*k*min(1.,w/uPx*1.4)); haze=max(haze,exp(-d/(5.5*k+1.))*k*k); }
  trail*=smoothstep(.4,7.,uFar); haze*=smoothstep(1.,26.,uFar);
  /* The point, or the line one writes with. */
  float d=length(vec2(p.x,p.y-clamp(p.y,-uPoint.y,uPoint.y)))-uPoint.x;
  float core=smoothstep(uPx*.6,-uPx*.6,d)*uPoint.z, glow=(exp(-max(d,0.)/3.4)*.52+exp(-max(d,0.)/12.)*.20)*uPoint.w;
  /* The ring and its arcs. */
  float a=atan(p.y,p.x), side=sign(p.x+1e-5); vec2 q=p; q.x-=side*uArc.w*step(.001,uArc.w); float rr=length(q);
  float c2=cos(a-uArc.y); float open1=mix(1.,smoothstep(.50,.80,c2*c2),uArc.x); float run=mix(1.,.42+.95*pow(.5+.5*c2,4.),uArc.z);
  float dr=abs(rr-uRing.x); float on=uRing.y*open1; float ring=line(dr,uRing.w)*on*min(run,1.); float rglow=(exp(-dr/2.6)*.34+exp(-dr/9.)*.13)*on*run;
  float inside=smoothstep(uPx,-uPx,rr-uRing.x)*uRing.z;
  float wave=exp(-pow((r-uWave.x)/uWave.z,2.))*uWave.y;
  /* Light over the page, and a breath of shade round what is bright, so that it is seen on white too. */
  vec3 ember=vec3(.965,.345,.035), hot=vec3(1.,.955,.90), warm=vec3(1.,.70,.47);
  float em=clamp(glow+haze*.34+rglow+wave*.75,0.,1.); float al=inside; vec3 c=vec3(.035,.028,.027)*inside;
  float shade=.30*exp(-pow(max(d,0.)/2.6,2.))*uPoint.z; c*=1.-shade; al=al+shade*(1.-al);
  c=c*(1.-em)+ember*em; al=al+em*(1.-al);
  float t1=clamp(trail,0.,1.); vec3 tc=mix(warm,hot,t1); c=c*(1.-t1)+tc*t1; al=al+t1*(1.-al);
  float r1=clamp(ring,0.,1.); c=c*(1.-r1)+mix(warm,hot,clamp(run-.5,0.,1.))*r1; al=al+r1*(1.-al);
  float edge0=smoothstep(-uPoint.x*.1,-uPoint.x*.62,d); vec3 cc=mix(warm,hot,edge0); c=c*(1.-core)+cc*core; al=al+core*(1.-al);
  float edge=smoothstep(${(SIDE / 2).toFixed(1)},${(SIDE / 2 - 12).toFixed(1)},max(abs(p.x),abs(p.y)));
  float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
  o=vec4(clamp(c+n/255.,0.,1.),clamp(al,0.,1.))*edge; o.rgb=min(o.rgb,vec3(o.a));
}`;

export type Shape = "point" | "ring" | "disc" | "word" | "turn" | "slide" | "line";
/** Radius of the point, half its length as a line, its light; radius of the ring, its light, how dark it is inside; how far it is parted. */
const SHAPES: Record<Shape, [number, number, number, number, number, number, number]> = {
  point: [3.3, 0, 1, 6, 0, 0, 0],
  ring: [2.3, 0, 1, 17, 1, 0, 0],
  turn: [2.6, 0, 1, 17, 1, 0, 1],
  slide: [2.6, 0, 1, 13, 1, 0, 1],
  line: [1, 11, 1, 6, 0, 0, 0],
  disc: [0.5, 0, 0, 27, 1, 0.72, 0],
  word: [0.5, 0, 0, 36, 1, 0.72, 0],
};

const near = (a: number, b: number, speed: number, dt: number) => a + (b - a) * (1 - Math.exp(-speed * dt));

export class Spark {
  private r: WebGLRenderer;
  private scene = new Scene();
  private cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private mat: RawShaderMaterial;
  private point = new Vector4(3.3, 0, 1, 1);
  private ring = new Vector4(6, 0, 0, 0.6);
  private arc = new Vector4(0, 0, 1, 0);
  private wave = new Vector3(0, 0, 1);
  /** The line of light: where its pieces are on the page, and seen from the pointer. */
  private at = Array.from({ length: LINKS + 1 }, () => new Vector2());
  private path = Array.from({ length: LINKS + 1 }, () => new Vector2());
  /** The ring swings a little when it opens. */
  private speed = 0;
  private time = 0;
  private rest = 0;
  private skip = 0;
  shape: Shape = "point";
  down = false;

  constructor(canvas: HTMLCanvasElement) {
    this.r = new WebGLRenderer({ canvas, alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: "high-performance" });
    this.r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.r.setSize(SIDE, SIDE, false);
    this.r.setClearColor(0, 0);
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.mat = new RawShaderMaterial({
      glslVersion: GLSL3, depthTest: false, depthWrite: false, blending: NoBlending,
      uniforms: { uPath: { value: this.path }, uPoint: { value: this.point }, uRing: { value: this.ring }, uArc: { value: this.arc }, uWave: { value: this.wave }, uPx: { value: 1 / this.r.getPixelRatio() }, uFar: { value: 0 } },
      vertexShader: `in vec3 position; out vec2 v; void main(){ v=position.xy*${(SIDE / 2).toFixed(1)}; gl_Position=vec4(position.xy,0.,1.); }`,
      fragmentShader: FRAGMENT,
    });
    const m = new Mesh(g, this.mat);
    m.frustumCulled = false;
    this.scene.add(m);
  }

  /** Its shader is made beside everything else. */
  ready() {
    return this.r.compileAsync(this.scene, this.cam);
  }

  /** It appears here, with all of itself. */
  put(x: number, y: number) {
    this.at.forEach((p) => p.set(x, y));
    this.rest = 0;
  }

  press() {
    this.wave.set(5, 0.9, 1.2);
    this.rest = 0;
  }

  /** x, y: the pointer on the page. */
  draw(x: number, y: number, dt: number) {
    this.time += dt;
    const { point, ring, arc, wave, at, path } = this;
    const [r, long, lit, wide, on, dark, parted] = SHAPES[this.shape];
    let busy = wave.y > 0.004;
    // The line of light.
    let far = 0;
    at.forEach((p, i) => {
      if (!i) p.set(x, y);
      else p.set(near(p.x, at[i - 1].x, FOLLOW, dt), near(p.y, at[i - 1].y, FOLLOW, dt));
      const [dx, dy] = [p.x - x, p.y - y];
      const l = Math.hypot(dx, dy);
      // A very fast hand: it stays inside its canvas.
      const k = l > REACH ? REACH / l : 1;
      path[i].set(dx * k, -dy * k);
      far = Math.max(far, l * k);
    });
    if (far > 0.2) busy = true;
    // The point: hotter while it is pressed.
    const was = point.x + point.y + point.z;
    point.x = near(point.x, r * (this.down ? 1.3 : 1), 18, dt);
    point.y = near(point.y, long, 16, dt);
    point.z = near(point.z, lit, 16, dt);
    point.w = near(point.w, (lit ? 1 : 0.25) * (this.down ? 1.5 : 1), 12, dt) + 0.012 * Math.sin(this.time * 2.2);
    if (Math.abs(point.x + point.y + point.z - was) > 0.002) busy = true;
    // The ring, in small steps so that a late frame does not throw it.
    const goal = wide * (this.down && on ? 0.82 : 1);
    for (let n = 0; n < 4; n++) {
      this.speed += ((goal - ring.x) * 380 - this.speed * 30) * (dt / 4);
      ring.x += this.speed * (dt / 4);
    }
    if (Math.abs(goal - ring.x) + Math.abs(this.speed) * 0.02 > 0.03) busy = true;
    ring.y = near(ring.y, on, on ? 14 : 20, dt);
    ring.z = near(ring.z, dark, 14, dt);
    if (ring.y > 0.004) busy = true;
    const slide = this.shape === "slide";
    arc.x = near(arc.x, parted, 14, dt);
    // Turning, its arcs go round; sideways they come back to the left and the right by the shorter way.
    if (slide) arc.y = near(arc.y, Math.round(arc.y / Math.PI) * Math.PI, 14, dt);
    else arc.y = arc.y + dt * (this.down ? 6 : 2.1);
    if (arc.y > Math.PI * 200) arc.y -= Math.PI * 200;
    arc.z = near(arc.z, parted ? 0 : 1, 10, dt);
    arc.w = near(arc.w, slide ? 4 + 2 * Math.sin(this.time * 4.4) + (this.down ? 4 : 0) : 0, 12, dt);
    wave.x += (40 - wave.x) * (1 - Math.exp(-6 * dt));
    wave.y *= Math.exp(-7 * dt);
    wave.z = 1.2 + wave.x * 0.045;
    // At rest there is only a breath in its glow: every third picture is enough.
    this.rest = busy ? 0 : this.rest + 1;
    if (this.rest > 6 && ++this.skip % 3) return;
    this.mat.uniforms.uFar.value = far;
    this.r.render(this.scene, this.cam);
  }

  dispose() {
    this.scene.traverse((o) => (o as Mesh).geometry?.dispose());
    this.mat.dispose();
    this.r.dispose();
    this.r.forceContextLoss();
  }
}
