"use client";

import { useSyncExternalStore } from "react";
import { aboutHints } from "@/content/site";
import { ABOUT_SCENE, aboutScene } from "@/three/about-scene";

const never = () => () => {};

/** What the visitor can do with the About scene that is on. */
export function AboutHint() {
  const hint = aboutHints[useSyncExternalStore(never, aboutScene, () => ABOUT_SCENE)];
  return (
    <p className="moon-hint">
      <span className="pointer-coarse:hidden">{hint.mouse}</span>
      <span className="hidden pointer-coarse:inline">{hint.touch}</span>
    </p>
  );
}
