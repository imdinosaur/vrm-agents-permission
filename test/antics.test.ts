import { PerspectiveCamera, Quaternion } from 'three';
import { expect, it } from 'vitest';
import { Avatar } from '../src/avatar/avatar';
import { ACTS, type Stage } from '../src/avatar/calling';
import { buildPlaceholderVrm } from '../src/avatar/placeholderVrm';
import { vrmFactory } from '../src/avatar/vrmRig';

const FRAME = 1 / 60;
const BODIES = [{ name: 'Q 版', chibi: true }, { name: '一般身材', chibi: false }];
const ANTICS = ['frolicking', 'raging', 'hammering'] as const;
const stageOf = (chibi: boolean, whole = true): Stage => ({ chibi, whole, exits: [-6, 6], seconds: 3.35 });

it.each(ANTICS.flatMap((act) => BODIES.map((body) => ({ ...body, act }))))('$act（$name）待在原地，從頭演到縮下去都在動、不會抖', async ({ act, chibi }) => {
  const avatar = new Avatar(await vrmFactory(buildPlaceholderVrm('1', { chibi }))());
  const camera = new PerspectiveCamera();
  camera.position.set(0, 1, 4);
  camera.updateMatrixWorld();
  const heads: Quaternion[] = [];
  let still = 0;
  for (let time = 0; time < 3.65; time += FRAME) {
    const pose = ACTS[act].pose(time, stageOf(chibi));
    expect(pose.step.along).toBe(0);
    avatar.update(FRAME, camera, pose, 0);
    avatar.rig.root.updateMatrixWorld(true);
    const head = avatar.rig.turnOf('head').clone();
    const moved = heads.length > 0 ? head.angleTo(heads.at(-1)!) : 0.01;
    expect(moved, `第 ${time.toFixed(2)} 秒`).toBeLessThan(0.35); // 一格不到 20 度；轉圈時頭轉得比較快，但不會一下子甩到另一邊
    still = moved < 1e-4 ? still + FRAME : 0;
    expect(still).toBeLessThan(0.3);
    heads.push(head);
  }
});

it('發瘋時邊跺腳邊轉一整圈，最後面向你', () => {
  const turn = (seconds: number) => ACTS.raging.pose(seconds, stageOf(true)).step.turn;
  expect(turn(1.5)).toBe(0);
  expect(turn(2.5)).toBeGreaterThan(1);
  expect(turn(3.3)).toBeCloseTo(Math.PI * 2);
});

it('手舞足蹈會跳起來，Q 版跳得更明顯', () => {
  const highest = (chibi: boolean) => Math.max(...Array.from({ length: 200 }, (_, frame) => frame * FRAME).map((time) => { const { lift, step } = ACTS.frolicking.pose(time, stageOf(chibi)); return lift + step.up; }));
  expect(highest(false)).toBeGreaterThan(0.1);
  expect(highest(true)).toBeGreaterThan(highest(false));
});
