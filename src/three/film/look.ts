/** How film, road, clouds and roll look. The sun shines through the film: what falls on the next loop and into the mist has the colours of the picture. */
import {
  BufferGeometry, CanvasTexture, DataTexture, DoubleSide, Float32BufferAttribute, FloatType, Group, LinearMipmapLinearFilter, Mesh, NearestFilter, NoBlending, NoColorSpace, RepeatWrapping, RGBAFormat,
  ShaderMaterial, UnsignedByteType, Vector2, type Texture, type WebGLRenderer,
} from "three";
import { displayFont } from "../env";
import { PICTURE, TRACE } from "../cinema/trace";
import { COMMON, LANTERNS } from "../drive/glsl";
import { ASPHALT, parapet } from "../drive/roadway";
import type { U } from "../drive/world";
import { f, rng } from "../util";
import { Loops, middle, TURNS } from "./coil";
import { CROSS, FIFTH, FRAME, HOLE, PITCH, RIDE, STOPS, WIDE } from "./strip";

/** Height of the clouds. */
export const CLOUD = -46;
/** Added to the number of a picture to find it in the list. */
const FIRST = 100;
export const PRINT = PITCH * 4;
/** Cells of the string that the hand plucks, on both edges of the film. */
export const CELLS = { count: 128, step: 0.25 };

/** What lies behind everything, by direction alone: for what is seen through a hole or in the gloss of the film. */
const BEYOND = /* glsl */ `
vec3 beyond(vec3 d){ if(d.y>=0.) return heaven(d); vec3 h=heaven(vec3(d.x,0.,d.z)); float a=az(d); vec3 c=mix(vec3(.060,.050,.062),vec3(.21,.150,.150),uDawn)+vec3(.85,.34,.13)*uDawn*pow(a,3.)*.55; return mix(h,c,smoothstep(0.,-.42,d.y)); }
/* From the side of the sun: what is left of its light behind the nearest film. */
uniform sampler2D tCast; uniform mat4 uCast; uniform vec4 uCastS;
vec4 lit3(vec3 p,float soft){ vec3 q=(uCast*vec4(p,1.)).xyz; vec2 e=abs(q.xy-.5); float in1=smoothstep(.5,.44,max(e.x,e.y)); if(in1<=0.) return vec4(1.,1.,1.,0.); vec4 s=vec4(0.); float hit=0.; for(int i=0;i<4;i++){ vec2 o=vec2(i<2?-1.:1.,mod(float(i),2.)*2.-1.)*soft; vec4 k=texture2D(tCast,q.xy+o); float on=smoothstep(k.a+.4,k.a+1.0,q.z); s.rgb+=mix(vec3(1.),k.rgb,on); hit+=on; } return vec4(mix(vec3(1.),s.rgb*.25,in1),hit*.25*in1); }
vec3 sunlight(){ return mix(vec3(.9,.25,.06),vec3(6.2,2.75,1.15),uDawn)*smoothstep(-.03,.06,uSun.y); }
`;

