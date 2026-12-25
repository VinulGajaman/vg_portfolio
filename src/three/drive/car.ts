/**
 * The car. Made from "Alfa 6C Concept" by Max Hordin (CC BY 4.0), without badges, in our colours; see journey-assets/car.
 * Everything is reckoned in the car's own space: -z is ahead, y up, 0 is the road.
 */
import { BufferAttribute, BufferGeometry, Group, Matrix4, Mesh, NoBlending, PlaneGeometry, ShaderMaterial, Vector3, type IUniform } from "three";
import { f } from "../util";
import { CanvasTexture } from "three";
import { displayFont } from "../env";
import { EMBER, HEAVEN, FALL } from "./glsl";
import { NOISE } from "../glsl";
import { ADD, type U } from "./world";
import { CAUSTIC, TRACE } from "../cinema/trace";

type Part = { min: number[]; size: number[]; at: number[]; verts: number; index: number; wide: boolean; v: number; i: number };
export type CarModel = { low: number; parts: Record<string, BufferGeometry>; info: Record<string, Part>; doors: Record<string, Matrix4[]> };

export async function loadCar(res: Promise<Response>): Promise<CarModel> {
  const r = await res;
  if (!r.ok || !r.body) throw new Error(`car: ${r.status}`);
  const buf = await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as { low: number; parts: Record<string, Part>; doors: Record<string, number[][]> };
  const at = 4 + n;
  const parts: Record<string, BufferGeometry> = {};
  for (const [k, p] of Object.entries(head.parts)) {
    const all = new Uint16Array(buf, at + p.v, p.verts * 6);
    const place = new Uint16Array(p.verts * 4);
    const look = new Int16Array(p.verts * 2);
    for (let i = 0; i < p.verts; i++) {
      for (let j = 0; j < 4; j++) place[i * 4 + j] = all[i * 6 + j];
      look[i * 2] = all[i * 6 + 4];
      look[i * 2 + 1] = all[i * 6 + 5];
    }
    const g = new BufferGeometry();
    g.setAttribute("aP", new BufferAttribute(place, 4, true));
    g.setAttribute("aN", new BufferAttribute(look, 2, true));
    g.setIndex(new BufferAttribute(p.wide ? new Uint32Array(buf.slice(at + p.i, at + p.i + p.index * 4)) : new Uint16Array(buf.slice(at + p.i, at + p.i + p.index * 2)), 1));
    parts[k] = g;
  }
  return { low: head.low, parts, info: head.parts, doors: Object.fromEntries(Object.entries(head.doors).map(([k, l]) => [k, l.map((m) => new Matrix4().fromArray(m))])) };
}

/** Lanterns that light the car. */
export const NEAR = 10;
const WHEEL = new Vector3(-0.345, 0.772, 0.51);
/** The way the steering column points: up and back to the driver. */
const COLUMN = new Vector3(0, 0.3, 0.954).normalize();

