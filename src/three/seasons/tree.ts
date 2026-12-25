/** The tree itself, grown and packed by journey-assets/tree (grow.py, body.py, pack.py): thick wood as one body, thin wood as tubes made here, twigs with their blossoms and leaves. Metres from its foot. */
import { BufferAttribute, BufferGeometry, DoubleSide, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NoBlending, ShaderMaterial, Vector3 } from "three";
import { COMMON } from "../drive/glsl";
import type { U } from "../drive/world";
import { f, rng } from "../util";
import { TWIG, WIND, YEAR } from "./year";

export type Grown = { body: BufferGeometry; wood: BufferGeometry; twigs: InstancedBufferGeometry; leaves: InstancedBufferGeometry; count: number };

export async function loadTree(file: Promise<Response>, low: boolean, rest: () => Promise<void>): Promise<Grown> {
  const res = await file;
  if (!res.ok) throw new Error(`tree: ${res.status}`);
  const b = await res.arrayBuffer();
  await rest();
  const [nv, ni, nn, ns] = new Int32Array(b, 0, 5);
  let at = 20;
  const take = <T,>(make: (at: number) => T, bytes: number) => {
    const o = make(at);
    at += bytes;
    return o;
  };
  const body = new BufferGeometry();
  body.setAttribute("aP", new BufferAttribute(take((o) => new Int16Array(b, o, nv * 4), nv * 8), 4));
  body.setAttribute("aB", new BufferAttribute(take((o) => new Int16Array(b, o, nv * 4), nv * 8), 4));
  body.setAttribute("aN", new BufferAttribute(take((o) => new Int8Array(b, o, nv * 4), nv * 4), 4, true));
  body.setIndex(new BufferAttribute(take((o) => new Uint16Array(b, o, ni), ni * 2 + ((ni * 2) % 4)), 1));
  const node = take((o) => new Int16Array(b, o, nn * 4), nn * 8);
  const more = take((o) => new Uint16Array(b, o, nn * 4), nn * 8);

  // Thin wood: a ring at every node, and one more where a side branch leaves.
  const P: number[] = [];
  const B: number[] = [];
  const N: number[] = [];
  const ix: number[] = [];
  const at3 = (i: number, o: Vector3) => o.set(node[i * 4] / 2000, node[i * 4 + 1] / 2000, node[i * 4 + 2] / 2000);
  const [p, q, d, x, y] = Array.from({ length: 5 }, () => new Vector3());
  const next = new Int32Array(nn).fill(-1);
  for (let i = 0; i < nn; i++) if (more[i * 4 + 1] !== 65535 && more[i * 4 + 3]) next[more[i * 4 + 1]] = i;
  const sides = (r: number) => (low ? (r > 0.02 ? 5 : 3) : r > 0.024 ? 7 : r > 0.014 ? 5 : 3);
  const ring = (i: number, r: number, dir: Vector3, n: number) => {
    at3(i, p);
    x.set(0.31, 0.2, 0.93).cross(dir).normalize();
    y.crossVectors(dir, x);
    const first = P.length / 4;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      P.push((p.x + (x.x * c + y.x * s) * r) * 2000, (p.y + (x.y * c + y.y * s) * r) * 2000, (p.z + (x.z * c + y.z * s) * r) * 2000, node[i * 4 + 3]);
      B.push(c * r * 1000, s * r * 1000, 32767, more[i * 4 + 2] / 2);
      N.push((x.x * c + y.x * s) * 127, (x.y * c + y.y * s) * 127, (x.z * c + y.z * s) * 127, 0);
    }
    return first;
  };
  const rings = new Int32Array(nn).fill(-1);
  const count = new Int32Array(nn);
  for (let i = 0; i < nn; i++) {
    const up = more[i * 4 + 1];
    if (up === 65535) continue;
    const r = more[i * 4] / 1e5;
    at3(up, q);
    at3(i, d).sub(q).normalize();
    let from = rings[up];
    let n = count[up];
    if (!more[i * 4 + 3] || from < 0) {
      n = sides(r);
      from = ring(up, r, d.clone(), n);
    }
    if (next[i] >= 0) d.add(at3(next[i], x).sub(at3(i, y)).normalize()).normalize();
    const to = ring(i, next[i] < 0 ? r * 0.35 : r, d.clone(), n);
    rings[i] = to;
    count[i] = n;
    for (let k = 0; k < n; k++) {
      const m = (k + 1) % n;
      ix.push(from + k, from + m, to + k, from + m, to + m, to + k);
    }
  }
  const wood = new BufferGeometry();
  wood.setAttribute("aP", new BufferAttribute(new Int16Array(P), 4));
  wood.setAttribute("aB", new BufferAttribute(new Int16Array(B), 4));
  wood.setAttribute("aN", new BufferAttribute(new Int8Array(N), 4, true));
  wood.setIndex(new BufferAttribute(new Uint32Array(ix), 1));
  await rest();

  const own = [
    ["iP", new InstancedBufferAttribute(take((o) => new Int16Array(b, o, ns * 4), ns * 8), 4)],
    ["iD", new InstancedBufferAttribute(take((o) => new Int8Array(b, o, ns * 4), ns * 4), 4, true)],
    ["iN", new InstancedBufferAttribute(take((o) => new Int8Array(b, o, ns * 4), ns * 4), 4, true)],
  ] as const;
  const twigs = twig(low);
  const leaves = sprig();
  for (const g of [twigs, leaves]) {
    for (const [name, a] of own) g.setAttribute(name, a);
    g.instanceCount = ns;
  }
  return { body, wood, twigs, leaves, count: ns };
}

