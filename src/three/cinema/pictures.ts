/** The six pictures as one block of layers. Until the real ones are there, plain stand-ins are painted. */
import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RGBAFormat, UnsignedByteType, type WebGLRenderer } from "three";
import { rng } from "../util";
import { again } from "../net";
import { COUNT, PICTURE } from "./trace";

type G = CanvasRenderingContext2D;
/** Ground, light, paper, ink and accent of each stand-in. */
const LOOK = [
  ["#0f5a57", "#5fd6c6", "#f3faf8", "#0d2a2a", "#ff6a1f"],
  ["#4a1d78", "#c77bff", "#1a1026", "#f3e6ff", "#ff7a3a"],
  ["#8a3408", "#ffb26a", "#fff6ee", "#2a140a", "#f65802"],
  ["#16389a", "#7fb0ff", "#f2f6ff", "#101a38", "#ff6a1f"],
  ["#8a1a30", "#ff8a92", "#fff0ee", "#2b0d12", "#e23a4a"],
  ["#1c6a3c", "#8ff0b4", "#0d1d14", "#e6ffef", "#ffa04a"],
];
const box = (g: G, x: number, y: number, w: number, h: number, r: number, c: string) => {
  g.fillStyle = c;
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
};

/** A screen or a phone on a lit ground, with blocks instead of words. 1280 × 720. */
function paint(g: G, k: number) {
  const [ground, light, paper, ink, accent] = LOOK[k];
  const r = rng(40 + k);
  g.fillStyle = ground;
  g.fillRect(0, 0, 1280, 720);
  for (const [x, y, s, a] of [[980, 120, 760, 0.95], [180, 700, 620, 0.55], [640, 380, 900, 0.25]]) {
    const q = g.createRadialGradient(x, y, 0, x, y, s);
    q.addColorStop(0, light);
    q.addColorStop(1, "transparent");
    g.globalAlpha = a;
    g.fillStyle = q;
    g.fillRect(0, 0, 1280, 720);
  }
  g.globalAlpha = 1;
  const phones = k === 1 || k === 3;
  // Near enough to fill the frame.
  const near = phones ? 1.14 : 1.2;
  g.translate(640, 360);
  g.scale(near, near);
  g.translate(-640, -360);
  const soft = (a: number) => {
    g.globalAlpha = a;
    return ink;
  };
  const shade = (x: number, y: number, w: number, h: number, q: number) => {
    g.save();
    g.shadowColor = "rgba(0,0,0,.55)";
    g.shadowBlur = 70;
    g.shadowOffsetY = 36;
    box(g, x, y, w, h, q, "#050505");
    g.restore();
  };
  if (phones) {
    [[300, 96, -0.1], [545, 60, 0], [790, 96, 0.1]].forEach(([x, y, turn], n) => {
      g.save();
      g.translate(x + 105, y + 280);
      g.rotate(turn);
      g.translate(-105, -280);
      shade(-10, -10, 240, 540, 38);
      box(g, 0, 0, 220, 520, 30, paper);
      box(g, 80, 12, 60, 12, 6, "#050505");
      if (n === 1) {
        g.strokeStyle = accent;
        g.lineWidth = 20;
        g.lineCap = "round";
        g.beginPath();
        g.arc(110, 170, 66, -1.6, 2.7);
        g.stroke();
      } else {
        box(g, 20, 60, 180, 110, 18, accent);
        box(g, 20, 190, 86, 56, 14, soft(0.16));
        box(g, 114, 190, 86, 56, 14, soft(0.16));
      }
      for (let i = 0; i < 4; i++) {
        box(g, 20, 282 + i * 54, 34, 34, 17, soft(i === 0 ? 0.8 : 0.3));
        box(g, 66, 286 + i * 54, 60 + r() * 60, 9, 4, soft(0.75));
        box(g, 66, 303 + i * 54, 40 + r() * 40, 7, 3, soft(0.3));
      }
      g.globalAlpha = 1;
      g.restore();
    });
    return;
  }
  shade(170, 70, 940, 580, 26);
  box(g, 182, 82, 916, 556, 18, paper);
  box(g, 182, 82, 176, 556, 18, soft(0.06));
  g.globalAlpha = 1;
  box(g, 206, 108, 34, 34, 10, accent);
  for (let i = 0; i < 6; i++) box(g, 206, 184 + i * 40, 70 + r() * 50, 9, 4, soft(i === 1 ? 0.9 : 0.35));
  box(g, 392, 112, 260, 22, 8, soft(0.9));
  box(g, 392, 146, 170, 10, 5, soft(0.4));
  for (let i = 0; i < 3; i++) {
    box(g, 392 + i * 232, 186, 214, 96, 16, soft(0.08));
    box(g, 412 + i * 232, 206, 70, 9, 4, soft(0.45));
    g.globalAlpha = 1;
    box(g, 412 + i * 232, 230, 96 + r() * 50, 26, 8, i === 0 ? accent : ink);
  }
  box(g, 392, 306, 446, 300, 16, soft(0.06));
  g.globalAlpha = 1;
  if (k % 2 === 0 && k !== 2) {
    g.strokeStyle = accent;
    g.lineWidth = 6;
    g.lineJoin = "round";
    g.beginPath();
    for (let i = 0; i <= 12; i++) g.lineTo(416 + i * 33, 540 - i * 9 - r() * 70);
    g.stroke();
  } else
    for (let i = 0; i < 11; i++) {
      const h = 60 + r() * 170;
      box(g, 418 + i * 37, 580 - h, 22, h, 7, i === 7 ? accent : soft(0.35));
      g.globalAlpha = 1;
    }
  for (let i = 0; i < 5; i++) {
    box(g, 860, 306 + i * 62, 214, 50, 12, soft(0.08));
    box(g, 874, 318 + i * 62, 26, 26, 13, i === 2 ? ((g.globalAlpha = 1), accent) : soft(0.5));
    box(g, 912, 320 + i * 62, 60 + r() * 70, 8, 4, soft(0.8));
    box(g, 912, 336 + i * 62, 40 + r() * 50, 6, 3, soft(0.35));
  }
  g.globalAlpha = 1;
}

