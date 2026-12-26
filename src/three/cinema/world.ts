/** Pier, sea, the sheets of water and everything that falls from them. The pier runs along z; its head is at 0, the open sea lies towards -z. */
import {
  BufferGeometry, CustomBlending, DoubleSide, Float32BufferAttribute, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NoBlending, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, SrcAlphaFactor, ZeroFactor,
} from "three";
import { COMMON, EMBER, LANTERNS } from "../drive/glsl";
import { BELOW, DECK, DECKY, GAP, HEAD, INNER, JOIN, RING, ringAt, SEAM } from "../drive/shore";
import { BURNING } from "../drive/lights";
import { ADD, type U } from "../drive/world";
import { NOISE as NOISED } from "../glsl";
import { TILE } from "../ocean";
import { f, rng } from "../util";
import { CRAG, crags, rafts, RAFTS } from "./afloat";
import { CAUSTIC, COUNT, PICTURE, SCENE, SHADE, SHEET, TRACE } from "./trace";

export { DECK, HEAD, JOIN, RING, ringAt };

const BASE = (low: boolean) => `${COMMON}${LANTERNS(low)}${TRACE}${SCENE} ${DECKY} uniform vec4 uRingL[${RING}]; uniform float uShift;
vec3 road(vec3 p){ return vec3(uShift-p.z,p.x,p.y-deckY(p.z)); }
vec3 onroad(vec3 d){ return vec3(-d.z,d.y,d.x); }
/* The rows end where the round place begins; there others stand. */
float rows(float z){ return smoothstep(${f(JOIN - 3)},${f(JOIN + 7)},z); }
vec3 lamps(vec3 p,vec3 n){ vec3 c=vec3(0.); float w=rows(p.z); if(w>0.) c=lit(road(p),onroad(n))*w; if(w<1.){ float s=0.; for(int i=0;i<${RING};i++){ vec3 l=uRingL[i].xyz-p; float q=dot(l,l); s+=uRingL[i].w*max(dot(l,n)/sqrt(q)*.86+.14,0.)/(q+.35); } c+=${EMBER}*s*6.8*(1.-w); } return c; }
vec3 streaks(vec3 p,vec3 d,float rough){ vec3 c=vec3(0.); float w=rows(p.z); if(w>0.) c=strokes(road(p),onroad(d),rough)*w; if(w<1.){ float s=0.; for(int i=0;i<${RING};i++){ vec3 l=uRingL[i].xyz-p; float t=dot(l,d); if(t<=0.) continue; vec3 e=l-d*t; float a=.20+rough*t*.16, h=.34+rough*t*1.35; s+=uRingL[i].w*exp(-(e.x*e.x+e.z*e.z)/(a*a)-e.y*e.y/(h*h))*(.075/(a*h)); } c+=${EMBER}*s*2.6*(1.-w); } return c; }
/* Metres to the wall that goes round, inside. */
float inside(vec2 p){ float a=${f(INNER)}-abs(p.x), b=${f(HEAD)}-length(p); return p.y>${f(JOIN)}?a:max(b,min(a,p.y)); }
`;

/** What was built for a level road goes down with it, and up again; the walls stand on the ground of the sea. */
const risen = `varying vec3 vP,vN; ${DECKY} void main(){ vP=position; vP.y=position.y<0.?-6.:position.y-${f(DECK)}+deckY(position.z); vN=normal; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`;
const STONE = /* glsl */ `uniform sampler2D tRockC,tRockN;
vec3 tri(sampler2D s,vec3 p,vec3 w){ return texture2D(s,p.zy).rgb*w.x+texture2D(s,p.xz).rgb*w.y+texture2D(s,p.xy).rgb*w.z; }
vec3 bump(vec3 p,vec3 n,vec3 w,float k){ vec2 a=texture2D(tRockN,p.zy).xy-.5, b=texture2D(tRockN,p.xz).xy-.5, c=texture2D(tRockN,p.xy).xy-.5; return normalize(n+(vec3(0.,a.y,a.x)*w.x+vec3(b.x,0.,b.y)*w.y+vec3(c.x,c.y,0.)*w.z)*k); }`;

/** Metres between two rows of corners along the pier. */
const STEP = 4;
function deck() {
  const p: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) => p.push(...a, ...b, ...c, ...a, ...c, ...d);
  const y = DECK;
  for (let z = SEAM; z > JOIN; z -= STEP) quad([-6, y, z], [6, y, z], [6, y, Math.max(JOIN, z - STEP)], [-6, y, Math.max(JOIN, z - STEP)]);
  const n = 72;
  for (let i = 0; i < n; i++) {
    const [a, b] = [(i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2];
    const at = (q: number, k: number) => [(Math.sin(q) * HEAD * k) / 3, y, (Math.cos(q) * HEAD * k) / 3];
    for (let k = 0; k < 3; k++) quad(at(b, k), at(b, k + 1), at(a, k + 1), at(a, k));
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(p, 3));
  g.setAttribute("normal", new Float32BufferAttribute(p.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

/** The low wall, along both sides and round the place, down to the water; open in front. */
function rim(low: boolean) {
  const g = new BufferGeometry();
  const p: number[] = [];
  const nn: number[] = [];
  const face = (a: number[], b: number[], c: number[], d: number[]) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n) || 1;
    p.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let i = 0; i < 6; i++) nn.push(n[0] / l, n[1] / l, n[2] / l);
  };
  const W = 0.4;
  const run = (points: number[][], high: number) => {
    for (let i = 0; i < points.length - 1; i++) {
      const [a, b] = [points[i], points[i + 1]];
      const at = (q: number[], out: number, y: number) => [q[0] + q[2] * out, DECK + y, q[1] + q[3] * out];
      const prof: [number, number][] = [[0, 0], [0, high], [W, high], [W, -DECK - 1.5]];
      for (let k = 0; k < 3; k++) face(at(a, ...prof[k]), at(b, ...prof[k]), at(b, ...prof[k + 1]), at(a, ...prof[k + 1]));
    }
  };
  const cap = (q: number[], h: number) => {
    const at = (out: number, y: number) => [q[0] + q[2] * out, DECK + y, q[1] + q[3] * out];
    face(at(0, 0), at(W, 0), at(W, h), at(0, h));
  };
  const from = Math.PI - Math.asin(INNER / HEAD);
  for (const s of [1, -1]) {
    const side: number[][] = [];
    for (let z = SEAM; z > JOIN; z -= STEP) side.push([s * INNER, z, s, 0]);
    side.push([s * INNER, JOIN, s, 0]);
    run(side, 0.74);
    const arc = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => {
      const t = a + ((b - a) * i) / n;
      return [s * Math.sin(t) * HEAD, -Math.cos(t) * HEAD, s * Math.sin(t), -Math.cos(t)];
    });
    const round = arc(from, GAP, low ? 20 : 36);
    run(round, 0.74);
    cap(round[round.length - 1], 0.74);
    run(arc(GAP, 0, 10), 0.02);
  }
  g.setAttribute("position", new Float32BufferAttribute(p, 3));
  g.setAttribute("normal", new Float32BufferAttribute(nn, 3));
  return g;
}

