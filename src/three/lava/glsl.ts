/** Shader parts that everything in the lava shares: heat as light, noise in space, places of the pieces, the moved sea. */
import { Data3DTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat, RepeatWrapping, RGFormat, UnsignedByteType } from "three";
import { f, rng } from "../util";
import { REACH } from "./waves";

/** A block of random numbers: read softly it is noise in space, for one look-up. */
export function grain() {
  const r = rng(77);
  const t = new Data3DTexture(new Uint8Array(32 ** 3).map(() => r() * 255), 32, 32, 32);
  Object.assign(t, { format: RedFormat, type: UnsignedByteType, minFilter: LinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping, wrapR: RepeatWrapping, unpackAlignment: 1, needsUpdate: true });
  return t;
}

/**
 * How a skin of water tears: the higher one asks, the less of it is left. First it is whole, then holes open in it, then
 * it is a net, then threads, and last only the knots: drops. Two sizes of it, one in each channel; it repeats.
 */
export function net(N = 256) {
  const data = new Uint8Array(N * N * 2);
  for (const [c, n] of [[0, 9], [1, 23]]) {
    const r = rng(40 + c);
    const X = Float32Array.from({ length: n * n }, () => 0.1 + 0.8 * r());
    const Y = Float32Array.from({ length: n * n }, () => 0.1 + 0.8 * r());
    // No two holes are of one size, and none is round.
    const S = Float32Array.from({ length: n * n }, () => 0.55 * r() ** 2);
    const w = 2 * Math.PI;
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const [p0, q0] = [(x / N) * w, (y / N) * w];
        const u = (x / N) * n + 0.42 * Math.sin(q0 * 3 + 2 * Math.sin(p0 * 2)) + 0.22 * Math.sin(q0 * 7 + p0 * 4 + 1) + 0.10 * Math.sin(p0 * 17 - q0 * 13);
        const v = (y / N) * n + 0.42 * Math.sin(p0 * 3 + 2 * Math.sin(q0 * 2) + 2) + 0.22 * Math.sin(p0 * 8 - q0 * 5) + 0.10 * Math.sin(q0 * 19 + p0 * 11);
        const [i, j] = [Math.floor(u), Math.floor(v)];
        let [a, b, d] = [9, 9, 9];
        for (let k = 0; k < 25; k++) {
          const [p, q] = [i + (k % 5) - 2, j + Math.floor(k / 5) - 2];
          const o = ((q + n) % n) * n + ((p + n) % n);
          const l = Math.hypot(p + X[o] - u, q + Y[o] - v) - S[o];
          if (l < a) [a, b, d] = [l, a, b];
          else if (l < b) [b, d] = [l, b];
          else if (l < d) d = l;
        }
        data[(y * N + x) * 2 + c] = 255 * Math.max(0, Math.min(1, 1 - 0.62 * (b - a) - 0.50 * (d - a)));
      }
  }
  const t = new DataTexture(data, N, N, RGFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

export const HEAT = /* glsl */ `
uniform sampler3D tN;
float n3(vec3 p){ return textureLod(tN,(p+.5)/32.,0.).r; }
float f3(vec3 p){ return n3(p)*.55+n3(p*2.07+3.1)*.28+n3(p*4.31+7.7)*.17; }
/* Light of hot stone: 0 cold, .5 glows, 1 as hot as it gets. Ember, never yellow. */
vec3 ember(float k){ k=clamp(k,0.,1.25); return pow(k,2.3)*2.0*mix(vec3(1.,.045,.003),vec3(1.,.215,.036),smoothstep(.30,1.05,k)); }
/* The skin of the melt at a place of the ball: how hot it is. Cooler islands drift on it and tear. */
float melt(vec3 q,float t){ vec3 w=vec3(n3(q*.62+t*.050),n3(q*.62+9.-t*.043),n3(q*.62+vec3(17.,t*.06,3.)))-.5; vec3 p=q*.95+w*2.3+vec3(0.,t*.09,0.); float a=f3(p*1.25), skin=smoothstep(.445,.505,f3(p*.85+31.)+.05*(a-.5)), r=1.-abs(2.*n3(p*2.3+5.)-1.), s=1.-abs(2.*n3(p*5.1+2.)-1.); return mix(.60+.80*(a-.42)+.10*pow(s,4.),.13+.16*a+.58*pow(r,12.)+.16*pow(s,12.),skin*.96); }
`;

/** Place of a piece: where, how large; how turned; its heat, and more. */
export const POSE = /* glsl */ `
uniform sampler2D tPose;
vec4 pose(float id,int row){ return texelFetch(tPose,ivec2(int(id+.5),row),0); }
vec3 spun(vec4 q,vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
`;

/** The sea with what has fallen into it: height, its slope, foam. */
export const SWELL = /* glsl */ `
uniform sampler2D tSwell; uniform vec2 uSwO; uniform float uPeak;
vec4 swell(vec2 p){ vec2 q=(p-uSwO)/${f(REACH)}, u=sign(q)*sqrt(abs(q)); return textureLod(tSwell,u*.5+.5,0.)*smoothstep(1.,.93,max(abs(u.x),abs(u.y))); }
`;
