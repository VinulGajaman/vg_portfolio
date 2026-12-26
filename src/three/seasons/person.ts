/**
 * Whoever the page belongs to, from the photograph it begins with. First only a dark shape near the lens, far out of focus, that comes in from the side; the lens
 * goes back until the picture is the one of the photograph, the rim of light lies on the hair, then on the face, and then it is the photograph.
 */
import { CustomBlending, LinearFilter, LinearMipmapLinearFilter, Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, Scene, ShaderMaterial, Texture, TextureLoader, Vector4 } from "three";
import { circle } from "@/lib/circle";
import type { Ctx } from "../types";
import { again } from "../net";
import { ss } from "../util";

type Shot = { photo: Texture; shape: Texture; ratio: number };
/** Of each photograph: where its light is (0 … 1 from the left, from the top), how large, by its height. */
const LIGHT = { wide: { x: 0.482, y: 0.36, r: 0.25 }, tall: { x: 0.485, y: 0.245, r: 0.15 } };
/** From this width on the page shows the wide one. */
const WIDE = 810;
/** How far the page moves the photograph with the mouse, in points. */
const FOLLOW = 10;

export class Person {
  readonly scene = new Scene();
  /** When all its photographs are there, on the graphics card. */
  readonly ready: Promise<unknown>;
  private shots: { wide: Shot; tall: Shot };
  private mat: ShaderMaterial;
  private wide = true;
  private box = new Vector4();

  constructor(private ctx: Ctx) {
    const load = new TextureLoader();
    const all: Promise<unknown>[] = [];
    const get = (url: string) => {
      const t = new Texture();
      t.minFilter = LinearMipmapLinearFilter;
      t.magFilter = LinearFilter;
      all.push(
        again(() => load.loadAsync(url)).then((got) => {
          t.image = got.image;
          t.needsUpdate = true;
          ctx.renderer.initTexture(t);
        }),
      );
      return t;
    };
    this.shots = {
      wide: { photo: get("/media/hero-portrait.webp"), shape: get("/textures/journey/me_w.webp"), ratio: 1672 / 940 },
      tall: { photo: get("/media/hero-portrait-mobile.webp"), shape: get("/textures/journey/me_m.webp"), ratio: 940 / 1672 },
    };
    // Without one of them the page still ends well: its place then stays dark.
    this.ready = Promise.allSettled(all);
    const taps = ctx.tier === "low" ? 10 : 18;
    this.mat = new ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      uniforms: { tP: { value: null }, tM: { value: null }, uBox: { value: this.box }, uAsp: { value: 1 }, uAt: { value: new Vector4() }, uLit: { value: new Vector4() } },
      vertexShader: "varying vec2 v; void main(){ v=position.xy+.5; gl_Position=vec4(position.xy*2.,0.,1.); }",
      // uBox: where the photograph lies on the screen; uAt: moved by, enlarged, out of focus; uLit: the rim, the face, the wall behind.
      fragmentShader: `varying vec2 v; uniform sampler2D tP,tM; uniform vec4 uBox,uAt,uLit; uniform float uAsp;
      vec3 lit(vec3 p){ float rim=smoothstep(1.9,3.,p.r/(p.g+.03)); return p*mix(uLit.y,uLit.x,rim); }
      void main(){ vec2 u=(v-uBox.xy)/uBox.zw; vec2 piv=vec2(.62,.18); vec2 s=(v-uAt.xy-piv)/uAt.z+piv; vec2 q=(s-uBox.xy)/uBox.zw; float r=uAt.w; vec4 c=vec4(0.);
        if(r<.0008){ float a=texture2D(tM,q).r; c=vec4(lit(texture2D(tP,q).rgb)*a,a); }
        else { float lod=clamp(log2(r*900.*${(1.6 / Math.sqrt(taps)).toFixed(3)}),0.,6.), j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2832; for(int i=0;i<${taps};i++){ float f=sqrt((float(i)+.5)/${taps}.), a=float(i)*2.39996+j; vec2 o=vec2(cos(a),sin(a))*f*r/uBox.zw*vec2(1./uAsp,1.)/uAt.z; float m=textureLod(tM,q+o,max(lod-.6,0.)).r; m*=step(-.02,q.x+o.x)*step(q.x+o.x,1.02); c+=vec4(lit(textureLod(tP,q+o,lod).rgb)*m,m); } c/=${taps}.; }
        // Over the edge of the photograph the shape goes on downwards.
        vec3 wall=texture2D(tP,u).rgb; c=mix(c,vec4(wall,1.),uLit.z); gl_FragColor=vec4(c.rgb,c.a); }`,
    });
    const o = new Mesh(new PlaneGeometry(1, 1), this.mat);
    o.frustumCulled = false;
    this.scene.add(o);
    this.scene.visible = false;
  }

  /** Where the light of the photograph is in the picture, and how large (−1 … 1; half the height is 1). */
  spot(aspect: number) {
    const { x: across, y: down, hero } = circle.view;
    this.wide = window.innerWidth >= WIDE;
    const { ratio } = this.wide ? this.shots.wide : this.shots.tall;
    // It covers the first section of the page, which may be higher or lower than the screen, from the top.
    const room = across ? hero / down : 1;
    const own = aspect / room;
    const [w, h] = own > ratio ? [1, (own / ratio) * room] : [ratio / own, room];
    this.box.set(0.5 - w / 2, 1 - room / 2 - h / 2, w, h);
    const l = this.wide ? LIGHT.wide : LIGHT.tall;
    return { x: (this.box.x + l.x * w) * 2 - 1, y: (this.box.y + (1 - l.y) * h) * 2 - 1, r: l.r * h * 2 };
  }

  /** It is the photograph, from edge to edge. */
  get whole() {
    return this.scene.visible && (this.mat.uniforms.uLit.value as Vector4).z >= 1;
  }

  /** e: 0 it is not there yet … 2 it is the photograph. */
  show(e: number, px: number, py: number) {
    this.scene.visible = e > 0.12;
    if (!this.scene.visible) return;
    const { uniforms: n } = this.mat;
    const shot = this.wide ? this.shots.wide : this.shots.tall;
    n.tP.value = shot.photo;
    n.tM.value = shot.shape;
    n.uAsp.value = this.ctx.size.x / this.ctx.size.y;
    // The lens goes back past the shoulder.
    const k = ss(0.1, 1.55, e);
    const far = (1 - k) ** 1.5;
    const near = 1 - ss(1.3, 1.85, e);
    // So far to the side that nothing of it is in the picture at first.
    const [side, zoom] = this.wide ? [1.36, 1.9] : [1.55, 1.2];
    (n.uAt.value as Vector4).set(far * side + px * 0.012 * near, -far * 0.75 + py * 0.01 * near, 1 + zoom * far, 0.06 * (1 - ss(0.55, 1.5, e)) ** 1.6);
    (n.uLit.value as Vector4).set(ss(0.55, 1.45, e), ss(1.05, 1.8, e), ss(1.4, 1.88, e), 0);
    // The page moves it with the mouse a little.
    this.box.x += ((px * FOLLOW) / window.innerWidth) * (1 - near);
    this.box.y += ((py * FOLLOW) / window.innerHeight) * (1 - near);
  }

  dispose() {
    for (const s of Object.values(this.shots)) [s.photo, s.shape].forEach((t) => t.dispose());
    this.mat.dispose();
  }
}
