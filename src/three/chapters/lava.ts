/**
 * First half of the Tech Stack, "The Birth of the Giant". The black ball over the sea sets to a crust of stone round a
 * melt. Names are openings in the crust, or stone that has set on the melt; nine moons are thrown out and fall into the
 * sea; lava runs into the water; the crust bursts, and everything falls. What spreads on the water then is what deep
 * water does (lava/waves.ts). The fire swims ahead under water to where the giant rises. Metres, seconds.
 */
import { AlwaysDepth, BufferGeometry, Euler, Float32BufferAttribute, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, PerspectiveCamera, PlaneGeometry, Quaternion, RGFormat, Scene, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget } from "three";
import { BALL, type Liquid, LIQUID } from "../liquid";
import { air, NOISE, type Ocean, SEA, SKY } from "../ocean";
import { inscribe, type SkillSet } from "../slabs";
import type { Chapter, Ctx } from "../types";
import { clamp, damp, flipAngle, lerp, ss } from "../util";
import { crust, frame, MOLTEN, PAGE, type Piece, SKIN } from "../lava/crust";
import { grain, HEAT, net, SWELL } from "../lava/glsl";
import { BIG, OVER, Spill, THREADS } from "../lava/spill";
import { SOURCES, Steam } from "../lava/steam";
import { FRAME } from "../lava/moons";
import { Stones } from "../lava/stones";
import { Waves } from "../lava/waves";

const RAD = Math.PI / 180;
/** Groups told so far (places in the list of the stack), and the part of the story, in sixths, in which each is read. */
const TOLD = [0, 3, 2, 4, 1];
const READS = [[0.31, 0.38], [0.50, 0.57], [0.74, 0.81], [0.98, 1.05], [1.27, 1.34]] as const;
/** Here nothing is left of it: the lens looks level over the open sea. */
export const LAST = 1.94;
/** Way of a page that is read from this side of the ball: degrees to the right, and how much it looks down. */
const facing = (yaw: number, down: number) => new Vector3(Math.sin(yaw * RAD), -down, Math.cos(yaw * RAD)).normalize();
const FACES = [facing(-3, 0.27), facing(-96, 0.10)];
const FLOWER = facing(44, 0.10);
/** Between these places the nine stones come out of the fire; the plates close behind the last of them. */
const OUT = [0.592, 0.737];
const petals = (q: number) => ss(0.395, 0.475, q) * (1 - ss(0.688, 0.745, q));
/** From where the lava in the sea is seen. */
const POUR = 31;
/** The two clocks: seconds that have passed at least at a place of the story. */
const LET = [[0.825, 0], [0.90, 1.9], [0.96, 4.6], [1.06, 9], [1.30, 26]];
const BURST = [[1.36, 0], [1.46, 0.40], [1.56, 1.10], [1.64, 2.3], [1.74, 6], [1.90, 16]];
const along = (row: number[][], q: number) => {
  if (q <= row[0][0]) return 0;
  for (let i = 1; i < row.length; i++) if (q < row[i][0]) return lerp(row[i - 1][1], row[i][1], (q - row[i - 1][0]) / (row[i][0] - row[i - 1][0]));
  return row[row.length - 1][1];
};
/** How far each clock may run ahead by itself while the visitor only looks. */
const letMost = (q: number) => along(LET, q) + 9 * ss(0.825, 0.86, q);
const burstMost = (q: number) => along(BURST, q) + 0.3 * ss(1.36, 1.40, q) + 12 * ss(1.58, 1.66, q);

