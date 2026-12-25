/** The hall and everything in it: one mesh. The light of six groups of lamps lies ready in every corner; here they are only turned up and down. */
import { BoxGeometry, BufferAttribute, BufferGeometry, CustomBlending, DoubleSide, FrontSide, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, NoBlending, PlaneGeometry, ShaderMaterial, SrcColorFactor, Vector3, Vector4, ZeroFactor, OneFactor, type Texture } from "three";
import { TRACE } from "../cinema/trace";
import { COMMON } from "../drive/glsl";
import { ADD, type U } from "../drive/world";
import { SKY4, YEAR } from "../seasons/year";
import { f, rng } from "../util";
import { MIRRORED, SHADED } from "./mirror";
import { BIRD, FLOOR, HALL, PLACE, ROUND, SPACE, WALL, WATER } from "./space";

export type HallModel = { mesh: BufferGeometry; min: number[]; size: number[]; top: number[]; lamps: number[][]; lenses: number[][] };

export async function loadHall(file: Promise<Response>, rest: () => Promise<void>): Promise<HallModel> {
  const r = await file;
  if (!r.ok || !r.body) throw new Error(`studio: ${r.status}`);
  const b = await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const n = new DataView(b).getUint32(0, true);
  const h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))) as { v: number; i: number; min: number[]; size: number[]; top: number[]; lamps: number[][]; lenses: number[][] };
  const raw = new Uint8Array(b, 4 + n);
  const { v } = h;
  let o = 0;
  await rest();
  const pos = new Uint16Array(v * 4);
  for (let k = 0; k < 3; k++, o += v * 2) for (let i = 0, p = 0; i < v; i++) pos[i * 4 + k] = p += raw[o + i] | (raw[o + v + i] << 8);
  // What it is made of, and which lamp it is.
  for (let i = 0; i < v; i++) pos[i * 4 + 3] = raw[o + i] | (raw[o + v + i] << 8);
  o += v * 2;
  const nor = new Int8Array(v * 4);
  for (let k = 0; k < 3; k++, o += v) for (let i = 0; i < v; i++) nor[i * 4 + k] = raw[o + i];
  const [la, lb] = [new Uint8Array(v * 4), new Uint8Array(v * 4)];
  for (let k = 0; k < 6; k++, o += v) for (let i = 0; i < v; i++) (k < 3 ? la : lb)[i * 4 + (k % 3)] = raw[o + i];
  await rest();
  const index = v < 65536 ? new Uint16Array(h.i) : new Uint32Array(h.i);
  for (let i = 0, p = 0; i < h.i; i++) {
    const z = (raw[o + i] | (raw[o + h.i + i] << 8) | (raw[o + h.i * 2 + i] << 16) | (raw[o + h.i * 3 + i] << 24)) >>> 0;
    index[i] = p += (z >>> 1) ^ -(z & 1);
  }
  const mesh = new BufferGeometry();
  mesh.setAttribute("aP", new BufferAttribute(pos, 4, true));
  mesh.setAttribute("aN", new BufferAttribute(nor, 4, true));
  mesh.setAttribute("aA", new BufferAttribute(la, 4, true));
  mesh.setAttribute("aB", new BufferAttribute(lb, 4, true));
  mesh.setIndex(new BufferAttribute(index, 1));
  return { mesh, min: h.min, size: h.size, top: h.top, lamps: h.lamps, lenses: h.lenses };
}

/** Colours of the lamps: silk, the lamps with lenses, the round one, the glow along the walls. */
const SILK = "vec3(1.,.775,.585)";
const KEY = "vec3(1.,.73,.50)";
const RED = "vec3(1.,.225,.040)";
const WASH = "vec3(1.,.30,.075)";

