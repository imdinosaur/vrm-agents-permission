/** 測試模式（pnpm demo）：不看真的 session，假裝有人在等你授權，用系統匣的選單控制。 */
import { type Reply, SOURCES, type Waiting } from '../shared/windows.ts';
import type { Sessions } from './sessions.ts';

export class DemoSessions {
  private waiting: readonly Waiting[] = [];
  private answered: readonly Reply[] = [];
  private count = 0;

  /** 多一個在等。每種程式輪流，才看得到 models.json 指定的每個模型，還沒接上的也可以。 */
  ask(): void {
    const source = SOURCES[this.count % SOURCES.length]!;
    this.count++;
    this.waiting = [...this.waiting, { id: this.count, source, name: `測試 ${this.count}（${source}）` }];
  }

  /** 不到 count 個在等時補滿，才看得到一起演的動作。 */
  gather(count: number): void {
    while (this.waiting.length < count) this.ask();
  }

  /** 等最久的那個得到回覆。 */
  answer(refused = false): void {
    const [first, ...others] = this.waiting;
    if (!first) return;
    this.waiting = others;
    this.answered = [...this.answered, { id: first.id, refused }];
  }

  read(): Sessions {
    const { waiting, answered } = this;
    this.answered = [];
    return { total: waiting.length, waiting, answered };
  }
}
