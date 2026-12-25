/** The last two steps of the slow-motion scenes: air over the world, then the lens itself. */
import { NOISE } from "../glsl";

/** World and air become one picture; how far away it is stays with it. */
export const JOINED = `varying vec2 v; uniform sampler2D t,tMist; uniform vec2 uPx;
      void main(){ vec4 a=texture2D(t,v); vec4 m=(texture2D(tMist,v+uPx*vec2(.8,.3))+texture2D(tMist,v+uPx*vec2(-.3,.8))+texture2D(tMist,v+uPx*vec2(-.8,-.3))+texture2D(tMist,v+uPx*vec2(.3,-.8)))*.125+(texture2D(tMist,v+uPx*vec2(2.1,1.2))+texture2D(tMist,v+uPx*vec2(-1.2,2.1))+texture2D(tMist,v+uPx*vec2(-2.1,-1.2))+texture2D(tMist,v+uPx*vec2(1.2,-2.1)))*.125; float k=smoothstep(1.5,4.,a.a); gl_FragColor=vec4(min(a.rgb*mix(1.,m.a,k)+m.rgb*k,vec3(40.)),a.a); }`;

/** The same where the air has been reckoned from sixteen beginnings, four by four: just these are laid together, so that no pattern stays. */
export const BOXED = `varying vec2 v; uniform sampler2D t,tMist; uniform vec2 uPx;
      void main(){ vec4 a=texture2D(t,v); vec2 c=(floor(v/uPx-.5)+1.)*uPx; vec4 m=(texture2D(tMist,c+uPx)+texture2D(tMist,c-uPx)+texture2D(tMist,c+uPx*vec2(1.,-1.))+texture2D(tMist,c+uPx*vec2(-1.,1.)))*.25; float k=smoothstep(1.5,4.,a.a); gl_FragColor=vec4(min(a.rgb*mix(1.,m.a,k)+m.rgb*k,vec3(40.)),a.a); }`;

/** In the hall of the studio thin dark things stand before bright air: a point only takes air that lies as deep as itself. */
export const EDGED = `varying vec2 v; uniform sampler2D t,tMist; uniform vec2 uPx; uniform float uHall;
      vec4 S=vec4(0.); float W=0.; void one(vec2 q,float z){ float d=texture2D(t,q).a, w=mix(1.,exp(-abs(d-z)/(z*.10+.3))+.06,uHall); S+=texture2D(tMist,q)*w; W+=w; }
      void main(){ vec4 a=texture2D(t,v); vec2 c=(floor(v/uPx-.5)+1.)*uPx; one(c+uPx,a.a); one(c-uPx,a.a); one(c+uPx*vec2(1.,-1.),a.a); one(c+uPx*vec2(-1.,1.),a.a); vec4 m=S/W; float k=smoothstep(1.5,4.,a.a); gl_FragColor=vec4(min(a.rgb*mix(1.,m.a,k)+m.rgb*k,vec3(40.)),a.a); }`;

/** The lens: open, so that only one distance is sharp, and with a shutter that takes its time. words: the titles, a function `written`. */
export const SHOWN = (low: boolean, words: string) => {
  const taps = low ? 9 : 18;
  return `varying vec2 v; varying vec3 vD; uniform sampler2D tAll; uniform mat4 uPrev; uniform vec3 uEye; uniform float uBlur,uAspect,uTime,uFocus,uLensA,uTan; ${NOISE}${words}
      float coc(float z){ return min(uLensA*abs(1./max(z,.2)-1./uFocus),.055)/uTan*.5; }
      void main(){ vec3 d=normalize(vD); vec4 A=textureLod(tAll,v,0.); float z=A.a; vec3 c=A.rgb;
        vec4 q=uPrev*vec4(uEye+d*min(z,400.),1.); vec2 e=q.w>.05?(v-(q.xy/q.w*.5+.5))*uBlur:vec2(0.); float l=length(e*vec2(uAspect,1.)); e*=min(1.,.035/max(l,1e-5)); if(z<1.6) e*=0.;
        // Something out of focus near by reaches over what is sharp behind it: the widest of a few places round it counts.
        float r0=coc(z), r=r0; for(int i=0;i<4;i++){ vec2 o=vec2(i<2?-1.:1.,mod(float(i),2.)*2.-1.)*.016; float z2=textureLod(tAll,v+o*vec2(1./uAspect,1.),0.).a; if(z2<z) r=max(r,min(coc(z2),.028)); }
        if(r>.0009||l>.0012){ float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))), w=1., lod=clamp(log2(r*float(textureSize(tAll,0).y)*${(1.5 / Math.sqrt(taps)).toFixed(3)}),0.,4.); if(r>.004) c=textureLod(tAll,v,lod*smoothstep(.004,.012,r0)).rgb; for(int i=0;i<${taps};i++){ float f1=(float(i)+.5)/${taps}., a=float(i)*2.39996+j*6.2832, rr=sqrt(f1)*r; vec2 x=v+vec2(cos(a)/uAspect,sin(a))*rr+e*(fract(f1*7.+j)-.5); vec4 B=textureLod(tAll,x,lod); float own=coc(B.a); float g=B.a>z?min(own,r0*1.2+.0004):own; float k=smoothstep(rr*.65-.0008,rr*1.0+.0006,g+l*.5); k*=1.+min(dot(B.rgb,vec3(.33)),3.)*.35*step(.002,r); c+=B.rgb*k; w+=k; } c/=w; }
        c+=written(uEye,d,z); gl_FragColor=vec4(c,1.); }`;
};
