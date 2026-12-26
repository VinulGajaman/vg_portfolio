"use client";

/**
 * The switch for the music (`lib/music.ts` plays and mixes it).
 *   - One music for the whole site (module singleton).
 *   - Browsers block sound until the visitor interacts, so it starts with the splash "Enter", or with the
 *     first click / tap / key press anywhere (unless the visitor turned it off).
 *   - The choice is remembered (localStorage "vg-sound": "on" | "off").
 *   - Pauses while the tab is hidden, resumes when visible again.
 *   - The toggle only renders once the file is known to exist.
 * Toggle: four bars that dance while playing and settle to a flat line when muted.
 */
import { useEffect, useSyncExternalStore } from "react";
import { cn } from "@/lib/cn";
import { halt, load, start, stop } from "@/lib/music";

type State = { ready: boolean; playing: boolean };
let state: State = { ready: false, playing: false };
const subs = new Set<() => void>();
const emit = (next: Partial<State>) => {
  state = { ...state, ...next };
  subs.forEach((f) => f());
};

let wantOn = true; // the visitor's choice
let booted = false;

const pref = {
  get: () => {
    try {
      return localStorage.getItem("vg-sound");
    } catch {
      return null;
    }
  },
  set: (v: "on" | "off") => {
    try {
      localStorage.setItem("vg-sound", v);
    } catch {
      /* private mode */
    }
  },
};

function play() {
  start().then(
    () => emit({ ready: true, playing: true }),
    () => {
      /* blocked until the first interaction; the unlock listeners retry */
    },
  );
}

function boot() {
  if (booted || typeof window === "undefined") return;
  booted = true;
  wantOn = pref.get() !== "off";
  load(
    () => emit({ ready: true }),
    () => emit({ ready: false }),
  );

  // First interaction unlocks audio in every browser.
  const unlock = () => {
    if (wantOn && !state.playing) play();
    if (state.playing || !wantOn) {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      window.removeEventListener("touchend", unlock);
    }
  };
  window.addEventListener("pointerdown", unlock);
  window.addEventListener("keydown", unlock);
  window.addEventListener("touchend", unlock);

  document.addEventListener("visibilitychange", () => {
    if (!wantOn || !state.playing) return;
    if (document.hidden) halt();
    else start().catch(() => {});
  });
}

/** Called from the splash "Enter" click: that click is the user gesture browsers require. */
export function startMusic() {
  boot();
  if (wantOn) play();
}

function toggle() {
  if (state.playing) {
    wantOn = false;
    emit({ playing: false });
    stop();
    pref.set("off");
  } else {
    wantOn = true;
    pref.set("on");
    play();
  }
}

export function SoundToggle({ className }: { className?: string }) {
  const s = useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => state,
    () => state,
  );
  useEffect(boot, []);

  if (!s.ready) return null;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        toggle();
      }}
      aria-pressed={s.playing}
      aria-label={s.playing ? "Turn background music off" : "Turn background music on"}
      className={cn("pressable group grid size-10 place-items-center text-current", className)}
    >
      <span aria-hidden className="flex h-4 items-end gap-[3px]">
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            className={cn(
              "w-[2px] origin-bottom rounded-full bg-current transition-[height] duration-500",
              s.playing ? "h-4 animate-[eq_1s_ease-in-out_infinite_alternate]" : "h-[2px]",
            )}
            style={s.playing ? { animationDelay: `${[-0.2, -0.6, -0.1, -0.45][i]}s` } : undefined}
          />
        ))}
      </span>
    </button>
  );
}
