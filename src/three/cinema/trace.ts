/**
 * The pictures of the projects, and standing ones as lamps. Every surface asks the same functions what they send: `glow`, the
 * light that arrives from their whole face, and `walls`, what a ray meets that is sent after them. So the paint of the car,
 * the wet stone, the sea and every drop show the same picture, each in its own way.
 */
export const COUNT = 6;
/** Half the width of a sheet of water, its height, and the middle of the picture on it, all for size 1. */
export const SHEET = { half: 17, high: 17.6, mid: 9 };
/** Pixels of one picture. */
export const PICTURE = { low: [768, 432], high: [1280, 720] } as const;

/** uWP: foot of the middle (y: so high over the sea its frame begins), layer of the picture. uWR: to the right (x, z), light, height. uWS: risen, calm, hole, spray. uWH: middle of the hole, size. */
export const TRACE = /* glsl */ `
uniform int uN; uniform vec4 uWP[${COUNT}],uWR[${COUNT}],uWS[${COUNT}],uWH[${COUNT}]; uniform highp sampler2DArray tPic; uniform vec4 uPic;
/* One of the pictures; soft: how wide its edge is, in shares of the picture. */
vec3 pic(float k,vec2 u,float lod,float soft){ vec2 e=abs(u-.5)-.5; float o=max(e.x,e.y*uPic.y/uPic.x); float on=smoothstep(soft,-soft,o); if(on<=0.) return vec3(0.); vec2 q=(clamp(u,0.,1.)-.5)*uPic.zw+.5; vec3 c=textureLod(tPic,vec3(q.x,1.-q.y,k),lod).rgb; return c*c*(.25+.75*c)*on; }
vec2 onpic(vec2 q,float k){ return vec2(q.x,q.y-${SHEET.mid.toFixed(1)}*k)/(2.*uPic.xy*k)+.5; }
/* What a ray meets of the sheets of water. rough: how fast it spreads. */
vec4 walls(vec3 o,vec3 d,float rough,int skip){ vec4 s=vec4(0.); float T=1e5; for(int i=0;i<${COUNT};i++){ if(i>=uN) break; vec4 S=uWS[i]; if(i==skip||S.x<.02) continue; vec3 R=vec3(uWR[i].x,0.,uWR[i].y), n=vec3(-R.z,0.,R.x); float dn=dot(d,n); if(abs(dn)<1e-3) continue; float t=dot(uWP[i].xyz-o,n)/dn; if(t<.05||t>T) continue; vec3 p=o+d*t; float k=uWH[i].z, x=dot(p-uWP[i].xyz,R), y=p.y-uWP[i].y, H=uWR[i].w*S.x, w=.05+rough*t; float cov=smoothstep(w,-w,abs(x)-${SHEET.half.toFixed(1)}*k)*smoothstep(w,-w,y-H)*smoothstep(-w,w*.2,p.y); if(S.z>.02) cov*=smoothstep(S.z-w,S.z+w,length(vec2(x,y)-uWH[i].xy)); if(cov<.003) continue;
  float lod=clamp(log2(w*${PICTURE.high[0]}./(2.*uPic.x*k)),0.,9.); vec3 c=pic(uWP[i].w,onpic(vec2(x,y),k),lod,min(w/(2.*uPic.x*k),.5)+.03)*uWR[i].z*.85; s=mix(s,vec4(c,1.),cov); if(cov>.5) T=t; } return s; }
vec3 edge1(vec3 a,vec3 b){ float d=clamp(dot(a,b),-.9999,.9999); return cross(a,b)*(acos(d)/sqrt(1.-d*d)); }
/* The light of the whole face of every picture on a surface at p that looks along n: exact for one even lamp of that shape, coloured by the part of the picture that is nearest. */
vec3 glow(vec3 p,vec3 n){ vec3 s=vec3(0.); for(int i=0;i<${COUNT};i++){ if(i>=uN) break; float L=uWR[i].z*uWS[i].x; if(L<.002) continue; vec3 R=vec3(uWR[i].x,0.,uWR[i].y); float k=uWH[i].z; vec3 c=uWP[i].xyz+vec3(0.,${SHEET.mid.toFixed(1)}*k*uWS[i].x,0.), a=R*uPic.x*k, b=vec3(0.,uPic.y*k*uWS[i].x,0.); vec3 e=c-p; vec3 A=normalize(e-a-b), B=normalize(e+a-b), C=normalize(e+a+b), D=normalize(e-a+b); vec3 F=edge1(A,B)+edge1(B,C)+edge1(C,D)+edge1(D,A); if(dot(F,e)<0.) F=-F; float l=length(F), E=max(dot(F,n)*.86+l*.14,0.)*.15915; if(E<1e-5) continue;
  float x=dot(-e,R), away=length(e-R*dot(e,R)); vec2 u=clamp(onpic(vec2(x,p.y-uWP[i].y),k),.12,.88); s+=pic(uWP[i].w,u,clamp(log2(away/(2.*uPic.x*k)*${PICTURE.high[0]}.)-.4,4.,8.5),.01)*E*L; } return s; }
`;
/** Needs HEAVEN. The rest of the world as far as a mirror of water cares. */
export const SCENE = /* glsl */ `
vec3 scene(vec3 o,vec3 d,float rough,int skip){ vec3 h=normalize(vec3(d.x,abs(d.y)+.004,d.z)); vec3 c=heaven(h); c*=1.-smoothstep(rough*.6+.002,-rough*.6-.002,d.y)*mix(.38,.90,smoothstep(0.,.45,-d.y)); if(uN>0){ vec4 w=walls(o,d,rough,skip); c=mix(c,w.rgb,w.a); if(d.y<-.01){ float t=o.y/-d.y; vec4 m=walls(o+d*t,vec3(d.x,-d.y,d.z),rough+.10,skip); c=mix(c,m.rgb*(.10+.9*pow(1.+d.y,5.)),m.a*(1.-w.a)); } } return c; }
`;
/** Light that has gone through moving water lies in bright lines on whatever it meets (cinema/caustic.ts); on average 1. q: metres. */
export const CAUSTIC = /* glsl */ `
uniform sampler2D tCau;
float caus(vec2 q,float lod){ return textureLod(tCau,q/20.,lod).r; }
/* On the ground before a sheet its lines run towards the eye, wider the farther they have come. */
float onground(vec3 p,float t){ vec3 R=vec3(uWR[0].x,0.,uWR[0].y), e=p-uWP[0].xyz; float z=abs(dot(e,vec3(-R.z,0.,R.x))); vec2 q=vec2(dot(e,R)*30./(z+20.),z*.85)/20.; return texture2D(tCau,q).r; }
`;
/** Needs CAUSTIC's neighbours and uCarI. How much of the light of the first sheet passes the car: the way to the lamp is walked, and how near the car comes tells how much of that wide lamp it hides. */
export const SHADE = /* glsl */ `
float hull(vec3 q){ vec3 a=abs(q-vec3(.03,.48,.98))-vec3(.84,.17,2.02); float d=length(max(a,0.))+min(max(a.x,max(a.y,a.z)),0.)-.13; vec3 b=(q-vec3(.03,.72,1.12))/vec3(.74,.47,1.35); float k=length(b); return min(d,(k-1.)*.47); }
float shade(vec3 p){ if(uWR[0].z*uWS[0].x<.01) return 1.; vec3 o=(uCarI*vec4(p,1.)).xyz; if(dot(o.xz,o.xz)>400.) return 1.; vec3 c=(uCarI*vec4(uWP[0].xyz+vec3(0.,uWS[0].x*5.5,0.),1.)).xyz-o; float D=length(c); c/=D; float s=1., t=.12; for(int i=0;i<18;i++){ float h=hull(o+c*t); s=min(s,.5+.5*h/(.17*t+.02)); if(s<=0.||t>14.) break; t+=clamp(h*.8,.10,1.1); } s=clamp(s,0.,1.); return mix(.13,1.,s*s*(3.-2.*s)); }
`;
