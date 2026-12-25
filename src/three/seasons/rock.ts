/** The rock that carries the tree: sheer from the sea up, a small meadow on its head. Metres from the foot of the tree. */
import { BufferGeometry, DoubleSide, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NoBlending, ShaderMaterial } from "three";
import { COMMON } from "../drive/glsl";
import type { U } from "../drive/world";
import { clamp, rng, ss } from "../util";
import { FOOT, WIND, YEAR } from "./year";

const h3 = (x: number, y: number, z: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
const vn = (x: number, y: number, z: number) => {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const [a, b, c] = [x - i, y - j, z - k].map((t) => t * t * (3 - 2 * t));
  let s = 0;
  for (let n = 0; n < 8; n++) {
    const [u, v, w] = [n & 1, (n >> 1) & 1, n >> 2];
    s += h3(i + u, j + v, k + w) * (u ? a : 1 - a) * (v ? b : 1 - b) * (w ? c : 1 - c);
  }
  return s;
};
const ridge = (x: number, y: number, z: number) => 1 - Math.abs(vn(x, y, z) * 2 - 1);

/** How far the meadow reaches in this direction. */
const rim = (a: number) => 14.2 + 2.6 * (vn(Math.cos(a) * 1.5 + 3, 1, Math.sin(a) * 1.5) - 0.5) * 2 + 1.1 * (ridge(Math.cos(a) * 5, 4, Math.sin(a) * 5) - 0.5);
/** Height of the ground. */
export function ground(x: number, z: number) {
  const q = Math.hypot(x, z);
  const e = q / rim(Math.atan2(z, x));
  const calm = ss(1.6, 5, q);
  return calm * (0.75 * (vn(x * 0.19, 7, z * 0.19) - 0.5) + 0.22 * (vn(x * 0.7, 2, z * 0.7) - 0.5)) - 0.35 * ss(1.5, 9, q) - 1.5 * clamp((e - 0.74) / 0.26) ** 2.2 + 0.55 * ss(0.62, 0.9, e) * ss(0.55, 0.8, ridge(x * 0.33, 3, z * 0.33));
}

function shape(low: boolean) {
  const [n, m, k] = low ? [120, 58, 26] : [240, 128, 54];
  const p: number[] = [];
  const H = FOOT.y + 3;
  for (let j = 0; j <= m; j++)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      // From the edge down; the rows are close near the top.
      const v = (j / m) ** 1.35;
      const y = v * H;
      const [X, Y, Z] = [c * 1.3 + 5, y / 17, s * 1.3];
      const big = vn(X * 1.3, Y * 0.8, Z * 1.3) - 0.5;
      const wx = 0.4 * vn(X * 2, Y * 2, Z * 2);
      const cleft = ridge(X * 2.1 + wx, Y * 0.5, Z * 2.1);
      const slab = ridge(X * 4.3, Y * 2.8 + wx, Z * 4.3);
      const chip = ridge(X * 9.7 + wx, Y * 6.7, Z * 9.7);
      const st = Y * 1.9 + 1.5 * vn(X, 4, Z);
      const step = Math.floor(st) + Math.min(1, (st % 1) * 3);
      const from = ss(0, 0.07, v);
      const r = rim(a) + from * (1.2 * step + 7 * big - 5 * cleft ** 6 + 2.6 * (slab - 0.6) + 1.5 * (chip - 0.6) + 0.8 * (vn(X * 21, Y * 17, Z * 21) - 0.5)) - 1.6 * Math.sin(Math.min(1, v * 9) * Math.PI) * 0.5;
      p.push(c * r, ground(c * rim(a), s * rim(a)) - y, s * r);
    }
  for (let j = 1; j <= k; j++)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const q = rim(a) * (1 - j / k);
      const [x, z] = [Math.cos(a) * q, Math.sin(a) * q];
      p.push(x, ground(x, z), z);
    }
  const ix: number[] = [];
  const strip = (from: number, to: number) => {
    for (let i = 0; i < n; i++) {
      const [a, b, c, d] = [from + i, from + ((i + 1) % n), to + i, to + ((i + 1) % n)];
      ix.push(a, b, c, b, d, c);
    }
  };
  for (let j = 0; j < m; j++) strip(j * n, (j + 1) * n);
  for (let j = 0; j < k; j++) strip(j ? (m + j) * n : 0, (m + 1 + j) * n);
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(p, 3));
  // The meadow is seen from the other side than the walls: turned to match.
  const side = m * n * 6;
  for (let i = side; i < ix.length; i += 3) [ix[i + 1], ix[i + 2]] = [ix[i + 2], ix[i + 1]];
  g.setIndex(ix);
  g.computeVertexNormals();
  return g;
}

