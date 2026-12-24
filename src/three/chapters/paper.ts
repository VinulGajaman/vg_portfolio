/**
 * Expertise, "One Sheet of Paper". The sparks behind the giant's eye turn out to be holes in a sheet of black paper with
 * the light behind it. The sheet is cut along its spiral and falls open, the visitor slides down on it and is thrown off
 * its end; a loose sheet folds itself into a plane, and below them the land folds itself up into mountains.
 *
 * s counts screens scrolled, 0 … LENGTH.expertise + 1. The first picture is the last one of the giant, spark by spark.
 */
import {
  BufferAttribute, BufferGeometry, CanvasTexture, CustomBlending, DepthTexture, DoubleSide, Float32BufferAttribute, HalfFloatType, InstancedBufferAttribute,
  InstancedBufferGeometry, LessEqualCompare, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, NoBlending, OneFactor, OrthographicCamera, PerspectiveCamera, PlaneGeometry,
  Points, Quaternion, Scene, ShaderMaterial, UnsignedIntType, Vector2, Vector3, Vector4, WebGLRenderTarget, ZeroFactor, type IUniform, type Material, type Texture,
} from "three";
import { expertise, expertiseRows } from "@/content/expertise";
import { AIRC, BOX, SHADE, SUNC } from "../paper/glsl";
import { drawSheets } from "../paper/sheets";
import { Dart } from "../paper/dart";
import { land, middle } from "../paper/land";
import { SHAPE, sheet } from "../paper/shapes";
import { RING, Track, roll, round, strip } from "../paper/track";
import { Book } from "../paper/book";
import { Waves, float } from "../paper/waves";
import { Clouds } from "../paper/clouds";
import { Flock } from "../paper/flock";
import { GLOW, Lamps } from "../paper/lamps";
import { NOISE } from "../glsl";
import { Fullscreen } from "../post";
import { LENGTH } from "../script";
import type { Chapter, Ctx } from "../types";
import { clamp, damp, lerp, rng, ss } from "../util";
import { cradleView, type Cradle } from "./cradle";
import { CORE, VOID } from "./giant";
import type { Tale } from "./tale";

const SUN = new Vector3(0.2, 0.235, -1).normalize();
/** Height of the black sheet over the land. */
const HIGH = 120;
/** How far the spiral is wound when it is cut; how much lower every turn of it hangs. */
const WOUND = 78;
const PITCH = 7.4;
/** The cut begins here, metres from the middle. */
const RIM = 17;
const OUTER = 95;
/** The story, in screens. */
const CUT = 0.62;
const RIDE = 0.98;
const OFF = 1.96;
/** A piece of the strip is cut round, and comes off. */
const TRACE = 1.5;
const LIFT = 1.86;
const LEVEL = 3.05;
const PACE = 62;
const SHOW = 3.32;
const GONE = 4.42;
/** The plane is a flat sheet again here, before it is folded into the boat. */
const FLAT = 6.3;

const f = (n: number) => n.toFixed(5);
const wound = (r: number, t: number) => (t * 0.55) / (1 + r * 0.16);
/** Angle of the middle of an arm, r metres out, once the spiral stands still; and back. */
const angle = (r: number) => 2.3 * Math.log(r) - wound(r, WOUND);
const radius = (() => {
  const n = 900;
  const rs = Array.from({ length: n }, (_, i) => 0.12 * Math.pow(OUTER / 0.12, i / (n - 1)));
  const as = rs.map(angle);
  return (a: number) => {
    let [lo, hi] = [0, n - 1];
    if (a <= as[0]) return rs[0];
    if (a >= as[hi]) return rs[hi];
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (as[m] > a) hi = m;
      else lo = m;
    }
    return lerp(rs[lo], rs[hi], (a - as[lo]) / (as[hi] - as[lo]));
  };
})();
const START = angle(RIM);
/** How deep the strip hangs at this angle when it is open. */
const deep = (a: number) => {
  const x = Math.max(0, START - a) / (2 * Math.PI);
  return (PITCH * x * x) / (x + 0.45);
};
const DEEP = `float deep(float a){ float x=max(0.,${f(START)}-a)/6.28318; return ${f(PITCH)}*x*x/(x+.45); }`;
/** The slide ends where the strip points straight at the valley. */
const [FROM, TO, ARM] = (() => {
  const want = angle(5);
  const n = Math.round(want / Math.PI);
  return [angle(11.5), n * Math.PI, ((n % 2) + 2) % 2];
})();
/** Middle of the piece that comes off. */
const PIECE_AT = TO - 0.14;
const WIDE = 0.98;
/** When the lens goes through the hole, as a share of the fall. */
const HOLE = 0.085;

/** Where the five lanterns wait, and how the next scene is turned to face the spiral. */
export const HOME = new Vector3(0, 57.5, -992);
const FACE = 0.7;
/** The titles: words in every line, and when each is there. */
const WORDS = [[1, 1, 2], [2, 1, 1], [1, 1], [1, 1], [3, 1], [2, 2]];
const TIMES = [[2.85, 4.56], [4.56, 5.8], [6.15, 7.75], [7.75, 8.82], [9.15, 10.45], [10.6, 11.9]];
const KEEP: Record<string, string> = { ai: "AI", devops: "DevOps", web3: "Web3" };
const calm = (t: string) => {
  const s = t.toLowerCase().replace(/[a-z0-9]+/g, (w) => KEEP[w] ?? w);
  return s[0].toUpperCase() + s.slice(1);
};
/** Values at given moments, and softly between them. */
const by = (keys: number[][], s: number) => {
  let i = 0;
  while (i < keys.length - 2 && s >= keys[i + 1][0]) i++;
  return lerp(keys[i][1], keys[i + 1][1], ss(keys[i][0], keys[i + 1][0], s));
};
const LENS = [[4.6, 46], [5.6, 60], [6.0, 60], [6.6, 46], [7.5, 46], [8.0, 58], [9.0, 62], [10.3, 62], [11.0, 50], [11.6, 46], [12, 36]];
const FOCUS = [[4.6, 60], [5.4, 40], [6.0, 30], [6.5, 26], [7.4, 26], [8.0, 34], [9.2, 15], [10.3, 15], [10.9, 34], [11.6, 30], [12, 18]];

type U = Record<string, IUniform>;

export class Paper implements Chapter {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(38, 1, 0.05, 2400);
  readonly fov = 38;
  readonly shots = [0.25, 0.8, 1.4, 2.4, 3.8, 5.2, 5.9, 6.9, 8.1, 9.5, 10.1, 11.1, 11.8, 12.5].map((s) => s / 13);
  /** What is really there; `scene` only shows the finished picture of it. */
  readonly also: Scene[];
  private world = new Scene();
  private u: U;
  private fs = new Fullscreen();
  private shot: WebGLRenderTarget;
  private soft: WebGLRenderTarget;
  private rays: WebGLRenderTarget;
  private shadow: WebGLRenderTarget;
  private sunlens = new OrthographicCamera(-62, 62, 62, -62, 1, 420);
  private mSoft: ShaderMaterial;
  private mRays: ShaderMaterial;
  private p: U;
  private strips: Mesh;
  private holes: Points;
  private land: Mesh;
  private rest: Mesh;
  private dart = new Dart();
  private plane: Mesh;
  private sign: Mesh<PlaneGeometry, ShaderMaterial>;
  private flakes: Mesh;
  private casters: { mesh: Mesh; own: Material; cast: Material }[] = [];
  private at = 0;
  private fresh = true;
  private held = false;
  private crush = 0;
  private crushV = 0;
  private lean = new Vector2();
  private leanV = new Vector2();
  private pin = new Matrix4();
  private a = new Vector3();
  private b = new Vector3();
  private c = new Vector3();
  private d = new Vector3();
  private e = new Vector3();
  private up = new Vector3();
  private q = new Quaternion();
  private q2 = new Quaternion();
  private q3 = new Quaternion();
  private m = new Matrix4();
  /** The next scene, for the last picture. */
  next: Cradle | null = null;
  /** The next scene has no lens blur: this one gives it up before. */
  sharp = false;
  private lie = new Matrix4();
  private sides = [new Vector3(), new Vector3(), new Vector3()] as const;
  private track: Track;
  private book: Book;
  private waves: Waves;
  private clouds: Clouds;
  private flock: Flock;
  readonly lamps: Lamps;
  /** The same sheet as the plane, for everything that comes after it. */
  private hero: Mesh;
  private heroU: U;
  private words: { texture: Texture; tall: number; wide: number }[] = [];
  private word = -1;
  private g = new Vector3();
  private hold = new Quaternion();
  private hole = new Vector3();
  private sheets: readonly WebGLRenderTarget[];

