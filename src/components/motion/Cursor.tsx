"use client";

/**
 * <Cursor>: a point of light instead of the arrow (three/cursor.ts draws it).
 * States from [data-cursor] on the nearest ancestor (its word: [data-cursor-label]):
 *   view / play: a large ring with a word · open / copy: a ring with a word ("Copy" → "Copied" for 1.2s after a click)
 *   link (any a / button, and links that lie in the 3D world): a thin ring of light opens round the point
 *   turn / slide (what can be turned or drawn sideways in the 3D world): two arcs circle round it, or pull left and right
 *   write (text fields): a thin line of light · hide: not there
 * Its middle is exactly where the pointer is; only its line of light is late. The arrow of the browser goes only once
 * the point is there, and comes back if the machine draws too slowly for a pointer, or if the graphics driver takes it away.
 * It is made after everything else has been loaded. Fine pointers only; off under reduced motion.
 */
import { useEffect, useRef } from "react";
import { usePointerFine, useReducedMotion } from "@/lib/hooks";
import { gsap } from "@/lib/gsap";
import { getUI } from "@/lib/store";
import type { Spark, Shape } from "@/three/cursor";

type State = "default" | "view" | "open" | "copy" | "play" | "link" | "turn" | "slide" | "write" | "hide";
const WORD: Partial<Record<State, string>> = { view: "View", open: "Open", copy: "Copy", play: "Play" };
const SHAPE: Record<State, Shape> = { default: "point", hide: "point", link: "ring", turn: "turn", slide: "slide", write: "line", open: "disc", copy: "disc", view: "word", play: "word" };
/** Slower than this (seconds a frame) a drawn pointer is no longer a good one; quicker than that it is again. */
const SLOW = 1 / 26;
const QUICK = 1 / 36;

export function Cursor() {
  const fine = usePointerFine();
  const reduce = useReducedMotion();
  if (!fine || reduce) return null;
  return <CursorInner />;
}

function CursorInner() {
  const box = useRef<HTMLDivElement>(null);
  const word = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = box.current!;
    const label = word.current!;
    const html = document.documentElement;
    let canvas: HTMLCanvasElement | null = null;
    let spark: Spark | null = null;
    let dead = false;
    let asked = false;
    let state: State = "default";
    let text = "";
    let copied = 0;
    let seen = false;
    let inside = false;
    let shown = false;
    let slow = false;
    let mean = 1 / 60;
    let side = 0;
    let [x, y] = [0, 0];

    const resolve = (target: EventTarget | null) => {
      const on = target instanceof Element ? target : null;
      const host = on?.closest<HTMLElement>("[data-cursor]");
      state = "default";
      let next = "";
      if (on?.closest("input:not([type=checkbox], [type=radio], [type=submit], [type=button]), textarea")) state = "write";
      else if (host) {
        state = (host.dataset.cursor as State) ?? "default";
        next = host.dataset.cursorLabel ?? WORD[state] ?? "";
        if (state === "copy" && performance.now() < copied) next = "Copied";
      } else if (on?.closest("a, button, [role='button'], label, summary, select, input")) state = "link";
      if (spark) spark.shape = SHAPE[state];
      if (next !== text) {
        text = next;
        // The last word stays while it fades.
        if (next) label.textContent = next;
        label.style.opacity = next ? "1" : "0";
      }
    };

    const lost = (e: Event) => {
      e.preventDefault();
      spark = null;
      shown = false;
      el.style.opacity = "0";
      html.classList.remove("has-cursor");
    };
    const make = async () => {
      asked = true;
      const { Spark, SIDE } = await import("@/three/cursor");
      if (dead) return;
      side = SIDE;
      canvas = document.createElement("canvas");
      canvas.style.cssText = `position:absolute;left:0;top:0;width:${SIDE}px;height:${SIDE}px`;
      canvas.addEventListener("webglcontextlost", lost);
      const d = new Spark(canvas);
      await d.ready();
      if (dead) return d.dispose();
      el.prepend(canvas);
      el.style.width = el.style.height = `${SIDE}px`;
      d.put(x, y);
      d.shape = SHAPE[state];
      spark = d;
    };

    const tick = (_: number, ms: number) => {
      const ui = getUI();
      // It waits until the site is loaded: nothing may take time from that.
      if (!asked && seen && (ui.waiting || !ui.preloader)) make().catch(() => undefined);
      if (!spark) return;
      const dt = Math.min(0.05, ms / 1000);
      // One long frame says nothing.
      mean += (dt - mean) * 0.03;
      if (slow ? mean < QUICK : mean > SLOW) slow = !slow;
      const show = seen && inside && !slow && state !== "hide" && !ui.transitioning && (!ui.preloader || ui.waiting || ui.leaving);
      if (show !== shown) {
        shown = show;
        el.style.opacity = show ? "1" : "0";
        if (show) spark.put(x, y);
        html.classList.toggle("has-cursor", show);
      }
      if (!show) return;
      el.style.transform = `translate3d(${x - side / 2}px,${y - side / 2}px,0)`;
      spark.draw(x, y, dt);
    };

    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      [x, y] = [e.clientX, e.clientY];
      inside = true;
      if (!seen) {
        seen = true;
        resolve(e.target);
      }
    };
    const over = (e: PointerEvent) => {
      if (e.pointerType === "mouse") resolve(e.target);
    };
    const leave = () => (inside = false);
    const press = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || !spark) return;
      spark.down = true;
      spark.press();
    };
    const release = () => {
      if (spark) spark.down = false;
    };
    let later = 0;
    const click = (e: MouseEvent) => {
      if ((e.target as Element | null)?.closest?.("[data-cursor='copy']")) {
        copied = performance.now() + 1200;
        resolve(e.target);
        later = window.setTimeout(() => resolve(document.elementFromPoint(x, y)), 1210);
      } // What lies under it can be another thing after a click.
      else requestAnimationFrame(() => seen && resolve(document.elementFromPoint(x, y)));
    };

    gsap.ticker.add(tick);
    window.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerover", over, { passive: true });
    window.addEventListener("pointerdown", press, { passive: true });
    window.addEventListener("pointerup", release, { passive: true });
    window.addEventListener("pointercancel", release, { passive: true });
    window.addEventListener("blur", release);
    html.addEventListener("pointerleave", leave);
    document.addEventListener("click", click);
    return () => {
      dead = true;
      clearTimeout(later);
      gsap.ticker.remove(tick);
      window.removeEventListener("pointermove", move);
      document.removeEventListener("pointerover", over);
      window.removeEventListener("pointerdown", press);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      window.removeEventListener("blur", release);
      html.removeEventListener("pointerleave", leave);
      document.removeEventListener("click", click);
      html.classList.remove("has-cursor");
      canvas?.removeEventListener("webglcontextlost", lost);
      spark?.dispose();
      canvas?.remove();
    };
  }, []);

  return (
    <div ref={box} aria-hidden className="pointer-events-none fixed left-0 top-0 z-[95] opacity-0 transition-opacity duration-150 will-change-transform">
      <span ref={word} className="type-micro absolute inset-0 grid select-none place-items-center text-ink opacity-0 transition-opacity duration-150" />
    </div>
  );
}
