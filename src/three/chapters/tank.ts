/**
 * Under water: one glass block per technology. Neutral buoyancy, quadratic drag, collisions.
 * The pointer is a current (the drag works against the water's own velocity). At the end the
 * blocks fill up, become heavier than water and sink towards the board below.
 */
import {
  AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, CanvasTexture, DirectionalLight, FogExp2, InstancedBufferAttribute,
  InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, Points, Quaternion, Scene, ShaderMaterial,
  SphereGeometry, SRGBColorSpace, Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Chapter, Ctx } from "../types";
import { FluidWorld } from "../physics/fluid-bodies";
import { displayFont, studio } from "../env";
import { NOISE } from "../glsl";
import { clamp, flipAngle, lerp, rng, ss } from "../util";

const COLS = 5;
const CELL = 256;

function labels(names: string[]) {
  const rows = Math.ceil(names.length / COLS);
  const c = document.createElement("canvas");
  c.width = COLS * CELL;
  c.height = rows * CELL;
  const x = c.getContext("2d")!;
  x.fillStyle = "#000";
  x.fillRect(0, 0, c.width, c.height);
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillStyle = "#fff";
  names.forEach((n, i) => {
    const words = n.split(" ");
    const lines = words.length > 1 && n.length > 9 ? words : [n];
    let size = 60;
    const fam = displayFont();
    for (; size > 20; size -= 2) {
      x.font = `600 ${size}px ${fam}`;
      if (lines.every((l) => x.measureText(l).width < CELL * 0.76)) break;
    }
    const cx = (i % COLS) * CELL + CELL / 2;
    const cy = Math.floor(i / COLS) * CELL + CELL / 2;
    lines.forEach((l, k) => x.fillText(l, cx, cy + (k - (lines.length - 1) / 2) * size * 1.08));
  });
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return { t, rows };
}

export class Tank implements Chapter {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(40, 1, 0.1, 120);
  readonly fov = 40;
  private world: FluidWorld;
  private mesh: InstancedMesh;
  private home: Vector3[] = [];
  private u = { uTime: { value: 0 }, uSink: { value: 0 } };
  private sink = 0;
  private flow = { x: 0, y: 0, vx: 0, vy: 0 };
  private m = new Matrix4();
  private q = new Quaternion();
  private p = new Vector3();
  private one = new Vector3(1, 1, 1);
  private dir = new Vector3();
  private time = 0;
  private portrait = -1;

