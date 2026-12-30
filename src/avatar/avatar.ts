import { MathUtils, type Object3D, type Quaternion, Vector3 } from 'three';
import { type Bust, bustOf } from './bust';
import { legBones, type Pose, toQuaternion } from './calling';
import type { BoneName, Emotion, Rig } from './rig';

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
const STRAIGHT = { bend: 0, toes: 0 } as const;

/** 站在原點、面向 +Z 的角色。 */
export class Avatar {
  readonly bust: Bust;
  private readonly emotions = new Map<Emotion, number>();
  private nextBlink = 1 + Math.random() * 3;
  /** 現在比站好時高多少公尺。 */
  private lifted = 0;

  constructor(readonly rig: Rig) {
    const missing = REQUIRED_BONES.filter((bone) => !rig.has(bone));
    if (missing.length > 0) throw new Error(`模型缺少必要的骨頭：${missing.join('、')}`);
    this.bust = bustOf(rig);
  }

  /** 頭頂現在的高度，名牌要跟著。 */
  get topNow(): number {
    return this.bust.top + this.lifted;
  }

  /** lowered：整個人往下移多少公尺，躲到螢幕下緣以下。 */
  update(delta: number, camera: Object3D, pose: Pose, lowered: number): void {
    const { bend } = pose.legs ?? STRAIGHT;
    const shortened = (1 - Math.cos(bend)) * this.bust.leg; // 膝蓋彎的時候身體降低，腳才會留在地上
    this.lifted = pose.lift * this.bust.head - shortened - lowered;
    this.rig.pose(this.facing(pose, camera), -this.lifted);
    this.applyFace(pose, delta);
    this.rig.lookAt(camera);
    this.rig.update(delta);
  }

  dispose(): void {
    this.rig.dispose();
  }

  /** 姿勢加上腿，和轉頭看鏡頭。 */
  private facing({ bones, legs = STRAIGHT }: Pose, camera: Object3D): Map<BoneName, Quaternion> {
    const { x, z } = camera.getWorldPosition(new Vector3());
    const yaw = MathUtils.clamp(Math.atan2(x, z), -MAX_LOOK_YAW, MAX_LOOK_YAW);
    // 每個動作都要寫到所有用過的骨頭，上一個動作的角度才不會留著。
    const turned = { hips: [0, 0, 0] as const, neck: [0, 0, 0] as const, ...bones, ...legBones(legs) };
    const rotations = new Map(
      Object.entries(turned).map(([name, [x, y, z]]) => {
        const bone = name as BoneName;
        return [bone, toQuaternion([x, y + yaw * (LOOK_SHARE[bone] ?? 0), z])];
      }),
    );
    // 腿接在骨盆上；把骨盆的歪斜抵銷掉，身體搖晃時腳才會踩在原地。
    const upright = rotations.get('hips')!.clone().invert();
    for (const thigh of ['leftUpperLeg', 'rightUpperLeg'] as const) rotations.get(thigh)!.premultiply(upright);
    return rotations;
  }

  private applyFace({ expressions }: Pose, delta: number): void {
    for (const name of EMOTIONS) {
      const weight = MathUtils.damp(this.emotions.get(name) ?? 0, expressions[name] ?? 0, 6, delta);
      this.emotions.set(name, weight);
      this.rig.express(name, weight);
    }
    this.nextBlink -= delta;
    const progress = -this.nextBlink / BLINK_SECONDS;
    this.rig.express('blink', progress > 0 && progress < 1 ? Math.sin(progress * Math.PI) : 0);
    if (progress >= 1) this.nextBlink = 1.5 + Math.random() * 4;
  }
}
