import { Mesh, PerspectiveCamera, PlaneGeometry, Scene, Vector2 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { Avatar } from '../src/avatar/avatar';
import { ACTS, type Stage } from '../src/avatar/calling';
import { buildPlaceholderVrm } from '../src/avatar/placeholderVrm';
import { coarseWires } from '../src/avatar/stone/coarseWires';
import { Stone } from '../src/avatar/stone/stone';
import { creepAt, CRUMBLE, fallAt, PETRIFY, RESTORE, restoringAt } from '../src/avatar/stone/timing';
import { Toppling } from '../src/avatar/stone/toppling';
import { vrmFactory } from '../src/avatar/vrmRig';

const FRAME = 1 / 30;
const degrees = (angle: number) => (angle * 180) / Math.PI;
const times = (seconds: number) => Array.from({ length: Math.ceil(seconds / FRAME) }, (_, frame) => frame * FRAME);

describe('倒下', () => {
  /** 從正面看的外形：每個高度左右各多寬。 */
  const shape = (widths: readonly (readonly [height: number, half: number])[]) =>
    new Toppling(widths.flatMap(([height, half]) => [new Vector2(-half, height), new Vector2(half, height)]));

  it('直直的人平躺；裙子大的人，頭和裙襬一起碰到地，頭會低一點', () => {
    expect(degrees(shape([[0, 0.2], [1.6, 0.2]]).rest)).toBeCloseTo(90, 0);
    const skirt = degrees(shape([[0, 0.1], [0.3, 0.45], [1, 0.15], [1.6, 0.12]]).rest);
    expect(skirt).toBeGreaterThan(93);
    expect(skirt).toBeLessThan(120);
  });

  it('倒的途中一直剛好碰到地面，不會浮起來或陷進去', () => {
    const points = [new Vector2(-0.4, 0.2), new Vector2(0.4, 0.2), new Vector2(-0.1, 0), new Vector2(0.1, 0), new Vector2(0, 1.6)];
    const toppling = new Toppling(points);
    for (const angle of [0, 0.4, 1, toppling.rest]) {
      const { lift } = toppling.at(angle);
      const turned = points.map((point) => point.clone().rotateAround(toppling.pivot, angle).y + lift);
      expect(Math.min(...turned)).toBeCloseTo(0);
    }
  });
});

describe('時間表', () => {
  it('從腳開始變成石頭，整個人都硬了才倒下，撞到地上彈兩下就停住', () => {
    expect(creepAt(0)).toBeLessThan(0);
    expect(creepAt(PETRIFY.creep.to)).toBeGreaterThan(1.1);
    expect(PETRIFY.fall.from).toBeGreaterThan(PETRIFY.creep.to);
    expect(fallAt(PETRIFY.creep.to)).toEqual({ fallen: 0, bounce: 0 });
    const after = times(PETRIFY.still + 2)
      .filter((time) => time > PETRIFY.fall.to)
      .map(fallAt);
    expect(after.every(({ fallen }) => fallen === 1)).toBe(true);
    expect(Math.max(...after.map(({ bounce }) => bounce))).toBeGreaterThan(0.05);
    expect(fallAt(PETRIFY.still)).toEqual({ fallen: 1, bounce: 0 });
  });

  it('重組時先全部變成網格，站好了才從腳變回本尊，每一步都不會倒退', () => {
    const steps = times(RESTORE.cheer).map(restoringAt);
    expect(steps[0]).toMatchObject({ risen: 0, done: 0 });
    expect(steps[0]!.stony).toBeGreaterThan(1.1);
    for (const { risen, solid } of steps) if (risen < 1) expect(solid).toBeLessThan(0);
    steps.slice(1).forEach((now, index) => {
      const before = steps[index]!;
      expect(now.stony).toBeLessThanOrEqual(before.stony);
      for (const key of ['risen', 'solid', 'done'] as const) expect(now[key]).toBeGreaterThanOrEqual(before[key]);
    });
    expect(restoringAt(RESTORE.cheer)).toMatchObject({ risen: 1, done: 1 });
    expect(restoringAt(RESTORE.cheer).solid).toBeGreaterThan(1.1);
  });
});

describe('變成石頭', () => {
  async function start(prepare = async () => {}) {
    const avatar = new Avatar(await vrmFactory(buildPlaceholderVrm())());
    const scene = new Scene();
    scene.add(avatar.rig.root);
    const camera = new PerspectiveCamera();
    camera.position.set(0, 1, 4);
    const stone = new Stone(avatar, scene, prepare);
    const stage: Stage = { chibi: avatar.rig.chibi, whole: true, exits: [-6, 6], seconds: 3.35 };
    /** 和 seat.ts 一樣的順序演到第 to 秒。 */
    const petrify = (to: number) => {
      for (const time of times(to)) {
        if (!stone.frozen) avatar.update(FRAME, camera, ACTS.petrified.pose(time, stage), 0);
        stone.petrify(time, 0);
      }
    };
    /** 真的會畫出來的東西各有幾個：本尊的，和疊在外面的。 */
    const parts = () => {
      const all: Mesh[] = [];
      scene.traverse((part) => part instanceof Mesh && all.push(part));
      const isLayer = ({ name }: Mesh) => name.endsWith('（石頭）');
      const isDrawn = (mesh: Mesh) => {
        let shown = mesh.visible && mesh.layers.test(camera.layers);
        mesh.traverseAncestors((parent) => (shown &&= parent.visible));
        return shown;
      };
      const drawn = all.filter(isDrawn);
      return { originals: drawn.filter((mesh) => !isLayer(mesh)).length, layers: drawn.filter(isLayer).length };
    };
    const warm = async () => {
      stone.warm();
      await vi.waitFor(() => expect(stone.ready).toBe(true));
    };
    return { avatar, stone, petrify, parts, warm };
  }

  it('準備好之前看起來都一樣；硬了之後只剩石頭，躺好就不再動', async () => {
    const { stone, petrify, parts, warm } = await start();
    const { originals } = parts();
    expect(originals).toBeGreaterThan(0);
    petrify(1);
    expect(parts()).toEqual({ originals, layers: 0 });
    await warm();
    expect(parts()).toEqual({ originals, layers: 0 });
    petrify(2);
    expect(parts().originals).toBe(originals); // 變到一半，兩個都在
    expect(parts().layers).toBeGreaterThan(0);
    expect(stone.frozen).toBe(false);
    petrify(PETRIFY.fall.from);
    expect(stone.frozen).toBe(true);
    expect(parts().originals).toBe(0);
    const standing = stone.crown.y;
    petrify(PETRIFY.still + 0.2);
    expect(stone.still).toBe(true);
    expect(stone.crown.y).toBeLessThan(standing * 0.8); // 名牌跟著往下
  });

  it('重組完是原本的本尊，又可以動了', async () => {
    const { stone, petrify, parts, warm } = await start();
    const { originals } = parts();
    await warm();
    petrify(PETRIFY.still + 0.2);
    stone.restore(1);
    expect(parts().originals).toBe(0);
    expect(stone.still).toBe(false);
    stone.restore(RESTORE.solid.from + 0.3);
    expect(parts().originals).toBe(originals);
    stone.restore(RESTORE.cheer);
    expect(parts()).toEqual({ originals, layers: 0 });
    expect(stone.frozen).toBe(false);
  });

  it('被拒絕就碎成一堆，本尊不會出現；重新開始時石頭又是完整的', async () => {
    const { stone, petrify, parts, warm } = await start();
    const { originals } = parts();
    await warm();
    petrify(PETRIFY.still + 0.2);
    const { layers } = parts();
    const lying = stone.crown.y;
    stone.crumble(CRUMBLE.crack / 2);
    expect(stone.crown.y).toBeCloseTo(lying); // 只是裂開，還沒掉
    expect(parts().originals).toBe(0);
    expect(parts().layers).toBeGreaterThan(0);
    expect(parts().layers).toBeLessThan(layers); // 擋住本尊用的那一層要收掉，不然會擋住碎片
    stone.crumble(CRUMBLE.still);
    expect(stone.crown.y).toBeLessThan(lying * 0.6);
    expect(parts().originals).toBe(0);
    stone.reset();
    expect(parts()).toEqual({ originals, layers: 0 });
    petrify(PETRIFY.still + 0.2);
    expect(parts().layers).toBe(layers);
    expect(stone.crown.y).toBeCloseTo(lying);
  });

  it('丟掉石頭，不會連本尊的身體一起丟', async () => {
    const { avatar, stone, petrify, parts, warm } = await start();
    const { originals } = parts();
    const lost = vi.fn();
    avatar.rig.root.traverse((part) => part instanceof Mesh && part.geometry.addEventListener('dispose', lost));
    await warm();
    petrify(PETRIFY.still);
    stone.dispose();
    expect(parts()).toEqual({ originals, layers: 0 });
    expect(lost).not.toHaveBeenCalled();
  });

  it('做不出來就維持原本的樣子，不會一直重試', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const prepare = vi.fn(async () => Promise.reject(new Error('顯示卡不支援')));
    const { stone, petrify, parts } = await start(prepare);
    stone.warm();
    await vi.waitFor(() => expect(error).toHaveBeenCalled());
    stone.warm();
    petrify(PETRIFY.still);
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(stone).toMatchObject({ ready: false, frozen: false });
    expect(parts().layers).toBe(0);
    error.mockRestore();
  });
});

it('線框：細密的平面變成一格一格，同一條線不會畫兩次', () => {
  const { attributes, index } = new PlaneGeometry(1, 1, 100, 100);
  const wires = coarseWires(attributes.position!, attributes.normal!, index!.array, 0.1);
  const lines = Array.from({ length: wires.length / 3 }, (_, line) => [wires[line * 3]!, wires[line * 3 + 1]!].toSorted((a, b) => a - b).join());
  expect(lines.length).toBeGreaterThan(150);
  expect(lines.length).toBeLessThan(500); // 原本有三萬條
  expect(new Set(lines).size).toBe(lines.length);
});
