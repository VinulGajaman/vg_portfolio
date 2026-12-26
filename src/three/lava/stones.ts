/**
 * The pieces of the ball and the melt in it. Where each piece is follows from the place in the story and from two clocks
 * (seconds since the first moon was let go, seconds since the crust burst): nothing is summed up step by step, so the
 * way back is the same way. In the air they only know g = 9.81. Metres, seconds.
 */
import { DataTexture, FloatType, Mesh, NearestFilter, Quaternion, RGBAFormat, ShaderMaterial, SphereGeometry, Vector3, Vector4, type BufferGeometry, type IUniform } from "three";
import { NOISE, SEA, SKY } from "../ocean";
import { clamp, f, G, lerp, rng, ss } from "../util";
import { BACK, MOLTEN, PAGE, SKIN, type Piece } from "./crust";
import { HEAT, POSE } from "./glsl";
import type { Hit } from "./waves";

const LOCAL = /* glsl */ `
#define TURN_A mat3(.5661,.7344,-.3741,-.6845,.6687,.2769,.4535,.0993,.8857)
#define TURN_B mat3(-.4643,-.8811,.0895,.5196,-.3547,-.7773,.7168,-.3132,.6228)
uniform sampler2D tG;
vec4 chips(mat3 M,vec3 p,vec3 n,float s,float o){ vec3 q=M*p*s+o, w=abs(M*n); w*=w; w*=w; w/=w.x+w.y+w.z; vec3 a=texture2D(tG,q.zy).xyz, b=texture2D(tG,q.xz).xyz, c=texture2D(tG,q.xy).xyz; vec2 x=a.xy*2.-1., y=b.xy*2.-1., z=c.xy*2.-1.; return vec4((vec3(0.,x.y,x.x)*w.x+vec3(y.x,0.,y.y)*w.y+vec3(z.x,z.y,0.)*w.z)*M,a.z*w.x+b.z*w.y+c.z*w.z); }
`;

/** Light on stone in this evening: a wide soft one from the clouds high on the left, the sky, the sun low behind, the melt, the sea. */
const DAY = /* glsl */ `
uniform vec4 uBody; uniform vec3 uKeyD;
float hidden(vec3 p){ vec3 o=p-uBody.xyz; float b=dot(o,uS); if(b>0.) return 1.; return smoothstep(-.25,.35,length(o-uS*b)-uBody.w*.82); }
vec3 daylight(vec3 p,vec3 n){ float k=max(dot(n,uKeyD),0.); return vec3(2.0,1.28,.92)*k*.62+vec3(.40,.265,.205)*(.55+.45*n.y)+vec3(.30,.13,.06)*max(-n.y,0.)*.6+uSunC*vec3(1.,.62,.40)*2.6*max(dot(n,uS),0.)*hidden(p); }
`;

export type Shared = Record<string, IUniform>;

/** The nine moons, wide and tall: places round the ball, each number that of its name in the print. */
const MOONS = [
  [[-6.3, 3.9, 1.0], [-2.7, 5.6, -0.4], [2.4, 5.7, 0.8], [6.3, 4.2, -0.3], [-9.3, 0.6, 1.4], [-6.0, -2.3, 2.4], [0.2, -2.5, 6.0], [6.2, -2.0, 2.2], [9.4, 1.0, 0.6]],
  [[-1.75, 9.5, 0.0], [1.95, 8.3, 0.6], [-2.2, 6.3, 0.9], [2.1, 5.2, 1.2], [-0.2, 2.9, 5.0], [-2.1, 0.5, 4.8], [2.1, -0.1, 4.6], [-1.9, -2.6, 4.2], [2.0, -3.0, 4.0]],
];
/** In this order, and so many seconds apart, they are let go. */
const LET = [6, 1, 8, 4, 2, 7, 0, 3, 5];
const APART = 0.34;

export type Act = {
  C: Vector3; turn: Quaternion; time: number; tall: number;
  /** 0 … 1: the crust opens round `flower`; metres by which all plates stand off. */
  petals: number; flower: Vector3; apart: number;
  /** How far the moons are out; how high the ball was then; seconds since they were let go. */
  out: number; moonC: number; let: number;
  /** From here their names are read, as seen from the ball. */
  eye: Vector3;
  /** Seconds since the burst, and how high the ball was then. */
  burst: number;
  /** The visitor's hand on the ball (its own frame), how strong; the push of a click. */
  hand: Vector3; near: number; push: number;
  /** Heat of everything, 0 … 1; the beat. */
  heat: number; beat: number;
};

