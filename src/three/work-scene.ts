/** The Work scenes. The pier where the car stops and the sea stands up is the one that is shown; the strip of film is there under `?work=film`. */
export type WorkScene = "cinema" | "film";

export const WORK_SCENE: WorkScene = "cinema";

export function workScene(): WorkScene {
  const asked = new URLSearchParams(window.location.search).get("work");
  return asked === "cinema" || asked === "film" ? asked : WORK_SCENE;
}
