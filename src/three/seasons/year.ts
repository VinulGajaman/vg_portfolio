/**
 * One old tree, four seasons. t counts screens from the end of the Work: 0 … SEASONS + 1. The sun crosses the sky once
 * while the four of them pass: up out of the sea in the snow, high in summer, down again behind the burning leaves.
 */
import { Color, Matrix4, Vector2, Vector3, Vector4 } from "three";
import type { U } from "../drive/world";
import { glide } from "../glide";
import { ss } from "../util";

/** Foot of the tree in the world of the Work: on the tall rock behind the last row, where the lens looks to anyway. */
export const FOOT = new Vector3(46, 53, -398);
/** The sea of clouds lies so far under the tree. */
export const CLOUD = -15;
/** The end of a branch, and the twig on it that the lens goes to when the snow melts. */
export const BRANCH = new Vector3(7.32, 6.58, -1.42);
export const TWIG = new Vector3(7.95, 6.42, -1.62);

const RAD = Math.PI / 180;
type Key = { t: number; az: number; el: number; sun: number[]; zen: number[]; hor: number[]; glow: number[]; gnd: number[] };
const KEYS: Key[] = [
  { t: 0, az: 149.7, el: 1.6, sun: [2.2, 0.85, 0.34], zen: [0.05, 0.042, 0.058], hor: [0.42, 0.2, 0.135], glow: [1.1, 0.4, 0.14], gnd: [0.09, 0.055, 0.048] },
  { t: 1.4, az: 148, el: 5.5, sun: [3.4, 1.55, 0.72], zen: [0.15, 0.165, 0.25], hor: [0.86, 0.5, 0.36], glow: [1.5, 0.62, 0.27], gnd: [0.3, 0.2, 0.18] },
  { t: 2.9, az: 146, el: 13, sun: [3.3, 1.95, 1.18], zen: [0.225, 0.3, 0.44], hor: [0.94, 0.7, 0.6], glow: [1.3, 0.66, 0.36], gnd: [0.36, 0.33, 0.38] },
  { t: 4.3, az: 140, el: 17, sun: [3.5, 2.2, 1.4], zen: [0.225, 0.315, 0.46], hor: [0.95, 0.74, 0.64], glow: [1.3, 0.7, 0.4], gnd: [0.37, 0.34, 0.38] },
  { t: 5.5, az: 118, el: 30, sun: [3.7, 2.8, 2.0], zen: [0.19, 0.335, 0.52], hor: [0.93, 0.83, 0.78], glow: [1.0, 0.68, 0.44], gnd: [0.38, 0.33, 0.33] },
  { t: 7.7, az: 38, el: 56, sun: [4.6, 3.8, 2.8], zen: [0.15, 0.32, 0.55], hor: [0.84, 0.91, 0.98], glow: [0.7, 0.6, 0.45], gnd: [0.5, 0.52, 0.5] },
  { t: 8.8, az: -10, el: 44, sun: [4.8, 3.5, 2.3], zen: [0.17, 0.25, 0.39], hor: [0.88, 0.73, 0.64], glow: [0.9, 0.56, 0.33], gnd: [0.46, 0.41, 0.37] },
  { t: 10, az: -56, el: 11, sun: [5.6, 2.25, 0.78], zen: [0.27, 0.175, 0.2], hor: [0.72, 0.36, 0.225], glow: [1.15, 0.42, 0.13], gnd: [0.34, 0.21, 0.18] },
  { t: 11.3, az: -60, el: 6, sun: [5.3, 1.8, 0.53], zen: [0.235, 0.14, 0.165], hor: [0.7, 0.31, 0.175], glow: [1.3, 0.42, 0.115], gnd: [0.27, 0.15, 0.13] },
  { t: 13, az: -62, el: 2.5, sun: [4.2, 1.2, 0.3], zen: [0.12, 0.07, 0.085], hor: [0.52, 0.21, 0.11], glow: [1.4, 0.43, 0.11], gnd: [0.14, 0.07, 0.055] },
];
const light = glide(KEYS.map((k) => k.t), KEYS.map((k) => [k.az, k.el, ...k.sun, ...k.zen, ...k.hor, ...k.glow, ...k.gnd]));

