/** The light of the night drive. Road, rock, sea and car all ask the same few functions, so every reflection fits what is really there. */
import { NOISE } from "../glsl";
import { f } from "../util";
import { LOOP, RADIUS, ROWS, SPACE } from "./road";

/** Lanterns and their light. */
export const EMBER = "vec3(1.,.335,.085)";

/** Sky and mist by direction. uDawn: 0 night with the last glow of the day … 1 the sun is up. */
export const HEAVEN = /* glsl */ `
uniform vec3 uSun; uniform float uDawn,uTime,uDusk;
float az(vec3 d){ return dot(normalize(vec3(d.x,0.,d.z)+1e-5),normalize(vec3(uSun.x,0.,uSun.z)))*.5+.5; }
/* What the mist looks like in this direction: never without colour, never black. */
vec3 haze(vec3 d){ float a=az(d), y=max(d.y,0.); vec3 c=mix(vec3(.074,.0375,.0385),vec3(.46,.130,.038),pow(a,3.2)); vec3 m=mix(vec3(.175,.092,.088),vec3(1.10,.40,.140),pow(a,2.6)); c=mix(c,m,uDawn); c=mix(c,dot(c,vec3(.42,.46,.12))*vec3(1.10,1.0,1.16),uDusk*.62*(1.-smoothstep(.35,.95,a))); return c*(1.-.35*smoothstep(0.,.5,y)); }
vec3 heaven(vec3 d){ float y=max(d.y,0.), o=acos(clamp(dot(d,uSun),-1.,1.)); vec3 top=mix(vec3(.0205,.0140,.0200),vec3(.100,.066,.082),uDawn); top=mix(top,vec3(.0300,.0315,.0460),uDusk*.85); vec3 c=mix(haze(vec3(d.x,0.,d.z)),top,1.-exp(-y*mix(4.6,3.2,uDawn)));
  c+=exp(-o*mix(3.4,2.6,uDawn))*exp(-y*3.2)*mix(vec3(.72,.205,.050),vec3(1.5,.52,.150),uDawn); return c; }
`;

