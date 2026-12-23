/**
 * Journey engine: one renderer, one canvas, chapters handed over by scroll.
 * Only the current chapter is simulated and drawn, plus its neighbour during a handover.
 */
import { NoToneMapping, PerspectiveCamera, SRGBColorSpace, Vector2, WebGLRenderer, type Object3D } from "three";
import { Post, type Handover } from "./post";
import type { Chapter, Ctx, JourneyEvent, Pointer } from "./types";
import { toStory } from "./script";
import { clamp, damp } from "./util";

export type Slot = { id: string; chapter: Chapter; into: Handover; shift: number; top: number; height: number };

export class Engine {
  readonly renderer: WebGLRenderer;
  readonly post: Post;
  readonly pointer: Pointer = { x: 0, y: 0, vx: 0, vy: 0, active: 0, moved: false, down: false, touch: false };
  private held: Slot | null = null;
  readonly ctx: Ctx;
  slots: Slot[] = [];
  private size = new Vector2();
  private raw = { x: 0, y: 0 };
  private time = 0;
  private lastSeen = new Set<Slot>();
  private dpr = 1;
  private maxDpr: number;
  private late = 0;
  private sum = 0;
  private count = 0;
  private calm = 0;
  private top = Infinity;
  private end = 0;
  frames = 0;

