/**
 * Fire, smoke and cloud round the meteor, marched through space line of sight by line of sight, at half the resolution of
 * the picture: a glowing layer pressed against the bow, the wake that tears off behind, and a sea of clouds below, lit by
 * the sun, by the fire and by lightning. Metres are arbitrary; the wind blows towards -z.
 */
import {
  GLSL3, HalfFloatType, LinearFilter, NearestFilter, NoBlending, RawShaderMaterial, RepeatWrapping, UnsignedByteType, Vector2, WebGL3DRenderTarget, WebGLRenderTarget,
  type IUniform, type WebGLRenderer,
} from "three";
import { Fullscreen } from "./post";

/** Edge of the block of noise, texels. */
const N = 64;
/** Bodies that burn: the whole rock first, then its five great pieces. */
export const BODIES = 6;

/** Light of burning stone, 0 … 1: from dull ember to white hot, never yellow. */
export const FLAME = /* glsl */ `vec3 flame(float t){ t=clamp(t,0.,1.4); return vec3(1.,.115,.007)*t*.85+vec3(1.,.225,.026)*t*t*1.25+vec3(1.,.50,.20)*t*t*t*t*1.5; }`;

export const SKYDOME = /* glsl */ `
uniform vec3 uS;
vec3 dome(vec3 d){ float h=d.y+.03, k=max(dot(d,uS),0.);
  vec3 c=mix(vec3(.30,.056,.0085),vec3(.013,.0058,.0080),smoothstep(-.02,.50,h)); c=mix(c,vec3(.16,.034,.006),smoothstep(.0,-.30,h));
  c+=vec3(1.,.20,.030)*(pow(k,5.)*.24+pow(k,24.)*.62)+vec3(1.,.42,.14)*pow(k,160.)*1.7; return c; }`;

/** Light and shade of the volume before a surface `dist` away, taken from the half-size picture without bleeding over edges. */
export const AIRY = /* glsl */ `
uniform sampler2D tVol,tDeep; uniform vec2 uHalf,uFull;
vec4 volume(float dist){ vec2 p=gl_FragCoord.xy/uFull*uHalf-.5, i=floor(p), f=p-i; vec4 s=vec4(0.); float w=0.;
  for(int y=0;y<2;y++) for(int x=0;x<2;x++){ vec2 o=vec2(float(x),float(y)), u=(i+o+.5)/uHalf; float z=texture2D(tDeep,u).r; float k=(x==0?1.-f.x:f.x)*(y==0?1.-f.y:f.y); k*=1./(.02+abs(min(z,900.)-min(dist,900.))/max(min(dist,900.),.5)); k+=1e-5; s+=texture2D(tVol,u)*k; w+=k; } return s/w; }
vec3 airy(vec3 c,float dist){ vec4 v=volume(dist); return c*v.a+v.rgb; }`;

/** The same, but it can be switched off (uRaw) where a picture is taken from somewhere else than the lens. */
export const AIRY_RAW = AIRY.replace("vec3 airy(vec3 c,float dist){", "uniform float uRaw; vec3 airy(vec3 c,float dist){ if(uRaw>.5) return c;");

/** For what is not in the picture of distances: in the cave as much of the air as stands before it, outside none, for the clouds are far behind it. */
export const AIRY_PART = /* glsl */ `uniform float uIn; vec3 airyIn(vec3 c,float dist){ if(uRaw>.5) return c; if(uIn<.5) return c; float z=min(texture2D(tDeep,gl_FragCoord.xy/uFull).r,30.); vec4 v=volume(z); float k=clamp(dist/z,0.,1.); k*=k; return c*mix(1.,v.a,k)+v.rgb*k; }`;