/** The full sky: clouds lit from below, stars, and the sun itself. Only for the picture, not for reflections. */
export const CLOUDS = /* glsl */ `
float fb(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
vec3 skies(vec3 d){ vec3 c=heaven(d); float y=max(d.y,0.); float o=acos(clamp(dot(d,uSun),-1.,1.));
  vec2 g=vec2(dot(d.xz,normalize(uSun.xz)),dot(d.xz,normalize(vec2(-uSun.z,uSun.x))))/(1.2+d.y)*190.; vec2 k=floor(g); float h=h21(k); vec2 q=fract(g)-.5-(vec2(h21(k+3.1),h21(k+7.7))-.5)*.7; float w=max(fwidth(g.x),fwidth(g.y))+1e-4; float star=step(.955,h)*exp(-pow(length(q)/max(.10*(h*22.-20.6),w*.8),2.))*min(1.,.02/(w*w))*(.65+.35*sin(uTime*(1.+3.*h21(k+1.))+h*90.));
  c+=vec3(1.,.80,.62)*star*.9*(1.-uDawn)*smoothstep(.02,.22,d.y);
  if(d.y>.004){ vec2 u=d.xz/(d.y+.10); u=vec2(dot(u,normalize(uSun.xz)),dot(u,vec2(-uSun.z,uSun.x)/length(uSun.xz)))*vec2(1.5,.55)+vec2(uTime*.006,0.); float n=fb(u*.8+fb(u*.5+3.)*1.7); float cl=smoothstep(.42,.80,n)*smoothstep(.004,.09,d.y);
    vec3 lit=mix(vec3(.62,.135,.028),vec3(1.9,.62,.20),uDawn)*exp(-o*mix(1.7,1.3,uDawn))+mix(vec3(.022,.0135,.0165),vec3(.16,.095,.100),uDawn); c=mix(c,c*.35+lit*(.35+2.6*cl*(1.-cl)),cl*.82); }
  // Far coast: two headlands in the mist, the lights of a small town, and a lighthouse that turns.
  if(d.y<.09){ float x=atan(d.x*uSun.z-d.z*uSun.x,d.x*uSun.x+d.z*uSun.z); float side=smoothstep(.34,.62,x)*smoothstep(1.75,1.05,x)+smoothstep(-.52,-.85,x)*smoothstep(-2.1,-1.3,x)*1.15; float ridge=side*(.016+.030*fb(vec2(x*3.1+4.,1.))+.012*vn(vec2(x*19.,3.))), back=(smoothstep(.2,.9,x)+smoothstep(-.35,-1.1,x))*(.012+.050*fb(vec2(x*2.1+9.,5.))); float w=fwidth(d.y)+1e-4; vec3 h=haze(vec3(d.x,0.,d.z)); c=mix(c,h*.80,smoothstep(w,-w,d.y-back)*.55); float in1=smoothstep(w,-w,d.y-ridge); c=mix(c,h*mix(.36,.52,uDawn),in1*.92);
    vec2 g=vec2(x*230.,d.y*230.); vec2 k=floor(g); float e=h21(k+61.); vec2 q=fract(g)-.5-(vec2(h21(k+4.),h21(k+8.))-.5)*.6; float pw=max(max(fwidth(g.x),fwidth(g.y)),.12); float town=step(.80+.12*smoothstep(1.,3.2,g.y),e)*smoothstep(.62,.78,x)*smoothstep(1.32,1.05,x)*step(d.y,ridge*.62); c+=vec3(1.,.52,.20)*town*exp(-dot(q,q)/(pw*pw*.35))*min(1.,.05/(pw*pw))*(1.7+.6*sin(uTime*2.+e*90.))*(1.-.85*uDawn);
    vec2 l=vec2(x-.585,d.y-.0125); float turn=uTime*.85, face=cos(turn); float lamp=pow(max(face,0.),40.); c+=vec3(1.,.72,.44)*(exp(-dot(l,l)*2.6e5)*(.8+16.*lamp)+exp(-length(l)*38.)*.9*lamp)*(1.-.7*uDawn); float s1=sin(turn); float beam=exp(-abs(l.y)/(.0012+abs(l.x)*.028))*exp(-abs(l.x)*2.4/max(abs(s1),.12))*step(0.,l.x*s1)*smoothstep(-.02,.02,abs(l.x)); c+=vec3(1.,.55,.26)*beam*.20*(1.-uDawn)*(.35+.65*abs(s1)); }
  float disc=smoothstep(.0300,.0288,o); c=mix(c,vec3(9.,3.6,1.15),disc*smoothstep(-.02,.02,uSun.y)*smoothstep(-.004,.004,d.y)); return c; }
`;

/** Which lanterns burn already: k is the number of the lantern in its row, counted from the first at d = 0. */
const ROW = /* glsl */ `
uniform float uA,uRow; uniform vec2 uWave;
float ahead(float d){ return mod(d-uA+${f(LOOP / 2)},${f(LOOP)})-${f(LOOP / 2)}; }
/* uWave: a wave of light that runs away from the car, where it is and how strong. */
float burns(float d){ float a=ahead(d), w=(a-uWave.x)/32.; return smoothstep(0.,1.,uRow*(1.+7.)-abs(a)/42.)*(1.+uWave.y*exp(-w*w)); }
`;
/**
 * For everything that is part of the island. vR: metres along the road, metres to the right, height over it.
 * The rows repeat, so the nearest lanterns are known without a list of them.
 */
export const LANTERNS = (low: boolean) => /* glsl */ `
${ROW}
/* n: which way the face looks, in the directions of the road: along, up, right. */
vec3 lit(vec3 r,vec3 n){ float s=0.; for(int j=0;j<2;j++){ float o=j==0?0.:.5; float k0=floor(r.x/${f(SPACE)}-o+.5); for(int i=-1;i<=1;i++){ float d=(k0+float(i)+o)*${f(SPACE)}; vec3 l=vec3(d-r.x,${f(ROWS.high)}-r.z,(j==0?${f(ROWS.right)}:${f(ROWS.left)})-r.y); float q=dot(l,l); s+=burns(d)*max(dot(l,n)/sqrt(q)*.86+.14,0.)/(q+.35); } } return ${EMBER}*s*6.8; }
/* The same lanterns seen in a wet road or in the sea: long upright strokes. rough: how far the surface scatters. */
vec3 strokes(vec3 r,vec3 v,float rough){ vec3 s=vec3(0.); for(int j=0;j<2;j++){ float o=j==0?0.:.5; float k0=r.x/${f(SPACE)}-o; float g=sign(v.x); k0=g>0.?ceil(k0):floor(k0); for(int i=0;i<${low ? 4 : 7};i++){ float d=(k0+g*float(i)+(-g)*0.+o)*${f(SPACE)}; vec3 l=vec3(d-r.x,${f(ROWS.high)}-r.z,(j==0?${f(ROWS.right)}:${f(ROWS.left)})-r.y); float t=dot(l,v); if(t<=0.) continue; vec3 e=l-v*t; float w=.20+rough*t*.16, h=.34+rough*t*1.35; float q=(e.x*e.x+e.z*e.z)/(w*w)+e.y*e.y/(h*h); s+=burns(d)*exp(-q)*(.075/(w*h)); } } return ${EMBER}*s*2.6; }
`;

