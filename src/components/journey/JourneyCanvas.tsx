"use client";

/**
 * The 3D journey's canvas and its scroll clock. One fixed canvas sits between the sticky hero and
 * the sections; it only draws while a journey section is on screen. The copy is normal DOM
 * ([data-beat]) and is faded by the same scroll position, so the two can never drift apart.
 * The world itself outlives this component (world.ts): coming back from a project finds it ready.
 * Without WebGL 2, or with reduced motion, <html> gets `journey-off` and the page is a plain,
 * readable document.
 */
import { useEffect, useRef, useState } from "react";
import { gsap, isRestoring, ScrollTrigger } from "@/lib/gsap";
import { circle, ROUND, type Round } from "@/lib/circle";
import { getScrollY, lockScroll, scrollToTarget, unlockScroll } from "@/lib/scroll";
import { useReducedMotion } from "@/lib/hooks";
import { getUI, subscribeUI } from "@/lib/store";
import type { Engine } from "@/three/engine";
import { journeyLoad } from "@/lib/journey-load";
import { loading } from "@/lib/loading";
import { closeWorld, openWorld } from "./world";
import { dress, undress } from "@/three/staging";
import { fromStory, toStory } from "@/three/script";

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/** Comes back while the splash or the loading screen covers the page, or when the hero has made its entrance. */
let since = 0;
if (typeof window !== "undefined")
  subscribeUI(() => {
    const { introReady } = getUI();
    since = introReady ? since || performance.now() : 0;
  });
async function quiet() {
  for (;;) {
    const ui = getUI();
    if (ui.preloader ? !ui.leaving : !ui.transitioning && (loading.on || (since && performance.now() - since > 2600))) return;
    await new Promise((ok) => setTimeout(ok, 50));
  }
}

/** Graphics built into the processor, as in most laptops: a fraction of the speed of a real graphics card. */
function weak() {
  const gl = document.createElement("canvas").getContext("webgl2");
  if (!gl) return false;
  const ext = gl.getExtension("WEBGL_debug_renderer_info");
  const name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return /intel(?!.*\barc\b)|radeon(\(tm\))?( vega \d+)? graphics|swiftshader|llvmpipe|basic render/i.test(name);
}

/** Going round: how long the last picture of the world lies over the first one of the page, in seconds; and how long the page is held meanwhile. */
const OVER = { on: 0.95, back: 0.5 };
/** So near its end the page is at its end, and so far from it one stands after going back, in screens: the picture no longer changes there. */
const EDGE = 0.035;
const BEFORE = 0.08;

/** If the world has not got any further for so long, it will not come: the page is then a plain, readable one. An empty section is never shown. */
const STUCK_MS = 60000;

type Beat = { el: HTMLElement; id: string; fill: number[] | null; from: number; to: number; top: number; height: number; shown: number; edge: number; put: { "--fill"?: string; "--gone"?: string } };

