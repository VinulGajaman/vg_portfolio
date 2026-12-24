/**
 * Contact: a basalt monolith rises out of black water, fragment by fragment, until it is whole.
 * The ripples are a real wave equation, fed by the fragments, the droplets and the pointer.
 */
import {
  BackSide, BatchedMesh, BufferAttribute, BufferGeometry, CanvasTexture, Color, DirectionalLight, 
  FogExp2, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, PMREMGenerator, PointLight, 
  Quaternion, Scene, ShaderMaterial, SphereGeometry, Vector2, Vector3, WebGLRenderTarget, type Object3D,
} from "three";
import { sound } from "../sound";
import type { Chapter, Ctx } from "../types";
import { Spray } from "../spray";
import { PlanarMirror } from "../mirror";
import { Ripples } from "../ripples";
import { NOISE, SKY } from "../glsl";
import { clamp, damp, lerp, rng, ss } from "../util";

const AREA = 26; // metres covered by the ripple simulation

/** Engraving: a UHF RFID antenna, the heart of the access-control work. R = line, G = distance along it. */
function engraving() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 1120;
  const x = c.getContext("2d")!;
  x.fillStyle = "#000";
  x.fillRect(0, 0, 512, 1120);
  x.lineJoin = "miter";
  const paths: number[][][] = [];
  const cx = 256;
  const cy = 520;
  for (const s of [-1, 1]) {
    // one meandering dipole arm up, one down
    const p: number[][] = [[cx, cy + s * 26]];
    let y = cy + s * 60;
    p.push([cx, y]);
    for (let i = 0; i < 6; i++) {
      const w = 150 - i * 9;
      p.push([cx + (i % 2 ? -w : w), y]);
      y += s * 44;
      p.push([cx + (i % 2 ? -w : w), y]);
    }
    p.push([cx, y], [cx, y + s * 70]);
    paths.push(p);
  }
  for (const r of [0, 1]) {
    const w = 196 + r * 18;
    const h = 424 + r * 18;
    paths.push([[cx - 40, cy + h], [cx - w, cy + h], [cx - w, cy - h], [cx + w, cy - h], [cx + w, cy + h], [cx + 40, cy + h]]);
  }
  for (const p of paths) {
    const total = p.reduce((a, k, i) => (i ? a + Math.hypot(k[0] - p[i - 1][0], k[1] - p[i - 1][1]) : 0), 0);
    let len = 0;
    for (let i = 1; i < p.length; i++) {
      const [ax, ay] = p[i - 1];
      const [bx, by] = p[i];
      const l = Math.hypot(bx - ax, by - ay);
      const g = x.createLinearGradient(ax, ay, bx, by);
      g.addColorStop(0, `rgb(255,${Math.round((255 * len) / total)},0)`);
      g.addColorStop(1, `rgb(255,${Math.round((255 * (len + l)) / total)},0)`);
      x.strokeStyle = g;
      x.lineCap = "square";
      x.lineWidth = 5;
      x.beginPath();
      x.moveTo(ax, ay);
      x.lineTo(bx, by);
      x.stroke();
      len += l;
    }
  }
  x.fillStyle = "rgb(255,0,0)";
  x.fillRect(cx - 24, cy - 24, 48, 48);
  const t = new CanvasTexture(c);
  t.anisotropy = 8;
  return t;
}

export class Sea {
  readonly scene = new Scene();
  readonly contact: Chapter;
  private batch: BatchedMesh;
  private home: Vector3[] = [];
  private sunk: { p: Vector3; q: Quaternion }[] = [];
  private pose: { p: Vector3; q: Quaternion }[] = [];
  private built = 0;
  private wet: boolean[] = [];
  private mirror: PlanarMirror;
  private ripples: Ripples;
  private water: Mesh<PlaneGeometry, ShaderMaterial>;
  private stone: MeshStandardMaterial;
  private stoneU = { uTime: { value: 0 }, uGlow: { value: 0 }, uHeat: { value: 0 }, uPtr: { value: new Vector3(0, 0, -99) }, uCoil: { value: engraving() } };
  private skyU = { uDawn: { value: 0 }, uTime: { value: 0 } };
  private dome: Mesh;
  private env: WebGLRenderTarget | null = null;
  private core = new PointLight(0xff5a14, 0, 22, 1.7);
  private key = new DirectionalLight(0x9fb4d8, 0.9);
  private rim = new DirectionalLight(0xff7a33, 1.6);
  private spray: Spray;
  private rand = rng(5);
  private m4 = new Matrix4();
  private one = new Vector3(1, 1, 1);
  private v = new Vector3();
  private dir = new Vector3();
  private last = new Vector2();

