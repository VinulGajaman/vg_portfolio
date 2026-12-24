/** Circuit city: a routed board seen from above, then from street level along the signal highway. */
import {
  BoxGeometry, CatmullRomCurve3, DirectionalLight, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PerspectiveCamera, PlaneGeometry, PointLight, Quaternion, Scene, Vector3, type Material, type Object3D,
} from "three";
import { sound } from "../sound";
import type { Chapter, Ctx } from "../types";
import { studio } from "../env";
import { Air } from "../air";
import { clamp, lerp, ss } from "../util";
import layout from "../pcb.json";

type Part = [string, number, number, number, number];
const UP = new Vector3(0, 1, 0);

export class Board implements Chapter {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(42, 1, 0.1, 160);
  readonly fov = 42;
  private u = { uTime: { value: 0 }, uAct: { value: new Float32Array(5) }, uChip: { value: [] as Vector3[] }, uPulse: { value: 0.2 } };
  private curve: CatmullRomCurve3;
  private stops: number[] = [];
  private lids: Mesh[] = [];
  private light = new PointLight(0xff7a2e, 0, 14, 1.6);
  private inner = new PointLight(0xff5a14, 0, 9, 1.5);
  private a = new Vector3();
  private b = new Vector3();
  private c = new Vector3();
  private qa = new Quaternion();
  private qb = new Quaternion();
  private m = new Matrix4();
  private phase = 0;
  private floor = 1.02;

  private air: Air;

