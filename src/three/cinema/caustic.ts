/**
 * Light through moving water, traced: a fine net of rays falls on the waves of the sea, every ray is bent where it goes in, and
 * lands on a ground below. Where the net is drawn together the ground is bright, by as much as its meshes have become smaller;
 * where it folds over itself its layers add up. That gives the closed web of lines with sharp cusps. On average it is 1.
 */
import { BufferGeometry, CustomBlending, DoubleSide, Float32BufferAttribute, GLSL3, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, OneFactor, OrthographicCamera, RawShaderMaterial, RedFormat, RepeatWrapping, Scene, WebGLRenderTarget, type IUniform, type WebGLRenderer } from "three";

export class Caustic {
  readonly target: WebGLRenderTarget;
  readonly mat: RawShaderMaterial;
  private scene = new Scene();
  private camera = new OrthographicCamera();
  private mesh: Mesh;

  constructor(tW: IUniform, low: boolean) {
    const size = low ? 384 : 768;
    this.target = new WebGLRenderTarget(size, size, { type: HalfFloatType, format: RedFormat, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping });
    this.target.texture.anisotropy = low ? 2 : 8;
    // The waves repeat; rays that come in over the edge start a little outside of it.
    const n = low ? 150 : 260;
    const p: number[] = [];
    const ix: number[] = [];
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) p.push(-0.12 + (1.24 * i) / n, -0.12 + (1.24 * j) / n, 0);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const a = j * (n + 1) + i;
        ix.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1);
      }
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(p, 3));
    g.setIndex(ix);
    this.mat = new RawShaderMaterial({
      glslVersion: GLSL3, uniforms: { tW }, depthTest: false, depthWrite: false, side: DoubleSide, transparent: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor,
      vertexShader: `precision highp float; in vec3 position; uniform sampler2D tW; out vec2 a,b; void main(){ a=position.xy; vec2 s=textureLod(tW,a,0.).xy+textureLod(tW,vec2(a.y,-a.x)*2.+.37,0.).yx*vec2(-1.,1.)*.55; b=a-s*.055; gl_Position=vec4(b*2.-1.,0.,1.); }`,
      fragmentShader: `precision highp float; in vec2 a,b; out vec4 o; void main(){ vec2 ax=dFdx(a), ay=dFdy(a), bx=dFdx(b), by=dFdy(b); float was=abs(ax.x*ay.y-ax.y*ay.x), is=abs(bx.x*by.y-bx.y*by.x); o=vec4(min(was/max(is,1e-12),7.),0.,0.,1.); }`,
    });
    this.mesh = new Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  step(r: WebGLRenderer) {
    r.setRenderTarget(this.target);
    r.setClearColor(0, 0);
    r.clear();
    r.render(this.scene, this.camera);
  }

  dispose() {
    this.target.dispose();
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}
