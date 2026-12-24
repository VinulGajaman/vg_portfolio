/** The lanterns of the paper film come down and settle on the sea; others of their kind stand along the road. */
import { CylinderGeometry, type BufferGeometry, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Float32BufferAttribute, Mesh, NoBlending, ShaderMaterial, Vector4, type IUniform } from "three";
import { AIRC } from "../paper/glsl";
import { CLEAR } from "../paper/flock";
import { GLOW, HUB, type Lamps } from "../paper/lamps";
import { sheet } from "../paper/shapes";
import { rng } from "../util";
import { EMBER, RADIUS, STILL } from "./glsl";
import { ADD, type U } from "./world";

/** Lanterns beside the road, both rows together; so many of them are behind the car. */
export const POSTS = 72;
export const BEHIND = 5;
/** Half the height of the paper of such a lantern. */
const TALL = 0.24;

export class Lights {
  readonly mesh: Mesh;
  /** Their light on the water. */
  readonly glints: Mesh;
  readonly stands: Mesh;
  /** x, y, z, and a number of its own. */
  readonly posts = Array.from({ length: POSTS }, () => new Vector4());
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
    const u: U = (this.u = { ...paper, uEye: { value: null } as IUniform, uTime: own.uTime, uUp, uGather, uFive, uDim, uP: own.uP, uD: own.uD, uTip: own.uTip, uDawn: own.uDawn, uCalm: own.uCalm, uLand: own.uLand, uRing: own.uRing, uHub: own.uHub, uPush: own.uPush, uCar: own.uCar, uWave: own.uWave, uNear: own.uEye, uFiveTo: own.uFiveTo, uTurn: own.uTurn, uPaper: own.uPaper, tPaper: own.tPaper, uRes: own.uRes });
    u.uEye = own.uEyeP;
    // The spiral of the paper film: how tightly it is wound, how high it is for its width.
    const [B, E] = low ? ["3.1", "1.12"] : ["2.3", ".86"];
    const PLACE = /* glsl */ `
    attribute vec4 iL; attribute float iN; uniform vec3 uEye,uNear; uniform float uTime,uUp,uGather,uTip,uDawn,uCalm; uniform vec3 uLand; uniform vec4 uRing,uPush; uniform vec3 uHub; uniform mat4 uCar; uniform vec2 uTurn; uniform vec4 uKeep,uRead,uLamp,uPress,uFive[5],uFiveTo[5]; uniform mat4 uP; ${CLEAR}${RADIUS}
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
      float e=clamp((T-.86)/1.9,0.,1.); e=e*e*(3.-2.*e); p.xz=mix(p.xz,q.xz,e); p.y=mix(p.y,q.y,air?smoothstep(.0,.55,e):smoothstep(.0,.05,e)); l=length(p.xz); co=coast(atan(-p.z,p.x)); p.xz*=1.+max(co+25.-l,0.)*smoothstep(.0,.04,e)/max(l,1.); size=mix(size,big*(air?1.15:1.)*(1.-smoothstep(.45,.95,uDawn)),e); wet=air?smoothstep(.9,1.,uCalm):smoothstep(.10,.5,e);
      return vec4(free1(p,k,1.),size); }`;
    this.mesh = new Mesh(g, new ShaderMaterial({
      uniforms: u, side: DoubleSide, blending: NoBlending,
      vertexShader: `attribute vec3 aLamp; attribute vec2 aUv; varying vec3 vP,vQ; varying float vF,vG,vM,vFar; uniform mat4 uD; uniform vec2 uWave; ${PLACE}
      void main(){ float w,k; vec4 a=now(w,k); bool five=iN>${count - 0.5}; vM=five?1.:0.; float t=uTime; float tilt=five?.07*sin(t*.9+iL.w*5.*2.1):mix(.14*sin(t*.8+iL.x*50.),.03*sin(t*1.3+k*50.),clamp(uTip*1.2-.2,0.,1.)); vec3 v=aLamp; v.xy=mat2(cos(tilt),-sin(tilt),sin(tilt),cos(tilt))*v.xy; v.xz=vec2(v.x*uTurn.x+v.z*uTurn.y,v.z*uTurn.x-v.x*uTurn.y);
        // Far away it never gets smaller than the picture can show; its light is spread out instead.
        float z=distance(a.xyz,uNear), size=max(a.w,z*.0024*smoothstep(.2,1.6,uTip)); vG=a.w/size; vFar=iN>${count - 0.5}?0.:smoothstep(50.,170.,z); vec3 p=a.xyz+v*size; vP=(uD*vec4(p,1.)).xyz; vQ=vec3(aLamp.y/.62,aUv.x,k); vF=five?.88+.12*sin(t*(5.+iL.w*5.)+iL.w*45.):.86+.14*sin(t*(5.+4.*iL.x)+iL.y*60.); float wv=(z-uWave.x)/34.; vF*=1.+1.3*uWave.y*exp(-wv*wv); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: `varying vec3 vP,vQ; varying float vF,vG,vM,vFar; uniform float uDim,uTip; ${STILL}${AIRC}${GLOW}
      void main(){ vec3 V=vP-uEye; float t=length(V); V/=t; vec3 n=face(cross(dFdx(vP),dFdy(vP))); float on=smoothstep(.02,.38,uTip); vec3 c=lantern(vQ.x,vQ.y,gl_FrontFacing!=true,vF,n,V)*mix(mix(uDim,.8,vM),1.05,on);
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
      vertexShader: `varying vec2 vU; varying vec3 vW; varying float vK; ${PLACE}
      void main(){ float w,k; vec4 a=now(w,k); vec2 d=uNear.xz-a.xz; float D=length(d); d/=max(D,.01); float L=min(D*.46,a.w*26.), wide=a.w*(.46+.0016*D)+D*.0010; vec2 s=vec2(-d.y,d.x); vec3 p=vec3(a.x,.10+D*.0011,a.z); p.xz+=d*L*position.y+s*position.x*wide; vU=vec2(position.x,position.y); vW=vec3(p.xz,D); vK=w*(.75+.25*sin(uTime*5.+k*60.))*smoothstep(520.,300.,D)*a.w/wide; gl_Position=w<.01?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: `varying vec2 vU; varying vec3 vW; varying float vK; uniform sampler2D tW; uniform float uTime;
      void main(){ vec2 s=texture2D(tW,vW.xy/22.).xy+texture2D(tW,vW.yx/59.+.3).yx; float x=vU.x+s.x*2.4*(.25+vU.y); float near=exp(-vU.y*9.)*1.5+exp(-vU.y*3.2)*.55; float br=smoothstep(-.10,.28,.12+s.y*1.7+.16*exp(-vU.y*6.)); gl_FragColor=vec4(vec3(1.,.30,.065)*vK*near*br*exp(-x*x*3.6)*smoothstep(1.,.6,abs(vU.x))*smoothstep(1.,.75,vU.y)*.95,0.); }`,
    }));
    this.glints.frustumCulled = false;
    this.glints.renderOrder = 3;
    u.tW = own.tW;

    // The lights of the road are paper lanterns too, the kind the film is full of. These stand still: on top of the wall, and on iron posts along the rock.
    const b = new InstancedBufferGeometry();
    const part = (g: BufferGeometry, kind: number) => ({ p: Array.from(g.getAttribute("position").array), n: Array.from(g.getAttribute("normal").array), k: new Array(g.getAttribute("position").count).fill(kind) as number[] });
    const tube = (r0: number, r1: number, y0: number, y1: number) => part(new CylinderGeometry(r1, r0, y1 - y0, low ? 8 : 16).translate(0, (y0 + y1) / 2, 0).toNonIndexed(), 0);
    // The paper: a belly, drawn in a little between its eight ribs.
    const paper1 = new CylinderGeometry(1, 1, TALL * 2, low ? 16 : 32, low ? 6 : 10, true);
    const at = paper1.getAttribute("position");
    for (let i = 0; i < at.count; i++) {
      const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
      const r = 0.215 * Math.sqrt(1 - 0.62 * (y / TALL) ** 2) * (1 - 0.035 * Math.sin(Math.atan2(x, z) * 4) ** 2);
      at.setXYZ(i, x * r, y, z * r);
    }
    paper1.computeVertexNormals();
    const all = [part(paper1.toNonIndexed(), 1), tube(0.15, 0.15, -0.3, -0.275), tube(0.135, 0.14, -0.275, -TALL + 0.004), tube(0.14, 0.135, TALL - 0.004, TALL + 0.022), tube(0.07, 0.05, TALL + 0.022, TALL + 0.05), tube(0.045, 0.036, -1.1, -0.3)];
    b.setAttribute("position", new Float32BufferAttribute(all.flatMap((o) => o.p), 3));
    b.setAttribute("normal", new Float32BufferAttribute(all.flatMap((o) => o.n), 3));
    b.setAttribute("aGlass", new Float32BufferAttribute(all.flatMap((o) => o.k), 1));
    b.setAttribute("iN", new InstancedBufferAttribute(Float32Array.from({ length: POSTS }, (_, i) => i), 1));
    b.instanceCount = POSTS;
    this.stands = new Mesh(b, new ShaderMaterial({
      uniforms: { ...own, uPost: { value: this.posts } }, blending: NoBlending,
      vertexShader: `attribute float iN,aGlass; varying vec3 vP,vN,vL; varying float vG,vOn,vThin,vF; uniform vec4 uPost[${POSTS}]; uniform vec3 uEye; uniform float uTime; void main(){ vec4 b=uPost[int(iN+.5)]; vec3 v=position; if(iN<${POSTS / 2}.-.5) v.y=max(v.y,-.31); float z=distance(b.xyz,uEye), wide=max(1.,z*.0046); vL=v; v.xz*=wide; vThin=1./wide; vP=b.xyz+v; vN=normal; vG=aGlass; vOn=b.w; vF=.93+.07*sin(uTime*(5.+fract(b.x*.37)*4.)+b.z)*sin(uTime*2.3+b.x); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      fragmentShader: `varying vec3 vP,vN,vL; varying float vG,vOn,vThin,vF; uniform vec3 uHaze,uEye; ${GLOW}
      void main(){ vec3 V=vP-uEye; float t=length(V); V/=t; vec3 N=normalize(vN); float cs=max(dot(-V,N),0.); vec3 c;
        if(vG>.5){ // The flame stands low inside; its light comes through the paper where one looks straight at it.
          float h=vL.y/${TALL}, a=atan(vL.x,vL.z)/6.2832+.5; vec3 lit1=lantern(h,a,false,vF,N,V); float core=exp(-pow((h+.42)/.42,2.)); lit1+=vec3(1.,.45,.13)*.8*core*cs*cs*vF; lit1*=.93+.07*smoothstep(.10,.22,abs(fract(h*5.)-.5)); lit1*=mix(1.,1.5,smoothstep(25.,110.,t))*(.4+.6*vThin);
          c=mix(vec3(.30,.10,.05)*(uHaze+.05)*(.5+.5*cs),lit1,clamp(vOn,0.,1.6)); }
        else c=vec3(.055,.040,.032)*(uHaze*1.6)+uHaze*.5*pow(1.-cs,4.)+${EMBER}*vOn*.10*exp(-max(-vL.y-.26,0.)*5.)*(N.y>.5?2.:1.);
        gl_FragColor=vec4(c,t); }`,
    }));
    this.stands.frustumCulled = false;
  }
}
