/** The way of the lens: along the film, round it, down through its spiral and at last into the roll. */
import { Matrix4, Quaternion, Vector3 } from "three";
import { clamp, lerp, ss } from "../util";
import { further, ROLL } from "./coil";
import { AHEAD, CROSS, FIFTH, LOCK, RIDE, spot, STOPS, type Strip } from "./strip";

/** Screen; metres along the film, to its right, over it; looks down, rolled, turned round the film: degrees; how wide it sees. */
type Key = [s: number, u: number, side: number, over: number, down: number, roll: number, round: number, fov: number];
const [A, B, C, D] = STOPS;
/** Along the first length: past the first three pictures. */
const FIRST: Key[] = [
  [0.9, 4, 0, 4.7, 17, 0, 0, 56],
  [1.35, 16, 0, 4.2, 9, 0, 0, 57],
  [1.85, 46, 0, 3.7, 7, 0, 0, 58],
  [2.22, 82, 0, 5.2, 24, 0, 0, 54],
  [2.5, A - 9, 0.3, 8.4, 68, 0, 0, 46],
  [2.76, A - 0.7, 0.45, 8.6, 90, 0, 0, 42],
  [3.52, A + 0.5, -0.25, 7.6, 90, 0, 0, 42],
  [3.72, A + 6, 0, 8.0, 72, 2, 0, 47],
  [3.95, A + 23, 0, 7.4, 46, 9, 0, 56],
  [4.2, B - 6, 0.2, 8.8, 80, 3, 0, 49],
  [4.42, B - 0.5, 0.4, 8.6, 90, 0, 0, 42],
  [5.17, B + 0.6, -0.25, 7.6, 90, 0, 0, 42],
  // Round its edge, thin as a hair, to the other side.
  [5.36, B + 9, 0, 9.4, 90, 0, -22, 46],
  [5.62, B + 34, 0, 10.6, 88, -6, -92, 50],
  [5.9, C - 5, 0.2, 10.4, 90, 0, -168, 46],
  [6.08, C - 0.5, 0.4, 8.6, 90, 0, -180, 42],
  [6.83, C + 0.6, -0.25, 7.6, 90, 0, -180, 42],
  [7.0, C + 4, 0, 10.5, 86, 0, -180, 44],
];
/** Up the light that the sun throws through the fourth. */
const SECOND: Key[] = [
  [7.53, D - 7.4, 1.5, 47, 80.5, -7, -180, 40],
  [7.69, D - 5.4, 1, 34, 81.5, -4, -180, 41],
  [8.0, D - 0.6, 0.4, 9.0, 89.5, 0, -180, 42],
  [8.56, D + 0.5, -0.25, 7.7, 90, 0, -180, 42],
];
/** Down through the middle of the spiral, on to the fifth. */
const THIRD: Key[] = [
  [9.0, FIFTH - 2, 0, 92, 90, -170, 0, 58],
  [9.16, FIFTH, 0, 66, 90, -110, 0, 62],
  [9.36, FIFTH, 0.3, 19, 90, -22, 0, 54],
  [9.52, FIFTH - 0.4, 0.4, 8.9, 90, 0, 0, 43],
  [10.26, FIFTH + 0.5, -0.2, 7.7, 90, 0, 0, 42],
];

/** Slopes that never swing over a key: what stands still there stands still. */
function spline(keys: Key[]) {
  const n = keys.length;
  const w = keys[0].length;
  const slope = Array.from({ length: n }, (_, i) => Array.from({ length: w }, (_, k) => {
    if (i === 0 || i === n - 1) return 0;
    const [h0, h1] = [keys[i][0] - keys[i - 1][0], keys[i + 1][0] - keys[i][0]];
    const [p, q] = [(keys[i][k] - keys[i - 1][k]) / h0, (keys[i + 1][k] - keys[i][k]) / h1];
    if (p * q <= 0) return 0;
    const [w0, w1] = [2 * h1 + h0, h1 + 2 * h0];
    return (w0 + w1) / (w0 / p + w1 / q);
  }));
  return (s: number) => {
    const x = clamp(s, keys[0][0], keys[n - 1][0]);
    let i = 0;
    while (i < n - 2 && x > keys[i + 1][0]) i++;
    const h = keys[i + 1][0] - keys[i][0];
    const t = (x - keys[i][0]) / h;
    const [t2, t3] = [t * t, t * t * t];
    return keys[i].map((a, k) => a * (2 * t3 - 3 * t2 + 1) + slope[i][k] * h * (t3 - 2 * t2 + t) + keys[i + 1][k] * (3 * t2 - 2 * t3) + slope[i + 1][k] * h * (t3 - t2)) as unknown as Key;
  };
}

