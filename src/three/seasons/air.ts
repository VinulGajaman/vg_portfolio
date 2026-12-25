/** What the wind carries, the paper lanterns in the tree, and the years that stand in the clouds. */
import { BufferAttribute, BufferGeometry, CustomBlending, DoubleSide, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NoBlending, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, ShaderMaterial, SrcAlphaFactor, Vector3, Vector4, ZeroFactor } from "three";
import { COMMON, EMBER } from "../drive/glsl";
import type { U } from "../drive/world";
import { rng } from "../util";
import type { Grown } from "./tree";
import { WIND, YEAR } from "./year";

const OVER = { transparent: true, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor } as const;

/** Snow, petals, seeds in the light, leaves: always the same flakes, each of them changes when it is too small to be seen. */
export function flakes(u: U, low: boolean) {
  Object.assign(u, { uKind: { value: 0 }, uMany: { value: 0 }, uDrift3: { value: new Vector3() }, uHand: { value: new Vector4(0, 0, -1, 0) } });
  const count = low ? 900 : 2600;
  const r = rng(23);
  const g = new InstancedBufferGeometry();
  const p: number[] = [];
  const ix: number[] = [];
  for (let j = 0; j <= 9; j++) for (let i = -1; i <= 1; i++) p.push(i, j / 9, 0);
  for (let j = 0; j < 9; j++)
    for (let i = 0; i < 2; i++) {
      const a = j * 3 + i;
      ix.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
    }
  g.setAttribute("position", new Float32BufferAttribute(p, 3));
  g.setIndex(ix);
  g.setAttribute("iF", new InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, () => r()), 4));
  g.instanceCount = count;
  const o = new Mesh(g, new ShaderMaterial({
    uniforms: u, blending: NoBlending, side: DoubleSide,
    vertexShader: `attribute vec4 iF; varying vec3 vP,vN; varying vec3 vK; ${COMMON} uniform vec3 uFoot,uDrift3; uniform vec4 uHand; uniform float uKind,uMany,uAir;
    mat3 spin(vec3 a,float t){ float c=cos(t),s=sin(t); vec3 k=a*(1.-c); return mat3(c+a.x*k.x,a.y*k.x+a.z*s,a.z*k.x-a.y*s,a.x*k.y-a.z*s,c+a.y*k.y,a.z*k.y+a.x*s,a.x*k.z+a.y*s,a.y*k.z-a.x*s,c+a.z*k.z); }
    void main(){ gl_Position=vec4(2.,2.,2.,1.); vP=vN=vK=vec3(0.); if(iF.w>uMany) return; float ch=fract(iF.x*7.7+iF.y*3.1), k=uKind+(ch-.5)*.6+.5, kind=floor(k), size=smoothstep(0.,.10,min(fract(k),1.-fract(k))+.0);
      vec3 B=vec3(26.,13.,26.); float heavy=.75+.5*iF.z; vec3 way=uDrift3*heavy+vec3(sin(uAir*1.3+iF.w*40.),.35*sin(uAir*1.9+iF.x*50.),cos(uAir*1.1+iF.y*60.))*(kind<.5?.25:.55); vec3 c=uEye+mod(iF.xyz*B+way-uEye,B)-B*.5;
      vec3 e=c-uEye; float al=dot(e,uHand.xyz); vec3 off=e-uHand.xyz*al; float d=length(off)+1e-3; if(al>0.) c+=off/d*uHand.w*exp(-d*d/(.5+al*.10))*(.35+al*.09); e=c-uEye; float t=length(e); float t1=position.y, x=position.x, w=kind<1.5?sqrt(max(sin(3.1416*pow(t1,.8)),0.)):pow(max(sin(3.1416*pow(t1*.96+.02,.66)),0.),.8); float L,W; vec3 q; vec3 n;
      if(kind<.5||(kind>1.5&&kind<2.5)){ L=(kind<.5?.0062:.0045)*(.6+.8*iF.z); vec3 r1=normalize(cross(e,vec3(0.,1.,0.))), u1=normalize(cross(r1,e)); float a=t1*2.-1.; q=(u1*a+r1*x*sqrt(max(1.-a*a,0.)))*L*max(1.,t*.13); n=-e/t; }
      else { bool leaf=kind>2.5; L=(leaf?.125:.034)*(.75+.5*iF.z); W=(leaf?.036:.0145)*(.75+.5*iF.z); vec3 a=normalize(iF.xyz-.5); float s1=uAir*(leaf?1.6:2.3)*(iF.y>.5?1.:-1.)*(.6+iF.z)+iF.w*30.; mat3 M=spin(a,s1); float bend=(leaf?.035:.012); vec3 l=vec3(x*w*W,(t1-.5)*L,(x*x*.35*w-(t1-.5)*(t1-.5)*2.)*bend+sin(t1*5.+iF.z*9.)*bend*.25); q=M*l; n=M*normalize(vec3(-x*.5,(t1-.5)*1.1,1.)); }
      vec3 P=c+q*size; if(t>13.) return; P=c+q*size*smoothstep(.45,1.3,t); vP=P; vN=n; vK=vec3(kind,ch,abs(x)); gl_Position=projectionMatrix*viewMatrix*vec4(P,1.); }`,
    fragmentShader: `varying vec3 vP,vN,vK; ${COMMON}${YEAR}
    void main(){ vec3 V=vP-uEye; float t=length(V); V/=t; vec3 N=normalize(vN); if(dot(N,V)>0.) N=-N; float s=sunny(vP-uFoot,.0012,3.,1.); vec3 al,tr; float d1=max(dot(N,uS),0.), b=max(dot(-N,uS),0.); vec3 c;
      if(vK.x<.5){ al=vec3(.55); c=al*(round2(vec3(0.,.4,0.))*1.1+uSunL*s*(.12+.9*pow(max(dot(V,uS),0.),6.))); } else if(vK.x>1.5&&vK.x<2.5){ c=uSunL*(.05+1.1*pow(max(dot(V,uS),0.),4.))*s+round2(-V)*.35; }
      else { bool leaf=vK.x>2.5; al=leaf?mix(vec3(.46,.055,.012),vec3(.76,.20,.026),vK.y):mix(vec3(.62,.40,.41),vec3(.70,.55,.54),vK.y); tr=leaf?al*vec3(1.4,1.25,1.):vec3(.55,.34,.33); if(leaf) al*=1.-.35*smoothstep(.18,.0,vK.z); c=al*round2(N)+uSunL*s*(al*d1*.9+tr*b*(leaf?.42:.6)); }
      gl_FragColor=vec4(mix(c*.4,c,uAloft),t); }`,
  }));
  o.frustumCulled = false;
  return o;
}