/** How bright each group burns, and what the hand's lamp does. uOnA: wall, silk near, silk far. uOnB: round, lenses, glow along the walls. uSilk: how far the silk lamps have come on, how far they have gone out, how much brighter. */
const LAMPS = /* glsl */ `
uniform vec3 uOnA,uOnB,uTopA,uTopB,uWallC; uniform vec4 uSilk,uSpot,uSpotD; uniform vec3 uRoundAt;
/* k: which lamp, 0 … 1; the farthest first. */
float burns(float k){ return clamp((uSilk.x*1.25-k)*4.,0.,1.)*(1.-clamp((uSilk.y*1.25-k)*4.,0.,1.))*(1.+uSilk.z*exp(-pow((k-uSilk.w)*3.,2.))); }
vec3 baked(vec3 a,vec3 b){ a*=a*uTopA; b*=b*uTopB; return uWallC*a.r*uOnA.x+${SILK}*(a.g*uOnA.y+a.b*uOnA.z)*2.3+${RED}*b.r*uOnB.x+${KEY}*b.g*uOnB.y*2.2+${WASH}*b.b*uOnB.z; }
/* The same on a face with relief: n is how the whole face lies, m how it lies right here. Every group of lamps has its side to shine from. */
float relief(vec3 n,vec3 m,vec3 l){ return clamp((dot(m,l)+.35)/max(dot(n,l)+.35,.22),0.,2.6); }
vec3 baked2(vec3 a,vec3 b,vec3 p,vec3 n,vec3 m){ a*=a*uTopA; b*=b*uTopB; vec3 up=normalize(vec3(0.,1.,.25)); return uWallC*a.r*uOnA.x*relief(n,m,normalize(vec3(0.,4.,-14.)-p))+${SILK}*(a.g*uOnA.y+a.b*uOnA.z)*2.3*relief(n,m,up)+${RED}*b.r*uOnB.x*relief(n,m,normalize(uRoundAt-p))+${KEY}*b.g*uOnB.y*2.2*relief(n,m,normalize(vec3(12.,1.,53.)-p))+${WASH}*b.b*uOnB.z*relief(n,m,vec3(0.,-1.,0.)); }
/* A lamp with a lens throws a round pool: hot in the middle, a long soft edge, a trace of the rings of its glass. x: 0 the middle … 1 the edge. */
float pool(float x){ return (.50*exp(-x*x*5.)+.50*smoothstep(1.,.62,x))*(1.+.05*sin(x*34.)*smoothstep(1.,.5,x)); }
/* The lamp that follows the hand. V: from the lens, rough: how dull what it falls on. n.x above 5: the air. */
vec3 hand1(vec3 p,vec3 n){ if(uSpot.w<.002) return vec3(0.); vec3 l=uSpot.xyz-p; float q=dot(l,l); l/=sqrt(q); float c=dot(-l,uSpotD.xyz), x=sqrt(max(1.-c*c,0.))/max(c,.01)/uSpotD.w; return ${KEY}*uSpot.w*pool(x)*max(dot(l,n),0.)*2600./(q+60.); }
vec3 shine(vec3 p,vec3 n,vec3 V,float rough){ if(uSpot.w<.002) return vec3(0.); vec3 l=uSpot.xyz-p; float q=dot(l,l); l/=sqrt(q); float c=dot(-l,uSpotD.xyz), x=sqrt(max(1.-c*c,0.))/max(c,.01)/uSpotD.w; if(x>1.) return vec3(0.); vec3 h=normalize(l-V); float a=rough*rough+.003, k=max(dot(n,h),0.); k=k*k*(a*a-1.)+1.; return ${KEY}*uSpot.w*pool(x)*max(dot(l,n),0.)*(2600./(q+60.))*min(a*a/(3.1416*k*k),60.)*.06; }
/* What a polished thing sees in direction r: the wall, the rows of silk, the round lamp. rough: how soft. */
vec3 seen1(vec3 p,vec3 r,float rough){ vec3 c=vec3(.040,.027,.020)*(uOnA.y+uOnA.z)*smoothstep(1.,.05,abs(r.y))+uWallC*.010*uOnA.x; float t=onwall(p,r,0.); float w=0.; if(t>0.){ vec3 q=p+r*t; float e=.3+rough*t*.5; w=smoothstep(0.,e,q.y-(${f(FLOOR)})+e*.5)*smoothstep(0.,e,${f(WALL.top)}-q.y); vec3 g=normalize(q-uSeat); float h=g.y; c=mix(c,uWallC*(.55+.75*exp(-abs(h-.03)*5.))*uOnA.x*1.05,w); vec2 s=vec2(q.x+11.5,q.y-3.2); c+=${RED}*uOnA.x*2.2*exp(-dot(s,s)/(26.+rough*t*9.)); }
  if(r.y>.02){ float k=(13.7-p.y)/r.y; if(k>0.){ vec3 q=p+r*k; float gx=clamp(floor((q.x+36.)/12.),0.,5.)*12.-30., gz=q.z<36.5?29.5:q.z<50.75?43.5:q.z<65.?58.:72.; vec2 d=vec2(q.x-gx,q.z-gz); float s=1.3+rough*k*.55, up=.25+abs(r.y); d.y*=mix(.55,1.,up); float id=clamp((gz-29.5)/42.5*170.+abs(gx)*1.2,0.,220.)/255.; c+=${SILK}*burns(id)*2.0*exp(-dot(d,d)/(s*s))*min(1.,1.7/(s*s)+.12); } }
  if(uOnB.x>.002){ float k=(uRoundAt.z-p.z)/min(r.z,-1e-3); if(k>0.){ vec2 d=(p+r*k-uRoundAt).xy; float s=${f(ROUND.r)}+rough*k*.35; c+=${RED}*uOnB.x*2.6*smoothstep(s*1.15,s*.55,length(d)); } } return c; }
/* What hangs from the roof swings: a row of silk, the bird. */
vec3 hang(vec3 p){ if(p.y<5.||p.y>17.95) return p; vec3 o=vec3(0.,17.95,0.); float a=0.; if(p.x>8.&&p.x<14.&&p.z>51.&&p.z<58.6){ o.xz=vec2(${f(BIRD.x)},${f(BIRD.z)}); a=.028; } else { float gx=clamp(floor((p.x+36.)/12.),0.,5.)*12.-30., gz=p.z<36.5?29.5:p.z<50.75?43.5:p.z<65.?58.:72.; if(max(abs(p.x-gx),abs(p.z-gz))>1.35||p.y<12.4) return p; o.xz=vec2(gx,gz); a=.012; }
  float w=a*(1.+uSway*5.), t=uTime*1.35; vec3 q=p-o; float s1=w*sin(t+o.x*.7), s2=w*.7*sin(t*.83+o.z*.6); q.x+=q.y*s1; q.z+=q.y*s2; if(a>.02){ float r=.10*sin(uTime*.55)+uSway*.2, c=cos(r), s=sin(r); q.xz=mat2(c,s,-s,c)*q.xz; float fl=abs(q.x)/2.6; if(q.y<-5.) q.y+=fl*fl*.30*sin(uTime*1.15+.8); } return q+o; }
`;
const VARY = "varying vec3 vP,vN,vA,vB; flat varying vec2 vK;";
const STAGE = `uniform vec3 uFoot; uniform float uSway; ${SPACE}`;

/** What the air needs to know of the lamps: it has to be there before the picture is put together (chapters/cinema.ts). */
export const airOf = () => ({ uMist: { value: new Vector4() }, uHall: { value: 0 }, uPin: { value: 0 }, uOnA: { value: new Vector3() }, uOnB: { value: new Vector3() }, uWallC: { value: new Vector3(1, 0.4, 0.15) } });

/** Where a corner of the hall is now: what hangs has swung, and thin rods are never thinner than a point of the picture, so that they stay lines from far away. */
const CORNER = /* glsl */ `attribute vec4 aP,aN; uniform vec3 uMin,uSize;
vec3 corner(out vec2 k){ float m=floor(aP.w*65535.+.5); k=vec2(mod(m,256.),floor(m/256.)); vec3 p=uMin+aP.xyz*uSize; return hang(p); }`;
export const SHADE = `uniform float uTime; uniform mat4 uHandM; ${STAGE}${LAMPS}${CORNER} void main(){ vec2 k; gl_Position=uHandM*vec4(corner(k),1.); }`;

