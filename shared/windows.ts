/** 網頁和 Electron 兩邊都要知道的事。 */

/** 每個角色的視窗大小（像素）；坐著的角色、桌椅和頭上的名牌剛好放得下。 */
export const WINDOW = { width: 360, height: 400 } as const;

/** 視窗的名稱：第幾個位子，加上流水號；同一個位子的人換掉時，舊的視窗可能還在淡出。 */
export const windowName = (slot: number, serial: number): string => `deskmate-${slot}-${serial}`;

/** 從視窗名稱看出是第幾個位子；不是角色的視窗時是 null。 */
export function slotOf(name: string): number | null {
  const slot = /^deskmate-(\d{1,2})-\d+$/.exec(name)?.[1];
  return slot === undefined ? null : Number(slot);
}

/** 正在等你授權的 session。 */
export interface Waiting {
  readonly id: number;
  readonly name: string;
}