/** gain: how much more light a dark picture gets, how much less a white one. */
export type Pictures = { texture: DataArrayTexture; gain: number[] };

/** `files`: address of each picture, or nothing where there is none yet. */
export async function loadPictures(r: WebGLRenderer, files: (string | undefined)[], low: boolean, breathe: () => Promise<void>): Promise<Pictures> {
  const gain: number[] = [];
  const [w, h] = low ? PICTURE.low : PICTURE.high;
  const data = new Uint8Array(w * h * 4 * COUNT);
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const g = cv.getContext("2d", { willReadFrequently: true })!;
  g.imageSmoothingQuality = "high";
  for (let k = 0; k < COUNT; k++) {
    let shown = false;
    if (files[k]) {
      let img = new Image();
      shown = await again(() => {
        img = new Image();
        img.src = files[k]!;
        return img.decode();
      }).then(() => true, () => false);
      if (shown) {
        // Fills the frame; what is too long is cut at both ends.
        const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
        g.drawImage(img, (w - img.naturalWidth * s) / 2, (h - img.naturalHeight * s) / 2, img.naturalWidth * s, img.naturalHeight * s);
      }
    }
    if (!shown) {
      g.save();
      g.scale(w / 1280, h / 720);
      paint(g, k);
      g.restore();
    }
    const px = g.getImageData(0, 0, w, h).data;
    // Browsers lay a regular pattern over soft gradients, which would dance in the water: chance instead of it.
    if (!shown) for (let i = 0, r = rng(9 + k); i < px.length; i += 4) for (let j = 0, d = (r() - 0.5) * 5; j < 3; j++) px[i + j] += d;
    data.set(px, k * w * h * 4);
    let sum = 0;
    // A strong colour is as bright as its strongest part, or the lamp burns it out.
    for (let i = 0; i < px.length; i += 400) {
      const most = Math.max(px[i], px[i + 1], px[i + 2]);
      const full = most ? 1 - Math.min(px[i], px[i + 1], px[i + 2]) / most : 0;
      const light = px[i] * 0.3 + px[i + 1] * 0.6 + px[i + 2] * 0.1;
      sum += ((light + (most - light) * full) / 255) ** 2;
    }
    const dark = 0.32 / Math.max(0.01, sum / (px.length / 400));
    gain.push(Math.min(2.2, Math.max(0.5, dark ** (dark < 1 ? 0.85 : 0.45))));
    await breathe();
  }
  const t = new DataArrayTexture(data, w, h, COUNT);
  t.format = RGBAFormat;
  t.type = UnsignedByteType;
  t.colorSpace = NoColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = low ? 2 : 8;
  t.needsUpdate = true;
  r.initTexture(t);
  return { texture: t, gain };
}
