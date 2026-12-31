/** 兩、三個角色一起演的動作。每個人各演各的角色，靠同一個時鐘對上；place 是自己站在哪裡。 */
import { MathUtils } from 'three';
import { SPACING } from '../view';
import type { Act, Beat, Pose, Stage } from './calling';
import { momentOf } from './clip';
import { again, bonesOf, dance, DANCE_RATE, dancing, flailing, JUMP, LANDING, LEAP_LENGTH, LEAP_SECONDS, run, runAt, SIDEWAYS, SPEED, TAKE_OFF } from './moving';
import { between, limb, loweredArm, openHands, raisedArm, ramp, type Side, standing, wave } from './posing';
import type { Bones } from './rotation';

/** 一起演的人裡，自己是第幾個。 */
export interface Party {
  readonly index: number;
  readonly count: number;
  /** 身高，以腿長為 1；大家在畫面上一樣高，用它換算距離，不同身材才對得上。 */
  readonly tall: number;
}

/** 沒有說和誰一起時，當作兩個人裡的第一個。 */
const partyOf = ({ party }: Stage): Party => party ?? { index: 0, count: 2, tall: 5 };

/** 排成一排時站在哪裡（腿長）；第一個在最右邊，和桌面上的位子一樣從右排到左。 */
const placeOf = ({ index, count, tall }: Party): number => ((count - 1) / 2 - index) * SPACING * tall;

/** 大約每隔幾秒一個腳步聲；和別的聲音太近（秒）的不要，一次只能發出一個聲音。 */
const PATTER = 0.2;
const APART = 0.06;
const patter = (until: number, others: readonly Beat[]): Beat[] =>
  Array.from({ length: Math.floor(until / PATTER) }, (_, index): Beat => ({ sound: 'step', at: (index + 0.5) * PATTER })).filter(({ at }) => others.every((other) => Math.abs(other.at - at) > APART));

const bothSides = (pose: (side: Side) => Bones): Bones => ({ ...pose('left'), ...pose('right') });

/** 一秒最多跑幾個身高；用身高算，不同身材才會一樣快。Q 版的腿短，再快就看不清楚腳步了。 */
const TOP_SPEED = 1.8;
/** 追的人離前面多遠，以身高為 1。 */
const CHASE_GAP = 0.7;

/**
 * 從右邊衝進來、從左邊衝出去；後面的人晚 late 秒跑一樣的路，所以會在同一個地方跳起來。
 * speed：一秒跑幾個腿長；rate：跑步的動作要多快，腳才跟得上。
 */
function chaseOf(stage: Stage) {
  const { exits: [left, right], seconds } = stage;
  const { index, count, tall } = partyOf(stage);
  const length = right - left;
  const speed = Math.min((length + (count - 1) * CHASE_GAP * tall) / seconds, TOP_SPEED * tall);
  const leaps = length > LEAP_LENGTH + 1;
  const once = leaps ? (length - LEAP_LENGTH) / SPEED + LEAP_SECONDS : length / SPEED;
  return { late: (index * CHASE_GAP * tall) / speed, jumpAt: leaps ? (once - LEAP_SECONDS) / 2 : once, leaps, speed, rate: (once * speed) / length };
}

/** 你追我跑：第一個舉著手逃，後面的伸長手追，一個接一個跳過同一個地方。 */
export const chasing: Act = {
  travels: true,
  pose(seconds, stage) {
    const { late, jumpAt, leaps, speed, rate } = chaseOf(stage);
    const running = Math.max(0, seconds - late);
    const at = running * rate;
    const moment = runAt(at, jumpAt);
    const airborne = leaps && at > jumpAt + TAKE_OFF && at < jumpAt + LANDING;
    const swing = Math.sin(seconds * 17);
    const fleeing = partyOf(stage).index === 0;
    const arms = fleeing
      ? { ...flailing('left', stage, swing), ...flailing('right', stage, -swing) }
      : bothSides((side) => limb(side, { Shoulder: [0, -0.2, 0], UpperArm: [0, -1.25, (side === 'left' ? swing : -swing) * 0.2], LowerArm: [0, -0.1, 0.1], Hand: [0, 0, 0] }));
    return {
      bones: { ...bonesOf(moment), ...arms },
      expressions: fleeing ? { surprised: 0.8 } : airborne ? { happy: 1 } : { angry: 0.8 },
      lift: 0,
      step: { along: stage.exits[1] - running * speed, up: moment.up > 0 ? moment.up * (stage.chibi ? JUMP.chibi : JUMP.normal) : moment.up, turn: -SIDEWAYS },
    };
  },
  noise(stage) {
    const { late, jumpAt, leaps, rate } = chaseOf(stage);
    const shout: Beat = { sound: 'shout', at: (jumpAt + TAKE_OFF) / rate + late };
    const shouts = leaps && shout.at < stage.seconds ? [shout] : [];
    // 腳步聲由第一個代表，每個人都有的話會糊成一片。
    return { period: Infinity, beats: partyOf(stage).index === 0 ? [...shouts, ...patter(stage.seconds, shouts)] : shouts };
  },
};

