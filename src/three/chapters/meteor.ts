/**
 * Expertise: a burning mountain falls over a sea of clouds. It opens on the fire round a dark middle, seen from ahead,
 * where the flight into the giant's eye ends. Then over its skin, through the cave inside it, out into its wake; it breaks,
 * the visitor drifts between the pieces, and its five great ones melt, grow round and cool to the five steel spheres of
 * the next scene. The rock and its pieces: journey-assets/meteor/meteor.py. Fire and clouds: ../plasma.ts.
 */
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DepthTexture, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry,
  LessEqualCompare, LinearFilter, Matrix4, Mesh, OrthographicCamera, PerspectiveCamera, Quaternion, Scene, ShaderMaterial, UnsignedIntType, Vector2, Vector3, Vector4, WebGLRenderTarget, type WebGLRenderer,
} from "three";
import { NOISE } from "../glsl";
import { AIRY, BODIES, FLAME, Plasma, SKYDOME } from "../plasma";
import type { Chapter, Ctx } from "../types";
import { clamp, damp, lerp, rng, ss } from "../util";
import { cradleView, type Cradle } from "./cradle";

export type Piece = { geo: BufferGeometry; c: Vector3; reach: number };

/** Unpacks the pieces; the last one is the pebble that stands for all small stones. */
export async function loadMeteor(file: Promise<Response>, breathe: () => Promise<void>): Promise<Piece[]> {
  const r = await file;
  if (!r.ok) throw new Error(`meteor: ${r.status}`);
  const buf = await r.arrayBuffer();
  const v = new DataView(buf);
  const n = v.getInt32(0, true);
  const heads = Array.from({ length: n }, (_, i) => {
    const o = 4 + i * 24;
    const g = (k: number) => v.getFloat32(o + 8 + k * 4, true);
    return { verts: v.getInt32(o, true), index: v.getInt32(o + 4, true), c: new Vector3(g(0), g(1), g(2)), reach: g(3) };
  });
  let at = 4 + n * 24;
  const out: Piece[] = [];
  for (const h of heads) {
    const geo = new BufferGeometry();
    geo.setAttribute("aAt", new BufferAttribute(new Uint16Array(buf, at, h.verts * 4), 4, true));
    at += h.verts * 8;
    geo.setAttribute("aN", new BufferAttribute(new Int8Array(buf, at, h.verts * 4), 4, true));
    at += h.verts * 4;
    geo.setAttribute("aK", new BufferAttribute(new Uint8Array(buf, at, h.verts * 4), 4, true));
    at += h.verts * 4;
    out.push({ geo, c: h.c, reach: h.reach });
  }
  heads.forEach((h, i) => {
    out[i].geo.setIndex(new BufferAttribute(new Uint16Array(buf, at, h.index), 1));
    at += h.index * 2;
  });
  await breathe();
  return out;
}

const SUN = new Vector3(-0.38, 0.21, -0.9).normalize();
/** Half the size of the shadow picture. */
const CAST = 24;
/** The story: where it breaks, where the pieces begin to melt. */
const BREAK = 0.636;
const MELT = 0.752;
/** The five spheres at the end: how much larger than in the next scene, and where. */
const K = 6;
const HOME = new Vector3(0, -8, 0);
/** Length of a stroke of lightning: points of the main channel. */
const BOLT = 48;
const TWIGS = 5;

/** p, place of the lens x y z, what it looks at x y z, roll, lens angle. Everything flies with the rock; the wind blows to -z. */
const PATH: number[][] = [
  [0, 0.5, 0.6, 52, 0, 0, 0, 0, 40],
  [0.07, 2, 1.4, 45, 0, 0, 0, 0.02, 40],
  [0.17, 27, 3.5, 32, -2, -0.5, -7, 0.05, 40],
  [0.255, 33, 7, 18, -3, 0, -10, 0.04, 40],
  [0.31, 17, 13.5, 17, 1, 5, 0, -0.06, 44],
  [0.355, 7, 14.2, 11, 0.5, 7.5, -4, -0.05, 46],
  [0.392, 3, 13.2, 4.6, 1.6, 6.5, -0.5, 0, 48],
  [0.4012, 2.52, 12, 3.25, 0.97, 4.96, -2.39, 0.02, 49.76],
  [0.4105, 2.13, 9.97, 2.06, 0.35, 2.88, -4.42, 0.05, 52.59],
  [0.4198, 1.6, 7.96, 1.18, -0.46, 1.08, -6.32, 0.05, 55.65],
  [0.429, 0.91, 5.82, 0.53, -2.27, -0.64, -7.79, 0.05, 59.13],
  [0.4383, 0.3, 4.2, 0.26, -4.99, -1.76, -8.2, 0.05, 61.04],
  [0.4475, -0.2, 2.99, 0.07, -7.63, -2.43, -8.01, 0.04, 61.94],
  [0.4567, -0.66, 1.96, -0.43, -10.43, -2.7, -7.37, 0.03, 62],
  [0.466, -0.86, 1.03, -1.25, -12.8, -2.73, -6.23, 0.02, 61.97],
  [0.4753, -0.88, 0.11, -2.22, -14.49, -2.71, -4.52, 0, 61.6],
  [0.4845, -0.85, -0.74, -3.48, -15.41, -2.71, -2.72, -0.01, 60.78],
  [0.4938, -0.66, -1.45, -5.04, -15.41, -2.78, -1.12, -0.02, 59.53],
  [0.503, 0.59, -2, -6.91, -13.42, -2.72, 0.67, -0.01, 58.12],
  [0.5123, 2.19, -2.22, -9.51, -10.02, -2.33, 1.68, 0, 56.35],
  [0.5215, 3.93, -2.22, -13.1, -5.9, -1.79, 0.99, 0.01, 54.28],
  [0.5308, 5.57, -1.87, -17.79, -2.19, -1.04, -1.79, 0.02, 52.03],
  [0.54, 7.5, -1.4, -22, 0.5, -0.4, -5, 0.03, 50],
  [0.572, 16.5, 3.2, -32, 0, 0, -4, -0.04, 45],
  [0.61, 24, 6.5, -31, 0, 0, -2, -0.05, 42],
  [0.65, 25.5, 5.8, -22.7, 0, 0, 0, -0.03, 42],
  [0.69, 12.4, 2, -7.6, 0, 0, 0, 0.03, 50],
  [0.72, 10.5, 0.9, 5.5, 0, 0, 0, 0.04, 50],
  [0.755, 11.2, 0.5, 30.6, 0, 0, 2, 0, 46],
  [0.79, -4, 7, 48, 0, -1, 2, 0, 42],
  [0.83, -30, 14, 66, 0, -3, 0, 0, 38],
];
const lane = PATH[0].length - 1;
/** Slopes that never swing past a key. */
const SLOPE = PATH.map((k, i) =>
  Array.from({ length: lane }, (_, j) => {
    const a = PATH[i - 1];
    const b = PATH[i + 1];
    if (!a || !b) return 0;
    const l = (k[j + 1] - a[j + 1]) / (k[0] - a[0]);
    const r = (b[j + 1] - k[j + 1]) / (b[0] - k[0]);
    return l * r <= 0 ? 0 : (2 * l * r) / (l + r);
  }),
);
const way = (p: number, out: number[]) => {
  let i = 0;
  while (i < PATH.length - 2 && p > PATH[i + 1][0]) i++;
  const [a, b] = [PATH[i], PATH[i + 1]];
  const h = b[0] - a[0];
  const t = clamp((p - a[0]) / h);
  const [t2, t3] = [t * t, t * t * t];
  for (let j = 0; j < lane; j++) out[j] = (2 * t3 - 3 * t2 + 1) * a[j + 1] + (t3 - 2 * t2 + t) * h * SLOPE[i][j] + (3 * t2 - 2 * t3) * b[j + 1] + (t3 - t2) * h * SLOPE[i + 1][j];
};

