/**
 * First half of the Tech Stack: the heart of the giant. A drop of black liquid over the sea begins to beat, fire in its
 * depth. Veins grow out of it round the visitor, nine drops hang on them; it swells, opens, and the lens goes in; it
 * opens into a ring one flies through; then it flies on over the visitor and goes under far ahead, beats on in the dark
 * water, and its wave wakes the giant (chapters/tale.ts). Lengths in metres.
 */
import {
  BufferGeometry, CustomBlending, DoubleSide, Euler, Float32BufferAttribute, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Matrix4, NearestFilter, Mesh, OneFactor, OneMinusSrcAlphaFactor, PerspectiveCamera, Quaternion, RGFormat, Scene, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget, ZeroFactor,
} from "three";
import { BALL, LEAD, type Liquid, LIQUID, MANY, NAMES, SCOUT, thick, VIEW } from "../liquid";
import { air, NOISE, type Ocean, SEA, SKY } from "../ocean";
import { inscribe, type SkillSet } from "../slabs";
import type { Chapter, Ctx } from "../types";
import { GRADE } from "../post";
import { clamp, damp, flipAngle, lerp, ss } from "../util";

const RAD = Math.PI / 180;
/** Groups told so far (places in the list of the stack), and the part of the story, in sixths, in which each is read. */
export const TOLD = [0, 3, 2, 4, 1];
export const READS = [[0.31, 0.38], [0.485, 0.55], [0.735, 0.80], [0.96, 1.02], [1.295, 1.35]] as const;
/** Here nothing is left of it: the lens looks level over the open sea. */
export const LAST = 1.94;
/** Width of the field that a name has on its own drop. */
const CELL = 2.55;
/** Middle of the hanging drops above the place of the resting ball; and of the heart while one is inside. */
const HIGH = [0.65, 2.6];
const INSIDE = 0.6;
/** Radius of the heart among its veins, with the drops, and when it opens; and of the chamber. */
const AMONG = 3.3;
const SMALL = [1.95, 1.4];
const GREAT = 4.2;
const CHAMBER = 3.3;
/** The ring at its widest. */
const RING = 4.3;

/** A ray for every pixel. */
const WAY_IN = "varying vec3 vd; varying vec2 vLead; uniform mat4 uInv,uCam; void main(){ vLead=position.xy*.5+.5; vec4 q=uInv*vec4(position.xy,1.,1.); vd=(uCam*vec4(q.xyz/q.w,0.)).xyz; gl_Position=vec4(position.xy,1.,1.); }";

type Key = { p: number; at: Vector3; to: Vector3; still?: boolean };

export class BlackDrop implements Chapter {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(38, 1, 0.06, 1200);
  readonly overlay = new Scene();
  readonly fov = 38;
  /** One shader fills the whole picture: no edges of triangles to be smoothed. */
  readonly flat = true;
  held = false;
  /** Followed scroll position, in sixths. */
  q = 0;
  group = -1;
  readonly glow = new Float32Array(TOLD.length);
  bursts = 0;
  power = 0;
  ring = 0;
  /** Where the magnet pulls. */
  readonly pole = new Vector3();
  readonly u;
  /** Ball and ring, veins, the open heart: only one is drawn. */
  private views: Mesh<BufferGeometry, ShaderMaterial>[];
  private names: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private prints: WebGLRenderTarget[];
  /** Goes ahead of the picture with the veins (see SCOUT). */
  private scout = new Scene();
  private lead: WebGLRenderTarget;
  readonly also: Scene[];
  private keys: Key[] = [];
  private shape = -1;
  /** Metres from which the whole cloud is read. */
  private far = 20;
  private hand = 0;
  private fresh = true;
  private want = { at: new Vector3(), n: new Vector3(0, 0, 1) };
  private n = new Vector3(0, 0, 1);
  private pv = new Vector3();
  private pull = { a: 0, v: 0 };
  /** Metres between the visitor's hand and the skin. */
  private gap = 9;
  private cave = [0, 0, 0, 0];
  /** Turned by the visitor: angles and speeds, round the upright and the level axis. */
  readonly spin = { y: 0, vy: 0, x: 0, vx: 0 };
  private was = { x: 0, y: 0, down: false };
  private e = new Euler();
  private back = new Quaternion();
  private pace = Array.from({ length: MANY }, () => new Vector3());
  /** How far it left the hand cold: 1 the visitor's hand is at the heart, which then beats faster. */
  near = 0;
  private told = new Float32Array(TOLD.length);
  private a = new Vector3();
  private b = new Vector3();
  private look = new Vector3();
  private size = new Vector2();
  /** Where it goes under, and where the lens is by then. */
  private dive = new Vector3();
  readonly out = new Vector3();