/** The film itself: x metres to the right of its middle, u metres along. */
const FILM = /* glsl */ `
uniform sampler2D tMap,tPast,tPrint; uniform float uFront,uShift,uBright,uAll; uniform vec4 uGate; uniform vec4 uHandF;
const float PITCH=${f(PITCH)}, HOLEP=${f(HOLE)};
/* How much of the road has become film here. */
float film1(float u){ return smoothstep(0.,1.,(uFront-u)/34.); }
/* Distance to the edge of the nearest hole, less than 0 inside; it grows out of the white line at the side of the road. */
float hole(float x,float u,float k){ float a=smoothstep(.05,.75,k); vec2 q=vec2(abs(x)-mix(4.12,3.70,a),(fract((u+uShift)/HOLEP)-.5)*HOLEP); vec2 h=vec2(mix(.055,.345,a),mix(.70,.245,a)); float r=.12*a; vec2 e=abs(q)-h+r; return length(max(e,0.))+min(max(e.x,e.y),0.)-r; }
vec4 which(float u){ return texelFetch(tMap,ivec2(int(floor(u/PITCH+.5))+${FIRST},0),0)*255.; }
/* id: 0–5 the projects, 10–15 what lies behind, 20 nothing yet. */
vec3 image(float id,vec2 uv,float lod){ if(id>19.5) return vec3(.0); if(id>9.5){ float k=id-10.; vec2 c=vec2(mod(k,3.),1.-floor(k/3.)); vec3 a=textureLod(tPast,(c+clamp(uv,.006,.994))/vec2(3.,2.),max(lod-1.,0.)).rgb; return a*a*1.5; } return pic(id,uv,lod,.004); }
/* Colour of the film where light comes through it. pic1: how much of a picture is here. */
vec3 tint(float x,float u,float lod,float k,vec4 w,out float pic1){ vec2 q=vec2(x,(fract(u/PITCH+.5)-.5)*PITCH); if(w.g>.5) q.x=-q.x; vec2 e=abs(q)-vec2(${f(FRAME.half)},${f(FRAME.high)}); float d=max(e.x,e.y), px=exp2(lod)*${f((2 * FRAME.half) / PICTURE.high[0])}; pic1=smoothstep(px,-px,d+.03);
  vec3 c=vec3(.50,.158,.030)*mix(.25,1.,smoothstep(3.25,3.36,abs(x))); if(pic1>0.) c=mix(c,image(w.r,q/vec2(${f(2 * FRAME.half)},${f(2 * FRAME.high)})+.5,lod),pic1*smoothstep(.55,1.,k)); return c*mix(.0,1.,smoothstep(.2,.8,k)); }
`;

const VERT = /* glsl */ `
attribute float aI; attribute vec2 aX; uniform highp sampler2D tWay,tPluck; uniform float uTime,uCalm; uniform vec2 uGone; uniform vec4 uPluck; varying vec3 vP,vN,vT; varying vec3 vX;
vec4 way(int i,int row){ return texelFetch(tWay,ivec2(i%1024,(i/1024)*3+row),0); }
/* What the hand and the wind do to it: metres away from its place. */
float pluck(float x,float u){ float c=(u-uPluck.x)/${f(CELLS.step)}+${f(CELLS.count / 2)}; float s=0.; if(c>1.&&c<${f(CELLS.count - 2)}){ int i=int(c); vec2 a=mix(texelFetch(tPluck,ivec2(i,0),0).xy,texelFetch(tPluck,ivec2(i+1,0),0).xy,fract(c)); s=mix(a.x,a.y,x*.5+.5); } return s; }
void main(){ int i=int(aI+.5); vec4 a=way(i,0); vec3 T=way(i,1).xyz, N=way(i,2).xyz, S=cross(T,N); float x=aX.x, u=a.w;
  float wind=uCalm*(.030*sin(u*.31-uTime*1.1+x*.5)+.012*sin(u*.83+uTime*1.7-x)); float h=pluck(x,u)+wind+.05*uCalm*x*x; float d=.3; float du=(pluck(x,u+d)-pluck(x,u-d))/(2.*d)+uCalm*(.0093*cos(u*.31-uTime*1.1+x*.5)), dx=(pluck(1.,u)-pluck(-1.,u))/${f(WIDE)}+uCalm*x*.1/${f(WIDE / 2)};
  vP=a.xyz+S*x*${f(WIDE / 2)}+N*(h+aX.y*.022); vN=normalize(N-T*du-S*dx); vT=T; vP.y-=aI<${f(RIDE.count - 0.5)}?uGone.x:uGone.y; vX=vec3(x*${f(WIDE / 2)},u,aX.y); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`;

