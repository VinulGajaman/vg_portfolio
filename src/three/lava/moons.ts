/**
 * The nine stones that carry a name each: how they come out of the open fire, where they hang over the ball, and how
 * they fall into the sea. All ways are found once, before anything is drawn, so that none of them ever touches the
 * ball, its open plates or another stone. Metres from the middle of the ball; +z is where they are read from.
 */
import { Quaternion, Vector3 } from "three";
import { clamp, G, lerp, rng, ss } from "../util";
import { STONE } from "./crust";

export const COUNT = 9;
/** Everything that belongs to a stone is nearer to its middle than this. */
const BODY = STONE * 1.09;
/** The ball with its plates a little apart, and while they stand open round the fire. */
const SHUT = 4.3;
const WIDE = 5.9;
/** Seconds between one and the next that is let go; and how softly it sets out sideways. */
const APART = 0.34;
const SOFT = 0.16;
/** One after the other they come out: share of the way between two of them. */
const LATE = 0.075;
/** Nothing comes nearer to the lens than this. */
const AWAY = 4.5;
/** So deep in the melt it is not seen yet. */
const HIDDEN = 2.9;

/** Name 0 is that of the group. Tall: it is the highest, and the others widen under it as what a volcano throws up. Wide: at the top of one great arch. */
const DOME: [number, number, number, number][] = [
  // number, across, up, towards the visitor
  [0, 0, 15.3, -0.1], [1, -1.75, 12.45, 0.1], [2, 1.75, 12.6, -0.2],
  [3, -3.25, 9.15, 0.1], [4, 0, 9.75, 0.3], [5, 3.25, 9.25, 0], [6, -3.2, 5.5, 0.4], [7, 0, 6.4, 0.6], [8, 3.2, 5.6, 0.3],
];
/** From the lower left over the top to the lower right. */
const ARCH = [1, 2, 3, 4, 0, 5, 6, 7, 8];
const [ACROSS, UP] = [8.7, 7.1];
/** What the picture has to hold: half its width, the top, the lowest that must be seen. */
export const FRAME = [
  { half: ACROSS + BODY + 0.4, top: UP + BODY, low: -SHUT - 0.3 },
  { half: 3.25 + BODY + 0.3, top: 15.3 + BODY, low: -3.0 },
];

function hung(tall: number) {
  const at = Array.from({ length: COUNT }, () => new Vector3());
  if (tall) {
    for (const [i, x, y, z] of DOME) at[i].set(x, y, z);
    return at;
  }
  // As far from one to the next all along the arch.
  const far = 1.80;
  const steps = 400;
  const sum = [0];
  const on = (j: number) => -far + (2 * far * j) / steps;
  for (let j = 1; j <= steps; j++) sum.push(sum[j - 1] + Math.hypot(ACROSS * (Math.sin(on(j)) - Math.sin(on(j - 1))), UP * (Math.cos(on(j)) - Math.cos(on(j - 1)))));
  ARCH.forEach((i, n) => {
    const j = sum.findIndex((v) => v >= (sum[steps] * n) / (COUNT - 1) - 1e-6);
    at[i].set(ACROSS * Math.sin(on(j)), UP * Math.cos(on(j)), 0.35 * Math.sin(n * 2.4));
  });
  return at;
}

type Way = {
  at: Vector3; far: number;
  /** Out of the fire this way, then round `axis` by `angle`; how much wider than straight; when. */
  out: Vector3; axis: Vector3; angle: number; bulge: number; start: number;
  /** Let go so many seconds after the first, and pushed so fast. */
  free: number; push: Vector3;
};

/** The way out takes so long; the last one just arrives. */
const LONG = 1 - LATE * (COUNT - 1);

export class Moons {
  private ways: Way[] = [];
  /** Metres that stay free between any two of them, at least: on the way out, and in the fall. */
  clear = [0, 0];
  private q = new Quaternion();
  private none = new Quaternion();

