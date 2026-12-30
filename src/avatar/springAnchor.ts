import type { VRMSpringBoneJoint } from '@pixiv/three-vrm';
import { Matrix4, Object3D } from 'three';

/** 頭髮、裙子的慣性以場景為準；第一次是從載入的位置搬到螢幕下緣以下，不該有慣性，才不會整片掀起來。 */
export class SpringAnchor {
  private readonly space = new Object3D();
  private before: Matrix4;
  private placed = false;

  constructor(
    joints: Iterable<VRMSpringBoneJoint>,
    private readonly body: Object3D,
  ) {
    this.space.matrixAutoUpdate = false;
    // 模型自己指定過基準的就照它的。
    for (const joint of joints) joint.center ??= this.space;
    body.updateWorldMatrix(true, false);
    this.before = body.matrixWorld.clone();
  }

  /** 擺好姿勢後、計算頭髮之前呼叫。 */
  follow(): void {
    this.body.updateWorldMatrix(true, false);
    const now = this.body.matrixWorld.clone();
    if (!this.placed) {
      this.space.matrix.premultiply(now.clone().multiply(this.before.invert()));
      this.space.matrixWorld.copy(this.space.matrix);
    }
    this.before = now;
    this.placed = true;
  }
}
