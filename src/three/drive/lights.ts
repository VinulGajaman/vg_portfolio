/** The lanterns of the paper film come down and settle on the sea; others of their kind stand along the road. */
import { BoxGeometry, CylinderGeometry, type BufferGeometry, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Float32BufferAttribute, LatheGeometry, Mesh, NoBlending, ShaderMaterial, TorusGeometry, Vector2, Vector4, type IUniform } from "three";
import { AIRC } from "../paper/glsl";
import { CLEAR } from "../paper/flock";
import { GLOW, HUB, type Lamps } from "../paper/lamps";
import { sheet } from "../paper/shapes";
import { rng } from "../util";
import { NOISE } from "../glsl";
import { EMBER, RADIUS, STILL } from "./glsl";
import { EXITS, HEAD, LAMPS, PIER } from "./shore";
import { ADD, type U } from "./world";

/** Lanterns beside the road, both rows together; so many of them are behind the car. */
export const POSTS = 72;
export const BEHIND = 5;
/** Half the height of the paper of such a lantern. */
const TALL = 0.3;

/**
 * Thin paper round an open flame. p: place on the paper, foot -1 … top 1 and as wide as it is; e: the eye, there too; n: outwards.
 * What stands near the flame gets most of its light, the crown keeps only what the paper throws about; and the flame itself is seen through the sheet, as a soft spot that moves with the eye.
 */
export const BURNING = /* glsl */ `
vec3 burning(vec3 p,vec3 e,vec3 n,bool inside,float flick){ vec3 d=p-vec3(0.,-.84,0.); float q=dot(d,d); vec3 V=normalize(p-e); float E=(max(dot(d,n)/sqrt(q),0.)*.8+.2)/(q*.95+.17);
  float a=atan(p.x,p.z)*1.27324, fold=abs(fract(a+.5)-.5); float cr=sin(a*9.+sin(p.y*7.+a*3.)*1.7)*sin(p.y*15.+sin(a*5.)*2.); float sheet=(1.-.34*exp(-fold*fold*700.))*(1.+.09*cr)*(1.-.30*smoothstep(-.90,-1.,p.y));
  vec3 c=(vec3(1.,.305,.062)*E*.72+vec3(1.,.48,.19)*E*E*.12+vec3(1.,.165,.026)*.27)*sheet*(.66+.34*abs(dot(n,V)));
  vec3 g=vec3(0.,-.66,0.)-p; float s=dot(g,V), m=dot(g,g)-s*s; float spot=exp(-m*15.)*1.15+exp(-m*3.2)*.22; if(inside) c=c*1.5+vec3(1.,.44,.14)*.5*E; else c+=vec3(1.,.45,.16)*spot*sheet;
  return c*flick; }`;

export class Lights {
  readonly mesh: Mesh;
  /** Their light on the water. */
  readonly glints: Mesh;
  readonly stands: Mesh;
  /** x, y, z, and a number of its own. */
  readonly posts = Array.from({ length: POSTS }, () => new Vector4());
  /** How far each of them still is from its place, and how large it is there. */
  readonly away = Array.from({ length: POSTS }, () => new Vector4(0, 0, 0, 1));
  /** The same for the lanterns of the side road that the car takes; and the mesh for all the others. */
  readonly posts2 = Array.from({ length: LAMPS }, () => new Vector4(0, -90, 0, 0));
  readonly away2 = Array.from({ length: LAMPS }, () => new Vector4());
  readonly pier: Mesh;
  readonly others: Mesh;
  readonly u: U;

