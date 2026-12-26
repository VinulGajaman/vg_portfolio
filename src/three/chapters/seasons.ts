/**
 * Experience, "One Tree, Four Seasons". The last picture of the Work goes on without a cut: the same lens rises from the water, round the tall
 * rock that has stood behind the projects, up to the old tree on its head, over a sea of clouds. It goes once round the tree. In the snow stands the title;
 * then with every job another year stands in the clouds and another season comes: blossom, green, fire.
 *
 * t is the clock of the year, 0 … 13, from the end of the Work (script.ts: tale). The seasons, the sun and the lens follow t alone, so scrolling back plays them backwards;
 * only what the wind does has its own time. The mouse, or a finger, is the wind.
 */
import { CanvasTexture, CustomBlending, DepthTexture, LinearMipmapLinearFilter, Matrix4, NearestFilter, NoBlending, NoColorSpace, OrthographicCamera, Quaternion, Scene, UnsignedIntType, Vector2, Vector3, Vector4, WebGLRenderTarget, type Material, type Mesh, type Object3D, type ShaderMaterial, type WebGLRenderer } from "three";
import type { U } from "../drive/world";
import { experience } from "@/content/experience";
import { circle } from "@/lib/circle";
import { GRADE } from "../post";
import { CINEMA, PERIODS, SEASONS, tale, untale, YEARS } from "../script";
import { firmament, flakes, lanterns, years } from "../seasons/air";
import { bloom } from "../seasons/bloom";
import { Clouds } from "../seasons/clouds";
import { wayAt } from "../seasons/path";
import { grass, ground, rock } from "../seasons/rock";
import { tree, type Grown, type Tree } from "../seasons/tree";
import { CLOUD, FOOT, tell, YEAR } from "../seasons/year";
import type { Chapter, Ctx } from "../types";
import { clamp, damp, lerp, ss } from "../util";
import type { Person } from "../seasons/person";
import type { Cinema, Pilot } from "./cinema";
import { wide } from "./drive";

/** The sun in the air: beams between the branches. For the pass that reckons the damp air. */
export const airy = (low: boolean) => `${YEAR} vec3 airy(vec3 d,float T,float j){ if(uAloft<.01) return vec3(0.); vec3 e=uEye-uFoot; float M=min(T,46.), s=0., mu=max(dot(d,uS),0.); const int S=${low ? 7 : 14}; for(int i=0;i<S;i++){ vec4 q=uShM*vec4(e+d*(float(i)+j)/float(S)*M,1.); q.xyz=q.xyz*.5+.5; s+=q.x<.002||q.y<.002||q.x>.998||q.y>.998?1.:step(q.z-.001,texture2D(tSh,q.xy).r); } return uSunL*uAloft*s/float(S)*M*(.0002+.0008*pow(mu,3.)+.0012*pow(mu,16.)); }`;

/** So much of the clouds must be there before they are drawn and shown. */
const THICK = 0.01;

/** Of each word in the clouds: when the lens is where it is looked at from, how wide it stands in the picture, where (−1 … 1), how far it opens for the trunk; and the same on narrow screens. */
type Mark = { word: string; at: number; far: number; at1: [number, number, number, number]; at2: [number, number, number, number] };
const MARKS: Mark[] = [
  { word: experience.eyebrow, at: 3.6, far: 150, at1: [1.66, 0.02, 0.17, 0], at2: [1.86, 0, 0.02, 0] },
  { word: YEARS[0], at: 6.05, far: 150, at1: [0.68, -0.68, -0.07, 0], at2: [1.5, 0, 0.02, 0.52] },
  { word: YEARS[1], at: 8.4, far: 150, at1: [0.62, 0.86, 0.36, 0], at2: [1.5, 0, 0.3, 0.52] },
  { word: YEARS[2], at: 10.5, far: 150, at1: [1.5, 0, 0, 0.5], at2: [1.5, 0, 0.02, 0.52] },
];
/** How the page ends, when it goes on from the tree: the film studio (studio/studio.ts). w: its clock, 0 … 1 is the last screen of the tree. */
export type End = {
  w: number;
  readonly person: Person;
  /** What stands in this world for it. */
  readonly guests: Object3D[];
  at(c: number): number;
  lead(w: number, cam: Cinema["camera"], foot: Vector3, wide: (fov: number, aspect: number) => number, dt: number, first: boolean): void;
  past(w: number): boolean;
  calm(w: number): number;
  fewer(w: number): number;
  /** Before the world is drawn. sea: the clouds; hidden: what need not be seen in the floor. */
  before(r: WebGLRenderer, scene: Scene, sea: Clouds, hidden: Object3D[], w: number, h: number): void;
  /** Light in the air. */
  readonly glow?: Scene | null;
  /** Scenes of its own that have to be made ready. */
  readonly also?: Scene[];
  off(): void;
  dispose(): void;
};
const RADIUS = 13.5;
const TO_SUN = new Vector2(-0.883, 0.47);
/** The letters of all the great titles. */
const SANS = () => getComputedStyle(document.documentElement).getPropertyValue("--font-inter") || "Arial";

