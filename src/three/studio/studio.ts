/**
 * "The Last Shot". The sky behind the tree has an edge: it is the light wall of a film studio, and everything the visitor has seen stands in its hall. The lens goes back
 * in slow motion while the lamps come on row by row, rises over the hall, passes the paper bird, the stone giant and the car, and comes down before a clapperboard as high as a door: the
 * form. Behind the credits the lamps go out again until one round lamp is left. Somebody stands before it: the photograph the page begins with.
 *
 * c: screens from where the last section comes in. Up to the credits the way of the lens follows them; then v, the clock, goes on with what the page measures.
 */
import { Color, Matrix4, Quaternion, Scene, Vector2, Vector3, Vector4, type Material, type Matrix3, type Mesh, type Object3D, type PerspectiveCamera, type Texture, type WebGLRenderer } from "three";
import { circle, LETTER } from "@/lib/circle";
import type { U } from "../drive/world";
import { glide } from "../glide";
import type { Clouds } from "../seasons/clouds";
import { Person } from "../seasons/person";
import type { Ctx } from "../types";
import { clamp, damp, lerp, ss } from "../util";
import { cones, hall, lenses, motes, SHADE, type Cone, type HallModel } from "./hall";
import { Mirror } from "./mirror";
import { Slate } from "./slate";
import { CAR, FLOOR, PLACE, ROUND } from "./space";

/** Here the lens stands before the board; from here on the credits; here all lamps are out but one; here is the end. */
export const REST = 7.35;
const CREDITS = 8.7;
const DARK = 10;
const END = 11.8;
/** The way: eye, what it looks at, roll, how wide, sharp at, how open. */
const WAY: number[][] = [
  // Slowly on towards the sun, and there it hangs for a moment. The lens is higher than the rock: the sun is never behind it.
  [0.52, -17, 0.4, 13, -19.5, 2.2, -30, 0, 40, 44, 0.4],
  // Back, back: the burning tree comes in from the right, the sun goes past under its crown, the sky gets an edge.
  [0.95, -11.4, 2.2, 28, -8, 3, -30, 0, 43, 40, 0.5],
  [1.35, -4.6, 1.2, 40.6, -1.6, 3.4, -20, 0, 45, 42, 0.6],
  [1.8, -0.7, -2.9, 53, 0, 3.6, -10, 0, 46, 52, 0.9],
  [2.35, 0.4, -4.3, 60, 0.6, 3.4, -6, 0, 47, 58, 0.8],
  // Up over everything.
  [2.95, 9, 2.6, 69, 1, 0.4, 14, -3, 54, 52, 0.5],
  [3.45, 18.6, 10.4, 70.5, -4, -3.6, 26, -5, 61, 46, 0.4],
  // Past the wing of the paper bird, and the giant looks up.
  [3.9, 17.4, 9.6, 60.6, 13, 5.6, 44, 4, 56, 9, 0.7],
  [4.35, 18.4, 7, 50.4, 31, 5.2, 35.4, 5, 47, 17, 0.9],
  [4.75, 14, 3.8, 45, 27, 3.8, 34, 2, 48, 17, 0.8],
  // A long turn over the sky, down along the floor to the car.
  [5.2, 8, 0.6, 49, 1.5, 0.2, 14, -3, 50, 26, 0.7],
  [5.65, 0, -2.2, 53, -14.5, -4.3, 44, -5, 47, 15, 0.8],
  [6.05, -8.8, -4.35, 52, -17.2, -5, 47.6, -2, 38, 8.8, 1],
  [6.4, -8.2, -4.0, 57.4, -15.4, -4.3, 45, 0, 43, 12, 0.9],
  // Back between the lamps; the board comes into the picture from the side.
  [6.8, 0.2, -3.3, 68.6, -6, -2.3, 28, 1, 41, 26, 0.7],
  [7.05, -1.4, -3.6, 75, -10, -2.7, 23, 0.4, 38, 9, 0.9],
  [REST, -3.1, -3.7, 78, -13, -2.86, 20, 0, 36, 5, 1],
  [8.1, -3.1, -3.7, 78, -13, -2.86, 20, 0, 36, 5, 1],
  // Over it, and on to the one lamp that is left.
  [8.8, 0.6, 0.1, 77, -3.4, 0.6, 24, 0, 38, 40, 0.8],
  [9.5, 0.3, 1.6, 70, -0.6, 2.4, 28, 0, 38, 42, 0.8],
  [DARK, 0, 2.6, 64, 0, 3, 30, 0, 36, 36, 0.9],
  [10.8, 0, 3, 59, 0, 3, 30, 0, 34, 20, 1],
  [END, 0, 3, 56, 0, 3, 30, 0, 34, 3, 2.4],
];
const at = glide(WAY.map((r) => r[0]), WAY.map((r) => r.slice(1)));
/** What the way needs on narrow screens: farther away where a wide thing has to be seen whole. */
const NARROW = glide([0.52, 1.35, 2.35, 3.45, 3.9, 6.8, REST, 8.1, 9.5], [[0], [6], [15], [6], [0], [0], [0], [0], [4]]);

