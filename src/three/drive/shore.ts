/**
 * The side roads. At every headland of the island a road leaves the one along the coast, runs down into the sea and goes on
 * under water, its lanterns still burning. One of them the car takes: there the road rises out of the sea before it, and is
 * the pier on which the Work begins. Nothing is ever exchanged for something else, all of it is one place.
 *
 * The space of the pier: its round end is at 0, the road runs along z towards the land; x is to the right of the car, y is up from the sea.
 */
import { BufferAttribute, BufferGeometry, Euler, Matrix4, Object3D, PerspectiveCamera, Quaternion, Vector3, Vector4, type IUniform } from "three";
import { clamp, f, lerp, ss } from "../util";
import { DRIVE } from "../script";
import { frame, HALF, LOOP, ROWS, SPACE } from "./road";

type U = Record<string, IUniform>;

/** Height of the pier over the water, the round place at its end, and where the straight part meets it. */
export const DECK = 3.2;
export const HEAD = 11;
export const INNER = ROWS.right - 0.2;
export const JOIN = Math.sqrt(HEAD * HEAD - INNER * INNER);
/** Middle of the car's place at the end of the pier, and when it gets there. */
export const STOP = 2;
export const HALT = 1.75;

/** Where the roads leave: metres along the coast road. There it bends away from the sea most. */
const AT = [222, 522, 869, 1078, 1404, 1633, 1929];
/** The part that is built like the coast road ends here; from here on it can rise. */
const SEAM = 252;
/** Metres from the pier's end to where the road leaves the coast, about. */
const LONG = 330;
/** How deep it lies, while it is under water. */
const SUNK = 5.8;

/** As long as it is there, all of it lies under water. */
const DEEP = 400;

/** Height of the road over the sea, once it has risen. top: height of the coast road. */
const risen = (z: number, top: number) => DECK + (top - DECK) * ss(150, 300, z);
/** The same as it is: rise is the place where it breaks through the water now. */
export const deckY = (z: number, rise: number, top: number) => risen(z, top) - SUNK * ss(195, 135, z) * (1 - ss(rise, rise + 38, z));
export const DECKY = /* glsl */ `
uniform float uRise,uHigh,uPour;
float deckY(float z){ return ${f(DECK)}+(uHigh-${f(DECK)})*smoothstep(150.,300.,z)-${f(SUNK)}*(1.-smoothstep(135.,195.,z))*(1.-smoothstep(uRise,uRise+38.,z)); }
/* Water runs off it for some time after it has come up. */
float pour(float z){ return (1.-smoothstep(uRise+34.,uRise+105.,z))*smoothstep(uRise+8.,uRise+20.,z)*uPour; }
`;
/** From a place of the world that is being drawn to the space of the pier. */
/** Needs beams. The headlights, for an eye they shine into. */
export const FLARE = /* glsl */ `
uniform float uFlare; uniform mat4 uCar;
vec3 flare(vec3 d,float T){ if(uFlare<.002) return vec3(0.); vec3 s=vec3(0.); for(int i=0;i<2;i++){ vec3 p=(uCar*vec4(i==0?.80:-.74,.60,-1.02,1.)).xyz, L=p-uEye; float l=length(L), b=dot(L,d); if(b<=0.||T<l-.8) continue; vec3 q=(uCarI*vec4(uEye,1.)).xyz-vec3(.03,.6,-1.); float face=pow(max(-q.z/length(q),0.),5.); float a=max(1.-b*b/(l*l),0.); float r=a*l*l; s+=vec3(1.,.80,.60)*face*(5.*exp(-r*90.)+.55/(1.+r*26.)+.10/(1.+r*1.6))*smoothstep(1.5,5.,l)*exp(-l*.012); } return s*uFlare; }
`;
export const PIER = /* glsl */ `
uniform vec4 uPier;
vec2 pier(vec2 p){ return vec2(uPier.x*p.x+uPier.y*p.y+uPier.z,-uPier.y*p.x+uPier.x*p.y+uPier.w); }
`;
/** Needs PIER and DECKY. Lanterns that burn under the water: q is a place on the surface, t how far away it is, s its slope. */
export const BELOW = /* glsl */ `
uniform float uGlow;
float below(vec2 q,float t,vec2 s){ if(uGlow<.002||abs(q.x)>48.||q.y>205.||q.y<-50.) return 0.; float y=deckY(q.y)+${f(ROWS.high)}; float on=smoothstep(.55,-.25,y)*uGlow; if(on<.002) return 0.; float deep=max(-y,0.);
  // The waves bend what is seen through them.
  q+=s*(.9+deep*1.3)*exp(-t*.004); float w=.75+deep*.18+t*.0045, sum=0.; float rows=smoothstep(${f(JOIN - 2)},${f(JOIN + 4)},q.y);
  for(int j=0;j<2;j++){ float x=q.x-(j==0?${f(ROWS.right)}:${f(ROWS.left)}); float o=q.y-${f(JOIN + 6)}-(j==0?0.:${f(SPACE / 2)}); float z=(fract(o/${f(SPACE)}+.5)-.5)*${f(SPACE)}; float r=x*x+z*z; sum+=(exp(-r/(w*w))*min(1.,1.1/w)*1.9+.60*exp(-sqrt(r+.2)*.36))*rows; }
  // Round its end they stand in a ring.
  float R=length(q)-${f(HEAD + 0.2)}, a=atan(q.x,-q.y); float c=(fract(a*1.42)-.5)*7.8; sum+=(exp(-(R*R+c*c)/(w*w))*1.7+.52*exp(-sqrt(R*R+c*c*.5+.2)*.36))*(1.-rows)*smoothstep(-15.,-8.,q.y);
  // And the road between them shines a little.
  sum+=.17*exp(-max(abs(q.x)-4.5,0.)*.30)*smoothstep(-22.,-8.,q.y); return sum*on; }
`;

