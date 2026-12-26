/**
 * From the paper film to the drive in one flight that never stops: up to the spiral while it turns, close by its arms, round,
 * and down beside the lanterns that fall. Both scenes ask here for the lens, in the space of the paper film, so that one can
 * take over from the other at any speed.
 */
import type { Vector3 } from "three";
import type { Ctx } from "../types";
import { lerp, ss } from "../util";

/** Screens of the paper film, where the lens is, what it looks at, how far it leans, how wide it sees. */
const KEYS: number[][] = [
  [11.15, 0, 51.5, -918, 0, 64, -1085, 0, 50],
  [11.6, -1, 59.5, -950, 0, 54, -1085, 0.03, 50],
  [12.0, -7, 65, -985, 0, 49, -1085, 0.12, 53],
  [12.3, -15, 66, -1005, -6, 46, -1085, 0.2, 58],
  [12.55, -15, 57, -1007, -18, 39, -1085, 0.1, 59],
  [12.8, -7, 41, -993, -21, 26, -1080, -0.1, 54],
  [13.05, 1, 21, -977, -18, 7, -1058, -0.09, 51],
  [13.35, 4, 1.5, -969, -17, -10.5, -1036, 0, 54],
];
const slope = (j: number, k: number) => {
  const [a, b] = [KEYS[Math.max(0, j - 1)], KEYS[Math.min(KEYS.length - 1, j + 1)]];
  return (b[k] - a[k]) / (b[0] - a[0]);
};
const at = (s: number, k: number) => {
  let i = 0;
  while (i < KEYS.length - 2 && s >= KEYS[i + 1][0]) i++;
  const [a, b] = [KEYS[i], KEYS[i + 1]];
  const h = b[0] - a[0];
  const t = Math.min(1, Math.max(0, (s - a[0]) / h));
  const [t2, t3] = [t * t, t * t * t];
  return a[k] * (2 * t3 - 3 * t2 + 1) + slope(i, k) * h * (t3 - 2 * t2 + t) + b[k] * (3 * t2 - 2 * t3) + slope(i + 1, k) * h * (t3 - t2);
};

/** Its first screen: from here on it takes the lens over from the way of the film, softly. */
export const taken = (s: number) => ss(11.2, 11.75, s);

/** Returns how wide it sees, in degrees. The hand moves it a little. */
export function crossing(s: number, { pointer, portrait }: Ctx, eye: Vector3, to: Vector3, up: Vector3) {
  const free = 1.6 * pointer.active * lerp(1, 0.6, portrait);
  eye.set(at(s, 1) + pointer.x * free, at(s, 2) + pointer.y * free * 0.6, at(s, 3));
  to.set(at(s, 4), at(s, 5), at(s, 6));
  const lean = at(s, 7);
  // It looks along -z here, near enough: leaning is turning "up" in x and y.
  up.set(Math.sin(lean), Math.cos(lean), 0);
  return at(s, 8);
}

/** How far the spiral has turned: it is wound up while the lanterns gather, and goes on turning as long as the lens is with it. */
export const turned = (s: number) => {
  const x = Math.max(0, s - 11.15);
  return (2.5 * x * x) / (x + 0.55);
};