/** Along y, 0.42 m, with two smaller ones on it. */
function twig(low: boolean) {
  const p: number[] = [];
  const ix: number[] = [];
  const stick = (a: number[], b: number[], r0: number, r1: number) => {
    const o = p.length / 4;
    for (const [e, r] of [[a, r0], [b, r1]] as const)
      for (let k = 0; k < 3; k++) p.push(e[0] + Math.cos(k * 2.094) * r, e[1], e[2] + Math.sin(k * 2.094) * r, k);
    for (let k = 0; k < 3; k++) ix.push(o + k, o + 3 + k, o + ((k + 1) % 3), o + ((k + 1) % 3), o + 3 + k, o + 3 + ((k + 1) % 3));
  };
  const w = low ? 1.7 : 1;
  stick([0, 0, 0], [0.012, 0.22, 0.006], 0.0052 * w, 0.004 * w);
  stick([0.012, 0.22, 0.006], [-0.01, 0.43, 0.012], 0.004 * w, 0.0016 * w);
  stick([0.004, 0.1, 0.002], [0.1, 0.24, 0.05], 0.0034 * w, 0.0014 * w);
  stick([0.01, 0.2, 0.005], [-0.08, 0.35, -0.06], 0.003 * w, 0.0012 * w);
  const g = new InstancedBufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(p, 4));
  g.setIndex(ix);
  return g;
}

