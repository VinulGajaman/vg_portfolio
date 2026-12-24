/**
 * The titles of the drive. The car throws them as light, like a projector: on the mountain they lie on the stone, in the
 * damp air beside it they hang in the mist. There is no body in the world that could run into anything.
 */
import { CanvasTexture, LinearMipmapLinearFilter, Matrix4, NoColorSpace, Vector3, Vector4, type PerspectiveCamera, type Texture } from "three";
import { clamp, lerp, ss } from "../util";
import { frame } from "./road";
import type { U } from "./world";

/** For the last picture: light on what stands there (c), z metres away in direction d. */
export const LETTERS = (low: boolean) => /* glsl */ `
uniform sampler2D tWord; uniform mat4 uCast; uniform vec4 uWord,uWordAt,uWordHand;
/* uWord: power, how far it is written, drawn out sideways, out of focus. uWordAt: middle and half size of the field. */
float ink(vec2 u,float l){ vec2 e=smoothstep(vec2(0.),vec2(.05),u)*smoothstep(vec2(1.),vec2(.95),u); return e.x*e.y>0.?textureLod(tWord,u,l).r*e.x*e.y:0.; }
float open1(vec2 u){ float p=uWord.y*2.5; float a=smoothstep(0.,.42,p-u.x), b=smoothstep(0.,.42,p-1.05-u.x); return mix(b,a,smoothstep(.492,.516,u.y)); }
vec3 written(vec3 eye,vec3 d,float z,vec3 c){ if(uWord.x<.002||z<2.6) return vec3(0.); vec3 q=(uCast*vec4(eye+d*min(z,400.),1.)).xyz; if(q.z>-.5) return vec3(0.); vec2 u=(q.xy/-q.z-uWordAt.xy)/uWordAt.zw*.5+.5; if(abs(u.x-.5)>1.6||abs(u.y-.5)>1.9) return vec3(0.);
  float on=open1(u), lod=uWord.w+(1.-on)*${low ? "3.5" : "4.5"}; float wide1=log2(max(uWord.z*float(textureSize(tWord,0).x),1.))+.35; float s=0.; if(uWord.z>.002){ for(int i=0;i<7;i++) s+=ink(u+vec2((float(i)-3.)*uWord.z,0.),max(lod,wide1)); s/=7.; } else s=ink(u,lod);
  vec2 h=(u-uWordHand.xy)*vec2(uWordHand.z,1.); float hand=uWordHand.w*exp(-dot(h,h)*7.);
  float air=.62+.55*vn(u*vec2(5.,3.)+vec2(uTime*.25,-uTime*.1)), stone=smoothstep(380.,230.,z), l=dot(c,vec3(.33)); float grip=mix(.56+.22*air,.56+min(l*5.,.6),stone);
  float soft=ink(u,${low ? "3.6" : "4.6"})*on, wide2=ink(u,${low ? "5.2" : "6.2"})*on; return uWord.x*(1.+.8*hand)*(vec3(1.,.60,.31)*s*on*grip*1.55+vec3(1.,.27,.05)*(soft*.22+wide2*.16*air)); }
`;

type Word = { texture: Texture; w: number; h: number; ink: number };

export class Beam {
  readonly u: U = { tWord: { value: null }, uCast: { value: new Matrix4() }, uWord: { value: new Vector4() }, uWordAt: { value: new Vector4(0, 0, 1, 1) }, uWordHand: { value: new Vector4() } };
  private words: Word[];
  private wide: number;
  private yaw = 0;
  private a = new Vector3();
  private m = new Matrix4();
  private r = new Matrix4();
  private b = new Vector3();
  private room = 1;
  private last = -1;

  constructor(titles: string[][], private times: [number, number][], private low: boolean) {
    this.words = titles.map((t) => this.write(t));
    this.wide = Math.max(...this.words.map((w) => w.ink));
    this.u.tWord.value = this.words[0].texture;
  }

  get textures() {
    return this.words.map((w) => w.texture);
  }

  /** White on black, with so much room round it that the glow ends before the picture does. */
  private write(lines: string[]): Word {
    const em = this.low ? 128 : 230;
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
    texture.anisotropy = this.low ? 2 : 4;
    return { texture, w: cv.width / em, h: cv.height / em, ink: ink / em };
  }

  update(s: number, dist: number, cam: PerspectiveCamera, aspect: number, portrait: number, px: number, py: number, hand: number, power: number, dt: number, first: boolean) {
    const { u, a, m } = this;
    const word = u.uWord.value as Vector4;
    const e = cam.matrixWorld.elements;
    // It hangs on the car, not on the head: it follows the look a little later.
    const now = Math.atan2(e[8], e[10]);
    let off = now - this.yaw;
    off -= Math.PI * 2 * Math.round(off / (Math.PI * 2));
    off = first ? 0 : clamp(off * Math.exp(-3.2 * dt), -0.03, 0.03);
    this.yaw = now - off;
    const i = this.times.findIndex(([from, to]) => s > from - 0.05 && s < to + 0.05);
    if (i < 0) {
      word.set(0, 0, 0, 0);
      return;
    }
    const [from, to] = this.times[i];
    const w = this.words[i];
    u.tWord.value = w.texture;
    m.makeRotationY(this.yaw);
    a.copy(cam.position);
    (u.uCast.value as Matrix4).copy(m.setPosition(a)).invert();
    // Letters of one size: as wide as the mountain is in the picture, or as a phone.
    const half = Math.min(1.15, Math.tan((60 * Math.PI) / 360) * (aspect < 1 ? 1.75 : 1) * aspect);
    // How far the mountain reaches into the picture: the letters stay on it.
    let edge = -9;
    for (let d = 9; d < 120; d += 6) {
      frame(dist + d, -7.4, this.r);
      this.b.setFromMatrixPosition(this.r).applyMatrix4(u.uCast.value as Matrix4);
      if (this.b.z < -1) edge = Math.max(edge, this.b.x / -this.b.z);
    }
    const room = clamp((edge + half * 0.78) / (half * 0.78), 0.56, 1);
    this.room = first || i !== this.last ? room : lerp(this.room, room, 1 - Math.exp(-1.1 * dt));
    this.last = i;
    const em = (half * lerp(0.74 * this.room, 1.62, portrait)) / this.wide;
    const come = 1 - (1 - clamp((s - from + 0.05) / 0.5)) ** 3;
    const go = ss(to - 0.2, to + 0.05, s) ** 1.6;
    const left = -half * lerp(0.78, 0.81, portrait);
    const x = left + em * (w.w / 2 - 1) + (1 - come) * half * 0.35 - go * half * 1.5;
    (u.uWordAt.value as Vector4).set(x, lerp(0.2, 0.42, portrait), (em * w.w) / 2, (em * w.h) / 2);
    word.set(ss(from - 0.05, from + 0.12, s) * (1 - ss(0.55, 1, go)) * power, ss(from, from + 0.62, s), go * 0.055, (1 - come) * 2.5 + go * 1.5);
    // Where the hand is, the light is stronger.
    const at = u.uWordAt.value as Vector4;
    const t = Math.tan((cam.fov * Math.PI) / 360);
    (u.uWordHand.value as Vector4).set((px * t * aspect - at.x) / at.z / 2 + 0.5, (py * t - at.y) / at.w / 2 + 0.5, at.z / at.w, hand);
  }
}
