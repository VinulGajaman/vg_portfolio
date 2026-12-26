/**
 * Process, "Night Drive". The wheel of lanterns that ends the paper film tips over and lies down round a black car, which
 * is first seen by what its paint mirrors. Its own lights wake up, the lanterns fly out and stand along a road by the sea,
 * five of them ahead to show the way. The driver's door opens, the visitor sits down, and drives until the sun comes up.
 *
 * s counts screens scrolled, 0 … DRIVE + 1. The first picture is the last one of the paper film, lantern by lantern.
 * The car stands at the start and drives by itself from then on; scrolling only adds to the way it goes.
 */
import {
  BufferGeometry, Float32BufferAttribute, HalfFloatType, LinearFilter, Matrix3, Matrix4, Mesh, NoBlending, PerspectiveCamera, Quaternion, Scene, ShaderMaterial, Vector2, Vector3, Vector4,
  WebGLRenderTarget, type Material, type Object3D,
} from "three";
import { Car, NEAR, type CarModel } from "../drive/car";
import { CLOUDS, COMMON, EMBER, HEAVEN, STILL } from "../drive/glsl";
import { BEHIND, Lights, POSTS } from "../drive/lights";
import { Beam, LETTERS } from "../drive/beam";
import { processSteps } from "@/content/process";
import { bend, frame, heading, LOOP, ROWS, SPACE } from "../drive/road";
import { brighter, EXITS, FLARE, LOCK, only, seated, Shore, SHORE } from "../drive/shore";
import { specks, world, type U } from "../drive/world";
import { NOISE } from "../glsl";
import type { Ocean } from "../ocean";
import { Fullscreen } from "../post";
import { DRIVE, ROAD } from "../script";
import type { Chapter, Ctx } from "../types";
import { clamp, damp, lerp, ss } from "../util";
import { COUNT as SHEETS } from "../cinema/trace";
import { HUB } from "../paper/lamps";
import { HOME, type Paper } from "./paper";

/** The lanterns of the last picture hang so high over the car. */
const HIGH = 80;
/** Middle of the right lane. */
export const LANE = 2.25;
/** The car's own zero is a little under the tread of its tyres. */
export const LIFT = 0.0376;
/** From here on the lens sits in the car. */
const SEAT = 4.2;
/** Where the lanterns meet the sea: right of the car, behind it. */
const SPLASH = new Vector3(48, 0, 64);
export const EYE = new Vector3(-0.345, 1.0, 0.86);
/** Lanterns whose light hangs in the mist. */
export const HAZY = 19;
/** The lens round the car, in the car's own space: screen, where it is, what it looks at, how wide it sees. */
const PATH: number[][] = [
  [0.85, -6, 58, -24, 11, 47, 84, 44],
  [1.35, -4, 24, -23, 17, 12, 44, 54],
  [1.8, -0.6, 5.0, -12.5, 6.5, 2.6, 14, 48],
  [2.2, -1.1, 1.05, -7.2, 1.0, 1.15, 0.2, 40],
  [2.6, -0.6, 0.6, -6.2, 0.2, 0.85, 0.4, 37],
  [3.0, -2.8, 0.62, -4.6, -0.1, 0.62, 0.6, 38],
  [3.35, -4.3, 0.95, -0.6, -0.15, 0.66, 0.9, 42],
  [3.72, -1.62, 1.1, 1.3, -0.38, 0.82, 0.25, 54],
  [SEAT, EYE.x, EYE.y, EYE.z, EYE.x, 0.93, -3, 58],
];
/** On that path, without corners. */
function along(s: number, k: number) {
  const n = PATH.length;
  if (s <= PATH[0][0]) return PATH[0][k];
  if (s >= PATH[n - 1][0]) return PATH[n - 1][k];
  let i = 0;
  while (s > PATH[i + 1][0]) i++;
  const slope = (j: number) => (j <= 0 || j >= n - 1 ? 0 : (PATH[j + 1][k] - PATH[j - 1][k]) / (PATH[j + 1][0] - PATH[j - 1][0]));
  const h = PATH[i + 1][0] - PATH[i][0];
  const t = (s - PATH[i][0]) / h;
  const [a, b, t2, t3] = [PATH[i][k], PATH[i + 1][k], t * t, t * t * t];
  return a * (2 * t3 - 3 * t2 + 1) + slope(i) * h * (t3 - 2 * t2 + t) + b * (3 * t2 - 2 * t3) + slope(i + 1) * h * (t3 - t2);
}
export const wide = (deg: number, aspect: number) => (Math.atan(Math.tan((deg * Math.PI) / 360) * Math.max(1, Math.min(1.75, 1.05 / aspect))) * 360) / Math.PI;

/** The pier, as far as the drive sees it: what lies there, the sea round it, and the water in the air. */
export type Pier = { all: Scene; solid: Set<Object3D>; sea: Object3D; air: Set<Object3D> };

/** The nearest of these lights; the first one that is left out is dark, so that none ever goes on or off at once. m: into the space where they are wanted. */
export function pick(list: Vector4[], order: number[], from: Vector3, to: Vector4[], count: number, m: Matrix4 | null) {
  const d = (i: number) => (list[i].x - from.x) ** 2 + (list[i].y - from.y) ** 2 + (list[i].z - from.z) ** 2;
  order.sort((x, y) => d(x) - d(y));
  const edge = Math.sqrt(d(order[count]));
  to.forEach((v, i) => {
    if (i >= count) return void v.set(0, -900, 0, 0);
    const l = list[order[i]];
    V.set(l.x, l.y, l.z);
    if (m) V.applyMatrix4(m);
    v.set(V.x, V.y, V.z, l.w * ss(edge, edge * 0.75, Math.sqrt(d(order[i]))));
  });
}
const V = new Vector3();

