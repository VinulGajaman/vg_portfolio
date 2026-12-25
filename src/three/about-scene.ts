/** The About scenes. Change ABOUT_SCENE to switch; `?about=moon`, `?about=whale` or `?about=shoal` in the address tries one out. */
export type AboutScene = "whale" | "moon" | "shoal";

export const ABOUT_SCENE: AboutScene = "shoal";

/** The address the visitor came in by decides, for the whole visit. */
let chosen: AboutScene | null = null;

export function aboutScene(): AboutScene {
  if (chosen) return chosen;
  const asked = new URLSearchParams(window.location.search).get("about");
  return (chosen = asked === "moon" || asked === "whale" || asked === "shoal" ? asked : ABOUT_SCENE);
}
