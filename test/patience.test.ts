import { expect, it } from 'vitest';
import { CALM, LEVELS, type Mood, PATIENCE, Patience, PEEKING, STONE_TURN, TURN } from '../src/patience';

function waitFor(patience: Patience, seconds: number): Patience {
  for (let step = 0; step < Math.round(seconds * 10); step++) patience.update(0.1);
  return patience;
}

/** 從開始吵你算起，前 count 次出現各是什麼樣子；每次看開頭和結尾。 */
function turns(count: number): Mood[] {
  const patience = waitFor(new Patience(), PATIENCE + 0.2);
  return Array.from({ length: count }, () => {
    const early = patience.mood;
    expect(waitFor(patience, TURN - 0.4).mood).toEqual(early); // 同一次出現時，動作和大小都不變
    waitFor(patience, 0.4);
    return early;
  });
}

it('先探頭 10 秒，之後每次出現都比上次大一級，最後佔滿螢幕就不再變', () => {
  expect(waitFor(new Patience(), PATIENCE - 0.5).mood).toEqual(PEEKING);
  const sizes = turns(LEVELS + 3).map(({ growth }) => growth);
  expect(sizes[0]).toBeGreaterThan(0);
  for (let level = 1; level < LEVELS; level++) expect(sizes[level]).toBeGreaterThan(sizes[level - 1]!);
  expect(sizes.slice(LEVELS - 1)).toEqual([1, 1, 1, 1]);
});

it('每次出現都是新的一次，才會先縮回去；相鄰兩次的動作不一樣', () => {
  const moods = turns(33); // 輪完兩次，接回第一個時也不能重複
  expect(moods.map(({ turn }) => turn)).toEqual(Array.from({ length: 33 }, (_, index) => index + 1));
  moods.slice(1).forEach(({ act }, index) => expect(act).not.toBe(moods[index]!.act));
  expect(new Set(moods.map(({ act }) => act))).toEqual(new Set(['hopping', 'dashing', 'swaying', 'dancing', 'knocking', 'scrambling', 'frolicking', 'raging', 'hammering']));
});

it('有時候才拿槌子敲螢幕，變成石頭之前至少敲過一次', () => {
  const armed = turns(STONE_TURN - 1).filter(({ act }) => act === 'hammering').length;
  expect(armed).toBeGreaterThan(0);
  expect(armed).toBeLessThan(STONE_TURN / 6);
});

it('有時候整個人出來，有時候只有上半身；佔滿螢幕之前兩種都看得到', () => {
  const before = turns(LEVELS - 1).map(({ whole }) => whole);
  expect(before).toContain(true);
  expect(before).toContain(false);
});

it('回覆了其中一個，下一個從頭探頭', () => {
  const patience = waitFor(new Patience(), 40);
  patience.answered();
  expect(patience.mood).toEqual(PEEKING);
  expect(waitFor(patience, PATIENCE + 0.5).mood.turn).toBe(1);
});

it('點一下之後安靜一段時間，這時回覆別人也不會提早開始吵', () => {
  const patience = waitFor(new Patience(), 40);
  patience.calm();
  expect(waitFor(patience, CALM / 2).mood).toEqual(PEEKING);
  patience.answered();
  expect(waitFor(patience, CALM / 2 - 1).mood).toEqual(PEEKING);
  expect(waitFor(patience, 2).mood).not.toEqual(PEEKING);
});

it('全部回覆完就忘掉剛才的安靜', () => {
  const patience = waitFor(new Patience(), 40);
  patience.calm();
  patience.reset();
  expect(waitFor(patience, PATIENCE + 0.5).mood).not.toEqual(PEEKING);
});

it('大約 3 分鐘都沒有回應就變成石頭，之後不再變；點一下或回覆了就恢復', () => {
  const patience = waitFor(new Patience(), 165);
  expect(patience.mood.act).not.toBe('petrified');
  const stone = waitFor(patience, 10).mood;
  expect(stone).toMatchObject({ act: 'petrified', whole: true, turn: STONE_TURN });
  expect(waitFor(patience, 600).mood).toEqual(stone);
  patience.answered();
  expect(patience.mood).toEqual(PEEKING);
  patience.giveUp(); // 測試模式：下一次出現就是石頭
  expect(patience.mood.act).not.toBe('petrified');
  expect(waitFor(patience, TURN + 0.1).mood).toEqual(stone);
  patience.calm();
  expect(patience.mood).toEqual(PEEKING);
});
