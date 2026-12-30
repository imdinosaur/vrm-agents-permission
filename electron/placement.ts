import type { Point, Rectangle } from 'electron';
import { WINDOW } from '../shared/windows.ts';

/** 離螢幕右邊多遠，才不會蓋住貼著邊緣的捲軸。 */
const MARGIN = 24;
/** 並排時相隔多遠；視窗兩側是空的，可以重疊一點。 */
const SPACING = 240;

/** 貼齊工作列上緣時，視窗的上緣在哪裡。area：螢幕扣掉工作列之後的範圍。 */
export const floorY = ({ y, height }: Rectangle): number => Math.max(y, y + height - WINDOW.height);

/** 新來的從右邊排過來的第一個空位探頭；都滿了就在最右邊。taken：同一個螢幕上其他人的位置。 */
export function freeSpot(area: Rectangle, taken: readonly Point[]): Point {
  const y = floorY(area);
  const right = Math.max(area.x, area.x + area.width - WINDOW.width - MARGIN);
  const isFree = (x: number) => taken.every((other) => Math.abs(other.x - x) >= SPACING || Math.abs(other.y - y) >= WINDOW.height);
  for (let x = right; x >= area.x; x -= SPACING) if (isFree(x)) return { x, y };
  return { x: right, y };
}

/** 角色只有上半身，所以永遠貼齊工作列上緣，只能左右移動，而且整個視窗都留在螢幕裡。 */
export function settle({ x }: Point, area: Rectangle): Point {
  return { x: Math.max(area.x, Math.min(x, area.x + area.width - WINDOW.width)), y: floorY(area) };
}
