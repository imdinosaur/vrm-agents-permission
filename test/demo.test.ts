import { expect, it } from 'vitest';
import { DemoSessions } from '../electron/demo';
import { SOURCES } from '../shared/windows';

it('觸發一次就多一個在等，每種程式輪流；編號不重複，回覆時等最久的先離開', () => {
  const demo = new DemoSessions();
  expect(demo.read()).toEqual({ total: 0, waiting: [] });
  for (let time = 0; time < 4; time++) demo.ask();
  expect(demo.read().waiting.map(({ source }) => source)).toEqual([...SOURCES, SOURCES[0]]);
  demo.answer();
  demo.ask();
  expect(demo.read().waiting.map(({ id }) => id)).toEqual([2, 3, 4, 5]);
});

it('沒有人在等時回覆也沒關係', () => {
  const demo = new DemoSessions();
  demo.answer();
  expect(demo.read().total).toBe(0);
});