/** 第幾秒撞在一起。 */
export const HIT = 1.3;
/** 撞到時離中間多遠、撞完彈開多遠，以身高為 1；三個人時中間多夾了一個。 */
const TOUCH = { 2: 0.24, 3: 0.42 } as const;
const RECOIL = 0.2;
/** 頭昏時每秒轉幾圈。 */
const DIZZY = 1.1;

/** 撞到之後第 since 秒：往後仰、手甩開，再站著頭昏。 */
function stunned(since: number, stage: Stage): Pick<Pose, 'bones' | 'expressions'> & { readonly up: number } {
  const { chibi, slender = 0 } = stage;
  const dizzy = ramp(since, 0.35, 0.65);
  // 撞到時身體還側著，三頭身的手往前甩會擋住臉，改成往後張開。
  const flung = (side: Side) => between(raisedArm(side, chibi, 0.8), flailing(side, stage, 0.8), slender);
  const [round, across] = [wave(since, DIZZY) * dizzy, wave(since, DIZZY, 0.25) * dizzy];
  const legs = standing(0.08 + ramp(since, 0.3, 0.42) * (1 - ramp(since, 0.42, 0.7)) * 0.3, 0, [0, 0, 0]);
  return {
    bones: {
      ...legs.bones,
      spine: [-0.3 * (1 - ramp(since, 0.1, 0.55)) + round * 0.1, 0, across * 0.13],
      chest: [-0.15 * (1 - ramp(since, 0.1, 0.55)) + round * 0.05, 0, across * 0.07],
      head: [round * 0.16, 0, across * 0.24],
      ...bothSides((side) => between(flung(side), loweredArm(side), dizzy)),
      ...openHands,
    },
    expressions: { surprised: 1 - dizzy * 0.4 },
    up: legs.step.up,
  };
}

/** 撞成一團：從兩邊開心地跑向對方，煞不住撞在一起，彈開後頭昏。三個人時，中間那個被夾住、擠得跳起來。 */
export const colliding: Act = {
  travels: true,
  pose(seconds, stage) {
    const { chibi, exits } = stage;
    const party = partyOf(stage);
    const side = Math.sign(placeOf(party));
    const since = seconds - HIT;
    if (since >= 0) {
      const { up, ...pose } = stunned(since, stage);
      const airtime = side === 0 ? 0.55 : 0.36;
      const air = since < airtime ? Math.sin((since / airtime) * Math.PI) : 0;
      const away = side * (TOUCH[party.count === 3 ? 3 : 2] + RECOIL * (1 - Math.exp(-5 * since))) * party.tall;
      return { ...pose, lift: air * (side === 0 ? 0.55 : 0.25), step: { along: away, up, turn: -side * MathUtils.lerp(SIDEWAYS, 0.3, ramp(since, 0, 0.4)) } };
    }
    if (side === 0) return waiting(seconds, chibi);
    const touch = TOUCH[party.count === 3 ? 3 : 2] * party.tall;
    const speed = Math.min(TOP_SPEED * party.tall, (Math.min(-exits[0], exits[1]) - touch) / HIT);
    const left = -since * speed; // 還要跑多遠
    const moment = momentOf(run, again(-left / SPEED));
    const swing = Math.sin(seconds * 14);
    return {
      bones: { ...bonesOf(moment), ...flailing('left', stage, swing), ...flailing('right', stage, -swing) },
      expressions: since > -0.2 ? { surprised: 1 } : { happy: 1 },
      lift: 0,
      step: { along: side * (touch + left), up: moment.up, turn: -side * SIDEWAYS },
    };
  },
  noise(stage) {
    const { index } = partyOf(stage);
    const crash: Beat[] = [{ sound: 'thud', at: HIT }, { sound: 'bell', at: HIT + 0.6 }, { sound: 'bell', at: HIT + 1.05 }];
    if (index === 0) return { period: Infinity, beats: [...crash, ...patter(HIT, crash)] };
    return { period: Infinity, beats: index === 1 ? [{ sound: 'shout', at: HIT - 0.45 }] : [] };
  },
};

