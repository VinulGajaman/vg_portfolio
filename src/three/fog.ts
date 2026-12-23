/**
 * Fog, steam and breath as one body of air: incompressible Navier-Stokes in a box of 144 x 60 x 108 m round the giant
 * (stable fluids: advection, buoyancy, vorticity, pressure by Jacobi steps), and a march of every line of sight through
 * it. The air stops at the water and flows round the rock, so the fog lies on both without a gap. Metres, seconds.
 * Volumes are kept as sheets: slice beside slice, from the water up.
 */
import {
  Data3DTexture, GLSL3, HalfFloatType, LinearFilter, NearestFilter, NoBlending, RawShaderMaterial, RedFormat, RepeatWrapping, RGBAFormat, UnsignedByteType, Vector2, Vector3, Vector4, WebGLRenderTarget, RGFormat,
  type IUniform, type Texture, type WebGLRenderer,
} from "three";
import { Fullscreen } from "./post";
import { rng } from "./util";

export const BOX = { x: 144, y: 60, z: 108 };
const JETS = 3;
export type Jet = { at: Vector3; v: Vector3; r: number; smoke: number; heat: number };

type Grid = { n: [number, number, number]; g: [number, number] };
const fine = (low: boolean): Grid => (low ? { n: [90, 38, 68], g: [7, 6] } : { n: [144, 60, 108], g: [10, 6] });
const rough = (low: boolean): Grid => (low ? { n: [45, 19, 34], g: [5, 4] } : { n: [72, 30, 54], g: [6, 5] });

const HEAD = (low: boolean) => {
  const [d, v] = [fine(low), rough(low)];
  const vec = (a: number[]) => `vec${a.length}(${a.map((x) => x.toFixed(1)).join(",")})`;
  return /* glsl */ `precision highp float; precision highp sampler2D; precision highp sampler3D;
#define texture2D texture
const vec3 BOX=vec3(${BOX.x}.,${BOX.y}.,${BOX.z}.), ND=${vec(d.n)}, NV=${vec(v.n)}; const vec2 GD=${vec(d.g)}, GV=${vec(v.g)}; const float H=${(BOX.x / v.n[0]).toFixed(4)};
uniform sampler2D tV,tP,tD,tX,tL; uniform sampler3D tN; uniform vec3 uO; uniform float uDt,uT;
vec4 vol(sampler2D t,vec3 p,vec3 N,vec2 G){ vec3 q=p/BOX*N; float s=clamp(q.y-.5,0.,N.y-1.001), a=floor(s); vec2 c=clamp(q.xz,vec2(.5),N.xz-.5), k=1./(G*N.xz); return mix(textureLod(t,(vec2(mod(a,G.x),floor(a/G.x))*N.xz+c)*k,0.),textureLod(t,(vec2(mod(a+1.,G.x),floor((a+1.)/G.x))*N.xz+c)*k,0.),s-a); }
vec4 at(sampler2D t,ivec3 c){ ivec3 n=ivec3(NV); c=clamp(c,ivec3(0),n-1); int g=int(GV.x); return texelFetch(t,ivec2(c.y%g,c.y/g)*n.xz+c.xz,0); }
/* Which cell this pixel is. */
bool cell(vec3 N,vec2 G,out ivec3 c){ ivec2 p=ivec2(gl_FragCoord.xy), n=ivec2(N.xz), k=p/n; c=ivec3(p.x%n.x,k.y*int(G.x)+k.x,p.y%n.y); return c.y<int(N.y); }
float n3(vec3 p){ return textureLod(tN,p/32.,0.).r; }
`;
};

/** uG: foot of the giant. The rock as the air feels it: 1 on its skin, and which way out. */
const ROCK = /* glsl */ `
uniform vec3 uG; uniform float uRise,uChurn;
float rock(vec3 w,out vec3 n){ vec3 r=vec3(18.5,39.,20.5), q=(w-uG-vec3(0.,37.,2.))/r, s=vec3(42.,15.,23.), k=(w-uG-vec3(0.,-3.,3.))/s; float a=length(q), b=length(k); n=normalize(a<b?q/r:k/s); return min(a,b); }
`;