export function hall(u: U, model: HallModel, low: boolean, stone: Texture) {
  Object.assign(u, {
    uSway: { value: 0 }, uPlace: { value: PLACE },
    uTopA: { value: new Vector3(...model.top.slice(0, 3)) }, uTopB: { value: new Vector3(...model.top.slice(3)) },
    uSilk: { value: new Vector4() }, uSpot: { value: new Vector4() }, uSpotD: { value: new Vector4(0, -1, 0, 0.98) }, uRoundAt: { value: ROUND.up.clone() }, uMin: { value: new Vector3(...model.min) }, uSize: { value: new Vector3(...model.size) },
    tG: { value: stone }, uLook: { value: new Vector3(0, 0, 1) }, uEyes: { value: 0 }, tFlA: { value: null }, tFlB: { value: null }, uPanel: { value: 1 }, uClap: { value: 0 },
  });
  const all = new Mesh(model.mesh, new ShaderMaterial({
    uniforms: u, blending: NoBlending, side: DoubleSide,
    vertexShader: `attribute vec4 aA,aB; ${VARY} uniform mat4 uPlace; uniform vec4 uLens; ${COMMON}${STAGE}${LAMPS}${CORNER}
      void main(){ vec3 p=corner(vK); vA=aA.rgb; vB=aB.rgb; vN=aN.xyz; if(vK.y>0.&&(vK.x==2.||vK.x==3.||vK.x==5.||vK.x==9.||vK.x==10.)) p+=normalize(vN)*max(0.,distance(p,into(uEye-uFoot))*uLens.x*.62-vK.y*.001); vK.y/=255.; vP=p; gl_Position=projectionMatrix*viewMatrix*uPlace*vec4(p,1.); }`,
    fragmentShader: `${VARY} ${COMMON}${STAGE}${LAMPS}${SHADED(low)}${MIRRORED(low)} uniform sampler2D tRockC,tG; uniform vec3 uLook; uniform float uEyes;
      /* Broken stone from three sides: its tilt and its height. */
      vec4 chips(vec3 q,vec3 n){ vec3 w=n*n; w*=w; w/=w.x+w.y+w.z; vec3 a=texture2D(tG,q.zy).xyz, b=texture2D(tG,q.xz).xyz, c=texture2D(tG,q.xy).xyz; vec2 x=a.xy*2.-1., y=b.xy*2.-1., z=c.xy*2.-1.; return vec4(vec3(0.,x.y,x.x)*w.x+vec3(y.x,0.,y.y)*w.y+vec3(z.x,z.y,0.)*w.z,a.z*w.x+b.z*w.y+c.z*w.z); }
      void main(){ vec3 e=into(uEye-uFoot), V=vP-e; float t=length(V); V/=t; vec3 N=normalize(vN); if(dot(N,V)>0.) N=-N; vec3 m=N; int id=int(vK.x+.5); vec3 al=vec3(.045,.041,.040), emit=vec3(0.); float rough=.5, f0=.04, gl=.35, wet=0., un=1.; /* A rod no wider than a few points has no sides any more. */ if(vK.y>0.&&(id==2||id==3||id==5||id==9)) m=normalize(mix(N,-V,clamp(length(fwidth(N))*1.6-.15,0.,1.)));
        if(id==1){ // Quilted walls: panels, seams, and a strip of steel at the foot.
          vec3 a=abs(N), X=a.x>.5?vec3(0.,0.,1.):vec3(1.,0.,0.), Y=a.y>.5?vec3(0.,0.,1.):vec3(0.,1.,0.); vec2 q=vec2(dot(vP,X),dot(vP,Y))/vec2(2.4,3.2); vec2 g=(fract(q)-.5)*2., g2=g*g*g; float pad=(1.-g2.x*g2.x*g.x*g.x)*(1.-g2.y*g2.y*g.y*g.y), px=smoothstep(75.,14.,t); float k=h21(floor(q)); al=vec3(.150,.132,.124)*(.82+.32*k)*mix(.86,.40+.60*pad,.35+.65*px); al*=.86+.28*vn(q*9.)*vn(q*31.+3.)*2.; m=normalize(N+(X*g2.x*abs(g2.x)+Y*g2.y*abs(g2.y))*.75*px+(X*(vn(q*4.)-.5)+Y*(vn(q*4.+9.)-.5))*.30*px); gl=.0; if(a.y<.5&&vP.y<${f(FLOOR + 1.1)}) al*=.45; }
        else if(id==2){ al=vec3(.026,.024,.024)*(.8+.4*vn(vP.xy*7.+vP.z*5.)); rough=.36; gl=.8; if(vK.y<.001&&N.y>.95){ rough=.6; gl=.25; } }
        else if(id==3){ al=vec3(.17,.155,.148); rough=.40; gl=.7; }
        else if(id==4){ al=vec3(.02); rough=.08; gl=1.6; }
        else if(id==5){ float g=vn(vec2(dot(vP,vec3(1.3,9.,1.7))*2.4,dot(vP.xz,vec2(1.,-1.))*.6)); al=mix(vec3(.23,.125,.062),vec3(.33,.19,.10),g); rough=.6; gl=.3; }
        else if(id==6){ al=vec3(.62,.125,.018)*(.9+.2*vn(vP.xy*60.)); gl=.1; }
        else if(id==7){ // Stone that lay in the sea: broken grain, dark in its cracks, pale dust where it looks up.
          float n1=smoothstep(60.,24.,t), n2=smoothstep(26.,7.,t); vec4 A=chips(vP*.16+2.,N), B=chips(vP*.55,N), C=n2>0.?chips(vP*2.1+5.,N):vec4(0.,0.,0.,.5); m=normalize(N+(A.xyz*1.05+B.xyz*.85*n1+C.xyz*.6*n2)*vec3(1.,1.,1.)); float h=A.w*.45+mix(.5,B.w,n1)*.35+mix(.5,C.w,n2)*.20; vec3 q=vP*.30; vec3 w=N*N; vec3 rc=texture2D(tRockC,q.zy).rgb*w.x+texture2D(tRockC,q.xz).rgb*w.y+texture2D(tRockC,q.xy).rgb*w.z;
          al=mix(vec3(.105,.090,.080),vec3(.335,.290,.255),smoothstep(.22,.78,h))*(.55+1.5*dot(rc,vec3(.33))); al=mix(al,vec3(.40,.35,.31),smoothstep(.35,.95,m.y)*.45); float run=smoothstep(.55,.85,vn(vec2(dot(vP,vec3(1.,0.,1.))*2.2,vP.y*.18))); al*=1.-.42*run*(1.-max(N.y,0.)); al*=.30+.70*smoothstep(.12,.52,h); rough=.55; gl=.30; }
        else if(id==8){ float k=length(vP.xz-vec2(-17.,48.)), w=fwidth(k); if(uLens.w>.5) discard; al=vec3(.034,.031,.030)*(.75+.5*vn(vP.xz*1.7))*(1.-.35*smoothstep(.40,.46,abs(fract(k*2.)-.5))*smoothstep(.12,.03,w)); rough=.10; gl=1.5; f0=.09; wet=step(.5,N.y); }
        else if(id==9){ al=vec3(.12); f0=.5; rough=.25; gl=1.; }
        else if(id==10){ al=vec3(.17,.13,.10); gl=0.; }
        else if(id==11){ al=vec3(.72,.69,.66); gl=.1; }
        else if(id==12){ float fold=.93+.07*vn(vP.xz*7.); al=vec3(.80,.77,.74)*fold; gl=.12; }
        else if(id==13){ // Silk with the light in it: bulbs shine through from inside, hoops and seams stay darker, the open foot is brightest.
          float on=burns(vK.y), h=clamp((vP.y-12.6)/2.5,0.,1.), c=max(dot(-V,N),0.); float an=atan(N.z,N.x), seam=smoothstep(.0,.07,abs(fract(an*1.2732+.13)-.5)), hoop=smoothstep(.0,.020,min(abs(h-.10),min(abs(h-.52),abs(h-.94)))); float weave=.96+.08*vn(vec2(an*26.,vP.y*3.)); emit=N.y<-.5?${SILK}*on*1.75:${SILK}*on*(.30+1.25*exp(-pow((h-.40)*2.2,2.))*pow(c,1.6)+.22*c)*mix(.62,1.,seam)*mix(.50,1.,hoop)*weave; al=vec3(.55,.50,.46)*mix(.6,1.,hoop*seam); gl=0.; }
        else if(id==14){ emit=vec3(2.4,.06,.02)*(.55+.45*step(.5,fract(uTime*.8))); }
        else if(id==15){ emit=uWallC*(.35+.4*step(.0,sin(vP.y*60.)))*uOnA.x; gl=1.; rough=.05; }
        else if(id==16){ // Eyes of glass, embers behind them.
          float x=acos(clamp(dot(N,uLook),-1.,1.))/.62; vec3 s=normalize(cross(uLook,vec3(0.,1.,0.))), z=cross(s,uLook); float a=atan(dot(N,z),dot(N,s)); float f1=vn(vec2(a*9.,x*2.+3.)), f2=vn(vec2(a*23.,x*4.)), fib=pow(f1*.45+f2*.55,1.6)*1.9; vec3 iris=mix(vec3(.16,.022,.003),vec3(1.05,.165,.014),smoothstep(.2,.9,fib))*(.4+.9*fib)+vec3(1.,.24,.03)*exp(-pow((x-.40)/.15,2.))*(.6+.6*fib); iris*=smoothstep(1.02,.74,x)*smoothstep(.27,.36,x); al=mix(vec3(.01),vec3(.09,.075,.066),smoothstep(.95,1.1,x)); emit=iris*uEyes*(1.+.10*sin(uTime*1.7)); rough=.06; gl=1.4; }
        vec3 E=(id==7||id==1?baked2(vA,vB,vP,N,m):baked(vA,vB))+beams(outof(vP)+uFoot)*.10; float sh=1.; if(uSpot.w>.002){ vec3 H=hand1(vP,m); if(H.x>.001){ sh=shaded(vP,N); E+=H*sh; } }
        if(id==8){ float k=length(vP.xz-vec2(-17.,48.)); E+=(${KEY}*uOnB.y*1.3*exp(-k*k*.055)+${SILK}*(uOnA.y*.30+uOnA.z*.08))*(.35+.65*max(N.y,0.)); if(N.y>.5){ un=under(outof(vP)+uFoot); al*=un*un; } }
        if(id==12) E+=uWallC*uOnA.x*.10;
        vec3 c=al*E+emit; if(gl>0.){ float F=f0+(1.-f0)*pow(1.-clamp(dot(-V,m),0.,1.),5.)*(1.-rough*.8); float so=clamp(dot(E,vec3(.5))*1.5+.25,0.,1.); vec3 S=wet>.5&&uLens.w<.5?raised(vP,V,t,.03):seen1(vP,reflect(V,m),rough)*so; c+=S*F*gl+shine(vP,m,V,rough)*sh*gl; }
        gl_FragColor=vec4(c,t); }`,
  }));
  // The floor: poured, polished and walked on for years.
  const [x0, x1] = HALL.x;
  const [z0, z1] = HALL.z;
  const fg = new BufferGeometry();
  fg.setAttribute("position", new Float32BufferAttribute([x0, FLOOR, z1, x1, FLOOR, z1, x1, FLOOR, z0, x0, FLOOR, z0], 3));
  fg.setIndex([0, 1, 2, 0, 2, 3]);
  const floor = new Mesh(fg, new ShaderMaterial({
    uniforms: u, blending: NoBlending, side: DoubleSide,
    vertexShader: "varying vec3 vP; uniform mat4 uPlace; void main(){ vP=position; gl_Position=projectionMatrix*viewMatrix*uPlace*vec4(position,1.); }",
    fragmentShader: `varying vec3 vP; ${COMMON}${STAGE}${LAMPS}${SHADED(low, 10)}${MIRRORED(low)} uniform sampler2D tFlA,tFlB;
      void main(){ vec3 e=into(uEye-uFoot), V=vP-e; float t=length(V); V/=t; vec2 q=(vP.xz-vec2(${f(x0)},${f(z1)}))/vec2(${f(x1 - x0)},${f(z0 - z1)}); const vec3 U=vec3(0.,1.,0.); vec3 E=baked(texture2D(tFlA,q).rgb,texture2D(tFlB,q).rgb)+beams(outof(vP)+uFoot)*.12; float sh=1.; vec3 H=hand1(vP,U); if(H.x>.001){ sh=shaded(vP,U); E+=H*sh; } vec2 p=vP.xz; float near=smoothstep(45.,6.,t);
        float a=vn(p*.21)*.6+vn(p*.9+4.)*.4, b=vn(p*vec2(3.1,.7)+9.), g=vn(p*34.)*.5+vn(p*13.)*.5; vec3 al=vec3(.050,.045,.043)*(.62+.55*a+.25*b*near+.3*(g-.5)*near);
        // Slabs, scratches, and strips of tape where somebody had to stand.
        vec2 s=abs(fract(p/6.)-.5)*6.; float px=fwidth(p.x)+fwidth(p.y); float seam=smoothstep(2.985-px,2.996,max(s.x,s.y))*min(1.,.03/px+.2); al*=1.-.55*seam;
        float m=0.; vec2 T1=p-vec2(1.2,57.); m=max(m,step(abs(T1.x+T1.y),.05)*step(abs(T1.x-T1.y),.5)+step(abs(T1.x-T1.y),.05)*step(abs(T1.x+T1.y),.5)); vec2 T2=p-vec2(-8.8,53.); m=max(m,step(abs(T2.x),.035)*step(abs(T2.y),.3)+step(abs(T2.y-.3),.035)*step(abs(T2.x),.3)); m=min(m,1.)*smoothstep(30.,16.,t)*.85; al=mix(al,vec3(.75,.15,.02),m);
        // Its polish: worn dull where people walk, and never quite even.
        float worn=smoothstep(.42,.80,a)*.55+b*.22+(g-.3)*.25*near, rough=.022+.085*clamp(worn,0.,1.); vec3 N=normalize(vec3((vn(p*.8)-.5)*.010+(vn(p*3.7)-.5)*.006*near,1.,(vn(p*.8+7.)-.5)*.010+(vn(p*3.7+3.)-.5)*.006*near)); float F=(.095+.905*pow(1.-clamp(dot(-V,U),0.,1.),4.6))*(1.-clamp(worn,0.,1.)*.45)*(1.-.6*seam)*(1.-.8*m);
        vec3 G=floored(N,V,t,rough);
        // The side of the round stage: it would hide the car from its own top, so it is not in that picture and is reckoned here.
        { vec3 r=reflect(V,N); vec2 o=p-vec2(-17.,48.); float A=dot(r.xz,r.xz), B=dot(o,r.xz), D=B*B-A*(dot(o,o)-20.79); if(D>0.&&B<0.){ float k=(-B-sqrt(D))/A; if(k>0.){ vec3 h=vP+r*k; float y=h.y-(${f(FLOOR)}); vec3 n=vec3((o+r.xz*k)/4.56,0.).xzy; vec3 S=.024*(${SILK}*(uOnA.y*.35+uOnA.z*.1)+${KEY}*uOnB.y*.12)+seen1(h,reflect(r,n),.35)*.10; G=mix(G,S,smoothstep(.37,.33,y)); } } }
        vec3 c=al*E+G*F+shine(vP,N,V,.16+rough)*sh*(1.-m); gl_FragColor=vec4(c,t); }`,
  }));
  // The light wall: the sky of the tree, seen from one seat; it hangs where the wall stands.
  const n = low ? 40 : 80;
  const wp: number[] = [];
  const wi: number[] = [];
  for (let i = 0; i <= n; i++) {
    const a = WALL.open * ((i / n) * 2 - 1);
    for (const y of [FLOOR, WALL.top]) wp.push(WALL.x + Math.sin(a) * WALL.r, y, WALL.z - Math.cos(a) * WALL.r);
    if (i < n) wi.push(i * 2, i * 2 + 2, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 1);
  }
  const wg = new BufferGeometry();
  wg.setAttribute("position", new Float32BufferAttribute(wp, 3));
  wg.setIndex(wi);
  const wv = "varying vec3 vP; uniform mat4 uPlace; void main(){ vP=position; gl_Position=projectionMatrix*viewMatrix*uPlace*vec4(position,1.); }";
  const sky = new Mesh(wg, new ShaderMaterial({
    uniforms: u, blending: NoBlending, side: DoubleSide, vertexShader: wv,
    fragmentShader: `varying vec3 vP; ${COMMON}${YEAR}${SPACE}${SKY4} uniform sampler2D tClA; uniform vec2 uClPx,uNow; void main(){ vec3 e=into(uEye-uFoot); vec3 d=outof(normalize(vP-mix(e,uSeat,uPin))); vec2 v=gl_FragCoord.xy/uNow, k=(floor(v/uClPx-.5)+1.)*uClPx; vec4 a=(texture2D(tClA,k+uClPx)+texture2D(tClA,k-uClPx)+texture2D(tClA,k+uClPx*vec2(1.,-1.))+texture2D(tClA,k+uClPx*vec2(-1.,1.)))*.25; gl_FragColor=vec4(sky4(d)*(1.-a.a)+a.rgb,length(vP-e)); }`,
  }));
  const pg = wg.clone().translate(-WALL.x, 0, -WALL.z).scale(0.995, 1, 0.995).translate(WALL.x, 0, WALL.z);
  // Over sky and clouds: what makes it a wall. Its panels, and how they go dark one by one.
  const panels = new Mesh(pg, new ShaderMaterial({
    uniforms: u, side: DoubleSide, vertexShader: wv, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: ZeroFactor, blendDst: SrcColorFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
    fragmentShader: `varying vec3 vP; ${COMMON}uniform vec3 uFoot; uniform float uPanel; ${SPACE} void main(){ float a=atan(vP.x-(${f(WALL.x)}),${f(WALL.z)}-vP.z)*${f(WALL.r)}; vec2 q=vec2(a,vP.y-(${f(FLOOR)}))/vec2(2.,2.); vec2 g=abs(fract(q)-.5)*2., w=fwidth(q)*2.+.002; float t=distance(vP,into(uEye-uFoot)); float seam=max(smoothstep(1.-w.x,1.,g.x)*min(1.,.012/w.x),smoothstep(1.-w.y,1.,g.y)*min(1.,.012/w.y)); vec2 k=floor(q); float h=h21(k); float c=(1.-.5*seam*uPin)*(1.-uPin*.05*h); float off=smoothstep(h*.75+k.y*.03,h*.75+k.y*.03+.04,(1.-uPanel)*1.35); gl_FragColor=vec4(vec3(c*mix(1.,.012,off)),1.); }`,
  }));
  panels.renderOrder = 16;
  // The frame with the water that carries a picture.
  const water = new Mesh(new PlaneGeometry(11.6, 9.7, 1, 1).translate(0, 5.3, 0), new ShaderMaterial({
    uniforms: { ...u, uAtW: { value: new Matrix4().copy(PLACE).multiply(new Matrix4().makeRotationY(WATER.turn).setPosition(WATER.at)) } }, blending: NoBlending, side: DoubleSide,
    vertexShader: "varying vec3 vP; varying vec2 v; uniform mat4 uAtW; void main(){ v=uv; vec4 p=uAtW*vec4(position,1.); vP=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }",
    fragmentShader: `varying vec3 vP; varying vec2 v; ${COMMON}${TRACE}uniform vec3 uFoot,uOnA; void main(){ float t=distance(vP,uEye); vec2 q=v*vec2(11.6,9.7); float f1=vn(vec2(q.x*5.,q.y*.55+uTime*3.1)), f2=vn(vec2(q.x*17.,q.y*1.3+uTime*5.2)), f3=vn(vec2(q.x*1.3,q.y*.3+uTime*1.6)); vec2 o=vec2((f1-.5)*.030+(f3-.5)*.03,(f2-.5)*.02); vec3 c=pic(0.,(v+o-vec2(.5,.56))*vec2(1.,.72*1.28)*1.06+.5,2.,.02)*.8; float s=smoothstep(.62,.95,f2)*smoothstep(.3,.8,f1); c+=vec3(1.,.62,.38)*(.05+.35*s)*(.5+uOnA.x*.6)*.55; c*=.72+.5*f1; c*=smoothstep(0.,.06,v.y); gl_FragColor=vec4(c+vec3(.012,.008,.007),t); }`,
  }));
  // The round lamp.
  const round = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
    uniforms: u, blending: NoBlending, side: DoubleSide,
    vertexShader: "varying vec3 vP; varying vec2 v; uniform mat4 uPlace; uniform vec3 uRoundAt; void main(){ v=position.xy; vP=uRoundAt+vec3(position.xy*4.75,0.); if(position.y>0.&&abs(position.x)>.5) vP.y+=0.; gl_Position=projectionMatrix*viewMatrix*uPlace*vec4(vP,1.); }",
    fragmentShader: `varying vec3 vP; varying vec2 v; ${COMMON}${STAGE}${LAMPS}
      void main(){ vec3 e=into(uEye-uFoot); float t=distance(vP,e); vec2 q=v*4.75; float r=length(q), px=fwidth(r); if(r>4.62) discard; vec3 c=vec3(.006,.005,.005)*(1.+6.*(uOnA.y+uOnA.z)*smoothstep(4.2,4.6,r)); float a=atan(q.y,q.x);
        if(r<4.2){ float ring=abs(fract(r*1.45)-.5)*2.; float gr=mix(.5,smoothstep(.25,.9,ring),clamp(.14/px,0.,1.)); gr=mix(.5,gr,.30+.70*min(uOnB.x,1.)); float h=.86+.22*gr; float on=uOnB.x; vec3 hot=mix(vec3(1.35,.215,.018),vec3(2.1,.52,.10),exp(-r*r*.16)); c+=hot*on*h*(1.05-.35*smoothstep(1.,4.2,r)); c+=vec3(.05,.040,.036)*(.4+.6*gr)*(.35+uOnA.y+uOnA.z)*(1.-.9*min(on,1.))*.5; }
        else { float b=smoothstep(.12,.05,abs(r-4.41)); c+=vec3(.12,.10,.09)*b*(.15+uOnA.y+uOnA.x*.3); float s=abs(fract(a*3.8197)-.5); c+=vec3(.10)*smoothstep(.06,.02,s*r*.52)*(uOnA.y+uOnA.z); }
        gl_FragColor=vec4(c,t); }`,
  }));
  const ropes = new Mesh(new BoxGeometry(1, 1, 1), new ShaderMaterial({
    uniforms: u, blending: NoBlending,
    vertexShader: "varying vec3 vP; attribute vec3 aAt; uniform mat4 uPlace; uniform vec3 uRoundAt; void main(){ float up=position.y+.5; vP=vec3(aAt.x+position.x*.05,mix(uRoundAt.y+3.4,18.5,up),uRoundAt.z+position.z*.05); gl_Position=projectionMatrix*viewMatrix*uPlace*vec4(vP,1.); }",
    fragmentShader: "varying vec3 vP; uniform vec3 uEye,uFoot; void main(){ gl_FragColor=vec4(vec3(.012,.010,.009),length(uEye-uFoot)); }",
  }));
  const rg = new InstancedBufferGeometry();
  rg.setAttribute("position", ropes.geometry.getAttribute("position"));
  rg.setIndex(ropes.geometry.index);
  rg.setAttribute("aAt", new InstancedBufferAttribute(new Float32Array([-2.9, 0, 0, 2.9, 0, 0]), 3));
  rg.instanceCount = 2;
  ropes.geometry = rg as never;
  const things = [all, floor, sky, panels, water, round, ropes];
  things.forEach((o) => (o.frustumCulled = false));
  sky.renderOrder = 9;
  floor.renderOrder = 8;
  return { all, floor, sky, panels, water, round, ropes, things };
}

