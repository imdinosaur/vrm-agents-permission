import { expect, it, vi } from 'vitest';
import { ModelPool } from '../src/avatar/modelPool';

interface Body {
  dispose: () => void;
}

/** 第一個角色做出身體，後來的直接用；和真正的載入一樣要等一下。 */
function createCast() {
  const pool = new ModelPool<Body>();
  const made: Body[] = [];
  const arrive = () =>
    pool.load(async (leave) => {
      await Promise.resolve();
      const body = pool.shared ?? pool.keep({ dispose: vi.fn() });
      if (!made.includes(body)) made.push(body);
      return { body, leave };
    });
  return { pool, made, arrive };
}

it('一起載入的角色共用同一份，最後一個離開才放掉', async () => {
  const { made, arrive } = createCast();
  const [first, second, third] = await Promise.all([arrive(), arrive(), arrive()]);
  expect(made).toHaveLength(1);

  first.leave();
  second.leave();
  second.leave(); // 同一個角色離開兩次，不能算成兩個人
  expect(made[0]!.dispose).not.toHaveBeenCalled();
  third.leave();
  expect(made[0]!.dispose).toHaveBeenCalledTimes(1);
});

it('還有人在載入時，先到的離開也不會放掉', async () => {
  const { made, arrive } = createCast();
  const first = await arrive();
  const next = arrive();
  first.leave();
  expect((await next).body).toBe(first.body);
  expect(made[0]!.dispose).not.toHaveBeenCalled();
});

it('全部離開後再來，會重新做一份', async () => {
  const { made, arrive } = createCast();
  (await arrive()).leave();
  await arrive();
  expect(made).toHaveLength(2);
});

it('有人載入失敗，後面排隊的照常載入，也不會讓東西一直放不掉', async () => {
  const { pool, made, arrive } = createCast();
  const broken = pool.load(async () => {
    throw new Error('檔案損壞');
  });
  const next = arrive();
  await expect(broken).rejects.toThrow('檔案損壞');
  (await next).leave();
  expect(made[0]!.dispose).toHaveBeenCalledTimes(1);
});
