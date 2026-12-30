import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { SessionReader } from '../electron/sessions';

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), 'vrm-permission-sessions-'));
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const write = (pid: number, fields: object) =>
  writeFileSync(path.join(folder, `${pid}.json`), JSON.stringify({ pid, cwd: 'C:\\work\\web', name: `工作 ${pid}`, ...fields }));
const asking = { status: 'waiting', waitingFor: 'permission prompt' };
const reader = (alive: (pid: number) => boolean = () => true) => new SessionReader(folder, alive);

it('只有等授權的才算；工作中、閒著、問你問題的都不算', () => {
  write(1, asking);
  write(2, { status: 'busy' });
  write(3, { status: 'idle' });
  write(4, { status: 'waiting', waitingFor: 'input needed' });
  expect(reader().read()).toEqual({ total: 4, waiting: [{ id: 1, source: 'claude', name: '工作 1' }] });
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
  expect(reader((pid) => pid === 2).read()).toEqual({ total: 1, waiting: [{ id: 2, source: 'claude', name: '工作 2' }] });
});

it('讀到寫一半的檔案時，沿用上次的內容', () => {
  const sessions = reader();
  write(1, asking);
  sessions.read();
  writeFileSync(path.join(folder, '1.json'), '{"pid":1,"sta');
  expect(sessions.read().waiting).toHaveLength(1);
  rmSync(path.join(folder, '1.json'));
  expect(sessions.read()).toEqual({ total: 0, waiting: [] });
});

it('沒有名稱時用資料夾的名稱；不認得的內容略過', () => {
  write(1, { ...asking, name: undefined });
  write(2, { status: undefined });
  writeFileSync(path.join(folder, '3.json'), 'null');
  writeFileSync(path.join(folder, '4.key'), 'x');
  expect(reader().read()).toEqual({ total: 1, waiting: [{ id: 1, source: 'claude', name: 'web' }] });
});

it('還沒用過 Claude Code 時是空的', () => {
  expect(new SessionReader(path.join(folder, '沒有這裡')).read()).toEqual({ total: 0, waiting: [] });
});

it('分得出程式還在不在', () => {
  write(process.pid, asking);
  expect(new SessionReader(folder).read().total).toBe(1);
});