/** Ribbons between samples; `pieces`: first sample and how many. */
function ribbon(pieces: [number, number][], low: boolean) {
  const across = low ? [-1, 0, 1] : [-1, -0.5, 0, 0.5, 1];
  const I: number[] = [];
  const X: number[] = [];
  const ix: number[] = [];
  for (const [at, n] of pieces) {
    const strip = (row: [number, number][]) => {
      const o = I.length;
      for (let i = 0; i < n; i++) {
        for (const [x, h] of row) {
          I.push(at + i);
          X.push(x, h);
        }
      }
      for (let i = 0; i < n - 1; i++)
        for (let j = 0; j < row.length - 1; j++) {
          const a = o + i * row.length + j;
          ix.push(a, a + 1, a + row.length, a + 1, a + row.length + 1, a + row.length);
        }
    };
    strip(across.map((x) => [x, 0]));
    // It has a body: seen from the edge it is a thin bright line.
    for (const x of [-1, 1]) strip([[x, -1], [x, 1]]);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(new Float32Array(I.length * 3), 3));
  g.setAttribute("aI", new Float32BufferAttribute(I, 1));
  g.setAttribute("aX", new Float32BufferAttribute(X, 2));
  g.setIndex(ix);
  return g;
}

const floats = (data: Float32Array, h: number) => {
  const t = new DataTexture(data, 1024, h, RGBAFormat, FloatType);
  t.minFilter = t.magFilter = NearestFilter;
  t.needsUpdate = true;
  return t;
};

/** Which picture is where: number, read from the back, own light. */
function list(tall: boolean) {
  const d = new Uint8Array(2048 * 4);
  const r = rng(12);
  // The journey so far, in its order, then whatever comes.
  const past = [0, 1, 2, 3, 4, 5];
  for (let i = 0; i < 2048; i++) d.set([10 + past[(i + 6000) % 6], 0, 96 + Math.floor(r() * 50), 0], i * 4);
  const put = (n: number, id: number, turned: boolean, light = 128) => d.set([id, turned ? 1 : 0, light, 0], (n + FIRST) * 4);
  // Before each stop the same picture a few times, as on every film.
  STOPS.forEach((u, i) => {
    const n = Math.round(u / PITCH);
    for (let j = -3; j <= 3; j++) put(n + j, j === -1 || (tall && j === -2) ? 20 : i, i > 1);
  });
  for (let n = Math.round(STOPS[1] / PITCH) + 9; n < Math.round(STOPS[3] / PITCH) - 3; n++) if (d[(n + FIRST) * 4] > 9) put(n, 10 + (n % 6), true);
  for (let n = Math.round(STOPS[3] / PITCH) + 4; n < 220; n++) put(n, n % 4 === 0 ? (n / 4) % 6 : 10 + ((n * 5) % 6), n % 2 === 0, 110);
  const five = Math.round(FIFTH / PITCH);
  for (let j = -3; j <= 3; j++) put(five + j, j === -1 || (tall && j === -2) ? 20 : 4, false);
  for (let k = 0; k < TURNS; k++) {
    const m = middle(k);
    for (let j = -60; j <= 60; j++) put(m + j, j % 3 === 0 ? (Math.abs(j / 3) + k) % 6 : 10 + ((Math.abs(j) + k * 2) % 6), false, 100);
    // At the end three loops show two projects each, and nothing round them.
    if (k > 0 && k < TURNS - 1) {
      for (let j = -4; j <= 5; j++) put(m + j, 20, false);
      put(m + 1, k - 1, false, 255);
      put(m, k + 2, false, 255);
    }
  }
  const t = new DataTexture(d, 2048, 1, RGBAFormat, UnsignedByteType);
  t.needsUpdate = true;
  return t;
}