/** What the water mirrors: the picture of the stones turned upside down, found along the ray. */
const GLASS = /* glsl */ `
uniform sampler2D tMir; uniform mat4 uPV; uniform vec4 uBody;
vec3 glass(vec3 r,vec2 p,float sg){ vec3 up=sky(r); float l=length(r.xz), near=dot(uBody.xz-p,r.xz)/max(l*l,.01); if(near<=0.||near>140.) return up; vec4 c=vec4(0.); for(int i=0;i<5;i++){ float j=(float(i)-2.)*.5; vec4 q=uPV*vec4(p.x+(r.x+j*sg*.08)*near,-abs(r.y+j*sg*.7)*near,p.y+r.z*near,1.); vec2 u=q.xy/q.w*.5+.5; c+=textureLod(tMir,clamp(u,0.,1.),0.)*step(0.,q.w); } c*=.2; return up*(1.-c.a)+c.rgb; }
`;
const DEEP = "void deep(vec3 d,float t){ vec4 z=uPV*vec4(uEye+d*t,1.); gl_FragDepth=t>1e4?1.:clamp(z.z/z.w*.5+.5,0.,1.); }";
/** The sea into which things fall. */
const FALLEN = /* glsl */ `
float hitT=1e6; uniform float uPx,uHeat; uniform sampler2D tNet; uniform vec4 uHot[3]; ${SWELL}
float covered(vec2 p){ vec3 o=vec3(p.x,0.,p.y)-uBody.xyz; float b=dot(o,uS); if(b>0.) return 1.; return smoothstep(-.35,.45,length(o-uS*b)-uBody.w); }
void lather(inout vec3 c,vec2 p,float t,vec3 d,vec3 n){
  /* What glows under the water shines up through it. */
  for(int i=0;i<3;i++){ vec4 H=uHot[i]; if(H.w<.002) continue; vec2 o=p-H.xz; o.y*=o.y>0.?.45:.85; float r2=dot(o,o), y=H.y*H.y, up=clamp(.35+dot(n,normalize(vec3(-d.x,0.,-d.z)))*3.,0.,1.5); c+=(vec3(1.,.15,.012)*exp(-r2/(34.+5.*y))*.26+vec3(1.,.23,.035)*exp(-r2/(5.+1.1*y))*.85)*up*H.w; }
  vec4 k=swell(p); vec3 g=vec3(p.x,0.,p.y)-uBody.xyz; vec3 fire=vec3(1.,.17,.018)*uHeat*9.*smoothstep(-6.,-1.,uBody.y)/(4.+dot(g,g)); float F=k.w; if(F<.004) return;
  /* Foam tears as every skin of water does; the grazing eye sees it flattened. */
  vec2 w=vec2(vn(p*.55+uTime*.06),vn(p*.55+9.-uTime*.05))*.28+k.yz*.05; float l=clamp(log2(uPx*t*t/max(uEye.y,.4)*.22*256.*.45),0.,6.), l2=l+1.3; float a=textureLod(tNet,p*.22+w,l).r, b=textureLod(tNet,p*mat2(.8,.6,-.6,.8)*.31-w*1.3,l2).g, e=vn(p*.42+uTime*.03)*.55+vn(p*1.7-uTime*.05)*.45; float lace=a*.40+b*.34+vn(p*5.3+w*4.)*.16+vn(p*11.7)*.10; lace=mix(lace,.62,smoothstep(3.5,6.,l));
  float ask=mix(.90,.36,clamp(F*1.10+(e-.5)*.75*(1.-F),0.,1.)), soft=.05+.05*l; float o=smoothstep(ask-soft,ask+soft,lace)*min(1.,F*5.)+min(F*F*.5,.35)*e; o=min(o,1.); float cv=covered(p); vec3 foam=vec3(.092,.072,.062)*(.8+.4*e)+uSunC*vec3(.215,.118,.066)*(.35+.65*cv)*(.55+.9*max(dot(n,uS),0.))+fire*1.3; c=mix(c,foam,o*.90); }
#define MORE_H(p,t) swell(p).x*exp(-t*.006)
#define MORE_S(p,t,s) { vec4 k_=swell(p); s+=k_.yz*exp(-t*.010); }
#define PEAK uPeak
#define MIRROR(r,p,s,sg,t) glass(r,p,sg)
#define SHADE(p) covered(p)
#define FOAM(c,p,t,s) lather(c,p,t,d,n);
#define HIT(t) hitT=t;
`;

type Key = { p: number; at: Vector3; to: Vector3; still?: boolean };

export class Lava implements Chapter {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(38, 1, 0.06, 1200);
  readonly fov = 38;
  held = false;
  /** Followed scroll position, in sixths. */
  q = 0;
  group = -1;
  readonly stones: Stones;
  readonly spill: Spill;
  readonly steam: Steam;
  readonly waves: Waves;
  readonly passes;
  readonly also: Scene[];
  readonly u;
  /** Metres that the lens keeps from the flying plates, at least. */
  clear = 0;
  private old: Mesh<BufferGeometry, ShaderMaterial>;
  private sea: Mesh<BufferGeometry, ShaderMaterial>;
  private words: Mesh<PlaneGeometry, ShaderMaterial>;
  private prints: WebGLRenderTarget[];
  private image: WebGLRenderTarget;
  private below = new Scene();
  private keys: Key[] = [];
  private shape = -1;
  private hand = 0;
  private fresh = true;
  private power = 0;
  private gap = 9;
  private near = 0;
  private let = 0;
  private burst = 0;
  /** Where the lava leaves the crust, as ways from the middle. */
  private mouths: Vector3[];
  private readonly spin = { y: 0, vy: 0, x: 0, vx: 0 };
  private was = { x: 0, y: 0, down: false };
  private loose = 0;
  private e = new Euler();
  private back = new Quaternion();
  private a = new Vector3();
  private b = new Vector3();
  private look = new Vector3();
  private C = new Vector3();
  private palm = new Vector3(0, 0, SKIN);
  private size = new Vector2();
  private heats = new Float32Array(5);
  private order: number[] = [];
  readonly out = new Vector3();

  static async make(ctx: Ctx, ocean: Ocean, liquid: Liquid, groups: SkillSet[], flips: boolean, rest: () => Promise<void>) {
    const made = await crust(ctx.tier === "low", FACES, rest);
    return new Lava(ctx, ocean, liquid, groups, flips, made.geometry, made.pieces);
  }

