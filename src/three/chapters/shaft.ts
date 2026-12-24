/** The flooded shaft: one gimballed ring per period, rising with the bubbles from 2020 to now. */
import {
  AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, CanvasTexture, CylinderGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera,
  PlaneGeometry, PointLight, Points, Scene, ShaderMaterial, type Material, type Object3D,
} from "three";
import type { Chapter, Ctx } from "../types";
import { displayFont, studio } from "../env";
import { NOISE } from "../glsl";
import { Air } from "../air";
import { damp, lerp, rng, ss } from "../util";

const GAP = 13;

function year(text: string) {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 384;
  const x = c.getContext("2d")!;
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.font = `700 330px ${displayFont()}`;
  x.fillStyle = "#fff";
  x.fillText(text, 512, 208);
  return new CanvasTexture(c);
}

export class Shaft implements Chapter {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(42, 1, 0.1, 160);
  readonly fov = 42;
  private u = { uTime: { value: 0 }, uTop: { value: 60 }, uY: { value: 0 } };
  private rings: { outer: Group; inner: Group; vx: number; vz: number; light: PointLight; label: Mesh<PlaneGeometry, MeshBasicMaterial> }[] = [];
  private y = 0;

  private air: Air;

  constructor(private ctx: Ctx, model: Object3D, materials: Record<string, Material>, years: string[]) {
    const { scene } = this;
    const low = ctx.tier === "low";
    this.u.uTop.value = years.length * GAP + 4;
    this.air = new Air(ctx, scene, 0.03, false);
    scene.environment = studio(ctx.renderer, 0x2c140a, [
      { at: [0, 20, 0], size: [16, 16], color: 0xffc49a, power: 6 },
      { at: [-16, 0, 6], size: [2, 18], color: 0x86b6d0, power: 6 },
      { at: [15, -3, 8], size: [2, 14], color: 0xff6420, power: 9 },
    ]);
    // Shaft wall: concrete rings, wet, lit from above
    const wall = new Mesh(
      new CylinderGeometry(13, 13, 110, 64, 1, true),
      new ShaderMaterial({
        side: BackSide, uniforms: this.u,
        vertexShader: "varying vec3 w; void main(){ w=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }",
        fragmentShader: `varying vec3 w; uniform float uTime,uTop,uY; ${NOISE}
        float cau(vec2 p){ return pow(1.-abs(vn(p+uTime*.2)*2.-1.),6.)+pow(1.-abs(vn(p*1.7-uTime*.24)*2.-1.),6.); }
        void main(){ float a=atan(w.z,w.x)*13.; vec2 p=vec2(a,w.y); float n=fbm(p*.5), f=fbm(p*2.6);
          float ring=smoothstep(.06,.0,abs(fract(w.y/3.25)-.5)*3.25-.02); float seam=smoothstep(.05,0.,abs(fract(a/6.8)-.5)*6.8-.015);
          vec3 c=vec3(.050,.042,.036)*(.45+.8*n)*(.7+.6*f); c*=1.-.75*max(ring,seam*.7);
          float depth=clamp((uTop-w.y)/46.,0.,1.); vec3 lit=mix(vec3(1.7,1.05,.72),vec3(.62,.30,.16),smoothstep(0.,.75,depth));
          c*=lit*3.4; c+=vec3(1.,.55,.3)*cau(p*.55)*.05*exp(-depth*3.4);
          // service lamps
          vec2 g=vec2(fract(a/13.6)-.5,fract(w.y/6.5)-.5)*vec2(13.6,6.5); float lamp=exp(-max(abs(g.x)-.7,0.)*9.-abs(g.y)*13.); c+=vec3(1.,.32,.06)*lamp*1.5+vec3(1.,.3,.06)*exp(-length(g*vec2(.6,1.))*1.5)*.10;
          float d=length(cameraPosition-w); float up=smoothstep(-9.,16.,w.y-cameraPosition.y); c=mix(vec3(.115,.0175,.002)*(.55+2.1*up*up)*(.75+.5*n),c,exp(-d*.045)); gl_FragColor=vec4(c,1.); }`,
      }),
    );
    wall.position.y = 38;
    scene.add(wall);
    // The surface, seen from below
    const top = new Mesh(
      new PlaneGeometry(40, 40).rotateX(Math.PI / 2),
      new ShaderMaterial({
        uniforms: this.u, vertexShader: "varying vec3 w; void main(){ w=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }",
        fragmentShader: `varying vec3 w; uniform float uTime; ${NOISE} void main(){ float d=length(w-cameraPosition); float n=fbm(w.xz*.5+uTime*.14); float s=pow(1.-abs(vn(w.xz*.9+n*2.+uTime*.3)*2.-1.),4.); vec3 c=vec3(1.1,.58,.32)*(.14+n*.45+s*.42); gl_FragColor=vec4(mix(vec3(.30,.06,.010),c,exp(-d*.034)),1.); }`,
      }),
    );
    top.position.y = this.u.uTop.value;
    scene.add(top);

    const src: Mesh[] = [];
    model.traverse((o) => (o as Mesh).isMesh && src.push(o as Mesh));
    years.forEach((t, i) => {
      const outer = new Group();
      const inner = new Group();
      src.forEach((m) => {
        const mt = materials[(m.material as Material).name];
        outer.add(new Mesh(m.geometry, mt));
        const n = new Mesh(m.geometry, mt);
        n.scale.setScalar(0.74);
        inner.add(n);
      });
      outer.position.y = i * GAP;
      outer.add(inner);
      const label = new Mesh(new PlaneGeometry(5.2, 1.95), new MeshBasicMaterial({ map: year(t), transparent: true, depthWrite: false, fog: false, side: 2 }));
      label.position.y = i * GAP;
      const light = new PointLight(0xff7a3a, 0, 16, 1.4);
      light.position.set(0, i * GAP, 0);
      scene.add(outer, label, light);
      this.rings.push({ outer, inner, vx: 0, vz: 0, light, label });
    });

    // Bubbles: small ones rise straight, larger ones zigzag; speeds follow real terminal velocities (≈0.25–0.35 m/s, scaled ×5).
    const N = low ? 300 : 900;
    const r = rng(3);
    const p = new Float32Array(N * 3);
    const s = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) {
      const a = r() * 6.283;
      const d = i % 3 ? 0.6 + r() * 11 : r() * 1.6;
      p.set([Math.cos(a) * d, r() * 60, Math.sin(a) * d], i * 3);
      s.set([0.35 + r() * r() * 1.3, r() * 6.28], i * 2);
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(p, 3));
    g.setAttribute("aS", new BufferAttribute(s, 2));
    const b = new Points(
      g,
      new ShaderMaterial({
        transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { ...this.u, uPx: { value: 1000 } },
        vertexShader: "attribute vec2 aS; uniform float uTime,uTop,uY,uPx; varying float a; void main(){ vec3 p=position; float v=1.25+.5*aS.x; p.y=uY-26.+mod(p.y+uTime*v-uY+26.,52.); p.x+=sin(uTime*3.*(1.4-aS.x*.5)+aS.y)*.12*aS.x; p.z+=cos(uTime*2.6+aS.y)*.12*aS.x; vec4 q=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*q; float d=-q.z; gl_PointSize=clamp(uPx*.085*aS.x/d,1.,34.); a=smoothstep(.6,2.5,d)*exp(-d*.05)*step(p.y,uTop); }",
        fragmentShader: "varying float a; void main(){ vec2 d=gl_PointCoord*2.-1.; float r=length(d); if(r>1.) discard; float rim=smoothstep(.55,.98,r)*smoothstep(1.,.93,r); float hi=exp(-dot(d-vec2(-.35,-.42),d-vec2(-.35,-.42))*22.); float lo=exp(-dot(d-vec2(.4,.45),d-vec2(.4,.45))*14.)*.4; gl_FragColor=vec4((vec3(.32,.36,.37)*rim+vec3(1.3,.85,.6)*hi+vec3(1.,.4,.12)*lo)*a,1.); }",
      }),
    );
    b.frustumCulled = false;
    scene.add(b);
    this.bub = b.material as ShaderMaterial;
  }
  private bub: ShaderMaterial;

  update(p: number, dt: number, time: number) {
    const cam = this.camera;
    const { pointer, portrait } = this.ctx;
    this.u.uTime.value = time;
    this.bub.uniforms.uPx.value = this.ctx.size.y;
    const n = this.rings.length;
    // Handover in ends at 1/6, out starts at 5/6. Dwell at each ring.
    const k = Math.min(n - 0.001, Math.max(0, ((p - 1 / 6) / (4 / 6)) * n));
    const i = Math.floor(k);
    const e = i < n - 1 ? ss(0.66, 1, k - i) : 0;
    let y = (i + e) * GAP;
    y = lerp(-7, y, ss(0, 0.16, p));
    y = lerp(y, this.u.uTop.value - 1.2, ss(0.82, 1, p));
    this.y = this.u.uY.value = y;
    const a = p * 4.4 + time * 0.03 + pointer.x * 0.12;
    const d = 8.6 + portrait * 4;
    cam.position.set(Math.sin(a) * d, y - 1.9 + pointer.y * 0.35 + Math.sin(time * 0.5) * 0.12, Math.cos(a) * d);
    cam.lookAt(0, y + 0.3 + ss(0.82, 1, p) * 7, 0);
    this.air.update(cam, dt, time);
    this.rings.forEach((r, j) => {
      const near = ss(9, 1, Math.abs(j * GAP - y));
      // Gimbal: damped oscillator, nudged by the pointer and by the camera passing.
      const tx = pointer.y * 0.3 * near + Math.sin(time * 0.4 + j) * 0.09;
      const tz = -pointer.x * 0.3 * near + Math.cos(time * 0.33 + j * 2) * 0.09;
      r.vx += ((tx - r.outer.rotation.x) * 5 - r.vx * 1.1) * dt;
      r.vz += ((tz - r.outer.rotation.z) * 5 - r.vz * 1.1) * dt;
      r.outer.rotation.x += r.vx * dt;
      r.outer.rotation.z += r.vz * dt;
      r.inner.rotation.x = Math.PI / 2 + r.outer.rotation.x * -1.6 + time * 0.12;
      r.inner.rotation.z += dt * 0.16;
      r.label.quaternion.copy(cam.quaternion);
      r.label.material.opacity = near * 0.8;
      r.light.intensity = damp(r.light.intensity, 14 + near * 60, 4, dt);
      r.outer.visible = r.label.visible = Math.abs(j * GAP - y) < 30;
    });
  }
}