const back = (m: Matrix4) => new Vector4(m.elements[0], m.elements[8], m.elements[12], m.elements[14]);

export type Exit = {
  /** Metres along the coast road, and from there to the pier's end. */
  d: number;
  long: number;
  /** Height of the coast road there. */
  top: number;
  /** So far the two roads are one. */
  nose: number;
  /** Pier → island, and back. */
  out: Matrix4;
  in: Matrix4;
  /** Its lanterns, in the space of the pier: x, height over the road, z. */
  lamps: Vector3[];
  /** Height of the road there as long as it lies under water. */
  height: (z: number) => number;
};

const T = new Matrix4();
const v = new Vector3();
const X = new Vector3();
/** Metres along and to the right on the coast road, and its height, below a place of the island. */
function onring(x: number, z: number, d: number) {
  for (let i = 0; i < 6; i++) {
    frame(d, 0, T);
    v.set(x, 0, z).sub(X.setFromMatrixPosition(T));
    v.y = 0;
    d -= v.dot(X.setFromMatrixColumn(T, 2));
  }
  frame(d, 0, T);
  v.set(x, 0, z).sub(X.setFromMatrixPosition(T)).setY(0);
  X.setFromMatrixColumn(T, 0);
  const t = v.dot(X);
  return { d, t, y: T.elements[13] + X.y * t + 0.05 * Math.max(0, 1 - (t / HALF) ** 2) };
}

/** Lanterns round the head, on the wall. */
export const RING = 8;
export const GAP = 0.62;
export const ringAt = (i: number): [number, number] => {
  const side = i < RING / 2 ? 1 : -1;
  const from = Math.asin(INNER / HEAD) * 1.0;
  const a = GAP + 0.05 + ((Math.PI - from - GAP - 0.05) * (i % (RING / 2))) / (RING / 2 - 0.35);
  return [side * Math.sin(a) * (HEAD + 0.2), -Math.cos(a) * (HEAD + 0.2)];
};