export class Stones {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  readonly core: Mesh<SphereGeometry, ShaderMaterial>;
  readonly far: ShaderMaterial;
  readonly farCore: ShaderMaterial;
  /** What has touched the sea, with its time since then; negative: not yet. */
  readonly hits: Hit[] = [];
  /** Speed at which each of them met the water. */
  readonly speeds: number[] = [];
  /** Middle of the melt when it falls, and since when it is under. */
  readonly heart = new Vector3();
  readonly plates: number;
  private data: Float32Array;
  private tex: DataTexture;
  private q = new Quaternion();
  private r = new Quaternion();
  private v = new Vector3();
  private w = new Vector3();
  private x = new Vector3();
  private fly: { v: Vector3; axis: Vector3; w: number }[] = [];
  readonly own;

  constructor(geometry: BufferGeometry, readonly pieces: Piece[], shared: Shared, prints: IUniform[]) {
    const n = pieces.length;
    this.plates = pieces.filter((p) => p.kind !== "stone").length;
    this.data = new Float32Array(n * 12);
    this.tex = new DataTexture(this.data, n, 3, RGBAFormat, FloatType);
    this.tex.minFilter = this.tex.magFilter = NearestFilter;
    this.own = {
      tPose: { value: this.tex }, uBody: { value: new Vector4() }, uKeyD: { value: new Vector3(-0.62, 0.62, 0.48).normalize() }, uHard: { value: 0 }, uHeat: { value: 0 }, uBeat: { value: 0 },
      /** How far the letters of the pages are open: first plate, melt, moons, second plate. */
      uCut: { value: new Vector4() }, uWarm: { value: new Vector4() }, uHand: { value: new Vector4(0, 0, 0, 0) },
      tCut1: prints[0], tCut2: prints[1], tCut3: prints[2], tCut5: prints[4],
      uMelt: { value: new Vector3() }, uMx: { value: new Vector3(1, 0, 0) }, uMy: { value: new Vector3(0, 1, 0) }, uMz: { value: new Vector3(0, 0, 1) }, uField: { value: 3.7 }, uTurnQ: { value: new Vector4(0, 0, 0, 1) }, uWob: { value: new Vector4() },
    };
    const u = { ...shared, ...this.own };
    const vertex = /* glsl */ `attribute vec3 aStone,aPage; varying vec3 vL,vN,vP,vS,vU; flat varying vec4 vQ,vH; uniform float uFlip; ${POSE}
      void main(){ vec4 a=pose(aStone.y,0), h=pose(aStone.y,2); vQ=pose(aStone.y,1); vH=h; vec3 w=spun(vQ,position*a.w)+a.xyz; vL=position+h.yzw; vN=normal; vS=aStone; vU=aPage; vP=w; w.y*=uFlip; gl_Position=a.w<.001?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(w,1.); }`;
    this.mesh = new Mesh(geometry, new ShaderMaterial({
      side: 2, uniforms: u, vertexShader: vertex,
      fragmentShader: /* glsl */ `varying vec3 vL,vN,vP,vS,vU; flat varying vec4 vQ,vH; uniform float uFlip,uHard,uHeat,uBeat,uPx; uniform vec4 uCut,uWarm,uHand; uniform sampler2D tCut1,tCut2,tCut3,tCut5; ${NOISE}${SEA}${SKY}${HEAT}${POSE}${LOCAL}${DAY}
        vec2 cut(vec2 u,float l){ return vU.z<1.5?textureLod(tCut1,u,l).rg:vU.z<2.5?textureLod(tCut5,u,l).rg:textureLod(tCut3,u,l).rg; }
        void main(){
          if(uFlip<0.&&vP.y<-.3) discard;
          // Liquid turns to stone from below; where it is just setting it glows.
          float set=1.; if(uHard<1.){ float n=f3(vL*1.15+3.)*.75+f3(vL*3.6)*.25; set=uHard*1.75-n-.36*(vL.y/3.6*.5+.5); if(set<0.) discard; }
          vec3 E=vec3(uEye.x,uEye.y*uFlip,uEye.z), V=vP-E; float dist=length(V); V/=dist; vec3 nl=normalize(vN); float deep=vS.x, inside=smoothstep(.0,.9,deep), skin=1.-step(.0001,deep);
          vec3 lv=spun(vec4(-vQ.xyz,vQ.w),V);
          // Letters: openings in the crust. The eye looks into them at its own angle; the walls catch the fire below.
          float open=0., wall=0., lamp=0., floorK=0., sd=-1.; vec2 uvp=vU.xy; float W=0., on=0.; vec3 up=vec3(0.);
          float field=vU.z<1.5?uCut.x:vU.z<2.5?uCut.w:uCut.z, warm=vU.z<1.5?uWarm.x:vU.z<2.5?uWarm.w:uWarm.z; vec3 pn=nl;
          if(vU.z>.5&&skin>.5&&field>.001){
            bool moon=vU.z>2.5; W=moon?${f(2.42 * 3)}:${f(PAGE)}; vec3 Z=moon?vec3(0.,0.,1.):normalize(vH.yzw), X=normalize(cross(vec3(0.,1.,0.),Z)), Y=cross(Z,X); vec3 k=vec3(dot(lv,X),dot(lv,Y),dot(lv,Z)); up=Z;
            on=step(.15,dot(nl,Z))*step(max(abs(uvp.x-.5),abs(uvp.y-.5)),.4995)*step(k.z,-.03);
            if(on>.5){
              float px=uPx*dist/W*1024., l=max(log2(px)-.2,0.); float m=W/5.7, late=(1.-field)*.085+(1.-field)*.05*(n3(vL*9.)-.3); sd=cut(uvp,l).x*m-late; float w=max(uPx*dist*.55,.0008); open=smoothstep(-w,w,sd);
              if(open>.001){ float D=moon?.085:.12; vec2 step2=k.xy/max(-k.z,.18)*D/W; float hitd=1.; for(int i=1;i<=${"STEPS"};i++){ float g=float(i)/float(${"STEPS"}); if(cut(uvp+step2*g,l).x*m-late<0.){ hitd=g-.5/float(${"STEPS"}); wall=1.; break; } } lamp=hitd; floorK=1.-wall; float dn=cut(uvp+step2*hitd,l).x*m; lamp=mix(lamp,1.,.25*smoothstep(0.,.05,dn)); }
              else { float g=cut(uvp,4.).y*.55+cut(uvp,5.2).y*.45; lamp=g; }
            }
          }
          float page=on*field, calm=1.-.60*smoothstep(.62,.40,max(abs(uvp.x-.5),abs(uvp.y-.5)))*step(.5,vU.z)*step(vU.z,2.5)*skin;
          vec4 a=chips(TURN_A,vL,nl,.155,.13), b=chips(TURN_B,vL,nl,.47,.61); vec3 bump=a.xyz*.95+b.xyz*.62; float hh=a.w*.55+b.w*.45; float near=smoothstep(22.,5.,dist); if(near>.01){ vec4 c=chips(TURN_A,vL.zxy,nl.zxy,1.9,.37); bump+=c.yzx*.5*near; hh+=(c.w-.5)*.35*near; }
          nl=normalize(nl+bump*calm); vec3 n=spun(vQ,nl);
          float heat=uHeat*vH.x, t=uTime; n=normalize(n-V*max(dot(n,V)+.02,0.));
          vec3 al=mix(vec3(.022,.0195,.0185),vec3(.078,.069,.064),smoothstep(.30,.78,hh))*(.75+.5*n3(vL*.9)); float ao=mix(.45,1.,smoothstep(.25,.60,hh))*mix(1.,.5,inside);
          vec3 c=al*daylight(vP,n)*ao; vec3 r=reflect(V,n); float F=.045+.55*pow(1.-max(-dot(n,V),0.),5.); r.y=abs(r.y)+.05; c+=sky(normalize(r))*F*ao*.75;
          // Fire from below lights the sides of every piece, its edges, and the hand warms what it touches.
          float flick=.86+.28*n3(vec3(vL.xy*1.3,t*.9))+.22*uBeat; float side=(inside*.27+.36*(1.-skin))*(1.-.25*deep)+inside*.32*melt(vL*1.15,t); float edge=skin*exp(-vS.z*mix(26.,13.,n3(vL*2.2)))*(.40+.35*n3(vL*3.1+t*.05));
          vec2 hd=vec2(length(vL-uHand.xyz),0.); float palm=uHand.w*exp(-hd.x*hd.x*.55); float hair=1.-abs(2.*n3(vL*1.35+5.)-1.); hair=pow(hair,22.)*smoothstep(.45,.62,n3(vL*.7+11.))*.8+pow(1.-abs(2.*n3(vL*3.1+1.)-1.),26.)*.5*smoothstep(.5,.7,n3(vL*.8+2.));
          float k=max(max(side,edge),skin*hair*(.42+.34*uBeat+.5*palm)*calm)*flick+palm*.22*(1.-hh)*skin; k*=smoothstep(0.,.35,heat)*mix(.75,1.,heat);
          if(uHard<1.) k=max(k,smoothstep(.13,.0,set)*.86*smoothstep(0.,.08,uHard));
          c=mix(c,c*.35,smoothstep(.3,.8,k))+ember(k);
          if(page>0.){ float hot=mix(heat,1.,.6*step(2.5,vU.z)*step(.01,heat))*(.90+.18*uBeat+.30*warm), fl=.80+.40*n3(vec3(uvp*W*1.4,t*.8)); vec3 inl=wall>.5?al*.6*daylight(vP,n)*.3+ember((.30+.62*lamp)*hot*fl):ember((.80+.16*melt(vL*1.2,t))*hot); vec3 cream=vec3(1.,.50,.255)*1.75*hot; inl=mix(inl,mix(inl,cream,.62),smoothstep(.2,1.,lamp)*(vU.z>2.5&&uvp.x<.3333&&uvp.y>.6667||vU.z<2.5&&uvp.y>.773?.0:1.)); c=mix(c+ember(.62*hot)*lamp*lamp*.26*on*field*(1.-open),inl,open*step(.001,field)); }
          gl_FragColor=vec4(max(mix(c,sky(normalize(vec3(V.x,.004,V.z))),1.-exp(-dist*.0012)),0.),1.); }`.replaceAll("STEPS", "10"),
    }));
    const ball = new SphereGeometry(1, 96, 64);
    this.core = new Mesh(ball, new ShaderMaterial({
      uniforms: u,
      vertexShader: /* glsl */ `varying vec3 vL,vP,vN; uniform float uFlip,uTime; uniform vec4 uWob,uTurnQ; ${HEAT}${POSE} void main(){ vec3 n=normalize(position); vL=n*${f(MOLTEN)}; vec3 q=n*uWob.x; q*=1.+uWob.y*(n3(n*2.2+vec3(0.,uTime*.5,0.))-.5); q.y*=1.+uWob.z; q.xz*=1.-uWob.z*.5; vN=spun(uTurnQ,n); vec3 w=spun(uTurnQ,q)+modelMatrix[3].xyz; vP=w; w.y*=uFlip; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
      fragmentShader: /* glsl */ `varying vec3 vL,vP,vN; uniform float uFlip,uHeat,uBeat,uPx,uField; uniform vec4 uCut,uWarm; uniform sampler2D tCut2; uniform vec3 uMelt,uMx,uMy,uMz; ${NOISE}${SEA}${SKY}${HEAT}${POSE}${DAY}
        void main(){ if(uFlip<0.&&vP.y<-.3) discard; vec3 E=vec3(uEye.x,uEye.y*uFlip,uEye.z), V=vP-E; float dist=length(V); V/=dist; vec3 n=normalize(vN); float t=uTime, nv=max(-dot(n,V),0.);
          float k=melt(vL,t); float a=n3(vL*3.7+vec3(0.,t*.12,0.)), b=n3(vL*3.7+vec3(.18,t*.12,0.)), c0=n3(vL*3.7+vec3(0.,t*.12+.18,0.)); vec3 m=normalize(n+vec3(a-b,a-c0,(a-b)*.5)*.9);
          float open=0., rim=0.; vec3 o=vP-uMelt; if(uCut.y>.001&&dot(o,uMz)>-1.6){ vec2 u=vec2(dot(o,uMx),dot(o,uMy))/uField+.5; if(max(abs(u.x-.5),abs(u.y-.5))<.5){ float s=uField/5.7, l=max(log2(uPx*dist/uField*1024.)-.2,0.); float sd=textureLod(tCut2,u,l).r*s-(1.-uCut.y)*.07-(1.-uCut.y)*.06*(n3(vL*7.)-.4), w=max(uPx*dist*.55,.0008); open=smoothstep(-w,w,sd); rim=exp(-abs(sd)*70.)*uCut.y; } float f=smoothstep(.60,.44,max(abs(u.x-.5),abs(u.y-.5)))*uCut.y; k=mix(k,.625+.16*(k-.5)+.08*uWarm.y,f*.95); }
          k*=(.80+.20*nv)*(1.+.07*uBeat); vec3 c=ember(k*uHeat); vec3 r=reflect(V,m); r.y=abs(r.y)+.03; c+=sky(normalize(r))*(.03+.35*pow(1.-nv,5.))*(1.-smoothstep(.3,.7,k));
          // Names: stone that has set on the melt, dark, its edge still hot.
          vec3 st=vec3(.030,.0265,.025)*(.55+.9*n3(vL*11.))*daylight(vP,normalize(n+(vec3(n3(vL*14.),n3(vL*14.+5.),n3(vL*14.+9.))-.5)*.8)); st=st*.8+ember(.13); c=mix(c+ember(.95)*rim*.20*(1.-open),st+ember(.52)*rim*.40,open);
          gl_FragColor=vec4(max(c,0.),1.); }`,
    }));
    this.mesh.frustumCulled = this.core.frustumCulled = false;
    // Only how far away they are, for the steam.
    this.far = new ShaderMaterial({ side: 2, uniforms: u, vertexShader: `attribute vec3 aStone; varying vec3 vP; ${POSE} void main(){ vec4 a=pose(aStone.y,0); vP=spun(pose(aStone.y,1),position*a.w)+a.xyz; gl_Position=a.w<.001?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(vP,1.); }`, fragmentShader: "varying vec3 vP; uniform vec3 uEye; void main(){ gl_FragColor=vec4(distance(vP,uEye)); }" });
    this.farCore = new ShaderMaterial({ uniforms: u, vertexShader: "varying vec3 vP; uniform vec4 uWob; void main(){ vP=position*uWob.x+modelMatrix[3].xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }", fragmentShader: this.far.fragmentShader });
    const rand = rng(5);
    this.fly = pieces.map(() => ({ v: new Vector3(), axis: new Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize(), w: 0.8 + 2.6 * rand() }));
  }

  /**
   * How each plate leaves when the crust bursts: straight away from the middle, up a little, at speeds of their own, but
   * none along the way of the lens. `lens(t)`: the places the lens may be at t seconds after the burst.
   */
  aim(C: Vector3, lens: (t: number) => Vector3[]) {
    const rand = rng(23);
    const ways = Array.from({ length: 34 }, (_, i) => lens(i * 0.07));
    let worst = 99;
    for (let i = 0; i < this.plates; i++) {
      const p = this.pieces[i];
      let best = -1;
      const pick = new Vector3();
      for (let n = 0; n < 60; n++) {
        const speed = 2.6 + 3.4 * rand();
        this.v.copy(p.dir).multiplyScalar(speed).add(this.w.set((rand() - 0.5) * (0.8 + n * 0.12), 1.1 + 2.0 * rand() + n * 0.03, (rand() - 0.5) * (0.8 + n * 0.12)));
        let least = 99;
        ways.forEach((all, j) => {
          const t = j * 0.07;
          this.x.copy(p.pivot).add(C).addScaledVector(this.v, t);
          this.x.y -= (G / 2) * t * t;
          for (const at of all) least = Math.min(least, this.x.distanceTo(at) - p.size);
        });
        if (least > best) {
          best = least;
          pick.copy(this.v);
        }
        if (best > 2.2) break;
      }
      this.fly[i].v.copy(pick);
      worst = Math.min(worst, best);
    }
    return worst;
  }

  /** Middle of a moon (relative to the ball) when it hangs. */
  moon(i: number, tall: number, time: number, out: Vector3) {
    const [x, y, z] = MOONS[tall][i];
    return out.set(x + 0.16 * Math.sin(time * 0.31 + i * 2.1), y + 0.18 * Math.sin(time * 0.43 + i * 1.3), z + 0.3 * Math.sin(time * 0.27 + i));
  }

  /** Seconds after being let go at which a moon that hangs h over the water touches it. */
  private touch(h: number) {
    return Math.sqrt((2 * Math.max(h, 0.05)) / G);
  }

  update(o: Act) {
    const { data, hits, speeds, v, w, x, q, r } = this;
    hits.length = speeds.length = 0;
    const set = (i: number, heat: number, scale: number, home: Vector3) => {
      const n = this.pieces.length * 4;
      data.set([x.x, x.y, x.z, scale], i * 4);
      data.set([q.x, q.y, q.z, q.w], n + i * 4);
      data.set([heat, home.x, home.y, home.z], n * 2 + i * 4);
    };
    const land = (px: number, pz: number, age: number, a: number, speed: number) => {
      hits.push({ x: px, z: pz, age, a, h: a * 0.62 * clamp(speed / 9, 0.2, 1.25) });
      speeds.push(speed);
    };
    const flying = o.burst > 0;
    // The melt loses its shell, hangs for a moment, and falls.
    const FREE = 0.42;
    const drop = Math.max(0, o.burst - FREE);
    this.heart.copy(o.C);
    const wet = this.touch(o.C.y - MOLTEN);
    if (drop > 0) {
      const into = drop - wet;
      const sp = G * wet;
      // The water takes its speed within two metres.
      this.heart.y = into < 0 ? o.C.y - (G / 2) * drop * drop : MOLTEN - (sp / 2.6) * (1 - Math.exp(-2.6 * into)) - 1.1 * into;
    }
    if (flying) land(o.C.x, o.C.z, drop - wet, 2.75, G * wet * 1.15);
    this.wet = drop - wet;

    for (let i = 0; i < this.plates; i++) {
      const p = this.pieces[i];
      v.copy(p.dir);
      const a = Math.acos(clamp(v.dot(o.flower), -1, 1));
      let rad = 0.012 * o.beat + o.apart * (0.75 + 0.5 * Math.abs(Math.sin(i * 2.7))) + o.push * (0.35 + 0.25 * Math.sin(i * 1.9));
      const k = ss(1.18, 0.86, a) * o.petals;
      r.identity();
      if (k > 0) {
        // Like a flower: away from its middle, outwards, and turned over.
        w.crossVectors(o.flower, v);
        if (w.lengthSq() < 0.004) w.set(Math.sin(i), Math.cos(i), 0.2).cross(v);
        w.normalize();
        const to = Math.max(a, 0.84 + 0.33 * a);
        r.setFromAxisAngle(w, (to - a) * k);
        v.applyQuaternion(r);
        rad += (1.75 - 1.15 * (a / 1.18)) * k;
        q.setFromAxisAngle(w, 0.62 * k * (1 - 0.35 * a));
        r.premultiply(q);
      }
      if (o.near > 0.001) {
        const d = w.copy(p.dir).multiplyScalar(SKIN).distanceToSquared(o.hand);
        rad += 0.22 * o.near * Math.exp(-d * 0.45);
      }
      // A moon on its way out pushes the plates aside.
      if (o.out > 0 && o.out < 1)
        for (let m = 0; m < 9; m++) {
          this.orbit(m, o, w);
          const l = w.length();
          if (l < 6.5) rad += 1.1 * Math.exp(-w.divideScalar(Math.max(l, 0.1)).distanceToSquared(p.dir) * 5) * Math.exp(-((l - 3.6) ** 2) * 0.35);
        }
      x.copy(v).multiplyScalar((SKIN + BACK) / 2 + rad).applyQuaternion(o.turn).add(o.C);
      q.copy(o.turn).multiply(r);
      let heat = 1;
      let scale = 1;
      if (flying) {
        const g = this.fly[i];
        const t = o.burst;
        const H = x.y;
        const vy = g.v.y;
        const when = (vy + Math.sqrt(vy * vy + 2 * G * H)) / G;
        const sp = G * when - vy;
        const [px, pz] = [x.x + g.v.x * when, x.z + g.v.z * when];
        const age = t - when;
        if (age < 0) {
          x.addScaledVector(g.v, t);
          x.y -= (G / 2) * t * t;
        } else x.set(px + g.v.x * 0.2 * (1 - Math.exp(-3 * age)), -(sp / 3) * (1 - Math.exp(-3 * age)) - 0.7 * age, pz + g.v.z * 0.2 * (1 - Math.exp(-3 * age)));
        r.setFromAxisAngle(g.axis, g.w * Math.min(t, when + 0.4) * ss(0, 0.5, t));
        q.premultiply(r);
        heat = 1 - 0.45 * ss(0.3, 2.2, t);
        if (x.y < -p.size - 1.5) scale = 0;
        land(px, pz, age, clamp(p.size * 0.72, 0.35, 1.7), sp);
      }
      set(i, heat, scale, p.pivot);
    }
    for (let m = 0; m < 9; m++) {
      const i = this.plates + m;
      this.orbit(m, o, w);
      const free = o.let - LET.indexOf(m) * APART;
      const out = o.out;
      x.copy(w);
      x.x += o.C.x;
      x.y += o.moonC;
      x.z += o.C.z;
      let scale = out > 0.001 ? lerp(0.72, 1, ss(0.1, 0.6, out)) : 0;
      // Each turns its name to the visitor, never quite still.
      const spin = (1 - ss(0.35, 0.97, out)) * (3 + (m % 3)) * (m % 2 ? 1 : -1);
      q.setFromAxisAngle(this.v.set(0.3 * Math.sin(m) * (1 - ss(0.5, 1, out)), 1, 0).normalize(), spin + Math.atan2(o.eye.x - w.x, o.eye.z - w.z) + 0.07 * Math.sin(o.time * 0.5 + m * 1.7));
      r.setFromAxisAngle(this.v.set(1, 0, 0), 0.07 * Math.sin(o.time * 0.4 + m));
      q.premultiply(r);
      if (free > 0 && out > 0.001) {
        const when = this.touch(x.y);
        const sp = G * when;
        const age = free - when;
        land(x.x, x.z, age, 1.12, sp);
        x.y = age < 0 ? x.y - (G / 2) * free * free : -(sp / 3) * (1 - Math.exp(-3 * age)) - 0.7 * age;
        r.setFromAxisAngle(this.v.set(Math.cos(m * 2.2), 0.2, Math.sin(m * 1.4)).normalize(), 1.3 * Math.min(free, when + 0.5) ** 2 * 0.6);
        q.premultiply(r);
        if (x.y < -3) scale = 0;
      }
      set(i, out > 0.001 ? 1 - 0.38 * ss(0.5, 1, out) : 0, scale, this.v.set(m * 5.3, m * 2.1, m * 3.7));
    }
    this.tex.needsUpdate = true;
    const { uBody, uHeat, uBeat, uHand, uTurnQ, uWob } = this.own;
    uBody.value.set(this.heart.x, this.heart.y, this.heart.z, flying ? lerp(SKIN, MOLTEN, ss(0, 0.6, o.burst)) : SKIN);
    uHeat.value = o.heat;
    uBeat.value = o.beat;
    uHand.value.set(o.hand.x, o.hand.y, o.hand.z, o.near);
    uTurnQ.value.set(o.turn.x, o.turn.y, o.turn.z, o.turn.w);
    const free = flying ? ss(0, 0.9, o.burst) : 0;
    uWob.value.set(MOLTEN, 0.03 + 0.20 * free, free * 0.13 * Math.sin(o.burst * 5.2), 0);
    this.core.position.copy(this.heart);
    this.core.updateMatrixWorld();
  }
  /** Seconds since the melt touched the sea. */
  wet = -1;

  /** A moon on its way from the melt to its place: out through the crust, and on in an arc round the ball. */
  private orbit(m: number, o: Act, out: Vector3) {
    this.moon(m, o.tall, o.time, out);
    const late = 0.07 * ((m * 5) % 9) * 0.55;
    const k = clamp((o.out - late) / (1 - 0.35));
    const e = k * k * (3 - 2 * k);
    const R = out.length();
    const a = Math.atan2(out.x, out.z) - 1.9 * (1 - e) * (m % 2 ? 1 : -0.8);
    const flat = Math.hypot(out.x, out.z);
    const s = lerp(1.3 / R, 1, e);
    return out.set(Math.sin(a) * flat * s, out.y * s, Math.cos(a) * flat * s);
  }

  dispose() {
    this.tex.dispose();
    this.mesh.geometry.dispose();
    this.core.geometry.dispose();
    for (const m of [this.mesh.material, this.core.material, this.far, this.farCore]) m.dispose();
  }
}