type Pose = { eye: Vector3; turn: Quaternion; fov: number };
const m = new Matrix4();
const rad = Math.PI / 180;
const X = new Vector3(1, 0, 0);
const Z = new Vector3(0, 0, 1);
const q1 = spot();
const looks = (eye: Vector3, at: Vector3, fov: number, up = new Vector3(0, 1, 0)): Pose => ({ eye, turn: new Quaternion().setFromRotationMatrix(m.lookAt(eye, at, up)), fov });
const local = (x: number, y: number, z: number) => LOCK.eye.clone().addScaledVector(LOCK.right, x).addScaledVector(AHEAD, z).add(new Vector3(0, y, 0));

export const FROM = 0.9;
/** How far it goes on towards the last wall of pictures. */
export const CLOSE = 6.5;
/** On a phone held upright it stands before one length of film after the other. */
export const NEARER = 8;
const TO = 17;
const STEP = 0.01;

/** The whole way for one shape of screen, smoothed once more, so that nothing ever jerks. */
export class Way {
  private table: Float64Array;
  private n = Math.round((TO - FROM) / STEP) + 1;
  constructor(private portrait: number) {
    const raw = Array.from({ length: this.n }, (_, i) => this.told(FROM + i * STEP));
    // Neighbouring turns the same way round.
    for (let i = 1; i < raw.length; i++) if (raw[i].turn.dot(raw[i - 1].turn) < 0) raw[i].turn.set(-raw[i].turn.x, -raw[i].turn.y, -raw[i].turn.z, -raw[i].turn.w);
    this.table = new Float64Array(this.n * 8);
    const W = 9;
    const g = Array.from({ length: 2 * W + 1 }, (_, i) => Math.exp(-(((i - W) / 4) ** 2) / 2));
    for (let i = 0; i < this.n; i++) {
      const v = new Array<number>(8).fill(0);
      let sum = 0;
      // At both ends it keeps exactly what was told.
      const w = Math.min(W, i, this.n - 1 - i);
      for (let j = -w; j <= w; j++) {
        const r = raw[i + j];
        const k = g[j + W];
        [r.eye.x, r.eye.y, r.eye.z, r.turn.x, r.turn.y, r.turn.z, r.turn.w, r.fov].forEach((a, c) => (v[c] += a * k));
        sum += k;
      }
      this.table.set(v.map((a) => a / sum), i * 8);
    }
  }

  private on(strip: Strip, key: Key): Pose {
    const [, u, side, over, down, roll, round, fov] = key;
    const { p, t, n, s } = strip.at(u, q1);
    const far = 1 + 0.4 * this.portrait * (over < 15 ? 1 : 0.3);
    const [c, d] = [Math.cos(round * rad), Math.sin(round * rad)];
    const N = n.clone().multiplyScalar(c).addScaledVector(s, d);
    const S = new Vector3().crossVectors(t, N);
    const eye = p.clone().addScaledVector(N, over * far).addScaledVector(S, side * (1 - this.portrait));
    const turn = new Quaternion().setFromRotationMatrix(m.makeBasis(S, N, t.clone().negate()));
    turn.multiply(new Quaternion().setFromAxisAngle(X, -down * rad)).multiply(new Quaternion().setFromAxisAngle(Z, roll * rad));
    return { eye, turn, fov };
  }

