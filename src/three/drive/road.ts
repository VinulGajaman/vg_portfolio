/**
 * The island: one closed road round a mountain, the sea outside. Travelled so that the mountain is on the left and the
 * open water on the right. Everything is told by d, metres along the road, and t, metres to the right of its middle.
 */
import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from "three";
import { clamp, lerp, rng, ss } from "../util";

/** Half of the road, and where the lanterns stand on either side. */
export const HALF = 4.6;
export const ROWS = { right: 5.42, left: -5.35, high: 1.03 };

const TAU = Math.PI * 2;
/** Distance of the road from the middle of the island. In the shaders too. */
export const RADIUS = "float coast(float a){ return 330.+40.*sin(3.*a)+20.*sin(5.*a+1.)+17.*sin(8.*a+2.)+3.*sin(13.*a); }";
const coast = (a: number) => 330 + 40 * Math.sin(3 * a) + 20 * Math.sin(5 * a + 1) + 17 * Math.sin(8 * a + 2) + 3 * Math.sin(13 * a);
const tall = (a: number) => 17 + 4 * Math.sin(2 * a + 0.6) + 2.2 * Math.sin(5 * a);
const N = 2048;

const px = new Float64Array(N + 1);
const py = new Float64Array(N + 1);
const pz = new Float64Array(N + 1);
const ph = new Float64Array(N + 1);
const pk = new Float64Array(N + 1);
/** Once round. */
export const LOOP = (() => {
  const M = 40000;
  const run = new Float64Array(M + 1);
  const at = (a: number) => [coast(a) * Math.cos(a), tall(a), -coast(a) * Math.sin(a)];
  let last = at(0);
  for (let i = 1; i <= M; i++) {
    const p = at((i / M) * TAU);
    run[i] = run[i - 1] + Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]);
    last = p;
  }
  let j = 0;
  for (let i = 0; i <= N; i++) {
    const want = (i / N) * run[M];
    while (j < M - 1 && run[j + 1] < want) j++;
    const a = ((j + (want - run[j]) / (run[j + 1] - run[j])) / M) * TAU;
    [px[i], py[i], pz[i]] = at(a);
    const h = 1e-4;
    const [q, o] = [at(a + h), at(a - h)];
    // Heading: 0 is -z, turning left is more.
    ph[i] = Math.atan2(-(q[0] - o[0]), -(q[2] - o[2]));
    if (i) while (ph[i] < ph[i - 1] - Math.PI) ph[i] += TAU;
  }
  for (let i = 0; i <= N; i++) {
    const [n, o] = [i === N ? 1 : i + 1, i === 0 ? N - 1 : i - 1];
    let e = ph[n] - ph[o];
    e -= TAU * Math.round(e / TAU);
    pk[i] = e / ((2 * run[M]) / N);
  }
  return run[M];
})();
/** Metres from lantern to lantern in a row: the loop holds a whole number of them. */
export const SPACE = LOOP / Math.round(LOOP / 17);

const cat = (a: Float64Array, d: number, close = 0) => {
  const x = ((((d % LOOP) + LOOP) % LOOP) / LOOP) * N;
  const i = Math.min(N - 1, Math.floor(x));
  const t = x - i;
  const g = (k: number) => (k < 0 ? a[k + N] - close : k > N ? a[k - N] + close : a[k]);
  const [p0, p1, p2, p3] = [g(i - 1), a[i], a[i + 1], g(i + 2)];
  return p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
};
/** How much the road turns, per metre; left is more than 0. */
export const bend = (d: number) => cat(pk, d);
export const heading = (d: number) => cat(ph, d, TAU) + TAU * Math.floor(d / LOOP);
const lean = (d: number) => clamp(bend(d) * 2.6, -0.06, 0.06);
const [T, S, U] = [new Vector3(), new Vector3(), new Vector3()];
/** The road at d: right, up and back are the axes, so that things on it look along -z like a lens. */
export function frame(d: number, t: number, out: Matrix4) {
  const h = heading(d);
  const slope = (cat(py, d + 1) - cat(py, d - 1)) / 2;
  T.set(-Math.sin(h), slope, -Math.cos(h)).normalize();
  S.set(Math.cos(h), 0, -Math.sin(h));
  U.crossVectors(S, T);
  // It leans into its turns: the outside is higher.
  const a = lean(d);
  S.multiplyScalar(Math.cos(a)).addScaledVector(U, Math.sin(a));
  U.crossVectors(S, T);
  out.makeBasis(S, U, T.negate());
  return out.setPosition(cat(px, d) + S.x * t, cat(py, d) + S.y * t, cat(pz, d) + S.z * t);
}

