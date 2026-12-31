import { Quaternion } from 'three';
import { expect, it } from 'vitest';
import type { Stage } from '../src/avatar/calling';
import { type Clip, momentOf, secondsOf } from '../src/avatar/clip';
import dance from '../src/avatar/clips/dance.json';
import frolic from '../src/avatar/clips/frolic.json';
import hammer from '../src/avatar/clips/hammer.json';
import leap from '../src/avatar/clips/leap.json';
import rage from '../src/avatar/clips/rage.json';
import run from '../src/avatar/clips/run.json';
import { dancing, dashing, scrambling } from '../src/avatar/moving';

const FPS = 60;
const STAGES: Record<string, Stage> = {
  'Q 版、小': { chibi: true, whole: true, exits: [-20, 8], seconds: 3.35 },
  'Q 版、佔滿螢幕': { chibi: true, whole: true, exits: [-6, 6], seconds: 3.35 },
  '一般、小': { chibi: false, whole: true, exits: [-10, 4], seconds: 3.35 },
  '一般、窄到不能跳': { chibi: false, whole: true, exits: [-2.5, 2.5], seconds: 3.35 },
};

/** 一次出現從頭到尾的每一格。 */
const frames = (stage: Stage) => Array.from({ length: Math.round(stage.seconds * FPS) }, (_, frame) => dashing.pose(frame / FPS, stage));
const turnOf = (values: readonly number[]) => new Quaternion().fromArray(values).normalize();

it.each(Object.entries(STAGES))('亂跑（%s）：從畫面外衝進來，穿過整個畫面，結束時人在畫面外', (_, stage) => {
  const [left, right] = stage.exits;
  const along = frames(stage).map(({ step }) => step.along);
  expect(along[0]).toBeCloseTo(right);
  expect(Math.min(...along)).toBeLessThan(left + 0.3);
  expect(Math.min(...along)).toBeGreaterThanOrEqual(left - 0.01);
  expect(Math.max(...along)).toBeLessThanOrEqual(right + 0.01);
  expect(Math.min(along.at(-1)! - left, right - along.at(-1)!)).toBeLessThan(0.3);
  for (let frame = 1; frame < along.length; frame++) expect(Math.abs(along[frame]! - along[frame - 1]!)).toBeLessThan(0.25); // 沒有瞬間移動
});

it.each(Object.entries(STAGES))('亂跑（%s）：面向跑的方向，只在畫面外折返', (_, stage) => {
  const [left, right] = stage.exits;
  const steps = frames(stage).map(({ step }) => step);
  steps.slice(1).forEach(({ along, turn }, index) => {
    const before = steps[index]!;
    if (turn === before.turn) expect(Math.sign(along - before.along)).toBe(Math.sign(turn));
    else expect(Math.min(along - left, right - along)).toBeLessThan(0.3);
  });
});

it('跑步的循環頭尾接得起來，跳起來時離地、落地後接回跑步也不會抖一下', () => {
  for (const [bone, values] of Object.entries(run.bones)) expect(turnOf(values.slice(0, 4)).angleTo(turnOf(values.slice(-4))), bone).toBeLessThan(0.01);
  const poses = frames(STAGES['Q 版、小']!);
  expect(Math.max(...poses.map(({ step }) => step.up))).toBeGreaterThan(0.3);
  poses.slice(1).forEach(({ step }, index) => expect(Math.abs(step.up - poses[index]!.step.up)).toBeLessThan(0.12));
});

it('每次出現都有腳步聲，跳的時候喊一聲', () => {
  const { beats, period } = dashing.noise!(STAGES['Q 版、小']!);
  expect(beats.filter(({ sound }) => sound === 'shout')).toHaveLength(1);
  expect(beats.filter(({ sound }) => sound === 'step').length).toBeGreaterThan(4);
  for (const { at } of beats) expect(at).toBeLessThan(period);
  expect(dashing.noise!(STAGES['一般、窄到不能跳']!).beats.every(({ sound }) => sound === 'step')).toBe(true);
});

it.each(Object.entries(STAGES))('慌張亂竄（%s）：一直在畫面裡來回跑，沒有瞬間移動', (_, stage) => {
  const along = Array.from({ length: Math.round(stage.seconds * FPS) }, (_, frame) => scrambling.pose(frame / FPS, stage).step.along);
  expect(Math.max(...along)).toBeLessThan(stage.exits[1]);
  expect(Math.min(...along)).toBeGreaterThan(stage.exits[0]);
  expect(Math.max(...along) - Math.min(...along)).toBeGreaterThan(1);
  const turns = along.slice(2).filter((x, index) => (along[index + 1]! - along[index]!) * (x - along[index + 1]!) < 0);
  expect(turns.length).toBeGreaterThanOrEqual(2);
  along.slice(1).forEach((x, index) => expect(Math.abs(x - along[index]!)).toBeLessThan(0.35));
});

it('跳舞的片段夠長，演完一次出現不會停住', () => {
  const stage = STAGES['Q 版、小']!;
  const along = [2.9, 3.1, 3.3].map((seconds) => dancing.pose(seconds, stage).step.along);
  expect(new Set(along).size).toBe(3);
});

it.each(Object.entries({ run, leap, dance, frolic, rage, hammer } as Record<string, Clip>))('%s 的每個數列一樣長，超出頭尾時停在頭尾', (_, clip) => {
  expect(clip.along).toHaveLength(clip.up.length);
  for (const values of Object.values(clip.bones)) expect(values).toHaveLength(clip.up.length * 4);
  expect(momentOf(clip, 99)).toEqual(momentOf(clip, secondsOf(clip)));
  expect(momentOf(clip, -1)).toEqual(momentOf(clip, 0));
});
