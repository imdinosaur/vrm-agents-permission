import { MathUtils } from 'three';
import type { Rig } from './rig';

/** 頭佔身高多少時，算是標準的二頭身和三頭身。 */
const TWO_HEADS = 0.5;
const THREE_HEADS = 0.4;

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
  /** Q 版有多修長：0 = 二頭身，1 = 三頭身。頭比較小、手比較長，照二頭身的角度舉手會擋住臉。一般身材另外有自己的角度，都是 0。 */
  readonly slender: number;
}

/** 必須在角色還沒擺姿勢時量。 */
export function bustOf(rig: Rig): Bust {
  const [hip, knee, ankle] = (['leftUpperLeg', 'leftLowerLeg', 'leftFoot'] as const).map((bone) => rig.positionOf(bone));
  const neck = rig.positionOf('head').y;
  const head = rig.height - neck;
  const slender = rig.chibi ? MathUtils.clamp((TWO_HEADS - head / rig.height) / (TWO_HEADS - THREE_HEADS), 0, 1) : 0;
  return { neck, top: rig.height, head, slender, leg: hip!.distanceTo(knee!) + knee!.distanceTo(ankle!) };
}
