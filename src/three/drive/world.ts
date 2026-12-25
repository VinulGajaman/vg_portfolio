/** Road, rock, wall and sea of the night drive. */
import { CustomBlending, OneMinusSrcAlphaFactor, SrcAlphaFactor, DoubleSide, Group, OneFactor, ZeroFactor, InstancedBufferAttribute, InstancedBufferGeometry, Float32BufferAttribute, Mesh, NoBlending, PlaneGeometry, ShaderMaterial, type IUniform } from "three";
import { TILE } from "../ocean";
import { f, rng } from "../util";
import { along, HALF, land, ROWS } from "./road";
import { COMMON, EMBER, LANTERNS, RADIUS, FALL, STILL } from "./glsl";
import { plants } from "./plants";
import { BELOW, DECKY, openings, OPENING, PIER, spurs } from "./shore";

export type U = Record<string, IUniform>;

/** Light on top of what is there; the distance that is kept in the last channel stays. */
export const ADD = { transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor } as const;

/** At first the world of paper stands before all of it, right behind the lanterns; then it gives way. */
const VEIL = `${STILL} vec4 veil(vec3 c,float t){ if(uPaper<.001) return vec4(c,t); vec4 h=texture2D(tPaper,gl_FragCoord.xy/uRes); float P=still(h.a), far=1.-P; far*=far; return vec4(mix(c,h.rgb,P),.5+(t-.5)*far*far); }`;

const VERT = `attribute vec4 aR; attribute vec2 aT; attribute vec3 aF; varying vec3 vP,vN,vF; varying vec4 vR; varying vec2 vT; void main(){ vP=position; vN=normal; vR=aR; vT=aT; vF=aF; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`;
export const HEAD = (low: boolean) => `varying vec3 vP,vN; varying vec4 vR; varying vec2 vT; ${COMMON}${LANTERNS(low)}${FALL}${VEIL}
/* World direction → along the road, up, to the right. */
vec3 onroad(vec3 d){ vec2 t=normalize(vT); return vec3(d.x*t.x+d.z*t.y,d.y,-d.x*t.y+d.z*t.x); }
/* The fall of lanterns shines on everything that looks towards it. */
vec3 round1(vec3 n){ return uRing.x<.002?vec3(0.):fallE(mat3(uCarI)*n)*3.6; }`;

