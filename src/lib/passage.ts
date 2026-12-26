"use client";

/**
 * The way from one page to the next through a picture. The picture leaves its place as a sheet of water: a wave runs through
 * it from where it was touched while it grows over the whole screen; the pages change behind it; then it comes to rest where
 * the new page has the same picture. One small WebGL canvas, made when it is first needed and kept.
 *
 *   passage.prepare(src)                      as soon as somebody seems to want it
 *   passage.cover({ src, from, point })       true: the picture fills the screen (false: not possible, use something else)
 *   passage.settle(element)                   into its new place
 */
export type Point = { x: number; y: number };
type Box = [x: number, y: number, w: number, h: number];

const FRAGMENT = `#version 300 es
precision highp float; out vec4 o; uniform sampler2D t; uniform vec3 uR; uniform vec4 uQ,uW; uniform vec3 uP; uniform float uA,uDim;
vec3 at(vec2 q){ vec2 s=uQ.zw/uQ.w; s=s.x>uA?vec2(1.,s.x/uA):vec2(uA/s.x,1.); s=vec2(1.)/s; vec2 u=(q-uQ.xy)/uQ.zw-.5; float a=uQ.z/uQ.w; u*=a>uA?vec2(1.,uA/a):vec2(a/uA,1.); return texture(t,u+.5).rgb; }
void main(){ vec2 p=vec2(gl_FragCoord.x,uR.y*uR.z-gl_FragCoord.y)/uR.z, d=p-uP.xy; float r=length(d)+.001; vec2 n=d/r;
  // A front with three smaller waves behind it. uW: how far it has come, how long the waves are, how high, how much of the picture it brings.
  float s=(r-uW.x)/uW.y, e=exp(-s*s*(s>0.?7.:.34)), w=sin(s*4.2-.9)*e, k=cos(s*4.2-.9)*e; vec2 q=p-n*w*uW.z;
  vec2 h=uQ.zw*.5, b=abs(q-uQ.xy-h)-h+uP.z; float edge=length(max(b,0.))+min(max(b.x,b.y),0.)-uP.z, a=clamp(.5-edge,0.,1.);
  a*=mix(1.,1.-smoothstep(-.5,.35,s),uW.w);
  vec2 x=n*w*uW.z*.16; vec3 c=vec3(at(q+x).r,at(q).g,at(q-x).b);
  float f=min(uW.z/26.,1.); c*=1.-.34*max(-k,0.)*f; c+=vec3(1.,.72,.48)*pow(max(k,0.),5.)*.38*f;
  o=vec4(c*a,a); o+=vec4(0.,0.,0.,uDim)*(1.-a); }`;

const io = (x: number) => (x < 0.5 ? 8 * x ** 4 : 1 - (-2 * x + 2) ** 4 / 2);
const out = (x: number) => 1 - (1 - x) ** 4;
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const RADIUS = 6;

class Passage {
  private canvas: HTMLCanvasElement | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private at: Record<string, WebGLUniformLocation | null> = {};
  private src = "";
  private loading: Promise<boolean> | null = null;
  private aspect = 16 / 9;
  private point: Point = { x: 0, y: 0 };
  private wave = 0;
  private running = 0;
  /** Where the last press was. */
  private pressed: Point | null = null;

  constructor() {
    if (typeof window === "undefined") return;
    window.addEventListener("pointerdown", (e) => (this.pressed = { x: e.clientX, y: e.clientY }), { passive: true, capture: true });
    window.addEventListener("keydown", () => (this.pressed = null), { passive: true, capture: true });
  }

