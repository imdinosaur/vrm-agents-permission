import { Mesh, Object3D, PerspectiveCamera, Scene } from 'three';
import { expect, it, vi } from 'vitest';
import { Trail } from '../src/avatar/afterimage/trail';
import { Avatar } from '../src/avatar/avatar';
import { type ActName, ACTS, type Stage } from '../src/avatar/calling';
import { buildPlaceholderVrm } from '../src/avatar/placeholderVrm';
import { vrmFactory } from '../src/avatar/vrmRig';

const FRAME = 1 / 30;
const camera = new PerspectiveCamera();
camera.position.set(0, 1, 4);

async function perform(act: ActName) {
  const avatar = new Avatar(await vrmFactory(buildPlaceholderVrm())());
  const scene = new Scene();
  scene.add(avatar.rig.root);
  const prepare = vi.fn(async (_: Object3D) => {});
  const trail = new Trail(avatar, scene, prepare);
  const stage: Stage = { chibi: avatar.rig.chibi, whole: true, exits: [-6, 6], seconds: 3.35 };
  let time = 0;
  /** 演 seconds 秒，回傳每一格還有幾個殘影。 */
  const run = (seconds: number) =>
    Array.from({ length: Math.round(seconds / FRAME) }, () => {
      avatar.update(FRAME, camera, ACTS[act].pose((time += FRAME), stage), 0);
      trail.update(FRAME);
      return trail.count;
    });
  const start = async () => {
    trail.start(ACTS[act].runs ? 'road' : 'wide');
    await Promise.resolve(); // 等背景準備好
  };
  const meshes = () => {
    const found: Mesh[] = [];
    scene.traverse((part) => part instanceof Mesh && part.name.endsWith('（殘影）') && found.push(part));
    return found;
  };
  return { avatar, scene, trail, prepare, run, start, meshes };
}

it('抽中之前完全不花力氣準備', async () => {
  const { trail, prepare, run, meshes } = await perform('dashing');
  run(1);
  expect(prepare).not.toHaveBeenCalled();
  expect(meshes()).toHaveLength(0);
  trail.dispose();
});

it.each(Object.keys(ACTS) as ActName[])('%s 也能帶著殘影，數量有上限，換動作之前全部消失', async (act) => {
  const { trail, run, start, meshes } = await perform(act);
  await start();
  const counts = run(3);
  expect(Math.max(...counts)).toBeGreaterThan(2);
  expect(Math.max(...counts)).toBeLessThanOrEqual(16);
  trail.stop();
  const fading = run(0.6);
  fading.forEach((count, index) => expect(count).toBeLessThanOrEqual(fading[index - 1] ?? Infinity));
  expect(fading.at(-1)).toBe(0);
  expect(meshes().some((mesh) => mesh.visible)).toBe(false);
  trail.dispose();
});

it('跑過螢幕時殘影留在路上，停止後從最早的開始消失', async () => {
  const { avatar, trail, run, start, meshes } = await perform('dashing');
  await start();
  run(0.8);
  const placed = trail.count;
  expect(placed).toBeGreaterThan(2);
  const bones = meshes().flatMap((mesh) => ('skeleton' in mesh ? [[...(mesh.skeleton as { boneMatrices: Float32Array }).boneMatrices]] : []));
  const before = avatar.moved.x;
  run(0.05);
  expect(avatar.moved.x).not.toBeCloseTo(before, 2);
  const after = meshes().flatMap((mesh) => ('skeleton' in mesh ? [[...(mesh.skeleton as { boneMatrices: Float32Array }).boneMatrices]] : []));
  expect(after.slice(0, bones.length - 2)).toEqual(bones.slice(0, bones.length - 2)); // 本尊跑走了，舊的殘影不動
  trail.dispose();
});

it('用完丟掉，不會連本尊的身體一起丟', async () => {
  const { avatar, trail, run, start, meshes } = await perform('hopping');
  const lost = vi.fn();
  avatar.rig.root.traverse((part) => part instanceof Mesh && part.geometry.addEventListener('dispose', lost));
  await start();
  run(1);
  expect(meshes().length).toBeGreaterThan(0);
  trail.dispose();
  expect(meshes()).toHaveLength(0);
  expect(lost).not.toHaveBeenCalled();
});

it('準備失敗時只是沒有殘影，角色照常演', async () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const { trail, prepare, run, start } = await perform('swaying');
  prepare.mockRejectedValue(new Error('顯示卡不支援'));
  await start();
  await Promise.resolve();
  expect(Math.max(...run(1))).toBe(0);
  expect(error).toHaveBeenCalled();
  error.mockRestore();
  trail.dispose();
});