export const EXITS: Exit[] = AT.map((d) => {
  // A lantern stands just before the round place.
  const long = LONG - ((((d + LONG - JOIN - 6) % SPACE) + SPACE) % SPACE);
  frame(d, 0, T);
  const h = Math.atan2(T.elements[8], T.elements[10]);
  const top = T.elements[13];
  const [x, z] = [T.elements[12], T.elements[14]];
  const out = new Matrix4().makeRotationY(h).setPosition(x - Math.sin(h) * long, 0, z - Math.cos(h) * long);
  const e: Exit = { d, long, top, nose: 40, out, in: out.clone().invert(), lamps: [], height: (k) => height(e, 0, k, DEEP) };
  let L = 10;
  for (; L < 72; L += 0.5) {
    v.set(-HALF, 0, long - L).applyMatrix4(out);
    if (onring(v.x, v.z, d + L).t > ROWS.right + 0.28) break;
  }
  e.nose = L;
  for (let i = 0; i < RING; i++) e.lamps.push(new Vector3(ringAt(i)[0], ROWS.high, ringAt(i)[1]));
  for (let j = 0; j < 2; j++)
    for (let zz = JOIN + 6 + (j ? SPACE / 2 : 0); zz < long - L - 0.5; zz += SPACE) e.lamps.push(new Vector3(j ? ROWS.left : ROWS.right, ROWS.high, zz));
  return e;
});
export const LAMPS = Math.max(...EXITS.map((e) => e.lamps.length));

/** Height of the side road x metres right of its middle: at first it lies in the plane of the coast road. */
export function height(e: Exit, x: number, z: number, rise: number) {
  const own = deckY(z, rise, e.top);
  const L = e.long - z;
  const k = ss(e.nose - 2, e.long - SEAM - 4, L);
  if (k >= 1) return own;
  const a = new Vector3(x, 0, z).applyMatrix4(e.out);
  return lerp(onring(a.x, a.z, e.d + L).y, own, k);
}

/** For the coast road, the rock beside it and its walls: where they would be in the way of a side road (x, metres along it, length of the part they share). */
export function openings(geometry: BufferGeometry, on: boolean) {
  const P = geometry.getAttribute("position");
  const R = geometry.getAttribute("aR");
  const out = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++) {
    out.set([-999, -999, 0], i * 3);
    if (!on) continue;
    for (const e of EXITS) {
      const d = R.getX(i) - e.d;
      if (d < -30 || d > 170) continue;
      v.set(P.getX(i), 0, P.getZ(i)).applyMatrix4(e.in);
      out.set([v.x, e.long - v.z, e.nose], i * 3);
    }
  }
  geometry.setAttribute("aF", new BufferAttribute(out, 3));
  return geometry;
}
/** out1: how far a side road is from the mountain. */
export const OPENING = "float out1=clamp(-vF.y-2000.,0.,1.); if(vF.y>0.&&vF.x<5.62&&vF.x>(vF.y<vF.z?-4.6:-5.62)) discard;";
/** Is this place of the island where a side road runs? */
export function covered(x: number, z: number) {
  return EXITS.some((e) => {
    v.set(x, 0, z).applyMatrix4(e.in);
    return v.z < e.long + 1 && v.z > 0 && v.x < 6.4 && v.x > (e.long - v.z < e.nose ? -4.6 : -6.4);
  });
}