export class Fog {
  private vel: WebGLRenderTarget[];
  private prs: WebGLRenderTarget[];
  private dye: WebGLRenderTarget[];
  private light: WebGLRenderTarget[];
  private curl: WebGLRenderTarget;
  private div: WebGLRenderTarget;
  /** Distance to the rock, small. The giant draws itself into it. */
  readonly deep: WebGLRenderTarget;
  /** Fog before the rock, and fog before the water and the sky: light, and how much it hides. */
  readonly seen: WebGLRenderTarget;
  private raw: WebGLRenderTarget;
  private grain: Data3DTexture;
  private fs = new Fullscreen();
  private m: Record<"curl" | "move" | "div" | "jacobi" | "free" | "dye" | "light" | "march" | "soft", RawShaderMaterial>;
  private u: Record<string, IUniform>;
  private steps: number;
  readonly jets: Jet[] = Array.from({ length: JETS }, () => ({ at: new Vector3(), v: new Vector3(), r: 2, smoke: 0, heat: 0 }));
  /** Mouth, and how hard it draws. */
  readonly sink = new Vector4();
  /** How fast it dissolves, beyond the usual, per second. */
  thin = 0;
  /** A hand in the fog: where, and how fast it moves. */
  readonly hand = new Vector3();
  readonly sweep = new Vector3();