const [UP, FRONT] = [new Vector3(0, 1, 0), new Vector3(0, 0, 1)];

export class Studio {
  readonly person: Person;
  readonly guests: Object3D[];
  w = 0;
  private hall: ReturnType<typeof hall>;
  /** The beams: they are drawn into the damp air, which knows how far away everything is. */
  readonly glow = new Scene();
  readonly also: Scene[];
  private mirror: Mirror;
  private motes: Object3D;
  private gaze = new Vector3(0, 0, 1);
  /** Studio → directions of the world. */
  private turned = new Matrix4().extractRotation(PLACE);
  private slate: Slate;
  private lamps: number[][];
  private order: number[] = [];
  private clock = glide([0, 1, 2], [[0], [1], [2]]);
  private laid = "";
  private sent = -1;
  private sway = 0;
  private a = new Vector3();
  private b = new Vector3();
  private e = new Vector3();
  private l = new Vector3();
  private p = new Vector3();
  private q = new Quaternion();
  private r = new Quaternion();
  private m = new Matrix4();
  private rest = new Matrix4();
  private c = new Color();
  private spot = new Vector2();
  private onSent = () => (this.sent = 0);

  constructor(private u: U, private ctx: Ctx, private place: Matrix4, model: HallModel, maps: [Texture, Texture]) {
    const low = ctx.tier === "low";
    this.hall = hall(u, model, low, ctx.textures.rock_g);
    this.mirror = new Mirror(u, low, model.mesh, SHADE);
    this.mirror.open(ctx.renderer);
    [u.tFlA.value, u.tFlB.value] = maps;
    this.lamps = model.lamps;
    // From the lamps with lenses to what they light.
    const list: Cone[] = [
      { from: [14.5, -1.2, 47], to: [28, 3.6, 37.4], wide: 5.4, kind: 0, power: 0.8 },
      { from: [9, -2.4, 58.5], to: [27.4, 0.6, 37.6], wide: 6.4, kind: 0, power: 0.55 },
      { from: [36, 16.7, 37], to: [30.4, 6.6, 36], wide: 4.4, kind: 0, power: 0.8 },
      { from: [24, 16.7, 51], to: [29, 4.4, 37], wide: 5, kind: 0, power: 0.7 },
      { from: [-24, 16.7, 37], to: [-17, FLOOR, 48], wide: 6, kind: 0, power: 0.75 },
      { from: [-12, 16.7, 51], to: [-17, FLOOR, 48], wide: 6, kind: 0, power: 0.75 },
      { from: [-24, 16.7, 65], to: [-17, FLOOR, 49], wide: 6.6, kind: 0, power: 0.55 },
      { from: [-6, 16.7, 65], to: [-4, FLOOR, 56], wide: 7, kind: 0, power: 0.7 },
      { from: [12, 16.7, 65], to: [4, FLOOR, 60], wide: 7, kind: 0, power: 0.7 },
      { from: [-36, 16.7, 22], to: [-33, -1, 28], wide: 6, kind: 0, power: 0.3 },
      { from: [-25, 1.2, 27], to: [-6, 2, 8], wide: 9, kind: 0, power: 0.6 },
      { from: [27, -0.6, 21], to: [8, 2.4, 7], wide: 9, kind: 0, power: 0.6 },
      { from: [0, 0, 0], to: [0, -1, 0], wide: 1, kind: 1, power: 0.9 },
    ];
    u.uMistPx = { value: new Vector2(1, 1) };
    this.glow.add(cones(u, list, low));
    this.also = [this.glow, this.mirror.shades];
    this.slate = new Slate(u, low);
    this.person = new Person(ctx);
    this.guests = [...this.hall.things, lenses(u, model.lenses), (this.motes = motes(u, list, low)), ...this.slate.all];
    window.addEventListener(LETTER, this.onSent);
  }

