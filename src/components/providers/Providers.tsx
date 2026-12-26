"use client";

/**
 * Client providers: motion's LazyMotion + domAnimation (strict: only `m.*` components, §6.2) and
 * the build-time media map.
 */
import type { ReactNode } from "react";
import { LazyMotion, domAnimation } from "motion/react";
import type { MediaMap } from "@/lib/media.server";
import { MediaProvider } from "./MediaProvider";

export function Providers({ media, children }: { media: MediaMap; children: ReactNode }) {
  return (
    <LazyMotion features={domAnimation} strict>
      <MediaProvider media={media}>{children}</MediaProvider>
    </LazyMotion>
  );
}