type Part = { road: BufferGeometry; wall: BufferGeometry };
/** The side roads as far as they are built like the coast road, and what of each goes on into the water. */
export function spurs(low: boolean): { near: Part; ramp: Part }[] {
  return EXITS.map((e) => {
    const along = [-Math.sin(Math.atan2(e.out.elements[8], e.out.elements[10])), -Math.cos(Math.atan2(e.out.elements[8], e.out.elements[10]))];
    const strip = (from: number, to: number, n: number, shape: (L: number) => [number, number][], paint: boolean) => {
      const P: number[] = [];
      const R: number[] = [];
      const F: number[] = [];
      const D: number[] = [];
      const ix: number[] = [];
      const row = shape(from).length;
      for (let i = 0; i <= n; i++) {
        const L = lerp(from, to, i / n);
        const z = e.long - L;
        const open = 1 - ss(e.nose, e.long - SEAM - 4, L);
        shape(L).forEach(([x, h]) => {
          // h below -50: down to the ground of the sea.
          const y = h < -50 ? -5 : height(e, clamp(x, -5.4, 5.4), z, DEEP) + (paint ? 0 : h) + (paint && open < 1 ? h * open : 0);
          v.set(x, y, z).applyMatrix4(e.out);
          P.push(v.x, v.y, v.z);
          R.push(e.d + L, x, h < -50 ? -5 - height(e, clamp(x, -5.4, 5.4), z, DEEP) : h, paint && x < 3 ? ss(e.nose - 16, e.nose + 6, L) : 1);
          D.push(along[0], along[1]);
          // How far it is from the mountain: 0 … 1.
          F.push(-999, -2000 - clamp(L / (e.long - SEAM)), 0);
        });
        if (i === n) break;
        for (let r = 0; r < row - 1; r++) {
          const [a, b] = [i * row + r, i * row + r + 1];
          ix.push(a, b, a + row, b, b + row, a + row);
        }
      }
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(new Float32Array(P), 3));
      g.setAttribute("aR", new BufferAttribute(new Float32Array(R), 4));
      g.setAttribute("aT", new BufferAttribute(new Float32Array(D), 2));
      g.setAttribute("aF", new BufferAttribute(new Float32Array(F), 3));
      g.setIndex(ix);
      g.computeVertexNormals();
      g.computeBoundingSphere();
      return g;
    };
    const road = (L: number): [number, number][] => {
      const left = L < e.nose ? -HALF : -INNER - 0.1;
      return [[left, 0], [Math.max(left, -HALF), 0], [-2.3, 0.0], [0, 0.0], [2.3, 0.0], [HALF, 0], [INNER + 0.1, 0]];
    };
    const wall = (s: number) => (): [number, number][] => {
      const p: [number, number][] = [[s * INNER, -0.3], [s * INNER, 0.74], [s * (INNER + 0.4), 0.74], [s * (INNER + 0.4), -99]];
      return s > 0 ? p : p.reverse();
    };
    const all = (from: number, to: number, step: number): Part => {
      const n = Math.ceil((to - from) / step);
      const parts = [strip(from, to, n, wall(1), false)];
      const a = Math.max(from, e.nose - 0.6);
      if (a < to) parts.push(strip(a, to, Math.ceil((to - a) / step), wall(-1), false));
      return { road: strip(from, to, n, road, true), wall: merge(parts) };
    };
    const step = low ? 4 : 2;
    return { near: all(0, e.long - SEAM, step), ramp: all(e.long - SEAM, e.long - 124, step * 2) };
  });
}

/** Together, every face with its own normal: walls with real edges. */
function merge(parts: BufferGeometry[]) {
  const flat = parts.map((p) => p.toNonIndexed());
  const g = new BufferGeometry();
  for (const [k, n] of [["position", 3], ["aR", 4], ["aT", 2], ["aF", 3]] as const) {
    const a = flat.flatMap((p) => Array.from(p.getAttribute(k).array));
    g.setAttribute(k, new BufferAttribute(new Float32Array(a), n));
  }
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}
export { SEAM };

