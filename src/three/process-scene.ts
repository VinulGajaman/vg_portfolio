/** The Process scenes: the night drive, and under `?process=cradle` the steel spheres. */
export type ProcessScene = "cradle" | "drive";

export const PROCESS_SCENE: ProcessScene = "drive";

export function processScene(): ProcessScene {
  const asked = new URLSearchParams(window.location.search).get("process");
  return asked === "cradle" || asked === "drive" ? asked : PROCESS_SCENE;
}