/** Water thrown up by five blows: a crown that leans outwards, a jet in its middle, and mist that stays. uHit: place, age. */
const SPRAY = /* glsl */ `
uniform vec4 uHit[5]; uniform float uSea,uMist;
vec2 spray(vec3 p){ float y=p.y-uSea; if(y<0.||y>44.) return vec2(0.); float d=0., hot=0.;
  for(int i=0;i<5;i++){ float a=uHit[i].w; if(a<=0.||a>1.7) continue; vec2 q=p.xz-uHit[i].xz; float r=length(q); if(r>34.) continue; vec2 e=q/max(r,.05);
    float k=1.-exp(-a*2.7), R=2.6+13.5*k, up=a<.9?4.*(a/1.1)*(1.-a/1.1):0.;
    float fing=texture(tN,vec3(e*.46+float(i)*.31,a*.10)).g*.62+texture(tN,vec3(e*1.55+float(i)*.17,a*.16+y*.004)).g*.38; float top=25.*up*(.18+1.25*smoothstep(.30,.72,fing));
    float w=.55+1.9*a+y*.045; float g=(r-R*(1.+y*.026))/w; float wall=exp(-g*g)*smoothstep(top,top*.45,y)*(1.-.45*a);
    float b=clamp((a-.12)/1.05,0.,1.), J=38.*4.*b*(1.-b); float c=r/(1.+y*.030+1.5*b*b)*(1.25-.5*fing); float jet=exp(-c*c)*pow(smoothstep(J*(.55+.7*fing),J*.12,y),.8)*.95*smoothstep(1.,7.,J);
    float skirt=exp(-y/(1.2+4.5*a))*smoothstep(R*1.75,R*.5,r)*.62*smoothstep(0.,.12,a);
    float n=max(max(wall,jet),skirt)*smoothstep(1.7,.85,a); if(n>d) d=n; hot=max(hot,n*exp(-a*3.2)*exp(-y*.10)); }
  float low=uMist*exp(-y/2.6)*smoothstep(75.,20.,length(p.xz))*.42; d=max(d,low); if(d<.03) return vec2(0.);
  float t=uTime*.012; float n=texture(tN,p*vec3(.030,.021,.030)-vec3(0.,t*2.,0.)).g*.5+texture(tN,p*vec3(.094,.06,.094)-vec3(0.,t*5.,0.)).b*.32+texture(tN,p*vec3(.29,.17,.29)-vec3(0.,t*9.,0.)).b*.18;
  return vec2(clamp((d*1.55-(1.-n)*1.02)*2.1,0.,1.),hot); }`;

const HEAD = "precision highp float; precision highp sampler3D; in vec2 vUv; layout(location=0) out vec4 o;\n";
const VERT = "in vec3 position; out vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }";

/** One sheet of a block of noise that repeats on every side. r: billows for clouds, g: flame, b: fine cells. */
const NOISE3 = `${HEAD} uniform float uZ;
vec3 h3(vec3 p,float n){ p=mod(p,n); p=fract(p*vec3(.1031,.1030,.0973)+.013); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
float grad(vec3 p,float n){ vec3 i=floor(p),f=p-i,u=f*f*f*(f*(f*6.-15.)+10.); float r=0.; for(int k=0;k<8;k++){ vec3 c=vec3(float(k&1),float((k>>1)&1),float((k>>2)&1)); vec3 g=h3(i+c,n)*2.-1.; vec3 w=mix(1.-u,u,c); r+=dot(g,f-c)*w.x*w.y*w.z; } return r; }
float cell(vec3 p,float n){ vec3 i=floor(p),f=p-i; float d=1.; for(int x=-1;x<2;x++)for(int y=-1;y<2;y++)for(int z=-1;z<2;z++){ vec3 c=vec3(float(x),float(y),float(z)); vec3 q=c+h3(i+c,n)-f; d=min(d,dot(q,q)); } return 1.-sqrt(d); }
void main(){ vec3 p=vec3(vUv,uZ); float a=0.,w=.55; for(int i=0;i<4;i++){ float n=4.*exp2(float(i)); a+=grad(p*n,n)*w; w*=.5; }
  float c=cell(p*4.,4.)*.55+cell(p*8.,8.)*.30+cell(p*16.,16.)*.15; float e=cell(p*8.+.5,8.)*.55+cell(p*16.,16.)*.45;
  float f=0.; w=.6; for(int i=0;i<3;i++){ float n=5.*exp2(float(i)); f+=(1.-abs(grad(p*n+7.,n))*2.6)*w; w*=.5; }
  o=vec4(clamp(c*.75+a*.55+.18,0.,1.),clamp(f/1.05*.75+a*.6+.10,0.,1.),clamp(e,0.,1.),1.); }`;