/** What lies on the ground: a leaf or a petal in every square of a loose net, turned as it fell. */
const LITTER = /* glsl */ `
vec2 fallen(vec2 p,float size,float many){ vec2 b=vec2(0.); for(int l=0;l<2;l++){ vec2 q=p/size+float(l)*7.31; vec2 k=floor(q), g=fract(q)-.5; float h=h21(k+float(l)*31.7); if(h<many){ g-=(vec2(h21(k+3.1),h21(k+7.7))-.5)*.5; float a=h21(k+11.3)*6.283, c=cos(a), s=sin(a); g=mat2(c,s,-s,c)*g; float e=1.-smoothstep(.30,.36,length(vec2(g.x,g.y*(1.7+g.x*1.5)))); if(e>b.x) b=vec2(e,h21(k+19.1)); } } return b; }`;

export function rock(u: U, low: boolean) {
  const o = new Mesh(shape(low), new ShaderMaterial({
    uniforms: u, blending: NoBlending, side: DoubleSide,
    vertexShader: "varying vec3 vP,vN; uniform vec3 uFoot; uniform float uNew; void main(){ vP=position; vN=normal; gl_Position=projectionMatrix*viewMatrix*vec4(position+uFoot-vec3(0.,(1.-uNew)*75.,0.),1.); }",
    fragmentShader: `varying vec3 vP,vN; ${COMMON}${YEAR}${LITTER} uniform sampler2D tRockC,tRockN; uniform float uSnow,uBloom,uGreen,uBurn,uLoose;
    vec3 tri(sampler2D s,vec3 p,vec3 w){ return texture2D(s,p.zy).rgb*w.x+texture2D(s,p.xz).rgb*w.y+texture2D(s,p.xy).rgb*w.z; }
    vec3 bump(vec3 p,vec3 n,vec3 w,float k){ vec2 a=texture2D(tRockN,p.zy).xy-.5, b=texture2D(tRockN,p.xz).xy-.5, c=texture2D(tRockN,p.xy).xy-.5; return normalize(n+(vec3(0.,a.y,a.x)*w.x+vec3(b.x,0.,b.y)*w.y+vec3(c.x,c.y,0.)*w.z)*k); }
    void main(){ vec3 V=vP+uFoot-uEye; float t=length(V); V/=t; vec3 N=normalize(vN); if(dot(N,V)>0.) N=-N; vec3 w=pow(abs(N),vec3(4.)); w/=w.x+w.y+w.z; float near=exp(-t*.045); vec3 P=vP+vec3(3.,5.,1.);
      vec3 m=normalize(mix(bump(P*.052,N,w,1.8),bump(P*.31,N,w,1.5),.45*near+.2)); float g=mix(dot(tri(tRockC,P*.052,w),vec3(.33)),dot(tri(tRockC,P*.31,w),vec3(.33)),.5); float n1=vn(vP.xz*.13+vP.y*.09), n2=vn(vP.xz*2.3+vP.y);
      vec3 al=mix(vec3(.170,.150,.138),vec3(.098,.090,.088),n1)*(.50+3.0*g); float streak=smoothstep(.5,.8,vn(vec2(atan(vP.x,vP.z)*21.,vP.y*.06)))*smoothstep(.6,.2,N.y); al*=1.-.4*streak;
      float q=length(vP.xz), flat1=smoothstep(.52,.80,m.y+.14*(n2-.5)); float soil=flat1*smoothstep(-9.,-1.5,vP.y+n1*3.);
      // The meadow: earth, and what the grass is at this time of the year.
      float warm=max(uBloom*.5,uGreen); vec3 turf=mix(vec3(.088,.074,.046),mix(vec3(.050,.068,.022),vec3(.115,.078,.030),uBurn),warm)*(1.0+1.1*vn(vP.xz*7.)); al=mix(al,turf*(.72+.5*n2),soil*.92);
      al=mix(al,vec3(.052,.040,.032),exp(-pow(q/1.9,2.))*soil*.7);
      if(q<17.&&t<60.&&flat1>.1){ float px=t*.0016; float many=smoothstep(12.5,4.,q)*.85*exp(-px*9.); vec2 b=fallen(vP.xz,.052,many*uBloom*(1.-uGreen*.85)); al=mix(al,mix(vec3(.42,.22,.24),vec3(.52,.34,.34),b.y),b.x*flat1); b=fallen(vP.xz+3.,.15,many*min(1.,uBurn*.55+uLoose*.5)); al=mix(al,mix(vec3(.44,.06,.014),vec3(.72,.20,.030),b.y)*(.7+.3*n2),b.x*flat1);
        // Too fine to be seen one by one: their colour.
        al=mix(al,vec3(.40,.24,.24),uBloom*(1.-uGreen*.85)*smoothstep(11.,3.,q)*.35*flat1*(1.-exp(-px*9.))); al=mix(al,vec3(.40,.085,.018),min(1.,uBurn*.5+uLoose*.6)*smoothstep(12.,3.,q)*.5*flat1*(1.-exp(-px*9.))); }
      float lies=smoothstep(.34,.60,m.y*.7+N.y*.35+(vn(vP.xz*.9+vP.y*.6)-.5)*.35-(1.-uSnow)*1.35)*smoothstep(-52.,-20.,vP.y+n1*12.); vec3 snow=vec3(.64,.67,.73); al=mix(al,snow,lies); m=normalize(mix(m,normalize(N+(vec3(vn(vP.xz*1.6),1.,vn(vP.zx*1.6+4.))-vec3(.5,0.,.5))*.28),lies*.85));
      float s=mix(1.,sunny(vP+N*.05,.0010,2.6,h21(gl_FragCoord.xy)*6.28),uAloft); float dl=max(dot(m,uS),0.); float ao=(.55+.55*g)*mix(1.,.42,exp(-max(q-.9,0.)*.85)*soil)*mix(1.,.62,smoothstep(9.,3.,q)*max(uBloom*.7,uGreen)*soil);
      vec3 low1=heaven(normalize(m+vec3(0.,.55,0.)))*1.05+haze(m)*.9+vec3(1.9,.68,.24)*dl*.5; vec3 c=al*mix(low1,round2(m)*ao*mix(2.3,1.3,max(soil,lies))+uSunL*dl*s*.92*(1.-.6*lies*(1.-soil)),uAloft); c+=snow*lies*uSunL*s*uAloft*.075; float sp=step(.997,h21(floor(vP.xz*240.)))*smoothstep(11.,3.,t); c+=uSunL*sp*lies*s*uAloft*.8;
      c+=al*lamps4(vP,m)*ao;
      vec3 R=reflect(V,m); float F=pow(1.-max(dot(-V,m),0.),5.); c+=mix(haze(R),dome(R),uAloft)*F*.08*ao;
      // Air between here and there, as thick as a morning is.
      c=mix(c,mix(haze(V),mix(uHor,uGnd,.35),uAloft),(1.-exp(-max(t-25.,0.)*.0016))*uAloft); gl_FragColor=vec4(c,t); }`,
  }));
  o.frustumCulled = false;
  return o;
}