/** Four of them hang in the tree, the same paper as along the road; with every step of the story one more is lit. */
export function lanterns(u: U, g: Grown) {
  Object.assign(u, { uLamps: { value: new Vector4() } });
  const P = g.wood.getAttribute("aP") as BufferAttribute;
  const hang = [[4.9, 5.6, 2.4], [-5.4, 5.2, 2.6], [1.2, 5.4, 4.6], [-2.4, 5.8, -4.0]].map(([x, y, z]) => {
    let best = 1e9;
    let o = [x, y, z];
    for (let i = 0; i < P.count; i += 3) {
      const [a, b, c] = [P.getX(i) / 2000, P.getY(i) / 2000, P.getZ(i) / 2000];
      const d = Math.hypot(a - x, (b - y) * 0.7, c - z);
      if (d < best) [best, o] = [d, [a, b, c]];
    }
    return o;
  });
  const p: number[] = [];
  const k: number[] = [];
  const ix: number[] = [];
  const lathe = (rows: [number, number, number][], n: number) => {
    const o = p.length / 3;
    for (const [r, y, kind] of rows)
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        p.push(Math.cos(a) * r, y, Math.sin(a) * r);
        k.push(kind);
      }
    for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n; i++) {
      const [a, b] = [o + j * n + i, o + j * n + ((i + 1) % n)];
      ix.push(a, b, a + n, b, b + n, a + n);
    }
  };
  // The cord, wood above and below, and ribs of paper between.
  lathe([[0.004, 0, 0], [0.004, -0.85, 0]], 4);
  lathe([[0.02, -0.83, 0], [0.085, -0.85, 0], [0.085, -0.885, 0]], 18);
  const ribs = 9;
  lathe(Array.from({ length: ribs * 2 + 1 }, (_, i) => {
    const t = i / (ribs * 2);
    return [0.085 + 0.095 * Math.pow(Math.sin(Math.PI * (0.06 + 0.88 * t)), 0.62) - (i % 2 ? 0 : 0.007), -0.885 - 0.4 * t, 1] as [number, number, number];
  }), 18);
  lathe([[0.085, -1.285, 0], [0.085, -1.32, 0], [0.01, -1.33, 0]], 18);
  const geo = new InstancedBufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(p, 3));
  geo.setAttribute("aK", new Float32BufferAttribute(k, 1));
  geo.setIndex(ix);
  geo.setAttribute("iA", new InstancedBufferAttribute(Float32Array.from(hang.flatMap((h, i) => [...h, i])), 4));
  geo.instanceCount = 4;
  const o = new Mesh(geo, new ShaderMaterial({
    uniforms: u, blending: NoBlending, side: DoubleSide,
    vertexShader: `attribute vec4 iA; attribute float aK; varying vec3 vP,vN,vL; varying float vK,vOn; uniform vec4 uLamps; ${WIND} uniform vec3 uFoot; void main(){ float i=iA.w; vOn=i<.5?uLamps.x:i<1.5?uLamps.y:i<2.5?uLamps.z:uLamps.w; vec2 a=uWind.xy*uWind.z*(.10+.10*sin(uAir*1.7+i*2.))+vec2(sin(uAir*7.+i),cos(uAir*6.+i))*uWind.w*.12; vec3 p=position; p.xz+=a*p.y*-1.; vL=position; vN=normalize(vec3(position.x,.0,position.z)+1e-4); p+=iA.xyz+swing(iA.xyz); vP=p; vK=aK; gl_Position=projectionMatrix*viewMatrix*vec4(p+uFoot,1.); }`,
    fragmentShader: `varying vec3 vP,vN,vL; varying float vK,vOn; ${COMMON}${YEAR} void main(){ vec3 V=vP+uFoot-uEye; float t=length(V); V/=t; vec3 N=normalize(vN); if(dot(N,V)>0.) N=-N; float s=sunny(vP,.0012,2.,1.); vec3 al=vK>.5?vec3(.62,.40,.27):vec3(.05,.036,.03); vec3 c=al*(round2(N)+uSunL*s*(max(dot(N,uS),0.)*.8+.12)); float h=(vL.y+1.085)/.2; float fl=.93+.07*sin(uTime*9.+vP.x)*sin(uTime*5.3); if(vK>.5) c+=${EMBER}*vOn*fl*(2.6*exp(-pow(h+.35,2.)*1.5)*pow(abs(dot(N,V)),.7)+.8); gl_FragColor=vec4(c,t); }`,
  }));
  o.frustumCulled = false;
  return o;
}

