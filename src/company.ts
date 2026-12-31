/** 兩個以上同時在等時，隨機抽到就一起演；沒抽到的話，照樣只有等最久的那個在鬧，其他人探頭。 */
import { JOINT_ACTS, type JointAct } from './avatar/calling';
import { DUCK, PAUSE } from './entrance';
import { type Mood, STONE_TURN, TURN } from './patience';

/** 最多幾個人一起演；再多的話，畫面擠不下。 */
export const CREW = 3;
/** 換視窗大小要一點時間，多等這麼久（秒），大家才會同時開始。 */
const SLACK = 0.1;
/** 輪到這一次之後，第幾秒開始演；之前在縮下去和換視窗大小。 */
export const LEAD = DUCK + PAUSE + SLACK;
/** 一起演的時候，從開始到縮下去之前多久（秒）。 */
export const JOINT_SHOWN = TURN - LEAD;

export class Company {
  private turn = 0;
  private parts: ReadonlyMap<string, Mood> = new Map();
  private last: JointAct | null = null;

  /** chance：每次出現時，有多少機率一起演（0～1）。 */
  constructor(
    private readonly chance: number,
    private readonly random: () => number = Math.random,
  ) {}

  /**
   * 這一次誰要一起演、各演什麼；沒有抽到時是空的。每次出現只抽一次，中途來的人等下一次。
   * ready：已經在桌面上的人，等最久的在前面。
   */
  cast(mood: Mood, ready: readonly string[]): ReadonlyMap<string, Mood> {
    if (mood.turn === this.turn) return this.parts;
    this.turn = mood.turn;
    this.parts = this.draw(mood, ready.slice(0, CREW));
    return this.parts;
  }

  private draw({ growth, turn }: Mood, crew: readonly string[]): ReadonlyMap<string, Mood> {
    const loud = turn > 0 && turn < STONE_TURN;
    if (!loud || crew.length < 2 || this.random() >= this.chance) return new Map();
    const fresh = JOINT_ACTS.filter((act) => act !== this.last); // 不要連續兩次一樣
    const act = fresh[Math.floor(this.random() * fresh.length)]!;
    this.last = act;
    return new Map(crew.map((id, index) => [id, { act, whole: true, growth, turn, party: { index, count: crew.length, host: crew[0]! } }]));
  }
}
