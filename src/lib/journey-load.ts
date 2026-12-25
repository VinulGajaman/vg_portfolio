/** How far the 3D world is, 0…1: written while it is built, shown by the splash and by the loading screen. */
let value = 0;

export const journeyLoad = {
  get value() {
    return value;
  },
  /** Only ever forward. */
  reach(v: number) {
    value = Math.max(value, Math.min(1, v));
  },
  reset() {
    value = 0;
  },
};

/** Between two steps of a load the shown value creeps on, slower and slower, so that it never looks stuck. */
export function creep(shown: number, real: number, dt: number) {
  return real >= 1 ? 1 : Math.max(real, shown + (Math.min(0.97, real + 0.22) - shown) * (1 - Math.exp(-dt / 4)));
}