  /** The tree is not seen any more. */
  past(w: number) {
    return w > DARK + 0.4;
  }
  /** How far the storm has died down; how many leaves less there are. */
  calm(w: number) {
    return ss(0.3, 1.2, w);
  }
  fewer(w: number) {
    return 0.1 * ss(0.2, 0.9, w) + ss(1, 2.2, w) * 0.075 + ss(8.8, 9.8, w);
  }

  at(c: number) {
    if (c <= 0) return c;
    const key = `${circle.credits},${circle.tail},${circle.end}`;
    if (key !== this.laid) {
      this.laid = key;
      const { credits, tail, end } = circle;
      const from = Math.min(credits, CREDITS);
      this.clock = glide([0, 1, from - 1, from, tail, end, 2 * end - tail], [0, 1, from - 1, CREDITS, DARK, END, 2 * END - DARK].map((w) => [w]));
    }
    return this.clock(c)[0];
  }

  /** Where the lens stands at w before the hand moves it: into p, q (studio → world); returns how wide, sharp at, how open. */
  private way(w: number, cam: PerspectiveCamera, wide: (fov: number, aspect: number) => number) {
    const { p, q, l, e } = this;
    const v = at(w);
    const [roll, fov, focus, open] = [v[6], v[7], v[8], v[9]];
    e.set(v[0], v[1], v[2]);
    l.set(v[3], v[4], v[5]);
    const back = NARROW(w)[0] * this.ctx.portrait;
    if (back) e.addScaledVector(p.copy(e).sub(l).setY(0).normalize(), Math.min(back, Math.max(0, 85 - e.z)));
    // On narrow screens the hall is seen over the board: there it looks down a little.
    const down = this.ctx.portrait * ss(6.7, REST, w) * (1 - ss(8.1, 8.7, w));
    if (down) {
      l.y -= 13 * down;
      e.y += 0.45 * down;
    }
    // Past the film camera on its rails, not through it.
    e.x += 2.6 * this.ctx.portrait * ss(0.95, 1.25, w) * (1 - ss(1.7, 2.3, w));
    l.y += 5 * this.ctx.portrait * ss(0.9, 1.4, w) * (1 - ss(2.4, 2.9, w));
    // The edge of the roof comes in from above; it is not in the picture yet when the hall begins.
    l.y -= 0.27 * this.ctx.portrait * (1 - ss(0.54, 1.15, w)) * Math.hypot(l.x - e.x, l.z - e.z);
    q.setFromRotationMatrix(this.m.lookAt(e, l, UP)).multiply(this.r.setFromAxisAngle(FRONT, (-roll * Math.PI) / 180));
    p.copy(e);
    return { fov: wide(fov, cam.aspect), focus: focus * (1 - 0.4 * down), open };
  }

