/**
 * First half of the Tech Stack: a drop of black magnetic liquid over the sea. The visitor's hand is the magnet. Ball,
 * needles, a cloud of nine balls, a column that stands in the sea, a ring; then it flies on over the visitor and goes
 * under far ahead, and its wave wakes the giant (chapters/tale.ts). Lengths in metres.
 */
import {
  BufferGeometry, CustomBlending, DoubleSide, Euler, Float32BufferAttribute, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, OneFactor, OneMinusSrcAlphaFactor, PerspectiveCamera, Quaternion, RGFormat, Scene, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget, ZeroFactor,
} from "three";
import { BALL, type Liquid, LIQUID, MANY, NAMES, thick, VIEW } from "../liquid";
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
/** Width of the field that a name has on its own ball. */
const CELL = 2.8;
/** Middle of the cloud, and of the column, above the place of the resting ball. */
const HIGH = [-0.75, 5.0];
/** Between these two places in the story the ball is all under water, and there it becomes nine. */
const UNDER = 0.622;
const TOWER = 2.85;
/** The ring at its widest. */
const RING = 4.3;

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
  private view: Mesh<BufferGeometry, ShaderMaterial>;
  private names: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private prints: WebGLRenderTarget[];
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
  /** Turned by the visitor: angles and speeds, round the upright and the level axis. */
  readonly spin = { y: 0, vy: 0, x: 0, vx: 0 };
  /** The ring opens lying flat, like a halo, and swings upright on a spring. */
  private tip = { a: 0, v: 0 };
  private was = { x: 0, y: 0, down: false };
  private e = new Euler();
  private back = new Quaternion();
  private pace = Array.from({ length: MANY }, () => new Vector3());
  /** 0 one ball, 1 nine, 2 a column, 3 one ball. */
  way = 0;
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
    this.view = new Mesh(tri, new ShaderMaterial({
      depthTest: false, depthWrite: false, uniforms: this.u,
      vertexShader: "varying vec3 vd; uniform mat4 uInv,uCam; void main(){ vec4 q=uInv*vec4(position.xy,1.,1.); vd=(uCam*vec4(q.xyz/q.w,0.)).xyz; gl_Position=vec4(position.xy,1.,1.); }",
      fragmentShader: `varying vec3 vd; uniform float uPx; ${NOISE}${SEA}${SKY}${LIQUID(low)}${air(low)}${VIEW} void main(){ gl_FragColor=vec4(max(view(normalize(vd)),0.),1.); }`,
    }));
    this.view.frustumCulled = false;
    this.scene.add(this.view);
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
    const n2 = new Vector3(0.64, 0.06, 0.77).normalize();
    return [
      { at: n1.clone().multiplyScalar(BALL), n: n1, wide: 4.5 },
      { at: n2.clone().multiplyScalar(BALL), n: n2, wide: 4.0 },
      { at: new Vector3(), n: new Vector3(0, 0, 1), wide: 3 * CELL },
      { at: new Vector3(0, 2.4, 1.93), n: new Vector3(0, 0, 1), wide: 3.1 },
      { at: new Vector3(-RING, 0, r), n: new Vector3(0, 0, 1), wide: 2.75 },
    ];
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
    const lift = [0, 0, HIGH[tall], TOWER, LIFT];
    const before = (i: number, d: number, s = 0, up = 0) => c(0, lift[i], 0).add(P[i].at).addScaledVector(P[i].n, d).add(this.a.set(P[i].n.z, 0, -P[i].n.x).multiplyScalar(s)).add(this.b.set(0, up, 0));
    const mid = (i: number) => c(0, lift[i], 0).add(P[i].at);
    const [d1, d2, d3] = [this.fit(4.5, 0.70, 0.94), this.fit(4.0, 0.66, 0.92), this.fit(2.75, 0.66, 0.92)];
    // The whole cloud in the picture; the column as wide as its names need.
    const half = Math.tan((this.camera.fov * RAD) / 2);
    const [cw, ch] = tall ? [4.2, 11] : [9.9, 6.9];
    const far = Math.max(ch / half / 0.96, cw / (half * this.camera.aspect) / 0.96) + 1.2;
    this.far = far;
    const near = this.fit(3.1, 0.62, 0.90);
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
      // Close over the needles, round to the other side.
      { p: 0.432, at: c(3.1, -0.9, 5.2), to: c(3.4, 0.3, 0.6) },
      { p: READS[1][0], at: before(1, d2), to: mid(1), still: true },
      { p: READS[1][1], at: before(1, d2 * 0.94, -0.35), to: mid(1), still: true },
      // Back, as it goes under and nine come up instead; slowly along them; then up along the column.
      { p: 0.615, at: c(lerp(6.5, 1.5, portrait), -2.6, far * 0.66), to: c(0, -4.2, 0) },
      { p: 0.67, at: c(lerp(3.6, 0.8, portrait), -3.5, far * 0.85), to: c(0, lerp(-2.9, 0, portrait), 0) },
      // Low over the water, so that it shows them all a second time.
      { p: READS[2][0], at: c(-0.7, -3.3, far), to: c(0, lerp(-3.0, 1.5, portrait), 0), still: true },
      { p: READS[2][1], at: c(0.9, -3.3, far * 0.96), to: c(0, lerp(-3.0, 1.5, portrait), 0), still: true },
      { p: 0.895, at: c(lerp(11, 3, portrait), -4.0, lerp(29, 33, portrait)), to: c(lerp(-1.5, 0, portrait), lerp(3.2, 3.0, portrait), 0) },
      { p: 0.93, at: c(lerp(6.5, 2, portrait), -2.0, lerp(15, 18, portrait)), to: c(0, 3.6, 0) },
      { p: READS[3][0], at: before(3, near), to: mid(3), still: true },
      { p: READS[3][1], at: before(3, near * 0.96, 0, 0.12), to: mid(3), still: true },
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
    const { spin, tip, was } = this;
    const may = ss(0.06, 0.12, q) * (1 - ss(1.35, 1.38, q));
    // A column stands upright: it only turns.
    const stiff = 1 - 0.94 * ss(0.82, 0.88, q) * (1 - ss(1.04, 1.08, q));
    const drag = pointer.down && was.down && pointer.active > 0 && may > 0.5 && !first;
    const [dx, dy] = drag ? [pointer.x - was.x, pointer.y - was.y] : [0, 0];
    was.x = pointer.x;
    was.y = pointer.y;
    was.down = pointer.down;
    if (first) Object.assign(spin, { y: 0, vy: 0, x: 0, vx: 0 });
    const flat = 1.45 * ss(1.075, 1.095, q) * (1 - ss(1.16, 1.21, q));
    if (first) Object.assign(tip, { a: flat, v: 0 });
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
      tip.v += (26 * (flat - tip.a) - 6.2 * tip.v) * d;
      tip.a += tip.v * d;
    }
    this.liquid.turn.setFromEuler(this.e.set(-tip.a + spin.x * stiff, spin.y, 0, "XYZ"));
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

    // Ball to ring, never less or more liquid. It overshoots a little, as heavy liquid does.
    this.ring = RING * ss(1.085, 1.195, q) * (1 - ss(1.462, 1.545, q));
    // Flat it hovers low over its own image; standing up it needs height.
    let lift = LIFT * ss(1.16, 1.22, q) - 1.6 * ss(1.095, 1.155, q) * (1 - ss(1.16, 1.22, q));
    lift += (q < UNDER ? -10.6 * ss(0.553, UNDER, q) : HIGH[tall]) * (1 - ss(0.81, 0.88, q)) + TOWER * ss(0.81, 0.88, q) * (1 - ss(1.03, 1.085, q));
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
    // One ball, nine, a column, one ball. A strong pull draws the nine together.
    const wide = (q < UNDER ? 0 : 1) + clamp((q - 0.815) / 0.095) + clamp((q - 1.03) / 0.052);
    const rise = clamp((q - UNDER) / 0.108);
    const loose = ss(0.8, 1, rise) * (1 - ss(1, 1.15, wide));
    this.way = wide - 0.09 * push * loose * (wide > 1 ? 0 : 1);
    this.twist(dt, q, first);
    const stir = awake * (0.16 + 0.10 * Math.sin(t * 0.8) + 0.75 * push + 0.55 * ss(1.09, 1.14, q) * (1 - ss(1.22, 1.28, q)) + 0.5 * ss(0.85, 0.90, q) * (1 - ss(1.04, 1.09, q)) + 0.2 * Math.min(1, Math.abs(this.spin.vy) * 0.3)) + 0.9 * ss(0.565, 0.59, q) * (1 - ss(0.60, 0.66, q)) + 0.9 * ss(1.71, 1.74, q) * (1 - ss(1.80, 1.86, q));
    liquid.settle(portrait);
    this.write();
    this.gather(dt, loose, first);
    liquid.step(dt, portrait, {
      ring: this.ring, way: this.way, lift, x: (this.dive.x - liquid.home.x) * fly, z: (this.dive.z - liquid.home.z) * fly,
      kick: ((pointer.active ? pointer.vy * 0.05 : 0) * (1 - ss(0.5, 0.6, q)) - push * 0.35) * awake, stir, calm: ss(0.04, 0.15, q) * (1 - ss(1.72, 1.90, q)),
      rise, free: Math.max(ss(0.553, 0.565, q) * (1 - ss(0.70, 0.735, q)), ss(0.80, 0.84, q) * (1 - ss(1.05, 1.085, q)), ss(1.66, 1.69, q)), quiet: 1 - ss(1.84, LAST - 0.02, q),
    });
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
      liquid.touch(cam.position, this.b, this.want.at, this.want.n);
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
    const ball = (1 - ss(0.1, 1.2, this.ring)) * (this.way > 0 && this.way < 3 ? 0 : 1);
    liquid.magnet(this.look, this.n, Math.max(0, P.a) * (1 - ss(0.05, 0.7, push) * ball) * (1 - ss(0.565, 0.59, q) * (1 - ss(0.81, 0.83, q))), 1.3 + 1.9 * push * (1 - ball), 2.2 + 4.8 * push * (1 - ball));
    const pages = this.pages();
    // Needles go in before it bursts.
    const crown = ss(0.40, 0.46, q) * (1 - ss(0.558, 0.594, q));
    const whole = 1 - ss(0.565, 0.594, q) * (1 - ss(1.083, 1.10, q));
    liquid.field(pages[1].n, Math.max(crown * 0.72, push * 0.98 * awake * ball * whole));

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
    const from = on === 0 ? 0.24 : on === 3 ? a - 0.035 : a - 0.05;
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
    this.ocean.pass(this.ctx.renderer);
  }

  dispose() {
    this.view.geometry.dispose();
    this.view.material.dispose();
    this.names.geometry.dispose();
    this.names.material.dispose();
    for (const o of this.prints) o.dispose();
  }
}

/** The ring needs more room over the water than the ball. */
const LIFT = 1.9;
