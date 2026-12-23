/**
 * Rigid bodies in air and water (Rapier). SI units, true densities, fixed time step.
 * Buoyancy: ρ·g·V of the submerged part, applied where that part is, so bodies right themselves.
 * Drag: quadratic, relative to the water's own velocity, so a current carries bodies along.
 */
import type RAPIER_NS from "@dimforge/rapier3d-compat";

export type Rapier = typeof RAPIER_NS;
export const WATER = 1000; // kg/m³
export const GRAVITY = 9.81;

export type Flow = (x: number, y: number, z: number, out: { x: number; y: number; z: number }) => void;

export type FluidBody = {
  body: RAPIER_NS.RigidBody;
  volume: number;
  /** Local sample points; each stands for volume / points.length. */
  points: Float32Array;
  /** Half height of the chunk of volume around a sample, for a smooth waterline. */
  cell: number;
  /** ½·ρ·Cd·A / points. */
  drag: number;
  /** Set for one step when the body crosses the surface: impact speed in m/s. */
  splash: number;
  wet: boolean;
  /** Interpolation state. */
  prev: Float64Array;
  curr: Float64Array;
};

export class FluidWorld {
  readonly world: RAPIER_NS.World;
  readonly bodies: FluidBody[] = [];
  /** World height of the water surface. */
  surface = 0;
  flow: Flow | null = null;
  /** Extra force per body, called once per step (tethers). */
  onStep: ((b: FluidBody, i: number, mass: number) => void) | null = null;
  private acc = 0;
  private f = { x: 0, y: 0, z: 0 };
  private u = { x: 0, y: 0, z: 0 };
  private q = { x: 0, y: 0, z: 0 };

  constructor(
    readonly R: Rapier,
    readonly h = 1 / 120,
  ) {
    this.world = new R.World({ x: 0, y: -GRAVITY, z: 0 });
    this.world.timestep = h;
  }

  addHull(verts: Float32Array, density: number, pos: { x: number; y: number; z: number }, opts: { cd?: number; samples?: number; restitution?: number; friction?: number } = {}) {
    const desc = this.R.ColliderDesc.convexHull(verts);
    if (!desc) throw new Error("degenerate hull");
    desc.setDensity(density).setRestitution(opts.restitution ?? 0.12).setFriction(opts.friction ?? 0.75);
    return this.finish(desc, verts, pos, opts.cd ?? 1.0, opts.samples ?? 10);
  }

  addBox(half: number, round: number, density: number, pos: { x: number; y: number; z: number }) {
    const k = half - round;
    const desc = this.R.ColliderDesc.roundCuboid(k, k, k, round).setDensity(density).setRestitution(0.3).setFriction(0.4);
    const c = half * 0.6;
    const v: number[] = [];
    for (const x of [-c, c]) for (const y of [-c, c]) for (const z of [-c, c]) v.push(x, y, z);
    return this.finish(desc, new Float32Array(v), pos, 1.05, 8);
  }

