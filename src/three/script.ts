/** Timing shared by the 3D chapters and the copy over them. Progress p of a section: see types.ts. */
import { glide } from "./glide";

export const YEARS = ["2024", "2025", "2026"];
/**
 * The chapters are written for these lengths in screens; every p in the code refers to them.
 * The first and last screen of each are the handovers.
 */
export const SCREENS = { about: 5, stack: 7, expertise: 7, process: 5, work: 14, experience: 5 };
/** What the visitor really scrolls. Handovers keep their full screen; only the middle gets shorter. */
export const LENGTH: Record<keyof typeof SCREENS, number> = { about: 3.8, stack: 14, expertise: 5, process: 3.7, work: 14, experience: 3.7 };

/** The long film of the Expertise is told in as many screens as it is scrolled. */
export const FLIGHT = 10;
/** The film of paper. */
export const PAPER = 12;
/** The night drive of the Process. */
export const DRIVE = 13;
/** When each of its titles stands there, in screens. */
export const ROAD: [number, number][] = [[4.6, 5.85], [5.97, 7.2], [7.32, 8.5], [8.62, 9.85]];
/** The Work: its first and last screen are the handovers; project i begins at begins(i). */
export const CINEMA = SCREENS.work;
export const begins = (i: number) => 2.5 + 1.65 * i;
/** While the title of project i stands there. */
export const named = (i: number): [number, number] => [begins(i) + (i === 5 ? 0.5 : 0.28), begins(i) + (i < 2 ? 1.05 : 1.2)];
/** The same for the words before the first and after the last. */
export const OPENING: [number, number] = [0.72, 1.74];
export const CLOSING: [number, number] = [12.95, 14.35];
/** The strip of film takes longer to say goodbye. */
export const FILM = 16;
export const ENDING: [number, number] = [12.95, 15.25];
/** One tree, four seasons; and when the words of each period stand there, in screens. */
export const SEASONS = 15;
/** The year has a clock of its own, 0 … 13: where the lens has far to go, more is scrolled for it. */
const clock = glide([-1, 0, 1, 3.8, 5.4, 7.3, 8.6, 10.6, 11.7, 13.2, 14.5, 16, 17], [-1, 0, 1, 2.95, 4.3, 5.6, 6.66, 8.05, 8.95, 9.9, 11.2, 13, 14.3].map((t) => [t]));
/** Screens → the clock of the year, and back. */
export const tale = (x: number) => (x < 0 ? x : clock(x)[0]);
export const untale = (t: number) => {
  let [a, b] = [0, SEASONS + 1];
  for (let i = 0; i < 24; i++) [a, b] = tale((a + b) / 2) < t ? [(a + b) / 2, b] : [a, (a + b) / 2];
  return a;
};
/** By that clock: the title in the snow, then the three jobs. */
export const PERIODS: [number, number][] = [[2.95, 4.34], [5.62, 6.7], [8.02, 8.94], [9.92, 11.2]];
export const lengthen = (screens: number, id: "expertise" | "process" | "work" | "experience" = "expertise") => {
  SCREENS[id] = LENGTH[id] = screens;
};

/** The Tech Stack is told by the ball of lava first, then by the stone giant: screens that belong to the drop, with the first one. */
export const DROP_PART = 9.4;

const pace = (id: string) => {
  const k = id as keyof typeof SCREENS;
  return SCREENS[k] ? { real: 1 / (LENGTH[k] + 1), told: 1 / (SCREENS[k] + 1) } : null;
};
const remap = (p: number, a: number, b: number) => (p < a ? (p * b) / a : p > 1 - a ? 1 - ((1 - p) * b) / a : b + ((p - a) * (1 - 2 * b)) / (1 - 2 * a));
/** Scrolled share of a section → its p in the script, and back. */
export const toStory = (id: string, p: number) => {
  const k = pace(id);
  return k ? remap(p, k.real, k.told) : p;
};
export const fromStory = (id: string, p: number) => {
  const k = pace(id);
  return k ? remap(p, k.told, k.real) : p;
};