  /** From one pose to another, by way of some places, slowly at both ends. */
  private over(s: number, a: number, b: number, poses: Pose[]): Pose {
    const n = poses.length - 1;
    const x = ss(a, b, s) * n;
    const i = Math.min(n - 1, Math.floor(x));
    const f = x - i;
    const P = (j: number) => poses[clamp(j, 0, n)].eye;
    const eye = new Vector3();
    for (const k of ["x", "y", "z"] as const) {
      const [p0, p1, p2, p3] = [P(i - 1)[k], P(i)[k], P(i + 1)[k], P(i + 2)[k]];
      eye[k] = p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)));
    }
    return { eye, turn: poses[i].turn.clone().slerp(poses[i + 1].turn, f), fov: lerp(poses[i].fov, poses[i + 1].fov, f) };
  }

  private told(s: number): Pose {
    const [f1, f2, f3] = [first(s), second(s), third(s)];
    if (s <= 7.0) return this.on(RIDE, f1);
    if (s < 7.53) return this.over(s, 7.0, 7.53, [this.on(RIDE, first(7)), this.on(RIDE, second(7.53))]);
    if (s <= 8.56) return this.on(RIDE, f2);
    if (s < 9.0) {
      const [a, b] = [this.on(RIDE, second(8.56)), this.on(CROSS, third(9.0))];
      const c = b.eye;
      return this.over(s, 8.56, 9.0, [a, looks(new Vector3(lerp(a.eye.x, c.x, 0.1) - 9, lerp(a.eye.y, c.y, 0.72), lerp(a.eye.z, c.z, 0.25)), new Vector3(c.x, c.y - 30, c.z), 54), b]);
    }
    if (s <= 10.26) return this.on(CROSS, f3);
    const lock: Pose = { eye: LOCK.eye.clone(), turn: looks(LOCK.eye, local(0, 0, 10), 42).turn, fov: 42 };
    if (s < 11.2) {
      const a = this.on(CROSS, third(10.26));
      const v = new Vector3().lerpVectors(a.eye, lock.eye, 0.4).addScaledVector(LOCK.right, -3);
      v.y += 9;
      return this.over(s, 10.26, 11.2, [a, looks(v, v.clone().add(AHEAD).add(new Vector3(0, -0.35, 0)), 52), lock]);
    }
    const wall: Pose = { ...lock, eye: local(0, 0, lerp(CLOSE, NEARER, this.portrait)) };
    if (s <= 15.1) return this.over(s, 12.35, 13.2, [lock, wall]);
    // Round the roll to its side, and through the hole in its middle.
    const M = ROLL.far * lerp(1, further(1) * 0.9, 0);
    const far = lerp(1, 1.5, this.portrait);
    const mid = local(0, 0, M);
    const r1 = looks(local(27 * far, 5, M - 37 * far), mid, 44);
    const r2 = looks(local(41 * far, 2.5, M - 9), mid, 42);
    const end = looks(local(7.4, 0, M), mid, 42);
    if (s < 16.05) return this.over(s, 15.1, 16.05, [wall, r1, r2]);
    // Falling: slowly at first.
    const t = clamp((s - 16.05) / 0.95);
    const e = t * t * (1.6 - 0.6 * t);
    const eye = r2.eye.clone().lerp(end.eye, e);
    eye.addScaledVector(AHEAD, 9 * (ss(0, 0.7, t) - e));
    eye.y -= 2.5 * (ss(0, 0.7, t) - e);
    return { eye, turn: looks(eye, mid, 42).turn, fov: 42 };
  }

  at(s: number, eye: Vector3, turn: Quaternion) {
    const x = clamp((s - FROM) / STEP, 0, this.n - 1.001);
    const i = Math.floor(x) * 8;
    const f = x - Math.floor(x);
    const g = (k: number) => lerp(this.table[i + k], this.table[i + 8 + k], f);
    eye.set(g(0), g(1), g(2));
    turn.set(g(3), g(4), g(5), g(6)).normalize();
    return g(7);
  }
}
const [first, second, third] = [spline(FIRST), spline(SECOND), spline(THIRD)];
