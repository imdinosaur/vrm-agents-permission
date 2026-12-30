import { PerspectiveCamera, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { WINDOW } from '../shared/windows';
import { detailOf } from '../src/painter';
import { aim, framingOf, hidingDepth, type Shot } from '../src/view';

const SCREEN = { width: 1920, height: 1040 };
const BODIES = { 一般: { neck: 1.35, top: 1.6, head: 0.25, leg: 0.8 }, Q版: { neck: 0.49, top: 1, head: 0.51, leg: 0.2 } };
const SHOTS: readonly Shot[] = ['peek', 'half', 'whole'];

/** 身體中線上某個高度，在視窗的哪裡（像素，從左上角算起）。 */
function pixelOf(camera: PerspectiveCamera, y: number, { width, height }: typeof SCREEN) {
  const at = new Vector3(0, y, 0).project(camera);
  return { x: ((at.x + 1) / 2) * width, y: ((1 - at.y) / 2) * height };
}

it.each(Object.entries(BODIES))('%s身材探頭時大小差不多，下緣剛好切在脖子下面', (_, bust) => {
  const camera = new PerspectiveCamera(30);
  const framing = framingOf(bust, WINDOW, WINDOW.width / 2, 'peek', 0);
  aim(camera, WINDOW, framing);
  const [top, neck, cut] = [bust.top, bust.neck, framing.cut].map((y) => pixelOf(camera, y, WINDOW));
  expect(neck!.y - top!.y).toBeCloseTo(170);
  expect(cut!.y).toBeCloseTo(WINDOW.height);
  expect(neck!.y).toBeLessThan(WINDOW.height);
  expect(top!.x).toBeCloseTo(WINDOW.width / 2);
  expect(top!.y).toBeGreaterThan(60); // 上面放得下名牌
});

it.each(Object.entries(BODIES))('%s身材的上半身和全身輪流出現，也每次都比上次大，最後在螢幕中央、和螢幕一樣高', (_, bust) => {
  const camera = new PerspectiveCamera(30);
  const heights = [0, 0.2, 0.4, 0.6, 0.8, 1].map((growth, index) => {
    aim(camera, SCREEN, framingOf(bust, SCREEN, 1700, index % 2 ? 'whole' : 'half', growth));
    const top = pixelOf(camera, bust.top, SCREEN);
    if (growth === 0) expect(top.x).toBeCloseTo(1700);
    if (growth === 1) expect(top.x).toBeCloseTo(960);
    return SCREEN.height - top.y;
  });
  heights.slice(1).forEach((height, index) => expect(height).toBeGreaterThan(heights[index]! * 1.1));
  expect(heights[0]).toBeLessThan(300);
  expect(heights.at(-1)).toBeGreaterThan(SCREEN.height * 0.9);
});

it('看全身時，腳踩在螢幕下緣', () => {
  const camera = new PerspectiveCamera(30);
  for (const bust of Object.values(BODIES)) {
    aim(camera, SCREEN, framingOf(bust, SCREEN, 960, 'whole', 1));
    const feet = pixelOf(camera, 0, SCREEN).y;
    expect(feet).toBeLessThan(SCREEN.height);
    expect(feet).toBeGreaterThan(SCREEN.height * 0.95);
  }
});

it('躲下去時頭頂完全在下緣以下', () => {
  for (const bust of Object.values(BODIES)) {
    for (const shot of SHOTS) {
      const framing = framingOf(bust, SCREEN, 0, shot, 0);
      expect(bust.top - hidingDepth(bust, framing)).toBeLessThan(framing.cut);
    }
  }
});

it('角色小的時候畫得比較細，佔滿螢幕時不會超過顯示卡負擔得起的像素', () => {
  expect(detailOf(WINDOW, 1)).toBe(2);
  expect(detailOf(WINDOW, 2)).toBe(3);
  for (const size of [SCREEN, { width: 3840, height: 2080 }]) {
    expect(size.width * size.height * detailOf(size, 1) ** 2).toBeLessThanOrEqual(2_500_001);
  }
});
