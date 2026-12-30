import { readFileSync, writeFileSync } from 'node:fs';
import type { Point } from 'electron';

/** 第幾個位子 → 使用者把他拖到哪裡。 */
export type Spots = ReadonlyMap<number, Point>;

/** 沒有紀錄或內容不對的位子，當作沒有拖過。 */
export function readSpots(file: string): Spots {
  let saved: unknown;
  try {
    saved = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return new Map(); // 第一次開啟，或檔案壞了
  }
  return new Map(
    Object.entries(saved ?? {}).flatMap(([slot, spot]): [number, Point][] => {
      const { x, y } = (spot ?? {}) as Partial<Point>;
      return /^\d+$/.test(slot) && Number.isInteger(x) && Number.isInteger(y) ? [[Number(slot), { x: x!, y: y! }]] : [];
    }),
  );
}

export function writeSpots(file: string, spots: Spots): void {
  try {
    writeFileSync(file, JSON.stringify(Object.fromEntries([...spots].map(([slot, { x, y }]) => [slot, { x, y }]))));
  } catch (error: unknown) {
    console.warn('[桌面版] 位置沒有存起來，下次會回到原本的地方', error);
  }
}