  private finish(desc: RAPIER_NS.ColliderDesc, verts: Float32Array, pos: { x: number; y: number; z: number }, cd: number, samples: number) {
    const body = this.world.createRigidBody(
      this.R.RigidBodyDesc.dynamic().setTranslation(pos.x, pos.y, pos.z).setCcdEnabled(true),
    );
    const col = this.world.createCollider(desc, body);
    const volume = col.volume();
    // Spread the samples over the hull, pulled in to the middle of the volume they represent.
    const n = Math.min(samples, verts.length / 3);
    const c = body.localCom();
    const points = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const k = Math.floor((i * verts.length) / 3 / n) * 3;
      points[i * 3] = c.x + (verts[k] - c.x) * 0.7;
      points[i * 3 + 1] = c.y + (verts[k + 1] - c.y) * 0.7;
      points[i * 3 + 2] = c.z + (verts[k + 2] - c.z) * 0.7;
    }
    const size = Math.cbrt(volume);
    const p = Float64Array.of(pos.x, pos.y, pos.z, 0, 0, 0, 1);
    const fb: FluidBody = {
      body,
      volume,
      points,
      cell: size * 0.3,
      drag: (0.5 * WATER * cd * size * size) / n,
      splash: 0,
      wet: pos.y < this.surface,
      prev: p.slice(),
      curr: p.slice(),
    };
    this.bodies.push(fb);
    return fb;
  }

  /** Advance by real time. Returns the interpolation factor for `pose`. */
  step(dt: number) {
    this.acc = Math.min(this.acc + dt, 0.05);
    for (const b of this.bodies) b.splash = 0;
    while (this.acc >= this.h) {
      this.acc -= this.h;
      for (let i = 0; i < this.bodies.length; i++) this.forces(this.bodies[i], i);
      this.world.step();
      for (const b of this.bodies) this.capture(b);
    }
    return this.acc / this.h;
  }

  private capture(b: FluidBody) {
    b.prev.set(b.curr);
    const t = b.body.translation();
    const r = b.body.rotation();
    b.curr[0] = t.x;
    b.curr[1] = t.y;
    b.curr[2] = t.z;
    b.curr[3] = r.x;
    b.curr[4] = r.y;
    b.curr[5] = r.z;
    b.curr[6] = r.w;
    const wet = t.y < this.surface;
    if (wet !== b.wet) {
      const v = Math.abs(b.body.linvel().y);
      if (v > 0.4) b.splash = Math.max(b.splash, v);
      b.wet = wet;
    }
  }

  private forces(b: FluidBody, i: number) {
    const { body } = b;
    if (!body.isDynamic()) return;
    body.resetForces(false);
    body.resetTorques(false);
    const t = body.translation();
    const r = body.rotation();
    const v = body.linvel();
    const w = body.angvel();
    const n = b.points.length / 3;
    const lift = (WATER * GRAVITY * b.volume) / n;
    const mass = body.mass();
    // Explicit quadratic drag must never reverse the motion within a step.
    const cap = (0.5 * mass) / (n * this.h);
    let any = false;
    for (let k = 0; k < n; k++) {
      const lx = b.points[k * 3];
      const ly = b.points[k * 3 + 1];
      const lz = b.points[k * 3 + 2];
      // rotate by the quaternion
      const tx = 2 * (r.y * lz - r.z * ly);
      const ty = 2 * (r.z * lx - r.x * lz);
      const tz = 2 * (r.x * ly - r.y * lx);
      const x = lx + r.w * tx + (r.y * tz - r.z * ty);
      const y = ly + r.w * ty + (r.z * tx - r.x * tz);
      const z = lz + r.w * tz + (r.x * ty - r.y * tx);
      this.q.x = t.x + x;
      this.q.y = t.y + y;
      this.q.z = t.z + z;
      const s = Math.min(1, Math.max(0, (this.surface - this.q.y) / (2 * b.cell) + 0.5));
      if (s <= 0) continue;
      any = true;
      this.u.x = this.u.y = this.u.z = 0;
      this.flow?.(this.q.x, this.q.y, this.q.z, this.u);
      const rx = v.x + (w.y * z - w.z * y) - this.u.x;
      const ry = v.y + (w.z * x - w.x * z) - this.u.y;
      const rz = v.z + (w.x * y - w.y * x) - this.u.z;
      const d = Math.min(b.drag * Math.hypot(rx, ry, rz), cap) * s;
      this.f.x = -d * rx;
      this.f.y = lift * s - d * ry;
      this.f.z = -d * rz;
      body.addForceAtPoint(this.f, this.q, false);
    }
    if (any && body.isSleeping() && this.flow) body.wakeUp();
    this.onStep?.(b, i, mass);
  }

  /** Put a body somewhere without a visible jump. */
  teleport(b: FluidBody, x: number, y: number, z: number, qx = 0, qy = 0, qz = 0, qw = 1) {
    b.body.setTranslation({ x, y, z }, true);
    b.body.setRotation({ x: qx, y: qy, z: qz, w: qw }, true);
    b.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    b.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    b.curr.set([x, y, z, qx, qy, qz, qw]);
    b.prev.set(b.curr);
    b.wet = y < this.surface;
  }

  dispose() {
    this.world.free();
  }
}
