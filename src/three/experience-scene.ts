/** The Experience scenes. One tree in four seasons is the one that is shown; the old shaft is still there under `?experience=shaft`. */
import { workScene } from "./work-scene";

export type ExperienceScene = "shaft" | "tree";

export const EXPERIENCE_SCENE: ExperienceScene = "tree";

/** The address the visitor came in by decides, for the whole visit. */
let chosen: ExperienceScene | null = null;

export function experienceScene(): ExperienceScene {
  if (chosen) return chosen;
  const asked = new URLSearchParams(window.location.search).get("experience");
  const want = asked === "shaft" || asked === "tree" ? asked : EXPERIENCE_SCENE;
  // The tree stands in the world of the pier.
  return (chosen = workScene() === "cinema" ? want : "shaft");
}
