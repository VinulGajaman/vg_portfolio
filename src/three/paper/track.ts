/** The way of the lens after the valley: a curve through places at given moments, one loop round the endless strip, and on. */
import { Vector3 } from "three";
import { clamp, lerp, ss } from "../util";

export type Key = [s: number, x: number, y: number, z: number];

/** Round the strip: when, where, how large, and how high over it the lens rides. */
export const RING = { from: 9.1, to: 10.4, y: 78, z: -850, r: 34, over: 3.7 };

const KEYS: Key[] = [
  [5.0, 0, 15, -168], [5.35, 0, 17, -204], [5.55, 1.5, 17.5, -262], [5.75, -1.5, 18, -332], [5.95, 0.5, 17, -408], [6.15, 0, 13, -468],
  [6.4, 0, 8.6, -503], [6.9, 2, 7.6, -540], [7.4, -2, 8.4, -577], [7.65, 0, 13, -604], [8.0, -7, 32, -672], [8.45, 6, 50, -766], [8.82, 0, 47.8, -832],
  [RING.from, 0, RING.y - RING.r + RING.over, RING.z],
  [RING.to, 0, RING.y - RING.r - RING.over, RING.z],
  [10.6, 0, 40.2, -864], [10.85, 0, 44, -888], [11.3, 0, 54, -930], [11.8, 0, 61, -962], [12.1, 0, 62, -974],
];

/** How far round the strip, 0 … 2π; slow at both ends. */
export const round = (s: number) => {
  const x = clamp((s - RING.from) / (RING.to - RING.from));
  return Math.PI * 2 * lerp(x, x * x * (3 - 2 * x), 0.72);
};
/** The strip at angle f: its middle, along, across, and up from it. After one round, up is down. */
export function strip(f: number, mid: Vector3, along: Vector3, up: Vector3) {
  const [c, s] = [Math.cos(f), Math.sin(f)];
  mid.set(0, RING.y - RING.r * c, RING.z - RING.r * s);
  along.set(0, s, -c);
  const [a, b] = [Math.cos(f / 2), Math.sin(f / 2)];
  up.set(-b, a * c, a * s);
}
export const STRIP = /* glsl */ `void strip(float f,out vec3 m,out vec3 w,out vec3 n){ float c=cos(f), s=sin(f), a=cos(f*.5), b=sin(f*.5); m=vec3(0.,${RING.y.toFixed(1)}-${RING.r.toFixed(1)}*c,${RING.z.toFixed(1)}-${RING.r.toFixed(1)}*s); vec3 i=vec3(0.,c,s); w=vec3(a,b*c,b*s); n=a*i-vec3(b,0.,0.); }`;

export class Track {
  private keys: Key[];
  private v: [number, number, number][];
  constructor(start: Key[]) {
    const k = (this.keys = [...start, ...KEYS]);
    const speed = (2 * Math.PI * RING.r * 0.28) / (RING.to - RING.from);
    this.v = k.map((_, i) => {
      if (k[i][0] === RING.from || k[i][0] === RING.to) return [0, 0, -speed];
      const [a, b, c] = [k[Math.max(0, i - 1)], k[i], k[Math.min(k.length - 1, i + 1)]];
      return [1, 2, 3].map((n) => {
        if (a === b) return (c[n] - b[n]) / (c[0] - b[0]);
        if (b === c) return (b[n] - a[n]) / (b[0] - a[0]);
        const [p, q] = [(b[n] - a[n]) / (b[0] - a[0]), (c[n] - b[n]) / (c[0] - b[0])];
        const [h0, h1] = [b[0] - a[0], c[0] - b[0]];
        // No overshoot: where it goes to and fro the curve is level.
        return p * q <= 0 ? 0 : (3 * (h0 + h1)) / ((2 * h1 + h0) / p + (h1 + 2 * h0) / q);
      }) as [number, number, number];
    });
  }
  private m = new Vector3();
  private n = new Vector3();
  at(s: number, out: Vector3) {
    if (s > RING.from && s < RING.to) {
      strip(round(s), out, this.m, this.n);
      return out.addScaledVector(this.n, RING.over);
    }
    const { keys: k, v } = this;
    let i = 0;
    while (i < k.length - 2 && s >= k[i + 1][0]) i++;
    const h = k[i + 1][0] - k[i][0];
    const t = clamp((s - k[i][0]) / h);
    const [t2, t3] = [t * t, t * t * t];
    const f = (n: number) => k[i][n + 1] * (2 * t3 - 3 * t2 + 1) + v[i][n] * h * (t3 - 2 * t2 + t) + k[i + 1][n + 1] * (3 * t2 - 2 * t3) + v[i + 1][n] * h * (t3 - t2);
    return out.set(f(0), f(1), f(2));
  }
}

/** Lean of the lens, in radians: on its side through the book, into the bends of the flock, and slowly upright after the strip. */
export const roll = (s: number) =>
  s >= RING.to - 1e-6
    ? Math.PI * (1 - ss(RING.to - 0.02, 11.02, s))
    : 1.36 * ss(5.56, 5.76, s) * ss(6.12, 5.94, s) - 0.42 * ss(7.6, 7.95, s) * ss(8.35, 8.1, s) + 0.36 * ss(8.2, 8.5, s) * ss(8.95, 8.7, s);
