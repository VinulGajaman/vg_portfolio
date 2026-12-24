/**
 * Clouds cut out of paper, bank behind bank. They rise where the paper sea ends, carry the flock and the strip, and at
 * night the lanterns light them from inside. Far away they are as high as mountains.
 */
import { DoubleSide, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NoBlending, ShaderMaterial, type IUniform } from "three";
import { SHADE } from "./glsl";
import { ss } from "../util";

type U = Record<string, IUniform>;
const FIRST = -565;
const LAST = -1250;

export class Clouds {
  readonly mesh: Mesh;
  private more: U;
  constructor(u: U, low: boolean) {
    const n = low ? 150 : 320;
    const rows = low ? 34 : 56;
    const gap = (FIRST - LAST) / rows;
    const g = new InstancedBufferGeometry();
    const [at, idx]: number[][] = [[], []];
    for (let i = 0; i <= n; i++) {
      // Finer in the middle, where it is near.
      const x = (i / n) * 2 - 1;
      const w = x * (0.4 + 0.6 * x * x);
      at.push(w, 0, 0, w, 1, 0);
      if (i < n) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
    }
    g.setAttribute("position", new Float32BufferAttribute(at, 3));
    g.setIndex(idx);
    g.setAttribute("iRow", new InstancedBufferAttribute(Float32Array.from({ length: rows }, (_, i) => i), 1));
    g.instanceCount = rows;
    const more: U = (this.more = { ...u, uRise: { value: 0 }, uFire: { value: 0 } });
    this.mesh = new Mesh(g, new ShaderMaterial({
      uniforms: more, side: DoubleSide, blending: NoBlending,
      vertexShader: /* glsl */ `attribute float iRow; uniform float uTime,uRise; uniform vec4 uPress; varying vec3 vP; varying float vTop,vR; varying vec2 vU;
      float ha(float n){ return fract(sin(n*12.9898)*43758.5453); }
      float puff(float x){ float i=floor(x), f=fract(x)*2.-1.; return (.45+.55*ha(i))*sqrt(max(0.,1.-f*f)); }
      float bank(float x){ return max(puff(x),puff(x*.83+7.5)); }
      void main(){ float i=iRow, z=${FIRST.toFixed(1)}-i*${gap.toFixed(3)}, x=position.x*270.; float X=x+i*61.7+uTime*(.35+.5*ha(i+3.));
        float far=smoothstep(-1040.,-1230.,z), wide=smoothstep(26.,105.,abs(x));
        float base=mix(3.,13.,smoothstep(-700.,-810.,z))+wide*(9.+13.*ha(i+9.))+far*(26.+14.*ha(i));
        float top=base+(7.+9.*wide+8.*far)*bank(X/(31.+14.*far))+(3.6+2.*wide)*bank(X/13.+i)+1.5*bank(X/5.3+i*3.);
        // The far ones first, on the horizon of the sea; those the visitor flies over close behind him.
        float d=mix(.25,0.,smoothstep(-690.,-780.,z)); float up=clamp((uRise-d)/.38,0.,1.); up=up*up*(3.-2.*up);
        vec2 q=vec2(x,z)-uPress.xy; top-=uPress.z*7.*exp(-dot(q,q)*.004);
        float y=mix(-24.,top,position.y); vTop=top-y; vR=i; vU=vec2(X,y); vP=vec3(x,y-(top+20.)*(1.-up),z+1.6*sin(X*.09+i*2.)-(1.-position.y)*7.); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      fragmentShader: `varying vec3 vP; varying float vTop,vR; varying vec2 vU; uniform float uFire; ${SHADE(low, 0.25)}
      void main(){ float top=max(vTop,0.); vec3 V=vP-uEye; float t=length(V); V/=t; vec3 n=face(cross(dFdx(vP),dFdy(vP))); if(dot(n,V)>0.) n=-n; float r=fract(vR*.618);
        vec3 al=mix(vec3(.72,.53,.41),vec3(.34,.175,.12),r); float sun=pow(max(dot(V,uS)*.5+.5,0.),5.); vec3 c=paper(vP,n,vU*.45+vR*3.1,al,.13,mix(.22,1.,exp(-top*.10)),.12,t);
        // A second sheet behind the edge, a little lower.
        float e=top-3.2-1.1*sin(vU.x*.21+vR)-.5*sin(vU.x*.53); float px=t*.0012; c*=1.-.30*smoothstep(-px,px,e)*exp(-max(e,0.)*.45);
        c+=vec3(1.,.40,.13)*(exp(-top/(.05+px))*(.40+.85*sun)+exp(-top*.42)*(.03+.24*sun))*uDay;
        // At night the lanterns are the light: warm on the edges, deep between the banks.
        c+=vec3(1.,.235,.045)*uFire*(exp(-top/(.06+px))*.85+exp(-top*.13)*(.20+.030*sin(vU.x*.05+vR*2.+uTime*.2)));
        // Between the banks lies haze.
        vec3 haze=airc(V)*mix(1.5,1.1,sun)+vec3(.150,.0310,.0080)*uFire; c=mix(c,haze,.86*smoothstep(3.,30.,top));
        gl_FragColor=vec4(airy(c,V,t*1.5),t); }`,
    }));
  }
  update(s: number) {
    this.mesh.visible = s > 7.5;
    this.more.uRise.value = ss(7.5, 8.95, s);
    this.more.uFire.value = ss(10.2, 11.2, s) * (1 - 0.6 * ss(11.9, 12.5, s));
  }
}
