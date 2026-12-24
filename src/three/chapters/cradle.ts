/** Inside the chip: a cradle of five 4-tonne steel spheres. Step N of the process releases N of them. */
import {
  CubeCamera, CylinderGeometry, HalfFloatType, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry,
  Quaternion, Scene, ShaderMaterial, SpotLight, Vector2, Vector3, WebGLCubeRenderTarget, LinearMipmapLinearFilter, type Material, type Object3D, type WebGLRenderer,
} from "three";
import type { Chapter, Ctx } from "../types";
import { CradleSim } from "../physics/cradle";
import { PlanarMirror } from "../mirror";
import { studio } from "../env";
import { Air } from "../air";
import { clamp, damp, lerp, ss } from "../util";

const PIVOT = 5;
const FLOOR = -0.4;

/** Where the lens stands before the cradle, and what it looks at. The scene before ends on the same picture. */
export function cradleView(p: number, time: number, { pointer, portrait }: Ctx, at: Vector3, to: Vector3) {
  const o = clamp((p - 0.05) / 0.8);
  const a = lerp(-0.75, 0.62, o) + Math.sin(time * 0.11) * 0.04 + pointer.x * 0.07;
  const d = lerp(18, 14.6, ss(0, 0.35, o)) + portrait * 7;
  at.set(Math.sin(a) * d, lerp(6.5, 1.1, ss(0, 0.45, o)) + ss(0.5, 0.85, o) * 1.4 + pointer.y * 0.2, Math.cos(a) * d);
  to.set(0, 2.2, 0);
  return d;
}

export class Cradle implements Chapter {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(36, 1, 0.02, 120);
  readonly fov = 36;
  readonly sim = new CradleSim(5, 4, 0.5);
  private balls: InstancedMesh;
  private rods: InstancedMesh;
  private ballMat: ShaderMaterial;
  private mirror: PlanarMirror;
  private floor: Mesh<PlaneGeometry, ShaderMaterial>;
  readonly cube: CubeCamera;
  private baked = false;
  private spot = new SpotLight(0xffe2cc, 240, 40, 0.62, 0.7, 1.6);
  private flash = 0;
  private stepNo = -1;
  private hold = 0;
  private size = new Vector2();
  private m = new Matrix4();
  private q = new Quaternion();
  private a = new Vector3();
  private b = new Vector3();
  private c = new Vector3();
  private s = new Vector3(1, 1, 1);
  private y = new Vector3(0, 1, 0);

  private air: Air;

