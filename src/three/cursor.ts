/**
 * The pointer: a drop of the same black liquid that beats over the sea, with the same ember in it. It draws a tail when
 * it moves fast, opens into a ring over whatever can be pressed, sends two small drops round itself over what can be
 * turned, or to both sides of what can be drawn along, becomes a thin line of light where one writes, and spreads into
 * a dark disc where it has a word to say.
 * A small canvas of its own that follows the pointer: it lies over the page, not only over the 3D world.
 */
import { BufferGeometry, Float32BufferAttribute, GLSL3, Mesh, NoBlending, OrthographicCamera, RawShaderMaterial, Scene, Vector2, Vector3, Vector4, WebGLRenderer } from "three";

/** Side of the canvas, in points; the pointer is its middle. */
export const SIDE = 176;
const REACH = SIDE / 2 - 16;

const FRAGMENT = `precision highp float; in vec2 v; out vec4 o;
uniform vec3 uTail[5]; uniform vec4 uBody; uniform float uLong; uniform vec3 uWave; uniform float uPx,uTime;
/* Distance to the liquid, and how thick it is there. uBody: outer and inner radius, warmth, how much of a ring it is. */
vec2 sea(vec2 q0){ vec2 p=vec2(q0.x,q0.y-clamp(q0.y,-uLong,uLong)); float c=(uBody.x+uBody.y)*.5, w=(uBody.x-uBody.y)*.5; vec2 a=vec2(abs(length(p)-c)-w,w);
  p=q0; for(int i=0;i<5;i++){ if(uTail[i].z<.3) continue; float d=length(p-uTail[i].xy)-uTail[i].z, k=5.5, h=clamp(.5+.5*(a.x-d)/k,0.,1.); a=vec2(mix(a.x,d,h)-k*h*(1.-h),mix(a.y,uTail[i].z,h)); }
  return a; }
void main(){
  vec2 p=v; vec2 s=sea(p); float d=s.x; vec2 e=vec2(.35,0.);
  vec2 g=vec2(sea(p+e.xy).x-sea(p-e.xy).x,sea(p+e.yx).x-sea(p-e.yx).x); g/=max(length(g),1e-4);
  float beat=uBody.z, ring=uBody.w;
  float t=1.-clamp(-d/max(s.y,.5),0.,1.); vec3 n=vec3(g*t,sqrt(max(0.,1.-t*t))); vec3 r=vec3(2.*n.z*n.xy,2.*n.z*n.z-1.);
  /* What it mirrors: a soft light above, the ember sky at the horizon, a warm ground. */
  float lamp=pow(max(dot(r,normalize(vec3(-.42,.72,.55))),0.),14.);
  float sky=exp(-pow((r.y-.12)*3.2,2.))*(1.-n.z);
  float rim=pow(1.-n.z,2.6);
  vec3 ember=vec3(1.05,.088,.004);
  vec3 c=vec3(.010,.0085,.0085)+vec3(1.,.93,.86)*lamp*.95+ember*sky*.9+mix(ember,vec3(1.,.44,.25),smoothstep(-.4,.9,g.y))*rim*.62;
  /* The heart in it; in the ring its light runs round. */
  float a=atan(p.y,p.x), run=.45+.55*pow(.5+.5*cos(a+uTime*2.1),3.);
  vec2 m=vec2(p.x,p.y-clamp(p.y,-uLong,uLong)+min(uBody.x*.1,.8)); float line=smoothstep(0.,8.,uLong); float core=mix(exp(-dot(m,m)/max(uBody.x*uBody.x*.17,1.))*step(uBody.x,28.),run*n.z,ring);
  core=mix(core,1.15,line);
  c+=(ember*1.5+vec3(.5,.085,.012)*core)*core*beat;
  float in1=smoothstep(.5,-.5,d/uPx);
  /* Its light on what lies round it, the place that is meant inside the ring, and the wave of a press. */
  float halo=exp(-max(d,0.)/6.5)*.20*beat*(1.-in1);
  float dot1=smoothstep(.5,-.5,(length(p)-2.1)/uPx)*ring, glow=exp(-length(p)/3.2)*.35*ring;
  float wave=exp(-pow((length(p)-uWave.x)/uWave.z,2.))*uWave.y;
  vec3 q=c*in1; float al=in1;
  q+=ember*(halo+glow*(1.-in1)+wave); al=max(al,clamp((halo+glow+wave)*.75,0.,1.));
  q=mix(q,vec3(1.,.42,.20)*1.25,dot1); al=max(al,dot1);
  q=1.-exp(-q*1.35); q=mix(q*12.92,1.055*pow(max(q,vec3(.0031308)),vec3(1./2.4))-.055,step(.0031308,q));
  float edge=smoothstep(${(SIDE / 2).toFixed(1)},${(SIDE / 2 - 8).toFixed(1)},max(abs(p.x),abs(p.y)));
  o=vec4(min(q,vec3(1.))*max(al,in1),al)*edge;
}`;

export type Shape = "drop" | "ring" | "disc" | "word" | "turn" | "slide" | "line";
/** Outer and inner radius of each; an inner one below nothing is a full drop. */
const SHAPES: Record<Shape, [number, number]> = { drop: [8.5, -8.5], ring: [17, 12.6], disc: [27, -27], word: [36, -36], turn: [7, -7], slide: [6, -6], line: [1.7, -1.7] };

const near = (a: number, b: number, speed: number, dt: number) => a + (b - a) * (1 - Math.exp(-speed * dt));