/** A year, as high as a house, in the clouds behind the tree: solid letters, lit by the same sun, their feet in the white. */
export function years(u: U, low: boolean) {
  Object.assign(u, { tYr: { value: null }, uYrA: { value: new Vector3() }, uYrR: { value: new Vector3(1, 0, 0) }, uYrU: { value: new Vector3(0, 1, 0) }, uYrK: { value: new Vector4() } });
  const o = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
    uniforms: u, ...OVER, side: DoubleSide,
    vertexShader: "varying vec3 vP; varying vec2 v; uniform vec3 uYrA,uYrR,uYrU,uFoot; void main(){ v=position.xy*.5+.5; vP=uYrA+uYrR*position.x+uYrU*position.y; gl_Position=projectionMatrix*viewMatrix*vec4(vP+uFoot,1.); }",
    fragmentShader: `varying vec3 vP; varying vec2 v; ${COMMON}${YEAR} uniform sampler2D tYr; uniform float uBurn; uniform vec3 uYrR,uYrU; uniform vec4 uYrK;
    /* On narrow screens the trunk stands in the middle of the number: it opens there. */
    float ink1(vec2 q){ float x=q.x*(1.+uYrK.y), a=x<.5?x:x-uYrK.y; return x>.5&&a<.5?0.:textureLod(tYr,vec2(a,q.y),uYrK.z).r; }
    void main(){ if(uYrK.x<.003) discard; vec3 V=normalize(vP+uFoot-uEye); vec3 R=normalize(uYrR), U1=normalize(uYrU), n=normalize(cross(R,U1)); if(dot(n,V)>0.) n=-n; vec2 k=vec2(dot(V,R)/(2.*length(uYrR)),dot(V,U1)/(2.*length(uYrU)))/max(-dot(V,n),.2);
      // Seen into it: where the front is missed, the flank may be hit.
      const int S=${low ? 8 : 16}; float a=0., deep=1., fr=ink1(v); for(int i=0;i<S;i++){ float z=(float(i)+.5)/float(S); float q=ink1(v+k*z*5.5); if(q>.5){ a=1.; deep=z; break; } } a=max(fr,a*.98); if(a<.02) discard;
      vec3 up=vec3(0.,1.,0.); vec3 lit=uSunL*max(dot(n,uS),.62)*.55+round2(n)*1.05; vec3 side=round2(-U1)*.55+uSunL*.10; vec3 ink=mix(vec3(.43,.078,.003),vec3(.46,.040,.0),uBurn); vec3 c=mix(ink*.55*side*(1.-.45*deep),ink*(lit*(1.-.45*uBurn)+uBurn*.1),fr);
      // Thin air before it, and the white it stands in.
      float mist=1.-smoothstep(uYrK.w-.28,uYrK.w,v.y+(vn(vP.xz*.07+uTime*.05)-.5)*.34); c=mix(c,mix(uHor,uGnd,.4)+uSunL*.10,clamp(.04+mist*.96,0.,1.)); gl_FragColor=vec4(c,a*uYrK.x*(1.-mist*.75)); }`,
  }));
  o.frustumCulled = false;
  o.renderOrder = 12;
  return o;
}