  constructor(private ctx: Ctx, model: Object3D, materials: Record<string, Material>) {
    const { scene } = this;
    const low = ctx.tier === "low";
    this.air = new Air(ctx, scene, 0.02);
    scene.environment = studio(ctx.renderer, 0x2a1108, [
      { at: [-6, 9, -16], size: [26, 12], color: 0x6a2a10, power: 1.6 },
      { at: [0, 18, 2], size: [18, 4], color: 0xfff0e4, power: 5 },
      { at: [-16, 5, 8], size: [2.2, 14], color: 0xcfe0f0, power: 8 },
      { at: [16, 4, 5], size: [1.6, 16], color: 0xff6420, power: 13 },
      { at: [3, 3, -18], size: [22, 1.2], color: 0xff7a35, power: 7 },
    ]);
    this.spot.position.set(-3, 13, 5);
    this.spot.target.position.set(0, 1, 0);
    scene.add(this.spot, this.spot.target);
    const add = (name: string) => {
      const n = model.getObjectByName(name)!;
      const out: Mesh[] = [];
      n.traverse((o) => (o as Mesh).isMesh && out.push(o as Mesh));
      return out;
    };
    for (const f of add("frame")) scene.add(new Mesh(f.geometry, materials[(f.material as Material).name]));
    // Mirror-polished steel. Reflections between the spheres and the floor are ray-traced:
    // five spheres and a plane have exact intersections, so no approximation is needed.
    const rt = new WebGLCubeRenderTarget(low ? 256 : 512, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
    this.cube = new CubeCamera(0.3, 60, rt);
    this.cube.position.set(0, 1, 0);
    scene.add(this.cube);
    this.ballMat = new ShaderMaterial({
      defines: { BOUNCES: low ? 3 : 5 },
      uniforms: { tEnv: { value: rt.texture }, uC: { value: Array.from({ length: 5 }, () => new Vector3()) }, uFlash: { value: 0 } },
      vertexShader: "varying vec3 w; varying vec3 n; void main(){ vec4 p=modelMatrix*instanceMatrix*vec4(position,1.); w=p.xyz; n=mat3(modelMatrix*instanceMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*p; }",
      fragmentShader: `varying vec3 w; varying vec3 n; uniform samplerCube tEnv; uniform vec3 uC[5]; uniform float uFlash;
      vec3 env(vec3 d){ return textureCube(tEnv,d).rgb; }
      float ball(vec3 o,vec3 d,vec3 c){ vec3 q=o-c; float b=dot(q,d); float h=b*b-dot(q,q)+.25; if(h<0.) return -1.; return -b-sqrt(h); }
      void main(){ vec3 N=normalize(n), d=normalize(w-cameraPosition), o=w; float F0=1.; vec3 tint=vec3(1.), c=vec3(0.);
        for(int k=0;k<BOUNCES;k++){
          float cs=max(-dot(d,N),0.); tint*=mix(vec3(.80,.79,.785),vec3(1.),pow(1.-cs,5.)); d=reflect(d,N); o+=N*.002;
          float t=1e5; int id=-1; for(int i=0;i<5;i++){ float h=ball(o,d,uC[i]); if(h>.0005&&h<t){ t=h; id=i; } }
          float fl=d.y<-.001?(${FLOOR.toFixed(2)}-o.y)/d.y:1e6;
          if(id>=0&&t<fl){ o+=d*t; N=normalize(o-uC[id]); if(k==BOUNCES-1) c+=tint*env(reflect(d,N))*.6; continue; }
          if(fl<60.){ vec3 q=o+d*fl; float r=length(q.xz*vec2(.75,1.)); float sh=1.; for(int i=0;i<5;i++) sh*=1.-.6*exp(-dot(q.xz-uC[i].xz,q.xz-uC[i].xz)*1.6);
            vec3 up=reflect(d,vec3(0.,1.,0.)); c+=tint*(vec3(.020,.018,.017)*exp(-r*.16)*sh+env(up)*(.06+.7*pow(1.-abs(d.y),5.))+vec3(1.,.28,.04)*uFlash*exp(-r*.5)*.12); break; }
          c+=tint*env(d); break; }
        gl_FragColor=vec4(c,1.); }`,
    });
    this.balls = new InstancedMesh(add("ball")[0].geometry, this.ballMat, 5);
    this.rods = new InstancedMesh(new CylinderGeometry(0.012, 0.012, 1, 6), new MeshStandardMaterial({ color: 0xd8d2cc, metalness: 1, roughness: 0.3 }), 10);
    this.balls.frustumCulled = this.rods.frustumCulled = false;
    scene.add(this.balls, this.rods);
    this.mirror = new PlanarMirror(FLOOR, low ? 0.35 : 0.5);
    // Smaller copies of the picture, so that the soft reflection has no gaps between its samples.
    this.mirror.target.texture.generateMipmaps = true;
    this.mirror.target.texture.minFilter = LinearMipmapLinearFilter;
    this.floor = new Mesh(
      new PlaneGeometry(120, 120).rotateX(-Math.PI / 2),
      new ShaderMaterial({
        transparent: true, depthWrite: false,
        uniforms: { t: { value: this.mirror.target.texture }, uMat: { value: this.mirror.matrix }, uFlash: { value: 0 }, uX: { value: new Float32Array(5) } },
        vertexShader: "varying vec4 m; varying vec3 w; uniform mat4 uMat; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; m=uMat*p; gl_Position=projectionMatrix*viewMatrix*p; }",
        fragmentShader: `varying vec4 m; varying vec3 w; uniform sampler2D t; uniform float uFlash; uniform float uX[5];
        void main(){ vec2 u=m.xy/m.w; float d=length(cameraPosition-w); vec3 V=(cameraPosition-w)/d; float f=.05+.95*pow(1.-V.y,5.);
          float b=.0018+.004*smoothstep(0.,6.,d-6.); ivec2 ts=textureSize(t,0); float lod=log2(max(1.,b*float(max(ts.x,ts.y))*1.4)); vec3 r=vec3(0.); for(int i=-2;i<=2;i++) for(int j=-2;j<=2;j++) r+=textureLod(t,u+vec2(float(i),float(j))*b,lod).rgb; r/=25.;
          float q=length(w.xz*vec2(.75,1.)); vec3 base=vec3(.020,.018,.017)*exp(-q*.16);
          float sh=1.; for(int i=0;i<5;i++) sh*=1.-.6*exp(-dot(w.xz-vec2(uX[i],0.),w.xz-vec2(uX[i],0.))*1.6);
          vec3 c=base*sh+r*(f*.75+.10)+vec3(1.,.28,.04)*uFlash*exp(-q*.5)*.12;
          // The floor has no end: far away it thins out into the air itself, so there is no line at the horizon.
          gl_FragColor=vec4(c,exp(-max(0.,d-8.)*.07)*(1.-smoothstep(22.,50.,d))); }`,
      }),
    );
    this.floor.position.y = FLOOR;
    scene.add(this.floor);
  }

  enter() {
    this.stepNo = -1;
    this.sim.theta.fill(0);
    this.sim.omega.fill(0);
    this.sim.release();
  }

  update(p: number, dt: number, time: number) {
    const cam = this.camera;
    const { sim } = this;
    const { pointer, renderer } = this.ctx;
    // Four steps between .17 and .8, then the spheres come to rest for the way in.
    const k = p < 0.15 ? 0 : p > 0.8 ? 5 : Math.floor((p - 0.15) / 0.1625);
    if (k !== this.stepNo) {
      this.stepNo = k;
      if (k <= 3) sim.lift(k + 1, -0.72);
      else sim.lift(0, 0);
      this.hold = 0;
    }
    this.hold += dt;
    if (k <= 3 && this.hold > 0.95 && !Number.isNaN(sim.held[0])) sim.release();
    // The pointer pushes whichever outer sphere it passes.
    if (k <= 4 && this.hold > 1.2 && Math.abs(pointer.vx) > 1.2) {
      this.a.set(sim.theta[4] * 4 + 2, 1, 0).project(cam);
      this.b.set(-2 + sim.theta[0] * 4, 1, 0).project(cam);
      const f = clamp(pointer.vx * 0.05, -0.12, 0.12);
      if (f > 0 && Math.hypot(this.a.x - pointer.x, this.a.y - pointer.y) < 0.22) sim.omega[4] += f;
      if (f < 0 && Math.hypot(this.b.x - pointer.x, this.b.y - pointer.y) < 0.22) sim.omega[0] += f;
    }
    sim.impact = 0;
    sim.step(dt);
    if (sim.impact > 0.4) {
      this.flash = Math.max(this.flash, clamp(sim.impact / 4));
      this.ctx.emit("impact", clamp(sim.impact / 5));
    }
    this.flash = damp(this.flash, 0, 7, dt);
    const xs = this.floor.material.uniforms.uX.value as Float32Array;
    for (let i = 0; i < 5; i++) {
      const th = sim.theta[i];
      const px = (i - 2) * 1.0; // 2r apart: touching at rest
      const x = px + Math.sin(th) * 4;
      const yy = PIVOT - Math.cos(th) * 4;
      xs[i] = x;
      this.q.setFromAxisAngle(this.c.set(0, 0, 1), th);
      (this.ballMat.uniforms.uC.value as Vector3[])[i].set(x, yy, 0);
      this.balls.setMatrixAt(i, this.m.compose(this.a.set(x, yy, 0), this.q, this.s.set(1, 1, 1)));
      const hx = x - Math.sin(th) * 0.55;
      const hy = yy + Math.cos(th) * 0.55;
      for (const z of [0, 1]) {
        this.a.set(hx, hy, 0);
        this.b.set(px, PIVOT, z ? 1.5 : -1.5);
        this.c.subVectors(this.b, this.a);
        const l = this.c.length();
        this.q.setFromUnitVectors(this.y, this.c.divideScalar(l));
        this.a.add(this.b).multiplyScalar(0.5);
        this.rods.setMatrixAt(i * 2 + z, this.m.compose(this.a, this.q, this.s.set(1, l, 1)));
      }
    }
    this.balls.instanceMatrix.needsUpdate = this.rods.instanceMatrix.needsUpdate = true;
    this.spot.intensity = 240 + this.flash * 220;
    this.floor.material.uniforms.uFlash.value = this.flash;

    // Camera: a slow orbit that ends nose to nose with the middle sphere, and goes in.
    const d = cradleView(p, time, this.ctx, cam.position, this.a);
    const go = ss(0.8, 0.985, p);
    if (go > 0) {
      const g = go * go;
      this.b.set(0, 1, lerp(d, 0.53, 1 - Math.pow(1 - g, 2.2)));
      cam.position.lerp(this.b, ss(0, 0.45, go));
      this.a.lerp(this.c.set(0, 1, 0), ss(0, 0.4, go));
    }
    cam.lookAt(this.a);

    this.ballMat.uniforms.uFlash.value = this.flash;
    this.air.update(cam, dt, time);
    if (!this.baked) this.bake(renderer);
  }

  /** The room as the spheres see it: panels and frame. Nothing in it moves, so once is enough. */
  private bake(renderer: WebGLRenderer) {
    this.baked = true;
    const hide = [this.balls, this.rods, this.floor, ...this.air.things];
    hide.forEach((o) => (o.visible = false));
    this.scene.background = this.scene.environment;
    renderer.autoClear = true;
    this.cube.update(renderer, this.scene);
    renderer.autoClear = false;
    this.scene.background = null;
    hide.forEach((o) => (o.visible = true));
  }

  lens(out: Vector3) {
    const cam = this.camera;
    const i = 2;
    this.a.set(Math.sin(this.sim.theta[i]) * 4, PIVOT - Math.cos(this.sim.theta[i]) * 4, 0);
    const d = this.a.distanceTo(cam.position);
    this.b.copy(this.a).project(cam);
    const r = 0.5;
    // Silhouette of a sphere: tan(asin(r/d))
    const t = d > r * 1.02 ? r / Math.sqrt(d * d - r * r) : 6;
    out.set(this.b.x, this.b.y, t / Math.tan((cam.fov * Math.PI) / 360));
  }

  prerender() {
    const { renderer } = this.ctx;
    this.size.copy(this.ctx.size);
    if (this.mirror.target.width !== Math.round(this.size.x * this.mirror.scale)) this.mirror.setSize(this.size.x, this.size.y);
    renderer.setClearColor(0, 1);
    this.mirror.render(renderer, this.scene, this.camera, [this.floor]);
  }

  dispose() {
    this.mirror.dispose();
    this.cube.renderTarget.dispose();
  }
}