/** The light in the air under the lamps: cones, brightest at the lens. a: from, b: where to, w: how wide, which group (0 lenses, 1 the hand's, 2 silk). */
export type Cone = { from: number[]; to: number[]; wide: number; kind: number; power: number };
export function cones(u: U, list: Cone[], low: boolean) {
  const seg = low ? 20 : 36;
  const p: number[] = [];
  const ix: number[] = [];
  for (let i = 0; i <= seg; i++) for (const h of [0, 0.25, 1]) p.push(i / seg, h, 0);
  // Closed at both ends, and only the side by which a line of sight leaves it is drawn: so each one counts once, from outside and from inside.
  const [a0, a1] = [(seg + 1) * 3, (seg + 1) * 3 + 1];
  p.push(0, 0, 1, 0, 1, 1);
  for (let i = 0; i < seg; i++) {
    for (let j = 0; j < 2; j++) ix.push(i * 3 + j, i * 3 + 3 + j, i * 3 + 1 + j, i * 3 + 1 + j, i * 3 + 3 + j, i * 3 + 4 + j);
    ix.push(a0, i * 3 + 3, i * 3, a1, i * 3 + 2, i * 3 + 5);
  }
  const g = new InstancedBufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(p, 3));
  g.setIndex(ix);
  g.setAttribute("iA", new InstancedBufferAttribute(new Float32Array(list.flatMap((c) => [...c.from, c.wide])), 4));
  g.setAttribute("iB", new InstancedBufferAttribute(new Float32Array(list.flatMap((c) => [...c.to, c.power])), 4));
  g.setAttribute("iK", new InstancedBufferAttribute(new Float32Array(list.map((c) => c.kind)), 1));
  g.instanceCount = list.length;
  const N = low ? 5 : 9;
  const o = new Mesh(g, new ShaderMaterial({
    uniforms: u, ...ADD, side: FrontSide, depthTest: false,
    vertexShader: `attribute vec4 iA,iB; attribute float iK; varying vec3 vP; flat varying vec3 vA,vD; flat varying vec4 vC; flat varying float vS; uniform mat4 uPlace; ${COMMON}uniform vec3 uFoot; uniform float uSway; ${SPACE}${LAMPS}
      void main(){ vec3 a=iA.xyz, b=iB.xyz; float w=iA.w, k=iB.w*uOnB.y, r0=.42; if(iK>.5){ a=uSpot.xyz; b=a+uSpotD.xyz*38.; w=.2+38.*uSpotD.w; k=uSpot.w*iB.w; r0=.2; } vec3 d=b-a; float L=length(d); d/=L; vec3 r=normalize(cross(d,abs(d.y)>.95?vec3(1.,0.,0.):vec3(0.,1.,0.))), v=cross(r,d); float q=position.x*6.28318, h=position.y; float R=mix(r0,w,h)*(1.-position.z)*${f(1.02 / Math.cos(Math.PI / seg))}; vP=a+d*L*h+(r*cos(q)+v*sin(q))*R; vA=a; vD=d; vC=vec4(L,w,k,r0); vS=iK; gl_Position=k<.002?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*uPlace*vec4(vP,1.); }`,
    // The part of the line of sight that lies in the light, as far as it is free; and in it step by step what the dust there throws to the lens.
    fragmentShader: `varying vec3 vP; flat varying vec3 vA,vD; flat varying vec4 vC; flat varying float vS; ${COMMON}uniform vec3 uFoot; uniform float uSway; uniform sampler2D tShot; uniform vec2 uMistPx; ${SPACE}${LAMPS}${low ? "" : "uniform sampler2DShadow tHand; uniform mat4 uHandM;"}
      void main(){ vec3 e=into(uEye-uFoot), V=normalize(vP-e); float T=texture2D(tShot,gl_FragCoord.xy*uMistPx).a; float L=vC.x, r0=vC.w, tg=(vC.y-r0)/L, z0=r0/tg, k2=1./(1.+tg*tg); vec3 C=e-vA+vD*z0; float dv=dot(V,vD), co=dot(C,vD), a=dv*dv-k2, b=dv*co-dot(V,C)*k2, c=co*co-dot(C,C)*k2, h=b*b-a*c; if(h<0.) discard; h=sqrt(h); if(abs(a)<1e-5) a=1e-5; float x1=(-b-h)/a, x2=(-b+h)/a, lo=min(x1,x2), hi=max(x1,x2);
        if(a>0.){ if(dv>0.){ lo=hi; hi=1e4; } else { hi=lo; lo=-1e4; } } else if(co+dv*(lo+hi)*.5<0.) discard;
        float y1=(z0-co)/dv, y2=(z0+L-co)/dv; lo=max(lo,min(y1,y2)); hi=min(hi,max(y1,y2)); lo=max(lo,.05); hi=min(hi,T); if(hi<=lo) discard;
        ivec2 b4=ivec2(gl_FragCoord.xy)&3; float j=(float(((b4.x^b4.y)&1)*8+(b4.y&1)*4+(((b4.x^b4.y)>>1)&1)*2+((b4.y>>1)&1))+.5)/16.;
        float g=.52, ph=min((1.-g*g)/pow(1.+g*g+2.*g*dv,1.5)*1.8,2.6), s=0.; for(int i=0;i<${N};i++){ float t=mix(lo,hi,(float(i)+j)/${N}.); vec3 p=e+V*t, q=p-vA; float x=dot(q,vD), R=r0+tg*x, m=length(q-vD*x)/R; float I=pool(m)*pow(1.1/(R+.6),1.55)*smoothstep(L,L*.72,x); I*=.45+1.1*(vn(p.xz*.32+vec2(uTime*.11,p.y*.35-uTime*.06))*.65+vn(p.xy*1.05+vec2(p.z*.7+uTime*.08,-uTime*.10))*.35);${low ? "" : " if(vS>.5){ vec4 w=uHandM*vec4(p,1.); vec3 u=w.xyz/w.w*.5+.5; I*=max(abs(u.x-.5),abs(u.y-.5))<.49?texture(tHand,vec3(u.xy,u.z-.0005)):1.; }"} s+=I; }
        gl_FragColor=vec4(${KEY}*vC.z*ph*s*(hi-lo)/${N}.*.60*exp(-lo*.006)*(.35+.65*smoothstep(1.,9.,lo)),0.); }`,
  }));
  o.frustumCulled = false;
  return o;
}

