/** The look of paper: fibres, creases, light that falls on it and light that comes through it. */
import { NOISE } from "../glsl";

/** Low sun, straight ahead of the flight. */
export const SUNC = "vec3(1.,.470,.235)*4.5";

export const AIRC = /* glsl */ `
uniform vec3 uS,uEye; uniform float uTime,uDens,uNight,uDusk;
/* A face so small that it has no direction takes any. */
vec3 face(vec3 v){ float l=dot(v,v); return l>1e-30?v/sqrt(l):vec3(0.,1.,0.); }
vec3 airc(vec3 d){ float k=max(dot(d,uS)*.5+.5,0.); // By day, in the evening, at night: never without colour.
  vec3 low=mix(vec3(.066,.0125,.0050),vec3(.043,.0088,.0050),uDusk), high=mix(vec3(.52,.120,.030),vec3(.33,.064,.0165),uDusk);
  return (1.-.96*uNight)*(mix(low,high,pow(k,mix(3.4,5.,uDusk)))+vec3(1.10,.40,.125)*pow(k,mix(40.,70.,uDusk))*.55)+uNight*(vec3(.0085,.0021,.0013)+vec3(.062,.0135,.0036)*pow(k,6.)); }
vec3 airy(vec3 c,vec3 d,float t){ float k=1.-exp(-t*uDens); return clamp(mix(c,airc(d),k*k*(3.-2.*k)),0.,60.); }
`;

/** The sky is a light box: sheet behind sheet, each with a larger opening, and the light behind the last one. */
export const BOX = /* glsl */ `
uniform vec3 uPara; uniform sampler2D tFib;
float rim(float a,float i){ float t=uTime*.03; return 1.+.135*sin(a*2.+i*1.9+t)+.085*sin(a*3.-i*2.6-t*1.4)+.050*sin(a*7.+i*4.1+t*2.)+.020*sin(a*13.-i*1.3); }
vec3 box(vec3 d,out float open){
  vec3 R=normalize(cross(uS,vec3(0.,1.,0.))), U=cross(R,uS); vec2 p=vec2(dot(d,R),dot(d,U))*2./(1.06+dot(d,uS)); open=0.;
  vec3 c=vec3(0.); float before=1e3; float px=fwidth(p.x)+fwidth(p.y);
  // From the nearest sheet to the farthest: the first one that is not cut away here is seen.
  float seen=0.;
  for(int i=8;i>=0;i--){ float f=float(i); vec2 q=p-uPara.xy*(f+1.)*.016; q.y*=1.06; float a=atan(q.y,q.x), l=length(q); float r=(.085+.105*f+.030*f*f)*rim(a,f); float sd=l-r; float on=smoothstep(-px*.6,px*.6,sd);
    if(on>.001){ float k=f/8.; vec4 fb=textureLod(tFib,q*(2.4-k)+f*.37,1.); vec3 s=mix(vec3(.66,.178,.044),vec3(.088,.0165,.0068),pow(k,.62)); s.gb*=mix(vec2(1.),vec2(.84,.72),4.*k*(1.-k));
      // Light from the sheet behind comes round the cut and through the paper near it.
      s*=.62+.95*exp(-sd*(5.5-2.6*k))+.35*(fb.b-.5)+.10*sin(a*3.+f); s+=vec3(1.,.42,.13)*exp(-sd/(.0030+px))*mix(.95,.22,k);
      // The next sheet stands before it and keeps the light off.
      s*=1.-.62*exp(-max(before,0.)*mix(26.,9.,k)); c+=s*on*(1.-seen); seen+=on*(1.-seen); if(seen>.995) break; }
    before=-sd; }
  float l=length(p-uPara.xy*.016); float up=(1.-uNight)*(1.-uNight); vec3 s=(mix(vec3(.88,.255,.062),vec3(.60,.135,.030),uDusk)+up*(mix(vec3(5.,2.6,1.25),vec3(5.,1.55,.42),smoothstep(0.,.5,uNight))*smoothstep(.070,.062,l)+vec3(1.5,.62,.20)*exp(-l*mix(22.,30.,uDusk))))*(1.-.30*exp(-max(before,0.)*22.)); c+=s*(1.-seen); open=1.-seen; c*=mix(1.,.66,uDusk)*(1.-.90*uNight);
  // The sun goes down red.
  c+=open*smoothstep(.070,.062,l)*vec3(8.,1.35,.22)*uNight*(1.-uNight);
  // The night is black paper again, with pinholes in it.
  if(uNight>.02){ for(int i=0;i<2;i++){ float g=i==0?26.:58.; vec2 u=p*g, k=floor(u); vec3 h=fract(sin(vec3(dot(k,vec2(127.1,311.7)),dot(k,vec2(269.5,183.3)),dot(k,vec2(419.2,371.9))))*43758.5453); float side=p.y*1.1-p.x*.55-.75, lane=exp(-side*side*5.); if(h.z<(i==0?.30:.16+.45*lane)){ float w=max(fwidth(u.x),fwidth(u.y))+1e-4; float a=length(fract(u)-.25-.5*h.xy); float size=(i==0?.030:.034)*(.6+h.y); c+=vec3(1.,.52,.26)*uNight*uNight*exp(-pow(a/max(size,w*.75),2.))*min(1.,size*size/(w*w*.56))*(.7+.3*sin(uTime*(1.+2.*h.x)+h.y*40.))*(i==0?1.5:.9); } } }
  return c; }
`;

