import type { Vector3 } from "three";
import type { Ctx } from "./types";
import { clamp, lerp, ss } from "./util";

/** The last picture of every Expertise film: where the lens stands, and what it looks at. */
export function lastView(p: number, time: number, { pointer, portrait }: Ctx, at: Vector3, to: Vector3) {
  const o = clamp((p - 0.05) / 0.8);
  const a = lerp(-0.75, 0.62, o) + Math.sin(time * 0.11) * 0.04 + pointer.x * 0.07;
  const d = lerp(18, 14.6, ss(0, 0.35, o)) + portrait * 7;
  at.set(Math.sin(a) * d, lerp(6.5, 1.1, ss(0, 0.45, o)) + ss(0.5, 0.85, o) * 1.4 + pointer.y * 0.2, Math.cos(a) * d);
  to.set(0, 2.2, 0);
}
