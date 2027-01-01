/**
 * Claude Code 會把每個 session 現在的狀態寫在自己的資料夾裡，這裡只讀不寫。
 *
 * 不用 hooks：按下允許或拒絕的那一刻沒有任何 hook，要等工具跑完才有，拒絕時更是完全沒有，
 * 角色會不知道什麼時候該離開。缺點是這些檔案沒有正式的說明，Claude Code 改版時可能要跟著改。
 */
import { readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import type { Reply, Waiting } from '../shared/windows.ts';
import { Replies } from './replies.ts';

export const SESSIONS_FOLDER = path.join(process.env.CLAUDE_CONFIG_DIR ?? path.join(homedir(), '.claude'), 'sessions');

/**
 * 等授權時寫的原因。要用工具、計畫等你核准、子代理要授權，都是 permission prompt；
 * worker request 看起來是隊友的請求，沒有實際遇過。Claude 問你問題是 input needed，不算授權。
 */
const PERMISSION: ReadonlySet<unknown> = new Set(['permission prompt', 'worker request']);

export interface Sessions {
  /** 看得到狀態的 session 有幾個。 */
  readonly total: number;
  readonly waiting: readonly Waiting[];
  /** 剛剛確定是允許還是拒絕的回覆，每個只會出現一次。 */
  readonly answered: readonly Reply[];
}

export interface Session extends Waiting {
  /** 對話紀錄的名稱。 */
  readonly transcript: string;
  readonly needsPermission: boolean;
}

/** 內容不完整時是 null：剛開啟的 session 還沒有狀態。 */
export function parse(text: string): Session | null {
  const { pid, sessionId, name, cwd, status, waitingFor } = (JSON.parse(text) ?? {}) as Record<string, unknown>;
  if (typeof pid !== 'number' || typeof status !== 'string') return null;
  const folder = typeof cwd === 'string' ? path.basename(cwd) : '';
  return {
    id: pid,
    source: 'claude',
    transcript: typeof sessionId === 'string' ? sessionId : '',
    name: (typeof name === 'string' && name) || folder || `Claude ${pid}`,
    needsPermission: status === 'waiting' && PERMISSION.has(waitingFor),
  };
}

/** 程式被強制結束時檔案會留著，所以要看它是不是還在執行。 */
function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0); // 0 = 只檢查，不會真的送出訊號
    return true;
  } catch (error: unknown) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'; // 在執行，只是沒有權限碰它
  }
}

export class SessionReader {
  /** 上次讀到的內容；剛好讀到寫一半的檔案時先沿用，角色才不會閃一下。 */
  private known = new Map<string, Session | null>();
  private readonly folder: string;
  private readonly alive: (pid: number) => boolean;
  private readonly elsewhere: () => readonly Session[];
  private readonly replies: Replies;

  /** elsewhere：不在這個資料夾裡的 session，例如容器裡的。 */
  constructor(folder: string, alive = isRunning, elsewhere: () => readonly Session[] = () => []) {
    this.folder = folder;
    this.alive = alive;
    this.elsewhere = elsewhere;
    this.replies = new Replies(path.join(path.dirname(folder), 'projects'));
  }

  read(): Sessions {
    this.known = new Map(this.files().map((file) => [file, this.session(file)]));
    const here = [...this.known.values()].filter((session) => session !== null && this.alive(session.id)) as Session[];
    const sessions = [...here, ...this.elsewhere()];
    const asking = sessions.filter(({ needsPermission }) => needsPermission);
    return {
      total: sessions.length,
      waiting: asking.map(({ id, source, name }) => ({ id, source, name })),
      answered: this.replies.update(asking),
    };
  }

  private files(): string[] {
    try {
      return readdirSync(this.folder).filter((file) => file.endsWith('.json'));
    } catch {
      return []; // 還沒用過 Claude Code
    }
  }

  private session(file: string): Session | null {
    try {
      return parse(readFileSync(path.join(this.folder, file), 'utf8'));
    } catch {
      return this.known.get(file) ?? null;
    }
  }
}
