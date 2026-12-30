import type { ActName } from './avatar/calling';

/** 探頭多久（秒）沒有回應，就開始變大、發出聲音。 */
export const PATIENCE = 10;
/** 之後每次出現多久（秒）就縮回去，換下一次；包含縮下去和冒出來的時間。 */
export const TURN = 4;
/** 第幾次出現時佔滿螢幕；每次都比上次大一級。 */
export const LEVELS = 6;
/** 點一下縮回去之後，安靜多久（秒）才又開始。 */
export const CALM = 60;

/** 每次出現時做什麼，演完從頭輪流。whole：整個人都出來，不是只有上半身。 */
const TURNS: readonly { readonly act: ActName; readonly whole: boolean }[] = [
  { act: 'hopping', whole: false },
  { act: 'dashing', whole: true },
  { act: 'swaying', whole: false },
  { act: 'dancing', whole: true },
  { act: 'dashing', whole: true },
  { act: 'knocking', whole: false },
  { act: 'hopping', whole: true },
  { act: 'dashing', whole: true },
  { act: 'swaying', whole: true },
  { act: 'knocking', whole: false },
];

/** 現在該做什麼。 */
export interface Mood {
  readonly act: ActName;
  readonly whole: boolean;
  /** 0 是平常的大小，1 是佔滿螢幕；同一次出現時不會變。 */
  readonly growth: number;
  /** 第幾次出現，0 是平常的探頭；換下一次時要先縮下去。 */
  readonly turn: number;
}

export const PEEKING: Mood = { act: 'peeking', whole: false, growth: 0, turn: 0 };

/** 等你回應的耐心，所有角色共用一份：只要你有回覆任何一個，就代表人在，重新開始算。 */
export class Patience {
  private waited = 0;

  update(delta: number): void {
    this.waited += delta;
  }

  /** 你回覆了其中一個。剛才要求過安靜的話，還是照樣安靜。 */
  answered(): void {
    this.waited = Math.min(this.waited, 0);
  }

  /** 你點了一下：知道了，先不要吵。 */
  calm(): void {
    this.waited = PATIENCE - CALM;
  }

  /** 全部都回覆完了，下一次從頭算。 */
  reset(): void {
    this.waited = 0;
  }

  get mood(): Mood {
    const loud = this.waited - PATIENCE;
    if (loud < 0) return PEEKING;
    const turn = Math.floor(loud / TURN) + 1;
    return { ...TURNS[(turn - 1) % TURNS.length]!, growth: Math.min(1, turn / LEVELS), turn };
  }
}