export class Drop {
  private r: WebGLRenderer;
  private scene = new Scene();
  private cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private mat: RawShaderMaterial;
  private body = new Vector4(8.5, -8.5, 1, 0);
  private wave = new Vector3(0, 0, 1);
  /** Three pieces of the tail, and the two small drops beside it. */
  private tail = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  /** How far these are out, where on their way round, how much they lie on one line; and half the length of the line one writes with. */
  private pair = { out: 0, angle: 0, flat: 0 };
  private long = 0;
  /** Where the pieces of the tail are on the page. */
  private at = [new Vector2(), new Vector2(), new Vector2()];
  /** Radius with its speed: it swings a little when it opens. */
  private spring = [
    [8.5, 0],
    [-8.5, 0],
  ];
  private time = 0;
  private rest = 0;
  private skip = 0;
  shape: Shape = "drop";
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
      uniforms: { uTail: { value: this.tail }, uBody: { value: this.body }, uLong: { value: 0 }, uWave: { value: this.wave }, uPx: { value: 1 / this.r.getPixelRatio() }, uTime: { value: 0 } },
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
    this.wave.set(9, 0.85, 1.4);
    this.rest = 0;
  }

  /** x, y: the pointer on the page. */
  draw(x: number, y: number, dt: number) {
    this.time += dt;
    const { body, wave, at, tail } = this;
    const [outer, inner] = SHAPES[this.shape];
    const k = this.down ? 0.8 : 1;
    let busy = wave.y > 0.004;
    this.spring.forEach((s, i) => {
      const goal = (i ? inner : outer) * k;
      // In small steps, so that a late frame does not throw it.
      for (let n = 0; n < 4; n++) {
        s[1] += ((goal - s[0]) * 420 - s[1] * 30) * (dt / 4);
        s[0] += s[1] * (dt / 4);
      }
      if (Math.abs(goal - s[0]) + Math.abs(s[1]) * 0.02 > 0.03) busy = true;
    });
    const ring = Math.min(1, Math.max(0, (this.spring[1][0] - 1) / 8));
    // Each piece follows the one before it.
    let lead = { x, y };
    let far = 0;
    at.forEach((p, i) => {
      const v = [30, 21, 15][i];
      p.set(near(p.x, lead.x, v, dt), near(p.y, lead.y, v, dt));
      const dx = p.x - x;
      const dy = p.y - y;
      const l = Math.hypot(dx, dy);
      if (l > REACH) p.set(x + (dx * REACH) / l, y + (dy * REACH) / l);
      const d = Math.min(l, REACH);
      far = Math.max(far, d);
      // Thinner the farther it is drawn out; in the ring there is no tail.
      const r = [6.4, 4.6, 3.1][i] * Math.min(1, d / 5) * (1 - Math.min(1, this.long / 8) * 0.75) * (1 - 0.35 * (d / REACH)) * (1 - ring);
      tail[i].set(p.x - x, y - p.y, r);
      lead = p;
    });
    if (far > 0.2) busy = true;
    const { pair } = this;
    const turn = this.shape === "turn";
    const beside = turn || this.shape === "slide";
    if (beside) busy = true;
    pair.out = near(pair.out, beside ? (this.down ? 11 : 17) : 0, 11, dt);
    pair.angle += dt * (this.down ? 7.5 : 2.6);
    pair.flat = near(pair.flat, turn ? 0 : 1, 10, dt);
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1;
      const sway = pair.out + 2.6 * Math.sin(this.time * 5.2) * Math.min(1, pair.out / 10);
      const a = pair.angle;
      // Round it on a way that is seen a little from the side.
      const px = s * (Math.cos(a) * pair.out * (1 - pair.flat) + sway * pair.flat);
      const py = s * Math.sin(a) * pair.out * 0.62 * (1 - pair.flat);
      tail[3 + i].set(px, py, 3.7 * Math.min(1, pair.out / 9) * (1 - 0.18 * Math.sin(a) * s * (1 - pair.flat)));
    }
    this.long = near(this.long, this.shape === "line" ? 11 : 0, 16, dt);
    if (this.long > 0.05 && this.long < 10.9) busy = true;
    // What is in the tail is missing in the drop.
    const thin = 1 - 0.2 * Math.min(1, far / 40) * (1 - ring);
    // Two beats and a rest, as the heart over the sea.
    const b = (this.time * 0.74) % 1;
    const beat = Math.exp(-(((b - 0.12) / 0.07) ** 2)) + 0.6 * Math.exp(-(((b - 0.36) / 0.09) ** 2));
    const full = this.spring[1][0] < 0;
    body.set(this.spring[0][0] * thin * (1 + 0.035 * beat), full ? -this.spring[0][0] * thin * (1 + 0.035 * beat) : this.spring[1][0], 0.72 + 0.5 * beat, ring);
    if (full && ring === 0) body.y = Math.max(body.y, -body.x);
    wave.x += (46 - wave.x) * (1 - Math.exp(-6 * dt));
    wave.y *= Math.exp(-6.5 * dt);
    wave.z = 1.4 + wave.x * 0.05;
    // At rest only its heart beats: every third picture is enough.
    this.rest = busy ? 0 : this.rest + 1;
    if (this.rest > 6 && ++this.skip % 3) return;
    this.mat.uniforms.uTime.value = this.time % 1000;
    this.mat.uniforms.uLong.value = this.long;
    this.r.render(this.scene, this.cam);
  }

  dispose() {
    this.scene.traverse((o) => (o as Mesh).geometry?.dispose());
    this.mat.dispose();
    this.r.dispose();
    this.r.forceContextLoss();
  }
}
