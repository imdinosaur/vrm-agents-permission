/**
 * 從 Claude Code 的對話紀錄看出剛才的回覆是不是拒絕；狀態檔只看得出「回覆了」。
 *
 * 拒絕的那一刻就會記下來，大約比狀態晚 0.12 秒；允許的要等工具跑完才記，所以一小段時間內沒有拒絕，就當作允許。
 * 只讀開始等之後新增的部分，只看 toolDenialKind 這個欄位，不留下對話內容。
 * 這個欄位沒有正式的說明，是用 2.1.339 到 2.1.358 版實際看出來的；讀不到時一律當作允許。
 */
import { closeSync, openSync, readdirSync, readSync, statSync } from 'node:fs';
import path from 'node:path';
import type { Reply } from '../shared/windows.ts';

const REFUSED = 'user-rejected';
/** 回覆之後看幾次還沒有拒絕，就當作允許；每次隔 main.ts 的 LOOK_MS。 */
const CHECKS = 3;
/** 一個檔案最多讀新增的最後多少（位元組）；等授權的時候不會寫多少東西，只是以防萬一。 */
const MOST = 4 * 1024 * 1024;

/** 正在等授權的 session；transcript 是對話紀錄的名稱（sessionId）。 */
export interface Asking {
  readonly id: number;
  readonly transcript: string;
}

/** 開始等的時候，每個紀錄檔有多長。 */
interface Mark {
  readonly transcript: string;
  readonly sizes: ReadonlyMap<string, number>;
}

function list(folder: string, recursive = false): string[] {
  try {
    return readdirSync(folder, { recursive, encoding: 'utf8' });
  } catch {
    return []; // 沒有這個資料夾
  }
}

/** 檔案不在時是 null。 */
function sizeOf(file: string): number | null {
  try {
    return statSync(file).size;
  } catch {
    return null;
  }
}

function hasRefusal(file: string, from: number): boolean {
  const size = sizeOf(file) ?? 0;
  const start = Math.max(from, size - MOST);
  if (size <= start) return false;
  const added = Buffer.alloc(size - start);
  const opened = openSync(file, 'r');
  try {
    readSync(opened, added, 0, added.length, start);
  } finally {
    closeSync(opened);
  }
  return added.toString('utf8').split('\n').some(isRefusal);
}

function isRefusal(line: string): boolean {
  if (!line.includes(REFUSED)) return false; // 其他的內容連解讀都不用
  try {
    return (JSON.parse(line) as { toolDenialKind?: unknown } | null)?.toolDenialKind === REFUSED;
  } catch {
    return false; // 寫到一半，下次再看
  }
}

export class Replies {
  private readonly asking = new Map<number, Mark>();
  /** 已經回覆，還不知道是不是拒絕。 */
  private unsure: readonly { readonly id: number; readonly mark: Mark; readonly checks: number }[] = [];
  private readonly folder: string;

  /** folder：Claude Code 放對話紀錄的地方，底下每個專案一個資料夾。 */
  constructor(folder: string) {
    this.folder = folder;
  }

  /** 每次看過狀態之後呼叫，asking 是現在還在等的；回傳剛剛確定的回覆。 */
  update(asking: readonly Asking[]): readonly Reply[] {
    const answered = [...this.asking].filter(([id]) => !asking.some((one) => one.id === id));
    for (const [id] of answered) this.asking.delete(id);
    for (const { id, transcript } of asking) if (!this.asking.has(id)) this.asking.set(id, this.mark(transcript));

    const looked = [...this.unsure, ...answered.map(([id, mark]) => ({ id, mark, checks: 0 }))].map(({ id, mark, checks }) => ({
      id,
      mark,
      checks: checks + 1,
      refused: this.isRefused(mark),
    }));
    this.unsure = looked.filter(({ refused, checks }) => !refused && checks < CHECKS);
    return looked.filter(({ refused, checks }) => refused || checks >= CHECKS).map(({ id, refused }) => ({ id, refused }));
  }

  private mark(transcript: string): Mark {
    return { transcript, sizes: new Map(this.files(transcript).map((file) => [file, sizeOf(file) ?? 0])) };
  }

  private isRefused({ transcript, sizes }: Mark): boolean {
    try {
      return this.files(transcript).some((file) => hasRefusal(file, sizes.get(file) ?? 0));
    } catch {
      return false;
    }
  }

  /** 自己的紀錄，和子代理的；子代理要授權時，拒絕記在子代理那邊。 */
  private files(transcript: string): string[] {
    if (!/^[\w-]+$/.test(transcript)) return [];
    return list(this.folder).flatMap((project) => {
      const own = path.join(this.folder, project, `${transcript}.jsonl`);
      const helpers = path.join(this.folder, project, transcript, 'subagents');
      const found = list(helpers, true).filter((file) => file.endsWith('.jsonl'));
      return [...(sizeOf(own) === null ? [] : [own]), ...found.map((file) => path.join(helpers, file))];
    });
  }
}
