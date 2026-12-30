import { Mesh, Object3D, PerspectiveCamera, Scene, SkinnedMesh } from 'three';
import { expect, it, vi } from 'vitest';
import { GhostMaterial } from '../src/avatar/afterimage/materials';
import { Trail } from '../src/avatar/afterimage/trail';
import { Avatar } from '../src/avatar/avatar';
import { type ActName, ACTS, type Stage } from '../src/avatar/calling';
import { buildPlaceholderVrm } from '../src/avatar/placeholderVrm';
import { vrmFactory } from '../src/avatar/vrmRig';

const FRAME = 1 / 30;
async function perform(act: ActName) {
  const camera = new PerspectiveCamera();
  const avatar = new Avatar(await vrmFactory(buildPlaceholderVrm())());
  const scene = new Scene();
  scene.add(avatar.rig.root);
  const prepare = vi.fn(async (_: Object3D) => {});
  const trail = new Trail(avatar, scene, camera, prepare);
  const stage: Stage = { chibi: avatar.rig.chibi, whole: true, exits: [-6, 6], seconds: 3.35 };
  let time = 0;
  /** 演 seconds 秒，回傳每一格還有幾個殘影。 */
  const run = (seconds: number) =>
    Array.from({ length: Math.round(seconds / FRAME) }, () => {
      const pose = ACTS[act].pose((time += FRAME), stage);
      camera.position.set(pose.step.along * avatar.bust.leg, 1, 4); // 和真的一樣，鏡頭跟著本尊走
      camera.updateMatrixWorld();
      avatar.update(FRAME, camera, pose, 0);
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
  /** 看得到的殘影會畫在畫面上的哪裡、什麼姿勢。 */
  const drawn = () =>
    new Map(
      meshes()
        .filter((mesh) => mesh.visible)
        .map((mesh) => {
          const material = [mesh.material].flat().find((one) => one instanceof GhostMaterial)!;
          mesh.onBeforeRender(null!, scene, camera, mesh.geometry, material, null!);
          const { eye, lens, aside } = material.uniforms;
          const bones = mesh instanceof SkinnedMesh ? [...mesh.skeleton.boneMatrices!] : [];
          return [mesh, [...eye.value.elements, ...lens.value.elements, aside.value, ...mesh.matrix.elements, ...bones]] as const;
        }),
    );
  return { avatar, scene, trail, prepare, run, start, meshes, drawn };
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

it.each(Object.keys(ACTS) as ActName[])('%s 時，留下的殘影在畫面上完全不動', async (act) => {
  const { avatar, trail, run, start, drawn } = await perform(act);
  await start();
  run(0.8);
  const before = drawn();
  const from = avatar.moved.x;
  expect(before.size).toBeGreaterThan(2);
  run(0.1); // 比淡掉的時間短，不會有殘影拿去重用
  const after = drawn();
  for (const [mesh, place] of before) expect(after.get(mesh)).toEqual(place);
  if (ACTS[act].runs) expect(Math.abs(avatar.moved.x - from)).toBeGreaterThan(0.1); // 本尊還在跑
  trail.dispose();
});

it('待在原地時，殘影分散在左右兩邊，不會疊在一起', async () => {
  const { trail, run, start, drawn } = await perform('swaying');
  await start();
  run(0.9);
  const places = new Set([...drawn().values()].map((place) => place[32]!)); // 鏡頭的兩個矩陣後面是 aside
  expect(places.size).toBeGreaterThanOrEqual(4);
  expect([...places].filter((aside) => aside > 0)).not.toHaveLength(0);
  expect([...places].filter((aside) => aside < 0)).not.toHaveLength(0);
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
