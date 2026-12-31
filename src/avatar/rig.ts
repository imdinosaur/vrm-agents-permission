import type { VRMHumanBoneName } from '@pixiv/three-vrm';
import type { Object3D, Quaternion, Vector3 } from 'three';

/** 骨頭名稱沿用 VRM 的標準人形骨架。 */
export type BoneName = VRMHumanBoneName;

export type Emotion = 'happy' | 'relaxed' | 'surprised' | 'angry';
export type Expression = Emotion | 'blink';

/**
 * 可以被擺姿勢的角色。動作只認得這個介面。
 * 旋轉一律以「面向 +Z 的 T-pose」為零點，相對於上一層骨頭。
 */
export interface Rig {
  /** 已經調成標準身高、雙腳著地，直接放進場景即可。 */
  readonly root: Object3D;
  /** 頭大身體小的 Q 版比例；手舉不過頭頂，動作要調整。 */
  readonly chibi: boolean;
  /** 站立時從地面到頭頂（含頭髮）的高度。 */
  readonly height: number;
  has(bone: BoneName): boolean;
  /** 骨頭目前的世界座標。 */
  positionOf(bone: BoneName): Vector3;
  /** 骨頭目前在世界裡轉了多少，以 T-pose 為零點。 */
  turnOf(bone: BoneName): Quaternion;
  /** moved：骨盆離站立時的位置多遠（公尺）。 */
  pose(rotations: ReadonlyMap<BoneName, Quaternion>, moved: Vector3): void;
  express(expression: Expression, weight: number): void;
  /** 眼睛看向目標；null 是看正前方。 */
  lookAt(target: Object3D | null): void;
  update(delta: number): void;
  dispose(): void;
}

/** 每呼叫一次就做出一個新角色；同一個工廠做的角色共用貼圖和身體。 */
export type RigFactory = () => Promise<Rig>;

/** 一般角色統一成這個身高（公尺）。 */
export const STANDARD_HEIGHT = 1.6;
/** Q 版角色的身高；和一般角色一樣高的話，頭會大得嚇人。 */
const CHIBI_HEIGHT = 1;
/** 脖子以上（含頭髮）佔身高超過這個比例就算 Q 版：二頭身大約 0.5，三頭身 0.35～0.4，一般角色大約 0.2。 */
const CHIBI_HEAD_SHARE = 0.3;

/** 模型的大小和原點各家匯出不一：統一成該身材的身高、雙腳著地、骨盆置中。 */
export function fitToScene(
  root: Object3D,
  bounds: { readonly min: Vector3; readonly max: Vector3 },
  hips: Vector3,
  head: Vector3,
): { readonly height: number; readonly chibi: boolean } {
  const height = bounds.max.y - bounds.min.y;
  if (!(height > 0)) throw new Error('模型沒有可顯示的內容');
  // 位移直接從原始尺寸換算；縮放後再量一次，蒙皮網格會得到錯的結果。
  const chibi = (bounds.max.y - head.y) / height > CHIBI_HEAD_SHARE;
  const target = chibi ? CHIBI_HEIGHT : STANDARD_HEIGHT;
  const scale = target / height;
  root.scale.setScalar(scale);
  root.position.set(-hips.x * scale, -bounds.min.y * scale, -hips.z * scale);
  return { height: target, chibi };
}
