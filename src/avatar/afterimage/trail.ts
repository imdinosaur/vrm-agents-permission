/** Sandevistan 殘影：一路留下定格的自己，從藍慢慢變綠；停止時從最早的開始一個接一個消失。取自 vrm-agents。 */
import { Group, MathUtils, Mesh, type Object3D, ShaderMaterial, type Vector3 } from 'three';
import type { Avatar } from '../avatar';
import { Ghost, type GhostPart } from './ghost';
import { ghostMaterials } from './materials';

/** 最多同時幾個；再多的話，佔滿螢幕時會畫不動。 */
const MOST = 14;
/** 停止時：前後兩個差幾秒消失、全部最多花幾秒、一個淡掉要幾秒。要在換下一個動作之前消失完。 */
const VANISH = { gap: 0.045, total: 0.4, fade: 0.12 } as const;

/** 跑過螢幕時，殘影留在路上：每隔幾秒留一個，至少隔多遠（公尺）；頭髮和裙子很寬，要隔開才不會黏成一條。 */
const ON_ROAD = { interval: 0.1, spacing: { chibi: 0.55, normal: 0.8 } } as const;
/** 本尊離開這麼遠，路上的殘影才開始出現、完全出現（公尺）。 */
const APPEAR = { from: 0.05, full: 0.25 } as const;
/** 待在原地時會被本尊擋住，所以輪流往左右散開：每隔幾秒一個、散開多久後淡掉。 */
const SPREAD = { interval: 0.17, lasting: 0.95 } as const;
/** 散得多遠，以頭的高度為 1；探頭時視窗很小，散太開會被切掉。 */
const REACH = { near: 0.32, wide: 1.15 } as const;

/** road：會跑過螢幕，殘影留在路上；near、wide：待在原地，殘影往兩旁散開一點、很多。 */
export type TrailMode = 'road' | keyof typeof REACH;

/** 留在場上的一個殘影。 */
interface Left {
  readonly ghost: Ghost;
  readonly at: Vector3;
  /** 要往右散開多遠（公尺），往左是負的；0 = 留在路上。 */
  readonly reach: number;
  /** 留下多久了（秒）。 */
  age: number;
  /** 再過幾秒開始消失；null = 先留著。 */
  vanishing: number | null;
}

/** 先把東西準備到隨時可以畫，第一個殘影出現時畫面才不會停。 */
export type Prepare = (object: Object3D) => Promise<unknown>;

export class Trail {
  private readonly root = new Group();
  private readonly hidden = new ShaderMaterial({ visible: false });
  /** 第一次用到時才做。 */
  private parts: readonly GhostPart[] | null = null;
  private ready = false;
  private readonly ghosts: Ghost[] = [];
  /** 從最舊到最新。 */
  private left: readonly Left[] = [];
  private mode: TrailMode | null = null;
  private since = 0;
  private side = 1;

  /** place：放殘影的地方，要在場景的原點。 */
  constructor(
    private readonly avatar: Avatar,
    place: Object3D,
    private readonly prepare: Prepare,
  ) {
    place.add(this.root);
  }

  /** 還看得到幾個。 */
  get count(): number {
    return this.left.length;
  }

  /** 開始留下殘影。 */
  start(mode: TrailMode): void {
    this.clear();
    this.mode = mode;
    this.since = 0;
    this.warm();
  }

  /** 不再留下新的，已經在的從最早的開始消失。 */
  stop(): void {
    if (!this.mode) return;
    this.mode = null;
    const gap = Math.min(VANISH.gap, VANISH.total / Math.max(1, this.left.length));
    this.left.forEach((one, order) => {
      one.vanishing = Math.min(one.vanishing ?? Infinity, order * gap);
    });
  }

  /** 每個畫面呼叫一次，要在角色擺好姿勢之後。 */
  update(delta: number): void {
    if (!this.mode && this.left.length === 0) return;
    const now = this.avatar.moved;
    for (const one of this.left) {
      one.age += delta;
      if (one.vanishing !== null) one.vanishing -= delta;
    }
    this.since += delta;
    if (this.mode && this.ready) this.leaveOne(this.mode, now);
    this.left = this.left.filter((one) => this.isLeft(one, now));
  }

  /** 要在角色丟掉之前。 */
  dispose(): void {
    this.clear();
    for (const ghost of this.ghosts) ghost.dispose();
    this.root.removeFromParent();
    for (const material of [this.hidden, ...(this.parts ?? []).flatMap(({ material }) => material)]) material.dispose();
  }

  private clear(): void {
    for (const { ghost } of this.left) {
      ghost.look.strength = 0;
      ghost.show();
    }
    this.left = [];
  }

  private warm(): void {
    if (this.parts) return;
    const meshes: Mesh[] = [];
    this.avatar.rig.root.traverse((part) => {
      if (part instanceof Mesh) meshes.push(part);
    });
    this.parts = meshes.flatMap((source) => ghostMaterials(source, this.hidden).map((material) => ({ source, material })));
    const first = new Ghost(this.root, this.parts); // 每個殘影用的材質都一樣，準備一個就夠了
    this.ghosts.push(first);
    this.prepare(this.root)
      .then(() => (this.ready = true))
      .catch((error: unknown) => console.error('殘影準備失敗，這次沒有殘影', error));
  }

  /** 換一下樣子；已經看不見的回傳 false。 */
  private isLeft({ ghost, at, reach, age, vanishing }: Left, now: Vector3): boolean {
    const { look } = ghost;
    const remaining = vanishing === null ? 1 : MathUtils.clamp(1 + vanishing / VANISH.fade, 0, 1);
    look.age = age;
    if (reach === 0) {
      look.aside = 0;
      look.strength = remaining * MathUtils.smoothstep(Math.abs(at.x - now.x), APPEAR.from, APPEAR.full);
    } else {
      const worn = Math.min(1, age / SPREAD.lasting);
      look.aside = reach * (1 - (1 - worn) ** 2);
      look.strength = remaining * (1 - worn * worn);
    }
    ghost.show();
    return remaining > 0 && (reach === 0 || age < SPREAD.lasting);
  }

  private leaveOne(mode: TrailMode, now: Vector3): void {
    const { avatar } = this;
    const last = this.left.at(-1);
    if (mode === 'road') {
      const spacing = ON_ROAD.spacing[avatar.rig.chibi ? 'chibi' : 'normal'];
      if (this.since < ON_ROAD.interval || (last && last.at.distanceTo(now) < spacing)) return;
    } else if (this.since < SPREAD.interval) return;
    // 滿了就讓最早的先消失，空出來的下一次再用。
    const staying = this.left.filter(({ vanishing }) => vanishing === null);
    if (staying.length >= MOST) staying[0]!.vanishing = 0;
    const inUse = new Set(this.left.map(({ ghost }) => ghost));
    let ghost = this.ghosts.find((one) => !inUse.has(one));
    if (!ghost) this.ghosts.push((ghost = new Ghost(this.root, this.parts!)));
    this.since = 0;
    this.side = -this.side;
    avatar.rig.root.updateWorldMatrix(true, true);
    ghost.capture();
    const reach = mode === 'road' ? 0 : this.side * avatar.bust.head * REACH[mode];
    this.left = [...this.left, { ghost, at: now.clone(), reach, age: 0, vanishing: null }];
  }
}