const LIGHT = (low: boolean) => /* glsl */ `
${NOISE}${HEAVEN}${FALL}${TRACE}${CAUSTIC} uniform mat4 uCar; uniform mat3 uCarR; uniform vec3 uEyeC; uniform vec4 uLc[${NEAR}]; uniform float uDash,uIn,uHead,uPass,uRow,uRock;
/* What a smooth surface of the car sees in direction d (car space): sky, the rock on the left, the wet road, and every lantern near by. */
vec3 around(vec3 p,vec3 d,float rough){ vec3 w=normalize(uCarR*d); vec3 c=heaven(vec3(w.x,max(w.y,0.),w.z)); float up=smoothstep(-.02-rough*.4,.03+rough*.4,d.y); vec3 rock=haze(vec3(w.x,.15,w.z))*.34+${EMBER}*(uRow*2.1*exp(-max(d.y,0.)*2.8)*(.6+.8*vn(vec2(d.z*5.+uPass*.06,d.y*7.)))); float cliff=smoothstep(-.03-rough*.3,.10+rough*.3,-d.x*.62-d.y+.10*vn(vec2(d.z*9.+uPass*.02,d.y*5.))+.02); c=mix(c,rock,cliff*(1.-.25*uDawn)*uRock); if(uN>0){ vec4 wa=walls((uCar*vec4(p,1.)).xyz,w,rough*.55+.004,-1); c=mix(c,wa.rgb,wa.a); } vec3 road=haze(vec3(w.x,0.,w.z))*.16; c=mix(road,c,up);
  for(int i=0;i<${low ? 7 : NEAR};i++){ vec3 l=uLc[i].xyz-p; float t=dot(l,d); if(t<=0.) continue; vec3 e=l-d*t; float r=.20+rough*t*.75; float q=dot(e,e)/(r*r); c+=${EMBER}*uLc[i].w*(exp(-q)*mix(9.,.26/(r*r),step(.02,rough))+.05*exp(-q*.05)*(1.-rough)); if(d.y<0.){ vec3 m=vec3(l.x,-uLc[i].y-p.y,l.z); float tm=dot(m,d); vec3 g=m-d*tm; c+=${EMBER}*uLc[i].w*.10*exp(-(g.x*g.x+g.z*g.z)/(.10+tm*tm*.004)-g.y*g.y/(1.+tm*tm*.12))*step(0.,tm); } }
  c+=fall(d,rough); return c; }
/* Light comes into the cabin only through its windows. */
float window(vec3 p,vec3 l){ float side=l.x>0.?.74:-.74; float t=(side-p.x)/(abs(l.x)<1e-4?1e-4:l.x); vec3 q=p+l*t; float s=smoothstep(.80,.88,q.y)*smoothstep(1.16,1.08,q.y)*smoothstep(1.62,1.45,q.z)*smoothstep(-.25,-.05,q.z); float k=l.z<0.?(p.z-.62+.0)/max(-l.z,1e-3):1e3; vec3 o=p+l*max(k,0.); float front=step(l.z,-.05)*smoothstep(.84,.90,o.y)*smoothstep(1.20,1.12,o.y)*smoothstep(.70,.62,abs(o.x)); return max(s,front); }
`;

const VERT = `attribute vec4 aP; attribute vec2 aN; uniform vec3 uMin,uSize,uAt; uniform mat4 uPart,uCar; varying vec3 vP,vN,vL; varying float vAo; flat varying float vId; flat varying float vTint;
void main(){ float m=floor(aP.w*65535.+.5); vId=mod(m,256.); vAo=floor(m/256.)/255.; vec3 n=vec3(aN,1.-abs(aN.x)-abs(aN.y)); if(n.z<0.) n.xy=(1.-abs(n.yx))*vec2(n.x>=0.?1.:-1.,n.y>=0.?1.:-1.); vec3 p=uMin+aP.xyz*uSize; vL=p+uAt; vP=(uPart*vec4(p,1.)).xyz; vN=mat3(uPart)*n; vTint=0.; gl_Position=projectionMatrix*viewMatrix*uCar*vec4(vP,1.); }`;

