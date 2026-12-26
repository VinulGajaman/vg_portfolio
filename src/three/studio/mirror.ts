/** What the polished floor of the studio shows: the whole hall once more, from under the floor. And the shade that things throw in the light of the hand's lamp. */
import { DepthTexture, DoubleSide, HalfFloatType, LessEqualCompare, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, PerspectiveCamera, Plane, Scene, ShaderMaterial, UnsignedIntType, Vector2, Vector3, Vector4, WebGLRenderTarget, type BufferGeometry, type Object3D, type WebGLRenderer } from "three";
import type { U } from "../drive/world";
import type { Clouds } from "../seasons/clouds";
import { FOOT } from "../seasons/year";
import { FLOOR } from "./space";

/** Needs uEye, uFoot, SPACE. In the picture from under the floor every point stands exactly under the place where it is seen; how blurred, follows from how far the light has come from there to the floor. */
export const MIRRORED = (low: boolean) => /* glsl */ `
uniform sampler2D tMirF; uniform vec2 uNow; uniform vec4 uLens; uniform mat4 uVPs;
vec3 blurred(vec2 uv,vec3 V,float s,float a,float rough,float up){ float h=float(textureSize(tMirF,0).y), rad=rough*s/a*uLens.y*.5, st=1.+min(up/max(abs(V.y),.10),4.5); float lod=clamp(log2(rad*h*1.1+1e-4),0.,6.); vec3 c=vec3(0.); float w=0.;
  for(int i=0;i<${low ? 4 : 8};i++){ float x=(float(i)+.5)/${low ? "4." : "8."}*2.-1., g=exp(-x*x*2.2); vec2 o=vec2(fract(float(i)*.618)-.5,x*st)*rad; o.x*=uLens.z; c+=min(textureLod(tMirF,uv+o,lod).rgb,vec3(8.))*g; w+=g; } return c/w; }
/* For the floor: t is how far away it is, N how it lies, a little uneven. */
vec3 floored(vec3 N,vec3 V,float t,float rough){ vec2 uv=gl_FragCoord.xy/uNow; uv.y=1.-uv.y; float a=max(textureLod(tMirF,uv,3.).a,t+.02), s=a-t; vec2 f=normalize(V.xz+vec2(1e-5)); uv+=vec2(dot(N.xz,vec2(-f.y,f.x))*uLens.z,-dot(N.xz,f))*s/a*uLens.y; a=max(textureLod(tMirF,uv,2.).a,t+.02); return blurred(uv,V,a-t,a,rough,.8); }
/* For what lies higher than the floor: step by step to where its own reflection stands in that picture. */
vec3 raised(vec3 p,vec3 V,float t,float rough){ float lift=p.y-(${FLOOR.toFixed(1)}), s=1.2, a=t+s; vec2 uv=vec2(.5); for(int i=0;i<5;i++){ vec4 q=uVPs*vec4(p+V*s-vec3(0.,2.*lift,0.),1.); uv=vec2(q.x,-q.y)/q.w*.5+.5; a=textureLod(tMirF,uv,2.2).a; s=mix(s,max(a-t,.02),.6); } return blurred(uv,V,s,t+s,rough,.6); }
`;
/** Needs uSpot. 1: the light of the hand's lamp reaches p. */
export const SHADED = (low: boolean, n = 8) => low ? "float shaded(vec3 p,vec3 n){ return 1.; }" : /* glsl */ `
uniform sampler2DShadow tHand; uniform mat4 uHandM;
float shaded(vec3 p,vec3 n){ vec4 q=uHandM*vec4(p+n*.09,1.); if(q.w<.1) return 1.; vec3 u=q.xyz/q.w*.5+.5; if(max(abs(u.x-.5),abs(u.y-.5))>.49) return 1.; u.z-=.0005; float r=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))*6.2832, s=0.; for(int i=0;i<${n};i++){ float g=float(i), a=r+g*2.39996, l=sqrt((g+.5)/${n}.)*.011; s+=texture(tHand,vec3(u.xy+vec2(cos(a),sin(a))*l,u.z)); } return s/${n}.; }
`;