export class Seasons implements Chapter, Pilot {
  readonly scene;
  readonly camera;
  readonly fov = 45;
  readonly flat = true;
  readonly shots = [0.05, 0.9, 1.7, 2.4, 3.4, 4.9, 5.8, 7.0, 8.2, 9.3, 10.4, 11.9].map((t) => untale(t) / (SEASONS + 1));
  readonly guests: Object3D[];
  readonly far: Object3D[];
  away = false;
  high = false;
  private u: U;
  private wood: Tree;
  private clouds: Clouds;
  private sky: Mesh;
  private flakes: Mesh;
  private lamps: Mesh;
  private year: Mesh;
  private twig: Object3D;
  private meadow: Mesh[];
  private shades = new Scene();
  private sun = new OrthographicCamera(-RADIUS, RADIUS, RADIUS, -RADIUS, 1, 90);
  private shot: WebGLRenderTarget;
  /** How its sky is laid over the other one. */
  private over: ShaderMaterial["blending"] = CustomBlending;
  private frame = 0;
  private cast = -1;
  private at = 0;
  private wind = new Vector2(1, 0);
  private gust = 0;
  private jolt = 0;
  private drift = new Vector3();
  private focus = 30;
  private eye = new Vector3();
  private turn = new Quaternion();
  private a = new Vector3();
  private b = new Vector3();
  private c = new Vector3();
  private q = new Quaternion();
  private m = new Matrix4();
  /** Where the way goes on instead of ending here. */
  end: End | null = null;
  private marks: { texture: CanvasTexture; ratio: number; wide: number }[];

