/** What the sea carries: small paper lanterns on wooden rafts, in long streams, and tall rocks far out on both sides. */
import { BufferGeometry, DataTexture, Float32BufferAttribute, FloatType, InstancedBufferAttribute, InstancedBufferGeometry, NearestFilter, Quaternion, RGBAFormat, Vector3 } from "three";
import { f, rng } from "../util";
import { ENDING, lensAt, SHEETS } from "./path";

/** One raft at most in every square of so many metres; where the squares begin, and how many there are. */
const CELL = 8;
const [X0, Z0, NX, NZ] = [-124, -372, 31, 50];

/** x, z, a number of its own, size. Nothing drifts where the lens flies low, or where water comes down. */
export function rafts(low: boolean) {
  const r = rng(91);
  const data = new Float32Array(NX * NZ * 4);
  const list: number[] = [];
  const low1: [number, number][] = [];
  const e = new Vector3();
  const q = new Quaternion();
  for (let s = 2.7; s < 15; s += 0.02) {
    lensAt(s, e, q);
    if (e.y < 5) low1.push([e.x, e.z]);
  }
  for (let j = 0; j < NZ; j++)
    for (let i = 0; i < NX; i++) {
      const [a, b, c, d] = [r(), r(), r(), r()];
      const x = X0 + (i + 0.14 + 0.72 * a) * CELL;
      const z = Z0 + (j + 0.14 + 0.72 * b) * CELL;
      // Two streams wind along the way, one on each side; they meet far out.
      const mid = -0.09 * (-z - 60);
      const s1 = x - (mid - 25 - 9 * Math.sin(z * 0.034));
      const s2 = x - (mid + 27 + 11 * Math.sin(z * 0.027 + 1.4));
      const often = 0.9 * Math.exp(-((s1 / 8) ** 2)) + 0.9 * Math.exp(-((s2 / 8.5) ** 2)) + 0.07;
      if (d > often * (low ? 0.7 : 1)) continue;
      if (z > -17 && Math.abs(x) < 16) continue;
      const wet = [...SHEETS, ...ENDING].some((w, k) => {
        const [u, n] = [(x - w.foot.x) * w.right.x + (z - w.foot.z) * w.right.z, (x - w.foot.x) * w.normal.x + (z - w.foot.z) * w.normal.z];
        const size = k < SHEETS.length ? 1 : 0.52;
        return Math.abs(u) < 19.5 * size && Math.abs(n) < 6 * size + 1;
      });
      if (wet || low1.some(([lx, lz]) => (lx - x) ** 2 + (lz - z) ** 2 < 20)) continue;
      const size = 0.85 + 0.45 * c;
      data.set([x, z, r(), size], (j * NX + i) * 4);
      list.push(...data.subarray((j * NX + i) * 4, (j * NX + i) * 4 + 4));
    }
  const map = new DataTexture(data, NX, NZ, RGBAFormat, FloatType);
  map.minFilter = map.magFilter = NearestFilter;
  map.needsUpdate = true;

  // A raft, and paper round a flame: a little narrower at the top. aK: 0 wood, 1 paper, 2 its inner side.
  const g = new InstancedBufferGeometry();
  const p: number[] = [];
  const n: number[] = [];
  const k: number[] = [];
  const face = (a: number[], b: number[], c: number[], d: number[], nn: number[], kind: number) => {
    p.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let i = 0; i < 6; i++) {
      n.push(...nn);
      k.push(kind);
    }
  };
  for (let i = 0; i < 4; i++) {
    const [c, s] = [Math.round(Math.cos((i * Math.PI) / 2)), Math.round(Math.sin((i * Math.PI) / 2))];
    const at = (x: number, y: number, z: number) => [x * c + z * s, y, -x * s + z * c];
    const nn = at(0, 0, 1);
    face(at(-0.27, -0.06, 0.27), at(0.27, -0.06, 0.27), at(0.27, 0.05, 0.27), at(-0.27, 0.05, 0.27), nn, 0);
    face(at(-0.21, 0.05, 0.21), at(0.21, 0.05, 0.21), at(0.185, 0.62, 0.185), at(-0.185, 0.62, 0.185), nn, 1);
    face(at(0.205, 0.05, 0.205), at(-0.205, 0.05, 0.205), at(-0.18, 0.62, 0.18), at(0.18, 0.62, 0.18), nn.map((v) => -v), 2);
    face(at(0, 0.05, 0), at(-0.27, 0.05, 0.27), at(0.27, 0.05, 0.27), at(0, 0.05, 0), [0, 1, 0], 0);
  }
  g.setAttribute("position", new Float32BufferAttribute(p, 3));
  g.setAttribute("normal", new Float32BufferAttribute(n, 3));
  g.setAttribute("aK", new Float32BufferAttribute(k, 1));
  g.setAttribute("iR", new InstancedBufferAttribute(new Float32Array(list), 4));
  g.instanceCount = list.length / 4;
  return { map, geometry: g };
}

