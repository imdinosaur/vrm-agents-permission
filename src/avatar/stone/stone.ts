/** 等太久變成石頭；被允許就用 FUI 網格重組回來，被拒絕就碎掉。 */
import { MathUtils, type Object3D, Vector3 } from 'three';
import type { Avatar } from '../avatar';
import { Shell } from './shell';
import { creepAt, crumbledAt, fallAt, PETRIFY, RESTORE, restoringAt } from './timing';
import { Toppling } from './toppling';

/** 量外形時看幾個點。 */
const POINTS = 4000;
/** 垮下來之後，還有原本的幾成高；名牌要跟著往下。 */
const HEAP = 0.45;
/** 石頭的邊緣多粗糙，以身高為 1。 */
const ROUGH = 0.07;

/** 先把東西準備到隨時可以畫，第一次出現時畫面才不會停。 */
export type Prepare = (object: Object3D) => Promise<unknown>;

export class Stone {
  private shell: Shell | null = null;
  private making = false;
  private done = false;
  /** 完全變成石頭的那一刻才量。 */
  private toppling: Toppling | null = null;
  /** 躺著（或倒到一半）的角度、離地面多高；重組時從這裡開始。 */
  private tilt = { angle: 0, lift: 0, top: 0 };
  /** 重組時站起來多少（0～1）。 */
  private risen = 0;
  /** 垮下來多少（0～1）。 */
  private crumbled = 0;
  /** 整個人往下移了多少公尺。 */
  private lowered = 0;
  private quiet = false;

  /** place：放石頭的地方，要在場景的原點。 */
  constructor(
    private readonly avatar: Avatar,
    private readonly place: Object3D,
    private readonly prepare: Prepare,
  ) {}

  /** 隨時可以開始變成石頭。 */
  get ready(): boolean {
    return this.done;
  }

  /** 整個人都硬了，不要再擺姿勢、眨眼、飄頭髮。 */
  get frozen(): boolean {
    return this.toppling !== null;
  }

  /** 已經躺好，之後每個畫面都一樣。 */
  get still(): boolean {
    return this.quiet;
  }

  /** 最高的地方，名牌要跟著。 */
  get crown(): Vector3 {
    const { crown } = this.avatar;
    if (!this.toppling) return crown;
    const lying = MathUtils.smoothstep(this.tilt.angle / this.toppling.rest, 0, 1) * (1 - this.risen);
    const top = MathUtils.lerp(crown.y, this.tilt.top - this.lowered, lying);
    return crown.setY(top * MathUtils.lerp(1, HEAP, this.crumbled));
  }

  /** 等一下會用到，先在背景做好；只會做一次。 */
  warm(): void {
    if (this.making) return;
    this.making = true;
    const shell = new Shell(this.place, this.avatar.rig.root);
    this.shell = shell;
    shell
      .build()
      .then((object) => this.prepare(object))
      .then(() => (this.done = this.shell === shell))
      .catch((error: unknown) => console.error('石頭準備失敗，這次不會變成石頭', error));
  }

  /** 冒出來之後第 seconds 秒的樣子，要在本尊擺好姿勢之後。lowered：整個人往下移多少公尺。 */
  petrify(seconds: number, lowered: number): void {
    if (!this.shell || !this.done) return;
    this.avatar.rig.root.updateWorldMatrix(true, true);
    if (!this.toppling && seconds >= PETRIFY.creep.to) this.toppling = new Toppling(this.shell.outline(POINTS));
    const { uniforms } = this.shell;
    const { fallen, bounce } = fallAt(seconds);
    if (this.toppling) this.tilt = this.toppling.at(this.toppling.rest * fallen - bounce);
    this.lowered = lowered;
    this.quiet = seconds > PETRIFY.still && lowered === 0;
    uniforms.stony.value = this.toppling ? 2 : creepAt(seconds);
    uniforms.rough.value = this.toppling ? 0 : ROUGH;
    uniforms.gridded.value = 0;
    uniforms.risen.value = this.risen = 0;
    this.lay(lowered);
    this.shell.show(true, !this.toppling);
  }

  /** 被拒絕後第 seconds 秒的樣子；最後是一堆碎石，不會變回本尊。 */
  crumble(seconds: number): void {
    if (!this.shell || !this.toppling) return;
    const { uniforms } = this.shell;
    this.quiet = false;
    this.crumbled = crumbledAt(seconds);
    uniforms.broken.value = seconds;
    uniforms.stony.value = 2;
    uniforms.gridded.value = 0;
    this.lay(0);
    this.shell.show(true, false);
  }

  /** 被允許後第 seconds 秒的樣子；演完就是原本的本尊。 */
  restore(seconds: number): void {
    if (!this.shell) return;
    if (seconds >= RESTORE.cheer) return this.reset();
    const { uniforms } = this.shell;
    const { stony, risen, solid } = restoringAt(seconds);
    this.quiet = false;
    uniforms.seconds.value = seconds;
    uniforms.stony.value = stony;
    uniforms.rough.value = 0;
    uniforms.gridded.value = 1;
    uniforms.risen.value = this.risen = risen;
    uniforms.solid.value = solid;
    this.lay(0);
    this.shell.show(true, solid > -0.1);
  }

  /** 變回原本的本尊。 */
  reset(): void {
    this.toppling = null;
    this.quiet = false;
    this.risen = 0;
    this.crumbled = 0;
    if (this.shell) this.shell.uniforms.broken.value = -1;
    this.shell?.show(false, true);
  }

  /** 要在角色丟掉之前。 */
  dispose(): void {
    this.shell?.dispose();
    this.shell = null;
    this.done = false;
  }

  private lay(lowered: number): void {
    const { uniforms } = this.shell!;
    const { angle, lift } = this.toppling ? this.tilt : { angle: 0, lift: 0 };
    if (this.toppling) uniforms.pivot.value.copy(this.toppling.pivot);
    uniforms.tilt.value = angle;
    // 硬了之後本尊不會再動，往下移也要自己來。
    uniforms.lift.value = this.toppling ? lift - lowered : 0;
    uniforms.span.value.set(this.toppling ? 0 : -lowered, this.avatar.bust.top);
  }
}
