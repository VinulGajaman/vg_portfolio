import { Fragment, type ReactNode } from "react";
import { cn } from "@/lib/cn";

/** One chapter: `screens` tall, with a pinned stage for the copy. The canvas behind it does the rest. */
export function Stage({ id, labelledBy, screens, children }: { id: string; labelledBy: string; screens: number; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={labelledBy} className="journey-section" style={{ ["--screens" as string]: screens }}>
      <div className="journey-stage">{children}</div>
    </section>
  );
}

/** A piece of copy, visible between two progress values of its section; `edge`: how much of it the fade takes; `flight`, `paper`, `drive`, `film`, `seasons`: the same three for those films. */
export function Beat({ from, to, edge = 0.03, flight, paper, drive, film, seasons, className, children }: { from: number; to: number; edge?: number; flight?: string; paper?: string; drive?: string; film?: string; seasons?: string; className?: string; children: ReactNode }) {
  return (
    <div data-beat="" data-from={from} data-to={to} data-edge={edge} data-flight={flight} data-paper={paper} data-drive={drive} data-film={film} data-seasons={seasons} className={cn("journey-beat", className)}>
      {children}
    </div>
  );
}

/** Every letter on its own: how it comes and goes is the season's business (globals.css). */
export const Letters = ({ text }: { text: string }) => {
  let i = 0;
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden className="letters" style={{ ["--n" as string]: text.length }}>
        {text.split(" ").map((w, k) => (
          <Fragment key={k}>
            {k > 0 && " "}
            <span className="whitespace-nowrap">
              {[...w].map((c, j) => (
                <span key={j} className="letter" style={{ ["--i" as string]: i++ }}>
                  {c}
                </span>
              ))}
            </span>
          </Fragment>
        ))}
      </span>
    </>
  );
};