/** The glass before the lamps: rings, and behind them the hot wire that wanders with the eye. The last one belongs to the lamp of the hand. */
export function lenses(u: U, list: number[][]) {
  const g = new InstancedBufferGeometry();
  const plane = new PlaneGeometry(2, 2);
  g.setAttribute("position", plane.getAttribute("position"));
  g.setIndex(plane.index);
  const all = [...list, [0, 0, 0, 0, 0, 0, 0.24]];
  g.setAttribute("iA", new InstancedBufferAttribute(new Float32Array(all.flatMap((l) => [l[0], l[1], l[2], l[6]])), 4));
  g.setAttribute("iD", new InstancedBufferAttribute(new Float32Array(all.flatMap((l) => l.slice(3, 6))), 3));
  g.instanceCount = all.length;
  const o = new Mesh(g, new ShaderMaterial({
    uniforms: u, blending: NoBlending, side: DoubleSide,
    vertexShader: `attribute vec4 iA; attribute vec3 iD; varying vec2 v; varying vec3 vP; flat varying vec3 vR,vU,vD; flat varying float vK; uniform mat4 uPlace; ${COMMON}${STAGE}${LAMPS}
      void main(){ vec3 a=iA.xyz, d=iD; vK=uOnB.y; if(dot(d,d)<.5){ a=uSpot.xyz; d=uSpotD.xyz; vK=uSpot.w; } vec3 r=normalize(cross(vec3(0.,1.,.001),d)), w=cross(d,r); v=position.xy; vR=r; vU=w; vD=d; vP=a+(r*v.x+w*v.y)*iA.w; gl_Position=dot(iD,iD)<.5&&vK<.002?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*uPlace*vec4(vP,1.); }`,
    fragmentShader: `varying vec2 v; varying vec3 vP; flat varying vec3 vR,vU,vD; flat varying float vK; ${COMMON}${STAGE}${LAMPS}
      void main(){ float r=length(v); if(r>1.) discard; vec3 e=into(uEye-uFoot), V=vP-e; float t=length(V); V/=t; float c=max(dot(-V,vD),0.), px=fwidth(r)*8.; float s=fract(r*8.), ring=mix(.5,smoothstep(0.,.75,s)*smoothstep(1.,.9,s),clamp(1.4-px*2.,0.,1.)); vec2 o=vec2(dot(V,vR),dot(V,vU))*1.5; float hot=exp(-dot(v+o,v+o)*7.), halo=exp(-dot(v+o,v+o)*1.4);
        vec3 k=${KEY}*vK*(.35+(halo*2.4+hot*11.)*(.35+.65*c)*(.72+.5*ring))+vec3(1.,.42,.12)*vK*.6*smoothstep(.7,1.,r); vec3 R=reflect(V,normalize(vD+(vR*v.x+vU*v.y)/max(r,.01)*(s-.5)*.5)); k+=(vec3(.010)+seen1(vP,R,.2)*(.05+.5*pow(1.-c,4.)))*(.6+.8*ring); k=mix(k,vec3(.012),smoothstep(.955,.975,r)); gl_FragColor=vec4(dot(V,vD)<0.?k:vec3(.01),t); }`,
  }));
  o.frustumCulled = false;
  return o;
}