/** Through these places without overshooting. */
function smooth(keys: [number, number][]) {
  const x = keys.map((k) => k[0]);
  const y = keys.map((k) => k[1]);
  const n = x.length;
  const d = x.slice(1).map((a, i) => (y[i + 1] - y[i]) / (a - x[i]));
  const m = x.map((_, i) => {
    if (i === 0) return d[0];
    if (i === n - 1) return 0;
    const [p, q] = [d[i - 1], d[i]];
    if (p * q <= 0) return 0;
    const [h0, h1] = [x[i] - x[i - 1], x[i + 1] - x[i]];
    const [w0, w1] = [2 * h1 + h0, h1 + 2 * h0];
    return (w0 + w1) / (w0 / p + w1 / q);
  });
  return (s: number) => {
    if (s <= x[0]) return y[0] + m[0] * (s - x[0]);
    if (s >= x[n - 1]) return y[n - 1];
    let i = 0;
    while (s > x[i + 1]) i++;
    const h = x[i + 1] - x[i];
    const t = (s - x[i]) / h;
    const [t2, t3] = [t * t, t * t * t];
    return y[i] * (2 * t3 - 3 * t2 + 1) + m[i] * h * (t3 - 2 * t2 + t) + y[i + 1] * (3 * t2 - 2 * t3) + m[i + 1] * h * (t3 - t2);
  };
}
/** When the car is on its way to a side road: screens of the drive, counted on into the Work. */
export const LOCK = 9.3;
const N = DRIVE;
/** Metres to the pier's end by screen; the first ones are counted from where the roads part. */
const WAY = smooth([[LOCK, LONG + 96], [9.75, LONG + 56], [10.3, 320], [10.9, 262], [11.4, 219], [11.9, 188], [12.4, 158], [N, 118], [N + 0.5, 78], [N + 1, 40], [N + 1.28, 16], [N + 1.52, 5.5], [N + HALT, STOP]]);
/** Then it begins to rise. */
const UP = 11.3;
/** Where the road comes up out of the sea. */
const RISE = smooth([[UP, 205], [11.6, 180], [12, 120], [12.5, 68], [N, 22], [N + 0.4, -20], [N + 0.8, -62], [N + 1.4, -130]]);
/** The water that has run off it goes on towards the first sheet. */
const RUSH = smooth([[N + 0.05, 20], [N + 0.5, -14], [N + 0.95, -26], [N + 1.3, -27]]);

/**
 * The lens leaves the seat through the windscreen, sees the lanterns shine through the sea, goes down to the water, and once
 * round while the road comes up on all sides; then the car catches up with it, and it sits in it again.
 * Screens; from the car: right, up, back; turned to the left, up, over (degrees); how wide it sees.
 */
export const SEAT = [-0.345, 1.0, 0.86];
const OUT = 10.35;
const IN = N + 1.08;
const FLY: number[][] = [
  [OUT, ...SEAT, 0, -1, 0, 60],
  [10.68, -0.28, 1.07, -1.0, 0, -2, 0, 58],
  [10.98, 0.3, 2.7, -7, 1, -8, -1, 54],
  [11.32, 4.6, 8.4, -17, 4, -15, -3, 52],
  [11.68, 8.6, 6.4, -27, 9, -11, -4, 52],
  [12.05, 10.8, -0.6, -31, 24, -2, 3, 54],
  [12.4, 9.6, 5.2, -33, 78, -15, 5, 56],
  [12.76, 2.6, 2.3, -17, 172, -5, 0, 46],
  [N + 0.12, -1.8, 2.5, -14, 262, -4, -4, 54],
  [N + 0.46, -1.0, 1.9, -8.5, 345, -3, -1, 57],
  [N + 0.76, -0.36, 1.09, -1.2, 360, -1.5, 0, 60],
  [IN, ...SEAT, 360, -1, 0, 60],
];
const fly = Array.from({ length: 7 }, (_, k) => smooth([[OUT - 0.01, FLY[0][k + 1]], ...FLY.map((r): [number, number] => [r[0], r[k + 1]]), [IN + 0.01, FLY[FLY.length - 1][k + 1]]]));
/** While the lens is outside the morning is a little nearer: it also looks to where the sky is dark. */
export const brighter = (s: number) => 0.2 * ss(10.9, 12.1, s) * ss(N + 1.0, N + 0.3, s);
/** 1: the lens is in the car. */
export const seated = (s: number) => 1 - ss(OUT + 0.1, 10.75, s) * ss(IN - 0.1, N + 0.7, s);

