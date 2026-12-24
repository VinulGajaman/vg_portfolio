/** The great words of the film: sheets that stand in the scene itself, so that stone, fire and smoke pass before them. */
import { type Camera, CanvasTexture, CustomBlending, Group, LinearMipmapLinearFilter, Matrix4, Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, Quaternion, ShaderMaterial, Vector3, type IUniform } from "three";
import { NOISE } from "../glsl";
import { AIRY_PART, AIRY_RAW, FLAME } from "../plasma";
import { ss } from "../util";

export type Pose = { at: Vector3; turn: Quaternion; fov: number };
/** x, y: left and upper edge on the screen, -1 … 1; tall: height of a line, share of the screen; far: metres from the lens. */
export type Spot = { x: number; y: number; tall: number; far: number };
export type Sign = {
  lines: string[];
  /** Lines on phones, where the width is small. */
  narrow?: string[];
  from: number;
  to: number;
  wide: Spot;
  phone: Spot;
  /** How much of the camera's way it does not follow: 0 stays on the screen, 1 stays in the world. */
  hold: number;
};

const EM = 200;
const LEAD = 1.0;

const VERT = "varying vec2 vU; varying vec3 vP; void main(){ vU=uv; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }";
const FRAG = /* glsl */ `
varying vec2 vU; varying vec3 vP; uniform sampler2D tT; uniform vec3 uEye; uniform float uShow,uCut,uSpark,uTime,uFlash,uGlowT,uWideT; ${NOISE}${FLAME}${AIRY_RAW}${AIRY_PART}
void main(){ vec2 u=vU; float m=1.;
  // Broken in two like the rock: the halves slide along the break until they meet.
  if(uCut>.0005){ vec2 q=(u-.5)*vec2(uWideT,1.); float side=sign(q.x*.92-q.y*.39+.32); vec2 o=vec2(.39,.92)*side*uCut; u+=o/vec2(uWideT,1.); q=(u-.5)*vec2(uWideT,1.); if(u.x<0.||u.x>1.||u.y<0.||u.y>1.) m=0.; }
  float a=texture2D(tT,u).a*m;
  // Uncovered from left to right by a front that glows like the edge of burning paper.
  float n=vn(vU*vec2(uWideT,1.)*5.)*.6+vn(vU*vec2(uWideT,1.)*17.)*.4; float w=uShow*1.5-vU.x*.85-(.35-n*.35)+.0; float on=smoothstep(0.,.10,w); float edge=on*(1.-smoothstep(.04,.30,w));
  float dist=distance(vP,uEye); vec3 c=vec3(.98,.89,.825)*(.92+.08*sin(vU.x*5.-uTime*.5))+vec3(1.,.42,.14)*uGlowT*(1.-vU.y)*.4+vec3(1.,.72,.5)*uFlash*uSpark*2.6+flame(.8)*edge*1.1;
  a*=on; if(a<.004) discard; vec4 v=vec4(airyIn(c,dist),1.); gl_FragColor=vec4(v.rgb*a,a); }`;

export class Titles {
  readonly group = new Group();
  private items: { s: Sign; mesh: Mesh<PlaneGeometry, ShaderMaterial>[]; size: [number, number][] }[] = [];
  private pose: Pose = { at: new Vector3(), turn: new Quaternion(), fov: 40 };
  private m = new Matrix4();
  private v = new Vector3();
  private byHand = new Quaternion();
  private none = new Quaternion();
  private moved = new Vector3();
  /** The sheet that stands in the cave: how much of it shows, and the way into it. */
  readonly mirror = { show: 0, into: new Matrix4(), texture: null as CanvasTexture | null };

