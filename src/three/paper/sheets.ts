/** The two pictures every sheet is made of: fibres, and the small flat faces of paper that was crushed once. Drawn once by the graphics card. */
import { GLSL3, LinearFilter, LinearMipmapLinearFilter, NoBlending, RawShaderMaterial, RepeatWrapping, WebGLRenderTarget, type WebGLRenderer } from "three";
import { Fullscreen } from "../post";

const HEAD = `precision highp float; in vec2 vUv; out vec4 o;
vec3 h3(vec2 p,float s){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)+s*.137); q+=dot(q,q.yxz+33.33); return fract((q.xxy+q.yzz)*q.zyx); }
float vn(vec2 p,float n,float s){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h3(mod(i,n),s).x,h3(mod(i+vec2(1,0),n),s).x,f.x),mix(h3(mod(i+vec2(0,1),n),s).x,h3(mod(i+1.,n),s).x,f.x),f.y); }`;

const FIBRE = `${HEAD}
/* Threads: short bent strokes, a few in every cell, seen in the cells around it. */
float threads(vec2 u,float n,float s,float w){ vec2 p=u*n, c=floor(p); float h=0.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) for(int k=0;k<2;k++){ vec2 q=mod(c+vec2(x,y),n); vec3 r=h3(q,s+float(k)*7.), r2=h3(q+91.,s+float(k)*5.); vec2 a=p-c-vec2(x,y)-r.xy; float t=r.z*6.2832; a=mat2(cos(t),-sin(t),sin(t),cos(t))*a; a.y+=(a.x*a.x-.1)*(r2.x-.5)*1.6; float l=.35+.55*r2.y; h=max(h,smoothstep(w,0.,abs(a.y))*smoothstep(l,l*.7,abs(a.x))*(.4+.6*r2.z)); } return h; }
float high(vec2 u){ return threads(u,9.,1.,.045)*.9+threads(u,17.,2.,.07)*.75+threads(u,33.,3.,.10)*.5+vn(u*64.,64.,4.)*.35+vn(u*160.,160.,5.)*.25; }
void main(){ float e=1./700.; float a=high(vUv); vec2 g=vec2(high(vUv+vec2(e,0.))-a,high(vUv+vec2(0.,e))-a); float cloud=vn(vUv*6.,6.,6.)*.5+vn(vUv*13.,13.,7.)*.3+vn(vUv*29.,29.,8.)*.2; o=vec4(clamp(.5-g*1.5,0.,1.),clamp(cloud*.75+(1.-a)*.28-.02,0.,1.),clamp(.35+a*.35+vn(vUv*210.,210.,9.)*.25,0.,1.)); }`;

const CRUMPLE = `${HEAD}
/* Every cell is one flat face with a tilt of its own; where two meet runs a crease. */
vec3 faces(vec2 u,float n,float s){ vec2 w=u+vec2(vn(u*n*.5,n*.5,s+3.)-.5,vn(u*n*.5+7.,n*.5,s+4.)-.5)*.35/n; vec2 p=w*n, c=floor(p); float a=9., b=9.; vec2 t=vec2(0.); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 q=mod(c+vec2(x,y),n); vec3 r=h3(q,s); vec2 d=p-c-vec2(x,y)-r.xy; float l=dot(d,d); if(l<a){ b=a; a=l; vec3 z=h3(q+53.,s+1.); float g=z.x*6.2832; t=vec2(cos(g),sin(g))*(.35+.65*z.y); } else if(l<b) b=l; } return vec3(t,sqrt(b)-sqrt(a)); }
void main(){ vec3 a=faces(vUv,6.,1.), b=faces(vUv,14.,2.), c=faces(vUv,32.,3.); vec2 t=a.xy*.42+b.xy*.34+c.xy*.24; float fold=min(min(smoothstep(0.,.07,a.z),.25+smoothstep(0.,.09,b.z)),.45+smoothstep(0.,.12,c.z)); o=vec4(clamp(.5+t*.5,0.,1.),fold,1.); }`;

export function drawSheets(r: WebGLRenderer, low: boolean) {
  const fs = new Fullscreen();
  const make = (fragmentShader: string, n: number) => {
    const t = new WebGLRenderTarget(n, n, { depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping, anisotropy: low ? 4 : 8 });
    const m = new RawShaderMaterial({ glslVersion: GLSL3, vertexShader: "in vec3 position; out vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }", fragmentShader, depthTest: false, depthWrite: false, blending: NoBlending });
    fs.draw(r, m, t);
    m.dispose();
    return t;
  };
  const both = [make(FIBRE, low ? 512 : 1024), make(CRUMPLE, low ? 512 : 1024)] as const;
  r.setRenderTarget(null);
  return both;
}
