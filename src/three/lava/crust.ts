/**
 * The crust of the ball, broken as cooled lava breaks: cells round a few dozen centres, with rough edges that fit each
 * other, each one a solid piece with a back and sides. Two large plates carry names. Nine boulders lie inside.
 * Everything is one geometry; aStone.y says to which piece a point belongs. Metres, about the middle of the ball.
 */
import { BufferAttribute, BufferGeometry, Vector3 } from "three";
import { clamp, lerp, rng, ss } from "../util";

/** Outer skin, a little over the black ball that it grows from; inner skin; the molten ball in it. */
export const SKIN = 3.65;
export const BACK = 3.0;
export const MOLTEN = 2.98;
/** Radius of a boulder, and how wide the field of a name on it is. */
export const STONE = 1.36;
export const FIELD = 2.42;
/** Width of the page on the two large plates. */
export const PAGE = 4.25;

export type Piece = { kind: "plate" | "page" | "stone"; /** Which way it lies from the middle. */ dir: Vector3; pivot: Vector3; /** Its radius. */ size: number; page: number };

const hash = (x: number, y: number, z: number) => {
  let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440670441)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
const noise = (x: number, y: number, z: number) => {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const s = (t: number) => t * t * (3 - 2 * t);
  const [u, v, w] = [s(x - i), s(y - j), s(z - k)];
  const e = (b: number, c: number) => lerp(hash(i, j + b, k + c), hash(i + 1, j + b, k + c), u);
  return lerp(lerp(e(0, 0), e(1, 0), v), lerp(e(0, 1), e(1, 1), v), w);
};
const fbm = (x: number, y: number, z: number) => noise(x, y, z) * 0.57 + noise(x * 2.1 + 5, y * 2.1, z * 2.1) * 0.29 + noise(x * 4.3, y * 4.3 + 9, z * 4.3) * 0.14;

/** Right, up and out of a page that looks along n. */
export function frame(n: Vector3) {
  const z = n.clone().normalize();
  const x = new Vector3(0, 1, 0).cross(z).normalize();
  return [x, new Vector3().crossVectors(z, x), z] as const;
}

