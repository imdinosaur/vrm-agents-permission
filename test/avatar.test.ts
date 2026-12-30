import { PerspectiveCamera } from 'three';
import { expect, it } from 'vitest';
import { Avatar } from '../src/avatar/avatar';
import { type ActName, ACTS, type Pose, soundBetween, type Stage } from '../src/avatar/calling';
import { buildPlaceholderVrm } from '../src/avatar/placeholderVrm';
import type { Rig } from '../src/avatar/rig';
import { vrmFactory } from '../src/avatar/vrmRig';

const camera = new PerspectiveCamera();
camera.position.set(0, 1.5, 4);
const names = Object.keys(ACTS) as ActName[];
/** 畫面往左右各是 8 個腿長，出現 3 秒。 */
const STAGE: Stage = { chibi: true, whole: true, exits: [-8, 8], seconds: 3 };

/** 演 seconds 秒，每一格都看一次。 */
function play(avatar: Avatar, act: ActName, seconds: number, look: (rig: Rig, time: number) => void, { lowered = 0, whole = false } = {}): void {
  for (let step = 0; step < seconds * 30; step++) {
    avatar.update(1 / 30, camera, ACTS[act].pose(step / 30, { ...STAGE, chibi: avatar.rig.chibi, whole }), lowered);
    avatar.rig.root.updateMatrixWorld(true);
    look(avatar.rig, step / 30);
  }
}

const reach = (values: readonly number[]) => Math.max(...values) - Math.min(...values);

it('探頭時先只露出眼睛，再冒出來舉起右手揮，左手放著', async () => {
  const avatar = new Avatar(await vrmFactory(buildPlaceholderVrm())());
  const { neck } = avatar.bust;
  const waved: number[] = [];
  play(avatar, 'peeking', 5, (rig, time) => {
    if (time < 1) expect(rig.positionOf('head').y).toBeLessThan(neck - 0.03);
    if (time < 2.3 || time > 4.3) return;
    expect(rig.positionOf('head').y).toBeGreaterThan(neck);
    expect(rig.positionOf('rightHand').y).toBeGreaterThan(rig.positionOf('leftHand').y + 0.2);
    waved.push(rig.positionOf('rightHand').x);
  });
  expect(reach(waved)).toBeGreaterThan(0.03); // 真的有在揮
  avatar.dispose();
});

it('拍螢幕時，發出聲音的那一刻手伸得最前面，左右輪流', async () => {
  const avatar = new Avatar(await vrmFactory(buildPlaceholderVrm())());
  const [first, second] = ACTS.knocking.noise!(STAGE).beats.map(({ at }) => at);
  const forward = (rig: Rig) => ({ left: rig.positionOf('leftHand').z, right: rig.positionOf('rightHand').z });
  const seen = new Map<number, { left: number; right: number }>();
  play(avatar, 'knocking', 1, (rig, time) => seen.set(Math.round(time * 30), forward(rig)));
  const at = (time: number) => seen.get(Math.round(time * 30))!;
  expect(at(first!).left).toBeGreaterThan(at(first!).right + 0.1);
  expect(at(second!).right).toBeGreaterThan(at(second!).left + 0.1);
  avatar.dispose();
});

it('躲下去時整個人一起往下，名牌要跟的頭頂也是', async () => {
  const avatar = new Avatar(await vrmFactory(buildPlaceholderVrm())());
  const { neck, top } = avatar.bust;
  play(avatar, 'knocking', 0.1, () => {}, { lowered: 0.5 });
  expect(avatar.rig.positionOf('head').y).toBeLessThan(neck - 0.4);
  expect(avatar.crown.y).toBeCloseTo(top - 0.5, 1);
  avatar.dispose();
});

it('整個人出來跳的時候，落地時腳踩在地上，跳起來時兩腳離地', async () => {
  const avatar = new Avatar(await vrmFactory(buildPlaceholderVrm())());
  const ground = avatar.rig.positionOf('leftFoot').y;
  const feet: number[] = [];
  play(avatar, 'hopping', 2.2, (rig) => feet.push(Math.min(rig.positionOf('leftFoot').y, rig.positionOf('rightFoot').y)), { whole: true });
  expect(Math.max(...feet)).toBeGreaterThan(ground + 0.1);
  expect(Math.min(...feet)).toBeCloseTo(ground, 1);
  expect(Math.min(...feet)).toBeGreaterThan(ground - 0.03); // 沒有陷進地下
  avatar.dispose();
});

it('左右搖晃時身體在動，腳踩在原地', async () => {
  const avatar = new Avatar(await vrmFactory(buildPlaceholderVrm())());
  const heads: number[] = [];
  const feet: number[] = [];
  play(avatar, 'swaying', 2.4, (rig) => {
    heads.push(rig.positionOf('head').x);
    feet.push(rig.positionOf('leftFoot').x);
  }, { whole: true });
  expect(reach(heads)).toBeGreaterThan(0.15);
  expect(reach(feet)).toBeLessThan(0.04);
  avatar.dispose();
});

it('全部離開後，再出現一次也正常', async () => {
  const model = vrmFactory(buildPlaceholderVrm());
  new Avatar(await model()).dispose();
  const again = new Avatar(await model());
  play(again, 'peeking', 0.1, (rig) => expect(rig.has('head')).toBe(true));
  again.dispose();
});

it.each([
  { chibi: true, whole: true },
  { chibi: true, whole: false },
  { chibi: false, whole: true },
  { chibi: false, whole: false },
])('每個動作用到的骨頭都一樣，換動作時才不會留著上一個的角度 %o', (body) => {
  const stage = { ...STAGE, ...body };
  // 片段裡沒有手指，脖子只有片段會動；沒寫到的由 Avatar 補上。
  const bonesOf = ({ bones }: Pose) => Object.keys(bones).filter((bone) => bone !== 'neck' && !/Proximal|Intermediate/.test(bone)).toSorted();
  const expected = bonesOf(ACTS.peeking.pose(0, stage));
  for (const name of names) for (const time of [0, 0.3, 1.5]) expect(bonesOf(ACTS[name].pose(time, stage)), name).toEqual(expected);
});

it('探頭時安靜，其他動作照著節拍發出聲音，不會漏掉或重複', () => {
  const count = (name: ActName, seconds: number) => {
    let sounds = 0;
    const frames = seconds * 30;
    for (let frame = 0; frame < frames; frame++) if (soundBetween(ACTS[name], STAGE, frame / 30, (frame + 1) / 30)) sounds++;
    return sounds;
  };
  expect(count('peeking', 30)).toBe(0);
  for (const name of names) {
    const noise = ACTS[name].noise?.(STAGE);
    if (!noise) continue;
    if (noise.period === Infinity) expect(count(name, 60), name).toBe(noise.beats.length); // 只響一次
    else expect(count(name, noise.period * 5), name).toBe(noise.beats.length * 5);
  }
});
