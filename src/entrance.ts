import { type Mood, PEEKING, TURN } from './patience';

/** 冒出來、縮下去各要多久（秒）。 */
export const RISE = 0.45;
export const DUCK = 0.3;
/** 縮下去之後，停多久（秒）才再冒出來。 */
export const PAUSE = 0.35;
/** 每次出現，從開始冒出來到縮下去之前多久（秒）。 */
export const SHOWN = TURN - DUCK - PAUSE;

/** 冒過頭一點再回來；倒著演就是先往上一點再縮下去，像在蓄力。 */
export function backOut(x: number): number {
  const over = 1.7;
  return 1 + (over + 1) * (x - 1) ** 3 + over * (x - 1) ** 2;
}

/** 佔滿螢幕的視窗，才放得下變大的角色。 */
const isBig = ({ turn }: Mood): boolean => turn !== PEEKING.turn;

/**
 * 從螢幕下緣進出。換下一次時先縮下去，完全看不見了才換動作和大小，再冒出來；
 * 視窗變大變小的那一瞬間也藏在這裡，不會看到畫面跳一下。
 */
export class Entrance {
  /** 現在演的這一次。 */
  mood: Mood = PEEKING;
  /** 這一次演到第幾秒。 */
  seconds: number;
  /** 正在縮下去，或已經縮下去等著換。 */
  leaving = false;
  /** 0 = 完全看不見，1 = 站好。 */
  private height = 0;
  /** 已經看不見多久了（秒）。 */
  private hidden = 0;
  private resizing = false;

  /** seconds：第一個動作從第幾秒開始演；resize：視窗要變成佔滿螢幕，或變回平常的大小；wanted 是接下來要演的。 */
  constructor(
    seconds: number,
    private readonly resize: (big: boolean, wanted: Mood) => Promise<void>,
  ) {
    this.seconds = seconds;
  }

  get big(): boolean {
    return isBig(this.mood);
  }

  /** 露出多少；冒出來時會稍微超過 1。 */
  get rise(): number {
    return this.height === 0 ? 0 : backOut(this.height);
  }

  /** 已經整個冒出來了。 */
  get risen(): boolean {
    return this.height === 1;
  }

  /** 已經縮到看不見，還沒有要再冒出來。 */
  get ducked(): boolean {
    return this.leaving && this.height === 0;
  }

  /** wanted：該演什麼，null 是縮下去就不再出來。clock：一起演的動作現在該演到第幾秒；每個人換好視窗的時間差一點，照這個才會同時。 */
  update(delta: number, wanted: Mood | null, clock = this.seconds + delta): void {
    this.seconds += delta;
    this.leaving = this.resizing || wanted?.turn !== this.mood.turn;
    if (this.mood.party && !this.leaving) this.seconds = Math.max(0, clock);
    if (!this.leaving) {
      this.height = Math.min(1, this.height + delta / RISE);
      this.hidden = 0;
    } else if (this.height > 0) {
      this.height = Math.max(0, this.height - delta / DUCK);
    } else {
      this.hidden += delta;
      if (wanted && this.hidden >= PAUSE && !this.resizing) this.change(wanted);
    }
  }

  private change(wanted: Mood): void {
    const swap = () => {
      this.mood = wanted;
      this.seconds = 0;
    };
    if (isBig(wanted) === this.big) return swap();
    this.resizing = true;
    this.resize(isBig(wanted), wanted)
      .then(swap)
      .catch((error: unknown) => console.error('視窗沒有辦法改變大小', error))
      .finally(() => (this.resizing = false));
  }
}