  constructor(readonly canvas: HTMLCanvasElement, base: Omit<Ctx, "renderer" | "pointer" | "portrait" | "emit">) {
    const low = base.tier === "low";
    this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: "high-performance", stencil: false, depth: false });
    this.renderer.toneMapping = NoToneMapping;
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.setClearColor(0, 0);
    this.renderer.info.autoReset = false;
    this.renderer.autoClear = false; // every pass clears (or blends) on purpose
    this.post = new Post(low ? 2 : 4);
    this.maxDpr = Math.min(window.devicePixelRatio || 1, low ? 1.5 : 1.75);
    this.dpr = this.maxDpr;
    this.ctx = {
      ...base,
      renderer: this.renderer,
      pointer: this.pointer,
      portrait: 0,
      emit: (event: JourneyEvent, strength: number) => window.dispatchEvent(new CustomEvent("vg:journey", { detail: { event, strength } })),
    };
  }

  movePointer(x: number, y: number) {
    this.raw.x = (x / window.innerWidth) * 2 - 1;
    this.raw.y = 1 - (y / window.innerHeight) * 2;
    this.pointer.moved = true;
    this.pointer.active = 1;
  }

  /** A finger drawn sideways: it steers like a mouse, without pressing anything. */
  steer(x: number, y: number) {
    this.movePointer(x, y);
    this.pointer.touch = true;
    this.pointer.down = true;
  }

  /** Returns true when the world took the press (then a touch must not scroll). */
  press(x: number, y: number, touch: boolean): boolean {
    this.movePointer(x, y);
    this.pointer.touch = touch;
    this.pointer.down = true;
    // A finger lands somewhere new: no glide from the last place.
    if (touch) {
      this.pointer.x = this.raw.x;
      this.pointer.y = this.raw.y;
    }
    const top = [...this.lastSeen][0];
    this.held = top ?? null;
    return this.lastSeen.size === 1 ? (top?.chapter.press?.() ?? false) : false;
  }

  release() {
    this.pointer.down = false;
    this.held?.chapter.release?.();
    this.held = null;
  }

  /** Document positions of the sections (call on load, resize and refresh). */
  measure() {
    for (const s of this.slots) {
      const el = document.getElementById(s.id);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      s.top = r.top + window.scrollY;
      s.height = r.height;
    }
    const l = this.slots[this.slots.length - 1];
    this.end = l ? l.top + l.height : 0;
  }

  resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.size.set(w, h);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    this.post.setSize(Math.round(w * this.dpr), Math.round(h * this.dpr));
    this.ctx.portrait = clamp((1.15 - w / h) / 0.5);
    for (const s of this.slots) this.frame(s);
  }

  /** Lens and off-centre framing: copy on the left on wide screens, at the bottom on phones. */
  private frame(s: Slot) {
    for (const c of s.chapter.parts ?? [s.chapter]) this.lens(c.camera, s);
  }

  private lens(cam: PerspectiveCamera, s: Slot) {
    const { x: w, y: h } = this.size;
    const aspect = w / h;
    const half = Math.tan((s.chapter.fov * Math.PI) / 360) * Math.max(1, Math.min(1.75, 1.05 / aspect));
    cam.fov = (Math.atan(half) * 360) / Math.PI;
    cam.aspect = aspect;
    const p = this.ctx.portrait;
    cam.setViewOffset(w, h, -w * 0.17 * s.shift * (1 - p), h * 0.17 * s.shift * p, w, h);
  }

  private progress(s: Slot, y: number, vh: number) {
    return toStory(s.id, clamp((y + vh - s.top) / (s.height + vh)));
  }

  /** Returns false when nothing of the journey is on screen. */
  render(scrollY: number, dt: number): boolean {
    const vh = window.innerHeight;
    if (!this.slots.length || scrollY + vh <= this.slots[0].top || scrollY >= this.end) {
      this.lastSeen.clear();
      return false;
    }
    const step = Math.min(dt, 0.05);
    this.time += step;
    this.frames++;
    const p = this.pointer;
    const ox = p.x;
    const oy = p.y;
    const follow = p.down ? 30 : 9;
    p.x = damp(p.x, this.raw.x, follow, step);
    p.y = damp(p.y, this.raw.y, follow, step);
    p.vx = (p.x - ox) / Math.max(step, 1e-3);
    p.vy = (p.y - oy) / Math.max(step, 1e-3);

    let i = 0;
    while (i < this.slots.length - 1 && scrollY >= this.slots[i + 1].top) i++;
    // Slot i fills the screen; slot i+1 may be coming in from below (handover = its first screen).
    const next = this.slots[i + 1];
    const intro = scrollY < this.slots[0].top;
    const mix = intro ? (scrollY + vh - this.slots[0].top) / vh : next ? clamp((scrollY + vh - next.top) / vh) : 0;
    // "cut": the next chapter opens on the very picture this one ends with, so it can take over at once.
    const cut = !intro && mix > 0 && next?.into === "cut";
    const a = intro || cut ? null : this.slots[i];
    const b = intro ? this.slots[0] : mix > 0 ? next : null;
    const seen = new Set<Slot>();
    this.renderer.info.reset();
    for (const s of [a, b]) {
      if (!s) continue;
      seen.add(s);
      const q = this.progress(s, scrollY, vh);
      if (!this.lastSeen.has(s)) s.chapter.enter?.(q);
      s.chapter.update(q, step, this.time);
      s.chapter.camera.updateProjectionMatrix();
      s.chapter.camera.updateMatrixWorld();
      s.chapter.prerender?.();
      this.renderer.setRenderTarget(s === a ? this.post.a : this.post.b);
      this.renderer.setClearColor(0, 1);
      this.renderer.clear();
      this.renderer.render(s.chapter.scene, s.chapter.camera);
    }
    this.lastSeen = seen;
    if ((b?.into === "lens" || b?.into === "flip") && a) a.chapter.lens?.(this.post.lens);
    this.renderer.setClearColor(0, 0);
    this.post.output(this.renderer, this.time, cut ? 1 : mix, b?.into ?? "fade", intro);
    p.moved = false;
    this.adapt(dt);
    return true;
  }

  /** Lower the resolution as soon as frames are late (within half a second), raise it slowly when there is room. */
  private adapt(dt: number) {
    if (dt > 0.25) return;
    // One long frame is a hitch, not a slow machine: only a run of late frames counts.
    if (dt > 1 / 48) {
      this.late++;
      this.sum += Math.min(dt, 0.08);
    }
    this.count++;
    this.calm = dt < 1 / 55 ? this.calm + 1 : 0;
    if (this.count >= 24) {
      const mean = this.sum / Math.max(1, this.late);
      const behind = this.late > this.count * 0.7;
      this.late = this.count = this.sum = 0;
      if (behind && this.dpr > 0.75) {
        this.top = this.dpr = Math.max(0.75, this.dpr * clamp(Math.sqrt(0.0155 / mean), 0.7, 0.92));
        this.calm = 0;
        this.resize();
        return;
      }
    }
    // What was too much once is tried again only after a long quiet stretch.
    if (this.calm > 1200 && this.top < this.maxDpr) {
      this.top = Math.min(this.maxDpr, this.dpr * 1.12);
      this.dpr = this.top;
      this.calm = 0;
      this.resize();
    }
  }

  get pixelRatio() {
    return this.dpr;
  }

  /**
   * Compile every shader and upload every texture and buffer up front, so no chapter stutters on
   * its first frame. Shaders depend on the target they draw to, so this must use the real one.
   */
  async warmup() {
    const r = this.renderer;
    for (const s of this.slots) {
      r.setRenderTarget(this.post.a);
      for (const c of s.chapter.parts ?? [s.chapter]) await r.compileAsync(c.scene, c.camera);
      const all = (s.chapter.parts ?? [s.chapter]).map((c) => c.scene);
      const culled: Object3D[] = [];
      for (const scene of all)
        scene.traverse((o) => {
          if (o.frustumCulled) culled.push(o);
          o.frustumCulled = false;
        });
      for (const p of [0.3, 0.7]) {
        s.chapter.enter?.(p);
        s.chapter.update(p, 1 / 60, 0);
        const { scene, camera } = s.chapter;
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        s.chapter.prerender?.();
        r.setRenderTarget(this.post.a);
        r.setClearColor(0, 1);
        r.clear();
        r.render(scene, camera);
        await new Promise((ok) => setTimeout(ok, 0));
      }
      culled.forEach((o) => (o.frustumCulled = true));
    }
    r.setClearColor(0, 0);
    for (const t of ["flood", "lens", "flip"] as const) this.post.output(r, 0, 0.5, t, true);
    r.setRenderTarget(null);
    r.clear();
  }

  dispose() {
    this.slots.forEach((s) => s.chapter.dispose?.());
    this.post.dispose();
    this.renderer.dispose();
  }
}
