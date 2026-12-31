import { PerspectiveCamera, Quaternion, Scene, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { Avatar } from '../src/avatar/avatar';
import { ACTS, type Stage } from '../src/avatar/calling';
import { Hammer } from '../src/avatar/hammer';
import { buildPlaceholderVrm } from '../src/avatar/placeholderVrm';
import { vrmFactory } from '../src/avatar/vrmRig';
import { aim, framingOf, pixelOf, type Shot } from '../src/view';

const FRAME = 1 / 30;
const SCREEN = { width: 1920, height: 1040 };
const BODIES = [
  { name: 'Q 版（VRM 0.x）', version: '0', chibi: true },
  { name: 'Q 版（VRM 1.0）', version: '1', chibi: true },
  { name: '一般身材（VRM 0.x）', version: '0', chibi: false },
  { name: '一般身材（VRM 1.0）', version: '1', chibi: false },
] as const;
const HITS = ACTS.hammering.noise!({} as Stage).beats.map(({ at }) => at);

async function swing({ version, chibi }: (typeof BODIES)[number], shot: Shot = 'half') {
  const avatar = new Avatar(await vrmFactory(buildPlaceholderVrm(version, { chibi }))());
  const scene = new Scene();
  scene.add(avatar.rig.root);
  const hammer = new Hammer(avatar.rig, scene);
  const camera = new PerspectiveCamera(30, 1, 0.1, 100);
  const stage: Stage = { chibi, whole: shot === 'whole', exits: [-6, 6], seconds: 3.35 };
  /** 演到第 seconds 秒，回傳槌面在世界和畫面的哪裡、朝哪裡。 */
  const at = (seconds: number) => {
    const pose = ACTS.hammering.pose(seconds, stage);
    aim(camera, SCREEN, framingOf(avatar.bust, SCREEN, SCREEN.width / 2, shot, 1), 0);
    avatar.update(FRAME, camera, pose, 0);
    scene.updateMatrixWorld(true);
    hammer.follow(true);
    const facing = new Vector3(-1, 0, 0).applyQuaternion(hammer.object.getWorldQuaternion(new Quaternion()));
    return { face: hammer.face, pixel: pixelOf(hammer.face, camera, SCREEN), facing, hand: avatar.rig.positionOf('rightHand') };
  };
  return { avatar, scene, hammer, at };
}

it('敲三下，每一下都是一聲敲裂的聲音', () => {
  expect(HITS).toHaveLength(3);
  expect(ACTS.hammering.noise!({} as Stage).beats.every(({ sound }) => sound === 'smash')).toBe(true);
});

it.each(BODIES.flatMap((body) => (['half', 'whole'] as const).map((shot) => ({ ...body, shot }))))('$name、$shot：每一下都打在畫面裡，槌面朝著你', async (body) => {
  const { at } = await swing(body, body.shot);
  for (const hit of HITS) {
    const { pixel, facing } = at(hit);
    expect(pixel.x).toBeGreaterThan(SCREEN.width * 0.08);
    expect(pixel.x).toBeLessThan(SCREEN.width * 0.92);
    expect(pixel.y).toBeGreaterThan(SCREEN.height * 0.12);
    expect(pixel.y).toBeLessThan(SCREEN.height * 0.88);
    expect(facing.z).toBeGreaterThan(0.8);
  }
});

it.each(BODIES)('$name：先往後舉，發出聲音時剛好伸到最前面', async (body) => {
  const { avatar, at } = await swing(body);
  for (const hit of HITS) {
    const struck = at(hit).face.z;
    expect(at(hit - 0.22).face.z).toBeLessThan(struck - avatar.rig.height * 0.1);
    expect(at(hit + 0.06).face.z).toBeLessThan(struck + avatar.rig.height * 0.05);
  }
});

it('只有掄槌子時看得到槌子，用完丟掉', async () => {
  const { scene, hammer } = await swing(BODIES[0]);
  expect(hammer.object.visible).toBe(false);
  hammer.follow(true);
  expect(hammer.object.visible).toBe(true);
  hammer.follow(false);
  expect(hammer.object.visible).toBe(false);
  hammer.dispose();
  expect(scene.children).not.toContain(hammer.object);
});