export const SHADE = (low: boolean, least = 0) => /* glsl */ `
uniform sampler2D tFib,tCrum; uniform highp sampler2DShadow tCast; uniform mat4 uCastM; uniform vec4 uLamp; uniform float uShade,uDay;
${NOISE}${AIRC}
float shade(vec3 p){ vec4 q=uCastM*vec4(p,1.); vec3 u=q.xyz*.5+.5; vec2 e=abs(u.xy-.5); float out1=smoothstep(.44,.495,max(e.x,e.y)); if(out1>=1.||uShade<.01) return 1.; u.z-=.0011; float r=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))*6.2832, s=0.;
  for(int i=0;i<${low ? 5 : 9};i++){ float g=float(i), a=r+g*2.39996, l=sqrt((g+.5)/${low ? "5." : "9."})*.0024; s+=textureLod(tCast,vec3(u.xy+vec2(cos(a),sin(a))*l,u.z),0.); } return mix(max(s/${low ? "5." : "9."},${least.toFixed(2)}),1.,max(out1,1.-uShade)); }
/* n: the side that is seen. thin: how much light comes through. ao: how open the place is. */
vec3 paper(vec3 P,vec3 n,vec2 uv,vec3 al,float thin,float ao,float crumple,float dist){
  vec3 t=normalize(cross(n,vec3(.31,.17,.93))), b=cross(n,t); float fine=exp(-dist*.028);
  vec4 f=texture2D(tFib,uv*.42), g=texture2D(tFib,uv*1.63+.37); vec4 k=texture2D(tCrum,uv*.055), k2=texture2D(tCrum,uv*.17+.21);
  vec2 s=((f.xy-.5)*.85+(g.xy-.5)*.75)*fine*.75+((k.xy-.5)*.62+(k2.xy-.5)*.42)*crumple; vec3 m=normalize(n+t*s.x+b*s.y);
  float l=dot(m,uS), l0=dot(n,uS); al*=.92+(.16*(f.a-.5)+.10*(g.b-.5))*fine; al*=1.-.16*crumple*(1.-k.b);
  float front=max(mix(l0,l,.55),0.)*smoothstep(-.02,.06,l0); vec3 c=vec3(0.);
  if(front>0.) c+=al*${SUNC}*uDay*front*shade(P+n*(.40+.004*dist)+uS*.2);
  // Through the sheet: only other sheets keep the light away.
  float back=max(-l,0.)*smoothstep(.02,-.10,l0); if(back>0.&&thin>0.) c+=${SUNC}*uDay*vec3(.86,.235,.042)*thin*back*(.62+.75*f.b+.35*(g.b-.5)*fine)*shade(P-n*.40+uS*.5)*(1.-.35*crumple*(1.-k.b));
  vec3 sky=mix(vec3(.135,.036,.014),vec3(.40,.128,.052),m.y*.5+.5)+vec3(.34,.112,.040)*max(dot(m,normalize(vec3(uS.x,0.,uS.z)))*.5+.5,0.);
  c+=al*sky*ao*.92*(1.-.93*uNight)*(1.-.44*uDusk);
  // The visitor's lamp is behind the paper.
  vec3 e=P-uLamp.xyz; float d2=dot(e,e); c+=vec3(1.,.31,.070)*uLamp.w*(.35+1.1*f.b)*(1./(1.+d2*.11))*exp(-d2*.012)*(.25+thin);
  return c; }
`;
