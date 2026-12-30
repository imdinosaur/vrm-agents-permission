import { expect, it } from 'vitest';
import { ACTS } from '../src/avatar/calling';
import { RISE, SHOWN } from '../src/entrance';
import { TURN, TURNS } from '../src/patience';
import { ENTRIES, riseAt } from '../tools/actions/list';

const has = (act: string, shot: string) => ENTRIES.filter((entry) => entry.act === act && entry.shot === shot).length;

it('動作一覽：每個動作都有，輪流的順序裡每種樣子剛好一張', () => {
  for (const act of Object.keys(ACTS)) expect(ENTRIES.some((entry) => entry.act === act)).toBe(true);
  for (const { act, whole } of TURNS) expect(has(act, whole ? 'whole' : 'half')).toBe(1);
  expect(has('peeking', 'peek')).toBe(1);
});

it('動作一覽：冒出來、縮下去的時間和實際一樣', () => {
  const loud = ENTRIES.find(({ act }) => act === 'hopping')!;
  expect(loud.length).toBeCloseTo(TURN);
  expect(riseAt(loud, 0)).toBe(0);
  expect(riseAt(loud, RISE)).toBeCloseTo(1);
  expect(riseAt(loud, SHOWN)).toBeCloseTo(1);
  expect(riseAt(loud, TURN - 0.1)).toBe(0);
  const restored = ENTRIES.find(({ act }) => act === 'restored')!;
  expect(riseAt(restored, 0)).toBeCloseTo(1); // 本來就躺在那裡
});
