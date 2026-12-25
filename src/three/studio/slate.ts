/** The clapperboard, as high as a door: exactly as large as the form on it needs, whatever the screen; so its place is given in points of the page. */
import { BoxGeometry, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, NoBlending, PlaneGeometry, ShaderMaterial, Vector2, Vector3, Vector4 } from "three";
import { COMMON } from "../drive/glsl";
import { ADD, type U } from "../drive/world";
import { rng } from "../util";

const FACE = /* glsl */ `varying vec3 vP,vN; varying vec3 vL; ${COMMON} uniform vec3 uFoot,uOnA,uOnB,uWallC; uniform vec4 uDim; uniform float uFlash;
float line1(float d,float w){ float px=fwidth(d)+1e-5; return smoothstep(w+px,w-px*.3,abs(d)); }
void main(){ vec3 V=vP-uEye; float t=length(V); V/=t; vec3 N=normalize(vN); if(dot(N,V)>0.) N=-N; vec2 q=vL.xy*uDim.xy; float front=step(.5,vL.z+.02); vec3 al; float rough=.45;
  if(uDim.z<.5){ // The board: slate, wiped with a damp sleeve many times.
    float a=vn(q*vec2(1.7,3.6)+vn(q*2.1)*1.6), b=vn(q*vec2(26.,4.)+a*3.), g=vn(q*180.); al=vec3(.040,.0375,.0370)+vec3(.075,.069,.065)*(a*a*.9+.35*b*a)+.003*(g-.5); vec2 e=uDim.xy*.5-abs(q); float ed=min(e.x,e.y); al=mix(al,vec3(.27,.135,.062)*(.8+.4*vn(q*vec2(8.,60.))),smoothstep(.034,.030,ed)*step(uDim.w,.5)); }
  else if(uDim.z<1.5){ // The two sticks.
    float s=fract((q.x+(uDim.z>1.2?1.:-1.)*q.y*.85)/(uDim.y*1.9)); float px=fwidth(q.x)/(uDim.y*1.9)*1.5; float w=smoothstep(.25-px,.25+px,abs(s-.5)); al=mix(vec3(.012),vec3(.74,.70,.66),w); al*=.86+.2*vn(q*vec2(9.,40.)); }
  else al=vec3(.10,.095,.092);
  vec3 E=vec3(1.,.72,.50)*(uOnA.y*.55+uOnA.z*.15+uFlash)*(.45+.55*max(N.y*.5+.5,0.))+vec3(1.,.55,.28)*uOnB.y*.16+uWallC*uOnA.x*.05+vec3(1.,.225,.04)*uOnB.x*.10*max(-N.z,0.);
  vec3 r=reflect(V,N); float F=.04+.96*pow(1.-clamp(dot(-V,N),0.,1.),5.)*.5; vec3 s=vec3(1.,.70,.46)*(uOnA.y+uOnA.z)*.5*smoothstep(.0,.8,r.y); gl_FragColor=vec4(al*E+s*F*.6,t); }`;

