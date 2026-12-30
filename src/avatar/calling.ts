import { Euler, Quaternion } from 'three';
import type { BoneName, Emotion } from './rig';

/** 尤拉角（弧度，順序 YXZ），以面向 +Z 的 T-pose 為零點。 */
export type Rotation = readonly [x: number, y: number, z: number];
export type Bones = Partial<Record<BoneName, Rotation>>;

export const toQuaternion = ([x, y, z]: Rotation): Quaternion => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'));

export interface Pose {
  readonly bones: Bones;
  readonly expressions: Partial<Record<Emotion, number>>;
  /** 比站好時高多少，以頭的高度為 1；負值是往下縮。膝蓋彎造成的不用算進來。 */
  readonly lift: number;
  /** 沒有寫就是站直。bend：膝蓋彎多少；toes：腳尖往下伸多少（弧度）。 */
  readonly legs?: { readonly bend: number; readonly toes: number };
}

/** 同一個動作，不同身材、露出的部分不同時，幅度要調整。 */
export interface Stage {
  readonly chibi: boolean;
  /** 整個人都看得到，不是只有上半身。 */
  readonly whole: boolean;
}

export type ActName = 'peeking' | 'hopping' | 'swaying' | 'knocking';
export type Sound = 'shout' | 'bell' | 'knock';

/** 一個動作：每 period 秒重複一次，at 是其中第幾秒發出聲音。 */
export interface Act {
  readonly pose: (seconds: number, stage: Stage) => Pose;
  readonly noise?: { readonly sound: Sound; readonly period: number; readonly at: readonly number[] };
}

type Side = 'left' | 'right';
type LimbBone = 'Shoulder' | 'UpperArm' | 'LowerArm' | 'Hand' | 'UpperLeg' | 'LowerLeg' | 'Foot';

/** 數值以左側為準；右側自動鏡射。 */
const limb = (side: Side, bones: Partial<Record<LimbBone, Rotation>>): Bones =>
  Object.fromEntries(Object.entries(bones).map(([bone, [x, y, z]]) => [side + bone, side === 'left' ? [x, y, z] : [x, -y, -z]]));

/** 大腿往前、小腿往後彎一樣多，腳才會留在身體正下方，腳底也是平的。 */
export function legBones({ bend, toes }: NonNullable<Pose['legs']>): Bones {
  const leg = { UpperLeg: [-bend, 0.08, 0.04], LowerLeg: [bend * 2, 0, 0], Foot: [toes - bend, 0, 0] } as const;
  return { ...limb('left', leg), ...limb('right', leg) };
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
    return {
      bones: {
        spine: [0.05, 0, 0],
        chest: [0.02 + wave(t, 0.25) * 0.012, 0, 0],
        head: [-0.05 - hiding * 0.1, hiding * wave(at, 0.8) * 0.22, hello * (0.1 + wave(t, 0.85) * 0.04)],
        ...loweredArm('left'),
        ...between(loweredArm('right'), raisedArm('right', chibi, wave(t, 1.7)), hello),
        ...openHands,
      },
      expressions: { happy: smile },
      lift: wave(t, 0.5) * 0.012 - hiding * 0.3 + hello * (chibi ? 0.16 : 0.12),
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
    return {
      bones: {
        spine: [-0.05 + crouch * 0.3, 0, 0],
        chest: [-0.03, 0, 0],
        head: [-0.06, 0, wave(t, 1 / HOP_CYCLE) * 0.13],
        ...raisedArm('left', chibi, flap),
        ...raisedArm('right', chibi, -flap),
        ...openHands,
      },
      expressions: busy ? { surprised: 0.8 } : {},
      lift: air * (whole && !chibi ? 0.5 : 0.25), // 一般身材的頭小，要跳得更高才明顯；再高的話，佔滿螢幕時臉會跳出上緣
      legs: { bend: 0.06 + crouch + air * 0.3, toes: air * 0.6 },
    };
  },
  noise: { sound: 'shout', period: HOP_CYCLE, at: [0.02, 0.57] },
};

/** 舉起雙手，整個人左右大幅搖晃，像在搖鈴。 */
const SWAY_CYCLE = 1.2;
const swaying: Act = {
  pose(t, { chibi }) {
    const lean = wave(t, 1 / SWAY_CYCLE);
    const late = wave(t, 1 / SWAY_CYCLE, -0.12); // 手和頭慢半拍，才不會像木板
    return {
      bones: {
        hips: [0, 0, lean * 0.16],
        spine: [0, 0, lean * 0.1],
        chest: [0, 0, lean * 0.06],
        head: [-0.04, 0, late * 0.14],
        ...raisedArm('left', chibi, late),
        ...raisedArm('right', chibi, -late),
        ...openHands,
      },
      expressions: { happy: 1 },
      lift: 0,
      legs: { bend: 0.1 + (1 - Math.abs(lean)) * 0.22, toes: 0 }, // 經過中間時蹲低，像在踩節拍
    };
  },
  noise: { sound: 'bell', period: SWAY_CYCLE, at: [SWAY_CYCLE * 0.25, SWAY_CYCLE * 0.75] },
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
    return {
      bones: {
        hips: [force * 0.08, 0, 0],
        spine: [0.08 + force * 0.14, 0, 0],
        chest: [0.05 + force * 0.1, (right - left) * 0.2, 0],
        head: [-0.12 - force * 0.2, 0, (left - right) * 0.09],
        ...between(drawnBack('left'), onGlass('left'), left),
        ...between(drawnBack('right'), onGlass('right'), right),
        ...openHands,
      },
      expressions: { angry: 1 },
      lift: force * 0.03,
    };
  },
  noise: { sound: 'knock', period: KNOCK_CYCLE, at: KNOCKS },
};

export const ACTS: Readonly<Record<ActName, Act>> = { peeking, hopping, swaying, knocking };

/** 從第 from 秒演到第 to 秒之間，有沒有該發出聲音的時候。 */
export function soundBetween({ noise }: Act, from: number, to: number): Sound | null {
  if (!noise) return null;
  const { sound, period, at } = noise;
  return at.some((beat) => Math.floor((to - beat) / period) > Math.floor((from - beat) / period)) ? sound : null;
}
