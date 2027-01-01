import { MathUtils, type Object3D, PerspectiveCamera, Scene } from 'three';
import { WINDOW, windowName } from '../shared/windows';
import { Trail } from './avatar/afterimage/trail';
import { Avatar } from './avatar/avatar';
import { Hammer } from './avatar/hammer';
import { ACTS, type Sound, soundBetween, type Stage } from './avatar/calling';
import type { RigFactory } from './avatar/rig';
import { Stone } from './avatar/stone/stone';
import { CRUMBLE, RESTORE, restoringAt } from './avatar/stone/timing';
import { desktopWindow } from './bridge';
import { JOINT_SHOWN } from './company';
import { Cracks } from './cracks';
import { Dragging } from './dragging';
import { backOut, Entrance, SHOWN } from './entrance';
import { blocks } from './models';
import type { Painter } from './painter';
import { type Mood, STONE_TURN } from './patience';
import { createLights } from './scene/lights';
import css from './style.css?inline';
import { aim, crowdScale, exitsOf, type Framing, framingOf, hidingDepth, pixelOf, type Shot } from './view';

/** 淡出多久（毫秒）；要和 style.css 一致。 */
const FADE_MS = 400;
/** 相鄰的角色動作錯開幾秒，才不會整齊劃一。 */
const PHASE = 1.7;
/** 現身之前先演多久（秒）；頭髮和裙子從載入的姿勢垂下來要一點時間，直接出現會甩到臉上。 */
const WARM_UP = 2;
const WARM_UP_STEP = 1 / 30;
/** 佔滿螢幕時，名牌放大幾倍；比 TALL（像素）矮的螢幕照比例小一點，才不會蓋住臉。 */
const BIG_TAG = 2.4;
const TALL = 1040;
/** 變成石頭之前幾次出現就開始準備；要算好幾萬個三角形，分成小段慢慢做。 */
const STONE_EARLY = 3;
/** 收到回覆後，最多等多久（秒）知道是不是拒絕；平常 1 秒內就會知道。 */
const VERDICT = 2;
/** 名牌離視窗上緣至少多遠（像素）。 */
const TAG_MARGIN = 8;

let opened = 0;

function openWindow(name: string, title: string): Window {
  const view = window.open('about:blank', name, 'popup');
  if (!view) throw new Error('打不開角色的視窗');
  const { document: page } = view;
  page.title = title;
  page.documentElement.lang = document.documentElement.lang;
  page.head.append(Object.assign(page.createElement('style'), { textContent: css }));
  return view;
}

/** 桌面上的一個位子：自己的視窗、角色和名牌。 */
export class Seat {
  /** 視窗的名稱，每個人都不一樣。 */
  readonly id: string;
  private readonly view: Window;
  private readonly paper: CanvasRenderingContext2D;
  private readonly tag: HTMLElement;
  private readonly name: HTMLElement;
  private readonly plea: HTMLElement;
  private readonly hint: HTMLElement;
  private readonly note: HTMLElement;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(30, 1, 0.1, 100);
  private readonly dragging: Dragging;
  private readonly entrance: Entrance;
  private avatar: Avatar | null = null;
  private trail: Trail | null = null;
  private stone: Stone | null = null;
  private hammer: Hammer | null = null;
  private readonly cracks = new Cracks();
  /** 變成石頭後收到回覆，要演完才離開。refused：null = 還不知道是不是拒絕；seconds：演到第幾秒。 */
  private farewell: { readonly refused: boolean | null; readonly seconds: number } | null = null;
  /** 已經抽過要不要有殘影的是哪一次出現。 */
  private drawnFor: Mood | null = null;
  /** 抽中了，等整個人冒出來才開始留殘影。 */
  private lucky = false;
  /** 平常大小時，身體中心在現在這個視窗的哪裡（像素，從左邊算起）。 */
  private home = WINDOW.width / 2;
  private left = false;
  /** 上一張圖畫的時候，視窗多大。 */
  private painted = '';