export function JourneyCanvas() {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  /** Counts up when the graphics driver takes the context away (phones do, after switching apps). From the second time on the world is built lighter. */
  const [life, setLife] = useState(0);

  useEffect(() => {
    const host = ref.current;
    const html = document.documentElement;
    if (!host) return;
    if (reduce) {
      closeWorld();
      undress();
      journeyLoad.reach(1);
      html.classList.add("journey-off");
      ScrollTrigger.refresh();
      return () => html.classList.remove("journey-off");
    }
    let engine: Engine | null = null;
    let dead = false;
    let beats: Beat[] = [];
    let visible = false;
    /** What is written on a board in the world: it lies on it, however the lens sees it. */
    let sheet: { el: HTMLElement; put: string } | null = null;
    dress();
    const low = () => window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 810 || ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 4 || weak();
    const world = typeof WebGL2RenderingContext === "undefined" ? null : openWorld(() => (life > 1 || low() ? "low" : "high"), quiet);
    const canvas = world?.canvas;
    if (canvas) canvas.style.visibility = "hidden";

    const off = () => {
      // Nothing to wait for any more.
      journeyLoad.reach(1);
      undress();
      html.classList.add("journey-off");
      html.classList.remove("journey-ready");
      ScrollTrigger.refresh();
    };

    const measure = () => {
      beats = [...document.querySelectorAll<HTMLElement>("[data-beat]")].map((el) => {
        const s = el.closest("section")!;
        const r = s.getBoundingClientRect();
        const old = beats.find((b) => b.el === el);
        const fill = el.querySelector<HTMLElement>("[data-fill]")?.dataset.fill?.split(",").map(Number);
        const own = (html.classList.contains("flight") && el.dataset.flight) || (html.classList.contains("paper") && el.dataset.paper) || (html.classList.contains("drive") && el.dataset.drive) || (html.classList.contains("film") && el.dataset.film) || (html.classList.contains("seasons") && el.dataset.seasons);
        // Places in screens from where the section comes in; its height does not matter then.
        const sc = el.dataset.screens?.split(",").map((v) => (Number(v) * window.innerHeight) / (r.height + window.innerHeight));
        const [from, to, edge] = sc ? sc : own ? own.split(",").map(Number) : [Number(el.dataset.from), Number(el.dataset.to), Number(el.dataset.edge)];
        return { el, id: s.id, fill: (sc ? fill?.map((v) => (v * window.innerHeight) / (r.height + window.innerHeight)) : fill) ?? null, from, to, top: r.top + window.scrollY, height: r.height, shown: old?.shown ?? -1, edge, put: old?.put ?? {} };
      });
      // While the page is being left, the section can be gone already.
      const last = circle.on ? document.getElementById("contact") : null;
      const credits = last?.querySelector("[data-credits]");
      const tail = last?.querySelector("[data-tail]");
      if (last && credits && tail) {
        const r = last.getBoundingClientRect();
        const at = (el: Element) => (el.getBoundingClientRect().top - r.top) / window.innerHeight;
        circle.credits = at(credits) - 0.1;
        circle.tail = at(tail) + 0.35;
        circle.view = { x: window.innerWidth, y: canvas?.clientHeight || window.innerHeight, hero: document.getElementById("hero")?.offsetHeight || window.innerHeight };
        circle.end = r.height / window.innerHeight;
        const el = last.querySelector<HTMLElement>("[data-sheet]");
        sheet = el && { el, put: sheet?.el === el ? sheet.put : "" };
        if (el) {
          // Where it lies by itself, whatever moves it just now.
          let [x, y] = [0, 0];
          for (let o: HTMLElement | null = el; o && !o.classList.contains("journey-stage"); o = o.offsetParent as HTMLElement | null) [x, y] = [x + o.offsetLeft, y + o.offsetTop];
          circle.form = { x, y, w: el.offsetWidth, h: el.offsetHeight };
        }
      }
      engine?.measure();
    };

    /** The page is a circle: its last picture is its first one. While it goes round, the last picture of the world lies over the page and goes away. */
    let round: { way: Round; at: number; y: number; jumped: boolean } | null = null;
    /** Only whoever has come round once can go back the other way. */
    let came = false;
    const bottom = () => ScrollTrigger.maxScroll(window);
    const settle = () => {
      ScrollTrigger.update();
      // What follows the scroll slowly has arrived at once.
      for (const t of ScrollTrigger.getAll()) t.getTween?.()?.progress(1);
    };
    const go = (way: Round) => {
      round = { way, at: performance.now(), y: way === "on" ? getScrollY() : bottom() - BEFORE * window.innerHeight, jumped: way === "on" };
      came = true;
      lockScroll("circle");
      window.dispatchEvent(new CustomEvent<Round>(ROUND, { detail: way }));
      if (canvas) canvas.style.transition = "none";
      if (way === "on") {
        scrollToTarget(0, { immediate: true, force: true });
        settle();
      }
    };
    /** Returns the place that the world shows meanwhile, or null. */
    const goRound = (y: number) => {
      if (!circle.on || !engine) return null;
      if (!round) {
        if (y < bottom() - EDGE * window.innerHeight || y < window.innerHeight * 4) return null;
        go("on");
      }
      const o = round!;
      const s = (performance.now() - o.at) / 1000;
      const k = s / OVER[o.way];
      // A finger that is still pushing: both pictures have to stay where they are.
      if (o.way === "on" && y > 0) scrollToTarget(0, { immediate: true, force: true });
      if (k < 1) {
        if (canvas) canvas.style.opacity = (o.way === "on" ? 1 - smooth((k - 0.12) / 0.88) : smooth(k)).toFixed(3);
        return o.y;
      }
      if (!o.jumped) {
        // Everything is covered: now the page may be at its end.
        o.jumped = true;
        if (canvas) canvas.style.opacity = "1";
        scrollToTarget(o.y, { immediate: true, force: true });
        settle();
      }
      round = null;
      unlockScroll("circle");
      if (o.way === "on") {
        // Off the screen first, then ready for the next time.
        engine.render(getScrollY(), 1 / 60);
        visible = false;
        if (canvas) canvas.style.visibility = "hidden";
      }
      if (canvas) canvas.style.opacity = "";
      requestAnimationFrame(() => canvas && (canvas.style.transition = ""));
      return null;
    };
    const backwards = () => circle.on && came && !round && engine && getScrollY() < 1 && !getUI().menuOpen && !getUI().transitioning;
    const onWheel = (e: WheelEvent) => {
      if (e.deltaY < -3 && !e.ctrlKey && backwards()) go("back");
    };
    let pulled = 0;
    const onTouchStart = (e: TouchEvent) => (pulled = e.touches[0].clientY);
    const onPull = (e: TouchEvent) => {
      if (backwards() && e.touches[0].clientY - pulled > 26) go("back");
    };

    // Only what has changed: every write makes the browser look at all the letters again.
    const put = (b: Beat, name: "--fill" | "--gone", k: number) => {
      const v = Math.min(1, Math.max(0, k)).toFixed(3);
      if (b.put[name] === v) return;
      b.put[name] = v;
      b.el.style.setProperty(name, v);
    };
    const text = (y: number) => {
      const vh = window.innerHeight;
      for (const b of beats) {
        const p = toStory(b.id, (y + vh - b.top) / (b.height + vh));
        // Words that light up one after the other as the page moves.
        if (b.fill && p > b.from - 0.1 && p < b.to + 0.1) put(b, "--fill", (p - b.fill[0]) / (b.fill[1] - b.fill[0]));
        // The third and fourth number: while they leave again.
        if (b.fill?.[3] && p > b.from - 0.1 && p < b.to + 0.1) put(b, "--gone", (p - b.fill[2]) / (b.fill[3] - b.fill[2]));
        const o = smooth((p - b.from) / b.edge) * smooth((b.to - p) / b.edge);
        if (Math.abs(o - b.shown) < 0.002 && (o > 0) === (b.shown > 0)) continue;
        b.shown = o;
        b.el.style.opacity = o.toFixed(3);
        if (b.el.dataset.still === undefined) b.el.style.transform = `translate3d(0,${((p < (b.from + b.to) / 2 ? 1 : -1) * (1 - o) * 28).toFixed(1)}px,0)`;
        b.el.style.visibility = o > 0.004 ? "visible" : "hidden";
        b.el.style.pointerEvents = o > 0.6 ? "auto" : "none";
      }
    };

    const own = (t: EventTarget | null) => t instanceof Element && !!t.closest("a,button,input,textarea,label,nav,header,footer,[role=dialog]");
    // Links that lie in the world itself: the pointer shows them, a click or a tap opens the one in the copy they stand for.
    let mouse: { x: number; y: number; on: EventTarget | null } | null = null;
    let tap: { x: number; y: number; at: number } | null = null;
    const linkAt = (x: number, y: number) => {
      const o = visible ? engine?.over(x, y) : null;
      return o ? (document.querySelectorAll<HTMLElement>(`#${o.id} [data-world]`)[o.i] ?? null) : null;
    };
    const hover = () => {
      const world = !!mouse && visible && !own(mouse.on);
      const grip = world ? engine?.grip() : null;
      // Drawn along while it is held; else a link comes first.
      const on = world && !(grip && engine?.pointer.down && Math.abs(engine.pointer.drag) > 0.04) && linkAt(mouse!.x, mouse!.y) ? "link" : (grip ?? undefined);
      if (on === html.dataset.cursor) return;
      if (on) html.dataset.cursor = on;
      else delete html.dataset.cursor;
      mouse?.on?.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" }));
    };

    const born = performance.now();
    let covered = 0;
    let still = 0;
    let far = 0;
    let drawn = 0;
    const tick = (_: number, ms: number) => {
      const over = goRound(getScrollY());
      const y = getScrollY();
      text(y);
      const on = engine ? engine.render(over ?? y, ms / 1000) : false;
      if (sheet && sheet.put !== circle.sheet) {
        sheet.put = circle.sheet;
        sheet.el.style.transform = sheet.put;
      }
      if (on !== visible) {
        visible = on;
        if (canvas) canvas.style.visibility = on ? "visible" : "hidden";
      }
      hover();
      if (!engine && covered) {
        still = journeyLoad.value > far ? 0 : still + Math.min(ms, 100);
        far = journeyLoad.value;
        if (still > STUCK_MS && !html.classList.contains("journey-off")) off();
      }
      // Whoever is quicker than the 3D world sees how far it is, never an empty page.
      if (engine ? ++drawn > 3 : html.classList.contains("journey-off") || y < window.innerHeight * 0.6) {
        // Whoever comes down again before it is ready waits again.
        if (covered) loading.end("journey");
        covered = 0;
      } else if (!engine && !covered && !isRestoring() && !getUI().preloader) {
        covered = performance.now();
        // Coming back to this very place: there is nothing to see before it, so it covers at once.
        loading.start("journey", { progress: () => journeyLoad.value, now: covered - born < 1500 });
      }
    };

    // Keyboard focus into copy that is faded out: bring its moment on screen.
    const onFocus = (e: FocusEvent) => {
      const b = beats.find((k) => k.el.contains(e.target as Node));
      if (b && b.shown < 0.5) window.scrollTo(0, fromStory(b.id, (b.from + b.to) / 2) * (b.height + window.innerHeight) - window.innerHeight + b.top);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "mouse") mouse = { x: e.clientX, y: e.clientY, on: e.target };
      engine?.movePointer(e.clientX, e.clientY);
    };
    // Pressing the world: crack, scan, grab. A finger that moves at once is a scroll and stays one.
    let wait = 0;
    let start0: [number, number] | null = null;
    let gripped = false;
    const onDown = (e: PointerEvent) => {
      if (!engine || !visible || own(e.target) || (e.pointerType === "mouse" && e.button !== 0)) return;
      const touch = e.pointerType !== "mouse";
      tap = { x: e.clientX, y: e.clientY, at: e.timeStamp };
      if (!touch) {
        gripped = engine.press(e.clientX, e.clientY, false);
        // No text selection while dragging a stone around.
        if (gripped) html.style.userSelect = "none";
        return;
      }
      start0 = [e.clientX, e.clientY];
      wait = window.setTimeout(() => {
        wait = 0;
        gripped = engine?.press(e.clientX, e.clientY, true) ?? false;
      }, 140);
    };
    const onDrag = (e: PointerEvent) => {
      if (!wait || !start0) return;
      const dx = Math.abs(e.clientX - start0[0]);
      const dy = Math.abs(e.clientY - start0[1]);
      if (Math.hypot(dx, dy) < 9) return;
      clearTimeout(wait);
      wait = 0;
      // Up or down is a scroll. Sideways belongs to the world, in every chapter.
      if (dx > dy * 1.2 && engine) {
        engine.steer(e.clientX, e.clientY);
        gripped = true;
      }
    };
    const onUp = (e: PointerEvent) => {
      if (wait) {
        // A quick tap still counts as a hit.
        clearTimeout(wait);
        wait = 0;
        if (e.type === "pointerup") engine?.press(e.clientX, e.clientY, true);
      }
      gripped = false;
      html.style.userSelect = "";
      engine?.release();
      if (e.type === "pointerup" && tap && e.timeStamp - tap.at < 450 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 10)
        linkAt(e.clientX, e.clientY)?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey }));
      tap = null;
    };
    const onTouchMove = (e: TouchEvent) => {
      if ((gripped || round) && e.cancelable) e.preventDefault();
    };
    const onMenu = (e: Event) => {
      if (gripped) e.preventDefault();
    };
    const onSize = () => {
      engine?.resize();
      measure();
    };
    // The window and the page tell of the same change: once for both.
    let sized = 0;
    const onSized = () => {
      sized ||= requestAnimationFrame(() => {
        sized = 0;
        onSize();
      });
    };
    const onLost = () => {
      engine = null;
      // Build the world again on a fresh canvas. If it keeps happening, stay with the plain page.
      if (life < 4) setLife(life + 1);
      else off();
    };

    const show = (e: Engine) => {
      engine = e;
      html.classList.add("journey-ready");
      onSize();
    };
    // Already there: shown from the first frame on, without fading in.
    if (world?.engine) show(world.engine);
    if (canvas) host.appendChild(canvas);
    measure();
    gsap.ticker.add(tick);
    ScrollTrigger.addEventListener("refresh", measure);
    window.addEventListener("resize", onSized);
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointermove", onDrag, { passive: true });
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("contextmenu", onMenu);
    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onPull, { passive: true });
    document.addEventListener("focusin", onFocus);
    canvas?.addEventListener("webglcontextlost", onLost);
    const ro = new ResizeObserver(onSized);
    ro.observe(document.body);

    if (!world) off();
    else if (!engine)
      world.ready.then(
        (e) => {
          if (!dead && !html.classList.contains("journey-off")) show(e);
        },
        (err) => {
          if (dead) return;
          console.error("3D journey could not start", err);
          off();
        },
      );

    return () => {
      dead = true;
      loading.end("journey");
      gsap.ticker.remove(tick);
      ro.disconnect();
      ScrollTrigger.removeEventListener("refresh", measure);
      cancelAnimationFrame(sized);
      window.removeEventListener("resize", onSized);
      window.removeEventListener("pointermove", onMove);
      clearTimeout(wait);
      html.style.userSelect = "";
      window.removeEventListener("pointermove", onDrag);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("contextmenu", onMenu);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onPull);
      unlockScroll("circle");
      document.removeEventListener("focusin", onFocus);
      canvas?.removeEventListener("webglcontextlost", onLost);
      canvas?.remove();
      html.classList.remove("journey-ready", "journey-off");
      delete html.dataset.cursor;
      beats.forEach((b) => b.el.removeAttribute("style"));
    };
  }, [reduce, life]);

  return <div ref={ref} data-journey className="contents" />;
}
