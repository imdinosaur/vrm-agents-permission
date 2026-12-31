import { Mesh, PerspectiveCamera, Scene, Vector3 } from 'three';
import { beforeAll, expect, it } from 'vitest';
import { Avatar } from '../src/avatar/avatar';
import { ACTS, type ActName, type Stage } from '../src/avatar/calling';
import { Hammer } from '../src/avatar/hammer';
import { buildPlaceholderVrm, THREE_HEADS } from '../src/avatar/placeholderVrm';
import { vrmFactory } from '../src/avatar/vrmRig';
import { aim, framingOf, pixelOf, type Shot } from '../src/view';

/** 同樣是 Q 版，三頭身的頭比較小、手比較長；照二頭身的幅度做，手會擋住眼睛、槌子會超出畫面。 */
const FRAME = 1 / 30;
const SCREEN = { width: 1920, height: 1040 };
/** 方塊人的眼睛在頭骨的哪裡（公尺，放大之前）。 */
const EYES = [new Vector3(0.05, 0.1, 0.112), new Vector3(-0.05, 0.1, 0.112)];
/** 手和袖子大約多粗，以頭的高度為 1。 */
const SLEEVE = 0.09;

let avatar: Avatar;
beforeAll(async () => {
  avatar = new Avatar(await vrmFactory(buildPlaceholderVrm('1', { chibi: true, headSize: THREE_HEADS }))());
});

/** 從頭演到尾，每一格擺好姿勢和鏡頭後呼叫 look。 */
function play(act: ActName, shot: Shot, extra: Partial<Stage>, look: (camera: PerspectiveCamera, seconds: number) => void): void {
  const { bust, rig } = avatar;
  const camera = new PerspectiveCamera(30, 1, 0.1, 100);
  const stage: Stage = { chibi: rig.chibi, slender: bust.slender, whole: shot === 'whole', exits: [-4, 4], seconds: 3.35, ...extra };
  for (let seconds = 0; seconds < stage.seconds; seconds += FRAME) {
    const pose = ACTS[act].pose(seconds, stage);
    aim(camera, SCREEN, framingOf(bust, SCREEN, SCREEN.width / 2, shot, 1), pose.step.along * bust.leg);
    avatar.update(FRAME, camera, pose, 0);
    rig.root.updateMatrixWorld(true);
    look(camera, seconds);
  }
}

/** 一點離線段多遠。 */
function apart(point: Vector3, from: Vector3, to: Vector3): number {
  const along = to.clone().sub(from);
  const share = Math.min(1, Math.max(0, point.clone().sub(from).dot(along) / along.lengthSq()));
  return point.distanceTo(from.clone().addScaledVector(along, share));
}

/** 有沒有哪一隻手擋在眼睛前面。 */
function hidesEyes(camera: PerspectiveCamera): boolean {
  const { bust, rig } = avatar;
  const flat = (place: Vector3) => {
    const { x, y } = pixelOf(place, camera, SCREEN);
    return new Vector3(x, y, 0);
  };
  const head = rig.positionOf('head');
  const thick = flat(head).distanceTo(flat(head.clone().add(new Vector3(0, bust.head * SLEEVE, 0))));
  // 方塊人的頭高 0.26 公尺
  const eyes = EYES.map((eye) => eye.clone().multiplyScalar(bust.head / 0.26).applyQuaternion(rig.turnOf('head')).add(head));
  return eyes.some((eye) =>
    (['left', 'right'] as const).some((side) => {
      const [elbow, wrist] = [rig.positionOf(`${side}LowerArm`), rig.positionOf(`${side}Hand`)];
      const tip = wrist.clone().add(new Vector3(side === 'left' ? 1 : -1, 0, 0).applyQuaternion(rig.turnOf(`${side}Hand`)).multiplyScalar(elbow.distanceTo(wrist) * 0.5));
      if (Math.max(elbow.z, tip.z) < eye.z) return false; // 在頭的後面
      return Math.min(apart(flat(eye), flat(elbow), flat(wrist)), apart(flat(eye), flat(wrist), flat(tip))) < thick;
    }),
  );
}

it('三頭身也是 Q 版，頭再小一點也還是；一般身材不是', async () => {
  const chibiOf = async (options: Parameters<typeof buildPlaceholderVrm>[1]) => (await vrmFactory(buildPlaceholderVrm('1', options))()).chibi;
  expect(await chibiOf({ chibi: true, headSize: THREE_HEADS })).toBe(true);
  expect(await chibiOf({ chibi: true, headSize: THREE_HEADS * 0.85 })).toBe(true);
  expect(await chibiOf({})).toBe(false);
});

it.each([
  { act: 'scrambling', extra: {} },
  { act: 'chasing', extra: { party: { index: 0, count: 2, tall: 3 } } },
  { act: 'colliding', extra: { party: { index: 0, count: 2, tall: 3 } } },
  { act: 'colliding', extra: { party: { index: 1, count: 2, tall: 3 } } },
] as const)('三頭身慌張揮手時（$act），手不會擋住眼睛 %o', ({ act, extra }) => {
  const hidden: string[] = [];
  play(act, 'whole', extra, (camera, seconds) => hidesEyes(camera) && hidden.push(seconds.toFixed(2)));
  expect(hidden).toEqual([]);
});

it('三頭身只看上半身掄槌子時，槌頭不會超出畫面上緣', () => {
  const scene = new Scene();
  const hammer = new Hammer(avatar, scene);
  let highest = Infinity;
  play('hammering', 'half', {}, (camera) => {
    hammer.follow(true);
    hammer.object.traverse((part) => {
      if (!(part instanceof Mesh)) return;
      const corners = part.geometry.getAttribute('position');
      for (let index = 0; index < corners.count; index++) highest = Math.min(highest, pixelOf(part.localToWorld(new Vector3().fromBufferAttribute(corners, index)), camera, SCREEN).y);
    });
  });
  expect(highest).toBeGreaterThan(0);
  hammer.dispose();
});

it.each(['half', 'whole'] as const)('三頭身掄槌子（%s）：每一下都打在畫面中間，不會貼著邊', (shot) => {
  const hammer = new Hammer(avatar, new Scene());
  const hits = ACTS.hammering.noise!({} as Stage).beats.map(({ at }) => at);
  const heights: number[] = [];
  play('hammering', shot, {}, (camera, seconds) => {
    if (!hits.some((hit) => Math.abs(hit - seconds) <= FRAME / 2)) return;
    hammer.follow(true);
    heights.push(pixelOf(hammer.face, camera, SCREEN).y / SCREEN.height);
  });
  expect(heights).toHaveLength(hits.length);
  expect(Math.min(...heights)).toBeGreaterThan(0.12);
  expect(Math.max(...heights)).toBeLessThan(0.8);
  hammer.dispose();
});

it('二頭身的槌子照身高做，三頭身的跟著頭變小', async () => {
  const sizeOf = async (headSize?: number) => new Hammer(new Avatar(await vrmFactory(buildPlaceholderVrm('1', { chibi: true, headSize }))()), new Scene()).object.scale.x;
  expect(await sizeOf()).toBeCloseTo(1);
  expect(await sizeOf(THREE_HEADS)).toBeLessThan(0.85);
});