  /** slot：第幾個位子，決定視窗放在哪裡；onCalm：佔滿螢幕時被點了一下；trailChance：每次出現時，會移動的動作有多少機率帶著殘影（0～1）。 */
  constructor(
    slot: number,
    private readonly painter: Painter,
    onCalm: () => void,
    private readonly trailChance: number,
  ) {
    this.id = windowName(slot, ++opened);
    this.view = openWindow(this.id, `VRM 授權提醒 ${slot + 1}`);
    const { document: page } = this.view;
    const canvas = page.createElement('canvas');
    const paper = canvas.getContext('2d');
    if (!paper) throw new Error('沒有辦法畫圖');
    this.paper = paper;
    this.name = page.createElement('strong');
    this.hint = Object.assign(page.createElement('small'), { textContent: '點我一下，先縮回去', hidden: true });
    this.tag = Object.assign(page.createElement('div'), { className: 'tag' });
    this.plea = Object.assign(page.createElement('span'), { textContent: '需要你授權' });
    this.tag.append(this.name, this.plea, this.hint);
    this.note = Object.assign(page.createElement('div'), { className: 'note', hidden: true });
    page.body.append(canvas, this.tag, this.note);

    const frame = desktopWindow(this.id);
    this.dragging = new Dragging(canvas, frame, onCalm);
    this.entrance = new Entrance(slot * PHASE, async (big, { party }) => {
      this.home = await frame.expand(big, party?.host);
    });

    this.scene.add(...createLights());
  }

  /** 視窗已經被關掉，不能再用了。 */
  get closed(): boolean {
    return this.view.closed;
  }

  /** 角色已經在桌面上，看得到；在系統匣選「暫時不要出現」時不算。 */
  get visible(): boolean {
    return this.avatar !== null && !this.closed && !this.view.document.hidden;
  }

  /** 還在演離開的動作，要繼續 update；演完視窗會自己關掉。 */
  get departing(): boolean {
    return this.farewell !== null;
  }

  /** 已經縮到看不見了。 */
  get ducked(): boolean {
    return this.entrance.ducked;
  }

  /** 變成石頭躺好了，不會再有動作和聲音。 */
  get still(): boolean {
    return this.stone?.still ?? false;
  }

  /** 角色載入好就出現；模型壞掉時改用方塊人。 */
  async fill(model: RigFactory): Promise<void> {
    const create = async (from: RigFactory) => new Avatar(await from());
    const avatar = await create(model).catch((error: unknown) => {
      console.error('角色載入失敗，改用方塊人', error);
      return create(blocks);
    });
    if (this.left) return avatar.dispose(); // 還沒載入好，你就已經回覆了
    this.scene.add(avatar.rig.root);
    this.avatar = avatar;
    for (let time = 0; time < WARM_UP; time += WARM_UP_STEP) this.pose(avatar, WARM_UP_STEP);
    const prepare = (object: Object3D) => this.painter.prepare(object, this.scene, this.camera);
    this.trail = new Trail(avatar, this.scene, this.camera, prepare);
    this.stone = new Stone(avatar, this.scene, prepare);
    this.hammer = new Hammer(avatar, this.scene);
    prepare(this.hammer.object).catch((error: unknown) => console.error('槌子準備失敗，第一次出現時可能會停一下', error));
    this.view.document.body.classList.add('here');
  }

  /** name：哪個 session；note：角色上方的一行小字，沒有話說時是空的。 */
  label(name: string, note: string): void {
    this.name.textContent = name;
    this.note.textContent = note;
    this.note.hidden = note === '';
  }

  /** 不是有人在等，只是出來打個招呼，讓你知道程式開著。 */
  greet(): void {
    this.label('已經啟動', '');
    this.plea.textContent = '需要你授權時再出來';
    this.tag.classList.add('greeting');
  }