/** Grass: short tufts on the meadow, longer towards the edge; under the snow only its tips. */
export function grass(u: U, low: boolean) {
  const r = rng(61);
  const count = low ? 5200 : 21000;
  const at = new Float32Array(count * 4);
  const more = new Float32Array(count * 4);
  for (let i = 0; i < count; ) {
    const a = r() * Math.PI * 2;
    const q = 1.7 + (rim(a) - 2.1) * Math.sqrt(r());
    const [x, z] = [Math.cos(a) * q, Math.sin(a) * q];
    if (vn(x * 0.55, 1, z * 0.55) + 0.35 * r() < 0.42) continue;
    at.set([x, ground(x, z) - 0.02, z, r() * 6.283], i * 4);
    more.set([0.55 + 0.75 * r() * (0.6 + 0.8 * vn(x * 0.4, 5, z * 0.4)), r(), r(), ss(9.5, 3, q)], i * 4);
    i++;
  }
  const g = new InstancedBufferGeometry();
  const p: number[] = [];
  const ix: number[] = [];
  // Three blades of a tuft.
  for (let b = 0; b < 3; b++) {
    const o = p.length / 3;
    for (const [s, t] of [[-1, 0], [1, 0], [-0.8, 0.42], [0.8, 0.42], [0, 1]]) p.push(s, t, b);
    ix.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4);
  }
  g.setAttribute("position", new Float32BufferAttribute(p, 3));
  g.setIndex(ix);
  g.setAttribute("iA", new InstancedBufferAttribute(at, 4));
  g.setAttribute("iB", new InstancedBufferAttribute(more, 4));
  g.instanceCount = count;
  const o = new Mesh(g, new ShaderMaterial({
    uniforms: u, blending: NoBlending, side: DoubleSide,
    vertexShader: `attribute vec4 iA,iB; varying vec3 vP,vN; varying vec3 vK; ${WIND} uniform vec3 uFoot; uniform float uSnow,uBloom,uGreen;
    void main(){ float k=position.z, a=iA.w+k*2.1, h=${low ? ".27" : ".21"}*iB.x*(1.-.22*k)*(.38+.30*max(uBloom,1.-uSnow)+.42*uGreen)*(1.-.45*uSnow)*mix(1.,.55,iB.w); vec3 d=vec3(cos(a),0.,sin(a)), x=vec3(-d.z,0.,d.x); float t=position.y, l=(.30+.35*iB.y)*t*t; float g=sin(uAir*2.2+dot(iA.xz,uWind.xy)*-.7+iB.z*2.)*.5+.5;
      vec3 p=iA.xyz+x*(position.x*${low ? ".0125" : ".0078"}*(1.-.35*t)+(k-1.)*.035)+vec3(0.,h*t,0.)+d*h*l+vec3(uWind.x,0.,uWind.y)*h*t*t*uWind.z*(.35+.55*g); vP=p; vN=normalize(vec3(0.,1.,0.)+d*.35-x*position.x*.4); vK=vec3(t,iB.y,iB.w); gl_Position=projectionMatrix*viewMatrix*vec4(p+uFoot,1.); }`,
    fragmentShader: `varying vec3 vP,vN,vK; ${COMMON}${YEAR} uniform float uSnow,uBloom,uGreen,uBurn;
    void main(){ vec3 V=vP+uFoot-uEye; float t=length(V); V/=t; vec3 m=normalize(vN); vec3 dry=mix(vec3(.150,.112,.060),vec3(.215,.165,.095),vK.y), fresh=mix(vec3(.062,.098,.026),vec3(.115,.150,.040),vK.y), old=mix(vec3(.230,.110,.034),vec3(.170,.070,.026),vK.y); vec3 al=mix(mix(dry,fresh,clamp(uBloom*.55+uGreen,0.,1.)),old,uBurn*.85)*(.45+.75*vK.x); al=mix(al,vec3(.80,.82,.86),uSnow*smoothstep(.25,.9,vK.x)*.8);
      float s=sunny(vP+vec3(0.,.05,0.),.0012,2.6,h21(gl_FragCoord.xy)*6.28); float back=pow(max(dot(V,uS),0.),3.); float ao=mix(1.,.5,vK.z*max(uBloom*.7,uGreen))*(.35+.65*vK.x); vec3 c=al*(round2(m)*ao+uSunL*s*(max(dot(m,uS),0.)*.62+.14+back*1.3*vK.x)); gl_FragColor=vec4(mix(al*(heaven(m)+haze(V)*.6),c,uAloft)+al*lamps4(vP,m)*ao,t); }`,
  }));
  o.frustumCulled = false;
  return o;
}
