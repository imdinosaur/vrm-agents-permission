import { Box3, DirectionalLight, Group, HemisphereLight, PerspectiveCamera, Scene, Vector3 } from 'three';
import { WINDOW, windowName } from '../shared/windows';
import { Avatar } from './avatar/avatar';
import type { RigFactory } from './avatar/rig';
import { desktopWindow } from './bridge';
import { Dragging } from './dragging';
import { blocks } from './models';
import type { Painter } from './painter';
import { disposeFurniture, furnitureFor } from './scene/furniture';
import css from './style.css?inline';
import { aimAtSeat } from './view';

/** 淡出多久（毫秒）；要和 style.css 一致。 */
const FADE_MS = 400;
/** 相鄰的角色動作錯開幾秒，才不會整齊劃一。 */
const PHASE = 1.7;
/** 現身之前先演多久（秒）；頭髮和裙子從載入的姿勢垂下來要一點時間，直接出現會甩到臉上。 */
const WARM_UP = 2;
const WARM_UP_STEP = 1 / 30;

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

/** 坐在這個位子上的人和桌椅。 */
interface Occupant {
  readonly avatar: Avatar;
  readonly furniture: Group;
}

/** 桌面上的一個位子：自己的視窗、角色和名牌。 */
export class Seat {
  private readonly view: Window;
  private readonly paper: CanvasRenderingContext2D;
  private readonly tag: HTMLElement;
  private readonly name: HTMLElement;
  private readonly note: HTMLElement;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(30, 1, 0.1, 100);
  private readonly dragging: Dragging;
  private occupant: Occupant | null = null;
  private left = false;

  /** slot：第幾個位子，決定視窗放在哪裡和椅子的顏色。 */
  constructor(
    private readonly slot: number,
    private readonly painter: Painter,
  ) {
    const windowId = windowName(slot, ++opened);
    this.view = openWindow(windowId, `VRM 授權提醒 ${slot + 1}`);
    const { document: page } = this.view;
    const canvas = page.createElement('canvas');
    const paper = canvas.getContext('2d');
    if (!paper) throw new Error('沒有辦法畫圖');
    this.paper = paper;
    this.name = page.createElement('strong');
    this.tag = Object.assign(page.createElement('div'), { className: 'tag' });
    this.tag.append(this.name, Object.assign(page.createElement('span'), { textContent: '需要你授權' }));
    this.note = Object.assign(page.createElement('div'), { className: 'note', hidden: true });
    page.body.append(canvas, this.tag, this.note);
    this.dragging = new Dragging(canvas, desktopWindow(windowId));

    const sun = new DirectionalLight('#fff4e5', 2.4);
    sun.position.set(3, 6, 4.5);
    this.scene.add(sun, new HemisphereLight('#ffffff', '#d5c8b8', 1.5));
  }

  /** 視窗已經被關掉，不能再用了。 */
  get closed(): boolean {
    return this.view.closed;
  }

  /** 角色載入好就出現；模型壞掉時改用方塊人。 */
  async fill(model: RigFactory): Promise<void> {
    const create = async (from: RigFactory) => new Avatar(await from(), this.slot * PHASE);
    const avatar = await create(model).catch((error: unknown) => {
      console.error('角色載入失敗，改用方塊人', error);
      return create(blocks);
    });
    if (this.left) return avatar.dispose(); // 還沒載入好，你就已經回覆了
    const furniture = furnitureFor(avatar.proportions, this.slot);
    aimAtSeat(this.camera, WINDOW, avatar.proportions.topHeight, new Box3().setFromObject(furniture));
    this.scene.add(avatar.rig.root, furniture);
    for (let time = 0; time < WARM_UP; time += WARM_UP_STEP) avatar.update(WARM_UP_STEP, this.camera);
    this.occupant = { avatar, furniture };
    this.view.document.body.classList.add('here');
  }

  /** name：哪個 session；note：角色上方的一行小字，沒有話說時是空的。 */
  label(name: string, note: string): void {
    this.name.textContent = name;
    this.note.textContent = note;
    this.note.hidden = note === '';
  }

  update(delta: number): void {
    if (!this.occupant || this.closed || this.view.document.hidden) return; // 藏起來時不用畫
    const { avatar } = this.occupant;
    avatar.update(delta, this.camera);
    this.painter.paint(this.scene, this.camera, this.paper);
    this.dragging.update(this.painter.isDrawn);
    const { x, y } = new Vector3(0, avatar.labelHeight, 0).project(this.camera);
    this.tag.style.left = `${((x + 1) / 2) * WINDOW.width}px`;
    this.tag.style.top = `${((1 - y) / 2) * WINDOW.height}px`;
  }

  /** 淡出後關掉視窗；最後一張圖留在視窗上，角色可以先丟掉。 */
  leave(): void {
    this.left = true;
    if (this.occupant) {
      this.occupant.avatar.dispose();
      disposeFurniture(this.occupant.furniture);
      this.occupant = null;
    }
    if (this.closed) return;
    this.view.document.body.classList.remove('here');
    setTimeout(() => this.view.close(), FADE_MS);
  }
}
