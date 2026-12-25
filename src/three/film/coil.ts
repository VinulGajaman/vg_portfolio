/**
 * The last length of film: five wide loops that hang in the air one behind the other. From one single place they close to
 * one picture; then three of them come forward, and at the end all of it is wound up. Reckoned anew for every picture.
 */
import { Vector3 } from "three";
import { lerp, ss } from "../util";
import { AHEAD, LOCK, PITCH, WIDE } from "./strip";

export const TURNS = 5;
/** Number of the picture right above the middle of loop k. */
export const middle = (k: number) => 500 + 100 * k;
const HALF = 70;
const TAIL = 90;
/** How far away each loop hangs when they close to one picture. From there every one covers its own part of it. */
const FAR = [52, 38, 61, 43, 56];
const wides = FAR.map((d) => WIDE / d);
const total = wides.reduce((a, b) => a + b, 0);
const mids = wides.map((w, i) => wides.slice(0, i).reduce((a, b) => a + b, 0) + w / 2 - total / 2);
/** Half the width and height of that picture, for distance 1. */
export const ONE = { x: (total / 2) * 0.985, y: ((total / 2) * 0.985 * 9) / 16 };
/** Radius of the hole of the roll and of the full roll; how far away its middle is. */
export const ROLL = { hole: 4.4, full: 13.5, far: 44 };
export const further = (portrait: number) => 1 + 0.95 * portrait;

/** Before they close, so far each of them is out to its side: the lens comes backwards through the middle. */
const OPEN = [-26, -19, 21, 27, 36];

export type Coil = { open: number; gather: number; wind: number; full: number; time: number; portrait: number };

export class Loops {
  /** First sample and number of samples of each piece. */
  readonly pieces: [number, number][] = [];
  readonly count: number;
  readonly data: Float32Array;
  private p = new Vector3();
  private t = new Vector3();
  private n = new Vector3();
  private s = new Vector3();
  private x = new Float32Array(400);
  private y = new Float32Array(400);
  private z = new Float32Array(400);
  private l = new Float32Array(400);
  constructor() {
    let at = 0;
    for (let k = 0; k < TURNS; k++) {
      const n = HALF * 2 + 1 + (k === TURNS - 1 ? TAIL : 0);
      this.pieces.push([at, n]);
      at += n;
    }
    this.count = at;
    this.data = new Float32Array(Math.ceil(at / 1024) * 1024 * 12);
  }