  lead(w: number, cam: PerspectiveCamera, foot: Vector3, wide: (fov: number, aspect: number) => number, dt: number, first: boolean) {
    this.w = w;
    const { u, ctx, a, b, p, q } = this;
    const { portrait, pointer, size } = ctx;
    const [px, py] = [pointer.x * pointer.active, pointer.y * pointer.active];
    const quick = Math.hypot(pointer.vx, pointer.vy) * pointer.active;
    const on = w > 0.52;
    u.uHall.value = on ? 1 : 0;
    u.uPin.value = ss(0.6, 1.8, w);
    for (const o of this.guests) o.visible = on;
    for (const s of this.slate.all) s.visible = on && w > 5.4 && w < 10.2;
    this.sway = first ? 0 : damp(this.sway, Math.min(1, quick * 0.35), quick * 0.35 > this.sway ? 4 : 0.5, dt);
    u.uSway.value = this.sway;
    // The tree still burns: the leaves that flew away belong to the picture before.
    u.uLoose.value = lerp(u.uLoose.value as number, 0.16, ss(0.02, 0.3, w));

    // Since the message was sent.
    if (this.sent >= 0) this.sent += dt;
    const t = this.sent;
    if (t > 9) this.sent = -1;
    const wave = t < 0 ? 0 : ss(0.1, 0.3, t) * ss(3.4, 1.6, t);

    // --- the lamps
    const come = ss(1.05, 2.5, w);
    const go = clamp((w - 8.55) / 1.05);
    const dark = ss(9.3, DARK, w);
    const red = 0.42 * ss(9.35, 9.9, w) + 0.58 * ss(10.25, 10.9, w);
    const wall = 1 - ss(9.15, 9.85, w);
    const near = (from: number, to: number) => clamp((come * 1.25 - from) / (to - from)) * (1 - clamp((go * 1.25 - from) / (to - from)));
    (u.uSilk.value as Vector4).set(come, go, 1.3 * wave, -0.3 + t * 0.95);
    (u.uOnA.value as Vector3).set(wall, near(0.62, 1.1) * (1 + 0.5 * wave), near(0.05, 0.6) * (1 + 0.5 * wave));
    (u.uOnB.value as Vector3).set(red, ss(1.7, 2.6, w) * (1 - ss(8.6, 9.3, w)), ss(0.6, 1.3, w) * (1 - ss(8.9, 9.7, w)));
    u.uPanel.value = 1 - ss(9.1, 9.85, w);
    u.uFlash.value = 0.25 * wave;
    (u.uRoundAt.value as Vector3).lerpVectors(ROUND.up, ROUND.down, ss(8.6, 9.7, w));
    (u.uMist.value as Vector4).set(0.9 * ss(0.3, 0.51, w), lerp(lerp(3.4, 1.15, ss(0.8, 1.7, w)), 0.85, ss(0.9, 2.4, w)), lerp(60, 44, ss(1, 3, w)), lerp(1.6, 0.17, ss(0.85, 1.75, w)));

    // --- the lens
    const v = this.way(Math.max(w, 0.52), cam, wide);
    const mine = ss(0.0, 0.5, w);
    const still = ss(6.7, REST, w) * (1 - ss(8.1, 8.7, w));
    const free = lerp(1, 0.05, still) * (1 - 0.8 * ss(10.4, 11.4, w));
    p.applyMatrix4(PLACE);
    q.premultiply(this.r.setFromRotationMatrix(PLACE));
    a.set(1, 0, 0).applyQuaternion(q);
    p.addScaledVector(a, px * 0.9 * free);
    p.y = Math.max(p.y + py * 0.5 * free, foot.y + FLOOR + 0.5);
    q.multiply(this.r.setFromAxisAngle(b.set(0, 1, 0), -px * 0.05 * (free - 0.05 * still))).multiply(this.r.setFromAxisAngle(b.set(1, 0, 0), py * 0.03 * (free - 0.05 * still)));
    cam.position.lerp(p, mine);
    cam.quaternion.slerp(q, mine);
    cam.fov = lerp(cam.fov, v.fov, mine);
    let focus = v.focus * (1 + (0.12 * NARROW(w)[0] * portrait) / 6);
    let open = v.open;
    const o = cam.view!;
    let [ox, oy] = [lerp(o.offsetX, 0, mine), lerp(o.offsetY, 0, mine)];

    // At the end the round lamp stands where the light of the photograph is, and is as large.
    const last = ss(10.1, 11.5, w);
    if (last > 0) {
      const s = this.person.spot(cam.aspect);
      const tan = Math.tan((cam.fov * Math.PI) / 360);
      a.copy(ROUND.down);
      a.z += ROUND.r / (s.r * tan);
      cam.position.lerp(a.applyMatrix4(PLACE), last);
      cam.quaternion.slerp(this.r.setFromRotationMatrix(PLACE), last);
      ox = lerp(ox, (-s.x * size.x) / 2, last);
      oy = lerp(oy, (s.y * size.y) / 2, last);
      focus = lerp(focus, 3, ss(10.2, 11.4, w));
      open = lerp(open, 3, last);
    }
    cam.setViewOffset(size.x, size.y, ox, oy, size.x, size.y);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    u.uFocus.value = 1 / lerp(1 / (u.uFocus.value as number), 1 / focus, mine);
    u.uLensA.value = lerp(u.uLensA.value as number, 0.02 * open, mine);

    // --- the sky on the wall
    const ember = ss(0.1, 2.1, w);
    const k = lerp(1, 0.62, ss(1.2, 2.6, w)) * (1 - 0.5 * dark);
    const s = u.uS.value as Vector3;
    const [az, el] = [lerp(Math.atan2(s.x, s.z), (-71.5 * Math.PI) / 180, ss(0, 1, w)), lerp(Math.asin(s.y), ((7 - 1.6 * ss(1.4, 2.4, w)) * Math.PI) / 180, ss(0, 1, w))];
    s.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    (u.uEmb.value as Vector4).set(ember, lerp(0.023, 0.082, ss(0.1, 1.9, w)), 1.05 * lerp(1, 0.9, dark), 0.02);
    u.uRed.value = 0.18;
    const tint = (n: string, x: number, y: number, z: number) => (u[n].value as Color).lerp(this.c.setRGB(x * k, y * k, z * k), ember);
    tint("uSunL", 2.3, 0.62, 0.15);
    tint("uHor", 0.62, 0.2, 0.09);
    tint("uZen", 0.2, 0.075, 0.062);
    tint("uGlowL", 0.95, 0.24, 0.05);
    tint("uGnd", 0.17, 0.07, 0.052);
    (u.uWallC.value as Vector3).set(1.5, 0.52, 0.2).multiplyScalar(k);

    // --- the car on its round stage
    this.place.copy(PLACE).multiply(this.m.makeRotationY(CAR.turn).setPosition(CAR.at));
    (u.uCarI.value as Matrix4).copy(this.place).invert();
    (u.uCarR.value as Matrix3).setFromMatrix4(this.place);
    (u.uEyeC.value as Vector3).copy(cam.position).applyMatrix4(u.uCarI.value as Matrix4);

    // --- the lamp that follows the hand
    const sp = u.uSpot.value as Vector4;
    sp.set(cam.position.x, cam.position.y, cam.position.z, 1);
    // The fog stays under the lens, and is not there while the lens still comes up from under it.
    const deep = u.uMist.value as Vector4;
    const high = this.e.copy(cam.position).applyMatrix4(this.m.copy(PLACE).invert()).y - FLOOR;
    deep.x *= ss(0.5, 1.5, high);
    deep.y = Math.max(0.25, Math.min(deep.y, (high - 0.7) / 1.7));
    this.hand(cam, px, py, on ? pointer.active * ss(1.6, 2.4, w) * (1 - ss(8.8, 9.5, w)) * lerp(1, 0.75, still) : 0, first ? 1e3 : dt);

    this.look(cam, w, first ? 1e3 : dt);
    this.board(cam, w, wide, t);
    this.person.show(w - (END - 2), px, py);
  }

