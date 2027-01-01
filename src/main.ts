/** 有 session 等你授權時才出現的角色，全部由這個看不見的網頁來畫。 */
import type { Source } from '../shared/windows';
import { Company, LEAD } from './company';
import { Greeting } from './greeting';
import { blocks, modelPicker } from './models';
import { Noise } from './noise';
import { createPainter } from './painter';
import { Patience, PEEKING } from './patience';
import { Seat } from './seat';
import { type Seating, seatWaiting } from './seating';

/** 畫得慢一點比較省電。 */
const FRAME_MS = 1000 / 30;
/** 剛開始變大時的音量；佔滿螢幕時是 1。 */
const FIRST_VOLUME = 0.3;
/** 測試模式的選項，寫在網址後面。 */
const options = new URLSearchParams(location.search);
/** 每次出現時，會移動的動作有多少機率帶著 Sandevistan 殘影；測試模式可以改成每次都有。 */
const TRAIL_CHANCE = options.has('trail') ? 1 : 0.1;
/** 兩個以上在等時，每次出現有多少機率一起演；測試模式可以改成每次都是。 */
const TOGETHER_CHANCE = options.has('together') ? 1 : 0.3;

const painter = createPainter({
  onLost: () => console.warn('顯示卡中斷了繪圖，恢復後會自動重新載入'),
  reload: () => location.reload(),
});
const modelFor = modelPicker(painter.upload);
const patience = new Patience();
const company = new Company(TOGETHER_CHANCE);
const noise = new Noise();

let seating: Seating = new Map();
const seats = new Map<number, Seat>();
/** 已經收到回覆，還在演離開的動作，和他是哪個 session；位子已經讓出來了。 */
const departing = new Map<Seat, number>();
/** 出來打招呼的人；不算在等你，所以沒有位子。 */
let greeting: Greeting | null = null;
let drawing: ReturnType<typeof setInterval> | undefined;
restart();

function open(slot: number, source: Source): Seat {
  const seat = new Seat(slot, painter, () => patience.calm(), TRAIL_CHANCE);
  modelFor(source)
    .catch((error: unknown) => {
      console.error('模型載入失敗，改用方塊人', error);
      return blocks;
    })
    .then((model) => seat.fill(model))
    .catch((error: unknown) => console.error('角色載入失敗', error));
  return seat;
}

function close(slot: number, id: number): void {
  const seat = seats.get(slot);
  seats.delete(slot);
  seat?.leave();
  if (seat?.departing) departing.set(seat, id);
}

window.bridge.onWaiting((waiting) => {
  if (waiting.length > 0) {
    greeting?.stop();
    greeting = null;
  }
  const before = seating;
  seating = seatWaiting(before, waiting);
  if ([...before.values()].some(({ id }) => !waiting.some((session) => session.id === id))) patience.answered();
  // 換了人就換一個角色；視窗被別的程式關掉時，重新打開。
  for (const [slot, seat] of seats) {
    const { id } = before.get(slot)!;
    if (seat.closed || seating.get(slot)?.id !== id) close(slot, id);
  }
  const missing = waiting.length - seating.size;
  const speaker = Math.min(...seating.keys());
  for (const [slot, session] of seating) {
    const seat = seats.get(slot) ?? open(slot, session.source);
    seats.set(slot, seat);
    seat.label(session.name, slot === speaker && missing > 0 ? `另外還有 ${missing} 個在等你` : '');
  }
  draw();
});

window.bridge.onAnswered(({ id, refused }) => {
  for (const [seat, session] of departing) if (session === id) seat.answered(refused);
});

window.bridge.onGreet(() => {
  if (seats.size + departing.size > 0 || greeting) return; // 桌面上已經有人了，看得出來開著
  const seat = open(0, 'claude');
  seat.greet();
  greeting = new Greeting(seat);
  draw();
});

/** 下一個出現的人從頭開始等；測試模式可以跳過前面 3 分鐘，直接看最後會怎樣。 */
function restart(): void {
  patience.reset();
  if (options.has('stone')) patience.giveUp();
}

/** 桌面上有人時才畫圖。這個網頁看不見，沒有「螢幕更新」可以等，所以自己計時。 */
function draw(): void {
  if (seats.size === 0) {
    restart();
    noise.rest();
  }
  if (seats.size + departing.size === 0 && !greeting) {
    clearInterval(drawing);
    drawing = undefined;
    painter.rest();
    return;
  }
  let last = performance.now();
  drawing ??= setInterval(() => {
    const now = performance.now();
    const delta = Math.min((now - last) / 1000, 0.1);
    last = now;
    play(delta);
  }, FRAME_MS);
}

/** 等最久的那個負責變大和發出聲音，其他人繼續探頭；全部各自吵的話，什麼都看不到。抽到一起演時，才一起變大。 */
function play(delta: number): void {
  const [first] = seats.values(); // Map 照加入的順序排，第一個就是等最久的
  if (first?.visible) patience.update(delta);
  for (const seat of departing.keys()) {
    const sound = seat.update(delta, PEEKING);
    if (sound) noise.play(sound, 1);
    if (!seat.departing) departing.delete(seat);
  }
  if (greeting && !greeting.update(delta)) greeting = null;
  if (seats.size + departing.size === 0 && !greeting) draw(); // 最後一個也演完離開了
  if (first?.still) noise.rest(); // 石頭不會再出聲，不要佔著喇叭
  const { mood } = patience;
  const parts = company.cast(mood, [...seats.values()].filter(({ visible }) => visible).map(({ id }) => id));
  for (const seat of seats.values()) {
    const sound = seat.update(delta, parts.get(seat.id) ?? (seat === first ? mood : PEEKING), patience.since - LEAD);
    if (sound) noise.play(sound, FIRST_VOLUME + (1 - FIRST_VOLUME) * mood.growth);
  }
}