  constructor(private ctx: Ctx, private tale: Tale) {
    const low = ctx.tier === "low";
    const { giant } = tale;
    this.also = [this.world];
    this.sheets = drawSheets(ctx.renderer, low);
    const side = low ? 1024 : 2048;
    const depth = new DepthTexture(side, side, UnsignedIntType);
    depth.compareFunction = LessEqualCompare;
    depth.minFilter = depth.magFilter = LinearFilter;
    this.shadow = new WebGLRenderTarget(side, side, { depthTexture: depth });
    ctx.renderer.initRenderTarget(this.shadow);
    const rt = (samples: number, depthBuffer: boolean) => new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples, depthBuffer, minFilter: LinearFilter, magFilter: LinearFilter });
    this.shot = rt(low ? 2 : 4, true);
    this.soft = rt(0, false);
    this.rays = rt(0, false);

    // The directions of the giant's eye, in this world: right, up, forward. Its forward leans down here.
    const [x, y, z] = [new Vector3(0.94, 0.56 * 0.34, 0.83 * 0.34), new Vector3(0.34, -0.56 * 0.94, -0.83 * 0.94), new Vector3(0, -0.83, 0.56)].map((v) => v.normalize());
    this.pin.makeBasis(x, y, z);
    const e = this.pin.elements;
    const { camera: cam } = this;
    const u: U = (this.u = {
      uS: { value: SUN }, uEye: { value: cam.position }, uTime: { value: 0 }, uDens: { value: 0.0042 }, uPara: { value: new Vector3() }, uInv: { value: cam.projectionMatrixInverse }, uCam: { value: cam.matrixWorld },
      tFib: { value: this.sheets[0].texture }, tCrum: { value: this.sheets[1].texture }, tCast: { value: depth }, uCastM: { value: new Matrix4() }, uLamp: { value: new Vector4() }, uShade: { value: 0 },
      uPin: { value: [e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10]] }, uEyeT: { value: 0 }, uTw: { value: 0 }, uFlat: { value: 0 }, uOpen: { value: 0 }, uCut: { value: 0 }, uShown: { value: 0 }, uDots: { value: 1 }, uHole: { value: 1 },
      uFront: { value: 0 }, uPress: { value: new Vector4(0, 0, 0, 10) }, uPiece: { value: new Matrix4() }, uPieceM: { value: new Matrix4() }, uTear: { value: new Vector3() }, uNight: { value: 0 }, uDusk: { value: 0 }, uSea: { value: new Vector3() }, uCalm: { value: 0 }, uKeep: { value: new Vector4() }, uRead: { value: new Vector4() }, uDay: { value: 1 }, uFall: { value: 0 },
    });
    const VOID2 = VOID.replaceAll("uTime", "uEyeT").replaceAll("uIn", "uPin").replace("uniform mat3 uPin;", "uniform mat3 uPin; uniform float uEyeT;");
    const add = (m: Mesh | Points, order = 0) => {
      m.frustumCulled = false;
      m.renderOrder = order;
      this.world.add(m);
      return m;
    };

    // The piece of the strip that becomes the plane: distance to its edge, and how far round it a place is.
    const PIECE = /* glsl */ `uniform mat4 uPiece,uPieceM; uniform vec3 uTear; float piece(vec3 p,out float turn){ vec3 q=(uPiece*vec4(p,1.)).xyz; q.z+=.113; turn=fract(atan(q.x,q.z)/6.28318+.5); vec2 d=abs(q.xz)-vec2(.5,.707); return abs(q.y)>.5?9.:max(d.x,d.y); }`;
    // The sky.
    const tri = new BufferGeometry();
    tri.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    add(new Mesh(tri, new ShaderMaterial({
      uniforms: u, depthTest: false, depthWrite: false, blending: NoBlending,
      vertexShader: "varying vec3 vD; uniform mat4 uInv,uCam; void main(){ vec4 q=uInv*vec4(position.xy,1.,1.); vD=(uCam*vec4(q.xyz/q.w,0.)).xyz; gl_Position=vec4(position.xy,1.,1.); }",
      fragmentShader: `varying vec3 vD; ${AIRC}${BOX} void main(){ float o; vec3 d=normalize(vD); vec3 c=box(d,o); c=mix(c,airc(d),(1.-o*.6)*(.30*smoothstep(.20,-.05,d.y)+.62*smoothstep(.085,-.005,d.y))); gl_FragColor=vec4(c,900.); }`,
    })), -10);

    this.strips = add(new Mesh(this.spiral(low), new ShaderMaterial({
      uniforms: u, side: DoubleSide, blending: NoBlending,
      vertexShader: `attribute vec4 aS; varying vec3 vP,vL; varying vec4 vS; uniform float uOpen; ${DEEP} void main(){ vS=aS; vec3 p=position; vL=p; p.y+=${f(HIGH)}-deep(aS.x)*uOpen-step(15.,aS.w)*.01; vP=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: `varying vec3 vP,vL; varying vec4 vS; uniform float uCut,uShown,uOpen; ${SHADE(low)}${VOID2}${PIECE}
      void main(){ vec3 V=vP-uEye; float t=length(V); V/=t; vec3 n=face(cross(dFdx(vP),dFdy(vP))); if(dot(n,V)>0.) n=-n; float top=step(0.,n.y);
        // Cut: the edge lets the light by, then the strips come apart.
        float w=max((1.-abs(vS.y))*vS.z,0.); float run=smoothstep(0.,1.6,uCut-(vS.x+${f(-START + 22)})); float ring=1.-step(9.,vS.w); if(uOpen>.001&&ring>.5&&w<.016*uOpen) discard; float cap=step(15.,vS.w); if(cap>.5&&uOpen>.02) discard;
        vec3 c=paper(vP,n,vL.xz*1.35,mix(vec3(.62,.36,.22),vec3(.030,.0205,.0165),top),mix(.10,.0,top),1.,.35,t);
        float px=t*.0011; c+=top*vec3(.055,.0165,.0070)*pow(1.-max(dot(n,-V),0.),3.);
        c+=ring*run*vec3(1.,.36,.085)*(exp(-w/(.012+px))*2.6+exp(-w*9.)*.10*(1.+uOpen));
        if(uTear.x>0.){ float u,d=piece(vP,u); if(uTear.y>.5&&d<0.) discard; float on=smoothstep(0.,.02,uTear.x*1.03-u); c+=on*vec3(1.,.36,.085)*(exp(-abs(d)/(.006+px))*3.4+exp(-abs(d)*22.)*.30); }
        c=airy(c,V,t*uOpen); c+=cap*uShown*vec3(1.,.36,.085)*.5; c=mix(inner(V),c,uShown); gl_FragColor=vec4(c,t); }`,
    }))) as Mesh;

    // The sparks of the eye, the same ones; now holes in the sheet.
    this.holes = add(new Points(giant.spiral.geometry, new ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
      vertexShader: `attribute vec4 iA; varying vec4 vC; uniform float uEyeT,uTw,uFlat,uDots,uOpen,uHole; uniform vec3 uEye; uniform vec4 uLamp; ${DEEP}${PIECE}
      void main(){ float r=iA.x, a=iA.y-uTw*.55/(1.+r*.16), n=fract(iA.w*7.31); float j=floor((iA.y-2.3*log(r))/3.14159265+.5);
        vec3 p=vec3(cos(a)*r,${f(HIGH)}-iA.z*(1.-uFlat)+.012*uFlat-deep(a-j*3.14159265)*uOpen,sin(a)*r); float in1=0.; if(uTear.y>.5){ float u; if(piece(p,u)<0.){ in1=1.; p=(uPieceM*vec4((uPiece*vec4(p,1.)).xyz,1.)).xyz; } } vec4 v=viewMatrix*vec4(p,1.); float z=max(-v.z,.01); gl_Position=projectionMatrix*v;
        float s=.060*(.5+1.5*n*n*n)*uDots/z; float tw=.72+.28*sin(uEyeT*(2.+5.*iA.w)+iA.w*80.); s*=mix(1.,.62,uFlat);
        float l=tw*min(1.,s*s/1.6)*smoothstep(.6,3.,z)*(1.5+1.3*smoothstep(9.,1.5,r)); vec3 e=p-uLamp.xyz; l*=1.+uFlat*uLamp.w*2.4*exp(-dot(e,e)*.10); s=clamp(s,1.3,mix(26.,15.,uFlat)); vC=vec4(mix(vec3(1.,.225,.030),vec3(1.,.58,.36),step(.80,iA.w)*.8)*l*1.25*mix(uHole,uTear.z,in1),uFlat); gl_PointSize=s;
        if(-v.z<.5) gl_Position=vec4(2.,2.,2.,1.); }`,
      fragmentShader: "varying vec4 vC; void main(){ vec2 q=gl_PointCoord*2.-1.; float r=dot(q,q); if(r>1.) discard; float a=(1.-r)*(1.-r)*1.8, b=smoothstep(.36,.16,r)*2.3+(1.-r)*(1.-r)*.35; gl_FragColor=vec4(vC.rgb*mix(a,b,vC.w),0.); }",
    })), 6) as Points;

    // The land.
    const FOLD = /* glsl */ `
    attribute vec4 aMore,aEdge; uniform float uFront,uTime; uniform vec4 uPress;
    vec3 fold(out float k){ vec3 p=position; float d=(uFront-(-p.z))*.030-aMore.y*.22-abs(p.x)*.006; float e=max(d,0.); k=1.-exp(-e*3.4)*cos(e*5.2); float r=min(k,1.);
      p.y=p.y*k+.05; p.x*=1.+.30*(1.-r);
      vec2 q=p.xz-uPress.xy; float h=exp(-dot(q,q)/(uPress.w*uPress.w)); vec3 j=vec3(aMore.y,aMore.z,fract(aMore.y*7.+aMore.z*3.))-.5; p+=j*vec3(2.2,3.6,2.2)*h*uPress.z; p.y+=h*uPress.z*1.6; return p; }`;
    // The light behind the black sheet comes down through its open spiral.
    const FALL = /* glsl */ `
    uniform float uFall; vec3 fall(vec2 p){ p/=1.75; float r=length(p)+.001; float a=atan(p.y,p.x)-2.3*log(r)+${f(WOUND * 0.55)}/(1.+.16*r); float w=.5+.5*cos(2.*a+uTime*.05); float k=mix(.42,smoothstep(.30,.86,w),smoothstep(3.,9.,r)); return vec3(1.,.43,.155)*uFall*k*exp(-r*r/620.)*1.9; }`;
    const ground = new ShaderMaterial({
      uniforms: u, side: DoubleSide, blending: NoBlending,
      vertexShader: `varying vec3 vP,vB; varying vec2 vU; varying float vO,vK; flat varying vec3 vF; ${FOLD} void main(){ float k; vec3 p=fold(k); vP=p; vU=position.xz; vO=aMore.x; vK=min(k,1.); vF=aEdge.xyz; float c=floor(aMore.w*2.55+.5); vB=vec3(1.-min(c,1.),1.-abs(c-1.),max(c-1.,0.)); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: `varying vec3 vP,vB; varying vec2 vU; varying float vO,vK; flat varying vec3 vF; ${SHADE(low)}${FALL}
      void main(){ vec3 V=vP-uEye; float t=length(V); V/=t; vec3 n=face(cross(dFdx(vP),dFdy(vP))); if(dot(n,V)>0.) n=-n; float kk=clamp(vK,0.,1.), oo=clamp(vO,0.,1.); vec3 bb=clamp(vB,0.,1.); float ao=mix(1.,oo*oo*1.25+.12,kk);
        // The folds themselves: the coat of the paper is worn there.
        vec3 g=bb/max(fwidth(vB),vec3(1e-5)); vec3 l=exp(-bb*bb*196.)*vF; float near=exp(-t*.02); float crease=max(l.x,max(l.y,l.z))*kk; vec3 h=exp(-g*g*.6)*vF; float line1=max(h.x,max(h.y,h.z))*kk;
        vec3 al=vec3(.80,.665,.545)*(1.-.10*crease*near); vec3 c=paper(vP,n,vU,al,.62,ao,.10+.12*kk,t); c+=al*fall(vP.xz)*max(n.y,0.); c*=1.+line1*.22*near;
        // Before it folds, the sheet only shows where it will: the pattern of its creases.
        vec3 z=exp(-g*g*.35)*vF; c*=1.-(1.-kk)*.24*smoothstep(.3,.75,max(z.x,max(z.y,z.z)))*exp(-t*.006); gl_FragColor=vec4(airy(c,V,t),t); }`,
    });
    this.land = add(new Mesh(land(low), ground)) as Mesh;
    // The sheet has no end.
    this.rest = add(new Mesh(new PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2).translate(0, -1.6, -200), new ShaderMaterial({
      uniforms: u, blending: NoBlending,
      vertexShader: "varying vec3 vP; void main(){ vP=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }",
      fragmentShader: `varying vec3 vP; ${SHADE(low)}${FALL} void main(){ vec3 V=vP-uEye; float t=length(V); V/=t; vec3 al=vec3(.80,.665,.545)*mix(vec3(1.),vec3(.34,.17,.11),uDusk); gl_FragColor=vec4(airy(paper(vP,vec3(0.,1.,0.),vP.xz,al,0.,1.,.10,t)+al*fall(vP.xz),V,t),t); }`,
    }))) as Mesh;

    // The plane.
    const plane = new ShaderMaterial({
      uniforms: u, side: DoubleSide, blending: NoBlending,
      vertexShader: "attribute vec2 aUv; attribute float aThick; varying vec3 vP; varying vec2 vU; varying float vT; void main(){ vU=aUv*3.; vT=aThick; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }",
      fragmentShader: `varying vec3 vP; varying vec2 vU; varying float vT; ${SHADE(low, 0.42)}
      void main(){ vec3 V=vP-uEye; float t=length(V); V/=t; vec3 n=face(cross(dFdx(vP),dFdy(vP))); if(dot(n,V)>0.) n=-n; vec3 c=paper(vP,n,vU,gl_FrontFacing?vec3(.92,.84,.76):vec3(.034,.023,.018),gl_FrontFacing?1.15/(vT*.75+.25):.35/(vT*.75+.25),1.,.22,t); gl_FragColor=vec4(airy(c,V,t),t); }`,
    });
    this.plane = add(new Mesh(this.dart.geometry, plane)) as Mesh;
    this.plane.matrixAutoUpdate = false;

    // The title: letters cut out of a sheet that stands up like a folded letter.
    [expertise.title.join(" "), ...expertiseRows.map((r) => r.title)].forEach((t, i) => this.words.push(this.letters(calm(t), WORDS[i])));
    this.words.forEach((w) => ctx.renderer.initTexture(w.texture));
    const cut = this.words[0];
    const [cols, rows] = [6, 6];
    const SIGN = `uniform float uUp; uniform vec2 uWide,uTurn; varying vec2 vU; varying vec3 vP; varying float vZig;
    vec3 stand(){ vec2 q=uv; float n=${f(rows)}, a=(1.-uUp)*1.50+.045; float v=q.y*n, i=floor(min(v,n-.001)), r=v-i; float h=uWide.y/n; float zig=mod(i,2.)<.5?r:1.-r; vZig=zig; float x=(q.x-.5)*uWide.x; float bend=abs(fract(q.x*${f(cols / 2)})*2.-1.); float b=uTurn.x, k=uTurn.y+1e-3; vec2 d=vec2(sin(b+k*q.x)-sin(b),cos(b)-cos(b+k*q.x))*uWide.x/k; return vec3(d.x-.5*uWide.x,(i+r)*h*cos(a),(zig*h*sin(a))+bend*uWide.x*.006-d.y); }`;
    const own: U = { ...u, tT: { value: cut.texture }, uUp: { value: 0 }, uWide: { value: new Vector2(cut.wide, cut.tall) }, uTurn: { value: new Vector2() }, uSelf: { value: 0 }, uPale: { value: 1 }, uWrite: { value: 0 } };
    const LETTER = `uniform sampler2D tT; uniform float uWrite; ${NOISE}
    float hole(vec2 u,out float edge){ float n=vn(u*vec2(26.,13.))*.6+vn(u*vec2(90.,45.))*.4; float w=uWrite*1.45-u.x*.95-(.32-n*.32); float on=smoothstep(0.,.012,w); edge=smoothstep(-.035,0.,w)*(1.-smoothstep(.0,.10,w)); return texture2D(tT,u).r*on; }`;
    const signOwn = new ShaderMaterial({
      uniforms: own, side: DoubleSide, blending: NoBlending,
      vertexShader: `${SIGN} void main(){ vU=uv; vec4 w=modelMatrix*vec4(stand(),1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `varying vec2 vU; varying vec3 vP; varying float vZig; uniform vec2 uWide; uniform float uSelf,uPale; ${SHADE(low).replace(NOISE, "")}${LETTER}
      void main(){ vec3 V=vP-uEye; float t=length(V); V/=t; float e; vec2 u=vU; float torn=min(min(u.x,1.-u.x)*uWide.x/uWide.y,1.-u.y)-.006-.010*vn(u*vec2(60.,30.))-.006*vn(u*vec2(240.,120.)); if(torn<0.) discard;
        float a=hole(u,e); float m=fwidth(a)+.02; float open=smoothstep(.5-m,.5+m,a);
        vec3 n=face(cross(dFdx(vP),dFdy(vP))); if(dot(n,V)>0.) n=-n; vec3 c=paper(vP,n,u*uWide*.55,vec3(.46,.27,.17)*uPale,.085,1.,.06,t);
        // The sun stands behind the sheet, and shows through it as a soft spot.
        float k=max(dot(V,uS),0.); c+=vec3(1.,.30,.075)*(pow(k,70.)*.16+pow(k,900.)*.8)*(.7+.5*texture2D(tFib,u*vec2(9.,5.)).b); float zz=clamp(vZig,0.,1.); c*=1.-.28*exp(-min(zz,1.-zz)*26.); c+=vec3(1.,.55,.28)*exp(-torn*160.)*.55;
        float halo=texture2D(tT,u,4.5).r*uWrite; c+=vec3(1.,.27,.055)*halo*halo*.16*(1.-open); c+=vec3(1.,.42,.11)*e*texture2D(tT,u,1.).r*5.;
        c+=vec3(1.,.20,.030)*uSelf*(.10+.16*exp(-(1.-u.y)*2.)+.5*halo*halo); c=airy(c,V,t*.45); vec3 l=mix(vec3(1.75,1.10,.70),vec3(3.6,1.95,1.02),pow(k,20.)); c=mix(c,l,open); gl_FragColor=vec4(c,t); }`,
    });
    this.sign = add(new Mesh(new PlaneGeometry(1, 1, 60, 48), signOwn), 1) as Mesh<PlaneGeometry, ShaderMaterial>;
    this.sign.matrixAutoUpdate = false;

    // The worlds after the valley, and the sheet that goes on through all of them.
    this.track = new Track([4.25, 4.4, 4.55, 4.7].map((s) => { const v = this.way(s, this.a); return [s, v.x, v.y, v.z] as [number, number, number, number]; }));
    this.book = new Book(u, low);
    this.waves = new Waves(u, low);
    this.clouds = new Clouds(u, low);
    this.flock = new Flock(u, low);
    this.lamps = new Lamps(u, low);
    [this.book.mesh, this.waves.mesh, this.clouds.mesh, this.flock.mesh, this.flock.strip, this.lamps.mesh, this.lamps.five].forEach((m) => add(m));
    this.heroU = { ...u, uForm: { value: new Vector3() }, uBeat: { value: 0 } };
    this.hero = add(new Mesh(sheet(), new ShaderMaterial({
      uniforms: this.heroU, side: DoubleSide, blending: NoBlending,
      vertexShader: `varying vec3 vP,vQ; varying vec2 vU; uniform vec3 uForm; uniform float uBeat; ${SHAPE} void main(){ vU=aUv*vec2(3.,4.2); vec4 w=modelMatrix*vec4(form(uForm,uBeat),1.); vQ=vec3(aLamp.y/.62,aUv.x,fk(uForm.z)); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `varying vec3 vP,vQ; varying vec2 vU; uniform vec3 uForm; ${SHADE(low, 0.42)}${GLOW}
      void main(){ vec3 V=vP-uEye; float t=length(V); V/=t; vec3 n=face(cross(dFdx(vP),dFdy(vP))); if(dot(n,V)>0.) n=-n; bool cream=mix(0.,1.,step(.5,max(uForm.x,max(uForm.y,uForm.z))))>.5||gl_FrontFacing; vec3 c=paper(vP,n,vU,cream?vec3(.92,.84,.76):vec3(.034,.023,.018),cream?.42:.10,1.,.22,t);
        c=mix(c,lantern(vQ.x,vQ.y,gl_FrontFacing!=true,.88+.12*sin(uTime*7.+18.),n,V)*.8,uForm.z*smoothstep(.35,1.,vQ.z)); c*=1.+.6*uDusk*(1.-uForm.z); gl_FragColor=vec4(airy(c,V,t),t); }`,
    }))) as Mesh;
    this.hero.matrixAutoUpdate = false;

    // Scraps in the air.
    const count = low ? 130 : 320;
    const fg = new InstancedBufferGeometry();
    fg.setAttribute("position", new Float32BufferAttribute([-1, -0.7, 0, 1, -0.55, 0, -0.8, 0.8, 0, 0.7, 1, 0], 3));
    fg.setIndex([0, 1, 2, 2, 1, 3]);
    const by = rng(9);
    fg.setAttribute("iF", new InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, () => by()), 4));
    fg.instanceCount = count;
    this.flakes = add(new Mesh(fg, new ShaderMaterial({
      uniforms: u, side: DoubleSide, blending: NoBlending,
      vertexShader: `attribute vec4 iF; varying vec3 vP; uniform vec3 uEye; uniform float uTime,uHole; void main(){ vec3 B=vec3(46.,30.,60.); float t=uTime*(.5+iF.w); vec3 h=iF.xyz*B+vec3(sin(t*.7+iF.x*40.)*1.2,-t*.55,cos(t*.6+iF.y*30.)*1.2); vec3 p=uEye+mod(h-uEye,B)-B*.5; float a=t*(1.4+2.*iF.x)+iF.z*30., b=t*(1.1+1.6*iF.y); float s=.03+.055*iF.w*iF.w; vec3 q=position*s; q.xy=mat2(cos(b),-sin(b),sin(b),cos(b))*q.xy; q.yz=mat2(cos(a),-sin(a),sin(a),cos(a))*q.yz; p+=q; vP=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: `varying vec3 vP; ${AIRC} void main(){ vec3 V=vP-uEye; float t=length(V); V/=t; vec3 n=face(cross(dFdx(vP),dFdy(vP))); if(dot(n,V)>0.) n=-n; float l=dot(n,uS); vec3 c=vec3(.80,.66,.54)*(vec3(.30,.092,.037)+${SUNC}*max(l,0.))+${SUNC}*vec3(.80,.275,.068)*.7*max(-l,0.); gl_FragColor=vec4(airy(c,V,t),t); }`,
    })), 2) as Mesh;

    // What throws shadows.
    const dark = (vertexShader: string, uniforms: U, fragmentShader = "void main(){}") => new ShaderMaterial({ uniforms, side: DoubleSide, vertexShader, fragmentShader, colorWrite: false, blending: NoBlending });
    const cast = (mesh: Mesh, m: Material) => this.casters.push({ mesh, own: mesh.material as Material, cast: m });
    cast(this.land, dark(`${FOLD} void main(){ float k; gl_Position=projectionMatrix*viewMatrix*vec4(fold(k),1.); }`, u));
    cast(this.plane, dark("void main(){ gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }", u));
    cast(this.sign, dark(`${SIGN} void main(){ vU=uv; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(stand(),1.); }`, own, `varying vec2 vU; ${LETTER} void main(){ float e; if(hole(vU,e)>.5) discard; }`));

    cast(this.book.mesh, this.book.cast);
    cast(this.waves.mesh, this.waves.cast);
    cast(this.flock.strip, this.flock.cast);
    cast(this.hero, dark(`uniform vec3 uForm; uniform float uBeat; ${SHAPE} void main(){ gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(form(uForm,uBeat),1.); }`, this.heroU));
    // Their materials are made ready with the others: on a scene of their own, never drawn.
    const ahead = new Scene();
    this.casters.forEach((k) => ahead.add(new Mesh(k.mesh.geometry, k.cast)));
    this.also.push(ahead);

    // The lens: what is out of its focus melts away, and the light stands in the air.
    const p: U = (this.p = { t: { value: this.shot.texture }, tSoft: { value: this.soft.texture }, tRays: { value: this.rays.texture }, uAt: { value: new Vector2() }, uFocus: { value: 30 }, uWideOpen: { value: 0 }, uAspect: { value: 1 }, uGod: { value: 0 }, uPx: { value: new Vector2() } });
    const vs = "varying vec2 v; void main(){ v=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }";
    const COC = "uniform float uFocus,uWideOpen; float coc(float t){ return min(abs(1./uFocus-1./max(t,.05))*uWideOpen,.019); }";
    const pass = (fragmentShader: string) => new ShaderMaterial({ uniforms: p, vertexShader: vs, fragmentShader, depthTest: false, depthWrite: false, blending: NoBlending });
    this.mSoft = pass(`varying vec2 v; uniform sampler2D t; uniform float uAspect; ${COC}
      void main(){ vec4 m=textureLod(t,v,0.); float r0=coc(m.a); vec3 c=min(m.rgb,vec3(14.)); float w=1., far=r0; for(int i=0;i<${low ? 14 : 26};i++){ float g=float(i)+.5, l=sqrt(g/${low ? "14." : "26."})*.019, a=g*2.39996; vec4 s=textureLod(t,v+vec2(cos(a)/uAspect,sin(a))*l,0.); float r=coc(s.a);
        // A point only spreads as far as its own blur; what lies behind a sharp thing stays behind it.
        if(s.a>m.a) r=min(r,r0*1.4+.0004); float k=smoothstep(l-.0016,l+.0016,r)/(1.+r*r*9000.); c+=min(s.rgb,vec3(14.))*k; w+=k; if(s.a<m.a) far=max(far,r*step(l,r)); } gl_FragColor=vec4(c/w,far); }`);
    this.mRays = pass(`varying vec2 v; uniform sampler2D t; uniform vec2 uAt; void main(){ float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); vec2 d=(uAt-v)*.92/${low ? "18." : "40."}; vec2 p=v+d*n; vec3 c=vec3(0.); float w=1., q=0.; for(int i=0;i<${low ? 18 : 40};i++){ vec3 s=min(textureLod(t,p,0.).rgb,vec3(5.)); float l=max(s.r,max(s.g,s.b)); c+=s*smoothstep(2.1,4.6,l)*w; q+=w; w*=${low ? ".965" : ".975"}; p+=d; } gl_FragColor=vec4(c/q,1.); }`);
    const show = new ShaderMaterial({
      uniforms: p, depthTest: false, depthWrite: false, blending: NoBlending, vertexShader: vs,
      fragmentShader: `varying vec2 v; uniform sampler2D t,tSoft,tRays; uniform float uGod; uniform vec2 uPx; ${COC} void main(){ vec4 a=texture2D(t,v), b=texture2D(tSoft,v); vec3 g=(texture2D(tRays,v+uPx).rgb+texture2D(tRays,v-uPx).rgb+texture2D(tRays,v+vec2(uPx.x,-uPx.y)).rgb+texture2D(tRays,v+vec2(-uPx.x,uPx.y)).rgb+texture2D(tRays,v+vec2(uPx.x*2.5,0.)).rgb+texture2D(tRays,v-vec2(uPx.x*2.5,0.)).rgb+texture2D(tRays,v+vec2(0.,uPx.y*2.5)).rgb+texture2D(tRays,v-vec2(0.,uPx.y*2.5)).rgb)*.125; float k=smoothstep(.0009,.0030,max(coc(a.a),b.a))*step(.0001,uWideOpen); vec3 c=mix(a.rgb,b.rgb,k)+g*uGod; gl_FragColor=vec4(c,1.); }`,
    });
    const screen = new Mesh(tri, show);
    screen.frustumCulled = false;
    this.scene.add(screen);
  }

  get passes() {
    return [this.mSoft, this.mRays];
  }

  /** The black sheet: two strips that wind to the middle, and the rest of it around them. */
  private spiral(low: boolean) {
    const at: number[] = [];
    const s: number[] = [];
    const idx: number[] = [];
    const point = (r: number, th: number, a: number, w: number, wide: number, ring: number) => {
      at.push(Math.cos(th) * r, 0, Math.sin(th) * r);
      s.push(a, w, wide, ring);
    };
    const net = (n: number, k: number, put: (i: number, j: number) => void) => {
      const o = at.length / 3;
      for (let i = 0; i <= n; i++) for (let j = 0; j <= k; j++) put(i / n, j / k);
      for (let i = 0; i < n; i++)
        for (let j = 0; j < k; j++) {
          const v = o + i * (k + 1) + j;
          idx.push(v, v + 1, v + k + 1, v + 1, v + k + 2, v + k + 1);
        }
    };
    const inner = angle(0.35);
    for (const arm of [0, 1]) {
      net(low ? 420 : 900, 6, (i, j) => {
        const a = lerp(START, inner, i);
        const [r0, r1] = [radius(a - Math.PI / 2), radius(a + Math.PI / 2)];
        point(lerp(r0, r1, j), a + arm * Math.PI, a, j * 2 - 1, (r1 - r0) / 2, 0);
      });
      net(40, 5, (i, j) => {
        const a = lerp(START - Math.PI, START, i);
        const r0 = radius(a + Math.PI / 2);
        // Its inner edge is the outer edge of the strips, one turn further on.
        point(lerp(r0, OUTER, j * j), a + arm * Math.PI, START + 1, -1 + j * 2, (OUTER - r0) / 2, 10);
      });
    }
    // The very middle, closed until the sheet is cut.
    net(24, 1, (i, j) => point(j * 1.1, i * Math.PI * 2, inner, 0, 1, 20));
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(at, 3));
    g.setAttribute("aS", new Float32BufferAttribute(s, 4));
    g.setIndex(new BufferAttribute(new Uint32Array(idx), 1));
    return g;
  }

  /** The words as holes: red is open. */
  private letters(words: string, count: number[]) {
    const low = this.ctx.tier === "low";
    const all = words.split(" ");
    const lines = count.map((n) => all.splice(0, n).join(" "));
    const em = low ? 150 : 250;
    const cv = document.createElement("canvas");
    const g = cv.getContext("2d", { willReadFrequently: false })!;
    const font = getComputedStyle(document.documentElement).getPropertyValue("--font-inter") || "Inter, Arial";
    const set = () => {
      g.font = `400 ${em}px ${font}`;
      (g as unknown as { letterSpacing: string }).letterSpacing = `${-0.045 * em}px`;
    };
    set();
    const wide = Math.max(...lines.map((l) => g.measureText(l).width));
    cv.width = Math.ceil(wide + em * 1.5);
    cv.height = Math.ceil(em * (lines.length * 1.02 + 1.35));
    g.fillStyle = "#000";
    g.fillRect(0, 0, cv.width, cv.height);
    set();
    g.fillStyle = "#fff";
    lines.forEach((l, i) => g.fillText(l, em * 0.75, em * (1.42 + i * 1.02)));
    const texture: Texture = new CanvasTexture(cv);
    texture.minFilter = LinearMipmapLinearFilter;
    texture.anisotropy = low ? 4 : 8;
    // Letters of one size on every sheet.
    const tall = (33 * cv.height) / (em * 4.41);
    return { texture, tall, wide: (tall * cv.width) / cv.height };
  }

  press() {
    this.held = true;
    return true;
  }
  release() {
    this.held = false;
  }
  enter() {
    this.fresh = true;
  }
  /** Its sun, night and air, for the scene that goes on from here. */
  get light() {
    return this.u;
  }

  private wideOn(deg: number, aspect: number) {
    return (Math.atan(Math.tan((deg * Math.PI) / 360) * Math.max(1, Math.min(1.75, 1.05 / aspect))) * 360) / Math.PI;
  }

  /** A place on the strip that carries the visitor, `over` it. */
  private ride(a: number, over: number, out: Vector3) {
    const r = radius(a);
    const th = a + ARM * Math.PI;
    return out.set(Math.cos(th) * r, HIGH - deep(a) + over, Math.sin(th) * r);
  }

  /** The way through the valley. */
  private way(s: number, out: Vector3) {
    const z = -46 - (s - LEVEL) * PACE;
    return out.set(middle(z) * 0.85, 13.5 + 3.5 * Math.sin(s * 2.1 + 0.4), z);
  }

  update(goal: number, dt: number, time: number) {
    const { u, camera: cam, ctx, tale, a, b, c, d, e, up } = this;
    const { pointer, portrait } = ctx;
    const { spiral } = tale.giant;
    const END = LENGTH.expertise;
    const first = this.fresh;
    this.fresh = false;
    goal *= END + 1;
    // It takes over from the giant exactly where that one is.
    if (first) this.at = goal < 0.35 && Math.abs(tale.at - LENGTH.stack - goal) < 0.6 ? Math.min(goal, tale.at - LENGTH.stack) : goal;
    this.at = damp(this.at, goal, 7 + 30 * ss(0.25, 0, goal), dt);
    const s = this.at;
    const { x: w, y: h } = ctx.size;
    const aspect = w / h;
    u.uTime.value = time;
    if (s < 1.2) tale.giant.passing(dt);
    const T = spiral.time.value as number;
    u.uEyeT.value = T;
    u.uTw.value = lerp(T, WOUND, ss(0.0, CUT - 0.04, s));
    u.uFlat.value = ss(0.06, 0.42, s);
    u.uShown.value = ss(0.16, 0.5, s);
    u.uCut.value = lerp(0, 24, ss(CUT - 0.12, CUT + 0.14, s));
    const open = ss(CUT + 0.06, 1.12, s);
    // Paper that falls into its own hold: it goes a little too far and swings back.
    u.uOpen.value = open + Math.sin(open * Math.PI) * 0.1 * Math.sin(s * 9);
    u.uHole.value = 1 - ss(OFF + 0.2, OFF + 0.6, s);
    const above = s < OFF + 0.75;
    this.strips.visible = above;
    this.holes.visible = u.uHole.value > 0.001;
    // Before they lie in the sheet, half of the sparks are behind it.
    (this.holes.material as ShaderMaterial).depthTest = s > 0.42;
    this.land.visible = s > CUT && s < 5.45;
    this.rest.visible = s > CUT && s < 11.7;
    // Under the waves it is deeper.
    this.rest.position.y = -8 * ss(6.2, 6.6, s) * ss(8.6, 8.1, s);
    this.flakes.visible = s > CUT + 0.1 && s < 10.9;

    // The lens. First as the giant left it: straight on towards the middle.
    const slow = 0.42 * (1 - Math.exp(-Math.max(s, -0.4) / 0.42));
    const z = lerp(-(spiral.rim + 0.9), CORE + 4, ss(1.09, 1.36, (7 + slow) / 6)) - CORE;
    const [right, high, ahead] = this.sides;
    this.pin.extractBasis(right, high, ahead);
    a.set(0, HIGH, 0).addScaledVector(ahead, z).addScaledVector(right, spiral.hand.x).addScaledVector(high, spiral.hand.y);
    this.m.makeBasis(right, high, ahead.negate());
    this.q.setFromRotationMatrix(this.m);
    let lens = 38;

    // Then down on the strip.
    const on = ss(CUT + 0.02, RIDE + 0.1, s);
    const run = clamp((s - CUT - 0.05) / (OFF - CUT - 0.05));
    const turn = lerp(FROM, TO, run * run * (2.6 - 1.6 * run));
    if (on > 0) {
      const over = lerp(3.4, 1.05, ss(CUT, RIDE + 0.25, s));
      this.ride(turn + 0.34, over, b);
      this.ride(turn - 0.42, 0.25, c);
      // It leans into the turn.
      up.set(-Math.cos(turn + ARM * Math.PI) * 0.42, 1, -Math.sin(turn + ARM * Math.PI) * 0.42).normalize();
      this.m.lookAt(b, c, up);
      this.q2.setFromRotationMatrix(this.m);
      this.q.slerp(this.q2, on);
      a.lerp(b, on);
      lens = lerp(lens, 62, on);
    }
    // Thrown off its end, down, and level over the land.
    const off = clamp((s - OFF) / (LEVEL - OFF));
    if (off > 0) {
      const v1 = d.copy(this.ride(TO - 0.02, 1.05, e)).sub(this.ride(TO + 0.02, 1.05, c)).normalize().multiplyScalar(18);
      const p1 = this.ride(TO + 0.34, 1.05, b);
      const p2 = this.way(LEVEL, c);
      const v2 = this.way(LEVEL + 0.01, e).sub(p2).multiplyScalar(100 * (LEVEL - OFF));
      const [t, t2, t3] = [off, off * off, off ** 3];
      a.set(0, 0, 0).addScaledVector(p1, 2 * t3 - 3 * t2 + 1).addScaledVector(v1, t3 - 2 * t2 + t).addScaledVector(p2, 3 * t2 - 2 * t3).addScaledVector(v2, t3 - t2);
      // After the piece, through the hole it has left.
      const dive = ss(0, HOLE, off) * ss(0.42, HOLE, off);
      if (dive > 0) {
        const [k1, k2, k3] = [HOLE, HOLE ** 2, HOLE ** 3];
        this.up.set(0, 0, 0).addScaledVector(p1, 2 * k3 - 3 * k2 + 1).addScaledVector(v1, k3 - 2 * k2 + k1).addScaledVector(p2, 3 * k2 - 2 * k3).addScaledVector(v2, k3 - k2);
        a.addScaledVector(this.ride(PIECE_AT, 0, this.hole).sub(this.up), dive);
      }
      if (off >= 1) this.way(s, a);
      // Where it looks: along the slide, then down at the land, then along the valley.
      const lead = this.way(Math.max(LEVEL, s) + 0.42, e).sub(off >= 1 ? a : p2);
      lead.y -= 2.4;
      // While the title stands the lens looks at it.
      const read = ss(SHOW - 0.4, SHOW + 0.1, s) * ss(GONE + 0.15, GONE - 0.2, s);
      if (read > 0) lead.lerp(this.way(GONE + lerp(0.78, 0.34, portrait), b).setY(lerp(15.5, 8, portrait)).sub(off >= 1 ? a : p2).normalize().multiplyScalar(lead.length()), read * 0.85);
      lead.normalize();
      const [g, k] = [ss(0, 0.42, off), ss(0.34, 1, off)];
      d.set(0, 0, -1).applyQuaternion(this.q);
      d.lerp(b.set(0.05, -0.93, -0.36), g).normalize().lerp(lead, k).normalize();
      up.set(0, 1, 0).applyQuaternion(this.q).lerp(b.set(0, 1, 0), ss(0, 0.6, off));
      const bend = (middle(a.z - 26) - 2 * middle(a.z - 13) + middle(a.z)) * ss(0.6, 1, off);
      up.x += clamp(bend * 0.10, -0.3, 0.3) * (1 - 0.6 * read);
      this.m.lookAt(a, b.copy(a).add(d), up);
      this.q.setFromRotationMatrix(this.m);
      lens = lerp(62, 46, ss(0.1, 1, off));
    }

    // On through the book, over the waves, with the flock, round the strip and up into the night.
    const { track, g } = this;
    const last = ss(11.55, 12, s);
    const inRing = ss(8.85, 9.1, s) * ss(10.7, 10.42, s);
    if (s > 4.5) {
      const on2 = ss(4.5, 4.66, s);
      track.at(s, b);
      // The sea lifts the lens too.
      b.y += (float(b.x + 1.5, b.z - 10, time) - 2.6) * 0.9 * ss(6.25, 6.6, s) * ss(7.8, 7.45, s);
      a.lerp(b, on2);
      if (s > RING.from && s < RING.to) strip(round(s), c, d, up);
      else {
        track.at(s + 0.015, d).sub(track.at(s - 0.015, c)).normalize();
        // Up, leaning to one side.
        const r = roll(s);
        up.set(0, 1, 0).multiplyScalar(Math.cos(r)).addScaledVector(c.set(-d.z, 0, d.x).normalize(), Math.sin(r));
      }
      d.addScaledVector(up, -0.13 * inRing - 0.115 * ss(6.2, 6.5, s) * ss(7.7, 7.4, s)).normalize();
      if (last > 0) {
        cradleView(clamp((s - 12) / 6), time, ctx, g, c);
        g.applyAxisAngle(this.hole.set(0, 1, 0), FACE).add(HOME);
        c.applyAxisAngle(this.hole, FACE).add(HOME);
        a.lerp(g, last);
        d.lerp(c.sub(a).normalize(), last).normalize();
      }
      this.m.lookAt(a, b.copy(a).add(d), up);
      this.q2.setFromRotationMatrix(this.m);
      this.q.slerp(this.q2, on2);
      lens = by(LENS, s);
    }

    // The hand steers the plane, and the lens follows it a little.
    const steer = ss(0.2, 1, off) * (1 - last);
    const [px, py] = [pointer.x * pointer.active, pointer.y * pointer.active];
    // Not so far to the left where the small print is.
    const wide = lerp(px < 0 ? lerp(3.6, 1.3, ss(4.6, 5, s)) : 3.6, 1.1, portrait);
    const goalX = px * wide + Math.sin(time * 0.43) * 0.5 + lerp(1.5, 0, portrait);
    const goalY = py * (py > 0 ? 1.7 : 0.25) + Math.sin(time * 0.61 + 1) * 0.22 - lerp(1.55, lerp(1.2, 2.75, ss(LEVEL - 0.3, SHOW, s)), portrait);
    const step = Math.min(dt, 0.033);
    // A light thing in the air: it swings to its place and a little beyond it.
    this.leanV.x += ((goalX - this.lean.x) * 7 - this.leanV.x * 3.4) * step;
    this.leanV.y += ((goalY - this.lean.y) * 7 - this.leanV.y * 3.4) * step;
    if (first) {
      this.lean.set(goalX, goalY);
      this.leanV.set(0, 0);
    } else this.lean.addScaledVector(this.leanV, step);
    right.set(1, 0, 0).applyQuaternion(this.q);
    high.set(0, 1, 0).applyQuaternion(this.q);
    ahead.set(0, 0, -1).applyQuaternion(this.q);
    a.addScaledVector(right, this.lean.x * 0.32 * steer).addScaledVector(high, this.lean.y * 0.25 * steer);
    cam.position.copy(a);
    cam.quaternion.copy(this.q);
    cam.fov = this.wideOn(lens, aspect);
    cam.aspect = aspect;
    cam.setViewOffset(w, h, -w * 0.17 * 1.05 * last * (1 - portrait), h * 0.17 * 1.05 * last * portrait, w, h);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    u.uDots.value = h / (2 * Math.tan((cam.fov * Math.PI) / 360));
    (u.uPara.value as Vector3).set(a.x * 0.02 + px * 0.22, py * 0.16 + (a.y - 14) * 0.004, 0);

    // The loose sheet comes past the lens, folds itself and flies on ahead.
    const T3 = u.uTear.value as Vector3;
    T3.set(ss(TRACE, LIFT - 0.02, s) * (above ? 1 : 0), s > LIFT ? 1 : 0, 1 - ss(OFF + 0.12, OFF + 0.4, s));
    if (above && s > CUT) {
      // Where it lies in the strip.
      this.ride(PIECE_AT, 0.012, b);
      this.ride(PIECE_AT + 0.02, 0.012, c).sub(this.ride(PIECE_AT - 0.02, 0.012, d)).normalize();
      this.e.crossVectors(this.up.set(0, 1, 0), c).normalize();
      // Its black side is up: that is the underside of the plane.
      d.crossVectors(c, this.e).negate();
      this.lie.makeBasis(this.e.negate(), d, c).setPosition(b).scale(this.d.setScalar(WIDE));
      (u.uPiece.value as Matrix4).copy(this.lie).invert();
      right.set(1, 0, 0).applyQuaternion(this.q);
      high.set(0, 1, 0).applyQuaternion(this.q);
      ahead.set(0, 0, -1).applyQuaternion(this.q);
    }
    this.plane.visible = s > LIFT && s < FLAT;
    if (this.plane.visible) {
      const t = clamp((s - OFF - 0.2) / 0.62) * ss(FLAT, FLAT - 0.2, s);
      this.dart.fold(t, Math.sin(time * 5.1) * 0.03 + this.leanV.y * 0.02);
      const free = s > 4 ? 0 : 1 - ss(0.35, 1, t);
      const away = ss(OFF, OFF + 0.75, s);
      b.copy(a).addScaledVector(ahead, lerp(3, lerp(6.2, 9, portrait), away)).addScaledVector(right, lerp(0.2, this.lean.x, s > 4 ? 1 : ss(0.3, 1, t))).addScaledVector(high, lerp(0.35, this.lean.y, s > 4 ? 1 : ss(0.3, 1, t)) + 1.6 * ss(5.95, 6.2, s) - 0.9 * portrait * ss(4.7, 5, s) * ss(5.5, 5.35, s));
      this.q2.copy(this.q);
      this.q3.setFromAxisAngle(c.set(0, 0, 1), -clamp(this.leanV.x * 0.32, -0.9, 0.9) - Math.sin(time * 0.43 + 0.6) * 0.12);
      this.q2.multiply(this.q3).multiply(this.q3.setFromAxisAngle(c.set(1, 0, 0), clamp(this.leanV.y * 0.14, -0.4, 0.4) + 0.27 + free * (1.25 + 2.2 * free)));
      this.q2.multiply(this.q3.setFromAxisAngle(c.set(0, 1, 0), free * free * 2.4 - clamp(this.leanV.x * 0.05, -0.2, 0.2)));
      // It comes off the strip, nose first.
      const loose = ss(LIFT, OFF + 0.34, s);
      if (loose < 1) {
        this.lie.decompose(d, this.q3, c);
        // It falls as things fall: slowly at first.
        d.y -= 3.4 * clamp((s - LIFT) / 0.16) ** 2;
        b.lerpVectors(d, b, ss(OFF - 0.01, OFF + 0.15, s));
        this.q2.slerpQuaternions(this.q3, this.q2, loose);
      }
      this.plane.matrix.compose(b, this.q2, c.setScalar(lerp(WIDE, 2, away)));
      (u.uPieceM.value as Matrix4).copy(this.plane.matrix);
      this.plane.matrixWorldNeedsUpdate = true;
    }
    this.carried(s, time, a, right, high, ahead);

    // The land folds up before the visitor.
    u.uFront.value = lerp(-70, -a.z + 150, ss(OFF + 0.12, LEVEL + 0.25, s));

    this.title(s, time, cam, right, high, ahead);

    // The lamp behind the paper, where the hand points.
    const L = u.uLamp.value as Vector4;
    a.set(pointer.x, pointer.y, 0.5).unproject(cam).sub(cam.position).normalize();
    const plane0 = s < RIDE ? HIGH : 3;
    let far = a.y < -0.02 ? (plane0 - cam.position.y) / a.y : 60;
    far = clamp(far, 4, 75);
    if (s > 7.5) far = lerp(far, 26, ss(7.5, 7.9, s));
    b.copy(cam.position).addScaledVector(a, far);
    b.y -= s < RIDE ? 0.6 : 1;
    const k = first ? 1 : 1 - Math.exp(-10 * dt);
    L.set(lerp(L.x, b.x, k), lerp(L.y, b.y, k), lerp(L.z, b.z, k), damp(L.w, pointer.active * lerp(0.5, 1.1, ss(RIDE, LEVEL, s)), 4, dt));
    // Held: the land is crushed there. Let go, it springs open.
    const squeeze = this.held && s > LEVEL - 0.3 && s < 12 ? 1 : 0;
    this.crushV += ((squeeze - this.crush) * (squeeze ? 60 : 120) - this.crushV * (squeeze ? 13 : 7)) * step;
    this.crush += this.crushV * step;
    const P = u.uPress.value as Vector4;
    if (squeeze || Math.abs(this.crush) < 0.01) P.set(L.x, L.z, this.crush, 11);
    P.z = this.crush;

    // Sharp is what the story is about.
    const p = this.p;
    const lookAt = s < OFF ? lerp(30, 4.2, on) : lerp(lerp(5, 9, off), 48, ss(SHOW - 0.3, SHOW, s));
    p.uFocus.value = s > 4.5 ? lerp(48, by(FOCUS, s), ss(4.5, 4.7, s)) : lookAt;
    p.uWideOpen.value = lerp(0, s < OFF ? 0.02 : 0.026, ss(0.5, 0.9, s)) * (this.sharp ? ss(11.98, 11.55, s) : 1);
    p.uAspect.value = aspect;
    a.copy(cam.position).addScaledVector(SUN, 1000).project(cam);
    const facing = b.set(0, 0, -1).applyQuaternion(cam.quaternion).dot(SUN);
    (p.uAt.value as Vector2).set(clamp(a.x * 0.5 + 0.5, -1.5, 2.5), clamp(a.y * 0.5 + 0.5, -1.5, 2.5));
    p.uGod.value = ss(0.6, 0.93, facing) * 0.36 * (1 - (u.uNight.value as number));

    // Shadows: a field around the visitor.
    u.uNight.value = ss(9.95, 10.8, s);
    // Evening comes while the birds go up.
    u.uDusk.value = ss(7.5, 8.3, s);
    u.uShade.value = s > 10.8 ? 0 : ss(OFF + 0.3, LEVEL - 0.2, s);
    // Under the black sheet it is evening; the sun comes up over the folded land.
    u.uDay.value = lerp(1, lerp(0.2, 1, ss(OFF + 0.45, LEVEL + 0.1, s)), ss(OFF - 0.04, OFF + 0.1, s)) * (1 - 0.985 * (u.uNight.value as number)) * (1 - 0.3 * (u.uDusk.value as number));
    u.uFall.value = ss(CUT + 0.2, OFF, s) * ss(LEVEL + 0.1, OFF + 0.6, s);
    if (u.uShade.value > 0) {
      const { sunlens } = this;
      b.copy(cam.position).addScaledVector(c.set(0, 0, -1).applyQuaternion(cam.quaternion).setY(0).normalize(), 40);
      b.set(Math.round(b.x / 4) * 4, Math.max(10, Math.round((cam.position.y - 6) / 4) * 4), Math.round(b.z / 4) * 4);
      sunlens.position.copy(b).addScaledVector(SUN, 210);
      sunlens.up.set(0, 1, 0);
      sunlens.lookAt(b);
      sunlens.updateMatrixWorld();
      (u.uCastM.value as Matrix4).multiplyMatrices(sunlens.projectionMatrix, sunlens.matrixWorldInverse);
    }
  }

  /** What the plane becomes: a boat, a bird, a lantern, one of five. */
  private carried(s: number, time: number, at: Vector3, right: Vector3, high: Vector3, ahead: Vector3) {
    const { b, c, d, g, heroU } = this;
    const { portrait } = this.ctx;
    const form = heroU.uForm.value as Vector3;
    form.set(ss(FLAT, FLAT + 0.3, s), ss(7.45, 7.8, s), ss(10.3, 10.8, s));
    this.book.update(s, time);
    this.waves.update(s);
    this.clouds.update(s);
    this.flock.update(s, at, ahead);
    this.lamps.update(s);
    this.hero.visible = s >= FLAT && s < 11.4;
    const near = by([[FLAT, lerp(6.2, 9, portrait)], [6.7, lerp(9.5, 13, portrait)], [7.4, lerp(9.5, 13, portrait)], [7.9, lerp(7.5, 11, portrait)], [9.1, 8.5], [10.3, 8.5], [10.8, 8]], s);
    const drop = by([[FLAT, 1.6], [6.6, 0], [9.0, 0], [9.3, 1.0], [10.2, 1.0], [10.7, 0.6]], s);
    b.copy(at).addScaledVector(ahead, near).addScaledVector(right, this.lean.x * (1 - 0.35 * ss(8.9, 9.2, s))).addScaledVector(high, this.lean.y + drop);
    this.q2.copy(this.q);
    const bank = -clamp(this.leanV.x * 0.32, -0.9, 0.9) - Math.sin(time * 0.43 + 0.6) * 0.12;
    this.q2.multiply(this.q3.setFromAxisAngle(c.set(0, 0, 1), bank)).multiply(this.q3.setFromAxisAngle(c.set(1, 0, 0), 0.27));
    // Over the strip it keeps its height, whatever the hand does.
    const over = ss(8.75, 8.98, s) * ss(10.62, 10.42, s);
    if (over > 0) {
      const f0 = round(clamp(s, RING.from, RING.to));
      const f1 = Math.atan2(-(b.z - RING.z), -(b.y - RING.y));
      strip(f1 + Math.PI * 2 * Math.round((f0 + 0.25 - f1) / (Math.PI * 2)), c, d, g);
      const tall = d.copy(b).sub(c).dot(g);
      const least = 2.3;
      b.addScaledVector(g, ((Math.sqrt((tall - least) ** 2 + 0.6) - (tall - least)) / 2) * over);
    }
    // On the water it goes as the water goes.
    const wet = ss(FLAT + 0.05, FLAT + 0.32, s) * ss(7.72, 7.45, s);
    if (wet > 0) {
      const y = float(b.x, b.z, time);
      const [sx, sz] = [float(b.x + 1, b.z, time) - float(b.x - 1, b.z, time), float(b.x, b.z - 2.5, time) - float(b.x, b.z + 2.5, time)];
      b.y = lerp(b.y, y + 0.9, wet);
      this.q3.setFromAxisAngle(c.set(1, 0, 0), Math.atan(sz / 5) * 1.1).multiply(this.hold.setFromAxisAngle(c.set(0, 0, 1), Math.atan(sx / 2) + Math.sin(time * 1.1) * 0.05 - clamp(this.leanV.x * 0.05, -0.2, 0.2)));
      this.q3.premultiply(this.hold.setFromAxisAngle(c.set(0, 1, 0), 0.55 - this.lean.x * 0.03));
      this.q2.slerp(this.q3, wet);
    }
    const lit = ss(10.35, 10.8, s);
    if (lit > 0) this.q2.slerp(this.q3.setFromAxisAngle(c.set(0, 0, 1), 0.07 * Math.sin(time * 0.9 + 4.2)), lit);
    heroU.uBeat.value = Math.sin(time * 6.5) * lerp(0.42, 0.16, ss(0.2, 0.9, Math.sin(time * 0.6))) + 0.08;
    const size = by([[FLAT, 2], [FLAT + 0.3, 2.5], [7.45, 2.5], [7.8, 1.9], [10.3, 1.9], [10.8, 1.5]], s);
    this.hero.matrix.compose(b, this.q2, c.setScalar(size));
    this.hero.matrixWorldNeedsUpdate = true;
    if (s > 11.35) {
      const [come, close] = [ss(11.4, 12.0, s), ss(11.7, 12.2, s)];
      this.lamps.places.forEach((p, i) => {
        // The spheres of the next scene swing already: each lantern hangs where its sphere is.
        const th = s > 11.98 && this.next ? this.next.sim.theta[i] : 0;
        d.set((i - 2) * lerp(2.2, 1, close) + Math.sin(th) * 4, 5 - Math.cos(th) * 4 + Math.sin(time * 0.8 + i * 1.9) * 0.16 * (1 - close), 0).applyAxisAngle(c.set(0, 1, 0), FACE).add(HOME);
        // The one in the middle has come all the way with the visitor.
        if (i === 2) g.copy(b);
        else g.set((i - 2) * 13, 74 + ((i * 7) % 5) * 3, -1040 - ((i * 5) % 7) * 4);
        g.lerp(d, come);
        p.set(g.x, g.y, g.z, lerp(i === 2 ? 1.5 : 1.7 * ss(11.38, 11.55, s), 1.02, close));
      });
    }
  }

  /** The titles, each in its own way, one after the other on the same sheet. */
  private title(s: number, time: number, cam: PerspectiveCamera, right: Vector3, high: Vector3, ahead: Vector3) {
    const { b, c, d, u } = this;
    const { portrait } = this.ctx;
    const S = this.sign.material.uniforms;
    const i = TIMES.findIndex(([from, to]) => s > from && s < to);
    this.sign.visible = i >= 0;
    const keep = (u.uKeep.value as Vector4).set(0, 0, 0, 0);
    const print = (u.uRead.value as Vector4).set(0, 0, 0, 0);
    if (i < 0) return;
    const w = this.words[i];
    if (this.word !== i) {
      this.word = i;
      S.tT.value = w.texture;
      (S.uWide.value as Vector2).set(w.wide, w.tall);
    }
    const turn = (S.uTurn.value as Vector2).set(0, 0);
    let [stand, write, small] = [0, 0, 1];
    this.q2.identity();
    S.uSelf.value = u.uNight.value;
    // Round the strip the sun comes from the front.
    S.uPale.value = i === 4 ? 0.22 : 1;
    if (i === 0) {
      // It stands up, is cut, and lies down again before the plane is there.
      stand = ss(SHOW - 0.36, SHOW + 0.06, s) * ss(GONE + 0.1, GONE - 0.2, s);
      write = ss(SHOW - 0.04, SHOW + 0.42, s);
      small = lerp(1, 0.4, portrait);
      this.way(GONE + lerp(0.78, 0.34, portrait), b);
      b.x -= lerp(8, 0, portrait);
      b.y = 0.6;
    } else if (i === 1) {
      // The first page of the book: read, then turned.
      stand = ss(4.6, 4.98, s);
      write = ss(4.9, 5.24, s);
      small = lerp(64 / w.wide, 40 / w.wide, portrait);
      const open = ss(5.3, 5.56, s);
      turn.set(1.5 * open + 0.45 * Math.sin(open * Math.PI), -0.95 * Math.sin(open * Math.PI));
      b.set(0, -1.4, -262);
    } else if (i === 2) {
      // A piece of scenery between the rows of waves.
      stand = ss(6.2, 6.62, s) * ss(7.7, 7.42, s);
      write = ss(6.55, 6.95, s);
      small = lerp(46 / w.wide, 34 / w.wide, portrait);
      b.set(lerp(-11, -9.5, portrait) + 0.8 * Math.sin(time * 0.75), lerp(2, 4, portrait) + 0.7 * Math.cos(time * 0.75) - 12 * (1 - stand), lerp(-642, -628, portrait));
      // On a phone it moves along on its rail and stays in the middle of the narrow picture.
      b.x = lerp(b.x, cam.position.x + (ahead.x / Math.max(0.2, -ahead.z)) * (cam.position.z - b.z) + 0.8 * Math.sin(time * 0.75), portrait);
      this.q2.setFromAxisAngle(c.set(0, 0, 1), 0.025 * Math.sin(time * 0.75 + 1));
    } else {
      // Carried along through the air, from far away.
      const [from, till] = TIMES[i];
      const [come, go] = [ss(from, from + 0.34, s), ss(till - 0.24, till, s)];
      stand = ss(from + 0.04, from + 0.36, s);
      write = ss(from + 0.26, from + 0.62, s);
      const far = lerp(150, i === 4 ? 15 : 34, 1 - (1 - come) ** 2) * (1 + go * 1.4);
      const half = Math.tan((cam.fov * Math.PI) / 360) * (i === 4 ? 15 : 34);
      small = (2 * half * cam.aspect * lerp([0.42, 0.42, 0.46][i - 3], 0.84, portrait) * lerp(0.3, 1, ss(0, 0.45, stand))) / w.wide;
      const tall = w.tall * small * stand;
      const [x, y] = [lerp([-0.36, -0.42, -0.36][i - 3], 0, portrait), lerp([0.34, 0.40, 0.34][i - 3], 0.42, portrait)];
      b.copy(cam.position).addScaledVector(ahead, far).addScaledVector(right, x * half * cam.aspect - this.lean.x * 0.25).addScaledVector(high, y * half - tall / 2 + Math.sin(time * 0.7) * 0.02 * half + go * half * 2.6);
      this.q2.copy(this.q).multiply(this.q3.setFromAxisAngle(c.set(0, 1, 0), 0.16 * Math.sin(time * 0.5) * (1 - portrait) + 0.12 * (1 - portrait)));
      turn.set(-0.10 + 0.08 * Math.sin(time * 1.3), 0.20 + 0.10 * Math.sin(time * 1.1 + 1));
    }
    // The small print stands low in the picture: nothing flies in front of it or right behind it.
    if (i === 3 || i === 5) {
      const half = Math.tan((cam.fov * Math.PI) / 360) * 140;
      c.copy(cam.position).addScaledVector(ahead, 140).addScaledVector(right, lerp(-0.56, 0, portrait) * half * cam.aspect).addScaledVector(high, lerp(-0.7, -0.78, portrait) * half);
      print.set(c.x, c.y, c.z, half * cam.aspect * lerp(0.40, 1, portrait) * ss(0.3, 1, stand));
    }
    if (i === 3 || i === 5) keep.set(b.x, b.y + (w.tall * small) / 2, b.z, w.wide * small * 0.62 * ss(0.3, 1, stand));
    if (stand < 0.002) this.sign.visible = false;
    S.uUp.value = stand;
    S.uWrite.value = write;
    this.sign.matrix.compose(b, this.q2, d.setScalar(small));
    this.sign.matrixWorldNeedsUpdate = true;
  }

  private fit() {
    const { x, y } = this.ctx.size;
    if (this.shot.width === x && this.shot.height === y) return;
    this.shot.setSize(x, y);
    this.soft.setSize(Math.ceil(x / 2), Math.ceil(y / 2));
    this.rays.setSize(Math.ceil(x / 4), Math.ceil(y / 4));
    (this.p.uPx.value as Vector2).set(1 / this.rays.width, 1 / this.rays.height);
  }

  /** Its world without lanterns, seen by whatever its camera has been set to: the next scene comes out of it. */
  behind() {
    const r = this.ctx.renderer;
    this.fit();
    const { mesh, five } = this.lamps;
    const on = [mesh.visible, five.visible];
    mesh.visible = five.visible = false;
    r.setRenderTarget(this.shot);
    r.setClearColor(0, 1);
    r.clear();
    r.render(this.world, this.camera);
    [mesh.visible, five.visible] = on;
    return this.shot.texture;
  }

  prerender() {
    const r = this.ctx.renderer;
    this.fit();
    const { world, casters, shadow } = this;
    if (this.u.uShade.value > 0) {
      const shown = world.children.map((o) => o.visible);
      world.children.forEach((o) => (o.visible = o.visible && casters.some((k) => k.mesh === o)));
      casters.forEach((k) => (k.mesh.material = k.cast));
      r.setRenderTarget(shadow);
      r.clear();
      r.render(world, this.sunlens);
      casters.forEach((k) => (k.mesh.material = k.own));
      world.children.forEach((o, i) => (o.visible = shown[i]));
    }
    r.setRenderTarget(this.shot);
    r.setClearColor(0, 1);
    r.clear();
    r.render(world, this.camera);
    if (this.p.uWideOpen.value > 0) this.fs.draw(r, this.mSoft as never, this.soft);
    if (this.p.uGod.value > 0) this.fs.draw(r, this.mRays as never, this.rays);
  }

  dispose() {
    [this.shot, this.soft, this.rays, this.shadow, ...this.sheets].forEach((t) => t.dispose());
    [this.mSoft, this.mRays].forEach((m) => m.dispose());
    this.world.traverse((o) => {
      const m = o as Mesh;
      if (m !== (this.holes as unknown as Mesh)) m.geometry?.dispose();
      (m.material as Material | undefined)?.dispose();
    });
  }
}
