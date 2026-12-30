import type { Rig } from './rig';

/** 身材的尺寸（公尺），鏡頭和動作的幅度都以它為準。 */
export interface Bust {
  /** 脖子頂端的高度。 */
  readonly neck: number;
  /** 頭頂的高度，含頭髮。 */
  readonly top: number;
  /** 頭的高度；Q 版的頭大很多，用它當單位，兩種身材在畫面上才會差不多大。 */
  readonly head: number;
  /** 從大腿根部到腳踝的長度；膝蓋彎起來時，身體要跟著降低多少由它計算。 */
  readonly leg: number;
}

/** 必須在角色還沒擺姿勢時量。 */
export function bustOf(rig: Rig): Bust {
  const [hip, knee, ankle] = (['leftUpperLeg', 'leftLowerLeg', 'leftFoot'] as const).map((bone) => rig.positionOf(bone));
  const neck = rig.positionOf('head').y;
  return { neck, top: rig.height, head: rig.height - neck, leg: hip!.distanceTo(knee!) + knee!.distanceTo(ankle!) };
}
