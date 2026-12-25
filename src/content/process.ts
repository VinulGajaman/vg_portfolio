/** Process staircase cards (DESIGN.md §3.6). A description of how Vinul works; no claims. */

export type ProcessStep = {
  index: string;
  title: string;
  copy: string;
  /** Line-drawing glyph for the inner panel (§3.6). */
  glyph: "graph" | "grid" | "brackets" | "cycle";
};

export const processSteps: ProcessStep[] = [
  {
    index: "//01",
    title: "Understand & Model",
    copy: "I start with the domain: who uses it, what must never fail and where the data comes from. Then I model it before writing code.",
    glyph: "graph",
  },
  {
    index: "//02",
    title: "Architect & Prototype",
    copy: "Contracts, schemas and a thin working slice first, so latency, security and offline behaviour are proven early.",
    glyph: "grid",
  },
  {
    index: "//03",
    title: "Build & Integrate",
    copy: "Typed services, real hardware and third-party APIs wired together, with tests and CI from day one.",
    glyph: "brackets",
  },
  {
    index: "//04",
    title: "Ship & Support",
    copy: "Containerised releases, zero-downtime deploys and hands-on production support after launch.",
    glyph: "cycle",
  },
];

/** The licence of the car (CC BY 4.0) asks for its maker's name, and that it was changed; it stands in the footer. */
export const carCredit = { text: "Car model: Max Hordin (CC BY 4.0, modified)", href: "https://sketchfab.com/3d-models/4884caad75044dff9d8824b49d82ac18" } as const;

export const processSection = {
  eyebrow: "Approach",
  title: ["FROM PROBLEM", "TO PRODUCTION"],
} as const;
