/** The Expertise scenes. The world folded from one sheet of paper is the one that is shown; the others are still there under `?expertise=board` (circuit board), `silk`, `meteor` and `flight`. */
export type ExpertiseScene = "board" | "silk" | "meteor" | "flight" | "paper";

export const EXPERTISE_SCENE: ExpertiseScene = "paper";

/** The address the visitor came in by decides, for the whole visit. */
let chosen: ExpertiseScene | null = null;

export function expertiseScene(): ExpertiseScene {
  if (chosen) return chosen;
  const asked = new URLSearchParams(window.location.search).get("expertise");
  return (chosen = asked === "board" || asked === "silk" || asked === "meteor" || asked === "flight" || asked === "paper" ? asked : EXPERTISE_SCENE);
}
