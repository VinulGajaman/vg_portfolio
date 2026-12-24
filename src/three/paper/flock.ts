/** Web: every crest lets go of a bird. Thousands of folded sheets round the visitor, then side by side as the endless strip. */
import { DoubleSide, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NoBlending, ShaderMaterial, Vector3, type IUniform } from "three";
import { SHADE } from "./glsl";
import { SHAPE, sheet } from "./shapes";
import { RING, STRIP } from "./track";
import { rng, ss } from "../util";

type U = Record<string, IUniform>;

/** What must not happen: something flying through the lens. */
export const CLEAR = `vec3 clearOf(vec3 p,float r){ vec3 d=p-uEye; float l=length(d)+1e-4; return p+d/l*(sqrt(l*l+r*r)-l); }
/* And nothing between the visitor and a title that is being read: uKeep is its middle and how wide it is. */
vec3 beside(vec3 p,float r,vec4 K){ vec3 k=K.xyz-uEye; float L=length(k)+1e-3; k/=L; float a=dot(p-uEye,k); vec3 q=p-uEye-k*a; q.y*=1.8; float l=length(q)+1e-4, w=(K.w*clamp(a/L,0.,1.)+r)*step(.5,K.w)*step(0.,a)*smoothstep(1.25,1.02,a/L); q.y/=1.8; return p+q/l*(sqrt(l*l+w*w)-l); }
vec3 aside(vec3 p,float r){ return beside(p,r,uKeep); }
/* Over the small print they are too small to be seen: 0 … 1. */
float hush(vec3 p){ if(uRead.w<.5) return 1.; vec3 k=uRead.xyz-uEye; float L=length(k)+1e-3; k/=L; float a=dot(p-uEye,k); if(a<=0.) return 1.; vec3 q=p-uEye-k*a; q.y*=1.8; return smoothstep(.80,1.25,length(q)*L/(a*uRead.w)); }`;

export class Flock {
  readonly mesh: Mesh;
  readonly strip: Mesh;
  readonly cast: ShaderMaterial;
  private more: U;

