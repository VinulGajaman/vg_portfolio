/** Where the sheets of water stand, when each has its scene, and the way of the lens between and through them. */
import { Quaternion, Matrix4, Vector3 } from "three";
import { begins } from "../script";
import { clamp } from "../util";
import { COUNT } from "./trace";
import { DECK } from "./world";

export type Sheet = { foot: Vector3; right: Vector3; normal: Vector3 };
const sheet = (x: number, z: number, yaw: number): Sheet => ({ foot: new Vector3(x, 0, z), right: new Vector3(Math.cos(yaw), 0, -Math.sin(yaw)), normal: new Vector3(Math.sin(yaw), 0, Math.cos(yaw)) });
export const SHEETS = [sheet(0, -27, 0), sheet(5, -66, -0.13), sheet(-2, -105, 0.165), sheet(-12, -144, 0.245), sheet(-19, -183, 0.165), sheet(-22.5, -222, 0.083)];
/** Screens after its beginning when the lens is in the water. */
export const THROUGH = 1.5;

/** At the end all of them stand in one wide curve round the lens. */
export const LAST = { eye: new Vector3(-26, 7.5, -249), far: 78, size: 0.57, step: 0.213, raised: 5.2 };
/** Which way sheet i stands from the lens; i may lie between two. */
export const bearing = (i: number) => -(i - (COUNT - 1) / 2) * LAST.step;
export const ENDING = Array.from({ length: COUNT }, (_, i) => {
  const a = bearing(i);
  return sheet(LAST.eye.x - Math.sin(a) * LAST.far, LAST.eye.z - Math.cos(a) * LAST.far, a);
});

/** Middle of the car's place at the end of the pier. */
export const STOP = 2;
const car = (x: number, y: number, z: number) => [x, y + DECK, z + STOP];
/** In front of sheet i: metres to the right, height, metres before it. */
const at = (i: number, u: number, y: number, w: number) => {
  const { foot, right, normal } = SHEETS[i];
  return [foot.x + right.x * u + normal.x * w, y, foot.z + right.z * u + normal.z * w];
};
type Row = [s: number, eye: number[], look: number[], roll: number, fov: number];
const b = Array.from({ length: COUNT }, (_, i) => begins(i));
/** Screen, eye, what it looks at, roll in degrees, how wide it sees. */
const ROWS: Row[] = [
  [1.75, car(-0.345, 1.0, 0.86), car(-0.345, 0.93, -3), 0, 60],
  // Out through the open door, and back until the whole car is in the picture.
  [1.96, car(-0.7, 1.0, 1.02), car(-0.62, 1.05, -4), 0, 59],
  [2.3, car(-1.6, 1.1, 1.5), car(-1.2, 1.4, -7), 0, 55],
  [2.58, car(-2.7, 1.3, 4.0), car(-1.1, 2.4, -14), -1.5, 50],
  [2.94, car(-3.5, 1.5, 9.2), car(-0.2, 4.6, -29), 0, 42],
  [3.38, car(-3.0, 1.75, 8.6), car(-0.1, 5.0, -29), 0, 41],
  [3.64, car(-0.5, 3.6, 0.5), car(0, 5.8, -29), 1, 43],
  [3.8, at(0, 0, 8.9, 5.2), at(0, 0.6, 8.8, -26), 0, 50],
  [b[0] + THROUGH, at(0, 0, 8.7, 0), at(0, 1.4, 8.4, -30), 0, 52],
  [4.17, at(0, 0.3, 8.0, -3.8), at(1, 0, 8.2, 0), 0, 52],
  // Down to the waves, and along them until the picture stands over the lens.
  [4.42, at(1, -4, 1.7, 34.4), at(1, -0.5, 8, 0), 0, 48],
  [4.85, at(1, -2.2, 1.35, 32), at(1, 0, 8.4, 0), 0, 46],
  [5.2, at(1, -0.6, 2.2, 28), at(1, 0, 8.7, 0), -2, 46],
  [5.36, at(1, 0, 8.0, 14), at(1, 0, 9.2, 0), -6, 48],
  [5.47, at(1, 0, 9.3, 4.8), at(1, 0, 9.2, -20), -3, 52],
  [b[1] + THROUGH, at(1, 0, 9.4, 0), at(1, -1, 9, -30), 0, 53],
  [5.82, at(1, -0.4, 9.2, -4), at(2, -4, 8.6, 0), 2, 52],
  // Sideways past the next one, so near that the light runs along it, and round to its front.
  [6.12, at(2, -20, 5.2, 20), at(2, -5, 8.4, 0), 5, 48],
  [6.5, at(2, -9, 6.8, 32), at(2, -0.6, 8.8, 0), 1.5, 43],
  [6.85, at(2, -1.5, 8.2, 31), at(2, 0, 9, 0), 0, 42],
  [7.11, at(2, 0.4, 9, 5), at(2, 0.2, 9, -20), 0, 50],
  [b[2] + THROUGH, at(2, 0.4, 9, 0), at(2, 0, 9.4, -30), 0, 52],
  [7.45, at(2, 0.4, 9.6, -4), at(3, 2, 9, 0), -2, 50],
  // High over the sea; at the end over the crest and down on the other side.
  [7.78, at(3, 9, 17, 34.6), at(3, 0.6, 8, 0), -4, 44],
  [8.2, at(3, 2.5, 13.5, 32), at(3, 0, 8.6, 0), -1, 42],
  [8.52, at(3, 0.4, 12, 29), at(3, 0, 9, 0), 0, 42],
  [8.79, at(3, 0, 19.6, 5), at(3, 0, 12, -14), 0, 54],
  [b[3] + THROUGH, at(3, 0, 20.6, 0), at(3, 0, 7, -20), 0, 57],
  [9.12, at(3, 0, 18.6, -6), at(4, -1, 7, 0), 0, 54],
  // Once round its own axis, through the middle.
  [9.45, at(4, 4, 9.5, 34.6), at(4, 0, 8.6, 0), 2, 44],
  [9.85, at(4, 1.2, 9, 32), at(4, 0, 9, 0), 0, 42],
  [10.2, at(4, 0.2, 9, 29), at(4, 0, 9, 0), 0, 42],
  [10.42, at(4, 0, 9, 4.8), at(4, 0, 9, -20), 100, 52],
  [b[4] + THROUGH, at(4, 0, 9, 0), at(4, 0, 9, -26), 190, 54],
  [10.75, at(4, 0, 9, -4.4), at(5, 0, 9, 0), 268, 52],
  // From a little to the left, slowly to the middle.
  [11.02, at(5, 0.6, 9, 34), at(5, 0, 9, 0), 360, 42],
  [11.4, at(5, 0.4, 9, 32.5), at(5, 0, 9, 0), 360, 41],
  [11.86, at(5, 0, 9, 30), at(5, 0, 9, 0), 360, 41],
  [12.06, at(5, 0, 9.1, 5), at(5, 0, 9.2, -20), 360, 50],
  [b[5] + THROUGH, at(5, 0, 9.2, 0), at(5, 0, 9.4, -26), 360, 53],
  [12.42, at(5, -0.4, 9.4, -4.4), [LAST.eye.x, 9, LAST.eye.z - LAST.far], 360, 52],
  [12.95, LAST.eye.toArray(), [LAST.eye.x, 7.6, LAST.eye.z - LAST.far], 360, 46],
  [13.6, [LAST.eye.x, 6.6, LAST.eye.z - 3], [LAST.eye.x, 7.2, LAST.eye.z - LAST.far], 360, 48],
  [14.1, [LAST.eye.x, 5.6, LAST.eye.z - 6], [LAST.eye.x, 7, LAST.eye.z - LAST.far], 360, 49],
  [15, [LAST.eye.x, 1.2, LAST.eye.z - 30], [LAST.eye.x, 6, LAST.eye.z - LAST.far], 360, 56],
];