/** Ten small faces, each of them a leaf (A) that has been a petal of one of two blossoms (B). aL: chance, along it, across. */
function sprig() {
  const r = rng(8);
  const [A, NA, B, NB, L, ix]: number[][] = [[], [], [], [], [], []];
  const [a, u, w, n] = Array.from({ length: 4 }, () => new Vector3());
  const shape = [[0, 0], [0.46, -1], [1, 0], [0.46, 1]];
  for (let k = 0; k < 10; k++) {
    const o = L.length / 3;
    const c = r();
    const turn = k * 2.4 + 0.5 * r();
    const h = 0.05 + k * 0.041;
    // The leaf stands off the twig and hangs a little.
    u.set(Math.cos(turn), 0.55 + 0.5 * r() - 0.35 * r(), Math.sin(turn)).normalize();
    w.set(-Math.sin(turn), 0.5 * (r() - 0.5), Math.cos(turn)).normalize();
    n.crossVectors(w, u).normalize();
    const [long, half] = [0.115 + 0.05 * r(), 0.036 + 0.012 * r()];
    a.set(Math.cos(turn) * 0.015, h, Math.sin(turn) * 0.015);
    for (const [s, t] of shape) {
      const fold = Math.abs(t) * 0.016 - s * s * 0.022;
      A.push(a.x + u.x * s * long + w.x * t * half + n.x * fold, a.y + u.y * s * long + w.y * t * half + n.y * fold, a.z + u.z * s * long + w.z * t * half + n.z * fold);
      NA.push(n.x - w.x * t * 0.35, n.y - w.y * t * 0.35, n.z - w.z * t * 0.35);
      L.push(c, s, t);
    }
    // Five of them round one middle.
    const j = k % 5;
    const e = k < 5 ? 0 : 1;
    const face = new Vector3(e ? -0.7 : 0.75, 0.7, e ? 0.5 : -0.4).normalize();
    const mid = new Vector3(e ? -0.05 : 0.06, e ? 0.37 : 0.17, e ? 0.03 : -0.03);
    const x = new Vector3(0.2, 0.3, 0.9).cross(face).normalize();
    const y = new Vector3().crossVectors(face, x);
    const g = (j / 5) * Math.PI * 2 + e;
    u.copy(x).multiplyScalar(Math.cos(g)).addScaledVector(y, Math.sin(g)).addScaledVector(face, 0.42).normalize();
    w.copy(y).multiplyScalar(Math.cos(g)).addScaledVector(x, -Math.sin(g));
    n.crossVectors(u, w).normalize();
    for (const [s, t] of shape) {
      const s2 = s === 0.46 ? 0.66 : s;
      B.push(mid.x + u.x * s2 * 0.062 + w.x * t * 0.034 + face.x * 0.01 * s, mid.y + u.y * s2 * 0.062 + w.y * t * 0.034 + face.y * 0.01 * s, mid.z + u.z * s2 * 0.062 + w.z * t * 0.034 + face.z * 0.01 * s);
      NB.push(n.x, n.y, n.z);
    }
    ix.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const g = new InstancedBufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(A, 3));
  g.setAttribute("aNA", new Float32BufferAttribute(NA, 3));
  g.setAttribute("aPB", new Float32BufferAttribute(B, 3));
  g.setAttribute("aNB", new Float32BufferAttribute(NB, 3));
  g.setAttribute("aL", new Float32BufferAttribute(L, 3));
  g.setIndex(ix);
  return g;
}

/** Turns a thing that grows along y into its place on the tree. */
const PLACED = /* glsl */ `
attribute vec4 iP,iD,iN;
mat3 grown(){ vec3 y=normalize(iD.xyz), x=normalize(cross(abs(y.y)<.95?vec3(0.,1.,0.):vec3(1.,0.,0.),y)), z=cross(x,y); float a=iD.w*3.1416, c=cos(a), s=sin(a); return mat3(x*c+z*s,y,z*c-x*s); }
`;
/** How far each season has come on this twig. It begins at the one the lens looks at and runs through the crown. */
const TOLD = /* glsl */ `
uniform float uBloom,uGreen,uBurn,uLoose;
float past(float k,float w){ return smoothstep(0.,1.,(k*1.42-w)/.42); }
vec4 told(vec3 p,float chance){ float far=distance(p,vec3(${f(TWIG.x)},${f(TWIG.y)},${f(TWIG.z)}))/17.; return vec4(past(uBloom,far*.82+chance*.18),past(uGreen,clamp((p.y-3.)/9.,0.,1.)*.55+chance*.45),past(uBurn,(1.-clamp((p.y-3.)/8.5,0.,1.))*.55+chance*.45),past(uLoose,chance)); }
`;

export type Tree = { wood: ShaderMaterial; twigs: ShaderMaterial; leaves: ShaderMaterial; parts: Mesh[]; shades: Mesh[]; green: Mesh };

