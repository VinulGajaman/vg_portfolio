import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** One chapter: `screens` tall, with a pinned stage for the copy. The canvas behind it does the rest. */
export function Stage({ id, labelledBy, screens, children }: { id: string; labelledBy: string; screens: number; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={labelledBy} className="journey-section" style={{ ["--screens" as string]: screens }}>
      <div className="journey-stage">{children}</div>
    </section>
  );
}

/** A piece of copy, visible between two progress values of its section; `edge`: how much of it the fade takes. */
export function Beat({ from, to, edge = 0.03, className, children }: { from: number; to: number; edge?: number; className?: string; children: ReactNode }) {
  return (
    <div data-beat="" data-from={from} data-to={to} data-edge={edge} className={cn("journey-beat", className)}>
      {children}
    </div>
  );
}
