/**
 * A sheet that folds itself into a paper plane, crease after crease, as hands would do it. The sheet is cut along all its
 * creases beforehand; every face then knows which folds move it. A fold turns its faces about the crease and nothing
 * else, so no face is ever bent or stretched.
 */
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Vector3 } from "three";
import { ss } from "../util";

type P = [number, number];
type Face = { rest: P[]; now: P[]; moves: number[]; layer: number; thick: number };
/** A crease: through `at`, along `dir`; faces on its left side move. */
type Crease = { at: P; dir: P };

const LONG = 1.414;
const KEEL = 0.105;
const side = (c: Crease, p: P) => c.dir[0] * (p[1] - c.at[1]) - c.dir[1] * (p[0] - c.at[0]);
const norm = (x: number, y: number): P => [x / Math.hypot(x, y), y / Math.hypot(x, y)];
const NOSE: P = [0, LONG];
const A = Math.PI / 8;
/** Corners to the middle, once more, then in half and the wings out. */
const CREASES: Crease[] = [
  { at: NOSE, dir: norm(1, -1) },
  { at: NOSE, dir: norm(1, 1) },
  { at: NOSE, dir: norm(Math.sin(A), -Math.cos(A)) },
  { at: NOSE, dir: norm(Math.sin(A), Math.cos(A)) },
  { at: [KEEL, 0], dir: [0, -1] },
  { at: [-KEEL, 0], dir: [0, 1] },
  { at: [0, 0], dir: [0, -1] },
  { at: [0, 0], dir: [0, 1] },
];
/** When each fold runs, as a share of the whole, and how far it turns. */
const WHEN: [number, number][] = [[0.02, 0.24], [0.1, 0.32], [0.34, 0.54], [0.4, 0.6], [0.72, 1], [0.72, 1], [0.6, 0.86], [0.6, 0.86]];
const FLAT = -Math.PI * 0.994;
const TURN = [FLAT, FLAT, FLAT, FLAT, 1.36, 1.36, -1.42, -1.42];

function split(face: P[], twin: P[], c: Crease): [P[], P[], P[], P[]] {
  const out: [P[], P[], P[], P[]] = [[], [], [], []];
  face.forEach((p, i) => {
    const j = (i + 1) % face.length;
    const a = side(c, p);
    const b = side(c, face[j]);
    if (a >= -1e-7) {
      out[0].push(p);
      out[1].push(twin[i]);
    }
    if (a <= 1e-7) {
      out[2].push(p);
      out[3].push(twin[i]);
    }
    if (a * b < -1e-12) {
      const t = a / (a - b);
      const mid = (u: P, v: P): P => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t];
      const [m, n] = [mid(p, face[j]), mid(twin[i], twin[j])];
      out[0].push(m); out[1].push(n); out[2].push(m); out[3].push(n);
    }
  });
  return out;
}
const area = (p: P[]) => Math.abs(p.reduce((s, a, i) => s + a[0] * p[(i + 1) % p.length][1] - a[1] * p[(i + 1) % p.length][0], 0)) / 2;
const inside = (p: P[], [x, y]: P) => {
  let s = 0;
  return p.every((a, i) => {
    const b = p[(i + 1) % p.length];
    const c = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
    if (Math.abs(c) < 1e-9) return true;
    if (!s) s = Math.sign(c);
    return Math.sign(c) === s;
  });
};

export class Dart {
  readonly geometry = new BufferGeometry();
  private at: Float32Array;
  private corners: { rest: P; moves: number[]; layer: number }[] = [];
  private v = new Vector3();

  constructor() {
    const start: P[] = [[-0.5, 0], [0.5, 0], [0.5, LONG], [-0.5, LONG]];
    let faces: Face[] = [{ rest: start, now: start, moves: [], layer: 0, thick: 1 }];
    CREASES.forEach((c, i) => {
      const flat = i < 4;
      faces = faces.flatMap((f) => {
        const [ln, lr, rn, rr] = split(f.now, f.rest, c);
        const parts: Face[] = [];
        if (rn.length > 2 && area(rn) > 1e-6) parts.push({ ...f, now: rn, rest: rr, moves: [...f.moves] });
        if (ln.length > 2 && area(ln) > 1e-6) {
          const [dx, dy] = c.dir;
          const over = ln.map(([x, y]): P => {
            const k = 2 * ((x - c.at[0]) * dx + (y - c.at[1]) * dy);
            return [2 * c.at[0] + k * dx - x, 2 * c.at[1] + k * dy - y];
          });
          parts.push({ ...f, now: flat ? over : ln, rest: lr, moves: [...f.moves, i], layer: flat ? 1 + Math.floor(i / 2) + (1 - f.layer) * 0.2 : f.layer });
        }
        return parts;
      });
    });
    for (const f of faces) {
      const mid = f.now.reduce((s, p): P => [s[0] + p[0] / f.now.length, s[1] + p[1] / f.now.length], [0, 0] as P);
      f.thick = faces.filter((o) => inside(o.now, mid)).length;
    }
    const uv: number[] = [];
    const thick: number[] = [];
    for (const f of faces)
      for (let k = 1; k < f.rest.length - 1; k++)
        for (const j of [0, k, k + 1]) {
          this.corners.push({ rest: f.rest[j], moves: f.moves, layer: f.layer });
          uv.push(f.rest[j][0], f.rest[j][1]);
          thick.push(f.thick);
        }
    this.at = new Float32Array(this.corners.length * 3);
    const b = new BufferAttribute(this.at, 3);
    b.setUsage(DynamicDrawUsage);
    this.geometry.setAttribute("position", b);
    this.geometry.setAttribute("aUv", new BufferAttribute(new Float32Array(uv), 2));
    this.geometry.setAttribute("aThick", new BufferAttribute(new Float32Array(thick), 1));
  }

  /** t: 0 a flat sheet … 1 a plane; `flap`: a little play in the wings. Nose towards -z, wings along x, up is y. */
  fold(t: number, flap: number) {
    const { v } = this;
    const turn = WHEN.map(([a, b], i) => TURN[i] * ss(a, b, t) * (i === 4 || i === 5 ? 1 + flap : 1));
    this.corners.forEach(({ rest, moves, layer }, n) => {
      v.set(rest[0], rest[1], 0);
      let lifted = false;
      for (const i of [...moves, -1]) {
        // The layers lie on each other.
        if (!lifted && (i > 3 || i < 0)) {
          v.z += layer * 0.004 * Math.min(1, t * 3);
          lifted = true;
        }
        if (i < 0) break;
        const { at, dir } = CREASES[i];
        const [x, y, z] = [v.x - at[0], v.y - at[1], v.z];
        const [c, s] = [Math.cos(turn[i]), Math.sin(turn[i])];
        // Along the crease, across it in the sheet, and out of the sheet.
        const l = x * dir[0] + y * dir[1];
        const w = -x * dir[1] + y * dir[0];
        const [w1, z1] = [w * c + z * s, z * c - w * s];
        v.set(at[0] + l * dir[0] - w1 * dir[1], at[1] + l * dir[1] + w1 * dir[0], z1);
      }
      this.at[n * 3] = v.x;
      this.at[n * 3 + 1] = v.z;
      this.at[n * 3 + 2] = LONG * 0.42 - v.y;
    });
    this.geometry.getAttribute("position").needsUpdate = true;
  }
}
