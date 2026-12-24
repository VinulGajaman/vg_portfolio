/** The air of the dark rooms: a far ember haze with slow clouds and one wide glow, and lit dust that the pointer stirs. */
import { AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, Color, FogExp2, Mesh, Points, Scene, ShaderMaterial, SphereGeometry, Vector2, Vector3, type Object3D, type PerspectiveCamera } from "three";
import type { Ctx } from "./types";
import { NOISE } from "./glsl";
import { damp, rng } from "./util";

/** Light of the haze at the height of the eye; what is far away fades into it. */
export const HAZE = new Color().setRGB(0.115, 0.0165, 0.0016);

/** Half the side of the box of dust that travels with the camera, metres. */
const BOX = 9;

export class Air {
  /** Where the glow stands, as seen from anywhere. */
  readonly to = new Vector3(0.12, 0.1, -1);
  private u = { uTime: { value: 0 }, uTo: { value: this.to }, uGlow: { value: 1 }, uHaze: { value: HAZE }, uHand: { value: new Vector2() }, uStir: { value: 0 }, uPx: { value: 1000 }, uAspect: { value: 1 } };
  private stir = 0;
  readonly things: Object3D[] = [];

  constructor(private ctx: Ctx, scene: Scene, density: number, sky = true) {
    scene.fog = new FogExp2(0, density);
    scene.fog.color.copy(HAZE);
    const { u } = this;
    if (sky) {
      const dome = new Mesh(
        new SphereGeometry(1, 32, 20),
        new ShaderMaterial({
          side: BackSide, depthWrite: false, depthTest: false, uniforms: u,
          vertexShader: "varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position*10.,1.); p.z=0.; gl_Position=p; }",
          fragmentShader: `varying vec3 d; uniform float uTime,uGlow; uniform vec3 uTo,uHaze; ${NOISE}
          void main(){ vec3 v=normalize(d); float k=max(dot(v,normalize(uTo)),0.);
            // Two sheets of cloud that slide over each other; no seam, for they are cut from the direction itself.
            vec2 q=v.xz*1.6+vec2(v.y*2.2,v.y*1.4); float n=fbm(q+vec2(uTime*.012,0.)), m=fbm(q*2.1+n*1.6-vec2(0.,uTime*.018));
            float cloud=.45+1.1*n*m*2.;
            vec3 c=uHaze*mix(1.,.34,smoothstep(-.05,.75,abs(v.y)));
            c+=vec3(1.,.165,.018)*(pow(k,3.)*.13+pow(k,14.)*.26)*uGlow; c+=vec3(1.,.32,.07)*pow(k,70.)*.42*uGlow;
            gl_FragColor=vec4(c*cloud,1.); }`,
        }),
      );
      dome.frustumCulled = false;
      dome.renderOrder = -10;
      scene.add(dome);
      this.things.push(dome);
    }
    const N = ctx.tier === "low" ? 900 : 2600;
    const r = rng(11);
    const p = new Float32Array(N * 3);
    const s = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) {
      p.set([r() * 2 * BOX, r() * 2 * BOX, r() * 2 * BOX], i * 3);
      s.set([0.4 + r() * r() * 1.4, r() * 6.283], i * 2);
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(p, 3));
    g.setAttribute("aS", new BufferAttribute(s, 2));
    const dust = new Points(
      g,
      new ShaderMaterial({
        transparent: true, depthWrite: false, blending: AdditiveBlending, premultipliedAlpha: true, uniforms: u,
        // The box goes on for ever: whoever leaves it on one side comes in on the other.
        vertexShader: `attribute vec2 aS; uniform float uTime,uStir,uPx,uAspect; uniform vec2 uHand; varying float a; varying float o;
        void main(){ vec3 q=position+vec3(sin(uTime*.21+aS.y),uTime*.10*aS.x+.3*sin(uTime*.3+aS.y*2.),cos(uTime*.17+aS.y*3.))*.5; q=mod(q-cameraPosition,${(BOX * 2).toFixed(1)})-${BOX.toFixed(1)};
          vec4 e=viewMatrix*vec4(q+cameraPosition,1.); float z=-e.z; vec4 c=projectionMatrix*e;
          vec2 h=(c.xy/max(c.w,.1)-uHand)*vec2(uAspect,1.); float near=exp(-dot(h,h)*7.); c.xy+=normalize(h+1e-4)/vec2(uAspect,1.)*near*uStir*.16*c.w;
          gl_Position=c; float size=uPx*.014*aS.x/max(z,.3); o=smoothstep(uPx*.012,uPx*.04,size); gl_PointSize=clamp(size,1.5,uPx*.05);
          a=smoothstep(.5,1.6,z)*smoothstep(${BOX.toFixed(1)},${(BOX * 0.6).toFixed(1)},length(q))*(.55+.45*sin(uTime*.9*aS.x+aS.y*5.))*(1.+near*(.8+uStir*2.)); }`,
        // Alpha stays as it is: the picture must not become transparent. Near grains are out of focus: a flat disc.
        fragmentShader: "varying float a; varying float o; void main(){ float r=length(gl_PointCoord*2.-1.); if(r>1.) discard; float s=exp(-r*r*4.5)-.011, b=smoothstep(1.,.8,r)*.13; gl_FragColor=vec4(vec3(1.,.36,.09)*mix(s*1.7,b*1.5,o)*a,0.); }",
      }),
    );
    dust.frustumCulled = false;
    dust.renderOrder = 20;
    scene.add(dust);
    this.things.push(dust);
  }

  /** `glow`: strength of the wide light. */
  update(cam: PerspectiveCamera, dt: number, time: number, glow = 1) {
    const { pointer, size } = this.ctx;
    const { u } = this;
    this.stir = damp(this.stir, Math.min(1, Math.hypot(pointer.vx, pointer.vy) * 0.4), 3, dt);
    u.uTime.value = time;
    u.uGlow.value = glow;
    u.uHand.value.set(pointer.x, pointer.y);
    u.uStir.value = this.stir;
    u.uPx.value = size.y;
    u.uAspect.value = cam.aspect;
  }
}
