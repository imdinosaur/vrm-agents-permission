import { expect, it } from 'vitest';
import { Entrance } from '../src/entrance';
import { type Mood, PEEKING } from '../src/patience';

const FIRST: Mood = { act: 'hopping', whole: false, growth: 0.2, turn: 1 };
const SECOND: Mood = { act: 'swaying', whole: true, growth: 0.4, turn: 2 };

function start() {
  /** 每次改變視窗大小時，角色露出多少。 */
  const resizes: { big: boolean; rise: number }[] = [];
  let finish = () => {};
  const entrance: Entrance = new Entrance(0, (big) => {
    resizes.push({ big, rise: entrance.rise });
    return new Promise((resolve) => (finish = resolve));
  });
  /** 演 seconds 秒，回傳每一格露出多少。 */
  const run = (mood: Mood, seconds: number) =>
    Array.from({ length: Math.round(seconds * 30) }, () => {
      entrance.update(1 / 30, mood);
      return entrance.rise;
    });
  /** 視窗改好大小了，等後面接著的事都做完。 */
  const resized = () => {
    finish();
    return new Promise((resolve) => setTimeout(resolve));
  };
  return { entrance, resizes, run, resized };
}

it('從看不見的地方冒出來', () => {
  const { entrance, run } = start();
  expect(entrance.rise).toBe(0);
  run(PEEKING, 1);
  expect(entrance.rise).toBeCloseTo(1);
  expect(entrance.leaving).toBe(false);
});

it('要變大時先縮下去，看不見了才換視窗，換好了才用新的動作冒出來', async () => {
  const { entrance, resizes, run, resized } = start();
  run(PEEKING, 1);
  run(FIRST, 1.5);
  expect(resizes).toEqual([{ big: true, rise: 0 }]); // 只要求一次
  expect(entrance).toMatchObject({ mood: PEEKING, rise: 0, big: false, leaving: true });
  await resized();
  expect(entrance).toMatchObject({ mood: FIRST, big: true, seconds: 0, rise: 0 });
  run(FIRST, 1);
  expect(entrance.rise).toBeCloseTo(1);
});

it('每換一次都縮到看不見、停一下，再冒出來；都是大視窗時不用改大小', async () => {
  const { entrance, resizes, run, resized } = start();
  run(FIRST, 0.5);
  await resized();
  run(FIRST, 1);
  const rises = run(SECOND, 2);
  const hidden = rises.filter((rise) => rise === 0).length / 30;
  expect(hidden).toBeGreaterThan(0.3);
  expect(hidden).toBeLessThan(0.6);
  expect(rises.at(-1)).toBeCloseTo(1);
  expect(entrance.mood).toEqual(SECOND);
  expect(resizes).toHaveLength(1);
});

it('縮下去的途中，動作和大小都還是原本的', async () => {
  const { entrance, run, resized } = start();
  run(FIRST, 0.5);
  await resized();
  run(FIRST, 1);
  run(SECOND, 0.2);
  expect(entrance).toMatchObject({ mood: FIRST, leaving: true });
  expect(entrance.rise).toBeGreaterThan(0);
});

it('一起演的動作照共用的時鐘走，視窗慢一點才換好也一樣；要縮下去時接著演完', async () => {
  const JOINT: Mood = { ...SECOND, act: 'chorus', party: { index: 1, count: 2, host: 'a' } };
  const { entrance, run, resized } = start();
  run(PEEKING, 1);
  run(JOINT, 1);
  await resized();
  entrance.update(1 / 30, JOINT, -0.2); // 比大家早換好
  expect(entrance.seconds).toBe(0);
  entrance.update(1 / 30, JOINT, 0.8);
  expect(entrance.seconds).toBe(0.8);
  entrance.update(0.1, PEEKING, 0);
  expect(entrance).toMatchObject({ mood: JOINT, leaving: true });
  expect(entrance.seconds).toBeCloseTo(0.9);
});
