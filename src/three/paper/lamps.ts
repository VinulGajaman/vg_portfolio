/** Cloud & AI: night. Lanterns go up from the land, thousands of them, and stand still as the spiral it all began with. */
import { DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NoBlending, ShaderMaterial, Vector3, type IUniform, type Vector4 } from "three";
import { AIRC } from "./glsl";
import { CLEAR } from "./flock";
import { turned } from "./crossing";
import { sheet } from "./shapes";
import { rng, ss } from "../util";

type U = Record<string, IUniform>;
/** The numbers of the one lantern that has come all the way with the visitor: a place on an arm, on the near side. */
export const GUEST = [0.2, 0.1, 0.92, 0.3] as const;
/** Middle of the spiral. */
export const HUB = new Vector3(0, 47, -1085);

export const GLOW = /* glsl */ `
/* A lantern: the flame is low inside, the ribs are darker, through the open foot one looks into the light. h: -1 foot … 1 top. */
vec3 lantern(float h,float a,bool inside,float flick,vec3 n,vec3 V){ h=clamp(h,-1.,1.); a=clamp(a,0.,1.); float rib=abs(fract(a*8.)-.5)*2.; float low=exp(-(h+1.)*1.15); vec3 c=mix(vec3(1.,.130,.016),vec3(1.,.37,.085),low)*(.34+1.9*low)*flick; c*=.72+.28*smoothstep(.96,.86,rib); c*=.62+.38*abs(dot(n,V)); if(inside) c=c*1.5+vec3(1.,.50,.17)*2.2*low; return c; }`;

export class Lamps {
  readonly mesh: Mesh;
  private more: U;

  constructor(u: U, private low: boolean) {
    const count = low ? 760 : 1700;
    const r = rng(5);
    const base = sheet();
    const g = new InstancedBufferGeometry();
    for (const k of ["aUv", "aLamp"]) g.setAttribute(k, base.getAttribute(k));
    g.setAttribute("position", base.getAttribute("position"));
    g.setIndex(base.index);
    g.setAttribute("iL", new InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, () => r()), 4));
    g.instanceCount = count;
    const more: U = (this.more = { ...u, uUp: { value: 0 }, uGather: { value: 0 }, uTurned: { value: 0 } });
    this.mesh = new Mesh(g, new ShaderMaterial({
      uniforms: more, side: DoubleSide, blending: NoBlending,
      vertexShader: `attribute vec3 aLamp; attribute vec2 aUv; attribute vec4 iL; varying vec3 vP,vQ; varying float vF; uniform vec3 uEye; uniform float uTime,uUp,uGather,uTurned; uniform vec4 uKeep,uRead; uniform vec4 uLamp,uPress; ${CLEAR}
      void main(){ float t=uTime; float go=clamp(uUp*2.4-iL.w*1.5,0.,1.6); vec3 p=vec3((iL.x-.5)*250.,-4.+go*(26.+70.*iL.y)+1.2*sin(t*.5+iL.x*40.),mix(-862.,-1130.,iL.z)); p.x+=4.*sin(t*.22+iL.y*30.)+go*3.*sin(iL.z*40.);
        float j=step(.5,fract(iL.w*13.7))*3.14159, q=pow(iL.x,.62), rr=2.4+58.*q; float a=${low ? "3.1" : "2.3"}*log(rr)+j-t*.05-uTurned; vec2 o=(vec2(iL.y,fract(iL.y*17.3))-.5)*(1.2+rr*.34); vec3 s=vec3(${HUB.x.toFixed(1)}+cos(a)*rr+o.x,${HUB.y.toFixed(1)}+sin(a)*rr*${low ? "1.12" : ".86"}+o.y,${HUB.z.toFixed(1)}+(iL.z-.5)*(4.+rr*.35));
        float e=clamp(uGather*1.7-iL.y*.7,0.,1.); e=e*e*(3.-2.*e); p=mix(p,s,e); vec3 d=p-uLamp.xyz; float dd=dot(d,d); p+=normalize(d+1e-3)*(2.5*uLamp.w+16.*uPress.z)*exp(-dd*.006); p=aside(clearOf(p,2.6),.8);
        float tilt=.14*sin(t*.8+iL.x*50.); vec3 v=aLamp; v.xy=mat2(cos(tilt),-sin(tilt),sin(tilt),cos(tilt))*v.xy; float size=mix(.9+.9*iL.w,.55+.55*iL.w+rr*.012,e)*smoothstep(0.,.06,go)*hush(p); vP=p+v*size; vQ=vec3(aLamp.y/.62,aUv.x,iL.w); vF=.86+.14*sin(t*(5.+4.*iL.x)+iL.y*60.); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      fragmentShader: `varying vec3 vP,vQ; varying float vF; ${AIRC}${GLOW} void main(){ vec3 V=vP-uEye; float t=length(V); V/=t; vec3 n=face(cross(dFdx(vP),dFdy(vP))); vec3 c=lantern(vQ.x,vQ.y,gl_FrontFacing!=true,vF,n,V); gl_FragColor=vec4(airy(c,V,t*.35),t); }`,
    }));
  }

  update(s: number) {
    this.mesh.visible = s > 10.15;
    const m = this.more;
    m.uUp.value = ss(10.15, 11.5, s);
    m.uGather.value = ss(11.15, 12.05, s);
    m.uTurned.value = turned(s);
  }

  /** Where the lantern of the visitor has its place in the spiral; returns its size there. The same sum as in the shader. */
  guest(time: number, lamp: Vector4, press: number, out: Vector3) {
    const [x, y, z, w] = GUEST;
    const j = (w * 13.7) % 1 >= 0.5 ? Math.PI : 0;
    const r = 2.4 + 58 * x ** 0.62;
    const a = (this.low ? 3.1 : 2.3) * Math.log(r) + j - time * 0.05 - (this.more.uTurned.value as number);
    const wide = 1.2 + r * 0.34;
    out.set(HUB.x + Math.cos(a) * r + (y - 0.5) * wide, HUB.y + Math.sin(a) * r * (this.low ? 1.12 : 0.86) + (((y * 17.3) % 1) - 0.5) * wide, HUB.z + (z - 0.5) * (4 + r * 0.35));
    const [dx, dy, dz] = [out.x - lamp.x, out.y - lamp.y, out.z - lamp.z];
    const d = Math.hypot(dx, dy, dz) + 1e-3;
    const push = ((2.5 * lamp.w + 16 * press) * Math.exp(-d * d * 0.006)) / d;
    out.set(out.x + dx * push, out.y + dy * push, out.z + dz * push);
    return 0.55 + 0.55 * w + r * 0.012;
  }
}
