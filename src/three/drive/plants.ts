/** What grows on the island: stone pines and cypresses on the rock, bushes, and dry grass at the edge of the road. All real leaves, so their edges stay smooth. */
import { BufferAttribute, BufferGeometry, DoubleSide, Float32BufferAttribute, Group, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, NoBlending, ShaderMaterial, Sphere, Vector3 } from "three";
import { rng } from "../util";
import { frame, LOOP } from "./road";
import { covered } from "./shore";
import { HEAD, type U } from "./world";

/** Leaves: place, soft normal, and x: how much the wind moves it, y: how dark it is inside. */
class Leaves {
  p: number[] = [];
  n: number[] = [];
  k: number[] = [];
  constructor(readonly r: () => number) {}
  tri(at: number[], n: number[], sway: number, dark: number) {
    this.p.push(...at);
    for (let i = 0; i < 3; i++) {
      this.n.push(...n);
      this.k.push(sway, dark);
    }
  }
  /** One tuft at c, pointing along u. */
  tuft(c: Vector3, u: Vector3, n: Vector3, long: number, wide: number, sway: number, dark: number) {
    const { r } = this;
    const s = new Vector3(r() - 0.5, r() - 0.5, r() - 0.5).cross(u).normalize().multiplyScalar(wide);
    const e = c.clone().addScaledVector(u, long);
    this.tri([c.x - s.x, c.y - s.y, c.z - s.z, c.x + s.x, c.y + s.y, c.z + s.z, e.x, e.y, e.z], n.toArray(), sway, dark);
  }
  trunk(path: number[][], sides: number) {
    for (let i = 0; i < path.length - 1; i++)
      for (let j = 0; j < sides; j++) {
        const v = (k: number, m: number) => {
          const a = (m / sides) * Math.PI * 2;
          return [path[k][0] + Math.cos(a) * path[k][3], path[k][1], path[k][2] + Math.sin(a) * path[k][3]];
        };
        const m = ((j + 0.5) / sides) * Math.PI * 2;
        const n = [Math.cos(m), 0.1, Math.sin(m)];
        const [a, b, c, d] = [v(i, j), v(i, j + 1), v(i + 1, j), v(i + 1, j + 1)];
        this.tri([...a, ...c, ...b], n, path[i][1] * 0.3, -1);
        this.tri([...b, ...c, ...d], n, path[i][1] * 0.3, -1);
      }
  }
  done() {
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(this.p, 3));
    g.setAttribute("normal", new Float32BufferAttribute(this.n, 3));
    g.setAttribute("aK", new Float32BufferAttribute(this.k, 2));
    return g;
  }
}
const [A, B, C] = [new Vector3(), new Vector3(), new Vector3()];

