/** The whale of the About scenes: our own sculpture (journey-assets/whale/whale.py), 13 m, nose at x = 0, tail at x = 13. */
import { BufferAttribute, BufferGeometry } from "three";

/** Centre of mass, metres behind the nose. */
export const MID = 6;

export async function loadWhale(file: Promise<Response>): Promise<BufferGeometry> {
  const r = await file;
  if (!r.ok) throw new Error(`whale: ${r.status}`);
  const b = await r.arrayBuffer();
  const [n, m] = new Int32Array(b, 0, 2);
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Int16Array(b, 8, n * 4), 4));
  g.setAttribute("normal", new BufferAttribute(new Int8Array(b, 8 + n * 8, n * 4), 4, true));
  g.setIndex(new BufferAttribute(n < 65536 ? new Uint16Array(b, 8 + n * 12, m) : new Uint32Array(b, 8 + n * 12, m), 1));
  return g;
}

/**
 * Bends the resting animal. The tail beats up and down: a wave that runs backwards and grows, one hinge at the flukes.
 * Spine, tail stroke and flippers. `skin` below is the same in TypeScript.
 */
export const POSE = /* glsl */ `
uniform vec2 uBend; uniform vec2 uStroke; uniform vec2 uFlap;
varying vec3 vP,vRest,vN,vT;
void pose(){
  vec3 q=position.xyz*.001, n=normal; float s=${MID.toFixed(1)}-q.x; float out1=max(abs(q.z)-1.05,0.)*step(q.x,8.)*step(2.5,q.x);
  q.y+=out1*uFlap.x; s-=out1*uFlap.y; n=normalize(n+vec3(0.,0.,-sign(q.z)*uFlap.x*n.y)*step(.001,out1));
  float tail=max(q.x-4.5,0.)/8.5; float ph=uStroke.y-q.x*.30, hinge=max(q.x-11.4,0.); float lift=uStroke.x*(tail*tail*sin(ph)-.24*hinge*cos(ph));
  float k=uBend.x+1e-4, a=-k*s+uStroke.x*(-.235*tail*sin(ph)+(.30*tail*tail+.24*min(hinge*2.,1.))*cos(ph)); vec2 c=vec2(sin(k*s)/k,-(1.-cos(k*s))/k+lift); vec2 u=vec2(-sin(a),cos(a)), t=vec2(cos(a),sin(a));
  vec3 l=vec3(c+u*q.y,-q.z+uBend.y*s*s*.5); vec3 nl=vec3(t*(-n.x)+u*n.y,-n.z); vec3 tl=cross(nl,vec3(t,0.));
  vRest=position.xyz*.001; vP=(modelMatrix*vec4(l,1.)).xyz; vN=mat3(modelMatrix)*nl; vT=mat3(modelMatrix)*tl;
  gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
}`;