  constructor(private ctx: Ctx, private cinema: Cinema, drive: { u: U; camera: Cinema["camera"] }, grown: Grown) {
    const low = ctx.tier === "low";
    const u = (this.u = drive.u);
    this.scene = cinema.scene;
    this.camera = drive.camera;
    u.uVP = { value: new Matrix4() };
    this.clouds = new Clouds(u, low);
    this.wood = tree(u, grown, low);
    this.sky = firmament(u);
    this.flakes = flakes(u, low);
    this.lamps = lanterns(u, grown);
    this.year = years(u, low);
    this.twig = bloom(u, low);
    this.meadow = [rock(u, low), grass(u, low)];
    this.far = [this.meadow[0], this.wood.parts[0], this.wood.parts[1]];
    this.guests = [...this.meadow, ...this.wood.parts, this.lamps, this.twig, this.flakes, this.sky, this.year, ...this.clouds.meshes];

    // The shade of the tree: what the sun sees first.
    const n = low ? 896 : 2048;
    const depth = new DepthTexture(n, n, UnsignedIntType);
    depth.minFilter = depth.magFilter = NearestFilter;
    this.shot = new WebGLRenderTarget(n, n, { depthTexture: depth });
    u.tSh.value = depth;
    (u.uShPx.value as Vector2).set(1 / n, 1 / n);
    this.shades.add(...this.wood.shades);

    this.marks = MARKS.map(({ word: t }) => {
      const cv = document.createElement("canvas");
      const g = cv.getContext("2d")!;
      const em = low ? 256 : 512;
      const font = `500 ${em}px ${SANS()}`;
      const set = () => {
        g.font = font;
        (g as unknown as { letterSpacing: string }).letterSpacing = `${-0.045 * em}px`;
      };
      set();
      // A year opens between its second and third figure: that place lies in the middle.
      const w = g.measureText(t).width;
      const left = t.length === 4 ? g.measureText(t.slice(0, 2)).width + em * 0.024 : w / 2;
      const half = Math.max(left, w - left) + em * 0.12;
      const [x, y] = [half - left, em * 0.8];
      cv.width = Math.ceil(half * 2);
      cv.height = Math.ceil(em * 0.9);
      g.fillStyle = "#000";
      g.fillRect(0, 0, cv.width, cv.height);
      set();
      g.fillStyle = g.strokeStyle = "#fff";
      g.fillText(t, x, y);
      // A little more body than in print: it stands in the weather.
      g.lineJoin = "round";
      g.lineWidth = em * 0.022;
      g.strokeText(t, x, y);
      const texture = new CanvasTexture(cv);
      texture.colorSpace = NoColorSpace;
      texture.minFilter = LinearMipmapLinearFilter;
      texture.anisotropy = low ? 2 : 8;
      ctx.renderer.initTexture(texture);
      return { texture, ratio: cv.width / cv.height, wide: cv.width };
    });
  }

  /** What the end of the page needs in this world. */
  join(end: End) {
    this.end = end;
    this.guests.push(...end.guests);
    end.guests.forEach((o) => this.cinema.host(o));
  }

  get glow() {
    return this.end && this.end.w > 0 ? this.end.glow : null;
  }

  get passes(): Material[] {
    return [this.clouds.mat];
  }
  get also() {
    return [this.shades];
  }

  enter() {
    this.cinema.enter();
  }

  /** Whoever comes next finds the world of the pier as it was. */
  leave() {
    this.end?.off();
    tell(this.u, 0);
    this.away = this.high = false;
  }

  update(p: number, dt: number, time: number) {
    this.cinema.run(CINEMA + p * (SEASONS + 1), dt, time);
  }

  prerender() {
    this.cinema.prerender();
  }