  /** The giant follows the visitor with its eyes, as it did in the sea. */
  private look(cam: PerspectiveCamera, w: number, dt: number) {
    const { u, a, b, gaze } = this;
    a.copy(cam.position).applyMatrix4(this.m.copy(PLACE).invert()).sub(b.set(26.8, 4.65, 38.3)).normalize();
    a.lerp(b.set(-0.788, 0, 0.616), a.dot(b) > 0.2 ? 0.3 : 0.75).normalize();
    gaze.lerp(a, 1 - Math.exp(-dt * 3)).normalize();
    (u.uLook.value as Vector3).copy(gaze);
    u.uEyes.value = 1.6 * ss(2.4, 3.3, w) * (1 - ss(9, 9.8, w));
  }

  /** From the roof to where the hand points. */
  private hand(cam: PerspectiveCamera, px: number, py: number, power: number, dt: number) {
    const { u, a, b, e, m } = this;
    m.copy(PLACE).invert();
    e.copy(cam.position).applyMatrix4(m);
    a.set(px, py, 0.5).unproject(cam).applyMatrix4(m).sub(e).normalize();
    // The floor, or what stands so far away.
    let far = 46;
    if (a.y < -0.01) far = Math.min(far, (FLOOR - e.y) / a.y);
    for (const [i, lim] of [[0, 45], [2, 87]] as const) {
      const v = i === 0 ? a.x : a.z;
      const f = i === 0 ? e.x : e.z;
      if (Math.abs(v) > 1e-3) far = Math.min(far, Math.max(2, (Math.sign(v) * lim - f) / v));
    }
    b.copy(e).addScaledVector(a, far);
    this.spot.x = damp(this.spot.x, b.x, 7, dt);
    this.spot.y = damp(this.spot.y, b.z, 7, dt);
    const y = Math.max(FLOOR, b.y);
    a.set(clamp(this.spot.x * 0.55 + e.x * 0.25, -34, 34), 17.4, clamp(this.spot.y * 0.6 + e.z * 0.36, 12, 82));
    (u.uSpot.value as Vector4).set(a.x, a.y, a.z, power * 0.9);
    b.set(this.spot.x, y, this.spot.y).sub(a).normalize();
    (u.uSpotD.value as Vector4).set(b.x, b.y, b.z, Math.tan(0.115));
  }

