import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it, vi } from 'vitest';
import { Containers, type Docker } from '../electron/containers';
import { SessionReader } from '../electron/sessions';

const asking = { status: 'waiting', waitingFor: 'permission prompt' };
/** 容器裡的程式印出來的一行：編號、真正的啟動時間、狀態檔的內容。 */
const line = (pid: number, fields: object, start = 100) => `${pid} ${start} ${JSON.stringify({ pid, procStart: '100', sessionId: `s${pid}`, cwd: '/app', ...fields })}\n`;

/** 假的 Docker；running 是執行中的容器和裡面有沒有 Claude。 */
function start(running: Record<string, boolean>) {
  const streams = new Map<string, { say: (text: string) => void; end: (problem?: string) => void }>();
  const docker: Docker = {
    list: vi.fn(async () => Object.keys(running).map((name) => ({ id: `id-${name}`, name }))),
    hasClaude: vi.fn(async (id) => running[id.slice(3)]!),
    watch: vi.fn((id, say, end) => void streams.set(id.slice(3), { say, end })),
  };
  const warn = vi.fn();
  return { containers: new Containers(docker, warn), docker, streams, running, warn };
}

it('容器裡有人等授權時看得到，名稱是容器的名稱；回覆後就不在等', async () => {
  const { containers, streams } = start({ 大小姐: true });
  await containers.scan();
  streams.get('大小姐')!.say(`${line(67, asking)}.\n`);
  expect(containers.sessions()).toMatchObject([{ source: 'claude', name: '🐳 大小姐', transcript: 's67', needsPermission: true }]);
  streams.get('大小姐')!.say(`${line(67, { status: 'busy' })}.\n`);
  expect(containers.sessions()).toMatchObject([{ needsPermission: false }]);
});

it('舊檔案的編號被別的程式用走時不算；啟動時間對不上就是舊的', async () => {
  const { containers, streams } = start({ a: true });
  await containers.scan();
  streams.get('a')!.say(`${line(61, asking, 999)}${line(62, { ...asking, procStart: undefined })}${line(67, asking)}.\n`);
  expect(containers.sessions().map(({ transcript }) => transcript)).toEqual(['s67']);
});

it('內容分成好幾段送來也讀得懂；寫到一半的檔案沿用上次的', async () => {
  const { containers, streams } = start({ a: true });
  await containers.scan();
  const { say } = streams.get('a')!;
  const text = `${line(67, asking)}.\n`;
  say(text.slice(0, 20));
  expect(containers.sessions()).toEqual([]);
  say(text.slice(20));
  expect(containers.sessions()).toHaveLength(1);
  say('67 100 {"pid":67,"sta\n.\n');
  expect(containers.sessions()).toMatchObject([{ needsPermission: true }]);
  say('.\n');
  expect(containers.sessions()).toEqual([]);
});

it('不同容器、主機上的編號一樣時也分得開，而且同一個 session 的編號不會變', async () => {
  const { containers, streams } = start({ a: true, b: true });
  await containers.scan();
  for (const name of ['a', 'b']) streams.get(name)!.say(`${line(67, asking)}.\n`);
  const ids = containers.sessions().map(({ id }) => id);
  expect(new Set(ids).size).toBe(2);
  expect(ids.every((id) => id < 0)).toBe(true); // 主機的都是正的
  streams.get('a')!.say(`${line(67, { ...asking, updatedAt: 2 })}.\n`);
  expect(containers.sessions().map(({ id }) => id)).toEqual(ids);
});

it('只進有 Claude 的容器，已經在看的不會再看一次；後來才打開 Claude 的也會發現', async () => {
  const { containers, docker, running } = start({ db: false, a: true });
  await containers.scan();
  await containers.scan();
  expect(docker.watch).toHaveBeenCalledTimes(1);
  running['db'] = true;
  await containers.scan();
  expect(docker.watch).toHaveBeenCalledTimes(2);
});

it('容器停了，裡面的人就離開；重新打開後再接上', async () => {
  const { containers, docker, streams } = start({ a: true });
  await containers.scan();
  streams.get('a')!.say(`${line(67, asking)}.\n`);
  streams.get('a')!.end();
  expect(containers.sessions()).toEqual([]);
  await containers.scan();
  expect(docker.watch).toHaveBeenCalledTimes(2);
});

it('Docker 出問題時不影響其他功能，同樣的問題只說一次', async () => {
  const { containers, docker, warn } = start({ a: true });
  vi.mocked(docker.list).mockRejectedValue(new Error('壞了'));
  await containers.scan();
  await containers.scan();
  expect(containers.sessions()).toEqual([]);
  expect(warn).toHaveBeenCalledTimes(1);
});

it('和主機上的 session 合在一起；拒絕時從掛在主機上的對話紀錄看得出來', () => {
  const home = mkdtempSync(path.join(tmpdir(), 'vrm-permission-containers-'));
  try {
    const project = path.join(home, 'projects', 'docker-🐳大小姐');
    mkdirSync(path.join(home, 'sessions'));
    mkdirSync(project, { recursive: true });
    writeFileSync(path.join(home, 'sessions', '67.json'), JSON.stringify({ pid: 67, name: '主機', ...asking }));
    const log = path.join(project, 's67.jsonl');
    writeFileSync(log, '');
    let needsPermission = true;
    const reader = new SessionReader(path.join(home, 'sessions'), () => true, () => [{ id: -1, source: 'claude', name: '🐳 大小姐', transcript: 's67', needsPermission }]);
    expect(reader.read()).toMatchObject({ total: 2, waiting: [{ id: 67 }, { id: -1, name: '🐳 大小姐' }] });
    needsPermission = false;
    writeFileSync(log, `${JSON.stringify({ toolDenialKind: 'user-rejected' })}\n`);
    expect(reader.read().answered).toEqual([{ id: -1, refused: true }]);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