/** `flight`: with the spray, and with open air under the clouds instead of a second sheet of them. */
const march = (low: boolean, flight: boolean) => /* glsl */ `${HEAD}
uniform sampler3D tN; uniform sampler2D tDeep; uniform highp sampler2DShadow tCast; uniform mat4 uCastM,uInv,uCam; uniform vec3 uEye,uDrift,uBolt; uniform vec2 uBend,uHalf; uniform vec4 uB[${BODIES}]; uniform float uHot[${BODIES}];
uniform float uFlow,uDeck,uFlash,uSwirl,uTime,uFire,uShaft,uCore,uCloud;
${SKYDOME}${FLAME}
const vec3 SUN=vec3(1.,.40,.135);
${flight ? SPRAY + "uniform float uWide,uUnder;" : ""}
/* Burning air: how much, how hot, how old. */
vec3 burn(vec3 p,float fine){ float best=0., hot=0., old=0.;
  for(int i=0;i<${BODIES};i++){ float R=uB[i].w; if(R<.05) continue; vec3 d=p-uB[i].xyz; float zb=-d.z/R; if(zb<-1.7||zb>13.) continue; d.xy-=uBend*zb*max(zb,0.)*R*.022;
    float rr=length(d.xy)/R, k=length(d*vec3(1.,1.12,1.))/R; if(rr>2.6) continue;
    float skin=smoothstep(1.30,1.0,k)*mix(.92,.46,smoothstep(.2,-1.0,zb));
    float w=mix(1.20,.86,smoothstep(0.,2.6,zb))+.05*max(zb,0.); float tail=smoothstep(w,w*.18,rr)*exp(-max(zb,0.)*.105);
    float e=mix(skin,tail,smoothstep(-.2,.7,zb)); if(i==0) e*=smoothstep(.84,1.0,k); if(e<.02) continue;
    float a=uSwirl*(zb+.6)+zb*.10, c=cos(a), s=sin(a); vec2 q=mat2(c,s,-s,c)*d.xy/R;
    vec3 u=vec3(q*.30,(p.z+uFlow)/R*.085+float(i)*.37); float n=texture(tN,u).g; float m=texture(tN,u*vec3(2.7,2.7,2.3)+vec3(n*.12)).g; if(fine>.5) m=m*.62+.38*texture(tN,u*vec3(7.1,7.1,5.3)).g;
    float f=clamp((n*.5+m*.5-.5)*1.7+.5,0.,1.); float x=smoothstep(.0,.50,e*1.22-(1.-f)*(.84+.22*smoothstep(0.,6.,zb)));
    x*=uHot[i]; if(x>best){ best=x; hot=e*(.18+1.05*f*f)*exp(-max(zb,0.)*.10); old=max(zb,0.); } }
  return vec3(best,hot,old); }
/* The blast in the middle when it breaks. */
vec2 blast(vec3 p){ if(uCore<.01) return vec2(0.); float r=length(p)/(5.+15.*sqrt(uCore)); if(r>1.) return vec2(0.); vec3 q=normalize(p+1e-3); float n=texture(tN,p*.022-q*uCore*.12).g, m=texture(tN,p*.061-q*uCore*.22).g; float f=n*.6+m*.4; return vec2(smoothstep(.0,.4,(1.-r)*1.3-(1.-f)*1.15)*(1.-uCore*.85),(1.-r)*f); }
const float THICK=46.; float deck=0., thin=1.;
float puff(vec3 p,float fine){ float h=(deck-p.y)/THICK; if(h<0.||h>1.) return 0.; vec3 q=(p+uDrift)/330.; float big=texture(tN,q*vec3(.31,.0,.31)+vec3(.2,.5,.1)).r, b=texture(tN,q*vec3(1.,1.6,1.)).r;
  float d=b*.72+big*.60-.60-pow(1.-h,3.)*.34-smoothstep(.75,1.,h)*.25; if(fine>.5&&d>-.12) d-=(1.-texture(tN,q*5.3+vec3(0.,uTime*.004,0.)).b)*.17-.04; return clamp(d*4.2,0.,1.)*thin; }
float bayer(vec2 p){ ivec2 q=ivec2(p)&3; int a=q.x, b=q.x^q.y; return float(((b&1)<<3)|((a&1)<<2)|(b&2)|((a&2)>>1))/16.+.03125; }
void main(){
  vec4 e=uInv*vec4(vUv*2.-1.,1.,1.); vec3 d=normalize((uCam*vec4(e.xyz/e.w,0.)).xyz); float far=texture(tDeep,vUv).r; float j=bayer(gl_FragCoord.xy);
  vec3 L=vec3(0.); float T=1.; float ks=dot(d,uS);
  // Air inside the rock: dust in the light that falls through its cracks.
  if(uShaft>.01){ float end=min(far,17.), st=end/${low ? "10." : "16."}; vec3 s=vec3(0.); for(int i=0;i<${low ? 10 : 16};i++){ vec3 p=uEye+d*(float(i)+j)*st; vec4 q=uCastM*vec4(p,1.); vec3 u=q.xyz*.5+.5; float v=texture(tCast,vec3(u.xy,u.z-.002)); float n=texture(tN,p*.05+vec3(0.,uTime*.01,uTime*.02)).r; s+=(SUN*v*(1.1+2.2*pow(max(ks,0.),4.))+vec3(1.,.16,.018)*.045)*(.35+n)*st; } float a=1.-exp(-end*.022*uShaft); L+=s*.045*uShaft*T; T*=1.-a*.5; }
  const float go=1.;
  // Clouds first or fire first: whichever begins nearer.
  float c0=1e9,c1=-1.; deck=uDeck; { float under=uDeck-THICK-uEye.y; if(under>0.&&d.y<0.${flight ? "&&uUnder>.5" : ""}){ deck-=150.; thin=smoothstep(0.,26.,under); } float a=(deck-uEye.y)/d.y, b=(deck-THICK-uEye.y)/d.y; if(abs(d.y)<1e-4){ a=0.; b=1e4; } float n=min(a,b), x=max(a,b); bool in_=uEye.y<deck&&uEye.y>deck-THICK; if(in_) n=0.; if(x>0.){ c0=max(n,0.); c1=min(min(x,1500.),far); } }
  float f0=0., f1=min(far,190.);
  // Fire
  vec3 FL=vec3(0.); float FT=1.;
  if(go>.01&&uFire>.01){ float t=0.; float seen=0.; const int S=${low ? 34 : 54};
    // Only through the pipe round all that burns.
    float R=${flight ? "uWide" : "uCore>.0?34.:22."}; float A=dot(d.xy,d.xy), Bq=dot(uEye.xy,d.xy), C=dot(uEye.xy,uEye.xy)-R*R, D=Bq*Bq-A*C; float a=f1,b=0.;
    if(A<1e-5){ if(C<0.){ a=0.; b=f1; } } else if(D>0.){ D=sqrt(D); a=max((-Bq-D)/A,0.); b=min((-Bq+D)/A,f1); }
    float z0=(34.-uEye.z)/d.z, z1=(-134.-uEye.z)/d.z; a=max(a,min(z0,z1)); b=min(b,max(z0,z1));
    if(b>a){ float len=b-a; t=0.; float base=len/float(S);
      for(int i=0;i<S;i++){ float g0=float(i)/float(S), g1=float(i+1)/float(S); g0=mix(g0,g0*g0,.45); g1=mix(g1,g1*g1,.45); float st=(g1-g0)*len; vec3 p=uEye+d*(a+(g0+(g1-g0)*j)*len);
        vec3 b3=burn(p,${low ? "0." : "1."}); vec2 bl=blast(p); if(b3.x+bl.x<.004) continue; if(seen<.5){ seen=1.; f0=a+g0*len; }
        float soot=smoothstep(2.2,8.5,b3.z); float ext=b3.x*(.03+.15*soot)+bl.x*.07; vec3 em=flame(b3.y*1.08)*b3.x*b3.x*(1.-soot*.72)*.135*smoothstep(1.,11.,a+(g0+(g1-g0)*j)*len)+flame(bl.y*1.6)*bl.x*.085;
        // Smoke in the sun, red from the fire before it.
        em+=b3.x*soot*(SUN*(.10+.26*pow(max(ks,0.),3.))+vec3(1.,.15,.02)*.09*exp(-b3.z*.22));
        float a_=exp(-ext*st); FL+=FT*em*uFire*(ext>1e-4?(1.-a_)/ext:st)*go; FT*=a_; if(FT<.03) break; } } }
${flight ? `  // Spray over the sea
  if(uSea>-900.){ const int S=${low ? 26 : 46}; float a=(uSea-uEye.y)/d.y, b=(uSea+44.-uEye.y)/d.y; float n=max(min(a,b),0.), x=min(max(a,b),far); float A=dot(d.xz,d.xz), B=dot(uEye.xz,d.xz), C=dot(uEye.xz,uEye.xz)-5200., D=B*B-A*C; if(D>0.&&x>n){ D=sqrt(D); n=max(n,(-B-D)/A); x=min(x,(-B+D)/A);
    if(x>n){ float st=(x-n)/float(S); float first=0.; for(int i=0;i<S;i++){ vec3 p=uEye+d*(n+(float(i)+j)*st); vec2 w=spray(p); if(w.x<.004) continue; if(first<.5){ first=1.; f0=f0>0.?min(f0,n):n; }
      float sh=spray(p+uS*3.2).x; vec3 em=SUN*(.92+3.4*pow(max(ks,0.),5.))*exp(-sh*2.6)+vec3(.105,.030,.0100)*(1.-.5*w.x)+vec3(1.,.185,.020)*w.y*3.4+vec3(1.,.62,.40)*uFlash*.55;
      float a_=exp(-w.x*st*.62); FL+=FT*em*(1.-a_); FT*=a_; if(FT<.03) break; } } } }