  /** 演一小段再畫出來；有該發出的聲音時回傳。mood：null 是縮下去就不再出來。clock：一起演的動作該演到第幾秒。 */
  update(delta: number, mood: Mood | null, clock?: number): Sound | null {
    if (this.farewell) return this.depart(delta);
    if (!this.avatar || !this.visible) return null; // 藏起來時不用畫
    const { mood: before, seconds } = this.entrance;
    this.entrance.update(delta, mood && this.possible(mood), clock);
    const asleep = this.still;
    this.pose(this.avatar, delta);
    this.playTrail(delta);
    this.dragging.big = this.entrance.big;
    this.placeTag(this.avatar);
    // 石頭可能會躺一整晚：畫面都一樣，就留著上一張；滑鼠動了才重畫，看有沒有碰到。
    const { width, height } = this.size;
    const canvas = `${width}x${height}`;
    if (canvas !== this.painted) this.cracks.clear(); // 位置是照原本的大小算的
    if (!asleep || !this.still || this.dragging.stirred || this.cracks.count > 0 || canvas !== this.painted) {
      this.cracks.update(delta);
      this.paint();
      this.dragging.update(this.painter.isDrawn);
      this.painted = canvas;
    }
    const quiet = this.entrance.leaving || this.entrance.mood !== before;
    const sound = quiet ? null : soundBetween(ACTS[before.act], this.stageOf(this.avatar, this.framingOf(this.avatar)), seconds, this.entrance.seconds);
    if (sound === 'smash') this.crack();
    return sound;
  }

  /** 收到回覆了。已經變成石頭的，等 answered 再演完離開的動作（departing）；其他的直接離開。 */
  leave(): void {
    this.left = true;
    if (!this.stone?.frozen || !this.visible) return this.vanish();
    this.dragging.stop(); // 佔滿螢幕時，離開的途中就要能點到後面
    this.plea.textContent = '收到回覆';
    this.farewell = { refused: null, seconds: 0 };
  }

  /** 知道是允許還是拒絕了：允許就重組回來，拒絕就碎掉。 */
  answered(refused: boolean): void {
    if (this.farewell?.refused !== null) return; // 沒有在等，或已經開始演了
    this.farewell = { refused, seconds: 0 };
    this.tag.classList.add(refused ? 'crumbling' : 'restoring');
    if (refused) this.plea.textContent = '被拒絕了';
  }

  /** 淡出後關掉視窗；最後一張圖留在視窗上，角色可以先丟掉。 */
  private vanish(): void {
    this.farewell = null;
    this.trail?.dispose();
    this.trail = null;
    this.stone?.dispose();
    this.stone = null;
    this.hammer?.dispose();
    this.hammer = null;
    this.avatar?.dispose();
    this.avatar = null;
    if (this.closed) return;
    this.dragging.stop();
    this.view.document.body.classList.remove('here');
    setTimeout(() => this.view.close(), FADE_MS);
  }

  private get size() {
    return { width: this.view.innerWidth, height: this.view.innerHeight };
  }

  private paint(): void {
    this.painter.paint(this.scene, this.camera, this.paper, this.size);
    this.cracks.draw(this.paper, this.size);
  }

  /** 槌子現在打到的地方裂開；下一張圖就看得到。 */
  private crack(): void {
    if (!this.hammer) return;
    const { x, y } = pixelOf(this.hammer.face, this.camera, this.size);
    this.cracks.add(x, y, this.size);
  }

  /** 收到回覆之後演一小段；演完就離開。 */
  private depart(delta: number): Sound | null {
    if (this.farewell?.refused === null && this.farewell.seconds >= VERDICT) this.answered(false);
    const { avatar, stone, farewell } = this;
    if (!avatar || !stone || !farewell || !this.visible) return this.vanish(), null;
    const { refused, seconds: before } = farewell;
    const seconds = before + delta;
    this.farewell = { refused, seconds };
    let sound: Sound | null = null;
    if (refused === null) {
      // 可能才倒到一半，要繼續倒。
      this.entrance.update(delta, this.entrance.mood);
      this.pose(avatar, delta);
    } else if (seconds >= (refused ? CRUMBLE.end : RESTORE.end)) {
      return this.vanish(), null;
    } else if (refused) {
      stone.crumble(seconds);
      sound = soundBetween(ACTS.crumbled, this.stageOf(avatar, this.framingOf(avatar)), before, seconds);
    } else this.restore(avatar, stone, delta, seconds);
    this.placeTag(avatar);
    this.cracks.update(delta);
    this.paint();
    return sound;
  }