  steer(s: number, dt: number, first: boolean) {
    const { u, camera: cam, ctx, eye, turn, a, b, c, q } = this;
    const { pointer, portrait, size } = ctx;
    const t = tale(s - CINEMA);
    this.at = t;
    // Its small wood comes while the lens is in the water.
    const near = s > 10.6;
    const up = t > 0;
    for (const o of this.guests) o.visible = near || this.far.includes(o);
    if (!near) {
      this.end?.off();
      tell(u, 0);
      this.away = this.high = false;
      return;
    }
    tell(u, Math.max(0, t));
    const aloft = u.uAloft.value as number;
    this.away = t > 3.35;
    this.high = t > 1.78;
    this.sky.visible = up && aloft > 0.002;
    const mat = this.sky.material as ShaderMaterial;
    if (aloft >= 0.999 && mat.blending !== NoBlending) [this.over, mat.blending] = [mat.blending, NoBlending];
    else if (aloft < 0.999 && mat.blending === NoBlending) mat.blending = this.over;
    u.uThick.value = ss(0.6, 1.8, t);
    u.uMoat.value = lerp(170, 27, ss(0.55, 1.85, t)) - 19 * ss(5.2, 7.2, t) * (1 - ss(9.6, 11.2, t));
    // Not before they are drawn (see before()): until then their picture holds something old.
    for (const o of this.clouds.meshes) o.visible = (u.uThick.value as number) > THICK;
    this.flakes.visible = t > 1.2;
    this.lamps.visible = t > 1.2;
    this.twig.visible = t > 2.2 && t < 8.95;
    this.meadow[1].visible = t > 1.4;
    const { end } = this;
    const w = end ? end.at(s - CINEMA - SEASONS) : 0;
    // The crown still burns when the lens comes back to it.
    this.wood.green.visible = t > 4.6 && (t < 12.6 || w > 0);
    if (end) {
      // The tree is behind the lens.
      if (end.past(w)) for (const o of [...this.meadow, ...this.wood.parts, this.lamps]) o.visible = false;
      if (w <= 0) end.off();
    }
    const calm = end?.calm(w) ?? 0;

    // The hand is the wind: the way it is moved, as hard as it is moved.
    const quick = Math.hypot(pointer.vx, pointer.vy) * pointer.active;
    a.set(1, 0, 0).applyQuaternion(cam.quaternion);
    b.set(0, 0, -1).applyQuaternion(cam.quaternion);
    if (quick > 0.15) {
      const [x, z] = [a.x * pointer.vx + b.x * pointer.vy * 0.7, a.z * pointer.vx + b.z * pointer.vy * 0.7];
      const l = Math.hypot(x, z) || 1;
      const k = 1 - Math.exp(-dt * Math.min(5, quick * 2.5));
      this.wind.set(lerp(this.wind.x, x / l, k), lerp(this.wind.y, z / l, k));
      if (this.wind.length() < 0.2) this.wind.set(x / l, z / l);
      this.wind.normalize();
    }
    const storm = ss(11, 11.7, t) * (1 - 0.8 * calm);
    // The leaves go where the lens goes.
    if (calm > 0 && quick < 0.15) this.wind.lerp(TO_SUN, 1 - Math.exp(-dt * 1.5)).normalize();
    this.gust = first ? 0 : damp(this.gust, Math.min(1.6, quick * 0.55), quick * 0.55 > this.gust ? 5 : 0.9, dt);
    this.jolt = first ? 0 : damp(this.jolt, 0, 2.2, dt);
    // From the lens towards the sun: so the leaves go when the gust comes.
    const blow = 0.34 + 0.1 * Math.sin((u.uTime.value as number) * 0.31) + this.gust + 1.5 * storm;
    (u.uWind.value as Vector4).set(this.wind.x, this.wind.y, blow, this.jolt);
    // In the crown, and round the trunk in the fire, the time nearly stands still: what flies hangs in the air, only the lens goes on.
    const hold = Math.max(0.85 * ss(6.75, 6.95, t) * (1 - ss(7.3, 7.6, t)), 0.96 * ss(9.02, 9.16, t) * (1 - ss(9.66, 9.86, t)));
    const slow = dt * (1 - hold * (1 - Math.min(1, this.gust)));
    u.uAir.value = ((u.uAir.value as number) + slow * (0.75 + 0.75 * Math.min(blow, 2.2))) % 7200;
    const kind = ss(4.4, 5.4, t) + ss(7.2, 7.9, t) + ss(8.7, 9.12, t);
    u.uKind.value = kind;
    u.uMany.value = ss(1.3, 2.9, t) * lerp(lerp(lerp(0.8, 0.36, clamp(kind)), 0.5, clamp(kind - 1)), 0.2, clamp(kind - 2)) + 0.5 * hold + 0.8 * ss(11, 11.8, t) * (1 - calm) - (end?.fewer(w) ?? 0);
    const heavy = [0.5, 0.42, 0.05, 0.85];
    const i = Math.min(2, Math.floor(kind));
    const speed = 0.35 + 1.5 * blow;
    this.drift.x += this.wind.x * speed * slow;
    this.drift.z += this.wind.y * speed * slow;
    this.drift.y -= lerp(heavy[i], heavy[i + 1], kind - i) * slow * (1 - 0.45 * storm);
    (u.uDrift3.value as Vector3).copy(this.drift);
    (u.uLamps.value as Vector4).set(ss(2.9, 3.3, t), ss(5.4, 5.8, t), ss(7.6, 8, t), ss(9.8, 10.2, t));
    u.uMelt.value = 1.45 * ss(4.72, 5.14, t);
    u.uOpen.value = ss(4.88, 5.32, t);

    // The lens. It leaves the way of the water slowly.
    const k = ss(0, 0.95, t);
    const framed = this.cinema.framed;
    if (k > 0) {
      const v = wayAt(t, portrait, eye, turn);
      // The hand moves it a little round whatever it looks at.
      const [px, py] = [pointer.x * pointer.active, pointer.y * pointer.active];
      const deep = Math.min(v.focus, 24);
      a.set(1, 0, 0).applyQuaternion(turn);
      eye.addScaledVector(a, px * deep * 0.055);
      eye.y += py * deep * 0.03;
      turn.multiply(q.setFromAxisAngle(b.set(0, 1, 0), px * 0.05)).multiply(q.setFromAxisAngle(b.set(1, 0, 0), -py * 0.026));
      if (Math.hypot(eye.x, eye.z) < 16) eye.y = Math.max(eye.y, ground(eye.x, eye.z) + 0.45);
      cam.position.lerp(eye.add(FOOT), k);
      cam.quaternion.slerp(turn, k);
      cam.fov = lerp(cam.fov, wide(v.fov, cam.aspect), k);
      const [w, h] = [size.x, size.y];
      const z = lerp(framed.x, 1, k);
      cam.setViewOffset(w * z, h * z, lerp(framed.y, -0.15 * w * v.side * (1 - portrait), k), lerp(framed.z, -0.235 * h * Math.min(v.room, 1) * portrait, k), w, h);
      cam.updateMatrixWorld();
      cam.updateProjectionMatrix();
      this.focus = first ? v.focus : 1 / damp(1 / this.focus, 1 / v.focus, 9, dt);
      u.uFocus.value = 1 / lerp(1 / (u.uFocus.value as number), 1 / this.focus, k);
      u.uLensA.value = lerp(u.uLensA.value as number, 0.022 * v.open, k);
    }
    if (end && w > 0) end.lead(w, cam, FOOT, wide, dt, first);
    // In the studio they are painted on the wall.
    if (end && (u.uHall?.value as number) > 0.5) for (const o of this.clouds.meshes) o.visible = false;
    (u.uVP.value as Matrix4).multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    a.set(pointer.x, pointer.y, 0.5).unproject(cam).sub(cam.position).normalize();
    (u.uHand.value as Vector4).set(a.x, a.y, a.z, up ? pointer.active * Math.min(1.6, 0.5 + quick) : 0);
    this.stand(t, portrait, c);
    // Where the light is clear there is less brown in it, and colours keep theirs.
    if (up) GRADE.uFilmA.value.set(lerp(0.66, 0.06, aloft), 1, 0.45, 0.72);
    u.uHead.value = (u.uHead.value as number) * (1 - aloft);
    u.uAo.value = lerp(1, 0.6, aloft);
  }

