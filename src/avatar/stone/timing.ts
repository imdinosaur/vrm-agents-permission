/** 變成石頭、再變回來的時間表（秒）。 */
import { MathUtils } from 'three';

const { clamp, smoothstep } = MathUtils;
const share = (time: number, { from, to }: { readonly from: number; readonly to: number }) => clamp((time - from) / (to - from), 0, 1);

/** 從冒出來算起。creep：從腳往上變成石頭；fall：僵硬地倒下；still：不再晃，之後完全不動。 */
export const PETRIFY = { creep: { from: 1.1, to: 2.7 }, fall: { from: 3.3, to: 4.1 }, still: 5.2 } as const;
/** 撞到地上之後，彈起來幾次、每次多高（弧度）、多久。 */
const BOUNCES = [
  { angle: 0.09, seconds: 0.36 },
  { angle: 0.03, seconds: 0.22 },
] as const;

/** 已經變成石頭的高度（0 = 還沒開始，1 = 頭頂）；多一點，飄起來的頭髮和粗糙的邊緣才不會漏掉。 */
export const creepAt = (time: number): number => share(time, PETRIFY.creep) * 1.35 - 0.1;

/** 倒下多少：0 = 站著，1 = 躺平；bounce 是彈起來的角度（弧度）。 */
export function fallAt(time: number): { readonly fallen: number; readonly bounce: number } {
  const fallen = share(time, PETRIFY.fall) ** 3; // 重心一偏，越倒越快
  let since = time - PETRIFY.fall.to;
  for (const { angle, seconds } of BOUNCES) {
    if (since >= 0 && since < seconds) return { fallen, bounce: angle * Math.sin((since / seconds) * Math.PI) };
    since -= seconds;
  }
  return { fallen, bounce: 0 };
}

/**
 * 從收到回覆算起。scan：石頭從頭到腳掃成網格；rise：網格從腳開始重新站起來；
 * solid：從腳往上變回原本的樣子；cheer：開心一下；end：縮下去，離開。
 */
export const RESTORE = { scan: { from: 0, to: 0.8 }, rise: { from: 0.7, to: 1.9 }, solid: { from: 1.9, to: 2.8 }, cheer: 2.8, duck: 3.8, end: 4.15 } as const;

/** 被拒絕時，從確定的那一刻算起。crack：裂縫越來越多；fall：一塊塊掉下來，堆成一堆；still：不再動；end：淡出。 */
export const CRUMBLE = { crack: 0.55, fall: { from: 0.55, to: 1.5 }, still: 1.5, end: 2 } as const;

/** 已經垮下來多少：0 = 還好好的，1 = 一堆碎石。 */
export const crumbledAt = (time: number): number => smoothstep(time, CRUMBLE.fall.from, CRUMBLE.fall.to);

export interface Restoring {
  /** 還是石頭的高度，和 creepAt 一樣。 */
  readonly stony: number;
  /** 網格重新站起來多少：0 = 還躺著，1 = 站好。 */
  readonly risen: number;
  /** 已經變回原本樣子的高度。 */
  readonly solid: number;
  /** 完成多少（0～1），寫在名牌上。 */
  readonly done: number;
}

export function restoringAt(time: number): Restoring {
  return {
    stony: 1.25 - share(time, RESTORE.scan) * 1.35,
    risen: share(time, RESTORE.rise),
    solid: smoothstep(time, RESTORE.solid.from, RESTORE.solid.to) * 1.35 - 0.1,
    done: share(time, { from: 0, to: RESTORE.cheer }),
  };
}