export class Drive implements Chapter {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(38, 1, 0.05, 3000);
  readonly fov = 38;
  readonly flat = true;
  readonly shots = [0.05, 0.6, 1.2, 1.7, 2.3, 2.9, 3.5, 4.1, 5.2, 6.8, 8.4, 9.4, 10.6, 11.3, 12, 12.8, 13.5].map((s) => s / (DRIVE + 1));
  readonly also: Scene[];
  readonly world = new Scene();
  readonly u: U;
  private p: U;
  private fs = new Fullscreen();
  readonly shot: WebGLRenderTarget;
  readonly mist: WebGLRenderTarget;
  private mirror: WebGLRenderTarget;
  private mMist: ShaderMaterial;
  /** What the paper world still hides, all of it. */
  private hidden: Object3D[];
  /** Plants that end at some distance, or are drawn plainer from there on. */
  private small: Mesh[] = [];
  readonly car: Car;
  readonly lights: Lights;
  private sky: Mesh;
  private beam: Beam;
  /** Full power, and the wave of light it sends out. */
  private power = 0;
  private wave = 0;
  at = 0;
  readonly shore: Shore;
  /** The Work begins on a pier: the drive goes out to it. */
  pier2: Pier | null = null;
  private land: ReturnType<typeof world>;
  private dust: Mesh;
  /** It was the last one to move the car; or the pier was. */
  on = false;
  private pier = false;
  /** Metres driven in all, and where the sun stands from the car. */
  dist = 0;
  bearing = -0.62;
  private fresh = true;
  /** Metres driven, without what the scrolling adds; and how fast. */
  private way = 0;
  speed = 0;
  private last = 0;
  side = 0;
  private sideV = 0;
  wheel = 0;
  private az = 0;
  private roll = 0;
  seen = 0;
  private road = new Matrix4();
  readonly place = new Matrix4();
  private local = new Matrix4();
  private m = new Matrix4();
  private q = new Quaternion();
  private q2 = new Quaternion();
  private a = new Vector3();
  private b = new Vector3();
  private c = new Vector3();
  private d = new Vector3();
  private up = new Vector3();
  private one = new Vector3(1, 1, 1);
  private prev = new Matrix4();
  private five = Array.from({ length: 5 }, () => new Vector4());
  outside = 1;
  /** It has not driven off yet. */
  private standing = true;
  /** Where the five big ones lie on the water. */
  private rest = Array.from({ length: 5 }, () => new Vector3());
  /** How far the wheel of lanterns has turned by itself, and how fast. */
  private spin = 0;
  private spinV = 0;
  /** Strength of the hand, and the light it holds: car space. */
  private hand = 0;
  private held = new Vector4();

