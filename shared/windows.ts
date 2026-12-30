/** 網頁和 Electron 兩邊都要知道的事。 */

/** 每個角色平常的視窗大小（像素）；探頭的角色和頭上的名牌剛好放得下。變大時會佔滿整個螢幕。 */
export const WINDOW = { width: 340, height: 320 } as const;

/** 視窗的名稱：第幾個位子，加上流水號；同一個位子的人換掉時，舊的視窗可能還在淡出。 */
export const windowName = (slot: number, serial: number): string => `deskmate-${slot}-${serial}`;

/** 從視窗名稱看出是第幾個位子；不是角色的視窗時是 null。 */
export function slotOf(name: string): number | null {
  const slot = /^deskmate-(\d{1,2})-\d+$/.exec(name)?.[1];
  return slot === undefined ? null : Number(slot);
}

/** 會等你授權的程式；models.json 用這些名稱指定模型。目前只有 claude 真的接上了。 */
export const SOURCES = ['claude', 'codex', 'antigravity'] as const;
export type Source = (typeof SOURCES)[number];

/** 正在等你授權的 session。 */
export interface Waiting {
  readonly id: number;
  /** 哪種程式的 session，決定用哪個模型。 */
  readonly source: Source;
  readonly name: string;
}

/** 剛剛確定的回覆；會比「不在等了」晚一點點才知道。 */
export interface Reply {
  /** 哪個 session。 */
  readonly id: number;
  /** 拒絕；分不出來時當作允許。 */
  readonly refused: boolean;
}
