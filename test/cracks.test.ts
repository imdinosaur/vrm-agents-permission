import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CRACK, Cracks, shatter } from '../src/cracks';

const SCREEN = { width: 1920, height: 1040 };

/** 每次都一樣的亂數（0～1）。 */
function dice(seed: number): () => number {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

/** 只記得畫到多遠的 Path2D；測試環境沒有真的。 */
class FakePath {
  reach = 0;
  moveTo(x: number, y: number): void {
    this.reach = Math.max(this.reach, Math.hypot(x, y));
  }
  lineTo(x: number, y: number): void {
    this.moveTo(x, y);
  }
  closePath(): void {}
}

/** 畫一次，回傳每個裂痕畫在哪裡、多大、多不透明。 */
function drawn(cracks: Cracks, detail = 1) {
  const found: { x: number; y: number; reach: number; alpha: number }[] = [];
  let [scale, x, y] = [1, 0, 0];
  const paper = {
    canvas: { height: SCREEN.height * detail },
    globalAlpha: 1,
    save() {},
    restore() {},
    fill() {},
    setTransform: (a: number, _b: number, _c: number, _d: number, e: number, f: number) => ([scale, x, y] = [a, e, f]),
    stroke: (path: FakePath) => found.push({ x, y, reach: path.reach * scale, alpha: paper.globalAlpha }),
  };
  cracks.draw(paper as unknown as CanvasRenderingContext2D, SCREEN);
  const places = [...new Set(found.map((one) => `${one.x},${one.y}`))];
  return places.map((place) => {
    const same = found.filter((one) => `${one.x},${one.y}` === place);
    return { ...same[0]!, reach: Math.max(...same.map(({ reach }) => reach)) };
  });
}

beforeEach(() => void vi.stubGlobal('Path2D', FakePath));
afterEach(() => void vi.unstubAllGlobals());

it.each([1, 7, 42, 999])('裂痕從中心往四面八方裂開，每次都不一樣（亂數 %i）', (seed) => {
  const { thick, thin, shards } = shatter(dice(seed));
  expect(thick.length).toBeGreaterThanOrEqual(9);
  for (const line of thick) expect(Math.hypot(...line[0]!)).toBe(0);
  const angles = thick.map((line) => Math.atan2(line[1]![1], line[1]![0])).sort((a, b) => a - b);
  angles.slice(1).forEach((angle, index) => expect(angle - angles[index]!).toBeLessThan(Math.PI / 2)); // 沒有一大塊是空的
  for (const [x, y] of [...thick, ...thin].flat()) expect(Math.hypot(x, y)).toBeLessThan(1.5);
  expect(shards.length).toBeGreaterThan(0);
  expect(shatter(dice(seed + 1)).thick).not.toEqual(thick);
});

it('裂在敲到的地方，連續敲會越裂越大；畫得比較細時位置和大小跟著放大', () => {
  const cracks = new Cracks(() => 0.5);
  for (const x of [300, 600, 900]) cracks.add(x, 400, SCREEN);
  cracks.update(1);
  const marks = drawn(cracks);
  expect(marks.map(({ x, y }) => [x, y])).toEqual([[300, 400], [600, 400], [900, 400]]);
  expect(marks[1]!.reach).toBeGreaterThan(marks[0]!.reach);
  expect(marks[2]!.reach).toBeGreaterThan(marks[1]!.reach);
  const [fine] = drawn(cracks, 2);
  expect(fine).toMatchObject({ x: 600, y: 800 });
  expect(fine!.reach).toBeCloseTo(marks[0]!.reach * 2);
});

it('一下子裂開，停一陣子，再慢慢消失', () => {
  const cracks = new Cracks(dice(3));
  cracks.add(500, 500, SCREEN);
  const first = drawn(cracks)[0]!;
  cracks.update(CRACK.spread);
  const open = drawn(cracks)[0]!;
  expect(open.reach).toBeGreaterThan(first.reach);
  cracks.update(CRACK.stay - CRACK.spread - 0.01);
  expect(drawn(cracks)[0]).toMatchObject({ reach: open.reach, alpha: 1 });
  cracks.update(CRACK.fade / 2);
  expect(drawn(cracks)[0]!.alpha).toBeLessThan(0.6);
  cracks.update(CRACK.fade);
  expect(cracks.count).toBe(0);
});

it('視窗改變大小時全部拿掉', () => {
  const cracks = new Cracks(dice(3));
  cracks.add(500, 500, SCREEN);
  cracks.clear();
  expect(drawn(cracks)).toHaveLength(0);
});