  constructor(private ctx: Ctx, private paper: Paper, private ocean: Ocean, model: CarModel, private surf = false) {
    const low = ctx.tier === "low";
    const { world: all, camera: cam } = this;
    this.also = [all];
    const rt = (samples: number, depthBuffer: boolean) => new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples, depthBuffer, resolveDepthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
    this.shot = rt(low ? 2 : 4, true);
    this.mist = rt(0, false);
    this.mirror = rt(0, true);
    const vecs = (n: number) => Array.from({ length: n }, () => new Vector4());
    const u: U = (this.u = {
      uEye: { value: cam.position }, uEyeP: { value: new Vector3() }, uEyeC: { value: new Vector3() }, uTime: { value: 0 }, uSun: { value: new Vector3(0, 0.1, -1).normalize() }, uDawn: { value: 0 },
      uCar: { value: this.place }, uCarI: { value: new Matrix4() }, uCarR: { value: new Matrix3() }, uHead: { value: 0 }, uA: { value: 0 }, uRow: { value: 0 }, uP: { value: new Matrix4() }, uD: { value: new Matrix4() }, uPaper: { value: 1 },
      uTip: { value: 0 }, uCalm: { value: 0 }, uRing: { value: new Vector4() }, uHub: { value: new Vector3() }, uWave: { value: new Vector2() }, uFall: { value: new Vector2(1, 0) }, uLand: { value: new Vector3() }, uPush: { value: new Vector4() }, uTurn: { value: new Vector2(1, 0) }, uFiveTo: { value: this.five }, uLc: { value: vecs(NEAR) }, uLw: { value: vecs(HAZY) }, uDash: { value: 0 }, uIn: { value: 0 }, uPass: { value: 0 }, uVel: { value: new Vector3() }, uOpen: { value: 0 }, uHaze: { value: new Vector3() },
      uRock: { value: 1 }, uDusk: { value: 0 }, uFog: { value: 0 }, uFlow: { value: 0 }, ...SHORE(), tCau: { value: null }, uN: { value: 0 }, uWP: { value: vecs(SHEETS) }, uWR: { value: vecs(SHEETS) }, uWS: { value: vecs(SHEETS) }, uWH: { value: vecs(SHEETS) }, tPic: { value: null }, uPic: { value: new Vector4(12.8, 7.2, 1, 1) },
      tPaper: { value: null }, tMir: { value: this.mirror.texture }, uMirror: { value: 0 }, uRes: { value: new Vector2() }, tRockC: { value: ctx.textures.rock_c }, tRockN: { value: ctx.textures.rock_n }, tW: ocean.u.tW as U[string], uInv: { value: cam.projectionMatrixInverse }, uCam: { value: cam.matrixWorld },
    });

    this.shore = new Shore(u);

    // The sky.
    const tri = new BufferGeometry();
    tri.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const ink = paper.light;
    this.sky = new Mesh(tri, new ShaderMaterial({
      uniforms: u, depthWrite: false, blending: NoBlending,
      vertexShader: "varying vec3 vD; uniform mat4 uInv,uCam; void main(){ vec4 q=uInv*vec4(position.xy,1.,1.); vD=(uCam*vec4(q.xyz/q.w,0.)).xyz; gl_Position=vec4(position.xy,.99999,1.); }",
      fragmentShader: `varying vec3 vD; ${NOISE}${HEAVEN}${CLOUDS}${STILL}
      // As long as the paper world is there it stands right behind the lanterns, so that their edges are smoothed against it; then it moves out to where the sky is.
      void main(){ vec4 h=vec4(0.); float P=0.; if(uPaper>.001){ h=texture2D(tPaper,gl_FragCoord.xy/uRes); P=still(h.a); } vec3 c=vec3(0.); if(P<.999) c=skies(normalize(vD)); c=mix(c,h.rgb,P); float far=1.-P; far*=far; gl_FragColor=vec4(c,.5+899.5*far*far); }`,
    }));
    this.sky.renderOrder = 10;
    this.sky.frustumCulled = false;
    const land = (this.land = world(u, low, surf));
    this.lights = new Lights(ink, paper.lamps, u, low);
    this.car = new Car(model, u, low);
    this.beam = new Beam(processSteps.map(({ title }) => title.split(" & ").map((t, i) => (i ? `& ${t}` : t))), ROAD, low);
    this.beam.textures.forEach((t) => ctx.renderer.initTexture(t));
    const dust = (this.dust = specks(u, low));
    all.add(this.car.group, land.group, this.lights.stands, this.lights.others, this.lights.mesh, this.sky, this.lights.glints, dust, this.car.glass);
    this.hidden = [this.car.group, land.group, this.lights.stands, this.lights.others, dust, this.car.glass];
    land.group.traverse((o) => {
      if (o.userData.reach < 9000 || o.userData.from) this.small.push(o as Mesh);
    });
    all.children.forEach((o) => {
      if (o instanceof Mesh) o.frustumCulled = false;
    });

    const p: U = (this.p = { ...u, t: { value: this.shot.texture }, tMist: { value: this.mist.texture }, uPrev: { value: new Matrix4() }, uBlur: { value: 0 }, uPx: { value: new Vector2() }, uAspect: { value: 1 }, ...this.beam.u });
    const vs = "varying vec2 v; varying vec3 vD; uniform mat4 uInv,uCam; void main(){ v=position.xy*.5+.5; vec4 q=uInv*vec4(position.xy,1.,1.); vD=(uCam*vec4(q.xyz/q.w,0.)).xyz; gl_Position=vec4(position.xy,0.,1.); }";
    const pass = (fragmentShader: string) => new ShaderMaterial({ uniforms: p, vertexShader: vs, fragmentShader, depthTest: false, depthWrite: false, blending: NoBlending });
    // The mist: thicker over the water, in slow banks. Every lantern has its own ball of light in it, and the headlights their beams.
    this.mMist = pass(`varying vec2 v; varying vec3 vD; uniform sampler2D t; uniform vec4 uLw[${HAZY}]; uniform float uFog; uniform vec4 uFrom; ${STILL}${COMMON}${FLARE}
      float bank(vec3 p){ p.xz=vec2(uFrom.x*p.x+uFrom.y*p.z+uFrom.z,-uFrom.y*p.x+uFrom.x*p.z+uFrom.w); return vn(p.xz*.035+vec2(uTime*.05,p.y*.05))*.65+vn(p.xz*.11-uTime*.04+p.y*.12)*.35; }
      void main(){ vec3 d=normalize(vD); float z=texture2D(t,v).a; float T=min(z,520.); float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        float H=24., y0=uEye.y/H, k=d.y/H; float fall=abs(k*T)<1e-3?T:(1.-exp(-k*T))/k; float base=mix(.0105,.0075,uDawn)*exp(-y0)*clamp(fall,0.,4000.);
        float n=0.; for(int i=0;i<4;i++){ float s=min(T,150.)*(float(i)+j)*.25; vec3 q=uEye+d*s; n+=bank(q); } n=n*.25; base*=mix(.35,1.75,smoothstep(.25,.75,n)); base*=mix(1.,.45,smoothstep(520.,880.,z)); base+=uFog*min(z,200.);
        float tr=exp(-base); vec3 c=haze(d)*(1.-tr)*1.12;
        for(int i=0;i<${low ? 12 : HAZY};i++){ vec3 L=uLw[i].xyz-uEye; float b=dot(L,d); float h2=max(dot(L,L)-b*b,0.)+.030, h=sqrt(h2); float I=(atan((T-b)/h)+atan(b/h))/h; c+=${EMBER}*uLw[i].w*I*.0105*(.6+.8*n)*exp(-length(L)*(.006+uFog*.7)); }
        if(uHead>.001){ // More of the steps are near, where the light changes fastest.
          float M=min(T,64.); for(int i=0;i<${low ? 9 : 13};i++){ float x=(float(i)+j)/${low ? "9." : "13."}; float s=M*x*x*x; vec3 q=uEye+d*s; c+=min(beams(q),vec3(26.,17.,9.))*vec3(1.,.82,.60)*3.*M*x*x*${low ? "(1./9.)" : "(1./13.)"}*.00080*(.35+1.3*bank(q*1.7))*exp(-s*uFog); } }
        c+=flare(d,T); float P=uPaper>.001?still(texture2D(tPaper,v).a):0.; c*=1.-P; tr=mix(tr,exp(-max(z-3.,0.)*.30),P); gl_FragColor=vec4(min(c,vec3(12.)),tr); }`);
    const show = pass(`varying vec2 v; varying vec3 vD; uniform sampler2D t,tMist; uniform mat4 uPrev; uniform vec2 uPx; uniform vec3 uEye; uniform float uBlur,uAspect,uTime; ${STILL}${NOISE}${LETTERS(low)}
      vec3 seen(vec2 q,float z,vec3 dark){ vec3 c=texture2D(t,q).rgb; vec4 m=(texture2D(tMist,q+uPx*vec2(.8,.3))+texture2D(tMist,q+uPx*vec2(-.3,.8))+texture2D(tMist,q+uPx*vec2(-.8,-.3))+texture2D(tMist,q+uPx*vec2(.3,-.8)))*.25;${" m=m*.5+(texture2D(tMist,q+uPx*vec2(2.1,1.2))+texture2D(tMist,q+uPx*vec2(-1.2,2.1))+texture2D(tMist,q+uPx*vec2(-2.1,-1.2))+texture2D(tMist,q+uPx*vec2(1.2,-2.1)))*.125;"} float k=smoothstep(1.5,4.,z); return c*mix(1.,m.a,k)+m.rgb*k+dark*(1.-m.a)*k; }
      // The same for one of many places that are laid over each other: they smooth each other.
      vec3 seen1(vec2 q,vec4 a){ vec4 m=texture2D(tMist,q); float k=smoothstep(1.5,4.,a.a); return a.rgb*mix(1.,m.a,k)+m.rgb*k; }
      void main(){ vec3 d=normalize(vD); float z=texture2D(t,v).a; vec3 dark=vec3(0.); if(uPaper>.001){ vec4 h=texture2D(tPaper,v); dark=h.rgb*still(h.a); } vec3 c=seen(v,z,dark);
        ${low ? "" : `// What passes close by at speed is drawn out, as on film.
        if(uBlur>.001&&z>2.4){ vec4 q=uPrev*vec4(uEye+d*min(z,400.),1.); vec2 e=(v-(q.xy/q.w*.5+.5))*uBlur; float l=length(e*vec2(uAspect,1.)); e*=min(1.,.045/max(l,1e-5)); if(l>.0008){ float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5, w=1.; for(int i=0;i<7;i++){ vec2 x=v+e*((float(i)+j)/6.-.5); vec4 y=texture2D(t,x); if(y.a>2.4){ c+=seen1(x,y); w+=1.; } } c/=w; } }`}
        c+=written(uEye,d,z,c); gl_FragColor=vec4(c,1.); }`);
    const screen = new Mesh(tri, show);
    screen.frustumCulled = false;
    this.scene.add(screen);
  }

