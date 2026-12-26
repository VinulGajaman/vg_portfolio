/**
 * A house-sized drop of black liquid that hangs over the sea. It is traced per pixel, so that the ocean before the Tech
 * Stack and the scene itself draw it with the same code. In the scene it sets to stone (chapters/lava.ts), and the beat
 * that starts here goes on in the giant. Lengths in metres.
 */
import { Quaternion, Vector2, Vector3 } from "three";
import { TILE, type Ocean } from "./ocean";
import { f, lerp } from "./util";

/** Radius of the resting ball. */
export const BALL = 3.6;

/** Needs NOISE, SEA and SKY before it, and `air` after it. */
export const LIQUID = (low: boolean) => /* glsl */ `
uniform vec3 uC; uniform vec2 uForm; uniform float uShK; float hitT=1e6, dropT=0.;
/* uForm: its radius, and how flat it is. */
float body(vec3 p){ vec3 q=p-uC; q.y*=1.-uForm.y; q.xz*=1.+.5*uForm.y; return length(q)-uForm.x; }
/* Four corners, for the slope of a surface. */ vec3 corner(int i){ return i==0?vec3(1.,-1.,-1.):i==1?vec3(-1.,-1.,1.):i==2?vec3(-1.,1.,-1.):vec3(1.); }
/* Shadow that it throws on this point of the water: seen from the sun it is a disc. */
float shaded(vec3 p){ vec3 o=p-uC; float b=dot(o,uS); if(b>0.) return 1.; o-=uS*b; return mix(1.,smoothstep(-.35,.45,length(o)-uForm.x),uShK); }
/* What the liquid mirrors: sky, sun, and the sea under it. */
/* Behind the visitor the evening sky glows too, softer: without it the near side would mirror nothing. */
vec3 heaven(vec3 r){ float k=smoothstep(-.15,.45,r.z); vec3 b=normalize(vec3(r.x*.8+.25,r.y*.9,-abs(r.z)-.05)); return vec3(.040,.0105,.0024)*exp(-abs(r.y-.08)*5.)+mix(sky(r),sky(b)*1.15+vec3(.075,.020,.0045)*exp(-abs(r.y-.10)*7.),k); }
/* cone: how fast the reflections in neighbouring pixels spread. */
vec3 around(vec3 p,vec3 r,float cone){
  if(r.y>0.) return heaven(r)+min(disc(r),vec3(7.))/(1.+cone*30.); float t=max(p.y,.1)/max(-r.y,.004); vec2 q=p.xz+r.xz*min(t,400.); float l=clamp(log2(t*(.05+cone*23.*(1.+t/max(p.y,.5)))+1.),0.,8.); float wide=1./(1.+cone*40.); vec2 s=textureLod(tW,q/${f(TILE)},l).rg*.8+textureLod(tW,(q.yx*vec2(1.,-1.)+uTime*.2)/${f(TILE * 0.31)},l+1.).rg*.55;
  vec3 n=normalize(vec3(-s.x,1.,-s.y)), v=reflect(r,n); v.y=abs(v.y)+.03; v=normalize(v); float F=.02+.98*pow(1.-max(dot(-r,n),0.),5.); vec3 c=heaven(v)*F*1.6+vec3(.0085,.0070,.0060)+min(uSunC*pow(max(dot(v,uS),0.),420.*wide+20.)*3.*wide,vec3(4.))*F; return mix(c,heaven(normalize(vec3(r.x,.004,r.z))),1.-exp(-t*.013));
}
vec3 lit(vec3 p,vec3 n,vec3 V,float t){
  float nv=max(-dot(n,V),0.); vec3 r=reflect(V,n); float F=.44+.56*pow(1.-nv,5.);
  /* It mirrors itself too: whatever the ray meets close by is black liquid. */
  float o=1., s=.12; for(int i=0;i<${low ? 4 : 6};i++){ o=min(o,.5+.5*body(p+r*s)/(s*.22)); s*=1.9; } o=clamp(o,0.,1.); o=o*o*(3.-2.*o);
  return around(p,r,uPx*t*1.2/max(nv,.10))*F*mix(.12,1.,o)*vec3(1.,.93,.88)+vec3(.0065,.0045,.0038)*(.5+.5*n.y);
}
/* The drop along a ray, with how much of the pixel it covers. */
vec4 drop(vec3 d){
  dropT=1e5; vec3 o=uEye-uC; float B=uForm.x+1.7, b=dot(o,d), h=b*b-dot(o,o)+B*B; if(h<0.) return vec4(0.); h=sqrt(h); float t=max(-b-h,.02), T=-b+h; if(T<t) return vec4(0.);
  float m=1e3, tm=t; bool hit=false; for(int i=0;i<${low ? 80 : 140};i++){ float g=body(uEye+d*t), w=g/(uPx*t); if(w<m){ m=w; tm=t; } if(w<.35){ hit=true; break; } t+=max(g*.92,uPx*t*.3); if(t>T) break; }
  float a=hit?1.:clamp(1.2-m,0.,1.)*step(m,1.2); if(a<=0.) return vec4(0.); dropT=tm; vec3 p=uEye+d*tm; float e=max(.0035,uPx*tm*.75); vec3 n=vec3(0.); for(int i=0;i<4;i++){ vec3 k=corner(i); n+=k*body(p+k*e); } n=normalize(n+1e-9); n=normalize(n-d*max(dot(n,d)+.01,0.)); return vec4(lit(p,n,d,tm),a);
}
/* The same, seen in the water: its true image, softened by the small waves. */
vec3 mirrored(vec3 o,vec3 r,float sg){
  vec3 up=sky(r); vec3 q=o-uC; float B=uForm.x+2.1, b=dot(q,r), h=b*b-dot(q,q)+B*B; if(h<0.) return up; h=sqrt(h); float t=max(-b-h,.05), T=-b+h, m=9., tm=t; if(T<t) return up;
  for(int i=0;i<${low ? 16 : 26};i++){ float g=body(o+r*t), w=g/(t*(.004+sg*.8)); if(w<m){ m=w; tm=t; } if(g<.02||t>T) break; t+=max(g*.95,.05); } float a=1.-smoothstep(-.2,1.,m); if(a<=0.) return up;
  vec3 p=o+r*tm; vec3 n=vec3(0.); for(int i=0;i<4;i++){ vec3 k=corner(i); n+=k*body(p+k*.02); } n=normalize(n+1e-7); float nv=max(-dot(n,r),0.); vec3 v=reflect(r,n); v.y=abs(v.y);
  return mix(up,vec3(.004,.003,.0026)+heaven(normalize(v))*(.40+.6*pow(1.-nv,5.))*.9,a);
}
#define MIRROR(r,p,s,sg,t) mirrored(vec3(p.x,0.,p.y),r,sg)
#define SHADE(p) shaded(vec3(p.x,0.,p.y))
#define HIT(t) hitT=t;
`;

