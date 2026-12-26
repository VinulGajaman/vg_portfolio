"use client";

/**
 * Every project that has a picture, whole and large, two and two between wide ones, and the ones without a picture as a list
 * of names. The words at the top sort them; what stays glides to its new place. Under the mouse a picture leans towards it
 * and the others step back.
 */
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Flip } from "gsap/Flip";
import { gsap, scheduleRefresh } from "@/lib/gsap";
import { prefersReducedMotion } from "@/lib/hooks";
import { TransitionLink } from "@/components/motion/TransitionLink";
import { cn } from "@/lib/cn";

gsap.registerPlugin(Flip);

export type Item = { slug: string; title: string; kind: string; year: string; description: string; picture: ReactNode | null };

/** How wide each one is, of twelve: a wide one, then two pairs. */
const RHYTHM = [12, 7, 5, 5, 7];
const spans = (n: number) =>
  Array.from({ length: n }, (_, i) => {
    const at = i % 5;
    // Nobody stands alone in a row for two.
    return (at === 1 || at === 3) && i === n - 1 ? 12 : RHYTHM[at];
  });

const lean = (e: PointerEvent<HTMLElement>) => {
  if (e.pointerType !== "mouse") return;
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--x", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
  e.currentTarget.style.setProperty("--y", ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
};
const rest = (e: PointerEvent<HTMLElement>) => {
  e.currentTarget.style.setProperty("--x", "0");
  e.currentTarget.style.setProperty("--y", "0");
};

export function Works({ items, words, title }: { items: Item[]; words: { everything: string; plural: Record<string, string>; more: string }; title: ReactNode }) {
  const [kind, setKind] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const kinds = Object.keys(words.plural).filter((k) => items.some((i) => i.kind === k));
  const shown = items.filter((i) => !kind || i.kind === kind);
  const tiles = shown.filter((i) => i.picture);
  const names = shown.filter((i) => !i.picture);
  const wide = spans(tiles.length);

  // Each picture opens when it comes into sight.
  useEffect(() => {
    const io = new IntersectionObserver(
      (all) => {
        for (const e of all) {
          if (!e.isIntersecting) continue;
          e.target.classList.add("seen");
          io.unobserve(e.target);
        }
      },
      { rootMargin: "0px 0px -12% 0px" },
    );
    root.current?.querySelectorAll(".work-tile:not(.seen), .work-name:not(.seen)").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [kind]);

  const sort = (k: string | null) => {
    if (k === kind || !root.current) return;
    if (prefersReducedMotion()) return setKind(k);
    const state = Flip.getState(root.current.querySelectorAll(".work-tile, .work-name"));
    flushSync(() => setKind(k));
    Flip.from(state, {
      targets: root.current.querySelectorAll(".work-tile, .work-name"),
      duration: 0.9,
      ease: "expo.inOut",
      scale: true,
      onEnter: (els) => gsap.fromTo(els, { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.7, delay: 0.35, ease: "expo.out", clearProps: "opacity,transform" }),
      onComplete: scheduleRefresh,
    });
  };

  return (
    <div ref={root}>
      <header className="work-head">
        {title}
        <div role="group" aria-label="Show" className="work-sort">
          {[null, ...kinds].map((k) => (
            <button key={k ?? "all"} type="button" aria-pressed={k === kind} onClick={() => sort(k)}>
              {k ? words.plural[k] : words.everything}
              <sup>{k ? items.filter((i) => i.kind === k).length : items.length}</sup>
            </button>
          ))}
        </div>
      </header>

      <div className="work-grid">
        {tiles.map((p, i) => (
          <TransitionLink
            key={p.slug}
            href={`/work/${p.slug}/`}
            data-flip-id={p.slug}
            className="work-tile"
            style={{ ["--span" as string]: wide[i] }}
            onPointerMove={lean}
            onPointerLeave={rest}
          >
            <span className="work-frame" data-picture-of={p.slug}>
              {p.picture}
            </span>
            <span className="work-cap">
              <span className="work-title">{p.title}</span>
              <span className="work-kind">
                {p.kind}, {p.year}
              </span>
              <span className="work-text">{p.description}</span>
            </span>
          </TransitionLink>
        ))}
      </div>

      {names.length > 0 && (
        <section aria-labelledby="work-more" className={cn("work-names", !tiles.length && "work-names--alone")}>
          <h2 id="work-more">{words.more}</h2>
          <ul>
            {names.map((p) => (
              <li key={p.slug}>
                <TransitionLink href={`/work/${p.slug}/`} data-flip-id={p.slug} className="work-name">
                  <span className="work-title">{p.title}</span>
                  <span className="work-text">{p.description}</span>
                  <span className="work-kind">
                    {p.kind}, {p.year}
                  </span>
                </TransitionLink>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
