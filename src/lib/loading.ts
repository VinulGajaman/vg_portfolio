"use client";

/**
 * One loading screen for the whole site (<LoadingScreen>, mounted once in the layout).
 * Whoever makes the visitor wait calls loading.start("name", progress?) and loading.end("name").
 * `progress` gives 0…1; without it the light just breathes. For a wait inside a page, use <Dawn>.
 */
import { useSyncExternalStore } from "react";

type Wait = {
  progress?: () => number;
  /** Covers at once instead of fading in: for a page that has nothing to show yet. */
  now?: boolean;
};

const waits = new Map<string, Wait>();
const listeners = new Set<() => void>();
let state: "off" | "on" | "now" = "off";

function tell() {
  const next = !waits.size ? "off" : state !== "off" ? state : [...waits.values()].some((w) => w.now) ? "now" : "on";
  if (next === state) return;
  state = next;
  listeners.forEach((l) => l());
}

export const loading = {
  start(name: string, wait: Wait = {}) {
    waits.set(name, wait);
    tell();
  },
  end(name: string) {
    if (waits.delete(name)) tell();
  },
  get on() {
    return state !== "off";
  },
  /** The slowest of the waits that know how far they are. */
  progress(): number | null {
    const known = [...waits.values()].flatMap((w) => (w.progress ? [w.progress()] : []));
    return known.length ? Math.min(...known) : null;
  },
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export function useLoading() {
  return useSyncExternalStore(subscribe, () => state, () => "off" as const);
}