export const year = (): U => ({
  uFoot: { value: FOOT }, uS: { value: new Vector3(0, 1, 0) }, uSunL: { value: new Color() }, uZen: { value: new Color() }, uHor: { value: new Color() }, uGlowL: { value: new Color() }, uGnd: { value: new Color() },
  uAloft: { value: 0 },
  /* The large sun of the end: how much of it, its radius, how bright, how soft its edge; and how red. */
  uEmb: { value: new Vector4(0, 0.023, 1, 0.05) }, uRed: { value: 0 },
  /* Snow, blossom, green, fire, and how much of it has let go. */
  uSnow: { value: 1 }, uBloom: { value: 0 }, uGreen: { value: 0 }, uBurn: { value: 0 }, uLoose: { value: 0 },
  /* The wind: where to (x, z), how strong, and a jolt from the hand. */
  uWind: { value: new Vector4(1, 0, 0.5, 0) }, uAir: { value: 0 },
  /* The lamps of the studio: how bright the silk and the lenses are on the tree; where from (seasons in the hall). */
  uStu: { value: new Vector2() }, uStA: { value: new Vector3() }, uStB: { value: new Vector3() }, uStC: { value: new Vector3() },
  /* The lamp that follows the hand: where, how bright; which way, how wide. */
  uStH: { value: new Vector4() }, uStD: { value: new Vector4(0, -1, 0, 1) },
  uShM: { value: new Matrix4() }, tSh: { value: null }, uShPx: { value: new Vector2() },
});

/** What the year looks like at t. */
export function tell(u: U, t: number) {
  (u.uEmb.value as Vector4).x = 0;
  const k = light(t);
  const [az, el] = [k[0] * RAD, k[1] * RAD];
  (u.uS.value as Vector3).set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  ["uSunL", "uZen", "uHor", "uGlowL", "uGnd"].forEach((n, i) => (u[n].value as Color).setRGB(k[2 + i * 3], k[3 + i * 3], k[4 + i * 3]));
  u.uAloft.value = ss(0.4, 2.1, t);
  u.uSnow.value = 1 - ss(4.55, 5.6, t);
  u.uBloom.value = ss(4.85, 6.0, t);
  u.uGreen.value = ss(6.65, 7.65, t);
  u.uBurn.value = ss(8.75, 9.95, t);
  u.uLoose.value = 0.12 * ss(9.6, 11, t) + 0.88 * ss(11.05, 12.3, t);
}

/** Needs NOISE and, for `round`, HEAVEN: what the sky gives, and what the sun gives past everything that stands before it. */
export const YEAR = /* glsl */ `
uniform vec3 uFoot,uS,uSunL,uZen,uHor,uGlowL,uGnd; uniform float uAloft,uRed; uniform vec4 uEmb;
vec3 dome(vec3 d){ float y=max(d.y,0.), o=acos(clamp(dot(d,uS),-1.,1.)); vec3 c=mix(uHor,uZen,1.-exp(-y*2.1)); c+=uGlowL*(exp(-o*5.5)*.75+exp(-o*1.9)*.30*exp(-y*1.6)); if(uEmb.x>0.){ float q=max(o/uEmb.y-.92,0.); vec3 k=mix(vec3(1.,.165,.012),vec3(.92,.085,.006),uRed)*uEmb.z*(.46*exp(-q*1.7)+.105*exp(-q*.5)); c=mix(c,k+uZen*.55+uHor*.10*exp(-y*3.),uEmb.x); } return c; }
/* All the light that comes from everywhere on to a face that looks along n. */
vec3 round2(vec3 n){ float y=n.y*.5+.5; vec3 c=mix(uGnd,mix(uHor,uZen,.45),smoothstep(0.,1.,y)); return c+uGlowL*.22*max(dot(n,uS),0.); }
uniform vec2 uStu; uniform vec3 uStA,uStB,uStC; uniform vec4 uStH,uStD;
vec3 lamps4(vec3 p,vec3 n){ if(uStu.x+uStu.y<.001) return vec3(0.); vec3 h=vec3(0.); if(uStH.w>.002){ vec3 l=uStH.xyz-p; float q=dot(l,l); l/=sqrt(q); float c=dot(-l,uStD.xyz), x=sqrt(max(1.-c*c,0.))/max(c,.01)/uStD.w; h=vec3(1.,.73,.50)*uStH.w*(.5*exp(-x*x*5.)+.5*smoothstep(1.,.62,x))*max(dot(l,n),0.)*1500./(q+60.); } vec3 a=normalize(uStA-p), b=normalize(uStB-p), c=normalize(uStC-p); return uStu.x*vec3(1.,.775,.585)*(.22+.78*max(dot(n,a)*.7+.3,0.))+uStu.y*vec3(1.,.73,.50)*(max(dot(n,b),0.)+max(dot(n,c),0.)*.8)+h; }
uniform sampler2D tSh; uniform mat4 uShM; uniform vec2 uShPx;
float sh1(vec2 p,float z){ return step(z,texture2D(tSh,p).r); }
/* 1: in the sun. wide: how soft, in points of the map. */
float sunny(vec3 p,float bias,float wide,float turn){ vec4 q=uShM*vec4(p,1.); q.xyz=q.xyz*.5+.5; if(q.x<.002||q.y<.002||q.x>.998||q.y>.998||q.z>.999) return 1.; q.z-=bias; float c=cos(turn),s=sin(turn); mat2 m=mat2(c,s,-s,c)*wide; float a=0.; a+=sh1(q.xy+m*vec2(.35,.1)*uShPx,q.z); a+=sh1(q.xy+m*vec2(-.6,.55)*uShPx,q.z); a+=sh1(q.xy+m*vec2(-.2,-.85)*uShPx,q.z); a+=sh1(q.xy+m*vec2(.9,-.45)*uShPx,q.z); return a*.25; }
`;
/** The wind in the wood: how far a place of the tree is moved. Twigs go with the branch they grow on. */
export const WIND = /* glsl */ `
uniform vec4 uWind; uniform float uAir;
vec3 swing(vec3 p){ float r=length(p.xz), k=smoothstep(1.5,9.,r+p.y*.45); k*=k; vec3 d=vec3(uWind.x,0.,uWind.y); float a=uAir*.9+dot(p.xz,uWind.xy)*-.22; float s=(sin(a)+.45*sin(a*2.3+p.x*.4+p.z*.3))*.5; vec3 o=d*k*uWind.z*(.10+.12*s); o.y-=k*uWind.z*.035*(1.+s); o+=vec3(sin(uAir*9.+p.z),cos(uAir*11.+p.x),sin(uAir*10.+p.y))*uWind.w*k*.10; return o; }
`;

