"use client";

/** The full-screen form of <Dawn>, shown while anything is registered in lib/loading. Not the splash. */
import { useEffect, useState } from "react";
import { Dawn } from "@/components/ui/Dawn";
import { loading, useLoading } from "@/lib/loading";
import { lockScroll, unlockScroll } from "@/lib/scroll";

/** One wait may follow right on another. */
const HOLD_MS = 120;
const OUT_MS = 900;

export function LoadingScreen() {
  const state = useLoading();
  const [shown, setShown] = useState<"on" | "now" | "out" | null>(null);
  // Covered again while it was still leaving, or for the first time.
  if (state !== "off" && (shown === null || shown === "out")) setShown(state);

  useEffect(() => {
    if (state !== "off") {
      lockScroll("loading");
      return;
    }
    const lift = window.setTimeout(() => {
      unlockScroll("loading");
      setShown((s) => s && "out");
    }, HOLD_MS);
    const end = window.setTimeout(() => setShown(null), HOLD_MS + OUT_MS);
    return () => {
      clearTimeout(lift);
      clearTimeout(end);
    };
  }, [state]);

  if (!shown) return null;
  return (
    <div className="dawn-cover" data-state={shown}>
      {/* The last bit of the way up belongs to the moment it leaves. */}
      <Dawn progress={() => (loading.on ? loading.progress() : 1)} />
    </div>
  );
}
