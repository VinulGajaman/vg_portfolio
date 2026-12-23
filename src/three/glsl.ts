export const NOISE = /* glsl */ `
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+1.),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
`;

/** Sky by direction. The ember glow sits on the horizon at -z. dawn: 0 night … 1 first light. */
export const SKY = /* glsl */ `
vec3 sky(vec3 d,float dawn,float time){
  float y=max(d.y,0.); float az=max(0.,dot(normalize(vec3(d.x,0.,d.z)+1e-5),vec3(0.,0.,-1.)));
  vec3 c=mix(vec3(.030,.034,.046),vec3(.0035,.0055,.012),pow(y,.45));
  c+=dawn*mix(vec3(.17,.13,.13),vec3(.03,.045,.085),pow(y,.5));
  float band=exp(-y*mix(11.,5.,dawn)); float side=mix(pow(az,3.),pow(az,1.2),dawn);
  c+=band*side*mix(vec3(.62,.15,.022),vec3(1.5,.52,.16),dawn);
  c+=exp(-y*46.)*pow(az,14.)*vec3(1.9,.62,.14)*mix(1.,1.9,dawn);
  vec2 u=d.xz/(d.y+.16); float cl=smoothstep(.46,.86,fbm(u*1.1+vec2(time*.006,0.)))*smoothstep(.02,.16,d.y);
  vec3 lit=mix(vec3(.022,.024,.032),vec3(.55,.17,.05),side*exp(-y*4.))*(1.+dawn*1.5);
  c=mix(c,lit*(.35+.9*fbm(u*2.7+7.)),cl*.8);
  vec2 g=d.xz/(1.+d.y)*170.; float st=h21(floor(g)); float tw=.6+.4*sin(time*1.5+st*90.);
  c+=step(.9965,st)*smoothstep(.5,.0,length(fract(g)-.5))*tw*(1.-cl)*(1.-dawn)*smoothstep(.05,.35,d.y)*.8;
  return c;
}`;