const BODY = (low: boolean) => `varying vec3 vP,vN,vL; varying float vAo; flat varying float vId; ${LIGHT(low)}
/* Stitches: d across the seam, l along it, metres. */
float st1(float d,float l){ float px=fwidth(d)+1e-5, pl=fwidth(l)/.0075; float w=.0011; float on=smoothstep(w+px,w-px*.2,abs(d))*min(1.,w*2./px); float x=abs(fract(l/.0075)-.5); return on*mix(smoothstep(.36,.30,x),.62,smoothstep(.25,.7,pl)); }
void main(){ vec3 V=vP-uEyeC; float t=length(V); V/=t; vec3 N=normalize(vN); if(dot(N,V)>0.) N=normalize(N-V*dot(N,V)*1.05); int id=int(vId+.5); float ao=vAo;
  // No maker's name on the brakes.
  if(id==5&&abs(vP.x-.03)>.88&&vP.y>.28&&vP.y<.43&&(abs(vP.z+.26)<.02||abs(vP.z-2.34)<.02)) discard;
  // Reckoned where the part sits when the doors are shut.
  vec3 Q=vL; float out1=smoothstep(.05,.30,distance(vP,vL))*step(.6,abs(vL.x)); bool cabin=abs(Q.x-.03)<.80&&Q.z>-.02&&Q.z<1.75&&Q.y>.12&&Q.y<1.225&&id!=0&&ao<.62;
  vec3 al=vec3(.022,.019,.018); float rough=.52, f0=.04, coat=0.; vec3 emit=vec3(0.); vec3 spec=vec3(1.);
  if(id==0){ al=vec3(.0055,.0036,.0032); rough=.0; coat=1.; f0=.095; }
  else if(id==1){ float g=vn(vL.xz*420.)*.5+vn(vL.xy*420.)*.5; al=mix(vec3(.017,.0145,.0135),vec3(.026,.021,.019),g); rough=cabin?.50:.38; }
  else if(id==2){ al=vec3(.004); rough=.03; f0=.05; }
  else if(id==3){ al=cabin?vec3(.017,.0135,.012):vec3(.0035,.003,.003); rough=.6; f0=.02; }
  else if(id==4||id>=15){ // Leather: fine grain, soft sheen.
    vec3 q=vL*760.; float g=(vn(q.xy)*abs(N.z)+vn(q.yz+7.)*abs(N.x)+vn(q.zx+3.)*abs(N.y))/(abs(N.x)+abs(N.y)+abs(N.z)); float near=exp(-t*.55); g=mix(.5,g,near); vec3 ember=vec3(.44,.170,.055), black=vec3(.050,.041,.037); al=id==4?ember:id==17?vec3(.046,.037,.033):black; float seam=0.;
    // The passenger's side of the dash is of the same leather as the seats, sewn along its upper edge.
    if(id==15){ float in1=smoothstep(.560,.562,Q.y)*smoothstep(.722,.720,Q.y)*smoothstep(-.02,-.015,Q.x); al=mix(al,ember,in1); seam=max(st1(Q.y-.726,Q.x),st1(Q.y-.556,Q.x))*step(-.02,Q.x)+st1(Q.y-.80,Q.x); }
    if(id==18){ seam=st1(Q.y-.70,Q.z); float in1=smoothstep(.470,.472,Q.y)*smoothstep(.632,.630,Q.y); al=mix(al,ember,in1); }
    // The rim: a mark at the top, sewn on the side of the driver.
    if(id==16){ vec3 k=vL-vec3(-.345,.772,.51); float up=k.y*.954-k.z*.3; al=mix(al,ember*1.25,smoothstep(.0135,.0125,abs(k.x))*step(.1,up)); float R=length(vec2(k.x,up)), back=dot(k,vec3(0.,.3,.954)); seam=st1(R-.158,atan(k.x,up)*.16)*step(0.,back)*step(.12,R); }
    al=mix(al*(.80+.40*g),vec3(.85,.42,.17),seam*.8); rough=.44+.14*g; f0=.045; N=normalize(N+(vec3(vn(q.xy+3.),vn(q.yz+9.),g)-.5)*.10*near); }
  else if(id==5||id==11){ al=vec3(.0); f0=1.; spec=id==5?vec3(.40,.365,.345):vec3(.42,.39,.37); rough=id==5?.22:.30; if(id==11){ float a=atan(vL.y,vL.z), r=length(vL.yz); rough=.22+.12*vn(vec2(r*420.,a)); } }
  else if(id==6){ f0=1.; al=vec3(0.); spec=vec3(.33,.30,.285); rough=.06; }
  else if(id==8){ emit=vec3(1.,.80,.60)*(.12+13.*uHead); al=vec3(.3); }
  else if(id==9){ emit=vec3(1.,.045,.008)*(.10+4.2*uHead); al=vec3(.2,.01,.004); rough=.1; }
  else if(id==10){ al=vec3(.20,.012,.006); emit=vec3(.5,.02,.004)*.12; rough=.08; }
  else if(id==12){ al=vec3(.80,.36,.115); rough=.08; coat=.6; f0=.05; }
  else if(id==13){ al=vec3(.0105,.0095,.009); rough=.72; }
  else if(id==14){ f0=1.; al=vec3(0.); spec=vec3(.34,.295,.27); rough=.14; }
  // The rear mirror, and it does what it should.
  bool back=cabin&&N.z>.80&&abs(vP.x-.03)<.17&&vP.y>1.118&&vP.y<1.200&&vP.z>.5&&vP.z<.95; if(back){ al=vec3(0.); f0=.8; rough=.0; }
  float cs=clamp(dot(-V,N),0.,1.); vec3 w=normalize(uCarR*N); vec3 E=vec3(0.);
  // The lanterns that pass, one by one, and their light through the windows.
  for(int i=0;i<${low ? 7 : NEAR};i++){ vec3 l=uLc[i].xyz-vP; float q=dot(l,l); l/=sqrt(q); float k=max(dot(l,N),0.)*uLc[i].w/(q+.3); if(k<.0004) continue; if(cabin) k*=mix(window(vP+N*.01,l)*1.35,1.,out1); else k*=smoothstep(0.,.35,ao); E+=${EMBER}*k*7.5; }
  E+=2.*fallE(N)*(cabin?ao*.5:smoothstep(0.,.6,ao));
  if(uN>0){ vec3 wp=(uCar*vec4(vP,1.)).xyz; E+=glow(wp,w)*3.1416*(cabin?ao*.8:smoothstep(0.,.5,ao))*(.6+1.1*pow(caus(vec2(wp.x,wp.z*.7+wp.y)*1.2,1.),2.)); }
  float open=cabin?ao*1.5+.09:ao; E+=heaven(normalize(vec3(w.x,abs(w.y)*.8+.15,w.z)))*open*(cabin?1.25:1.05)+haze(w)*open*.35;
  // Road and mist ahead are bright, and shine back in through the windscreen.
  if(cabin){ float in1=(.30+.70*max(dot(N,vec3(0.,.55,-.83)),0.)+.35*max(N.z,0.))*(ao*1.1+.16); E+=(haze(normalize(uCarR*vec3(0.,.05,-1.)))*1.5+vec3(1.,.60,.33)*.30*uHead*uIn)*in1; }
  // Inside: thin lines of ember light along dash, doors and floor, and the glow of the dials.
  if(cabin){ vec3 a=vec3(-.345,.80,.40)-Q; float q=dot(a,a); E+=vec3(1.,.52,.24)*uDash*.105/(q+.03)*(.35+.65*max(dot(normalize(a),N),0.)); vec3 b=vec3(clamp(Q.x,-.7,.76),.52,.46)-Q; q=dot(b,b); E+=vec3(1.,.42,.14)*uDash*.24/(q+.05)*(.3+.7*max(dot(normalize(b),N),0.)); vec3 d=vec3(sign(Q.x-.03)*.70+.03,.60,clamp(Q.z,.2,1.3))-Q; q=dot(d,d); E+=vec3(1.,.42,.14)*uDash*.15/(q+.03)*(.3+.7*max(dot(normalize(d),N),0.)); }
  // A thin line of light runs along the dash and on into the doors.
  if(cabin&&(id==15||id==18||id==1)){ float h=id==18?.655:.735; float px=fwidth(vP.y)*.8+.0008; float ln=smoothstep(.0016+px,.0016,abs(Q.y-h))*min(1.,.0032/px+.25)*step(.12,abs(N.z)+abs(N.x))*(id==18?1.:smoothstep(.62,.40,Q.z)*step(.02,Q.x)); emit+=vec3(1.,.27,.045)*3.2*ln*uDash; }
  vec3 R=reflect(V,N); float F=f0+(1.-f0)*pow(1.-cs,5.)*(1.-rough*.75); float so=clamp(ao*(cabin?1.5:1.35)+(cabin?.0:.05),0.,1.); so*=so*(3.-2.*so); if(cabin) so*=mix(window(vP+N*.01,normalize(R+vec3(0.,.12,0.)))*.8+.12,1.,out1); if(back) so=1.;
  vec3 e=around(vP,R,rough);
  // The bright bank of mist over the sea draws one long line of light along the body.
  if(!cabin){ float up=(uCarR*R).y; e+=vec3(1.,.50,.20)*(.95*exp(-pow((up-.20)/(.055+rough*.4),2.))+.30*smoothstep(.02,.30,up)*smoothstep(.75,.30,up))*(1.-uIn*.7); } vec3 c=al*E+emit;
  if(id==0){ // Deep black; ember flakes under the lacquer wake up where the light meets them at an angle.
    vec3 fl=vec3(vn(vL.xz*900.+vL.y*700.),vn(vL.zy*900.+5.),vn(vL.xy*900.+9.))-.5; vec3 m=normalize(N+fl*(.34-.2*uIn)*exp(-t*.35)); vec3 e2=around(vP,reflect(V,m),.38); float k=pow(1.-cs,1.6); c+=e2*mix(vec3(.030,.021,.016),vec3(.30,.195,.125),k)*so*mix(1.,.08,uIn); c+=vec3(1.,.62,.34)*E*(.004+.022*k); }
  if(id==0) e*=1.-.45*uIn; c+=e*(f0>.5?spec*(.75+.25*F):vec3(F))*so*(coat>0.?1.:1.-rough*.55);
  gl_FragColor=vec4(c,t); }`;