/** Broken stone from three sides: tilt of the surface, and its height. */
const STONE = /* glsl */ `
uniform sampler2D tG;
const mat3 TA=mat3(.584,.735,-.343,-.798,.419,-.434,-.175,.527,.832), TB=mat3(-.464,.520,.717,-.852,-.471,-.227,.219,-.713,.666);
vec4 chips(mat3 M,vec3 p,vec3 n,float s,float o){ vec3 q=M*p*s+o, w=abs(M*n); w*=w; w*=w; w/=w.x+w.y+w.z; vec3 a=texture2D(tG,q.zy).xyz, b=texture2D(tG,q.xz).xyz, c=texture2D(tG,q.xy).xyz; vec2 x=a.xy*2.-1., y=b.xy*2.-1., z=c.xy*2.-1.; return vec4((vec3(0.,x.y,x.x)*w.x+vec3(y.x,0.,y.y)*w.y+vec3(z.x,z.y,0.)*w.z)*M,a.z*w.x+b.z*w.y+c.z*w.z); }
float ggx(vec3 n,vec3 v,vec3 l,float r,float f0){ vec3 h=normalize(l+v); float a=r*r, nh=max(dot(n,h),0.), d=nh*nh*(a*a-1.)+1., nl=max(dot(n,l),0.), nv=max(dot(n,v),.05), k=a*.5+.06; return nl*a*a/(12.566*d*d)/((nl*(1.-k)+k)*(nv*(1.-k)+k))*(f0+(1.-f0)*pow(1.-max(dot(h,l),0.),5.))*3.14; }
`;

export class Meteor implements Chapter {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(42, 1, 0.08, 4000);
  readonly fov = 42;
  /** The next scene, for the last picture. */
  next: Cradle | null = null;
  private u;
  private plasma: Plasma;
  private pieces: { mesh: Mesh; c: Vector3; to: Vector3; axis: Vector3; speed: number; spin: number; drag: number; reach: number; push: Vector3; pushed: Vector3; melt: number }[] = [];
  private stones: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private seeds: { at: Vector3; to: Vector3; axis: Vector3; spin: number; speed: number; size: number; loose: number; phase: number }[] = [];
  private sparks: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private bolt: Mesh<BufferGeometry, ShaderMaterial>;
  private back: Mesh;
  private shadow: WebGLRenderTarget;
  private sunlens = new OrthographicCamera(-CAST, CAST, CAST, -CAST, 1, 110);
  private far: ShaderMaterial;
  private cast: ShaderMaterial;
  private at = 0;
  private fresh = true;
  private flow = 0;
  private drift = new Vector3();
  private bend = new Vector2();
  private flare = 0;
  private flash = 0;
  private wait = 1.5;
  private strikes = 0;
  private held = false;
  private rand = rng(41);
  private key = new Array<number>(lane).fill(0);
  private theta = new Float32Array(5);
  private a = new Vector3();
  private b = new Vector3();
  private c = new Vector3();
  private d = new Vector3();
  private q = new Quaternion();
  private m = new Matrix4();
  private one = new Vector3(1, 1, 1);
  private sky = new Color(9999, 9999, 9999);