/** Needs YEAR, NOISE and uTime: the whole sky in direction d, its clouds and its sun. */
export const SKY4 = /* glsl */ `float fb(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
    vec3 sky4(vec3 d){ vec3 c=dome(d); float o=acos(clamp(dot(d,uS),-1.,1.));
      // High thin ice clouds, combed by the wind, and one layer of small ones.
      if(d.y>.01){ vec2 p=d.xz/(d.y+.14); vec2 q=vec2(p.x*.75+p.y*.66,p.y*.75-p.x*.66)*vec2(.55,1.9)+uTime*.003; float n=fb(q+fb(q*.6+3.)*1.6), n2=fb(p*2.3+n*1.2+uTime*.004); float ci=smoothstep(.46,.86,n)*smoothstep(.01,.22,d.y), cu=smoothstep(.56,.80,n2)*smoothstep(.42,.6,n)*smoothstep(.02,.2,d.y); vec3 l=uSunL*(.085+.42*exp(-o*2.6))+mix(uHor,uZen,.35)*.9; c=mix(c,l,ci*.55); c=mix(c,l*1.08,cu*.5); }
      c+=uSunL*(smoothstep(uEmb.y*1.065,uEmb.y*.935,o)*5.+exp(-o*30.)*.55)*(1.-uEmb.x);
      // Seen through a long lens: a disc with a darker rim, redder where it stands deeper in the air, with thin bars of cloud before it.
      if(uEmb.x>0.){ float R=uEmb.y, k=1.-smoothstep(R*(1.-uEmb.w),R*(1.+uEmb.w),o); if(k>0.){ float h=(d.y-uS.y)/R, rim=sqrt(max(1.-min(o/R,1.)*min(o/R,1.),0.)); vec3 s=mix(vec3(1.5,.225,.016),vec3(1.15,.115,.008),smoothstep(.7,-.9,h)); s=mix(s,vec3(.74,.052,.006),uRed*.85)*(.72+.28*rim)*uEmb.z; float bar=smoothstep(.50,.78,vn(vec2(dot(d.xz,vec2(uS.z,-uS.x))/R*1.1+uTime*.012,h*7.+3.)))*smoothstep(.55,-.5,h)*(1.-uEmb.w); s*=1.-.55*bar; c=mix(c,s,k*uEmb.x); } } return c; }`;