export class Car {
  readonly group = new Group();
  readonly glass = new Group();
  /** Inside: gives way to the windscreen's own picture. */
  readonly dials: Mesh<PlaneGeometry, ShaderMaterial>;
  private parts: Record<string, Matrix4> = {};
  private m = new Matrix4();
  private n = new Matrix4();
  readonly low: number;
  private spin = 0;
  private doors: CarModel["doors"];

  constructor(model: CarModel, readonly u: U, low: boolean) {
    this.low = model.low;
    this.doors = model.doors;
    const add = (name: string, key: string, glass = false) => {
      const p = model.info[name];
      const part = (this.parts[key] = new Matrix4().setPosition(p.at[0], p.at[1], p.at[2]));
      const own: Record<string, IUniform> = { ...u, uMin: { value: new Vector3(...p.min) }, uSize: { value: new Vector3(...p.size) }, uAt: { value: new Vector3(...p.at) }, uPart: { value: part } };
      const o = new Mesh(model.parts[name], new ShaderMaterial(glass ? {
        uniforms: own, ...ADD, vertexShader: VERT,
        // Glass: only what it mirrors.
        fragmentShader: `varying vec3 vP,vN,vL; varying float vAo; flat varying float vId; ${LIGHT(low)}
        void main(){ vec3 V=vP-uEyeC; float t=length(V); V/=t; vec3 N=normalize(vN); if(dot(N,V)>0.) N=-N; float cs=clamp(dot(-V,N),0.,1.); float F=.035+.965*pow(1.-cs,5.); F=min(F,mix(1.,.30,uIn)); vec3 c=around(vP,reflect(V,N),.0)*F*mix(1.,.55,uIn);
          bool lamp=vP.z<-.55||vP.z>2.85; if(lamp) c+=vec3(1.,.80,.60)*uHead*.05*step(vP.z,0.);
          gl_FragColor=vec4(c,0.); }`,
      } : { uniforms: own, vertexShader: VERT, fragmentShader: BODY(low), blending: NoBlending }));
      o.frustumCulled = false;
      o.renderOrder = glass ? 20 : -5;
      (glass ? this.glass : this.group).add(o);
      return o;
    };
    ["body", "steer", "doorL", "doorR"].forEach((n) => add(n, n));
    for (const [n, k] of [["wheelF", "FL"], ["wheelF", "FR"], ["wheelR", "RL"], ["wheelR", "RR"]]) {
      add(n, k);
      (this.parts[k] as Matrix4 & { at?: number[] }).at = model.info[n].at;
    }
    add("body_glass", "glass", true);

    // The dials, drawn by the shader: a sweep of light, the speed in the middle.
    const digits = document.createElement("canvas");
    digits.width = 1024;
    digits.height = 128;
    const x = digits.getContext("2d")!;
    x.fillStyle = "#fff";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.font = `600 104px ${displayFont()}`;
    for (let i = 0; i < 10; i++) x.fillText(String(i), i * 80 + 40, 68);
    x.font = `500 46px ${displayFont()}`;
    x.fillText("KM/H", 912, 66);
    const print = new CanvasTexture(digits);
    print.anisotropy = 8;
    this.dials = new Mesh(new PlaneGeometry(0.33, 0.115), new ShaderMaterial({
      uniforms: { ...u, tDig: { value: print }, uSpeed: { value: 0 }, uWake: { value: 0 }, uBends: { value: new Array(9).fill(0) } }, blending: NoBlending,
      vertexShader: "uniform mat4 uCar; varying vec2 vU; varying vec3 vP; void main(){ vU=uv; vP=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*uCar*vec4(vP,1.); }",
      fragmentShader: `varying vec2 vU; varying vec3 vP; uniform vec3 uEyeC; uniform sampler2D tDig; uniform float uSpeed,uWake,uTime,uBends[9];
      float dig(float n,vec2 q){ if(q.x<0.||q.x>1.||q.y<0.||q.y>1.) return 0.; return texture2D(tDig,vec2((n+q.x)*80./1024.,q.y)).a; }
      void main(){ vec2 q=(vU-.5)*vec2(2.87,1.)*2.; float t=distance(vP,uEyeC); vec3 c=vec3(.0035,.0028,.0027); float px=fwidth(q.y)*1.2; float a=atan(q.x,-q.y-.0); float r=length(q*vec2(.62,1.));
        // Rev band: a flat arc over the whole width.
        vec2 b=vec2(q.x,q.y+1.65); float R=length(b*vec2(.55,1.)); float g=atan(b.x*.55,b.y)/.86; float rev=clamp(.18+.60*fract(uSpeed/58.)+.12*step(58.,uSpeed),0.,1.)*uWake; float band=smoothstep(px,0.,abs(R-2.30)-.085)*step(abs(g),1.); float tick=step(.16,fract((g*.5+.5)*24.)); float on=step(g*.5+.5,rev); c+=band*tick*(on*mix(vec3(1.,.30,.05),vec3(1.,.06,.015),smoothstep(.55,1.,g))*2.1+vec3(.030,.013,.009));
        float s=floor(uSpeed*uWake+.5); float n0=mod(s,10.), n1=mod(floor(s/10.),10.), n2=floor(s/100.); vec2 k=(q-vec2(0.,-.12))/vec2(.50,.80)+vec2(1.5,.5); float d=0.; if(s>99.){ d+=dig(n2,k); d+=dig(n1,k-vec2(1.,0.)); d+=dig(n0,k-vec2(2.,0.)); } else if(s>9.){ d+=dig(n1,k-vec2(.5,0.)); d+=dig(n0,k-vec2(1.5,0.)); } else d+=dig(n0,k-vec2(1.,0.)); c+=vec3(1.,.82,.66)*d*1.05*uWake;
        vec2 m=(q-vec2(0.,-.67))/vec2(.62,.30)+.5; if(m.x>0.&&m.x<1.&&m.y>0.&&m.y<1.) c+=vec3(1.,.42,.14)*texture2D(tDig,vec2((832.+m.x*160.)/1024.,m.y)).a*.8*uWake;
        // Left the gear, right the way ahead as it really bends.
        float gear=clamp(floor(uSpeed/58.)+1.,1.,6.); c+=vec3(1.,.36,.10)*dig(gear,(q-vec2(-1.40,-.20))/vec2(.40,.62)+.5)*1.1*uWake; vec2 gb=abs(q-vec2(-1.40,-.20))-vec2(.25,.34); float gd=length(max(gb,0.))+min(max(gb.x,gb.y),0.)-.05; c+=vec3(1.,.36,.10)*smoothstep(px*1.2,0.,abs(gd)-.004)*.45*uWake;
        vec2 w=q-vec2(1.40,-.62); float n=clamp(w.y/.88,0.,1.)*8.; int i0=int(min(n,7.)); float at=mix(uBends[i0],uBends[i0+1],smoothstep(0.,1.,n-float(i0)))*.0046; float fade=smoothstep(8.,5.,n)*step(0.,w.y)*step(w.y,.88)*uWake; float D=abs(w.x-clamp(at,-.40,.40)); c+=fade*(vec3(1.,.36,.10)*(smoothstep(.030+px,.030-px,abs(D-.0))*1.2+.18*exp(-D*14.))); vec2 me=w-vec2(0.,.02); float tri=max(abs(me.x)*1.5+me.y*.8,-me.y)-.075; c+=vec3(1.,.85,.7)*smoothstep(px,0.,tri)*1.1*uWake;
        float line=smoothstep(px*.8,0.,abs(q.y+.83)-.008)*smoothstep(2.7,.2,abs(q.x)); c+=vec3(1.,.27,.05)*line*.8*uWake; gl_FragColor=vec4(c,t); }`,
    }));
    this.dials.position.set(-0.345, 0.838, 0.335);
    this.dials.rotation.x = -0.32;
    this.dials.frustumCulled = false;
    this.dials.renderOrder = -4;
    this.group.add(this.dials);
  }

