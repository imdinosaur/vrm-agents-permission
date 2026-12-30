import { MathUtils, Quaternion } from 'three';
import type { BoneName } from './rig';

/** 事先做好的一段動作，由 tools/kimodo.ts 轉成。每個數列都從第一格排到最後一格。 */
export interface Clip {
  /** 每秒幾格。 */
  readonly fps: number;
  /** 移動了多少、比站直時高多少，都以腿長為 1；照公尺移動的話，腿短的 Q 版腳會滑。 */
  readonly along: readonly number[];
  readonly up: readonly number[];
  /** 每根骨頭的旋轉，一格四個數字（四元數 x、y、z、w），以面向 +Z 的 T-pose 為零點。 */
  readonly bones: Readonly<Partial<Record<BoneName, readonly number[]>>>;
}

/** 片段演到某一刻的樣子。 */
export interface Moment {
  readonly along: number;
  readonly up: number;
  readonly bones: ReadonlyMap<BoneName, Quaternion>;
}

/** 從頭到尾幾秒。 */
export const secondsOf = ({ fps, up }: Clip): number => (up.length - 1) / fps;

/** 第 seconds 秒的樣子，兩格之間平順地接起來；超出頭尾時停在頭尾。 */
export function momentOf(clip: Clip, seconds: number): Moment {
  const last = clip.up.length - 1;
  const at = MathUtils.clamp(seconds * clip.fps, 0, last);
  const frame = Math.min(Math.floor(at), last - 1);
  const share = at - frame;
  const between = (values: readonly number[]) => MathUtils.lerp(values[frame]!, values[frame + 1]!, share);
  const turned = (values: readonly number[]) =>
    new Quaternion().fromArray(values, frame * 4).slerp(new Quaternion().fromArray(values, (frame + 1) * 4), share);
  return {
    along: between(clip.along),
    up: between(clip.up),
    bones: new Map(Object.entries(clip.bones).map(([bone, values]) => [bone as BoneName, turned(values)])),
  };
}

/** 從一個樣子換到另一個，share：0～1；位置照 from 的。 */
export function blend(from: Moment, to: Moment, share: number): Moment {
  return {
    along: from.along,
    up: MathUtils.lerp(from.up, to.up, share),
    bones: new Map([...from.bones].map(([bone, turn]) => [bone, turn.clone().slerp(to.bones.get(bone) ?? turn, share)])),
  };
}
