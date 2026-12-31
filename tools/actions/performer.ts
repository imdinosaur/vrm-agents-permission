import { type Object3D, PerspectiveCamera, Scene } from 'three';
import { WINDOW } from '../../shared/windows';
import { Trail } from '../../src/avatar/afterimage/trail';
import type { Avatar } from '../../src/avatar/avatar';
import { Hammer } from '../../src/avatar/hammer';
import { ACTS, type Pose, type Sound, soundBetween, type Stage } from '../../src/avatar/calling';
import { Stone } from '../../src/avatar/stone/stone';
import { PETRIFY, RESTORE } from '../../src/avatar/stone/timing';
import { Cracks } from '../../src/cracks';
import type { Painter } from '../../src/painter';
import { createLights } from '../../src/scene/lights';
import { aim, exitsOf, type Framing, framingOf, hidingDepth, pixelOf, type Size } from '../../src/view';
import { type Entry, riseAt } from './list';

/** 當作螢幕這麼高（像素），再縮小到卡片裡，比例才會和實際一樣。 */
const SCREEN_HEIGHT = 1040;
const STEP = 1 / 30;
/** 現身之前先演多久（秒），讓頭髮和裙子垂下來。 */
const WARM_UP = 2;
/** 拉時間軸之後，讓頭髮和裙子晃到定位要幾個畫面。 */
const SETTLE = 20;
/** 找聲音的時間點時，每隔幾秒看一次；要比兩個聲音的間隔短。 */
const SCAN = 1 / 60;

/** 擺好姿勢和鏡頭；down：整個人往下移多少公尺。 */
type Stand = (pose: Pose, step: number, down: number) => void;

/** 在一張畫布上反覆演同一個動作；擺姿勢的方式和 src/seat.ts 一樣，只是時間可以拉來拉去。 */
export class Performer {
  playing = true;
  /** 演到第幾秒。 */
  private time = 0;
  private trailed = false;
  private settling = 0;
  private painted = '';
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(30, 1, 0.1, 100);
  private readonly paper: CanvasRenderingContext2D;
  private readonly trail: Trail;
  private readonly stone: Stone;
  private readonly hammer: Hammer;
  private readonly cracks = new Cracks();

  constructor(
    readonly entry: Entry,
    readonly canvas: HTMLCanvasElement,
    private readonly avatar: Avatar,
    private readonly painter: Painter,
    /** 一起演的動作裡，自己是第幾個、總共幾個。 */
    private readonly part?: { readonly index: number; readonly count: number },
  ) {
    this.paper = canvas.getContext('2d')!;
    this.scene.add(...createLights(), avatar.rig.root);
    const prepare = (object: Object3D) => painter.prepare(object, this.scene, this.camera);
    this.trail = new Trail(avatar, this.scene, this.camera, prepare);
    this.stone = new Stone(avatar, this.scene, prepare);
    this.hammer = new Hammer(avatar, this.scene);
    if (this.stony) this.stone.warm();
    for (let warmed = 0; warmed < WARM_UP; warmed += STEP) this.pose(STEP);
  }

  get seconds(): number {
    return this.time;
  }

  /** 要不要帶著殘影；待在原地的動作不會有。 */
  set trailing(on: boolean) {
    this.trailed = on && ACTS[this.entry.act].travels === true;
    if (this.trailed) this.startTrail();
    else this.trail.stop();
  }

  /** 演一小段再畫出來；有該發出的聲音時回傳。 */
  update(delta: number): Sound | null {
    if (this.stony && !this.stone.ready) return null; // 石頭還在準備
    const before = this.time;
    if (this.playing) {
      this.time += delta;
      if (this.time >= this.entry.length) this.restart();
      this.pose(delta);
      this.follow(before, delta);
    } else if (this.settling > 0) {
      this.settling -= 1;
      this.pose(STEP);
    } else if (this.painted === this.sizeName) return null; // 暫停時畫面都一樣
    else this.pose(0);
    if (this.painted !== this.sizeName) this.cracks.clear(); // 位置是照原本的大小算的
    const heard = this.playing && this.time > before && this.time < this.entry.shown;
    const sound = heard ? this.soundIn(before, this.time) : null;
    if (sound === 'smash') {
      const { x, y } = pixelOf(this.hammer.face, this.camera, this.size);
      this.cracks.add(x, y, this.size);
    } else if (this.playing) this.cracks.update(delta);
    this.painter.paint(this.scene, this.camera, this.paper, this.size);
    this.cracks.draw(this.paper, this.size);
    this.painted = this.sizeName;
    return sound;
  }

  /** 停在第 seconds 秒。 */
  seek(seconds: number): void {
    this.playing = false;
    this.time = Math.min(Math.max(0, seconds), this.entry.length - 0.001);
    this.settling = SETTLE;
    if (this.trailed) this.startTrail(); // 路上的殘影是一路留下來的，跳著看就不對了
    this.cracks.clear(); // 裂痕也是，要從頭播才看得到
  }

