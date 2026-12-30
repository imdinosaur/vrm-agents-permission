import type { Point, Rectangle } from 'electron';
import { WINDOW } from '../shared/windows.ts';

/** 離螢幕右邊多遠，才不會蓋住貼著邊緣的捲軸。 */
const MARGIN = 24;
/** 並排時相隔多遠；視窗兩側是空的，重疊一點，桌子之間才不會離太開。 */
const SPACING = 215;
/** 放在離工作列這麼近的地方，就直接站上去。 */
const SNAP = 32;

/** 站在工作列上時，視窗的上緣在哪裡。area：螢幕扣掉工作列之後的範圍。 */
export const standingY = ({ y, height }: Rectangle): number => Math.max(y, y + height - WINDOW.height);

/** 新來的站在工作列上，從右邊排過來的第一個空位；都滿了就站在最右邊。taken：其他人的位置。 */
export function freeSpot(area: Rectangle, taken: readonly Point[]): Point {
  const y = standingY(area);
  const right = Math.max(area.x, area.x + area.width - WINDOW.width - MARGIN);
  const isFree = (x: number) => taken.every((other) => Math.abs(other.x - x) >= SPACING || Math.abs(other.y - y) >= WINDOW.height);
  for (let x = right; x >= area.x; x -= SPACING) if (isFree(x)) return { x, y };
  return { x: right, y };
}

/** 放開之後該停在哪裡：整個視窗都留在螢幕裡，靠近工作列時站上去。standing：原本就站在工作列上，工作列移動時跟著走。 */
export function settle(at: Point, area: Rectangle, standing = false): Point {
  const floor = standingY(area);
  const x = Math.max(area.x, Math.min(at.x, area.x + area.width - WINDOW.width));
  const y = Math.max(area.y, Math.min(at.y, floor));
  return { x, y: standing || floor - y <= SNAP ? floor : y };
}
