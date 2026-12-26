/**
 * What water does after something has fallen into it. The rings are not drawn by hand: they are the exact solution for deep
 * water that gets a blow (Cauchy and Poisson, 1815), where every length of wave runs at its own speed, omega² = g k: the long ones
 * run ahead, the short ones follow, and the middle springs up again. It is worked out once, in lengths of the body and
 * in its own time, sqrt(a / g); so one table serves every stone, large or small, and any moment can be asked for,
 * forwards or backwards. Metres, seconds.
 */
import { DataTexture, DataUtils, GLSL3, HalfFloatType, LinearFilter, NoBlending, RawShaderMaterial, RGFormat, Vector2, Vector4, WebGLRenderTarget, type WebGLRenderer } from "three";
import { Fullscreen } from "../post";
import { NOISE } from "../ocean";
import { clamp, f, G } from "../util";

/** The table: so many lengths of the body outwards, so much of its time. */
const [FAR, LONG] = [44, 72];
const [NR, NS, NK] = [512, 256, 128];
/** So many can be on their way at once. */
export const HITS = 40;
/** Half the side of the square of sea that is worked out. It is finest in its middle. */
export const REACH = 95;

const bessel = (x: number) => {
  if (x < 8) {
    const y = x * x;
    return (57568490574 + y * (-13362590354 + y * (651619640.7 + y * (-11214424.18 + y * (77392.33017 - y * 184.9052456))))) / (57568490411 + y * (1029532985 + y * (9494680.718 + y * (59272.64853 + y * (267.8532712 + y)))));
  }
  const z = 8 / x;
  const y = z * z;
  const a = x - 0.785398164;
  return Math.sqrt(0.636619772 / x) * (Math.cos(a) * (1 + y * (-0.001098628627 + y * 0.00002734510407)) - z * Math.sin(a) * (-0.01562499995 + y * 0.0001430488765));
};

/** Heights over distance (rows: time). Both grow with the square of the place in the table. */
function work() {
  const h = new Float32Array(NR * NS);
  const dk = 4.6 / NK;
  const J = new Float32Array(NR * NK);
  for (let i = 0; i < NR; i++) for (let k = 0; k < NK; k++) J[i * NK + k] = bessel((k + 0.5) * dk * FAR * (i / (NR - 1)) ** 2);
  const w = new Float32Array(NK);
  let most = 0;
  for (let j = 0; j < NS; j++) {
    const s = LONG * (j / (NS - 1)) ** 2;
    for (let n = 0; n < NK; n++) {
      const k = (n + 0.5) * dk;
      // The skin of the water eats the shortest ones.
      w[n] = -k * Math.sqrt(k) * Math.exp((-k * k) / 4 - 0.004 * k * k * s) * Math.sin(Math.sqrt(k) * s) * dk;
    }
    for (let i = 0; i < NR; i++) {
      let v = 0;
      for (let n = 0, o = i * NK; n < NK; n++) v += w[n] * J[o + n];
      h[j * NR + i] = v;
      most = Math.max(most, Math.abs(v));
    }
  }
  for (let i = 0; i < h.length; i++) h[i] /= most;
  return h;
}

/** One body that goes under: where, when (s since then; below 0: not yet), its radius, how high the water goes. */
export type Hit = { x: number; z: number; age: number; a: number; h: number };

export class Waves {
  readonly u = { tSwell: { value: null as unknown }, uSwO: { value: new Vector2() }, uPeak: { value: 0 } };
  readonly mat: RawShaderMaterial;
  private table: Float32Array;
  private rt: WebGLRenderTarget;
  private fs = new Fullscreen();
  private hits: Vector4[] = Array.from({ length: HITS }, () => new Vector4());
  private high = new Float32Array(HITS);
  private list: Hit[] = [];
  /** Feet of what pours into the sea: where, how strong, how wide. */
  readonly feet = Array.from({ length: 4 }, () => new Vector4());
  private all = 1;

