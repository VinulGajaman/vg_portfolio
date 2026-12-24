/** A vault for the work: the wheel turns, twelve bolts retract, the door swings, and every project is a gate of liquid metal. */
import {
  CanvasTexture, CircleGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera, PointLight, Quaternion,
  Scene, TorusGeometry, Vector3, type IUniform, type Material, type Object3D,
} from "three";
import { sound } from "../sound";
import type { Chapter, Ctx } from "../types";
import { Ripples } from "../ripples";
import { displayFont, studio } from "../env";
import { Air } from "../air";
import { clamp, damp, lerp, ss } from "../util";

const R = 2.35;
export const GATES = [-9, -20, -31];

function numeral(text: string) {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const x = c.getContext("2d")!;
  x.fillStyle = "#000";
  x.fillRect(0, 0, 512, 512);
  x.filter = "blur(5px)";
  x.fillStyle = "#fff";
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.font = `700 250px ${displayFont()}`;
  x.fillText(text, 256, 268);
  return new CanvasTexture(c);
}

export class Vault implements Chapter {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(40, 1, 0.05, 120);
  readonly fov = 40;
  private door = new Group();
  private wheel = new Group();
  private bolts: InstancedMesh[] = [];
  private ripples: Ripples;
  private gates: { mesh: Mesh; u: Record<string, IUniform>; light: PointLight }[] = [];
  private angle = 0;
  private spin = 0;
  private spinV = 0;
  private angV = 0;
  private slide = 0;
  private clack = -1;
  private m = new Matrix4();
  private q = new Quaternion();
  private z = new Vector3(0, 0, 1);
  private a = new Vector3();
  private b = new Vector3();
  private last = new Vector3();
  private amb = 0;
  private lamp = new PointLight(0xffc79c, 85, 32, 1.6);
  private glow = new PointLight(0xff5a18, 0, 20, 1.5);

  private air: Air;