export class Slate {
  readonly parts: Mesh[];
  readonly dust: Mesh;
  private dims: Vector4[] = [];
  private m = new Matrix4();
  private r = new Matrix4();
  /** Where the foot of its stand is. */
  constructor(private u: U, low: boolean) {
    Object.assign(u, { uFlash: { value: 0 }, uDustA: { value: new Vector4(0, 0, 0, -1) }, uDustX: { value: new Vector3(1, 0, 0) }, uDustS: { value: new Vector2(1, 1) } });
    const box = new BoxGeometry(1, 1, 1);
    this.parts = [0, 1, 1.4, 2, 2].map((kind) => {
      const d = new Vector4(1, 1, kind, 0);
      this.dims.push(d);
      const o = new Mesh(box, new ShaderMaterial({
        uniforms: { ...u, uDim: { value: d } }, blending: NoBlending, side: DoubleSide,
        vertexShader: "varying vec3 vP,vN,vL; void main(){ vL=position; vec4 p=modelMatrix*vec4(position,1.); vP=p.xyz; vN=normalize(transpose(inverse(mat3(modelMatrix)))*normal); gl_Position=projectionMatrix*viewMatrix*p; }",
        fragmentShader: FACE,
      }));
      o.matrixAutoUpdate = false;
      o.frustumCulled = false;
      return o;
    });
    // What flies up when it is shut.
    const n = low ? 40 : 90;
    const r = rng(9);
    const g = new InstancedBufferGeometry();
    const plane = new PlaneGeometry(2, 2);
    g.setAttribute("position", plane.getAttribute("position"));
    g.setIndex(plane.index);
    g.setAttribute("iR", new InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, () => r()), 4));
    g.instanceCount = n;
    this.dust = new Mesh(g, new ShaderMaterial({
      uniforms: u, ...ADD, side: DoubleSide,
      vertexShader: `attribute vec4 iR; varying vec2 v; varying float vK; uniform vec4 uDustA; uniform vec3 uDustX; uniform vec2 uDustS; void main(){ v=position.xy; float t=uDustA.w, life=1.2+1.9*iR.z; float a=t/life; vK=t<0.||a>1.?0.:smoothstep(0.,.05,a)*pow(1.-a,1.6)*(.35+.65*iR.w); float slow=1.-exp(-t*2.6); vec3 p=uDustA.xyz+uDustX*((iR.x-.5)*uDustS.x+(iR.w-.5)*slow*.7)+vec3(0.,(iR.y-.25)*slow*.62-.05*t*t*.3,0.); vec4 q=viewMatrix*vec4(p,1.); q.xy+=position.xy*(.03+.19*slow*(.4+iR.z))*min(uDustS.x*.36,1.); q.z+=.12*(iR.y-.3); gl_Position=vK<=0.?vec4(2.,2.,2.,1.):projectionMatrix*q; }`,
      fragmentShader: `varying vec2 v; varying float vK; uniform vec3 uOnA; void main(){ float r=dot(v,v); gl_FragColor=vec4(vec3(1.,.74,.54)*vK*exp(-r*3.2)*smoothstep(1.,.6,r)*.24*(.3+uOnA.y),0.); }`,
    }));
    this.dust.frustumCulled = false;
    this.dust.renderOrder = 23;
  }

  get all() {
    return [...this.parts, this.dust];
  }

  /**
   * at: from its own directions (x to the right, y up, z to the lens; metres) to the world. x, y: middle of the board, w, h: how large, s: how high its sticks are; metres.
   * open: 0 shut … 1. floor: how far under the origin the floor is. since: seconds since it was shut, or less than nothing.
   */
  place(at: Matrix4, x: number, y: number, w: number, h: number, s: number, open: number, floor: number, since: number) {
    const { parts, dims, m, r, u } = this;
    const set = (i: number, dw: number, dh: number, dd: number, px: number, py: number, pz: number) => {
      dims[i].x = dw;
      dims[i].y = dh;
      parts[i].matrix.copy(at).multiply(m.makeTranslation(px, py, pz)).multiply(m.makeScale(dw, dh, dd));
      parts[i].matrixWorldNeedsUpdate = true;
    };
    const d = 0.05;
    set(0, w, h, d, x, y, -d / 2 - 0.004);
    const top = y + h / 2;
    set(1, w, s, d * 1.5, x, top + s / 2 + 0.006, -d / 2);
    // The upper one turns round a bolt at its left end.
    const [bx, by] = [x - w / 2 + s * 0.35, top + s + 0.012];
    parts[2].matrix.copy(at).multiply(m.makeTranslation(bx, by, 0)).multiply(r.makeRotationZ(open * 0.145)).multiply(m.makeTranslation(w / 2 - s * 0.35, s / 2, -d / 2)).multiply(m.makeScale(w, s, d * 1.5));
    parts[2].matrixWorldNeedsUpdate = true;
    dims[2].x = w;
    dims[2].y = s;
    // Its stand: one post down to a plate.
    const low = Math.max(0.05, floor + y - h / 2);
    set(3, 0.07, low + 0.3, 0.05, x, y - h / 2 - low / 2 + 0.15, -d - 0.06);
    set(4, Math.min(1.3, w * 0.5), 0.05, 0.7, x, -floor + 0.03, -d - 0.05);
    const a = u.uDustA.value as Vector4;
    const p = new Vector3(x, top + s, 0.05).applyMatrix4(at);
    a.set(p.x, p.y, p.z, since);
    (u.uDustX.value as Vector3).setFromMatrixColumn(at, 0);
    (u.uDustS.value as Vector2).set(w, h);
  }
}