/** Dust that floats before the lens and glows where it drifts through the light. */
export function motes(u: U, list: Cone[], low: boolean) {
  const lit = list.filter((c) => !c.kind);
  const n = low ? 130 : 460;
  const r = rng(77);
  const g = new InstancedBufferGeometry();
  const plane = new PlaneGeometry(2, 2);
  g.setAttribute("position", plane.getAttribute("position"));
  g.setIndex(plane.index);
  g.setAttribute("iR", new InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, () => r()), 4));
  g.instanceCount = n;
  const o = new Mesh(g, new ShaderMaterial({
    uniforms: { ...u, uCa: { value: lit.map((c) => new Vector4(...(c.from as [number, number, number]), c.wide)) }, uCb: { value: lit.map((c) => new Vector4(...(c.to as [number, number, number]), c.power)) } }, ...ADD, side: DoubleSide,
    vertexShader: `attribute vec4 iR; varying vec2 v; varying float vI; uniform vec4 uCa[${lit.length}],uCb[${lit.length}],uLens; uniform mat4 uPlace; ${COMMON}${STAGE}${LAMPS}
      void main(){ v=position.xy; vec3 e=into(uEye-uFoot), B=vec3(17.,10.,17.); vec3 q=iR.xyz*B+vec3(sin(uTime*.13+iR.w*40.)*.6+uTime*.05,-uTime*.035*(.5+iR.w)+sin(uTime*.21+iR.x*30.)*.25,cos(uTime*.11+iR.y*50.)*.6); vec3 p=e+mod(q-e,B)-B*.5; float t=distance(p,e), I=0.; for(int i=0;i<${lit.length};i++){ vec3 d=uCb[i].xyz-uCa[i].xyz; float L=length(d); d/=L; vec3 w=p-uCa[i].xyz; float x=dot(w,d); if(x<0.||x>L) continue; float R=mix(.42,uCa[i].w,x/L), m=length(w-d*x)/R; I+=uCb[i].w*uOnB.y*smoothstep(1.,.5,m)*pow(1.1/(R+.6),1.2)*3.; } vec3 w=p-uSpot.xyz; float x=dot(w,uSpotD.xyz); I+=uSpot.w*smoothstep(1.,.5,length(w-uSpotD.xyz*x)/max(x*uSpotD.w,.1))*1.6; I+=(uOnA.y+uOnA.z)*.05; float s=(.0022+.0042*iR.w*iR.w), S=max(s,t*uLens.x*.75); vI=I*(s*s)/(S*S)*smoothstep(.5,1.6,t)*smoothstep(8.5,6.,t)*(.6+.4*sin(uTime*(.8+iR.x)+iR.y*40.))*step(${f(FLOOR)},p.y); vec4 c=viewMatrix*uPlace*vec4(p,1.); c.xy+=position.xy*S; gl_Position=vI<.004?vec4(2.,2.,2.,1.):projectionMatrix*c; }`,
    fragmentShader: `varying vec2 v; varying float vI; void main(){ float r=dot(v,v); gl_FragColor=vec4(${KEY}*vI*1.5*smoothstep(1.,.1,r),0.); }`,
  }));
  o.frustumCulled = false;
  o.renderOrder = 23;
  return o;
}

