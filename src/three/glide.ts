/** A way through rows of numbers, one number of each row being the place on the scroll: smooth, and never past a value and back again. */
import { clamp } from "./util";

export function glide(X: number[], Y: number[][]) {
  const n = X.length;
  /** Slopes that never swing over a key: what stands still there stands still, and nothing is overshot. */
  const SLOPE = Y[0].map((_, k) => {
    const d = X.slice(1).map((x, i) => (Y[i + 1][k] - Y[i][k]) / (x - X[i]));
    return X.map((_, i) => {
      if (i === 0 || i === n - 1) return 0;
      const [p, q] = [d[i - 1], d[i]];
      if (p * q <= 0) return 0;
      const [h0, h1] = [X[i] - X[i - 1], X[i + 1] - X[i]];
      const [w0, w1] = [2 * h1 + h0, h1 + 2 * h0];
      return (w0 + w1) / (w0 / p + w1 / q);
    });
  });
  const out = new Array<number>(Y[0].length);
  return (s: number) => {
    const x = clamp(s, X[0], X[n - 1]);
    let i = 0;
    while (i < n - 2 && x > X[i + 1]) i++;
    const h = X[i + 1] - X[i];
    const t = (x - X[i]) / h;
    const [t2, t3] = [t * t, t * t * t];
    for (let k = 0; k < out.length; k++) out[k] = Y[i][k] * (2 * t3 - 3 * t2 + 1) + SLOPE[k][i] * h * (t3 - 2 * t2 + t) + Y[i + 1][k] * (3 * t2 - 2 * t3) + SLOPE[k][i + 1] * h * (t3 - t2);
    return out;
  };
}