  constructor(u: Record<string, IUniform>, signs: Sign[], private reflected: number, low: boolean) {
    const font = getComputedStyle(document.documentElement).getPropertyValue("--font-inter") || "Inter, Arial";
    for (const s of signs) {
      const kinds = [s.lines, s.narrow ?? s.lines].map((lines) => {
        const cv = document.createElement("canvas");
        const g = cv.getContext("2d")!;
        const k = low ? 0.62 : 1;
        const em = EM * k;
        const set = () => {
          g.font = `400 ${em}px ${font}`;
          (g as unknown as { letterSpacing: string }).letterSpacing = `${-0.05 * em}px`;
          g.textBaseline = "alphabetic";
        };
        set();
        const wide = Math.max(...lines.map((l) => g.measureText(l).width)) + em * 0.16;
        cv.width = Math.ceil(wide);
        cv.height = Math.ceil(em * (LEAD * lines.length + 0.3));
        set();
        lines.forEach((l, i) => {
          const y = em * (0.9 + LEAD * i);
          g.globalCompositeOperation = "source-over";
          g.fillStyle = "#fff";
          g.fillText(l, em * 0.06, y);
        });
        // A little is taken off all round: a finer cut than the page's lightest one.
        g.globalCompositeOperation = "destination-out";
        g.lineWidth = em * 0.013;
        g.lineJoin = "round";
        lines.forEach((l, i) => g.strokeText(l, em * 0.06, em * (0.9 + LEAD * i)));
        const t = new CanvasTexture(cv);
        t.minFilter = LinearMipmapLinearFilter;
        t.anisotropy = low ? 4 : 8;
        const mesh = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({
          uniforms: { ...u, tT: { value: t }, uShow: { value: 0 }, uCut: { value: 0 }, uSpark: { value: 0 }, uGlowT: { value: 0 }, uWideT: { value: cv.width / cv.height } },
          vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
        }));
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        mesh.renderOrder = 3;
        mesh.visible = false;
        this.group.add(mesh);
        return { mesh, size: [cv.width / em, cv.height / em] as [number, number], t };
      });
      if (signs.indexOf(s) === reflected) this.mirror.texture = kinds[0].t;
      this.items.push({ s, mesh: kinds.map((k) => k.mesh), size: kinds.map((k) => k.size) });
    }
  }

  /** `look`: the lens at a place of the story, without hand and breath. */
  update(s: number, aspect: number, portrait: number, shift: number, lift: number, lens: Camera, look: (s: number, out: Pose) => void, own: (i: number, m: ShaderMaterial) => void) {
    const phone = portrait > 0.5 ? 1 : 0;
    // Where the hand has moved the lens: the words follow most of it, so that they never leave the picture.
    look(s, this.pose);
    this.byHand.copy(lens.quaternion).multiply(this.pose.turn.invert());
    this.moved.copy(lens.position).sub(this.pose.at);
    this.byHand.slerp(this.none, 0.25);
    this.items.forEach((o, i) => {
      const { from, to, wide, phone: small, hold } = o.s;
      const show = ss(from, from + 0.26, s) * 1;
      const gone = ss(to, to - 0.16, s);
      const on = s > from && s < to;
      o.mesh.forEach((m, k) => (m.visible = on && k === phone));
      if (i === this.reflected) this.mirror.show = on ? show * gone : 0;
      if (!on) return;
      const mesh = o.mesh[phone];
      const spot = phone ? small : wide;
      const mid = (from + to) / 2;
      look(s + (mid - s) * hold, this.pose);
      const { at, turn, fov } = this.pose;
      turn.premultiply(this.byHand);
      at.addScaledVector(this.moved, 0.75);
      const half = Math.tan((fov * Math.PI) / 360) * spot.far;
      const [w, h] = o.size[phone];
      // Never wider than the picture.
      const line = Math.min(spot.tall * 2 * half, (half * aspect * (1 - spot.x - 0.05)) / w);
      this.v.set((spot.x - shift) * half * aspect + (w * line) / 2, (spot.y - lift) * half - (h * line) / 2, -spot.far);
      this.m.makeTranslation(this.v);
      mesh.matrix.compose(at, turn, this.v.set(1, 1, 1)).multiply(this.m).multiply(this.m.makeScale(w * line, h * line, 1));
      mesh.matrixWorldNeedsUpdate = true;
      const un = mesh.material.uniforms;
      un.uShow.value = Math.min(show, gone);
      own(i, mesh.material);
      if (i === this.reflected) this.mirror.into.copy(mesh.matrix).invert();
    });
  }
}
