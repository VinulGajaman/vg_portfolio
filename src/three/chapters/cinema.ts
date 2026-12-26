/**
 * Work, "Water Cinema". The road of the night drive has come up out of the sea and is a pier. Where it ends the sea stands up, and the car's
 * lights throw the picture of a project on the falling water. The lens goes through it, slowly, with the picture in every
 * drop, and behind it the next sheet is already rising. At the end all six stand round it.
 *
 * s counts screens scrolled, 0 … CINEMA + 1. Its first picture is the last one of the drive, from the same place: the car is on its way out to the pier, and the island is
 * still there behind it. Car, lanterns and lens are the same objects. Everything that matters follows s, so that scrolling back plays it backwards.
 */
import {
  BufferGeometry, ConstantAlphaFactor, CustomBlending, Float32BufferAttribute, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, NoBlending, OneMinusConstantAlphaFactor, Quaternion, Scene, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget,
  type Material, type Matrix3, type Object3D, type WebGLRenderer,
} from "three";
import { bearing, ENDING, LAST, lensAt, SHEETS, STOP, THROUGH } from "../cinema/path";
import type { Pictures } from "../cinema/pictures";
import { CAUSTIC, COUNT, SHEET, TRACE } from "../cinema/trace";
import { Caustic } from "../cinema/caustic";
import { BOXED, EDGED, SHOWN } from "../cinema/lens";
import { Words, WRITTEN, type Place } from "../cinema/words";
import { TALL } from "../cinema/afloat";
import { DECK, RING, world } from "../cinema/world";
import { NEAR } from "../drive/car";
import { CLOUDS, COMMON, EMBER, HEAVEN } from "../drive/glsl";
import { LOOP } from "../drive/road";
import { brighter, FLARE, HALT, seated } from "../drive/shore";
import { specks, type U } from "../drive/world";
import { NOISE } from "../glsl";
import type { Ocean } from "../ocean";
import { Fullscreen } from "../post";
import { Ripples } from "../ripples";
import { begins, CINEMA, CLOSING, DRIVE, named, OPENING } from "../script";
import type { Chapter, Ctx } from "../types";
import { clamp, damp, lerp, ss } from "../util";
import { EYE, HAZY, LANE, LIFT, pick, wide, type Drive } from "./drive";

/** Until then the island can be seen. */
const AWAY = 1.95;
/** How bright a picture is as a lamp. */
const POWER = 2.3;
/** A finger sees one picture after the other, a mouse the whole row. */
const TOUCH = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
/** Whoever goes on from the last picture with the same lens, in the same place. */
export type Pilot = {
  /** Things of its own that stand in this world. */
  guests: Object3D[];
  /** Those of them that are seen from far away, too. */
  far: Object3D[];
  /** After the lens has been set for s: may lead it elsewhere. */
  steer(s: number, dt: number, first: boolean): void;
  /** Light in the air, drawn into the picture of the damp air. */
  readonly glow?: Scene | null;
  /** Before the world is drawn. */
  before(r: WebGLRenderer, w: number, h: number): void;
  /** The sea can no longer be seen. */
  readonly away: boolean;
  /** Over the clouds: nothing of the pier can be seen any more. */
  readonly high: boolean;
};
const mod = (a: number, n: number) => ((a % n) + n) % n;

export class Cinema implements Chapter {
  readonly scene = new Scene();
  readonly fov = 42;
  readonly flat = true;
  readonly shots = [0.02, 0.9, 1.6, 2.1, 2.8, 3.5, 3.95, 4.1, 5.0, 5.7, 6.4, 7.35, 8.3, 9.0, 10.2, 10.7, 11.1, 11.8, 12.3, 13.4].map((s) => s / (CINEMA + 1));
  readonly also: Scene[];
  readonly camera;
  private all = new Scene();
  private u: U;
  private p: U;
  private fs = new Fullscreen();
  private whole: WebGLRenderTarget;
  /** The picture before the hall began (or ended), while it melts into the next one. */
  private was: WebGLRenderTarget;
  private melt = 0;
  private hall = false;
  private leapt = true;
  private mMelt: ShaderMaterial;
  private mMist: ShaderMaterial;
  private mJoin: ShaderMaterial;
  private words: Words;
  private readonly when = [OPENING, ...Array.from({ length: COUNT }, (_, i) => named(i)), CLOSING];
  private place: Place = { from: 0, to: 0, at: new Vector3(), right: new Vector3(), up: new Vector3() };
  private water: ReturnType<typeof world>;
  /** All that belongs to the sea. */
  readonly floor: Object3D[];
  private built: Object3D[];
  private caustic: Caustic;
  private dust: Mesh;
  private ripples: Ripples;
  /** Where it is, in screens. */
  at = 0;
  private fresh = true;
  private ran = -1;
  /** How the picture was moved to make room for the words: enlarged, x, y in pixels. */
  readonly framed = new Vector3(1, 0, 0);
  pilot: Pilot | null = null;
  private wheel = 0;
  private side = 0;
  private seen = 0;
  private last = 0;
  /** Where the sun stood from the car when the pier began. */
  private from = -0.62;
  /** How far the hand has turned the lens. */
  private yaw = 0;
  private prev = new Matrix4();
  private order: number[] = [];
  private m = new Matrix4();
  private m2 = new Matrix4();
  private q = new Quaternion();
  private q2 = new Quaternion();
  private a = new Vector3();
  private b = new Vector3();
  private c = new Vector3();
  private one = new Vector3(1, 1, 1);
  private touch = new Vector2(9, 9);
  /** Which picture of the last row the lens is before (between two while it glides). */
  private look = 0;
  /** Set as soon as a finger has chosen; where it began, and where the lens goes on to. */
  private swiped = false;
  private start: number | null = null;
  private goal = 0;
  /** How far the lens leans in to where the mouse is. */
  private zoom = 1;
  private leans = false;
  private depth = LAST.far;
  /** How much each picture answers the pointer. */
  private warm = new Float32Array(COUNT);
  private names: ReturnType<Words["write"]>;

