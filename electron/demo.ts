/** 測試模式（npm run demo）：不看真的 session，假裝有人在等你授權，用系統匣的選單控制。 */
import { SOURCES, type Waiting } from '../shared/windows.ts';
import type { Sessions } from './sessions.ts';

export class DemoSessions {
  private waiting: readonly Waiting[] = [];
  private count = 0;

  /** 多一個在等。每種程式輪流，才看得到 models.json 指定的每個模型，還沒接上的也可以。 */
  ask(): void {
    const source = SOURCES[this.count % SOURCES.length]!;
    this.count++;
    this.waiting = [...this.waiting, { id: this.count, source, name: `測試 ${this.count}（${source}）` }];
  }

  /** 等最久的那個得到回覆。 */
  answer(): void {
    this.waiting = this.waiting.slice(1);
  }

  read(): Sessions {
    return { total: this.waiting.length, waiting: this.waiting };
  }
}
