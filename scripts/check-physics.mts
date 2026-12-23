/** Physics in numbers. Run: node --experimental-transform-types scripts/check-physics.mts */
import RAPIER from "@dimforge/rapier3d-compat";
import { CradleSim } from "../src/three/physics/cradle.ts";
import { FluidWorld } from "../src/three/physics/fluid-bodies.ts";
let bad = 0;
const near = (name: string, got: number, want: number, tol: number) => {
  const ok = Math.abs(got - want) <= tol; if (!ok) bad++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}: ${got.toFixed(4)} (expected ${want.toFixed(4)} ± ${tol})`);
};
await RAPIER.init();
const cube = (h: number) => Float32Array.from([-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].flatMap((z) => [x * h, y * h, z * h]))));
const run = (w: FluidWorld, s: number, f?: (t: number) => boolean | void) => { for (let t = 0; t < s; t += w.h) { w.step(w.h + 1e-9); if (f?.(t)) return t; } return s; };
{ // free fall: t = sqrt(2h/g)
  const w = new FluidWorld(RAPIER); w.surface = -100; const b = w.addHull(cube(0.5), 2900, { x: 0, y: 5, z: 0 });
  near("mass of 1 m³ basalt (kg)", b.body.mass(), 2900, 1);
  near("free fall 5 m (s)", run(w, 3, () => b.body.translation().y <= 0), Math.sqrt(10 / 9.81), 0.02);
}
{ // floats with density/ρ of its volume under water
  const w = new FluidWorld(RAPIER); const b = w.addHull(cube(0.5), 600, { x: 0, y: 0.6, z: 0 }, { samples: 8 }); run(w, 25);
  near("0.6 g/cm³ cube: height of centre (m)", b.body.translation().y, -0.1, 0.06);
}
{ // neutral buoyancy stays put
  const w = new FluidWorld(RAPIER); const b = w.addBox(0.5, 0.08, 1000, { x: 0, y: -5, z: 0 }); run(w, 10);
  near("neutral block drift after 10 s (m)", b.body.translation().y, -5, 0.01);
}
{ // terminal velocity sinking
  const w = new FluidWorld(RAPIER); const b = w.addHull(cube(0.5), 2500, { x: 0, y: -2, z: 0 }, { cd: 1.05, samples: 8 }); run(w, 6);
  near("terminal sink speed (m/s)", -b.body.linvel().y, Math.sqrt((2 * 1500 * 9.81) / (1000 * 1.05)), 0.1);
}
for (const k of [1, 2, 3, 4]) { // k in, k out; momentum and energy kept
  const c = new CradleSim(5, 4, 0.5, 1, 0); for (let i = 0; i < k; i++) c.theta[i] = -0.6; const e0 = c.energy(); let out = 0;
  for (let t = 0; t < 3.1; t += 1 / 60) { c.step(1 / 60); let m = 0; for (let i = 0; i < 5; i++) if (c.theta[i] > 0.4) m++; out = Math.max(out, m); }
  near(`cradle: ${k} in, out`, out, k, 0); near("   energy kept", c.energy() / e0, 1, 0.01);
}
{ const c = new CradleSim(1, 4, 0.5, 1, 0); c.theta[0] = 0.1; let cross = 0, last = 0, T = 0; for (let t = 0; t < 20; t += 1 / 480) { const p = c.theta[0]; c.step(1 / 480 + 1e-12); if (p < 0 && c.theta[0] >= 0) { if (cross) T = (t - last); last = t; cross++; } }
  near("pendulum period (s)", T, 2 * Math.PI * Math.sqrt(4 / 9.81) * (1 + 0.01 / 16), 0.006); }
console.log(bad ? `${bad} FAILED` : "all physics checks pass"); process.exit(bad ? 1 : 0);
