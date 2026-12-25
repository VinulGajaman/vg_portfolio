/** One twig, seen from as near as a bee: its snow melts, its buds open. Real petals; the lens stands half a metre away. */
import { BufferGeometry, CatmullRomCurve3, DoubleSide, Float32BufferAttribute, Group, Matrix4, Mesh, NoBlending, Quaternion, ShaderMaterial, Vector3 } from "three";
import { COMMON } from "../drive/glsl";
import type { U } from "../drive/world";
import { rng } from "../util";
import { BRANCH, TWIG, WIND, YEAR } from "./year";

export function bloom(u: U, low: boolean) {
  Object.assign(u, { uOpen: { value: 0 }, uMelt: { value: 0 } });
  const all = new Group();
  const r = rng(19);
  // From the end of a branch out to its place.
  const end = TWIG.clone().add(new Vector3(0.17, 0.085, -0.03));
  const mid = BRANCH.clone().lerp(TWIG, 0.42).add(new Vector3(0, -0.05, 0.02));
  const line = new CatmullRomCurve3([BRANCH, mid, TWIG.clone().add(new Vector3(-0.17, -0.035, 0.05)), TWIG.clone().add(new Vector3(0, -0.012, 0.0)), end]);

  const wind = `${WIND} uniform vec3 uFoot; vec3 sways(vec3 p){ return swing(p)*.35+vec3(sin(uAir*1.7),sin(uAir*2.3+1.)*.6,cos(uAir*1.9))*.0022; }`;
  // Blossoms: middle, which way they look, when they open. The last ones stay buds.
  type Flower = { at: Vector3; axis: Vector3; when: number; size: number; stem: Vector3 };
  const flowers: Flower[] = [];
  const spots: [number, number, number, number, number][] = [[0.8, 0.9, 0.55, 0.2, 0.02], [0.855, -0.5, 0.75, 0.55, 0.12], [0.9, 0.3, 1, -0.5, 0.05], [0.945, -0.9, 0.25, 0.1, 0.24], [0.985, 0.55, 0.6, 0.75, 0.16], [0.75, -0.7, -0.35, 0.5, 0.3], [0.7, 0.2, 0.9, 0.3, 0.2], [0.64, -0.8, 0.5, -0.3, 0.36], [1, -0.2, 0.9, 0.4, 0.62], [0.88, 0.7, -0.6, 0.35, 0.7], [0.6, 0.6, 0.3, 0.5, 0.75]];
  for (const [t, x, y, z, when] of spots) {
    const c = line.getPointAt(t);
    const axis = new Vector3(x, y, z).normalize();
    const stem = c.clone();
    // On short stalks, a little turned to the light and to the lens.
    flowers.push({ at: c.addScaledVector(axis, 0.026 + 0.012 * r()), axis: axis.add(new Vector3(-0.15, 0.25, 0.35)).normalize(), when, size: 0.9 + 0.25 * r(), stem });
  }
  // The wood.
  {
    const [n, k] = [90, 9];
    const p: number[] = [];
    const nn: number[] = [];
    const ix: number[] = [];
    const f = line.computeFrenetFrames(n);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const c = line.getPointAt(t);
      // Knots where buds have been.
      const w = (0.0095 - 0.0062 * t) * (1 + 0.28 * Math.max(0, Math.sin(t * 58)) ** 6) + 0.0004 * r();
      for (let j = 0; j < k; j++) {
        const a = (j / k) * Math.PI * 2;
        const d = f.normals[i].clone().multiplyScalar(Math.cos(a)).addScaledVector(f.binormals[i], Math.sin(a));
        p.push(c.x + d.x * w, c.y + d.y * w, c.z + d.z * w);
        nn.push(d.x, d.y, d.z);
        if (i < n) ix.push(i * k + j, i * k + ((j + 1) % k), (i + 1) * k + j, i * k + ((j + 1) % k), (i + 1) * k + ((j + 1) % k), (i + 1) * k + j);
      }
    }
    // The stalks of the blossoms.
    for (const fl of flowers) {
      const o = p.length / 3;
      const way = fl.at.clone().sub(fl.stem).normalize();
      const x1 = new Vector3(0.3, 0.2, 0.9).cross(way).normalize();
      const y1 = new Vector3().crossVectors(way, x1);
      const bow = new Vector3(0, -0.004, 0);
      for (let i = 0; i <= 5; i++) {
        const c = fl.stem.clone().lerp(fl.at, i / 5).addScaledVector(bow, Math.sin((i / 5) * Math.PI));
        const w = 0.0011 + 0.0011 * Math.max(0, i / 5 - 0.7) + 0.0016 * Math.max(0, 0.25 - i / 5);
        for (let j = 0; j < 6; j++) {
          const d = x1.clone().multiplyScalar(Math.cos(j * 1.0472)).addScaledVector(y1, Math.sin(j * 1.0472));
          p.push(c.x + d.x * w, c.y + d.y * w, c.z + d.z * w);
          nn.push(d.x, d.y, d.z);
          if (i < 5) ix.push(o + i * 6 + j, o + i * 6 + ((j + 1) % 6), o + i * 6 + 6 + j, o + i * 6 + ((j + 1) % 6), o + i * 6 + 6 + ((j + 1) % 6), o + i * 6 + 6 + j);
        }
      }
    }
    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute(p, 3));
    geo.setAttribute("normal", new Float32BufferAttribute(nn, 3));
    geo.setIndex(ix);
    all.add(new Mesh(geo, new ShaderMaterial({
      uniforms: u, blending: NoBlending, side: DoubleSide,
      vertexShader: `varying vec3 vP,vN; ${wind} void main(){ vP=position+sways(position); vN=normal; gl_Position=projectionMatrix*viewMatrix*vec4(vP+uFoot,1.); }`,
      fragmentShader: `varying vec3 vP,vN; ${COMMON}${YEAR} uniform float uMelt; void main(){ vec3 V=vP+uFoot-uEye; float t=length(V); V/=t; vec3 N=normalize(vN); if(dot(N,V)>0.) N=-N; float a=vn(vP.xz*900.+vP.y*500.), b=vn(vP.zy*260.); vec3 al=mix(vec3(.085,.052,.040),vec3(.175,.120,.098),a*.5+b*.5); vec3 m=normalize(N+vec3(a-.5,b-.5,a-b)*.5); float wet=smoothstep(0.,.35,uMelt)*smoothstep(1.4,.7,uMelt); al*=1.-.35*wet; float s=.85; vec3 c=al*(round2(m)+uSunL*s*max(dot(m,uS),0.)); vec3 R=reflect(V,m); c+=dome(R)*(.03+.5*pow(1.-max(dot(-V,m),0.),5.))*(.4+1.4*wet)+uSunL*pow(max(dot(R,uS),0.),40.)*.25*wet; gl_FragColor=vec4(c,t); }`,
    })));
  }

  const [n, w] = low ? [6, 5] : [10, 8];
  const A: number[] = [];
  const O: number[] = [];
  const X: number[] = [];
  const L: number[] = [];
  const ix: number[] = [];
  const m = new Matrix4();
  const q = new Quaternion();
  const [x, y] = [new Vector3(), new Vector3()];
  const grid = (kind: number, fl: Flower, turn: number, nu: number, nv: number) => {
    const o = A.length / 4;
    q.setFromUnitVectors(new Vector3(0, 1, 0), fl.axis);
    m.makeRotationFromQuaternion(q);
    x.set(Math.cos(turn), 0, Math.sin(turn)).applyQuaternion(q);
    y.set(-Math.sin(turn), 0, Math.cos(turn)).applyQuaternion(q);
    for (let i = 0; i <= nu; i++)
      for (let j = 0; j <= nv; j++) {
        A.push(i / nu, (j / nv) * 2 - 1, kind, turn);
        O.push(...fl.at.toArray(), fl.when);
        X.push(...x.toArray(), fl.size);
        L.push(...fl.axis.toArray());
      }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a = o + i * (nv + 1) + j;
      ix.push(a, a + 1, a + nv + 1, a + 1, a + nv + 2, a + nv + 1);
    }
  };
  for (const fl of flowers) {
    const s = r() * 6;
    for (let k = 0; k < 5; k++) grid(0, fl, s + (k / 5) * Math.PI * 2 + (r() - 0.5) * 0.14, n, w);
    for (let k = 0; k < (low ? 9 : 18); k++) grid(1, fl, s + k * 2.39996, 3, 1);
    for (let k = 0; k < 5; k++) grid(2, fl, s + 0.6 + (k / 5) * Math.PI * 2, 4, 2);
  }
  const geo = new BufferGeometry();
  geo.setAttribute("aG", new Float32BufferAttribute(A, 4));
  geo.setAttribute("aO", new Float32BufferAttribute(O, 4));
  geo.setAttribute("aX", new Float32BufferAttribute(X, 4));
  geo.setAttribute("aL", new Float32BufferAttribute(L, 3));
  geo.setIndex(ix);
  all.add(new Mesh(geo, new ShaderMaterial({
    uniforms: u, blending: NoBlending, side: DoubleSide,
    // kind 0: petal, 1: stamen, 2: the small green leaves that held the bud.
    vertexShader: `attribute vec4 aG,aO,aX; attribute vec3 aL; varying vec3 vP,vN,vK; varying float vO; ${wind} uniform float uOpen,uGreen;
    vec3 place(vec2 g,float o,float kind,float turn){ vec3 X=aX.xyz, Y=aL, Z=cross(X,Y); float size=aX.w*mix(.40,1.,smoothstep(0.,.9,o))*(1.-smoothstep(.0,.6,uGreen)); float a=g.x, b=g.y;
      if(kind<.5){ float lay=mix(1.52,.30+.16*sin(turn*3.),o), curl=mix(-.55,-.42+.18*sin(turn*5.+1.),o); float th=lay+curl*(a-.25)*(1.-.4*o); float L=.0285*size, w=.0172*size*pow(max(sin(3.1416*pow(a*.90+.05,1.12)),0.),.55)*mix(.8,1.,o); float notch=smoothstep(.80,1.,a)*exp(-b*b*18.)*.10; float r=a*(1.-notch)*L; float ang=b*w/max(.004+r*mix(.55,1.,o),.003)*mix(1.25,.35,o); vec3 rr=X*cos(ang)+Z*sin(ang); float across=mix(sin(ang)*(.004+r*.5)*1.,b*w,o); vec3 p=X*(cos(th)*r*mix(cos(ang),1.,o)+.0016)+Y*(sin(th)*r)+Z*across; p+=(Y*cos(th)-X*sin(th))*(b*b*.0042*o*a+sin(b*7.+turn*9.)*.0007*a*o+sin(a*9.+turn*4.)*.0008*o*a)*size; return p; }
      if(kind<1.5){ float h=.0165*size*(.7+.4*fract(turn*3.7)), sp=mix(.12,.62,o)*(.5+.6*fract(turn*1.9)); float tip=step(.9,a); vec3 d=normalize(Y+X*sp); vec3 side=normalize(cross(d,vec3(.3,.2,.9))); return d*h*a+side*b*mix(.00016,.00085,tip)*size+d*tip*.0006; }
      float th=mix(1.2,-.35,o)+.25*a; float r=a*.0125*size; return X*(cos(th)*r+.0012)+Y*(sin(th)*r-.0012)+Z*b*.0030*size*sin(3.1416*(a*.85+.12)); }
    void main(){ float o=smoothstep(0.,1.,(uOpen*1.45-aO.w)/.45); vec2 g=aG.xy; vec3 p=place(g,o,aG.z,aG.w), px=place(g+vec2(.04,0.),o,aG.z,aG.w), py=place(g+vec2(0.,.08),o,aG.z,aG.w); vN=normalize(cross(px-p,py-p)+1e-12); vP=aO.xyz+p; vP+=sways(vP); vK=vec3(g,aG.z); vO=o; gl_Position=projectionMatrix*viewMatrix*vec4(vP+uFoot,1.); }`,
    fragmentShader: `varying vec3 vP,vN,vK; varying float vO; ${COMMON}${YEAR}
    void main(){ vec3 V=vP+uFoot-uEye; float t=length(V); V/=t; vec3 N=normalize(vN); if(dot(N,V)>0.) N=-N; vec3 al,tr; float gloss=.0;
      if(vK.z<.5){ float vein=vn(vec2(vK.y*(9.-3.*vK.x)+3.,vK.x*2.5))*.6+vn(vec2(vK.y*26.,vK.x*4.))*.4; float blush=smoothstep(.45,.0,vK.x)+.35*smoothstep(.75,1.,abs(vK.y))+.55*(1.-vO); al=mix(vec3(.80,.66,.66),vec3(.66,.22,.29),clamp(blush*.75,0.,1.)); al*=.93+.10*vein; tr=mix(vec3(.96,.66,.62),vec3(.82,.30,.34),clamp(blush,0.,1.))*(.72+.45*vein); gloss=.05; }
      else if(vK.z<1.5){ float tip=step(.62,vK.x); al=mix(vec3(.90,.74,.70),vec3(.78,.34,.07),tip); tr=al*.6; } else { al=vec3(.20,.085,.055); tr=vec3(.30,.10,.05); }
      float ao=vK.z<.5?mix(.55,1.,smoothstep(0.,.4,vK.x)):.8; float d1=max(dot(N,uS),0.), b=max(dot(-N,uS),0.); vec3 c=al*round2(N)*ao*1.05+uSunL*(al*d1*.52+tr*b*.50)*ao; c+=uSunL*gloss*pow(max(dot(reflect(V,N),uS),0.),14.)+dome(reflect(V,N))*pow(1.-abs(dot(N,V)),4.)*.12; gl_FragColor=vec4(c,t); }`,
  })));

  // Snow along the twig, and the drops it leaves.
  const H: number[] = [];
  const C: number[] = [];
  const hx: number[] = [];
  const ball = (c: Vector3, size: Vector3, when: number, kind: number) => {
    const o = H.length / 3;
    const [a, b] = [10, 14];
    for (let i = 0; i <= a; i++) for (let j = 0; j <= b; j++) {
      const [e, f] = [(i / a) * Math.PI, (j / b) * Math.PI * 2];
      H.push(Math.sin(e) * Math.cos(f) * size.x, Math.cos(e) * size.y, Math.sin(e) * Math.sin(f) * size.z);
      C.push(c.x, c.y, c.z, when + kind * 10);
    }
    for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) {
      const k = o + i * (b + 1) + j;
      hx.push(k, k + 1, k + b + 1, k + 1, k + b + 2, k + b + 1);
    }
  };
  // One long drift along its upper side, higher here and lower there.
  {
    const [n, k] = low ? [120, 8] : [260, 14];
    const o = H.length / 3;
    const [c, tan, side, up] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
    for (let i = 0; i <= n; i++) {
      const t = 0.12 + 0.875 * (i / n);
      line.getPointAt(t, c);
      line.getTangentAt(t, tan);
      side.crossVectors(tan, new Vector3(0, 1, 0)).normalize();
      up.crossVectors(side, tan);
      const swell = 0.55 + 0.3 * Math.sin(t * 41) + 0.22 * Math.sin(t * 97 + 1) + 0.12 * Math.sin(t * 231 + 2);
      const thick = Math.max(0.05, swell) * Math.min(1, (1 - t) * 40, (t - 0.12) * 20 + 0.1);
      const w = 0.0095 - 0.0062 * t;
      const when = 0.22 + 0.2 * Math.sin(t * 23) + 0.05 * r();
      for (let j = 0; j <= k; j++) {
        const a = ((j / k) * 2 - 1) * 1.75;
        const lump = 1 + 0.16 * Math.sin(t * 310 + j * 1.7) * Math.sin(t * 120 + j * 0.9);
        const [x, y] = [Math.sin(a) * (w + 0.0052 * thick), Math.cos(a) * w + (0.0135 * thick * Math.max(0, Math.cos(a * 0.86)) ** 0.8) * lump];
        H.push(side.x * x + up.x * y, side.y * x + up.y * y, side.z * x + up.z * y);
        C.push(c.x, c.y, c.z, Math.max(0, when));
        if (i < n && j < k) {
          const e = o + i * (k + 1) + j;
          hx.push(e, e + 1, e + k + 1, e + 1, e + k + 2, e + k + 1);
        }
      }
    }
  }
  for (const t of [0.74, 0.83, 0.925]) {
    const c = line.getPointAt(t);
    c.y -= 0.0095;
    ball(c, new Vector3(0.0036, 0.0046, 0.0036), t === 0.83 ? 0.15 : 0.35 + 0.2 * r(), 1);
  }
  const heap = new BufferGeometry();
  heap.setAttribute("position", new Float32BufferAttribute(H, 3));
  heap.setAttribute("aC", new Float32BufferAttribute(C, 4));
  heap.setIndex(hx);
  heap.computeVertexNormals();
  all.add(new Mesh(heap, new ShaderMaterial({
    uniforms: u, blending: NoBlending, side: DoubleSide,
    vertexShader: `attribute vec4 aC; varying vec3 vP,vN; varying float vK; ${COMMON}${wind} uniform float uMelt; void main(){ float kind=step(9.,aC.w), when=aC.w-kind*10., m=kind<.5?1.-smoothstep(when,when+.5,uMelt):smoothstep(when,when+.35,uMelt); if(m<.01){ gl_Position=vec4(2.,2.,2.,1.); vP=vN=vec3(0.); vK=0.; return; } vec3 p=position*(vec3(m)); vec3 c=aC.xyz; if(kind<.5) p*=1.+.10*(vn((c.xz+position.xz)*330.)-.5); else { float fall=max(uMelt-when-.42,0.); c.y-=fall*fall*9.; p.y*=1.+.5*step(0.,p.y)*(1.-smoothstep(0.,.02,fall))*.8; } vP=c+p; vP+=sways(aC.xyz); vN=normal; vK=kind; gl_Position=projectionMatrix*viewMatrix*vec4(vP+uFoot,1.); }`,
    fragmentShader: `varying vec3 vP,vN; varying float vK; ${COMMON}${YEAR} uniform float uMelt;
    void main(){ vec3 V=vP+uFoot-uEye; float t=length(V); V/=t; vec3 N=normalize(vN); if(dot(N,V)>0.) N=-N; vec3 c;
      if(vK<.5){ float a=vn(vP.xz*2600.+vP.y*900.), b=vn(vP.zy*900.); vec3 m=normalize(N+(vec3(a,b,vn(vP.xy*1700.))-.5)*.75); float d=dot(m,uS); c=vec3(.58,.61,.67)*(round2(m)+uSunL*(max(d,0.)*.42+.10*smoothstep(-.8,.4,d)))+uSunL*step(.955,a)*pow(max(dot(reflect(V,m),uS),0.),3.)*1.6; c*=1.-.15*smoothstep(0.,.5,uMelt); }
      else { vec3 T1=refract(V,N,.75), R=reflect(V,N); vec3 thru=dome(normalize(vec3(-T1.x,-T1.y*1.4,-T1.z)*vec3(-1.,1.,-1.)+N*-.35)); float F=.03+.97*pow(1.-max(dot(-V,N),0.),5.); c=mix(thru,dome(R),F)+uSunL*pow(max(dot(R,uS),0.),220.)*6.+uSunL*pow(max(dot(T1,uS),0.),30.)*.5; }
      gl_FragColor=vec4(c,t); }`,
  })));
  all.children.forEach((o) => (o.frustumCulled = false));
  return all;
}