/** What is printed along the edge of every film, small and glowing. */
function print() {
  const cv = document.createElement("canvas");
  cv.width = 2048;
  cv.height = 64;
  const g = cv.getContext("2d")!;
  g.fillStyle = "#000";
  g.fillRect(0, 0, 2048, 64);
  g.fillStyle = "#fff";
  g.textBaseline = "middle";
  g.font = `600 38px ${displayFont()}`;
  g.fillText("VG SAFETY FILM", 40, 34);
  g.fillText("5802", 560, 34);
  for (let i = 0; i < 4; i++) {
    const x = 760 + i * 330;
    g.beginPath();
    g.moveTo(x, 18);
    g.lineTo(x + 24, 32);
    g.lineTo(x, 46);
    g.fill();
    g.fillText(`${12 + (i >> 1)}${i % 2 ? "A" : ""}`, x + 38, 34);
    for (let k = 0; k < 9; k++) if ((i * 7 + k * 5) % 3) g.fillRect(x + 150 + k * 12, 18, 6, 28);
  }
  const t = new CanvasTexture(cv);
  t.colorSpace = NoColorSpace;
  t.wrapS = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.anisotropy = 8;
  return t;
}

export function looks(u: U, low: boolean, past: Texture, r: WebGLRenderer, tall: boolean) {
  const rows = Math.ceil((RIDE.count + CROSS.count) / 1024);
  const still = new Float32Array(rows * 1024 * 12);
  [RIDE, CROSS].forEach((s, k) => {
    for (let i = 0; i < s.count; i++) {
      const at = i + k * RIDE.count;
      const o = Math.floor(at / 1024) * 3072 + (at % 1024);
      for (let j = 0; j < 3; j++) still.set(s.data.subarray(i * 12 + j * 4, i * 12 + j * 4 + 4), (o + j * 1024) * 4);
    }
  });
  const loops = new Loops();
  const moving = floats(loops.data, loops.data.length / 4096);
  const way = floats(still, rows * 3);
  past.colorSpace = NoColorSpace;
  past.minFilter = LinearMipmapLinearFilter;
  past.generateMipmaps = true;
  past.needsUpdate = true;
  Object.assign(u, { tMap: { value: list(tall) }, tPast: { value: past }, tPrint: { value: print() } });
  [u.tMap, u.tPast, u.tPrint].forEach((t) => r.initTexture(t.value as Texture));
  const one = { ...u, tWay: { value: way }, uRun: { value: 0 }, uIsLoop: { value: 0 } };
  const two = { ...u, tWay: { value: moving }, uRun: u.uSpin, uGone: { value: new Vector2() }, uIsLoop: { value: 1 } };
  const G1 = ribbon([[0, RIDE.count], [RIDE.count, CROSS.count]], low);
  const G2 = ribbon(loops.pieces, low);

  const surface = /* glsl */ `varying vec3 vP,vN,vT,vX; ${COMMON}${LANTERNS(low)}${TRACE}${BEYOND}${FILM}
  uniform sampler2D tRockN; uniform float uRun,uIsLoop,uLock,uShow; uniform vec4 uOne; uniform vec3 uOneE,uOneX,uOneD; uniform float uLit;
  ${ASPHALT}
  void main(){ vec3 V=vP-uEye; float t=length(V); V/=t; float x=vX.x, u=vX.y+uRun; vec3 far=beyond(V); float sunny=pow(max(dot(V,uSun),0.),90.); float k=uIsLoop>.5?1.:film1(vX.y);
    vec3 T=normalize(vT), N=normalize(vN); float side=dot(N,V)<0.?1.:-1.; N*=side; vec3 S=cross(T,N);
    if(abs(vX.z)>.01){ gl_FragColor=vec4(mix(vec3(.03),vec3(1.5,.50,.10)*(.30+dot(far,vec3(.5)))*(1.+6.*sunny),k),t); return; }
    float h=hole(x,u,k), px=fwidth(x)+fwidth(vX.y); px=max(px*.6,.004); float open=smoothstep(.80,.97,k); if(open>.5&&h<-px*1.2) discard;
    float cov=smoothstep(px,-px,h)*min(1.,.30/px);
    vec3 c=vec3(0.); vec3 road=vec3(0.); if(k<.995) road=asphalt(V,t,x,vX.y+uShift);
    if(k>.004){ float lod=clamp(log2(max(length(dFdx(vX.xy)),length(dFdy(vX.xy)))*${f(PICTURE.high[0] / (2 * FRAME.half))}),0.,8.); vec4 w=which(u); float p1; vec3 c0=tint(x,u,lod,k,w,p1);
      // Light behind it: the sky, and a lamp for the picture that is told about.
      float n=floor(u/PITCH+.5), mine=step(abs(n-uGate.x),.5); float lamp=mix(uAll*(.55+w.b/255.*.9),mine>.5?1.:.035,uGate.y); if(w.b>250.) lamp=uShow; else lamp*=1.-uShow*.85*uIsLoop; float gain=w.r<6.?w.b>250.?1.:1.:.8; vec2 g=vec2(x,vX.y)-uHandF.xy; lamp*=1.+uHandF.z*.42*exp(-dot(g,g)*.55);
      vec3 back=mix(vec3(dot(far,vec3(.42,.44,.14))),far,.4)*1.15+.10; vec3 body=mix(c0*(far*1.5+vec3(.10,.06,.05)),c0*(vec3(1.,.965,.92)*uBright*lamp*gain*(w.r<6.?uWR[int(w.r)].z:1.)+back*.10*(1.-uShow)),p1);
      // From one single place all loops show parts of one picture.
      if(uLock>.001&&uIsLoop>.5){ vec3 e=vP-uOneE; float z=dot(e,uOneD); vec2 o=vec2(dot(e,uOneX),e.y)/max(z,1.)/uOne.xy*.5+.5; vec2 m=abs(o-.5)-.5; float in1=smoothstep(.003,-.003,max(m.x,m.y))*step(1.,z); float lod2=clamp(log2(max(length(dFdx(o)),length(dFdy(o)))*${f(PICTURE.high[0])}),0.,8.); body=mix(body*(1.-.86*uLock),pic(5.,o,lod2,.002)*vec3(1.,.965,.92)*uBright*1.4*uWR[5].z,in1*uLock); p1=max(p1*(1.-uLock),in1*uLock); }
      // The sun itself behind it.
      body+=c0*sunlight()*sunny*mix(.5,.16,uGate.y);
      // Small print at both edges; fine scratches, dust.
      float near=exp(-t*.05); vec2 pr=vec2(u/${f(PRINT)},(abs(x)-4.10)/.42); if(side*x>0.) pr.x=-pr.x; if(pr.y>0.&&pr.y<1.) body+=vec3(1.7,.62,.13)*texture2D(tPrint,pr).r*smoothstep(.5,1.,k)*(.45+.55*near);
      float scr=smoothstep(.985,1.,vn(vec2(x*36.,u*.12)))*near, dust=smoothstep(.93,1.,vn(vec2(x,u)*21.))*near; body*=1.-.22*scr-.3*dust;
      // Light from the front: the sun, coloured by film that it has passed before, and the sky in the gloss.
      vec4 K=lit3(vP+N*.05,.0009); float d=max(dot(N,uSun),0.); vec3 L=sunlight()*K.rgb*d; c=body+L*(vec3(.020,.012,.009)+c0*.10)+beams(vP)*(.012+c0*.05)*max(dot(N,-V),0.)*under(vP);
      vec3 m=normalize(N+S*(.018*x+.010*sin(x*2.1+u*.05))+T*(vn(vec2(u*.35,x*.22+3.))-.5)*.055+S*(vn(vec2(x*52.,u*.35))-.5)*.030*near); vec3 R=reflect(V,m); float F=.040+.96*pow(1.-clamp(dot(-V,m),0.,1.),5.); vec3 env=beyond(R); float so=max(dot(R,uSun),0.); env+=sunlight()*K.rgb*(pow(so,900.)*9.+pow(so,60.)*.35); c=c*(1.-F)+env*F*(1.+1.5*scr);
      // Every hole has a bright inner edge.
      c+=vec3(1.4,.46,.09)*exp(-max(h,0.)*22.)*(.10+dot(far,vec3(.16)))*open; }
    c=mix(road,c,smoothstep(.02,.9,k)); vec3 line=mix(vec3(.50,.42,.34)*(beams(vP)*.5+heaven(vec3(0.,1.,0.))*2.+.25*k),far,open); c=mix(c,line,cov*smoothstep(.02,.2,k));
    gl_FragColor=vec4(c,t); }`;
  const mat = (uniforms: U) => new ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: surface, side: DoubleSide, blending: NoBlending });
  // As the sun sees it: what it lets through, and how far away it is.
  const shade = (uniforms: U) => new ShaderMaterial({ uniforms, vertexShader: VERT, side: DoubleSide, blending: NoBlending, fragmentShader: `varying vec3 vP,vN,vT,vX; uniform vec4 uCastS; uniform mat4 uCast; uniform float uRun,uIsLoop,uLock; ${TRACE}${FILM}
  void main(){ float x=vX.x,u=vX.y+uRun,k=uIsLoop>.5?1.:film1(vX.y); if(abs(vX.z)<.01&&k>.9&&hole(x,u,k)<0.) discard; float p; vec3 c=tint(x,u,4.2,k,which(u),p); c=mix(c*.9,sqrt(max(c,0.))*1.15+.02,p); gl_FragColor=vec4(c,(uCast*vec4(vP,1.)).z); }` });
  const parts = [G1, G2].map((g, i) => {
    const o = new Mesh(g, mat(i ? two : one));
    const s = new Mesh(g, shade(i ? two : one));
    o.frustumCulled = s.frustumCulled = false;
    return { o, s };
  });

  // The low walls beside the road. They lose their ground and fall away.
  const walls = parapet(u, low);

  // The roll: both faces, wound of very many thin layers, and the wall of its hole.
  const roll = new BufferGeometry();
  const Q: number[] = [];
  const ix: number[] = [];
  const n = low ? 96 : 192;
  for (let i = 0; i <= n; i++) for (const [e, s] of [[0, 1], [1, 1], [0, -1], [1, -1]]) Q.push((i / n) * Math.PI * 2, e, s);
  for (let i = 0; i < n; i++)
    for (const [a, b] of [[0, 1], [2, 3], [0, 2]]) {
      const [p, q] = [i * 4, i * 4 + 4];
      ix.push(p + a, q + a, p + b, p + b, q + a, q + b);
    }
  roll.setAttribute("position", new Float32BufferAttribute(Q, 3));
  roll.setIndex(ix);
  const disc = new Mesh(roll, new ShaderMaterial({
    uniforms: u, blending: NoBlending, side: DoubleSide,
    vertexShader: "uniform vec4 uRoll; uniform vec3 uRollM,uOneX,uOneD; varying vec3 vP,vA; varying vec2 vR; void main(){ float r=mix(uRoll.x,uRoll.y,position.y), a=position.x; vec3 o=cos(a)*vec3(0.,1.,0.)+sin(a)*uOneD; vP=uRollM+o*r+uOneX*position.z*" + f(WIDE / 2) + "; vA=o; vR=vec2(r,position.z); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }",
    fragmentShader: `varying vec3 vP,vA; varying vec2 vR; ${COMMON}${BEYOND} uniform vec4 uRoll; uniform vec3 uOneX,uOneD,uRollM;
    void main(){ vec3 V=vP-uEye; float t=length(V); V/=t; vec3 e=vP-uRollM; e-=uOneX*dot(e,uOneX); float r=length(e); vec3 o=e/max(r,1e-3); vec3 tg=cross(uOneX,o); vec4 K=lit3(vP,.0012);
      if(abs(vR.y)<.995){ // Inside the hole.
        vec3 N=-o; vec3 R=reflect(V,N); float F=.05+.95*pow(1.-clamp(dot(-V,N),0.,1.),5.); gl_FragColor=vec4(vec3(.10,.036,.010)*(.5+heaven(vec3(0.,1.,0.))*2.)+beyond(R)*F+vec3(.9,.28,.05)*exp(-(1.-abs(vR.y))*6.)*.5,t); return; }
      float a=atan(dot(o,uOneD),o.y)-uRoll.z; float px=fwidth(r); float fine=vn(vec2(r*31.,a*1.3))*.5+vn(vec2(r*9.,a*.7+4.))*.5; float layer=mix(.5,abs(fract(r*14.)-.5)*2.,smoothstep(.05,.012,px)); vec3 N=normalize(uOneX*sign(vR.y)+o*(fine-.5)*.10);
      // Light runs over it in two long fans, as over every wound thing.
      vec3 H=normalize(uSun-V); float an=dot(H,tg); float fan=exp(-an*an*70.)*pow(max(dot(H,N),0.),1.5); vec3 up=normalize(vec3(0.,1.,0.)-V); float an2=dot(up,tg); float fan2=exp(-an2*an2*26.);
      vec3 al=mix(vec3(.030,.013,.007),vec3(.125,.046,.014),fine)*(.55+.6*layer); vec3 c=al*(heaven(normalize(N+vec3(0.,.4,0.)))*2.4+.16)+vec3(1.,.42,.13)*(fan*sunlight()*K.rgb*.16+fan2*(heaven(vec3(0.,1.,0.))+.10)*.45)*(.35+.9*fine)*(.6+.5*layer);
      // Thin film lets light in at both ends of the winding.
      c+=vec3(1.3,.40,.07)*(exp(-(r-uRoll.x)*3.2)*.55+exp(-(uRoll.y-r)*5.)*.8); vec3 R=reflect(V,N); c+=beyond(R)*(.03+.5*pow(1.-clamp(dot(-V,N),0.,1.),5.)); gl_FragColor=vec4(c,t); }`,
  }));
  const group = new Group();
  group.add(walls, ...parts.map((p) => p.o), disc);
  group.children.forEach((o) => (o.frustumCulled = false));
  /** On a phone held upright the words need two dark frames under the picture. */
  const shape = (tall: boolean) => {
    (u.tMap.value as Texture).dispose();
    u.tMap.value = list(tall);
  };
  return { shape, group, walls, ride: parts[0].o, coil: parts[1].o, disc, shades: parts.map((p) => p.s), loops, moving };
}