  /** 演一輪之中，什麼時候會發出什麼聲音。 */
  get sounds(): readonly { readonly sound: Sound; readonly at: number }[] {
    const end = Math.min(this.entry.shown, this.entry.length);
    // 用編號乘出來，前一段的結尾才會剛好等於下一段的開頭，不會漏掉剛好在中間的聲音。
    return Array.from({ length: Math.floor(end / SCAN) }, (_, index) => (index + 1) * SCAN).flatMap((at, index) => {
      const sound = this.soundIn(index * SCAN, at);
      return sound ? [{ sound, at }] : [];
    });
  }

  private get stony(): boolean {
    return ['petrified', 'restored', 'crumbled'].includes(this.entry.act);
  }

  private get size(): Size {
    return { width: Math.max(1, this.canvas.clientWidth), height: Math.max(1, this.canvas.clientHeight) };
  }

  private get sizeName(): string {
    return `${this.size.width}x${this.size.height}`;
  }

  /** 先用實際的視窗大小算，再放大或縮小；探頭的視窗很小，其他的佔滿螢幕。 */
  private get framing(): Framing {
    const { width, height } = this.size;
    const { shot } = this.entry;
    const peeking = shot === 'peek';
    const zoom = height / (peeking ? WINDOW.height : SCREEN_HEIGHT);
    const real = { width: width / zoom, height: height / zoom };
    const framing = framingOf(this.avatar.bust, real, real.width / 2, shot, peeking ? 0 : 1, this.part?.count);
    return { ...framing, scale: framing.scale * zoom, x: width / 2 };
  }

  private stageOf(framing: Framing): Stage {
    const { avatar: { bust, rig }, part, entry: { shot, shown } } = this;
    const [left, right] = exitsOf(bust, this.size, framing);
    const stage = { chibi: rig.chibi, slender: bust.slender, whole: shot === 'whole', exits: [left / bust.leg, right / bust.leg], seconds: shown } as const;
    return part ? { ...stage, party: { ...part, tall: bust.top / bust.leg } } : stage;
  }

  private soundIn(from: number, to: number): Sound | null {
    return soundBetween(ACTS[this.entry.act], this.stageOf(this.framing), from, to);
  }

  private pose(delta: number): void {
    const { framing } = this;
    const stage = this.stageOf(framing);
    const lowered = (1 - riseAt(this.entry, this.time)) * hidingDepth(this.avatar.bust, framing);
    const stand: Stand = (pose, step, down) => {
      aim(this.camera, this.size, framing, pose.step.along * this.avatar.bust.leg);
      this.avatar.update(step, this.camera, pose, down);
      this.hammer.follow(ACTS[this.entry.act].armed === true);
    };
    if (this.entry.act === 'crumbled') {
      this.lieDown(stage, stand);
      return this.stone.crumble(this.time);
    }
    if (this.entry.act === 'restored') return this.restore(delta, stage, lowered, stand);
    if (this.stone.frozen && this.time < PETRIFY.creep.to) this.stone.reset(); // 往回拉，或從頭開始
    if (!this.stone.frozen) stand(ACTS[this.entry.act].pose(this.time, stage), delta, lowered);
    if (this.entry.act === 'petrified') this.stone.petrify(this.time, lowered);
  }

  /** 從躺好的石頭開始；表情是慢慢變的，要演一小段才會到位。 */
  private lieDown(stage: Stage, stand: Stand): void {
    if (this.stone.frozen || !this.stone.ready) return;
    const stiff = ACTS.petrified.pose(PETRIFY.creep.to, stage);
    for (let warmed = 0; warmed < 1; warmed += STEP) stand(stiff, STEP, 0);
    this.stone.petrify(PETRIFY.still + STEP, 0);
  }

  private restore(delta: number, stage: Stage, lowered: number, stand: Stand): void {
    if (this.time < RESTORE.cheer) this.lieDown(stage, stand);
    this.stone.restore(this.time);
    if (!this.stone.frozen) stand(ACTS.restored.pose(this.time - RESTORE.cheer, stage), delta, lowered);
  }

  private restart(): void {
    this.time = 0;
    this.cracks.clear();
    if (this.trailed) this.startTrail();
  }

  private startTrail(): void {
    const { rise, shown } = this.entry;
    if (this.time < rise || this.time >= shown) return this.trail.stop(); // 還沒整個冒出來，或已經在縮下去了
    this.trail.start();
  }

  private follow(before: number, delta: number): void {
    const { rise, shown } = this.entry;
    if (this.trailed && before < rise && this.time >= rise) this.startTrail();
    if (before < shown && this.time >= shown) this.trail.stop();
    this.trail.update(delta);
  }
}
