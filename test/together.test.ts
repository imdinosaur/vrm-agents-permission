import { PerspectiveCamera } from 'three';
import { expect, it } from 'vitest';
import { Avatar } from '../src/avatar/avatar';
import { ACTS, JOINT_ACTS, type JointAct, type Stage } from '../src/avatar/calling';
import { buildPlaceholderVrm } from '../src/avatar/placeholderVrm';
import { CHEER_LAG, HIT } from '../src/avatar/together';
import { vrmFactory } from '../src/avatar/vrmRig';
import { CREW, JOINT_SHOWN } from '../src/company';
import { exitsOf, framingOf } from '../src/view';

const FPS = 30;
const SCREENS = { 橫的: { width: 1920, height: 1040 }, 直的: { width: 1080, height: 1880 } };
const [chibi, normal] = await Promise.all([true, false].map(async (small) => new Avatar(await vrmFactory(buildPlaceholderVrm('1', { chibi: small }))())));
/** 混著不同身材，位置還是要對得上。 */
const PEOPLE = [chibi!, normal!, chibi!];
const CASES = Object.entries(SCREENS).flatMap(([shape, screen]) => [2, CREW].flatMap((count) => [0.3, 1].map((growth) => ({ shape, screen, count, growth }))));

/** 每個人每一格在畫面上的哪裡（像素）；tall 是畫面上的身高。 */
function perform(act: JointAct, { screen, count, growth }: (typeof CASES)[number]) {
  const crew = PEOPLE.slice(0, count).map(({ bust, rig }, index) => {
    const framing = framingOf(bust, screen, 1700, 'whole', growth, count);
    const [left, right] = exitsOf(bust, screen, framing);
    const stage: Stage = { chibi: rig.chibi, whole: true, exits: [left / bust.leg, right / bust.leg], seconds: JOINT_SHOWN, party: { index, count, tall: bust.top / bust.leg } };
    const poses = Array.from({ length: Math.floor(JOINT_SHOWN * FPS) }, (_, frame) => ACTS[act].pose(frame / FPS, stage));
    return { stage, poses, tall: framing.scale * bust.top, xs: poses.map(({ step }) => framing.x + step.along * bust.leg * framing.scale) };
  });
  return { crew, tall: crew[0]!.tall };
}

const at = (seconds: number) => Math.round(seconds * FPS);

it.each(JOINT_ACTS.flatMap((act) => CASES.map((one) => ({ act, ...one }))))('$act（$shape，$count 個人，大小 $growth）：不同身材一樣高，每一格都接得起來', ({ act, ...one }) => {
  const { crew, tall } = perform(act, one);
  for (const { xs, tall: own } of crew) {
    expect(own).toBeCloseTo(tall);
    // 一格最多跑身高的四分之一，不會瞬間移動
    xs.slice(1).forEach((x, frame) => expect(Math.abs(x - xs[frame]!) / tall, `第 ${frame} 格`).toBeLessThan(0.25));
  }
});

it.each(CASES)('齊舞和波浪舞（$shape，$count 個人，大小 $growth）：從右排到左，不重疊，都在畫面裡', (one) => {
  for (const act of ['chorus', 'cheering'] as const) {
    const { crew, tall } = perform(act, one);
    crew[0]!.xs.forEach((_, frame) => {
      const places = crew.map(({ xs }) => xs[frame]!);
      places.slice(1).forEach((x, index) => expect((places[index]! - x) / tall).toBeGreaterThan(0.6));
      expect(Math.min(...places)).toBeGreaterThan(tall * 0.2);
      expect(Math.max(...places)).toBeLessThan(one.screen.width - tall * 0.2);
    });
  }
});

it('齊舞左右對稱', () => {
  for (const one of CASES) {
    const { crew } = perform('chorus', one);
    const [first, last] = [crew[0]!, crew.at(-1)!];
    first.xs.forEach((x, frame) => expect(x + last.xs[frame]!).toBeCloseTo(one.screen.width));
  }
  const { crew: [right, left] } = perform('chorus', CASES[0]!);
  const [x, y, z] = right!.poses[20]!.bones.leftUpperLeg!;
  expect(left!.poses[20]!.bones.rightUpperLeg).toEqual([x, -y, -z]);
});

