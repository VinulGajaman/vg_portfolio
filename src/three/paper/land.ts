/**
 * The valley: one endless sheet that lies flat and folds itself up into mountains. It is pleated:
 * zigzag folds go across the valley, straight ones along it, and the pleats rise into peaks. All faces are flat paper.
 */
import { BufferAttribute, BufferGeometry } from "three";
import { rng, ss } from "../util";

/** Middle of the valley. */
export const middle = (z: number) => 13 * Math.sin(z * 0.0172 + 0.35) * ss(-30, -110, z) + 5 * Math.sin(z * 0.041 + 1);

type V = { x: number; z: number; h: number; r: number };

export function land(low: boolean) {
  const r = rng(41);
  const [HALF, Z0, Z1] = [116, 64, -256];
  const depth = low ? 1 : 2;
  // Peaks on both sides, never two of the same kind across from each other.
  const peaks = Array.from({ length: 26 }, (_, k) => {
    const z = 12 - k * 19 - r() * 8;
    const side = k % 2 ? 1 : -1;
    return { x: middle(z) + side * (43 + r() * 34), z, h: 17 + 25 * r(), w: 15 + 13 * r() };
  });
  /** How high the land wants to be here, and how much of a mountain it is. */
  const high = (x: number, z: number) => {
    const d = Math.abs(x - middle(z));
    // Room for the great sheet with the title.
    const room = ss(-255, -215, z) * ss(-120, -165, z);
    // Beyond them the sheet is flat again.
    const wall = ss(-228, -186, z) * ss(10 + 15 * room, 40 + 22 * room, d);
    let h = 0;
    for (const p of peaks) h = Math.max(h, p.h * Math.max(0, 1 - Math.hypot((x - p.x) * 0.8, z - p.z) / (p.w * 2)));
    return [wall * (5 + h + 7 * ss(60, 110, d)), wall];
  };
  const all: V[] = [];
  const add = (x: number, z: number, h: number) => all.push({ x, z, h, r: r() }) - 1;
  // The folds: long zigzag lines across the valley, up and down in turns, and straight ones along it.
  const xs = [-HALF];
  while (xs[xs.length - 1] < HALF) xs.push(xs[xs.length - 1] + 8.2 + r() * 4.6);
  const zs = [Z0];
  while (zs[zs.length - 1] > Z1) zs.push(zs[zs.length - 1] - 5.4 - r() * 2.4);
  const grid = zs.map((z0, j) =>
    xs.map((x0, i) => {
      const x = x0 + (r() - 0.5) * 0.5;
      const z = z0 - (i % 2) * 4.1 + (r() - 0.5) * 0.4;
      const [h, wall] = high(x, z);
      return add(x, z, -1.7 * ss(-222, -250, z) + h + (j % 2 ? 1 : 0) * (0.75 * ss(-250, -222, z) + 3.4 * wall + 0.13 * h) + (i % 2) * 1.5 * wall);
    }),
  );
  let tris: [number, number, number][] = [];
  const fold = new Map<number, number>();
  const key = (a: number, b: number) => Math.min(a, b) * 1048576 + Math.max(a, b);
  for (let j = 0; j < zs.length - 1; j++)
    for (let i = 0; i < xs.length - 1; i++) {
      const [a, b, c, d] = [grid[j][i], grid[j][i + 1], grid[j + 1][i], grid[j + 1][i + 1]];
      const flip = i % 2 === 1;
      tris.push(...((flip ? [[a, b, d], [a, d, c]] : [[a, b, c], [b, d, c]]) as [number, number, number][]));
      fold.set(key(a, b), 1).set(key(c, d), 1).set(key(a, c), 0.75).set(key(b, d), 0.75).set(flip ? key(a, d) : key(b, c), 0.22);
    }
  // Between the folds the paper bends a little, nothing more.
  for (let k = 0; k < depth; k++) {
    const mids = new Map<number, number>();
    const mid = (p: number, q: number) => {
      const id = key(p, q);
      const had = mids.get(id);
      if (had !== undefined) return had;
      const [a, b] = [all[p], all[q]];
      const f = fold.get(id) ?? 0;
      const rough = 0.25 + 0.75 * ss(6, 34, Math.abs((a.x + b.x) / 2 - middle(a.z)));
      const n = add((a.x + b.x) / 2, (a.z + b.z) / 2, (a.h + b.h) / 2 + (r() - 0.5) * (f > 0.5 ? 0.12 : 0.24) * rough / (k + 1));
      all[n].r = (a.r + b.r) / 2;
      fold.set(key(p, n), f);
      fold.set(key(n, q), f);
      mids.set(id, n);
      return n;
    };
    tris = tris.flatMap(([a, b, c]) => {
      const [ab, bc, ca] = [mid(a, b), mid(b, c), mid(c, a)];
      return [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]] as [number, number, number][];
    });
  }
  // How open a corner is: compared with its neighbours, dips are darker.
  const sum = new Float32Array(all.length);
  const cnt = new Float32Array(all.length);
  const low0 = Array.from(all, (v) => v.h);
  for (let turn = 0; turn < 5; turn++) {
    sum.fill(0);
    cnt.fill(0);
    for (const t of tris)
      for (let i = 0; i < 3; i++) {
        const [a, b] = [t[i], t[(i + 1) % 3]];
        sum[a] += low0[b];
        sum[b] += low0[a];
        cnt[a]++;
        cnt[b]++;
      }
    for (let i = 0; i < all.length; i++) low0[i] = (low0[i] + sum[i] / Math.max(1, cnt[i])) / 2;
  }
  const n = tris.length * 3;
  const at = new Float32Array(n * 3);
  const more = new Uint8Array(n * 4);
  const edge = new Uint8Array(n * 4);
  tris.forEach((t, i) => {
    const e = [fold.get(key(t[1], t[2])) ?? 0, fold.get(key(t[2], t[0])) ?? 0, fold.get(key(t[0], t[1])) ?? 0];
    t.forEach((v, j) => {
      const o = all[v];
      const k = i * 3 + j;
      at.set([o.x, o.h, o.z], k * 3);
      const open = Math.min(1, Math.max(0, 0.62 + (o.h - low0[v]) * 0.13));
      // Openness, a number of its own, which corner of its face.
      more.set([open * 255, o.r * 255, ((o.r * 97.3) % 1) * 255, j * 100], k * 4);
      edge.set([e[0] * 255, e[1] * 255, e[2] * 255, 0], k * 4);
    });
  });
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(at, 3));
  g.setAttribute("aMore", new BufferAttribute(more, 4, true));
  g.setAttribute("aEdge", new BufferAttribute(edge, 4, true));
  return g;
}