  /** over: how high the ball hangs; up(t): how far it has risen t seconds after the first stone was let go. Where the lens is, seen from the ball: at a share of the way out, and so many seconds into the fall; view: half the width of its picture a metre away. */
  plan(tall: number, flower: Vector3, open: (out: number) => number, over: number, up: (t: number) => number, lens: (out: number) => Vector3, after: (t: number) => Vector3, view: number) {
    const rand = rng(41);
    const at = hung(tall);
    const p = new Vector3();
    this.clear = [99, 99];
    this.ways = at.map((o) => ({ at: o, far: o.length(), out: flower.clone(), axis: new Vector3(0, 1, 0), angle: 0, bulge: 0, start: 0, free: 0, push: new Vector3() }));
    const every = (order: number[], tries: number, steps: number, deal: (w: Way, turn: number, n: number) => number, where: (w: Way, step: number, to: Vector3) => number, room: (w: Way, p: Vector3, step: number) => number) => {
      const done: { p: Vector3; r: number }[][] = [];
      const spare: number[] = [];
      const seek = (m: number, turn: number) => {
        const w = this.ways[m];
        let best = -1e9;
        let kept: Partial<Way> = {};
        let path: { p: Vector3; r: number }[] = [];
        spare[turn] = -9;
        for (let n = 0; n < tries; n++) {
          const cost = deal(w, turn, n);
          // Room to the other stones, and to all else: both count, so that one narrow place does not hide another.
          let [free, rest] = [99, 99];
          const mine: typeof path = [];
          for (let s = 0; s <= steps; s++) {
            const r = where(w, s, p);
            mine.push({ p: p.clone(), r });
            if (r <= 0) continue;
            rest = Math.min(rest, room(w, p, s));
            for (let i = 0; i < done.length; i++) if (i !== turn && done[i][s].r > 0) free = Math.min(free, done[i][s].p.distanceTo(p) - done[i][s].r - r);
            if (Math.min(free, 0.5) + Math.min(rest, 0.5) - cost < best) break;
          }
          const worth = Math.min(free, 0.5) + Math.min(rest, 0.5) - cost;
          if (worth > best && mine.length > steps) {
            best = worth;
            kept = { out: w.out.clone(), axis: w.axis.clone(), angle: w.angle, bulge: w.bulge, start: w.start, free: w.free, push: w.push.clone() };
            path = mine;
            spare[turn] = Math.min(free, rest);
          }
        }
        Object.assign(w, kept);
        done[turn] = path;
      };
      order.forEach(seek);
      // Where it is narrow, those that are close to each other look once more, now that all ways are known.
      for (let round = 0; round < 4; round++) {
        const tight = order.map((_, i) => {
          let free = 99;
          for (let s = 0; s <= steps; s++) if (done[i][s].r > 0) done.forEach((o, j) => j !== i && o[s].r > 0 && (free = Math.min(free, o[s].p.distanceTo(done[i][s].p) - o[s].r - done[i][s].r)));
          return free;
        });
        order.forEach((m, i) => tight[i] <= 0.3 && seek(m, i));
      }
      return Math.min(...done.flatMap((a, i) => done.slice(i + 1).flatMap((b) => a.map((o, s) => (o.r > 0 && b[s].r > 0 ? o.p.distanceTo(b[s].p) - o.r - b[s].r : 99)))));
    };

    // Out: the farther ones first.
    const eyes = Array.from({ length: 71 }, (_, s) => lens(s / 70));
    const first = tall ? [1, 0, 2, 3, 4, 5, 7, 6, 8] : [0, 4, 5, 3, 6, 2, 7, 1, 8];
    const side = new Vector3();
    this.clear[0] = every(first, 700, 70, (w, turn, n) => {
      w.start = turn * LATE;
      const a = rand() * 6.283;
      const lean = n ? 0.34 * Math.sqrt(rand()) : 0;
      side.set(Math.cos(a), Math.sin(a), 0.4 * Math.sin(a * 2)).cross(flower).normalize();
      w.out.copy(flower).applyAxisAngle(side, lean);
      const to = p.copy(w.at).normalize();
      w.axis.crossVectors(w.out, to).normalize();
      w.angle = Math.acos(clamp(w.out.dot(to), -1, 1));
      w.bulge = n ? 5 * rand() : 0;
      return 0.02 * w.bulge;
    }, (w, s, to) => {
      const k = this.along(w, s / 70, to);
      const size = BODY * this.grown(k);
      return k <= 0 || to.length() + size < HIDDEN ? 0 : size;
    }, (w, p, s) => {
      const r = p.length();
      const size = BODY * this.grown(clamp((s / 70 - w.start) / LONG));
      const o = open(s / 70);
      const off = Math.acos(clamp(p.dot(flower) / Math.max(r, 0.01), -1, 1));
      // Through the open plates, in the middle of them; everywhere else outside.
      const inside = o > 0.5 && off < 1.2 ? 2.75 - r * Math.sin(off) - size : -9;
      const outside = r - size - lerp(SHUT, WIDE, off < 1.9 ? o : 0);
      return Math.min(Math.max(inside, outside), p.distanceTo(eyes[s]) - size - AWAY);
    });

    // Down: the lowest first. Under water none of them is seen for long.
    const last = tall ? [7, 6, 8, 3, 4, 5, 1, 2, 0] : [1, 8, 2, 7, 3, 6, 4, 5, 0];
    const dt = 0.05;
    const seen = Array.from({ length: 111 }, (_, s) => after(s * dt));
    this.clear[1] = every(last, 900, 110, (w, turn, n) => {
      w.free = turn * APART;
      const a = rand() * 6.283;
      const v = n ? 10 * rand() : 0;
      w.push.set(Math.sin(a) * v, 0, Math.cos(a) * v);
      const t = Math.sqrt((2 * (w.at.y + over)) / G);
      const [x, z] = [w.at.x + w.push.x * (t - SOFT), w.at.z + w.push.z * (t - SOFT)];
      // Where it goes into the water one should see it.
      const eye = seen[Math.min(110, Math.round((w.free + t) / dt))];
      const far = Math.hypot(eye.x, eye.z);
      const beside = Math.abs(eye.z * x - eye.x * z) / far;
      const before = far - (eye.x * x + eye.z * z) / far;
      return 0.03 * v + 0.2 * Math.max(0, Math.hypot(x, z) - 13) + 0.06 * Math.max(0, beside - 0.7 * view * before);
    }, (w, s, to) => {
      this.down(w, Math.max(0, s * dt - w.free), to.copy(w.at));
      return to.y < -over - 1.6 ? 0 : BODY;
    }, (w, p, s) => {
      // Those that still hang beside it.
      let free = 99;
      for (let n = last.indexOf(this.ways.indexOf(w)) + 1; n < COUNT; n++) if (s * dt < n * APART) free = Math.min(free, p.distanceTo(at[last[n]]) - 2 * BODY);
      // The ball rises meanwhile, or, for one who only looks, does not.
      const y = up(s * dt);
      const h = p.y - clamp(p.y, 0, y);
      return Math.min(free, Math.hypot(p.x, h, p.z) - SHUT - BODY, p.distanceTo(seen[s]) - BODY - AWAY);
    });
  }