/** Fog on the floor of the set, for the pass that reckons the damp air. uMist: how much, how high over the floor, how far it has run into the hall. */
export const stage = (low: boolean) => `${SPACE} uniform vec4 uMist; uniform vec3 uWallC,uOnA,uOnB;
  void stage(inout vec3 c,inout float tr,vec3 d0,float T,float j){ if(uMist.x<.004) return; vec3 e=into(uEye-uFoot), d=into(d0); float top=${f(FLOOR)}+uMist.y*3.1+.4, gone=smoothstep(24.,34.,length(e.xz)); float a=0., b=min(T,120.); float hz=1.-exp(-min(T,80.)*.0038); c+=tr*hz*(vec3(1.,.72,.50)*(uOnA.y*.055+uOnA.z*.026)+uWallC*uOnA.x*.050+vec3(1.,.225,.04)*uOnB.x*.10)*smoothstep(4.,30.,T); tr*=1.-hz*.3; if(e.y>top){ if(d.y>-1e-4) return; a=(top-e.y)/d.y; } else if(d.y>1e-4) b=min(b,(top-e.y)/d.y); if(d.y<0.) b=min(b,(${f(FLOOR)}-e.y)/d.y); if(b<=a) return; const int S=${low ? 7 : 12}; float L=b-a, t0=0.;
    for(int i=0;i<S;i++){ float x=(float(i)+j)/float(S), t=a+L*x*x, w=2.*L*x/float(S); vec3 p=e+d*t; float far=smoothstep(uMist.z,uMist.z-34.,p.z+abs(p.x)*.25), h=p.y-(${f(FLOOR)}); vec2 q=p.xz; float n=vn(q*.16+vec2(uTime*.05,-uTime*.09))*.62+vn(q*.47+vec2(-uTime*.10,uTime*.07)+h*.35)*.38; float ro=smoothstep(30.,12.,length(q))*gone; float H=uMist.y*(.35+1.25*n)*mix(.22,1.,max(far,ro))*(1.+.8*ro); float den=uMist.x*smoothstep(H,H*.35,h)*(.16+.60*far+1.1*ro)*(.35+1.1*n); if(den<.003) continue; float k=1.-exp(-den*w*uMist.w); vec3 l=uWallC*uOnA.x*(.62*smoothstep(75.,-10.,p.z)+.10)*(.55+.75*smoothstep(0.,H+.2,h))+vec3(1.,.70,.46)*(uOnA.y+uOnA.z)*.055+${RED}*uOnB.x*.55*exp(-abs(p.z-30.)*.045); c+=l*k*tr; tr*=1.-k; } }`;
