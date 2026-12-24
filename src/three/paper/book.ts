/** Backend: the land stands up as the pages of a huge book. They turn aside just in time, each a little less than the one before. */
import { DoubleSide, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NoBlending, ShaderMaterial, type IUniform } from "three";
import { SHADE } from "./glsl";
import { lerp, ss } from "../util";

type U = Record<string, IUniform>;
const WIDE = 30.5;
const TALL = 45;
/** The title page is the first one; these come after it. */
export const PAGES = [-300, -336, -372, -408, -444];
/** When the lens is there, and how far they open: a quarter turn is out of the way. */
const PASS = [5.665, 5.763, 5.857, 5.95, 6.062];
const OPEN = [1.26, 1.10, 0.98, 0.90, 0.92];

const LEAF = /* glsl */ `
attribute vec4 iPage; attribute vec2 iMore; varying vec3 vP; varying vec2 vU; varying float vN;
vec3 leaf(){ vec2 q=uv; float a=iPage.y, k=iPage.z+1e-3; float s=q.x*${WIDE.toFixed(1)}/k; vec2 d=vec2(sin(a+k*q.x)-sin(a),cos(a)-cos(a+k*q.x))*${WIDE.toFixed(1)}/k; float h=q.y*${TALL.toFixed(1)}, b=iMore.x; vU=q; vN=iMore.y;
  return vec3(iPage.w*(${WIDE.toFixed(1)}+.3-d.x),-1.6+h*cos(b)+.02*iMore.y,iPage.x-d.y-h*sin(b)); }`;
/* Lines of writing, cut out. */
const WORDS = /* glsl */ `
float cutout(vec2 u,float n,float soft){ vec2 p=vec2(u.x*${(WIDE / 1.0).toFixed(1)},u.y*${TALL.toFixed(1)}); vec2 m=smoothstep(vec2(0.),vec2(.01),vec2(min(u.x-.13,.90-u.x),min(u.y-.10,.90-u.y))); if(m.x*m.y<.5) return 0.;
  float row=floor(p.y/1.9), y=fract(p.y/1.9)*1.9; float r=fract(sin(row*12.9898+n*78.233)*43758.5453); if(fract(row/7.+n*.31)<.142) return 0.; if(u.x>.90-.34*r*step(.72,fract(r*7.7))) return 0.;
  float x=p.x+r*9.; float w=0., on=0.; float c=floor(x/2.6); float l=.9+1.3*fract(sin(c*3.7+row*9.1+n)*437.5); float dx=min(x-c*2.6,l-(x-c*2.6)); float d=min(dx,.36-abs(y-.9)); return smoothstep(-soft,soft,d); }`;

export class Book {
  readonly mesh: Mesh;
  readonly cast: ShaderMaterial;
  private pose = new Float32Array(PAGES.length * 8);
  private more = new Float32Array(PAGES.length * 4);
  private g = new InstancedBufferGeometry();

  constructor(u: U, low: boolean) {
    const { g } = this;
    const [n, k] = [low ? 12 : 22, 3];
    const [at, uv, idx]: number[][] = [[], [], []];
    for (let j = 0; j <= k; j++) for (let i = 0; i <= n; i++) {
      at.push(0, 0, 0);
      uv.push(i / n, j / k);
    }
    for (let j = 0; j < k; j++) for (let i = 0; i < n; i++) idx.push(j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i);
    g.setAttribute("position", new Float32BufferAttribute(at, 3));
    g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.setAttribute("iPage", new InstancedBufferAttribute(this.pose, 4));
    g.setAttribute("iMore", new InstancedBufferAttribute(this.more, 2));
    g.instanceCount = PAGES.length * 2;
    this.mesh = new Mesh(g, new ShaderMaterial({
      uniforms: u, side: DoubleSide, blending: NoBlending,
      vertexShader: `${LEAF} void main(){ vP=leaf(); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      fragmentShader: `varying vec3 vP; varying vec2 vU; varying float vN; ${SHADE(low)}${WORDS}
      void main(){ vec3 V=vP-uEye; float t=length(V); V/=t; float torn=min(min(1.-vU.x,vU.y),1.-vU.y); if(torn<.0035+.005*vn(vU*vec2(70.,90.))) discard;
        float px=max(fwidth(vU.y)*${TALL.toFixed(1)},.004); float w=cutout(vU,vN,px); if(w>.5) discard;
        vec3 n=face(cross(dFdx(vP),dFdy(vP))); if(dot(n,V)>0.) n=-n; vec2 uv=vU*vec2(${WIDE.toFixed(1)},${TALL.toFixed(1)});
        vec3 c=paper(vP,n,uv*.7,vec3(.80,.665,.545),.30,1.,.10,t); c*=1.-.35*exp(-max(vU.x,0.)*18.); c+=vec3(1.,.42,.13)*w*1.2; gl_FragColor=vec4(airy(c,V,t),t); }`,
    }));
    this.cast = new ShaderMaterial({ uniforms: u, side: DoubleSide, blending: NoBlending, colorWrite: false, vertexShader: `${LEAF} void main(){ vP=leaf(); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`, fragmentShader: `varying vec2 vU; varying float vN; ${WORDS} void main(){ if(cutout(vU,vN,.01)>.5) discard; }` });
  }

  update(s: number, time: number) {
    this.mesh.visible = s > 4.6 && s < 6.3;
    if (!this.mesh.visible) return;
    PAGES.forEach((z, k) => {
      const up = ss(4.72 + k * 0.07, 5.2 + k * 0.07, s);
      const open = ss(PASS[k] - 0.4, PASS[k] - 0.01, s);
      for (const side of [0, 1]) {
        const i = k * 2 + side;
        // The free edge comes after, as with any page that is turned.
        const lag = Math.sin(open * Math.PI) * -0.85 + Math.sin(time * 1.1 + k * 1.7 + side) * 0.05 * up;
        this.pose.set([z, OPEN[k] * open + 0.02 - lag * 0.5, lag, side ? 1 : -1], i * 4);
        this.more.set([lerp(Math.PI / 2, 0, up), i + 1], i * 2);
      }
    });
    this.g.getAttribute("iPage").needsUpdate = this.g.getAttribute("iMore").needsUpdate = true;
  }
}
