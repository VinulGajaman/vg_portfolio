/**
 * Journey engine: one renderer, one canvas, chapters handed over by scroll.
 * Only the current chapter is simulated and drawn, plus its neighbour during a handover.
 */
import { NoToneMapping, PerspectiveCamera, SRGBColorSpace, Vector2, WebGLRenderer, type Object3D } from "three";
import { FILM_A, Fullscreen, GRADE, Post, type Handover } from "./post";
import type { Chapter, Ctx, JourneyEvent, Pointer } from "./types";
import { toStory } from "./script";
import { clamp, damp, ss } from "./util";

export type Slot = { id: string; chapter: Chapter; into: Handover; shift: number; top: number; height: number };

/** Pixels per point that this machine can draw of one scene in time; `patience`: frames without a late one before more is tried. */
type Fit = { dpr: number; patience: number };
/** Milliseconds that a whole picture may take, so that the page and the browser have time left. */
const ROOM = 12;

export class Engine {
  readonly renderer: WebGLRenderer;
  readonly post: Post;
  /** Where it was put down. */
  private from = 0;
  readonly pointer: Pointer = { x: 0, y: 0, vx: 0, vy: 0, active: 0, moved: false, down: false, touch: false, drag: 0 };
  private held: Slot | null = null;
  readonly ctx: Ctx;
  slots: Slot[] = [];
  private size = new Vector2();
  private raw = { x: 0, y: 0 };
  private time = 0;
  private lastSeen = new Set<Slot>();
  private dpr = 1;
  private maxDpr: number;
  /** Pixels of the canvas itself: fixed, so that fine print stays sharp whatever the scene behind it can afford. */
  private view: number;
  private late = 0;
  private sum = 0;
  private count = 0;
  private calm = 0;
  private least = 0.75;
  /** Every scene has its own: a light one stays sharp however heavy the others are. */
  private fits = new Map<Chapter, Fit>();
  private tried = 0;
  private end = 0;
  frames = 0;

  constructor(readonly canvas: HTMLCanvasElement, base: Omit<Ctx, "renderer" | "size" | "pointer" | "portrait" | "emit">) {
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
    // A soft picture that moves well beats a sharp one that sticks.
    this.least = Math.min(this.maxDpr, low && window.innerWidth < 810 ? 0.75 : 0.6);
    this.view = Math.max(this.maxDpr, Math.min(window.devicePixelRatio || 1, 2));
    // Asking for errors makes the browser wait for the graphics card.
    this.renderer.debug.checkShaderErrors = window.location.search.includes("debug");
    this.ctx = {
      ...base,
      renderer: this.renderer,
      size: new Vector2(4, 4),
      pointer: this.pointer,
      portrait: 0,
      emit: (event: JourneyEvent, strength: number) => window.dispatchEvent(new CustomEvent("vg:journey", { detail: { event, strength } })),
    };
  }

  /** A link of the world at this place of the screen: section, and which of its links. */
  over(x: number, y: number) {
    const s = this.lastSeen.size === 1 ? [...this.lastSeen][0] : null;
    const i = s?.chapter.link?.((x / window.innerWidth) * 2 - 1, 1 - (y / window.innerHeight) * 2) ?? -1;
    return s && i >= 0 ? { id: s.id, i } : null;
  }

  /** What the hand can do there. */
  grip() {
    return this.lastSeen.size === 1 ? ([...this.lastSeen][0].chapter.grip?.() ?? null) : null;
  }

  movePointer(x: number, y: number) {
    const [rx, ry] = [(x / window.innerWidth) * 2 - 1, 1 - (y / window.innerHeight) * 2];
    // Browsers also report a mouse that lies still while the page moves under it.
    if (rx !== this.raw.x || ry !== this.raw.y) this.pointer.moved = true;
    this.raw.x = rx;
    this.raw.y = ry;
    this.pointer.active = 1;
    this.pointer.drag = this.pointer.down ? this.raw.x - this.from : 0;
  }