` : ""}  // Clouds
  vec3 CL=vec3(0.); float CT=1.;
  if(uCloud>.01&&c1>c0){ const int S=${low ? 26 : 44}; float len=c1-c0; float ph=.42+1.7*pow(max(ks,0.),7.)+.5*max(ks,0.);
    float bend=len>160.?.72:.35; float reach=0.,ws=0.;
    for(int i=0;i<S;i++){ float g0=(float(i)+j)/float(S), g1=1./float(S); float gg=mix(g0,g0*g0*g0,bend); float st=len*g1*mix(1.,3.*g0*g0,bend); float t=c0+gg*len; vec3 p=uEye+d*t; float n=puff(p,t<620.?1.:0.); if(n<.004) continue;
      float s1=puff(p+uS*7.,0.), s2=puff(p+uS*20.,0.); float lit=exp(-(s1*1.5+s2*2.0)); float dark=1.-exp(-n*2.4); float h=clamp((deck-p.y)/THICK,0.,1.);
      vec3 l=SUN*2.1*lit*ph*(.35+.65*dark)+mix(vec3(.135,.034,.0115),vec3(.016,.0052,.0042),h);
      vec3 q=p-uB[0].xyz; q.z=q.z<0.?q.z*.35:q.z; l+=vec3(1.,.19,.022)*uFire*520./(900.+dot(q,q)*1.6)*(.5+.5*(1.-n));
      vec3 b=p-uBolt; l+=vec3(1.,.58,.36)*uFlash*(9.*exp(-dot(b,b)/900.)+2.2*exp(-dot(b,b)/9000.));
      float a_=exp(-n*st*.075*uCloud); CL+=CT*l*(1.-a_); reach+=t*CT*(1.-a_); ws+=CT*(1.-a_); CT*=a_; if(CT<.02) break; }
    // Far clouds melt into the light over the horizon.
    if(ws>.001){ float t=reach/ws, k=1.-exp(-t*.00165); CL=mix(CL,dome(normalize(vec3(d.x,max(d.y,-.02),d.z)))*(1.-CT),k); } }
  if(c0<f0||FT>.999){ L+=T*(CL+CT*FL); } else L+=T*(FL+FT*CL); T*=CT*FT; if(!(T>=0.)) { T=1.; L=vec3(0.); }
  o=vec4(min(L,vec3(40.)),T); }`;

