/** How far the 3D world is, 0…1: written while it is built, shown by the splash and by the small line under the hero. */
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