export class Shore {
  exit = EXITS[0];
  index = 0;
  /** Where the way branches off, without going back to 0 after every round. */
  at = AT[0];
  /** The car is on its way out to the pier. */
  locked = false;
  /** Screens, as the car follows them. */
  sd = 0;
  private sv = 0;
  /** Metres it is still behind that. */
  lag = 0;
  /** Even when nobody scrolls it creeps on a little: slow motion, not a halt. */
  creep = 0;
  rise = 205;
  private glow = 0;
  private a = new Vector3();
  private b = new Vector3();
  private q = new Quaternion();
  private q2 = new Quaternion();
  private one = new Vector3(1, 1, 1);
  private m = new Matrix4();
  private m2 = new Matrix4();

  constructor(private u: U) {}

  /** A wheel turns in steps, a car does not: it is pulled along on a spring that never swings over. */
  follow(s: number, dt: number, first: boolean) {
    if (first) [this.sd, this.sv] = [s, 0];
    else
      for (let i = 0; i < 2; i++) {
        this.sv += ((s - this.sd) * 42 - this.sv * 13) * dt * 0.5;
        this.sd += this.sv * dt * 0.5;
      }
    // After a leap over many screens it does not have to run the whole way.
    return (this.sd = clamp(this.sd, s - 2.5, s + 2.5));
  }

  private take(i: number, near: number) {
    const d = AT[i];
    this.at = d + LOOP * Math.round((near - d) / LOOP);
    if (i === this.index) return;
    this.index = i;
    this.exit = EXITS[i];
    this.glow = 0;
  }

  /** z of the car, if it were there already. */
  private want() {
    const w = WAY(this.sd);
    return w + (this.exit.long - LONG) * ss(10.2, LOCK, this.sd) - this.creep * ss(9.6, 10.2, this.sd) * ss(N + 1.4, N + 0.4, this.sd);
  }

  /** Metres along at which the car is now. free: where it would be on the coast road; speed: how fast it drives by itself. */
  steer(free: number, speed: number, dt: number, first: boolean) {
    if (this.sd < LOCK - 0.1) this.locked = false;
    else if (!this.locked && (this.sd > LOCK || first)) {
      // The next one that can still be reached.
      const need = free + this.want() - this.exit.long;
      const gaps = AT.map((d) => (((d - need + 25) % LOOP) + LOOP) % LOOP);
      const i = gaps.indexOf(Math.min(...gaps));
      this.take(i, need + gaps[i] - 25);
      this.lag = first ? 0 : gaps[i] - 25;
      this.creep = 0;
      this.locked = true;
    }
    if (!this.locked) {
      // The one ahead shines through the water; it is left behind when it is out of sight.
      const ahead = AT.map((d) => (((d - free + 110) % LOOP) + LOOP) % LOOP);
      const i = ahead.indexOf(Math.min(...ahead));
      this.take(i, free + ahead[i] - 110);
      return free;
    }
    if (first) this.lag = 0;
    const hurry = 1 + 4 * ss(11.2, N + 0.6, this.sd);
    if (this.lag > 0) this.lag = Math.max(0, this.lag - (speed + clamp(this.lag * 1.1, 0, 85) * hurry) * dt);
    else this.lag = Math.min(0, this.lag + 6 * dt);
    this.creep += (this.sd > 9.6 && this.sd < N + 1.3 ? 2.6 * (1 - this.creep / 8) : 0) * dt;
    return this.at + this.exit.long - this.want() - this.lag;
  }
  /** What is left for it to do by itself. */
  get slack() {
    return this.locked ? clamp(this.lag * 1.2, 0, 31) : 31;
  }

  /** z of a place on the way, metres along. */
  z(dist: number) {
    return this.at + this.exit.long - dist;
  }