  constructor(private ctx: Ctx, private ocean: Ocean, readonly liquid: Liquid, private groups: SkillSet[], private flips: boolean) {
    const low = ctx.tier === "low";
    const N = 1024;
    this.prints = TOLD.map(() => new WebGLRenderTarget(N, N, { type: HalfFloatType, format: RGFormat, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, anisotropy: low ? 4 : 8 }));
    this.u = { ...ocean.u, ...liquid.s, uEye: { value: this.camera.position }, uInv: { value: new Matrix4() }, uCam: { value: new Matrix4() } };
    const tri = new BufferGeometry();
    tri.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.views = (["ball", "veins", "hollow"] as const).map((kind) => new Mesh(tri, new ShaderMaterial({
      depthTest: false, depthWrite: false, uniforms: this.u,
      vertexShader: WAY_IN,
      fragmentShader: `varying vec3 vd; uniform float uPx; ${NOISE}${SEA}${SKY}${LIQUID(low, kind)}${air(low)}${VIEW} void main(){ gl_FragColor=vec4(max(view(normalize(vd)),0.),1.); }`,
    })));
    for (const v of this.views) v.frustumCulled = false;
    this.scene.add(...this.views);
    this.lead = new WebGLRenderTarget(16, LEAD, { type: HalfFloatType, format: RGFormat, depthBuffer: false, minFilter: NearestFilter, magFilter: NearestFilter });
    this.u.tLead.value = this.lead.texture;
    this.scout.add(new Mesh(tri, new ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { ...this.u, tLead: { value: null } }, vertexShader: WAY_IN, fragmentShader: SCOUT })));
    this.scout.children[0].frustumCulled = false;
    this.also = [this.scout];
    // Nine sheets, one for each ball; a whole page needs only the first.
    const n = 26;
    const sheet = new InstancedBufferGeometry();
    const at = new Float32Array((n + 1) ** 2 * 3);
    const index: number[] = [];
    for (let y = 0; y <= n; y++)
      for (let x = 0; x <= n; x++) {
        const i = y * (n + 1) + x;
        at.set([x / n - 0.5, y / n - 0.5, 0], i * 3);
        if (x < n && y < n) index.push(i, i + 1, i + n + 1, i + 1, i + n + 2, i + n + 1);
      }
    sheet.setAttribute("position", new Float32BufferAttribute(at, 3));
    sheet.setAttribute("aCell", new InstancedBufferAttribute(Float32Array.from({ length: MANY }, (_, i) => i), 1));
    sheet.setIndex(index);
    sheet.instanceCount = MANY;
    const names = new Mesh(sheet, new ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, side: DoubleSide, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
      uniforms: { ...this.u, uView: { value: new Vector2(1, 1) }, uAspect: { value: 1 }, ...GRADE }, vertexShader: NAMES.vertex, fragmentShader: NAMES.fragment,
    }));
    names.frustumCulled = false;
    this.names = names;
    this.overlay.add(names);
  }

  print(i: number) {
    if (TOLD[i] !== undefined) inscribe(this.ctx.renderer, this.groups[TOLD[i]], this.prints[i], i === 2);
  }

  press() {
    this.held = true;
    return true;
  }
  release() {
    this.held = false;
  }
  /** How freely it turns under the hand just now. */
  private loose = 0;
  grip() {
    return this.loose > 0.3 && (this.held || this.gap < 0.12) ? "turn" : null;
  }
  enter() {
    this.held = false;
    this.fresh = true;
  }

  /** Where the lens is when nothing is left of the drop. */
  end() {
    const { portrait } = this.ctx;
    this.liquid.settle(portrait);
    this.write();
    return this.out;
  }

  /** Distance from which a page s metres wide fills the given share of the picture. */
  private fit(s: number, tall: number, wide: number) {
    const half = Math.tan((this.camera.fov * RAD) / 2);
    return Math.max((0.84 * s) / (2 * half * tall), (0.86 * s) / (2 * half * this.camera.aspect * wide));
  }

  /** Pages: middle relative to the drop, direction, width. */
  private pages() {
    const { portrait } = this.ctx;
    const r = thick(RING);
    const n1 = new Vector3(lerp(-0.10, 0, portrait), -0.30, 1).normalize();
    const n2 = new Vector3(lerp(0.24, 0, portrait), -0.02, 1).normalize();
    // On the far wall of the chamber, as wide as the lens can see from the mouth.
    const back = this.inside() + CHAMBER;
    return [
      { at: n1.clone().multiplyScalar(BALL), n: n1, wide: 4.5 },
      { at: n2.clone().multiplyScalar(AMONG), n: n2, wide: lerp(3.5, 3.1, portrait) },
      { at: new Vector3(), n: new Vector3(0, 0, 1), wide: 3 * CELL },
      { at: new Vector3(0, 0, -CHAMBER), n: new Vector3(0, 0, 1), wide: Math.min(3.4, back / this.fit(1, 0.62, 0.90)) },
      { at: new Vector3(-RING, 0, r), n: new Vector3(0, 0, 1), wide: 2.75 },
    ];
  }

  /** Where the lens stands in the chamber, before its middle. */
  private inside() {
    return lerp(2.5, 4.4, this.ctx.portrait);
  }

  private write() {
    const { portrait } = this.ctx;
    const id = this.camera.aspect + portrait * 100 + this.camera.fov;
    if (id === this.shape) return;
    this.shape = id;
    const C = this.liquid.home;
    const P = this.pages();
    const c = (x: number, y: number, z: number) => new Vector3(C.x + x, C.y + y, C.z + z);
    const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
    /** Before a page, d metres away, s metres aside. */
    const tall = portrait > 0.5 ? 1 : 0;
    const lift = [0, 0, HIGH[tall], INSIDE, LIFT];
    const before = (i: number, d: number, s = 0, up = 0) => c(0, lift[i], 0).add(P[i].at).addScaledVector(P[i].n, d).add(this.a.set(P[i].n.z, 0, -P[i].n.x).multiplyScalar(s)).add(this.b.set(0, up, 0));
    const mid = (i: number) => c(0, lift[i], 0).add(P[i].at);
    const [d1, d2, d3] = [this.fit(4.5, 0.70, 0.94), this.fit(lerp(3.5, 3.1, portrait), 0.60, 0.88), this.fit(2.75, 0.66, 0.92)];
    // The whole cloud in the picture; the column as wide as its names need.
    const half = Math.tan((this.camera.fov * RAD) / 2);
    const [cw, ch] = tall ? [4.0, 9.6] : [10.1, 7.0];
    const far = Math.max(ch / half / 0.96, cw / (half * this.camera.aspect) / 0.96) + 1.2;
    this.far = far;
    const E = this.out.set(C.x + lerp(1.2, 0, portrait), 0, C.z - 38);
    this.dive.set(E.x + lerp(8.8, 0.3, portrait), 0, E.z - lerp(38, 44, portrait));
    const one = before(0, d1);
    one.y = Math.max(one.y, 0.95);
    this.keys = [
      { p: 0, at: v(0, 0.42, 0), to: v(0, 0.42, -26), still: true },
      { p: 0.035, at: v(0, 0.42, 0), to: v(0, 0.42, -26), still: true },
      { p: 0.17, at: v(lerp(-0.6, 0, portrait), 1.3, lerp(1.5, 3, portrait)), to: v(C.x + lerp(-3.2, 0, portrait), lerp(0.7, 0.2, portrait), C.z) },
      { p: READS[0][0], at: one, to: mid(0), still: true },
      { p: READS[0][1], at: one.clone().lerp(mid(0), 0.05), to: mid(0), still: true },
      // The veins grow past on all sides. Up between them, and down along one to the heart.
      { p: 0.437, at: c(lerp(5.0, 1.6, portrait), lerp(2.0, 2.4, portrait), 18.5), to: c(-0.8, 0, 3) },
      { p: READS[1][0], at: before(1, d2), to: mid(1), still: true },
      { p: READS[1][1], at: before(1, d2 * 0.94, -0.35), to: mid(1), still: true },
      // Back between them, as they swing in and drops ripen at their ends.
      { p: 0.625, at: c(lerp(-1.6, -0.3, portrait), lerp(-0.9, -0.4, portrait), far * 0.74), to: c(0, lerp(0.4, 1.4, portrait), 0) },
      { p: READS[2][0], at: c(-0.7, lerp(-2.4, -1.0, portrait), far), to: c(0, lerp(-0.5, HIGH[1], portrait), 0), still: true },
      { p: READS[2][1], at: c(0.9, lerp(-2.4, -1.0, portrait), far * 0.96), to: c(0, lerp(-0.5, HIGH[1], portrait), 0), still: true },
      // It draws everything in and swells; a mouth opens and one is inside.
      { p: 0.885, at: c(lerp(4.6, 1.2, portrait), -1.4, lerp(15.5, 21, portrait)), to: c(0, INSIDE, 0) },
      { p: 0.925, at: c(0.7, INSIDE - 0.1, 8.4), to: c(0, INSIDE, -1.5) },
      { p: READS[3][0], at: c(0, INSIDE, this.inside()), to: mid(3), still: true },
      { p: READS[3][1], at: c(0.25, INSIDE + 0.1, this.inside() - 0.3), to: mid(3), still: true },
      { p: 1.075, at: c(-0.3, INSIDE - 0.3, 9), to: c(0, INSIDE, -4) },
      { p: 1.145, at: v(C.x + lerp(3.5, 0.8, portrait), 1.5, C.z + lerp(27, 34, portrait)), to: v(C.x, 1.6, C.z) },
      { p: 1.22, at: v(C.x + lerp(-1.5, -0.4, portrait), 1.35, C.z + lerp(35, 36, portrait)), to: v(C.x, lerp(2.2, 1.6, portrait), C.z) },
      { p: READS[4][0], at: before(4, d3), to: mid(4), still: true },
      { p: READS[4][1], at: before(4, d3 * 0.95), to: mid(4), still: true },
      { p: 1.398, at: c(-0.5, LIFT - 0.5, 4.6), to: c(1.2, LIFT - 0.8, -10) },
      { p: 1.452, at: c(0, LIFT - 0.4, -0.6), to: c(3.2, LIFT - 1.2, -14) },
      // Out over the open sea; it follows, passes overhead and goes under.
      { p: 1.54, at: c(0.6, LIFT - 4.2, -13), to: c(3.2, LIFT - 0.6, -42) },
      { p: 1.64, at: v(lerp(C.x, E.x, 0.7), 1.9, E.z + 12), to: v(lerp(E.x, this.dive.x, 0.45), 5.2, E.z - 26) },
      { p: 1.74, at: v(E.x, 1.25, E.z + 3), to: v(lerp(E.x, this.dive.x, 0.35), 2.2, E.z - 26) },
      { p: 1.90, at: v(E.x, 0.42, E.z), to: v(E.x, 0.42, E.z - 26), still: true },
      { p: LAST + 1, at: v(E.x, 0.42, E.z), to: v(E.x, 0.42, E.z - 26), still: true },
    ];
  }

  private fly(q: number) {
    const { keys, camera: cam } = this;
    let i = 0;
    while (i < keys.length - 2 && q >= keys[i + 1].p) i++;
    const [A, B] = [keys[i], keys[i + 1]];
    const h = B.p - A.p;
    const t = Math.min(1, Math.max(0, (q - A.p) / h));
    const [t2, t3] = [t * t, t * t * t];
    const [h00, h10, h01, h11] = [2 * t3 - 3 * t2 + 1, t3 - 2 * t2 + t, 3 * t2 - 2 * t3, t3 - t2];
    const slope = (j: number, g: (k: Key) => number) => (keys[j].still || j === 0 || j === keys.length - 1 ? 0 : ((g(keys[j + 1]) - g(keys[j - 1])) / (keys[j + 1].p - keys[j - 1].p)) * h);
    const mix = (g: (k: Key) => number) => h00 * g(A) + h10 * slope(i, g) + h01 * g(B) + h11 * slope(i + 1, g);
    cam.position.set(mix((k) => k.at.x), mix((k) => k.at.y), mix((k) => k.at.z));
    this.look.set(mix((k) => k.to.x), mix((k) => k.to.y), mix((k) => k.to.z));
  }

  /** Drag turns the drop, it swings on by its own weight and comes back so that the names face the visitor. */
  private twist(dt: number, q: number, first: boolean) {
    const { pointer, portrait } = this.ctx;
    const { spin, was } = this;
    const may = ss(0.06, 0.12, q) * (1 - ss(1.35, 1.38, q));
    // Among the veins, and in the chamber, one turns it only a little: nothing may sweep through the lens.
    const loose = Math.max(1 - ss(0.37, 0.41, q), 0.55 * ss(0.69, 0.735, q) * (1 - ss(0.80, 0.84, q)), ss(1.16, 1.22, q), 0.07 * (1 - ss(0.88, 0.91, q)));
    this.loose = may * loose;
    const drag = pointer.down && was.down && pointer.active > 0 && may > 0.5 && !first;
    const [dx, dy] = drag ? [pointer.x - was.x, pointer.y - was.y] : [0, 0];
    was.x = pointer.x;
    was.y = pointer.y;
    was.down = pointer.down;
    if (first) Object.assign(spin, { y: 0, vy: 0, x: 0, vx: 0 });
    if (drag && dt > 0) {
      const g = lerp(2.6, 2.1, portrait);
      spin.vy = lerp(spin.vy, Math.max(-7, Math.min(7, (dx * g) / dt)), 1 - Math.exp(-dt * 14));
      spin.vx = lerp(spin.vx, Math.max(-4, Math.min(4, (-dy * 1.2) / dt)), 1 - Math.exp(-dt * 14));
    }
    const whole = 2 * Math.PI * Math.round(spin.y / (2 * Math.PI));
    const pull = (pointer.down && Math.hypot(spin.vx, spin.vy) > 0.15 ? 0.25 : 2.6) + 60 * (1 - may);
    const loss = (pointer.down ? 1.4 : 1.7) + 14 * (1 - may);
    for (let left = Math.min(dt, 0.05); left > 1e-6; left -= 1 / 120) {
      const d = Math.min(left, 1 / 120);
      spin.vy += (pull * (whole - spin.y) - loss * spin.vy) * d;
      spin.y += spin.vy * d;
      spin.vx += ((pull + 1.5) * -spin.x - (loss + 0.6) * spin.vx) * d;
      spin.x = Math.max(-1.1, Math.min(1.1, spin.x + spin.vx * d));
    }
    this.liquid.turn.setFromEuler(this.e.set(spin.x * loose, spin.y * loose, 0, "XYZ"));
  }

  /** p: how far the story has come, in sixths of its first screens; 0 … LAST. */
  update(p: number, dt: number, time: number) {
    const { u, camera: cam, ocean, liquid } = this;
    const { pointer, portrait } = this.ctx;
    const first = this.fresh;
    this.fresh = false;
    const near = (a: number, b: number, k: number) => (first ? b : damp(a, b, k, dt));
    this.q = near(this.q, p, 9);
    if (Math.abs(this.q - p) < 1e-5) this.q = p;
    const q = this.q;
    const tall = portrait > 0.5 ? 1 : 0;
    const t = ocean.advance(dt);
    ocean.light(portrait);
    this.hand = damp(this.hand, pointer.touch ? (pointer.down ? 1 : 0) : pointer.active, 2.4, dt);
    const awake = ss(0.045, 0.13, q) * (1 - ss(1.6, 1.69, q));

    // The heart: it gives itself to the veins, gathers again, opens, and is a ring. Always one body, nothing is swapped.
    const drops = ss(0.655, 0.735, q) * (1 - ss(0.803, 0.855, q));
    const grow = ss(0.385, 0.485, q) * (1 - ss(0.808, 0.876, q));
    const hang = ss(0.575, 0.71, q);
    const heart = q > 1.25 ? BALL : lerp(lerp(lerp(BALL, AMONG, ss(0.39, 0.46, q)), SMALL[tall], ss(0.60, 0.70, q)), GREAT, ss(0.80, 0.89, q));
    const open = 1.45 * ss(1.09, 1.17, q);
    const whole = ss(1.10, 1.20, q);
    const hollow = q >= 0.876 && whole < 1;
    this.cave[0] = hollow ? Math.max(0.001, CHAMBER * ss(0.885, 0.925, q)) : 0;
    this.cave[1] = lerp(-1.2, 2.2, ss(0.893, 0.925, q)) + open;
    this.cave[2] = lerp(-1.2, 2.2, ss(1.03, 1.10, q)) + open;
    this.cave[3] = whole;
    this.ring = RING * ss(1.05, 1.09, q) * (1 - ss(1.462, 1.545, q));
    let lift = lerp(lerp(HIGH[tall] * ss(0.585, 0.70, q), INSIDE, ss(0.80, 0.89, q)), LIFT, ss(1.05, 1.17, q));
    // Up and over the visitor in a wide arc, then under: heavy, without haste.
    const fly = ss(1.515, 1.71, q);
    const sink = clamp((q - 1.69) / 0.12);
    lift += 4.4 * 4 * fly * (1 - fly) - 1.9 * fly - 12 * sink * sink * (3 - 2 * sink);
    const can = q > 0.06 && q < 1.56;
    if (this.held && can && this.power < 0.02) {
      this.bursts++;
      this.ctx.emit("impact", 0.7);
    }
    this.power = near(this.power, this.held && can ? 1 : 0, this.held ? 4.2 : 2.2);
    if (this.power < 0.004) this.power = 0;
    const push = this.power;
    const loose = ss(0.70, 0.735, q) * (1 - ss(0.795, 0.82, q));
    // It feels the hand: the nearer, the faster it beats.
    this.near = near(this.near, this.hand * Math.exp(-this.gap / 1.6), 2);
    const life = ss(0.045, 0.15, q) * (1 - 0.35 * ss(1.12, 1.2, q)) * (1 - ss(1.88, 1.925, q));
    this.twist(dt, q, first);
    const stir = awake * (0.10 + 0.06 * Math.sin(t * 0.8) + 0.5 * push + 0.2 * Math.min(1, Math.abs(this.spin.vy) * 0.3)) + 0.9 * ss(1.71, 1.74, q) * (1 - ss(1.80, 1.86, q));
    liquid.settle(portrait);
    this.write();
    this.gather(dt, loose, first);
    liquid.step(dt, portrait, {
      ring: this.ring, heart, lift, grow, hang, drops: drops * (1.42 + 0.12 * push), cave: hollow ? this.cave : undefined, life, quick: 1 + 0.75 * this.near + 0.9 * push, x: (this.dive.x - liquid.home.x) * fly, z: (this.dive.z - liquid.home.z) * fly,
      kick: ((pointer.active ? pointer.vy * 0.05 : 0) * (1 - ss(0.38, 0.42, q)) - push * 0.35 * (1 - ss(0.38, 0.42, q))) * awake, stir, calm: ss(0.04, 0.15, q) * (1 - ss(1.72, 1.90, q)),
      free: ss(1.66, 1.69, q), quiet: 1 - ss(1.84, LAST - 0.02, q),
    });
    // Gone under, it beats on: its light comes up through the water, until it is too deep.
    const sunk = liquid.s.uC.value;
    liquid.s.uSunk.value.set(sunk.x, Math.max(sunk.y, -5.5), sunk.z, (0.35 + 1.1 * liquid.thump) * ss(1.70, 1.76, q) * (1 - ss(1.86, 1.925, q)));
    const kind = liquid.s.uMany.value ? 1 : hollow ? 2 : 0;
    this.views.forEach((v, i) => (v.visible = i === kind));
    // The great wave starts when it touches the sea and runs out under the visitor.
    const run = clamp((q - 1.715) / 0.19);
    liquid.s.uRun.value.set(this.dive.x, this.dive.z, 72 * run, 0.42 * ss(0, 0.12, run) * (1 - ss(0.72, 1, run)));

    // Lens.
    this.fly(q);
    this.group = READS.findIndex(([a, b]) => q >= a - 0.014 && q <= b + 0.014);
    const reads = Math.max(...READS.map(([a, b]) => ss(a - 0.03, a, q) * (1 - ss(b, b + 0.025, q))));
    const calm = ss(0.035, 0.09, q) * (1 - ss(1.82, 1.90, q));
    const free = calm * this.hand * lerp(0.9, 0.35, reads) * (1 - 0.6 * portrait);
    this.a.subVectors(this.look, cam.position).normalize();
    this.b.set(0, 1, 0).cross(this.a).normalize();
    cam.position.addScaledVector(this.b, -pointer.x * free + Math.sin(t * 0.31) * 0.07 * calm);
    cam.position.y += (pointer.y * free * 0.5 + Math.sin(t * 0.43) * 0.05) * calm;
    const h = ocean.wave(cam.position.x, cam.position.z) + liquid.running(cam.position.x, cam.position.z);
    if (q <= 0.035) cam.position.set(0, 0.42 + ocean.wave(0, 0), 0);
    else {
      cam.position.y += h * (1 - ss(0.8, 3, cam.position.y));
      cam.position.y = Math.max(cam.position.y, h + 0.36);
    }
    // At the start the lens looks level whatever the wave does, as it did when it came up.
    this.look.y += q < 0.17 ? (cam.position.y - 0.42) * (1 - ss(0.035, 0.17, q)) : (cam.position.y - 0.42) * ss(1.74, 1.90, q);
    cam.position.z += Math.sin(time * 0.23) * 0.15 * (1 - calm);
    cam.up.set(0, 1, 0);
    cam.lookAt(this.look);
    if (q <= 0.035 || q >= 1.90) cam.rotation.set(0, 0, 0);
    if (this.flips && p < 1 / 6) cam.rotateZ(flipAngle(p * 6) - Math.PI);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();

    // The magnet: where the visitor points; alone it wanders over the side one sees.
    const C = liquid.s.uC.value;
    const own = this.hand > 0.2;
    if (own) {
      this.b.set(pointer.x, pointer.y, 0.5).unproject(cam).sub(cam.position).normalize();
      this.gap = liquid.touch(cam.position, this.b, this.want.at, this.want.n);
    } else {
      const s = this.ring > 1 ? this.ring + 1 : loose > 0.5 ? 6 : BALL * 0.62;
      this.b.set(Math.sin(t * 0.37) * s, Math.sin(t * 0.53 + 1) * s * 0.75, 0);
      this.a.set(C.x, C.y, C.z).sub(cam.position).setY(0).normalize();
      this.look.set(C.x - this.a.z * this.b.x, C.y + this.b.y, C.z + this.a.x * this.b.x).sub(cam.position).normalize();
      liquid.touch(cam.position, this.look, this.want.at, this.want.n);
    }
    // It is heavy: it comes after the hand on a critically damped spring.
    this.want.at.sub(C);
    if (first) {
      this.pole.copy(this.want.at);
      this.n.copy(this.want.n);
      this.pv.set(0, 0, 0);
    } else {
      const w = 6.5;
      for (let left = Math.min(dt, 0.05); left > 1e-6; left -= 1 / 120) {
        const d = Math.min(left, 1 / 120);
        this.a.copy(this.want.at).sub(this.pole).multiplyScalar(w * w).addScaledVector(this.pv, -2 * w);
        this.pv.addScaledVector(this.a, d);
        this.pole.addScaledVector(this.pv, d);
      }
      this.n.lerp(this.want.n, 1 - Math.exp(-dt * 6));
      if (this.n.lengthSq() < 0.01) this.n.copy(this.want.n);
    }
    const alone = 0.64 + 0.16 * Math.sin(t * 0.8);
    const pull = awake * lerp(alone, 0.88, this.hand) * (1 - 0.35 * reads * (1 - push)) + push * 0.22;
    const P = this.pull;
    if (first) P.a = pull;
    for (let left = first ? 0 : Math.min(dt, 0.05); left > 1e-6; left -= 1 / 120) {
      const d = Math.min(left, 1 / 120);
      P.v += (46 * (pull - P.a) - 7.4 * P.v) * d;
      P.a += P.v * d;
    }
    // The spring may have cut a corner through the body: put it back on the skin.
    this.a.copy(this.pole).add(C).addScaledVector(this.n, 4);
    this.b.copy(this.n).negate();
    liquid.touch(this.a, this.b, this.look, this.want.n);
    const ball = (1 - ss(0.1, 1.2, this.ring)) * (grow > 0 || hollow ? 0 : 1);
    // Needles only where the visitor's hand is, and none where nobody is. As long as it has veins or is open, light gathers there instead.
    const reach = Math.max(this.hand, push) * (1 - ss(0.355, 0.385, q) * (1 - ss(0.40, 0.43, q)) - ss(1.165, 1.197, q) * (1 - ss(1.205, 1.24, q)));
    liquid.magnet(this.look, this.n, Math.max(0, P.a) * reach * (1 - ss(0.05, 0.7, push) * ball), 1.3 + 1.9 * push * (1 - ball), 2.2 + 4.8 * push * (1 - ball));
    const pages = this.pages();
    liquid.field(pages[0].n, push * 0.98 * awake * ball);

    // Names: pressed into the skin as one comes near, smooth again behind.
    let on = 0;
    TOLD.forEach((_, i) => {
      const here = i === this.group;
      this.told[i] = here ? this.told[i] + dt : 0;
      const v = Math.max(here ? push : 0, here && this.told[i] > 0.25 && this.told[i] < 1.6 ? 0.6 : 0);
      this.glow[i] = first ? 0 : damp(this.glow[i], v, v > this.glow[i] ? 5 : 1.6, dt);
      if (this.glow[i] < 0.002) this.glow[i] = 0;
      if (q > (i ? READS[i - 1][1] + 0.032 : 0)) on = i;
    });
    const [a, b] = READS[on];
    const from = on === 0 ? 0.24 : on === 3 ? a - 0.03 : a - 0.05;
    const g = pages[on];
    liquid.page(g.at, g.n, g.wide, ss(from, a - 0.01, q) * (1 - ss(b + 0.003, b + 0.03, q)), this.glow[on], on === 2 ? 1 / this.far : 0);
    u.tText.value = this.prints[on].texture;
    this.overlay.visible = liquid.s.uText.value.y > 0.45;
    const { uView, uAspect } = this.names.material.uniforms;
    this.ctx.renderer.getDrawingBufferSize(uView.value);
    uAspect.value = cam.aspect;
    liquid.gait();
    u.uInv.value.copy(cam.projectionMatrixInverse);
    u.uCam.value.copy(cam.matrixWorld);
    u.uPx.value = (2 * Math.tan((cam.fov * RAD) / 2)) / Math.max(1, this.size.copy(this.ctx.size).y);
  }

  /** Near the hand the nine balls leave their places a little, each on a soft spring. */
  private gather(dt: number, loose: number, first: boolean) {
    const { drawn, bits, turn } = this.liquid;
    this.a.copy(this.pole).applyQuaternion(this.back.copy(turn).invert());
    drawn.forEach((d, i) => {
      this.b.copy(this.a).sub(bits[i]);
      const r = this.b.length();
      this.b.multiplyScalar((loose * this.hand * 0.85 * Math.exp(-((r / 3.4) ** 2))) / Math.max(r, 1.6));
      if (first) d.set(0, 0, 0);
      const v = this.pace[i];
      for (let left = Math.min(dt, 0.05); left > 1e-6; left -= 1 / 120) {
        const h = Math.min(left, 1 / 120);
        v.addScaledVector(this.look.copy(this.b).sub(d), 30 * h).multiplyScalar(Math.exp(-5.5 * h));
        d.addScaledVector(v, h);
      }
    });
  }

  prerender() {
    const { renderer: r } = this.ctx;
    this.ocean.pass(r);
    if (this.views[1].visible) {
      const { camera: cam, lead } = this;
      const wide = Math.max(16, Math.round(LEAD * cam.aspect));
      if (lead.width !== wide) lead.setSize(wide, LEAD);
      // Half a field, from its middle to its corner, and a little more.
      this.u.uLeadK.value = (Math.tan((cam.fov * RAD) / 2) / LEAD) * 1.6;
      r.setRenderTarget(lead);
      r.render(this.scout, cam);
      r.setRenderTarget(null);
    }
  }

  dispose() {
    this.views[0].geometry.dispose();
    for (const v of this.views) v.material.dispose();
    this.names.geometry.dispose();
    this.names.material.dispose();
    for (const o of [...this.prints, this.lead]) o.dispose();
    (this.scout.children[0] as Mesh<BufferGeometry, ShaderMaterial>).material.dispose();
  }
}

/** The ring needs more room over the water than the ball. */
const LIFT = 1.9;