/** Needs NOISE, HEAVEN and CLOUDS: the sky as far as it goes, and under it a sea of clouds. */
export const DEEP = /* glsl */ `
uniform vec3 uEye;
vec4 clouds1(vec3 d){ float T=(uEye.y-(${f(CLOUD)}))/max(-d.y,1e-4); vec2 w=vec2(uTime*.9,uTime*.4), p=uEye.xz+d.xz*T; const float L=.0068; vec2 g=normalize(uSun.xz);
  float h=fb((p+w)*L+fb((p-w)*L*.5)*1.3); p-=d.xz/max(-d.y,.12)*(h-.45)*26.; vec2 q=(p+w)*L+fb((p-w)*L*.5)*1.3; h=fb(q); float h2=fb(q+g*.16); float s=clamp(.38+(h-h2)*5.2,0.,1.), a=az(d);
  vec3 dark=mix(vec3(.026,.022,.030),vec3(.060,.043,.052),uDawn), bright=mix(vec3(.10,.050,.036),mix(vec3(.50,.292,.228),vec3(2.1,.86,.34),pow(a,2.2)),uDawn); vec3 c=mix(dark,bright,s*smoothstep(.16,.66,h)+.08*h); return vec4(mix(haze(vec3(d.x,0.,d.z))*1.05,c,exp(-T*.0011)),T); }
vec4 deep(vec3 d){ if(d.y>-.012) return vec4(skies(d),900.); vec4 c=clouds1(d); return vec4(mix(skies(vec3(d.x,.0,d.z)),c.rgb,smoothstep(-.012,-.035,d.y)),min(c.a,900.)); }
`;
export type Looks = ReturnType<typeof looks>;