  /** The road under the wheels, for the coast and the side road alike; in the space of the pier. t: metres to the right. */
  pier(z: number, t: number, out: Matrix4) {
    const e = this.exit;
    const y = (k: number) => height(e, t, k, this.rise);
    const slope = z < -2 ? 0 : (y(z - 1.6) - y(z + 1.6)) / 3.2;
    return out.makeRotationX(Math.atan(slope)).setPosition(t, y(z), z);
  }
  frame(dist: number, t: number, out: Matrix4) {
    const L = dist - this.at;
    const k = this.locked ? ss(-14, 24, L) : 0;
    if (k <= 0) return frame(dist, t, out);
    this.pier(this.z(dist), t, this.m).premultiply(this.exit.out);
    if (k >= 1) return out.copy(this.m);
    frame(dist, t, this.m2);
    this.m2.decompose(this.a, this.q, this.one);
    this.m.decompose(this.b, this.q2, this.one);
    return out.compose(this.a.lerp(this.b, k), this.q.slerp(this.q2, k), this.one.set(1, 1, 1));
  }
  /** On the wall at its right, L metres from where it begins. */
  stand(e: Exit, L: number, out: Matrix4) {
    const z = e.long - L;
    out.makeTranslation(ROWS.right, height(e, ROWS.right, z, DEEP), z).premultiply(e.out);
  }
  private still: { of: Exit; y: number[] } | null = null;
  /** The lanterns of this road, in the space of the pier; under water they give the air no light. */
  lanterns(posts: Vector4[], away: Vector4[], ring: Vector4[] | null) {
    const e = this.exit;
    // Those on the part that never moves.
    if (this.still?.of !== e) this.still = { of: e, y: e.lamps.map((l) => height(e, l.x, l.z, DEEP)) };
    const { y } = this.still;
    posts.forEach((v, i) => {
      const l = e.lamps[i];
      if (!l) {
        v.set(0, -90, 0, 0);
        away[i].set(0, 0, 0, 0);
        return;
      }
      const h = l.y + (l.z > SEAM ? y[i] : deckY(l.z, this.rise, e.top));
      v.set(l.x, h, l.z, ss(-0.5, 0.5, h));
      away[i].set(0, 0, 0, h > -1 ? 1 : 0);
    });
    ring?.forEach((v, i) => v.copy(posts[i]));
  }

  /** How far it is on the side road: 0 … 1. */
  gone(dist: number) {
    return this.locked ? ss(-14, 24, dist - this.at) : 0;
  }

  /** What the water shows of it. s: screens, dt: seconds. */
  shine(s: number, dt: number, first: boolean) {
    const { u } = this;
    this.rise = this.locked ? RISE(Math.max(s, UP)) - this.creep * ss(UP, UP + 0.4, s) : 205;
    this.glow = first ? 1 : Math.min(1, this.glow + dt / 1.6);
    u.uRise.value = this.rise;
    u.uHigh.value = this.exit.top;
    u.uGlow.value = this.glow * ss(4.6, 6.4, s) * ss(N + 1.9, N + 1.4, s);
    u.uPour.value = ss(UP, UP + 0.15, s) * ss(N + 1.5, N + 1.2, s);
    u.uNew.value = ss(LOCK, 10.6, s);
    // First nothing but the lights under the water; the small ones on it come when the road is there.
    u.uLit.value = ss(N + 0.3, N + 1.4, s);
    u.uDrift.value = ss(11.1, 9.9, s);
    u.uRush.value = RUSH(s);
    u.uSwell.value = ss(10.4, 11.2, s);
    u.uAo.value = ss(N, N + 0.7, s);
    u.uFlare.value = ss(10.8, 11.6, s) * ss(N + 0.8, N + 0.4, s);
  }