  /** The board stands so that the form on the page lies on it, point for point, when the lens has arrived; and the page is told how it lies meanwhile. */
  private board(cam: PerspectiveCamera, w: number, wide: (fov: number, aspect: number) => number, t: number) {
    const { rest, p, q, m } = this;
    const { form, view } = circle;
    // Not in the picture: nothing of it is on the page either.
    circle.sheet = "scale(0)";
    if (w < 5.4 || w > 10.2 || !form.w || !view.x) return;
    const { fov, focus } = this.way(REST, cam, wide);
    const D = focus;
    const k = (2 * D * Math.tan((fov * Math.PI) / 360)) / view.y;
    // Its own directions are those of the lens there; its origin lies in the middle of that picture.
    rest.compose(p, q, this.a.set(1, 1, 1)).premultiply(PLACE).multiply(m.makeTranslation(0, 0, -D));
    const unit = Math.min(view.x * 0.01, view.y * 0.0178);
    const tall = view.x < view.y;
    const [padX, padT, padB, sticks] = tall ? [clamp(view.x * 0.034, 12, 30), clamp(view.x * 0.038, 14, 32), clamp(view.x * 0.034, 12, 30), clamp(view.y * 0.036, 20, 40)] : [unit * 3.3, unit * 2.6, unit * 2.6, unit * 3.7];
    const x = (form.x + form.w / 2 - view.x / 2) * k;
    const y = (view.y / 2 - form.y - form.h / 2 + (padT - padB) / 2) * k;
    // Open while it waits; shut in the moment the message goes, and slowly open again.
    const shut = t < 0 ? 1 : t < 0.13 ? 1 - (t / 0.13) ** 2 : ss(5.2, 6.8, t);
    const jolt = t > 0.13 && t < 0.9 ? 0.05 * Math.exp(-(t - 0.13) * 9) * Math.abs(Math.sin((t - 0.13) * 38)) : 0;
    this.slate.place(rest, x, y, (form.w + padX * 2) * k, (form.h + padT + padB) * k, sticks * k, ss(6.75, 7.35, w) * shut + jolt, p.y - FLOOR - this.a.set(0, 0, -D).applyQuaternion(q).y * -1, t < 0.12 ? -1 : t - 0.12);
    // Points of the page on the board → points of the page as the lens sees them now.
    m.makeBasis(this.a.set(k, 0, 0), this.b.set(0, -k, 0), this.e.set(0, 0, k)).setPosition((form.x - view.x / 2) * k, (view.y / 2 - form.y) * k, 0);
    m.premultiply(rest).premultiply(cam.matrixWorldInverse).premultiply(cam.projectionMatrix);
    const g = m.elements;
    if (g[15] < 0.2) return;
    const [hx, hy] = [view.x / 2, view.y / 2];
    // Rows of the picture: x, y, one; from the clipped cube to points, from the corner of the form.
    const col = (i: number) => {
      const [X, Y, W] = [g[i], g[i + 1], g[i + 3]];
      return [hx * X + (hx - form.x) * W, -hy * Y + (hy - form.y) * W, W];
    };
    const [c0, c1, c3] = [col(0), col(4), col(12)];
    const n = c3[2];
    const f = (v: number) => (v / n).toFixed(7);
    const flat = Math.abs(c0[0] / n - 1) + Math.abs(c1[1] / n - 1) + Math.abs(c0[1] / n) + Math.abs(c1[0] / n) + Math.abs(c3[0] / n) / 800 + Math.abs(c3[1] / n) / 800 < 0.0006;
    circle.sheet = flat ? "none" : `matrix3d(${f(c0[0])},${f(c0[1])},0,${f(c0[2])},${f(c1[0])},${f(c1[1])},0,${f(c1[2])},0,0,1,0,${f(c3[0])},${f(c3[1])},0,1)`;
  }