/** A fan round the eye, fine near by: only there the waves have a body. */
function fan(low: boolean) {
  const [n, m] = low ? [96, 60] : [168, 110];
  const p: number[] = [];
  const ix: number[] = [];
  for (let j = 0; j <= m; j++) {
    const r = j === 0 ? 0 : 0.35 * Math.pow(3000 / 0.35, (j - 1) / (m - 1));
    for (let i = 0; i < n; i++) p.push(Math.sin((i / n) * Math.PI * 2) * r, 0, Math.cos((i / n) * Math.PI * 2) * r);
  }
  for (let j = 0; j < m; j++)
    for (let i = 0; i < n; i++) {
      const [a, b, c, d] = [j * n + i, j * n + ((i + 1) % n), (j + 1) * n + i, (j + 1) * n + ((i + 1) % n)];
      ix.push(a, c, b, b, c, d);
    }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(p, 3));
  g.setIndex(ix);
  return g;
}

/** Light over what is there by its own share; the distance in the last channel stays. */
const OVER = { transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor } as const;

/** The same sheet once more: it writes only its distance, and only where it hides what is behind it. */
function cover(m: ShaderMaterial) {
  const at = m.fragmentShader.lastIndexOf("gl_FragColor=vec4(c,cover)");
  return new ShaderMaterial({
    uniforms: m.uniforms, side: DoubleSide, transparent: true, blending: CustomBlending, blendSrc: ZeroFactor, blendDst: OneFactor, blendSrcAlpha: OneFactor, blendDstAlpha: ZeroFactor,
    vertexShader: m.vertexShader, fragmentShader: `${m.fragmentShader.slice(0, at)}if(cover<.35) discard; gl_FragColor=vec4(0.,0.,0.,t); }`,
  });
}

/** Running water without a grid in it. foam(): a.x along the edge, a.y down the way it runs, v how far it has run. */
const FOAM = /* glsl */ `
vec2 gv(vec2 i){ float a=h21(i)*6.2832; return vec2(cos(a),sin(a)); }
float gn(vec2 p){ vec2 i=floor(p),f=p-i,w=f*f*f*(f*(f*6.-15.)+10.); return clamp(.5+.74*mix(mix(dot(gv(i),f),dot(gv(i+vec2(1,0)),f-vec2(1,0)),w.x),mix(dot(gv(i+vec2(0,1)),f-vec2(0,1)),dot(gv(i+1.),f-1.),w.x),w.y),0.,1.); }
float foam(vec2 a,float v){ vec2 b=vec2(a.x,a.y-v)*.45; a+=(vec2(gn(b),gn(b+vec2(9.3,4.1)))-.5)*vec2(.45,.9); return gn(vec2(a.x*.66,(a.y-v)*.24))*.42+gn(vec2(a.x*2.3+a.y*.11,(a.y-v*1.06)*.50)+17.3)*.27+gn(vec2(a.x*6.3-a.y*.23,(a.y-v*1.13)*1.25)+41.7)*.19+gn(vec2(a.x*15.7+a.y*.4,(a.y-v*1.2)*3.4)+83.1)*.12; }`;

export const DROPS = { high: 1100, low: 380 };

