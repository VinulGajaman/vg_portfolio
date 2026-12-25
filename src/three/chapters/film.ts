/**
 * Work, "The Film". The car of the night drive goes on, the lens does not: it rises, and the road below turns out to be a
 * strip of film. Its white lines break up into the holes along the edge, its walls fall away, its lanterns fly up. On the
 * film is what the visitor has just seen, then the projects. The lens rides it, goes round its edge, flies up the light that
 * falls through it, drops down its spiral, and stands where all its loops close to one picture. At the end it is wound up,
 * and through the middle of the roll it goes on.
 *
 * s counts screens scrolled, 0 … FILM + 1. The first picture is the last one of the drive, in the same fog, with the same car.
 */
import {
  BufferGeometry, DataTexture, Float32BufferAttribute, FloatType, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, NearestFilter, NoBlending, OrthographicCamera, Quaternion, RGBAFormat, Scene, ShaderMaterial,
  Vector2, Vector3, Vector4, WebGLRenderTarget, type Material, type Matrix3, type Texture,
} from "three";
import { JOINED, SHOWN } from "../cinema/lens";
import type { Pictures } from "../cinema/pictures";
import { COUNT } from "../cinema/trace";
import { Words, WRITTEN, type Place } from "../cinema/words";
import { NEAR } from "../drive/car";
import { CLOUDS, COMMON, EMBER, HEAVEN } from "../drive/glsl";
import { POSTS } from "../drive/lights";
import { LOOP, ROWS, SPACE } from "../drive/road";
import { specks, type U } from "../drive/world";
import { further, ONE, ROLL } from "../film/coil";
import { CELLS, DEEP, looks, PRINT, type Looks } from "../film/look";
import { CLOSE, FROM, NEARER, Way } from "../film/path";
import { AHEAD, basis, CROSS, FIFTH, LOCK, PITCH, RIDE, spot, STOPS, SUN } from "../film/strip";
import { NOISE } from "../glsl";
import { Fullscreen } from "../post";
import { begins, DRIVE, ENDING, FILM, named, OPENING } from "../script";
import type { Chapter, Ctx } from "../types";
import { clamp, damp, lerp, ss } from "../util";
import { EYE, HAZY, LANE, LIFT, wide, type Drive } from "./drive";

const mod = (a: number, n: number) => ((a % n) + n) % n;
/** Lanterns of each row that fly up. */
const ROW = 14;
/** Half the width of what the sun looks at. */
const REACH = 62;
/** Pictures before which the lens stops, on the two still lengths of film. */
const HALTS: { strip: typeof RIDE; u: number; back: boolean }[] = [...STOPS.map((u, i) => ({ strip: RIDE, u, back: i > 1 })), { strip: CROSS, u: FIFTH, back: false }];

export class Film implements Chapter {
  readonly scene = new Scene();
  readonly fov = 42;
  readonly flat = true;
  readonly shots = [0.02, 0.5, 0.8, 1.2, 1.7, 2.3, 2.9, 3.9, 4.6, 5.6, 6.4, 7.25, 7.7, 8.2, 8.9, 9.2, 9.8, 10.8, 11.5, 12.4, 13.5, 15.5, 16.2].map((s) => s / (FILM + 1));
  readonly also: Scene[];
  readonly camera;
  private all = new Scene();
  private cast = new Scene();
  private u: U;
  private p: U;
  private fs = new Fullscreen();
  private whole: WebGLRenderTarget;
  private shade: WebGLRenderTarget;
  private sun = new OrthographicCamera(-REACH, REACH, REACH, -REACH, 0, 400);
  private mMist: ShaderMaterial;
  private mJoin: ShaderMaterial;
  private words: Words;
  private readonly when = [OPENING, ...Array.from({ length: COUNT }, (_, i) => named(i)), ENDING];
  private place: Place = { from: 0, to: 0, at: new Vector3(), right: new Vector3(), up: new Vector3() };
  private things: Looks;
  private ways: Way[] = [];
  private shape = -1;
  private at = 0;
  private fresh = true;
  private shift = 0;
  private wheel = 0;
  private side = 0;
  private seen = 0;
  private last = 0;
  /** Metres the car has gone on by itself, after the lens has left it. */
  private gone = 0;
  private from = -0.62;
  private spin = 0;
  private spinV = 0;
  private prev = new Matrix4();
  private lamps = Array.from({ length: ROW * 2 }, () => new Vector4());
  private order: number[] = [];
  /** Both edges of the film near the hand: where they are, how fast they move. */
  private string = new Float32Array(CELLS.count * 4);
  private pluck: DataTexture;
  private plucked = -1;
  private touch = new Vector2(99, 0);
  private hand = 0;
  private m = new Matrix4();
  private m2 = new Matrix4();
  private q = new Quaternion();
  private q2 = new Quaternion();
  private a = new Vector3();
  private b = new Vector3();
  private c = new Vector3();
  private one = new Vector3(1, 1, 1);
  private f = spot();

