/**
 * Newton's cradle, solved exactly the way the real one works: every sphere is a rigid pendulum
 * (θ'' = −g/L·sin θ − drag) and contacts are resolved as a chain of pairwise elastic impacts.
 * A general rigid-body solver averages simultaneous contacts, and the cradle stops behaving.
 * Pure numbers, no three.js: it is tested in node.
 */
export const G = 9.81;

export class CradleSim {
  readonly theta: Float64Array;
  readonly omega: Float64Array;
  /** Target angle while a sphere is held (lifted by the scroll or the pointer), NaN when free. */
  readonly held: Float64Array;
  /** Hardest impact (m/s) since the last read; drives light and, later, sound. */
  impact = 0;
  private acc = 0;

  constructor(
    readonly n = 5,
    readonly length = 4,
    readonly radius = 0.5,
    /** Steel on steel. */
    readonly restitution = 0.995,
    /** Linear air and pivot damping, 1/s. */
    readonly damping = 0.012,
  ) {
    this.theta = new Float64Array(n);
    this.omega = new Float64Array(n);
    this.held = new Float64Array(n).fill(NaN);
  }

  step(dt: number) {
    const H = 1 / 480;
    this.acc = Math.min(this.acc + dt, 0.1);
    while (this.acc >= H) {
      this.acc -= H;
      this.substep(H);
    }
  }

  private substep(h: number) {
    const { theta, omega, held, n, length: L } = this;
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(held[i])) {
        // A hand: critically damped towards the target angle.
        const k = 60;
        omega[i] += (k * (held[i] - theta[i]) - 2 * Math.sqrt(k) * omega[i]) * h;
        theta[i] += omega[i] * h;
        continue;
      }
      // Velocity Verlet: energy stays bounded over long runs.
      const a0 = -(G / L) * Math.sin(theta[i]);
      const th = theta[i] + omega[i] * h + 0.5 * a0 * h * h;
      const a1 = -(G / L) * Math.sin(th);
      omega[i] = (omega[i] + 0.5 * (a0 + a1) * h) * (1 - this.damping * h);
      theta[i] = th;
    }
    // Equal spacing 2r at rest: neighbours touch when θ[i] ≥ θ[i+1]. Equal masses swap velocity
    // (scaled by the restitution). Sweep until no pair is still approaching.
    for (let sweep = 0; sweep < n * 2; sweep++) {
      let hit = false;
      for (let i = 0; i < n - 1; i++) {
        const j = i + 1;
        if (theta[i] < theta[j] - 1e-9) continue;
        const rel = omega[i] - omega[j];
        if (rel <= 1e-9) continue;
        const iHeld = !Number.isNaN(held[i]);
        const jHeld = !Number.isNaN(held[j]);
        const speed = rel * L;
        if (iHeld && jHeld) continue;
        if (iHeld) omega[j] = omega[i];
        else if (jHeld) omega[i] = omega[j];
        else {
          // Below 2 cm/s a real contact no longer bounces.
          const e = speed < 0.02 ? 0 : this.restitution;
          const s = omega[i] + omega[j];
          omega[i] = (s - e * rel) / 2;
          omega[j] = (s + e * rel) / 2;
        }
        if (speed > this.impact) this.impact = speed;
        hit = true;
      }
      if (!hit) break;
    }
    // Remove the sub-millimetre overlap left by the time step, half to each side.
    for (let i = 0; i < n - 1; i++) {
      const o = theta[i] - theta[i + 1];
      if (o > 0) {
        const a = Number.isNaN(held[i]);
        const b = Number.isNaN(held[i + 1]);
        if (a) theta[i] -= b ? o / 2 : o;
        if (b) theta[i + 1] += a ? o / 2 : o;
      }
    }
  }

  /** Lift the first `k` spheres to `angle` (negative = left). */
  lift(k: number, angle: number) {
    for (let i = 0; i < this.n; i++) this.held[i] = i < k ? angle : 0;
  }

  release() {
    this.held.fill(NaN);
  }

  /** J per kg. */
  energy() {
    let e = 0;
    for (let i = 0; i < this.n; i++) {
      e += 0.5 * (this.length * this.omega[i]) ** 2 + G * this.length * (1 - Math.cos(this.theta[i]));
    }
    return e;
  }
}