  constructor(private ctx: Ctx, private names: string[]) {
    const { scene } = this;
    const low = ctx.tier === "low";
    scene.fog = new FogExp2(0x03090d, 0.026);
    scene.environment = studio(ctx.renderer, 0x0c1a20, [
      { at: [0, 20, 2], size: [22, 22], color: 0xffa06a, power: 5 },
      { at: [-16, 5, 10], size: [5, 14], color: 0x6fa9c9, power: 3 },
      { at: [15, -2, 9], size: [2, 18], color: 0xff5a1e, power: 6 },
      { at: [0, 3, -18], size: [16, 4], color: 0x37647a, power: 2 },
    ]);
    const sun = new DirectionalLight(0xffb88a, 2.2);
    sun.position.set(1, 8, 3);
    scene.add(sun);

    const dome = new Mesh(
      new SphereGeometry(60, 32, 24),
      new ShaderMaterial({
        side: BackSide, depthWrite: false, fog: false, uniforms: this.u,
        vertexShader: "varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
        fragmentShader: `varying vec3 d; uniform float uTime; ${NOISE}
        void main(){ vec3 n=normalize(d); vec3 c=mix(vec3(.0012,.0035,.005),vec3(.008,.030,.040),smoothstep(-.5,.7,n.y));
          // Snell's window: above 48.6° the sky comes through, bent by the surface.
          if(n.y>.02){ vec2 s=n.xz/n.y; float w=fbm(s*2.2+uTime*.12)*.7+fbm(s*5.-uTime*.17)*.3; float win=smoothstep(.52,.78,n.y+(w-.5)*.22);
            c+=win*(vec3(.42,.19,.08)*(.35+1.6*pow(w,2.2)))+vec3(.05,.10,.11)*pow(w,3.)*smoothstep(.02,.5,n.y); }
          gl_FragColor=vec4(c,1.); }`,
      }),
    );
    scene.add(dome);

    // Light shafts from the surface
    const ray = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false, side: 2, uniforms: { ...this.u },
      vertexShader: "varying vec2 v; varying float s; void main(){ v=uv; s=position.z*0.+modelMatrix[3].x; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: `varying vec2 v; varying float s; uniform float uTime; ${NOISE} void main(){ float n=vn(vec2(v.x*7.+s,uTime*.22+s))*vn(vec2(v.x*15.-s,uTime*.31)); float h=clamp(v.y,0.,1.); float a=n*h*h*smoothstep(0.,.35,h)*smoothstep(1.,.62,h)*1.5*smoothstep(0.,.2,v.x)*smoothstep(1.,.8,v.x); gl_FragColor=vec4(vec3(.85,.46,.24)*a*.42,1.); }`,
    });
    const rg = new PlaneGeometry(7, 26);
    for (let i = 0; i < (low ? 3 : 5); i++) {
      const r = new Mesh(rg, ray);
      r.position.set(-9 + i * 4.4, 5, -5 - (i % 3) * 3);
      r.rotation.z = -0.22 + i * 0.05;
      scene.add(r);
    }

    // Blocks
    const n = names.length;
    const { t, rows } = labels(names);
    const geo = new RoundedBoxGeometry(1, 1, 1, low ? 3 : 5, 0.1);
    geo.setAttribute("aCell", new InstancedBufferAttribute(new Float32Array(names.flatMap((_, i) => [i % COLS, rows - 1 - Math.floor(i / COLS), i])), 3));
    const mat = new MeshStandardMaterial({ color: 0x141c22, roughness: 0.1, metalness: 0.15, envMapIntensity: 1.25 });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u, { tLabel: { value: t }, uGrid: { value: new Vector3(COLS, rows, 0) } });
      s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec3 aCell; varying vec3 vCell; varying vec2 vL; varying vec3 vO; varying vec3 vWp;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvCell=aCell; vL=uv; vO=position; vWp=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;");
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", `#include <common>\nvarying vec3 vCell; varying vec2 vL; varying vec3 vO; varying vec3 vWp; uniform sampler2D tLabel; uniform vec3 uGrid; uniform float uTime,uSink; ${NOISE}
          float caustic(vec2 p){ float a=0.; for(int i=0;i<2;i++){ vec2 q=p*(1.+float(i)*.7)+uTime*.25*(float(i)*2.-1.); a+=pow(1.-abs(vn(q)*2.-1.),7.); } return a; }`)
        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
          vec2 cell=clamp(vL,.02,.98); float ink=texture2D(tLabel,(vCell.xy+cell)/uGrid.xy).r;
          vec3 V=normalize(vViewPosition); float f=pow(1.-abs(dot(normalize(vNormal),V)),3.);
          vec3 e=abs(vO); float edge=smoothstep(.40,.5,max(min(e.x,e.y),max(min(e.y,e.z),min(e.x,e.z))));
          float breathe=.6+.4*sin(uTime*.8+vCell.z*1.7);
          totalEmissiveRadiance+=vec3(.95,.92,.88)*ink*1.9;
          totalEmissiveRadiance+=vec3(1.,.30,.05)*edge*(.10+.22*breathe+uSink*.9);
          totalEmissiveRadiance+=vec3(.05,.12,.15)*f*1.4;
          float up=clamp(inverseTransformDirection(normalize(vNormal),viewMatrix).y*.8+.2,0.,1.);
          totalEmissiveRadiance+=vec3(1.,.62,.38)*caustic(vWp.xz*1.3+vWp.y*.3)*up*.32;`);
    };
    this.mesh = new InstancedMesh(geo, mat, n);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);

    // Marine snow
    const N = low ? 260 : 700;
    const r = rng(9);
    const pos = new Float32Array(N * 3).map((_, i) => (r() - 0.5) * [26, 18, 20][i % 3]);
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(pos, 3));
    const snow = new Points(
      g,
      new ShaderMaterial({
        transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: this.u,
        vertexShader: "uniform float uTime; varying float a; void main(){ vec3 p=position; p.y=mod(p.y-uTime*.12+9.,18.)-9.; p.x+=sin(uTime*.2+p.z)*.4; vec4 v=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; float d=-v.z; gl_PointSize=clamp(26./d,1.,9.); a=smoothstep(.5,3.,d)*smoothstep(20.,6.,d); }",
        fragmentShader: "varying float a; void main(){ float r=length(gl_PointCoord-.5); gl_FragColor=vec4(vec3(.55,.45,.38)*smoothstep(.5,.1,r)*a*.35,1.); }",
      }),
    );
    snow.frustumCulled = false;
    scene.add(snow);

    this.world = new FluidWorld(ctx.rapier!, low ? 1 / 60 : 1 / 120);
    this.world.surface = 100;
    for (let i = 0; i < n; i++) {
      this.home.push(new Vector3());
      const b = this.world.addBox(0.5, 0.1, 1000, { x: 0, y: i * 2, z: 0 });
      b.body.setLinearDamping(0.25);
      b.body.setAngularDamping(0.4);
    }
    this.world.flow = (x, y, z, o) => {
      const f = this.flow;
      const dx = x - f.x;
      const dy = y - f.y;
      const e = Math.exp(-(dx * dx + dy * dy) / 2.6);
      const t = this.time;
      o.x = f.vx * e + Math.sin(y * 0.6 + t * 0.35) * 0.16;
      o.y = f.vy * e + Math.sin(x * 0.5 - t * 0.28) * 0.14;
      o.z = -Math.hypot(f.vx, f.vy) * e * 0.35 + Math.sin(x * 0.4 + t * 0.21) * 0.1;
    };
    this.world.onStep = (b, i, mass) => {
      const c = b.body.translation();
      const h = this.home[i];
      const k = 0.55 * (1 - this.sink);
      const ax = clamp((h.x - c.x) * k, -4, 4);
      const ay = clamp((h.y - c.y) * k, -5, 5);
      const az = clamp((h.z - c.z) * k, -4, 4);
      // Sinking: the blocks take on ballast, 700 kg/m³ above water.
      b.body.addForce({ x: ax * mass, y: ay * mass - this.sink * 700 * 9.81 * b.volume, z: az * mass }, true);
    };
  }

  private layout() {
    const p = this.ctx.portrait > 0.5 ? 1 : 0;
    if (p === this.portrait) return;
    this.portrait = p;
    const cols = p ? 4 : 5;
    const n = this.names.length;
    const rows = Math.ceil(n / cols);
    const r = rng(21);
    this.home.forEach((h, i) => {
      const c = i % cols;
      const w = Math.floor(i / cols);
      const s = p ? 1.5 : 1.8;
      h.set((c - (cols - 1) / 2) * s + ((w % 2) - 0.5) * 0.5 + (r() - 0.5) * 0.4, ((rows - 1) / 2 - w) * (p ? 1.55 : 1.75) + (r() - 0.5) * 0.5, (r() - 0.5) * (p ? 1.6 : 3.4));
    });
  }

  enter(p: number) {
    this.portrait = -1;
    this.layout();
    const r = rng(33);
    const late = p > 0.7;
    this.world.bodies.forEach((b, i) => {
      const h = this.home[i];
      this.q.setFromAxisAngle(this.p.set(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), (r() - 0.5) * 0.9);
      // They arrive with the plunge: from above, carried down.
      this.world.teleport(b, h.x * 1.25, h.y + (late ? -12 : 5 + r() * 4), h.z, this.q.x, this.q.y, this.q.z, this.q.w);
      if (!late) b.body.setLinvel({ x: 0, y: -3.5, z: 0 }, true);
    });
  }

  update(p: number, dt: number, time: number) {
    this.time = this.u.uTime.value = time;
    this.layout();
    const { pointer, portrait } = this.ctx;
    const cam = this.camera;
    const fall = ss(0.7, 1, p);
    this.sink = ss(0.62, 0.72, p);
    this.u.uSink.value = this.sink;
    const a = Math.sin(time * 0.13) * 0.1 + lerp(-0.22, 0.2, p);
    const d = lerp(15.5, 12.2, ss(0.1, 0.5, p)) + portrait * 1.5;
    cam.position.set(Math.sin(a) * d + pointer.x * 0.5, lerp(-2.2, 0.8, ss(0.05, 0.4, p)) - fall * 7 + pointer.y * 0.3, Math.cos(a) * d);
    cam.lookAt(0, lerp(1.5, 0, ss(0.05, 0.4, p)) - fall * 13, 0);
    cam.rotateZ(Math.sin(time * 0.31) * 0.012 + (p < 0.25 ? flipAngle(p * 4) - Math.PI : 0));
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    // Pointer velocity on the plane through the blocks, in m/s.
    this.dir.set(pointer.x, pointer.y, 0.5).unproject(cam).sub(cam.position);
    const k = -cam.position.z / (this.dir.z || -1e-3);
    const x = cam.position.x + this.dir.x * k;
    const y = cam.position.y + this.dir.y * k;
    const f = this.flow;
    if (dt > 0) {
      f.vx = clamp((x - f.x) / dt, -5, 5) * pointer.active;
      f.vy = clamp((y - f.y) / dt, -5, 5) * pointer.active;
    }
    f.x = x;
    f.y = y;
    const al = this.world.step(dt);
    this.world.bodies.forEach((b, i) => {
      this.p.set(lerp(b.prev[0], b.curr[0], al), lerp(b.prev[1], b.curr[1], al), lerp(b.prev[2], b.curr[2], al));
      this.q.set(b.curr[3], b.curr[4], b.curr[5], b.curr[6]);
      this.mesh.setMatrixAt(i, this.m.compose(this.p, this.q, this.one));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.world.dispose();
  }
}