  constructor(private ctx: Ctx, model: Object3D, materials: Record<string, Material>, titles: string[]) {
    const { scene } = this;
    const low = ctx.tier === "low";
    this.air = new Air(ctx, scene, 0.022);
    scene.environment = studio(ctx.renderer, 0x3a190c, [
      { at: [6, 10, 16], size: [20, 10], color: 0x5b5450, power: 1.3 },
      { at: [-14, 6, -12], size: [18, 14], color: 0x3a4650, power: 1.2 },
      { at: [0, -16, 8], size: [24, 10], color: 0x5a2a14, power: 1 },
      { at: [-10, 12, 12], size: [12, 5], color: 0xfff1e6, power: 9 },
      { at: [16, 2, 8], size: [2, 16], color: 0xff6a26, power: 10 },
      { at: [-16, -2, 4], size: [1.6, 16], color: 0x9fc3dc, power: 7 },
      { at: [0, 16, -8], size: [3, 20], color: 0xffd2b0, power: 7 },
      { at: [0, -14, -2], size: [14, 2], color: 0xff5a18, power: 4 },
    ]);
    const parts = (name: string) => {
      const out: Mesh[] = [];
      model.getObjectByName(name)!.traverse((o) => (o as Mesh).isMesh && out.push(o as Mesh));
      return out;
    };
    const mat = (m: Mesh) => materials[(m.material as Material).name];
    parts("wall").forEach((m) => scene.add(new Mesh(m.geometry, mat(m))));
    // Hinge on the left edge of the door
    const inner = new Group();
    inner.position.set(2.95, 0, 0);
    this.door.position.set(-2.95, 0, 0);
    this.door.add(inner);
    parts("door").forEach((m) => inner.add(new Mesh(m.geometry, mat(m))));
    parts("wheel").forEach((m) => this.wheel.add(new Mesh(m.geometry, mat(m))));
    this.wheel.position.z = 0.62;
    inner.add(this.wheel);
    parts("bolt").forEach((m) => {
      const im = new InstancedMesh(m.geometry, mat(m), 12);
      im.frustumCulled = false;
      inner.add(im);
      this.bolts.push(im);
    });
    scene.add(this.door);
    const ribs = 20;
    parts("rib").forEach((m) => {
      const im = new InstancedMesh(m.geometry, mat(m), ribs);
      for (let i = 0; i < ribs; i++) im.setMatrixAt(i, this.m.makeTranslation(0, 0, -1.4 - i * 2));
      im.computeBoundingSphere();
      scene.add(im);
    });
    this.lamp.position.set(2, 3.5, 7);
    this.glow.position.set(0, 0, -3);
    // Ember light from below on the face of the wall: the door never stands in the dark.
    const fill = new PointLight(0xff7a38, 130, 60, 1.3);
    fill.position.set(-9, -6, 16);
    scene.add(this.lamp, this.glow, fill);

    this.ripples = new Ripples(low ? 128 : 192, R * 2, 1.5, 1.1);
    const geo = new CircleGeometry(R, low ? 64 : 96);
    const ring = new TorusGeometry(R + 0.06, 0.1, 20, 96);
    titles.forEach((t, i) => {
      const u: Record<string, IUniform> = { tRip: { value: null }, tNum: { value: numeral(t) }, uHole: { value: 0 }, uTime: { value: 0 }, uLive: { value: 0 }, uPx: { value: 1 / (low ? 128 : 192) } };
      const mm = new MeshStandardMaterial({ color: 0xbfb9b4, metalness: 1, roughness: 0.07, side: 2, envMapIntensity: 1.9 });
      mm.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, u);
        s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vP;").replace("#include <project_vertex>", "#include <project_vertex>\nvP=position.xy;");
        s.fragmentShader = s.fragmentShader
          .replace("#include <common>", "#include <common>\nvarying vec2 vP; uniform sampler2D tRip,tNum; uniform float uHole,uTime,uLive,uPx;")
          .replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>
            float rr=length(vP); float ang=atan(vP.y,vP.x); float hole=uHole*(1.+.05*sin(ang*5.+uTime*3.)+.03*sin(ang*9.-uTime*4.)); if(rr<hole) discard;`)
          .replace("#include <normal_fragment_maps>", `vec2 ru=vP/${(R * 2).toFixed(2)}+.5; vec2 g=vec2(0.);
            float sw=uTime*.5; g+=vec2(cos(vP.x*2.1+sw)+.5*cos(vP.y*3.7-sw*1.3+vP.x),cos(vP.y*2.4-sw*.9)+.5*cos(vP.x*3.1+sw*1.7))*.050;
            if(uLive>.5) g+=vec2(texture2D(tRip,ru+vec2(uPx,0.)).x-texture2D(tRip,ru-vec2(uPx,0.)).x,texture2D(tRip,ru+vec2(0.,uPx)).x-texture2D(tRip,ru-vec2(0.,uPx)).x)/(2.*uPx*${(R * 2).toFixed(2)});
            vec2 nu=vP/3.6+.5; float e=.006; float inb=step(0.,nu.x)*step(nu.x,1.)*step(0.,nu.y)*step(nu.y,1.);
            vec2 ng=vec2(texture2D(tNum,nu+vec2(e,0.)).r-texture2D(tNum,nu-vec2(e,0.)).r,texture2D(tNum,nu+vec2(0.,e)).r-texture2D(tNum,nu-vec2(0.,e)).r)*inb; g-=ng*1.1;
            float lip=exp(-max(0.,rr-hole)*7.)*step(.001,uHole); g+=normalize(vP+1e-4)*lip*1.7;
            normal=normalize((viewMatrix*vec4(normalize(vec3(-g,1.)),0.)).xyz);`)
          .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(1.,.27,.03)*exp(-max(0.,rr-uHole)*9.)*step(.001,uHole)*1.6;");
        sound(s);
      };
      const mesh = new Mesh(geo, mm);
      mesh.position.z = GATES[i];
      const rim = new Mesh(ring, materials.steel);
      rim.position.z = GATES[i];
      const light = new PointLight(0xff7434, 0, 12, 1.5);
      light.position.set(0, 1.4, GATES[i] + 2.2);
      scene.add(mesh, rim, light);
      this.gates.push({ mesh, u, light });
    });
  }

  enter(p: number) {
    this.angle = ss(0.24, 0.36, p) * 1.95;
    this.spinV = this.angV = 0;
    this.slide = ss(0.2, 0.27, p);
  }

  update(p: number, dt: number, time: number) {
    const cam = this.camera;
    const { pointer, portrait } = this.ctx;
    // Lock: the wheel drives the bolts, and the bolts must be clear before the door can move.
    const wantSpin = ss(0.13, 0.25, p) * Math.PI * 3;
    this.spinV += ((wantSpin - this.spin) * 26 - this.spinV * 9) * dt;
    this.spin += this.spinV * dt;
    const slide = clamp((this.spin / (Math.PI * 3) - 0.35) / 0.6);
    this.slide = slide;
    const out = Math.floor(slide * 1.999);
    if (out !== this.clack) {
      if (this.clack >= 0) this.ctx.emit("bolt", 1);
      this.clack = out;
    }
    const free = slide > 0.97 || this.angle > 0.03;
    const wantAng = free ? ss(0.24, 0.37, p) * 1.95 : 0;
    // Eleven tonnes on a hinge: slow to start, slow to stop.
    this.angV += ((wantAng - this.angle) * 7 - this.angV * 5) * dt;
    this.angle = Math.max(0, this.angle + this.angV * dt);
    this.door.rotation.y = -this.angle;
    this.wheel.rotation.z = -this.spin;
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      const r = lerp(2.16, 1.78, slide);
      this.q.setFromAxisAngle(this.z, a);
      this.m.compose(this.a.set(Math.cos(a) * r, Math.sin(a) * r, -0.18), this.q, this.b.set(1, 1, 1));
      this.bolts.forEach((b) => b.setMatrixAt(i, this.m));
    }
    this.bolts.forEach((b) => (b.instanceMatrix.needsUpdate = true));
    this.glow.intensity = 8 + this.angle * 45;

    // Camera: hold before each gate, then pass through it.
    const back = 7.4 + portrait * 3.4;
    const start = 0.36;
    const seg = (0.875 - start) / 3;
    const k = clamp((p - start) / seg, 0, 2.999);
    const i = Math.floor(k);
    const f = k - i;
    const zHold = GATES[i] + back;
    const zPrev = i === 0 ? lerp(13 + portrait * 6, 8.5 + portrait * 5, ss(0.05, 0.3, p)) : GATES[i - 1] + back;
    let z = p < start ? zPrev : lerp(zPrev, zHold, ss(0, 0.36, f));
    if (i === 2) z = lerp(z, GATES[2] + 4.2, ss(0.6, 1, f));
    const outside = ss(6, 12, z);
    cam.position.set(lerp(pointer.x * 0.35, 3.2 + pointer.x * 0.6, outside), lerp(pointer.y * 0.25, 0.9 + pointer.y * 0.3, outside), z);
    cam.lookAt(lerp(pointer.x * 0.2, 0, outside), 0, z - lerp(6, z + 0.001, outside));
    cam.rotateZ(Math.sin(time * 0.3) * 0.008 * (1 - outside));

    this.air.update(cam, dt, time);

    // Gates open around the camera, close again behind it.
    let live = -1;
    let bd = 1e9;
    this.gates.forEach((g, j) => {
      const d = z - GATES[j];
      const want = d < 3 && d > -3 && !(j === 2 && d > 2.9) ? R * 0.96 * ss(3, 1.1, Math.abs(d)) : 0;
      const was = g.u.uHole.value;
      g.u.uHole.value = damp(was, want, 14, dt);
      if (was < 0.05 && g.u.uHole.value >= 0.05) this.ctx.emit("gate", 1);
      g.u.uTime.value = time + j * 7;
      g.u.uLive.value = 0;
      g.light.intensity = 34 * ss(13, 6, Math.abs(d - 3));
      if (d > -1 && d < bd) [bd, live] = [d, j];
      g.mesh.visible = d > -14 && d < 30;
    });
    if (live >= 0) {
      const g = this.gates[live];
      // Pointer pushes into the metal
      this.a.set(pointer.x, pointer.y, 0.5).applyMatrix4(cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert());
      this.a.applyQuaternion(cam.quaternion).normalize();
      const t = (GATES[live] - cam.position.z) / this.a.z;
      const x = cam.position.x + this.a.x * t;
      const y = cam.position.y + this.a.y * t;
      const mv = Math.hypot(x - this.last.x, y - this.last.y);
      if (t > 0 && Math.hypot(x, y) < R && mv > 0.05) this.ripples.drop(x, y, 0.3, Math.min(0.05, mv * 0.07));
      this.last.set(x, y, 0);
      this.amb += dt;
      if (this.amb > 1.7) {
        this.amb = 0;
        this.ripples.drop(Math.sin(time * 3.1) * 1.3, Math.cos(time * 2.3) * 1.3, 0.26, 0.022);
      }
      this.ripples.step(this.ctx, dt);
      g.u.tRip.value = this.ripples.texture;
      g.u.uLive.value = 1;
    }
  }

  dispose() {
    this.ripples.dispose();
  }
}
