import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SessionReader } from '../electron/sessions';

let home = '';
let folder = '';
beforeEach(() => {
  home = mkdtempSync(path.join(tmpdir(), 'vrm-permission-sessions-'));
  folder = path.join(home, 'sessions');
  mkdirSync(folder);
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

const write = (pid: number, fields: object) =>
  writeFileSync(path.join(folder, `${pid}.json`), JSON.stringify({ pid, cwd: 'C:\\work\\web', name: `工作 ${pid}`, ...fields }));
const asking = { status: 'waiting', waitingFor: 'permission prompt' };
const reader = (alive: (pid: number) => boolean = () => true) => new SessionReader(folder, alive);

it('只有等授權的才算；工作中、閒著、問你問題的都不算', () => {
  write(1, asking);
  write(2, { status: 'busy' });
  write(3, { status: 'idle' });
  write(4, { status: 'waiting', waitingFor: 'input needed' });
  expect(reader().read()).toEqual({ total: 4, waiting: [{ id: 1, source: 'claude', name: '工作 1' }], answered: [] });
});

it('回覆之後就不在名單裡', () => {
  const sessions = reader();
  write(1, asking);
  expect(sessions.read().waiting).toHaveLength(1);
  write(1, { status: 'busy' });
  expect(sessions.read().waiting).toHaveLength(0);
});

it('程式已經結束的不算，檔案可能還留著', () => {
  write(1, asking);
  write(2, asking);
  expect(reader((pid) => pid === 2).read()).toEqual({ total: 1, waiting: [{ id: 2, source: 'claude', name: '工作 2' }], answered: [] });
});

it('讀到寫一半的檔案時，沿用上次的內容', () => {
  const sessions = reader();
  write(1, asking);
  sessions.read();
  writeFileSync(path.join(folder, '1.json'), '{"pid":1,"sta');
  expect(sessions.read().waiting).toHaveLength(1);
  rmSync(path.join(folder, '1.json'));
  expect(sessions.read()).toEqual({ total: 0, waiting: [], answered: [] });
});

it('沒有名稱時用資料夾的名稱；不認得的內容略過', () => {
  write(1, { ...asking, name: undefined });
  write(2, { status: undefined });
  writeFileSync(path.join(folder, '3.json'), 'null');
  writeFileSync(path.join(folder, '4.key'), 'x');
  expect(reader().read()).toEqual({ total: 1, waiting: [{ id: 1, source: 'claude', name: 'web' }], answered: [] });
});

it('還沒用過 Claude Code 時是空的', () => {
  expect(new SessionReader(path.join(folder, '沒有這裡')).read()).toEqual({ total: 0, waiting: [], answered: [] });
});

it('分得出程式還在不在', () => {
  write(process.pid, asking);
  expect(new SessionReader(folder).read().total).toBe(1);
});

describe('是允許還是拒絕', () => {
  const REFUSAL = { type: 'user', toolDenialKind: 'user-rejected' };
  /** 寫進對話紀錄；where 是專案資料夾底下的檔案。 */
  const record = (where: string, ...rows: (object | string)[]) => {
    const file = path.join(home, 'projects', 'C--work-web', where);
    mkdirSync(path.dirname(file), { recursive: true });
    appendFileSync(file, rows.map((row) => (typeof row === 'string' ? row : `${JSON.stringify(row)}\n`)).join(''));
  };
  const answered = (sessions: SessionReader, times: number) => Array.from({ length: times }, () => sessions.read().answered);
  /** 開始等授權，看過一次，再回覆。 */
  const askThenAnswer = (sessions: SessionReader) => {
    write(1, { ...asking, sessionId: 'aaa-1' });
    expect(sessions.read().answered).toEqual([]);
    write(1, { status: 'busy', sessionId: 'aaa-1' });
  };

  it('回覆後紀錄裡有拒絕，就是拒絕；只說一次', () => {
    const sessions = reader();
    record('aaa-1.jsonl', { type: 'user' });
    askThenAnswer(sessions);
    record('aaa-1.jsonl', { type: 'assistant' }, REFUSAL, { type: 'user' });
    expect(answered(sessions, 3)).toEqual([[{ id: 1, refused: true }], [], []]);
  });

  it('紀錄會晚一點才寫，而且可能剛好寫到一半', () => {
    const sessions = reader();
    askThenAnswer(sessions);
    expect(sessions.read().answered).toEqual([]);
    const line = JSON.stringify(REFUSAL);
    record('aaa-1.jsonl', line.slice(0, -5));
    expect(sessions.read().answered).toEqual([]);
    record('aaa-1.jsonl', `${line.slice(-5)}\n`);
    expect(sessions.read().answered).toEqual([{ id: 1, refused: true }]);
  });

  it('一直沒有拒絕就是允許；以前的拒絕、對話裡提到的都不算', () => {
    const sessions = reader();
    record('aaa-1.jsonl', REFUSAL);
    askThenAnswer(sessions);
    record('aaa-1.jsonl', { type: 'assistant', text: JSON.stringify(REFUSAL) }, { type: 'user', toolDenialKind: 'permission-rule' });
    record('bbb-2.jsonl', REFUSAL); // 別的 session
    expect(answered(sessions, 4)).toEqual([[], [], [{ id: 1, refused: false }], []]);
  });

  it('子代理要授權時，拒絕記在子代理的紀錄裡', () => {
    const sessions = reader();
    record('aaa-1.jsonl', { type: 'user' });
    askThenAnswer(sessions);
    record('aaa-1/subagents/agent-x.jsonl', REFUSAL);
    expect(sessions.read().answered).toEqual([{ id: 1, refused: true }]);
  });

  it('沒有對話紀錄，或名稱奇怪時，當作允許', () => {
    const sessions = reader();
    write(1, { ...asking, sessionId: '../../x' });
    write(2, asking);
    sessions.read();
    write(1, { status: 'busy' });
    write(2, { status: 'busy' });
    expect(answered(sessions, 3).at(-1)).toEqual([{ id: 1, refused: false }, { id: 2, refused: false }]);
  });
});
