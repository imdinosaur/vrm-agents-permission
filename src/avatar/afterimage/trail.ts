/** Sandevistan 殘影：移動時一路留下定格的自己，在畫面上完全不動，只從藍慢慢變綠；停止時從最早的開始一個接一個消失。取自 vrm-agents。 */
import { type Camera, Group, MathUtils, Mesh, type Object3D, ShaderMaterial, type Vector3 } from 'three';
import type { Avatar } from '../avatar';
import { Ghost, type GhostPart } from './ghost';
import { ghostMaterials } from './materials';

/** 最多同時幾個；再多的話，佔滿螢幕時會畫不動。 */
const MOST = 14;
/** 停止時：前後兩個差幾秒消失、全部最多花幾秒、一個淡掉要幾秒。要在換下一個動作之前消失完。 */
const VANISH = { gap: 0.045, total: 0.4, fade: 0.12 } as const;

/** 每隔幾秒留一個。固定時間而不是固定距離，起步慢時才會擠在一起、跑快了才拉開。 */
const INTERVAL = 0.1;
/** 離上一個至少這麼遠才留（公尺），站著不動時才不會疊一堆。Q 版頭髮蓬、身體寬，要隔一個人寬才不會黏成一條。 */
const SPACING = { normal: 0.07, chibi: 0.85 } as const;
/** 本尊離開這麼遠，殘影才開始出現、完全出現（公尺）；待在原地就看不到。 */
const APPEAR = { from: 0.05, full: 0.2 } as const;

/** 留在場上的一個殘影。 */
interface Left {
  readonly ghost: Ghost;
  readonly at: Vector3;
  /** 留下多久了（秒）。 */
  age: number;
  /** 再過幾秒開始消失；null = 先留著。 */
  vanishing: number | null;
}

/** 先把東西準備到隨時可以畫，第一個殘影出現時畫面才不會停。 */
export type Prepare = (object: Object3D) => Promise<unknown>;

/** 往旁邊移動了多遠；原地跳、蹲下、冒出來都不算。 */
const travelled = (from: Vector3, to: Vector3): number => Math.abs(to.x - from.x);

export class Trail {
  private readonly root = new Group();
  private readonly hidden = new ShaderMaterial({ visible: false });
  /** 第一次用到時才做。 */
  private parts: readonly GhostPart[] | null = null;
  private ready = false;
  private readonly ghosts: Ghost[] = [];
  /** 從最舊到最新。 */
  private left: readonly Left[] = [];
  private active = false;
  private since = 0;

  /** place：放殘影的地方，要在場景的原點。 */
  constructor(
    private readonly avatar: Avatar,
    place: Object3D,
    private readonly camera: Camera,
    private readonly prepare: Prepare,
  ) {
    place.add(this.root);
  }

  /** 還看得到幾個。 */
  get count(): number {
    return this.left.length;
  }

  /** 開始留下殘影。 */
  start(): void {
    this.clear();
    this.active = true;
    this.since = INTERVAL; // 啟動的那一刻就留一個
    this.warm();
  }

  /** 不再留下新的，已經在的從最早的開始消失。 */
  stop(): void {
    if (!this.active) return;
    this.active = false;
    const gap = Math.min(VANISH.gap, VANISH.total / Math.max(1, this.left.length));
    this.left.forEach((one, order) => {
      one.vanishing = Math.min(one.vanishing ?? Infinity, order * gap);
    });
  }

  /** 每個畫面呼叫一次，要在角色和鏡頭都擺好之後。 */
  update(delta: number): void {
    if (!this.active && this.left.length === 0) return;
    const now = this.avatar.moved;
    for (const one of this.left) {
      one.age += delta;
      if (one.vanishing !== null) one.vanishing -= delta;
    }
    this.since += delta;
    if (this.active && this.ready && this.since >= INTERVAL) this.leaveOne(now);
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

  /** 等一下會用到，先在背景做好。 */
  warm(): void {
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
  private isLeft({ ghost, at, age, vanishing }: Left, now: Vector3): boolean {
    const { look } = ghost;
    const remaining = vanishing === null ? 1 : MathUtils.clamp(1 + vanishing / VANISH.fade, 0, 1);
    look.age = age;
    look.strength = remaining * MathUtils.smoothstep(travelled(at, now), APPEAR.from, APPEAR.full);
    ghost.show();
    return remaining > 0;
  }

  private leaveOne(now: Vector3): void {
    const { rig } = this.avatar;
    const last = this.left.at(-1);
    if (last && travelled(last.at, now) < SPACING[rig.chibi ? 'chibi' : 'normal']) return;
    // 滿了就讓最早的先消失，空出來的下一次再用。
    const staying = this.left.filter(({ vanishing }) => vanishing === null);
    if (staying.length >= MOST) staying[0]!.vanishing = 0;
    const inUse = new Set(this.left.map(({ ghost }) => ghost));
    let ghost = this.ghosts.find((one) => !inUse.has(one));
    if (!ghost) this.ghosts.push((ghost = new Ghost(this.root, this.parts!)));
    this.since = 0;
    rig.root.updateWorldMatrix(true, true);
    ghost.capture(this.camera);
    this.left = [...this.left, { ghost, at: now.clone(), age: 0, vanishing: null }];
  }
}