  /** open: driver's door, 0 … 1. turn: steering wheel, radians. run: metres since the last picture. */
  pose(open: number, turn: number, run: number) {
    const { m, n } = this;
    const L = this.doors.doorL;
    const k = open * (L.length - 1);
    const i = Math.min(L.length - 2, Math.floor(k));
    // The hinge turns a few degrees from one to the next: straight in between is near enough.
    this.parts.doorL.elements.forEach((_, j, e) => (e[j] = L[i].elements[j] + (L[i + 1].elements[j] - L[i].elements[j]) * (k - i)));
    this.parts.steer.makeTranslation(WHEEL.x, WHEEL.y, WHEEL.z).multiply(m.makeRotationAxis(COLUMN, turn)).multiply(n.makeTranslation(-WHEEL.x, -WHEEL.y, -WHEEL.z));
    this.spin = (this.spin + run / 0.375) % (Math.PI * 2);
    for (const key of ["FL", "FR", "RL", "RR"]) {
      const p = this.parts[key] as Matrix4 & { at: number[] };
      const right = key[1] === "R";
      // The right wheel is the left one turned round; the middle of the car is 3 cm off.
      p.makeTranslation(right ? 0.06 : 0, p.at[1], p.at[2]);
      if (key[0] === "F") {
        const x = right ? 0.86 : -0.86;
        p.multiply(m.makeTranslation(x, 0, 0)).multiply(m.makeRotationY(clampTurn(turn))).multiply(m.makeTranslation(-x, 0, 0));
      }
      if (right) p.multiply(m.makeRotationY(Math.PI));
      p.multiply(m.makeRotationX(right ? this.spin : -this.spin));
    }
  }
}
const clampTurn = (a: number) => Math.max(-0.5, Math.min(0.5, a * 0.22));
export { f };
