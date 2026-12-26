"use client";

/**
 * <PageTransition> provider (DESIGN.md §2.5, U15) + Back/Forward scroll restoration (§2.4).
 * Cover (0.7s): orange #F65802 panel (z 70) then #0A0A0A (z 71) 0.08s later, each from
 * yPercent 100 + skewY 7° → 0 on expoInOut; the destination title rises on the dark panel
 * (h2, RevealText chars). Swap: router.push(href, {scroll:false}) → lenis.scrollTo(0,
 * immediate) → wait for usePathname() + one rAF → ScrollTrigger.refresh(). Reveal (0.7s): dark
 * → yPercent −100 + skewY −7°, orange 0.06s later; the new page's intro starts 0.35s in.
 * Hash links to home from a detail page scroll to the anchor before the reveal.
 * Back/Forward: no cover; scroll restored by hand (history.scrollRestoration = "manual",
 * sessionStorage "vg-scroll:<path>"), then a 0.3s fade-in. Reduced motion: 200ms crossfade.
 * To or from a project with a picture there is no cover: its picture itself carries the visitor over, see src/lib/passage.ts.
 * A page that is slow to come over the network shows <Dawn>: under the title, or over the empty page.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { gsap, ScrollTrigger, setRestoring } from "@/lib/gsap";
import { getScrollY, lockScroll, scrollToTarget, unlockScroll } from "@/lib/scroll";
import { resetIntro, setUI, startIntro } from "@/lib/store";
import { prefersReducedMotion } from "@/lib/hooks";
import { isPlus } from "@/lib/motion-tokens";
import { loading } from "@/lib/loading";
import { passage } from "@/lib/passage";
import { Dawn } from "@/components/ui/Dawn";
import { useMediaMap } from "@/components/providers/MediaProvider";
import { getProject } from "@/content/projects";
import { RevealText } from "./RevealText";

type Ctx = {
  /** Navigate with the cover → swap → reveal sequence. */
  navigate: (href: string, title?: string, from?: Element | null) => void;
};

const PageTransitionContext = createContext<Ctx>({
  navigate: (href) => {
    window.location.href = href;
  },
});

export function usePageTransition() {
  return useContext(PageTransitionContext);
}

/** A section can say which part must be on screen after a jump (the form): so far below its top. */
const landing = (hash: string) => {
  const land = hash ? document.querySelector<HTMLElement>(`${hash} [data-land]`) : null;
  return land ? Math.max(0, land.offsetTop - 96) : 0;
};
const norm = (p: string) => (p.length > 1 ? p.replace(/\/+$/, "") : p) || "/";

/** "Home" for "/", the project title for "/work/<slug>". */
export function titleForPath(pathname: string): string {
  const p = norm(pathname);
  if (p === "/") return "Home";
  const m = p.match(/^\/work\/([^/]+)$/);
  if (m) return getProject(m[1])?.title ?? "Work";
  return "Vinul Gajaman";
}

/** The project a path belongs to. */
export const slugOf = (path: string) => norm(path).match(/^\/work\/([^/]+)$/)?.[1];
export const pictureOf = (slug: string) => `work-${slug}-wide`;

/** Where the picture of this project comes to rest on the page that has just been opened: loaded, so that nothing blinks. */
async function berth(slug: string) {
  const el = document.querySelector<HTMLElement>(`[data-picture-of="${slug}"]`);
  const img = el?.querySelector("img");
  if (img) await Promise.race([img.decode().catch(() => undefined), new Promise((r) => setTimeout(r, 1200))]);
  return el;
}

const storeKey = (path: string) => `vg-scroll:${norm(path)}`;
function saveScroll(path: string) {
  try {
    sessionStorage.setItem(storeKey(path), String(Math.round(getScrollY())));
  } catch {
    /* storage unavailable */
  }
}
function readScroll(path: string): number {
  try {
    return Number(sessionStorage.getItem(storeKey(path)) ?? 0) || 0;
  } catch {
    return 0;
  }
}

/** Quicker than this, nobody needs to be told that a page is on its way. */
const SLOW_MS = 450;

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