  /** 石頭 → 網格 → 本尊 → 開心地跳一下 → 縮下去。 */
  private restore(avatar: Avatar, stone: Stone, delta: number, seconds: number): void {
    stone.restore(seconds);
    const rise = 1 - MathUtils.clamp((seconds - RESTORE.duck) / (RESTORE.end - RESTORE.duck), 0, 1);
    const framing = this.framingOf(avatar);
    if (!stone.frozen) {
      const pose = ACTS.restored.pose(seconds - RESTORE.cheer, this.stageOf(avatar, framing));
      avatar.update(delta, this.camera, pose, (1 - backOut(rise)) * hidingDepth(avatar.bust, framing));
    }
    const { done } = restoringAt(seconds);
    this.plea.textContent = done < 1 ? `重組中 ${Math.floor(done * 100)}%` : '重組完成';
  }

  /** 石頭還沒準備好（或做不出來）時，先繼續拍螢幕。 */
  private possible(mood: Mood): Mood {
    if (mood.turn >= STONE_TURN - STONE_EARLY) this.stone?.warm();
    if (mood.act !== 'petrified' || this.stone?.ready) return mood;
    return { act: 'knocking', whole: false, growth: 1, turn: STONE_TURN - 0.5 };
  }

  /** 會移動的動作，每次出現時抽一次要不要帶著殘影；縮下去時收掉。 */
  private playTrail(delta: number): void {
    const { leaving, mood, risen } = this.entrance;
    if (leaving) {
      this.lucky = false;
      this.trail?.stop();
    } else if (mood !== this.drawnFor) {
      this.drawnFor = mood;
      this.lucky = ACTS[mood.act].travels === true && Math.random() < this.trailChance;
      if (this.lucky) this.trail?.warm();
    }
    if (this.lucky && risen) {
      this.lucky = false;
      this.trail?.start();
    }
    this.trail?.update(delta);
  }

  private pose(avatar: Avatar, delta: number): void {
    const { mood: { act }, seconds, rise } = this.entrance;
    const framing = this.framingOf(avatar);
    const pose = ACTS[act].pose(seconds, this.stageOf(avatar, framing));
    const lowered = (1 - rise) * hidingDepth(avatar.bust, framing);
    aim(this.camera, this.size, framing, pose.step.along * avatar.bust.leg);
    if (act !== 'petrified') this.stone?.reset();
    if (!this.stone?.frozen) avatar.update(delta, this.camera, pose, lowered);
    if (act === 'petrified') this.stone?.petrify(seconds, lowered);
    this.hammer?.follow(ACTS[act].armed === true);
  }

  private framingOf({ bust }: Avatar): Framing {
    const { mood: { whole, growth, party }, big } = this.entrance;
    const shot: Shot = whole ? 'whole' : big ? 'half' : 'peek';
    return framingOf(bust, this.size, this.home, shot, growth, party?.count);
  }

  private stageOf({ bust, rig: { chibi } }: Avatar, framing: Framing): Stage {
    const [left, right] = exitsOf(bust, this.size, framing);
    const { whole, party } = this.entrance.mood;
    const stage = { chibi, slender: bust.slender, whole, exits: [left / bust.leg, right / bust.leg], seconds: SHOWN } as const;
    return party ? { ...stage, seconds: JOINT_SHOWN, party: { index: party.index, count: party.count, tall: bust.top / bust.leg } } : stage;
  }

  /** 名牌跟著頭頂，佔滿螢幕時跟著變大，但不會跑出上緣。 */
  private placeTag(avatar: Avatar): void {
    const crown = this.stone?.crown ?? avatar.crown;
    const { height } = this.size;
    const { big, rise, mood: { growth, party } } = this.entrance;
    const scale = MathUtils.lerp(1, BIG_TAG * Math.min(1, height / TALL) * crowdScale(party?.count ?? 1), growth);
    const { x, y } = pixelOf(crown, this.camera, this.size);
    const lowest = this.tag.offsetHeight * scale + TAG_MARGIN;
    this.hint.hidden = !big || this.farewell !== null;
    this.tag.style.opacity = `${Math.min(1, rise * 3)}`; // 名牌比頭高，人躲下去時還會露出一截
    this.tag.style.scale = `${scale}`;
    this.tag.style.left = `${x}px`;
    this.tag.style.top = `${Math.max(lowest, y - TAG_MARGIN)}px`;
  }
}
