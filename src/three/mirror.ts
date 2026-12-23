/** Planar mirror for a horizontal plane: draws the scene from below the surface into a texture. */
import { HalfFloatType, Matrix4, PerspectiveCamera, Plane, Vector3, Vector4, WebGLRenderTarget, type Object3D, type Scene, type WebGLRenderer } from "three";

export class PlanarMirror {
  readonly target = new WebGLRenderTarget(4, 4, { type: HalfFloatType });
  readonly matrix = new Matrix4();
  private cam = new PerspectiveCamera();
  private plane = new Plane();
  private v = new Vector3();
  private look = new Vector3();
  private up = new Vector3();
  private clip = new Vector4();
  private q = new Vector4();

  constructor(
    public height: number,
    readonly scale: number,
  ) {}

  setSize(w: number, h: number) {
    this.target.setSize(Math.max(2, Math.round(w * this.scale)), Math.max(2, Math.round(h * this.scale)));
  }

  render(r: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, hide: Object3D[]) {
    const { cam, v, look, up, height: h } = this;
    camera.updateMatrixWorld();
    v.setFromMatrixPosition(camera.matrixWorld);
    if (v.y <= h + 0.01) return;
    look.set(0, 0, -1).transformDirection(camera.matrixWorld);
    up.set(0, 1, 0).transformDirection(camera.matrixWorld);
    cam.position.set(v.x, 2 * h - v.y, v.z);
    cam.up.set(up.x, -up.y, up.z);
    look.set(v.x + look.x, 2 * h - (v.y + look.y), v.z + look.z);
    cam.lookAt(look);
    cam.updateMatrixWorld();
    cam.projectionMatrix.copy(camera.projectionMatrix);
    // The mirrored view is flipped sideways, so an off-centre frustum has to flip too.
    cam.projectionMatrix.elements[8] *= -1;
    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    this.matrix.multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    // Oblique near plane: nothing below the surface may appear in the mirror.
    this.plane.setComponents(0, 1, 0, -h).applyMatrix4(cam.matrixWorldInverse);
    this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant);
    const e = cam.projectionMatrix.elements;
    this.q.set((Math.sign(this.clip.x) + e[8]) / e[0], (Math.sign(this.clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    this.clip.multiplyScalar(2 / this.clip.dot(this.q));
    e[2] = this.clip.x;
    e[6] = this.clip.y;
    e[10] = this.clip.z + 1 - 0.003;
    e[14] = this.clip.w;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    const vis = hide.map((o) => o.visible);
    hide.forEach((o) => (o.visible = false));
    r.setRenderTarget(this.target);
    r.clear();
    r.render(scene, cam);
    hide.forEach((o, i) => (o.visible = vis[i]));
  }

  dispose() {
    this.target.dispose();
  }
}
