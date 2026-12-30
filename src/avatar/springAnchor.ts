import type { VRMSpringBoneJoint } from '@pixiv/three-vrm';
import { Matrix4, Object3D, Quaternion, Vector3 } from 'three';

/** 一格之內移動超過這麼遠（公尺）、轉超過這麼多（弧度），就是換了位置，不是跑過去的。 */
const FAR = 0.6;
const AROUND = 1;

function jumped(before: Matrix4, now: Matrix4): boolean {
  const [a, b] = [before, now].map((matrix) => {
    const [position, turn] = [new Vector3(), new Quaternion()];
    matrix.decompose(position, turn, new Vector3());
    return { position, turn };
  }) as [{ position: Vector3; turn: Quaternion }, { position: Vector3; turn: Quaternion }];
  return a.position.distanceTo(b.position) > FAR || a.turn.angleTo(b.turn) > AROUND;
}

/**
 * 頭髮、裙子的慣性以場景為準，但是一下子換到別的位置時不該有慣性，才不會整片掀起來：
 * 第一次從載入的位置搬到螢幕下緣以下，還有在畫面外折返的時候。
 */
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
    if (!this.placed || jumped(this.before, now)) {
      this.space.matrix.premultiply(now.clone().multiply(this.before.invert()));
      this.space.matrixWorld.copy(this.space.matrix);
    }
    this.before = now;
    this.placed = true;
  }
}