/** out: with the side roads. */
export function world(u: U, low: boolean, out: boolean) {
  const g = new Group();
  const n = low ? 20 : 28;
  const put = (all: ReturnType<typeof land>, m: ShaderMaterial, order = 0) => {
    for (const geometry of all) {
      const o = new Mesh(openings(geometry, out), m);
      o.renderOrder = order;
      g.add(o);
    }
    return m;
  };

  // The road: asphalt after rain. The film of water is thin on the stones and closes in the hollows.
  const asphalt = put(along(low, n, [[-HALF - 0.4, -0.05], [-HALF, 0], [-2.3, 0.03], [0, 0.05], [2.3, 0.03], [HALF, 0], [HALF + 0.35, -0.01]], low ? 34 : 52), new ShaderMaterial({
    uniforms: u, blending: NoBlending, vertexShader: VERT,
    fragmentShader: `${HEAD(low)} uniform sampler2D tMir,tRockN; uniform float uMirror; varying vec3 vF;
    void main(){ ${OPENING} vec3 V=vP-uEye; float t=length(V); V/=t; vec2 q=vec2(vR.x,vR.y); float near=exp(-t*.055);
      float big=vn(q*vec2(.09,.55)+3.)*.6+vn(q*vec2(.31,.9))*.4; float grit=vn(q*38.)*.6+vn(q*81.)*.4; vec4 tx=texture2D(tRockN,q*.55), tx2=texture2D(tRockN,q*.13+.3);
      // Tyres have worn two dark tracks into each lane.
      float lane=abs(abs(vR.y)-2.25), track=exp(-pow((lane-.78)/.30,2.)); float edge=abs(vR.y);
      float wet=clamp(smoothstep(.30,.72,big+.10*(tx2.x-.5)+track*.10+.10*smoothstep(3.6,4.6,edge)),0.,1.); wet=.35+.65*wet;
      vec3 al=vec3(.046,.039,.036)*(.72+.62*grit*near+.28*(1.-near))*(1.-.25*track)*(1.-.35*wet);
      // Paint: a warm white line at each side, a broken one in the middle.
      float px=fwidth(vR.y)*.7+.004; float dash=smoothstep(.02,-.02,abs(fract(vR.x/9.)-.5)-.17); float line=smoothstep(.055+px,.055-px,abs(edge-4.12))+smoothstep(.06+px,.06-px,abs(vR.y))*dash; line*=min(1.,.11/px*.5+.2)*(.70+.45*grit)*(1.-.35*smoothstep(.5,.8,big)); al=mix(al,vec3(.50,.42,.34),clamp(line,0.,1.)*.85*vR.w);
      vec3 N=normalize(vN); vec2 b=((tx.xy-.5)*.50*near+(tx2.xy-.5)*.16)*(1.-.80*wet)+(tx2.xy-.5)*.020; vec3 T=vec3(vT.x,0.,vT.y), S=cross(T,N); vec3 m=normalize(N+T*b.x+S*b.y);
      float sh=under(vP); vec3 ml=onroad(m); vec3 r=vec3(vR.x,vR.y,vR.z);
      vec3 E=lit(r,ml)*sh; vec3 B=beams(vP); vec3 q3=(uCarI*vec4(vP,1.)).xyz; float g=max(dot(m,normalize(uEye-vP)),0.);
      // Light that comes in low is thrown forward by a wet road, and a little of it back to the driver.
      vec3 c=al*(E+round1(m)*sh+heaven(normalize(m+vec3(0.,.2,0.)))*sh*2.+B*(.45+max(ml.y,0.)*.25));
      vec3 R=reflect(V,m); R.y=abs(R.y)+.002; float F=.022+.978*pow(1.-clamp(dot(-V,m),0.,1.),5.); F*=mix(.35,1.,wet);
      vec3 L=onroad(R); vec3 rock=haze(vec3(R.x,.1,R.z))*.32; float cliff=smoothstep(.05,-.10,L.z+.9*L.y-.12)*(1.-out1); vec3 env=mix(heaven(R),rock,cliff); vec3 s=strokes(r,L,mix(.30,.085,wet)+.05*(1.-near)); if(uRing.x>.002) s+=fall(mat3(uCarI)*R,mix(.22,.05,wet));
      if(uMirror>.001){ vec2 o=m.xz-N.xz; vec4 k=vec4(0.); vec2 uv=gl_FragCoord.xy/uRes; float sp=.0016+.007*(1.-wet); for(int i=0;i<5;i++){ float a=float(i)-2.; k+=texture2D(tMir,uv+vec2(o.x*.9,o.y*.9)*vec2(.22,.5)+vec2(0.,a*sp)); } k*=.2*uMirror; env=mix(env,k.rgb/max(k.a,.001),clamp(k.a,0.,1.)); s*=1.-clamp(k.a,0.,1.); }
      c+=(env*sh+s*(.35+.65*sh))*F; c+=EMB*0.;
      // Small eyes of glass in the middle of the road, that look back at the headlights.
      vec2 e=vec2((fract(vR.x/${f(8.5)}+.5)-.5)*${f(8.5)},vR.y); float cat=exp(-pow(length(e/vec2(.12,.085)),4.)); float hit=dot(beams(vP+N*.02),vec3(.33)); c+=vec3(1.,.27,.035)*cat*min(hit*.35,7.);
      gl_FragColor=veil(c,t); }`.replace("c+=EMB*0.;", ""),
  }));

  const STONE = /* glsl */ `uniform sampler2D tRockC,tRockN;
  vec3 tri(sampler2D s,vec3 p,vec3 w){ return texture2D(s,p.zy).rgb*w.x+texture2D(s,p.xz).rgb*w.y+texture2D(s,p.xy).rgb*w.z; }
  vec3 bump(vec3 p,vec3 n,vec3 w,float k){ vec2 a=texture2D(tRockN,p.zy).xy-.5, b=texture2D(tRockN,p.xz).xy-.5, c=texture2D(tRockN,p.xy).xy-.5; return normalize(n+(vec3(0.,a.y,a.x)*w.x+vec3(b.x,0.,b.y)*w.y+vec3(c.x,c.y,0.)*w.z)*k); }`;
  const ground = land(low, n);
  g.add(plants(u, low, ground, out));
  put(ground, new ShaderMaterial({
    uniforms: u, blending: NoBlending, side: DoubleSide, vertexShader: VERT,
    fragmentShader: `${HEAD(low)}${STONE} varying vec3 vF;
    void main(){ ${OPENING} vec3 V=vP-uEye; float t=length(V); V/=t; vec3 N=normalize(vN); if(dot(N,V)>0.&&t<40.) N=normalize(N-V*dot(N,V)*1.02); vec3 w=pow(abs(N),vec3(4.)); w/=w.x+w.y+w.z; vec3 m=bump(vP*.21,N,w,1.9); m=normalize(mix(m,bump(vP*.055,N,w,1.6),.45));
      vec3 tx=mix(tri(tRockC,vP*.21,w),tri(tRockC,vP*.055,w),.45); float g=dot(tx,vec3(.33)); float n1=vn(vP.xz*.11+vP.y*.07), n2=vn(vP.xz*1.7);
      // Warm stone, darker where water runs down it; dry grass wherever it lies flat enough.
      vec3 al=mix(vec3(.190,.128,.096),vec3(.112,.074,.058),n1)*(.30+2.3*g); float run=smoothstep(.55,.8,vn(vec2(vR.x*.9,vP.y*.05+vR.x*.02)))*smoothstep(.6,.2,N.y); al*=1.-.45*run;
      float flatt=smoothstep(.62,.86,m.y+.16*(n2-.5))*smoothstep(5.5,8.,abs(vR.y)); al=mix(al,mix(vec3(.105,.058,.024),vec3(.050,.034,.017),n2)*(.6+.8*vn(vP.xz*9.)),flatt*.85);
      float wetrock=smoothstep(3.2,.2,vP.y)*step(0.,vR.y); al*=1.-.55*wetrock; float ao=vR.w*(.55+.9*g);
      vec3 E=lit(vR.xyz,onroad(m)); vec3 sky=heaven(normalize(m+vec3(0.,.55,0.)))*.95+haze(m)*1.1+haze(V)*.7; if(vR.y<0.) E+=${EMBER}*uRow*(.55*exp(-vR.z*.13)+.10*exp(-vR.z*.035))*(.35+.65*max(1.-m.y,0.))*vR.w*exp(-max(-vR.y-14.,0.)*.09)*(.75+.5*vn(vec2(vR.x*.12,2.))); float sun=max(dot(m,uSun),0.)*smoothstep(-.02,.08,uSun.y);
      vec3 c=al*(E+round1(m)*ao+sky*ao+vec3(5.4,2.0,.68)*sun*uDawn*ao+beams(vP)*max(dot(m,-V)*.6+.4,0.)*.55);
      vec3 R=reflect(V,m); float F=pow(1.-clamp(dot(-V,m),0.,1.),5.); c+=heaven(R)*F*(.10+.5*run+.4*wetrock)*ao; c+=strokes(vR.xyz,onroad(R),.42)*(.02+.10*run)*step(abs(vR.y),18.);
      gl_FragColor=veil(c,t); }`,
  }));

  // The low wall at the sea side: dressed stone, and a kerb at the foot of the rock.
  const w0 = ROWS.right - 0.2;
  const blocks = new ShaderMaterial({
    uniforms: u, blending: NoBlending, side: DoubleSide, vertexShader: VERT,
    fragmentShader: `${HEAD(low)}${STONE} varying vec3 vF;
    void main(){ ${OPENING} vec3 V=vP-uEye; float t=length(V); V/=t; vec3 N=normalize(vN); if(dot(N,V)>0.) N=-N; float top=smoothstep(.6,.8,abs(N.y)); float near=exp(-t*.05);
      vec2 q=vec2(vR.x/1.15,vR.z/.36+.02); float row=floor(q.y); q.x+=row*.5; vec2 e=min(fract(q),1.-fract(q))*vec2(1.15,.36); float gap=mix(1.,smoothstep(.006,.020,min(e.x,mix(e.y,1.,top))),near); float id=h21(floor(q)+17.);
      vec3 w=pow(abs(N),vec3(4.)); w/=w.x+w.y+w.z; vec3 m=bump(vP*.6,N,w,.75); float g=dot(tri(tRockC,vP*.6,w),vec3(.33)); vec3 al=vec3(.150,.108,.084)*(.55+1.3*g)*(.72+.5*id)*(.35+.65*gap);
      float ao=(.45+.55*smoothstep(0.,.4,vR.z)); vec3 E=lit(vR.xyz,onroad(m)); vec3 c=al*(E+round1(m)*ao+heaven(normalize(m+vec3(0.,.3,0.)))*ao*1.2+vec3(5.4,2.,.68)*max(dot(m,uSun),0.)*uDawn*step(-1500.,vF.y)+beams(vP)*max(dot(m,-V)*.7+.3,0.)*.6*step(vR.y,${f(w0 + 0.3)}));
      vec3 R=reflect(V,m); float F=.03+.6*pow(1.-clamp(dot(-V,m),0.,1.),5.); c+=(heaven(R)*.5*ao+strokes(vR.xyz,onroad(R),.30))*F*gap; gl_FragColor=veil(c,t); }`,
  });
  put(along(low, n, [[w0, -0.4], [w0, 0.72], [w0 + 0.40, 0.74], [w0 + 0.40, -2.2]]).map((x) => hard(x)), blocks);
  // The side roads. What of each lies under water gives way to the pier when the car comes.
  const ramps = !out ? [] : spurs(low).map(({ near, ramp }) => {
    const sink = new Group();
    for (const [part, to] of [[near, g], [ramp, sink]] as const) to.add(new Mesh(part.road, asphalt), new Mesh(part.wall, blocks));
    g.add(sink);
    return sink;
  });

  // The sea.
  const plane = new PlaneGeometry(5200, 5200).rotateX(-Math.PI / 2);
  const water = new ShaderMaterial({
    uniforms: u, blending: NoBlending,
    vertexShader: "varying vec3 vP; void main(){ vP=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }",
    fragmentShader: `varying vec3 vP; ${COMMON}${FALL}${RADIUS}${VEIL}${PIER}${DECKY}${BELOW} uniform vec3 uLand; uniform sampler2D tW; uniform float uShare;
    void main(){ vec3 V=vP-uEye; float t=length(V); V/=t; vec2 p=vP.xz; float far=1.-exp(-t*.0045);
      vec2 s=texture2D(tW,p/${f(TILE)}).xy*.55+texture2D(tW,(p.yx*vec2(1.,-1.))/${f(TILE * 2.7)}+.3).yx*vec2(-1.,1.)*.60+texture2D(tW,p/${f(TILE * 9.1)}+uTime*.002).xy*.55; s*=mix(1.,.42,far);
      float patchy=.55+.75*vn(p*.012+uTime*.01); s*=patchy; vec3 N=normalize(vec3(-s.x,1.,-s.y)); float cs=max(dot(-V,N),0.); float F=.02+.98*pow(1.-cs,5.); F=mix(F,F*.72,far);
      // A rough sea shows a whole piece of sky, not one point of it.
      vec3 R=reflect(V,N); R.y=abs(R.y)*(1.-.3*far)+.05*far+.01; R=normalize(R); vec3 c=mix(heaven(R),haze(R),.35*far)*F; c+=vec3(.0080,.0048,.0046)*(1.+5.*uDawn)*(1.-F);
      // The sun and the last glow lie on it as a path of sparks.
      float o=max(dot(R,normalize(vec3(uSun.x,max(uSun.y,.03),uSun.z))),0.); c+=mix(vec3(.55,.13,.026),vec3(7.,2.6,.80),uDawn)*(pow(o,mix(420.,90.,far))*2.2+pow(o,18.)*.10)*(.3+.7*F);
      if(uRing.x>.002) c+=fall(mat3(uCarI)*R,.10)*(F+.04)*1.5+${EMBER}*uRing.x*(.020+.26*exp(-distance(p,uLand.xz)*.035)+.07*exp(-distance(p,uLand.xz)*.011))*(.35+.9*patchy)*(.6+.6*clamp(.5+s.x*2.,0.,1.));
      // Foam where it breaks on the rocks.
      if(t<420.){ float r=length(p)-coast(atan(-p.y,p.x)); float sw=sin(uTime*.45+vn(p*.05)*5.)*1.6; float band=smoothstep(27.+sw,13.,r)*step(0.,r); float fo=smoothstep(.40,.78,vn(p*.45+uTime*.12)*.55+vn(p*1.5-uTime*.2)*.45+band*.28)*band; c=mix(c,(heaven(vec3(0.,1.,0.))*1.6+haze(V)*.75)*(.5+.5*vn(p*3.)),fo*.75*exp(-t*.006)); }
      // A road goes on under the water, and its lanterns burn there.
      c+=${EMBER}*below(pier(p),t,s)*(1.-F*.75)*.95;
      gl_FragColor=veil(c,t); }`,
  });
  const sea = new Mesh(plane, water);
  // The same, thinner and thinner over the sea round the pier. uShare: how much of that one is there already.
  const thin = new Mesh(plane, new ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
    vertexShader: water.vertexShader, fragmentShader: water.fragmentShader.replace("gl_FragColor=veil(c,t);", "gl_FragColor=vec4(c,1.-uShare);"),
  }));
  for (const o of [sea, thin]) {
    o.frustumCulled = false;
    o.renderOrder = 2;
    g.add(o);
  }
  thin.visible = false;
  return { group: g, sea, thin, ramps };
}