  constructor(u: U, low: boolean) {
    const count = low ? 420 : 1500;
    const r = rng(77);
    const base = sheet();
    const g = new InstancedBufferGeometry();
    for (const [k, a] of Object.entries(base.attributes)) g.setAttribute(k, a);
    g.setIndex(base.index);
    g.setAttribute("iB", new InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, () => r()), 4));
    g.instanceCount = count;
    const more: U = (this.more = { ...u, uFly: { value: new Vector3() }, uAt: { value: new Vector3() }, uJoin: { value: 0 } });
    const MOVE = /* glsl */ `
    attribute vec4 iB; uniform vec3 uFly,uAt,uEye; uniform vec4 uKeep,uRead; uniform float uTime; uniform vec4 uLamp; uniform vec4 uPress; ${SHAPE}${CLEAR}
    /* Its place in the flock at a moment: it goes round the way of the visitor, some near, some far. */
    /* Six streams that wind round each other, and a few that have lost theirs. */
    vec3 way(float t){ float st=floor(iB.x*6.), k=fract(iB.x*6.), lost=step(.86,iB.y); float z=mix(22.,-125.,iB.z)+6.*sin(t*.5+iB.x*30.); float a=st*1.0472+z*.030+t*.20+(k-.5)*mix(.95,6.,lost)+.25*sin(t*.5+k*20.); float l=17.+8.*sin(st*2.4+z*.045+t*.3)+(iB.y-.45)*mix(13.,40.,lost); vec3 p=uAt+vec3(cos(a)*l*1.45,sin(a)*l*.74+2.*sin(t*.6+z*.06),z); vec3 e=uLamp.xyz-p; float d=dot(e,e); p+=e*uLamp.w*.42*exp(-d*.0022)-normalize(e+1e-3)*uPress.z*22.*exp(-d*.0016); return p; }
    vec3 from(){ return vec3((iB.x-.5)*150.,1.5+2.*iB.w,-585.-185.*iB.z); }
    vec3 bird(out vec3 c){ float go=clamp(uFly.x*1.8-iB.w*.8,0.,1.); float e=go*go*(3.-2.*go); vec3 w0=way(uTime), w1=way(uTime+.12); vec3 f0=from(); c=mix(f0,w0,e); c.y+=e*(1.-e)*14.; c=clearOf(c,6.5);
      // Never through the strip: each keeps to its own side of it.
      { vec2 y2=c.yz-vec2(${RING.y.toFixed(1)},${RING.z.toFixed(1)}); float w=smoothstep(11.,5.,abs(length(y2)-${RING.r.toFixed(1)}))*uFly.z; c.x=mix(c.x,(iB.y<.5?-1.:1.)*(abs(c.x)+9.),w); } c=aside(c,1.8); vec3 f=normalize(mix(vec3(0.,.8,-.6),vec3(0.,.06,-1.1)+(w1-w0)*2.2,e)); vec3 x=normalize(cross(f,vec3(0.,1.,0.))); vec3 y=cross(x,f);
      float beat=sin(uTime*(7.+4.*iB.w)+iB.x*50.)*.55*(.45+.55*sin(uTime*.7+iB.z*30.)); vec3 p=form(vec3(0.,smoothstep(0.,.35,go),0.),beat); if(go<=0.) return vec3(0.,-900.,0.); float s=(1.0+.8*iB.w)*smoothstep(0.,.10,go)*(1.-smoothstep(0.,.2,uFly.y*1.2-fract(iB.y*31.)))*hush(c)*mix(.30,1.,smoothstep(6.,17.,length(c-uEye))); return c+(x*p.x+y*p.y-f*p.z)*s; }`;
    this.mesh = new Mesh(g, new ShaderMaterial({
      uniforms: more, side: DoubleSide, blending: NoBlending,
      vertexShader: `varying vec3 vP; varying vec2 vU; varying float vR; ${MOVE} void main(){ vec3 c; vP=bird(c); vU=aUv*2.+iB.xy*9.; vR=iB.w; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      fragmentShader: `varying vec3 vP; varying vec2 vU; varying float vR; ${SHADE(low, 0.6)}
      void main(){ vec3 V=vP-uEye; float t=length(V); V/=t; vec3 n=face(cross(dFdx(vP),dFdy(vP))); if(dot(n,V)>0.) n=-n; vec3 al=vR>.70?vec3(.050,.028,.022):mix(vec3(.86,.72,.60),vec3(.52,.27,.17),step(.24,vR)); vec3 c=paper(vP,n,vU,al,vR>.70?.03:mix(.30,.17,step(.24,vR)),1.,.15,t); gl_FragColor=vec4(airy(c,V,t*.8),t); }`,
    }));

    // The strip: 200 birds long, one half turn in it.
    const n = low ? 120 : 210;
    const s = new InstancedBufferGeometry();
    const at = [[0, -1], [0.5, 0], [0, 0], [0, -1], [1, -1], [0.5, 0], [1, -1], [1, 0], [0.5, 0]];
    const both = [...at, ...at.map(([a, b]) => [a, -b])];
    s.setAttribute("position", new Float32BufferAttribute(both.flatMap(([a, b]) => [a, b, 0]), 3));
    s.setAttribute("iS", new InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, (_, i) => (i % 4 ? r() : i / 4 / n)), 4));
    s.instanceCount = n;
    const LINE = /* glsl */ `
    attribute vec4 iS; uniform float uJoin,uTime; uniform vec3 uEye; uniform vec4 uLamp,uPress; varying vec3 vP; varying vec3 vQ; varying float vR; ${STRIP}
    vec3 line(){ float f=(iS.x+position.x/${n.toFixed(1)})*6.28319; vec3 m,w,n; strip(f,m,w,n); float go=clamp((uJoin-(iS.x<.7?8.54+iS.x*.40:9.06+(iS.x-.7)*.4)-iS.y*.04)/.24,0.,1.); go=go*go*(3.-2.*go);
      float a=abs(position.y); vec3 p=m+w*position.y*(4.9+.5*sin(position.x*3.1416))+n*(.42*(1.-a)*sin(position.x*3.1416)-.10); p+=n*.16*sin(f*9.-uTime*1.6)*a; vec3 e=p-uLamp.xyz; p-=n*(.8*uLamp.w+2.4*uPress.z)*exp(-dot(e,e)*.05);
      // Until it is its turn, this piece is still a bird far out on one side; it comes up out of the clouds, beats its wings and lies down.
      vec3 c=m+n*.1; float o=1.-go, side=iS.x<.7?1.:-1.; p+=n*a*2.6*sin(uTime*7.+iS.w*40.)*o; vec3 out1=w*side*(12.+26.*iS.w)-vec3(0.,20.+16.*iS.y,0.); p=c+(p-c)*mix(.22,1.,go*go)*smoothstep(0.,.12,go)+out1*o*sqrt(o); vQ=vec3(position.xy,f); vR=iS.w; return p; }`;
    this.strip = new Mesh(s, new ShaderMaterial({
      uniforms: more, side: DoubleSide, blending: NoBlending,
      vertexShader: `${LINE} void main(){ vP=line(); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      fragmentShader: `varying vec3 vP,vQ; varying float vR; ${SHADE(low, 0.12)}
      void main(){ vec3 V=vP-uEye; float t=length(V); V/=t; vec2 q=vec2(clamp(vQ.x,0.,1.)-.5,min(abs(vQ.y),1.)); float slit=abs(q.y-.86)/.0075-1.;
        vec3 n=face(cross(dFdx(vP),dFdy(vP))); if(dot(n,V)>0.) n=-n; vec3 al=mix(vec3(.80,.62,.49),vec3(.62,.38,.26),step(.6,vR)); vec3 c=paper(vP,n,vec2(vQ.z*30.,vQ.y*4.),al,.115,.62+.38*smoothstep(0.,.35,q.y),.12,t);
        float px=t*.0014; c*=1.-.30*exp(-(.5-abs(q.x))/(.03+px)); float lit=(.35+.65*uDay); c+=vec3(1.,.36,.095)*lit*(exp(-abs(q.y-.86)*30.)*.12+exp(-(1.-q.y)/(.010+px*.4))*.30); c=mix(c,vec3(1.9,.72,.23)*lit,(1.-smoothstep(-.5,.5+px*60.,slit))*min(1.,.0085*4.9/(px*.9)+.25)); gl_FragColor=vec4(airy(c,V,t*.8),t); }`,
    }));
    this.cast = new ShaderMaterial({ uniforms: more, side: DoubleSide, blending: NoBlending, colorWrite: false, vertexShader: `${LINE} void main(){ gl_Position=projectionMatrix*viewMatrix*vec4(line(),1.); }`, fragmentShader: "void main(){}" });
  }

  update(s: number, eye: Vector3, ahead: Vector3) {
    this.mesh.visible = s > 7.45 && s < 10.2;
    this.strip.visible = s > 8.4 && s < 11.3;
    const m = this.more;
    (m.uFly.value as Vector3).set(ss(7.45, 8.15, s), ss(8.7, 10.2, s), ss(8.3, 8.6, s));
    // The flock is where the visitor goes; when it lines up it waits before the strip.
    const wait = ss(8.7, 9.15, s);
    (m.uAt.value as Vector3).copy(eye).addScaledVector(ahead, 14).lerp(new Vector3(0, RING.y - 8, RING.z - 10), wait);
    m.uJoin.value = s;
  }
}
