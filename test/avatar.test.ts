import { PerspectiveCamera } from 'three';
import { expect, it } from 'vitest';
import { Avatar } from '../src/avatar/avatar';
import { buildPlaceholderVrm } from '../src/avatar/placeholderVrm';
import type { Rig } from '../src/avatar/rig';
import { vrmFactory } from '../src/avatar/vrmRig';

const camera = new PerspectiveCamera();
camera.position.set(1, 1.5, 4);

/** 演 seconds 秒，每一格都看一次。 */
function play(avatar: Avatar, seconds: number, look: (rig: Rig) => void): void {
  for (let step = 0; step < seconds * 30; step++) {
    avatar.update(1 / 30, camera);
    avatar.rig.root.updateMatrixWorld(true);
    look(avatar.rig);
  }
}

it('坐在椅子上舉起右手揮，左手留在桌面附近，腳踩在地上', async () => {
  const avatar = new Avatar(await vrmFactory(buildPlaceholderVrm())());
  const { deskHeight, seatTop, labelHeight } = avatar.proportions;
  const standingFoot = avatar.rig.positionOf('leftFoot').y;
  const waved: number[] = [];
  play(avatar, 2, (rig) => {
    waved.push(rig.positionOf('rightHand').x);
    expect(rig.positionOf('rightHand').y).toBeGreaterThan(rig.positionOf('rightUpperArm').y);
    expect(Math.abs(rig.positionOf('leftHand').y - deskHeight)).toBeLessThan(0.12);
    expect(rig.positionOf('leftFoot').y).toBeCloseTo(standingFoot, 2);
    expect(rig.positionOf('leftUpperLeg').y).toBeGreaterThan(seatTop);
  });
  expect(Math.max(...waved) - Math.min(...waved)).toBeGreaterThan(0.03); // 真的有在揮
  expect(avatar.labelHeight).toBeCloseTo(labelHeight);
  avatar.dispose();
});

it('全部離開後，再出現一次也正常', async () => {
  const model = vrmFactory(buildPlaceholderVrm());
  new Avatar(await model()).dispose();
  const again = new Avatar(await model());
  play(again, 0.1, (rig) => expect(rig.has('head')).toBe(true));
  again.dispose();
});
