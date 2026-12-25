/**
 * The 3D world, built once and kept. A project page only takes it off the screen; whoever comes back finds it as it
 * was, instead of waiting for all of it to be built again. It is given up only when the graphics driver takes it away.
 */
import type { Engine } from "@/three/engine";
import type { Tier } from "@/three/types";
import { journeyLoad } from "@/lib/journey-load";

type World = { canvas: HTMLCanvasElement; engine: Engine | null; ready: Promise<Engine> };
let world: World | null = null;

export function openWorld(tier: () => Tier, quiet: () => Promise<void>): World {
  if (world) return world;
  const canvas = document.createElement("canvas");
  canvas.className = "journey-canvas";
  canvas.setAttribute("aria-hidden", "true");
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    if (world === w) closeWorld();
  });
  const build = async () => {
    const { createJourney } = await import("@/three/create");
    const engine = await createJourney(canvas, tier(), quiet);
    if (world !== w) {
      engine.dispose();
      throw new Error("given up");
    }
    journeyLoad.reach(1);
    return (w.engine = engine);
  };
  const w: World = { canvas, engine: null, ready: Promise.resolve().then(build) };
  world = w;
  w.ready.catch(() => {
    // The next visit of the page tries again.
    if (world === w) world = null;
  });
  return w;
}

export function closeWorld() {
  const old = world;
  world = null;
  journeyLoad.reset();
  old?.engine?.dispose();
}