  private e = new Euler();
  private c = new Vector3();
  /** a, q: eye and look in the seat, in the space of the car; they are changed to where the lens is now. Gives how wide it sees. */
  lens(s: number, a: Vector3, q: Quaternion, wide: number, car: Matrix4, island: boolean, px: number, py: number) {
    if (s <= OUT || s >= IN) return wide;
    const [x, y, z, yaw, pitch, roll, fov] = fly.map((k) => k(s));
    const w = ss(OUT, OUT + 0.22, s) * ss(IN, IN - 0.22, s);
    const out = ss(10.55, 11.05, s) * ss(IN - 0.12, N + 0.5, s);
    car.decompose(this.c, this.q, this.one);
    // Outside it stands upright in the world, in the car it leans with it.
    if (island) this.q2.setFromRotationMatrix(this.exit.out);
    else this.q2.identity();
    this.q2.slerp(this.q, 1 - out);
    const rad = Math.PI / 180;
    this.e.set(pitch * rad + py * 0.07, yaw * rad - px * 0.17, roll * rad, "YXZ");
    this.q2.multiply(TURN.setFromEuler(this.e)).premultiply(this.q.invert());
    q.slerp(this.q2, w);
    this.c.set(x + px * 0.9 * out, y + py * 0.4 * out, z).applyMatrix4(car);
    // Never into the water.
    this.c.y = Math.max(this.c.y, lerp(0, 1.5, out));
    a.lerp(this.c.applyMatrix4(this.m.copy(car).invert()), w);
    this.one.set(1, 1, 1);
    return lerp(wide, fov, w);
  }
  /** Which side the world that is being drawn is of. */
  space(island: boolean) {
    const { u, exit } = this;
    (u.uPier.value as Vector4).copy(island ? back(exit.in) : ONE);
    (u.uFrom.value as Vector4).copy(island ? ONE : back(exit.out));
  }

  private eye = new PerspectiveCamera();
  private kept: Record<string, unknown> = {};
  private sun = new Vector3();
  private vel = new Vector3();
  private car = new Matrix4();
  private carI = new Matrix4();
  /** The other half of the world, seen by the same lens at the same time. island: that half is the island. */
  other(cam: PerspectiveCamera, island: boolean, draw: (cam: PerspectiveCamera) => void) {
    const { u, eye, kept } = this;
    const x = island ? this.exit.out : this.exit.in;
    this.m.multiplyMatrices(x, cam.matrixWorld).decompose(eye.position, eye.quaternion, eye.scale);
    eye.projectionMatrix.copy(cam.projectionMatrix);
    eye.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
    eye.updateMatrixWorld(true);
    for (const k of ["uEye", "uCam", "uSun", "uVel", "uCar", "uCarI"]) kept[k] = u[k].value;
    u.uEye.value = eye.position;
    u.uCam.value = eye.matrixWorld;
    u.uSun.value = this.sun.copy(kept.uSun as Vector3).transformDirection(x);
    const v0 = kept.uVel as Vector3;
    u.uVel.value = this.vel.copy(v0).transformDirection(x).multiplyScalar(v0.length());
    u.uCar.value = this.car.multiplyMatrices(x, kept.uCar as Matrix4);
    u.uCarI.value = this.carI.copy(this.car).invert();
    this.space(island);
    draw(eye);
    this.space(!island);
    for (const k in kept) u[k].value = kept[k];
  }
}
const TURN = new Quaternion();
const ONE = new Vector4(1, 0, 0, 0);
/** Only these are drawn. */
export function only(scene: Object3D, keep: (o: Object3D) => boolean, draw: () => void) {
  const shown = scene.children.map((o) => o.visible);
  scene.children.forEach((o) => (o.visible = o.visible && keep(o)));
  draw();
  scene.children.forEach((o, i) => (o.visible = shown[i]));
}
/** All that this needs of the uniforms. */
export const SHORE = (): U => ({
  uRise: { value: 205 }, uHigh: { value: 17 }, uPour: { value: 0 }, uPier: { value: ONE.clone() }, uFrom: { value: ONE.clone() }, uGlow: { value: 0 }, uNew: { value: 0 }, uLit: { value: 1 }, uDrift: { value: 1 },
  uRush: { value: 20 }, uSwell: { value: 1 }, uAo: { value: 1 }, uFlare: { value: 0 }, uTaken: { value: -1 }, uShare: { value: 0 },
});
