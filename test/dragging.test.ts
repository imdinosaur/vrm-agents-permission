import { beforeEach, expect, it } from 'vitest';
import { Dragging } from '../src/dragging';

/** 測試不開瀏覽器，只需要事件和游標的樣子。 */
class FakeSurface extends EventTarget {
  readonly style = { cursor: '' };
  readonly ownerDocument = { documentElement: new EventTarget() };
  captured: number | null = null;
  setPointerCapture(id: number): void {
    this.captured = id;
  }
}

/** 角色畫在 x = 100 的右邊。 */
const isDrawn = (x: number) => x >= 100;

let surface: FakeSurface;
let calls: string[];
let dragging: Dragging;
const page = (type: string, fields: object = {}) =>
  surface.ownerDocument.documentElement.dispatchEvent(Object.assign(new Event(type), fields));
const onSurface = (type: string, fields: object = {}) => surface.dispatchEvent(Object.assign(new Event(type), fields));
const moveTo = (x: number) => {
  page('pointermove', { clientX: x, clientY: 50 });
  dragging.update(isDrawn);
};
const press = (button = 0) => onSurface('pointerdown', { button, pointerId: 7 });

beforeEach(() => {
  surface = new FakeSurface();
  calls = [];
  dragging = new Dragging(surface as unknown as HTMLElement, {
    catchMouse: (on) => calls.push(on ? '接住' : '穿透'),
    grab: () => calls.push('拿起'),
    release: () => calls.push('放開'),
  }, () => calls.push('安靜'));
});

it('碰到角色才接住滑鼠，離開就穿透；沒有改變時不重複通知', () => {
  moveTo(20);
  expect(calls).toEqual([]);
  moveTo(150);
  moveTo(160);
  expect(calls).toEqual(['接住']);
  expect(surface.style.cursor).toBe('grab');
  moveTo(20);
  expect(calls).toEqual(['接住', '穿透']);
  expect(surface.style.cursor).toBe('');
});

it('滑鼠離開視窗時穿透', () => {
  moveTo(150);
  page('pointerleave');
  dragging.update(isDrawn);
  expect(calls).toEqual(['接住', '穿透']);
});

it('滑鼠沒動，角色自己移開時也會穿透', () => {
  moveTo(150);
  dragging.update(() => false);
  expect(calls).toEqual(['接住', '穿透']);
});

it('按住拖走，拖到一半不會放掉滑鼠，放開才停', () => {
  moveTo(150);
  press();
  expect(surface.captured).toBe(7);
  expect(surface.style.cursor).toBe('grabbing');
  moveTo(20); // 拖得比視窗快，滑鼠暫時不在角色身上
  expect(calls).toEqual(['接住', '拿起']);
  onSurface('lostpointercapture');
  expect(calls).toEqual(['接住', '拿起', '放開']);
  dragging.update(isDrawn);
  expect(calls.at(-1)).toBe('穿透');
});

it('佔滿螢幕時不能拖，點一下就請他安靜', () => {
  dragging.big = true;
  moveTo(150);
  expect(surface.style.cursor).toBe('pointer');
  press();
  expect(calls).toEqual(['接住', '安靜']);
});

it('拖到一半變大時先放開', () => {
  moveTo(150);
  press();
  dragging.big = true;
  dragging.update(isDrawn);
  expect(calls).toEqual(['接住', '拿起', '放開']);
});

it('離開時不再擋住滑鼠', () => {
  moveTo(150);
  dragging.stop();
  expect(calls).toEqual(['接住', '穿透']);
});

it('右鍵，或沒有碰到角色時，不會拿起來', () => {
  moveTo(150);
  press(2);
  moveTo(20);
  press();
  expect(calls).not.toContain('拿起');
});

it('記得滑鼠有沒有動過，看過一次就算沒動；畫面都一樣的時候，才知道要不要重新看', () => {
  expect(dragging.stirred).toBe(false);
  page('pointermove', { clientX: 150, clientY: 50 });
  expect(dragging.stirred).toBe(true);
  dragging.update(isDrawn);
  expect(dragging.stirred).toBe(false);
  page('pointerleave');
  expect(dragging.stirred).toBe(true);
});