/** Height 1. A bent trunk, and a flat crown of cushions. */
function pine(low: boolean) {
  const l = new Leaves(rng(4));
  const { r } = l;
  l.trunk([[0, -0.08, 0, 0.034], [0.03, 0.25, 0.01, 0.025], [0.09, 0.5, 0.0, 0.019], [0.12, 0.76, -0.02, 0.012]], low ? 4 : 5);
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7 + 0.4;
    l.trunk([[0.09, 0.52 + i * 0.05, 0, 0.011], [0.1 + Math.cos(a) * 0.26, 0.76, Math.sin(a) * 0.26, 0.005]], 3);
  }
  const pads = [[0.12, 0.88, -0.02, 0.27], [0.36, 0.79, 0.1, 0.19], [-0.13, 0.8, 0.14, 0.2], [0.02, 0.79, -0.25, 0.19], [0.25, 0.8, -0.2, 0.18], [0.16, 0.82, 0.25, 0.18]];
  for (const [x, y, z, s] of pads)
    for (let i = 0, n = Math.round((low ? 420 : 1100) * s * s * 3); i < n; i++) {
      A.set(r() - 0.5, r() * 0.85 - 0.25, r() - 0.5).normalize();
      const q = 0.62 + 0.42 * r();
      B.set(x + A.x * s * q, y + A.y * s * 0.42 * q, z + A.z * s * q);
      C.copy(A).multiply({ x: 0.8, y: 0.7, z: 0.8 } as Vector3).add({ x: (r() - 0.5) * 0.9, y: 0.35 + r() * 0.3, z: (r() - 0.5) * 0.9 } as Vector3).normalize();
      l.tuft(B, C, A.setY(A.y + 0.25).normalize(), (low ? 0.07 : 0.05) * (0.7 + 0.8 * r()), low ? 0.026 : 0.015, 0.5 + 0.5 * q, 0.35 + 0.65 * Math.max(0, A.y * 0.6 + 0.5) * q);
    }
  return l.done();
}
/** Height 1: a dark flame. */
function cypress(low: boolean) {
  const l = new Leaves(rng(9));
  const { r } = l;
  l.trunk([[0, -0.05, 0, 0.016], [0, 0.14, 0, 0.014]], 4);
  const w = (h: number) => 0.098 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + h * 0.94) ** 0.72), 0.8);
  l.trunk([[0, 0.05, 0, 0.02], [0, 0.3, 0, 0.062], [0, 0.62, 0, 0.05], [0, 0.97, 0, 0.004]], 5);
  for (let i = 0, n = low ? 170 : 460; i < n; i++) {
    const h = Math.pow(r(), 0.85);
    const a = r() * Math.PI * 2;
    A.set(Math.cos(a), 0.25, Math.sin(a)).normalize();
    B.set(Math.cos(a) * w(h) * (0.75 + 0.35 * r()), 0.05 + h * 0.92, Math.sin(a) * w(h) * (0.75 + 0.35 * r()));
    C.set(A.x * 0.35, 1, A.z * 0.35).normalize();
    l.tuft(B, C, A, (low ? 0.085 : 0.06) * (0.6 + 0.7 * r()), low ? 0.016 : 0.0105, 0.2 + h, 0.45 + 0.55 * r());
  }
  return l.done();
}
function bush(low: boolean) {
  const l = new Leaves(rng(14));
  const { r } = l;
  for (let i = 0, n = low ? 46 : 120; i < n; i++) {
    A.set(r() - 0.5, r() * 0.62, r() - 0.5).normalize();
    const q = 0.45 + 0.5 * r();
    B.set(A.x * q * 0.8, A.y * q * 0.6 - 0.04, A.z * q * 0.8);
    C.copy(A).add({ x: (r() - 0.5) * 0.9, y: 0.4 * r(), z: (r() - 0.5) * 0.9 } as Vector3).normalize();
    l.tuft(B, C, A.clone(), 0.2 + 0.18 * r(), low ? 0.06 : 0.04, 0.3 + 0.7 * q, 0.3 + 0.7 * q);
  }
  return l.done();
}
function grass(low: boolean) {
  const l = new Leaves(rng(19));
  const { r } = l;
  for (let i = 0; i < (low ? 9 : 15); i++) {
    const a = r() * Math.PI * 2;
    A.set(Math.cos(a), 0, Math.sin(a));
    B.set(A.x * r() * 0.28, -0.03, A.z * r() * 0.28);
    C.set(A.x * 0.55 * r(), 1, A.z * 0.55 * r()).normalize();
    l.tuft(B, C, A.clone().setY(0.8).normalize(), 0.5 + 0.6 * r(), 0.028, 1, 0.8);
  }
  return l.done();
}

/** From here on, in metres, a tree is drawn plainer. */
const FAR = 200;

