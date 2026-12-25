/**
 * The Contact scenes. The film studio round the tree is shown, an end that leads back to the beginning; the basalt stone
 * in the evening sea is there under `?contact=sea`.
 */
import { experienceScene } from "./experience-scene";

export type ContactScene = "sea" | "studio";

export const CONTACT_SCENE: ContactScene = "studio";

/** The address the visitor came in by decides, for the whole visit. */
let chosen: ContactScene | null = null;

export function contactScene(): ContactScene {
  if (chosen) return chosen;
  const asked = new URLSearchParams(window.location.search).get("contact");
  const want = asked === "sea" || asked === "studio" ? asked : CONTACT_SCENE;
  // It goes on from the tree.
  return (chosen = experienceScene() === "tree" ? want : "sea");
}