/** Foot x, z, radius there, height. */
const CRAGS: [number, number, number, number][] = [
  [-61, -92, 11, 25], [-50, -148, 4, 8], [70, -128, 13, 37], [47, -100, 3.5, 6.5], [-82, -196, 15, 44], [46, -240, 9, 20], [82, -236, 5, 13], [-112, -372, 21, 50], [52, -404, 22, 66], [98, -372, 10, 24],
];
/** Rocks as a ray meets them that has to know only roughly: x coverage. */
export const CRAG = /* glsl */ `
const vec4 cCrag[${CRAGS.length}]=vec4[${CRAGS.length}](${CRAGS.map((c) => `vec4(${c.map(f).join(",")})`).join(",")});
float crags(vec3 o,vec3 d,float rough){ float s=0.; float l=length(d.xz)+1e-4; vec2 h=d.xz/l; for(int i=0;i<${CRAGS.length};i++){ vec4 C=cCrag[i]; vec2 L=C.xy-o.xz; float t=dot(L,h); if(t<=0.) continue; float x=abs(L.x*h.y-L.y*h.x), y=o.y+d.y/l*t, w=.3+rough*t; s=max(s,smoothstep(w,-w,x-C.z*(.92-.62*y/C.w))*smoothstep(w,-w,y-C.w)*exp(-t*.0035)); } return s; }
`;

/** The tall one behind the last row: another rock may take its place. */
export const TALL = 8;

