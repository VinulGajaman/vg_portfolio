/** Wave equation on a square of water (GPU). Heights and lengths in metres. */
import { GLSL3, HalfFloatType, RawShaderMaterial, Vector3, WebGLRenderTarget } from "three";
import { Fullscreen } from "./post";
import type { Ctx } from "./types";

export class Ripples {
  private rt: WebGLRenderTarget[];
  private i = 0;
  private acc = 0;
  private fs = new Fullscreen();
  private queue: number[][] = [];
  readonly mat: RawShaderMaterial;
  constructor(readonly n: number, readonly area: number, readonly speed = 2.6, readonly damping = 0.55) {
    this.rt = [0, 1].map(() => new WebGLRenderTarget(n, n, { type: HalfFloatType, depthBuffer: false }));
    this.mat = new RawShaderMaterial({
      glslVersion: GLSL3,
      depthTest: false,
      depthWrite: false,
      uniforms: { t: { value: null }, px: { value: 1 / n }, k: { value: 0 }, damp: { value: 1 }, drops: { value: Array.from({ length: 10 }, () => new Vector3()) }, amp: { value: new Float32Array(10) } },
      vertexShader: "in vec3 position; out vec2 v; void main(){ v=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }",
      // x = height, y = height one step earlier. h' = 2h − h₋₁ + (c·dt/dx)²·∇²h
      fragmentShader: `precision highp float; in vec2 v; out vec4 o; uniform sampler2D t; uniform float px,k,damp; uniform vec3 drops[10]; uniform float amp[10];
      void main(){ vec2 c=texture(t,v).xy; float s=texture(t,v+vec2(px,0.)).x+texture(t,v-vec2(px,0.)).x+texture(t,v+vec2(0.,px)).x+texture(t,v-vec2(0.,px)).x;
        float h=c.x+(c.x-c.y)*damp+k*(s-4.*c.x);
        for(int i=0;i<10;i++){ float a=amp[i]; if(a==0.) continue; float d=length(v-drops[i].xy)/drops[i].z; h+=a*(1.-2.*d*d)*exp(-2.*d*d); }
        vec2 e=min(v,1.-v); float edge=smoothstep(0.,.08,min(e.x,e.y)); o=vec4(clamp(h,-1.,1.)*mix(.9,1.,edge),c.x*mix(.9,1.,edge),0.,1.); }`,
    });
  }
  /** Ring-shaped disturbance (volume neutral). Metres. */
  drop(x: number, z: number, radius: number, height: number) {
    if (Math.abs(x) < this.area / 2 && Math.abs(z) < this.area / 2 && this.queue.length < 60) this.queue.push([x / this.area + 0.5, z / this.area + 0.5, radius / this.area, height]);
  }
  step(ctx: Ctx, dt: number) {
    const H = 1 / 90;
    this.acc = Math.min(this.acc + dt, 3 * H);
    const u = this.mat.uniforms;
    u.k.value = Math.min(0.49, ((this.speed * H * this.n) / this.area) ** 2);
    u.damp.value = Math.exp(-this.damping * H);
    while (this.acc >= H) {
      this.acc -= H;
      for (let j = 0; j < 10; j++) {
        const d = this.queue.shift();
        u.amp.value[j] = d ? d[3] : 0;
        if (d) u.drops.value[j].set(d[0], d[1], d[2]);
      }
      u.t.value = this.rt[this.i].texture;
      this.fs.draw(ctx.renderer, this.mat, this.rt[1 - this.i]);
      this.i = 1 - this.i;
    }
  }
  get texture() {
    return this.rt[this.i].texture;
  }
  dispose() {
    this.rt.forEach((r) => r.dispose());
    this.mat.dispose();
  }
}
