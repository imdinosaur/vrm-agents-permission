import { expect, it } from 'vitest';
import { JOINT_ACTS } from '../src/avatar/calling';
import { Company, CREW, JOINT_SHOWN, LEAD } from '../src/company';
import { type Mood, Patience, PATIENCE, PEEKING, STONE_TURN, TURN } from '../src/patience';

const turnOf = (turn: number): Mood => ({ act: 'hopping', whole: false, growth: 0.5, turn });
const always = () => new Company(1);

it('抽中時大家演同一個動作，各有自己的編號，都到等最久的那個的螢幕', () => {
  const parts = always().cast(turnOf(3), ['a', 'b']);
  expect([...parts.keys()]).toEqual(['a', 'b']);
  const [first, second] = [...parts.values()];
  expect(JOINT_ACTS).toContain(first!.act);
  expect(first).toMatchObject({ whole: true, growth: 0.5, turn: 3, party: { index: 0, count: 2, host: 'a' } });
  expect(second).toEqual({ ...first, party: { index: 1, count: 2, host: 'a' } });
});

it('最多三個一起演，再多的人繼續探頭', () => {
  expect([...always().cast(turnOf(1), ['a', 'b', 'c', 'd']).keys()]).toEqual(['a', 'b', 'c'].slice(0, CREW));
});

it('只有一個人、還在探頭、已經變成石頭時不會一起演', () => {
  expect(always().cast(turnOf(1), ['a']).size).toBe(0);
  expect(always().cast(PEEKING, ['a', 'b']).size).toBe(0);
  expect(always().cast(turnOf(STONE_TURN), ['a', 'b']).size).toBe(0);
});

it('每次出現只抽一次；中途有人來或離開，這一次的安排都不變', () => {
  const company = always();
  const parts = company.cast(turnOf(1), ['a', 'b']);
  expect(company.cast(turnOf(1), ['a', 'b', 'c'])).toBe(parts);
  expect(company.cast(turnOf(1), ['b'])).toBe(parts);
  expect(company.cast(turnOf(2), ['a', 'b', 'c']).size).toBe(3);
});

it('照機率抽，沒抽中就各自演；連續抽中時動作不重複，每種都會出現', () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const company = new Company(0.3, random);
  const acts = Array.from({ length: 2000 }, (_, index) => company.cast(turnOf((index % 39) + 1), ['a', 'b']).get('a')?.act);
  const drawn = acts.filter((act) => act !== undefined);
  expect(drawn.length / acts.length).toBeGreaterThan(0.25);
  expect(drawn.length / acts.length).toBeLessThan(0.35);
  drawn.slice(1).forEach((act, index) => expect(act).not.toBe(drawn[index]));
  expect(new Set(drawn)).toEqual(new Set(JOINT_ACTS));
});

it('時鐘從輪到這一次開始算，剛好在縮下去之前演完', () => {
  const patience = new Patience();
  expect(patience.since).toBe(0);
  patience.update(PATIENCE + TURN * 2 + 1);
  expect(patience.mood.turn).toBe(3);
  expect(patience.since).toBeCloseTo(1);
  expect(LEAD + JOINT_SHOWN).toBe(TURN);
});
