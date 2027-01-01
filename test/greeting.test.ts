import { expect, it } from 'vitest';
import { DUCK, Entrance } from '../src/entrance';
import { Greeting, GREETING } from '../src/greeting';
import type { Mood } from '../src/patience';

const STEP = 1 / 30;

/** 用真的進出場演；只有視窗和模型是假的。 */
function start() {
  const entrance = new Entrance(0, () => Promise.reject(new Error('打招呼時不該改變視窗大小')));
  const seat = {
    visible: true,
    closed: false,
    left: 0,
    get ducked() {
      return entrance.ducked;
    },
    update(delta: number, mood: Mood | null) {
      if (seat.visible) entrance.update(delta, mood);
      return null;
    },
    leave() {
      seat.left++;
    },
  };
  const greeting = new Greeting(seat);
  /** 演 seconds 秒，演完就停；回傳還在不在。 */
  const run = (seconds: number) => {
    for (let time = 0; time < seconds; time += STEP) if (!greeting.update(STEP)) return false;
    return true;
  };
  return { entrance, seat, run };
}

it('冒出來打招呼，時間到了就縮下去，看不見了才關掉視窗', () => {
  const { entrance, seat, run } = start();
  expect(run(GREETING - 0.1)).toBe(true);
  expect(entrance.rise).toBeCloseTo(1);
  expect(run(DUCK / 2 + 0.1)).toBe(true);
  expect(entrance.leaving).toBe(true);
  expect(seat.left).toBe(0);
  expect(run(1)).toBe(false);
  expect(entrance.rise).toBe(0);
  expect(seat.left).toBe(1);
});

it('模型還沒載入好時不算時間，出現之後才完整打一次招呼', () => {
  const { entrance, seat, run } = start();
  seat.visible = false;
  expect(run(GREETING * 2)).toBe(true);
  seat.visible = true;
  expect(run(GREETING - 0.1)).toBe(true);
  expect(entrance.risen).toBe(true);
});

it('視窗被別的程式關掉時就結束', () => {
  const { seat, run } = start();
  run(1);
  seat.closed = true;
  expect(run(STEP)).toBe(false);
});