/** Weathered by the sea: steep, in steps, cut by clefts, broader at the foot. */
export function crags(low: boolean, skip = -1) {
  const h = (x: number, y: number, z: number) => {
    const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const vn = (x: number, y: number, z: number) => {
    const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
    const [a, b, c] = [x - i, y - j, z - k].map((t) => t * t * (3 - 2 * t));
    let s = 0;
    for (let n = 0; n < 8; n++) {
      const [u, v, w] = [n & 1, (n >> 1) & 1, n >> 2];
      s += h(i + u, j + v, k + w) * (u ? a : 1 - a) * (v ? b : 1 - b) * (w ? c : 1 - c);
    }
    return s;
  };
  const ridge = (x: number, y: number, z: number) => 1 - Math.abs(vn(x, y, z) * 2 - 1);
  const [N, M] = low ? [44, 30] : [104, 72];
  const p: number[] = [];
  const ix: number[] = [];
  // Every tall one has a shoulder, and a stump that the sea has left of a third.
  const parts = CRAGS.flatMap(([x, z, R, H], q) => {
    if (q === skip) return [];
    const a = h(q, 3, 5) * Math.PI * 2;
    const main = [x, z, R, H, q * 13.7];
    if (H < 18) return [main];
    const by = (d: number, turn: number, r: number, t: number, k: number) => [x + Math.cos(a + turn) * R * d, z + Math.sin(a + turn) * R * d * 0.8, R * r, H * t, q * 13.7 + k];
    return [main, by(0.72, 0, 0.66, 0.42 + 0.26 * h(q, 1, 1), 4.1), by(1.5, 2.2, 0.36, 0.13 + 0.12 * h(q, 2, 1), 8.3)];
  });
  parts.forEach(([x, z, R, H, seed]) => {
    const from = p.length / 3;
    const [n, m] = H < 12 ? [N >> 1, M >> 1] : [N, M];
    const tilt = (h(seed, 1, 1) - 0.5) * 0.34;
    for (let j = 0; j <= m; j++)
      for (let i = 0; i < n; i++) {
        const v = j / m;
        const a = (i / n) * Math.PI * 2;
        const [ca, sa] = [Math.cos(a), Math.sin(a)];
        const y = v * H;
        // Places on the rock in units of its own thickness; what is upright in it is longer than wide.
        const [X, Y, Z] = [ca * 1.15 + seed, (y / R) * 0.7 + seed, sa * 1.15];
        const big = vn(X * 1.2, Y * 0.9, Z * 1.2) - 0.5;
        const wx = 0.35 * vn(X * 2, Y * 2, Z * 2);
        const cleft = ridge(X * 1.9 + wx, Y * 0.55, Z * 1.9);
        const slab = ridge(X * 3.7, Y * 2.6 + wx, Z * 3.7);
        const chip = ridge(X * 8.3 + wx, Y * 6.1, Z * 8.3);
        const fine = vn(X * 19, Y * 15, Z * 19) - 0.5;
        // It stands in steps: broken off flat here, sheer there.
        const st = (y / R) * 1.7 + 1.6 * vn(X * 0.9, 4, Z * 0.9);
        const step = (Math.floor(st) + Math.min(1, (st % 1) * 3.2)) / ((H / R) * 1.7 + 1.6);
        let r = R * (1.02 - 0.34 * v - 0.36 * Math.min(1, step) + 0.58 * big * (1 - 0.4 * v) - 0.42 * cleft ** 6 + 0.20 * (slab - 0.6) + 0.12 * (chip - 0.6) + 0.07 * fine) + R * 0.3 * Math.exp((-y / R) * 3);
        // Its head is a crag, not a dome.
        const top = Math.max(0, (v - 0.84 - 0.16 * (vn(ca * 2.2 + seed, 2, sa * 2.2) - 0.5)) / 0.16);
        r = Math.max(R * 0.015, r * (1 - Math.min(1, top) ** 1.5 * (0.93 + 0.07 * slab)));
        p.push(x + ca * r + tilt * y, -2 + y * (1 + (2 / H)) + ca * tilt * r * -0.9 * v, z + sa * r * 0.88);
      }
    for (let j = 0; j < m; j++)
      for (let i = 0; i < n; i++) {
        const [a, b] = [from + j * n + i, from + j * n + ((i + 1) % n)];
        ix.push(a, a + n, b, b, a + n, b + n);
      }
  });
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(p, 3));
  g.setIndex(ix);
  g.computeVertexNormals();
  return g;
}

/** Needs vn-free helpers only. Where a raft is just now, and what the rafts give to the water: their light on it, and their picture in it. */
export const RAFTS = /* glsl */ `
uniform highp sampler2D tRaft;
vec2 roam(vec4 l){ return l.xy+.35*vec2(sin(uTime*.23+l.z*40.),cos(uTime*.19+l.z*70.)); }
float flame(float k){ return .88+.12*sin(uTime*(7.+4.*k)+k*50.)*sin(uTime*(3.1+k)+k*20.); }
/* xyz: light that falls on the water at p; and what the mirrored ray R meets. */
void rafts(vec3 p,vec3 R,float rough,out float pool,out float seen){ pool=0.; seen=0.; ivec2 c=ivec2(floor((p.xz-vec2(${f(X0)},${f(Z0)}))/${f(CELL)})); for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ ivec2 k=c+ivec2(i,j); if(k.x<0||k.y<0||k.x>=${NX}||k.y>=${NZ}) continue; vec4 l=texelFetch(tRaft,k,0); if(l.w<.1) continue; float fl=flame(l.z); vec3 L=vec3(roam(l),.34*l.w).xzy-vec3(p.x,0.,p.z); float q=dot(L,L); pool+=fl*L.y/(sqrt(q)*(q+.10)); float t=dot(L,R); if(t<=0.) continue; vec3 e=L-R*t; float w=.19*l.w+rough*t*.25, h=.27*l.w+rough*t*1.5; seen+=fl*exp(-dot(e.xz,e.xz)/(w*w)-e.y*e.y/(h*h))*(.052/(w*h)); } }
`;
