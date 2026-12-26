/**
 * Slabs of polished black stone that come up out of the sea before the giant, one for each group of the stack.
 * The names are cut into the stone: V-shaped grooves with a thin layer of copper in them. A light follows the hand over
 * the stone; fire can fill the letters. Lengths in metres; a slab hangs from its top edge (y = 0).
 */
import {
  CanvasTexture, GLSL3, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Matrix3, Mesh, NoBlending, NoColorSpace, RawShaderMaterial, RGFormat, Scene, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget,
  type BufferGeometry, type PerspectiveCamera, type Texture, type WebGLRenderer,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { displayFont } from "./env";
import { Fullscreen } from "./post";
import { clamp, damp, f, lerp, rng, ss } from "./util";

export type SkillSet = { label: string; items: string[] };

/** Width and thickness; the inscription is a square of this width under the top edge. */
export const WIDE = 5.7;
const THICK = 1.05;
const TALL = 16;
export const COUNT = 9;

/** What the water needs to know of them: places, and their picture upside down. */
export const SLAB_SEA = /* glsl */ `
uniform sampler2D tSlab; uniform vec4 uSl[${COUNT}]; uniform vec2 uSt[${COUNT}]; uniform float uSlabs; uniform mat4 uView;
/* Metres from this point of the water to the nearest slab; how hard the water round it is moving. */
vec2 beside(vec2 p){ vec2 b=vec2(9.,0.); for(int i=0;i<${COUNT};i++){ vec4 s=uSl[i]; vec2 q=p-s.xy; q=abs(vec2(q.x*s.z-q.y*s.w,q.x*s.w+q.y*s.z))-vec2(${f(WIDE / 2)},${f(THICK / 2)}); float d=length(max(q,0.))+min(max(q.x,q.y),0.); if(uSt[i].x>.0&&d<b.x) b=vec2(d,uSt[i].y); } return b; }
/* The mirrored slab that a facet of the water shows: follow the ray to the first one behind this point. */
vec4 slabs(vec3 r,vec2 p,float sg){
  float z=-1e5; for(int i=0;i<${COUNT};i++) if(uSt[i].x>.0&&uSl[i].y<p.y+.4) z=max(z,uSl[i].y); if(z<-9e4||r.z>-.05) return vec4(0.);
  float near=min(max(p.y-z-.5,0.)/-r.z,30.); vec4 c=vec4(0.);
  for(int i=0;i<5;i++){ float j=(float(i)-2.)*.5; vec4 h=uView*vec4(p.x+(r.x+j*sg*.08)*near,-abs(r.y+j*sg*.7)*near,p.y+r.z*near,1.); vec2 u=h.xy/h.w*.5+.5; c+=textureLod(tSlab,clamp(u,0.,1.),0.); }
  return c*.2;
}
`;

const QUAD = "in vec3 position; void main(){ gl_Position=vec4(position.xy,0.,1.); }";

/** Cuts one group: heading and names in clean type, then the distance to the edge of the letters, all on the graphics card. */
export function inscribe(r: WebGLRenderer, { label, items }: SkillSet, into: WebGLRenderTarget, grid = false, middle = false) {
  const S = 2048;
  const M = S / WIDE;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const x = c.getContext("2d")!;
  x.fillStyle = "#000";
  x.fillRect(0, 0, S, S);
  x.fillStyle = "#fff";
  x.textBaseline = "alphabetic";
  const font = (m: number, w = 600) => (x.font = `${w} ${m * M}px ${displayFont()}`);
  let left = 0.55;
  const wide = WIDE - 1.1;
  font(1);
  // Long names go on over a second line, a little closer to the first.
  const rows = items.map((t) => t.split(" ").reduce<string[]>((r, w) => (r.length && (r[r.length - 1] + " " + w).length <= 21 ? [...r.slice(0, -1), r[r.length - 1] + " " + w] : [...r, w]), []));
  const widest = Math.max(...rows.flat().map((t) => x.measureText(t).width)) / M;
  const lines = rows.reduce((n, r) => n + 1.27 + (r.length - 1) * 1.02, 0);
  const size = Math.min(0.74, wide / widest, (WIDE - 1.7) / lines);
  // `middle`: the block as a whole stands in the middle of the page.
  if (middle) left = (WIDE - widest * size) / 2;
  // Letters start on the same line, whatever air their shapes carry.
  const put = (t: string, m: number, y: number) => {
    font(m);
    x.fillText(t, left * M + x.measureText(t).actualBoundingBoxLeft, y * M);
  };
  if (grid) {
    // Three by three: the heading and eight names, each in the middle of its own field.
    const cell = S / 3;
    x.textAlign = "center";
    [label, ...items].slice(0, 9).forEach((t, i) => {
      const l = t === label ? t.split(/(?<=&) /) : t.length > 10 ? t.split(" ") : [t];
      x.font = `600 100px ${displayFont()}`;
      const px = Math.min(cell * 0.22, (cell * 0.88 * 100) / Math.max(...l.map((o) => x.measureText(o).width)));
      x.font = `600 ${px}px ${displayFont()}`;
      l.forEach((o, k) => x.fillText(o, ((i % 3) + 0.5) * cell, (Math.floor(i / 3) + 0.5) * cell + px * (0.35 + 1.04 * (k - (l.length - 1) / 2))));
    });
  } else put(label, 0.33, 1.16);
  let down = 0;
  if (!grid) for (const r of rows) {
    r.forEach((t, k) => put(t, size, 1.56 + size * (0.76 + down + 1.02 * k)));
    down += 1.27 + (r.length - 1) * 1.02;
  }
  const text = new CanvasTexture(c);
  text.colorSpace = NoColorSpace;
  text.generateMipmaps = false;
  text.minFilter = text.magFilter = LinearFilter;
  const pass = (body: string, t: Texture) => new RawShaderMaterial({ glslVersion: GLSL3, depthTest: false, depthWrite: false, blending: NoBlending, uniforms: { t: { value: t }, w: { value: text } }, vertexShader: QUAD, fragmentShader: `precision highp float; precision highp int; uniform sampler2D t,w; out vec4 o; const int S=${S}; void main(){ ivec2 p=ivec2(gl_FragCoord.xy); ${body} }` });
  const half = () => new WebGLRenderTarget(S, S, { type: HalfFloatType, format: RGFormat, depthBuffer: false });
  const [ta, tb] = [half(), half()];
  const ma = pass("float a=17.,b=17.; for(int i=-16;i<=16;i++){ float c=texelFetch(t,ivec2(clamp(p.x+i,0,S-1),p.y),0).r, d=abs(float(i)); if(c>.01) a=min(a,max(d+.5-c,0.)); if(c<.99) b=min(b,max(d+c-.5,0.)); } o=vec4(a,b,0.,1.);", text);
  const mb = pass("vec2 d=vec2(400.); for(int i=-16;i<=16;i++){ vec2 c=texelFetch(t,ivec2(p.x,clamp(p.y+i,0,S-1)),0).rg; d=min(d,c*c+float(i*i)); } d=sqrt(d); o=vec4(d.y-d.x,0.,0.,1.);", ta.texture);
  const mc = pass(`p*=2; float s=0.,n=0.,c=0.; for(int i=-1;i<3;i++) for(int j=-1;j<3;j++){ ivec2 q=clamp(p+ivec2(i,j),0,S-1); float k=(i==0||i==1?3.:1.)*(j==0||j==1?3.:1.); s+=k*texelFetch(t,q,0).r; c+=k*texelFetch(w,q,0).r; n+=k; } o=vec4(s/n*${f(WIDE / S)},c/n,0.,1.);`, tb.texture);
  const fs = new Fullscreen();
  fs.draw(r, ma, ta);
  fs.draw(r, mb, tb);
  fs.draw(r, mc, into);
  for (const o of [ma, mb, mc, ta, tb, text]) o.dispose();
}

export class Slabs {
  readonly meshes: Mesh<BufferGeometry, ShaderMaterial>[] = [];
  /** Slab that is being read, from 0, continuous while the camera moves. */
  private at = 0;
  readonly sea = {
    tSlab: { value: null as unknown }, uSl: { value: Array.from({ length: COUNT }, () => new Vector4()) }, uSt: { value: Array.from({ length: COUNT }, () => new Vector2()) }, uSlabs: { value: 0 },
  };
  private own = { uFlip: { value: 1 }, uLamp: { value: new Vector3() }, uLampOn: { value: 0 } };
  private image: WebGLRenderTarget;
  private scene = new Scene();
  private prints: WebGLRenderTarget[];
  private rise = new Float32Array(COUNT);
  private lamp = new Vector3();
  private n = new Vector3();
  private d = new Vector3();
  private slant: number[];
  private turn: number[];

  constructor(private low: boolean, private groups: SkillSet[], shared: Record<string, { value: unknown }>, lit: string) {
    const N = 1024;
    const rand = rng(41);
    this.slant = groups.map((_, i) => (i % 2 ? 1 : -1) * (0.14 + 0.2 * rand()));
    this.turn = groups.map(() => (rand() - 0.5) * 0.1);
    this.image = new WebGLRenderTarget(4, 4, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter });
    this.sea.tSlab.value = this.image.texture;
    this.prints = groups.map(() => new WebGLRenderTarget(N, N, { type: HalfFloatType, format: RGFormat, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, anisotropy: low ? 4 : 8 }));
    const box = new RoundedBoxGeometry(WIDE, TALL, THICK, 3, 0.045);
    box.translate(0, -TALL / 2, 0);
    groups.forEach((_, i) => {
      const m = new Mesh(box as BufferGeometry, new ShaderMaterial({
        uniforms: { ...shared, ...this.own, tCut: { value: this.prints[i].texture }, uRot: { value: new Matrix3() }, uSlant: { value: this.slant[i] }, uWet: { value: 0 }, uLit: { value: 0 }, uFire: { value: 0 }, uSeed: { value: i * 7.3 } },
        side: 2,
        vertexShader: /* glsl */ `varying vec3 vL,vP,vN; uniform float uFlip,uSlant; void main(){ vec3 p=position; float top=step(-1.,p.y); p.y+=top*(uSlant*p.x/${f(WIDE / 2)}-abs(uSlant)); vL=p; vN=normal; vN.x-=top*step(.5,normal.y)*uSlant/${f(WIDE / 2)}; vec4 w=modelMatrix*vec4(p,1.); vP=w.xyz; w.y*=uFlip; gl_Position=projectionMatrix*viewMatrix*w; }`,
        fragmentShader: /* glsl */ `varying vec3 vL,vP,vN; uniform sampler2D tCut; uniform float uFlip,uWet,uLit,uFire,uSeed,uLampOn; uniform mat3 uRot; uniform vec3 uLamp; ${lit}
        vec3 turned(vec3 n){ return uRot*n; }
        /* The world that the stone shows: the sky, a wide soft light high behind the visitor, and dark water under the horizon. */
        vec3 around3(vec3 r){ float y=r.y, back=smoothstep(-.1,.6,r.z); vec3 s=sky(normalize(vec3(r.x,abs(y)+.01,r.z))); float a=atan(r.x,r.z); float cl=vn(vec2(a*3.+uTime*.012,y*13.))*.6+vn(vec2(a*8.-uTime*.02,y*31.))*.4;
          vec3 up=vec3(.95,.50,.32)*exp(-max(y,0.)*7.)*(.35+1.1*cl)+vec3(.34,.25,.22)*pow(max(dot(r,normalize(vec3(-.30,.52,.80))),0.),5.);
          float rip=vn(vec2(a*26.,18./(.05+abs(y))+uTime*.9)); vec3 down=vec3(.62,.30,.18)*exp(y*4.5)*(.35+.9*rip); return s*mix(.35,1.,step(0.,y))+mix(down,up,smoothstep(-.030,.022,y))*back; }
        void main(){
          if(uFlip<0.&&vP.y<-.25) discard;
          vec3 E=vec3(uEye.x,uEye.y*uFlip,uEye.z), V=vP-E; float dist=length(V); V/=dist; vec3 m=normalize(vN); float front=smoothstep(.97,.999,m.z);
          // Polished by hand: almost flat, never quite. Water still runs down it.
          vec2 q=vL.xy; float big=vn(q*.9+uSeed), fine=vn(q*vec2(7.,5.)+uSeed);
          float bed=vn(vec2(q.x*2.1+uSeed,q.y*.10)); float run=smoothstep(.50,.78,vn(vec2(q.x*6.+uSeed,q.y*.55+uTime*2.1))*.6+vn(vec2(q.x*15.,q.y*1.1+uTime*3.4))*.4+.22*(uWet-.6))*smoothstep(.85-.75*uWet,1.05-.6*uWet,bed)*front;
          float rx=run-smoothstep(.50,.78,vn(vec2((q.x+.03)*6.+uSeed,q.y*.55+uTime*2.1))*.6+vn(vec2((q.x+.03)*15.,q.y*1.1+uTime*3.4))*.4+.22*(uWet-.6))*smoothstep(.85-.75*uWet,1.05-.6*uWet,bed)*front;
          vec3 l=normalize(m+front*vec3((big-.5)*.012+(fine-.5)*.003+rx*.55,(vn(q*vec2(.5,.9)+uSeed+31.)-.5)*.010,0.)); vec3 n=turned(l);
          // The cut: signed distance to the edge of the letters, in metres, and its slope.
          vec2 uv=vec2(q.x/${f(WIDE)}+.5,1.+q.y/${f(WIDE)}); float a=0.,sd=-1.,glow=0.,near=0.; vec3 g=n; vec2 dx=dFdx(uv), dy=dFdy(uv);
          if(front>.5&&uv.y>0.){
            sd=textureGrad(tCut,uv,dx,dy).r; float w=max((abs(dx.x)+abs(dy.y))*${f(WIDE)}*.55,.0006); a=smoothstep(-w,w,sd);
            float e=max(${f(1 / N)},(abs(dx.x)+abs(dy.y))*.35); vec2 s=vec2(textureGrad(tCut,uv+vec2(e,0.),dx,dy).r-textureGrad(tCut,uv-vec2(e,0.),dx,dy).r,textureGrad(tCut,uv+vec2(0.,e),dx,dy).r-textureGrad(tCut,uv-vec2(0.,e),dx,dy).r)/(2.*e*${f(WIDE)});
            g=turned(normalize(vec3(s*1.15,1.))); glow=textureLod(tCut,uv,3.).g*.35+textureLod(tCut,uv,4.5).g*.55+textureLod(tCut,uv,6.).g*.9; near=textureLod(tCut,uv,6.5).g;
          }
          float head=smoothstep(-1.34,-1.28,q.y);
          // Black basalt, faint veins.
          float ve=abs(fract(dot(q,vec2(.115,.085))+(vn(q*.7+uSeed)-.5)*.20+(vn(q*3.7+uSeed)-.5)*.018+uSeed*.37)-.5); float vein=smoothstep(.0045,.0,ve)*smoothstep(.25,.7,vn(q*1.1+uSeed+9.))*smoothstep(.045,.0,near); vec3 al=vec3(.0075,.0066,.0064)*(.6+.8*vn(q*3.1+uSeed))+vec3(.050,.030,.021)*vein;
          float fr=.085+.915*pow(1.-max(-dot(n,V),0.),5.); vec3 c=al*(vec3(.75,.62,.56)+.5*max(n.y,0.))+around3(reflect(V,n))*fr*1.35;
          // The sun stands behind them: only edges and flanks catch it.
          vec3 sun=uSunC*vec3(1.,.55,.30)*shade(vP); c+=al*sun*max(dot(n,uS),0.)*3.; c+=sun*fr*pow(max(dot(n,normalize(uS-V)),0.),60.)*5.*(1.-front);
          // The light in the visitor's hand.
          vec3 L=uLamp-vP; float ld=length(L); L/=ld; float att=uLampOn*uLit*9./(3.+ld*ld); vec3 H=normalize(L-V); vec3 warm=vec3(1.,.60,.38);
          c+=warm*att*(al*max(dot(n,L),0.)*2.6+fr*(pow(max(dot(n,H),0.),380.)*2.2+pow(max(dot(n,H),0.),26.)*.32));
          // Copper in the grooves: every wall of a letter faces its own part of the sky.
          vec3 tint=mix(vec3(1.,.640,.470),vec3(1.,.250,.045),head); float wall=max(dot(g,L),0.);
          vec3 k=tint*(around3(reflect(V,g))*.55+(.31+.14*dot(g,normalize(vec3(-.3,.9,.4))))*mix(.36,1.,uLit)*mix(1.,1.5,head)+warm*att*(wall*.34+pow(max(dot(g,H),0.),22.)*1.5));
          k*=mix(.45,1.,smoothstep(.0,.010,sd)*.6+.4);
          c=mix(c,k*(1.-.92*min(uFire,1.)),a);
          // Fire: it climbs in the letters and lights the stone round them.
          float fl=vn(vec2(q.x*2.6+uSeed,q.y*1.7-uTime*1.5))*.6+vn(vec2(q.x*7.,q.y*4.6-uTime*3.1))*.4; vec3 fire=mix(vec3(1.,.135,.006),vec3(1.,.30,.040),smoothstep(.3,.78,fl));
          c+=fire*uFire*(a*(.55+1.0*fl)*(.45+.75*smoothstep(.0,.035,sd))+(1.-a)*glow*.16);
          // Foot: the swell keeps it wet, salt dries above.
          float tide=smoothstep(1.5,.1,vP.y+.5*vn(vec2(q.x*2.,uTime*.3))); c=mix(c,c*.55,tide*.7); c+=vec3(.05,.036,.029)*smoothstep(.35,.0,abs(vP.y-.35-.3*vn(vec2(q.x*3.+uSeed,uTime*.5))))*.35;
          gl_FragColor=vec4(max(haze(c,V,dist),0.),1.); }`,
      }));
      m.frustumCulled = false;
      m.renderOrder = 1;
      m.rotation.order = "YXZ";
      this.meshes.push(m);
    });
  }

  print(r: WebGLRenderer, i: number) {
    inscribe(r, this.groups[i], this.prints[i]);
  }

  /**
   * Where they stand and how far they are up. `stop(k)`: place and heading of the camera when it reads slab k.
   * `t`: which one is read; `show`: 0…1 all of them; `end`: they go down again.
   */
  place(o: { t: number; frac: number; show: number; end: number; portrait: number; half: number; aspect: number; stop: (k: number, out: Vector3) => number; right?: (k: number) => boolean; dt: number; first: boolean }) {
    const { portrait, half, aspect } = o;
    this.at = o.t;
    const stand = lerp(9.0, 7.3, portrait);
    // Wide: along the left edge. Tall: in the middle, as large as the screen allows.
    const deep = this.deep(half, aspect, portrait);
    const aside = lerp(-0.92 * half * aspect * deep + WIDE / 2, 0, portrait);
    let any = 0;
    this.meshes.forEach((m, k) => {
      const yaw = o.stop(k, this.d);
      const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
      const way = o.right?.(k) ? -1 : 1;
      const side = aside * way;
      const own = yaw + way * lerp(0.17, 0, portrait) + this.turn[k] * lerp(1, 0.6, portrait);
      // The next one waits half way out of the water, so that the giant stays in sight.
      const wait = 0.5 * (k < 2 ? ss(0.35 * k, 0.35 * k + 0.6, o.show) : ss(k - 1.35, k - 0.85, o.frac));
      const wide = k === 0 ? ss(0, 0.8, o.show) : wait + 0.5 * ss(k - 0.55, k - 0.06, o.frac);
      const tall = k === 0 ? wide : ss(k - 0.5, k - 0.08, o.frac);
      const gone = k === this.meshes.length - 1 ? 0 : ss(k + lerp(0.62, 0.42, portrait), k + lerp(1.1, 0.78, portrait), o.frac);
      const up = lerp(wide, Math.min(o.show, tall), portrait > 0.5 ? 1 : 0) * (1 - gone) * (1 - o.end);
      const was = this.rise[k];
      this.rise[k] = o.first ? up : damp(was, up, 2.6, o.dt);
      if (Math.abs(this.rise[k] - up) < 1e-4) this.rise[k] = up;
      const h = this.rise[k];
      const speed = o.dt > 0 && !o.first ? (Math.abs(h - was) / o.dt) * stand : 0;
      m.position.set(this.d.x + side * c - deep * s, lerp(-2.2, stand, h), this.d.z - side * s - deep * c);
      m.rotation.set(lerp(0.0, -0.012, portrait), own, 0);
      m.visible = h > 0.004;
      any = Math.max(any, h);
      const u = m.material.uniforms;
      const [co, si] = [Math.cos(own), Math.sin(own)];
      u.uRot.value.set(co, 0, si, 0, 1, 0, -si, 0, co);
      const wet = clamp(speed / 1.2);
      u.uWet.value = o.first ? 0.12 : damp(u.uWet.value, Math.max(wet, 0.12), wet > u.uWet.value ? 5 : 0.35, o.dt);
      u.uLit.value = 1 - ss(0.15, 0.75, Math.abs(o.t - k));
      this.sea.uSl.value[k].set(m.position.x, m.position.z, Math.cos(own), Math.sin(own));
      const st = this.sea.uSt.value[k];
      st.set(m.visible && m.position.y > -0.4 ? 1 : 0, damp(st.y, Math.max(wet, 0.2), wet > st.y ? 5 : 0.8, o.dt));
    });
    this.sea.uSlabs.value = any > 0.004 ? 1 : 0;
  }

  /** Distance from the lens at which a slab is read. */
  deep(half: number, aspect: number, portrait: number) {
    return lerp(15.4, Math.max(WIDE / (1.62 * half * aspect), 7.3 / (0.98 * half)), portrait);
  }

  /** The light over the stone: at the hand, or wandering by itself. Then the fire in the slab that is read. */
  light(cam: PerspectiveCamera, x: number, y: number, hand: number, fire: number, time: number, dt: number, first: boolean) {
    const k = Math.round(clamp(this.at, 0, this.meshes.length - 1));
    const m = this.meshes[k];
    const { n, d, lamp } = this;
    n.set(Math.sin(m.rotation.y), 0, Math.cos(m.rotation.y));
    d.set(x, y, 0.5).unproject(cam).sub(cam.position).normalize();
    const along = d.dot(n);
    const s = along < -0.05 ? Math.min(60, lamp.copy(m.position).sub(cam.position).dot(n) / along) : 20;
    d.multiplyScalar(s).add(cam.position);
    // Left alone it goes slowly from corner to corner, along the lines.
    const [ox, oy] = [Math.sin(time * 0.52) * 2.7, -3.4 + Math.sin(time * 0.31 + 1) * 2.4];
    lamp.set(m.position.x + n.z * ox, m.position.y + oy, m.position.z - n.x * ox).lerp(d, hand).addScaledVector(n, 1.7);
    const L = this.own.uLamp.value;
    if (first) L.copy(lamp);
    else L.lerp(lamp, 1 - Math.exp(-dt * 7));
    this.own.uLampOn.value = 1;
    this.meshes.forEach((o, i) => {
      const u = o.material.uniforms.uFire;
      const want = i === k ? fire : 0;
      u.value = first ? want : damp(u.value, want, want > u.value ? 6 : 1.1, dt);
    });
  }

  /** The slabs upside down, for the water. */
  reflect(r: WebGLRenderer, cam: PerspectiveCamera, w: number, h: number) {
    if (!this.sea.uSlabs.value) return;
    const k = this.low ? 0.33 : 0.5;
    this.image.setSize(Math.max(2, Math.round(w * k)), Math.max(2, Math.round(h * k)));
    const home = this.meshes[0].parent!;
    this.scene.add(...this.meshes);
    this.own.uFlip.value = -1;
    r.setClearColor(0, 0);
    r.setRenderTarget(this.image);
    r.clear();
    r.render(this.scene, cam);
    this.own.uFlip.value = 1;
    home.add(...this.meshes);
  }

  dispose() {
    for (const o of [this.image, ...this.prints]) o.dispose();
  }
}
