import { expect, it } from 'vitest';
import { DemoSessions } from '../electron/demo';
import { SOURCES } from '../shared/windows';

it('觸發一次就多一個在等，每種程式輪流；編號不重複，回覆時等最久的先離開', () => {
  const demo = new DemoSessions();
  expect(demo.read()).toEqual({ total: 0, waiting: [], answered: [] });
  for (let time = 0; time < 4; time++) demo.ask();
  expect(demo.read().waiting.map(({ source }) => source)).toEqual([...SOURCES, SOURCES[0]]);
  demo.answer();
  demo.ask();
  expect(demo.read().waiting.map(({ id }) => id)).toEqual([2, 3, 4, 5]);
});

it('可以選允許或拒絕，每個回覆只說一次', () => {
  const demo = new DemoSessions();
  for (let time = 0; time < 2; time++) demo.ask();
  demo.answer();
  demo.answer(true);
  expect(demo.read().answered).toEqual([{ id: 1, refused: false }, { id: 2, refused: true }]);
  expect(demo.read().answered).toEqual([]);
});

it('沒有人在等時回覆也沒關係', () => {
  const demo = new DemoSessions();
  demo.answer();
  expect(demo.read().total).toBe(0);
});

it('補到指定的人數，已經夠了就不變', () => {
  const demo = new DemoSessions();
  demo.ask();
  demo.gather(3);
  expect(demo.read().waiting.map(({ source }) => source)).toEqual(SOURCES);
  demo.gather(2);
  expect(demo.read().total).toBe(3);
});
