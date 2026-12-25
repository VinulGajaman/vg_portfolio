/**
 * The way of the film through the air. Like real film it can only bend across its length and twist, never sideways: every
 * piece is told by how much it bends and twists per metre, and its place follows from that.
 */
import { Matrix4, Quaternion, Vector3 } from "three";
import { clamp, lerp, ss } from "../util";

/** As wide as the road. One picture after the other, three holes to each, as on wide film. Metres. */
export const WIDE = 9.2;
export const PITCH = 3.75;
export const HOLE = PITCH / 3;
export const FRAME = { half: 3.2, high: 1.8 };
const STEP = 0.5;
const rad = Math.PI / 180;

/** Metres, degrees of bend towards the side that is read, degrees of twist. */
type Piece = [length: number, bend: number, twist: number];
export type Spot = { p: Vector3; t: Vector3; n: Vector3; s: Vector3 };
const spot = (): Spot => ({ p: new Vector3(), t: new Vector3(), n: new Vector3(), s: new Vector3() });

export class Strip {
  readonly count: number;
  /** x, y, z, u; then the direction it goes; then the way its face looks. */
  readonly data: Float32Array;
  constructor(readonly u0: number, pieces: Piece[], from: Spot, ease = 6) {
    const ends = pieces.reduce((a, [l]) => [...a, a[a.length - 1] + l], [u0]);
    const long = ends[ends.length - 1] - u0;
    this.count = Math.floor(long / STEP) + 1;
    this.data = new Float32Array(this.count * 12);
    const rate = (u: number, k: 1 | 2) => {
      let v = 0;
      pieces.forEach((q, i) => {
        if (q[k]) v += ((q[k] * rad) / q[0]) * (ss(ends[i] - ease, ends[i] + ease, u) - ss(ends[i + 1] - ease, ends[i + 1] + ease, u));
      });
      return v;
    };
    const { p, t, n, s } = { p: from.p.clone(), t: from.t.clone(), n: from.n.clone(), s: new Vector3() };
    const q = new Quaternion();
    const w = new Vector3();
    const M = 8;
    const h = STEP / M;
    for (let i = 0; i < this.count; i++) {
      this.data.set([p.x, p.y, p.z, u0 + i * STEP, t.x, t.y, t.z, 0, n.x, n.y, n.z, 0], i * 12);
      for (let j = 0; j < M; j++) {
        const u = u0 + i * STEP + (j + 0.5) * h;
        s.crossVectors(t, n);
        // Bending turns it round its width, twisting round its length.
        w.copy(s).multiplyScalar(rate(u, 1)).addScaledVector(t, rate(u, 2));
        const a = w.length() * h;
        p.addScaledVector(t, h / 2);
        if (a > 1e-9) {
          q.setFromAxisAngle(w.normalize(), a);
          t.applyQuaternion(q).normalize();
          n.applyQuaternion(q);
          n.addScaledVector(t, -n.dot(t)).normalize();
        }
        p.addScaledVector(t, h / 2);
      }
    }
  }
  get u1() {
    return this.u0 + (this.count - 1) * STEP;
  }
  at(u: number, out: Spot = spot()): Spot {
    const x = clamp((u - this.u0) / STEP, 0, this.count - 1.001);
    const i = Math.floor(x);
    const f = x - i;
    const d = this.data;
    const g = (k: number) => lerp(d[i * 12 + k], d[i * 12 + 12 + k], f);
    out.p.set(g(0), g(1), g(2));
    out.t.set(g(4), g(5), g(6)).normalize();
    out.n.set(g(8), g(9), g(10));
    out.n.addScaledVector(out.t, -out.n.dot(out.t)).normalize();
    out.s.crossVectors(out.t, out.n);
    return out;
  }
}

/** Where the sun stands in the end, as in the drive: its compass angle and its height. */
export const SUN = { az: -0.7, el: 0.13 };
export const toSun = new Vector3(-Math.sin(SUN.az), 0, -Math.cos(SUN.az));

/** Number of the picture before which the lens stops, 1 to 4. The first metres are the road. */
export const STOPS = [30, 42, 60, 94].map((n) => n * PITCH);
export const RIDE = new Strip(-90, [
  [163, 0, 0],
  // Up like a wave, and over: the first two pictures.
  [44, 97, 0], [43, 90, 0],
  // Straight back over the place where it began, turning on its edge: the third.
  [14, -4, 0], [36, 0, 90], [30, 0, 0],
  // Flat again, and up into the light of the sun: the fourth.
  [34, 0, 90], [46, 92, 0], [26, 0, -40], [26, 0, 0],
  // Over, and down in a wide spiral.
  [36, 102, 0], [24, 0, 90], [330, 940, -210], [50, 0, -60], [90, -80, 0],
], { p: new Vector3(0, 0, 90), t: new Vector3(0, 0, -1), n: new Vector3(0, 1, 0), s: new Vector3(1, 0, 0) });

/** The axis of that spiral, and how deep it goes. Below it another length of film crosses: the fifth picture, seen from above. */
const well = (() => {
  const c = new Vector3();
  let low = 1e9;
  let n = 0;
  for (let u = 470; u < 730; u += 2, n++) {
    const { p } = RIDE.at(u);
    c.add(p);
    low = Math.min(low, p.y);
  }
  return c.divideScalar(n).setY(low - 15);
})();
/** The way the last scenes look: over the film, a little beside the sun. */
export const AHEAD = new Vector3(Math.sin(0.45), 0, -Math.cos(0.45));
export const FIFTH = 300 * PITCH;
export const CROSS = (() => {
  // From its middle to both ends it is the same: so it is built from one end that is found by going there.
  const half: Piece[] = [[46, 14, 0], [40, -70, 0], [60, 0, 0]];
  const side = new Vector3().crossVectors(AHEAD, new Vector3(0, 1, 0));
  const back = new Strip(0, half, { p: well.clone(), t: AHEAD.clone().negate(), n: new Vector3(0, 1, 0), s: side.clone().negate() });
  const end = back.at(back.u1);
  return new Strip(FIFTH - back.u1, [...half.slice().reverse(), ...half], { p: end.p, t: end.t.negate(), n: end.n, s: end.s.negate() });
})();

/** From here the loops of film fall into one single picture. */
export const LOCK = { eye: well.clone().addScaledVector(AHEAD, -150).setY(well.y + 26), right: new Vector3().crossVectors(AHEAD, new Vector3(0, 1, 0)) };
export { spot };
export const basis = (q: Spot, m: Matrix4) => m.makeBasis(q.s, q.n, new Vector3().copy(q.t).negate()).setPosition(q.p);