  constructor(private ctx: Ctx, model: Object3D, materials: Record<string, Material>) {
    const { scene } = this;
    const { W, H } = layout;
    const comps = layout.comps as unknown as Part[];
    this.air = new Air(ctx, scene, 0.02);
    scene.environment = studio(ctx.renderer, 0x2a140b, [
      { at: [0, 22, -4], size: [30, 7], color: 0xffd9c0, power: 4 },
      { at: [-18, 8, 6], size: [4, 16], color: 0x8fb4cc, power: 4 },
      { at: [14, 6, -16], size: [18, 3], color: 0xff6a24, power: 7 },
    ]);
    const key = new DirectionalLight(0xbfd0e6, 2.4);
    key.position.set(-8, 14, 6);
    scene.add(key, this.light, this.inner);

    const main = comps.filter((c) => c[0] === "main");
    this.u.uChip.value = main.map((c) => new Vector3(c[1], c[3] / 2, -c[2]));

    const t = ctx.textures;
    const board = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0, aoMap: t.pcb_ao, aoMapIntensity: 1 });
    board.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u, { tMask: { value: t.pcb_mask }, tGlow: { value: t.pcb_glow } });
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vB; varying vec3 vWp;").replace("#include <project_vertex>", "#include <project_vertex>\nvB=uv; vWp=(modelMatrix*vec4(position,1.)).xyz;");
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec2 vB; varying vec3 vWp; uniform sampler2D tMask,tGlow; uniform float uTime,uPulse; uniform float uAct[5]; uniform vec3 uChip[5];")
        .replace("#include <map_fragment>", `vec3 k=texture2D(tMask,vB).rgb; float cu=smoothstep(.3,.7,k.r)*(1.-smoothstep(.3,.7,k.g)), au=smoothstep(.35,.65,k.g), silk=smoothstep(.35,.7,k.b)*(1.-au);
          float weave=.5+.5*sin(vWp.x*42.)*sin(vWp.z*42.);
          diffuseColor.rgb=mix(vec3(.0065,.0095,.0105)*(.85+.3*weave),vec3(.018,.022,.022),cu); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.95,.62,.28),au); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42),silk);`)
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor=mix(mix(.46,.34,cu),.26,au); roughnessFactor=mix(roughnessFactor,.8,silk);")
        .replace("#include <metalnessmap_fragment>", "float metalnessFactor=au;")
        .replace("#include <normal_fragment_maps>", `vec2 tx=vec2(1.)/vec2(textureSize(tMask,0)); float lod=length(fwidth(vB))*float(textureSize(tMask,0).x); float hs=1./(1.+lod*lod*.4);
          vec2 kr=texture2D(tMask,vB+vec2(tx.x,0.)).rg-texture2D(tMask,vB-vec2(tx.x,0.)).rg, ku=texture2D(tMask,vB+vec2(0.,tx.y)).rg-texture2D(tMask,vB-vec2(0.,tx.y)).rg;
          vec3 nw=normalize(vec3(-(kr.x+kr.y)*.55*hs,1.,(ku.x+ku.y)*.55*hs)); normal=normalize((viewMatrix*vec4(nw,0.)).xyz);`)
        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
          vec3 gl=texture2D(tGlow,vB).rgb; float hw=smoothstep(.55,.9,gl.r), net=smoothstep(.55,.9,gl.b)*(1.-hw);
          float run=fract(gl.g*9.-uTime*.55); float head=pow(run,14.)+.25*pow(run,3.);
          float nr=fract(gl.g*1.-uTime*.35); float nh=pow(nr,30.);
          float act=0.; float rim=0.; for(int i=0;i<5;i++){ vec2 d=abs(vWp.xz-uChip[i].xz)-uChip[i].y; float q=length(max(d,0.)); act+=uAct[i]*exp(-q*.55); rim+=uAct[i]*exp(-q*3.2); }
          totalEmissiveRadiance+=vec3(1.,.30,.045)*(hw*(.10+head*4.2*(.5+uPulse))+net*(nh*2.2+act*.55)+rim*.55);`);
      sound(s);
    };
    const plane = new Mesh(new PlaneGeometry(W, H).rotateX(-Math.PI / 2), board);
    scene.add(plane);
    const slab = new Mesh(new BoxGeometry(W, 0.5, H), new MeshStandardMaterial({ color: 0x0a0f0e, roughness: 0.6 }));
    slab.position.y = -0.26;
    scene.add(slab);

    // Parts: one instanced draw per shape and material
    const groups = new Map<string, Part[]>();
    comps.forEach((c) => groups.set(c[0], [...(groups.get(c[0]) ?? []), c]));
    model.updateMatrixWorld(true);
    for (const [type, list] of groups) {
      const node = model.getObjectByName(type);
      node?.traverse((o) => {
        const me = o as Mesh;
        if (!me.isMesh) return;
        const im = new InstancedMesh(me.geometry, materials[(me.material as Material).name] ?? materials.epoxy, list.length);
        list.forEach((c, i) => {
          const s = type === "main" ? c[3] / 5 : 1;
          this.m.compose(this.a.set(c[1], 0, -c[2]), this.qa.setFromAxisAngle(UP, c[4] ? Math.PI / 2 : 0), this.b.set(s, s, s));
          im.setMatrixAt(i, this.m);
        });
        im.computeBoundingSphere();
        scene.add(im);
      });
    }

    // The last chip opens: two halves of its lid slide apart over a lit shaft.
    const u5 = main[4];
    const s = u5[3] * 0.74;
    const top = 0.78 * (u5[3] / 5) + 0.115;
    const pit = new Mesh(new PlaneGeometry(s * 0.92, s * 0.92).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: 0x000000 }));
    pit.position.set(u5[1], top + 0.02, -u5[2]);
    scene.add(pit);
    for (const k of [-1, 1]) {
      const l = new Mesh(new BoxGeometry(s / 2, 0.1, s), materials.dark);
      l.position.set(u5[1] + (k * s) / 4, top + 0.06, -u5[2]);
      l.userData = { x: l.position.x, k, w: s / 2 };
      scene.add(l);
      this.lids.push(l);
    }
    this.inner.position.set(u5[1], top + 0.5, -u5[2]);
    // The dive ends just above the opening: closer, and the near plane cuts through it to the lit chip below.
    this.floor = Math.max(1.02, top + 0.02 + this.camera.near * 1.8);

    this.curve = new CatmullRomCurve3(layout.hw.map(([x, y]) => new Vector3(x, 0, -y)), false, "centripetal");
    this.curve.arcLengthDivisions = 400;
    // Where along the highway each chip sits
    const pts = this.curve.getSpacedPoints(600);
    this.stops = this.u.uChip.value.map((c) => {
      let best = 0;
      let bd = 1e9;
      pts.forEach((q, i) => {
        const d = Math.hypot(q.x - c.x, q.z - c.z);
        if (d < bd) [bd, best] = [d, i];
      });
      return best / 600;
    });
  }

  update(p: number, dt: number, time: number) {
    const cam = this.camera;
    const { pointer, portrait } = this.ctx;
    this.u.uTime.value = time;
    this.u.uPulse.value = lerp(this.u.uPulse.value, 0.25 + clamp(Math.hypot(pointer.vx, pointer.vy) * 0.25), 1 - Math.exp(-3 * dt));
    // Section = 1 heading beat + 5 disciplines. Handover in ends at .125, out starts at .875.
    const from = 0.27;
    const each = (0.875 - from) / 5;
    const k = (p - from) / each; // 0..5
    const i = clamp(Math.floor(k), 0, 4);
    const f = clamp(k - i);
    // Dwell at each chip, travel between them.
    const e = ss(0.62, 1, f);
    const s0 = this.stops[i];
    const s1 = this.stops[Math.min(4, i + 1)];
    const s = i < 4 ? lerp(s0, s1, e) : s0;
    const chip = this.curve.getPointAt(clamp(s), this.a);
    const tan = this.curve.getTangentAt(clamp(s - 0.03 < 0 ? 0 : s - 0.03), this.b);
    // Street level: behind the target, low between the parts
    this.phase = s * 9 + time * 0.05;
    const back = 7.8 + portrait * 3.2;
    const side = Math.sin(this.phase) * 2.6;
    const low = this.c.set(chip.x - tan.x * back - tan.z * side + pointer.x * 0.5, 3.0 + portrait * 1.6 - Math.sin(Math.PI * e) * 0.9 + pointer.y * 0.3, chip.z - tan.z * back + tan.x * side);
    cam.position.copy(low);
    cam.lookAt(chip.x, 0.35, chip.z);
    this.qa.copy(cam.quaternion);
    // Bird's eye first, then the dive.
    const drop = ss(0.12, from + each * 0.2, p);
    if (drop < 1) {
      const y = 36 + portrait * 16;
      cam.position.set(-2 + pointer.x, y - p * 40, 7);
      cam.lookAt(-2, 0, -1);
      this.qb.copy(cam.quaternion);
      const h = Math.pow(1 - drop, 1.4);
      cam.position.lerpVectors(low, cam.position, h);
      cam.quaternion.copy(this.qa).slerp(this.qb, h);
    }
    // Into the last chip
    const dive = ss(0.84, 0.985, p);
    const open = ss(0.82, 0.92, p);
    this.lids.forEach((l) => (l.position.x = l.userData.x + l.userData.k * open * l.userData.w * 1.02));
    this.inner.intensity = open * 60;
    if (dive > 0) {
      const u = this.u.uChip.value[4];
      this.qa.copy(cam.quaternion);
      const over = ss(0, 0.65, dive);
      this.c.copy(cam.position);
      cam.position.set(u.x, lerp(7, this.floor, ss(0.35, 1, dive)), u.z + 0.4);
      cam.lookAt(u.x, 0, u.z - 0.01);
      this.qb.copy(cam.quaternion);
      cam.position.lerpVectors(this.c, cam.position, over);
      cam.quaternion.copy(this.qa).slerp(this.qb, over);
    }
    const act = this.u.uAct.value;
    for (let j = 0; j < 5; j++) {
      const on = p < from - 0.02 ? 0.12 : j === i ? 1 : j < i ? 0.35 : f > 0.75 && j === i + 1 ? 0.6 : 0.05;
      act[j] = lerp(act[j], on, 1 - Math.exp(-4 * dt));
    }
    this.light.position.set(chip.x, 2.4, chip.z);
    this.light.intensity = 26 * drop;
    // The glow stands behind the chip, a little to the right of the copy.
    this.air.to.set(0.22, 0, -1).applyQuaternion(cam.quaternion).setY(0.1);
    this.air.update(cam, dt, time, drop);
  }
}
