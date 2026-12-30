import { MathUtils, type Object3D, type Quaternion, Vector3 } from 'three';
import { type Pose, toQuaternion } from './calling';
import { type Fit, fitFor, type Proportions } from './fit';
import type { BoneName, Rig } from './rig';

const BLINK_SECONDS = 0.16;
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
];

/** 坐在原點、面向 +Z，一直叫你過來的角色。 */
export class Avatar {
  private readonly fit: Fit;
  /** 站立時骨盆的高度；動作裡的 lift 以它為單位。 */
  private readonly standingHips: number;
  private readonly expressions = { happy: 0, relaxed: 0, surprised: 0 };
  private nextBlink = 1 + Math.random() * 3;
  /** 平滑後的「比坐著時高多少」，名牌才不會跟著每一下跳動。 */
  private rise: number | null = null;

  /** seconds：從動作的第幾秒開始演，讓幾個角色不會整齊劃一。 */
  constructor(
    readonly rig: Rig,
    private seconds = 0,
  ) {
    const missing = REQUIRED_BONES.filter((bone) => !rig.has(bone));
    if (missing.length > 0) throw new Error(`模型缺少必要的骨頭：${missing.join('、')}`);
    this.standingHips = rig.positionOf('hips').y;
    this.fit = fitFor(rig);
  }

  get proportions(): Proportions {
    return this.fit.proportions;
  }

  /** 名牌目前該在的高度；站在椅子上時比較高。 */
  get labelHeight(): number {
    return this.proportions.labelHeight + (this.rise ?? 0);
  }

  update(delta: number, camera: Object3D): void {
    this.seconds += delta;
    const pose = this.fit.calling(this.seconds);
    const lift = pose.lift * this.standingHips;
    this.rise = MathUtils.damp(this.rise ?? lift, lift, 5, delta);
    this.rig.pose(this.facing(pose, camera), this.fit.seatDrop - lift);
    this.applyFace(pose, delta);
    this.rig.lookAt(camera);
    this.rig.update(delta);
  }

  dispose(): void {
    this.rig.dispose();
  }

  /** 姿勢加上轉頭看鏡頭。 */
  private facing({ bones }: Pose, camera: Object3D): Map<BoneName, Quaternion> {
    const { x, z } = camera.getWorldPosition(new Vector3());
    const yaw = MathUtils.clamp(Math.atan2(x, z), -MAX_LOOK_YAW, MAX_LOOK_YAW);
    const turned = { neck: [0, 0, 0] as const, ...bones };
    return new Map(
      Object.entries(turned).map(([name, [x, y, z]]) => {
        const bone = name as BoneName;
        return [bone, toQuaternion([x, y + yaw * (LOOK_SHARE[bone] ?? 0), z])];
      }),
    );
  }

  private applyFace({ expressions }: Pose, delta: number): void {
    for (const name of ['happy', 'relaxed', 'surprised'] as const) {
      this.expressions[name] = MathUtils.damp(this.expressions[name], expressions[name] ?? 0, 6, delta);
      this.rig.express(name, this.expressions[name]);
    }
    this.nextBlink -= delta;
    const progress = -this.nextBlink / BLINK_SECONDS;
    this.rig.express('blink', progress > 0 && progress < 1 ? Math.sin(progress * Math.PI) : 0);
    if (progress >= 1) this.nextBlink = 1.5 + Math.random() * 4;
  }
}
