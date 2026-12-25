/** The straight road at the end of the drive, for the scenes that go on from it: the same wet asphalt, the same low walls. */
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, NoBlending, ShaderMaterial } from "three";
import { COMMON, LANTERNS } from "./glsl";
import { ROWS } from "./road";
import type { U } from "./world";

/** Needs COMMON, LANTERNS and uniforms tRockN, uLit; vP is the place in the world. */
export const ASPHALT = /* glsl */ `
/* x: metres to the right, d: metres along. */
  vec3 asphalt(vec3 V,float t,float x,float d){ vec2 q=vec2(d,x); float near=exp(-t*.055); float big=vn(q*vec2(.09,.55)+3.)*.6+vn(q*vec2(.31,.9))*.4; float grit=vn(q*38.)*.6+vn(q*81.)*.4; vec4 tx=texture2D(tRockN,q*.55), tx2=texture2D(tRockN,q*.13+.3); float lane=abs(abs(x)-2.25), track=exp(-pow((lane-.78)/.30,2.));
    float wet=clamp(smoothstep(.30,.72,big+.10*(tx2.x-.5)+track*.10),0.,1.); wet=.35+.65*wet; vec3 al=vec3(.046,.041,.040)*(.72+.62*grit*near+.28*(1.-near))*(1.-.25*track)*(1.-.35*wet);
    float px=fwidth(x)*.7+.004; float dash=smoothstep(.02,-.02,abs(fract(d/9.)-.5)-.17); float line=smoothstep(.055+px,.055-px,abs(abs(x)-4.12))+smoothstep(.06+px,.06-px,abs(x))*dash; line*=min(1.,.11/px*.5+.2)*(.70+.45*grit); al=mix(al,vec3(.50,.42,.34),clamp(line,0.,1.)*.85);
    vec2 b=((tx.xy-.5)*.50*near+(tx2.xy-.5)*.16)*(1.-.80*wet)+(tx2.xy-.5)*.020; vec3 m=normalize(vec3(b.y,1.,-b.x)); vec3 r=vec3(d,x,0.); float sh=under(vP); vec3 E=lit(r,vec3(-m.z,m.y,m.x))*sh*uLit; vec3 c=al*(E+heaven(normalize(m+vec3(0.,.2,0.)))*sh*2.+beams(vP)*(.45+m.y*.25));
    vec3 R=reflect(V,m); R.y=abs(R.y)+.002; float F=.022+.978*pow(1.-clamp(dot(-V,m),0.,1.),5.); F*=mix(.35,1.,wet); return c+(heaven(R)*sh+strokes(r,vec3(-R.z,R.y,R.x),mix(.30,.085,wet)+.05*(1.-near))*(.35+.65*sh)*uLit)*F; }
`;

/** z from … to: how much of the walls is there. uSink: metres they have fallen. */
export function parapet(u: U, low: boolean, from = 90, to = -72, step = 6) {
  const wall = new BufferGeometry();
  const P: number[] = [];
  const M: number[] = [];
  for (const s of [-1, 1])
    for (let z = from; z > to; z -= step) {
      const w0 = s * (ROWS.right - 0.2);
      const w1 = w0 + s * 0.4;
      const face = (a: number[], b: number[], n: number[]) => {
        P.push(...a, z, ...b, z, ...b, z - step, ...a, z, ...b, z - step, ...a, z - step);
        for (let i = 0; i < 6; i++) M.push(...n);
      };
      face([w0, -1.2], [w0, 0.74], [-s, 0, 0]);
      face([w0, 0.74], [w1, 0.74], [0, 1, 0]);
      face([w1, 0.74], [w1, -1.2], [s, 0, 0]);
    }
  wall.setAttribute("position", new Float32BufferAttribute(P, 3));
  wall.setAttribute("normal", new Float32BufferAttribute(M, 3));
  return new Mesh(wall, new ShaderMaterial({
    uniforms: u, blending: NoBlending, side: DoubleSide,
    vertexShader: "varying vec3 vP,vN; varying float vY; uniform float uSink; void main(){ vP=position; vN=normal; vY=vP.y; float k=fract(sin(floor(position.z/6.)*12.9)*437.5); vP.y-=uSink*(1.+.5*k); vP.x+=sign(position.x)*uSink*.12; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }",
    fragmentShader: `varying vec3 vP,vN; varying float vY; ${COMMON}${LANTERNS(low)} uniform float uShift,uLit; uniform sampler2D tRockC;
    void main(){ vec3 V=vP-uEye; float t=length(V); V/=t; vec3 N=normalize(vN); if(dot(N,V)>0.) N=-N; vec3 r=vec3(uShift-vP.z,vP.x,vY); vec2 q=vec2(r.x/1.15,vY/.36+.02); q.x+=floor(q.y)*.5; vec2 e=min(fract(q),1.-fract(q))*vec2(1.15,.36); float gap=mix(1.,smoothstep(.006,.020,min(e.x,mix(e.y,1.,step(.5,N.y)))),exp(-t*.05)); vec3 al=vec3(.140,.112,.098)*(.55+1.3*texture2D(tRockC,r.xz*.6+r.y).g)*(.35+.65*gap); float close=exp(-t*1.4); al*=1.+close*(1.1+3.*(texture2D(tRockC,r.xz*7.+r.y).g+texture2D(tRockC,r.xz*23.).g)); vec3 c=al*(lit(r,vec3(-N.z,N.y,N.x))*uLit+heaven(normalize(N+vec3(0.,.3,0.)))*1.2+beams(vP)*max(dot(N,-V)*.7+.3,0.)*.6); vec3 R=reflect(V,N); c+=beyond1(R)*(.03+.6*pow(1.-clamp(dot(-V,N),0.,1.),5.))*gap*.5; gl_FragColor=vec4(c,t); }`.replace("beyond1(R)", "heaven(vec3(R.x,abs(R.y),R.z))"),
  }));
}