  constructor(private ctx: Ctx, private drive: Drive, private ocean: Ocean, private pictures: Pictures, titles: string[][], airy = "", stage = "") {
    const low = ctx.tier === "low";
    const { u } = drive;
    this.u = u;
    this.camera = drive.camera;
    this.also = [this.all];
    const vecs = (n: number) => Array.from({ length: n }, () => new Vector4());
    this.ripples = new Ripples(low ? 96 : 144, 36, 5.5, 1.1);
    Object.assign(u, {
      uRingL: { value: vecs(RING) }, uShift: { value: 0 }, tRip: { value: null }, uRip: { value: new Vector2() },
      uBurst: { value: new Vector4() }, uGo: { value: new Vector3(0, 0, -1) }, uLate: { value: 0 }, uFocus: { value: 30 }, uLensA: { value: 0 }, tSign: { value: null }, uSign: { value: new Vector4() },
    });
    u.tPic.value = pictures.texture;
    this.caustic = new Caustic(ocean.u.tW, low);
    u.tCau.value = this.caustic.target.texture;

    const tri = new BufferGeometry();
    tri.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const sky = new Mesh(tri, new ShaderMaterial({
      uniforms: u, depthWrite: false, blending: NoBlending,
      vertexShader: "varying vec3 vD; uniform mat4 uInv,uCam; void main(){ vec4 q=uInv*vec4(position.xy,1.,1.); vD=(uCam*vec4(q.xyz/q.w,0.)).xyz; gl_Position=vec4(position.xy,.99999,1.); }",
      fragmentShader: `varying vec3 vD; ${NOISE}${HEAVEN}${CLOUDS} void main(){ gl_FragColor=vec4(skies(normalize(vD)),900.); }`,
    }));
    sky.renderOrder = 10;
    sky.frustumCulled = false;
    this.water = world(u, low, airy ? TALL : -1);
    this.dust = specks(u, low);
    this.floor = [...this.water.group.children, sky, this.dust];
    const w = this.water;
    const solid = w.group.children.filter((o) => !([w.walls, w.mask, w.rain, w.drops, w.sea, w.off, w.spray] as Object3D[]).includes(o));
    this.all.add(...[...w.group.children], drive.lights.pier, sky, this.dust);
    this.built = [...solid, drive.lights.pier];
    drive.pier2 = { all: this.all, solid: new Set([...solid, drive.lights.pier]), sea: w.sea, air: new Set([w.off, w.spray]) };
    this.all.children.forEach((o) => (o.frustumCulled = false));
    this.words = new Words(titles, low);
    this.words.words.forEach((w) => ctx.renderer.initTexture(w.texture));

    // All names on one sheet, two lines each.
    const em = low ? 56 : 80;
    this.names = this.words.write(titles.slice(1, 1 + COUNT).flatMap(([p, q = ""]) => [p, q]), em);
    ctx.renderer.initTexture(this.names.texture);
    u.tSign.value = this.names.texture;
    (u.uSign.value as Vector4).set(this.names.w, this.names.h, 0, em);

    // Smaller copies of it, for places far out of focus.
    const picture = () => new WebGLRenderTarget(4, 4, { type: HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
    this.whole = picture();
    this.was = picture();
    const p: U = (this.p = {
      ...u, t: { value: drive.shot.texture }, tMist: { value: drive.mist.texture }, tAll: { value: this.whole.texture }, uPrev: { value: new Matrix4() }, uBlur: { value: 0 }, uPx: { value: new Vector2() }, uFull: { value: new Vector2() }, uAspect: { value: 1 }, uTan: { value: 1 }, uClear: { value: 0 },
      uBeam: { value: new Vector4() }, uLamp: { value: new Vector3() }, ...this.words.u,
    });
    const vs = "varying vec2 v; varying vec3 vD; uniform mat4 uInv,uCam; void main(){ v=position.xy*.5+.5; vec4 q=uInv*vec4(position.xy,1.,1.); vD=(uCam*vec4(q.xyz/q.w,0.)).xyz; gl_Position=vec4(position.xy,0.,1.); }";
    const pass = (fragmentShader: string) => new ShaderMaterial({ uniforms: p, vertexShader: vs, fragmentShader, depthTest: false, depthWrite: false, blending: NoBlending });
    const N = low ? 10 : 18;
    // The damp air: fog, the balls of light round the lanterns, the headlights, the picture on its way to the water, spray at its foot. And how much of the light of the sky every corner gets.
    this.mMist = pass(`varying vec2 v; varying vec3 vD; uniform sampler2D t; uniform vec4 uLw[${HAZY}],uBeam; uniform vec3 uLamp; uniform float uFog,uFlow,uAo,uClear; uniform vec4 uFrom; ${COMMON}${TRACE}${CAUSTIC}${FLARE}${airy}${stage}
      float bank(vec3 p){ p.xz=vec2(uFrom.x*p.x+uFrom.y*p.z+uFrom.z,-uFrom.y*p.x+uFrom.x*p.z+uFrom.w); return vn(p.xz*.035+vec2(uTime*.05,p.y*.05))*.65+vn(p.xz*.11-uTime*.04+p.y*.12)*.35; }
      /* A place on the picture as it comes from the lamp through q. */
      vec3 ray1(vec3 q,int i){ vec3 R=vec3(uWR[i].x,0.,uWR[i].y), n=vec3(-R.z,0.,R.x), a=q-uLamp; float t=dot(uWP[i].xyz-uLamp,n)/min(dot(a,n),-1e-3); if(t<1.) return vec3(0.); vec3 h=uLamp+a*t-uWP[i].xyz; float ca=caus(vec2(dot(h,R),h.y)*.42,2.); return (.25+.8*ca*ca)*pic(uWP[i].w,onpic(vec2(dot(h,R),h.y),uWH[i].z),4.2,.02)*min(t*t,90.); }
      void main(){ vec3 d=normalize(vD); float z=texture2D(t,v).a; float T=min(z,520.); ivec2 b4=ivec2(gl_FragCoord.xy)&3; float j=(float(((b4.x^b4.y)&1)*8+(b4.y&1)*4+(((b4.x^b4.y)>>1)&1)*2+((b4.y>>1)&1))+.5)/16.;
        float H=24., y0=uEye.y/H, k=d.y/H; float fall=abs(k*T)<1e-3?T:(1.-exp(-k*T))/k; float base=mix(.0105,.0075,uDawn)*exp(-y0)*clamp(fall,0.,4000.);
        float n=0.; for(int i=0;i<4;i++){ float s=min(T,150.)*(float(i)+j)*.25; vec3 q=uEye+d*s; n+=bank(q); } n=n*.25; base*=mix(.35,1.75,smoothstep(.25,.75,n)); base*=mix(1.,.45,smoothstep(520.,880.,z))*(1.-.7*uClear*(1.-smoothstep(95.,170.,z))); base+=uFog*min(z,200.);${airy ? " base*=1.-uAloft;" : ""}
        float tr=exp(-base); vec3 c=haze(d)*(1.-tr)*1.12;
        for(int i=0;i<${low ? 12 : HAZY};i++){ if(uLw[i].w<.002) continue; vec3 L=uLw[i].xyz-uEye; float b=dot(L,d); float h2=max(dot(L,L)-b*b,0.)+.030, h=sqrt(h2); float I=(atan((T-b)/h)+atan(b/h))/h; c+=${EMBER}*uLw[i].w*I*.0105*(.6+.8*n)*exp(-length(L)*(.006+uFog*.7)); }
        float M=min(T,64.); if(uHead>.001) for(int i=0;i<${low ? 8 : 12};i++){ float x=(float(i)+j)/${low ? "8." : "12."}; float s=M*x*x*x; vec3 q=uEye+d*s; c+=min(beams(q),vec3(26.,17.,9.))*vec3(1.,.82,.60)*3.*M*x*x*${low ? "(1./8.)" : "(1./12.)"}*.00080*(.35+1.3*bank(q*1.7))*exp(-s*uFog); }
        c+=flare(d,T);
${airy ? "c+=airy(d,T,j);" : ""}
${stage ? "stage(c,tr,d,T,j);" : ""}
        // The picture in the air, and the cloud that every sheet throws up.
        if(uN>0){ M=min(T,130.); int bi=int(uBeam.x+.5); for(int i=0;i<${N};i++){ float x=(float(i)+j)/${N}.; float s=M*x*x, w=2.*M*x/${N}.; vec3 q=uEye+d*s; if(uBeam.y>.002) c+=ray1(q,bi)*uBeam.y*(.4+1.2*bank(q*1.3+vec3(0.,uTime*.1,0.)))*w*.00022*exp(-s*uFog);
          for(int m=0;m<2;m++){ int l=m==0?int(uBeam.z+.5):int(uBeam.w+.5); if(m==1&&uBeam.w==uBeam.z) break; vec4 S=uWS[l]; if(S.x<.02) continue; vec3 R=vec3(uWR[l].x,0.,uWR[l].y), n1=vec3(-R.z,0.,R.x), e=q-uWP[l].xyz; float k1=uWH[l].z, a=dot(e,n1), b=max(abs(dot(e,R))-15.*k1,0.), up=max(q.y,0.); float den=exp(-abs(a)/(2.2*k1)-b*.35/k1)*(exp(-up/(1.9*k1))*1.2+.30*exp(-pow((up-uWP[l].y-uWR[l].w*S.x-.3)/(1.5*k1),2.)))*min(S.x*2.,1.)*(1.5-S.y*.7); if(den<.004) continue; den*=.35+1.3*vn(q.xz*.55+vec2(uFlow*.3,q.y*.7-uFlow*.5)); vec3 li=pic(uWP[l].w,vec2(clamp(onpic(vec2(dot(e,R),up),k1).x,.1,.9),.3),6.5,.3)*uWR[l].z*.55+haze(d)*.75+.02; float o=1.-exp(-den*w*.16); c+=li*o*tr*1.0; tr*=1.-o; } } }
        // Corners get less of the sky.
        float ao=0.; if(z>1.2&&z<46.&&uClear<.99&&uAo>.01){ vec3 X=dFdx(vD)/dFdx(v.x), Y=dFdy(vD)/dFdy(v.y), P=d*z; float on=1.;
          // Falling water has no corners; and the face of a thing is measured over a few places, not from one to the next.
          for(int m=0;m<2;m++){ int l=m==0?int(uBeam.z+.5):int(uBeam.w+.5); if(uN<1) break; vec3 e=P+uEye-uWP[l].xyz; if(abs(dot(e,vec3(-uWR[l].y,0.,uWR[l].x)))<4.) on=0.; }
          if(on>0.){ vec2 o1=vec2(2.5)*vec2(dFdx(v.x),dFdy(v.y)); float zr=textureLod(t,v+vec2(o1.x,0.),0.).a, zl=textureLod(t,v-vec2(o1.x,0.),0.).a, zu=textureLod(t,v+vec2(0.,o1.y),0.).a, zd=textureLod(t,v-vec2(0.,o1.y),0.).a; vec3 px=abs(zr-z)<abs(zl-z)?normalize(vD+X*o1.x)*zr-P:P-normalize(vD-X*o1.x)*zl, py=abs(zu-z)<abs(zd-z)?normalize(vD+Y*o1.y)*zu-P:P-normalize(vD-Y*o1.y)*zd; vec3 N=normalize(cross(px,py)); if(dot(N,d)>0.) N=-N; if(abs(P.y+uEye.y-3.2)<.03) N=vec3(0.,1.,0.); float r=.55/z/length(Y)*2.; r=min(r,.09); float a0=j*6.2832; for(int i=0;i<${low ? 5 : 9};i++){ float f1=(float(i)+.6)/${low ? "5." : "9."}; float a=a0+float(i)*2.4; vec2 o=vec2(cos(a)*length(Y)/length(X),sin(a))*r*f1; float z2=textureLod(t,v+o,0.).a; vec3 e=normalize(vD+X*o.x+Y*o.y)*z2-P; float l=length(e)+1e-4; ao+=max(dot(N,e/l)-.16,0.)*smoothstep(1.3,.25,l); } ao=min(ao*${low ? "(1.9/5.)" : "(1.9/9.)"},.75)*smoothstep(46.,24.,z)*uAo*(1.-uClear); } }
        gl_FragColor=vec4(min(c,vec3(12.)),tr*(1.-ao)); }`);
    this.mJoin = pass(stage ? EDGED : BOXED);
    this.mMelt = new ShaderMaterial({ uniforms: { t: { value: null } }, vertexShader: vs, fragmentShader: `varying vec2 v; uniform sampler2D t; void main(){ gl_FragColor=textureLod(t,v,0.); }`, depthTest: false, depthWrite: false, blending: CustomBlending, blendSrc: ConstantAlphaFactor, blendDst: OneMinusConstantAlphaFactor });
    const show = pass(SHOWN(low, WRITTEN(low)));
    const screen = new Mesh(tri, show);
    screen.frustumCulled = false;
    this.scene.add(screen);
  }

  get passes(): Material[] {
    return [this.mMist, this.mJoin, this.mMelt, this.ripples.mat, this.caustic.mat];
  }

  enter() {
    this.fresh = true;
  }

  /** Takes on what stands there and goes on from its last picture. */
  invite(pilot: Pilot) {
    this.pilot = pilot;
    pilot.guests.forEach((o) => {
      o.visible = false;
      this.all.add(o);
    });
    pilot.far.forEach((o) => this.drive.pier2?.solid.add(o));
  }

  /** One more thing of the pilot's. */
  host(o: Object3D) {
    o.visible = false;
    this.all.add(o);
  }

  update(goal: number, dt: number, time: number) {
    this.run(goal * (CINEMA + 1), dt, time);
  }

  /** goal in screens; past its own end it is the pilot that leads the lens. */
  run(goal: number, dt: number, time: number) {
    const { u, ctx, camera: cam, drive, a, b, c } = this;
    const { car } = drive;
    const { pointer, portrait, size } = ctx;
    // Handed over and back in the middle of a shot: nothing starts anew.
    const first = this.fresh && !(this.pilot && goal > 11 && this.at > 11 && time - this.ran < 0.3 && time >= this.ran);
    this.fresh = false;
    this.leapt = first;
    this.ran = time;
    // Straight out of the drive: everything goes on from where it is there.
    const goes = first && drive.on && goal < 0.8;
    if (goes) this.at = clamp(drive.at - DRIVE, -0.35, 0.8);
    const before = this.at;
    this.at = first && !goes ? goal : damp(this.at, goal, 7, dt);
    // A still picture melts away: sooner when the lens moves on quickly, at once after a leap.
    this.melt = Math.max(0, first ? 0 : this.melt - dt / 0.5 - Math.abs(this.at - before) / 0.35);
    // As long as the car is on its way, everything keeps to the car, and that follows the scroll with its own weight.
    const { shore } = drive;
    if (first && !goes) shore.locked = false;
    const s = lerp(shore.follow(DRIVE + Math.min(this.at, 15), dt, first && !goes) - DRIVE, this.at, ss(1.9, 3.2, this.at));
    drive.on = false;
    for (const o of [car.group, car.glass]) if (o.parent !== this.all) this.all.add(o);
    car.group.visible = car.glass.visible = drive.lights.pier.visible = true;
    const aspect = size.x / size.y;
    const [px, py] = [pointer.x * pointer.active, pointer.y * pointer.active];

    // Slow motion: while the lens is in the water, the water hardly moves.
    let slow = 0;
    for (let i = 0; i < COUNT; i++) slow = Math.max(slow, ss(0.34, 0.12, Math.abs(s - begins(i) - THROUGH - 0.03)));
    const rate = 1 - 0.9 * slow;
    u.uFlow.value = ((u.uFlow.value as number) + dt * rate) % 3600;
    this.ocean.advance(dt * lerp(1, rate, 0.8));
    u.uTime.value = time;

    // The car: out on the road that rises before it, then it stands at the end of the pier.
    const dist = shore.steer(shore.at, drive.speed, dt, first && !goes);
    drive.speed = damp(drive.speed, shore.slack, 0.9, dt);
    shore.shine(shore.sd, dt, first && !goes);
    shore.space(false);
    if (goes) {
      this.wheel = drive.wheel;
      this.side = drive.side;
      this.from = drive.bearing;
      this.last = drive.dist;
    } else if (first) {
      this.wheel = this.side = drive.speed = 0;
      this.from = -0.95;
      this.last = dist;
      drive.ashore(time);
    }
    const zc = shore.z(dist);
    let run = dist - this.last;
    run = clamp(run - LOOP * Math.round(run / LOOP), -6, 6);
    this.last = dist;
    this.wheel = damp(this.wheel, 0, 3, dt);
    this.side = damp(this.side, 0, 2, dt);
    const xc = (LANE + this.side) * ss(HALT, 0.35, s);
    const slide = (LANE + this.side) * (ss(HALT, 0.35, s - 0.02) - ss(HALT, 0.35, s + 0.02)) / 0.04;
    // It turns a little as it draws in to the middle, and dips as it stops.
    const nose = Math.atan2(slide, 46) * 0.8;
    const dip = 0.012 * ss(1.2, 1.62, s) * ss(1.95, 1.7, s);
    if (shore.gone(dist) < 1) shore.frame(dist, xc, drive.place).premultiply(shore.exit.in);
    else shore.pier(zc, xc, drive.place);
    drive.place.multiply(this.m.makeRotationY(nose)).multiply(this.m.makeRotationX(-dip)).multiply(this.m.makeTranslation(0, LIFT, 0));
    (u.uCarI.value as Matrix4).copy(drive.place).invert();
    (u.uCarR.value as Matrix3).setFromMatrix4(drive.place);
    u.uA.value = mod(dist, LOOP);
    u.uPass.value = dist;
    u.uShift.value = shore.exit.d + shore.exit.long;
    // The door opens for the lens and falls shut behind it.
    car.pose(ss(1.45, 1.9, s) * ss(3.06, 2.64, s), this.wheel, run);
    const fast = clamp(Math.abs(run) / Math.max(dt, 1e-3), 0, 95);
    this.seen = goes ? drive.seen : first ? 0 : damp(this.seen, fast * ss(1.75, 1.55, s), lerp(5, 14, ss(1.2, 1.6, s)), dt);
    const dials = car.dials.material.uniforms;
    dials.uWake.value = 1;
    dials.uSpeed.value = this.seen * 3.6;
    for (let i = 0, r = dials.uBends.value as number[]; i < r.length; i++) r[i] = damp(r[i], 0, 3, dt);
    const inside = ss(2.24, 1.86, s) * seated(DRIVE + s);
    u.uIn.value = inside;
    drive.outside = 1 - inside;

    // The hour before the sun, warm along the sea and violet above; from project to project it gets lighter, and at the last picture the sun is there.
    const dawn = lerp(0.42, 0.33, ss(0, 1.3, s)) + 0.09 * ss(3.8, 9, s) + 0.2 * ss(9.5, 13, s) + brighter(DRIVE + s);
    u.uDawn.value = dawn;
    u.uFog.value = 0;
    const az = lerp(this.from, -0.95, ss(0.0, 1.5, s)) + 0.42 * ss(3.8, 13, s);
    const el = lerp(-0.045, 0.028, ss(9.5, 13.2, s));
    (u.uSun.value as Vector3).set(-Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    (u.uHaze.value as Vector3).set(lerp(0.12, 0.5, dawn), lerp(0.042, 0.2, dawn), lerp(0.03, 0.12, dawn));
    u.uPaper.value = 0;
    u.uDusk.value = ss(0.2, 1.4, s) * (1 - 0.45 * ss(6, 13, s));
    (u.uRing.value as Vector4).set(0, 0, 0, 0);
    (u.uWave.value as Vector2).set(900, 0);
    u.uRow.value = 1;
    u.uRock.value = 0;
    u.uDash.value = 1;
    u.uHead.value = 1 - 0.35 * ss(2.4, 3, s);
    u.uOpen.value = Math.min(dt, 0.034) * 0.26 * ss(1.6, 1.0, s);
    (u.uVel.value as Vector3).set(0, 0, -this.seen);

    if (this.pilot) for (const o of this.floor) o.visible = true;
    this.choose(s, px, py, portrait, dt, first);
    this.stage(s, portrait);
    this.view(s, px, py, aspect, portrait, first);
    this.pilot?.steer(s, dt, first);
    this.lights();
    this.hand(s, px, py, dt);

    const i = this.when.findIndex(([from, to]) => s > from && s < to);
    const last = i === this.when.length - 1;
    if (i >= 0) this.put(i, s, aspect, portrait);
    this.words.show(i, this.place, s, (1 - 1.3 * (this.zoom - 1)) * (last ? 1 - this.closing(s) * (TOUCH ? 1 - portrait : 0) : 1));
    const th = this.words.u.uTh.value as Vector4;
    if (i >= 0) {
      // Where the pointer's ray meets their sheet.
      const q = this.place;
      a.set(px, py, 0.5).unproject(cam).sub(cam.position);
      b.copy(q.right).cross(q.up);
      const t = c.copy(q.at).sub(cam.position).dot(b) / a.dot(b);
      a.multiplyScalar(t).add(cam.position).sub(q.at);
      th.set((a.dot(q.right) / q.right.lengthSq()) * 0.5 + 0.5, (a.dot(q.up) / q.up.lengthSq()) * 0.5 + 0.5, q.right.length() / q.up.length(), pointer.active);
    }

    const p = this.p;
    (p.uPrev.value as Matrix4).copy(first ? this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse) : this.prev);
    this.prev.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    p.uBlur.value = clamp(0.0095 / Math.max(dt, 0.004), 0.2, 1.1);
    p.uAspect.value = aspect;
    p.uTan.value = Math.tan((cam.fov * Math.PI) / 360) / this.zoom;
    p.uClear.value = this.closing(s);

    // The drive is ready to go on from here, backwards.
    drive.take(dist, DRIVE + Math.min(this.at, 0.8), this.wheel, this.seen);
    drive.bearing = az;
    this.water.walls.visible = this.water.mask.visible = this.water.rain.visible = (u.uN.value as number) > 0;
    this.water.drops.visible = (u.uBurst.value as Vector4).w > 0;
    this.water.off.visible = this.water.spray.visible = (u.uPour.value as number) > 0;
    // As long as the island is there its own dust is in the air.
    this.dust.visible = s > AWAY;
    if (this.pilot?.high) for (const o of this.built) o.visible = false;
    if (this.pilot?.away) for (const o of this.floor) o.visible = false;
  }

  /** 1: the lens stands before the last row. */
  private closing(s: number) {
    return ss(12.55, 13.1, s) * ss(14.8, 14.35, s);
  }

  /** What hand and finger choose: which picture is lit, where the lens leans in, and before which it stands. */
  private choose(s: number, px: number, py: number, portrait: number, dt: number, first: boolean) {
    const { warm, a, camera: cam } = this;
    const { pointer } = this.ctx;
    const mouse = !TOUCH && pointer.active > 0.05;
    const lit = mouse && !first ? this.link(px, py) : -1;
    warm.forEach((w, i) => (warm[i] = damp(w, i === lit ? 1 : 0, 6, dt)));

    const on = this.closing(s);
    this.row = on > 0.6;
    // The mouse on the row: only if it was moved there, not because it happens to rest there.
    if (on < 0.05) this.leans = this.swiped = false;
    else if (pointer.moved && on > 0.6) this.leans = true;
    let lean = 0;
    if (this.leans && mouse && portrait < 0.3) {
      a.set(px, py, 0.5).unproject(cam).sub(cam.position);
      const y = cam.position.y + (a.y / Math.hypot(a.x, a.z)) * LAST.far;
      lean = y > -1.5 && y < 14.5 ? on : 0;
    }
    this.zoom = first ? 1 : damp(this.zoom, 1 + 0.65 * lean, 3.5, dt);

    // By itself it goes along the row while the page moves on; a finger takes over.
    const t = clamp((s - 13.1) / 0.95) * (COUNT - 1);
    const self = Math.floor(t) + ss(0.25, 0.75, t % 1);
    if (pointer.down && on > 0.5 && Math.abs(pointer.drag) > 0.04) {
      this.start ??= this.look;
      this.swiped = true;
      this.look = clamp(this.start - pointer.drag * 0.75, -0.3, COUNT - 0.7);
    } else {
      if (this.start !== null) {
        const [from, gone] = [Math.round(this.start), this.look - this.start];
        this.goal = clamp(Math.abs(gone) < 0.1 ? from : gone > 0 ? Math.max(from + 1, Math.round(this.look)) : Math.min(from - 1, Math.round(this.look)), 0, COUNT - 1);
        this.start = null;
      }
      this.look = first ? self : damp(this.look, this.swiped ? this.goal : self, 7, dt);
    }
  }

  /** The last row stands before the lens: it can be drawn along. */
  private row = false;
  grip() {
    return this.row ? "slide" : null;
  }

  /** Which picture stands there, x and y in NDC. */
  link(x: number, y: number) {
    const { a, b, u, camera: cam } = this;
    const [P, R, S, H] = [u.uWP.value, u.uWR.value, u.uWS.value, u.uWH.value] as Vector4[][];
    a.set(x, y, 0.5).unproject(cam).sub(cam.position);
    let best = 1e9;
    let at = -1;
    for (let i = 0; i < (u.uN.value as number); i++) {
      if (S[i].x < 0.6 || R[i].z < 0.1) continue;
      b.set(P[i].x, P[i].y, P[i].z).sub(cam.position);
      const t = (b.z * R[i].x - b.x * R[i].y) / (a.z * R[i].x - a.x * R[i].y);
      if (!(t > 0) || t > best) continue;
      b.addScaledVector(a, -t).negate();
      const across = b.x * R[i].x + b.z * R[i].y;
      if (Math.abs(across) > SHEET.half * H[i].z * 0.86 || b.y < -P[i].y || b.y > R[i].w * S[i].x) continue;
      if (S[i].z > 0.1 && Math.hypot(across - H[i].x, b.y - H[i].y) < S[i].z) continue;
      [best, at] = [t, i];
    }
    return at;
  }

  /** Every sheet of water at s. */
  private stage(s: number, portrait: number) {
    const { u, a } = this;
    const [P, R, S, H] = [u.uWP.value, u.uWR.value, u.uWS.value, u.uWH.value] as Vector4[][];
    const end = [ss(11.55, 12.5, s), ss(12.76, 13.15, s)].map((v) => v * (this.pilot ? ss(14.72, 14.08, s) : ss(15.1, 14.15, s)));
    let n = 0;
    let now = 0;
    let near = 1e9;
    let beam = 0;
    (u.uPic.value as Vector4).set(lerp(12.8, 8.7, portrait), lerp(7.2, 4.9, portrait), 1, 1);
    (u.uSign.value as Vector4).z = ss(12.95, 13.45, s) * (this.pilot ? ss(14.34, 14.1, s) : ss(14.75, 14.4, s));
    for (let i = 0; i < COUNT; i++) {
      const g = begins(i);
      const cross = g + THROUGH;
      const over = i === 3;
      const back = s > cross + 0.5;
      const e = back ? ENDING[i] : SHEETS[i];
      const k = back ? LAST.size : 1;
      // One after the other they stand up round the lens.
      const late = clamp(end[i === 5 ? 1 : 0] * 1.7 - 0.14 * Math.abs(i - 2.5));
      const up = back ? late * (2 - late) : ss(g - 0.9, g + 0.02, s) * (1 - ss(cross + 0.16, cross + 0.48, s));
      const calm = back ? ss(0.7, 1, late) : ss(g - 0.25, g + 0.38, s) * (1 - 0.62 * ss(cross - 0.16, cross + 0.05, s));
      const lit = back ? (this.pilot && s > 14 ? ss(0.1, 0.5, late) : ss(0.45, 0.95, late)) : ss(g - 0.48, g + 0.02, s) * (1 - ss(cross + 0.1, cross + 0.42, s));
      P[i].set(e.foot.x, back ? LAST.raised * k * up : 0, e.foot.z, i);
      R[i].set(e.right.x, e.right.z, lit * POWER * this.pictures.gain[i] * (1 + 0.16 * this.warm[i]) * (back ? 1.02 : 1 - 0.55 * ss(cross - 0.24, cross - 0.03, s)), (back ? SHEET.mid + (u.uPic.value as Vector4).y + 1.5 : SHEET.high) * k);
      const hole = back || over ? 0 : 2.7 * ss(cross - 0.22, cross + 0.02, s) + 7 * ss(cross + 0.02, cross + 0.45, s);
      S[i].set(up, calm, hole, 0);
      H[i].set(0, 9 * k, k, back ? 1 : 0);
      if (!back && !over) {
        lensAt(cross, a, this.q);
        a.sub(e.foot);
        H[i].set(a.dot(e.right), a.y, k, 0);
      }
      if (up > 0.004) n = i + 1;
      const d = Math.abs(s - g - 0.75);
      if (!back && d < near) [near, now, beam] = [d, i, lit];
    }
    u.uN.value = n;
    u.uLate.value = s > 11.3 ? 1 : 0;
    // Which of them the car throws its light at, and which two raise spray.
    const next = Math.min(COUNT - 1, now + (s > begins(now) + 1 ? 1 : 0));
    (this.p.uBeam.value as Vector4).set(now, beam * (1 - ss(1.1, 1.5, s - begins(now))) * (now === 0 ? 1 : 0.55), now, next);
    (this.p.uLamp.value as Vector3).set(0, DECK + 0.62, STOP - 1);

    // What bursts out of the sheet the lens goes through.
    const cross = begins(now) + THROUGH;
    const w = (s - cross + 0.17) / 0.42;
    const burst = u.uBurst.value as Vector4;
    if (w > 0 && w < 1) {
      lensAt(cross, a, this.q);
      burst.set(a.x, a.y, a.z, w);
      lensAt(cross - 0.06, this.b, this.q);
      (u.uGo.value as Vector3).copy(a).sub(this.b).normalize();
    } else burst.w = 0;
  }

  private view(s: number, px: number, py: number, aspect: number, portrait: number, first: boolean) {
    const { a, b, c, camera: cam, u, drive } = this;
    const { size } = this.ctx;
    // A narrow picture has less room for the lens to move.
    // Before a single picture the lens stands still for the finger.
    const near = this.closing(s) * (TOUCH ? 1 : portrait);
    [px, py] = [px * (1 - near), py * (1 - near)];
    if (s > HALT) px *= 1 - 0.6 * portrait * ss(HALT, HALT + 0.7, s);
    let fov: number;
    const free = ss(HALT + 0.7, HALT, s);
    const off = ss(2.1, 2.7, s) * ss(12.9, 12.5, s);
    if (s < HALT) {
      // In the seat, exactly as the drive ends.
      a.copy(EYE);
      a.x += px * 0.03;
      a.y += py * 0.012;
      b.set(0, -0.0175, -1).normalize();
      b.x += px * 0.17;
      b.y += py * 0.07;
      this.m.lookAt(a, c.copy(a).add(b), this.one.set(0, 1, 0));
      this.one.set(1, 1, 1);
      this.q.setFromRotationMatrix(this.m);
      fov = drive.shore.lens(DRIVE + s, a, this.q, 60, drive.place, false, px, py);
      this.m.copy(drive.place).multiply(this.m2.compose(a, this.q, this.one));
      this.m.decompose(cam.position, cam.quaternion, c);
    } else {
      fov = lensAt(s, cam.position, cam.quaternion);
      // A camera on a crane: it answers the hand slowly and widely, and breathes.
      a.set(1, 0, 0).applyQuaternion(cam.quaternion);
      const still = 1 - 0.85 * ss(0.4, 0.15, Math.min(...SHEETS.map((_, i) => Math.abs(s - begins(i) - THROUGH))));
      cam.position.addScaledVector(a, px * lerp(1.6, 0.03, free) * still);
      cam.position.y = Math.max(cam.position.y + py * lerp(0.7, 0.012, free) * still, s > 2.7 ? 0.9 : 0);
      this.yaw = -Math.atan(px * lerp(0.035, 0.17, free));
      this.q.setFromAxisAngle(b.set(0, 1, 0), this.yaw - ss(12.7, 13.1, s) * px * 0.16 * (2 - this.zoom));
      cam.quaternion.multiply(this.q);
      this.q.setFromAxisAngle(b.set(1, 0, 0), py * lerp(0.015, 0.07, free));
      cam.quaternion.multiply(this.q);
      if (near > 0) {
        // One picture after the other, each whole; the row bends round the lens, so it goes along a bow.
        const t = Math.tan((wide(fov, aspect) * Math.PI) / 360);
        const pic = u.uPic.value as Vector4;
        const turn = bearing(this.look);
        this.depth = Math.max(pic.x / (0.84 * t * aspect), pic.y / (0.5 * t)) * LAST.size;
        const out = LAST.far - this.depth;
        cam.position.lerp(b.set(LAST.eye.x - Math.sin(turn) * out, (LAST.raised + SHEET.mid) * LAST.size, LAST.eye.z - Math.cos(turn) * out), near);
        cam.quaternion.slerp(this.q.setFromAxisAngle(b.set(0, 1, 0), turn), near);
      }
    }
    // The picture stands above the middle; below it there is room for words.
    cam.aspect = aspect;
    cam.fov = wide(fov, aspect);
    // The whole last row fits, however narrow the window is.
    cam.fov = lerp(cam.fov, Math.max(cam.fov, (Math.atan(0.785 / aspect) * 360) / Math.PI), this.closing(s) - near);
    const lift = off + 0.45 * ss(12.8, 13.1, s);
    // What is under the mouse stays under it while the lens leans in.
    const [z, x, y] = [this.zoom, (px * 0.5 + 0.5) * size.x, (0.5 - py * 0.5) * size.y];
    this.framed.set(z, (x - size.x * 0.03 * lift * (1 - portrait)) * z - x, (y + size.y * lerp(0.09, 0.13, portrait) * lift) * z - y);
    cam.setViewOffset(size.x * z, size.y * z, this.framed.y, this.framed.z, size.x, size.y);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    (u.uEyeC.value as Vector3).copy(cam.position).applyMatrix4(u.uCarI.value as Matrix4);

    // Sharp is whatever the scene is about: the sheet.
    let far = 60;
    let best = 1e9;
    SHEETS.forEach((e, i) => {
      const d = b.copy(cam.position).sub(e.foot).dot(e.normal);
      if (d > 0.5 && d < best && s > begins(i) - 0.5) best = d;
    });
    if (best < 200) far = Math.max(best, 6);
    if (s > 12.4) far = lerp(far, lerp(LAST.far, this.depth, near), ss(12.4, 12.7, s));
    // In steps of 1/distance the pull looks even.
    const want = far;
    u.uFocus.value = first ? want : 1 / damp(1 / (u.uFocus.value as number), 1 / want, 9, 1 / 60);
    u.uLensA.value = lerp(0.0004, 0.022, ss(1.9, 2.5, s));
  }

  /** Lanterns along the pier and round its end; the nearest light the car and the air. */
  private lights() {
    const { u, drive, order, camera: cam } = this;
    const { posts2, away2 } = drive.lights;
    drive.shore.lanterns(posts2, away2, u.uRingL.value as Vector4[]);
    if (order.length !== posts2.length) posts2.forEach((_, i) => (order[i] = i));
    const low = this.ctx.tier === "low";
    pick(posts2, order, this.b.setFromMatrixPosition(drive.place), u.uLc.value as Vector4[], low ? 7 : NEAR, u.uCarI.value as Matrix4);
    pick(posts2, order, cam.position, u.uLw.value as Vector4[], low ? 12 : HAZY, null);
  }

  /** The hand on the water: rings run out from it, through the picture. */
  private hand(s: number, px: number, py: number, dt: number) {
    const { a, b, camera: cam, u, touch, ripples } = this;
    const { pointer, renderer } = this.ctx;
    const rip = u.uRip.value as Vector2;
    const i = Array.from({ length: COUNT }, (_, k) => k).find((k) => s > begins(k) && s < begins(k) + THROUGH + 0.2);
    rip.set(0, i ?? 0);
    if (i === undefined) return;
    rip.x = 1;
    const e = SHEETS[i];
    if (pointer.active > 0.05) {
      a.set(px, py, 0.5).unproject(cam).sub(cam.position).normalize();
      const t = b.copy(e.foot).sub(cam.position).dot(e.normal) / a.dot(e.normal);
      if (t > 0) {
        a.multiplyScalar(t).add(cam.position).sub(e.foot);
        const [x, y] = [a.dot(e.right), a.y - SHEET.mid];
        const gone = Math.hypot(x - touch.x, y - touch.y);
        if (gone > 0.35 || pointer.down) {
          const [ox, oy] = gone > 6 ? [x, y] : [touch.x, touch.y];
          for (let k = 1; k <= 3; k++) ripples.drop(lerp(ox, x, k / 3), lerp(oy, y, k / 3), pointer.down ? 2.4 : 1.5, (pointer.down ? 0.07 : 0.04) * clamp(gone, 0.25, 1.4));
          touch.set(x, y);
        }
      }
    }
    ripples.step(this.ctx, dt * 0.9);
    u.tRip.value = ripples.texture;
    renderer.setRenderTarget(null);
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
    // On a phone it hangs in front of the near picture, above it.
    const near = last ? this.closing(s) * portrait : 0;
    const deep = middle ? lerp(40, this.depth * 0.8, near) : [lerp(2.8, 1.7, portrait), lerp(2.9, 1.25, portrait), 13, 13, 13, 13][i - 1];
    let fov = 60;
    if (i === 0) {
      a.copy(EYE).applyMatrix4(this.drive.place);
      q.setFromRotationMatrix(this.drive.place);
    } else {
      const read = from + 0.5;
      // The nearer they hang, the closer they keep to it.
      fov = lensAt(read + (s - read) * (1 - lerp(0.2, 0.05, portrait) * Math.min(1, (deep / 13) ** 1.4)), a, q);
      // The hand moves the lens; the letters follow most of it, so that they never leave the picture.
      lensAt(s, b, this.q2);
      a.addScaledVector(b.sub(cam.position), -1 + 0.1 * Math.min(1, deep / 13));
      q.multiply(this.q2.setFromAxisAngle(b.set(0, 1, 0), 0.7 * this.yaw));
      if (last) {
        a.copy(cam.position);
        q.copy(cam.quaternion);
      }
    }
    const t = Math.tan((wide(fov, aspect) * Math.PI) / 360);
    const lift = i === 0 ? 0 : last ? 0.45 : 1;
    // So much of half the picture its middle is moved, see the lens.
    const [ox, oy] = [0.06 * lift * (1 - portrait), 2 * lerp(0.09, 0.13, portrait) * lift];
    const wideAs = middle ? lerp(0.98, 1.6, portrait) : lerp(0.98, 1.72, portrait);
    const cap = middle ? lerp(0.2, 0.155, portrait) : lerp(0.185, 0.125, portrait);
    const base = i === 0 ? 0.02 : last ? lerp(0.43, 0.6, near) : lerp(-0.8, -0.36, portrait);
    const half = t * aspect * deep;
    const em = Math.min((wideAs * half) / w.ink, cap * t * deep);
    b.set(middle ? -ox * half : (-0.89 - ox) * half + em * (w.w / 2 - 1), (base - oy) * t * deep + em * (w.h / 2 - 1.1), -deep);
    place.at.copy(b.applyQuaternion(q)).add(a);
    place.right.set((em * w.w) / 2, 0, 0).applyQuaternion(q);
    place.up.set(0, (em * w.h) / 2, 0).applyQuaternion(q);
  }

  private fit() {
    this.drive.fit();
    const { x, y } = this.ctx.size;
    if (this.whole.width !== x || this.whole.height !== y) this.whole.setSize(x, y);
    (this.p.uPx.value as Vector2).set(1 / this.drive.mist.width, 1 / this.drive.mist.height);
  }

  prerender() {
    const r = this.ctx.renderer;
    const { u, drive } = this;
    const hall = ((u.uHall?.value as number) ?? 0) > 0.5;
    if (hall !== this.hall) {
      this.hall = hall;
      if (!this.leapt) {
        [this.whole, this.was] = [this.was, this.whole];
        this.p.tAll.value = this.whole.texture;
        this.mMelt.uniforms.t.value = this.was.texture;
        this.melt = 1;
      }
    }
    this.fit();
    const away = this.pilot?.away ?? false;
    if (!away) {
      this.ocean.pass(r);
      this.caustic.step(r);
    }
    this.pilot?.before(r, drive.shot.width, drive.shot.height);
    r.setClearColor(0, 0);
    // Only while the lens is on the pier.
    u.uMirror.value = drive.outside * ss(5.4, 4.6, this.at);
    if (u.uMirror.value > 0) drive.upside(this.all);
    r.setRenderTarget(drive.shot);
    r.setClearColor(0, 1);
    r.clear();
    // One place: the island first, the pier and its sea, then what lies on the water.
    const seen = this.at < AWAY;
    if (seen) drive.shore.other(this.camera, true, (eye) => drive.island(eye, false));
    else drive.lights.pier.visible = !(this.pilot?.high ?? away);
    r.render(this.all, this.camera);
    if (seen) drive.shore.other(this.camera, true, (eye) => drive.island(eye, true));
    this.fs.draw(r, this.mMist as never, drive.mist);
    if (this.pilot?.glow) {
      r.setRenderTarget(drive.mist);
      r.render(this.pilot.glow, this.camera);
    }
    const melts = this.melt > 0 && this.was.width === this.whole.width && this.was.height === this.whole.height;
    // Its smaller copies are made once, from the finished picture.
    this.whole.texture.generateMipmaps = !melts;
    this.fs.draw(r, this.mJoin as never, this.whole);
    this.whole.texture.generateMipmaps = true;
    if (melts) {
      this.mMelt.blendAlpha = this.melt * this.melt * (3 - 2 * this.melt);
      this.fs.draw(r, this.mMelt as never, this.whole);
    }
  }

  dispose() {
    this.whole.dispose();
    this.was.dispose();
    this.mMelt.dispose();
    this.words.dispose();
    this.names.texture.dispose();
    this.water.map.dispose();
    this.ripples.dispose();
    this.caustic.dispose();
    this.mMist.dispose();
    this.mJoin.dispose();
    this.pictures.texture.dispose();
    this.all.traverse((o) => {
      const m = o as Mesh;
      m.geometry?.dispose();
      (m.material as Material | undefined)?.dispose();
    });
  }
}
