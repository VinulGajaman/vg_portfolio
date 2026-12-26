"use client";

/**
 * After a reload the visitor stands where they stood. The place is kept as "so many screens into this section", because
 * a place in points is another one as soon as the window or a section has another height. An address with #section opens there.
 */
import { ScrollTrigger, setRestoring } from "./gsap";
import { getScrollY, scrollToTarget } from "./scroll";

const key = () => `vg-stay:${window.location.pathname.replace(/\/+$/, "") || "/"}`;
const topOf = (el: Element) => el.getBoundingClientRect().top + window.scrollY;
/** The hero is sticky: it says that it is always at the top of the screen. */
const sections = () => [...document.querySelectorAll<HTMLElement>("main section[id]:not(#hero)")];

export function keepPlace() {
  const keep = () => {
    const y = getScrollY();
    const on = sections().findLast((s) => topOf(s) <= y + 1);
    try {
      sessionStorage.setItem(key(), JSON.stringify({ id: on?.id, k: (y - (on ? topOf(on) : 0)) / window.innerHeight }));
    } catch {
      /* storage unavailable */
    }
  };
  window.addEventListener("pagehide", keep);
  return () => window.removeEventListener("pagehide", keep);
}

/** Goes back there at once. When the page has its full length, and while something still covers it. */
export function takePlace() {
  // After a measuring, SmoothScroll first puts the page where it was before that.
  requestAnimationFrame(() => requestAnimationFrame(go));
}

function go() {
  const how = (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type;
  let y = 0;
  try {
    const kept = how === "reload" || how === "back_forward" ? (JSON.parse(sessionStorage.getItem(key()) ?? "null") as { id?: string; k: number } | null) : null;
    const el = document.getElementById(kept ? (kept.id ?? "") : decodeURIComponent(window.location.hash.slice(1)));
    if (kept) y = (el ? topOf(el) : 0) + kept.k * window.innerHeight;
    else if (el && el.id !== "hero") y = topOf(el);
  } catch {
    /* storage unavailable, or an address that is not one */
  }
  if (!(y > 1)) return;
  // The very end of the page is its beginning: not quite there.
  y = Math.min(y, ScrollTrigger.maxScroll(window) - window.innerHeight * 0.08);
  setRestoring(true);
  scrollToTarget(y, { immediate: true, force: true });
  ScrollTrigger.update();
  requestAnimationFrame(() => setRestoring(false));
}
