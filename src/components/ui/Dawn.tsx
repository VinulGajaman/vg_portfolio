"use client";

/**
 * <Dawn>: the site's loading sign. An ember sun rises out of the sea as far as the load has come, and its light
 * breaks on the water. Everything moves by transform and opacity only, so it stays smooth while the page is busy.
 * Reusable at any size: it fills the width of its parent; `--sun` (CSS) is the diameter. Without `progress` it breathes.
 */
import { useEffect, useRef } from "react";
import { cn } from "@/lib/cn";
import { creep } from "@/lib/journey-load";

/** Light on the water, from the horizon down: width (of the sun), distance (of the sun), thickness px, seconds. */
const GLINTS = [
  [0.98, 0.012, 1, 2.3],
  [0.9, 0.05, 1.5, 3.1],
  [0.97, 0.1, 2, 2.7],
  [0.74, 0.165, 2.5, 3.7],
  [0.84, 0.24, 3, 2.9],
  [0.56, 0.33, 3.5, 4.1],
  [0.66, 0.435, 4, 3.3],
  [0.38, 0.555, 4.5, 4.6],
  [0.46, 0.69, 5, 3.9],
  [0.2, 0.84, 5.5, 5.1],
] as const;

export function Dawn({ progress, className, label = "Loading" }: { progress?: () => number | null; className?: string; label?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const from = useRef(progress);
  useEffect(() => {
    from.current = progress;
  });

  useEffect(() => {
    const el = ref.current!;
    let shown = 0;
    let last = performance.now();
    const step = () => {
      const now = performance.now();
      const real = from.current?.() ?? null;
      el.toggleAttribute("data-free", real === null);
      if (real !== null) {
        shown = creep(shown, real, (now - last) / 1000);
        el.style.setProperty("--dawn", shown.toFixed(3));
        el.setAttribute("aria-valuenow", String(Math.round(shown * 100)));
      }
      last = now;
    };
    step();
    // The way between two values is a CSS transition: it goes on even while a script keeps the page busy.
    const id = window.setInterval(step, 160);
    return () => clearInterval(id);
  }, []);

  return (
    <div ref={ref} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} className={cn("dawn", className)}>
      <div className="dawn-sky">
        <i className="dawn-haze" />
        <div className="dawn-rise">
          <i className="dawn-glow" />
          <i className="dawn-sun" />
        </div>
      </div>
      <i className="dawn-line" />
      <div className="dawn-sea">
        {GLINTS.map(([w, y, h, s], i) => (
          <i
            key={i}
            style={{
              width: `calc(var(--sun) * ${w})`,
              top: `calc(var(--sun) * ${y})`,
              height: h,
              opacity: `calc((var(--dawn) * 1.6 - ${(i * 0.09).toFixed(2)}) * ${(1 - i * 0.075).toFixed(3)})`,
              animationDuration: `${s}s`,
              animationDelay: `${(-i * 0.83).toFixed(2)}s`,
            }}
          />
        ))}
      </div>
    </div>
  );
}