export async function crust(low: boolean, faces: Vector3[], rest: () => Promise<void>) {
  const rand = rng(31);
  const seeds: { d: Vector3; w: number; page: number }[] = faces.map((d, i) => ({ d: d.clone().normalize(), w: 0.52, page: i + 1 }));
  // The others lie as evenly as they can, but not regularly.
  for (let tries = 0; seeds.length < 46 && tries < 9000; tries++) {
    const y = rand() * 2 - 1;
    const a = rand() * Math.PI * 2;
    const d = new Vector3(Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y));
    const near = 0.46 * (1 - tries / 14000);
    if (seeds.every((s) => s.d.angleTo(d) > (s.page ? 1.16 : near))) seeds.push({ d, w: 0.05 * (rand() - 0.5), page: 0 });
  }
  const owner = (d: Vector3) => {
    const [x, y, z] = [d.x + 0.16 * (noise(d.x * 3 + 7, d.y * 3, d.z * 3) - 0.5) + 0.07 * (noise(d.x * 9, d.y * 9 + 3, d.z * 9) - 0.5), d.y + 0.16 * (noise(d.x * 3, d.y * 3 + 19, d.z * 3) - 0.5) + 0.07 * (noise(d.x * 9 + 8, d.y * 9, d.z * 9) - 0.5), d.z + 0.16 * (noise(d.x * 3, d.y * 3, d.z * 3 + 29) - 0.5)];
    const l = Math.hypot(x, y, z);
    let [best, at] = [9, 0];
    for (let i = 0; i < seeds.length; i++) {
      const s = seeds[i];
      const v = Math.acos(clamp((x * s.d.x + y * s.d.y + z * s.d.z) / l, -1, 1)) - s.w;
      if (v < best) [best, at] = [v, i];
    }
    return at;
  };
  const P: number[] = [];
  /** How deep the place lies (0 outside, 1 inside), number of the piece, metres to its edge. */
  const S: number[] = [];
  const U: number[] = [];
  const I: number[] = [];
  const pieces: Piece[] = [];
  const d = new Vector3();
  const p = new Vector3();

  for (let n = 0; n < seeds.length; n++) {
    const { d: c, page } = seeds[n];
    if (n % 6 === 0) await rest();
    const [X, Y] = frame(Math.abs(c.y) > 0.95 ? p.set(c.x + 0.2, c.y, c.z).normalize().clone() : c);
    X.addScaledVector(c, -X.dot(c)).normalize();
    Y.crossVectors(c, X);
    const NT = page ? (low ? 90 : 170) : low ? 34 : 64;
    const NO = page ? (low ? 14 : 30) : low ? 6 : 11;
    const aim = (a: number, t: number) => d.copy(c).multiplyScalar(Math.cos(a)).addScaledVector(X, Math.sin(a) * Math.cos(t)).addScaledVector(Y, Math.sin(a) * Math.sin(t));
    const edge: number[] = [];
    let mean = 0;
    for (let j = 0; j < NT; j++) {
      const t = (j / NT) * 2 * Math.PI;
      let [a, b] = [0.03, 0.03];
      while (b < 1.5 && owner(aim(b, t)) === n) [a, b] = [b, b + 0.035];
      for (let k = 0; k < 6; k++) {
        const m = (a + b) / 2;
        if (owner(aim(m, t)) === n) a = m;
        else b = m;
      }
      edge.push(Math.max(0.03, a - 0.011));
      mean += a / NT;
    }
    const pivot = c.clone().multiplyScalar((SKIN + BACK) / 2);
    pieces.push({ kind: page ? "page" : "plate", dir: c.clone(), pivot, size: mean * SKIN, page });
    const at = c.clone().multiplyScalar(SKIN);
    const [PX, PY] = frame(c);
    /** A ring of points: how far out (share), how deep (0 … 1). */
    const ring = (share: number, deep: number) => {
      const from = P.length / 3;
      for (let j = 0; j < NT; j++) {
        const t = (j / NT) * 2 * Math.PI;
        const rough = deep > 0.02 ? 0.035 * (noise(Math.cos(t) * 5 + n * 7, Math.sin(t) * 5, deep * 6) - 0.5) : 0;
        aim(Math.max(0, edge[j] * share * (1 + rough)), t);
        // Where names are cut the stone lies calmer.
        const flat = page ? ss(0.62, 0.98, share) : 1;
        const out = SKIN + 0.3 * flat * (fbm(d.x * 2.3 + 3, d.y * 2.3, d.z * 2.3) - 0.32) + 0.075 * (noise(d.x * 7.5, d.y * 7.5, d.z * 7.5) - 0.5) * (0.35 + 0.65 * flat) - 0.10 * ss(0.86, 1, share) * (deep < 0.02 ? 1 : 0);
        const back = BACK + 0.22 * (fbm(d.x * 4 + 11, d.y * 4, d.z * 4) - 0.3);
        p.copy(d).multiplyScalar(lerp(Math.max(out, SKIN - 0.02), back, deep));
        P.push(p.x - pivot.x, p.y - pivot.y, p.z - pivot.z);
        S.push(deep, n, deep > 0 ? 0 : (1 - share) * edge[j] * SKIN);
        U.push((p.dot(PX) - at.dot(PX)) / PAGE + 0.5, (p.dot(PY) - at.dot(PY)) / PAGE + 0.5, page);
      }
      return from;
    };
    const join = (a: number, b: number) => {
      for (let j = 0; j < NT; j++) {
        const k = (j + 1) % NT;
        I.push(a + j, b + j, b + k, a + j, b + k, a + k);
      }
    };
    let last = -1;
    for (let j = 0; j <= NO; j++) {
      const r = ring(j / NO, 0);
      if (last >= 0) join(last, r);
      last = r;
    }
    // A sharp edge: the side begins with points of its own.
    last = ring(1, 0);
    for (const e of low ? [0.35, 1] : [0.12, 0.34, 0.58, 0.8, 1]) {
      const r = ring(1 - 0.07 * e, e);
      join(last, r);
      last = r;
    }
    last = ring(0.93, 1);
    for (const s of [0.72, 0.42, 0]) {
      const r = ring(s, 1);
      join(last, r);
      last = r;
    }
  }

  // The nine boulders: each flat on the side that carries its name.
  const [NX, NY] = low ? [40, 26] : [72, 46];
  for (let n = 0; n < 9; n++) {
    await rest();
    const id = pieces.length;
    const from = P.length / 3;
    for (let j = 0; j <= NY; j++)
      for (let i = 0; i <= NX; i++) {
        const [a, b] = [(i / NX) * 2 * Math.PI, (j / NY) * Math.PI];
        d.set(Math.sin(b) * Math.sin(a), Math.cos(b), Math.sin(b) * Math.cos(a));
        const o = n * 13.7;
        // Broken faces, not a potato: the largest of a few planes, softened.
        let cut = 0;
        for (let k = 0; k < 9; k++) {
          const v = p.set(hash(n, k, 1) - 0.5, hash(n, k, 2) - 0.5, hash(n, k, 3) - 0.62).normalize();
          cut = Math.max(cut, d.dot(v) / (0.86 + 0.1 * hash(n, k, 4)));
        }
        const r = STONE * lerp(1, Math.min(1, 1 / Math.max(cut, 0.6)), 0.8) * (1 + 0.16 * (fbm(d.x * 2 + o, d.y * 2, d.z * 2) - 0.5) + 0.05 * (noise(d.x * 8 + o, d.y * 8, d.z * 8) - 0.5));
        p.copy(d).multiplyScalar(r);
        const front = STONE * 0.62;
        if (p.z > front) p.z = front + (p.z - front) * 0.22;
        P.push(p.x, p.y, p.z);
        S.push(0, id, 1);
        U.push(((n % 3) + 0.5 + clamp(p.x / FIELD, -0.495, 0.495)) / 3, (2 - Math.floor(n / 3) + 0.5 + clamp(p.y / FIELD, -0.495, 0.495)) / 3, 3);
        if (i < NX && j < NY) {
          const q = from + j * (NX + 1) + i;
          I.push(q, q + NX + 1, q + NX + 2, q, q + NX + 2, q + 1);
        }
      }
    pieces.push({ kind: "stone", dir: new Vector3(0, 0, 1), pivot: new Vector3(), size: STONE, page: 3 });
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(P), 3));
  g.setAttribute("aStone", new BufferAttribute(new Float32Array(S), 3));
  g.setAttribute("aPage", new BufferAttribute(new Float32Array(U), 3));
  g.setIndex(new BufferAttribute(new Uint32Array(I), 1));
  await rest();
  g.computeVertexNormals();
  return { geometry: g, pieces };
}