/** The sky of the four seasons, over the last sky of the Work. */
export function firmament(u: U) {
  const tri = new BufferGeometry();
  tri.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const o = new Mesh(tri, new ShaderMaterial({
    uniforms: u, ...OVER, depthWrite: false,
    vertexShader: "varying vec3 vD; uniform mat4 uInv,uCam; void main(){ vec4 q=uInv*vec4(position.xy,1.,1.); vD=(uCam*vec4(q.xyz/q.w,0.)).xyz; gl_Position=vec4(position.xy,.99999,1.); }",
    fragmentShader: `varying vec3 vD; ${COMMON}${YEAR} float fb(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
    void main(){ if(uAloft<.002) discard; vec3 d=normalize(vD); vec3 c=dome(d); float o=acos(clamp(dot(d,uS),-1.,1.));
      // High thin ice clouds, combed by the wind, and one layer of small ones.
      if(d.y>.01){ vec2 p=d.xz/(d.y+.14); vec2 q=vec2(p.x*.75+p.y*.66,p.y*.75-p.x*.66)*vec2(.55,1.9)+uTime*.003; float n=fb(q+fb(q*.6+3.)*1.6), n2=fb(p*2.3+n*1.2+uTime*.004); float ci=smoothstep(.46,.86,n)*smoothstep(.01,.22,d.y), cu=smoothstep(.56,.80,n2)*smoothstep(.42,.6,n)*smoothstep(.02,.2,d.y); vec3 l=uSunL*(.085+.42*exp(-o*2.6))+mix(uHor,uZen,.35)*.9; c=mix(c,l,ci*.55); c=mix(c,l*1.08,cu*.5); }
      c+=uSunL*(smoothstep(.0245,.0215,o)*5.+exp(-o*30.)*.55); gl_FragColor=vec4(c,uAloft<.999?uAloft:900.); }`,
  }));
  o.frustumCulled = false;
  o.renderOrder = 11;
  return o;
}
