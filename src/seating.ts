import type { Waiting } from '../shared/windows';

/** 桌面上最多幾個角色；再多就太擠。 */
export const MAX_SEATS = 6;

/** 第幾個位子 → 坐在那裡的 session。 */
export type Seating = ReadonlyMap<number, Waiting>;

/** 等授權的 session 各坐一個位子，等到之前都不換；坐不下的等別人離開。 */
export function seatWaiting(seating: Seating, waiting: readonly Waiting[], max = MAX_SEATS): Seating {
  const next = new Map<number, Waiting>();
  for (const [slot, { id }] of seating) {
    const still = waiting.find((session) => session.id === id); // 名稱可能改了，所以用新的
    if (still) next.set(slot, still);
  }
  const seated = new Set([...next.values()].map(({ id }) => id));
  const free = [...Array(max).keys()].filter((slot) => !next.has(slot));
  for (const session of waiting) {
    if (seated.has(session.id)) continue;
    const slot = free.shift();
    if (slot === undefined) break;
    next.set(slot, session);
  }
  return next;
}
