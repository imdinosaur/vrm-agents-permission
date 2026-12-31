import { Mesh, Object3D, PerspectiveCamera, Scene, SkinnedMesh } from 'three';
import { expect, it, vi } from 'vitest';
import { GhostMaterial } from '../src/avatar/afterimage/materials';
import { Trail } from '../src/avatar/afterimage/trail';
import { Avatar } from '../src/avatar/avatar';
import { type ActName, ACTS, type Stage } from '../src/avatar/calling';
import { buildPlaceholderVrm } from '../src/avatar/placeholderVrm';
import { vrmFactory } from '../src/avatar/vrmRig';

const FRAME = 1 / 30;
async function perform(act: ActName, chibi = false) {
  const camera = new PerspectiveCamera();
  const avatar = new Avatar(await vrmFactory(buildPlaceholderVrm('0', { chibi }))());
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
    trail.start();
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
          const { eye, lens } = material.uniforms;
          const bones = mesh instanceof SkinnedMesh ? [...mesh.skeleton.boneMatrices!] : [];
          return [mesh, [...eye.value.elements, ...lens.value.elements, ...mesh.matrix.elements, ...bones]] as const;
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

const NAMES = Object.keys(ACTS) as ActName[];
const TRAVELLING = NAMES.filter((act) => ACTS[act].travels);
const STAYING = NAMES.filter((act) => !ACTS[act].travels);

it.each(TRAVELLING)('%s 一路留下殘影，數量有上限，換動作之前全部消失', async (act) => {
  const { trail, run, start, meshes } = await perform(act);
  await start();
  const counts = run(3);
  expect(Math.max(...counts)).toBeGreaterThan(5);
  expect(Math.max(...counts)).toBeLessThanOrEqual(16);
  trail.stop();
  const fading = run(0.6);
  fading.forEach((count, index) => expect(count).toBeLessThanOrEqual(fading[index - 1] ?? Infinity));
  expect(fading.at(-1)).toBe(0);
  expect(meshes().some((mesh) => mesh.visible)).toBe(false);
  trail.dispose();
});

it.each(STAYING)('%s 待在原地，看不到任何殘影', async (act) => {
  const { avatar, trail, run, start, drawn } = await perform(act);
  await start();
  run(FRAME);
  const place = avatar.moved.x; // 一起演的動作站在旁邊，不是正中間
  for (let time = 0; time < 3; time += FRAME) {
    run(FRAME);
    expect(avatar.moved.x).toBe(place); // 之後改成會移動的話，要加上 travels
    expect(drawn().size).toBe(0);
  }
  trail.dispose();
});

it.each(TRAVELLING)('%s 時，殘影留在走過的地方，在畫面上完全不動', async (act) => {
  const { avatar, trail, run, start, drawn } = await perform(act);
  await start();
  const passed: number[] = [];
  for (let time = 0; time < 0.8; time += FRAME) {
    run(FRAME);
    passed.push(avatar.moved.x);
  }
  const before = drawn();
  expect(before.size).toBeGreaterThan(2);
  // 鏡頭跟著本尊走，所以從留下那一刻的鏡頭，看得出是在哪裡留下的。
  for (const place of before.values()) expect(Math.min(...passed.map((x) => Math.abs(x + place[12]!)))).toBeLessThan(1e-6);
  run(0.1);
  const after = drawn();
  for (const [mesh, place] of before) expect(after.get(mesh)).toEqual(place);
  trail.dispose();
});

it.each([
  { name: '一般身材', chibi: false, least: 0.07 },
  { name: 'Q 版', chibi: true, least: 0.85 },
])('$name 前後兩個隔得夠開，和 vrm-agents 一樣', async ({ chibi, least }) => {
  const { avatar, trail, run, start, drawn } = await perform('dashing', chibi);
  expect(avatar.rig.chibi).toBe(chibi);
  await start();
  run(0.8);
  const places = [...new Set([...drawn().values()].map((place) => place[12]!))].sort((a, b) => a - b);
  expect(places.length).toBeGreaterThan(1);
  places.slice(1).forEach((x, index) => expect(x - places[index]!).toBeGreaterThanOrEqual(least));
  trail.dispose();
});

it('用完丟掉，不會連本尊的身體一起丟', async () => {
  const { avatar, trail, run, start, meshes } = await perform('dancing');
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
  const { trail, prepare, run, start } = await perform('dashing');
  prepare.mockRejectedValue(new Error('顯示卡不支援'));
  await start();
  await Promise.resolve();
  expect(Math.max(...run(1))).toBe(0);
  expect(error).toHaveBeenCalled();
  error.mockRestore();
  trail.dispose();
});
