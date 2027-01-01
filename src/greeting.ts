/** 程式剛開的時候，桌面上什麼都沒有，看不出有沒有成功；所以先出來打個招呼，再縮下去。在系統匣的選單也可以叫他出來。 */
import { type Mood, PEEKING } from './patience';
import type { Seat } from './seat';

/** 從冒出來到開始縮下去多久（秒）；剛好偷看、笑著揮完手。 */
export const GREETING = 4.2;

/** 一次招呼；演完會自己離開。 */
export class Greeting {
  private seconds = 0;

  constructor(private readonly seat: Pick<Seat, 'visible' | 'closed' | 'ducked' | 'update' | 'leave'>) {}

  /** 演一小段；回傳 false 就是結束了，不用再呼叫。 */
  update(delta: number): boolean {
    if (this.seat.closed) return false;
    if (this.seat.visible) this.seconds += delta;
    const wanted: Mood | null = this.seconds < GREETING ? PEEKING : null;
    this.seat.update(delta, wanted);
    if (!this.seat.ducked) return true;
    this.stop();
    return false;
  }

  /** 不等演完就離開，讓位給真的在等你的人。 */
  stop(): void {
    this.seat.leave();
  }
}