/** What one looks at: the drop, or the world behind it. */
export const VIEW = "vec3 view(vec3 d){ vec4 c=drop(d); if(c.a>.995) return c.rgb; vec3 w=air(d); return dropT>hitT?w:mix(w,c.rgb,c.a); }";

/** Under water: how much sun the drop leaves over this point of the surface. */
export const SHADOW = "uniform vec3 uC; uniform vec2 uForm; uniform float uShK; float under(vec3 p){ vec3 o=p-uC; float b=dot(o,uS); if(b>0.) return 1.; o-=uS*b; return mix(1.,smoothstep(-.8,.9,length(o)-uForm.x),uShK*.75); }";

/** Beats in a second. */
export const PULSE = 0.74;

export class Liquid {
  /** Its place at rest. */
  readonly home = new Vector3();
  readonly s = { uC: { value: new Vector3() }, uForm: { value: new Vector2(BALL, 0) }, uShK: { value: 1 } };
  /** How the body is turned. */
  readonly turn = new Quaternion();
  /** Beats so far, and the strength of what one feels now: boom, boom, and a rest. */
  beats = 0;
  thump = 0;

  constructor(private ocean: Ocean) {}

  settle(portrait: number) {
    this.home.set(lerp(3.4, -0.6, portrait), 5.3, lerp(-26, -30, portrait));
  }

  /** radius: of the body; lift: metres higher than at rest; quick: how fast it beats. */
  step(dt: number, portrait: number, radius = BALL, lift = 0, quick = 1) {
    const { s, home } = this;
    this.settle(portrait);
    const t = this.ocean.time;
    this.beats += dt * PULSE * quick;
    const k = this.beats % 1;
    const hit = (at: number, w: number) => {
      const x = k - at;
      // It swells, it does not flash.
      return x < 0 ? 0 : (x / w) ** 2 * Math.exp(2 - (2 * x) / w);
    };
    this.thump = hit(0, 0.11) + 0.72 * hit(0.29, 0.12);
    // However it breathes up and down, its lowest point keeps clear of the waves.
    const least = radius + 0.75;
    const over = home.y + lift + 0.16 * Math.sin(t * 0.42) - least;
    s.uC.value.set(home.x, least + (over + Math.sqrt(over * over + 0.05)) / 2, home.z);
    s.uForm.value.set(radius, 0.012 * Math.sin(t * 0.9));
  }
}