  /** The year of this season, in the clouds: up out of the white, and back into it. */
  private stand(t: number, portrait: number, c: Vector3) {
    const { u, year, a, b, q, ctx } = this;
    const k = u.uYrK.value as Vector4;
    let i = PERIODS.findIndex(([, to], n) => t < to + 0.35 && (n === 0 || t > PERIODS[n - 1][1] + 0.35));
    if (i < 0) i = 3;
    const [from, to] = PERIODS[i];
    const up = ss(from - (i === 2 ? 0.2 : 0.75), from + 0.25, t) * (1 - ss(to - 0.05, to + 0.5, t));
    k.x = Math.min(1, up * 3);
    year.visible = up > 0.001;
    if (!year.visible) return;
    const mark = this.marks[i];
    u.tYr.value = mark.texture;
    // Where it has its place in the picture is reckoned from the middle of its time, not from where the lens is now.
    // It goes along with the lens most of the way.
    const way = wayAt(MARKS[i].at + (t - MARKS[i].at) * 0.82, portrait, a, q);
    const aspect = ctx.size.x / ctx.size.y;
    const half = Math.tan((wide(way.fov, aspect) * Math.PI) / 360);
    const [size, x, y, gap] = MARKS[i].at1.map((v, n) => lerp(v, MARKS[i].at2[n], portrait));
    b.set(x * half * aspect, y * half, -1).applyQuaternion(q);
    const { far } = MARKS[i];
    const flat1 = Math.hypot(b.x, b.z);
    // On the clouds where the look meets them, or as far away as it may stand.
    const d = Math.min(far, b.y < -0.02 ? ((a.y - CLOUD) / -b.y) * flat1 : far);
    c.set(a.x + (b.x / flat1) * d, 0, a.z + (b.z / flat1) * d);
    const w = d * half * aspect * size * 0.5;
    k.y = gap;
    // How high the white stands in it: a word has to be read down to its feet.
    k.w = i === 0 ? 0.1 : 0.3;
    const h = w / mark.ratio / (1 + k.y);
    // As sharp as it is seen.
    k.z = Math.max(0, Math.log2(mark.wide / (((ctx.size.x * w) / (d * half * aspect)) / (1 + k.y))));
    const face = Math.atan2(a.x - c.x, a.z - c.z) + 0.16;
    (u.uYrR.value as Vector3).set(Math.cos(face) * w, 0, -Math.sin(face) * w);
    (u.uYrU.value as Vector3).set(0, h, 0);
    c.y = CLOUD + 2.5 + h * lerp(-1.3, (i === 0 ? 1.4 : 0.82) + 0.5 * portrait, up);
    (u.uYrA.value as Vector3).copy(c);
  }

