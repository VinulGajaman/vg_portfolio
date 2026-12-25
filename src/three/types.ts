import type { Material, PerspectiveCamera, Scene, Texture, Vector2, Vector3, WebGLRenderer } from "three";
import type { Rapier } from "./physics/fluid-bodies";

export type Tier = "high" | "low";

/** Pointer in NDC (-1..1, y up), smoothed, with its velocity in NDC per second. drag: how far it has been drawn sideways since it was put down, not smoothed. */
export type Pointer = { x: number; y: number; vx: number; vy: number; active: number; moved: boolean; down: boolean; touch: boolean; drag: number };

export type Ctx = {
  renderer: WebGLRenderer;
  tier: Tier;
  /** Only for chapters/tank.ts, which is not in use: a large library, so it is not loaded. */
  rapier?: Rapier;
  /** The scene is drawn with so many pixels; the canvas may have more. */
  size: Vector2;
  pointer: Pointer;
  textures: Record<string, Texture>;
  /** Portrait screens: 1, wide screens: 0. */
  portrait: number;
  emit: (event: JourneyEvent, strength: number) => void;
};

/** Hooks for the sound design that comes later (window event "vg:journey"). */
export type JourneyEvent = "splash" | "impact" | "bolt" | "gate";

export interface Chapter {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  /** Vertical field of view on wide screens. */
  readonly fov: number;
  /** p: 0 when the section's top enters the viewport, 1 when its bottom leaves it. */
  update(p: number, dt: number, time: number): void;
  /** Places (p) that are drawn once behind the splash, when two are not enough to have seen everything. */
  readonly shots?: readonly number[];
  /** Extra passes (mirrors, simulations) before the main draw. */
  prerender?(): void;
  /** "lens": screen circle, centre in NDC (x, y) and radius in NDC height (z). */
  lens?(out: Vector3): void;
  /** Pointer pressed on the world. Returns true when it took hold of something. */
  press?(): boolean;
  /** Which of its links lies there (NDC), or -1. */
  link?(x: number, y: number): number;
  release?(): void;
  /** First frame after being away. */
  enter?(p: number): void;
  /** First frame without it. */
  leave?(): void;
  dispose?(): void;
  /** Fine print, drawn over the finished picture with every pixel of the screen. */
  readonly overlay?: Scene;
  /** Nothing but a full-screen shader: drawn without smoothing of edges, which it does not need. */
  readonly flat?: boolean;
  /** The last scene, though in the light of all the others. */
  readonly shaded?: boolean;
  /** Full-screen shaders of its extra passes, so that the driver can make them beforehand. */
  readonly passes?: Material[];
  /** Scenes that it draws by itself in its extra passes. */
  readonly also?: Scene[];
  /** Whichever of its parts is on. */
  readonly live?: Chapter;
  /** A chapter made of several scenes, of which `scene` and `camera` are the one that is on. */
  readonly parts?: Chapter[];
}