export function PageTransitionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const media = useMediaMap();
  const orangeRef = useRef<HTMLDivElement>(null);
  const darkRef = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const waiter = useRef<(() => void) | null>(null);
  const popPending = useRef(false);
  const late = useRef(0);
  const lastPath = useRef(pathname);
  const [title, setTitle] = useState("");
  const [titleKey, setTitleKey] = useState(0);
  const [titleOn, setTitleOn] = useState(false);
  const [slow, setSlow] = useState(false);

  // Manual scroll restoration (§2.4).
  useEffect(() => {
    history.scrollRestoration = "manual";
    const onPop = () => {
      // Hash links fire popstate too. The page stays, so there is nothing to hide or restore.
      if (norm(window.location.pathname) === norm(lastPath.current)) return;
      saveScroll(lastPath.current);
      popPending.current = true;
      const main = document.getElementById("main");
      if (main) main.style.opacity = "0";
      clearTimeout(late.current);
      late.current = window.setTimeout(() => loading.start("page", { now: true }), SLOW_MS);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Route changed.
  useEffect(() => {
    lastPath.current = pathname;
    clearTimeout(late.current);
    loading.end("page");
    if (waiter.current) {
      const resolve = waiter.current;
      waiter.current = null;
      requestAnimationFrame(() => resolve());
      return;
    }
    if (popPending.current) {
      popPending.current = false;
      const main = document.getElementById("main");
      setRestoring(true);
      requestAnimationFrame(() => {
        ScrollTrigger.refresh();
        requestAnimationFrame(() => {
          scrollToTarget(readScroll(pathname), { immediate: true, force: true });
          ScrollTrigger.update();
          startIntro();
          if (main) {
            gsap.fromTo(
              main,
              { opacity: 0 },
              { opacity: 1, duration: 0.3, ease: "out", clearProps: "opacity" },
            );
          }
          requestAnimationFrame(() => setRestoring(false));
        });
      });
    }
  }, [pathname]);

  const navigate = useCallback(
    async (href: string, destTitle?: string, from?: Element | null) => {
      if (busy.current) return;
      const url = new URL(href, window.location.href);
      if (url.origin !== window.location.origin) {
        window.location.href = href;
        return;
      }
      const samePath = norm(url.pathname) === norm(window.location.pathname);
      if (samePath) {
        // A section can say which part must be on screen after a jump (the form, on phones).
        scrollToTarget(url.hash || 0, { offset: landing(url.hash) });
        return;
      }

      // To a project, or from one back to the list: its picture goes along.
      const carried = slugOf(url.pathname) ?? (norm(url.pathname) === "/work" ? slugOf(window.location.pathname) : undefined);
      const picture = carried && media[pictureOf(carried)]?.src;
      busy.current = true;
      saveScroll(window.location.pathname);
      const reduce = prefersReducedMotion() || !isPlus;
      const orange = orangeRef.current!;
      const dark = darkRef.current!;
      setUI({ transitioning: true });
      lockScroll("transition");

      const routeChanged = new Promise<void>((resolve) => {
        waiter.current = resolve;
      });
      const go = async () => {
        const id = window.setTimeout(() => setSlow(true), SLOW_MS);
        router.push(url.pathname + url.search, { scroll: false });
        await routeChanged;
        clearTimeout(id);
        setSlow(false);
      };

      if (reduce) {
        gsap.set(dark, { autoAlpha: 0, yPercent: 0, skewY: 0 });
        await gsap.to(dark, { autoAlpha: 1, duration: 0.2, ease: "out" });
        resetIntro();
        await go();
        scrollToTarget(url.hash || 0, { immediate: true, force: true });
        ScrollTrigger.refresh();
        startIntro();
        await gsap.to(dark, { autoAlpha: 0, duration: 0.2, ease: "out" });
      } else if (picture && (await passage.cover({ src: picture, from: from ?? document.querySelector(`[data-picture-of="${carried}"]`) }))) {
        resetIntro();
        await go();
        scrollToTarget(url.hash || 0, { immediate: true, force: true });
        await nextFrame();
        ScrollTrigger.refresh();
        const place = await berth(carried!);
        // Back in the list the picture lies somewhere below.
        if (place && !slugOf(url.pathname)) {
          const r = place.getBoundingClientRect();
          scrollToTarget(Math.max(0, r.top + getScrollY() - Math.max(90, (window.innerHeight - r.height) / 2)), { immediate: true, force: true });
          await nextFrame();
        }
        gsap.delayedCall(0.35, startIntro);
        await passage.settle(place);
      } else {
        setTitle(destTitle ?? titleForPath(url.pathname));
        setTitleKey((k) => k + 1);
        setTitleOn(false);
        gsap.set([orange, dark], { autoAlpha: 1, yPercent: 100, skewY: 7 });
        const cover = gsap
          .timeline()
          .to(orange, { yPercent: 0, skewY: 0, duration: 0.7, ease: "expoInOut" }, 0)
          .to(dark, { yPercent: 0, skewY: 0, duration: 0.7, ease: "expoInOut" }, 0.08)
          .call(() => setTitleOn(true), [], 0.4);
        await cover;
        resetIntro();
        await go();
        scrollToTarget(0, { immediate: true, force: true });
        if (url.hash) scrollToTarget(url.hash, { immediate: true, force: true, offset: landing(url.hash) });
        await nextFrame();
        ScrollTrigger.refresh();
        await gsap
          .timeline()
          .to(dark, { yPercent: -100, skewY: -7, duration: 0.7, ease: "expoInOut" }, 0)
          .to(orange, { yPercent: -100, skewY: -7, duration: 0.7, ease: "expoInOut" }, 0.06)
          .call(startIntro, [], 0.35);
        gsap.set([orange, dark], { autoAlpha: 0 });
        setTitleOn(false);
      }

      unlockScroll("transition");
      setUI({ transitioning: false });
      busy.current = false;
    },
    [router, media],
  );

  return (
    <PageTransitionContext.Provider value={{ navigate }}>
      {children}
      <div
        ref={orangeRef}
        aria-hidden
        className="pointer-events-none invisible fixed inset-0 z-[70] bg-accent"
      />
      <div
        ref={darkRef}
        aria-hidden
        className="pointer-events-none invisible fixed inset-0 z-[71] flex items-center justify-center bg-canvas-deep px-[var(--gutter)]"
      >
        {title && (
          <RevealText
            key={titleKey}
            as="p"
            mode="chars"
            trigger="manual"
            play={titleOn}
            className="type-h2 max-w-[1000px] text-center"
          >
            {title}
          </RevealText>
        )}
        {slow && <Dawn className="dawn-low" />}
      </div>
    </PageTransitionContext.Provider>
  );
}