  /** The light of the sky, taken from its picture: to be waited for before the first frame. */
  async light(rest: () => Promise<void>) {
    const { renderer: r } = this.ctx;
    const box = new Scene();
    box.add(this.dome);
    const pm = new PMREMGenerator(r);
    const small = new WebGLRenderTarget(1, 1);
    r.setRenderTarget(small);
    const made = r.compileAsync(box, new PerspectiveCamera());
    r.setRenderTarget(null);
    await made;
    await rest();
    this.env = pm.fromScene(box, 0, 1, 1000);
    pm.dispose();
    small.dispose();
    this.scene.add(this.dome);
    this.scene.environment = this.env.texture;
  }

  constructor(
    private ctx: Ctx,
    model: Object3D,
  ) {
    const { scene } = this;
    const low = ctx.tier === "low";
    scene.fog = new FogExp2(0x050506, 0.012);

    // Sky, and image-based light taken from it.
    const skyMat = new ShaderMaterial({
      side: BackSide, depthWrite: false, fog: false, uniforms: this.skyU,
      vertexShader: "varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: `varying vec3 d; uniform float uDawn,uTime; ${NOISE}${SKY} void main(){ vec3 n=normalize(d); gl_FragColor=vec4(sky(n,uDawn,uTime),1.); }`,
    });
    const dome = new Mesh(new SphereGeometry(400, 48, 32), skyMat);
    dome.renderOrder = -1;
    this.dome = dome;
    scene.add(dome);
    this.key.position.set(-6, 7, 12);
    this.rim.position.set(3, 2.2, -14);
    this.core.position.set(0.2, 2.6, -0.1);
    scene.add(this.key, this.rim, this.core);

    // Stone: one draw call for all fragments.
    const parts: Mesh[] = [];
    model.traverse((o) => {
      if ((o as Mesh).isMesh) parts.push(o as Mesh);
    });
    let nv = 0;
    let ni = 0;
    for (const m of parts) {
      nv += m.geometry.attributes.position.count;
      ni += m.geometry.index!.count;
    }
    const t = ctx.textures;
    this.stone = new MeshStandardMaterial({ map: t.rock_c, normalMap: t.rock_n, roughnessMap: t.rock_r, normalScale: new Vector2(1.3, 1.3), roughness: 0.82, metalness: 0, envMapIntensity: 1.7 });
    this.stone.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.stoneU);
      s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec4 aInfo; attribute vec2 aFront; varying vec4 vInfo; varying vec2 vFront; varying float vWy;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvInfo=aInfo; vFront=aFront; { vec4 wp=vec4(transformed,1.);\n#ifdef USE_BATCHING\nwp=batchingMatrix*wp;\n#endif\nvWy=(modelMatrix*wp).y; }");
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", `#include <common>\nvarying vec4 vInfo; varying vec2 vFront; varying float vWy; uniform float uTime,uGlow,uHeat; uniform vec3 uPtr; uniform sampler2D uCoil;${NOISE}`)
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nfloat wet=smoothstep(.55,.0,vWy); roughnessFactor=mix(roughnessFactor,.16,wet*.85); diffuseColor.rgb*=mix(1.,.45,wet);")
        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
          vec2 cu=vec2(vFront.x,vFront.y); vec4 co=texture2D(uCoil,cu); float line=co.r*vInfo.g;
          diffuseColor.rgb*=1.-line*.7;
          vec2 pm=(vFront-uPtr.xy)*vec2(3.2,7.); float near=exp(-dot(pm,pm)*.9)*uPtr.z;
          float pulse=pow(.5+.5*sin((co.g*2.-uTime*.55)*6.2831),12.);
          totalEmissiveRadiance+=vec3(1.,.26,.03)*line*(.10+uGlow*3.4+pulse*1.5+near*4.5);
          float vein=smoothstep(.62,.9,fbm(vMapUv*5.)); totalEmissiveRadiance+=vInfo.r*uHeat*(vec3(1.,.2,.02)*vein*7.+vec3(.5,.06,.005)*.35);`);
      sound(s);
    };
    this.batch = new BatchedMesh(parts.length, nv, ni, this.stone);
    this.batch.sortObjects = false;
    for (const m of parts) {
      const g = m.geometry.clone();
      // COLOR_1 holds the flags (R inside, G front face); Blender writes a plain white COLOR_0 before it.
      const col = (g.attributes.color_1 ?? g.attributes.color) as BufferAttribute;
      const info = new Float32Array(col.count * 4);
      for (let i = 0; i < col.count; i++) info.set([col.getX(i), col.getY(i), 0, 1], i * 4);
      const n = new BufferGeometry();
      n.setIndex(g.index);
      n.setAttribute("position", g.attributes.position);
      n.setAttribute("normal", g.attributes.normal);
      n.setAttribute("uv", g.attributes.uv);
      // Blender's V is flipped by glTF; the engraving canvas is drawn top-down.
      n.setAttribute("aFront", g.attributes.uv1);
      n.setAttribute("aInfo", new BufferAttribute(info, 4));
      this.batch.addInstance(this.batch.addGeometry(n));
      const h = m.getWorldPosition(new Vector3());
      this.home.push(h);
      this.pose.push({ p: h.clone(), q: new Quaternion() });
      const a = Math.atan2(h.z || 0.1, h.x) + (this.rand() - 0.5);
      const r = 1.5 + this.rand() * 4.5;
      this.sunk.push({ p: new Vector3(h.x + Math.cos(a) * r, -2.1 - this.rand() * 0.6, h.z + Math.sin(a) * r), q: new Quaternion().setFromAxisAngle(this.v.set(this.rand() - 0.5, this.rand() - 0.5, this.rand() - 0.5).normalize(), this.rand() * 5) });
      this.wet.push(h.y < 0);
    }
    this.batch.frustumCulled = false;
    scene.add(this.batch);
    // Water
    this.mirror = new PlanarMirror(0, low ? 0.4 : 0.6);
    this.ripples = new Ripples(low ? 192 : 256, AREA);
    const wm = new ShaderMaterial({
      uniforms: { ...this.skyU, tMirror: { value: this.mirror.target.texture }, uMat: { value: this.mirror.matrix }, tRip: { value: null }, uCore: { value: 0 }, uTexel: { value: 1 / (low ? 192 : 256) } },
      vertexShader: "varying vec3 w; varying vec4 m; uniform mat4 uMat; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; m=uMat*p; gl_Position=projectionMatrix*viewMatrix*p; }",
      fragmentShader: `varying vec3 w; varying vec4 m; uniform sampler2D tMirror,tRip; uniform float uTime,uDawn,uCore,uTexel; ${NOISE}${SKY}
      vec2 grad(vec2 p,float f,float sp,vec2 dir){ p=p*f+dir*uTime*sp; float e=.12; float a=vn(p); return vec2(vn(p+vec2(e,0.))-a,vn(p+vec2(0.,e))-a)/e; }
      void main(){
        vec3 V=cameraPosition-w; float dist=length(V); V/=dist;
        float far=1./(1.+dist*.035);
        vec2 g=grad(w.xz,.55,.35,vec2(.8,.6))*.060+grad(w.xz,1.7,.8,vec2(-.5,.85))*.050*far+grad(w.xz,5.2,1.6,vec2(.3,-.9))*.034*far*far+grad(w.xz,13.,2.6,vec2(-.8,-.2))*.018*far*far*far;
        vec2 u=w.xz/${AREA.toFixed(1)}+.5; vec2 e=min(u,1.-u); float in1=step(0.,min(e.x,e.y)); float dx=${AREA.toFixed(1)}*uTexel;
        vec2 rg=vec2(texture2D(tRip,u+vec2(uTexel,0.)).x-texture2D(tRip,u-vec2(uTexel,0.)).x,texture2D(tRip,u+vec2(0.,uTexel)).x-texture2D(tRip,u-vec2(0.,uTexel)).x)/(2.*dx)*in1;
        g+=clamp(rg,-.9,.9)*.8;
        vec3 N=normalize(vec3(-g.x,1.,-g.y));
        float F=.02+.98*pow(1.-max(dot(N,V),0.),5.);
        vec2 mu=m.xy/m.w; vec3 refl=texture2D(tMirror,clamp(mu+N.xz*vec2(-1.,1.)*(.10+.5/(1.+dist*.3)),.002,.998)).rgb;
        vec3 R=reflect(-V,N); R.y=abs(R.y);
        refl=mix(refl,sky(R,uDawn,uTime),smoothstep(35.,120.,dist)*.6);
        vec3 L=normalize(vec3(0.,.05,-1.)); refl+=pow(max(dot(R,L),0.),220.)*vec3(2.6,.8,.16)*(.6+uDawn);
        vec3 body=mix(vec3(.0012,.0030,.0042),vec3(.012,.018,.022),uDawn);
        float cd=length(w.xz-vec2(.2,0.)); body+=vec3(1.,.24,.03)*uCore*.35*exp(-cd*.75);
        vec3 c=mix(body,refl,F);
        c=mix(c,sky(normalize(vec3(-V.x,.006,-V.z)),uDawn,uTime),smoothstep(90.,330.,dist));
        gl_FragColor=vec4(c,1.); }`,
    });
    this.water = new Mesh(new PlaneGeometry(800, 800).rotateX(-Math.PI / 2), wm);
    scene.add(this.water);

    this.spray = new Spray(ctx, scene, this.ripples, this.rand, 0.045, [0.18, 0.012]);

    this.contact = { scene, camera: new PerspectiveCamera(38, 1, 0.1, 900), fov: 38, update: (q, dt, tm) => this.updateContact(q, dt, tm), prerender: () => this.prerender(this.contact.camera), enter: () => { this.built = 0; this.wet.fill(true); }, dispose: () => this.dispose() };
    // Dawn.
    this.skyU.uDawn.value = 1;
    (scene.fog as FogExp2).color = new Color(0x2a1d19);
    this.key.intensity = 1.7;
    this.rim.intensity = 4;
  }

  private pointerOnWater(cam: PerspectiveCamera) {
    const { pointer } = this.ctx;
    this.dir.set(pointer.x, pointer.y, 0.5).unproject(cam).sub(cam.position).normalize();
    // Lights the engraving where the pointer touches the stone's front face (z = 0.5).
    const k = (0.5 - cam.position.z) / this.dir.z;
    const u = this.stoneU.uPtr.value;
    if (k > 0) u.set((cam.position.x + this.dir.x * k) / 3.2 + 0.5, 1 - (cam.position.y + this.dir.y * k + 1) / 7, damp(u.z < 0 ? 0 : u.z, pointer.active, 4, 0.016));
    if (this.dir.y > -0.01) return;
    const t = -cam.position.y / this.dir.y;
    const x = cam.position.x + this.dir.x * t;
    const z = cam.position.z + this.dir.z * t;
    const moved = Math.hypot(x - this.last.x, z - this.last.y);
    if (moved > 0.12) {
      if (moved < 4) this.ripples.drop(x, z, 0.34, Math.min(0.03, moved * 0.03));
      this.last.set(x, z);
    }
  }

  private writeBatch() {
    for (let i = 0; i < this.pose.length; i++) this.batch.setMatrixAt(i, this.m4.compose(this.pose[i].p, this.pose[i].q, this.one));
  }

  private common(dt: number, time: number, cam: PerspectiveCamera) {
    this.skyU.uTime.value = this.stoneU.uTime.value = time;
    cam.updateMatrixWorld();
    this.pointerOnWater(cam);
    this.spray.step(dt);
    this.ripples.step(this.ctx, dt);
    this.water.material.uniforms.tRip.value = this.ripples.texture;
    this.water.material.uniforms.uCore.value = this.core.intensity / 90;
  }

  private qTmp = new Quaternion();

  private updateContact(p: number, dt: number, time: number) {
    const cam = this.contact.camera;
    const { pointer, portrait } = this.ctx;
    if (p > 0.24) this.built = Math.min(1, this.built + dt / 6.5);
    const k = ss(0, 1, this.built);
    cam.position.set(lerp(4.5, -1.6, k) + pointer.x * 0.4, lerp(0.5, 1.9, k) + Math.sin(time * 0.6) * 0.05 + pointer.y * 0.12, lerp(9, 15 + portrait * 6, k));
    cam.lookAt(0, lerp(1.6, 2.7, k), 0);
    // Rebuild from the sea floor up, each fragment on its own arc.
    const t = clamp(this.built * 1.05);
    this.pose.forEach((s, i) => {
      const h = this.home[i];
      const start = ((h.y + 1) / 7) * 0.62;
      const e = ss(start, start + 0.36, t);
      const a = this.sunk[i];
      s.p.lerpVectors(a.p, h, e);
      s.p.y += Math.sin(e * Math.PI) * 0.9;
      s.q.copy(a.q).slerp(this.qTmp.identity(), ss(0.1, 0.95, e));
      const wet = s.p.y < 0;
      if (wet !== this.wet[i]) {
        this.wet[i] = wet;
        this.ripples.drop(s.p.x, s.p.z, 0.8, 0.09);
        this.spray.splash(s.p.x, s.p.z, 2.2, 0.7);
      }
    });
    const whole = ss(0.92, 1, t);
    this.stoneU.uHeat.value = 0.5 * (1 - whole) * ss(0, 0.1, t);
    this.stoneU.uGlow.value = damp(this.stoneU.uGlow.value, whole * 0.45, 3, dt);
    this.core.intensity = 40 * (1 - whole) * ss(0, 0.2, t);
    this.writeBatch();
    this.common(dt, time, cam);
  }

  private prerender(cam: PerspectiveCamera) {
    const t = this.last2.copy(this.ctx.size);
    if (this.mirror.target.width !== Math.round(t.x * this.mirror.scale)) this.mirror.setSize(t.x, t.y);
    this.ctx.renderer.setClearColor(0, 1);
    this.mirror.render(this.ctx.renderer, this.scene, cam, [this.water]);
  }
  private last2 = new Vector2();

  private dispose() {
    this.spray.dispose();
    this.mirror.dispose();
    this.ripples.dispose();
    this.env?.dispose();
    this.batch.dispose();
  }
}