  constructor(private ctx: Ctx, private drive: Drive, private pictures: Pictures, past: Texture, titles: string[][]) {
    const low = ctx.tier === "low";
    const { u } = drive;
    this.u = u;
    this.camera = drive.camera;
    this.also = [this.all, this.cast];
    const size = low ? 512 : 1024;
    this.shade = new WebGLRenderTarget(size, size, { type: HalfFloatType, depthBuffer: true, minFilter: LinearFilter, magFilter: LinearFilter });
    this.pluck = new DataTexture(this.string, CELLS.count, 1, RGBAFormat, FloatType);
    this.pluck.minFilter = this.pluck.magFilter = NearestFilter;
    Object.assign(u, {
      uShift: { value: 0 }, uFocus: { value: 30 }, uLensA: { value: 0 }, uFront: { value: 0 }, uBright: { value: 0.8 }, uAll: { value: 0.6 }, uGate: { value: new Vector4() }, uHandF: { value: new Vector4() }, uLock: { value: 0 }, uShow: { value: 0 }, uSpin: { value: 0 },
      uOne: { value: new Vector4(ONE.x, ONE.y, 0, 0) }, uOneE: { value: LOCK.eye }, uOneX: { value: LOCK.right }, uOneD: { value: AHEAD }, tCast: { value: this.shade.texture }, uCast: { value: new Matrix4() }, uCastS: { value: new Vector4() }, uLit: { value: 1 }, uSink: { value: 0 },
      uRoll: { value: new Vector4(ROLL.hole, ROLL.hole, 0, 0) }, uRollM: { value: LOCK.eye.clone().addScaledVector(AHEAD, ROLL.far) }, tPluck: { value: this.pluck }, uPluck: { value: new Vector4() }, uCalm: { value: 0 }, uSmoke: { value: 0 }, uGone: { value: new Vector2() }, uStop: { value: 1 },
    });
    u.tPic.value = pictures.texture;

    const tri = new BufferGeometry();
    tri.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const sky = new Mesh(tri, new ShaderMaterial({
      uniforms: u, depthWrite: false, blending: NoBlending,
      vertexShader: "varying vec3 vD; uniform mat4 uInv,uCam; void main(){ vec4 q=uInv*vec4(position.xy,1.,1.); vD=(uCam*vec4(q.xyz/q.w,0.)).xyz; gl_Position=vec4(position.xy,.99999,1.); }",
      fragmentShader: `varying vec3 vD; ${NOISE}${HEAVEN}${CLOUDS}${DEEP} void main(){ gl_FragColor=deep(normalize(vD)); }`,
    }));
    sky.renderOrder = 10;
    this.things = looks(u, low, past, ctx.renderer, ctx.portrait > 0.5);
    this.all.add(this.things.group, sky, specks(u, low));
    this.all.children.forEach((o) => (o.frustumCulled = false));
    this.cast.add(...this.things.shades);
    this.words = new Words(titles, low);
    this.words.words.forEach((w) => ctx.renderer.initTexture(w.texture));

    // Smaller copies of it, for places far out of focus.
    this.whole = new WebGLRenderTarget(4, 4, { type: HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
    const p: U = (this.p = {
      ...u, t: { value: drive.shot.texture }, tMist: { value: drive.mist.texture }, tAll: { value: this.whole.texture }, uPrev: { value: new Matrix4() }, uBlur: { value: 0 }, uPx: { value: new Vector2() }, uAspect: { value: 1 }, uTan: { value: 1 }, ...this.words.u,
    });
    const vs = "varying vec2 v; varying vec3 vD; uniform mat4 uInv,uCam; void main(){ v=position.xy*.5+.5; vec4 q=uInv*vec4(position.xy,1.,1.); vD=(uCam*vec4(q.xyz/q.w,0.)).xyz; gl_Position=vec4(position.xy,0.,1.); }";
    const pass = (fragmentShader: string) => new ShaderMaterial({ uniforms: p, vertexShader: vs, fragmentShader, depthTest: false, depthWrite: false, blending: NoBlending });
    const N = low ? 12 : 24;
    // The air: the fog of the drive, balls of light round the lanterns, headlights; and the light of the sun, step by step, in the colours of whatever film it has come through.
    this.mMist = pass(`varying vec2 v; varying vec3 vD; uniform sampler2D t,tCast; uniform mat4 uCast; uniform vec4 uLw[${HAZY}]; uniform float uFog,uSmoke,uStop; ${COMMON}
      float bank(vec3 p){ return vn(p.xz*.035+vec2(uTime*.05,p.y*.05))*.65+vn(p.xz*.11-uTime*.04+p.y*.12)*.35; }
      float smoke(vec3 p){ return vn(p.xy*.09+vec2(uTime*.10,p.z*.07))*.6+vn(p.zy*.21-vec2(uTime*.12,p.x*.13))*.4; }
      void main(){ vec3 d=normalize(vD); float z=texture2D(t,v).a; float T=min(z,520.); float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        float H=24., y0=(uEye.y+17.)/H, k=d.y/H; float fall=abs(k*T)<1e-3?T:(1.-exp(-k*T))/k; float base=mix(.0105,.0075,uDawn)*exp(-y0)*clamp(fall,0.,4000.);
        float n=0.; for(int i=0;i<4;i++){ float s=min(T,150.)*(float(i)+j)*.25; n+=bank(uEye+d*s); } n*=.25; base*=mix(.35,1.75,smoothstep(.25,.75,n)); base*=mix(1.,.45,smoothstep(520.,880.,z)); base+=uFog*min(z,200.)+min(z,400.)*mix(.0011,.0004,uSmoke>.5?1.:uSmoke*2.)*smoothstep(880.,700.,z);
        float tr=exp(-base); vec3 c=haze(d)*(1.-tr)*1.12;
        for(int i=0;i<${low ? 12 : HAZY};i++){ if(uLw[i].w<.002) continue; vec3 L=uLw[i].xyz-uEye; float b=dot(L,d); float h2=max(dot(L,L)-b*b,0.)+.030, h=sqrt(h2); float I=(atan((T-b)/h)+atan(b/h))/h; c+=${EMBER}*uLw[i].w*I*.0105*(.6+.8*n)*exp(-length(L)*(.006+uFog*.7)); }
        float M=min(T,64.); if(uHead>.001) for(int i=0;i<${low ? 6 : 10};i++){ float x=(float(i)+j)/${low ? "6." : "10."}; float s=M*x*x*x; vec3 q=uEye+d*s; c+=min(beams(q),vec3(26.,17.,9.))*vec3(1.,.82,.60)*3.*M*x*x*${low ? "(1./6.)" : "(1./10.)"}*.00080*(.35+1.3*bank(q*1.7))*exp(-s*uFog); }
        if(uSmoke>.001){ M=min(T,105.); float g=max(dot(d,uSun),0.); float ph=.09+.32*pow(g,5.)+.45*pow(g,50.); vec3 sun=mix(vec3(.8,.22,.05),vec3(2.5,1.18,.56),uDawn)*smoothstep(-.03,.06,uSun.y)*uSmoke; float w=M/${N}.; for(int i=0;i<${N};i++){ float s=(float(i)+j)*w; vec3 q=uEye+d*s; vec3 e=(uCast*vec4(q,1.)).xyz; vec3 L=vec3(1.); vec2 a=abs(e.xy-.5); if(max(a.x,a.y)<.5){ vec4 k=texture2D(tCast,e.xy); L=mix(vec3(1.),k.rgb*1.5,smoothstep(k.a+.3,k.a+1.2,e.z)*smoothstep(.5,.42,max(a.x,a.y))); } c+=sun*L*ph*w*.0095*(.25+1.5*smoke(q))*tr; } }
        gl_FragColor=vec4(min(c,vec3(12.)),tr)*uStop; }`);
    this.mJoin = pass(JOINED);
    const screen = new Mesh(tri, pass(SHOWN(low, WRITTEN(low, false))));
    screen.frustumCulled = false;
    this.scene.add(screen);
  }

  get passes(): Material[] {
    return [this.mMist, this.mJoin];
  }

  enter() {
    this.fresh = true;
  }

  /** The way for this shape of screen. */
  private get way() {
    return this.ways[0];
  }

  update(goal: number, dt: number, time: number) {
    const { u, ctx, camera: cam, drive, a, b, c } = this;
    const { car } = drive;
    const { pointer, portrait, size } = ctx;
    const first = this.fresh;
    this.fresh = false;
    if (Math.abs(portrait - this.shape) > 0.01) {
      if (this.shape >= 0 && this.shape > 0.5 !== portrait > 0.5) this.things.shape(portrait > 0.5);
      this.shape = portrait;
      this.ways = [new Way(portrait)];
    }
    goal *= FILM + 1;
    // Straight out of the drive: everything goes on from where it is there.
    const goes = first && drive.on && goal < 0.8;
    if (goes) this.at = clamp(drive.at - DRIVE, -0.35, 0.4);
    this.at = first && !goes ? goal : damp(this.at, goal, 7, dt);
    const s = this.at;
    drive.on = false;
    for (const o of [car.group, car.glass, drive.lights.stands]) if (o.parent !== this.all) this.all.add(o);
    const aspect = size.x / size.y;
    const [px, py] = [pointer.x * pointer.active, pointer.y * pointer.active];
    u.uTime.value = time;

    // The car: it goes on along the film, up its first wave and away, whether anybody scrolls or not.
    // Scrolled back, it is back in its place before the lens gets there.
    const most = 900 * Math.max(0, (s - 0.95) / 1.05) ** 2;
    this.gone = first ? 0 : Math.min(most, this.gone + 26 * dt * ss(0.95, 1.4, s));
    const x = Math.max(0, s - 0.46);
    const uc = Math.min(RIDE.u1 - 30, 74 * Math.pow(x, 1.7) + this.gone);
    if (goes) {
      this.shift = drive.dist;
      this.wheel = drive.wheel;
      this.side = drive.side;
      this.from = drive.bearing;
      this.last = drive.dist;
    } else if (first) {
      this.shift = PRINT * Math.round(drive.dist / PRINT);
      this.wheel = this.side = 0;
      this.last = this.shift + uc;
    }
    const v = drive.speed * ss(0.8, 0.3, s);
    drive.speed = first && !goes ? 31 : damp(drive.speed, 31, 0.9, dt);
    this.shift += v * dt;
    // The film comes to rest so that its holes and its print are where they belong.
    const off = mod(-this.shift, PRINT);
    if (s > 0.35 && off < PRINT - 0.001) this.shift += off * (1 - Math.exp(-(2 + 6 * ss(0.8, 1.1, s)) * dt)) * ss(0.35, 0.8, s);
    const dist = this.shift + uc;
    const run = clamp(dist - this.last, -3, 3);
    this.last = dist;
    this.wheel = damp(this.wheel, 0, 3, dt);
    this.side = damp(this.side, 0, 2, dt);
    basis(RIDE.at(uc, this.f), drive.place);
    drive.place.multiply(this.m.makeTranslation(LANE + this.side, LIFT, 0));
    (u.uCarI.value as Matrix4).copy(drive.place).invert();
    (u.uCarR.value as Matrix3).setFromMatrix4(drive.place);
    u.uA.value = mod(this.shift, LOOP);
    u.uPass.value = dist;
    u.uShift.value = this.shift;
    const here = uc < 520;
    car.group.visible = car.glass.visible = here && s < 8;
    car.pose(0, this.wheel, run);
    const fast = clamp(Math.abs(run) / Math.max(dt, 1e-3), 0, 60);
    this.seen = goes ? drive.seen : first ? 31 : damp(this.seen, s < 0.6 ? Math.max(v, fast) : fast, 5, dt);
    const dials = car.dials.material.uniforms;
    dials.uWake.value = 1;
    dials.uSpeed.value = this.seen * 3.6;
    for (let i = 0, r = dials.uBends.value as number[]; i < r.length; i++) r[i] = damp(r[i], 0, 3, dt);
    u.uIn.value = ss(0.56, 0.42, s);
    drive.outside = 1 - (u.uIn.value as number);

    // The sun comes up while the film rises.
    const up = ss(0.35, 2.5, s);
    const dawn = lerp(0.42, 0.74, up);
    u.uDawn.value = dawn;
    u.uFog.value = 0.2 * ss(-0.7, -0.05, s) * (1 - ss(0.42, 1.12, s)) ** 1.6;
    const az = lerp(this.from, SUN.az, ss(0.1, 1.4, s));
    const el = lerp(-0.045, SUN.el, up);
    const sun = (u.uSun.value as Vector3).set(-Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    (u.uHaze.value as Vector3).set(lerp(0.12, 0.5, dawn), lerp(0.042, 0.2, dawn), lerp(0.03, 0.12, dawn));
    u.uPaper.value = 0;
    u.uDusk.value = ss(0.2, 1.4, s);
    (u.uRing.value as Vector4).set(0, 0, 0, 0);
    (u.uWave.value as Vector2).set(900, 0);
    u.uN.value = 0;
    u.uRow.value = 1;
    u.uRock.value = 0;
    u.uDash.value = 1;
    u.uHead.value = 1;
    u.uMirror.value = 0;
    u.uOpen.value = Math.min(dt, 0.034) * 0.26 * ss(0.6, 0.2, s);
    (u.uVel.value as Vector3).set(0, 0, -v);
    u.uSmoke.value = ss(0.8, 2.2, s) * (1 + 1.9 * ss(6.95, 7.3, s) * ss(8.5, 7.9, s));
    // What has been told sinks into the clouds, while nobody looks.
    (u.uGone.value as Vector2).set(260 * ss(9.6, 10.95, s), 260 * ss(10.5, 11.25, s) * portrait);
    u.uFront.value = -30 + 420 * ss(0.5, 2.5, s) + (s > 2.5 ? 2000 : 0);
    u.uSink.value = 70 * Math.max(0, s - 0.52) ** 2;
    u.uLit.value = ss(0.95, 0.55, s);
    this.things.walls.visible = s < 1.6;
    this.pictures.gain.forEach((g, i) => ((u.uWR.value as Vector4[])[i].z = g));

    this.view(s, px, py, aspect, portrait, first);
    this.loops(s, dt, time, portrait);
    this.light(s, sun);
    this.lanterns(s, time);
    this.strings(s, px, py, dt, first);

    const i = this.when.findIndex(([from, to]) => s > from && s < to);
    if (i >= 0) this.put(i, s, aspect, portrait);
    this.words.show(i, this.place, s, 1);
    if (i >= 0) {
      // Where the pointer's ray meets their sheet.
      const q = this.place;
      a.set(px, py, 0.5).unproject(cam).sub(cam.position);
      b.copy(q.right).cross(q.up);
      const t = c.copy(q.at).sub(cam.position).dot(b) / a.dot(b);
      a.multiplyScalar(t).add(cam.position).sub(q.at);
      (this.words.u.uTh.value as Vector4).set((a.dot(q.right) / q.right.lengthSq()) * 0.5 + 0.5, (a.dot(q.up) / q.up.lengthSq()) * 0.5 + 0.5, q.right.length() / q.up.length(), pointer.active);
    }

    const p = this.p;
    (p.uPrev.value as Matrix4).copy(first ? this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse) : this.prev);
    this.prev.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    p.uBlur.value = clamp(0.0095 / Math.max(dt, 0.004), 0.2, 1.1);
    p.uAspect.value = aspect;
    p.uTan.value = Math.tan((cam.fov * Math.PI) / 360);
    // The drive is ready to go on from here, backwards.
    drive.take(dist, DRIVE + Math.min(s, 0.35), this.wheel, this.seen);
  }

  private back(aspect: number, portrait: number) {
    return clamp(35.4 / aspect - 20.4, 0, 14) * (1 - portrait);
  }

  private view(s: number, px: number, py: number, aspect: number, portrait: number, first: boolean) {
    const { a, b, c, camera: cam, u, drive } = this;
    const { size } = this.ctx;
    let fov: number;
    const seat = 0.3;
    if (s < FROM) {
      // In the seat, exactly as the drive ends; then out through the windscreen and up, while the car drives on below.
      a.copy(EYE);
      a.x += px * 0.03;
      a.y += py * 0.012;
      b.set(0, -0.0175, -1).normalize();
      b.x += px * 0.17;
      b.y += py * 0.07;
      this.m.lookAt(a, c.copy(a).add(b), this.one.set(0, 1, 0));
      this.one.set(1, 1, 1);
      this.q.setFromRotationMatrix(this.m);
      this.m.copy(drive.place).multiply(this.m2.compose(a, this.q, this.one));
      this.m.decompose(cam.position, cam.quaternion, c);
      fov = 60;
      if (s > seat) {
        const f1 = this.way.at(FROM, b, this.q2);
        const t = (s - seat) / (FROM - seat);
        const lane = LANE + EYE.x;
        // Places on the way out, screen by screen: x, height, forward.
        const P = [[0, cam.position.x, cam.position.y, cam.position.z], [0.2, lane, 1.16, 0.1], [0.42, lane * 0.9, 2.15, -3.1], [1, b.x, b.y, b.z]];
        let i = 0;
        while (i < 2 && t > P[i + 1][0]) i++;
        const h = P[i + 1][0] - P[i][0];
        const f = (t - P[i][0]) / h;
        const slope = (j: number, k: number) => (j <= 0 || j >= 3 ? 0 : (P[j + 1][k] - P[j - 1][k]) / (P[j + 1][0] - P[j - 1][0]));
        const e = (k: number) => P[i][k] * (2 * f ** 3 - 3 * f * f + 1) + slope(i, k) * h * (f ** 3 - 2 * f * f + f) + P[i + 1][k] * (3 * f * f - 2 * f ** 3) + slope(i + 1, k) * h * (f ** 3 - f * f);
        cam.position.set(e(1), e(2), e(3));
        const k = ss(0.15, 1, t);
        cam.quaternion.slerp(this.q2, k);
        fov = lerp(60, f1, k);
      }
    } else {
      fov = this.way.at(s, cam.position, cam.quaternion);
      // It answers the hand like a camera on a crane. Only where all loops close to one picture a small step already breaks it.
      const free = ss(FROM, FROM + 0.5, s);
      const last = ss(12.4, 13, s) * ss(15.3, 14.9, s);
      a.set(1, 0, 0).applyQuaternion(cam.quaternion);
      b.set(0, 1, 0).applyQuaternion(cam.quaternion);
      const wideness = lerp(0.85, 2.6, Math.max(ss(10.9, 11.3, s) * ss(12.2, 11.9, s), last)) * free * ss(16.2, 15.6, s);
      cam.position.addScaledVector(a, px * wideness).addScaledVector(b, py * wideness * 0.55);
      this.q.setFromAxisAngle(c.set(0, 1, 0), px * (wideness / 9) * (s > 10.6 ? 0.2 : 0.9));
      cam.quaternion.multiply(this.q);
      cam.position.addScaledVector(LOCK.right, 10.3 * last * portrait * (ss(13.3, 13.8, s) + ss(14.2, 14.7, s) - 1));
      // On a squarer screen it stays farther back, so that all three lengths fit.
      cam.position.addScaledVector(AHEAD, -this.back(aspect, portrait) * last);
      this.q.setFromAxisAngle(c.set(1, 0, 0), -py * (wideness / 16) * (s > 10.6 ? 0.2 : 0.9));
      cam.quaternion.multiply(this.q);
    }
    cam.aspect = aspect;
    cam.fov = wide(fov, aspect);
    // The picture stands above the middle; below it there is room for words.
    const lift = ss(2.3, 2.75, s) * ss(15.5, 15.1, s) * lerp(1, 0.25, ss(12.4, 12.9, s));
    cam.setViewOffset(size.x, size.y, -size.x * 0.03 * lift * (1 - portrait), size.y * lerp(0.085, 0.12, portrait) * lift, size.x, size.y);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    (u.uEyeC.value as Vector3).copy(cam.position).applyMatrix4(u.uCarI.value as Matrix4);

    // Sharp is the picture that is told about; on the way everything a little farther off.
    let near = 0;
    let far = 34;
    const gate = u.uGate.value as Vector4;
    gate.set(0, 0, 0, 0);
    HALTS.forEach((h, i) => {
      const g = begins(i);
      const w = ss(g - 0.12, g + 0.24, s) * ss(g + 1.32, g + 1.1, s);
      if (w <= 0) return;
      near = w;
      gate.set(h.u / PITCH, w, 0, 0);
      far = h.strip.at(h.u, this.f).p.distanceTo(cam.position);
    });
    if (s > 10.7) [near, far] = [1, s < 12.2 ? 48 * further(portrait) : lerp(28, 25, portrait) - (lerp(CLOSE, NEARER, portrait) - this.back(aspect, portrait)) * ss(12.35, 13.2, s)];
    const want = 1 / lerp(34, far, near);
    u.uFocus.value = first ? 1 / want : 1 / damp(1 / (u.uFocus.value as number), want, 8, 1 / 60);
    u.uLensA.value = lerp(0.0004, s > 10.7 ? 0.05 : 0.026, ss(0.9, 1.6, s));
  }

  /** The last length of film, reckoned anew as long as it can be seen. */
  private loops(s: number, dt: number, time: number, portrait: number) {
    const { u, things } = this;
    const on = s > 8.3;
    things.coil.visible = on;
    things.shades[1].visible = on;
    const wind = ss(15.02, 15.85, s);
    // It turns up to speed while it is wound, and more film comes in from far away.
    this.spinV = damp(this.spinV, wind > 0.02 ? 26 * wind : 0, 2.5, dt);
    this.spin = wind > 0.02 ? this.spin + this.spinV * dt : 0;
    const spin = this.spin + 260 * Math.max(0, s - 15.1) ** 2;
    u.uSpin.value = wind > 0 ? -spin * ss(0, 0.2, wind) : 0;
    const full = lerp(ROLL.hole + 0.35, ROLL.full, ss(15.45, 16.5, s));
    things.disc.visible = wind > 0.55;
    (u.uRoll.value as Vector4).set(ROLL.hole, lerp(ROLL.hole + 0.01, full - 0.24, ss(0.55, 0.85, wind)), spin / Math.max(full, 1), 0);
    if (!on) return;
    things.loops.set({ open: 1 - ss(10.6, 11.16, s), gather: ss(11.98, 12.93, s), wind, full, time, portrait });
    things.moving.needsUpdate = true;
    const k = ss(10.9, 11.15, s) * ss(12.14, 11.94, s);
    u.uLock.value = k;
    (u.uOne.value as Vector4).set(ONE.x / further(portrait), ONE.y / further(portrait), 0, 0);
    u.uShow.value = ss(12.35, 12.95, s) * ss(15.45, 15.05, s);
  }

  /** Where the sun looks from: at what is before the lens. */
  private light(s: number, dir: Vector3) {
    const { sun, a, b, u, camera: cam } = this;
    u.uAll.value = lerp(0.35, 0.62, ss(1.0, 2.2, s));
    u.uCalm.value = ss(1.0, 2.0, s);
    a.set(0, 0, -1).applyQuaternion(cam.quaternion);
    // Like any lens it closes a little when it looks towards the sun; the picture before it keeps its light.
    const stop = lerp(1, 0.36, ss(1.2, 2.4, s) * Math.max(0, a.dot(dir)) ** 5);
    u.uStop.value = stop;
    u.uBright.value = 0.8 / lerp(stop, 1, 0.2);
    b.copy(cam.position).addScaledVector(a, 34);
    // In whole steps of its picture, so that no edge trembles.
    sun.position.copy(b).addScaledVector(dir, 200);
    sun.lookAt(b);
    sun.updateMatrixWorld();
    const px = (2 * REACH) / this.shade.width;
    a.copy(sun.position).applyQuaternion(this.q.copy(sun.quaternion).invert());
    a.x -= Math.round(a.x / px) * px;
    a.y -= Math.round(a.y / px) * px;
    sun.position.sub(b.set(a.x, a.y, 0).applyQuaternion(sun.quaternion));
    sun.updateMatrixWorld();
    // x and y as places in its picture, z in metres from it.
    const m = u.uCast.value as Matrix4;
    m.makeScale(0.5 / REACH, 0.5 / REACH, -1).setPosition(0.5, 0.5, 0).multiply(sun.matrixWorldInverse);
  }

  /** The lanterns of the road let go of it and fly up. */
  private lanterns(s: number, time: number) {
    const { u, lamps, drive, a, camera: cam } = this;
    const { posts, away } = drive.lights;
    const { stands } = drive.lights;
    stands.visible = s < 3.4;
    const go = Math.max(0, s - 0.55);
    let n = 0;
    for (let j = 0; j < 2; j++)
      for (let i = 0; i < ROW; i++) {
        const k = Math.ceil((this.shift - 34) / SPACE - (j ? 0.5 : 0)) + i;
        const at = (k + (j ? 0.5 : 0)) * SPACE - this.shift;
        const h = Math.abs(Math.sin((n + 1) * 12.9898) * 43758.5453) % 1;
        const h2 = (h * 57.31) % 1;
        const t = Math.max(0, go - 0.1 * h);
        const rise = 26 * t ** 1.6 * (0.7 + 0.8 * h2) + (t > 0 ? 0.6 * Math.sin(time * 0.6 + h * 40) * Math.min(1, t * 3) : 0);
        const x0 = j ? ROWS.left : ROWS.right;
        const out = Math.sign(x0) * 7 * t * (0.3 + h) + Math.min(1, t * 2) * Math.sin(time * 0.35 + h2 * 30) * 0.9;
        const w = ss(-34, -24, at) * ss(150, 90, at) * ss(3.3, 2.5, s);
        const sink = u.uSink.value as number;
        posts[n].set(x0, ROWS.high - sink * 1.4, -at, w);
        away[n].set(out, rise + sink * 1.4, 0, w);
        lamps[n].set(x0 + out, ROWS.high + rise, -at, w);
        n++;
      }
    for (let i = n; i < POSTS; i++) {
      posts[i].set(0, -900, 0, 0);
      away[i].set(0, 0, 0, 0);
    }
    if (this.order.length !== n) this.order = lamps.map((_, i) => i);
    const pick = (from: Vector3, to: Vector4[], count: number, m: Matrix4 | null) => {
      const d = (i: number) => (lamps[i].x - from.x) ** 2 + (lamps[i].y - from.y) ** 2 + (lamps[i].z - from.z) ** 2;
      this.order.sort((x, y) => d(x) - d(y));
      // The first one left out is dark: so none ever goes on or off at once.
      const edge = Math.sqrt(d(this.order[count]));
      to.forEach((v, i) => {
        if (i >= count) return void v.set(0, -900, 0, 0);
        const l = lamps[this.order[i]];
        a.set(l.x, l.y, l.z);
        if (m) a.applyMatrix4(m);
        v.set(a.x, a.y, a.z, l.w * ss(edge, edge * 0.75, Math.sqrt(d(this.order[i]))));
      });
    };
    const low = this.ctx.tier === "low";
    pick(this.b.setFromMatrixPosition(drive.place), u.uLc.value as Vector4[], low ? 7 : NEAR, u.uCarI.value as Matrix4);
    pick(cam.position, u.uLw.value as Vector4[], low ? 12 : HAZY, null);
  }

  /** The film is elastic: both of its edges are strings, and the hand plucks them. And its light shines through the picture. */
  private strings(s: number, px: number, py: number, dt: number, first: boolean) {
    const { u, a, b, f, string, camera: cam, touch } = this;
    const { pointer } = this.ctx;
    const n = HALTS.findIndex((_, i) => s > begins(i) - 0.1 && s < begins(i) + 1.6);
    if (n !== this.plucked || first) string.fill(0);
    this.plucked = n;
    const light = u.uHandF.value as Vector4;
    const at = n < 0 ? 0 : HALTS[n].u;
    (u.uPluck.value as Vector4).set(n < 0 ? -9999 : at, 0, 0, 0);
    let push = 0;
    let [x, y] = [0, 0];
    if (n >= 0 && pointer.active > 0.05) {
      HALTS[n].strip.at(at, f);
      a.set(px, py, 0.5).unproject(cam).sub(cam.position).normalize();
      const t = b.copy(f.p).sub(cam.position).dot(f.n) / a.dot(f.n);
      if (t > 0) {
        a.multiplyScalar(t).add(cam.position).sub(f.p);
        [x, y] = [a.dot(f.s), a.dot(f.t)];
        if (Math.abs(x) < 6 && Math.abs(y) < 9) {
          const gone = Math.min(1.5, Math.hypot(x - touch.x, y - touch.y));
          push = (touch.x > 90 ? 0 : gone * 5.5) + (pointer.down ? 26 * dt : 0);
          touch.set(x, y);
        } else touch.set(99, 0);
      }
    }
    this.hand = damp(this.hand, push > 0 || (n >= 0 && touch.x < 90 && pointer.active > 0.5) ? (pointer.down ? 1.8 : 1) : 0, 4, dt);
    if (touch.x < 90) light.set(touch.x, at + touch.y, 0, 0);
    light.z = this.hand;
    if (n < 0) return;
    const away = (HALTS[n].back ? 1 : -1) * push;
    const { count, step } = CELLS;
    const H = Math.min(dt, 0.033) / 4;
    const wave = ((13 * H) / step) ** 2 / H;
    const loss = Math.exp(-1.5 * H);
    const mid = count / 2 + y / step;
    for (let k = 0; k < 2; k++) {
      const share = clamp(0.5 + (k ? x : -x) / 7, 0.05, 1);
      if (push > 0) for (let i = 1; i < count - 1; i++) string[i * 4 + 2 + k] += away * share * Math.exp(-(((i - mid) * step) ** 2) / 1.6);
      for (let j = 0; j < 4; j++) {
        for (let i = 1; i < count - 1; i++) {
          // Quiet towards the ends, so that nothing comes back from there.
          const edge = Math.min(i, count - 1 - i);
          const e = i * 4 + k;
          string[e + 2] = (string[e + 2] + wave * (string[e - 4] + string[e + 4] - 2 * string[e])) * loss * (edge < 24 ? 0.94 + 0.06 * (edge / 24) : 1) - string[e] * 5 * H;
        }
        for (let i = 1; i < count - 1; i++) string[i * 4 + k] = clamp(string[i * 4 + k] + string[i * 4 + 2 + k] * H, -0.9, 0.9);
      }
    }
    this.pluck.needsUpdate = true;
  }

  /** Each title hangs in the world, under the picture on the left; it goes along with the lens most of the way, a little behind it. */
  private put(i: number, s: number, aspect: number, portrait: number) {
    const { place, a, b, q, camera: cam } = this;
    const last = i === this.when.length - 1;
    const w = this.words.words[i];
    const [from, to] = this.when[i];
    place.from = from;
    place.to = to;
    const middle = i === 0 || last;
    const deep = i === 0 ? 24 : last ? 13 : i === 6 ? 20 : 6;
    // The hand moves the lens; the letters follow most of it, and they arrive a little later than the picture.
    a.copy(cam.position);
    q.copy(cam.quaternion);
    const lag = s - (from + 0.55);
    b.set(-lag * (middle ? 0 : 0.035), 0, 0);
    const t = Math.tan((cam.fov * Math.PI) / 360);
    const view = cam.view!;
    const [ox, oy] = [(-view.offsetX / view.fullWidth) * 2, (view.offsetY / view.fullHeight) * 2];
    const tight = this.ctx.size.y < 520 ? 0.62 : 0.47;
    const wideAs = middle ? lerp(0.98, 1.6, portrait) : lerp((tight * 0.79) / (t * aspect), 1.72, portrait);
    const cap = middle ? lerp(0.2, 0.155, portrait) : lerp(0.15, 0.125, portrait);
    const base = i === 0 ? 0.16 : last ? 0.6 : lerp(-0.86, -0.36, portrait);
    const half = t * aspect * deep;
    const em = Math.min((wideAs * half) / w.ink, cap * t * deep);
    b.set(b.x * deep + (middle ? -ox * half : lerp(-0.372 * deep, (-0.89 - ox) * half, portrait) + em * (w.w / 2 - 1)), (base - oy) * t * deep + em * (w.h / 2 - 1.1), -deep);
    place.at.copy(b.applyQuaternion(q)).add(a);
    place.right.set((em * w.w) / 2, 0, 0).applyQuaternion(q);
    place.up.set(0, (em * w.h) / 2, 0).applyQuaternion(q);
  }

  /** The hole of the roll is the door to the next section. */
  lens(out: Vector3) {
    const { a, camera: cam } = this;
    a.copy(LOCK.eye).addScaledVector(AHEAD, ROLL.far).addScaledVector(LOCK.right, 4.6);
    const deep = Math.max(0.2, -this.b.copy(a).applyMatrix4(cam.matrixWorldInverse).z);
    a.project(cam);
    out.set(a.x, a.y, Math.min(6, ROLL.hole / (deep * Math.tan((cam.fov * Math.PI) / 360))));
  }

  private fit() {
    this.drive.fit();
    const { x, y } = this.ctx.size;
    if (this.whole.width !== x || this.whole.height !== y) this.whole.setSize(x, y);
    (this.p.uPx.value as Vector2).set(1 / this.drive.mist.width, 1 / this.drive.mist.height);
  }

  prerender() {
    const r = this.ctx.renderer;
    const { drive } = this;
    this.fit();
    if (this.at > 0.7) {
      r.setRenderTarget(this.shade);
      // Nothing there: very far away.
      r.setClearColor(0, 9000);
      r.clear();
      r.render(this.cast, this.sun);
    }
    r.setRenderTarget(drive.shot);
    r.setClearColor(0, 1);
    r.clear();
    r.render(this.all, this.camera);
    this.fs.draw(r, this.mMist as never, drive.mist);
    this.fs.draw(r, this.mJoin as never, this.whole);
  }

  dispose() {
    this.whole.dispose();
    this.shade.dispose();
    this.pluck.dispose();
    this.mMist.dispose();
    this.mJoin.dispose();
    this.pictures.texture.dispose();
    [this.all, this.cast].forEach((s) => s.traverse((o) => {
      const m = o as Mesh;
      m.geometry?.dispose();
      (m.material as Material | undefined)?.dispose();
    }));
  }
}