  before(r: WebGLRenderer, w: number, h: number) {
    const { u, at: t } = this;
    if (t < 0.6) return;
    for (const l of u.uLw.value as Vector4[]) if (this.away) l.w = 0;
    // The shade moves slowly: every other picture is enough.
    if (this.end?.past(this.end.w) && t > 12) this.cast = -1;
    else if (this.frame++ % 2 === 0 || Math.abs(t - this.cast) > 0.15) {
      this.cast = t;
      const s = u.uS.value as Vector3;
      const { sun, a, b } = this;
      a.set(FOOT.x, FOOT.y + 5.2, FOOT.z);
      sun.position.copy(a).addScaledVector(s, 45);
      sun.lookAt(a);
      sun.updateMatrixWorld();
      sun.updateProjectionMatrix();
      (u.uShM.value as Matrix4).multiplyMatrices(sun.projectionMatrix, sun.matrixWorldInverse).multiply(this.m.makeTranslation(b.copy(FOOT)));
      this.wood.shades[2].visible = this.wood.green.visible;
      r.setRenderTarget(this.shot);
      r.clear();
      r.render(this.shades, sun);
    }
    this.end?.before(r, this.cinema.also[0], this.clouds, [...this.clouds.meshes, this.flakes, this.meadow[1], ...this.cinema.floor], w, h);
    if ((u.uThick.value as number) > THICK) this.clouds.pass(r, w, h);
  }

  dispose() {
    this.clouds.dispose();
    this.end?.dispose();
    this.shot.dispose();
    this.marks.forEach((k) => k.texture.dispose());
    this.shades.traverse((o) => ((o as Mesh).material as Material | undefined)?.dispose());
  }
}

/** The Contact, when the way goes on from the tree: the same world and the same lens, from the picture on with which the tree ends. */
export class Evening implements Chapter {
  readonly scene;
  readonly camera;
  readonly fov = 45;
  readonly flat = true;
  readonly shaded = true;
  readonly shots: number[];
  readonly live: Chapter;
  constructor(private cinema: Cinema, private seasons: Seasons, readonly end: End, shots: number[]) {
    this.scene = seasons.scene;
    this.camera = seasons.camera;
    this.live = seasons;
    seasons.join(end);
    // In shares of the section.
    this.shots = shots.map((c) => (c * circle.end) / (circle.end + 1));
  }
  get overlay() {
    return this.end.person.scene;
  }
  get covered() {
    return this.end.person.whole;
  }
  get also() {
    return this.end.also;
  }
  enter() {
    this.cinema.enter();
  }
  leave() {
    this.seasons.leave();
  }
  update(p: number, dt: number, time: number) {
    this.cinema.run(CINEMA + SEASONS + p * (circle.end + 1), dt, time);
  }
  prerender() {
    this.cinema.prerender();
  }
}