  /** open: 1 wide apart … 0 in place. gather: 0 one picture … 1 three loops side by side. wind: 0 hanging … 1 rolled up. */
  set({ open, gather, wind, full, time, portrait }: Coil) {
    const { x, y, z, l, data, p, t, n, s } = this;
    const far = further(portrait);
    // While they come together no loop may cut through the next one: each lies a little inside the one before it.
    const inside = (k: number) => lerp(0.95, 0.05, ss(0.5, 0.95, wind)) * (TURNS - 1 - k);
    const apart = ss(0, 0.13, wind) * ss(0.9, 0.5, wind);
    const front = (k: number) => {
      const g = ss(0.07 * Math.abs(k - 2), 0.75 + 0.12 * Math.abs(k - 2), gather);
      const o = k - 2;
      const side = Math.abs(o) > 1.5;
      const d0 = FAR[k] * far;
      const d1 = side ? 66 : lerp(27.5 - 1.6 * Math.abs(o), 25, portrait);
      const w = ss(0, 0.8, wind);
      // On their way they swing out a little, each to its own side.
      const swing = Math.sin(Math.PI * g) * (o === 0 ? 0 : Math.sign(o) * 3.4);
      return { d: lerp(lerp(d0, d1, g), ROLL.far - full + inside(k), w) + (side ? 0 : -1.7 * o * apart), x: lerp(lerp(mids[k] * FAR[k], side ? Math.sign(o) * 41 : o * lerp(9.9, 10.3, portrait), g) + swing + OPEN[k] * open, 0, ss(0, 0.62, wind)), yaw: lerp((side ? 0 : -o * 0.24 * g) + OPEN[k] * 0.03 * open, 0, ss(0, 0.2, wind)) };
    };
    for (let k = 0; k < TURNS; k++) {
      const [at, count] = this.pieces[k];
      const [a, b, c] = [front(Math.max(0, k - 1)), front(k), front(Math.min(TURNS - 1, k + 1))];
      const R = Math.max(1.2, full - inside(k));
      const w = ss(0.1 * (TURNS - 1 - k), 0.6 + 0.1 * (TURNS - 1 - k), wind);
      const H = lerp(46 + 5 * Math.sin(k * 2.1), R, w);
      const D = lerp(13 + 2.5 * Math.cos(k * 1.7), R, w);
      for (let i = 0; i < count; i++) {
        const j = i - HALF;
        const tail = j > HALF / 2 && k === TURNS - 1;
        let th = (j / HALF) * Math.PI;
        if (tail) th = Math.PI / 2;
        const e = th < 0 ? a : c;
        const m = ss(1.7, Math.PI, Math.abs(th)) * 0.5;
        let [yy, dd] = [H * Math.sin(th), D * (1 - Math.cos(th))];
        const over = tail ? (j - HALF / 2) / (HALF + TAIL - HALF / 2) : 0;
        if (tail) {
          // The film that is still to be wound comes in from far away, over the clouds.
          const long = 14 * over + 330 * over * over;
          yy = lerp(H + long, R + long * 0.05 * over, w);
          dd = lerp(D, R + long, w);
        } else if (k === 0 && th < -Math.PI / 2) {
          const long = (-th - Math.PI / 2) * 46;
          yy = lerp(-H - long * 1.6, yy, w);
          dd = lerp(D, dd, w);
        }
        const xx = lerp(b.x, e.x, m);
        // A little loose, as long as nothing pulls at it.
        const loose = (1 - w) * ss(0.35, 1.3, Math.abs(th));
        const [cy, sy] = [Math.cos(b.yaw), Math.sin(b.yaw)];
        x[i] = xx + dd * sy + loose * (1.6 * Math.sin(yy * 0.05 + k * 2 + time * 0.23) + (k - 2) * 0.6);
        y[i] = yy;
        z[i] = lerp(b.d, e.d, m) + dd * cy + loose * 1.5 * Math.sin(yy * 0.07 + k + time * 0.31);
      }
      l[0] = 0;
      for (let i = 1; i < count; i++) l[i] = l[i - 1] + Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1], z[i] - z[i - 1]);
      const mid = l[HALF];
      const base = (middle(k) + 0.5) * PITCH;
      // Where one loop goes over into the next, a picture ends: so nothing jumps there.
      const fit = (q: number) => (Math.max(1, Math.round(q / PITCH)) * PITCH) / q;
      const [f0, f1] = [fit(mid), fit(l[2 * HALF] - mid)];
      const yaw = b.yaw;
      for (let i = 0; i < count; i++) {
        const o = Math.floor((at + i) / 1024) * 3072;
        const q = (o + ((at + i) % 1024)) * 4;
        const [h, g] = [Math.max(0, i - 1), Math.min(count - 1, i + 1)];
        p.copy(LOCK.eye).addScaledVector(LOCK.right, x[i]).addScaledVector(AHEAD, z[i]);
        p.y += y[i];
        t.set(0, y[g] - y[h], 0).addScaledVector(LOCK.right, x[g] - x[h]).addScaledVector(AHEAD, z[g] - z[h]).normalize();
        s.copy(LOCK.right).multiplyScalar(Math.cos(yaw)).addScaledVector(AHEAD, -Math.sin(yaw));
        s.addScaledVector(t, -s.dot(t)).normalize();
        n.crossVectors(s, t);
        data.set([p.x, p.y, p.z, base + (l[i] - mid) * (i < HALF ? f0 : f1)], q);
        data.set([t.x, t.y, t.z, 0], q + 4096);
        data.set([n.x, n.y, n.z, 0], q + 8192);
      }
    }
  }
}
