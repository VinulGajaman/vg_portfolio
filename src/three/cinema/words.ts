/** Titles of the cinema: light on the fine spray over the sea. Each hangs in the world as a sheet, and lies on the water below once more. */
import { NoColorSpace, CanvasTexture, LinearMipmapLinearFilter, Vector3, Vector4, type Texture } from "three";
import { clamp, ss } from "../util";
import type { U } from "../drive/world";

/** uTo: middle. uTr, uTu: from there to the right and to the top edge. uTw: power, written so far, out of focus, drawn out. */
export const WRITTEN = (low: boolean, wet = true) => /* glsl */ `
uniform sampler2D tWord; uniform vec3 uTo,uTr,uTu; uniform vec4 uTw,uTh;
float ink(vec2 u,float l){ vec2 e=smoothstep(vec2(0.),vec2(.05),u)*smoothstep(vec2(1.),vec2(.95),u); return e.x*e.y>0.?textureLod(tWord,u,l).r*e.x*e.y:0.; }
/* Where a ray meets the sheet: place on it, and how far away. */
vec3 meets(vec3 o,vec3 d){ vec3 n=cross(uTr,uTu); float k=dot(d,n); float t=dot(uTo-o,n)/(abs(k)<1e-5?1e-5:k); vec3 p=o+d*t-uTo; return vec3(vec2(dot(p,uTr)/dot(uTr,uTr),dot(p,uTu)/dot(uTu,uTu))*.5+.5,t); }
/* It is written from the upper left to the lower right. */
float open1(vec2 u){ return smoothstep(0.,.45,uTw.y*2.6-u.x-(1.-u.y)*.75); }
vec3 written(vec3 eye,vec3 d,float z){ if(uTw.x<.002) return vec3(0.); vec3 c=vec3(0.); vec3 m=meets(eye,d); vec2 u=m.xy;
  if(m.z>.3&&abs(u.x-.5)<1.2&&abs(u.y-.5)<1.4){ float on=open1(u), lod=uTw.z+(1.-on)*4.5; float s=0.; if(uTw.w>.002){ float wide1=log2(max(uTw.w*float(textureSize(tWord,0).x),1.))+.5; for(int i=0;i<7;i++) s+=ink(u+vec2((float(i)-3.)*uTw.w,0.),max(lod,wide1)); s/=7.; } else s=ink(u,lod);
    vec2 h=(u-uTh.xy)*vec2(uTh.z,1.); float hand=uTh.w*exp(-dot(h,h)*7.), air=.80+.40*vn(u*vec2(7.,4.)+vec2(uTime*.22,-uTime*.12)); float soft=ink(u,${low ? "3.4" : "4.4"})*on, wide=ink(u,${low ? "5." : "6."})*on;
    c+=smoothstep(-.6,.6,z-m.z)*(1.+.8*hand)*(vec3(1.,.72,.47)*s*on*air*1.7+vec3(1.,.30,.06)*(soft*.20+wide*.15*air)); }
${wet ? `  // Once more on the water, drawn long by the waves.
  vec3 p=eye+d*z; if(d.y<-.004&&z<260.&&(p.y<.8||abs(p.y-3.2)<.04)){ vec2 w=vec2(vn(p.xz*1.7+uTime*.5),vn(p.xz*2.3-uTime*.4+7.))-.5; m=meets(p,vec3(d.x,-d.y,d.z)); float k=min(1.,7./max(m.z,.1)); vec3 r=normalize(vec3(d.x+w.x*.07*k,-d.y+w.y*.12*k,d.z)); m=meets(p,r); u=m.xy; if(m.z>0.&&abs(u.x-.5)<1.&&abs(u.y-.5)<1.6){ float s=ink(u,${low ? "2.6" : "3.6"})*.6+ink(u,${low ? "4.2" : "5.2"})*.6; c+=vec3(1.,.42,.14)*s*open1(u)*(.05+.95*pow(1.+d.y,5.))*.9; } }` : ""}
  return c*uTw.x; }
`;

type Word = { texture: Texture; w: number; h: number; ink: number; n: number };
export type Place = { from: number; to: number; at: Vector3; right: Vector3; up: Vector3 };

export class Words {
  readonly u: U = { tWord: { value: null }, uTo: { value: new Vector3() }, uTr: { value: new Vector3(1, 0, 0) }, uTu: { value: new Vector3(0, 1, 0) }, uTw: { value: new Vector4() }, uTh: { value: new Vector4() } };
  readonly words: Word[];
  constructor(titles: string[][], private low: boolean) {
    this.words = titles.map((t) => this.write(t));
    this.u.tWord.value = this.words[0].texture;
  }

  /** Lines of light, one under the other; em: height of the letters in pixels. */
  write(lines: string[], em = this.low ? 110 : 200): Word {
    const cv = document.createElement("canvas");
    const g = cv.getContext("2d")!;
    const font = getComputedStyle(document.documentElement).getPropertyValue("--font-inter") || "Inter, Arial";
    const set = () => {
      g.font = `500 ${em}px ${font}`;
      (g as unknown as { letterSpacing: string }).letterSpacing = `${-0.045 * em}px`;
    };
    set();
    const ink = Math.max(...lines.map((l) => g.measureText(l).width));
    cv.width = Math.ceil(ink + em * 2);
    cv.height = Math.ceil(em * (lines.length + 1.6));
    g.fillStyle = "#000";
    g.fillRect(0, 0, cv.width, cv.height);
    set();
    g.fillStyle = "#fff";
    lines.forEach((l, i) => g.fillText(l, em, em * (1.55 + i)));
    const texture = new CanvasTexture(cv);
    texture.colorSpace = NoColorSpace;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.anisotropy = this.low ? 2 : 8;
    return { texture, w: cv.width / em, h: cv.height / em, ink: ink / em, n: lines.length };
  }

  dispose() {
    this.words.forEach((w) => w.texture.dispose());
  }

  /** i: which title, or none; hand: where the pointer meets the sheet and how strong it is. */
  show(i: number, p: Place | undefined, s: number, power: number) {
    const w = this.u.uTw.value as Vector4;
    if (i < 0 || !p) {
      w.set(0, 0, 0, 0);
      return;
    }
    this.u.tWord.value = this.words[i].texture;
    const come = 1 - (1 - clamp((s - p.from) / 0.45)) ** 3;
    const go = ss(p.to - 0.2, p.to, s) ** 1.5;
    (this.u.uTo.value as Vector3).copy(p.at).addScaledVector(p.right, (1 - come) * 0.12);
    (this.u.uTr.value as Vector3).copy(p.right);
    (this.u.uTu.value as Vector3).copy(p.up);
    w.set(ss(p.from, p.from + 0.12, s) * (1 - ss(0.45, 1, go)) * power, ss(p.from, p.from + 0.55, s), (1 - come) * 2.5 + go * 2.5, go * 0.025);
  }
}