  get passes(): Material[] {
    return [this.mMist];
  }

  enter(p: number) {
    // Back from the pier: the drive goes on from there, without a new beginning.
    this.fresh = !(this.pier && p * (DRIVE + 1) > DRIVE - 0.8);
    this.pier = false;
    if (!this.fresh) {
      this.last = this.dist;
    }
    this.paper.enter();
  }

  update(goal: number, dt: number, time: number) {
    const { u, ctx, camera: cam, car, a, b, c, d, up, paper } = this;
    const { pointer, portrait, size } = ctx;
    const first = this.fresh;
    this.fresh = false;
    goal *= DRIVE + 1;
    this.at = first ? goal : damp(this.at, goal, 7, dt);
    // The car follows the scroll with its own weight. On its way out to the pier everything keeps to the car.
    const sd = this.shore.follow(this.at, dt, first);
    const s = this.surf ? lerp(this.at, sd, ss(LOCK - 0.5, 10.3, this.at)) : this.at;
    this.on = true;
    for (const o of [car.group, car.glass]) {
      if (o.parent !== this.world) this.world.add(o);
      o.visible = true;
    }
    u.uN.value = u.uDusk.value = 0;
    // The strip of film begins in fog; out to the pier it is one clear way. The look gets straight.
    const { shore, surf } = this;
    const shut = surf ? 0 : ss(DRIVE - 0.7, DRIVE - 0.05, s);
    u.uFog.value = 0.2 * shut;
    const hold = surf ? ss(10.3, 9.4, s) : ss(DRIVE - 0.05, DRIVE - 0.75, s);
    (u.uFlow.value as number) += dt;
    const aspect = size.x / size.y;
    u.uTime.value = time;
    this.ocean.advance(dt);

    // How it drives. Before the start the car stands; held, it gives all it has.
    const go = ss(4.28, 4.78, s);
    const push = pointer.down && s > 1.6 ? 1 : 0;
    this.standing = go < 0.001 || first;
    // On its way out to the pier it slows down, until only the scrolling moves it.
    const pull = surf && shore.locked ? shore.slack : 31 + 26 * push;
    this.speed = first ? 31 * go : Math.min(damp(this.speed, go * pull, go > 0.5 ? 0.9 : 3, dt), shore.locked && surf ? pull + 6 : 99);
    this.way += this.speed * dt;
    if (push && this.power < 0.12) this.wave = 0;
    this.power = damp(this.power, push, push ? 5 : 1.1, dt);
    this.wave = Math.min(900, this.wave + 170 * dt);
    (u.uWave.value as Vector2).set(this.wave, this.power * 1.5 * ss(620, 260, this.wave));
    const ride = 48 * Math.max(0, sd - 4.3) * go;
    let dist = this.way + ride;
    if (surf) dist = shore.steer(dist, this.speed, dt, first);
    if (shore.locked && surf) this.way = dist - ride;
    else {
      const all = LOOP * Math.floor(this.way / LOOP);
      this.way -= all;
      dist -= all;
    }
    this.dist = dist;
    shore.shine(shore.sd, dt, first);
    const gone = shore.gone(dist);
    u.uRock.value = (1 - shut) * (1 - shore.gone(dist - 34));
    let run = dist - this.last;
    run -= LOOP * Math.round(run / LOOP);
    if (first) run = 0;
    this.last = dist;
    const fast = first ? this.speed : clamp(Math.abs(run) / Math.max(dt, 1e-3), 0, 95);
    this.seen = first ? fast : damp(this.seen, fast, 5, dt);
    const [px, py] = [pointer.x * pointer.active, pointer.y * pointer.active];

    // The hand steers: across the lane, with the weight of a car behind it.
    const steer = clamp(px, -1, 1) * 1.15 * go * hold;
    const step = Math.min(dt, 0.033);
    this.sideV += ((steer - this.side) * 5 - this.sideV * 3.9) * step;
    this.side = first ? steer : this.side + this.sideV * step;
    const turn = bend(dist + 6) * (1 - shore.gone(dist + 6));
    this.wheel = damp(this.wheel, clamp(turn * 34 * go * hold - this.sideV * 0.42, -1.7, 1.7), 8, dt);
    this.roll = damp(this.roll, clamp(turn * this.seen * this.seen * 0.0011, -0.035, 0.035) + this.sideV * 0.006, 4, dt);
    shore.frame(dist, LANE + this.side, this.road);
    this.local.makeRotationY(-Math.atan2(this.sideV, Math.max(12, this.seen)) * 0.9);
    this.place.copy(this.road).multiply(this.local).multiply(this.m.makeRotationZ(this.roll)).multiply(this.m.makeTranslation(0, LIFT, 0));
    (u.uCarI.value as Matrix4).copy(this.place).invert();
    (u.uCarR.value as Matrix3).setFromMatrix4(this.place);
    u.uA.value = ((dist % LOOP) + LOOP) % LOOP;
    u.uPass.value = dist;
    const door = ss(3.05, 3.45, s) * ss(4.32, 4.04, s);
    car.pose(door, this.wheel, run);

    // From the paper film's space to the island: its lanterns hang over the car, and it is seen from the front.
    this.m.makeRotationY(Math.PI).setPosition(0, HIGH, 0).multiply(this.local.makeTranslation(-HOME.x, -HOME.y, -HOME.z));
    (u.uP.value as Matrix4).multiplyMatrices(this.road, this.m);
    (u.uD.value as Matrix4).copy(u.uP.value as Matrix4).invert();
    // The lanterns hang the way they hung there, and keep that when the car is gone.
    if (s < SEAT) {
      const e = (u.uP.value as Matrix4).elements;
      (u.uTurn.value as Vector2).set(e[0], -e[2]).normalize();
    }

    // The story.
    // The hills of paper are gone before the first lantern would have to pass behind one.
    u.uPaper.value = ss(0.66, 0.08, s);
    const since = Math.max(0, s - 0.2);
    const down = (since * since * 1.12) / (since + 0.16);
    u.uTip.value = down * (1.2 + 0.26 * down);
    u.uRow.value = ss(2.35, 3.5, s);
    // Before the car sets off, the last ones come down to the water too.
    u.uCalm.value = ss(3.2, 4.5, s);
    // The spiral turns; held, it turns faster. At first it stands as the paper film left it.
    this.spinV = damp(this.spinV, pointer.down && s > 0.5 && s < 3.4 ? 1.1 : 0.17, 2.2, dt);
    this.spin += this.spinV * dt * (s > 0.5 ? 1 : 0);
    if (s > 0.5) this.spin -= Math.PI * 2 * Math.round(this.spin / (Math.PI * 2));
    else if (s < 0.12) this.spin = 0;
    const spun = this.spin * ss(0.12, 0.5, s);
    const tip = u.uTip.value as number;
    (u.uRing.value as Vector4).set(ss(0.5, 1.25, s) * ss(3.7, 2.4, s), spun, ss(1.9, 1.0, s), tip * 60 + time * 6);
    // While it comes undone the spiral moves out over the bay. From the ends of its arms it falls into the open water, beside the road and a little behind the car.
    if (this.standing) {
      const hub = (u.uHub.value as Vector3).copy(HUB).applyMatrix4(u.uP.value as Matrix4);
      const out = ss(0, 0.95, tip);
      hub.addScaledVector(b.setFromMatrixColumn(this.road, 0), lerp(46, 14, this.ctx.portrait) * out).setY(hub.y - 6 * out);
      const land = (u.uLand.value as Vector3).copy(SPLASH).applyMatrix4(this.road);
      land.y = 0.8;
      a.copy(hub).add(land).multiplyScalar(0.5).applyMatrix4(u.uCarI.value as Matrix4);
      (u.uFall.value as Vector2).set(a.x, a.z).normalize();
    }
    // The headlights: the thin line first, then a breath, then all of it.
    u.uHead.value = ss(2.3, 2.4, s) * 0.12 + 0.88 * ss(2.46, 2.62, s) + 0.55 * this.power * ss(2.5, 2.7, s);
    u.uDash.value = ss(3.05, 3.5, s);
    const inside = ss(3.86, 4.08, s) * (surf ? seated(s) : 1);
    u.uIn.value = inside;
    this.outside = 1 - inside;
    const dawn = 0.42 * ss(6.9, 9.7, s) + (surf ? brighter(s) : 0);
    u.uDawn.value = dawn;
    const dials = car.dials.material.uniforms;
    dials.uWake.value = ss(3.85, 4.2, s);
    // As it wakes up, the needle goes once to the end and back.
    dials.uSpeed.value = lerp(260 * Math.sin(Math.PI * ss(3.9, 4.35, s)) ** 2, this.seen * 3.6, ss(4.23, 4.38, s));
    // The sun keeps to the open water ahead: the sky turns more slowly than the road.
    let want = heading(dist + 70) - 0.62;
    if (surf && shore.locked) want = lerp(want, heading(shore.at) - lerp(0.62, 0.95, ss(9.6, 11.2, s)), ss(LOCK, 10, s));
    let off = want - this.az;
    off -= Math.PI * 2 * Math.round(off / (Math.PI * 2));
    this.az += first ? off : off * (1 - Math.exp(-0.35 * dt));
    this.bearing = this.az - lerp(heading(dist), heading(shore.at), gone);
    this.bearing -= Math.PI * 2 * Math.round(this.bearing / (Math.PI * 2));
    const el = lerp(-0.1, -0.045, ss(7.2, 9.9, s));
    (u.uSun.value as Vector3).set(-Math.sin(this.az) * Math.cos(el), Math.sin(el), -Math.cos(this.az) * Math.cos(el));
    (u.uHaze.value as Vector3).set(lerp(0.12, 0.5, dawn), lerp(0.042, 0.2, dawn), lerp(0.03, 0.12, dawn));

    // Where it was before is good enough for the rest of this picture.
    if (s < 1.6) paper.update(12 / 13, dt, time);
    this.lanterns(s, time, dist);
    if (surf && shore.locked) this.near();
    this.touch(s, px, py, dt);

    // The lens.
    let lens: number;
    let shift = 0;
    if (s < SEAT) {
      a.set(along(s, 1) * lerp(1, 0.8, portrait * this.outside), along(s, 2), along(s, 3) * lerp(1, 1.12, portrait * this.outside));
      b.set(along(s, 4), along(s, 5), along(s, 6));
      // On a phone the whole car needs more room.
      const back = 1 + 0.42 * portrait * ss(2.6, 3.0, s) * ss(3.6, 3.35, s);
      a.x = b.x + (a.x - b.x) * back;
      a.z = b.z + (a.z - b.z) * back;
      // It answers to the hand here too.
      const free = ss(0.6, 1.4, s) * ss(3.9, 3.5, s);
      a.x += px * 0.5 * free;
      a.y += py * 0.22 * free;
      this.m.lookAt(a, b, up.set(0, 1, 0));
      this.q.setFromRotationMatrix(this.m);
      lens = along(s, 7);
      const on = ss(0.1, 1.05, s);
      if (on < 1) {
        // Exactly where the paper film left it, then down with the wheel.
        this.m.copy(u.uP.value as Matrix4).premultiply(this.local.copy(this.road).invert()).multiply(paper.camera.matrixWorld);
        this.m.decompose(c, this.q2, d);
        a.lerpVectors(c, a, on);
        this.q.copy(this.q2.slerp(this.q, ss(0.1, 0.8, s)));
        lens = lerp(36, lens, on);
        shift = 1 - ss(0.1, 0.8, s);
      }
      this.m.copy(this.road);
    } else {
      // In the seat: the head stays a little behind what the car does, and looks into the turn.
      const calm = ss(SEAT, SEAT + 0.5, s);
      a.copy(EYE);
      a.x += clamp(-turn * this.seen * this.seen * 0.0016, -0.05, 0.05) * calm * hold + px * 0.03;
      a.y += py * 0.012;
      shore.frame(dist + 16 + this.seen * 0.75, LANE * 0.7 + this.side * 0.5, this.m);
      b.setFromMatrixPosition(this.m).addScaledVector(up.setFromMatrixColumn(this.m, 1), 0.95).applyMatrix4(u.uCarI.value as Matrix4).sub(a).normalize();
      c.set(0, -0.0175, -1);
      b.lerp(c, 1 - 0.62 * calm * hold);
      b.normalize();
      b.x += px * 0.17 * calm;
      b.y += py * 0.07 * calm;
      up.set(clamp(-turn * 2.2, -0.05, 0.05) * calm * hold, 1, 0);
      this.m.lookAt(a, b.add(a), up);
      this.q.setFromRotationMatrix(this.m);
      lens = lerp(58, 60 + clamp((this.seen - 31) * 0.2, 0, 11) * hold, calm);
      if (surf && shore.locked) lens = shore.lens(s, a, this.q, lens, this.place, true, px, py);
      this.m.copy(this.place);
    }
    this.m.multiply(this.local.compose(a, this.q, this.one));
    this.m.decompose(cam.position, cam.quaternion, d);
    cam.aspect = aspect;
    cam.fov = wide(lens, aspect);
    // The row of stones looks farther with the same lens.
    cam.near = 0.05;
    cam.far = 3000;
    cam.setViewOffset(size.x, size.y, -size.x * 0.17 * 1.05 * shift * (1 - portrait), size.y * 0.17 * 1.05 * shift * portrait, size.x, size.y);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    (u.uEyeC.value as Vector3).copy(cam.position).applyMatrix4(u.uCarI.value as Matrix4);
    (u.uEyeP.value as Vector3).copy(cam.position).applyMatrix4(u.uD.value as Matrix4);

    // The paper world is seen from the same place as long as it is there.
    if (s < 1) {
      const e = paper.camera;
      this.m.multiplyMatrices(u.uD.value as Matrix4, cam.matrixWorld).decompose(e.position, e.quaternion, d);
      e.fov = cam.fov;
      e.aspect = aspect;
      e.setViewOffset(size.x, size.y, cam.view!.offsetX, cam.view!.offsetY, size.x, size.y);
      e.updateMatrixWorld();
      e.updateProjectionMatrix();
    }

    this.beam.update(s, dist, cam, aspect, portrait, px, py, pointer.active, 1 + 0.6 * this.power, dt, first);

    // What passes close by leaves a trace on the film.
    const p = this.p;
    (p.uPrev.value as Matrix4).copy(first ? this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse) : this.prev);
    this.prev.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    p.uBlur.value = ss(4.25, 4.65, s) * clamp(0.0085 / Math.max(dt, 0.004), 0.2, 1.1);
    p.uAspect.value = aspect;
    // The bends ahead, for the little map beside the speed.
    const road = dials.uBends.value as number[];
    for (let i = 1, h = 0, x = 0; i < road.length; i++) {
      h += bend(dist + (i - 0.5) * 22) * 22;
      x -= Math.sin(h) * 22;
      road[i] = x;
    }
    u.uOpen.value = Math.min(dt, 0.034) * 0.26 * ss(4.25, 4.65, s);
    (u.uVel.value as Vector3).set(0, 0, -this.seen).transformDirection(this.place).multiplyScalar(this.seen);