  private open() {
    if (this.canvas) return this.gl;
    const canvas = (this.canvas = document.createElement("canvas"));
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText = "position:fixed;inset:0;width:100vw;height:100%;z-index:72;pointer-events:none;visibility:hidden";
    const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
    if (!gl) return null;
    const program = gl.createProgram();
    for (const [type, text] of [
      [gl.VERTEX_SHADER, "#version 300 es\nvoid main(){ gl_Position=vec4(vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.),0.,1.); }"],
      [gl.FRAGMENT_SHADER, FRAGMENT],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);
    for (const n of ["uR", "uQ", "uW", "uP", "uA", "uDim"]) this.at[n] = gl.getUniformLocation(program, n);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    canvas.addEventListener("webglcontextlost", () => {
      canvas.remove();
      this.canvas = this.gl = this.loading = null;
      this.src = "";
    });
    document.body.append(canvas);
    return (this.gl = gl);
  }

  /** Brings the picture to the graphics card, beside everything else. */
  prepare(src: string): Promise<boolean> {
    if (this.src === src && this.loading) return this.loading;
    if (this.running) return Promise.resolve(false);
    this.src = src;
    return (this.loading = (async () => {
      try {
        const bitmap = await createImageBitmap(await (await fetch(src)).blob());
        if (this.src !== src) return false;
        const gl = this.open();
        if (!gl) return false;
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
        gl.generateMipmap(gl.TEXTURE_2D);
        this.aspect = bitmap.width / bitmap.height;
        bitmap.close();
        return true;
      } catch {
        this.src = "";
        this.loading = null;
        return false;
      }
    })());
  }

  private draw([x, y, w, h]: Box, wave: number, high: number, brings: number, dim: number, radius: number) {
    const { gl, canvas, at } = this;
    if (!gl || !canvas) return;
    const [W, H] = [window.innerWidth, canvas.clientHeight];
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
    gl.uniform3f(at.uR, W, H, dpr);
    gl.uniform4f(at.uQ, x, y, w, h);
    gl.uniform4f(at.uW, wave, Math.max(120, Math.min(W, H) * 0.2), high, brings);
    gl.uniform3f(at.uP, this.point.x, this.point.y, radius);
    gl.uniform1f(at.uA, this.aspect);
    gl.uniform1f(at.uDim, dim);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** One frame after the other for `seconds`; long frames do not make it jump. */
  private play(seconds: number, frame: (k: number, dt: number) => void) {
    return new Promise<void>((done) => {
      let t = 0;
      let last = performance.now();
      const step = (now: number) => {
        const dt = Math.min(0.034, Math.max(0, (now - last) / 1000));
        last = now;
        t += dt;
        frame(clamp(t / seconds), dt);
        if (t < seconds) requestAnimationFrame(step);
        else done();
      };
      requestAnimationFrame(step);
    });
  }

  private full = (): Box => [0, 0, window.innerWidth, this.canvas?.clientHeight || window.innerHeight];

  async cover({ src, from }: { src: string; from?: Element | null }): Promise<boolean> {
    if (this.running) return false;
    const ready = await Promise.race([this.prepare(src), new Promise<false>((r) => setTimeout(() => r(false), 1500))]);
    const canvas = this.canvas;
    if (!ready || !canvas) return false;
    const r = from?.getBoundingClientRect();
    const seen = r && r.width > 0 && r.bottom > 0 && r.top < window.innerHeight;
    const start: Box = seen ? [r.left, r.top, r.width, r.height] : this.full();
    this.point = this.pressed ?? { x: start[0] + start[2] / 2, y: start[1] + start[3] / 2 };
    this.wave = 0;
    const far = Math.hypot(window.innerWidth, window.innerHeight);
    const high = Math.min(46, far * 0.03);
    const paint = (k: number, dt: number) => {
      this.wave += dt * far * 0.95;
      const [a, b] = [start, this.full()];
      const g = seen ? io(clamp((k - 0.06) / 0.94)) : 1;
      this.draw([mix(a[0], b[0], g), mix(a[1], b[1], g), mix(a[2], b[2], g), mix(a[3], b[3], g)], this.wave - (seen ? 0 : far * 0.12), high * Math.min(1, k * 6) * (1 - 0.55 * k), seen ? 0 : 1, seen ? 0.75 * out(k) : 0, RADIUS * (1 - g));
    };
    paint(0, 0);
    canvas.style.visibility = "visible";
    await this.play(seen ? 1.05 : 1.25, paint);
    // Still while the pages change, which takes the browser a moment; in motion again if the next one is long in coming.
    const since = performance.now();
    let last = since;
    this.point = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    this.wave = -far * 0.5;
    const rest = (now: number) => {
      if (now - since > 350) this.wave += Math.min(0.034, (now - last) / 1000) * far * 0.55;
      last = now;
      if (this.wave > far * 1.5) this.wave = -far * 0.5;
      this.draw(this.full(), this.wave, high * 0.3, 0, 0, 0);
      this.running = requestAnimationFrame(rest);
    };
    this.running = requestAnimationFrame(rest);
    return true;
  }

  async settle(to: Element | null) {
    cancelAnimationFrame(this.running);
    const canvas = this.canvas;
    if (!canvas) return void (this.running = 0);
    const far = Math.hypot(window.innerWidth, window.innerHeight);
    const high = Math.min(34, far * 0.022);
    this.wave = 0;
    await this.play(to ? 1.1 : 0.4, (k, dt) => {
      this.wave += dt * far * 0.8;
      const a = this.full();
      const r = to?.getBoundingClientRect();
      if (r) this.point = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      const b: Box = r ? [r.left, r.top, r.width, r.height] : a;
      const g = io(k);
      this.draw([mix(a[0], b[0], g), mix(a[1], b[1], g), mix(a[2], b[2], g), mix(a[3], b[3], g)], this.wave, high * (1 - k) ** 1.5, 0, 0.6 * (1 - out(k)), RADIUS * g);
      if (!to) canvas.style.opacity = String(1 - k);
    });
    canvas.style.visibility = "hidden";
    canvas.style.opacity = "";
    this.running = 0;
  }
}

export const passage = new Passage();
