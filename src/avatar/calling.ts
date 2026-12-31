import { frolicking, hammering, raging } from './antics';
import { dancing, dashing, scrambling } from './moving';
import type { BoneName, Emotion } from './rig';
import { type Bones, type Rotation, toQuaternion, toRotation } from './rotation';
import { CRUMBLE, PETRIFY } from './stone/timing';

export interface Pose {
  readonly bones: Bones;
  readonly expressions: Partial<Record<Emotion, number>>;
  /** 比站好時高多少，以頭的高度為 1；負值是往下縮。 */
  readonly lift: number;
  /** 用腿移動了多少，以腿長為 1：along 往右，up 往上，膝蓋彎的時候是負的。turn：身體朝向右邊多少（弧度）。 */
  readonly step: { readonly along: number; readonly up: number; readonly turn: number };
  /** 瞪大眼睛，不眨眼。 */
  readonly staring?: true;
}

/** 同一個動作，不同身材、露出的部分不同時，幅度要調整。 */
export interface Stage {
  readonly chibi: boolean;
  /** 整個人都看得到，不是只有上半身。 */
  readonly whole: boolean;
  /** 往左、往右移動到哪裡會完全離開畫面，以腿長為 1；左邊是負的。 */
  readonly exits: readonly [left: number, right: number];
  /** 這次出現總共多久（秒）。 */
  readonly seconds: number;
}

export type ActName = 'peeking' | 'hopping' | 'swaying' | 'knocking' | 'dashing' | 'dancing' | 'scrambling' | 'frolicking' | 'raging' | 'hammering' | 'petrified' | 'restored' | 'crumbled';
export type Sound = 'shout' | 'bell' | 'knock' | 'smash' | 'step' | 'thud' | 'crumble';

export interface Beat {
  readonly sound: Sound;
  /** 第幾秒發出聲音。 */
  readonly at: number;
}

/** 一個動作，和它的聲音：每 period 秒重複一次，Infinity 是只響一次。 */
export interface Act {
  /** 會往旁邊移動，不是待在原地；只有這種動作會帶著殘影。 */
  readonly travels?: true;
  /** 右手拿著槌子；發出 smash 的那一刻敲到螢幕，會留下裂痕。 */
  readonly armed?: true;
  readonly pose: (seconds: number, stage: Stage) => Pose;
  readonly noise?: (stage: Stage) => { readonly period: number; readonly beats: readonly Beat[] };
}

type Side = 'left' | 'right';
type LimbBone = 'Shoulder' | 'UpperArm' | 'LowerArm' | 'Hand' | 'UpperLeg' | 'LowerLeg' | 'Foot';

/** 數值以左側為準；右側自動鏡射。 */
const limb = (side: Side, bones: Partial<Record<LimbBone, Rotation>>): Bones =>
  Object.fromEntries(Object.entries(bones).map(([bone, [x, y, z]]) => [side + bone, side === 'left' ? [x, y, z] : [x, -y, -z]]));

/**
 * 站在原地的腿。bend：膝蓋彎多少；toes：腳尖往下伸多少（弧度）；hips：骨盆的旋轉。
 * 大腿往前、小腿往後彎一樣多，腳才會留在身體正下方，腳底也是平的。
 */
function standing(bend: number, toes: number, hips: Rotation): { readonly bones: Bones; readonly step: Pose['step'] } {
  const leg = { UpperLeg: [-bend, 0.08, 0.04], LowerLeg: [bend * 2, 0, 0], Foot: [toes - bend, 0, 0] } as const;
  const bones = { ...limb('left', leg), ...limb('right', leg) };
  // 腿接在骨盆上；把骨盆的歪斜抵銷掉，身體搖晃時腳才會踩在原地。
  const upright = toQuaternion(hips).invert();
  for (const thigh of ['leftUpperLeg', 'rightUpperLeg'] as const) bones[thigh] = toRotation(upright.clone().multiply(toQuaternion(bones[thigh]!)));
  return { bones: { hips, ...bones }, step: { along: 0, up: Math.cos(bend) - 1, turn: 0 } };
}