    // Nobody sees it: nothing is drawn.
    const covered = (u.uPaper.value as number) > 0.9999;
    this.hidden.forEach((o) => (o.visible = !covered));
    this.lights.mesh.visible = dawn < 0.95;
    this.lights.glints.visible = s > 2.5 && dawn < 0.95;
    this.lights.others.visible = !covered && surf;
    this.cull(cam.position, first);
  }

  private cull(eye: Vector3, all: boolean) {
    for (const o of this.small) {
      const ball = o.geometry.boundingSphere!;
      const away = ball.center.distanceTo(eye) - ball.radius;
      const { reach, from } = o.userData;
      // The first picture after a scene change is also the one behind the splash: there the graphics card gets all of them.
      o.visible = all || (from ? away >= from : away < reach);
    }
  }

  private list: Vector4[] = [];
  private order: number[] = [];
  /** On the way out to the pier: the nearest lanterns of both roads light the car and the air. */
  private near() {
    const { u, a, lights, shore, list, order, camera: cam } = this;
    const low = this.ctx.tier === "low";
    shore.lanterns(lights.posts2, lights.away2, null);
    let n = 0;
    const put = (x: number, y: number, z: number, w: number) => {
      if (n === list.length) {
        list.push(new Vector4());
        order.push(n);
      }
      list[n++].set(x, y, z, w);
    };
    lights.posts.forEach((v) => put(v.x, v.y, v.z, Math.min(1, v.w)));
    lights.posts2.forEach((v) => {
      a.set(v.x, v.y, v.z).applyMatrix4(shore.exit.out);
      put(a.x, a.y, a.z, v.w);
    });
    pick(list, order, this.b.setFromMatrixPosition(this.place), u.uLc.value as Vector4[], low ? 7 : NEAR, u.uCarI.value as Matrix4);
    pick(list, order, cam.position, u.uLw.value as Vector4[], low ? 12 : HAZY, null);
  }

  /** What of the island is seen from the pier: first all that is solid, later what lies on the sea. */
  island(eye: PerspectiveCamera, late: boolean) {
    const { world: all, lights, land } = this;
    const loose = new Set<Object3D>([lights.glints, this.dust]);
    const not = new Set<Object3D>([this.sky, this.car.group, this.car.glass]);
    lights.glints.visible = lights.mesh.visible = (this.u.uTip.value as number) > 1.5 && (this.u.uDrift.value as number) > 0;
    this.dust.visible = lights.stands.visible = lights.others.visible = land.group.visible = true;
    land.sea.visible = land.thin.visible = false;
    this.ramps(true);
    this.cull(eye.position, false);
    only(all, (o) => (late ? loose.has(o) : !loose.has(o) && !not.has(o)), () => this.ctx.renderer.render(all, eye));
  }
  /** Of the road that the car takes only one can be there: the one that is still, or the one that can rise. */
  private ramps(taken: boolean) {
    const { shore, land, u } = this;
    land.ramps.forEach((o, i) => (o.visible = !(taken && i === shore.index)));
    u.uTaken.value = taken ? shore.index : -1;
    this.lights.pier.visible = taken;
  }
  /** Straight to the pier: what stands along the coast road has to be somewhere too. */
  ashore(time: number) {
    const { shore } = this;
    this.u.uRow.value = 1;
    (this.u.uWave.value as Vector2).set(900, 0);
    this.lanterns(9, time, shore.at + 60);
  }

  /** Where a side road leaves, the wall and its lanterns go with it. */
  private corner(at: number) {
    for (const e of EXITS) {
      const L = (((at - e.d) % LOOP) + LOOP) % LOOP;
      if (L > e.nose) continue;
      this.shore.stand(e, L, this.m);
      return;
    }
  }

  /** Where the lanterns are, and which of them are near enough to light the car and the mist. */
  private lanterns(s: number, time: number, dist: number) {
    const { u, a, b, c, d, five } = this;
    const { posts, away } = this.lights;
    const hub = u.uHub.value as Vector3;
    const land = u.uLand.value as Vector3;
    const half = POSTS / 2;
    const row = u.uRow.value as number;
    for (let j = 0; j < 2; j++) {
      const o = j ? 0.5 : 0;
      const k0 = Math.floor(dist / SPACE - o);
      for (let i = 0; i < half; i++) {
        // The first ones are the nearest: they come down first.
        const k = k0 + (i < 24 ? i : i < 24 + BEHIND ? 23 - i : i - BEHIND);
        const at = (k + o) * SPACE;
        frame(at, j ? ROWS.left : ROWS.right, this.m);
        if (!j && this.surf) this.corner(at);
        a.setFromMatrixPosition(this.m).addScaledVector(b.setFromMatrixColumn(this.m, 1), ROWS.high);
        const w = (at - dist - (u.uWave.value as Vector2).x) / 32;
        posts[j * half + i].set(a.x, a.y, a.z, ss(0, 1, row * 8 - Math.abs(at - dist) / 42) * (1 + (u.uWave.value as Vector2).y * Math.exp(-w * w)));
        // It leaves the stream over the bay and comes down on its place in the very moment its light reaches the road: the nearest first.
        const to = away[j * half + i];
        const h = Math.abs(Math.sin(k * 12.9898 + j * 78.233) * 43758.5453) % 1;
        const h2 = (h * 57.31) % 1;
        const lit = 2.35 + 1.15 * (0.5 - Math.sin(Math.asin(1 - 2 * clamp((0.4 + Math.abs(at - dist) / 42) / 8)) / 3));
        const T = s > 3.62 ? 1 : clamp((s - lit) / (0.95 + 0.35 * h) + 1);
        if (T >= 1 || T <= 0) to.set(0, 0, 0, T);
        else {
          const e = 1 - (1 - T) ** 2.4;
          const g = 1 - e;
          const f = 0.3 + 0.45 * h2;
          const n = 1 - f;
          // Where it was in the stream.
          b.copy(hub).multiplyScalar(n * n * n).addScaledVector(c.set(hub.x, lerp(hub.y, land.y, 0.42), hub.z), 3 * n * n * f).addScaledVector(c.copy(land).setY(land.y + 26), 3 * n * f * f).addScaledVector(land, f * f * f);
          b.x += (h - 0.5) * 12;
          b.y += (h2 - 0.5) * 8;
          const far = b.distanceTo(a);
          c.copy(b).sub(a);
          d.copy(c).multiplyScalar(0.68).setY(c.y * 0.8 + 5 + far * 0.05);
          // The last metres straight down, from the side of the sea.
          b.setFromMatrixColumn(this.m, 0).multiplyScalar(j ? 0.6 : 1.8).setY(2.2 + far * 0.055);
          c.multiplyScalar(g * g * g).addScaledVector(d, 3 * g * g * e).addScaledVector(b, 3 * g * e * e);
          const sway = g * Math.min(1, e * 4) * 1.6;
          to.set(c.x + Math.sin(time * 0.7 + h * 40) * sway, c.y + Math.sin(time * 0.9 + h2 * 40) * sway * 0.5, c.z + Math.cos(time * 0.6 + h2 * 30) * sway, lerp(2.4, 1, ss(0.2, 0.93, e)) * ss(0, 0.14, T));
        }
      }
    }
    // The five big ones go first, down to the water at the side of the road, and stay there.
    const near = u.uLc.value as Vector4[];
    const hazy = u.uLw.value as Vector4[];
    const low = this.ctx.tier === "low";
    const intro = s < 4.2;
    const inv = u.uCarI.value as Matrix4;
    const ring = u.uRing.value as Vector4;
    let n = 0;
    let h = 0;
    (this.paper.lamps.places as Vector4[]).forEach((v, i) => {
      if (this.standing) this.rest[i].set(40 + 9 * i, 0, 34 - 13 * i).applyMatrix4(this.place).setY(0.85);
      const come = ss(0.1 + i * 0.05, 1.45 + i * 0.12, s);
      a.copy(this.rest[i]);
      a.x += Math.sin(time * 0.3 + i) * 0.8;
      a.y += 0.14 * Math.sin(time * 0.9 + i * 2);
      five[i].set(a.x, a.y, a.z, 2 + come);
      if (!intro) return;
      b.set(v.x, v.y, v.z).applyMatrix4(u.uP.value as Matrix4).lerp(a, come);
      hazy[h++].set(b.x, b.y, b.z, 0.8 * come * ss(4.1, 3.4, s));
      // Two lights that sink with the stream, for the car; the others for the damp air round it.
      const t = (time * 0.35 + i / 5) % 1;
      const f = t * t * (2 - t);
      const g = 1 - f;
      a.copy(hub).multiplyScalar(g * g * g).addScaledVector(c.set(hub.x, lerp(hub.y, land.y, 0.42), hub.z), 3 * g * g * f).addScaledVector(c.copy(land).setY(land.y + 26), 3 * g * f * f).addScaledVector(land, f * f * f);
      hazy[h++].set(a.x, a.y, a.z, 24 * ring.x * ss(2.7, 1.9, s) * ss(0, 0.15, t) * ss(1, 0.85, t));
    });
    // The hand holds a light of its own over the paint.
    if (intro) near[n++].copy(this.held);
    for (let i = -1; n < NEAR; i++)
      for (let j = 0; j < 2 && n < NEAR; j++) {
        const o = j ? 0.5 : 0;
        const k0 = Math.floor(dist / SPACE - o);
        const v = posts[j * half + (i < 0 ? 24 : i)];
        const rel = (k0 + i + o) * SPACE - dist;
        const on = ss(0, 1, row * 8 - Math.abs(rel) / 42);
        a.set(v.x, v.y, v.z).applyMatrix4(inv);
        near[n++].set(a.x, a.y, a.z, on * ss(-SPACE * 1.05, -SPACE * 0.55, rel) * (intro ? 1 : ss(SPACE * 3.95, SPACE * 3, rel)));
      }
    const all = low ? 12 : HAZY - 1;
    const far = (all - h - (h % 2)) / 2;
    for (let i = -1; h < HAZY; i++)
      for (let j = 0; j < 2 && h < HAZY; j++) {
        const v = posts[j * half + (i < 0 ? 24 : i)];
        const o = j ? 0.5 : 0;
        const rel = (Math.floor(dist / SPACE - o) + i + o) * SPACE - dist;
        hazy[h++].set(v.x, v.y, v.z, ss(0, 1, row * 8 - Math.abs(rel) / 42) * ss(SPACE * (far - 1.05), SPACE * (far - 2), rel));
      }
  }

  /** The hand: it parts the lanterns like water, and a light goes with it over the black paint. */
  private touch(s: number, px: number, py: number, dt: number) {
    const { u, a, b, camera: cam } = this;
    const { pointer } = this.ctx;
    this.hand = damp(this.hand, pointer.active * (pointer.down ? 1.9 : 1) * ss(0.7, 1.4, s) * ss(3.7, 3.1, s), 5, dt);
    if (this.hand < 0.002) {
      this.held.w = 0;
      (u.uPush.value as Vector4).w = 0;
      return;
    }
    a.copy(cam.position).applyMatrix4(u.uCarI.value as Matrix4);
    b.set(px, py, 0.5).unproject(cam).applyMatrix4(u.uCarI.value as Matrix4).sub(a).normalize();
    // As far away as the car is, a little before it.
    const far = Math.max(1.2, -a.x * b.x + (0.7 - a.y) * b.y + (0.8 - a.z) * b.z);
    const at = this.c.copy(a).addScaledVector(b, far).applyMatrix4(this.place);
    (u.uPush.value as Vector4).set(at.x, at.y, at.z, this.hand);
    a.addScaledVector(b, Math.max(0.8, far - 2.2));
    this.held.set(a.x, Math.max(0.35, a.y + 0.35), a.z, this.hand * 0.9);
  }

  /** The pier keeps the car moving: this is where the drive would go on. */
  take(dist: number, at: number, wheel: number, seen: number) {
    this.wheel = wheel;
    this.seen = seen;
    this.pier = true;
    this.dist = this.last = dist;
    this.at = at;
    this.sideV = 0;
    this.way = dist - 48 * (this.shore.sd - 4.3);
    this.az = (this.surf ? heading(this.shore.at) : heading(dist)) + this.bearing;
    this.side = 0;
  }

  fit() {
    const { x, y } = this.ctx.size;
    if (this.shot.width === x && this.shot.height === y) return;
    this.shot.setSize(x, y);
    this.mist.setSize(Math.ceil(x / 2), Math.ceil(y / 2));
    this.mirror.setSize(Math.ceil(x / 2), Math.ceil(y / 2));
    (this.p.uPx.value as Vector2).set(1 / this.mist.width, 1 / this.mist.height);
    (this.u.uRes.value as Vector2).set(x, y);
  }

  prerender() {
    const r = this.ctx.renderer;
    const { world: all, u } = this;
    this.fit();
    this.ocean.pass(r);
    if ((u.uPaper.value as number) > 0.001) this.p.tPaper.value = this.paper.behind();
    r.setClearColor(0, 0);
    // The car upside down, for the wet road under it.
    u.uMirror.value = this.outside * ss(1.05, 1.35, this.at);
    if (u.uMirror.value > 0) this.upside(all);
    r.setRenderTarget(this.shot);
    r.setClearColor(0, 1);
    r.clear();
    this.draw();
    if ((u.uPaper.value as number) <= 0.9999) this.fs.draw(r, this.mMist as never, this.mist);
  }

  /** The island; and on the way out to it the pier, with one lens, as one place. */
  private draw() {
    const r = this.ctx.renderer;
    const { world: all, camera: cam, u, land, shore, pier2: pier, car, dust } = this;
    const out = !!pier && this.surf && shore.locked;
    const share = out ? ss(LOCK + 0.05, 10.3, shore.sd) : 0;
    u.uShare.value = share;
    this.ramps(out);
    shore.space(true);
    land.sea.visible = share <= 0;
    land.thin.visible = share > 0 && share < 1;
    if (!pier || !out) {
      r.render(all, cam);
      return;
    }
    // One sea thins out over the other.
    shore.other(cam, false, (eye) => only(pier.all, (o) => pier.solid.has(o) || (o === pier.sea && share > 0), () => r.render(pier.all, eye)));
    const late = new Set<Object3D>([car.glass, dust]);
    const wet = (u.uPour.value as number) > 0;
    only(all, (o) => !wet || !late.has(o), () => r.render(all, cam));
    if (!wet) return;
    pier.air.forEach((o) => (o.visible = true));
    shore.other(cam, false, (eye) => only(pier.all, (o) => pier.air.has(o), () => r.render(pier.all, eye)));
    only(all, (o) => late.has(o), () => r.render(all, cam));
  }

  /** The car upside down, into its own picture. */
  upside(all: Scene) {
    const r = this.ctx.renderer;
    const { u, car } = this;
    {
      const shown = all.children.map((o) => o.visible);
      all.children.forEach((o) => (o.visible = o === car.group));
      // Upside down, a face that looked at the lens looks away: turned round once more, the right ones are drawn.
      car.group.scale.z = -1;
      car.dials.visible = false;
      this.local.makeScale(1, -1, 1).setPosition(0, -2 * LIFT, 0);
      this.m.copy(this.place);
      this.place.multiply(this.local);
      const e = u.uEyeC.value as Vector3;
      e.y = -e.y - 2 * LIFT;
      r.setRenderTarget(this.mirror);
      r.clear();
      r.render(all, this.camera);
      e.y = -e.y - 2 * LIFT;
      car.group.scale.z = 1;
      car.dials.visible = true;
      this.place.copy(this.m);
      all.children.forEach((o, i) => (o.visible = shown[i]));
    }
  }

  dispose() {
    [this.shot, this.mist, this.mirror].forEach((t) => t.dispose());
    this.mMist.dispose();
    this.world.traverse((o) => {
      const m = o as Mesh;
      m.geometry?.dispose();
      (m.material as Material | undefined)?.dispose();
    });
  }
}