  /** `glsl` has uS, uSunC, uEye and shade(). */
  constructor(private low: boolean, uniforms: Record<string, IUniform>, glsl: string) {
    const [d, v] = [fine(low), rough(low)];
    this.steps = low ? 10 : 18;
    const rt = (w: number, h: number, two = false) => new WebGLRenderTarget(w, h, { type: HalfFloatType, format: two ? RGFormat : RGBAFormat, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
    const rv = () => rt(v.n[0] * v.g[0], v.n[2] * v.g[1]);
    const rd = () => rt(d.n[0] * d.g[0], d.n[2] * d.g[1], true);
    this.vel = [rv(), rv()];
    this.prs = [rv(), rv()];
    this.light = [rv(), rv()];
    this.dye = [rd(), rd()];
    this.curl = rv();
    this.div = rv();
    this.deep = new WebGLRenderTarget(2, 2, { type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter });
    const pair = () => new WebGLRenderTarget(2, 2, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter, count: 2 });
    this.seen = pair();
    this.raw = pair();
    const r = rng(9);
    this.grain = new Data3DTexture(new Uint8Array(32 ** 3).map(() => r() * 255), 32, 32, 32);
    Object.assign(this.grain, { format: RedFormat, type: UnsignedByteType, minFilter: LinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping, wrapR: RepeatWrapping, unpackAlignment: 1, needsUpdate: true });
    const u = (this.u = {
      ...uniforms,
      tV: { value: null }, tP: { value: null }, tD: { value: null }, tX: { value: null }, tL: { value: null }, tN: { value: this.grain }, tDeep: { value: this.deep.texture }, tA: { value: this.raw.textures[0] }, tB: { value: this.raw.textures[1] },
      uO: { value: new Vector3() }, uDt: { value: 0 }, uT: { value: 0 }, uRise: { value: 0 }, uMist: { value: 0 }, uThin: { value: 0 }, uFade: { value: 1 }, uSize: { value: new Vector2(2, 2) },
      uJet: { value: this.jets.map(() => new Vector4()) }, uAir: { value: this.jets.map(() => new Vector4()) }, uHot: { value: [0, 0, 0] }, uSink: { value: this.sink }, uPalm: { value: this.hand }, uSweep: { value: this.sweep },
    });
    const head = HEAD(low);
    const make = (body: string, extra = "") => new RawShaderMaterial({
      glslVersion: GLSL3, depthTest: false, depthWrite: false, blending: NoBlending, uniforms: u,
      vertexShader: "in vec3 position; void main(){ gl_Position=vec4(position.xy,0.,1.); }", fragmentShader: `${head}${extra}\n${body}`,
    });
    const O = "layout(location=0) out vec4 o;\n";
    const V = `${O}void main(){ ivec3 c; if(!cell(NV,GV,c)){ o=vec4(0.); return; } `;
    const J = `uniform vec4 uJet[${JETS}],uAir[${JETS}]; uniform vec4 uSink; uniform vec3 uPalm,uSweep;`;
    // Neighbours: X, Y, Z are steps of one cell.
    const near = (t: string) => `vec4 r=at(${t},c+X),l=at(${t},c-X),t=at(${t},c+Y),b=at(${t},c-Y),f=at(${t},c+Z),k=at(${t},c-Z);`;
    const XYZ = "const ivec3 X=ivec3(1,0,0),Y=ivec3(0,1,0),Z=ivec3(0,0,1);\n";
    this.m = {
      curl: make(`${V}${near("tV")} vec3 w=vec3(t.z-b.z-f.y+k.y,f.x-k.x-r.z+l.z,r.y-l.y-t.x+b.x)/(2.*H); o=vec4(w,length(w)); }`, XYZ),
      move: make(`${V}
        vec3 p=(vec3(c)+.5)/NV*BOX, w=p+uO; vec3 a=vol(tV,p-uDt*vol(tV,p-.5*uDt*at(tV,c).xyz,NV,GV).xyz,NV,GV).xyz; vec2 d=vol(tD,p,ND,GD).rg;
        a+=(vec3(-1.7,0.,.6)-a)*(1.-exp(-uDt*.09)); a.y+=uDt*(d.g*11.-min(d.r,1.)*.35);
        // Eddies that the grid would swallow, given back; and the unrest of open air.
        ${near("tX")} vec3 g=vec3(r.w-l.w,t.w-b.w,f.w-k.w); g/=length(g)+1e-3; a+=uDt*.42*H*cross(g,at(tX,c).xyz)*min(1.,d.r*4.);
        vec3 q=p*.17+vec3(0.,-uT*.5,uT*.2); a+=uDt*min(d.r*2.,1.)*13.*(vec3(n3(q),n3(q.zxy+9.),n3(q.yzx+21.))-.5);
        // Fast air tears itself into eddies, large and small.
        float sp=length(a); if(sp>1.5){ vec3 z=w*3.6-vec3(0.,0.,uT*22.), y=w*8.1+vec3(uT*31.,0.,0.); a+=uDt*sp*min(1.,d.r*3.)*(6.5*(vec3(n3(z),n3(z.yzx+11.),n3(z.zxy+23.))-.5)+4.5*(vec3(n3(y),n3(y.yzx+7.),n3(y.zxy+17.))-.5)); }
        for(int i=0;i<${JETS};i++){ vec3 s=w-uJet[i].xyz; float m=exp(-dot(s,s)/(uJet[i].w*uJet[i].w))*step(.001,uAir[i].w); a=mix(a,uAir[i].xyz*(.55+.9*n3(s*.6+uT*7.)),m*(1.-exp(-uDt*16.))); }
        { vec3 s=(w-uPalm)*vec3(1.,1.,.5); a+=(uSweep-a)*exp(-dot(s,s)/170.)*(1.-exp(-uDt*7.*min(1.,length(uSweep)*.1))); }
        vec3 n; float R=rock(w,n); a.y+=uDt*uChurn*uChurn*26.*exp(-pow((R-1.12)/.12,2.))*exp(-p.y*.2)*n3(vec3(w.xz*.3,uT*2.));
        if(R<1.) a=vec3(0.,uRise,0.); if(c.y==0) a.y=0.;
        o=vec4(clamp(a,-70.,70.),0.); }`, XYZ + ROCK + J),
      div: make(`${V}${near("tV")} if(c.y==0) b.y=0.; vec3 s=(vec3(c)+.5)/NV*BOX+uO-uSink.xyz; o=vec4((r.x-l.x+t.y-b.y+f.z-k.z)/(2.*H)+uSink.w*exp(-dot(s,s)/36.),0.,0.,0.); }`, XYZ + J),
      jacobi: make(`${V}${near("tP")} bool e=c.x==0||c.z==0||c.x==int(NV.x)-1||c.z==int(NV.z)-1||c.y==int(NV.y)-1; o=vec4(e?0.:(r.r+l.r+t.r+b.r+f.r+k.r-at(tX,c).r*H*H)/6.,0.,0.,0.); }`, XYZ),
      free: make(`${V}${near("tP")} vec3 a=at(tV,c).xyz-vec3(r.r-l.r,t.r-b.r,f.r-k.r)/(2.*H); vec3 n; float R=rock((vec3(c)+.5)/NV*BOX+uO,n); vec3 s=vec3(0.,uRise,0.); if(R<1.) a=s; else a-=n*min(dot(a-s,n),0.)*smoothstep(1.16,1.02,R); if(c.y==0) a.y=max(a.y,0.); o=vec4(a,0.); }`, XYZ + ROCK),
      dye: make(`${O}uniform float uMist,uThin; uniform float uHot[${JETS}];
      void main(){ ivec3 c; if(!cell(ND,GD,c)){ o=vec4(0.); return; }
        vec3 p=(vec3(c)+.5)/ND*BOX, w=p+uO, v=vol(tV,p,NV,GV).xyz; v=vol(tV,p-.5*uDt*v,NV,GV).xyz; vec2 d=vol(tD,p-uDt*v,ND,GD).rg; vec3 n; float R=rock(w,n);
        d.r*=exp(-uDt*(uThin+.15+.10*smoothstep(15.,50.,p.y))); d.r=max(d.r-uDt*(.006+uThin*.02),0.); d.g*=exp(-uDt*.75);
        // Banks of sea fog that always form again on the water.
        float bank=smoothstep(.40,.72,n3(vec3(w.x*.055+uT*.05,uT*.03,w.z*.075))*.65+n3(vec3(w.xz*.16,uT*.07+9.))*.35); float f=(.10+.62*bank)*exp(-p.y*p.y/(6.+22.*bank))*uMist*1.5; d.r+=max(f-d.r,0.)*(1.-exp(-uDt*.45));
        // Tonnes of water and rock meeting the sea: spray and steam along the waterline.
        d.r+=uDt*uChurn*uChurn*16.*exp(-pow((R-1.12)/.16,2.))*exp(-p.y*p.y/14.)*smoothstep(.25,.75,n3(vec3(w.xz*.22,uT*.9)));
        for(int i=0;i<${JETS};i++){ vec3 s=w-uJet[i].xyz; float m=exp(-dot(s,s)/(uJet[i].w*uJet[i].w))*(.35+1.3*n3(s*.8+uT*8.)); d+=uDt*uAir[i].w*m*vec2(1.,uHot[i]); }
        // A hand that sweeps through drags some of the mist along.
        { vec3 s=(w-uPalm)*vec3(1.,1.,.6); d.r+=uDt*min(length(uSweep)*.05,1.)*1.5*exp(-dot(s,s)/70.)*smoothstep(.25,.75,n3(w*.35+uT)); }
        // It draws in the mist from all round, and swallows it.
        float s=length(w-uSink.xyz), on=clamp(uSink.w*.5,0.,1.); d.r+=uDt*on*.55*smoothstep(16.,28.,s)*smoothstep(62.,34.,s)*smoothstep(.50,.80,n3(w*.11+uT*.2)*.6+n3(w*.27-uT*.3)*.4); d*=1.-min(1.,uDt*8.*on)*exp(-s*s/30.);
        if(R<.97) d*=exp(-uDt*5.); vec2 e=min(p.xz,BOX.xz-p.xz); d*=mix(exp(-uDt*2.5),1.,smoothstep(0.,16.,min(min(e.x,e.y),BOX.y-p.y))); o=vec4(min(d,vec2(4.)),0.,0.); }`, ROCK + J),
      light: make(`${V}vec3 p=(vec3(c)+.5)/NV*BOX; float m=0., a=0.; for(int i=1;i<=${low ? 5 : 8};i++) m+=vol(tD,p+uS*float(i)*2.6,ND,GD).r; for(int i=1;i<=3;i++) a+=vol(tD,p+vec3(-.8,3.,1.6)*float(i),ND,GD).r; float n=vol(tD,p,ND,GD).r; for(int i=0;i<8;i++) n=max(n,vol(tD,p+(vec3(i&1,(i>>1)&1,i>>2)*2.-1.)*vec3(4.,3.,4.),ND,GD).r); o=mix(vec4(exp(-m*.36)*shade(p+uO),exp(-a*.42),0.,0.),at(tP,c),.55); o.b=n; }`, glsl),
      march: make(`layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; uniform sampler2D tDeep; uniform mat4 uInv,uCam; uniform vec2 uSize; uniform vec3 uE0,uE1; uniform float uGlow,uFade;
      void main(){
        vec2 v=gl_FragCoord.xy/uSize*2.-1.; vec4 q=uInv*vec4(v,1.,1.); vec3 d=normalize((uCam*vec4(q.xyz/q.w,0.)).xyz), e=uEye-uO; vec3 i=1./d, a=-e*i, b=(BOX-e)*i, lo=min(a,b), hi=max(a,b);
        float t0=max(max(lo.x,lo.y),max(lo.z,0.)), t1=min(hi.x,min(hi.y,hi.z)); o0=o1=vec4(0.); if(d.y<0.) t1=min(t1,max(e.y,0.)/-d.y); if(t1<=t0||uFade<=0.) return;
        // Pixels beside the rock borrow its distance, so that its outline stays clean when this small picture is enlarged.
        ivec2 z=ivec2(gl_FragCoord.xy); float tr=texelFetch(tDeep,z,0).r; if(tr<=0.) for(int k=0;k<25;k++) tr=max(tr,texelFetch(tDeep,clamp(z+ivec2(k%5-2,k/5-2),ivec2(0),ivec2(uSize)-1),0).r); if(tr<=0.) tr=1e5;
        float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))), h=(t1-t0)/${low ? "28." : "44."}; float T=1.; vec3 L=vec3(0.); bool done=false;
        float m=max(dot(d,uS),0.); vec3 sun=uSunC*vec3(1.,.40,.145)*(.075+.30*pow(m,5.)+.60*pow(m,40.));
        for(int k=0;k<${low ? 28 : 44};k++){
          float s=t0+h*float(k); vec3 p=e+d*(s+h*j); float g=0.; vec2 c=vec2(0.); vec3 l=vec3(0.);
          // Nothing anywhere near: on.
          if(vol(tL,p,NV,GV).b>.004){ vec3 fold=p*3.1+vec3(uT*2.6,-uT*3.4,uT*1.5); fold=vec3(n3(fold),n3(fold.yzx+13.),n3(fold.zxy+27.))-.5; vec3 f0=p+fold*vec3(11.,8.,11.)*smoothstep(1.,14.,p.y); c=vol(tD,f0,ND,GD).rg;
          if(c.r>.004){ vec3 w=p+vec3(uT*1.3,-uT*.5,0.); float n=n3(w*.23)*.42+n3(w*.55+5.)*.33+n3(w*1.3)*.25; g=min(c.r,1.6)*smoothstep(.05,.75,min(c.r,.62)*.95+(n-.46)*2.6)*1.25*uFade; vec2 y=vol(tL,f0+uS*2.,NV,GV).rg*vec2(1.,.45+1.1*n); vec3 x=p+uO, e0=x-uE0, e1=x-uE1;
            l=vec3(.172,.086,.048)*(.16+1.0*y.g)+sun*y.r+vec3(1.,.22,.030)*(uGlow*3.2*(1./(14.+dot(e0,e0))+1./(14.+dot(e1,e1)))+min(c.g,1.)*.75); } }
          float x=g*.34; if(!done&&tr<s+h){ float f=clamp((tr-s)/h,0.,1.), A=T*exp(-x*h*f); o0=vec4(L+l*(T-A),1.-A); done=true; }
          float N=T*exp(-x*h); L+=l*(T-N); T=N; if(T<.01) break;
        }
        o1=vec4(L,1.-T); if(!done) o0=o1; }`, glsl),
      // The offsets of the march repeat every three pixels: this mean takes them out again.
      soft: make(`layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; uniform sampler2D tA,tB; uniform vec2 uSize; void main(){ ivec2 z=ivec2(gl_FragCoord.xy), m=ivec2(uSize)-1; o0=o1=vec4(0.); for(int k=0;k<9;k++){ ivec2 q=clamp(z+ivec2(k%3-1,k/3-1),ivec2(0),m); o0+=texelFetch(tA,q,0)/9.; o1+=texelFetch(tB,q,0)/9.; } }`),
    };
  }

  get passes() {
    return Object.values(this.m);
  }

  /** Two pictures of the fog for whatever is drawn: before the rock, before water and sky. */
  get textures(): Texture[] {
    return this.seen.textures;
  }

  resize(aspect: number, height: number) {
    const h = Math.min(this.low ? 260 : 380, Math.round(height / 2));
    const w = Math.max(2, Math.round(h * aspect));
    if (w === this.seen.width && h === this.seen.height) return;
    this.seen.setSize(w, h);
    this.raw.setSize(w, h);
    this.deep.setSize(w, h);
    (this.u.uSize.value as Vector2).set(w, h);
  }

  clear(r: WebGLRenderer) {
    r.setClearColor(0, 0);
    for (const t of [...this.vel, ...this.prs, ...this.dye, ...this.light, this.seen]) {
      r.setRenderTarget(t);
      r.clear();
    }
  }

  /** The air, one step further. x, z: middle of the box and its far side. */
  step(r: WebGLRenderer, dt: number, time: number, x: number, z: number, rise: number, mist: number) {
    const { u, m, vel, prs, dye, light, fs } = this;
    (u.uO.value as Vector3).set(x - BOX.x / 2, 0, z);
    u.uDt.value = Math.min(dt, 1 / 30);
    u.uT.value = time;
    u.uRise.value = rise;
    u.uMist.value = mist;
    u.uThin.value = this.thin;
    this.jets.forEach((j, i) => {
      (u.uJet.value as Vector4[])[i].set(j.at.x, j.at.y, j.at.z, j.r);
      (u.uAir.value as Vector4[])[i].set(j.v.x, j.v.y, j.v.z, j.smoke);
      (u.uHot.value as number[])[i] = j.heat;
    });
    const pass = (k: keyof typeof m, to: WebGLRenderTarget) => fs.draw(r, m[k], to);
    u.tV.value = vel[0].texture;
    u.tD.value = dye[0].texture;
    pass("curl", this.curl);
    u.tX.value = this.curl.texture;
    pass("move", vel[1]);
    u.tV.value = vel[1].texture;
    pass("div", this.div);
    u.tX.value = this.div.texture;
    for (let i = 0; i < this.steps; i++) {
      u.tP.value = prs[i & 1].texture;
      pass("jacobi", prs[(i & 1) ^ 1]);
    }
    u.tP.value = prs[this.steps & 1].texture;
    pass("free", vel[0]);
    u.tV.value = vel[0].texture;
    pass("dye", dye[1]);
    dye.reverse();
    u.tD.value = dye[0].texture;
    u.tP.value = light[0].texture;
    pass("light", light[1]);
    light.reverse();
  }

  /** What the lens sees of it. */
  look(r: WebGLRenderer, fade: number) {
    this.u.uFade.value = fade;
    this.u.tL.value = this.light[0].texture;
    this.u.tD.value = this.dye[0].texture;
    this.fs.draw(r, this.m.march, this.raw);
    this.fs.draw(r, this.m.soft, this.seen);
  }

  dispose() {
    for (const t of [...this.vel, ...this.prs, ...this.dye, ...this.light, this.curl, this.div, this.deep, this.seen, this.raw]) t.dispose();
    this.grain.dispose();
    for (const k of Object.values(this.m)) k.dispose();
  }
}