  private constructor(private ctx: Ctx, private ocean: Ocean, readonly liquid: Liquid, private groups: SkillSet[], private flips: boolean, geometry: BufferGeometry, pieces: Piece[]) {
    const low = ctx.tier === "low";
    const N = 1024;
    this.prints = TOLD.map(() => new WebGLRenderTarget(N, N, { type: HalfFloatType, format: RGFormat, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, anisotropy: low ? 4 : 8 }));
    this.image = new WebGLRenderTarget(4, 4, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter });
    this.waves = new Waves(low);
    const shared = (this.u = {
      ...ocean.u, ...this.waves.u, uEye: { value: this.camera.position }, uInv: { value: new Matrix4() }, uCam: { value: new Matrix4() }, uPV: { value: new Matrix4() }, uFlip: { value: 1 }, uGlass: { value: 0 },
      tN: { value: grain() }, tNet: { value: net() }, tG: { value: null as unknown }, tMir: { value: this.image.texture }, uHot: { value: [new Vector4(), new Vector4(), new Vector4()] }, uWord: { value: new Vector2() }, tCut4: { value: this.prints[3].texture },
    });
    this.stones = new Stones(geometry, pieces, shared, this.prints.map((p) => ({ value: p.texture })));
    this.spill = new Spill(low, shared, this.stones);
    this.steam = new Steam(low, shared, this.stones);
    this.passes = [this.waves.mat, this.steam.mat];
    this.also = [this.steam.scene];
    // The background: until the crust has set, the black ball exactly as the ocean before shows it; then the moved sea.
    const tri = new BufferGeometry();
    tri.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const full = (uniforms: Record<string, { value: unknown }>, fragmentShader: string) => {
      const m = new Mesh(tri, new ShaderMaterial({ depthFunc: AlwaysDepth, uniforms, vertexShader: "varying vec3 vd; uniform mat4 uInv,uCam; void main(){ vec4 q=uInv*vec4(position.xy,1.,1.); vd=(uCam*vec4(q.xyz/q.w,0.)).xyz; gl_Position=vec4(position.xy,1.,1.); }", fragmentShader }));
      m.frustumCulled = false;
      m.renderOrder = -1;
      return m;
    };
    const { uBody, uHeat } = this.stones.own;
    this.old = full({ ...liquid.s, ...shared, uBody }, `varying vec3 vd; uniform float uPx,uGlass; ${NOISE}${SEA}${SKY}${GLASS}${LIQUID(low)}
      #undef MIRROR
      #define MIRROR(r,p,s,sg,t) mix(mirrored(vec3(p.x,0.,p.y),r,sg),glass(r,p,sg),uGlass)
      ${air(low)}${DEEP} void main(){ vec3 d=normalize(vd), c; vec4 b=drop(d); float t=dropT; if(b.a>.995) c=b.rgb; else { vec3 w=air(d); c=dropT>hitT?w:mix(w,b.rgb,b.a); if(b.a<.5||hitT<dropT) t=hitT; } deep(d,t); gl_FragColor=vec4(max(c,0.),1.); }`);
    this.sea = full({ ...shared, uBody, uHeat }, `varying vec3 vd; ${NOISE}${SEA}${SKY}${GLASS}${FALLEN}${air(low)}${DEEP} void main(){ vec3 d=normalize(vd), c=air(d); deep(d,hitT); gl_FragColor=vec4(max(c,0.),1.); }`);
    // Names of light in the steam.
    this.words = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({
      ...OVER, depthTest: false, uniforms: shared,
      vertexShader: "varying vec2 vU; varying vec3 vP; uniform float uFlip; void main(){ vU=uv; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; w.y*=uFlip; gl_Position=projectionMatrix*viewMatrix*w; }",
      fragmentShader: `varying vec2 vU; varying vec3 vP; uniform vec2 uWord; uniform float uTime; uniform sampler2D tCut4; ${HEAT} void main(){ if(vP.y<0.) discard; float n=n3(vec3(vP.xy*.9,vP.z*.9)+vec3(0.,-uTime*.5,uTime*.1))*.6+n3(vec3(vP.xy*2.3,uTime*.3)-vec3(0.,uTime*1.1,0.))*.4; vec2 u=vU+(vec2(n3(vec3(vP.xy*1.7,uTime*.45)),n3(vec3(vP.xy*1.7+9.,uTime*.45)))-.5)*.006*(2.-uWord.x); float sd=texture2D(tCut4,u).r, w=max(fwidth(sd),1e-5), k=smoothstep(1.-uWord.x*1.5,1.25-uWord.x*1.35,n); float a=smoothstep(-w,w,sd-(1.-k)*.05)*k, g=(textureLod(tCut4,u,3.4).g*.5+textureLod(tCut4,u,5.).g*.8)*k; float head=step(.773,vU.y); vec3 hot=mix(vec3(1.,.56,.31)*(1.75+.5*uWord.y),vec3(1.,.21,.028)*(2.2+.5*uWord.y),head); a*=.84+.28*n; gl_FragColor=vec4(hot*a+vec3(1.,.19,.022)*g*(.34+.3*n)*(1.+uWord.y),max(a,g*.22)); }`,
    }));
    this.words.renderOrder = 6;
    this.words.frustumCulled = false;
    this.scene.add(this.old, this.sea, this.stones.mesh, this.stones.core, this.steam.quad, this.words);
    this.spill.add(this.scene);
    // Lava leaves between two plates low on the ball.
    const own = pieces.filter((p) => p.kind === "plate").map((p) => p.dir);
    const gaps: Vector3[] = [];
    own.forEach((a, i) => own.slice(i + 1).forEach((b) => {
      if (a.angleTo(b) < 0.72) gaps.push(a.clone().add(b).normalize());
    }));
    this.mouths = [0, 1, 2, 3].map((i) => {
      const want = facing(POUR + [62, 14, -34, -84][i], [1.1, 1.0, 0.95, 1.2][i]);
      return gaps.reduce((m, g) => (g.angleTo(want) < m.angleTo(want) ? g : m), gaps[0]);
    });
    this.order = pieces.map((_, i) => i);
    void this.back;
  }

  print(i: number) {
    if (TOLD[i] !== undefined) inscribe(this.ctx.renderer, this.groups[TOLD[i]], this.prints[i], i === 2, i !== 3);
  }

  press() {
    this.held = true;
    return true;
  }
  release() {
    this.held = false;
  }
  grip() {
    return this.loose > 0.3 && (this.held || this.gap < 0.12) ? "turn" as const : null;
  }
  enter() {
    this.held = false;
    this.fresh = true;
  }

  /** Where the lens is when nothing is left of the ball. */
  end() {
    this.liquid.settle(this.ctx.portrait);
    this.write();
    return this.out;
  }

  /** Metres that the ball is over its place at rest. */
  private lift(q: number) {
    const high = lerp(2.5, 4.6, this.ctx.portrait);
    return 0.9 * ss(0.60, 0.70, q) + (high - 0.9) * ss(0.865, 0.955, q) - (high - 0.5) * ss(1.09, 1.225, q);
  }

  /** Distance from which a page s metres wide fills the given share of the picture. */
  private fit(s: number, tall: number, wide: number) {
    const half = Math.tan((this.camera.fov * RAD) / 2);
    return Math.max((0.84 * s) / (2 * half * tall), (0.86 * s) / (2 * half * this.camera.aspect * wide));
  }

  private write() {
    const { portrait } = this.ctx;
    const id = this.camera.aspect + portrait * 100 + this.camera.fov;
    if (id === this.shape) return;
    this.shape = id;
    const H = this.liquid.home;
    const tall = portrait > 0.5 ? 1 : 0;
    const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
    /** Round the ball: degrees to the right, metres from its middle, height over the sea. */
    const pol = (yaw: number, r: number, y: number) => v(H.x + Math.sin(yaw * RAD) * r, y, H.z + Math.cos(yaw * RAD) * r);
    const mid = (q: number, up = 0) => v(H.x, H.y + this.lift(q) + up, H.z);
    const page = (n: Vector3, r: number, q: number) => mid(q).addScaledVector(n, r);
    const [d1, d2, d5] = [this.fit(PAGE, 0.70, 0.94), this.fit(3.7, 0.62, 0.86), this.fit(PAGE, 0.68, 0.94)];
    const one = page(FACES[0], SKIN + d1, 0.35);
    one.y = Math.max(one.y, 0.95);
    const two = page(FLOWER, MOLTEN + d2, 0.53);
    two.y = Math.max(two.y, 1.2);
    const five = page(FACES[1], SKIN + d5, 1.3);
    const half = Math.tan((this.camera.fov * RAD) / 2);
    // The nine stones: all of them in the picture, the highest just under the menu; how far, and what the lens looks at.
    const F = FRAME[tall];
    const [roof, floor] = tall ? [0.86, 1] : [0.88, 0.94];
    const see = Math.max((F.top - F.low) / (roof + floor), F.half / this.camera.aspect);
    const [far, middle] = [see / half, F.top - roof * see];
    const stand = lerp(0.4, 1.2, tall);
    this.eye.set(-0.03 * far, stand, far);
    // Lava in the sea: wide, the names beside it; tall, before it.
    const D = lerp(13.6, 16.5, portrait);
    const side = facing(POUR + 90, 0);
    const wide = this.word.w;
    this.word.at.copy(v(H.x, lerp(3.75, 3.35, portrait), H.z)).addScaledVector(side, lerp(-4.5, 0, portrait)).addScaledVector(facing(POUR, 0), lerp(1.6, 4.4, portrait));
    void wide;
    const four = pol(POUR, D, lerp(1.25, 1.5, portrait));
    const fourTo = v(H.x, lerp(4.3, 6.2, portrait), H.z).addScaledVector(side, lerp(-1.7, 0, portrait));
    const E = this.out.set(H.x - lerp(1.0, 0, portrait), 0, H.z + lerp(27, 30, portrait));
    const top = H.y + this.lift(1.15);
    this.keys = [
      { p: 0, at: v(0, 0.42, 0), to: v(0, 0.42, -26), still: true },
      { p: 0.035, at: v(0, 0.42, 0), to: v(0, 0.42, -26), still: true },
      // Low over the water, half round it.
      { p: 0.115, at: pol(-27, lerp(19, 23, portrait), 0.85), to: mid(0, -0.9) },
      { p: 0.170, at: pol(-37, lerp(14.5, 19, portrait), 0.8), to: mid(0, -0.5) },
      { p: 0.215, at: pol(-22, lerp(12.2, 17, portrait), 0.8), to: mid(0, -0.3).addScaledVector(facing(-22 - 90, 0), lerp(2.6, 0, portrait)) },
      { p: 0.262, at: pol(9, lerp(11.6, 16, portrait), 0.95), to: mid(0, -0.5).addScaledVector(facing(-90, 0), lerp(1.8, 0, portrait)) },
      { p: READS[0][0], at: one, to: page(FACES[0], SKIN, 0.35), still: true },
      { p: READS[0][1], at: one.clone().lerp(mid(0), 0.05), to: page(FACES[0], SKIN, 0.35), still: true },
      // Up and round, and in between the plates that open.
      { p: 0.430, at: pol(22, lerp(14.5, 19, portrait), 2.4), to: mid(0, -0.2) },
      { p: READS[1][0], at: two, to: page(FLOWER, MOLTEN, 0.53), still: true },
      { p: READS[1][1], at: two.clone().lerp(mid(0.53), 0.06).addScaledVector(facing(44 + 90, 0), -0.3), to: page(FLOWER, MOLTEN, 0.53), still: true },
      { p: 0.625, at: pol(34, far * 0.70, 3.8), to: mid(0.7, middle * 0.35) },
      { p: 0.685, at: pol(10, far * 0.93, 5.4), to: mid(0.7, middle * 0.9) },
      { p: READS[2][0], at: pol(-2, far, H.y + 0.9 + stand), to: mid(0.7, middle), still: true },
      { p: READS[2][1], at: pol(2.5, far * 0.985, H.y + 0.9 + stand), to: mid(0.7, middle), still: true },
      // Down to the water, where they fall.
      { p: 0.865, at: pol(9, lerp(20, 25, portrait), 1.9), to: v(H.x, lerp(2.6, 3.6, portrait), H.z) },
      { p: 0.920, at: pol(23, lerp(16, 20, portrait), 1.2), to: v(H.x, lerp(3.2, 4.6, portrait), H.z) },
      { p: READS[3][0], at: four, to: fourTo, still: true },
      { p: READS[3][1], at: four.clone().add(this.a.copy(facing(POUR, 0)).multiplyScalar(-0.5)), to: fourTo, still: true },
      // Up, and right over the top of it.
      { p: 1.105, at: pol(38, 12.4, lerp(6.4, 8.5, portrait)), to: mid(1.12) },
      { p: 1.150, at: pol(16, 7.0, top + 6.2), to: mid(1.17, 0.8) },
      { p: 1.195, at: pol(-82, 6.6, top + 4.6), to: mid(1.21, 0.4) },
      { p: 1.234, at: pol(-108, lerp(10.4, 14, portrait), 8.2), to: mid(1.25) },
      { p: READS[4][0], at: five, to: page(FACES[1], SKIN, 1.3), still: true },
      { p: READS[4][1], at: five.clone().lerp(mid(1.3), 0.03), to: page(FACES[1], SKIN, 1.3), still: true },
      // It bursts; past the bare melt, back over the sea, and there everything comes down.
      { p: 1.405, at: pol(-80, lerp(11.4, 15, portrait), 5.0), to: mid(1.4, -0.2) },
      { p: 1.455, at: pol(-58, lerp(9.0, 13, portrait), 3.6), to: mid(1.4, -0.4) },
      { p: 1.510, at: pol(-34, lerp(10.0, 14, portrait), 2.2), to: v(H.x, 4.0, H.z) },
      { p: 1.575, at: pol(-17, lerp(15, 18, portrait), 1.5), to: v(H.x, 2.6, H.z) },
      { p: 1.660, at: v(lerp(E.x, H.x, 0.2) - 1.2, 1.35, E.z - 4), to: v(H.x, 1.9, H.z) },
      { p: 1.760, at: v(E.x, 1.1, E.z), to: v(E.x + 0.6, 1.2, E.z - 26) },
      { p: 1.90, at: v(E.x, 0.42, E.z), to: v(E.x, 0.42, E.z - 26), still: true },
      { p: LAST + 1, at: v(E.x, 0.42, E.z), to: v(E.x, 0.42, E.z - 26), still: true },
    ];
    // The ways of the nine stones: past the ball, one another, and the lens.
    const eye = (q: number) => {
      this.fly(q);
      return this.camera.position.clone().sub(this.a.set(H.x, H.y + 0.9, H.z));
    };
    const let_ = (t: number) => {
      let q = LET[0][0];
      while (q < 1 && along(LET, q) < t) q += 0.005;
      return q;
    };
    this.stones.moons.plan(tall, FLOWER, (o) => petals(lerp(OUT[0], OUT[1], o)), H.y + 0.9, (t) => this.lift(let_(t)) - 0.9, (o) => eye(lerp(OUT[0], OUT[1], o)), (t) => eye(let_(t)), half * this.camera.aspect);
    // Where the lens can be so many seconds after the burst.
    const stops = Array.from({ length: 55 }, (_, i) => 1.36 + i * 0.01).map((q) => {
      this.fly(q);
      return { from: along(BURST, q), to: burstMost(q), at: this.camera.position.clone() };
    });
    this.clear = this.stones.aim(mid(1.4), (t) => stops.filter((s) => t >= s.from - 0.05 && t <= s.to + 0.05).map((s) => s.at));
  }
  private eye = new Vector3(0, 0, 24);
  private word = { at: new Vector3(), w: 5.2 };

  private fly(q: number) {
    const { keys, camera: cam } = this;
    let i = 0;
    while (i < keys.length - 2 && q >= keys[i + 1].p) i++;
    const [A, B] = [keys[i], keys[i + 1]];
    const h = B.p - A.p;
    const t = clamp((q - A.p) / h);
    const [t2, t3] = [t * t, t * t * t];
    const [h00, h10, h01, h11] = [2 * t3 - 3 * t2 + 1, t3 - 2 * t2 + t, 3 * t2 - 2 * t3, t3 - t2];
    const slope = (j: number, g: (k: Key) => number) => (keys[j].still || j === 0 || j === keys.length - 1 ? 0 : ((g(keys[j + 1]) - g(keys[j - 1])) / (keys[j + 1].p - keys[j - 1].p)) * h);
    const mix = (g: (k: Key) => number) => h00 * g(A) + h10 * slope(i, g) + h01 * g(B) + h11 * slope(i + 1, g);
    cam.position.set(mix((k) => k.at.x), mix((k) => k.at.y), mix((k) => k.at.z));
    this.look.set(mix((k) => k.to.x), mix((k) => k.to.y), mix((k) => k.to.z));
  }

  /** Drag turns the ball, it swings on by its own weight and comes back so that the names face the visitor. */
  private twist(dt: number, q: number, first: boolean) {
    const { pointer, portrait } = this.ctx;
    const { spin, was } = this;
    const may = ss(0.13, 0.17, q) * (1 - ss(1.33, 1.355, q));
    // Between the plates, and where lava runs into the sea, only a little.
    const loose = lerp(1, 0.16, Math.max(ss(0.42, 0.46, q) * (1 - ss(0.70, 0.745, q)), ss(0.90, 0.93, q) * (1 - ss(1.10, 1.14, q))));
    this.loose = may * loose;
    const drag = pointer.down && was.down && pointer.active > 0 && may > 0.5 && !first;
    const [dx, dy] = drag ? [pointer.x - was.x, pointer.y - was.y] : [0, 0];
    was.x = pointer.x;
    was.y = pointer.y;
    was.down = pointer.down;
    if (first) Object.assign(spin, { y: 0, vy: 0, x: 0, vx: 0 });
    if (drag && dt > 0) {
      const g = lerp(2.6, 2.1, portrait);
      spin.vy = lerp(spin.vy, clamp((dx * g) / dt, -7, 7), 1 - Math.exp(-dt * 14));
      spin.vx = lerp(spin.vx, clamp((-dy * 1.2) / dt, -4, 4), 1 - Math.exp(-dt * 14));
    }
    const whole = 2 * Math.PI * Math.round(spin.y / (2 * Math.PI));
    const pull = (pointer.down && Math.hypot(spin.vx, spin.vy) > 0.15 ? 0.25 : 2.6) + 60 * (1 - may);
    const loss = (pointer.down ? 1.4 : 1.7) + 14 * (1 - may);
    for (let left = Math.min(dt, 0.05); left > 1e-6; left -= 1 / 120) {
      const d = Math.min(left, 1 / 120);
      spin.vy += (pull * (whole - spin.y) - loss * spin.vy) * d;
      spin.y += spin.vy * d;
      spin.vx += ((pull + 1.5) * -spin.x - (loss + 0.6) * spin.vx) * d;
      spin.x = clamp(spin.x + spin.vx * d, -1.1, 1.1);
    }
    this.liquid.turn.setFromEuler(this.e.set(spin.x * loose, spin.y * loose, 0, "XYZ"));
  }

  /** A clock that runs by itself, but never leaves what the place in the story allows; the way back rewinds it. */
  private run(now: number, least: number, most: number, rate: number, dt: number, first: boolean) {
    if (first) return least;
    const t = now + rate * dt;
    if (t < least) return Math.min(least, damp(t, least, 10, dt) + (least - t) * 0.02);
    if (t > most) return now > most ? Math.max(most, damp(now, most, 10, dt)) : most;
    return t;
  }

  /** p: how far the story has come, in sixths of its first screens; 0 … LAST. */
  update(p: number, dt: number, time: number) {
    const { u, camera: cam, ocean, liquid, stones, waves, spill, steam, C } = this;
    const { pointer, portrait } = this.ctx;
    const first = this.fresh;
    this.fresh = false;
    const near = (a: number, b: number, k: number) => (first ? b : damp(a, b, k, dt));
    this.q = near(this.q, p, 9);
    if (Math.abs(this.q - p) < 1e-5) this.q = p;
    const q = this.q;
    u.tG.value ??= this.ctx.textures.rock_g;
    const t = ocean.advance(dt);
    ocean.light(portrait);
    this.hand = damp(this.hand, pointer.touch ? (pointer.down ? 1 : 0) : pointer.active, 2.4, dt);
    this.let = this.run(this.let, along(LET, q), letMost(q), 1, dt, first);
    this.burst = this.run(this.burst, along(BURST, q), burstMost(q), lerp(0.2, 1, ss(1.54, 1.62, q)), dt, first);
    const can = q > 0.14 && q < 1.34;
    if (this.held && can && this.power < 0.02) this.ctx.emit("impact", 0.7);
    this.power = near(this.power, this.held && can ? 1 : 0, this.held ? 4.2 : 2.2);
    if (this.power < 0.004) this.power = 0;

    // The ball: the black one sets, the melt under it begins to glow.
    this.twist(dt, q, first);
    liquid.settle(portrait);
    this.write();
    liquid.step(dt, portrait, lerp(BALL, 3.52, ss(0.035, 0.08, q)) - 0.75 * ss(0.125, 0.155, q), this.lift(q), 1 + 0.75 * this.near + 0.9 * this.power);
    C.copy(liquid.s.uC.value);
    C.y = lerp(C.y, liquid.home.y + this.lift(q), ss(1.30, 1.355, q));
    const heat = ss(0.07, 0.2, q);
    const own = stones.own;
    own.uHard.value = ss(0.040, 0.135, q);
    const setting = q < 0.158;
    this.old.visible = setting;
    this.sea.visible = !setting;
    stones.mesh.visible = q > 0.0405;
    stones.core.visible = q > 0.12;
    u.uGlass.value = ss(0.06, 0.135, q);

    // The hand on the crust.
    let gap = 9;
    if (pointer.active || pointer.touch) {
      this.b.set(pointer.x, pointer.y, 0.5).unproject(cam).sub(cam.position).normalize();
      const b = this.a.subVectors(C, cam.position).dot(this.b);
      const r = Math.sqrt(Math.max(0, this.a.lengthSq() - b * b));
      gap = Math.max(0, r - SKIN);
      this.a.copy(cam.position).addScaledVector(this.b, b - Math.sqrt(Math.max(0, SKIN * SKIN - r * r))).sub(C).applyQuaternion(this.back.copy(liquid.turn).invert());
      if (first) this.palm.copy(this.a);
      else this.palm.lerp(this.a, 1 - Math.exp(-dt * 8));
    }
    this.gap = gap;
    this.near = near(this.near, this.hand * Math.exp(-gap / 0.8), 4);
    this.group = READS.findIndex(([a, b]) => q >= a - 0.014 && q <= b + 0.014);
    TOLD.forEach((_, i) => {
      const v = i === this.group ? Math.max(this.power, 0.35 * this.near) : 0;
      this.heats[i] = first ? 0 : damp(this.heats[i], v, v > this.heats[i] ? 5 : 1.6, dt);
    });
    own.uCut.value.set(ss(0.235, 0.30, q) * (1 - ss(0.384, 0.43, q)), ss(0.462, 0.505, q) * (1 - ss(0.572, 0.605, q)), ss(0.685, 0.745, q), ss(1.215, 1.272, q));
    own.uWarm.value.set(this.heats[0], this.heats[1], this.heats[2], Math.max(this.heats[4], ss(1.335, 1.375, q)));
    const shiver = ss(1.315, 1.36, q);
    stones.update({
      C, turn: liquid.turn, time: t, petals: petals(q), flower: FLOWER, apart: 0.40 * ss(0.585, 0.66, q) * (1 - ss(0.815, 0.90, q)) + shiver * (0.10 + 0.03 * Math.sin(t * 31)),
      eye: this.eye, out: clamp((q - OUT[0]) / (OUT[1] - OUT[0])), moonC: liquid.home.y + 0.9, let: this.let, burst: this.burst, hand: this.palm, near: this.near * ss(0.15, 0.2, q) * (1 - ss(1.33, 1.36, q)), push: this.power * (1 - ss(1.33, 1.36, q)), heat, beat: liquid.thump * heat,
    });
    // The page on the melt.
    const [X, Y, Z] = frame(FLOWER);
    own.uMelt.value.copy(Z).multiplyScalar(MOLTEN).applyQuaternion(liquid.turn).add(C);
    own.uMx.value.copy(X).applyQuaternion(liquid.turn);
    own.uMy.value.copy(Y).applyQuaternion(liquid.turn);
    own.uMz.value.copy(Z).applyQuaternion(liquid.turn);

    // What has fallen into the sea.
    const all = 1 - ss(1.785, 1.895, q);
    const { hits, speeds } = stones;
    waves.set(hits, all);
    u.uSwO.value.set(C.x, C.z);
    const S = spill.own;
    let n = 0;
    this.order.length = hits.length;
    for (let i = 0; i < hits.length; i++) this.order[i] = i;
    this.order.sort((i, j) => hits[j].a - hits[i].a);
    for (const i of this.order) if (n < BIG && hits[i].age > 0 && hits[i].age < 3.2) {
      S.uBig.value[n].set(hits[i].x, hits[i].z, hits[i].age, hits[i].a);
      S.uFast.value[n++] = speeds[i];
    }
    for (let i = n; i < BIG; i++) S.uBig.value[i].set(0, 0, 0, 0);
    S.uShown.value = all;
    spill.crown.visible = spill.drops.visible = n > 0;
    // Lava that runs into it.
    const pour = ss(0.945, 0.985, q) * (1 - ss(1.085, 1.12, q));
    S.uFlow.value.set(clamp((q - 0.925) / 0.055), clamp((q - 1.062) / 0.05));
    spill.threads.visible = q > 0.925 && q < 1.112;
    for (let i = 0; i < THREADS; i++) {
      const m = this.a.copy(this.mouths[i]).multiplyScalar(SKIN - 0.28).applyQuaternion(liquid.turn).add(C);
      S.uFrom.value[i].set(m.x, m.y, m.z, [0.17, 0.25, 0.14, 0.20][i]);
      waves.feet[i].set(m.x, m.z, pour * [0.8, 1, 0.7, 0.9][i], 0.55);
    }
    // Light under water: of the moons for a while, and of the melt, which swims ahead to where the giant wakes.
    const H = u.uHot.value;
    const ahead = ss(1.69, 1.87, q);
    H[0].set(stones.heart.x - ahead * 1.5, Math.max(stones.heart.y, -5.2), lerp(stones.heart.z, this.out.z - 88, ahead), stones.wet > -0.2 && this.burst > 0 ? (0.42 + 0.95 * liquid.thump) * ss(-0.2, 0.5, stones.wet) * (1 - ss(1.845, 1.905, q)) : 0);
    H[1].w = H[2].w = 0;
    if (!this.burst) {
      const young = hits.filter((h) => h.age > 0 && h.age < 5).sort((a, b) => a.age - b.age).slice(0, 2);
      young.forEach((h, i) => H[i + 1].set(h.x, -Math.min(5, 0.4 + 1.4 * h.age), h.z, 0.75 * ss(0, 0.2, h.age) * Math.exp(-h.age * 0.75)));
    }
    // Sparks: from the open crust; with the moons; and most when it bursts.
    const petal = ss(0.41, 0.47, q) * (1 - ss(0.59, 0.66, q));
    const moons = ss(0.60, 0.64, q) * (1 - ss(0.72, 0.76, q));
    const blast = this.burst > 0 ? 1 - ss(0.9, 1.9, this.burst) : 0;
    S.uSpark.value.set(Math.max(0.16 * heat, 0.55 * petal, 0.8 * moons, 0.5 * this.power, ss(1.33, 1.36, q)) * (this.burst > 0 ? blast : 1), 2.2 + 2.2 * moons + 3.4 * ss(1.34, 1.38, q) + 2.4 * this.power, 1.5, 1.7);
    this.b.copy(FLOWER).applyQuaternion(liquid.turn);
    S.uAim.value.set(this.b.x, this.b.y, this.b.z, 0.62 * petal);
    S.uClock.value = this.burst * 0.9;
    spill.sparks.visible = S.uSpark.value.x > 0.004;

    // Names in the steam.
    const { at } = this.word;
    this.words.position.copy(at);
    this.words.rotation.set(0, POUR * RAD, 0);
    this.words.scale.setScalar(lerp(5.2, 4.7, portrait));
    u.uWord.value.set(ss(0.945, 0.99, q) * (1 - ss(1.056, 1.085, q)), this.heats[3]);
    this.words.visible = u.uWord.value.x > 0.002;

    // Steam.
    let k = 0;
    const from = (x: number, z: number, r: number, thick: number, foot: number, high: number, rise: number, spread: number) => {
      if (thick < 0.004 || k >= SOURCES) return;
      steam.a[k].set(x, z, r, thick);
      steam.b[k++].set(foot, high, rise, spread);
    };
    from(C.x - 0.3, C.z, 1.7, 0.42 * heat * (1 - ss(1.08, 1.12, q)) * (1 - ss(0.95, 1, q) * 0.6), C.y + 2.9, 4.2, 1.5, 0);
    if (pour > 0) {
      waves.feet.forEach((o) => from(o.x, o.y, 0.95, 1.05 * o.z, 0, 2.7, 2.6, 0));
      from(at.x, at.z - 1.1, 2.7, 0.50 * pour, 0, 4.6, 1.1, 0);
    }
    if (this.burst > 0) {
      const w = stones.wet;
      from(C.x, C.z, 3.0, 1.05 * ss(0.1, 1.1, w) * (1 - ss(3, 13, w)) * (1 - ss(1.77, 1.875, q)), 0, 3.2 + 1.5 * ss(0, 4, w), 2.4, 0.24 * Math.max(0, w));
      from(C.x, C.z, 2.6, 0.8 * (1 - ss(0.5, 1.6, this.burst)) * ss(0, 0.2, this.burst), C.y - 2.5, 4.5, 1.4, 1.1 * this.burst);
    }
    hits.forEach((h) => {
      if (h.age > 0 && h.age < 9 && h.a > 0.8 && h.a < 2.5) from(h.x, h.z, h.a * 0.95, 0.85 * ss(0, 0.35, h.age) * Math.exp(-h.age * 0.42) * all, 0, 1.6 + 0.35 * h.age, 2.0, 0.22 * h.age);
    });
    steam.count = k;
    steam.u.uBall.value.set(C.x, 4.5, C.z, lerp(19, 21, portrait));

    // Lens.
    this.fly(q);
    const reads = Math.max(...READS.map(([a, b]) => ss(a - 0.03, a, q) * (1 - ss(b, b + 0.025, q))));
    const calm = ss(0.035, 0.09, q) * (1 - ss(1.80, 1.89, q));
    const free = calm * this.hand * lerp(0.9, 0.35, reads) * (1 - 0.6 * portrait) * (1 - 0.7 * ss(1.35, 1.38, q) * (1 - ss(1.6, 1.66, q)));
    this.a.subVectors(this.look, cam.position).normalize();
    this.b.set(0, 1, 0).cross(this.a).normalize();
    cam.position.addScaledVector(this.b, -pointer.x * free + Math.sin(t * 0.31) * 0.07 * calm);
    cam.position.y += (pointer.y * free * 0.5 + Math.sin(t * 0.43) * 0.05) * calm;
    const h = ocean.wave(cam.position.x, cam.position.z) + waves.height(cam.position.x, cam.position.z);
    if (q <= 0.035) cam.position.set(0, 0.42 + ocean.wave(0, 0), 0);
    else {
      cam.position.y += h * (1 - ss(0.8, 3, cam.position.y));
      cam.position.y = Math.max(cam.position.y, h + 0.36);
    }
    // At both ends the lens looks level whatever the wave does.
    this.look.y += q < 0.17 ? (cam.position.y - 0.42) * (1 - ss(0.035, 0.12, q)) : (cam.position.y - 0.42) * ss(1.76, 1.90, q);
    cam.position.z += Math.sin(time * 0.23) * 0.15 * (1 - calm);
    cam.up.set(0, 1, 0);
    cam.lookAt(this.look);
    if (q <= 0.035 || q >= 1.90) cam.rotation.set(0, 0, 0);
    if (this.flips && p < 1 / 6) cam.rotateZ(flipAngle(p * 6) - Math.PI);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    u.uInv.value.copy(cam.projectionMatrixInverse);
    u.uCam.value.copy(cam.matrixWorld);
    u.uPV.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    u.uPx.value = (2 * Math.tan((cam.fov * RAD) / 2)) / Math.max(1, this.size.copy(this.ctx.size).y);
  }

  prerender() {
    const { renderer: r, tier, size } = this.ctx;
    const cam = this.camera;
    this.ocean.pass(r);
    if (this.sea.visible) this.waves.pass(r, this.ocean.time);
    // The stones upside down, for the water.
    if (this.stones.mesh.visible) {
      const k = tier === "low" ? 0.33 : 0.5;
      const [w, h] = [Math.max(2, Math.round(size.x * k)), Math.max(2, Math.round(size.y * k))];
      if (this.image.width !== w || this.image.height !== h) this.image.setSize(w, h);
      const all = [this.stones.mesh, this.stones.core, this.spill.threads, this.words];
      this.below.add(...all);
      this.u.uFlip.value = -1;
      r.setClearColor(0, 0);
      r.setRenderTarget(this.image);
      r.clear();
      r.render(this.below, cam);
      this.u.uFlip.value = 1;
      this.scene.add(...all);
    }
    this.steam.pass(r, cam, size.x, size.y);
    r.setRenderTarget(null);
  }

  dispose() {
    this.old.geometry.dispose();
    this.words.geometry.dispose();
    for (const m of [this.old, this.sea, this.words]) m.material.dispose();
    for (const o of [...this.prints, this.image, this.stones, this.spill, this.steam, this.waves, this.u.tN.value]) o.dispose();
  }
}
