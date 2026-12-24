/** The Expertise scenes. The world folded from one sheet of paper is the one that is shown; the others are still there under `?expertise=board` (circuit board), `silk`, `meteor` and `flight`. */
export type ExpertiseScene = "board" | "silk" | "meteor" | "flight" | "paper";

export const EXPERTISE_SCENE: ExpertiseScene = "paper";

export function expertiseScene(): ExpertiseScene {
  const asked = new URLSearchParams(window.location.search).get("expertise");
  return asked === "board" || asked === "silk" || asked === "meteor" || asked === "flight" || asked === "paper" ? asked : EXPERTISE_SCENE;
}
