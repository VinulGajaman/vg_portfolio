/**
 * One sheet with 9 × 5 corners and the things it can be folded into. Flat it is the same sheet the plane is made of, so
 * one can take over from the other; every corner knows its place in the boat, in the bird and in the lantern.
 */
import { BufferAttribute, BufferGeometry, Float32BufferAttribute } from "three";

type P = [number, number, number];
const COLS = 9;
const ROWS = 5;

/** u: across, v: along, both -1 … 1; nose towards -z. */
const flat = (u: number, v: number): P => [u * 0.5, 0, -0.113 + v * 0.707];
const mirrored = (half: (c: number, v: number) => P) => (i: number, v: number): P => {
  const c = Math.abs(i - 4);
  const [x, y, z] = half(c, v);
  return [i < 4 ? -x : x, y, z];
};
/** From the middle outwards: the sail, the floor, the rim, the keel, and the brim folded up again. */
const boat = mirrored((c, v) => {
  const a = Math.abs(v);
  const belly = 1 - Math.pow(a, 1.7);
  if (c === 0) return [0, Math.max(0.16, 0.92 - a * 1.0) + (a > 0.9 ? 0.2 : 0), v * 0.62 * (a > 0.9 ? 1.45 : 1)];
  if (c === 1) return [0.07 * belly, 0.12 + (a > 0.9 ? 0.26 : 0), v * (a > 0.9 ? 0.92 : 0.6)];
  if (c === 2) return [0.36 * belly + 0.004, 0.32 + 0.16 * a * a, v * 1.0];
  if (c === 3) return [0.13 * belly + 0.004, 0, v * 0.7];
  return [0.40 * belly + 0.012, 0.24 + 0.16 * a * a, v * 0.98];
});
/** Head and tail up, wings wide. */
const bird = mirrored((c, v) => {
  const a = Math.abs(v);
  if (c === 0) return v < -0.9 ? [0, 0.34, -0.98] : v < -0.2 ? [0, 0.17, -0.42] : v > 0.9 ? [0, 0.40, 0.92] : v > 0.2 ? [0, 0.08, 0.36] : [0, 0.20, 0];
  if (c === 1) return v < -0.9 ? [0.014, 0.40, -0.76] : v > 0.9 ? [0.05, 0.24, 0.70] : [0.10 * (1 - a * 0.5), -0.08, v * 0.62];
  if (c === 2) return [0.40, 0.17 - a * 0.05, v * 0.40 + 0.02];
  if (c === 3) return [0.82, 0.21 - a * 0.03, v * 0.30 + 0.07];
  return [1.34, 0.14, v * 0.05 + 0.24];
});
const lamp = (i: number, v: number): P => {
  const t = (i / 8) * Math.PI * 2;
  const r = [0.30, 0.45, 0.5, 0.45, 0.30][Math.round((v + 1) * 2)];
  return [Math.sin(t) * r, v * 0.62, -Math.cos(t) * r];
};

export function sheet() {
  const kinds: number[][] = [[], [], [], []];
  const uv: number[] = [];
  const id: number[] = [];
  const put = (i: number, j: number) => {
    const v = (j / (ROWS - 1)) * 2 - 1;
    kinds[0].push(...flat(i / 4 - 1, v));
    kinds[1].push(...boat(i, v));
    kinds[2].push(...bird(i, v));
    kinds[3].push(...lamp(i, v));
    uv.push(i / 8, j / 4);
    // How soon this corner folds: the middle first.
    id.push(Math.abs(i - 4) / 4);
  };
  // Every corner once, shared by the faces round it: thousands of these fly at a time, and each corner has to find its way.
  const index: number[] = [];
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) put(i, j);
  for (let j = 0; j < ROWS - 1; j++)
    for (let i = 0; i < COLS - 1; i++) {
      const turn = i < 4 === j < 2;
      const q = turn ? [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]] : [[0, 0], [0, 1], [1, 0], [1, 0], [0, 1], [1, 1]];
      q.forEach(([a, b]) => index.push((j + b) * COLS + i + a));
    }
  const g = new BufferGeometry();
  ["position", "aBoat", "aBird", "aLamp"].forEach((n, k) => g.setAttribute(n, new Float32BufferAttribute(kinds[k], 3)));
  g.setAttribute("aUv", new Float32BufferAttribute(uv, 2));
  g.setAttribute("aLate", new BufferAttribute(new Float32Array(id), 1));
  g.setIndex(index);
  return g;
}

/** uForm: boat, bird, lantern, each 0 … 1 on its own; the rest is the flat sheet. */
export const SHAPE = /* glsl */ `
attribute vec3 aBoat,aBird,aLamp; attribute vec2 aUv; attribute float aLate;
float fk(float t){ float e=clamp(t*1.7-aLate*.7,0.,1.); return e*e*(3.-2.*e); }
vec3 wing(vec3 p,float beat){ float s=sign(p.x), x=max(abs(p.x)-.10,0.); float a=beat*(.75+.35*x); return vec3(s*(min(abs(p.x),.10)+x*cos(a)),p.y+x*sin(a),p.z); }
vec3 form(vec3 f,float beat){ vec3 p=position; float a=fk(f.x), b=fk(f.y), c=fk(f.z);
  // A corner goes from place to place in an arc, not straight through the sheet.
  p=mix(p,aBoat,a); p=mix(p,wing(aBird,beat),b); p=mix(p,aLamp,c); p.y+=(a*(1.-a)*step(b,0.)+b*(1.-b)*.8+c*(1.-c))*aLate*.8; return p; }`;