/** The two headlights: what arrives at a place in the world. uCarI: world → car. */
export const BEAMS = /* glsl */ `
uniform mat4 uCarI; uniform float uHead;
float lamp1(vec3 q){ float z=-q.z; if(z<.05) return 0.; float x=q.x/z, y=q.y/z; float low=exp(-x*x*4.5)*smoothstep(.012,-.022,y+.02*smoothstep(-.1,.3,x))/(1.+y*y*170.), high=exp(-x*x*26.-y*y*90.); return (low+high*.9)/(z*z+2.2)*smoothstep(.05,.6,z); }
vec3 beams(vec3 p){ if(uHead<.001) return vec3(0.); vec3 q=(uCarI*vec4(p,1.)).xyz-vec3(.03,.62,-.92); return vec3(1.,.78,.56)*420.*uHead*(lamp1(q-vec3(.86,0.,0.))+lamp1(q+vec3(.86,0.,0.))); }
/* Where the car stands on the road it is dark. */
float under(vec3 p){ vec3 q=(uCarI*vec4(p,1.)).xyz; vec2 e=abs(q.xz-vec2(.03,.98))-vec2(.92,2.05); float d=length(max(e,0.))+min(max(e.x,e.y),0.); return mix(1.,smoothstep(-.30,.62,d)*.93+.07,smoothstep(1.,.0,abs(q.y))); }
`;

/**
 * The lanterns pour out of the sky into the sea, far enough away to be reckoned by direction alone, in the car's space.
 * uRing: how strong the fall is, turn of the spiral, how much of the spiral is left, metres fallen. uFall: where it stands, x and z.
 */
export const FALL = /* glsl */ `
uniform vec4 uRing; uniform vec2 uFall;
vec3 fall(vec3 d,float rough){ if(uRing.x<.002) return vec3(0.); float l=length(d.xz)+1e-4; vec2 h=d.xz/l; float c=dot(h,uFall); if(c<.2) return vec3(0.); float x=h.x*uFall.y-h.y*uFall.x, y=d.y/l; float w=.030+rough*.45; float col=exp(-x*x/(w*w))*smoothstep(-.22-rough,-.10+rough*.3,y)*smoothstep(1.5+rough,.8,y); vec2 g=vec2(x*46.,y*26.+uRing.w*.35); vec2 k=floor(g), f=fract(g)-.5; f-=(vec2(h21(k+2.),h21(k+9.))-.5)*.5; float s=.20+rough*1.2; float dots=exp(-dot(f,f)/(s*s))*min(1.,.07/(s*s)); vec2 e=vec2(x,y-.95); float disc=exp(-dot(e,e)/(.09+rough*.3))*uRing.z; return ${EMBER}*uRing.x*(col*(.8+5.*dots)*min(1.,.10/w+.2)+disc*(.25+3.*dots)); }
vec3 fallE(vec3 n){ return ${EMBER}*uRing.x*(max(dot(n,normalize(vec3(uFall.x,.35,uFall.y)))*.75+.25,0.)+.35*max(n.y,0.)); }
`;

export const COMMON = `${NOISE}uniform vec3 uEye;\n${HEAVEN}${BEAMS}`;
export { RADIUS };

/** How much of the paper world is still there, where its own distance is a: the far hills go first, the nearest last. */
export const STILL = `uniform float uPaper; uniform sampler2D tPaper; uniform vec2 uRes; float still(float a){ return smoothstep(0.,1.,uPaper*1.7-.7*clamp(log2(1.+a)*.1,0.,1.)); }`;
