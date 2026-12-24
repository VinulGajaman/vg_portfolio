/** Cloud & AI: night. Lanterns go up from the land, thousands of them, and stand still as the spiral it all began with. */
import { DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NoBlending, ShaderMaterial, Vector3, Vector4, type IUniform } from "three";
import { NOISE } from "../glsl";
import { AIRC } from "./glsl";
import { CLEAR } from "./flock";
import { sheet } from "./shapes";
import { rng, ss } from "../util";

type U = Record<string, IUniform>;
/** Middle of the spiral. */
export const HUB = new Vector3(0, 47, -1085);

export const GLOW = /* glsl */ `
/* A lantern: the flame is low inside, the ribs are darker, through the open foot one looks into the light. h: -1 foot … 1 top. */
vec3 lantern(float h,float a,bool inside,float flick,vec3 n,vec3 V){ h=clamp(h,-1.,1.); a=clamp(a,0.,1.); float rib=abs(fract(a*8.)-.5)*2.; float low=exp(-(h+1.)*1.15); vec3 c=mix(vec3(1.,.130,.016),vec3(1.,.37,.085),low)*(.34+1.9*low)*flick; c*=.72+.28*smoothstep(.96,.86,rib); c*=.62+.38*abs(dot(n,V)); if(inside) c=c*1.5+vec3(1.,.50,.17)*2.2*low; return c; }`;

export class Lamps {
  readonly mesh: Mesh;
  /** The five that the next scene is made of. */
  readonly five: Mesh;
  private more: U;
  readonly places = Array.from({ length: 5 }, () => new Vector4());