  constructor(private ctx: Ctx, model: Piece[]) {
    const low = ctx.tier === "low";
    const side = low ? 768 : 1536;
    const depth = new DepthTexture(side, side, UnsignedIntType);
    depth.compareFunction = LessEqualCompare;
    depth.minFilter = depth.magFilter = LinearFilter;
    this.shadow = new WebGLRenderTarget(side, side, { depthTexture: depth });
    this.sunlens.position.copy(SUN).multiplyScalar(55);
    this.sunlens.lookAt(0, 0, 0);
    this.sunlens.updateMatrixWorld();
    const { camera } = this;
    const u = (this.u = {
      uS: { value: SUN }, uTime: { value: 0 }, uEye: { value: camera.position }, uInv: { value: camera.projectionMatrixInverse }, uCam: { value: camera.matrixWorld },
      tCast: { value: depth }, uCastM: { value: new Matrix4().multiplyMatrices(this.sunlens.projectionMatrix, this.sunlens.matrixWorldInverse) }, tG: { value: ctx.textures.rock_g },
      uDrift: { value: this.drift }, uFlow: { value: 0 }, uBend: { value: this.bend }, uDeck: { value: -60 }, uCloud: { value: 1 },
      uB: { value: Array.from({ length: BODIES }, () => new Vector4()) }, uHot: { value: new Float32Array(BODIES) }, uFire: { value: 1 }, uShaft: { value: 0 }, uCore: { value: 0 }, uSwirl: { value: 0 },
      uBolt: { value: new Vector3(0, -80, -60) }, uFlash: { value: 0 }, uHeat: { value: 1 }, uSteel: { value: 0 }, tEnv: { value: null as unknown },
      uMelt: { value: 0 }, uC: { value: new Vector3() }, uGlow: { value: 0 }, uHand: { value: new Vector3() }, uAspect: { value: 1 }, uStreak: { value: 1 }, uPx: { value: 0.001 }, uBroken: { value: 0 },
    });
    this.plasma = new Plasma(low, u);

    const tri = new BufferGeometry();
    tri.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.back = new Mesh(tri, new ShaderMaterial({
      uniforms: u, depthTest: false, depthWrite: false,
      vertexShader: "varying vec3 vD; uniform mat4 uInv,uCam; void main(){ vec4 q=uInv*vec4(position.xy,1.,1.); vD=(uCam*vec4(q.xyz/q.w,0.)).xyz; gl_Position=vec4(position.xy,1.,1.); }",
      fragmentShader: `varying vec3 vD; uniform float uTime; ${NOISE}${SKYDOME}${AIRY}
      void main(){ vec3 d=normalize(vD); vec3 c=dome(d); float k=max(dot(d,uS),0.);
        // Ice clouds very high up, drawn out by the wind.
        if(d.y>.0){ vec2 q=d.xz/(d.y+.16); float n=fbm(vec2(q.x*.9+q.y*.22,q.y*.16)+vec2(0.,uTime*.006)), m=fbm(vec2(q.x*3.1-q.y*.5,q.y*.42)+n*1.7); float s=smoothstep(.44,.86,n*.62+m*.42)*smoothstep(.0,.16,d.y); c+=vec3(1.,.21,.035)*s*(.13+.55*pow(k,5.)); }
        c+=vec3(1.,.62,.36)*smoothstep(.99955,.99975,k)*26.;
        gl_FragColor=vec4(airy(c,9999.),1.); }`,
    }));
    this.back.frustumCulled = false;
    this.back.renderOrder = -10;
    this.scene.add(this.back);

    // Place of a point: rock, or, for the great pieces, on the way to a drop.
    const place = "attribute vec4 aAt,aN,aK; uniform float uMelt; uniform vec3 uC; vec3 place(out vec3 l,out vec3 n){ l=aAt.xyz*32.-16.; vec3 r=l-uC; vec3 s=normalize(r); n=normalize(mix(normalize(aN.xyz),s,uMelt)); return mix(r,s*3.,uMelt); }";
    const lamp = /* glsl */ `uniform highp sampler2DShadow tCast; uniform mat4 uCastM; uniform vec3 uBolt; uniform float uTime,uFire,uFlash,uFlow,uHeat,uBroken;
      const vec3 SUNC=vec3(1.,.47,.20)*5.2;
      float lit(vec3 p,vec3 n){ vec4 q=uCastM*vec4(p+n*.09,1.); vec3 u=q.xyz*.5+.5; if(max(abs(u.x-.5),abs(u.y-.5))>.495) return 1.; u.z-=.0012; float r=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))*6.2832, s=0.; for(int i=0;i<${low ? 4 : 7};i++){ float g=float(i), a=r+g*2.39996, l=sqrt((g+.5)/${low ? "4." : "7."})*.0032; s+=texture(tCast,vec3(u.xy+vec2(cos(a),sin(a))*l,u.z)); } return s/${low ? "4." : "7."}; }`;
    const rock = new ShaderMaterial({
      uniforms: u,
      vertexShader: `${place} varying vec3 vP,vL,vN,vM; varying vec4 vK; void main(){ vec3 l,n; vec3 p=place(l,n); vL=l; vN=n; vK=aK; mat3 R=mat3(modelMatrix); vM=R*n; vec4 w=modelMatrix*vec4(p,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `varying vec3 vP,vL,vN,vM; varying vec4 vK; uniform vec3 uEye; uniform float uMelt,uSteel,uGlow; uniform samplerCube tEnv; uniform mat4 modelMatrix; ${NOISE}${SKYDOME}${FLAME}${AIRY}${STONE}${lamp}
      void main(){
        vec3 V=uEye-vP; float dist=length(V); V/=dist; mat3 R=mat3(modelMatrix); vec3 n0=normalize(vN);
        float cr=vK.y*2.55, deep=vK.z*12.75, cave=smoothstep(.2,.45,vK.w)*smoothstep(.85,.6,vK.w), torn=smoothstep(.75,.95,vK.w);
        vec4 a=chips(TA,vL,n0,.085,.13), b=chips(TB,vL,n0,.27,.61); vec3 bump=a.xyz*1.05+b.xyz*1.; float hh=a.w*.5+b.w*.5;
        float near=smoothstep(26.,7.,dist); if(near>.01){ vec4 c=chips(TA,vL.zxy,n0.zxy,.93,.37); bump+=c.yzx*.62*near; hh+=(c.w-.5)*.42*near; }
        float close=smoothstep(7.,2.,dist); if(close>.01){ vec4 c=chips(TB,vL.yzx,n0.yzx,3.1,.21); bump+=c.zxy*.5*close; hh+=(c.w-.5)*.22*close; }
        bump*=1.-uMelt; vec3 n=normalize(R*normalize(n0+bump)), m=normalize(vM);
        float big=vn(vL.xy*.21+vL.z*.17), mid=vn(vL.zy*.74+vL.x*.5+9.), fine=vn(vL.xz*2.3+vL.y*1.7);
        float ao=vK.x; float cav=smoothstep(.2,.68,hh), occ=ao*mix(.35,1.,cav);
        // Black crust that has been molten, iron stains, paler stone where it is broken.
        vec3 al=mix(vec3(.026,.023,.022),vec3(.090,.076,.068),smoothstep(.3,.75,big*.5+cav*.5)); al=mix(al,vec3(.170,.068,.030),smoothstep(.52,.8,mid*.6+big*.4)*.55); al=mix(al,vec3(.17,.135,.11),torn*.65*cav); al*=.6+.7*cav; al*=.8+.4*fine;
        float iron=smoothstep(.70,.92,fine*.5+cav*.5)*(1.-cave); float rough=mix(.86,.56,iron); float f0=mix(.035,.16,iron);
        // Heat: the bow is worn away by the air, molten stone runs back from it in threads; cracks and breaks show what is inside.
        float front=dot(m,vec3(0.,0.,1.)); float bow=smoothstep(.18,1.02,front+.22*(big-.5))*(1.-cave)*(1.-torn);
        float ang=atan(vP.y,vP.x)*9.; float run=vn(vec2(ang*1.1+mid*1.5,(vP.z+uFlow*.22)*.16))*.6+vn(vec2(ang*3.7,(vP.z+uFlow*.34)*.30))*.4;
        float t=bow*(.04+1.05*pow(1.-cav,3.)+.26*run)*uHeat; t+=smoothstep(.60,.88,run)*smoothstep(-.75,.25,front)*(1.-cave)*(1.-torn)*.42*uHeat*(1.-.6*cav);
        float seam=exp(-pow(cr/.15,2.))*(1.-torn)*smoothstep(.25,.6,vn(vL.xy*.42+vL.z*.35)+.15*uBroken); t+=seam*(.86+.2*sin(uTime*1.7+vL.x))*(1.-cave*.3);
        // In the cave lava stands in the hollows and creeps through the veins.
        float vein=1.-abs(vn(vL.xy*.55+vL.zx*.31+vec2(uTime*.02,0.))*2.-1.); float pool=smoothstep(.52,.12,hh+(vn(vL.xz*.33+4.)-.5)*.7); t+=cave*(pow(vein,7.)*.72+pool*.80)*(.8+.2*sin(uTime*.9+vL.z*1.3+vL.x));
        // A fresh break: white in the middle, crusts of black over it.
        float heart=smoothstep(.3,6.5,deep); float crust=smoothstep(.36,.62,hh*.65+vn(vL.yz*.8+vL.x*.6)*.42); t+=torn*(.24+.86*heart)*mix(1.,.10,crust)*uGlow;
        // Molten all through.
        float film=vn(vL.xy*.9+vec2(uTime*.13,vL.z*.7))*.6+vn(vL.zy*2.1-uTime*.11)*.4; t=mix(t,(.10+.92*smoothstep(.36,.74,film))*(1.-uSteel*1.15),smoothstep(.15,.9,uMelt));
        vec3 E=mix(vec3(.105,.026,.0062),vec3(.040,.017,.014),m.y*.5+.5)*1.5*occ+vec3(.30,.075,.016)*pow(max(-m.y,0.),1.5)*occ;
        float sun=lit(vP,m)*smoothstep(-.02,.2,dot(m,uS)); E+=SUNC*max(dot(n,uS),0.)*sun;
        // The fire round it lights its flanks; it is never still.
        float flick=.75+.5*vn(vec2(vP.z*.22+uFlow*.09,ang*.35)); float open=1.-cave; E+=vec3(1.,.185,.022)*uFire*flick*open*occ*(1.5*pow(max(n.z*.6+.4,0.),2.)+1.15*smoothstep(4.,-8.,vP.z)*(.45+.55*max(dot(n,normalize(vec3(vP.xy,-3.))),0.)));
        E+=cave*vec3(1.,.170,.018)*(.62+.42*max(-n.y,0.))*(.25+.75*ao)*2.5;
        E+=torn*vec3(1.,.17,.02)*uGlow*.55*(.3+.7*ao);
        vec3 bl=uBolt-vP; float bd=length(bl); E+=vec3(1.,.72,.55)*uFlash*max(dot(n,bl/bd)*.7+.3,0.)*(5200./(1400.+bd*bd))*open;
        vec3 c=al*E; vec3 F=reflect(-V,n); float fr=f0+(1.-f0)*pow(1.-max(dot(n,V),0.),5.)*(1.-rough*.7);
        c+=SUNC*sun*ggx(n,V,uS,rough,f0)*.8; c+=(dome(F)*open+vec3(1.,.17,.02)*.5*cave)*fr*occ*(1.-rough*.5);
        c+=vec3(1.,.2,.026)*uFire*open*fr*.9*occ*smoothstep(.0,.9,F.z*.5+.3);
        c+=flame(t)*(1.-.45*cav*(1.-uMelt))*.72;
        if(uMelt>.01){ // A drop: skin of liquid metal, then steel.
          vec3 g=normalize(vM+.10*(1.-uSteel)*(vec3(vn(vL.yz*.8+uTime*.3),vn(vL.zx*.8-uTime*.26),vn(vL.xy*.8+uTime*.2))-.5)); vec3 r=reflect(-V,g); float cs=max(dot(g,V),0.); vec3 room=mix(dome(r)*vec3(1.6,1.3,1.2)+SUNC*pow(max(dot(r,uS),0.),260.)*3.,textureCube(tEnv,r).rgb,uSteel); vec3 st=room*mix(vec3(.80,.79,.785),vec3(1.),pow(1.-cs,5.))+flame(t*1.0)*(1.-uSteel); c=mix(c,st,smoothstep(.35,.95,uMelt)); }
        gl_FragColor=vec4(airy(max(c,0.),dist),1.); }`,
    });
    const by = rng(7);
    const each = (r: WebGLRenderer, s: Scene, c: unknown, g: BufferGeometry, m: unknown, i: number) => {
      const o = this.pieces[i];
      const mt = m as ShaderMaterial;
      mt.uniforms.uMelt.value = o.melt;
      (mt.uniforms.uC.value as Vector3).copy(o.c);
      mt.uniformsNeedUpdate = true;
    };
    model.slice(0, -1).forEach((o, i) => {
      const mesh = new Mesh(o.geo, rock);
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.matrix.makeTranslation(o.c);
      mesh.onBeforeRender = (r, s, c, g, m) => each(r, s as Scene, c, g, m, i);
      this.scene.add(mesh);
      // Thrown outwards from the axis more than along it: the middle opens for the visitor. Small pieces fly faster, and the air holds them back more.
      const to = o.c.clone().multiply(new Vector3(1, 1, 0.75)).normalize();
      const speed = 13 * Math.pow(6 / o.reach, 1.4) * (0.85 + by() * 0.3);
      this.pieces.push({ mesh, c: o.c, to, axis: new Vector3(by() - 0.5, by() - 0.5, by() - 0.5).normalize(), speed, spin: (0.5 + by() * 0.7) * (by() < 0.5 ? -1 : 1), drag: 6 / o.reach, reach: o.reach, push: new Vector3(), pushed: new Vector3(), melt: 0 });
    });
    this.far = new ShaderMaterial({ uniforms: u, side: DoubleSide, vertexShader: `${place} varying vec3 vP; void main(){ vec3 l,n; vec4 w=modelMatrix*vec4(place(l,n),1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`, fragmentShader: "varying vec3 vP; uniform vec3 uEye; void main(){ gl_FragColor=vec4(length(vP-uEye)); }" });
    this.cast = new ShaderMaterial({ uniforms: u, side: DoubleSide, colorWrite: false, vertexShader: `${place} void main(){ vec3 l,n; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(place(l,n),1.); }`, fragmentShader: "void main(){ gl_FragColor=vec4(1.); }" });

    // Small stones: a few always fly along, the others come out of the break.
    const pebble = model[model.length - 1].geo;
    const count = low ? 110 : 260;
    const sg = new InstancedBufferGeometry();
    sg.index = pebble.index;
    for (const k of ["aAt", "aN"]) sg.setAttribute(k, pebble.getAttribute(k));
    sg.instanceCount = count;
    for (const k of ["aX", "aY", "aZ"]) {
      const b = new InstancedBufferAttribute(new Float32Array(count * 4), 4);
      b.setUsage(DynamicDrawUsage);
      sg.setAttribute(k, b);
    }
    for (let i = 0; i < count; i++) {
      const loose = i % 7 === 0 ? 1 : 0;
      const a = by() * 6.283;
      const h = by() * 2 - 1;
      const f = Math.sqrt(1 - h * h);
      const to = new Vector3(Math.cos(a) * f, Math.sin(a) * f, h * 0.8);
      const at = loose ? new Vector3(Math.cos(a) * (12 + by() * 9), Math.sin(a) * (11 + by() * 8), -16 - by() * 50) : to.clone().multiplyScalar(2 + by() * 5.5);
      this.seeds.push({ at, to, loose, axis: new Vector3(by() - 0.5, by() - 0.5, by() - 0.5).normalize(), spin: (0.8 + by() * 2.6) * (by() < 0.5 ? -1 : 1), speed: 14 + by() * by() * 34, size: loose ? 0.25 + by() * by() * 1.1 : 0.07 + Math.pow(by(), 3.2) * 1.15, phase: by() * 6.283 });
    }
    this.stones = new Mesh(sg, new ShaderMaterial({
      uniforms: u,
      vertexShader: "attribute vec4 aAt,aN,aX,aY,aZ; varying vec3 vP,vL,vN,vR; varying float vH; void main(){ vec3 l=aAt.xyz*32.-16.; vec4 h=vec4(l,1.); vec3 p=vec3(dot(aX,h),dot(aY,h),dot(aZ,h)); vP=p; vL=l; vR=aN.xyz; float s=length(aX.xyz); vN=vec3(dot(aX.xyz,aN.xyz),dot(aY.xyz,aN.xyz),dot(aZ.xyz,aN.xyz))/max(s,1e-4); vH=fract(aX.w*7.3+aY.w); vL+=vH*9.; gl_Position=s<.001?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(p,1.); }",
      fragmentShader: `varying vec3 vP,vL,vN,vR; varying float vH; uniform vec3 uEye; uniform float uGlow; ${NOISE}${SKYDOME}${FLAME}${AIRY}${STONE}${lamp}
      void main(){ vec3 V=uEye-vP; float dist=length(V); V/=dist; vec3 n0=normalize(vN); vec4 a=chips(TA,vL,normalize(vR),.55,.2); vec3 n=normalize(n0+a.xyz*.9); float hh=a.w;
        vec3 al=mix(vec3(.04,.034,.03),vec3(.13,.10,.082),hh); vec3 E=mix(vec3(.15,.038,.009),vec3(.05,.021,.017),n.y*.5+.5)+vec3(1.,.47,.20)*5.2*max(dot(n,uS),0.)*lit(vP,n0)+vec3(1.,.185,.022)*uFire*1.3*pow(max(n.z*.5+.5,0.),2.);
        vec3 bl=uBolt-vP; float bd=length(bl); E+=vec3(1.,.72,.55)*uFlash*max(dot(n,bl/bd)*.7+.3,0.)*(5200./(1400.+bd*bd));
        float t=smoothstep(.62,.2,hh)*(.25+.75*vH*vH)*(.35+uGlow)+.45*uFire*pow(max(n0.z,0.),2.)*.6; vec3 c=al*E+vec3(1.,.47,.2)*3.*ggx(n,V,uS,.55,.06)+flame(t*.8);
        gl_FragColor=vec4(airy(c,dist),1.); }`,
    }));
    this.stones.frustumCulled = false;
    this.scene.add(this.stones);

    // Sparks: threads as long as their way while the shutter is open.
    const N = low ? 420 : 1300;
    const pg = new InstancedBufferGeometry();
    pg.setAttribute("position", new Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
    pg.setIndex([0, 1, 2, 2, 1, 3]);
    const s = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) s.set([by(), by(), by(), by()], i * 4);
    pg.setAttribute("aS", new InstancedBufferAttribute(s, 4));
    pg.instanceCount = N;
    this.sparks = new Mesh(pg, new ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, blending: AdditiveBlending, premultipliedAlpha: true, side: DoubleSide,
      vertexShader: `attribute vec4 aS; uniform float uFlow,uTime,uStreak,uPx,uAspect,uSwirl,uFire,uShaft; uniform vec2 uBend; uniform vec3 uHand; varying vec2 vQ; varying float vA,vT; ${NOISE}
      vec3 way(float back){ float v=.75+aS.w*.6; float z=mod(aS.z*150.-(uFlow-back)*v,150.); z=z-104.; float r=mix(6.,30.,pow(aS.x,1.7))+max(-z,0.)*.02; float a=aS.y*6.2832+uSwirl*(-z)*.03+.25*sin(z*.05+aS.w*9.); vec2 q=vec2(cos(a),sin(a))*r; q+=vec2(sin(z*.21+aS.x*40.),cos(z*.17+aS.y*40.))*.55; q+=uBend*max(-z,0.)*max(-z,0.)*.0022; return vec3(q,z); }
      void main(){ vec3 a=way(0.), b=way(uStreak); if(abs(a.z-b.z)>60.) b=a+vec3(0.,0.,.01); vec4 A=projectionMatrix*viewMatrix*vec4(a,1.), B=projectionMatrix*viewMatrix*vec4(b,1.); if(min(A.w,B.w)<.3||uShaft>.6){ gl_Position=vec4(2.,2.,2.,1.); return; }
        vec2 h=A.xy/A.w-uHand.xy; h.x*=uAspect; float push=exp(-dot(h,h)*9.)*uHand.z*.16; vec2 o=normalize(h+1e-4)*push/vec2(uAspect,1.); A.xy+=o*A.w; B.xy+=o*B.w;
        vec2 s=(B.xy/B.w-A.xy/A.w)*vec2(uAspect,1.); float l=length(s); vec2 t=l>1e-5?s/l:vec2(1.,0.), m=vec2(-t.y,t.x); float w=(.022+.05*aS.w*aS.w)/A.w*2.4; float thin=max(w,uPx*1.3); vec4 P=position.y<.5?A:B; vec2 k=m*position.x*thin+t*(position.y*2.-1.)*thin; P.xy+=k/vec2(uAspect,1.)*P.w; P.z=min(P.z,P.w*.99999); gl_Position=P;
        vQ=vec2(position.x,position.y); float dim=min(1.,w/thin); vA=dim*dim*smoothstep(-104.,-70.,a.z)*smoothstep(46.,30.,a.z)*smoothstep(.3,2.5,A.w)*(.35+.65*vn(vec2(uTime*3.+aS.x*90.,aS.y*50.)))*uFire/(1.+l*9.); vT=.45+.55*aS.w; }`,
      fragmentShader: `varying vec2 vQ; varying float vA,vT; ${FLAME} void main(){ float s=exp(-vQ.x*vQ.x*3.2)-.04; gl_FragColor=vec4(flame(vT)*max(s,0.)*smoothstep(0.,.12,vQ.y)*smoothstep(1.,.45,vQ.y)*vA*3.2,0.); }`,
    }));
    this.sparks.frustumCulled = false;
    this.sparks.renderOrder = 6;
    this.scene.add(this.sparks);

    // Lightning: one channel and its twigs, drawn new for every stroke.
    const seg = (BOLT - 1) * (1 + TWIGS * 0.5);
    const bg = new BufferGeometry();
    for (const k of ["aA", "aB"]) bg.setAttribute(k, new BufferAttribute(new Float32Array(seg * 4 * 4), 4).setUsage(DynamicDrawUsage));
    bg.setAttribute("position", new BufferAttribute(new Float32Array(seg * 12).map((_, i) => [-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0][i % 12]), 3));
    bg.setIndex(Array.from({ length: seg }, (_, i) => [0, 1, 2, 2, 1, 3].map((k) => k + i * 4)).flat());
    this.bolt = new Mesh(bg, new ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, blending: AdditiveBlending, premultipliedAlpha: true, side: DoubleSide,
      vertexShader: "attribute vec4 aA,aB; uniform float uAspect,uPx; varying float vX,vW,vD; void main(){ vec4 A=projectionMatrix*viewMatrix*vec4(aA.xyz,1.), B=projectionMatrix*viewMatrix*vec4(aB.xyz,1.); if(min(A.w,B.w)<1.){ gl_Position=vec4(2.,2.,2.,1.); return; } vec2 s=normalize((B.xy/B.w-A.xy/A.w)*vec2(uAspect,1.)+1e-6), m=vec2(-s.y,s.x); vec4 P=position.y<.5?A:B; vW=aA.w; float w=max(2.2*aA.w/P.w,uPx*3.); P.xy+=m*position.x*w/vec2(uAspect,1.)*P.w; vX=position.x; vD=P.w; gl_Position=P; }",
      fragmentShader: `varying float vX,vW,vD; uniform float uFlash; ${AIRY} void main(){ float s=exp(-vX*vX*26.)*1.+exp(-vX*vX*4.)*.10-.0018; float a=volume(vD).a; gl_FragColor=vec4(vec3(1.,.74,.52)*max(s,0.)*uFlash*uFlash*(6.+26.*vW)*(.12+.88*a),0.); }`,
    }));
    this.bolt.frustumCulled = false;
    this.bolt.renderOrder = 5;
    this.bolt.visible = false;
    this.scene.add(this.bolt);
  }

  get passes() {
    return Object.values(this.plasma.m);
  }

  enter() {
    this.fresh = true;
  }

  press() {
    this.held = true;
    return true;
  }
  release() {
    this.held = false;
  }

  /** A stroke between two places: halves the way again and again, each time a little off. */
  private strike(from: Vector3, to: Vector3) {
    const { rand } = this;
    const A = this.bolt.geometry.getAttribute("aA") as BufferAttribute;
    const B = this.bolt.geometry.getAttribute("aB") as BufferAttribute;
    let n = 0;
    const line = (a: Vector3, b: Vector3, count: number, wide: number) => {
      const pts = [a.clone(), b.clone()];
      let off = a.distanceTo(b) * 0.16;
      while (pts.length < count) {
        for (let i = pts.length - 1; i > 0; i--) {
          const m = pts[i].clone().add(pts[i - 1]).multiplyScalar(0.5);
          m.add(this.d.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(off));
          pts.splice(i, 0, m);
        }
        off *= 0.54;
      }
      for (let i = 0; i < count - 1 && n < A.count / 4; i++, n++)
        for (let k = 0; k < 4; k++) {
          const w = wide * (1 - (i / count) * 0.6);
          A.setXYZW(n * 4 + k, pts[i].x, pts[i].y, pts[i].z, w);
          B.setXYZW(n * 4 + k, pts[i + 1].x, pts[i + 1].y, pts[i + 1].z, w);
        }
      return pts;
    };
    const main = line(from, to, BOLT, 1);
    const dir = to.clone().sub(from);
    for (let i = 0; i < TWIGS; i++) {
      const a = main[Math.floor((0.12 + rand() * 0.6) * BOLT)];
      const b = a.clone().addScaledVector(dir, 0.18 + rand() * 0.2).add(new Vector3(rand() - 0.5, (rand() - 0.5) * 0.5, rand() - 0.5).multiplyScalar(dir.length() * 0.42));
      line(a, b, Math.floor(BOLT / 2), 0.28);
    }
    this.bolt.geometry.setDrawRange(0, n * 6);
    A.needsUpdate = B.needsUpdate = true;
  }

  update(goal: number, dt: number, time: number) {
    const { u, camera: cam, ctx, key, pieces } = this;
    const { pointer, portrait } = ctx;
    const first = this.fresh;
    this.fresh = false;
    // Close behind the scroll both ways; at the two ends without any delay, where the neighbours' pictures must fit.
    this.at = first ? goal : damp(this.at, goal, 7 + 30 * (ss(0.1, 0.02, goal) + ss(0.84, 0.9, goal)), dt);
    const p = this.at;
    const since = Math.max(0, p - BREAK);
    const broken = ss(0, 0.004, since);
    const calm = ss(BREAK - 0.012, BREAK + 0.02, p) * ss(MELT + 0.03, MELT - 0.02, p);
    const inside = ss(0.398, 0.425, p) * ss(0.514, 0.497, p);
    const end = ss(0.785, 0.872, p);
    // Time itself slows down while the pieces hang in the air.
    const pace = lerp(1, 0.07, calm);
    u.uTime.value = time;
    this.flow += dt * 62 * pace * (1 + this.flare * 0.6);
    u.uFlow.value = this.flow;
    this.drift.z += dt * 46 * lerp(pace, 0.4, end);
    u.uStreak.value = 5.2 * pace;
    this.flare = damp(this.flare, this.held || pointer.down ? 1 : 0, this.held ? 2.5 : 4, dt);
    const own = pointer.active * (1 - inside);
    this.bend.set(damp(this.bend.x, (pointer.x * 0.9 + clamp(pointer.vx * 0.22, -1, 1)) * own + Math.sin(time * 0.31) * 0.22, 2.2, dt), damp(this.bend.y, (pointer.y * 0.8 + clamp(pointer.vy * 0.22, -1, 1)) * own + 0.25 + Math.sin(time * 0.23 + 2) * 0.18, 2.2, dt));
    const wild = clamp(Math.hypot(pointer.vx, pointer.vy) * 0.5 + this.flare);
    u.uHand.value.set(pointer.x, pointer.y, damp(u.uHand.value.z, 0.35 + wild, 5, dt));
    const breath = 1 + 0.10 * Math.sin(time * 2.1) + 0.06 * Math.sin(time * 5.3 + 1);
    u.uFire.value = lerp(breath * (1 + this.flare * 0.55), 0.6, end) * (1 - ss(0.862, 0.892, p));
    u.uHeat.value = 0.92 + this.flare * 0.5;
    u.uShaft.value = inside;
    u.uSwirl.value = 1.7 * ss(0.16, 0.0, p) + 0.12;
    u.uCore.value = since > 0 ? clamp(ss(0, 0.05, since) * 0.8 + since * 1.4) * (since < 0.13 ? 1 : 0) : 0;
    u.uGlow.value = broken * lerp(1.15, 0.62, ss(0.0, 0.1, since)) * (1 + 0.35 * this.flare);
    u.uBroken.value = ss(BREAK - 0.05, BREAK, p);
    u.uSteel.value = ss(0.842, 0.885, p);
    // The clouds: far below, then the fall takes everything through them.
    u.uDeck.value = lerp(-50, 34, ss(0.735, 0.79, p)) + 78 * ss(0.79, 0.86, p) - 14 * ss(0.3, 0.1, p);
    u.uCloud.value = lerp(1, 0.16, ss(0.735, 0.765, p) * ss(0.85, 0.82, p));

    // The break: one blow, then everything hangs; a little drift is always left.
    const tau = since > 0 ? 0.62 * (1 - Math.exp(-since / 0.010)) + since * 3.4 : 0;
    this.a.set(pointer.x, pointer.y, 0.5).unproject(cam).sub(cam.position).normalize();
    const pc = ((p - 0.875) / 0.125) / 6;
    const live = p > 0.874 && this.next;
    pieces.forEach((o, i) => {
      const great = i < 5;
      const g = great ? ss(MELT - 0.004 + i * 0.006, 0.842 + i * 0.005, p) : 0;
      o.melt = great ? ss(MELT + i * 0.004, 0.832, p) : 0;
      this.b.copy(o.c).addScaledVector(o.to, o.speed * tau);
      const late = tau + Math.max(0, p - MELT) * 9;
      this.b.z -= o.drag * (great ? 1.1 : 2.2) * tau * tau + (great ? 0 : late * late * o.drag * 110 * ss(MELT, MELT + 0.05, p));
      this.b.y += broken * 0.35 * Math.sin(time * 0.4 + i * 1.7);
      // The hand pushes away what is near its line of sight; it comes back slowly.
      this.c.copy(this.b).sub(cam.position);
      const s = this.c.dot(this.a);
      this.c.addScaledVector(this.a, -s);
      const l = this.c.length();
      const f = s > 0 ? broken * (1 - end) * (1.6 + 2.2 * this.flare) * Math.exp(-(l * l) / 60) * pointer.active : 0;
      o.push.addScaledVector(this.c, (f * 5 * dt) / Math.max(l, 0.5));
      o.push.addScaledVector(o.pushed, -4 * dt).multiplyScalar(Math.exp(-2.6 * dt));
      o.pushed.addScaledVector(o.push, dt * 3);
      this.b.add(this.d.copy(o.pushed).multiplyScalar(broken * (1 - end)));
      if (great) {
        const th = (this.theta[i] = live ? this.next!.sim.theta[i] : damp(this.theta[i], 0, 6, dt));
        this.c.set(i - 2 + Math.sin(th) * 4, 5 - Math.cos(th) * 4, 0).multiplyScalar(K).add(HOME);
        this.b.lerp(this.c, g);
      }
      this.q.setFromAxisAngle(o.axis, o.spin * (tau * 0.9 + Math.max(0, p - MELT) * 14) + broken * Math.sin(time * 0.13 + i) * 0.16);
      o.mesh.matrix.compose(this.b, this.q, this.one);
      o.mesh.matrixWorldNeedsUpdate = true;
      o.mesh.visible = great || p < 0.85;
      if (great) (u.uB.value[i + 1] as Vector4).set(this.b.x, this.b.y, this.b.z, broken * lerp(o.reach * 0.62, 3, o.melt));
      if (great) (u.uHot.value as Float32Array)[i + 1] = ss(0.004, 0.03, since) * 0.95;
    });
    (u.uB.value[0] as Vector4).set(0, 0, 0, since > 0.03 ? 0 : 9.9);
    (u.uHot.value as Float32Array)[0] = 1 - ss(0.0, 0.03, since);

    const [X, Y, Z] = ["aX", "aY", "aZ"].map((k) => this.stones.geometry.getAttribute(k) as InstancedBufferAttribute);
    this.seeds.forEach((o, i) => {
      let size = o.size;
      if (o.loose) {
        this.b.copy(o.at);
        this.b.y += Math.sin(time * 0.35 + o.phase) * 0.9;
        this.b.x += Math.cos(time * 0.28 + o.phase) * 0.9;
        this.b.z -= Math.max(0, p - MELT) * 900;
        size *= 1 - inside;
      } else {
        this.b.copy(o.at).addScaledVector(o.to, o.speed * tau);
        this.b.z -= (0.35 / (o.size + 0.12)) * tau * tau * 6 + Math.max(0, p - MELT) * 1100;
        size *= ss(0.0005, 0.004, since);
      }
      this.q.setFromAxisAngle(o.axis, o.phase + o.spin * (tau * 1.5 + (o.loose ? time * 0.25 * pace : time * 0.05)));
      const e = this.m.compose(this.b, this.q, this.d.setScalar(size)).elements;
      X.setXYZW(i, e[0], e[4], e[8], e[12]);
      Y.setXYZW(i, e[1], e[5], e[9], e[13]);
      Z.setXYZW(i, e[2], e[6], e[10], e[14]);
    });
    X.needsUpdate = Y.needsUpdate = Z.needsUpdate = true;
    this.stones.visible = p < 0.86;

    // Camera.
    way(p, key);
    const tight = ss(0.392, 0.415, p) * ss(0.545, 0.524, p);
    const loose = (1 - tight * 0.9) * (1 - end);
    const breathing = Math.sin(time * 0.37) * 0.35 * loose;
    this.b.set(key[3], key[4], key[5]);
    cam.position.set(key[0], key[1], key[2]);
    this.c.copy(cam.position).sub(this.b);
    // Tall screens stand further back, except in the narrow places.
    cam.position.addScaledVector(this.c, portrait * 0.42 * (1 - inside) * (1 - ss(0.3, 0.37, p) * ss(0.56, 0.52, p)) * (1 - ss(0.67, 0.7, p) * ss(0.78, 0.75, p)));
    this.d.crossVectors(this.c, cam.up).normalize();
    const reach = Math.min(this.c.length() * 0.07, 2.2) * (1 - tight) * (1 - end) + tight * 0.24;
    cam.position.addScaledVector(this.d, -pointer.x * reach + breathing * 0.5);
    cam.position.y += pointer.y * reach * 0.7 + breathing;
    if (end > 0) {
      cradleView(Math.max(0, pc), time, ctx, this.c, this.d);
      cam.position.lerp(this.c.multiplyScalar(K).add(HOME), end);
      this.b.lerp(this.d.multiplyScalar(K).add(HOME), end);
    }
    cam.lookAt(this.b);
    cam.rotateZ(key[6] * (1 - end));
    // The same lens as the next scene at the end; until then the picture stands in the middle.
    const { x: w, y: h } = ctx.size;
    const aspect = w / h;
    const angle = lerp(key[7], 36, end);
    cam.fov = (Math.atan(Math.tan((angle * Math.PI) / 360) * Math.max(1, Math.min(1.75, 1.05 / aspect))) * 360) / Math.PI;
    cam.aspect = aspect;
    // Room for the words on the left, but not in the narrow places.
    const shift = lerp(0.62 * ss(0.1, 0.2, p) * (1 - ss(0.37, 0.405, p) * ss(0.545, 0.515, p)), 1.05, end);
    cam.setViewOffset(w, h, -w * 0.17 * shift * (1 - portrait), h * 0.17 * shift * portrait, w, h);
    cam.updateMatrixWorld();
    u.uAspect.value = aspect;
    u.uPx.value = 1 / h;
    if (this.next) u.tEnv.value = this.next.cube.renderTarget.texture;

    // Lightning in the clouds, more often when everything falls through them. Holding calls it.
    const among = ss(0.735, 0.775, p) * ss(0.872, 0.85, p);
    this.wait -= dt * (1 + among * 1.6 + this.flare * 2.4) * (1 - inside) * lerp(1, 0.5, calm);
    if (this.wait < 0 && p > 0.08 && p < 0.86) {
      const { rand } = this;
      this.wait = 1.6 + rand() * 3.4;
      this.strikes = 1 + Math.floor(rand() * 3);
      this.flash = 1;
      cam.getWorldDirection(this.a);
      this.d.crossVectors(this.a, cam.up).normalize();
      const far = lerp(150 + rand() * 90, 70 + rand() * 50, among);
      this.b.copy(cam.position).addScaledVector(this.a, far).addScaledVector(this.d, (rand() - 0.5) * far * (0.9 + 0.5 * aspect) + pointer.x * far * 0.3 * pointer.active);
      this.b.y = lerp(u.uDeck.value - 12, cam.position.y + 10 + rand() * 24, among);
      u.uBolt.value.copy(this.b);
      this.c.copy(this.b).add(this.d.multiplyScalar((rand() - 0.5) * 90)).add(this.a.set((rand() - 0.5) * 40, -55 - rand() * 40, (rand() - 0.5) * 40));
      this.a.copy(this.b);
      this.a.y += 34;
      this.strike(this.a, this.c);
    }
    // A stroke flickers: two or three times through the same channel.
    this.flash = damp(this.flash, 0, 9, dt);
    if (this.strikes > 0 && this.flash < 0.22) {
      this.strikes--;
      this.flash = 0.45 + this.rand() * 0.5;
    }
    u.uFlash.value = this.flash < 0.01 ? 0 : this.flash;
    this.bolt.visible = u.uFlash.value > 0;
  }

  prerender() {
    const r = this.ctx.renderer;
    const { scene, back, stones, sparks, bolt } = this;
    const shown = [back, stones, sparks, bolt].map((o) => [o, o.visible] as const);
    shown.forEach(([o]) => (o.visible = false));
    scene.overrideMaterial = this.cast;
    r.setRenderTarget(this.shadow);
    r.clear();
    r.render(scene, this.sunlens);
    scene.overrideMaterial = this.far;
    r.setRenderTarget(this.plasma.fit(this.ctx.size));
    r.setClearColor(this.sky, 1);
    r.clear();
    r.render(scene, this.camera);
    r.setClearColor(0, 1);
    scene.overrideMaterial = null;
    shown.forEach(([o, v]) => (o.visible = v));
    this.plasma.run(r);
  }

  dispose() {
    this.plasma.dispose();
    this.shadow.dispose();
    this.scene.traverse((o) => {
      const m = o as Mesh;
      m.geometry?.dispose();
      (m.material as ShaderMaterial | undefined)?.dispose?.();
    });
  }
}
