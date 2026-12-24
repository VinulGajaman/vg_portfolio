/**
 * Mobile: a sea made the way old theatres made it. Row behind row of cut paper, every row turned by its own crank, so
 * that it goes round in a small circle; a slow swell lifts them all.
 */
import { DoubleSide, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NoBlending, ShaderMaterial, type IUniform } from "three";
import { SHADE } from "./glsl";
import { ss } from "../util";

type U = Record<string, IUniform>;
const FIRST = -478;
const GAP = 4.4;
export const swell = (z: number, t: number) => 2.3 * Math.sin(z * 0.05 + t * 0.55) + 1.0 * Math.sin(z * 0.021 - t * 0.3);

const ROW = /* glsl */ `
attribute float iRow; uniform float uTime,uCalm; uniform vec3 uSea; uniform vec3 uEye; uniform vec4 uPress; varying vec3 vP; varying float vTop,vR; varying vec2 vU;
float crest(float X,float i){ return 1.7*pow(.5+.5*sin(X*.46+i*2.1),1.6)+.7*sin(X*.17+i*4.)+.35*sin(X*1.05+i*1.3); }
vec3 row(){ float i=iRow, z=${FIRST.toFixed(1)}-i*${GAP.toFixed(1)}, x=position.x*150.; float ph=uTime*.75+i*1.3; float X=x-2.2*sin(ph);
  float up=smoothstep(0.,1.,clamp(uSea.x*3.2-i*.032,0.,1.)); float lift=up*(1.+.12*sin(up*9.)*(1.-up));
  float top=2.0+(2.3*sin(z*.05+uTime*.55)+1.0*sin(z*.021-uTime*.3))+.9*cos(ph)+crest(X,i)*(1.-uCalm*.8);
  // Rows go down before the lens and come up behind it.
  float dz=z-uEye.z; top-=(5.2*exp(-dz*dz*.012)+2.*smoothstep(-9.,4.,dz))*smoothstep(26.,8.,uEye.y-top); vec2 q=vec2(x,z)-uPress.xy; top-=uPress.z*4.*exp(-dot(q,q)*.012);
  float y=mix(-11.,top,position.y); vTop=(1.-position.y)*(top+11.); vR=i; vU=vec2(X,y); return vec3(x,y-14.*(1.-lift)-uSea.y*15.,z+.8*sin(X*.23+i)-(1.-position.y)*1.4); }`;

/** Height of the paper sea near a place, without its small print: what a boat feels. */
export const float = (x: number, z: number, t: number) => {
  const i = (FIRST - z) / GAP;
  return 2.6 + swell(z, t) + 0.55 * Math.sin(x * 0.23 + i * 0.5 + t * 0.4) + 0.35 * Math.cos(t * 0.75 + i * 0.4);
};

export class Waves {
  readonly mesh: Mesh;
  readonly cast: ShaderMaterial;
  private sea: IUniform;
  constructor(private u: U, low: boolean) {
    const g = new InstancedBufferGeometry();
    const n = low ? 130 : 300;
    const [at, idx]: number[][] = [[], []];
    for (let i = 0; i <= n; i++) {
      // Finer in the middle, where it is near.
      const x = (i / n) * 2 - 1;
      const w = x * (0.45 + 0.55 * x * x);
      at.push(w, 0, 0, w, 1, 0);
      if (i < n) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
    }
    g.setAttribute("position", new Float32BufferAttribute(at, 3));
    g.setIndex(idx);
    const rows = low ? 46 : 74;
    g.setAttribute("iRow", new InstancedBufferAttribute(Float32Array.from({ length: rows }, (_, i) => i), 1));
    g.instanceCount = rows;
    this.sea = u.uSea;
    this.mesh = new Mesh(g, new ShaderMaterial({
      uniforms: u, side: DoubleSide, blending: NoBlending,
      vertexShader: `${ROW} void main(){ vP=row(); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      fragmentShader: `varying vec3 vP; varying float vTop,vR; varying vec2 vU; ${SHADE(low)}
      void main(){ float top=max(vTop,0.); vec3 V=vP-uEye; float t=length(V); V/=t; vec3 n=face(cross(dFdx(vP),dFdy(vP))); if(dot(n,V)>0.) n=-n; float r=fract(vR*.618);
        vec3 al=mix(vec3(.80,.60,.46),vec3(.56,.30,.18),r); vec3 c=paper(vP,n,vU*.8+vR*3.1,al,.155,mix(.30,1.,exp(-top*.22)),.10,t);
        // The cut edge.
        float px=t*.0012; c+=vec3(1.,.50,.20)*exp(-top/(.035+px))*.75*uDay; gl_FragColor=vec4(airy(c,V,t),t); }`,
    }));
    this.cast = new ShaderMaterial({ uniforms: u, side: DoubleSide, blending: NoBlending, colorWrite: false, vertexShader: `${ROW} void main(){ gl_Position=projectionMatrix*viewMatrix*vec4(row(),1.); }`, fragmentShader: "void main(){}" });
  }
  update(s: number) {
    this.mesh.visible = s > 5.6 && s < 9.0;
    this.sea.value.set(ss(5.6, 6.9, s), ss(8.2, 8.95, s), 0);
    this.u.uCalm.value = ss(7.3, 7.9, s);
  }
}