  constructor(u: U, low: boolean) {
    const count = low ? 760 : 1700;
    const r = rng(5);
    const base = sheet();
    const g = new InstancedBufferGeometry();
    for (const k of ["aUv", "aLamp"]) g.setAttribute(k, base.getAttribute(k));
    g.setAttribute("position", base.getAttribute("position"));
    g.setIndex(base.index);
    g.setAttribute("iL", new InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, () => r()), 4));
    g.instanceCount = count;
    const more: U = (this.more = { ...u, uUp: { value: 0 }, uGather: { value: 0 }, uBurn: { value: 0 }, uFive: { value: this.places }, uDim: { value: 1 } });
    this.mesh = new Mesh(g, new ShaderMaterial({
      uniforms: more, side: DoubleSide, blending: NoBlending,
      vertexShader: `attribute vec3 aLamp; attribute vec2 aUv; attribute vec4 iL; varying vec3 vP,vQ; varying float vF; uniform vec3 uEye; uniform float uTime,uUp,uGather; uniform vec4 uKeep,uRead; uniform vec4 uLamp,uPress; ${CLEAR}
      void main(){ float t=uTime; float go=clamp(uUp*2.4-iL.w*1.5,0.,1.6); vec3 p=vec3((iL.x-.5)*250.,-4.+go*(26.+70.*iL.y)+1.2*sin(t*.5+iL.x*40.),mix(-862.,-1130.,iL.z)); p.x+=4.*sin(t*.22+iL.y*30.)+go*3.*sin(iL.z*40.);
        float j=step(.5,fract(iL.w*13.7))*3.14159, q=pow(iL.x,.62), rr=2.4+58.*q; float a=${low ? "3.1" : "2.3"}*log(rr)+j-t*.05-uGather*1.2; vec2 o=(vec2(iL.y,fract(iL.y*17.3))-.5)*(1.2+rr*.34); vec3 s=vec3(${HUB.x.toFixed(1)}+cos(a)*rr+o.x,${HUB.y.toFixed(1)}+sin(a)*rr*${low ? "1.12" : ".86"}+o.y,${HUB.z.toFixed(1)}+(iL.z-.5)*(4.+rr*.35));
        float e=clamp(uGather*1.7-iL.y*.7,0.,1.); e=e*e*(3.-2.*e); p=mix(p,s,e); vec3 d=p-uLamp.xyz; float dd=dot(d,d); p+=normalize(d+1e-3)*(2.5*uLamp.w+16.*uPress.z)*exp(-dd*.006); p=aside(clearOf(p,2.6),.8);
        float tilt=.14*sin(t*.8+iL.x*50.); vec3 v=aLamp; v.xy=mat2(cos(tilt),-sin(tilt),sin(tilt),cos(tilt))*v.xy; float size=mix(.9+.9*iL.w,.55+.55*iL.w+rr*.012,e)*smoothstep(0.,.06,go)*hush(p); vP=p+v*size; vQ=vec3(aLamp.y/.62,aUv.x,iL.w); vF=.86+.14*sin(t*(5.+4.*iL.x)+iL.y*60.); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      fragmentShader: `varying vec3 vP,vQ; varying float vF; uniform float uDim; ${AIRC}${GLOW} void main(){ vec3 V=vP-uEye; float t=length(V); V/=t; vec3 n=face(cross(dFdx(vP),dFdy(vP))); vec3 c=lantern(vQ.x,vQ.y,gl_FrontFacing!=true,vF,n,V)*uDim; gl_FragColor=vec4(airy(c,V,t*.35),t); }`,
    }));
    const f = new InstancedBufferGeometry();
    for (const k of ["position", "aUv", "aLamp"]) f.setAttribute(k, base.getAttribute(k));
    f.setIndex(base.index);
    f.setAttribute("iN", new InstancedBufferAttribute(new Float32Array([0, 1, 2, 3, 4]), 1));
    f.instanceCount = 5;
    this.five = new Mesh(f, new ShaderMaterial({
      uniforms: more, side: DoubleSide, blending: NoBlending,
      vertexShader: `attribute vec3 aLamp; attribute vec2 aUv; attribute float iN; varying vec3 vP,vQ; varying float vF; uniform vec4 uFive[5]; uniform float uTime; void main(){ vec4 p=uFive[int(iN+.5)]; float tilt=.07*sin(uTime*.9+iN*2.1); vec3 v=aLamp; v.xy=mat2(cos(tilt),-sin(tilt),sin(tilt),cos(tilt))*v.xy; vP=p.xyz+v*p.w; vQ=vec3(aLamp.y/.62,aUv.x,iN); vF=.88+.12*sin(uTime*(5.+iN)+iN*9.); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      fragmentShader: `varying vec3 vP,vQ; varying float vF; uniform float uBurn; ${AIRC}${NOISE}${GLOW}
      void main(){ vec3 V=vP-uEye; float t=length(V); V/=t; vec3 n=face(cross(dFdx(vP),dFdy(vP)));
        // It burns from the foot up; what is gone is gone.
        vec2 q=vec2(vQ.y*8.,vQ.x*2.2)+vQ.z*7.; float k=vn(q*1.2)*.55+vn(q*3.7)*.3+vn(q*11.)*.15; float w=(vQ.x*.5+.5)*.62+k*.55+.04*vQ.z-uBurn*1.35; if(w<0.) discard;
        vec3 c=lantern(vQ.x,vQ.y,gl_FrontFacing!=true,vF,n,V)*.8; float e=step(.0001,uBurn); c*=1.-.92*exp(-w*13.)*e; c+=e*(vec3(1.,.33,.05)*4.5*exp(-w*55.)+vec3(1.,.70,.40)*7.*exp(-w*170.)); gl_FragColor=vec4(airy(c,V,t*.35),t); }`,
    }));
  }

  update(s: number) {
    this.mesh.visible = s > 10.15;
    this.five.visible = s > 11.4;
    const m = this.more;
    m.uUp.value = ss(10.15, 11.5, s);
    m.uGather.value = ss(11.15, 12.05, s);
    m.uBurn.value = ss(12.22, 12.86, s);
    m.uDim.value = 1 - 0.55 * ss(11.9, 12.4, s);
  }
}