/** Smooth noise that closes with the loop. */
const ring = (seed: number, n: number) => {
  const r = rng(seed);
  const v = Array.from({ length: n }, () => r());
  return (d: number) => {
    const x = ((((d % LOOP) + LOOP) % LOOP) / LOOP) * n;
    const i = Math.floor(x) % n;
    const t = x - Math.floor(x);
    return lerp(v[i], v[(i + 1) % n], t * t * (3 - 2 * t));
  };
};
const hash = (x: number, y: number, z: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
const noise = (x: number, y: number, z: number) => {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const s = (v: number) => v * v * (3 - 2 * v);
  const [u, v, w] = [s(x - i), s(y - j), s(z - k)];
  const e = (a: number, b: number) => lerp(hash(i, j + a, k + b), hash(i + 1, j + a, k + b), u);
  return lerp(lerp(e(0, 0), e(1, 0), v), lerp(e(0, 1), e(1, 1), v), w);
};
/** Broken rock: sharp backs, soft hollows. */
const crag = (x: number, y: number, z: number, n: number) => {
  let [a, s] = [0.5, 0];
  for (let i = 0; i < n; i++) {
    s += a * (1 - Math.abs(noise(x, y, z) * 2 - 1));
    [x, y, z] = [x * 2.03 + 7.1, y * 2.03 + 3.3, z * 2.03 + 1.7];
    a *= 0.5;
  }
  return s;
};

/** aR: metres along, metres to the right, height over the road, how open the place is. aT: which way the road goes here. */
export function land(low: boolean, sectors: number) {
  const per = low ? 26 : 40;
  const cols = sectors * per;
  const left = low ? [4.4, 5.0, 5.7, 6.2, 7, 8.4, 10.5, 14, 20, 30, 46, 75, 120, 190, 300] : [4.4, 4.8, 5.3, 5.7, 6.0, 6.5, 7.1, 7.9, 9, 10.5, 12.5, 15, 18.5, 23, 29, 37, 48, 64, 90, 130, 190, 300];
  const right = low ? [4.4, 5.6, 7, 9.5, 13, 18, 26] : [4.4, 5.0, 5.7, 6.4, 7.4, 8.8, 10.6, 13, 16, 20, 26];
  const [high, wide, foot] = [ring(3, 46), ring(8, 60), ring(21, 90)];
  const m = new Matrix4();
  const e = m.elements;
  const row = left.length + right.length;
  const P = new Float32Array((cols + 1) * row * 3);
  const R = new Float32Array((cols + 1) * row * 4);
  const F = new Float32Array((cols + 1) * row * 2);
  const reach = left[left.length - 1];
  for (let c = 0; c <= cols; c++) {
    const d = (c / cols) * LOOP;
    frame(d, 0, m);
    const [cx, cy, cz] = [e[12], e[13], e[14]];
    for (let r = 0; r < row; r++) {
      const isLeft = r < left.length;
      const t = isLeft ? left[r] : right[r - left.length];
      const side = isLeft ? -1 : 1;
      const near = Math.min(t, 5.7);
      let [x, y, z] = [cx + e[0] * near * side, cy + e[1] * near * side, cz + e[2] * near * side];
      const road = y;
      let open = 1;
      if (isLeft) {
        const far = clamp((t - near) / (reach - near));
        [x, z] = [x * (1 - far), z * (1 - far)];
        const H = 11 + 13 * high(d) ** 1.4;
        const W = 1.5 + 4.5 * wide(d);
        const up = ss(5.5, 5.7 + W, t);
        const back = Math.max(0, t - 5.7 - W);
        const n = crag(x * 0.045, d * 0.0, z * 0.045, 4);
        y += H * Math.pow(up, 0.8) + back * 0.62 * (0.55 + 0.9 * n) * (1 - 0.35 * far) + (n - 0.5) * 9 * ss(7, 26, t);
        y -= 0.16 * ss(4.5, 5.2, t) * (1 - up);
        if (t > 5.8) {
          // Pushed out and in, so that the wall has ledges and hollows; never into the road.
          const q = crag(x * 0.21, y * 0.24, z * 0.21, 3) - 0.42;
          const push = q * Math.min(5, (t - 5.4) * 1.5) * ss(200, 40, t);
          x += e[0] * push;
          z += e[2] * push;
          y += (crag(x * 0.33 + 9, y * 0.3, z * 0.33, 2) - 0.4) * Math.min(2.6, t - 5.5);
        }
        open = lerp(0.45, 1, ss(5.4, 9, t) * 0.6 + 0.4 * n) * (t < 5 ? 1 : 1);
      } else {
        const r0 = Math.hypot(x, z);
        const go = 1 + (t - near) / r0;
        [x, z] = [x * go, z * go];
        const W = 5 + 13 * foot(d);
        const down = ss(5.5, 5.8 + W, t);
        const n = crag(x * 0.12, 4, z * 0.12, 3);
        y = lerp(y, -5, Math.pow(down, 0.75)) + (n - 0.45) * 5 * ss(5.7, 9, t) * (1 - 0.4 * down);
        open = lerp(1, 0.55 + 0.5 * n, ss(5.6, 7, t));
      }
      const i = c * row + r;
      P.set([x, y, z], i * 3);
      R.set([d, t * side, y - road, clamp(open)], i * 4);
      F.set([-e[8], -e[10]], i * 2);
    }
  }
  return cut(sectors, per, row, (c, r) => (r === left.length - 1 ? null : r < left.length ? [c * row + r, c * row + r + 1, true] : [c * row + r, c * row + r + 1, false]), { position: [P, 3], aR: [R, 4], aT: [F, 2] });
}

/** A strip along the whole road from one cross-section: [t, height] from left to right. */
export function along(low: boolean, sectors: number, shape: [number, number][], per = low ? 26 : 40) {
  const cols = sectors * per;
  const m = new Matrix4();
  const e = m.elements;
  const row = shape.length;
  const P = new Float32Array((cols + 1) * row * 3);
  const R = new Float32Array((cols + 1) * row * 4);
  const F = new Float32Array((cols + 1) * row * 2);
  for (let c = 0; c <= cols; c++) {
    const d = (c / cols) * LOOP;
    frame(d, 0, m);
    shape.forEach(([t, h], r) => {
      const i = c * row + r;
      P.set([e[12] + e[0] * t + e[4] * h, e[13] + e[1] * t + e[5] * h, e[14] + e[2] * t + e[6] * h], i * 3);
      R.set([d, t, h, 1], i * 4);
      F.set([-e[8], -e[10]], i * 2);
    });
  }
  return cut(sectors, per, row, (c, r) => (r === row - 1 ? null : [c * row + r, c * row + r + 1, false]), { position: [P, 3], aR: [R, 4], aT: [F, 2] });
}

/** Pieces of the loop, so that only those before the lens are drawn. */
function cut(sectors: number, per: number, row: number, quad: (c: number, r: number) => [number, number, boolean] | null, all: Record<string, [Float32Array, number]>) {
  return Array.from({ length: sectors }, (_, s) => {
    const g = new BufferGeometry();
    for (const [k, [a, n]] of Object.entries(all)) g.setAttribute(k, new BufferAttribute(a.slice(s * per * row * n, ((s + 1) * per + 1) * row * n), n));
    const ix: number[] = [];
    for (let c = 0; c < per; c++)
      for (let r = 0; r < row - 1; r++) {
        const q = quad(c, r);
        if (!q) continue;
        const [a, b, turned] = q;
        if (turned) ix.push(a, a + row, b, b, a + row, b + row);
        else ix.push(a, b, a + row, b, b + row, a + row);
      }
    g.setIndex(ix);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  });
}
