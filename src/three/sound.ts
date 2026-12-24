/**
 * No broken pixel ever leaves a shader. At the rim of a triangle the values handed to a pixel can lie outside the
 * triangle, and phones answer some sums (a root or power of something below nothing) with "not a number". One such pixel,
 * once blurred by depth of field or glow, is a black blot. Every shader made passes through here.
 */
import { Material } from "three";

const MAIN = /void\s+main\s*\(\s*(?:void)?\s*\)/;

type Made = { fragmentShader: string };

/** For materials with an `onBeforeCompile` of their own: to be called at its end. */
export function sound(s: Made) {
  const f = s.fragmentShader;
  const out = /\bout\s+vec4\s+o\s*;/.test(f) ? "o" : f.includes("gl_FragColor") || f.includes("#include <opaque_fragment>") ? "gl_FragColor" : "";
  if (!out || !MAIN.test(f)) return;
  // Textures are read with full precision too: phones take the least there is unless told otherwise.
  // Signs are kept: some of these pictures hold heights and speeds, not colours.
  s.fragmentShader = `#define pow(a,b) pow(abs(a),b)\n${f.replace(MAIN, "void drawn()").replace(/precision highp float;/, "precision highp float; precision highp sampler2D;")}\nvoid main(){ drawn(); ${out}=mix(vec4(0.),${out},lessThan(abs(${out}),vec4(6e4))); }`;
}

Material.prototype.onBeforeCompile = (s: Made) => sound(s);