  /** What the world of the pier has set for itself, and what is not true here. */
  before(r: WebGLRenderer, scene: Scene, sea: Clouds, hidden: Object3D[], sw: number, sh: number) {
    // The shade in the corners of the hall is in its baked light already.
    if (this.w > 0) (this.u.uAo.value as number) *= 1 - ss(0.2, 0.52, this.w);
    if (this.w <= 0.52) return;
    const { u, lamps, order, a, b, m, ctx } = this;
    const low = ctx.tier === "low";
    const silk = u.uSilk.value as Vector4;
    const B = u.uOnB.value as Vector3;
    m.copy(PLACE).invert();
    const eye = b.copy(a.setFromMatrixPosition(this.ctxCam!.matrixWorld)).applyMatrix4(m);
    if (order.length !== lamps.length) lamps.forEach((_, i) => (order[i] = i));
    const far = (i: number) => (lamps[i][0] - eye.x) ** 2 + (lamps[i][1] - eye.y) ** 2 + (lamps[i][2] - eye.z) ** 2;
    order.sort((i, j) => far(i) - far(j));
    const list = u.uLw.value as Vector4[];
    const n = low ? 12 : list.length;
    const power = (i: number) => {
      const [, , , p, idx] = lamps[i];
      if (idx > 225) return B.y * p * 0.55;
      const id = idx / 255;
      return p * clamp((silk.x * 1.25 - id) * 4) * (1 - clamp((silk.y * 1.25 - id) * 4)) * (1 + silk.z * Math.exp(-(((id - silk.w) * 3) ** 2)));
    };
    list.forEach((o, i) => {
      if (i >= n - 1 || i >= order.length) return o.set(0, 0, 0, 0);
      const l = lamps[order[i]];
      a.set(l[0], l[1], l[2]).applyMatrix4(PLACE);
      // Those that change places in the list are the faintest.
      const fade = i > n - 5 ? (n - 1 - i) / 4 : 1;
      return o.set(a.x, a.y, a.z, power(order[i]) * 0.4 * fade);
    });
    a.copy(u.uRoundAt.value as Vector3).applyMatrix4(PLACE);
    list[n - 1].set(a.x, a.y, a.z, B.x * 7);
    // The nearest ones in the paint of the car.
    const c = u.uLc.value as Vector4[];
    const mine = lamps.map((_, i) => i).filter((i) => lamps[i][4] <= 225).sort((i, j) => (lamps[i][0] - CAR.at.x) ** 2 + (lamps[i][2] - CAR.at.z) ** 2 - (lamps[j][0] - CAR.at.x) ** 2 - (lamps[j][2] - CAR.at.z) ** 2);
    c.forEach((o, i) => {
      const l = lamps[mine[i]];
      a.set(l[0], l[1], l[2]).applyMatrix4(PLACE).applyMatrix4(u.uCarI.value as Matrix4);
      o.set(a.x, a.y, a.z, 13 * power(mine[i]) * (i < (low ? 7 : c.length) ? 1 : 0));
    });
    u.uHead.value = 0.55 * B.y;
    // The same lamps on the rock and the tree.
    (u.uStu.value as Vector2).set((u.uOnA.value as Vector3).y * 0.42 + (u.uOnA.value as Vector3).z * 0.12, B.y * 0.4);
    for (const [n, x, y, z] of [["uStA", 0, 13, 40], ["uStB", -25, 1.2, 27], ["uStC", 27, -0.6, 21]] as const) (u[n].value as Vector3).set(x, y, z).transformDirection(PLACE).multiplyScalar(Math.hypot(x, y, z));
    (u.uMistPx.value as Vector2).set(1 / Math.ceil(sw / 2), 1 / Math.ceil(sh / 2));
    const hs = u.uSpot.value as Vector4;
    a.set(hs.x, hs.y, hs.z).applyMatrix4(this.turned);
    (u.uStH.value as Vector4).set(a.x, a.y, a.z, hs.w);
    const hd = u.uSpotD.value as Vector4;
    a.set(hd.x, hd.y, hd.z).applyMatrix4(this.turned);
    (u.uStD.value as Vector4).set(a.x, a.y, a.z, hd.w);
    // The shade in the light of the hand, then the hall as the floor shows it.
    if (hs.w > 0.002) this.mirror.shade(r, a.set(hs.x, hs.y, hs.z), b.set(hs.x + hd.x, hs.y + hd.y, hs.z + hd.z));
    this.mirror.ready(this.ctxCam!, PLACE, sw, sh);
    this.mirror.draw(r, scene, this.ctxCam!, [...hidden, this.hall.floor, this.motes], sea, sw, sh, u.uCarI.value as Matrix4);
  }
  ctxCam: PerspectiveCamera | null = null;

  /** Not in the studio: nothing of it is there. */
  off() {
    // Without this its beams of light stay in the sky, wherever the lens goes.
    this.w = 0;
    this.u.uHall.value = 0;
    (this.u.uMist.value as Vector4).x = 0;
    (this.u.uStu.value as Vector2).set(0, 0);
    for (const o of this.guests) o.visible = false;
    this.person.scene.visible = false;
    circle.sheet = "";
  }

  dispose() {
    window.removeEventListener(LETTER, this.onSent);
    this.person.dispose();
    this.mirror.dispose();
    this.glow.traverse((o) => ((o as Mesh).material as Material | undefined)?.dispose());
  }
}