const X = ROWS.map((r) => r[0]);
const Y = ROWS.map(([, e, l, roll, fov]) => [...e, ...l, roll, fov]);
const n = ROWS.length;
/** Slopes that never swing over a key: what stands still there stands still, and nothing is overshot. */
const SLOPE = Y[0].map((_, k) => {
  const d = X.slice(1).map((x, i) => (Y[i + 1][k] - Y[i][k]) / (x - X[i]));
  return X.map((_, i) => {
    if (i === 0 || i === n - 1) return 0;
    const [p, q] = [d[i - 1], d[i]];
    if (p * q <= 0) return 0;
    const [h0, h1] = [X[i] - X[i - 1], X[i + 1] - X[i]];
    const [w0, w1] = [2 * h1 + h0, h1 + 2 * h0];
    return (w0 + w1) / (w0 / p + w1 / q);
  });
});
const out = new Array<number>(8);
function sample(s: number) {
  const x = clamp(s, X[0], X[n - 1]);
  let i = 0;
  while (i < n - 2 && x > X[i + 1]) i++;
  const h = X[i + 1] - X[i];
  const t = (x - X[i]) / h;
  const [t2, t3] = [t * t, t * t * t];
  for (let k = 0; k < 8; k++) out[k] = Y[i][k] * (2 * t3 - 3 * t2 + 1) + SLOPE[k][i] * h * (t3 - 2 * t2 + t) + Y[i + 1][k] * (3 * t2 - 2 * t3) + SLOPE[k][i + 1] * h * (t3 - t2);
  return out;
}
const m = new Matrix4();
const up = new Vector3(0, 1, 0);
const look = new Vector3();
const q = new Quaternion();
/** Eye, orientation and lens at s. */
export function lensAt(s: number, eye: Vector3, turn: Quaternion) {
  const r = sample(s);
  eye.set(r[0], r[1], r[2]);
  look.set(r[3], r[4], r[5]);
  turn.setFromRotationMatrix(m.lookAt(eye, look, up)).multiply(q.setFromAxisAngle(new Vector3(0, 0, 1), (-r[6] * Math.PI) / 180));
  return r[7];
}