  constructor(low: boolean) {
    this.table = work();
    const data = new Uint16Array(NR * NS * 2);
    for (let j = 0; j < NS; j++)
      for (let i = 0; i < NR; i++) {
        const at = (n: number) => this.table[j * NR + clamp(n, 0, NR - 1)];
        const place = (n: number) => FAR * (clamp(n, 0, NR - 1) / (NR - 1)) ** 2;
        data[(j * NR + i) * 2] = DataUtils.toHalfFloat(at(i));
        data[(j * NR + i) * 2 + 1] = DataUtils.toHalfFloat(i ? (at(i + 1) - at(i - 1)) / (place(i + 1) - place(i - 1)) : 0);
      }
    const tex = new DataTexture(data, NR, NS, RGFormat, HalfFloatType);
    tex.minFilter = tex.magFilter = LinearFilter;
    tex.needsUpdate = true;
    const n = low ? 320 : 640;
    this.rt = new WebGLRenderTarget(n, n, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
    this.u.tSwell.value = this.rt.texture;
    this.mat = new RawShaderMaterial({
      glslVersion: GLSL3, depthTest: false, depthWrite: false, blending: NoBlending,
      uniforms: { tT: { value: tex }, uO: this.u.uSwO, uHit: { value: this.hits }, uH: { value: this.high }, uN: { value: 0 }, uAll: { value: 1 }, uFeet: { value: this.feet }, uT: { value: 0 } },
      vertexShader: "in vec3 position; out vec2 v; void main(){ v=position.xy; gl_Position=vec4(position.xy,0.,1.); }",
      // Height, its slope, and the foam.
      fragmentShader: `precision highp float; in vec2 v; out vec4 o; uniform sampler2D tT; uniform vec2 uO; uniform vec4 uHit[${HITS}],uFeet[4]; uniform float uH[${HITS}],uT,uAll; uniform int uN; ${NOISE}
      void main(){ vec2 p=v*abs(v)*${f(REACH)}+uO; float h=0., foam=0.; vec2 s=vec2(0.); float n=vn(p*.9)*.6+vn(p*2.7)*.4;
        for(int i=0;i<uN;i++){ vec4 H=uHit[i]; vec2 q=p-H.xy; float r=length(q), x=r/H.w, y=H.z; if(x>${f(FAR)}) continue;
          float W=sqrt(y/${f(LONG)}); vec2 e=textureLod(tT,(vec2(sqrt(x/${f(FAR)}),W)*vec2(${NR - 1}.,${NS - 1}.)+.5)/vec2(${NR}.,${NS}.),0.).rg*uH[i]*(1.-smoothstep(.86,1.,W));
          h+=e.x; vec2 g=q/max(r,1e-3)*e.y/H.w; s+=g;
          // Torn water where it went in: the patch spreads, gets thin and goes; and the breaking crests carry a line of it outwards.
          float disc=smoothstep(1.5+1.15*sqrt(y),.35+.45*sqrt(y),x*(.72+.56*n))*exp(-y*.085)*smoothstep(.02,.35,y);
          foam=max(foam,max(disc,smoothstep(.20,.62,length(g))*exp(-y*.10))*min(1.,H.w*.9)*uAll); }
        for(int i=0;i<4;i++){ vec4 F=uFeet[i]; if(F.z<.002) continue; vec2 q=p-F.xy; float r=length(q); float k=3.1, w=5.52, a=.050*F.z*exp(-r*.22)*smoothstep(.1,.7,r); float c=r*k-uT*w+n*1.3; h+=a*cos(c); s-=q/max(r,.05)*a*k*sin(c); float d=smoothstep(F.w*3.4,F.w*.7,r*(.6+.8*vn(p*2.2+uT*.7))); h+=.10*F.z*d*(vn(p*3.1+uT*2.6)-.4); s+=(vec2(vn(p*4.3+uT*3.1),vn(p*4.3+17.-uT*2.7))-.5)*1.1*d*F.z; foam=max(foam,d*F.z*.95); }
        o=vec4(h,s,clamp(foam,0.,1.)); }`,
    });
  }

  /** Those that are on their way; all: how much of it is left altogether. */
  set(list: Hit[], all: number) {
    this.list = list = list.filter((h) => h.age > 0 && h.age * Math.sqrt(G / h.a) < LONG).slice(0, HITS);
    this.all = all;
    let peak = 0;
    list.forEach((h, i) => {
      const s = h.age * Math.sqrt(G / h.a);
      this.hits[i].set(h.x, h.z, s, h.a);
      this.high[i] = h.h * all;
      peak += (h.h * all) / (1 + 0.35 * Math.max(0, s - 2));
    });
    this.mat.uniforms.uN.value = list.length;
    this.mat.uniforms.uAll.value = all;
    this.u.uPeak.value = Math.min(2.4, peak);
  }

  /** Something is moving there at all. */
  get on() {
    return this.list.length > 0 || this.feet.some((v) => v.z > 0.002);
  }

  /** The same height for the lens. */
  height(x: number, z: number) {
    let v = 0;
    for (const h of this.list) {
      const r = Math.hypot(x - h.x, z - h.z) / h.a;
      const s = h.age * Math.sqrt(G / h.a);
      if (r >= FAR) continue;
      const i = Math.sqrt(r / FAR) * (NR - 1);
      const j = Math.sqrt(s / LONG) * (NS - 1);
      const [a, b] = [Math.floor(i), Math.round(j)];
      const row = Math.min(b, NS - 1) * NR;
      v += (this.table[row + a] + (this.table[row + Math.min(a + 1, NR - 1)] - this.table[row + a]) * (i - a)) * h.h;
    }
    return v * this.all;
  }

  pass(r: WebGLRenderer, time: number) {
    this.mat.uniforms.uT.value = time % 600;
    this.fs.draw(r, this.mat, this.rt);
  }

  dispose() {
    (this.mat.uniforms.tT.value as DataTexture).dispose();
    this.mat.dispose();
    this.rt.dispose();
  }
}
