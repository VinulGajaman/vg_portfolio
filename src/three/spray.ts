/** Water droplets and splinters: ballistic (g = 9.81). Each drop that lands leaves its own ring. */
import { AdditiveBlending, BufferAttribute, BufferGeometry, DynamicDrawUsage, Points, ShaderMaterial, Vector3, type Scene } from "three";
import type { Ctx } from "./types";
import type { Ripples } from "./ripples";

export class Spray {
  readonly points: Points<BufferGeometry, ShaderMaterial>;
  surface = 0;
  private p: Float32Array;
  private v: Float32Array;
  private life: Uint8Array;
  private next = 0;

  /** `size`: droplet diameter in metres. */
  constructor(private ctx: Ctx, scene: Scene, private ripples: Ripples, private rand: () => number, size: number, private ring: [number, number], private oz = 0) {
    const n = ctx.tier === "low" ? 260 : 700;
    this.p = new Float32Array(n * 3).fill(-50);
    this.v = new Float32Array(n * 3);
    this.life = new Uint8Array(n);
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(this.p, 3).setUsage(DynamicDrawUsage));
    this.points = new Points(
      g,
      new ShaderMaterial({
        transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uPx: { value: 1 }, uSize: { value: size }, uTint: { value: new Vector3(1, 0.6, 0.38) } },
        vertexShader: "uniform float uPx,uSize; void main(){ vec4 v=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*v; gl_PointSize=clamp(uPx*uSize/-v.z,1.,14.); }",
        fragmentShader: "uniform vec3 uTint; void main(){ vec2 d=gl_PointCoord-.5; float r=dot(d,d); if(r>.25) discard; float s=exp(-dot(d-vec2(-.12,-.14),d-vec2(-.12,-.14))*40.); gl_FragColor=vec4(vec3(.10,.09,.09)+uTint*s,1.-r*3.); }",
      }),
    );
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number) {
    const i = this.next;
    this.next = (i + 1) % this.life.length;
    this.p.set([x, y, z], i * 3);
    this.v.set([vx, vy, vz], i * 3);
    this.life[i] = 1;
  }

  /** Crown of a body of `size` metres hitting the surface with `v` m/s. */
  splash(x: number, z: number, v: number, size: number, count = 1) {
    const n = Math.min(this.ctx.tier === "low" ? 14 : 34, Math.round(v * size * 7 * count));
    for (let k = 0; k < n; k++) {
      const a = this.rand() * Math.PI * 2;
      const r = size * (0.35 + this.rand() * 0.3);
      const out = v * (0.1 + this.rand() * 0.25);
      this.emit(x + Math.cos(a) * r, this.surface + 0.02, z + Math.sin(a) * r, Math.cos(a) * out, v * (0.25 + this.rand() * 0.6), Math.sin(a) * out);
    }
  }

  step(dt: number) {
    const { p, v, life } = this;
    for (let i = 0; i < life.length; i++) {
      if (!life[i]) continue;
      v[i * 3 + 1] -= 9.81 * dt;
      for (let k = 0; k < 3; k++) p[i * 3 + k] += v[i * 3 + k] * dt;
      if (p[i * 3 + 1] < this.surface) {
        if (i % 3 === 0) this.ripples.drop(p[i * 3], p[i * 3 + 2] - this.oz, this.ring[0], this.ring[1]);
        p[i * 3 + 1] = -50;
        life[i] = 0;
      }
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.material.uniforms.uPx.value = this.ctx.renderer.domElement.height;
  }

  dispose() {
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}