it.each(CASES)('你追我跑（$shape，$count 個人，大小 $growth）：從右邊外面進來，後面的一直追在後面', (one) => {
  const { crew, tall } = perform('chasing', one);
  for (const { xs } of crew) expect(xs[0]).toBeGreaterThan(one.screen.width);
  crew.slice(1).forEach(({ xs }, index) => {
    xs.forEach((x, frame) => expect(x).toBeGreaterThanOrEqual(crew[index]!.xs[frame]! - 0.01));
    const running = at(2);
    expect((xs[running]! - crew[index]!.xs[running]!) / tall).toBeCloseTo(0.7); // 不同身材也追得一樣緊
  });
  if (one.growth === 1) expect(crew[0]!.xs.at(-1)).toBeLessThan(0); // 佔滿螢幕時跑得完
});

it.each(CASES)('撞成一團（$shape，$count 個人，大小 $growth）：同一刻撞到，之後彈開', (one) => {
  const { crew, tall } = perform('colliding', one);
  const gap = (frame: number) => (crew[0]!.xs[frame]! - crew.at(-1)!.xs[frame]!) / tall;
  const gaps = crew[0]!.xs.map((_, frame) => gap(frame));
  const closest = gaps.indexOf(Math.min(...gaps));
  expect(Math.abs(closest - HIT * FPS)).toBeLessThanOrEqual(1);
  expect(gap(at(0.3))).toBeGreaterThan(gaps[closest]! + 1);
  expect(gaps.at(-1)).toBeGreaterThan(gaps[closest]! + 0.3);
  expect((crew[0]!.xs[closest]! + crew.at(-1)!.xs[closest]!) / 2).toBeCloseTo(one.screen.width / 2, -1); // 撞在正中間
  if (one.count === 3) expect(new Set(crew[1]!.xs).size).toBe(1); // 中間的人站著
});

it('波浪舞一個接一個跳起來', () => {
  const { crew } = perform('cheering', CASES.at(-1)!);
  const peaks = crew.map(({ poses }) => {
    const lifts = poses.slice(at(0.7), at(1.85)).map(({ lift }) => lift);
    return lifts.indexOf(Math.max(...lifts)) / FPS;
  });
  peaks.slice(1).forEach((peak, index) => expect(peak - peaks[index]!).toBeCloseTo(CHEER_LAG, 1));
});

it('每個人都有聲音，但一起演時加起來不會太吵', () => {
  for (const act of JOINT_ACTS) {
    for (const count of [2, CREW]) {
      const { crew } = perform(act, { ...CASES[0]!, count, growth: 1 });
      const beats = crew.flatMap(({ stage }) => {
        const { period, beats: own } = ACTS[act].noise!(stage);
        for (const { at: when } of own) expect(when).toBeLessThan(Math.min(period, JOINT_SHOWN));
        return own.length * (period === Infinity ? 1 : JOINT_SHOWN / period);
      });
      const total = beats.reduce((sum, own) => sum + own, 0);
      expect(total, act).toBeGreaterThan(3);
      expect(total, act).toBeLessThan(25);
    }
  }
});

it.each(JOINT_ACTS)('%s：頭不會一下子甩到另一邊', async (act) => {
  for (const chibiBody of [true, false]) {
    for (const index of [0, 1, 2]) {
      const avatar = new Avatar(await vrmFactory(buildPlaceholderVrm('1', { chibi: chibiBody }))());
      const camera = new PerspectiveCamera();
      const { bust, rig } = avatar;
      const stage: Stage = { chibi: rig.chibi, whole: true, exits: [-10, 10], seconds: JOINT_SHOWN, party: { index, count: 3, tall: bust.top / bust.leg } };
      let before = null;
      for (let time = 0; time < JOINT_SHOWN; time += 1 / 60) {
        const pose = ACTS[act].pose(time, stage);
        camera.position.set(pose.step.along * bust.leg, 1, 4);
        camera.updateMatrixWorld();
        avatar.update(1 / 60, camera, pose, 0);
        rig.root.updateMatrixWorld(true);
        const head = rig.turnOf('head').clone();
        const hit = act === 'colliding' && Math.abs(time - HIT) < 1 / 60 + 1e-6; // 撞到的那一刻本來就會震一下
        if (before && !hit) expect(head.angleTo(before), `第 ${time.toFixed(2)} 秒`).toBeLessThan(0.35);
        before = head;
      }
    }
  }
});
