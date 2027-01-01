/**
 * Docker 容器裡的 Claude Code 也會寫狀態檔，只是在容器裡面，主機上看不到，所以請 Docker 幫忙讀。
 * 在容器裡只讀不寫；先從外面看有沒有 Claude 在執行，沒有的就不進去。
 */
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { parse, type Session } from './sessions.ts';

/** 每隔多久找一次新的容器（毫秒）；已經在看的會自己回報，不用等。 */
const SCAN_MS = 10_000;
const TIMEOUT_MS = 10_000;

export interface Container {
  readonly id: string;
  readonly name: string;
}

export interface Docker {
  /** 正在執行的容器。 */
  list(): Promise<readonly Container[]>;
  hasClaude(id: string): Promise<boolean>;
  /** 一直看著容器裡的狀態檔。say：有變化時印出來的內容；end：看不到了，problem 是原因。 */
  watch(id: string, say: (text: string) => void, end: (problem?: string) => void): void;
}

/**
 * 在容器裡執行，只用每個容器都有的 sh。狀態有變化時印出每個 session 一行「編號 啟動時間 內容」，最後一行是一個點。
 * 這個程式結束時容器裡的不會跟著結束，所以另外等著輸入被關掉，關掉就停止。
 */
const WATCH = `
exec 3<&0
{ cat <&3 >/dev/null; kill $$; } &
folder="\${CLAUDE_CONFIG_DIR:-$HOME/.claude}/sessions"
last=none
while :; do
  now=
  for file in "$folder"/*.json; do
    pid=\${file##*/}; pid=\${pid%.json}
    case $pid in ''|*[!0-9]*) continue ;; esac
    stat=
    { IFS= read -r stat <"/proc/$pid/stat"; } 2>/dev/null
    set -f; set -- \${stat##*) }; set +f
    [ $# -ge 20 ] || continue
    shift 19
    text=
    { while IFS= read -r line || [ -n "$line" ]; do text=$text$line; done <"$file"; } 2>/dev/null
    now="$now$pid $1 $text
"
  done
  if [ "$now" != "$last" ]; then printf '%s.\\n' "$now"; last=$now; fi
  sleep 0.5
done
`;

/** 沒有安裝 Docker，或 Docker Desktop 沒開；這時候不可能有容器在執行。 */
const NO_DOCKER = /ENOENT|daemon is(n't| not) running|cannot connect to the docker daemon|error during connect|docker_?engine|dockerDesktopLinuxEngine/i;
/** 剛問完就停掉的容器。 */
const GONE = /no such container|is not running/i;

const run = promisify(execFile);
const ask = async (...args: string[]): Promise<string> => (await run('docker', args, { timeout: TIMEOUT_MS, windowsHide: true })).stdout;

/** 遇到預期中的問題時用 otherwise，其他的照樣丟出去。 */
const unless = (expected: RegExp, otherwise: string) => (error: unknown) => {
  if (expected.test(String(error))) return otherwise;
  throw error;
};

const realDocker: Docker = {
  async list() {
    const text = await ask('ps', '--no-trunc', '--format', '{{.ID}} {{.Names}}').catch(unless(NO_DOCKER, ''));
    return text.split('\n').flatMap((row) => {
      const [id, name] = row.trim().split(' ');
      return id && name ? [{ id, name }] : [];
    });
  },
  async hasClaude(id) {
    const text = await ask('top', id, '-eo', 'pid,comm').catch(unless(GONE, ''));
    return /^\s*\d+\s+claude\s*$/m.test(text);
  },
  watch(id, say, end) {
    const child = spawn('docker', ['exec', '-i', id, 'sh', '-c', WATCH], { windowsHide: true });
    let problem = '';
    child.stdout.setEncoding('utf8').on('data', say);
    child.stderr.setEncoding('utf8').on('data', (text: string) => (problem = text.trim()));
    child.stdin.on('error', () => {}); // 容器停掉時管線會斷，由 close 處理
    child.on('error', (error) => (problem = error.message));
    child.on('close', () => end(GONE.test(problem) || NO_DOCKER.test(problem) ? '' : problem));
  },
};

/** 讀一個狀態檔。編號會重複使用，啟動時間對不上的是以前留下的檔案，不算。 */
function read(content: string, started: string): Session | null {
  const { procStart } = (JSON.parse(content) ?? {}) as { procStart?: unknown };
  return procStart === started ? parse(content) : null;
}

/** 一份完整的狀態：編號 → session。剛好讀到寫一半的檔案時，沿用上次的（before），角色才不會閃一下。 */
function sessionsIn(text: string, before: ReadonlyMap<number, Session>): ReadonlyMap<number, Session> {
  const now = new Map<number, Session>();
  for (const row of text.split('\n')) {
    const [, id, started, content] = /^(\d+) (\d+) (.*)$/.exec(row) ?? [];
    if (id === undefined) continue;
    const pid = Number(id);
    let session: Session | null;
    try {
      session = read(content!, started!);
    } catch {
      session = before.get(pid) ?? null;
    }
    if (session) now.set(pid, session);
  }
  return now;
}

/** 一份狀態的結尾：只有一個點的那一行。 */
const END = /^\.\n/m;

export class Containers {
  /** 正在看的容器，和裡面的 session。 */
  private readonly watched = new Map<string, readonly Session[]>();
  /** 每個 session 在這裡的編號；不同容器的編號會一樣，所以另外取，用負的才不會和主機的重複。 */
  private readonly ids = new Map<string, number>();
  /** 說過的問題，不用一直重複。 */
  private readonly told = new Set<string>();
  private readonly docker: Docker;
  private readonly warn: (problem: string) => void;

  constructor(docker: Docker = realDocker, warn: (problem: string) => void = (problem) => console.warn(`[容器] ${problem}`)) {
    this.docker = docker;
    this.warn = warn;
  }

  /** 開始找，之後每隔一段時間再找一次；上一次問完才會問下一次。 */
  start(): void {
    void this.scan().finally(() => setTimeout(() => this.start(), SCAN_MS));
  }

  /** 找出有 Claude 在執行、還沒有在看的容器。 */
  async scan(): Promise<void> {
    try {
      const fresh = (await this.docker.list()).filter(({ id }) => !this.watched.has(id));
      await Promise.all(
        fresh.map(async (container) => {
          if (await this.docker.hasClaude(container.id)) this.watch(container);
        }),
      );
    } catch (error: unknown) {
      this.tell(`問不到 Docker：${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** 所有容器裡的 session。 */
  sessions(): readonly Session[] {
    return [...this.watched.values()].flat();
  }

  private watch({ id, name }: Container): void {
    this.watched.set(id, []);
    let text = '';
    let known: ReadonlyMap<number, Session> = new Map();
    const say = (more: string) => {
      text += more;
      for (let end = END.exec(text); end; end = END.exec(text)) {
        known = sessionsIn(text.slice(0, end.index), known);
        text = text.slice(end.index + end[0].length);
      }
      this.watched.set(id, [...known].map(([pid, session]) => ({ ...session, id: this.idOf(`${id} ${pid}`), name: `🐳 ${name}` })));
    };
    this.docker.watch(id, say, (problem) => {
      this.watched.delete(id); // 還在執行的話，下次會再接上
      if (problem) this.tell(`看不到 ${name} 裡的狀態：${problem}`);
    });
  }

  private idOf(session: string): number {
    const id = this.ids.get(session) ?? -1 - this.ids.size;
    this.ids.set(session, id);
    return id;
  }

  private tell(problem: string): void {
    if (this.told.has(problem)) return;
    this.told.add(problem);
    this.warn(problem);
  }
}
