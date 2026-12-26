/**
 * The whole Tech Stack in one shot: the ball over the sea sets to stone round its fire and tells five groups, bursts and
 * falls into the sea, and out of the same water rises the stone giant with four stones. Only one of them is ever simulated and drawn. They meet where the picture of
 * both is the same: the open sea, seen level.
 */
import { PULSE } from "../liquid";
import type { SkillSet } from "../slabs";
import { DROP_PART, fromStory, LENGTH, SCREENS, toStory } from "../script";
import type { Ocean } from "../ocean";
import type { Chapter, Ctx } from "../types";
import { damp, ss } from "../util";
import { Giant, type GiantModel } from "./giant";
import { LAST, type Lava } from "./lava";

/** Groups that the giant tells. */
export const CARVED = [5, 6, 7, 8];

/** Place in the drop's own story, and in the giant's, for so many screens scrolled; both in sixths. */
const dropAt = (x: number) => (x < 1 ? x / 6 : 1 / 6 + ((x - 1) / (DROP_PART - 1)) * (LAST - 1 / 6));
const giantAt = (x: number) => (x < LENGTH.stack ? ((x - DROP_PART) / (LENGTH.stack - DROP_PART)) * (7 / 6) : (7 + x - LENGTH.stack) / 6);

export class Tale implements Chapter {
  readonly fov = 38;
  readonly drop: Lava;
  readonly giant: Giant;
  readonly parts: Chapter[];
  /** The ball as it sets, the words in its crust, the moons, the names in the steam, the burst, what falls, and the giant close by. */
  readonly shots = [0.5, 1.9, 3.7, 4.9, 7.4, 8.3, 10.5, 12.4].map((x) => toStory("stack", x / (LENGTH.stack + 1)));
  /** Screens scrolled, followed softly; and which part is on. */
  at = 0;
  on: "drop" | "giant" = "drop";
  private fresh = true;

  constructor(ctx: Ctx, ocean: Ocean, drop: Lava, model: GiantModel, groups: SkillSet[]) {
    this.drop = drop;
    this.giant = new Giant(ctx, ocean, model, CARVED.map((i) => groups[i]));
    this.parts = [this.drop, this.giant];
  }

  private get now(): Lava | Giant {
    return this.on === "drop" ? this.drop : this.giant;
  }
  get scene() {
    return this.now.scene;
  }
  get live() {
    return this.now;
  }
  get camera() {
    return this.now.camera;
  }

  press() {
    return this.now.press();
  }
  grip() {
    return this.on === "drop" ? this.drop.grip() : null;
  }
  release() {
    this.drop.release();
    this.giant.release();
  }
  enter() {
    this.fresh = true;
  }

  private turn(on: "drop" | "giant") {
    this.on = on;
    const held = this.drop.held || this.giant.held;
    this.now.enter();
    // Whoever holds on through the change still holds.
    if (held) this.now.press();
    document.documentElement.dataset.part = on;
  }

  update(story: number, dt: number, time: number) {
    const goal = fromStory("stack", story) * (LENGTH.stack + 1);
    const first = this.fresh;
    this.fresh = false;
    const whole = LENGTH.stack;
    // Close behind the scroll; closer still where the next section comes in, so that nothing of the giant is left under it.
    const pace = this.at < 0.21 || this.at > whole ? 9 : 5.5 + 6.5 * ss(whole - 1.2, whole - 0.2, goal);
    this.at = first ? goal : damp(this.at, goal, pace, dt);
    if (Math.abs(this.at - goal) < 1e-4) this.at = goal;
    // Back to the drop only when the giant is under water again.
    if (!first && this.on === "giant" && this.at < DROP_PART && !this.giant.gone) this.at = DROP_PART;
    // Rewound: it goes down at once and does not keep the drop waiting.
    this.giant.hurry = goal < DROP_PART;
    const on = this.at < DROP_PART ? "drop" : "giant";
    if (first || on !== this.on) this.turn(on);
    const x = this.at;
    if (on === "drop") {
      this.drop.update(dropAt(x), dt, time);
    } else {
      this.giant.base.copy(this.drop.end());
      // The same heart, the same rhythm, now under the stone.
      this.giant.beats = this.drop.liquid.beats += dt * PULSE;
      this.giant.update((giantAt(x) * 6) / (SCREENS.stack + 1), dt, time);
    }
  }

  prerender() {
    this.now.prerender();
  }

  dispose() {
    this.parts.forEach((p) => p.dispose?.());
  }
}