  /** A finger drawn sideways: it steers like a mouse, without pressing anything. */
  steer(x: number, y: number) {
    if (!this.pointer.down) this.from = (x / window.innerWidth) * 2 - 1;
    this.movePointer(x, y);
    this.pointer.touch = true;
    this.pointer.down = true;
  }

  /** Returns true when the world took the press (then a touch must not scroll). */
  press(x: number, y: number, touch: boolean): boolean {
    this.from = (x / window.innerWidth) * 2 - 1;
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
    this.pointer.drag = 0;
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
    // Off the page (it goes on being built while a project is open) it takes the size of the window.
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    if (!w || !h) return;
    this.size.set(w, h);
    if (this.canvas.width !== Math.floor(w * this.view) || this.canvas.height !== Math.floor(h * this.view)) {
      this.renderer.setPixelRatio(this.view);
      this.renderer.setSize(w, h, false);
    }
    const { size } = this.ctx;
    if (this.dpr === this.view) size.set(this.canvas.width, this.canvas.height);
    else size.set(Math.round(w * this.dpr), Math.round(h * this.dpr));
    this.post.setSize(size.x, size.y, this.dpr < this.view);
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

  private fit(s: Slot) {
    const key = s.chapter.live ?? s.chapter;
    let f = this.fits.get(key);
    if (!f) this.fits.set(key, (f = { dpr: this.maxDpr, patience: 240 }));
    return f;
  }

  private sharpen(dpr: number) {
    this.dpr = dpr;
    this.late = this.count = this.sum = this.calm = 0;
    this.resize();
  }

  /** How long this machine takes for the picture that is set up now, the graphics card included; sets the sharpness of the scene by it. */
  private try(s: Slot) {
    const r = this.renderer;
    const gl = r.getContext();
    const px = new Uint8Array(4);
    const { scene, camera } = s.chapter;
    // Reading a pixel back waits for everything that was asked before.
    const done = () => {
      r.setRenderTarget(null);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return performance.now();
    };
    const begin = done();
    let last = begin;
    let ms = Infinity;
    // Quick enough at once: done. Otherwise the graphics card may only have been dozing: it gets the time to wake up, and its best counts.
    for (let i = 0; ms > ROOM && (i < 4 || last - begin < 150) && i < 24; i++) {
      s.chapter.prerender?.();
      r.setRenderTarget(s.chapter.flat ? this.post.flat : this.post.a);
      r.clear();
      r.render(scene, camera);
      this.post.output(r, 0, 0, "fade", false, s.chapter.flat ? this.post.flat : this.post.a);
      const now = done();
      ms = Math.min(ms, now - last);
      last = now;
    }
    this.tried += last - begin;
    const f = this.fit(s);
    if (ms > ROOM) f.dpr = Math.min(f.dpr, Math.max(this.least, this.maxDpr * Math.sqrt(ROOM / ms)));
  }

  private progress(s: Slot, y: number, vh: number, free = false) {
    const p = (y + vh - s.top) / (s.height + vh);
    return toStory(s.id, free ? p : clamp(p));
  }

  /** Returns false when nothing of the journey is on screen. */
  render(scrollY: number, dt: number): boolean {
    const vh = window.innerHeight;
    if (!this.slots.length || scrollY + vh <= this.slots[0].top || scrollY >= this.end) {
      for (const s of this.lastSeen) s.chapter.leave?.();
      this.lastSeen.clear();
      return false;
    }
    const step = Math.min(dt, 0.05);
    this.time += step;
    this.frames++;
    GRADE.uFilmA.value.copy(FILM_A);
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
    let a = intro || cut ? null : this.slots[i];
    let b = intro ? this.slots[0] : mix > 0 ? next : null;
    // The scene that is on stays until it has told all of it, however fast the page was scrolled.
    const on = this.lastSeen.size === 1 ? [...this.lastSeen][0] : null;
    const to1 = !intro && on && (a === null || b === null) ? (a ?? b) : null;
    const way = to1 && on ? this.slots.indexOf(to1) - this.slots.indexOf(on) : 0;
    const stays = (way === 1 && to1!.into === "cut") || (way === -1 && on!.into === "cut") ? on!.chapter.finished?.(way as 1 | -1) === false : false;
    if (stays) [a, b] = [on, null];
    const share = stays ? 0 : cut ? 1 : mix;
    const seen = new Set<Slot>();
    for (const s of this.lastSeen) if (s !== a && s !== b) s.chapter.leave?.();
    this.renderer.info.reset();
    // Sharpness changes only where one scene gives way to another.
    const fits = [a, b].flatMap((s) => (s ? [this.fit(s)] : []));
    const dpr = Math.min(...fits.map((f) => f.dpr));
    if (Math.abs(dpr - this.dpr) > 0.04) this.sharpen(dpr);
    const to = (s: Slot | null) => (s?.chapter.flat ? this.post.flat : s === a ? this.post.a : this.post.b);
    for (const s of [a, b]) {
      if (!s) continue;
      seen.add(s);
      const q = this.progress(s, scrollY, vh, stays);
      if (!this.lastSeen.has(s)) s.chapter.enter?.(q);
      s.chapter.update(q, step, this.time);
      s.chapter.camera.updateProjectionMatrix();
      s.chapter.camera.updateMatrixWorld();
      if (s.chapter.covered && !(a && b)) continue;
      s.chapter.prerender?.();
      this.renderer.setRenderTarget(to(s));
      this.renderer.setClearColor(0, 1);
      this.renderer.clear();
      this.renderer.render(s.chapter.scene, s.chapter.camera);
    }
    this.lastSeen = seen;
    if ((b?.into === "lens" || b?.into === "flip") && a) a.chapter.lens?.(this.post.lens);
    this.renderer.setClearColor(0, 0);
    // The water of the opening stays as it is; then the eye opens. The last sea is bright by itself.
    const open = this.slots[this.slots.length - 1] === (b ?? a) && !(b ?? a)!.chapter.shaded ? 1 - (b ? mix : 1) : ss(0, 0.8, (scrollY - this.slots[0].top) / vh);
    GRADE.uExposure.value = 1 + 0.32 * open;
    GRADE.uLift.value = 0.2 * open;
    GRADE.uFilm.value = open;
    const only = seen.size === 1 ? (a ?? b)!.chapter : null;
    if (!only?.covered) this.post.output(this.renderer, this.time, share, b?.into ?? "fade", intro, to(a), to(b));
    if (only?.overlay?.visible) {
      this.renderer.setRenderTarget(null);
      this.renderer.render(only.overlay, only.camera);
    }
    p.moved = false;
    this.adapt(dt, fits);
    return true;
  }

  /** Lower the resolution as soon as frames are late (within half a second), raise it slowly when there is room. */
  private adapt(dt: number, fits: Fit[]) {
    if (dt > 0.25) return;
    // One long frame is a hitch, not a slow machine: only a run of late frames counts.
    if (dt > 1 / 48) {
      this.late++;
      this.sum += Math.min(dt, 0.08);
    }
    this.count++;
    this.calm = dt < 1 / 55 ? this.calm + 1 : 0;
    // Far too slow: at once.
    if (this.count >= (this.sum > 0.35 ? 8 : 24)) {
      const mean = this.sum / Math.max(1, this.late);
      const behind = this.late > this.count * 0.7;
      this.late = this.count = this.sum = 0;
      if (behind && this.dpr > this.least) {
        const dpr = Math.max(this.least, this.dpr * clamp(Math.sqrt(0.0155 / mean), 0.7, 0.92));
        for (const f of fits) {
          f.dpr = Math.min(f.dpr, dpr);
          // It has just been tried: longer until the next time.
          f.patience = Math.min(4800, f.patience * 2);
        }
        this.sharpen(dpr);
        return;
      }
    }
    // What was too much once is tried again only after a long quiet stretch.
    const [f] = fits;
    if (fits.length === 1 && this.calm > f.patience && f.dpr < this.maxDpr) {
      f.dpr = Math.min(this.maxDpr, f.dpr * 1.12);
      this.sharpen(f.dpr);
    }
  }

  get pixelRatio() {
    return this.dpr;
  }

  /** Each place of a chapter that is to be seen behind the splash, with everything in it drawn, whether it is in the picture or not. */
  private async tour(s: Slot, each: () => Promise<void>) {
    const all = (s.chapter.parts ?? [s.chapter]).flatMap((c) => [c.scene, ...(c.also ?? [])]);
    const culled: Object3D[] = [];
    for (const scene of all)
      scene.traverse((o) => {
        if (o.frustumCulled) culled.push(o);
        o.frustumCulled = false;
      });
    for (const p of s.chapter.shots ?? [0.3, 0.7]) {
      s.chapter.enter?.(p);
      s.chapter.update(p, 1 / 60, 0);
      s.chapter.camera.updateProjectionMatrix();
      s.chapter.camera.updateMatrixWorld();
      await each();
    }
    s.chapter.leave?.();
    culled.forEach((o) => (o.frustumCulled = true));
  }

  /**
   * Compile every shader and upload every texture and buffer up front, so no chapter stutters on
   * its first frame. Shaders depend on the target they draw to, so this must use the real one.
   * `order`: which chapter is drawn when, and what it waits for: those that are ready do not wait for the slowest shader.
   */
  async warmup(rest: () => Promise<void>, drawn: () => void, order: { slot: Slot; made: Promise<unknown> }[]) {
    const r = this.renderer;
    await this.post.ready(r);
    // The second one is first needed on the way from the hero.
    for (const t of [this.post.a, this.post.b, this.post.flat]) r.initRenderTarget(t);
    for (const { slot: s, made } of order) {
      await made;
      for (const c of s.chapter.parts ?? [s.chapter]) await this.prepare(c);
      await rest();
      await this.tour(s, async () => {
        const { scene, camera, overlay } = s.chapter;
        s.chapter.prerender?.();
        r.setRenderTarget(s.chapter.flat ? this.post.flat : this.post.a);
        r.setClearColor(0, 1);
        r.clear();
        r.render(scene, camera);
        if (overlay) {
          const shown = overlay.visible;
          overlay.visible = true;
          r.setRenderTarget(null);
          r.render(overlay, camera);
          overlay.visible = shown;
        }
        await rest();
      });
      drawn();
    }
    await rest();
    // Only now, with nothing else to do, the machine shows how fast it is. Never more than two seconds and a half of trying altogether.
    for (const s of this.slots) {
      if (this.tried >= 2500) break;
      await this.tour(s, async () => {
        if (this.tried >= 2500) return;
        this.try(s);
        // It has waited for the graphics card by itself: only the page gets its turn.
        await new Promise((ok) => setTimeout(ok, 0));
      });
    }
    drawn();
    r.setClearColor(0, 0);
    for (const t of ["flood", "lens", "flip"] as const) this.post.output(r, 0, 0.5, t, true);
    r.setRenderTarget(null);
    r.clear();
  }

  /** Shaders are made by the graphics driver beside everything else; nothing waits for them here. */
  async prepare(c: Chapter) {
    const r = this.renderer;
    const target = c.flat ? this.post.flat : this.post.a;
    r.setRenderTarget(target);
    const main = r.compileAsync(c.scene, c.camera);
    const extra = c.passes && Fullscreen.ready(r, c.passes);
    r.setRenderTarget(null);
    r.setRenderTarget(target);
    const more = (c.also ?? []).map((s) => r.compileAsync(s, c.camera));
    r.setRenderTarget(null);
    await Promise.all([main, extra, ...more, c.overlay && r.compileAsync(c.overlay, c.camera)]);
  }

  /** Until the graphics card has done all it was given, and the page has drawn a frame. */
  async settle() {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const frame = () => new Promise<void>((ok) => {
      const id = window.setTimeout(ok, 100);
      requestAnimationFrame(() => (clearTimeout(id), window.setTimeout(ok, 0)));
    });
    const done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    await frame();
    for (let i = 0; done && i < 120 && gl.getSyncParameter(done, gl.SYNC_STATUS) !== gl.SIGNALED; i++) await frame();
    gl.deleteSync(done);
  }

  dispose() {
    this.slots.forEach((s) => s.chapter.dispose?.());
    this.post.dispose();
    this.renderer.dispose();
  }
}