export function tree(u: U, g: Grown, low: boolean): Tree {
  const shadow = { uniforms: u, side: DoubleSide, fragmentShader: "void main(){ gl_FragColor=vec4(1.); }" } as const;
  const WOODY = `attribute vec4 aP,aB,aN; varying vec3 vP,vN,vB; varying vec2 vK; ${WIND} uniform vec3 uFoot; uniform float uNew; void main(){ vec3 p=aP.xyz/2000.; vN=normalize(aN.xyz); p+=swing(p); vP=p; p.y-=(1.-uNew)*75.; vB=vec3(aB.xy/1000.,aP.w/100.); vK=aB.zw/32767.; gl_Position=projectionMatrix*viewMatrix*vec4(p+uFoot,1.); }`;
  const BARK = `varying vec3 vP,vN,vB; varying vec2 vK; ${COMMON}${YEAR} uniform float uSnow,uGreen,uBloom;
    float n3(vec3 p){ float a=vn(p.xy+floor(p.z)*vec2(37.1,17.7)), b=vn(p.xy+(floor(p.z)+1.)*vec2(37.1,17.7)), f=fract(p.z); return mix(a,b,f*f*(3.-2.*f)); }
    /* Old bark: long plates between cracks that run along the wood, wound a little. */
    float bark(vec3 b,float fine){ vec3 q=vec3(b.xy*9.,b.z*1.9); q.xy+=vec2(n3(q*.7),n3(q*.7+9.))*1.5; float a=1.-abs(n3(q)*2.-1.), c=1.-abs(n3(q*vec3(2.3,2.3,2.7)+5.)*2.-1.); return 1.-pow(a,3.)*.62-pow(c,4.)*.26*fine+(n3(vec3(b.xy*95.,b.z*38.))-.5)*.30*fine; }
    void main(){ vec3 V=vP+uFoot-uEye; float t=length(V); V/=t; vec3 N=normalize(vN); if(dot(N,V)>.2) N=-N; float r=length(vB.xy), near=exp(-t*.06), thick=smoothstep(.03,.14,r); float h=1.,rough=0.;
      vec3 m=N; if(thick>0.&&near>.03){ float e=.006+t*.0008; h=bark(vB,near); vec3 X=normalize(cross(abs(N.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.),N)), Y=cross(N,X); vec3 s1=dFdx(vP), s2=dFdy(vP); float hx=dFdx(h), hy=dFdy(h); vec3 R1=cross(s2,N), R2=cross(N,s1); float det=dot(s1,R1); vec3 g=sign(det)*(hx*R1+hy*R2); m=normalize(abs(det)*N-g*.030*thick*near*2.2); }
      vec3 al=mix(vec3(.105,.088,.078),vec3(.215,.180,.155),clamp(h,0.,1.)*.75)*(.72+.5*vn(vec2(vB.z*1.3,vB.x*3.+vB.y*2.))); al*=mix(1.,h*.75+.3,thick*near); al=mix(al*.8,al,thick);
      // Moss where rain stands, on the side away from the sun, once it is warm.
      float moss=smoothstep(.15,.7,N.y*.6+vn(vP.xz*2.1+vP.y*1.4)*.75-.15)*thick*smoothstep(7.,2.,vP.y); al=mix(al,vec3(.062,.082,.028)*(.6+.8*vn(vP.xz*31.+vP.y*23.)),moss*(.25+.55*uGreen)*(1.-uSnow));
      float leafy=max(uBloom*.6,uGreen); float ao=vK.x*mix(1.,.25+.75*vK.y,leafy);
      // Snow lies on whatever looks up, thicker on thick wood.
      float lies=smoothstep(.30,.62,m.y*.55+N.y*.55+(vn(vP.xz*4.7+vP.y*3.)-.5)*.5-(1.-uSnow)*1.5); float white=lies*uSnow; vec3 snow=vec3(.60,.63,.69); al=mix(al,snow,white); m=normalize(mix(m,N,white*.8));
      float s=mix(1.,sunny(vP+N*.035,.0009,2.2,h21(gl_FragCoord.xy)*6.28),uAloft); float dl=max(dot(m,uS),0.); vec3 c=al*(mix(heaven(normalize(m+vec3(0.,.35,0.)))*1.1+vec3(1.9,.68,.24)*dl*.6,round2(m)+uSunL*dl*s*.92,uAloft)*ao);
      c+=al*lamps4(vP,m)*ao;
      // Snow lets light in: soft at the edge of the shade, and it sparkles.
      c+=snow*white*uSunL*s*uAloft*(.10+.10*pow(1.-dl,2.)); float sp=step(.9965,h21(floor(vP.xz*130.+vP.y*90.)))*near; c+=uSunL*sp*white*s*uAloft*1.4*step(t,9.);
      float F=pow(1.-max(dot(-V,m),0.),5.); c+=mix(haze(reflect(V,m)),dome(reflect(V,m)),uAloft)*F*.10*ao; c+=uSunL*s*uAloft*pow(max(dot(reflect(V,m),uS),0.),18.)*.035*(1.-white);
      gl_FragColor=vec4(c,t); }`;
  const wood = new ShaderMaterial({ uniforms: u, blending: NoBlending, side: DoubleSide, vertexShader: WOODY, fragmentShader: BARK });
  const TWIGGY = `uniform vec3 uEye; varying vec3 vP,vN,vB; varying vec2 vK; ${PLACED}${WIND}${TOLD} uniform vec3 uFoot;
    void main(){ vec3 o=iP.xyz/2000.; mat3 m=grown(); vec3 l=position; vec3 n=normalize(m*vec3(sin(l.x*900.),.2,cos(l.z*900.))); vec3 p=o+m*l; p+=swing(o); p=mix(o,p,smoothstep(.55,1.5,distance(p+uFoot,uEye))); vN=normalize(n+vec3(0.,.6,0.)); vP=p; vB=vec3(.004,.002,l.y); vK=vec2(1.,iP.w/32767.); gl_Position=projectionMatrix*viewMatrix*vec4(p+uFoot,1.); }`;
  const twigs = new ShaderMaterial({ uniforms: u, blending: NoBlending, side: DoubleSide, vertexShader: TWIGGY, fragmentShader: BARK });

  const LEAFY = (shade: boolean) => `attribute vec3 aNA,aPB,aNB,aL; varying vec3 vP,vN,vL; varying vec4 vT,vC; ${PLACED}${WIND}${TOLD} uniform vec3 uFoot;
    void main(){ vec3 o=iP.xyz/2000.; mat3 m=grown(); float ch=fract(aL.x+iN.w*.5+.5); vec4 T=told(o,ch); float petal=T.x*(1.-smoothstep(.0,.55,T.y)), leaf=smoothstep(.35,1.,T.y)*(1.-T.w); float size=.86+.34*iN.w;
      vec3 a=petal>0.&&leaf<=0.?aPB*mix(.35,1.,petal):position; vec3 stem=vec3(0.,min(position.y,.42),0.); if(leaf>0.) a=stem+(position-stem)*leaf*1.16; float on=max(petal,leaf); if(on<.02){ gl_Position=vec4(2.,2.,2.,1.); vP=vN=vL=vec3(0.); vT=vC=vec4(0.); return; }
      if(leaf<=0.) { a=mix(vec3(0.,a.y,0.)*.9+a*.1,a,smoothstep(0.,.6,petal)); }
      vec3 n=normalize(m*(leaf>0.?aNA:aNB)); vec3 p=o+m*a*size${low && !shade ? "*1.62" : low ? "*1.9" : shade ? "*1.25" : ""}; p+=swing(o); float fl=uAir*(5.+3.*ch)+ch*40.+dot(o,vec3(1.3,.7,1.1)); p+=n*sin(fl)*(.010+.020*uWind.z)*aL.y; n=normalize(n+vec3(sin(fl),.0,cos(fl*1.1))*.22*uWind.z);
      vP=p; vN=n; vL=vec3(aL.yz,ch); vT=vec4(petal,leaf,T.z,iP.w/32767.); vC=vec4(normalize(iN.xyz),iN.w); gl_Position=projectionMatrix*viewMatrix*vec4(p+uFoot,1.); }`;
  const leaves = new ShaderMaterial({
    uniforms: u, blending: NoBlending, side: DoubleSide, vertexShader: LEAFY(false),
    fragmentShader: `varying vec3 vP,vN,vL; varying vec4 vT,vC; ${COMMON}${YEAR}
    void main(){ vec3 V=vP+uFoot-uEye; float t=length(V); V/=t; vec3 N=normalize(vN); if(dot(N,V)>0.) N=-N; vec3 C=vC.xyz; float ch=vL.z, tw=vC.w*.5+.5; vec3 m=normalize(N*.62+C*.75); float isleaf=step(.001,vT.y); float L=vT.w;
      // Blossom: almost white, a blush from its middle. Leaf: deep green, young ones lighter; then ember from the edge in.
      vec3 pet=mix(vec3(.62,.21,.26),mix(vec3(.80,.55,.57),vec3(.85,.68,.67),tw),smoothstep(.0,.62,vL.x)); vec3 gr=mix(vec3(.052,.105,.026),vec3(.105,.170,.038),ch*.6+.4*tw); gr*=.85+.3*smoothstep(.12,.0,abs(vL.y));
      vec3 em=mix(vec3(.46,.055,.012),vec3(.74,.175,.022),smoothstep(.1,.75,fract(ch*7.3+tw*.6))); em=mix(em,vec3(.80,.27,.040),step(.86,fract(ch*13.7))); float edge=clamp(vT.z*1.7-.7*(1.-max(vL.x,abs(vL.y))),0.,1.); vec3 al=mix(pet,mix(gr,em,edge),isleaf);
      vec3 tr=mix(vec3(.68,.34,.35),mix(vec3(.125,.215,.030),em*vec3(1.35,1.25,1.),edge),isleaf);
      float s=sunny(vP+C*.05,.0012,3.2,h21(gl_FragCoord.xy)*6.28); float d1=max(dot(m,uS),0.), back=max(dot(-N,uS),0.)*.75+.25*max(dot(V,uS),0.); float open1=mix(.30,1.,L);
      // Deep in the crown the light has gone through other leaves and has their colour.
      vec3 inner=mix(vec3(1.),tr*2.2,(1.-L)*.55); vec3 c=al*(round2(normalize(N*.4+C))*(.34+1.0*L)*inner)+uSunL*s*open1*(al*d1*.88+tr*back*.78);
      vec3 H=normalize(uS-V); c+=uSunL*s*isleaf*pow(max(dot(N,H),0.),36.)*.055*(1.-edge*.6); float F=pow(1.-abs(dot(N,V)),4.); c+=dome(reflect(V,N))*F*.05*isleaf*L;
      c+=al*lamps4(vP,m); gl_FragColor=vec4(c,t); }`,
  });
  const made = (geo: BufferGeometry, m: ShaderMaterial) => {
    const o = new Mesh(geo, m);
    o.frustumCulled = false;
    return o;
  };
  const parts = [made(g.body, wood), made(g.wood, wood), made(g.twigs, twigs)];
  const green = made(g.leaves, leaves);
  parts.push(green);
  // For the shade every second one is enough, a little larger.
  const some = g.leaves.clone();
  some.instanceCount = Math.round(g.count * (low ? 1 : 0.7));
  const shades = [made(g.body, new ShaderMaterial({ ...shadow, vertexShader: WOODY })), made(g.wood, new ShaderMaterial({ ...shadow, vertexShader: WOODY })), made(some, new ShaderMaterial({ ...shadow, vertexShader: LEAFY(true) }))];
  return { wood, twigs, leaves, parts, shades, green };
}