export function world(u: U, low: boolean, skip = -1) {
  const g = new Group();
  const add = (geometry: BufferGeometry, m: ShaderMaterial, order: number) => {
    const o = new Mesh(geometry, m);
    o.frustumCulled = false;
    o.renderOrder = order;
    g.add(o);
    return o;
  };

  // The pier: the road goes on as it was, then dressed stone round the place where the car stops. Wet, all of it.
  add(deck(), new ShaderMaterial({
    uniforms: u, blending: NoBlending, side: DoubleSide, vertexShader: risen,
    fragmentShader: `varying vec3 vP,vN; ${BASE(low)} uniform float uFlow; uniform sampler2D tMir,tRockN,tRockC; uniform float uMirror; uniform vec2 uRes; ${FOAM}${CAUSTIC}${SHADE}
    void main(){ float in1=inside(vP.xz); if(in1<-.3) discard; vec3 V=vP-uEye; float t=length(V); V/=t; vec3 r=road(vP); vec2 q=r.xy; float near=exp(-t*.055), place=1.-smoothstep(${f(JOIN + 1)},${f(JOIN + 1.06)},vP.z);
      float big=vn(q*vec2(.09,.55)+3.)*.6+vn(q*vec2(.31,.9))*.4; float grit=vn(q*38.)*.6+vn(q*81.)*.4; vec4 tx=texture2D(tRockN,q*.55), tx2=texture2D(tRockN,q*.13+.3);
      float lane=abs(abs(q.y)-2.25), track=exp(-pow((lane-.78)/.30,2.))*(1.-place); float edge=abs(q.y);
      float wet=clamp(smoothstep(.30,.72,big+.10*(tx2.x-.5)+track*.10),0.,1.); wet=.35+.65*wet;
      vec3 al=vec3(.046,.041,.040)*(.72+.62*grit*near+.28*(1.-near))*(1.-.25*track)*(1.-.35*wet);
      float px=fwidth(q.y)*.7+.004; float dash=smoothstep(.02,-.02,abs(fract(q.x/9.)-.5)-.17); float line=smoothstep(.055+px,.055-px,abs(edge-4.12))+smoothstep(.06+px,.06-px,abs(q.y))*dash; line*=min(1.,.11/px*.5+.2)*(.70+.45*grit)*(1.-.35*smoothstep(.5,.8,big))*(1.-place)*smoothstep(${f(JOIN + 2)},${f(JOIN + 7)},vP.z); al=mix(al,vec3(.50,.42,.34),clamp(line,0.,1.)*.85);
      // Slabs in rings round the middle; water stands in the joints.
      float R0=length(vP.xz), ring=R0/1.55, id=floor(ring), n=max(6.,floor(id*4.+4.)), a=atan(vP.x,vP.z)/6.2832*n+id*.37; float gw=fwidth(ring)*.8, joint=min(abs(fract(ring)-.5),1.)*1.; joint=smoothstep(.5-.011-gw,.5-.004,abs(fract(ring)-.5)); float aw=fwidth(R0)*n/(6.2832*max(R0,1.)); float j2=smoothstep(.5-.02*n/(6.2832*max(R0,1.))-aw,.5-.004,abs(fract(a)-.5)); joint=max(joint,j2)*place*near;
      float slab=h21(vec2(id,floor(a))+3.); vec3 st=vec3(.150,.134,.125)*(.55+.9*texture2D(tRockC,vP.xz*.31+slab*3.).g)*(.75+.5*slab); al=mix(al,st*(1.-.45*wet)*(1.-.8*joint),place); wet=mix(wet,min(1.,wet+.25*joint),place);
      vec2 b=((tx.xy-.5)*.50*near+(tx2.xy-.5)*.16)*(1.-.80*wet)+(tx2.xy-.5)*.020; b+=(vec2(slab,h21(vec2(floor(a),id)))-.5)*.012*place; vec3 m=normalize(vec3(b.y,1.,-b.x-(deckY(vP.z+1.)-deckY(vP.z-1.))*.5));
      float ao=(.35+.65*smoothstep(0.,.9,in1)), sh=under(vP)*ao; float g=max(dot(m,-V),0.);
      float ca=onground(vP,t), sd=shade(vP); vec3 E=lamps(vP,m)*sh+glow(vP,m)*sh*3.1416*sd*(.8+1.5*ca*ca); vec3 B=beams(vP);
      vec3 c=al*(E+heaven(normalize(m+vec3(0.,.2,0.)))*sh*2.+B*(.45+m.y*.25));
      vec3 R=reflect(V,m); R.y=abs(R.y)+.002; float F=.022+.978*pow(1.-clamp(dot(-V,m),0.,1.),5.); F*=mix(.35,1.,wet);
      vec3 env=heaven(R); vec4 w=walls(vP,normalize(mix(R,reflect(V,vec3(0.,1.,0.)),.35)),mix(.22,.035,wet),-1); env=mix(env,w.rgb,w.a); vec3 s=streaks(vP,R,mix(.30,.085,wet)+.05*(1.-near))*(1.-w.a*.5);
      if(uMirror>.001){ vec4 k=vec4(0.); vec2 uv=gl_FragCoord.xy/uRes; float sp=.0016+.007*(1.-wet); for(int i=0;i<5;i++){ float a=float(i)-2.; k+=texture2D(tMir,uv+m.xz*.9*vec2(.22,.5)+vec2(0.,a*sp)); } k*=.2*uMirror; env=mix(env,k.rgb/max(k.a,.001),clamp(k.a,0.,1.)); s*=1.-clamp(k.a,0.,1.); }
      c+=(env*sh+s*(.35+.65*sh))*F;
      // It has just come up: the sea runs off it to both sides, white in the lanterns' light.
      float po=pour(vP.z); if(po>.002){ float ax=abs(q.y); float bend=(gn(q*.33+uFlow*.05)-.5)*.5; float n=foam(vec2(q.x+bend,ax+gn(q*.9)*.35),uFlow*2.4), n3=clamp((n-.3)*2.,0.,1.); float fo=smoothstep(.70-.42*po,.98-.34*po,n)*po; vec3 up=vec3(0.,1.,0.); c=mix(c,(heaven(up)*2.4+haze(V)*.7+lamps(vP+vec3(0.,.05,0.),up)*.8+B*.10)*(.35+.75*n3),fo*.80); }
      gl_FragColor=vec4(c,t); }`,
  }), 0);

  add(rim(low), new ShaderMaterial({
    uniforms: u, blending: NoBlending, side: DoubleSide, vertexShader: risen,
    fragmentShader: `varying vec3 vP,vN; ${BASE(low)}${STONE}${CAUSTIC}
    void main(){ vec3 V=vP-uEye; float t=length(V); V/=t; vec3 N=normalize(vN); if(dot(N,V)>0.) N=-N; float top=smoothstep(.6,.8,abs(N.y)), near=exp(-t*.05), h=vP.y-deckY(vP.z); vec3 r=road(vP);
      float run=vP.z>${f(JOIN)}?r.x:atan(vP.x,-vP.z)*${f(HEAD)}; vec2 q=vec2(run/1.15,h/.36+.02); float row=floor(q.y); q.x+=row*.5; vec2 e=min(fract(q),1.-fract(q))*vec2(1.15,.36); float gap=mix(1.,smoothstep(.006,.020,min(e.x,mix(e.y,1.,top))),near); float id=h21(floor(q)+17.);
      vec3 w=pow(abs(N),vec3(4.)); w/=w.x+w.y+w.z; vec3 m=bump(vP*.6,N,w,.75); float g=dot(tri(tRockC,vP*.6,w),vec3(.33)); float damp1=max(smoothstep(-1.2,-2.6,h)*step(vP.y,4.),pour(vP.z)*.8); vec3 al=vec3(.140,.112,.098)*(.55+1.3*g)*(.72+.5*id)*(.35+.65*gap)*(1.-.6*damp1);
      float ao=h>-.05?(.45+.55*smoothstep(0.,.4,h)):.8; vec3 c=al*(lamps(vP,m)+glow(vP,m)*3.1416*ao*(.6+1.1*pow(caus(vec2(run,h)*.9,clamp(log2(t*.15),0.,6.)),2.))+heaven(normalize(m+vec3(0.,.3,0.)))*ao*1.2+haze(N)*max(caus(vec2(run,h*1.3)*.8,clamp(log2(t*.15),0.,6.))-.5,0.)*smoothstep(0.,-3.,h)*.9+beams(vP)*max(dot(m,-V)*.7+.3,0.)*.6);
      vec3 R=reflect(V,m); float F=.03+.6*pow(1.-clamp(dot(-V,m),0.,1.),5.); vec4 k=walls(vP,R,.25,-1); c+=(mix(heaven(vec3(R.x,abs(R.y),R.z))*.5*ao,k.rgb,k.a)+streaks(vP,R,.30))*F*gap*(1.+2.*damp1); gl_FragColor=vec4(c,t); }`,
  }), 0);

  // The sea. Every facet follows its own ray into the sky or on to the pictures.
  const sea = add(fan(low), new ShaderMaterial({
    uniforms: u, blending: NoBlending,
    vertexShader: `varying vec3 vP; uniform float uSwell; ${DECKY} uniform vec3 uEye; uniform sampler2D tW; void main(){ vP=position+vec3(uEye.x,0.,uEye.z); float d=length(position.xz); vP.y=(textureLod(tW,vP.xz/${f(TILE)},clamp(log2(d*.12),0.,6.)).a*.9+textureLod(tW,(vP.zx*vec2(1.,-1.))/${f(TILE * 2.7)}+.3,0.).a*1.3)*smoothstep(90.,15.,d)*uSwell;
      // Next to the walls the falling water presses the waves flat.
      if(uPour>.001) vP.y*=1.-.72*uPour*(1.-smoothstep(7.,17.,abs(vP.x)))*smoothstep(-34.,-14.,vP.z)*smoothstep(215.,180.,vP.z);
      // The sea swells over the road before it breaks through.
      if(uPour>.001&&vP.z<200.&&vP.z>-16.){ float y0=deckY(max(vP.z,-10.)); vP.y+=smoothstep(-2.6,-.7,y0)*(1.-smoothstep(-.5,.05,y0))*(1.-smoothstep(5.,13.,abs(vP.x)))*.6*uPour; } gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
    fragmentShader: `varying vec3 vP; ${COMMON}${TRACE}${SCENE}${RAFTS}${CRAG}${DECKY}${BELOW}${FOAM} uniform sampler2D tW; uniform float uFlow,uNew,uLit,uRush;
    void main(){ vec3 V=vP-uEye; float t=length(V); V/=t; vec2 p=vP.xz; float far=1.-exp(-t*.0045); if(p.y>${f(-HEAD)}&&length(p)<${f(HEAD - 0.3)}&&deckY(p.y)>.6) discard;
      vec2 s=texture2D(tW,p/${f(TILE)}).xy*.60+texture2D(tW,(p.yx*vec2(1.,-1.))/${f(TILE * 2.7)}+.3).yx*vec2(-1.,1.)*.60+texture2D(tW,p/${f(TILE * 9.1)}+uTime*.002).xy*.55+texture2D(tW,(p*mat2(.8,.6,-.6,.8))/${f(TILE * 0.19)}).xy*.30*exp(-t*.05);
      s*=mix(.72,.34,far)*(.55+.75*vn(p*.012+uTime*.01));
      // Round the foot of a sheet the water boils, and rings run out from it.
      float boil=0., wash=0.; for(int i=0;i<${COUNT};i++){ if(i>=uN) break; if(uWS[i].x<.01) continue; vec3 R=vec3(uWR[i].x,0.,uWR[i].y), e=vP-uWP[i].xyz; float k=uWH[i].z, x=max(abs(dot(e,R))-${f(SHEET.half - 0.6)}*k,0.), z=dot(e,vec3(-R.z,0.,R.x)); float d=length(vec2(x,z)); float w=min(uWS[i].x*3.,1.); boil+=w*exp(-d*.62)*(1.25-.45*uWS[i].y); float ring=sin(d*1.9-uFlow*3.4)*exp(-d*.13)*w*(.10+.20*(1.-uWS[i].y)); s+=normalize(vec2(e.x,e.z)+1e-3)*ring; }
      // Where the road comes up it is white, and what has run off it hurries on, out to the place where the first sheet will stand.
      if(p.y<215.&&p.y>-46.&&abs(p.x)<60.){ float e=p.y>${f(JOIN)}?max(abs(p.x)-5.7,0.):max(length(p)-${f(HEAD + 0.5)},0.), y0=deckY(max(p.y,-10.)); wash+=pour(p.y)*(exp(-e*.16)*1.05+exp(-e*.9)*.62)+smoothstep(-2.4,-.3,y0)*(1.-smoothstep(.2,1.1,y0))*exp(-e*.45)*(.50+.75*uPour);
        if(uRush<18.){ float w=(p.y-uRush)/(p.y>uRush?9.:3.5); wash+=exp(-w*w)*(1.-smoothstep(10.,19.,abs(p.x)))*1.1*smoothstep(18.,4.,uRush)*(1.-min(uWS[0].x*4.,1.)); } }
      vec3 N=normalize(vec3(-s.x,1.,-s.y)); float cs=max(dot(-V,N),0.); float F=.02+.98*pow(1.-cs,5.); F=mix(F,F*.75,far);
      vec3 R=reflect(V,N); R.y=abs(R.y)*(1.-.3*far)+.05*far+.01; R=normalize(R); vec3 c=mix(heaven(R),haze(R),.35*far); float cr=crags(vP,R,.05+.05*far)*uNew; c=mix(c,haze(V)*.30,cr*.85); vec4 w=walls(vP,R,.045+.05*far,-1); c=mix(c,w.rgb,w.a); float lo=0., se=0.; if(t<260.) { rafts(vP,R,.05,lo,se); lo*=uLit; se*=uLit; } c=(c+${EMBER}*se*3.4)*F;
      // The rising sun, and what is left of the last glow, lie on it as a path of sparks.
      float su=max(dot(R,normalize(vec3(uSun.x,max(uSun.y,.03),uSun.z))),0.); c+=mix(vec3(.55,.13,.026),vec3(5.,1.75,.52),uDawn)*(pow(su,mix(420.,110.,far))*1.8+pow(su,18.)*.10)*(.3+.7*F)*(1.-w.a)*(1.-cr);
      vec3 G=glow(vP,vec3(0.,1.,0.)); c+=(vec3(.0085,.0068,.0072)*(1.+5.*uDawn)+G*vec3(.050,.052,.052)+${EMBER}*lo*.050*(.7+.6*clamp(.5+s.x*2.,0.,1.)))*(1.-F)+${EMBER}*below(p,t,s)*(1.-F*.75)*.95;
      // Foam: white water takes the colour of whatever shines on it.
      float n1=vn(p*1.3+uFlow*.35), n2=vn(p*4.1-uFlow*.5), n3=mix(.5,vn(p*11.+uFlow*.8),exp(-t*.045)); float run=wash>.01?vn(vec2(p.x*.55+n1,p.y*.22)-vec2(sign(p.x)*uFlow*.35,0.))-.5:0.; float fo=smoothstep(.62,1.05,boil*1.15+(n1*.5+n2*.32+n3*.18-.5)*.95); if(wash>.01){ float b1=gn(p*.40-uFlow*.12), b2=gn(mat2(.8,.6,-.6,.8)*p*1.1+uFlow*.22+b1*.6), b3=1.-abs(gn(mat2(.6,.8,-.8,.6)*(p+(b2-.5)*.7)*3.3-uFlow*.4)*2.-1.), b4=gn(mat2(.96,.28,-.28,.96)*p*9.7+uFlow*.6); fo=max(fo,smoothstep(.55,1.04,min(wash,1.35)*.80+(b1-.5)*1.1+(b2-.5)*.85+((b3-.72)*.45+(b4-.5)*.55)*exp(-t*.025)+run*.4)); } float lace=boil>.1?smoothstep(.80,1.,1.-abs(gn(mat2(.8,.6,-.6,.8)*p*2.3+n1*.5+uFlow*.3)*2.-1.))*smoothstep(.10,.5,boil)*(.05+.16*n3):0.; fo=clamp(fo+lace,0.,1.);
      vec3 white=(heaven(vec3(0.,1.,0.))*2.4+haze(V)*.7+G*2.4+beams(vP)*.25)*(.45+.55*mix(n3,n2,.45)); c=mix(c,white*.8,fo*.85);
      gl_FragColor=vec4(c,t); }`,
  }), 2);

  // The sheets of water.
  const sheet = new InstancedBufferGeometry();
  {
    const [n, m] = low ? [64, 40] : [128, 76];
    const p: number[] = [];
    const ix: number[] = [];
    for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) p.push((i / n) * 2 - 1, Math.pow(j / m, 1.15), 0);
    for (let j = 0; j < m; j++)
      for (let i = 0; i < n; i++) {
        const a = j * (n + 1) + i;
        ix.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1);
      }
    sheet.setAttribute("position", new Float32BufferAttribute(p, 3));
    sheet.setIndex(ix);
    sheet.setAttribute("iN", new InstancedBufferAttribute(// The farthest first: they are laid over each other.
      Float32Array.from({ length: COUNT }, (_, i) => COUNT - 1 - i), 1));
    sheet.instanceCount = COUNT;
  }
  const walls = add(sheet, new ShaderMaterial({
    uniforms: u, ...OVER, side: DoubleSide,
    vertexShader: `attribute float iN; varying vec3 vP,vX; varying float vI; uniform int uN; uniform float uLate; uniform vec4 uWP[${COUNT}],uWR[${COUNT}],uWS[${COUNT}],uWH[${COUNT}]; uniform float uFlow;
    /* The farthest first: at the end that is the wide row behind the last one. */
    void main(){ float my=uLate>.5?5.-iN:iN; int i=int(my+.5); vI=my; if(i>=uN||uWS[i].x<.004){ gl_Position=vec4(2.,2.,2.,1.); return; } vec4 S=uWS[i]; vec3 R=vec3(uWR[i].x,0.,uWR[i].y), n=vec3(-R.z,0.,R.x); float k=uWH[i].z, x=position.x*${f(SHEET.half)}*k, wild=1.-S.y;
      // It stands up like a fountain that is a wall: round at the ends, its edge never still.
      float e=abs(position.x), H=uWR[i].w*S.x*pow(max(1.-pow(e,18.),0.),.5)*(1.-.05*e*e)*(1.+.016*sin(x*.43/k+uFlow*.9+my*2.)+.010*sin(x*1.13/k-uFlow*1.6)+wild*.09*sin(x*.5/k+uFlow*.8+my)); float lift=uWP[i].y, y=mix(-lift,H,position.y);
      float foot=exp(-(y+lift)/k*1.1)*(1.3+.9*wild)*k; float z=foot*.9+(.10+.55*wild)*k*(sin(x*.55/k+uFlow*.7+y*.12)*.6+sin(x*1.3/k-uFlow*1.1+y*.23)*.3)+position.x*position.x*1.6*k;
      // Drawn along where something goes through.
      float d=length(vec2(x,y)-uWH[i].xy); z-=S.w*1.6*exp(-d*d/(2.+S.z*S.z*2.));
      vX=vec3(x,y,H); vP=uWP[i].xyz+R*x+vec3(0.,y-.25,0.)+n*z; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
    fragmentShader: `varying vec3 vP,vX; varying float vI; ${COMMON}${TRACE}${SCENE} uniform float uFlow; uniform sampler2D tRip,tSign; uniform vec2 uRip; uniform vec4 uSign;
    /* Water runs down it, faster the further it has fallen. */
    float runs(vec2 q,float H){ float s=sqrt(max(H+.8-q.y,0.)); return vn(vec2(q.x*.55,s*1.7-uFlow*.9))*.50+vn(vec2(q.x*1.9+3.,s*3.1-uFlow*1.7))*.30${low ? "" : "+vn(vec2(q.x*6.1+s*.6,s*6.4-uFlow*3.4))*.20"}; }
    void main(){ int i=int(vI+.5); vec4 S=uWS[i]; float k=uWH[i].z, calm=S.y, H=vX.z; vec2 q=vX.xy; vec3 V=vP-uEye; float t=length(V); V/=t; vec3 R=vec3(uWR[i].x,0.,uWR[i].y), n=vec3(-R.z,0.,R.x); float side=dot(n,V)<0.?1.:-1.; float px1=.5*(length(dFdx(vX.xy))+length(dFdy(vX.xy)));
      // The hole, and its lip of thick water.
      vec2 e=q-uWH[i].xy; float a=atan(e.y,e.x), rr=length(e); float hr=S.z*(1.+.12*sin(a*2.+1.+uFlow*.3)+.09*sin(a*3.-uFlow*.5+vI)+.05*sin(a*5.+2.+uFlow*.9)+.030*sin(a*9.-uFlow*1.4)+.014*sin(a*17.+uFlow*2.+vI)); if(S.z>.01&&rr<hr) discard; float lip=S.z>.01?exp(-(rr-hr)*2.6)*min(S.z*1.4,1.):0.;
      float wild=1.-calm, far1=uWH[i].w; vec2 Q=q/k; float eps=.03+t*.0012, soft=mix(.22,1.,wild); float h=runs(Q,H/k), hx=runs(Q+vec2(eps,0.),H/k)-h, hy=runs(Q+vec2(0.,eps),H/k)-h; vec2 g=vec2(hx,hy)/eps*(.030+.62*wild), slow=vec2(0.);
      slow+=vec2(sin(Q.x*.8+uFlow*.6+Q.y*.35)+.5*sin(Q.x*1.9-uFlow*.8),.6*sin(Q.y*.9-uFlow*.9+Q.x*.3))*(.010+.05*wild);
      // The hand: rings that run through the picture.
      if(uRip.x>.5&&abs(uRip.y-vI)<.5){ vec2 w=vec2(q.x,q.y-9.)/36.+.5; slow*=.6; float p=1.6/${low ? "96" : "144"}.; slow+=vec2(texture2D(tRip,w+vec2(p,0.)).x-texture2D(tRip,w-vec2(p,0.)).x,texture2D(tRip,w+vec2(0.,p)).x-texture2D(tRip,w-vec2(0.,p)).x)/(2.*p*36.)*1.5; }
      slow+=normalize(e+1e-3)*lip*1.9; slow*=1.-.5*far1; vec2 look=slow+g*soft*(1.-.5*far1); g+=slow; vec3 N=normalize(n*side-(R*g.x+vec3(0.,g.y,0.))*1.);
      vec2 uv=onpic(q,k)-look*.024; float blur=clamp(log2(max(length(dFdx(uv))+length(dFdy(uv)),1e-6)*${f(PICTURE[low ? "low" : "high"][0] * 0.48)}),0.,7.)+wild*3.2+lip*2.; float melt=.045+.05*wild; uv.y+=(h-.5)*.016*wild; vec3 im=pic(uWP[i].w,uv,blur,melt);
      ${low ? "" : "if(length(look)>.004){ im.r=pic(uWP[i].w,uv+look*.006,blur,melt).r; im.b=pic(uWP[i].w,uv-look*.006,blur,melt).b; } im*=.985+.03*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));"}
      float L=uWR[i].z*.66; vec3 mean=pic(uWP[i].w,vec2(.5,clamp(uv.y,.2,.8)),7.5,.4)*L;
      // White water: at the crest, at the foot, wherever it is torn.
      float top=H-q.y, torn=smoothstep(.60,.86,h+wild*.10)*(.03+.97*wild); float fo=clamp(torn+smoothstep(1.3*k,0.,top+(h-.5)*1.5*k)*.75+exp(-(q.y+uWP[i].y)/k*1.25)*(.45+.7*h)+lip*.85*(.35+.9*h),0.,1.);
      float fall1=vn(vec2(Q.x*3.1,sqrt(max(H/k+.8-Q.y,0.))*2.2-uFlow*1.2)); vec3 c=im*L*(.74+.55*h*(.5+.5*wild)+.22*(fall1-.5));
      // The sheet itself glows with the light that is thrown about in it, most of all beside the picture.
      vec2 eo=max(abs(onpic(q,k)-.5)-.47,0.)*vec2(2.*uPic.x,2.*uPic.y)*k; float in1=max(far1,calm*.88)*exp(-length(eo)*3./k); /* What is dark in the picture is dark in the water too: the picture is seen whole. */ c+=pic(uWP[i].w,clamp(uv,.06,.94),6.,.01)*L*(.10+.42*h)*exp(-length(eo)*.42/k)*(1.-min(dot(im,vec3(.6)),1.));
      float cs=clamp(dot(-V,N),0.,1.), F=.02+.98*pow(1.-cs,5.); vec3 thru=normalize(V-N*.16); vec3 b=scene(vP,thru,.16+.10*wild,i); c+=b*(.34+.55*(1.-smoothstep(0.,.2,min(dot(im,vec3(.33))*3.,1.))))*(1.-F)*(1.-fo*.7)*(1.-.75*in1);
      vec3 Rf=reflect(V,N); vec3 rf=heaven(vec3(Rf.x,abs(Rf.y),Rf.z)); vec4 o=walls(vP,Rf,.05,i); rf=mix(rf,o.rgb,o.a); c+=rf*F*1.2; vec3 lx=normalize(vec3(0.,${f(DECK + 0.6)},0.)-vP); c+=vec3(1.,.74,.52)*pow(max(dot(Rf,lx),0.),60.)*.35*uHead*wild;
      vec3 white=mean*(1.1+.5*h)+im*L*.35+heaven(vec3(0.,1.,0.))*2.2+haze(V)*.55+vec3(1.,.72,.50)*.05*uHead; c=mix(c,white*(.55+.6*h),fo*.88);
      // Glints that run down with it.
      float gl=vn(vec2(Q.x*8.,sqrt(max(H/k+.8-Q.y,0.))*7.-uFlow*4.)), gm=vn(vec2(Q.x*37.+5.,sqrt(max(H/k+.8-Q.y,0.))*15.-uFlow*8.)); float fz=px1/k; /* Finer than a pixel: only its average is left. */ float gs=mix(.09,pow(gl,5.),smoothstep(.9,.35,fz*8.))*mix(.30,pow(gm,2.),smoothstep(.9,.35,fz*37.))*5.*exp(-t*.012); c+=(mean*1.3+haze(V)*.9)*gs*(1.-.7*in1)*(.16+.8*wild)*mix(1.,mix(.16,.7,wild),smoothstep(.0,.25,dot(im,vec3(.33))));
      // Thick, clear water round the opening: dark where it bends the light away, bright on its lip.
      if(S.z>.01){ float r1=(rr-hr)/min(.4+S.z*.25,1.); float w1=vn(vec2(a*5.+vI,uFlow*.8)), w2=vn(vec2(a*17.,r1*5.-uFlow*1.6)); c*=1.-.32*exp(-pow((r1-.34)/.20,2.)); c+=(mean*.8+im*L*.2+haze(V)*1.2)*(exp(-pow((r1-.05)/(.025+.05*w1),2.))*(.15+1.6*w1*w2)+exp(-max(r1,0.)*3.2)*smoothstep(.45,.85,w2)*.55); }
      // Torn away at the edges into spray.
      float fine=vn(vec2(q.x*4.,q.y*3.+uFlow*2.))*.62+mix(.5,vn(vec2(q.x*13.,q.y*9.+uFlow*4.)),exp(-t*.02))*.38; q.x*=1.+.17*uWH[i].w; float cover=smoothstep(-.1,2.3*k,top+((h-.55)*1.1+(fine-.5)*.8)*k)*smoothstep(0.,.13,1.-abs(q.x)/(${f(SHEET.half)}*k)+(h-.62)*.20+(vn(vec2(q.x*5.,q.y*.35+uFlow*1.4))-.55)*.12); /* Thinner towards its ends: there one looks through it. */ cover*=mix(1.,.30,smoothstep(.70,1.,abs(q.x)/(${f(SHEET.half)}*k))); if(cover<.004) discard;
      // In the last row its name is written in the water under every picture, by the same light.
      if(far1>.5&&uSign.z>0.){ float em=uPic.x*k/7.; vec2 l=vec2(vX.x+uPic.x*k,(${f(SHEET.mid)}-uPic.y)*k-.5*em-vX.y)/em+look*.35; if(l.x>-.9&&l.x<uSign.x-1.1&&l.y>.045&&l.y<2.03){ vec2 z=vec2(l.x+1.,2.*vI+.77+l.y)/uSign.xy; z.y=1.-z.y; float lod=max(log2(px1/em*uSign.w)-.35,0.), on=smoothstep(0.,.3,uSign.z*1.5-l.x/14.-l.y*.08); float s=textureLod(tSign,z,lod).r*on, s2=textureLod(tSign,z,max(lod,3.5)).r*on; c=c*(1.-.30*s2)+vec3(1.,.80,.60)*s*(1.05+.5*h)+${EMBER}*s2*.10; cover=max(cover,s); } }
      gl_FragColor=vec4(c,cover); }`,
  }), 3);
  // Colour goes over what is behind it by its own share; how far away it is counts only where it covers.
  const mask = add(sheet, cover(walls.material as ShaderMaterial), 4);

  // Water that falls: fine lines along the face of every sheet, and off its crest.
  const lines = new InstancedBufferGeometry();
  lines.setAttribute("position", new Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
  lines.setIndex([0, 1, 2, 2, 1, 3]);
  const r = rng(77);
  const nl = low ? 700 : 2200;
  lines.setAttribute("iF", new InstancedBufferAttribute(Float32Array.from({ length: nl * 4 }, () => r()), 4));
  lines.setAttribute("iN", new InstancedBufferAttribute(Float32Array.from({ length: nl }, (_, i) => i), 1));
  lines.instanceCount = nl;
  const rain = add(lines, new ShaderMaterial({
    uniforms: u, ...ADD,
    vertexShader: `attribute vec4 iF; attribute float iN; varying vec2 vU; varying vec3 vC; ${COMMON}${TRACE} uniform float uFlow;
    void main(){ gl_Position=vec4(2.,2.,2.,1.); vU=vec2(position.x,position.y*2.-1.); vC=vec3(0.); if(uN<1) return; int i=int(mod(iN,float(uN))); vec4 S=uWS[i]; if(S.x<.02) return; float k=uWH[i].z; vec3 R=vec3(uWR[i].x,0.,uWR[i].y), n=vec3(-R.z,0.,R.x);
      float H=uWR[i].w*S.x+uWP[i].y+iF.y*1.6*k, T=sqrt(2.*H/9.8), ph=fract(uFlow*(.55+.2*iF.w)/max(T,.2)+iF.z), s=ph*T; float y=H-4.9*s*s+iF.y*2.2*s; float x=(iF.x*2.-1.)*${f(SHEET.half + 0.4)}*k; float z=((iF.w-.5)*(1.6+3.4*s)+.2)*k; if(y<0.) return;
      vec3 p=vec3(uWP[i].x,0.,uWP[i].z)+R*(x+(iF.z-.5)*s*1.6)+vec3(0.,y,0.)+n*z; float wild=1.-S.y; vec3 v=vec3(0.,-9.8*s,0.); vec3 a=p, b=p+v*.030; vec4 A=viewMatrix*vec4(a,1.), B=viewMatrix*vec4(b,1.); if(A.z>-.4||B.z>-.4) return; vec2 d=B.xy/-B.z-A.xy/-A.z; float l=length(d); d=l>1e-5?d/l:vec2(0.,1.); vec4 q=mix(A,B,position.y); float w=max(.010+.014*iF.w,-q.z*.0011); q.xy+=vec2(-d.y,d.x)*position.x*w+d*(position.y-.5)*w*2.;
      vec3 li=pic(uWP[i].w,clamp(onpic(vec2(x,y-uWP[i].y),k),.05,.95),6.,.01)*uWR[i].z+haze(normalize(p-uEye))*.5; vC=li*(1.-.75*uWH[i].w)*(.03+.80*wild+.30*smoothstep(H-4.*k,H-1.*k,y)*(.3+.7*wild))*min(1.,.014/w)*smoothstep(.4,1.6,-q.z)*1.1; gl_Position=projectionMatrix*q; }`,
    fragmentShader: "varying vec2 vU; varying vec3 vC; void main(){ float a=(1.-vU.x*vU.x)*(1.-vU.y*vU.y); gl_FragColor=vec4(vC*a,0.); }",
  }), 21);

  // What bursts out when the lens goes through: every drop is a small ball of glass that shows the whole picture upside down.
  const beads = new InstancedBufferGeometry();
  beads.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
  beads.setIndex([0, 1, 2, 2, 1, 3]);
  const nd = low ? DROPS.low : DROPS.high;
  const all = new Float32Array(nd * 4);
  const r2 = rng(5);
  for (let i = 0; i < nd * 4; i++) all[i] = r2();
  beads.setAttribute("iF", new InstancedBufferAttribute(all, 4));
  beads.instanceCount = nd;
  const drops = add(beads, new ShaderMaterial({
    uniforms: u, ...OVER,
    // uBurst: where the lens goes through, and how far it has got: 0 … 1. uGo: which way it flies.
    vertexShader: `attribute vec4 iF; varying vec2 vU; varying vec3 vP; varying float vS,vA,vK; uniform vec4 uBurst; uniform vec3 uGo,uEye; uniform float uFlow,uFocus,uLensA; uniform vec2 uRes;
    void main(){ vec3 p; float rad; gl_Position=vec4(2.,2.,2.,1.); vS=.5; vU=position.xy; vP=vec3(0.); vA=vK=0.;
      { float b=uBurst.w; if(b<=0.||b>=1.) return; vec3 g=uGo, x=normalize(cross(g,vec3(0.,1.,0.))), y=cross(x,g); float a=iF.x*6.2832, big=pow(iF.w,6.); vec2 c=vec2(cos(a),sin(a)); float r0=.55+2.5*sqrt(iF.y); float t=b*2.1;
        // Out of the torn lip: outwards, and along with the lens; the small ones are left behind first.
        p=uBurst.xyz+(x*c.x+y*c.y)*(r0+t*(.35+1.5*iF.z))+g*((iF.y*.7-.5+iF.z*2.7)*t*1.7+(iF.z-.6)*1.4)-vec3(0.,.42*t*t,0.); p+=vec3(sin(uFlow*.9+iF.z*50.),cos(uFlow*.8+iF.w*50.),sin(uFlow*.7+iF.y*50.))*.05; rad=mix(.004,.016,big)*(.7+.6*iF.z)*smoothstep(0.,.10,b)*smoothstep(1.,.75,b); vK=iF.z; }
      vec4 q=viewMatrix*vec4(p,1.); float z=-q.z; if(z<.16) return;
      // Out of focus it is a disc of light, as wide as the lens is open.
      float blur=min(uLensA*abs(1./z-1./uFocus),.055)*z; float R=rad+blur; vS=blur/R; vA=smoothstep(.16,.5,z)*min(1.,(rad*rad)/(R*R)*2.2+.06*step(rad*.3,blur));
      float wob=.12; q.xy+=position.xy*R*1.05*vec2(1.+wob*sin(uFlow*3.+iF.z*40.),1.-wob*sin(uFlow*3.+iF.z*40.)); vP=p; gl_Position=projectionMatrix*q; }`,
    fragmentShader: `varying vec2 vU; varying vec3 vP; varying float vS,vA,vK; ${COMMON}${TRACE}${SCENE} uniform mat4 uCam;
    void main(){ vec2 q=vU*1.05; float r=length(q); if(r>1.) discard; vec3 V=normalize(vP-uEye), X=uCam[0].xyz, Y=uCam[1].xyz; float a=smoothstep(1.,1.-max(vS*.9,fwidth(r)*1.6),r); float s=min(r,.985); vec3 o=r>1e-4?(X*q.x+Y*q.y)/r:X;
      // Through a ball of water a ray is turned towards the axis twice.
      float turn=2.*(asin(s)-asin(s/1.333)); vec3 thru=normalize(V*cos(turn)-o*sin(turn)); vec3 N=normalize(o*s-V*sqrt(1.-s*s)); float F=.02+.98*pow(1.-sqrt(1.-s*s),5.); vec3 c=scene(vP,thru,.02+vS*.3,-1)*(1.-F)*1.1; vec3 R=reflect(V,N); c+=scene(vP,R,.04+vS*.3,-1)*F; c+=glow(vP,N)*.06; vec3 h=normalize(vec3(.25,.9,.35)); c+=(vec3(1.,.80,.62)*pow(max(dot(N,normalize(h-V)),0.),mix(260.,30.,vS))*4.)*(uHead*.4+.25); c*=1.-.35*smoothstep(.80,1.,s)*(1.-vS);
      gl_FragColor=vec4(min(c,vec3(20.)),a*vA); }`,
  }), 25);
  // Lanterns on the sea.
  const { map, geometry } = rafts(low);
  u.tRaft = { value: map };
  add(geometry, new ShaderMaterial({
    uniforms: u, blending: NoBlending,
    vertexShader: `attribute vec4 iR; attribute float aK; varying vec3 vP,vN,vL,vE; varying float vK,vS,vF; uniform vec3 uEye; uniform float uTime,uLit; uniform sampler2D tW; ${RAFTS}
    void main(){ vec2 c=roam(iR); float d=distance(c,uEye.xz), far=smoothstep(90.,15.,d); vec4 w=textureLod(tW,c/${f(TILE)},clamp(log2(d*.12),0.,6.)), w2=textureLod(tW,(c.yx*vec2(1.,-1.))/${f(TILE * 2.7)}+.3,0.); float y=(w.a*.9+w2.a*1.3)*far;
      // It rides on the waves and leans with them; far away it stays a point of light.
      float k=iR.w*max(1.,d*.0042)*max(uLit,.001), a=iR.z*6.2832+.2*sin(uTime*.3+iR.z*20.); vec2 s=w.xy*.55*far; mat3 T=mat3(cos(a),0.,-sin(a),0.,1.,0.,sin(a),0.,cos(a)); vec3 up=normalize(vec3(-s.x,1.,-s.y)), x=normalize(cross(up,vec3(0.,0.,1.))), z=cross(x,up); mat3 M=mat3(x,up,z)*T;
      vec3 o=vec3(c.x,y+.02,c.y); vP=o+M*position*k; vN=M*normal; vL=position; vE=transpose(M)*(uEye-o)/k; vK=aK; vS=uLit/max(1.,d*.0042); vF=flame(iR.z); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
    fragmentShader: `varying vec3 vP,vN,vL,vE; varying float vK,vS,vF; ${COMMON}${BURNING}
    void main(){ vec3 V=vP-uEye; float t=length(V); V/=t; if(dot(vN,V)>0.) discard; vec3 N=normalize(vN), c; vec3 S=vec3(.205,.29,.205), o=vec3(0.,.335,0.);
      if(vK>.5){ c=burning((vL-o)/S,(vE-o)/S,normalize(vL*vec3(1.,0.,1.)),vK>1.5,vF)*1.25; float rib=smoothstep(.012,.007,min(abs(abs(vL.x)-abs(vL.z)),min(abs(vL.y-.055),abs(vL.y-.605)))+.0); c*=1.-.55*rib; }
      else { float g=vn(vec2(vL.x*9.+vL.z*70.,vL.y*90.)); c=vec3(.16,.085,.045)*(.6+.7*g)*(heaven(vec3(N.x,abs(N.y)+.3,N.z))*1.4+${EMBER}*(N.y>.5?2.2:.10)); }
      gl_FragColor=vec4(c*mix(.5,1.,vS),t); }`,
  }), 1);

  // Rocks in the sea, before the light of the morning.
  add(crags(low, skip), new ShaderMaterial({
    uniforms: u, blending: NoBlending, vertexShader: "varying vec3 vP,vN; uniform float uNew,uAloft; void main(){ vP=position; vP.y-=(1.-uNew)*72.+uAloft*52.; vN=normal; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }",
    fragmentShader: `varying vec3 vP,vN; ${COMMON}${TRACE}${CAUSTIC}${STONE}
    void main(){ vec3 V=vP-uEye; float t=length(V); V/=t; vec3 N=normalize(vN); vec3 w=pow(abs(N),vec3(4.)); w/=w.x+w.y+w.z; vec3 m=bump(vP*.23,N,w,1.3); m=normalize(m+(bump(vP.zxy*.071+.3,N,w,1.5)-N)); float g=dot(tri(tRockC,vP*.23,w)*.5+tri(tRockC,vP.zxy*.071,w)*.5,vec3(.33)); float wet=smoothstep(2.6,.4,vP.y+vn(vP.xz*.6)*1.2-.6);
      vec3 al=vec3(.150,.118,.104)*(.35+1.5*g)*(1.-.62*wet); float ao=.45+.55*smoothstep(-.6,.7,N.y+m.y*.4); float ca=caus(vec2(vP.x+vP.z,vP.y*1.4)*.34,clamp(log2(t*.05),0.,6.));
      vec3 L=normalize(vec3(uSun.x,max(uSun.y,.05),uSun.z)); vec3 c=al*(heaven(normalize(m+vec3(0.,.35,0.)))*ao*1.7+haze(m)*.6*ao+mix(vec3(.55,.17,.05),vec3(3.2,1.25,.45),uDawn)*pow(max(dot(m,L)*.75+.25,0.),2.)*ao+glow(vP,m)*3.1416*(.6+.9*ca*ca));
      // The sea throws its light back up the rock.
      c+=al*haze(vec3(m.x,0.,m.z))*ca*exp(-vP.y*.22)*1.5; vec3 R=reflect(V,m); c+=heaven(vec3(R.x,abs(R.y),R.z))*(.02+.5*pow(1.-max(dot(-V,m),0.),5.))*wet;
      float sw=.45+.35*sin(uTime*.7+vn(vP.xz*.15)*6.); float fo=smoothstep(sw+.5,sw-.3,vP.y+(vn(vP.xz*1.7+uTime*.2)-.5)*1.1); c=mix(c,heaven(vec3(0.,1.,0.))*2.2+haze(V)*.6,fo*.7); gl_FragColor=vec4(c,t); }`,
  }), 1);
  // The sea that runs off the road when it comes up: down its walls, …
  const curtain = new BufferGeometry();
  {
    const P: number[] = [];
    const O: number[] = [];
    const ix: number[] = [];
    const rows = low ? 4 : 7;
    for (const s of [1, -1]) {
      const line: number[][] = [];
      for (let z = 200; z > JOIN; z -= STEP) line.push([s * (INNER + 0.4), z, s, 0]);
      const from = Math.PI - Math.asin(INNER / HEAD);
      for (let i = 0; i <= 24; i++) {
        const t = from + ((GAP - from) * i) / 24;
        line.push([s * Math.sin(t) * (HEAD + 0.4), -Math.cos(t) * (HEAD + 0.4), s * Math.sin(t), -Math.cos(t)]);
      }
      let run = s * 300;
      line.forEach((q, i) => {
        if (i) run += Math.hypot(q[0] - line[i - 1][0], q[1] - line[i - 1][1]);
        for (let k = 0; k < rows; k++) {
          if (i && k) {
            const a = P.length / 3;
            ix.push(a, a - 1, a - rows, a - 1, a - rows - 1, a - rows);
          }
          P.push(q[0], k / (rows - 1), q[1]);
          O.push(q[2], q[3], run);
        }
      });
    }
    curtain.setAttribute("position", new Float32BufferAttribute(P, 3));
    curtain.setAttribute("aO", new Float32BufferAttribute(O, 3));
    curtain.setIndex(ix);
  }
  const off = add(curtain, new ShaderMaterial({
    uniforms: u, ...OVER, side: DoubleSide,
    vertexShader: `attribute vec3 aO; varying vec3 vP,vQ; ${NOISED} ${DECKY} uniform float uFlow; void main(){ float top=deckY(position.z)+.66, po=pour(position.z); if(po<.002||top<.15){ gl_Position=vec4(2.,2.,2.,1.); return; } float y=mix(top,-.25,position.y), h=top-y; vec2 p=position.xz+aO.xy*(.05+(.42+.35*vn(vec2(aO.z*.6,uFlow*.4)))*sqrt(max(h,0.))); vP=vec3(p.x,y,p.y); vQ=vec3(aO.z,h,po); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
    fragmentShader: `varying vec3 vP,vQ; ${BASE(low)}${FOAM} uniform float uFlow; void main(){ vec3 V=vP-uEye; float t=length(V); V/=t; float s=sqrt(vQ.y+.2); float n=foam(vec2(vQ.x*1.8,s*4.),uFlow*2.9); float a=smoothstep(.72-.40*vQ.z,.92-.30*vQ.z,n)*vQ.z*smoothstep(0.,.10,vQ.y+.05)*smoothstep(.15,1.25,vP.y+(n-.5)*.9); if(a<.004) discard; vec3 up=vec3(0.,1.,0.); vec3 c=(heaven(up)*2.4+haze(V)*.8+lamps(vP+vec3(0.,.1,0.),up)*.7+beams(vP)*.15)*(.35+.8*n); gl_FragColor=vec4(c,a*.85); }`,
  }), 5);
  // … and up into the air on both sides, where it breaks through. How old each drop is follows from how far the road has risen.
  const jets = new InstancedBufferGeometry();
  jets.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
  jets.setIndex([0, 1, 2, 2, 1, 3]);
  const nj = low ? 2200 : 8000;
  const r3 = rng(41);
  jets.setAttribute("iF", new InstancedBufferAttribute(Float32Array.from({ length: nj * 4 }, () => r3()), 4));
  jets.setAttribute("iN", new InstancedBufferAttribute(Float32Array.from({ length: nj }, (_, i) => i / nj), 1));
  jets.instanceCount = nj;
  const spray = add(jets, new ShaderMaterial({
    uniforms: u, ...OVER, side: DoubleSide,
    vertexShader: `attribute vec4 iF; attribute float iN; varying vec2 vU; varying vec4 vC; varying float vK; ${BASE(low)}
    void main(){ gl_Position=vec4(2.,2.,2.,1.); vU=position.xy; vC=vec4(0.); vK=iF.w; float z0=mix(192.,-10.,iN), tau=(z0+13.-uRise)/19.-iF.y*.35; if(tau<=0.||uPour<.002) return; bool puff=iF.w>.72; float side=fract(iF.w*37.)<.5?-1.:1.; bool mid=fract(iF.w*91.)<.16;
      // Some places throw it up much higher than others.
      float spot=pow(.5+.5*cos(z0*.7854+side*.9),3.); float strong=.42+.78*spot*(.6+.6*vn(vec2(z0*.16,side*5.))); float vy=(mid?2.8:5.2+7.*iF.z)*strong*(puff?.80:1.); float life=2.*vy/9.8+.10; if(tau>life) return; float x=z0>${f(JOIN)}?5.75:sqrt(max(${f((HEAD + 0.6) ** 2)}-z0*z0,0.)); x=mid?x*(iF.x*2.-1.):side*(x+iF.x*.7+tau*(.35+1.5*iF.x)); vec3 p=vec3(x,.05+vy*tau-4.9*tau*tau,z0-tau*(1.4*iF.z-.2)); vec3 v=vec3(side*(.35+1.5*iF.x),vy-9.8*tau,-1.4*iF.z);
      vec4 A=viewMatrix*vec4(p,1.); if(A.z>-1.) return; float far=-A.z, k=tau/life; float w=puff?mix(.20,1.5,sqrt(k))*(.6+.8*iF.y):max(.014+.040*iF.y*iF.y,far*.0012); vec4 B=viewMatrix*vec4(p+v*.035,1.); vec2 d=B.xy-A.xy; float l=length(d); d=l>1e-5?d/l:vec2(0.,1.); vec2 o=puff?position.xy*w:vec2(-d.y,d.x)*position.x*w+d*position.y*(w+l); A.xy+=o;
      vec3 up=vec3(0.,1.,0.); vec3 c=heaven(up)*2.6+haze(normalize(p-uEye))*.9+lamps(p+vec3(0.,.2,0.),up)*.8+${EMBER}*exp(-p.y*.35)*.55+beams(p)*.14; vC=vec4(min(c,vec3(6.)),(puff?.34*(1.-k)*smoothstep(0.,.12,k):.95*min(1.,.045/w))*uPour*smoothstep(1.5,5.,far)); gl_Position=projectionMatrix*A; }`,
    fragmentShader: `varying vec2 vU; varying vec4 vC; varying float vK; ${NOISED} void main(){ float r=dot(vU,vU); if(r>1.) discard; float a=(1.-r)*(1.-r); if(vK>.72) a*=.45+1.1*vn(vU*2.3+vK*90.); gl_FragColor=vec4(vC.rgb,min(vC.a*a*1.6,1.)); }`,
  }), 22);
  return { group: g, walls, mask, rain, drops, map, sea, off, spray };
}
