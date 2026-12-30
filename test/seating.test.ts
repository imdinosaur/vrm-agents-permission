import { expect, it } from 'vitest';
import { MAX_SEATS, seatWaiting, type Seating } from '../src/seating';

const session = (id: number, name = `工作 ${id}`) => ({ id, source: 'claude' as const, name });
const ids = (seating: Seating) => Object.fromEntries([...seating].map(([slot, { id }]) => [slot, id]));

it('沒有人等授權時，桌面上沒有角色', () => {
  expect(seatWaiting(new Map(), []).size).toBe(0);
  expect(seatWaiting(new Map([[0, session(1)]]), []).size).toBe(0);
});

it('還在等的不換位子，空出來的給新來的', () => {
  const first = seatWaiting(new Map(), [session(1), session(2), session(3)]);
  expect(ids(first)).toEqual({ 0: 1, 1: 2, 2: 3 });
  expect(ids(seatWaiting(first, [session(3), session(1), session(4)]))).toEqual({ 0: 1, 1: 4, 2: 3 });
});

it('名稱改了就用新的', () => {
  const first = seatWaiting(new Map(), [session(1)]);
  expect(seatWaiting(first, [session(1, '新名稱')]).get(0)?.name).toBe('新名稱');
});

it('坐滿時後來的先等，有人離開才坐下', () => {
  const all = Array.from({ length: MAX_SEATS + 1 }, (_, id) => session(id));
  const full = seatWaiting(new Map(), all);
  expect(full.size).toBe(MAX_SEATS);
  expect(Object.values(ids(full))).not.toContain(MAX_SEATS);
  expect(seatWaiting(full, all.slice(1)).get(0)?.id).toBe(MAX_SEATS);
});