export class Mirror {
  readonly target: WebGLRenderTarget;
  /** What throws shade. */
  readonly shades = new Scene();
  private depth: WebGLRenderTarget | null = null;
  private sky = new WebGLRenderTarget(4, 4, { count: 2, type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
  private cam = new PerspectiveCamera();
  private lamp = new PerspectiveCamera(16, 1, 2, 90);
  private plane = new Plane();
  private clip = new Vector4();
  private q = new Vector4();
  private m = new Matrix4();
  private a = new Vector3();
  private b = new Vector3();
  private now = new Vector2();
  private vp = new Matrix4();
  private eyeC = new Vector3();

  constructor(private u: U, private low: boolean, hall: BufferGeometry, hang: string) {
    this.target = new WebGLRenderTarget(4, 4, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
    Object.assign(u, { tMirF: { value: this.target.texture }, uNow: { value: new Vector2(1, 1) }, uLens: { value: new Vector4() }, uVPs: { value: new Matrix4() } });
    if (low) return;
    const depth = new DepthTexture(1024, 1024, UnsignedIntType);
    depth.compareFunction = LessEqualCompare;
    depth.minFilter = depth.magFilter = LinearFilter;
    this.depth = new WebGLRenderTarget(1024, 1024, { depthTexture: depth });
    Object.assign(u, { tHand: { value: depth }, uHandM: { value: new Matrix4() } });
    const o = new Mesh(hall, new ShaderMaterial({ uniforms: u, side: DoubleSide, colorWrite: false, vertexShader: hang, fragmentShader: "void main(){ gl_FragColor=vec4(1.); }" }));
    o.frustumCulled = false;
    this.shades.add(o);
  }

  /** Empty and lit everywhere: scenes before the studio know the lamp's shadow too, and must not find nothing there. */
  open(r: WebGLRenderer) {
    if (!this.depth) return;
    r.setRenderTarget(this.depth);
    r.clear();
    r.setRenderTarget(null);
  }

  /** at, to: where the lamp hangs and shines, in the studio. */
  shade(r: WebGLRenderer, at: Vector3, to: Vector3) {
    if (!this.depth) return;
    const { lamp, u } = this;
    lamp.up.set(0, 0, 1);
    lamp.position.copy(at);
    lamp.lookAt(to);
    // The silk lamps hang lower than this one: they do not stand in its way.
    lamp.near = Math.max(2, (at.y - 11.6) / Math.max(0.25, (at.y - to.y) / at.distanceTo(to)));
    lamp.updateProjectionMatrix();
    lamp.updateMatrixWorld();
    (u.uHandM.value as Matrix4).multiplyMatrices(lamp.projectionMatrix, lamp.matrixWorldInverse);
    r.setRenderTarget(this.depth);
    r.clear();
    r.render(this.shades, lamp);
  }

  /** What the shaders of the hall have to know of the lens itself. w, h: how large the picture is. */
  ready(cam: PerspectiveCamera, place: Matrix4, w: number, h: number) {
    const { u } = this;
    const tan = Math.tan((cam.fov * Math.PI) / 360);
    (u.uNow.value as Vector2).set(w, h);
    // One point of the picture a metre away; what a metre a metre away takes of the height; how much narrower across.
    (u.uLens.value as Vector4).set((2 * tan) / h, 1 / tan / 2, h / w, 0);
    (u.uVPs.value as Matrix4).multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).multiply(place);
  }

  draw(r: WebGLRenderer, scene: Scene, main: PerspectiveCamera, hidden: Object3D[], clouds: Clouds, w: number, h: number, inCar: Matrix4) {
    const { u, cam, target, sky, m, a, b, q, clip, plane } = this;
    const k = this.low ? 0.36 : 0.5;
    const [x, y] = [Math.ceil(w * k), Math.ceil(h * k)];
    if (target.width !== x || target.height !== y) {
      target.setSize(x, y);
      sky.setSize(Math.ceil(x / 3), Math.ceil(y / 3));
    }
    const ground = FOOT.y + FLOOR;
    // The lens under the floor, upside down once more: so its faces keep the side they are seen from.
    m.makeScale(1, -1, 1).setPosition(0, 2 * ground, 0).multiply(main.matrixWorld).multiply(this.vp.makeScale(1, -1, 1));
    cam.matrixAutoUpdate = false;
    cam.matrix.copy(m);
    cam.matrixWorld.copy(m);
    cam.matrixWorldInverse.copy(m).invert();
    const p = cam.projectionMatrix.copy(main.projectionMatrix);
    p.elements[9] *= -1;
    cam.projectionMatrixInverse.copy(p).invert();
    const straight = cam.projectionMatrixInverse.clone();
    // Nothing under the floor is seen: its near end lies in the floor.
    plane.setFromNormalAndCoplanarPoint(b.set(0, 1, 0), a.set(0, ground + 0.004, 0)).applyMatrix4(cam.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const e = p.elements;
    q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    clip.multiplyScalar(2 / clip.dot(q));
    [e[2], e[6], e[10], e[14]] = [clip.x, clip.y, clip.z + 1, clip.w];
    cam.projectionMatrixInverse.copy(p).invert();

    const set = { uEye: a.setFromMatrixPosition(m).clone(), uInv: straight, uCam: cam.matrixWorld, tMirF: null, tClA: sky.textures[0], tClB: sky.textures[1] } as Record<string, unknown>;
    const old = Object.fromEntries(Object.keys(set).map((n) => [n, u[n].value]));
    const [px, now, lens, eyeC] = [u.uClPx.value as Vector2, u.uNow.value as Vector2, u.uLens.value as Vector4, u.uEyeC.value as Vector3];
    const [ox, oy, n0, n1, l0] = [px.x, px.y, now.x, now.y, lens.x];
    for (const n in set) u[n].value = set[n];
    px.set(1 / sky.width, 1 / sky.height);
    now.set(x, y);
    lens.x = (l0 * h) / y;
    lens.w = 1;
    this.eyeC.copy(eyeC);
    eyeC.copy(set.uEye as Vector3).applyMatrix4(inCar);
    clouds.into(r, sky);
    const shown = hidden.map((o) => o.visible);
    hidden.forEach((o) => (o.visible = false));
    r.setClearColor(0, 1);
    r.setRenderTarget(target);
    r.clear();
    r.render(scene, cam);
    hidden.forEach((o, i) => (o.visible = shown[i]));
    for (const n in old) u[n].value = old[n];
    px.set(ox, oy);
    now.set(n0, n1);
    lens.x = l0;
    lens.w = 0;
    eyeC.copy(this.eyeC);
  }

  dispose() {
    this.target.dispose();
    this.sky.dispose();
    this.depth?.dispose();
  }
}