/** Every face its own normal, for walls with real edges. */
function hard(g: ReturnType<typeof land>[number]) {
  const o = g.toNonIndexed();
  o.computeVertexNormals();
  o.computeBoundingSphere();
  g.dispose();
  return o;
}

/** Fine rain mist and dust that the headlights catch: what tells the eye how fast it goes. */
export function specks(u: U, low: boolean) {
  const count = low ? 260 : 700;
  const r = rng(31);
  const g = new InstancedBufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  g.setAttribute("iF", new InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, () => r()), 4));
  g.instanceCount = count;
  return new Mesh(g, new ShaderMaterial({
    uniforms: u, ...ADD,
    vertexShader: `attribute vec4 iF; varying vec2 vU; varying vec3 vC; uniform vec3 uVel; ${COMMON}
    void main(){ vec3 B=vec3(26.,9.,44.); vec3 h=iF.xyz*B+vec3(sin(uTime*.5+iF.w*30.)*.6,-uTime*.35,cos(uTime*.4+iF.x*30.)*.6); vec3 p=uEye+mod(h-uEye,B)-B*.5; vec3 q=(uCarI*vec4(p,1.)).xyz; float out1=max(max(abs(q.x)-1.2,abs(q.z-1.)-2.6),q.y-1.4);
      // As long as the way it goes while the shutter is open.
      vec3 a=p-uVel*.010, b=p+uVel*.010; vec4 A=viewMatrix*vec4(a,1.), C=viewMatrix*vec4(b,1.); vec2 d=C.xy/-C.z-A.xy/-A.z; float l=length(d); d=l>1e-5?d/l:vec2(0.,1.); vec4 v=mix(A,C,position.y); float w=.0035+.0035*iF.w; v.xy+=vec2(-d.y,d.x)*position.x*w+d*(position.y-.5)*w*2.; vU=vec2(position.x,position.y*2.-1.);
      float z=-v.z; vC=(beams(p)*.0030+haze(normalize(p-uEye))*.03)*smoothstep(.7,2.5,z)*smoothstep(22.,14.,z)/(1.+l*40.); gl_Position=projectionMatrix*v; if(out1<0.||A.z>-.3||C.z>-.3) gl_Position=vec4(2.,2.,2.,1.); }`,
    fragmentShader: "varying vec2 vU; varying vec3 vC; void main(){ float a=(1.-vU.x*vU.x)*(1.-vU.y*vU.y); gl_FragColor=vec4(vC*a*6.,0.); }",
  }));
}
