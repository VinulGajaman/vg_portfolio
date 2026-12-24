/** Timing shared by the 3D chapters and the copy over them. Progress p of a section: see types.ts. */
export const FEATURED = ["aasl-access-control", "jova-wallet", "offline-expense-platform"] as const;
export const YEARS = ["2020", "2024", "2025", "NOW"];
/**
 * The chapters are written for these lengths in screens; every p in the code refers to them.
 * The first and last screen of each are the handovers.
 */
export const SCREENS = { about: 5, stack: 7, expertise: 7, process: 5, work: 7, experience: 5 };
/** What the visitor really scrolls. Handovers keep their full screen; only the middle gets shorter. */
export const LENGTH: Record<keyof typeof SCREENS, number> = { about: 3.8, stack: 14, expertise: 5, process: 3.7, work: 5, experience: 3.7 };

/** The long film of the Expertise is told in as many screens as it is scrolled. */
export const FLIGHT = 10;
/** The film of paper. */
export const PAPER = 12;
/** The night drive of the Process. */
export const DRIVE = 10;
/** When each of its titles stands there, in screens. */
export const ROAD: [number, number][] = [[4.6, 5.85], [5.97, 7.2], [7.32, 8.5], [8.62, 9.85]];
export const lengthen = (screens: number, id: "expertise" | "process" = "expertise") => {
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
