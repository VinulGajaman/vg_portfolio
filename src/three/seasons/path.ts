/** The way of the lens: round the tree, metres from its foot. az: where the lens stands, degrees; 0 is the side of the last row of the Work. */
import { Matrix4, Quaternion, Vector3 } from "three";
import { glide } from "../glide";
import { lerp } from "../util";
import { TWIG } from "./year";

const [X, Y, Z] = TWIG.toArray();
/** t, az, how far away, height, what it looks at, roll, how wide, sharp at, how open, room for the words (narrow screens: under them; 0 … 1), the same to the side (−1 … 1), how far it looks ahead of its way, degrees. */
const ROWS: number[][] = [
  [0, -385.8, 165, -47, 0, -10, 0, 0, 48, 90, 0.4, 0, 0, 0],
  [0.62, -384, 122, -50, 0, -8, 0, 0, 52, 80, 0.4, 0, 0, 0],
  [1.0, -374, 78, -46, 0, -8, 0, 5, 58, 60, 0.4, 0, 0, 5],
  // Like a screw round the rock, close along the wall, up through the clouds.
  [1.36, -322, 45, -38, 0, -24, 0, 14, 68, 34, 0.5, 0, 0, 20],
  [1.72, -232, 35, -25, 0, -13, 0, 19, 76, 22, 0.5, 0, 0, 34],
  [2.08, -132, 31, -10, 0, -1, 0, 16, 74, 18, 0.6, 0.1, 0, 30],
  [2.4, -46, 29, 1.2, 0, 5.4, 0, 10, 62, 20, 0.8, 0.5, 0, 13],
  [2.7, 24, 23, 3.6, 0, 5.4, 0, 4, 52, 21, 1, 0.9, 0, 3],
  [2.98, 56, 22, 3.0, 0, 3.8, 0, 0, 47, 19, 1, 1, 0, 0],
  // Snow: a slow bow, low over the ground.
  [3.4, 70, 21.4, 2.5, 0, 3.0, 0, 0, 46, 17.5, 1, 1, 0, 0],
  [4.16, 87, 20, 2.3, 0, 3.1, 0, 0, 45, 16, 1, 1, 0, 0],
  // To one twig, and there is no hurry.
  [4.52, 93, 11.4, 4.7, X * 0.8, Y, Z * 0.8, -3, 42, 4, 0.8, 0.2, 0, 0],
  [4.86, 97.0, 8.2, 6.34, X, Y + 0.02, Z, -4, 36, 0.62, 0.32, 0, 0, 0],
  [5.18, 97.6, 8.34, 6.47, X, Y + 0.01, Z, 0, 34, 0.55, 0.3, 0, 0, 0],
  // The bud is open: it falls back and opens wide, and closes again while it still goes back. The tree stays, the world grows.
  [5.44, 94, 11.2, 5.0, X * 0.55, Y - 0.1, Z * 0.55, 3, 74, 6, 0.8, 0.2, 0.3, 0],
  [5.74, 83, 16.6, 2.2, 0, 5.9, 0, 2, 49, 16, 1, 1, 1, 0],
  // Blossom: low, looking up into it.
  [6.2, 62, 14.8, 1.35, 0, 6.2, 0, 0, 52, 14, 1, 1, 1, 0],
  [6.62, 42, 13.2, 1.3, 0, 6.4, 0, -4, 54, 12, 1, 0.9, 0.9, 0],
  // Up through the middle of the crown, once round itself, out at the top and straight on until everything lies under it.
  [6.84, 24, 8.4, 2.6, 0.2, 8.4, 0.6, -22, 62, 6, 0.8, 0.3, 0.3, 0],
  [7.04, 4, 4.6, 5.6, 0.4, 12, 1.2, -62, 70, 5, 0.8, 0, 0, 0],
  [7.24, -14, 3.6, 10.2, 0.2, 13.4, 0.8, -118, 72, 8, 0.8, 0, 0, 0],
  [7.46, -28, 5.4, 18, 0, 8, 0, -198, 66, 12, 0.8, 0, 0, 0],
  [7.7, -42, 5.2, 29.5, 0, 3, 0, -290, 54, 27, 0.8, 0.1, 0, 0],
  [7.92, -52, 13, 25, 0, 4.6, 0, -345, 49, 26, 0.8, 0.8, -0.5, 0],
  // Green: high over everything, slowly round.
  [8.12, -58, 20.5, 16, 0, 5.8, 0, -360, 47, 22, 0.8, 1.2, -1.35, 0],
  [8.84, -78, 21.5, 13, 0, 6, 0, -360, 46, 21, 0.8, 1.2, -1.35, 0],
  // A dive to the grass, and round the trunk while the leaves hang still in the air.
  [9.02, -98, 16.5, 9.4, 0, 5, 0, -370, 54, 16, 0.8, 0.6, -0.4, 0],
  [9.22, -134, 8.8, 2.8, 0, 4.4, 0, -379, 70, 8, 0.8, 0.1, 0, 0],
  [9.48, -196, 6.6, 1.15, 0, 5, 0, -375, 76, 6.4, 0.8, 0, 0, 0],
  [9.72, -227, 12, 1.4, 0, 5.4, 0, -364, 58, 12, 0.9, 0.5, 0, 0],
  // The sun behind it, low.
  [10.05, -234.5, 21.6, 2.1, 0, 5.2, 0, -360, 45, 21, 1, 1, 0, 0],
  [11.05, -240, 23.4, 1.7, 0, 5.3, 0, -360, 43, 23, 1, 1, 0, 0],
  // With the leaves over the edge, down to the clouds, and out over them.
  [11.4, -254, 24, 1.6, -5, 3.4, 10, -353, 50, 26, 0.8, 0.7, 0, 0],
  [11.8, -284, 28, -4.6, -20, -4, 42, -345, 60, 40, 0.5, 0.2, 0, 0],
  [12.2, -306, 36, -7.4, -32, -5, 76, -350, 62, 55, 0.4, 0, 0, 0],
  [13, -322, 54, 2.4, -27, -1, 94, -360, 56, 70, 0.4, 0, 0, 0],
];
const at = glide(ROWS.map((r) => r[0]), ROWS.map((r) => r.slice(1)));

const m = new Matrix4();
const q = new Quaternion();
const look = new Vector3();
const [UP, FRONT] = [new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
export type View = { fov: number; focus: number; open: number; room: number; side: number };
/** Eye (metres from the foot of the tree) and orientation at t. */
export function wayAt(t: number, portrait: number, eye: Vector3, turn: Quaternion): View {
  const r = at(t);
  const a = (r[0] * Math.PI) / 180;
  const far = r[1] * lerp(1, 1.42, portrait * r[10]);
  eye.set(Math.sin(a) * far, r[2], Math.cos(a) * far);
  look.set(r[3], r[4], r[5]);
  turn.setFromRotationMatrix(m.lookAt(eye, look, UP)).multiply(q.setFromAxisAngle(FRONT, (-r[6] * Math.PI) / 180));
  if (r[12]) turn.premultiply(q.setFromAxisAngle(UP, (-r[12] * Math.PI) / 180));
  return { fov: r[7], focus: r[8] * (far / r[1]), open: r[9], room: r[10], side: r[11] };
}
