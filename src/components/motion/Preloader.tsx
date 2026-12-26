"use client";

/**
 * <Preloader>: counter splash (DESIGN.md §2.5 U1, revised per Vinul: counter only, on every load
 * and reload). The inline head script adds html.no-preloader only for reduced motion or the
 * `portvio` profile, so the panel never flashes in those cases.
 *
 * Layout: fixed #0A0A0A panel, z 80. Bottom-right a large Clash counter 000 → 100
 * (tabular, masked), with a full-width 1px #3C3C3C hairline along the bottom whose orange fill
 * tracks the same value. Nothing else on screen.
 * Count: the shown value is min(real progress, timed ramp). The ramp runs 0 → 100 over RAMP_S with
 * power2.inOut, so the count is always visible from 000 even when everything is cached; real
 * progress can only hold it back: fonts 8%, hero media [data-preload-media] 12%, and on pages with
 * the 3D journey its files, shaders and first pictures 80% (lib/journey-load). Enter opens a site
 * that is complete, however long that takes. Fonts and media are given up at MAX_MS; the 3D world
 * only if nothing at all has moved on for STUCK_S: it then goes on loading behind the hero.
 * At 100 the counter plays its outro (rises out of its mask, the line fades), then a simple "Enter"
 * button appears on its own: clicking it starts the background music (browsers only allow sound
 * after a user gesture), then the panels lift.
 * Exit (~1.3s): the counter rises out (yPercent −110, 0.6s mask) and the hairline fades; at .3s the
 * dark panel lifts on a constant 7° slant (left edge higher, 12.28vw = 100vw × tan 7°) over 0.9s
 * expoInOut, revealing an orange layer that follows 0.12s later; at .55s the hero intro starts.
 * Then scroll unlocks and ScrollTrigger refreshes. After a reload the page is already back at its old place when the panel lifts.
 */
import { useEffect, useRef, useState } from "react";
import { gsap, ScrollTrigger } from "@/lib/gsap";
import { isPlus } from "@/lib/motion-tokens";
import { lockScroll, unlockScroll } from "@/lib/scroll";
import { keepPlace, takePlace } from "@/lib/stay";
import { setUI, startIntro } from "@/lib/store";
import { creep, journeyLoad } from "@/lib/journey-load";
import { startMusic } from "@/components/ui/SoundToggle";
import { EnterButton } from "./EnterButton";

const RAMP_S = 1.8;
const HOLD_S = 0.25;
const MAX_MS = 4000;
const STUCK_S = 60;
const TAN7 = Math.tan((7 * Math.PI) / 180); // 0.1228

/** Clip polygon for a panel lifting on a 7° slant; p = 0 covers the screen, p = 1 is gone. */
function slant(p: number) {
  const W = document.documentElement.clientWidth;
  const H = window.innerHeight;
  const s = W * TAN7;
  const right = (1 - p) * (H + s);
  return `polygon(0px 0px, 100% 0px, 100% ${right}px, 0px ${right - s}px)`;
}