const TAU = Math.PI * 2;
const wave = (seconds: number, hz: number, phase = 0) => Math.sin((seconds * hz + phase) * TAU);
/** 從 from 到 to 之間平順地由 0 變成 1。 */
const ramp = (x: number, from: number, to: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** T-pose 的手指是全直的；curl：0 攤平，1.4 握拳。 */
const fingers = (side: Side, curl: number): Bones =>
  Object.fromEntries(
    ['Index', 'Middle', 'Ring', 'Little'].flatMap((finger) =>
      ['Proximal', 'Intermediate'].map((joint) => [side + finger + joint, [0, 0, side === 'left' ? -curl : curl]]),
    ),
  );

const mix = (from: number, to: number, amount: number) => from + (to - from) * amount;

/** 手臂舉起來時，手掌轉向你要扭多少（弧度）。 */
const PALM_OUT = -1.2;

/**
 * 舉起來給你看的手，tilt（-1～1）讓它左右擺。一般身材收在臉旁邊，才不會跑出畫面；
 * Q 版的手臂比頭的半徑還短，舉高會埋進頭髮裡，所以往兩側平舉。
 */
function raisedArm(side: Side, chibi: boolean, tilt: number): Bones {
  return limb(side, {
    Shoulder: [0, -0.1, 0.12],
    UpperArm: chibi ? [0, -0.6, tilt * 0.3] : [0, -1.1, -0.65 + tilt * 0.15],
    LowerArm: chibi ? [0, 0, 0.1 + tilt * 0.3] : [0, 0, 2.1 + tilt * 0.3],
    Hand: [chibi ? 0 : PALM_OUT, 0, tilt * 0.3],
  });
}

const loweredArm = (side: Side): Bones =>
  limb(side, { Shoulder: [0, 0, 0], UpperArm: [0, -0.5, -1.2], LowerArm: [0, -0.4, 0], Hand: [0, 0, 0] });

/** 兩個姿勢之間，amount：0～1。 */
const between = (from: Bones, to: Bones, amount: number): Bones =>
  Object.fromEntries(
    Object.entries(from).map(([name, rotation]) => {
      const target = to[name as BoneName] ?? rotation;
      return [name, rotation.map((angle, axis) => mix(angle, target[axis]!, amount))];
    }),
  );

const openHands: Bones = { ...fingers('left', 0.1), ...fingers('right', 0.1) };

/** 先只露出眼睛偷看，再整個頭冒出來，伸長身體揮揮手，又縮回去。 */
const PEEK_CYCLE = 6;
const peeking: Act = {
  pose(t, { chibi }) {
    const at = t % PEEK_CYCLE;
    const hiding = 1 - ramp(at, 1.1, 1.4) + ramp(at, 5.4, 5.8);
    const hello = ramp(at, 1.7, 2.1) - ramp(at, 4.5, 4.9);
    const smile = ramp(at, 1.8, 2) - ramp(at, 3, 3.2);
    const legs = standing(0, 0, [0, 0, 0]);
    return {
      bones: {
        ...legs.bones,
        spine: [0.05, 0, 0],
        chest: [0.02 + wave(t, 0.25) * 0.012, 0, 0],
        head: [-0.05 - hiding * 0.1, hiding * wave(at, 0.8) * 0.22, hello * (0.1 + wave(t, 0.85) * 0.04)],
        ...loweredArm('left'),
        ...between(loweredArm('right'), raisedArm('right', chibi, wave(t, 1.7)), hello),
        ...openHands,
      },
      expressions: { happy: smile },
      lift: wave(t, 0.5) * 0.012 - hiding * 0.3 + hello * (chibi ? 0.16 : 0.12),
      step: legs.step,
    };
  },
};

/** 連跳兩下、張嘴喊你、揮動雙手，再停下來看你有沒有反應。 */
const HOP_CYCLE = 2.2;
const HOPPING = 1.1;
const hopping: Act = {
  pose(t, { chibi, whole }) {
    const at = t % HOP_CYCLE;
    const busy = at < HOPPING;
    const air = busy ? Math.sin((((at / HOPPING) * 2) % 1) * Math.PI) : 0;
    // 起跳前和落地時蹲一下，才有重量。只看得到上半身時蹲太多，頭會整個沉下去；一般身材的腿長，蹲太多膝蓋會穿出裙子。
    const deepest = whole ? (chibi ? 0.55 : 0.25) : 0.2;
    const crouch = Math.max(0, 1 - air * 3) * (1 - ramp(at, HOPPING, HOPPING + 0.2)) * deepest;
    const flap = wave(t, 2.4);
    const legs = standing(0.06 + crouch + air * 0.3, air * 0.6, [0, 0, 0]);
    return {
      bones: {
        ...legs.bones,
        spine: [-0.05 + crouch * 0.3, 0, 0],
        chest: [-0.03, 0, 0],
        head: [-0.06, 0, wave(t, 1 / HOP_CYCLE) * 0.13],
        ...raisedArm('left', chibi, flap),
        ...raisedArm('right', chibi, -flap),
        ...openHands,
      },
      expressions: busy ? { surprised: 0.8 } : {},
      lift: air * (whole && !chibi ? 0.5 : 0.25), // 一般身材的頭小，要跳得更高才明顯；再高的話，佔滿螢幕時臉會跳出上緣
      step: legs.step,
    };
  },
  noise: () => ({ period: HOP_CYCLE, beats: [0.02, 0.57].map((at) => ({ sound: 'shout', at })) }),
};

/** 舉起雙手，整個人左右大幅搖晃，像在搖鈴。 */
const SWAY_CYCLE = 1.2;
const swaying: Act = {
  pose(t, { chibi }) {
    const lean = wave(t, 1 / SWAY_CYCLE);
    const late = wave(t, 1 / SWAY_CYCLE, -0.12); // 手和頭慢半拍，才不會像木板
    // 經過中間時蹲低，像在踩節拍
    const legs = standing(0.1 + (1 - Math.abs(lean)) * 0.22, 0, [0, 0, lean * 0.16]);
    return {
      bones: {
        ...legs.bones,
        spine: [0, 0, lean * 0.1],
        chest: [0, 0, lean * 0.06],
        head: [-0.04, 0, late * 0.14],
        ...raisedArm('left', chibi, late),
        ...raisedArm('right', chibi, -late),
        ...openHands,
      },
      expressions: { happy: 1 },
      lift: 0,
      step: legs.step,
    };
  },
  noise: () => ({ period: SWAY_CYCLE, beats: [0.25, 0.75].map((share) => ({ sound: 'bell', at: SWAY_CYCLE * share })) }),
};

/** 雙手輪流用手掌拍螢幕，身體跟著往前撞：咚咚咚，再瞪著你等一下。 */
const KNOCK_CYCLE = 2;
const KNOCKS = [0.25, 0.55, 0.85] as const;
/** 拍一下從出手到拍到要多久（秒）。 */
const KNOCK_SWING = 0.17;
const knocking: Act = {
  pose(t, { chibi }) {
    const at = t % KNOCK_CYCLE;
    const round = Math.floor(t / KNOCK_CYCLE);
    /** 左右輪流；拍到的瞬間是 1。 */
    const hitBy = (side: Side) =>
      Math.max(...KNOCKS.map((knock, index) => ((index + round) % 2 === 0) === (side === 'left') ? 1 - ramp(Math.abs(at - knock), 0, KNOCK_SWING) : 0));
    const [left, right] = [hitBy('left'), hitBy('right')];
    const force = Math.max(left, right);
    const drawnBack = (side: Side) =>
      limb(side, { Shoulder: [0, 0.1, 0.1], UpperArm: [0, -0.3, chibi ? -0.5 : -1.1], LowerArm: [0, 0, chibi ? 1.2 : 2.4], Hand: [PALM_OUT, 0, 0] });
    const onGlass = (side: Side) =>
      limb(side, { Shoulder: [0, -0.3, 0.1], UpperArm: [0, chibi ? -0.95 : -1.15, chibi ? -0.05 : 0.05], LowerArm: [0, 0, chibi ? 0.1 : 1.25], Hand: [PALM_OUT, 0, chibi ? 0.5 : 0] });
    const legs = standing(0, 0, [force * 0.08, 0, 0]);
    return {
      bones: {
        ...legs.bones,
        spine: [0.08 + force * 0.14, 0, 0],
        chest: [0.05 + force * 0.1, (right - left) * 0.2, 0],
        head: [-0.12 - force * 0.2, 0, (left - right) * 0.09],
        ...between(drawnBack('left'), onGlass('left'), left),
        ...between(drawnBack('right'), onGlass('right'), right),
        ...openHands,
      },
      expressions: { angry: 1 },
      lift: force * 0.03,
      step: legs.step,
    };
  },
  noise: () => ({ period: KNOCK_CYCLE, beats: KNOCKS.map((at) => ({ sound: 'knock', at })) }),
};

/** 朝你伸出手，越抖越小，最後僵在那裡；變成石頭和倒下由 stone.ts 處理。 */
const petrified: Act = {
  pose(t, { chibi }) {
    const alive = 1 - ramp(t, PETRIFY.creep.from, PETRIFY.creep.to);
    const reach = ramp(t, 0.4, 1);
    const shiver = wave(t, 7) * 0.02 * alive * reach;
    const legs = standing(0.05, 0, [0, 0, 0]);
    const begging = limb('right', { Shoulder: [0, -0.25, 0.05], UpperArm: [0, -1.25, chibi ? -0.1 : -0.3], LowerArm: [0, -0.15, 0.15], Hand: [PALM_OUT, 0, 0.3] });
    return {
      bones: {
        ...legs.bones,
        spine: [0.06, 0, shiver],
        chest: [0.04, 0.08 * reach, 0],
        head: [-0.06, 0, 0.1 * reach + shiver],
        ...loweredArm('left'),
        ...between(loweredArm('right'), begging, reach),
        ...openHands,
      },
      expressions: { surprised: 1 },
      lift: 0,
      step: legs.step,
      staring: true,
    };
  },
  // 只有撞到地上的那一聲，之後就安靜了。
  noise: () => ({ period: Infinity, beats: [{ sound: 'thud', at: PETRIFY.fall.to }] }),
};

/** 從石頭變回來：從僵住的姿勢鬆開，舉起雙手開心地跳一下。 */
const restored: Act = {
  pose(t, stage) {
    const { chibi } = stage;
    const stiff = petrified.pose(PETRIFY.creep.to, stage);
    const free = ramp(t, 0, 0.3);
    const air = Math.max(0, Math.sin(ramp(t, 0.25, 0.75) * Math.PI));
    const legs = standing(0.05 + (1 - air) * ramp(t, 0.1, 0.25) * (1 - ramp(t, 0.75, 0.95)) * 0.25, air * 0.6, [0, 0, 0]);
    const cheer = { ...legs.bones, spine: [-0.05, 0, 0], chest: [-0.03, 0, 0], head: [-0.05, 0, 0], ...raisedArm('left', chibi, wave(t, 2)), ...raisedArm('right', chibi, -wave(t, 2)), ...openHands } satisfies Bones;
    return { bones: between(stiff.bones, cheer, free), expressions: { happy: 1 }, lift: air * 0.2, step: legs.step };
  },
};

/** 石頭碎掉：姿勢還是僵住的樣子，碎開由 stone.ts 處理。 */
const crumbled: Act = {
  pose: (_seconds, stage) => petrified.pose(PETRIFY.creep.to, stage),
  noise: () => ({ period: Infinity, beats: [{ sound: 'crumble', at: CRUMBLE.crack - 0.1 }] }),
};

export const ACTS: Readonly<Record<ActName, Act>> = { peeking, hopping, swaying, knocking, dashing, dancing, scrambling, frolicking, raging, hammering, petrified, restored, crumbled };

/** 從第 from 秒演到第 to 秒之間，有沒有該發出聲音的時候。 */
export function soundBetween({ noise }: Act, stage: Stage, from: number, to: number): Sound | null {
  if (!noise) return null;
  const { period, beats } = noise(stage);
  /** 到現在響過幾次。 */
  const times = (since: number) => (period === Infinity ? Number(since >= 0) : Math.floor(since / period));
  return beats.find(({ at }) => times(to - at) > times(from - at))?.sound ?? null;
}
