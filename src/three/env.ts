/** Image-based light from a small studio of glowing panels: no HDR file to download. */
import { BackSide, Color, Mesh, MeshBasicMaterial, PlaneGeometry, PMREMGenerator, Scene, SphereGeometry, type Texture, type WebGLRenderer } from "three";

export type Panel = { at: [number, number, number]; size: [number, number]; color: number; power: number };

export function studio(r: WebGLRenderer, ambient: number, panels: Panel[], blur = 0.015): Texture {
  const s = new Scene();
  const own: { dispose(): void }[] = [];
  const bg = new MeshBasicMaterial({ color: ambient, side: BackSide });
  const sg = new SphereGeometry(50, 16, 12);
  own.push(bg, sg);
  s.add(new Mesh(sg, bg));
  for (const p of panels) {
    const m = new MeshBasicMaterial({ color: new Color(p.color).multiplyScalar(p.power), side: 2 });
    const g = new PlaneGeometry(...p.size);
    const o = new Mesh(g, m);
    o.position.set(...p.at);
    o.lookAt(0, 0, 0);
    s.add(o);
    own.push(m, g);
  }
  const pm = new PMREMGenerator(r);
  const t = pm.fromScene(s, blur, 0.1, 100).texture;
  pm.dispose();
  own.forEach((o) => o.dispose());
  return t;
}

/** Canvas font that matches the site's display face. */
export const displayFont = () => `${getComputedStyle(document.documentElement).getPropertyValue("--font-clash") || "Arial"}, Arial, sans-serif`;
