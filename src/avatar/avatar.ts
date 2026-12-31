import { MathUtils, type Object3D, type Quaternion, Vector3 } from 'three';
import { type Bust, bustOf } from './bust';
import type { Pose } from './calling';
import type { BoneName, Emotion, Rig } from './rig';
import { type Rotation, toQuaternion } from './rotation';

const BLINK_SECONDS = 0.16;
const EMOTIONS: readonly Emotion[] = ['happy', 'relaxed', 'surprised', 'angry'];
/** 轉頭看你的最大角度，再多脖子會不自然。 */
const MAX_LOOK_YAW = 1.1;
/** 轉頭的角度由這幾根骨頭分攤。 */
const LOOK_SHARE: Partial<Record<BoneName, number>> = { chest: 0.2, neck: 0.35, head: 0.45 };
const REQUIRED_BONES: readonly BoneName[] = [
  'hips',
  'head',
  'leftUpperArm',
  'leftLowerArm',
  'leftHand',
  'leftUpperLeg',
  'leftLowerLeg',
  'leftFoot',
];
/** 有的動作沒有寫到這幾根；補上，上一個動作的角度才不會留著。 */
const UNTOUCHED: Partial<Record<BoneName, Rotation>> = {
  neck: [0, 0, 0],
  ...Object.fromEntries(['left', 'right'].flatMap((side) => ['Index', 'Middle', 'Ring', 'Little'].flatMap((finger) => ['Proximal', 'Intermediate'].map((joint) => [side + finger + joint, [0, 0, side === 'left' ? -0.5 : 0.5]])))),
};

/** 站在原點、面向 +Z 的角色；跑動時會離開原點。 */
export class Avatar {
  readonly bust: Bust;
  private readonly emotions = new Map<Emotion, number>();
  private nextBlink = 1 + Math.random() * 3;
  /** 現在離站好時的位置多遠（公尺）。 */
  readonly moved = new Vector3();

  constructor(readonly rig: Rig) {
    const missing = REQUIRED_BONES.filter((bone) => !rig.has(bone));
    if (missing.length > 0) throw new Error(`模型缺少必要的骨頭：${missing.join('、')}`);
    this.bust = bustOf(rig);
  }

  /** 頭頂現在的位置，名牌要跟著。 */
  get crown(): Vector3 {
    return new Vector3(0, this.bust.top, 0).add(this.moved);
  }

  /** lowered：整個人往下移多少公尺，躲到螢幕下緣以下。 */
  update(delta: number, camera: Object3D, pose: Pose, lowered: number): void {
    const { head, leg } = this.bust;
    this.moved.set(pose.step.along * leg, pose.lift * head + pose.step.up * leg - lowered, 0);
    this.rig.pose(this.facing(pose, camera), this.moved);
    this.applyFace(pose, delta);
    this.rig.lookAt(camera);
    this.rig.update(delta);
  }

  dispose(): void {
    this.rig.dispose();
  }

  /** 姿勢加上身體的方向，和轉頭看鏡頭。 */
  private facing({ bones, step: { turn } }: Pose, camera: Object3D): Map<BoneName, Quaternion> {
    const { x, z } = camera.getWorldPosition(new Vector3()).sub(this.moved);
    // 換成 -180～180 度，轉完一圈才會回到正面；背對你時看不到，慢慢轉回正前方，換邊時頭才不會甩過去。
    const away = MathUtils.euclideanModulo(Math.atan2(x, z) - turn + Math.PI, Math.PI * 2) - Math.PI;
    const seen = 1 - MathUtils.smoothstep(Math.abs(away), Math.PI * 0.6, Math.PI);
    const yaw = MathUtils.clamp(away, -MAX_LOOK_YAW, MAX_LOOK_YAW) * seen;
    const rotations = new Map(
      Object.entries({ ...UNTOUCHED, ...bones }).map(([name, [x, y, z]]) => {
        const bone = name as BoneName;
        return [bone, toQuaternion([x, y + yaw * (LOOK_SHARE[bone] ?? 0), z])];
      }),
    );
    rotations.get('hips')?.premultiply(toQuaternion([0, turn, 0]));
    return rotations;
  }

  private applyFace({ expressions, staring }: Pose, delta: number): void {
    for (const name of EMOTIONS) {
      const weight = MathUtils.damp(this.emotions.get(name) ?? 0, expressions[name] ?? 0, 6, delta);
      this.emotions.set(name, weight);
      this.rig.express(name, weight);
    }
    this.nextBlink -= delta;
    const progress = -this.nextBlink / BLINK_SECONDS;
    // 笑的時候眼睛已經瞇起來了，再眨眼會變形。
    const open = staring ? 0 : 1 - (this.emotions.get('happy') ?? 0);
    this.rig.express('blink', progress > 0 && progress < 1 ? Math.sin(progress * Math.PI) * open : 0);
    if (progress >= 1) this.nextBlink = 1.5 + Math.random() * 4;
  }
}
