/** 有 session 等你授權時才出現的角色，全部由這個看不見的網頁來畫。 */
import type { Waiting } from '../shared/windows';
import type { RigFactory } from './avatar/rig';
import { blocks, loadModels } from './models';
import { createPainter } from './painter';
import { Seat } from './seat';
import { type Seating, seatWaiting } from './seating';

/** 畫得慢一點比較省電。 */
const FRAME_MS = 1000 / 30;

const painter = createPainter({
  onLost: () => console.warn('顯示卡中斷了繪圖，恢復後會自動重新載入'),
  reload: () => location.reload(),
});
const models: Promise<readonly RigFactory[]> = loadModels(painter.upload).catch((error: unknown) => {
  console.error('模型載入失敗，改用方塊人', error);
  return [blocks];
});

/** 誰演過第幾個模型；同一個 session 每次都是同一個角色。 */
const cast = new Map<number, number>();
let seating: Seating = new Map();
const seats = new Map<number, Seat>();
let drawing: ReturnType<typeof setInterval> | undefined;

function open(slot: number, session: Waiting): Seat {
  const seat = new Seat(slot, painter);
  const role = cast.get(session.id) ?? cast.size;
  cast.set(session.id, role);
  models
    .then((all) => seat.fill(all[role % all.length]!))
    .catch((error: unknown) => console.error('角色載入失敗', error));
  return seat;
}

function close(slot: number): void {
  seats.get(slot)?.leave();
  seats.delete(slot);
}

window.bridge.onWaiting((waiting) => {
  const before = seating;
  seating = seatWaiting(before, waiting);
  // 換了人就換一個角色；視窗被別的程式關掉時，重新打開。
  for (const [slot, seat] of seats) if (seat.closed || seating.get(slot)?.id !== before.get(slot)?.id) close(slot);
  const missing = waiting.length - seating.size;
  const speaker = Math.min(...seating.keys());
  for (const [slot, session] of seating) {
    const seat = seats.get(slot) ?? open(slot, session);
    seats.set(slot, seat);
    seat.label(session.name, slot === speaker && missing > 0 ? `另外還有 ${missing} 個在等你` : '');
  }
  draw();
});

/** 桌面上有人時才畫圖。這個網頁看不見，沒有「螢幕更新」可以等，所以自己計時。 */
function draw(): void {
  if (seats.size === 0) {
    clearInterval(drawing);
    drawing = undefined;
    return;
  }
  let last = performance.now();
  drawing ??= setInterval(() => {
    const now = performance.now();
    const delta = Math.min((now - last) / 1000, 0.1);
    last = now;
    for (const seat of seats.values()) seat.update(delta);
  }, FRAME_MS);
}
