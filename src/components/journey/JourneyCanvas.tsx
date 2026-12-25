"use client";

/**
 * The 3D journey's canvas and its scroll clock. One fixed canvas sits between the sticky hero and
 * the sections; it only draws while a journey section is on screen. The copy is normal DOM
 * ([data-beat]) and is faded by the same scroll position, so the two can never drift apart.
 * Without WebGL 2, or with reduced motion, <html> gets `journey-off` and the page is a plain,
 * readable document.
 */
import { useEffect, useRef, useState } from "react";
import { gsap, ScrollTrigger } from "@/lib/gsap";
import { getScrollY } from "@/lib/scroll";
import { useReducedMotion } from "@/lib/hooks";
import { getUI, subscribeUI } from "@/lib/store";
import type { Engine } from "@/three/engine";
import { journeyLoad } from "@/lib/journey-load";
import { fromStory, toStory } from "@/three/script";

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/** Comes back while the splash covers the page, or when it is over and the hero has made its entrance. */
let since = 0;
if (typeof window !== "undefined")
  subscribeUI(() => {
    const { introReady } = getUI();
    since = introReady ? since || performance.now() : 0;
  });
async function quiet() {
  for (;;) {
    const ui = getUI();
    if (ui.preloader ? !ui.leaving : !ui.transitioning && since && performance.now() - since > 2600) return;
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

type Beat = { el: HTMLElement; id: string; fill: [number, number] | null; from: number; to: number; top: number; height: number; shown: number; edge: number };

export function JourneyCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);
  const waitRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  /** Counts up when the graphics driver takes the context away (phones do, after switching apps). */
  const [life, setLife] = useState(0);

  useEffect(() => {
    const canvas = ref.current;
    const html = document.documentElement;
    if (!canvas) return;
    if (reduce) {
      journeyLoad.reach(1);
      html.classList.add("journey-off");
      ScrollTrigger.refresh();
      return () => html.classList.remove("journey-off");
    }
    let engine: Engine | null = null;
    let dead = false;
    let beats: Beat[] = [];
    let visible = false;

    const off = () => {
      // Nothing to wait for any more.
      journeyLoad.reach(1);
      html.classList.add("journey-off");
      html.classList.remove("journey-ready");
      ScrollTrigger.refresh();
    };

    const measure = () => {
      beats = [...document.querySelectorAll<HTMLElement>("[data-beat]")].map((el) => {
        const s = el.closest("section")!;
        const r = s.getBoundingClientRect();
        const old = beats.find((b) => b.el === el);
        const fill = el.querySelector<HTMLElement>("[data-fill]")?.dataset.fill?.split(",").map(Number) as [number, number] | undefined;
        const own = (html.classList.contains("flight") && el.dataset.flight) || (html.classList.contains("paper") && el.dataset.paper) || (html.classList.contains("drive") && el.dataset.drive) || (html.classList.contains("film") && el.dataset.film);
        const [from, to, edge] = own ? own.split(",").map(Number) : [Number(el.dataset.from), Number(el.dataset.to), Number(el.dataset.edge)];
        return { el, id: s.id, fill: fill ?? null, from, to, top: r.top + window.scrollY, height: r.height, shown: old?.shown ?? -1, edge };
      });
      engine?.measure();
    };

    const text = (y: number) => {
      const vh = window.innerHeight;
      for (const b of beats) {
        const p = toStory(b.id, (y + vh - b.top) / (b.height + vh));
        // Words that light up one after the other as the page moves.
        if (b.fill && p > b.from - 0.1 && p < b.to + 0.1) b.el.style.setProperty("--fill", Math.min(1, Math.max(0, (p - b.fill[0]) / (b.fill[1] - b.fill[0]))).toFixed(3));
        const o = smooth((p - b.from) / b.edge) * smooth((b.to - p) / b.edge);
        if (Math.abs(o - b.shown) < 0.002 && (o > 0) === (b.shown > 0)) continue;
        b.shown = o;
        b.el.style.opacity = o.toFixed(3);
        b.el.style.transform = `translate3d(0,${((p < (b.from + b.to) / 2 ? 1 : -1) * (1 - o) * 28).toFixed(1)}px,0)`;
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
      const on = !!mouse && !own(mouse.on) && !!linkAt(mouse.x, mouse.y);
      if (on === (html.dataset.cursor === "link")) return;
      if (on) html.dataset.cursor = "link";
      else delete html.dataset.cursor;
      mouse?.on?.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" }));
    };

    const tick = (_: number, ms: number) => {
      const y = getScrollY();
      text(y);
      const on = engine ? engine.render(y, ms / 1000) : false;
      if (on !== visible) {
        visible = on;
        canvas.style.visibility = on ? "visible" : "hidden";
      }
      hover();
      // Whoever is quicker than the 3D world sees how far it is, never an empty page.
      const bar = waitRef.current;
      if (bar) {
        const late = !engine && !html.classList.contains("journey-off") && y > window.innerHeight * 0.25;
        bar.dataset.on = late ? "1" : "0";
        if (late) bar.style.setProperty("--load", journeyLoad.value.toFixed(3));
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
      if (gripped && e.cancelable) e.preventDefault();
    };
    const onMenu = (e: Event) => {
      if (gripped) e.preventDefault();
    };
    const onSize = () => {
      engine?.resize();
      measure();
    };
    const onLost = (e: Event) => {
      e.preventDefault();
      engine = null;
      // Build the world again on a fresh canvas. If it keeps happening, stay with the plain page.
      if (life < 4) setLife(life + 1);
      else off();
    };

    measure();
    gsap.ticker.add(tick);
    ScrollTrigger.addEventListener("refresh", measure);
    window.addEventListener("resize", onSize);
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointermove", onDrag, { passive: true });
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("contextmenu", onMenu);
    document.addEventListener("focusin", onFocus);
    canvas.addEventListener("webglcontextlost", onLost);
    const ro = new ResizeObserver(onSize);
    ro.observe(document.body);

    const low = window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 810 || ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 4 || weak();
    const start = async () => {
      if (dead) return;
      if (typeof WebGL2RenderingContext === "undefined") return off();
      try {
        const { createJourney } = await import("@/three/create");
        if (dead) return;
        const e = await createJourney(canvas, low ? "low" : "high", quiet);
        if (dead) return e.dispose();
        engine = e;
        onSize();
        html.classList.add("journey-ready");
        journeyLoad.reach(1);
      } catch (err) {
        console.error("3D journey could not start", err);
        off();
      }
    };
    const id = window.setTimeout(start, 30);

    return () => {
      dead = true;
      journeyLoad.reset();
      clearTimeout(id);
      gsap.ticker.remove(tick);
      ro.disconnect();
      ScrollTrigger.removeEventListener("refresh", measure);
      window.removeEventListener("resize", onSize);
      window.removeEventListener("pointermove", onMove);
      clearTimeout(wait);
      html.style.userSelect = "";
      window.removeEventListener("pointermove", onDrag);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("contextmenu", onMenu);
      document.removeEventListener("focusin", onFocus);
      canvas.removeEventListener("webglcontextlost", onLost);
      html.classList.remove("journey-ready", "journey-off");
      delete html.dataset.cursor;
      engine?.dispose();
      beats.forEach((b) => b.el.removeAttribute("style"));
    };
  }, [reduce, life]);

  // A fresh canvas per mode: a disposed WebGL context cannot be reused.
  return (
    <>
      <canvas key={reduce ? "off" : life} ref={ref} aria-hidden className="journey-canvas" />
      <div ref={waitRef} aria-hidden className="journey-wait" data-on="0">
        <span>Loading</span>
        <i />
      </div>
    </>
  );
}
