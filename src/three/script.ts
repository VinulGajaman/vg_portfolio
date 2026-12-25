/** Timing shared by the 3D chapters and the copy over them. Progress p of a section: see types.ts. */
export const YEARS = ["2020", "2024", "2025", "NOW"];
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
export const lengthen = (screens: number, id: "expertise" | "process" | "work" = "expertise") => {
  SCREENS[id] = LENGTH[id] = screens;
};

/** The Tech Stack is told by the black drop first, then by the stone giant: screens that belong to the drop, with the first one. */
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