export function Preloader() {
  const [done, setDone] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const accentRef = useRef<HTMLDivElement>(null);
  const countRef = useRef<HTMLSpanElement>(null);
  const numRef = useRef<HTMLSpanElement>(null);
  const lineRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const enterRef = useRef<HTMLDivElement>(null);
  const enterFn = useRef<() => void>(() => {});
  const dotRef = useRef<HTMLSpanElement>(null);

  useEffect(() => keepPlace(), []);

  useEffect(() => {
    const html = document.documentElement;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !isPlus || html.classList.contains("no-preloader")) {
      html.classList.add("no-preloader");
      const t = window.setTimeout(() => {
        takePlace();
        startIntro();
      }, 300);
      const raf = requestAnimationFrame(() => setDone(true));
      return () => {
        window.clearTimeout(t);
        cancelAnimationFrame(raf);
      };
    }

    const root = rootRef.current!;
    const panel = panelRef.current!;
    const accent = accentRef.current!;
    const num = numRef.current!;
    const fill = fillRef.current!;
    setUI({ preloader: true });
    lockScroll("preloader");
    window.scrollTo(0, 0);

    let real = 0;
    /** Seconds since the 3D world last got any further. */
    let still = 0;
    let far = 0;
    const world = !!document.querySelector("[data-journey]");
    let crept = 0;
    let last = performance.now();
    const whole = () => {
      const now = performance.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (!world) return real;
      // The graphics driver has taken the world away and it is built again: the count goes back with it.
      if (journeyLoad.value < far) crept = still = 0;
      still = journeyLoad.value > far ? 0 : still + dt;
      far = journeyLoad.value;
      crept = creep(crept, still > STUCK_S ? 1 : far, dt);
      return real * 0.2 + crept * 80;
    };
    let fontsPart = 0;
    let mediaPart = 0;
    let exiting = false;
    let killed = false;
    const ramp = { v: 0 };
    let shown = 0;

    const render = () => {
      num.textContent = String(Math.round(shown)).padStart(3, "0");
      fill.style.transform = `scaleX(${shown / 100})`;
    };

    const exit = () => {
      if (exiting || killed) return;
      exiting = true;
      setUI({ waiting: false, leaving: true });
      const lift = { dark: 0, accent: 0 };
      const setClips = () => {
        panel.style.clipPath = slant(lift.dark);
        accent.style.clipPath = slant(lift.accent);
      };
      gsap
        .timeline({
          delay: 0.05,
          onComplete: () => {
            setUI({ preloader: false, leaving: false });
            unlockScroll("preloader");
            setDone(true);
          },
        })
        .call(setClips, [], 0)
        .to(enterRef.current, { autoAlpha: 0, scale: 0.94, duration: 0.4, ease: "out" }, 0)
        .to(lift, { dark: 1, duration: 0.9, ease: "expoInOut", onUpdate: setClips }, 0.2)
        .to(lift, { accent: 1, duration: 0.9, ease: "expoInOut", onUpdate: setClips }, 0.32)
        .call(startIntro, [], 0.45);
    };

    // At 100 the splash waits for "Enter": that click is the user gesture browsers need before
    // they allow sound, so the music starts exactly as the site is revealed.
    let armed = false;
    let outro: gsap.core.Timeline | null = null;
    const enter = () => {
      if (!armed || exiting) return;
      startMusic();
      exit();
    };
    enterFn.current = enter;
    const arm = () => {
      if (armed) return;
      armed = true;
      // Everything is measured while nobody sees it, not in the middle of the first animation.
      ScrollTrigger.refresh();
      takePlace();
      const box = enterRef.current;
      // 1. counter outro: the number rises out of its mask and the progress line fades
      // 2. then the Enter button appears on its own
      outro = gsap
        .timeline({ delay: HOLD_S })
        .to(countRef.current, { yPercent: -110, duration: 0.6, ease: "mask" }, 0)
        .to(lineRef.current, { autoAlpha: 0, duration: 0.35, ease: "out" }, 0)
        .call(() => {
          if (box) box.style.pointerEvents = "auto";
        })
        .fromTo(box, { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: 0.9, ease: "expo.out" }, 0.55)
        .call(() => {
          if (!exiting) setUI({ waiting: true });
        });
    };

    /** The world was lost while the button waited: the button goes, the count comes back. */
    const disarm = () => {
      armed = false;
      outro?.pause(0).kill();
      gsap.set(countRef.current, { yPercent: 0 });
      gsap.set(lineRef.current, { autoAlpha: 1 });
      gsap.set(enterRef.current, { autoAlpha: 0 });
      if (enterRef.current) enterRef.current.style.pointerEvents = "none";
      setUI({ waiting: false });
    };

    // Safety net: if anything hides the splash (display: none), never leave the hero waiting
    // behind it; skip straight to the site.
    const skip = () => {
      killed = true;
      gsap.ticker.remove(tick);
      setUI({ preloader: false });
      unlockScroll("preloader");
      startIntro();
      setDone(true);
    };

    // The glass on the hero is blurred less and less while the hero gets smaller, and browsers make a shader for each stretch of
    // that when it is first needed: 60 ms each, in the middle of scrolling. So a dot that nobody sees goes through all of them here.
    let turn = 0;
    const glass = () => {
      const dot = dotRef.current;
      if (!dot || shown < 5 || turn > 72) return;
      if (turn++ % 4) return;
      const blur = `blur(${(9.4 - turn * 0.045).toFixed(2)}px)`;
      dot.style.setProperty("-webkit-backdrop-filter", blur);
      dot.style.backdropFilter = blur;
    };

    // The shown value never runs ahead of real progress or of the timed ramp.
    const tick = () => {
      if (killed || exiting) return;
      if (!root.getClientRects().length) return skip();
      // The last stretch runs up quickly instead of jumping.
      const goal = Math.min(ramp.v, whole());
      if (armed && goal < 100) disarm();
      shown = Math.min(goal, shown + Math.max(1.2, (goal - shown) * 0.12));
      render();
      glass();
      if (shown >= 100) arm();
    };
    gsap.ticker.add(tick);
    const rampTween = gsap.to(ramp, { v: 100, duration: RAMP_S, ease: "power2.inOut", delay: 0.15 });
    const force = window.setTimeout(() => (real = 100), MAX_MS);

    const update = () => {
      real = Math.min(100, fontsPart + mediaPart);
    };
    document.fonts.ready.then(() => {
      fontsPart = 40;
      update();
    });
    const media = Array.from(document.querySelectorAll<HTMLElement>("[data-preload-media]"));
    if (!media.length) {
      mediaPart = 60;
      update();
    } else {
      let ready = 0;
      const one = () => {
        ready += 1;
        mediaPart = (60 * ready) / media.length;
        update();
      };
      media.forEach((el) => {
        if (el instanceof HTMLImageElement) el.decode().then(one, one);
        else if (el instanceof HTMLVideoElement) {
          if (el.readyState >= 3) one();
          else el.addEventListener("canplay", one, { once: true });
        } else one();
      });
    }

    return () => {
      killed = true;
      gsap.ticker.remove(tick);
      rampTween.kill();
      window.clearTimeout(force);
      setUI({ preloader: false, waiting: false, leaving: false });
      unlockScroll("preloader");
    };
  }, []);

  if (done) return null;

  return (
    <div ref={rootRef} className="preloader fixed inset-0 z-[80]">
      {/* Orange layer revealed under the lifting dark panel */}
      <div
        ref={accentRef}
        className="absolute inset-0 bg-accent"
        style={{ clipPath: "polygon(0px 0px, 100% 0px, 100% 100%, 0px 100%)" }}
      />
      <div
        ref={panelRef}
        className="absolute inset-0 overflow-hidden bg-canvas-deep"
        style={{ clipPath: "polygon(0px 0px, 100% 0px, 100% 100%, 0px 100%)" }}
      >
        {/* Enter gesture (appears at 100) */}
        <div className="absolute inset-0 grid place-items-center">
          <div ref={enterRef} className="invisible pointer-events-none opacity-0">
            <EnterButton onComplete={() => enterFn.current()} />
          </div>
        </div>

        <div aria-hidden className="absolute bottom-[18px] right-[var(--gutter)] overflow-hidden lg:bottom-[24px]">
          <span
            ref={countRef}
            className="tabular block font-display text-[clamp(72px,16vw,200px)] font-semibold leading-[0.85] tracking-[-0.02em] text-ink"
          >
            <span ref={numRef}>000</span>
          </span>
        </div>
        <div ref={lineRef} aria-hidden className="absolute inset-x-0 bottom-0 h-px bg-line">
          <div ref={fillRef} className="h-full w-full origin-left bg-accent" style={{ transform: "scaleX(0)" }} />
        </div>
        <span ref={dotRef} aria-hidden className="pointer-events-none absolute left-0 top-0 size-1 rounded-lg" />
      </div>
    </div>
  );
}
