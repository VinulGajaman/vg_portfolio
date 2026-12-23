/** The About scenes. Change ABOUT_SCENE to switch; `?about=moon`, `?about=whale` or `?about=shoal` in the address tries one out. */
export type AboutScene = "whale" | "moon" | "shoal";

export const ABOUT_SCENE: AboutScene = "shoal";

export function aboutScene(): AboutScene {
  const asked = new URLSearchParams(window.location.search).get("about");
  return asked === "moon" || asked === "whale" || asked === "shoal" ? asked : ABOUT_SCENE;
}