/** The pattern of the marching is four by four: the mean of so many neighbours at the same depth takes it out again. */
const SOFT = `${HEAD} uniform sampler2D tRaw,tDeep; uniform vec2 uHalf; void main(){ ivec2 c=ivec2(gl_FragCoord.xy), m=ivec2(uHalf)-1; float z=min(texelFetch(tDeep,c,0).r,900.); vec4 s=vec4(0.); float w=0.;
 for(int y=-2;y<2;y++) for(int x=-2;x<2;x++){ ivec2 q=clamp(c+ivec2(x,y),ivec2(0),m); float k=1./(.03+abs(min(texelFetch(tDeep,q,0).r,900.)-z)/max(z,.5)); s+=texelFetch(tRaw,q,0)*k; w+=k; } o=s/w; }`;

export class Plasma {
  readonly deep: WebGLRenderTarget;
  private raw: WebGLRenderTarget;
  private out: WebGLRenderTarget;
  private grain = new WebGL3DRenderTarget(N, N, N, { type: UnsignedByteType, depthBuffer: false });
  private fs = new Fullscreen();
  private made = false;
  readonly m: Record<"grain" | "march" | "soft", RawShaderMaterial>;
  private share: number;

  constructor(low: boolean, private u: Record<string, IUniform>, flight = false) {
    this.share = low ? 0.42 : 0.5;
    const rt = (near: boolean, depth = false) => new WebGLRenderTarget(4, 4, { type: HalfFloatType, depthBuffer: depth, minFilter: near ? NearestFilter : LinearFilter, magFilter: near ? NearestFilter : LinearFilter });
    this.deep = rt(true, true);
    this.raw = rt(true);
    this.out = rt(false);
    const t = this.grain.texture;
    t.wrapS = t.wrapT = t.wrapR = RepeatWrapping;
    t.minFilter = t.magFilter = LinearFilter;
    Object.assign(u, { tN: { value: t }, tDeep: { value: this.deep.texture }, tRaw: { value: this.raw.texture }, tVol: { value: this.out.texture }, uHalf: { value: new Vector2(4, 4) }, uFull: { value: new Vector2(4, 4) }, uZ: { value: 0 } });
    const make = (fragmentShader: string) => new RawShaderMaterial({ glslVersion: GLSL3, vertexShader: VERT, fragmentShader, uniforms: u, depthTest: false, depthWrite: false, blending: NoBlending });
    this.m = { grain: make(NOISE3), march: make(march(low, flight)), soft: make(SOFT) };
  }

  /** Follows the size of the picture; returns the target for the distances. */
  fit(size: Vector2) {
    const w = Math.max(2, Math.round(size.x * this.share));
    const h = Math.max(2, Math.round(size.y * this.share));
    if (this.deep.width !== w || this.deep.height !== h) for (const t of [this.deep, this.raw, this.out]) t.setSize(w, h);
    (this.u.uHalf.value as Vector2).set(w, h);
    (this.u.uFull.value as Vector2).copy(size);
    return this.deep;
  }

  run(r: WebGLRenderer) {
    if (!this.made) {
      this.made = true;
      for (let i = 0; i < N; i++) {
        this.u.uZ.value = (i + 0.5) / N;
        this.m.grain.uniformsNeedUpdate = true;
        this.fs.sheet(r, this.m.grain, this.grain, i);
      }
    }
    this.fs.draw(r, this.m.march, this.raw);
    this.fs.draw(r, this.m.soft, this.out);
  }

  dispose() {
    for (const t of [this.deep, this.raw, this.out, this.grain, ...Object.values(this.m)]) t.dispose();
  }
}
