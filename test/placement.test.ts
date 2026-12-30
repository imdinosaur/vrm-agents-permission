import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { freeSpot, settle, standingY } from '../electron/placement';
import { readSpots, writeSpots } from '../electron/rememberedSpots';
import { slotOf, WINDOW, windowName } from '../shared/windows';

const MAIN = { x: 0, y: 0, width: 1920, height: 1040 };
/** 主螢幕左邊的副螢幕，座標是負的。 */
const LEFT = { x: -1920, y: 0, width: 1920, height: 1040 };
const FLOOR = 1040 - WINDOW.height;

describe('新來的站在哪裡', () => {
  it('第一個在右下角，底部貼齊工作列上緣', () => {
    const { x, y } = freeSpot(MAIN, []);
    expect(y).toBe(FLOOR);
    expect(x + WINDOW.width).toBeLessThan(1920);
    expect(x + WINDOW.width).toBeGreaterThan(1880);
  });

  it('工作列在上方或左邊時，螢幕可用的範圍不是從 0 開始', () => {
    const { x, y } = freeSpot({ x: 62, y: 40, width: 1858, height: 1040 }, []);
    expect(y + WINDOW.height).toBe(1080);
    expect(x + WINDOW.width).toBeLessThan(1920);
  });

  it('從右邊一個一個往左排，六個人都不重疊', () => {
    const taken = [freeSpot(MAIN, [])];
    while (taken.length < 6) taken.push(freeSpot(MAIN, taken));
    const columns = taken.map(({ x }) => x);
    expect(columns).toEqual(columns.toSorted((a, b) => b - a));
    expect(new Set(columns).size).toBe(6);
    expect(Math.min(...columns)).toBeGreaterThanOrEqual(0);
  });

  it('先補中間空出來的；被拖到上面的人不佔工作列上的位置', () => {
    const first = freeSpot(MAIN, []);
    const second = freeSpot(MAIN, [first]);
    const third = freeSpot(MAIN, [first, second]);
    expect(freeSpot(MAIN, [first, third])).toEqual(second);
    expect(freeSpot(MAIN, [{ ...first, y: 100 }])).toEqual(first);
  });

  it('排滿時仍然有地方站', () => {
    const narrow = { x: 0, y: 0, width: 500, height: 800 };
    const first = freeSpot(narrow, []);
    expect(freeSpot(narrow, [first])).toEqual(first);
  });
});

describe('放開之後', () => {
  it('留在放開的地方', () => {
    expect(settle({ x: 700, y: 300 }, MAIN)).toEqual({ x: 700, y: 300 });
    expect(settle({ x: -1500, y: 300 }, LEFT)).toEqual({ x: -1500, y: 300 });
  });

  it('不會跑到螢幕外面', () => {
    expect(settle({ x: -200, y: -90 }, MAIN)).toEqual({ x: 0, y: 0 });
    expect(settle({ x: 5000, y: 5000 }, MAIN)).toEqual({ x: 1920 - WINDOW.width, y: FLOOR });
  });

  it('靠近工作列時站上去', () => {
    expect(settle({ x: 700, y: FLOOR - 20 }, MAIN)).toEqual({ x: 700, y: FLOOR });
  });

  it('站著的人跟著工作列移動，放在半空的人留在原地', () => {
    const taller = { ...MAIN, height: 1080 }; // 工作列移到別的地方，下面多出 40 像素
    expect(settle({ x: 700, y: FLOOR }, taller, true).y).toBe(standingY(taller));
    expect(settle({ x: 700, y: 300 }, taller, false).y).toBe(300);
  });

  it('螢幕比視窗還小時，至少看得到左上角', () => {
    expect(settle({ x: 50, y: 50 }, { x: 0, y: 0, width: 300, height: 300 })).toEqual({ x: 0, y: 0 });
  });
});

describe('記住位置', () => {
  let folder = '';
  beforeEach(() => {
    folder = mkdtempSync(path.join(tmpdir(), 'vrm-permission-spot-'));
  });
  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  it('每個位子各記各的', () => {
    const file = path.join(folder, 'positions.json');
    const spots = new Map([[0, { x: -1500, y: 300 }], [3, { x: 20, y: 640 }]]);
    writeSpots(file, spots);
    expect(readSpots(file)).toEqual(spots);
  });

  it('沒有紀錄或內容不對的，當作沒有拖過', () => {
    const file = path.join(folder, 'positions.json');
    expect(readSpots(file).size).toBe(0);
    for (const broken of ['', 'null', '7', '{"0":null}', '{"0":{"x":1}}', '{"0":{"x":"1","y":2}}', '{"a":{"x":1,"y":2}}']) {
      writeFileSync(file, broken);
      expect(readSpots(file).size).toBe(0);
    }
    writeFileSync(file, '{"0":{"x":1.5,"y":2},"1":{"x":3,"y":4}}');
    expect(readSpots(file)).toEqual(new Map([[1, { x: 3, y: 4 }]]));
  });
});

it('從視窗名稱看得出是第幾個位子，其他名稱都不認', () => {
  expect(slotOf(windowName(5, 12))).toBe(5);
  for (const other of ['', 'deskmate', 'deskmate-1', 'deskmate-1-2-3', 'xdeskmate-1-2', 'deskmate--1-2']) expect(slotOf(other)).toBeNull();
});