export function plants(u: U, low: boolean, lands: BufferGeometry[], out: boolean) {
  const group = new Group();
  const cuts = low ? 14 : 20;
  const r = rng(77);
  const m = new Matrix4();
  const e = m.elements;
  type One = { p: number[]; r: number[]; t: number[]; s: number };
  const sets: One[][] = [[], [], [], []];
  // On the rock, wherever it is flat enough for a root.
  const pick = (kind: number, want: number, ok: (t: number, up: number, y: number) => boolean, size: () => number, apart: number) => {
    const list = sets[kind];
    for (let n = 0, tries = 0; n < want && tries < want * 60; tries++) {
      const g = lands[Math.floor(r() * lands.length)];
      const P = g.getAttribute("position");
      const R = g.getAttribute("aR");
      const i = Math.floor(r() * P.count);
      const [x, y, z] = [P.getX(i), P.getY(i), P.getZ(i)];
      if (!ok(R.getY(i), g.getAttribute("normal").getY(i), y) || (out && covered(x, z))) continue;
      if (list.some((o) => (o.p[0] - x) ** 2 + (o.p[2] - z) ** 2 < apart * apart)) continue;
      const T = g.getAttribute("aT");
      list.push({ p: [x, y - 0.1, z], r: [R.getX(i), R.getY(i), R.getZ(i)], t: [T.getX(i), T.getY(i)], s: size() });
      n++;
    }
  };
  const up = (n: number) => Math.abs(n);
  pick(0, low ? 90 : 170, (t, n) => t < -8.5 && t > -70 && up(n) > 0.5, () => 6 + 5 * r(), 5.5);
  pick(1, low ? 60 : 120, (t, n) => t < -8 && t > -60 && up(n) > 0.5, () => 7 + 6 * r(), 3);
  pick(2, low ? 260 : 700, (t, n, y) => (t < -6.6 && t > -40 && up(n) > 0.35) || (t > 6.2 && t < 12 && y > 3), () => 0.7 + 1.3 * r(), 0.8);
  for (let i = 0, n = low ? 900 : 2800; i < n; i++) {
    const d = r() * LOOP;
    const rock = r() < 0.72;
    const t = rock ? -4.95 - 0.75 * r() ** 0.7 : 4.86 + 0.3 * r();
    frame(d, t, m);
    if (out && covered(e[12], e[14])) continue;
    sets[3].push({ p: [e[12], e[13] - (rock ? 0.05 : 0.01), e[14]], r: [d, t, 0], t: [-e[8], -e[10]], s: (rock ? 0.26 : 0.13) * (0.6 + 0.9 * r()) });
  }
  // Small things sink into the mist long before the big ones; further away they are not drawn at all.
  const reach = [9999, 9999, low ? 240 : 320, low ? 80 : 110];
  const material = new ShaderMaterial({
    uniforms: u, blending: NoBlending, side: DoubleSide,
    vertexShader: `attribute vec2 aK; attribute vec4 iP; attribute vec4 iR; attribute vec3 iT; uniform float uTime; uniform vec3 uEye; varying vec3 vP,vN; varying vec4 vR; varying vec2 vT; varying vec2 vK;
    void main(){ float a=iR.w*6.2832, c=cos(a), s=sin(a); vec3 v=position*iP.w*smoothstep(iT.z,iT.z*.72,distance(iP.xyz,uEye)); v.xz=mat2(c,-s,s,c)*v.xz; float w=aK.x*iP.w*.012; float gust=sin(uTime*.9+iP.x*.05+iP.z*.04); v.x+=w*(sin(uTime*1.7+iR.w*40.+position.y*3.)+1.4*gust); v.z+=w*.8*sin(uTime*2.1+iR.w*70.+position.x*9.);
      vP=iP.xyz+v; vN=vec3(normal.x*c-normal.z*s,normal.y,normal.x*s+normal.z*c); vR=vec4(iR.x,iR.y,iR.z+v.y,iR.w); vT=iT.xy; vK=aK; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
    fragmentShader: `varying vec2 vK; ${HEAD(low)}
    void main(){ vec3 V=vP-uEye; float t=length(V); V/=t; vec3 N=normalize(vN); bool wood=vK.y<0.; float in1=wood?.55:vK.y; vec3 al=wood?vec3(.075,.050,.036):mix(vec3(.050,.046,.018),vec3(.088,.060,.022),fract(vR.w*7.3)); float sun=pow(max(dot(V,uSun),0.),5.);
      vec3 c=al*(lit(vR.xyz,onroad(N))*1.1+round1(N)+heaven(normalize(N+vec3(0.,.5,0.)))*1.5*in1+haze(N)*.5*in1+beams(vP)*.42+vec3(5.4,2.0,.68)*uDawn*(max(dot(N,uSun),0.)*.8+sun*1.6)*in1); gl_FragColor=veil(c,t); }`,
  });
  [pine, cypress, bush, grass].forEach((make, kind) => {
    const base = make(low);
    // Trees far off in the mist: the same ones with fewer, bigger leaves.
    const plain = !low && kind < 2 ? make(true) : null;
    for (let c = 0; c < cuts; c++) {
      const own = sets[kind].filter((o) => Math.floor((o.r[0] / LOOP) * cuts) % cuts === c);
      if (!own.length) continue;
      const g = new InstancedBufferGeometry();
      for (const k of ["position", "normal", "aK"]) g.setAttribute(k, base.getAttribute(k) as BufferAttribute);
      const put = (k: string, n: number, f: (o: One) => number[]) => g.setAttribute(k, new InstancedBufferAttribute(Float32Array.from(own.flatMap(f)), n));
      put("iP", 4, (o) => [...o.p, o.s]);
      put("iR", 4, (o) => [...o.r, (o.p[0] * 0.713 + o.p[2] * 0.377 + 1000) % 1]);
      put("iT", 3, (o) => [...o.t, reach[kind]]);
      g.instanceCount = own.length;
      g.boundingSphere = new Sphere().setFromPoints(own.map((o) => new Vector3(...o.p)));
      g.boundingSphere.radius += kind < 2 ? 12 : 2;
      const o = new Mesh(g, material);
      o.userData.reach = plain ? FAR : reach[kind];
      group.add(o);
      if (!plain) continue;
      const g2 = new InstancedBufferGeometry();
      for (const k of ["position", "normal", "aK"]) g2.setAttribute(k, plain.getAttribute(k) as BufferAttribute);
      for (const k of ["iP", "iR", "iT"]) g2.setAttribute(k, g.getAttribute(k));
      g2.instanceCount = own.length;
      g2.boundingSphere = g.boundingSphere;
      const o2 = new Mesh(g2, material);
      o2.userData.from = FAR;
      group.add(o2);
    }
  });
  return group;
}