  constructor(paper: U, lamps: Lamps, own: U, low: boolean) {
    const count = low ? 760 : 1700;
    const r = rng(5);
    const base = sheet();
    const g = new InstancedBufferGeometry();
    for (const k of ["position", "aUv", "aLamp"]) g.setAttribute(k, base.getAttribute(k));
    g.setIndex(base.index);
    const iL = new Float32Array((count + 5) * 4);
    for (let i = 0; i < count * 4; i++) iL[i] = r();
    // The five in the middle of the last picture are the same kind of thing.
    for (let i = 0; i < 5; i++) iL.set([0.2 * i, 0.5, 0.5, i / 5], (count + i) * 4);
    const iN = Float32Array.from({ length: count + 5 }, (_, i) => i);
    const attrs: [string, InstancedBufferAttribute][] = [["iL", new InstancedBufferAttribute(iL, 4)], ["iN", new InstancedBufferAttribute(iN, 1)]];
    attrs.forEach(([k, a]) => g.setAttribute(k, a));
    g.instanceCount = count + 5;
    // The light of the paper film keeps its own names; lens, place and time are those of the drive.
    const { uUp, uGather, uFive, uDim } = (lamps.mesh.material as ShaderMaterial).uniforms;
    const u: U = (this.u = { ...paper, uEye: { value: null } as IUniform, uTime: own.uTime, uUp, uGather, uFive, uDim, uPier: own.uPier, uDrift: own.uDrift, uP: own.uP, uD: own.uD, uTip: own.uTip, uDawn: own.uDawn, uCalm: own.uCalm, uLand: own.uLand, uRing: own.uRing, uHub: own.uHub, uPush: own.uPush, uCar: own.uCar, uWave: own.uWave, uNear: own.uEye, uFiveTo: own.uFiveTo, uTurn: own.uTurn, uPaper: own.uPaper, tPaper: own.tPaper, uRes: own.uRes });
    u.uEye = own.uEyeP;
    // The spiral of the paper film: how tightly it is wound, how high it is for its width.
    const [B, E] = low ? ["3.1", "1.12"] : ["2.3", ".86"];
    const PLACE = /* glsl */ `
    attribute vec4 iL; attribute float iN; uniform vec3 uEye,uNear; uniform float uTime,uUp,uGather,uTip,uDawn,uCalm; uniform vec3 uLand; uniform vec4 uRing,uPush; uniform vec3 uHub; uniform mat4 uCar; uniform vec2 uTurn; uniform vec4 uKeep,uRead,uLamp,uPress,uFive[5],uFiveTo[5]; uniform mat4 uP; uniform float uDrift; ${CLEAR}${RADIUS}${PIER}
    /* Not where a road goes out into the sea. */
    vec2 beside(vec2 p){ vec2 k=pier(p); if(k.y>330.||k.y<-40.) return p; float x=(k.x<0.?-1.:1.)*max(17.-abs(k.x),0.)*smoothstep(-40.,-14.,k.y); return p+vec2(uPier.x,uPier.y)*x; }
    vec3 turned(vec3 v){ return vec3(v.x*uTurn.x+v.z*uTurn.y,v.y,v.z*uTurn.x-v.x*uTurn.y); }
    /* Where the paper film has left this lantern. */
    vec4 before(){ float t=uTime; float go=clamp(uUp*2.4-iL.w*1.5,0.,1.6); vec3 p=vec3((iL.x-.5)*250.,-4.+go*(26.+70.*iL.y)+1.2*sin(t*.5+iL.x*40.),mix(-862.,-1130.,iL.z)); p.x+=4.*sin(t*.22+iL.y*30.)+go*3.*sin(iL.z*40.);
      float j=step(.5,fract(iL.w*13.7))*3.14159, q=pow(iL.x,.62), rr=2.4+58.*q; float a=${low ? "3.1" : "2.3"}*log(rr)+j-t*.05-uGather*1.2; vec2 o=(vec2(iL.y,fract(iL.y*17.3))-.5)*(1.2+rr*.34); vec3 s=vec3(${HUB.x.toFixed(1)}+cos(a)*rr+o.x,${HUB.y.toFixed(1)}+sin(a)*rr*${low ? "1.12" : ".86"}+o.y,${HUB.z.toFixed(1)}+(iL.z-.5)*(4.+rr*.35));
      float e=clamp(uGather*1.7-iL.y*.7,0.,1.); e=e*e*(3.-2.*e); p=mix(p,s,e); vec3 d=p-uLamp.xyz; float dd=dot(d,d); p+=normalize(d+1e-3)*(2.5*uLamp.w+16.*uPress.z)*exp(-dd*.006)*(1.-smoothstep(0.,.1,uTip)); p=aside(clearOf(p,2.6),.8); float size=mix(.9+.9*iL.w,.55+.55*iL.w+rr*.012,e)*smoothstep(0.,.06,go)*hush(p); return vec4(p,size); }
    /* Nothing hangs in the lens, nor right between it and the car. */
    vec3 free1(vec3 p,float k,float big){ vec3 g=p-uNear; float l=length(g)+1e-3, m=2.2*k*big; p+=g/l*(sqrt(l*l+m*m)-l); vec3 a=(uCar*vec4(.03,.7,.6,1.)).xyz-uNear; float D=length(a); a/=D; g=p-uNear; float L=dot(g,a); vec3 e=g-a*L; l=length(e)+1e-3; m=1.9*k*smoothstep(0.,1.5,L)*smoothstep(D+1.5,D-1.5,L); return p+e/l*(sqrt(l*l+m*m)-l); }
    /* Place and size now. wet: it lies on the sea. */
    vec4 now(out float wet,out float seed){ wet=0.; seed=iL.w; if(iN>${count - 0.5}){ int i=int(iN-${count}.+.5); vec4 a=uFive[i], b=uFiveTo[i]; vec3 p=mix((uP*vec4(a.xyz,1.)).xyz,b.xyz,b.w>1.?b.w-2.:0.); if(b.w>2.) p=free1(p,b.w-2.,.8); return vec4(p,a.w*(b.w>1.?mix(1.,.62,b.w-2.):1.)*(1.-smoothstep(.45,.95,uDawn))); }
      vec4 a=before(); vec3 p=(uP*vec4(a.xyz,1.)).xyz; if(uTip<=0.) return a.w>=0.?vec4(p,a.w):vec4(p,0.); float t=uTime;
      /* The spiral comes undone: every lantern goes on along its arm, outwards, and leaves at the end of it. From there it sails down to the sea. The arms stay where they are, only their middle opens. */
      float j=step(.5,fract(iL.w*13.7)), R=60.4, go=max(uTip-iL.w*.12,0.)*34., r=2.4+58.*pow(iL.x,.62)+go, T=(r-R)/34., f=clamp(T,0.,1.); f=f*(.17+f*(1.21-.38*f)); float h1=1.-f, S=mix(1.,.45,smoothstep(0.,.95,uTip)); r=min(r,R);
      float an=${B}*log(r)+j*3.14159-t*.05-uGather*1.2+uRing.y; vec2 cs=vec2(cos(an),sin(an)), e2=vec2(1.,${E}); vec3 c=uHub+turned(vec3(cs*e2*r*S,0.));
      vec3 A1=c+turned(vec3((cs+${B}*vec2(-cs.y,cs.x))*e2,0.))*34.*(.5+.5*S), A3=uLand+turned(vec3((j-.5)*9.,0.,0.)); c=c*h1*h1*h1+A1*3.*h1*h1*f+(A3+vec3(0.,26.,0.))*3.*h1*f*f+A3*f*f*f;
      vec3 v=vec3((vec2(iL.y,fract(iL.y*17.3))-.5)*(1.2+r*.34),(iL.z-.5)*(4.+r*.35))*S*(1.+.9*smoothstep(.55,1.,f)); v+=vec3(sin(iL.y*70.+t*.31),sin(iL.x*90.+t*.27)*.8,cos(iL.z*60.+t*.23))*(5.+9.*iL.w*iL.w)*f*(1.-f)*2.; v.y*=1.-.8*f*f; float tw=f*3.4; v.xz=vec2(v.x*cos(tw)-v.z*sin(tw),v.x*sin(tw)+v.z*cos(tw)); vec3 s1=c+turned(v);
      float k=smoothstep(0.,.16,uTip); p=mix(p,s1,k); float size=mix(a.w,mix(.55+.55*iL.w+r*.012,.95+.6*iL.w,f),k);
      /* On the water it spreads to all sides; never over land. */
      bool air=fract(iL.w*23.1)<.46; vec3 q; vec2 h=vec2(iL.x,iL.z)+vec2(iL.y*.13,iL.w*.17); q.xz=uNear.xz+mod(fract(h)*${low ? "760." : "980."}-uNear.xz+${low ? "380." : "490."},${low ? "760." : "980."})-${low ? "380." : "490."}; q.xz+=vec2(sin(t*.07+iL.y*40.),cos(t*.06+iL.w*40.))*3.;
      float l=length(q.xz), co=coast(atan(-q.z,q.x)); q.xz*=1.+max(co+(air?62.:27.)-l,0.)*1.9/max(l,1.); float big=.75+.75*iL.w; q.y=big*.50+.16*sin(t*.9+iL.y*50.)+.10*sin(t*1.7+iL.x*50.); if(air) q.y=mix(17.+46.*iL.y*iL.y+1.6*sin(t*.35+iL.z*40.),q.y,uCalm);
      // Some lie down on the water, the others never touch it and stay in the air over the open sea, until the car sets off.
      float e=clamp((T-.86)/1.9,0.,1.); e=e*e*(3.-2.*e); p.xz=mix(p.xz,q.xz,e); p.y=mix(p.y,q.y,air?smoothstep(.0,.55,e):smoothstep(.0,.05,e)); l=length(p.xz); co=coast(atan(-p.z,p.x)); p.xz*=1.+max(co+25.-l,0.)*smoothstep(.0,.04,e)/max(l,1.); p.xz=beside(p.xz); size=mix(size,big*(air?1.15:1.)*(1.-smoothstep(.45,.95,uDawn)),e)*uDrift; wet=air?smoothstep(.9,1.,uCalm):smoothstep(.10,.5,e);
      return vec4(free1(p,k,1.),size); }`;
    this.mesh = new Mesh(g, new ShaderMaterial({
      uniforms: u, side: DoubleSide, blending: NoBlending,
      vertexShader: `attribute vec3 aLamp; attribute vec2 aUv; varying vec3 vP,vQ,vL,vE; varying float vF,vG,vM,vFar; uniform mat4 uD; uniform vec2 uWave; ${PLACE}
      void main(){ float w,k; vec4 a=now(w,k); bool five=iN>${count - 0.5}; vM=five?1.:0.; float t=uTime; float tilt=five?.07*sin(t*.9+iL.w*5.*2.1):mix(.14*sin(t*.8+iL.x*50.),.03*sin(t*1.3+k*50.),clamp(uTip*1.2-.2,0.,1.)); vec3 v=aLamp; v.xy=mat2(cos(tilt),-sin(tilt),sin(tilt),cos(tilt))*v.xy; v.xz=vec2(v.x*uTurn.x+v.z*uTurn.y,v.z*uTurn.x-v.x*uTurn.y);
        // Far away it never gets smaller than the picture can show; its light is spread out instead.
        float z=distance(a.xyz,uNear), size=max(a.w,z*.0024*smoothstep(.2,1.6,uTip)); vG=a.w/size; vFar=iN>${count - 0.5}?0.:smoothstep(50.,170.,z); vec3 p=a.xyz+v*size; vP=(uD*vec4(p,1.)).xyz; vL=aLamp/.62; vec3 w1=(uNear-a.xyz)/(size*.62); w1.xz=vec2(w1.x*uTurn.x-w1.z*uTurn.y,w1.z*uTurn.x+w1.x*uTurn.y); w1.xy=mat2(cos(tilt),sin(tilt),-sin(tilt),cos(tilt))*w1.xy; vE=w1; vQ=vec3(aLamp.y/.62,aUv.x,k); vF=five?.88+.12*sin(t*(5.+iL.w*5.)+iL.w*45.):.86+.14*sin(t*(5.+4.*iL.x)+iL.y*60.); float wv=(z-uWave.x)/34.; vF*=1.+1.3*uWave.y*exp(-wv*wv); gl_Position=a.w<.01?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: `varying vec3 vP,vQ,vL,vE; varying float vF,vG,vM,vFar; uniform float uDim,uTip; ${STILL}${AIRC}${GLOW}${BURNING}
      void main(){ vec3 V=vP-uEye; float t=length(V); V/=t; vec3 n=face(cross(dFdx(vP),dFdy(vP))); float on=smoothstep(.02,.38,uTip); vec3 c=lantern(vQ.x,vQ.y,gl_FrontFacing!=true,vF,n,V)*mix(mix(uDim,.8,vM),1.05,on);
        // Folded paper as long as it belongs to the film; the nearer the water, the more it is a real one.
        float real=smoothstep(.10,.80,uTip); if(real>0.) c=mix(c,burning(vL,vE,normalize(vec3(vL.x,vL.y*.55-.05,vL.z)),gl_FrontFacing!=true,vF)*.86,real);
        vec3 a=airy(c,V,t*.35); c=mix(c,vec3(1.25,.43,.11)*vF,vFar*.8); c=mix(a,c,on)*vG*(1.+.20*smoothstep(.0,.6,uTip)*smoothstep(5.2,3.4,uTip));
        // Behind the hills of paper as long as they are there.
        float P=0.; if(uPaper>.001){ vec4 h=texture2D(tPaper,gl_FragCoord.xy/uRes); P=still(h.a); c=mix(c,h.rgb,smoothstep(0.,.8,P)*smoothstep(0.,.6,t-h.a)); }
        gl_FragColor=vec4(c,.5+(t-.5)*(1.-P)*(1.-P)*(1.-P)*(1.-P)); }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;

    const q = new InstancedBufferGeometry();
    q.setAttribute("position", new Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
    q.setIndex([0, 1, 2, 2, 1, 3]);
    attrs.forEach(([k, a]) => q.setAttribute(k, a));
    q.instanceCount = count;
    this.glints = new Mesh(q, new ShaderMaterial({
      uniforms: u, side: DoubleSide, ...ADD,
      vertexShader: `varying vec2 vV; varying vec3 vW; varying float vK; ${PLACE}
      void main(){ float w,k; vec4 a=now(w,k); vec2 d=uNear.xz-a.xz; float D=length(d); d/=max(D,.01); float L=min(D*.46,a.w*26.), wide=a.w*(.46+.0016*D)+D*.0010; vec2 s=vec2(-d.y,d.x); vec3 p=vec3(a.x,.10+D*.0011,a.z); p.xz+=d*L*position.y+s*position.x*wide; vV=vec2(position.x,position.y); vW=vec3(p.xz,D); vK=w*(.75+.25*sin(uTime*5.+k*60.))*smoothstep(520.,300.,D)*a.w/wide; gl_Position=w<.01||a.w<.03?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: `varying vec2 vV; varying vec3 vW; varying float vK; uniform sampler2D tW; uniform float uTime;
      // At its rim a thin strip is reckoned beyond its own edge: there nothing may grow without end.
      void main(){ vec2 vU=clamp(vV,vec2(-1.,0.),vec2(1.)); vec2 s=texture2D(tW,vW.xy/22.).xy+texture2D(tW,vW.yx/59.+.3).yx; float x=vU.x+s.x*2.4*(.25+vU.y); float near=exp(-vU.y*9.)*1.5+exp(-vU.y*3.2)*.55; float br=smoothstep(-.10,.28,.12+s.y*1.7+.16*exp(-vU.y*6.)); gl_FragColor=vec4(vec3(1.,.30,.065)*vK*near*br*exp(-x*x*3.6)*smoothstep(1.,.6,abs(vU.x))*smoothstep(1.,.75,vU.y)*.95,0.); }`,
    }));
    this.glints.frustumCulled = false;
    this.glints.renderOrder = 3;
    u.tW = own.tW;

    // The lights of the road are the same lanterns: they leave the stream, come over and settle, on the wall and on iron posts along the rock.
    const b = new InstancedBufferGeometry();
    // 0 wire, 1 paper, 2 what they stand on, 3 the flame.
    const part = (g: BufferGeometry, kind: number) => {
      const o = g.index ? g.toNonIndexed() : g;
      return { p: Array.from(o.getAttribute("position").array), n: Array.from(o.getAttribute("normal").array), k: new Array(o.getAttribute("position").count).fill(kind) as number[] };
    };
    const tube = (r0: number, r1: number, y0: number, y1: number, kind: number) => part(new CylinderGeometry(r1, r0, y1 - y0, low ? 8 : 16).translate(0, (y0 + y1) / 2, 0), kind);
    // The paper: narrow at the foot, full above, closed with a soft crown, drawn in a little along its eight folds.
    const side = [[0.152, -1], [0.17, -0.74], [0.19, -0.42], [0.207, -0.08], [0.215, 0.24], [0.21, 0.5], [0.192, 0.71], [0.158, 0.87], [0.1, 0.965], [0.045, 0.995], [0.001, 1]].filter((_, i) => !low || i % 2 === 0);
    const paper1 = new LatheGeometry(side.map(([r, y]) => new Vector2(r, y * TALL)), low ? 16 : 40);
    const at = paper1.getAttribute("position");
    for (let i = 0; i < at.count; i++) {
      const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
      const a = Math.atan2(x, z);
      const r = 1 - 0.045 * Math.cos(a * 4) ** 8 * Math.min(1, 1.2 - y / TALL) + 0.012 * Math.sin(a * 13 + y * 20);
      at.setXYZ(i, x * r, y + (y / TALL > 0.8 ? 0.012 * Math.cos(a * 4) * Math.hypot(x, z) * 5 : 0), z * r);
    }
    paper1.computeVertexNormals();
    const flame = new LatheGeometry([[0.004, -0.262], [0.019, -0.25], [0.025, -0.228], [0.019, -0.195], [0.009, -0.16], [0.001, -0.13]].map(([r, y]) => new Vector2(r, y)), 8);
    const all = [
      part(paper1, 1), part(flame, 3), part(new TorusGeometry(0.152, 0.005, 5, low ? 14 : 28).rotateX(Math.PI / 2).translate(0, -TALL, 0), 0),
      part(new BoxGeometry(0.3, 0.004, 0.004).translate(0, -TALL, 0), 0), part(new BoxGeometry(0.004, 0.004, 0.3).translate(0, -TALL, 0), 0), tube(0.03, 0.034, -TALL, -0.266, 0),
      tube(0.17, 0.175, -TALL - 0.022, -TALL - 0.004, 2), tube(0.045, 0.034, -1.1, -TALL - 0.022, 2),
    ];
    b.setAttribute("position", new Float32BufferAttribute(all.flatMap((o) => o.p), 3));
    b.setAttribute("normal", new Float32BufferAttribute(all.flatMap((o) => o.n), 3));
    b.setAttribute("aKind", new Float32BufferAttribute(all.flatMap((o) => o.k), 1));
    b.setAttribute("iN", new InstancedBufferAttribute(Float32Array.from({ length: POSTS }, (_, i) => i), 1));
    b.instanceCount = POSTS;
    // fixed: they stand where they are, along the side roads.
    const make = (geometry: BufferGeometry, posts: Vector4[], away: Vector4[], fixed: boolean) => new Mesh(geometry, new ShaderMaterial({
      uniforms: { ...own, uPost: { value: posts }, uAway: { value: away } }, blending: NoBlending, side: DoubleSide,
      vertexShader: `attribute float iN,aKind; varying vec3 vP,vN,vL,vE; varying float vK,vOn,vThin,vF; ${fixed ? "attribute vec4 iPost; uniform float uTaken,uRow;" : `uniform vec4 uPost[${posts.length}],uAway[${posts.length}];`} uniform vec3 uEye,uVel; uniform float uTime,uOpen;
      void main(){ ${fixed ? "vec4 b=vec4(iPost.xyz,uRow), o=vec4(0.,0.,0.,abs(iPost.w-uTaken)<.5?0.:1.);" : `int i=int(iN+.5)${posts.length === POSTS ? "" : `-${POSTS}`}; vec4 b=uPost[i], o=uAway[i];`} vec3 v=position; bool stays=aKind>1.5&&aKind<2.5; if(iN<${POSTS / 2}.-.5||iN>${POSTS}.-.5) v.y=max(v.y,-${(TALL + 0.024).toFixed(3)}); vec3 c=b.xyz+vec3(0.,.018,0.);
        float seed=fract(b.x*.37+b.z*.61), t=uTime; vF=.94+.06*sin(t*(5.+seed*4.)+seed*40.)*sin(t*2.3+seed*20.);
        vec3 n=normal; vec2 cs=vec2(1.,0.); if(!stays){ c+=o.xyz; float free=clamp(length(o.xyz)*.35,0.,1.), a=free*(.13*sin(t*1.1+seed*30.)+.05*sin(t*2.7+seed*9.)); cs=vec2(cos(a),sin(a)); v*=o.w; v.xy=vec2(v.x*cs.x-v.y*cs.y,v.x*cs.y+v.y*cs.x); n.xy=vec2(n.x*cs.x-n.y*cs.y,n.x*cs.y+n.y*cs.x); }
        float z=distance(c,uEye), wide=max(1.,z*.0046/max(o.w,.3)); v.xz*=wide; vThin=1./wide; vec3 e=(uEye-c)/(max(o.w,.01)*${TALL}); e.xy=vec2(e.x*cs.x+e.y*cs.y,e.y*cs.x-e.x*cs.y); vE=e; vL=position/${TALL};
        // While the shutter is open it is drawn out along the road, so that it glides by instead of jumping from place to place.
        vec3 go=uVel*uOpen; float l=length(go)*step(z,70.); if(l>.02&&!stays){ v+=go*.5*clamp(dot(n,go)/l*3.,-1.,1.); vThin/=1.+l*1.1; }
        vP=c+v; vN=n; vK=aKind; vOn=b.w; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); if((!stays||iN>${POSTS}.-.5)&&o.w<.01) gl_Position=vec4(2.,2.,2.,1.); }`,
      fragmentShader: `varying vec3 vP,vN,vL,vE; varying float vK,vOn,vThin,vF; uniform vec3 uHaze,uEye; ${NOISE}${BURNING}
      void main(){ vec3 V=vP-uEye; float t=length(V); V/=t; vec3 N=normalize(vN); if(dot(N,V)>0.) N=-N; float cs=max(dot(-V,N),0.); vec3 c;
        if(vK>2.5) c=mix(vec3(1.,.34,.07)*5.,vec3(1.,.74,.46)*13.,smoothstep(-.50,-.72,vL.y))*vF;
        else if(vK>.5&&vK<1.5){ float a=atan(vL.x,vL.z); float near=smoothstep(14.,3.,t); vec3 n=normalize(vec3(vL.x,vL.y*.55-.05,vL.z));
          // Long fibres in the paper, and small creases where it was folded.
          float fib=1.; if(near>0.){ fib+=((vn(vec2(a*34.,vL.y*7.))-.5)*.16+(vn(vec2(a*9.+vL.y*6.,vL.y*30.))-.5)*.14+(vn(vec2(a*90.,vL.y*60.))-.5)*.10)*near; }
          c=burning(vL,vE,n,gl_FrontFacing!=true,vF)*fib*max(1.,vOn)*mix(1.,1.7,smoothstep(25.,110.,t))*(.35+.65*vThin)+uHaze*.10*(.4+pow(1.-cs,3.)); }
        else c=vec3(.055,.044,.040)*(uHaze*1.6)+uHaze*.5*pow(1.-cs,4.)+${EMBER}*vOn*.12*exp(-max(-vL.y-1.05,0.)*1.6)*(N.y>.5?2.:1.);
        gl_FragColor=vec4(c,t); }`,
    }));
    this.stands = make(b, this.posts, this.away, false);
    // Those of the pier, and those of all the other side roads.
    const more = (n: number) => {
      const o = new InstancedBufferGeometry();
      for (const k of ["position", "normal", "aKind"]) o.setAttribute(k, b.getAttribute(k));
      o.setAttribute("iN", new InstancedBufferAttribute(Float32Array.from({ length: n }, (_, i) => POSTS + (n > LAMPS ? 0 : i)), 1));
      o.instanceCount = n;
      return o;
    };
    this.pier = make(more(LAMPS), this.posts2, this.away2, false);
    const spots = EXITS.flatMap((e, i) => e.lamps.filter((l) => l.z > HEAD && e.height(l.z) > 0).map((l) => {
      const p = l.clone().setY(l.y + e.height(l.z)).applyMatrix4(e.out);
      return [p.x, p.y, p.z, i];
    }));
    const g3 = more(spots.length);
    g3.setAttribute("iPost", new InstancedBufferAttribute(new Float32Array(spots.flat()), 4));
    this.others = make(g3, [], [], true);
    for (const o of [this.stands, this.pier, this.others]) o.frustumCulled = false;
    this.pier.visible = this.others.visible = false;
  }
}