/** 中間那個還不知道要被撞：開心地揮手，左右看一看，最後才嚇到。 */
function waiting(seconds: number, chibi: boolean): Pose {
  const alarmed = ramp(seconds, HIT - 0.5, HIT - 0.3);
  const legs = standing(0.05 + alarmed * 0.12, 0, [0, 0, 0]);
  return {
    bones: {
      ...legs.bones,
      spine: [0, 0, 0],
      chest: [0, 0, 0],
      head: [-0.05, wave(seconds, 2.4) * 0.5 * alarmed, wave(seconds, 0.9) * 0.08],
      ...between(loweredArm('left'), raisedArm('left', chibi, 0), alarmed),
      ...raisedArm('right', chibi, wave(seconds, 1.7) * (1 - alarmed)),
      ...openHands,
    },
    expressions: alarmed > 0.3 ? { surprised: 1 } : { happy: 1 },
    lift: 0,
    step: legs.step,
  };
}

/** 左右對調。 */
const mirrored = (bones: Bones): Bones =>
  Object.fromEntries(
    Object.entries(bones).map(([bone, [x, y, z]]) => [bone.startsWith('left') ? bone.replace('left', 'right') : bone.replace('right', 'left'), [x, -y, -z]]),
  );

/** 跳舞時往旁邊移動多少：照 Q 版的步伐，以身高算；不同身材才會移動得一樣遠，左右對稱。 */
const DANCE_WIDTH = 0.2;

/** 齊舞：排成一排跳同一支舞。片段會往左移動，右邊的人左右相反，兩邊才會對稱地往外開；中間的人留在原地。 */
export const chorus: Act = {
  travels: true,
  pose(seconds, stage) {
    const party = partyOf(stage);
    const place = placeOf(party);
    const moment = momentOf(dance, seconds * DANCE_RATE);
    const side = Math.sign(place);
    return {
      bones: side > 0 ? mirrored(bonesOf(moment)) : bonesOf(moment),
      expressions: { happy: 1 },
      lift: 0,
      step: { along: place - side * moment.along * DANCE_WIDTH * party.tall, up: moment.up, turn: 0 },
    };
  },
  noise: (stage) => (partyOf(stage).index === 0 ? dancing.noise!(stage) : { period: Infinity, beats: [] }),
};

/** 波浪多久一輪、每個人晚幾秒、跳起來多久。 */
const CHEER_CYCLE = 1.15;
export const CHEER_LAG = 0.22;
const CHEER_AIR = 0.5;

/** 波浪舞：一個接一個舉起雙手跳起來，像球場的觀眾。 */
export const cheering: Act = {
  pose(seconds, stage) {
    const { chibi } = stage;
    const party = partyOf(stage);
    const at = MathUtils.euclideanModulo(seconds - party.index * CHEER_LAG, CHEER_CYCLE);
    const air = at < CHEER_AIR ? Math.sin((at / CHEER_AIR) * Math.PI) : 0;
    const raised = ramp(at, 0, 0.14) * (1 - ramp(at, CHEER_AIR, CHEER_AIR + 0.25));
    // 起跳前先蹲一下，落地時也是。
    const crouch = Math.max(ramp(at, CHEER_CYCLE - 0.2, CHEER_CYCLE), 1 - ramp(at, 0, 0.12), ramp(at, CHEER_AIR - 0.08, CHEER_AIR) * (1 - ramp(at, CHEER_AIR, CHEER_AIR + 0.2)));
    const legs = standing(0.06 + crouch * (chibi ? 0.5 : 0.25), air * 0.6, [0, 0, 0]);
    return {
      bones: {
        ...legs.bones,
        spine: [crouch * 0.15 - air * 0.08, 0, 0],
        chest: [-0.03, 0, 0],
        head: [-0.06 - air * 0.08, 0, 0],
        ...bothSides((side) => between(loweredArm(side), raisedArm(side, chibi, 1), raised)),
        ...openHands,
      },
      expressions: { happy: 1 },
      lift: air * (chibi ? 0.4 : 0.6),
      step: { ...legs.step, along: placeOf(party) },
    };
  },
  noise: (stage) => ({ period: CHEER_CYCLE, beats: [{ sound: 'shout', at: 0.02 + partyOf(stage).index * CHEER_LAG }] }),
};