  private grown(k: number) {
    return lerp(0.62, 1, ss(0.04, 0.4, k));
  }

  /** Where one is on its way out; returns how far it has come, 0 … 1. */
  private along(w: Way, out: number, to: Vector3) {
    const k = clamp((out - w.start) / LONG);
    // Thrown: fastest at first.
    const e = 1 - (1 - k) ** 2.2;
    const r = lerp(1.4, w.far, 1 - (1 - e) ** 1.6) + w.bulge * Math.sin(Math.PI * e) ** 2;
    to.copy(w.out).applyAxisAngle(w.axis, w.angle * ss(0.36, 1, e)).multiplyScalar(r);
    return k;
  }

  private down(w: Way, t: number, to: Vector3) {
    to.addScaledVector(w.push, t - SOFT * (1 - Math.exp(-t / SOFT)));
    to.y -= (G / 2) * t * t;
  }

  /** Place of stone m from the middle of the ball. turn: how the ball is turned, as long as the stone is still in it. */
  place(m: number, out: number, time: number, turn: Quaternion, to: Vector3) {
    const w = this.ways[m];
    const k = this.along(w, out, to);
    const e = ss(0.3, 0.8, k);
    if (e < 1) to.applyQuaternion(this.q.copy(turn).slerp(this.none, e));
    const calm = ss(0.7, 1, k);
    // Neighbours rise and sink together, as on one slow breath.
    to.x += calm * 0.07 * Math.sin(time * 0.31 + w.at.y * 0.2);
    to.y += calm * 0.13 * Math.sin(time * 0.47 + w.at.x * 0.24);
    to.z += calm * 0.14 * Math.sin(time * 0.27 + m);
    return k;
  }

  size(k: number) {
    return k > 0 ? this.grown(k) : 0;
  }

  /** `at`: where it hung, over the sea. Moves it to where it is so many seconds after the first was let go; returns seconds since it met the water (or, less than nothing, until then) and its speed there. */
  fall(m: number, let_: number, at: Vector3) {
    const w = this.ways[m];
    const t = let_ - w.free;
    if (t <= 0) return null;
    const when = Math.sqrt((2 * Math.max(at.y, 0.05)) / G);
    this.down(w, Math.min(t, when), at);
    const speed = G * when;
    const age = t - when;
    if (age > 0) at.y = -(speed / 3) * (1 - Math.exp(-3 * age)) - 0.7 * age;
    return { age, speed, t: Math.min(t, when + 0.5) };
  }
}
