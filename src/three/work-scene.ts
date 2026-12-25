/** The Work scenes. The pier where the car stops and the sea stands up is the one that is shown; the strip of film is there under `?work=film`. */
export type WorkScene = "cinema" | "film";

export const WORK_SCENE: WorkScene = "cinema";

/** The address the visitor came in by decides, for the whole visit. */
let chosen: WorkScene | null = null;

export function workScene(): WorkScene {
  if (chosen) return chosen;
  const asked = new URLSearchParams(window.location.search).get("work");
  return (chosen = asked === "cinema" || asked === "film" ? asked : WORK_SCENE);
}
