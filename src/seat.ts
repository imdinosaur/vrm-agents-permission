import { DirectionalLight, HemisphereLight, MathUtils, PerspectiveCamera, Scene, Vector3 } from 'three';
import { WINDOW, windowName } from '../shared/windows';
import { Avatar } from './avatar/avatar';
import { ACTS, type Sound, soundBetween } from './avatar/calling';
import type { RigFactory } from './avatar/rig';
import { desktopWindow } from './bridge';
import { Dragging } from './dragging';
import { Entrance } from './entrance';
import { blocks } from './models';
import type { Painter } from './painter';
import type { Mood } from './patience';
import css from './style.css?inline';
import { aim, framingOf, hidingDepth, type Shot } from './view';

/** 淡出多久（毫秒）；要和 style.css 一致。 */
const FADE_MS = 400;
/** 相鄰的角色動作錯開幾秒，才不會整齊劃一。 */
const PHASE = 1.7;
/** 現身之前先演多久（秒）；頭髮和裙子從載入的姿勢垂下來要一點時間，直接出現會甩到臉上。 */
const WARM_UP = 2;
const WARM_UP_STEP = 1 / 30;
/** 佔滿螢幕時，名牌放大幾倍。 */
const BIG_TAG = 2.4;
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
  private readonly view: Window;
  private readonly paper: CanvasRenderingContext2D;
  private readonly tag: HTMLElement;
  private readonly name: HTMLElement;
  private readonly hint: HTMLElement;
  private readonly note: HTMLElement;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(30, 1, 0.1, 100);
  private readonly dragging: Dragging;
  private readonly entrance: Entrance;
  private avatar: Avatar | null = null;
  /** 平常大小時，身體中心在現在這個視窗的哪裡（像素，從左邊算起）。 */
  private home = WINDOW.width / 2;
  private left = false;

  /** slot：第幾個位子，決定視窗放在哪裡；onCalm：佔滿螢幕時被點了一下。 */
  constructor(
    slot: number,
    private readonly painter: Painter,
    onCalm: () => void,
  ) {
    const windowId = windowName(slot, ++opened);
    this.view = openWindow(windowId, `VRM 授權提醒 ${slot + 1}`);
    const { document: page } = this.view;
    const canvas = page.createElement('canvas');
    const paper = canvas.getContext('2d');
    if (!paper) throw new Error('沒有辦法畫圖');
    this.paper = paper;
    this.name = page.createElement('strong');
    this.hint = Object.assign(page.createElement('small'), { textContent: '點我一下，先縮回去', hidden: true });
    this.tag = Object.assign(page.createElement('div'), { className: 'tag' });
    this.tag.append(this.name, Object.assign(page.createElement('span'), { textContent: '需要你授權' }), this.hint);
    this.note = Object.assign(page.createElement('div'), { className: 'note', hidden: true });
    page.body.append(canvas, this.tag, this.note);

    const frame = desktopWindow(windowId);
    this.dragging = new Dragging(canvas, frame, onCalm);
    this.entrance = new Entrance(slot * PHASE, async (big) => {
      this.home = await frame.expand(big);
    });

    const sun = new DirectionalLight('#fff4e5', 2.4);
    sun.position.set(3, 6, 4.5);
    this.scene.add(sun, new HemisphereLight('#ffffff', '#d5c8b8', 1.5));
  }

  /** 視窗已經被關掉，不能再用了。 */
  get closed(): boolean {
    return this.view.closed;
  }

  /** 角色已經在桌面上，看得到；在系統匣選「暫時不要出現」時不算。 */
  get visible(): boolean {
    return this.avatar !== null && !this.closed && !this.view.document.hidden;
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
    this.view.document.body.classList.add('here');
  }

  /** name：哪個 session；note：角色上方的一行小字，沒有話說時是空的。 */
  label(name: string, note: string): void {
    this.name.textContent = name;
    this.note.textContent = note;
    this.note.hidden = note === '';
  }

  /** 演一小段再畫出來；有該發出的聲音時回傳。 */
  update(delta: number, mood: Mood): Sound | null {
    if (!this.avatar || !this.visible) return null; // 藏起來時不用畫
    const { mood: before, seconds } = this.entrance;
    this.entrance.update(delta, mood);
    this.pose(this.avatar, delta);
    this.painter.paint(this.scene, this.camera, this.paper, this.size);
    this.dragging.big = this.entrance.big;
    this.dragging.update(this.painter.isDrawn);
    this.placeTag(this.avatar);
    const quiet = this.entrance.leaving || this.entrance.mood !== before;
    return quiet ? null : soundBetween(ACTS[before.act], seconds, this.entrance.seconds);
  }

  /** 淡出後關掉視窗；最後一張圖留在視窗上，角色可以先丟掉。 */
  leave(): void {
    this.left = true;
    this.avatar?.dispose();
    this.avatar = null;
    if (this.closed) return;
    this.dragging.stop(); // 佔滿螢幕時，淡出的途中就要能點到後面
    this.view.document.body.classList.remove('here');
    setTimeout(() => this.view.close(), FADE_MS);
  }

  private get size() {
    return { width: this.view.innerWidth, height: this.view.innerHeight };
  }

  private pose(avatar: Avatar, delta: number): void {
    const { mood: { act, whole, growth }, seconds, big, rise } = this.entrance;
    const shot: Shot = whole ? 'whole' : big ? 'half' : 'peek';
    const framing = framingOf(avatar.bust, this.size, this.home, shot, growth);
    aim(this.camera, this.size, framing);
    const pose = ACTS[act].pose(seconds, { chibi: avatar.rig.chibi, whole });
    avatar.update(delta, this.camera, pose, (1 - rise) * hidingDepth(avatar.bust, framing));
  }

  /** 名牌跟著頭頂，佔滿螢幕時跟著變大，但不會跑出上緣。 */
  private placeTag({ topNow }: Avatar): void {
    const { width, height } = this.size;
    const { big, mood: { growth } } = this.entrance;
    const scale = MathUtils.lerp(1, BIG_TAG, growth);
    const { x, y } = new Vector3(0, topNow, 0).project(this.camera);
    const lowest = this.tag.offsetHeight * scale + TAG_MARGIN;
    this.hint.hidden = !big;
    this.tag.style.scale = `${scale}`;
    this.tag.style.left = `${((x + 1) / 2) * width}px`;
    this.tag.style.top = `${Math.max(lowest, ((1 - y) / 2) * height - TAG_MARGIN)}px`;
  }
}
