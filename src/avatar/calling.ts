import { Euler, Quaternion } from 'three';
import type { BoneName, Emotion } from './rig';

/** 尤拉角（弧度，順序 YXZ），以面向 +Z 的 T-pose 為零點。 */
export type Rotation = readonly [x: number, y: number, z: number];
export type Bones = Partial<Record<BoneName, Rotation>>;

export const toQuaternion = ([x, y, z]: Rotation): Quaternion => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'));

export interface Pose {
  readonly bones: Bones;
  readonly expressions: Partial<Record<Emotion, number>>;
  /** 骨盆比坐著時高多少，以站立時的骨盆高度為 1。 */
  readonly lift: number;
}

/** 時間（秒）→ 叫你過來的姿勢。 */
export type Calling = (seconds: number) => Pose;

type Side = 'left' | 'right';
type LimbBone = 'Shoulder' | 'UpperArm' | 'LowerArm' | 'Hand' | 'UpperLeg' | 'LowerLeg' | 'Foot';

/** 數值以左側為準；右側自動鏡射。 */
const limb = (side: Side, bones: Partial<Record<LimbBone, Rotation>>): Bones =>
  Object.fromEntries(Object.entries(bones).map(([bone, [x, y, z]]) => [side + bone, side === 'left' ? [x, y, z] : [x, -y, -z]]));

const TAU = Math.PI * 2;
const wave = (seconds: number, hz: number, phase = 0) => Math.sin((seconds * hz + phase) * TAU);

/** T-pose 的手指是全直的，微彎看起來才自然。 */
const fingers = (side: Side, curl: number): Bones =>
  Object.fromEntries(
    ['Index', 'Middle', 'Ring', 'Little'].flatMap((finger) =>
      ['Proximal', 'Intermediate'].map((joint) => [side + finger + joint, [0, 0, side === 'left' ? -curl : curl]]),
    ),
  );

/** 坐著時腿怎麼彎（弧度）：大腿往前抬、膝蓋彎的角度一樣，小腿才會垂直。 */
export const SITTING = { bend: 1.5, spread: 0.08 } as const;

/** 手肘彎曲、整隻手臂往內轉，手落在桌上。opening：肩膀窄的角色手臂要往外轉開多少（弧度）。 */
export const armOnDesk = (opening: number) =>
  ({ UpperArm: [-0.2, -0.6 + opening, -1.25], LowerArm: [0.6, -1.55, 0], Hand: [0.65, 0, -0.05] }) as const;

/** 一般身材：坐著，左手放在桌上，舉起右手揮一揮。 */
export const wavingFromChair =
  (opening: number): Calling =>
  (t) => {
    const leg = { UpperLeg: [-SITTING.bend, SITTING.spread, 0], LowerLeg: [SITTING.bend, 0, 0] } as const;
    return {
      bones: {
        spine: [-0.03, 0, 0.05],
        chest: [0.02 + wave(t, 0.25) * 0.012, 0, 0],
        head: [0, 0, wave(t, 0.5) * 0.05],
        ...limb('left', { ...leg, ...armOnDesk(opening) }),
        ...limb('right', {
          ...leg,
          UpperArm: [0, -0.7, 0.6], // 往前舉，才不會把背後的長髮撐開
          LowerArm: [0, 0, 0.45 + wave(t, 1.3) * 0.28],
          Hand: [0, 0, wave(t, 1.3, -0.1) * 0.15],
        }),
        ...fingers('left', 0.3),
        ...fingers('right', 0.05),
      },
      expressions: { happy: 0.5 },
      lift: 0,
    };
  };

/** 從坐著到站在椅子上，骨盆要升高多少（以站立時的骨盆高度為 1）。 */
export const STANDING_LIFT = 0.8;
/** 跳起來多高，單位同上。 */
export const HOP = 0.22;

/** Q 版：手舉不過頭頂，所以站到椅子上，連跳兩下、張嘴喊你、揮動雙手，再笑一笑喘口氣。 */
export const hoppingOnChair: Calling = (t) => {
  const cycle = 2.2;
  const hopping = 1.1;
  const at = t % cycle;
  const phase = at < hopping ? (at / hopping) * 2 : 0; // 兩下
  const air = at < hopping ? Math.sin((phase % 1) * Math.PI) : 0;
  // 起跳前和落地時膝蓋彎一下，才有重量。
  const crouch = Math.max(0, 1 - air * 3) * (at < hopping + 0.15 ? 1 : 0) * 0.5;
  const bend = 0.12 + crouch * 0.7 + air * 0.35;
  const flap = Math.sin(t * TAU * 2.4);
  const leg = { UpperLeg: [-bend, 0.1, 0.06], LowerLeg: [bend * 2, 0, 0], Foot: [-bend + air * 0.5, 0, 0] } as const;
  const arm = (offset: number) =>
    ({
      Shoulder: [0, -0.15, 0.15],
      UpperArm: [0, -0.7, 0.2 + offset * 0.55], // 往前斜伸，手才不會被兩側的頭髮擋住
      LowerArm: [0, 0, 0.15 + offset * 0.2],
      Hand: [0, 0, offset * 0.3],
    }) as const;
  // 膝蓋彎曲會讓身高變矮，腳才會留在椅面上。
  const shortened = (1 - Math.cos(bend)) * 0.8;
  return {
    bones: {
      hips: [0, 0, flap * 0.03],
      spine: [-0.05 + crouch * 0.12, 0, 0],
      chest: [-0.03, 0, 0],
      head: [-0.06, 0, Math.sin((t * TAU) / cycle) * 0.13],
      ...limb('left', { ...leg, ...arm(flap) }),
      ...limb('right', { ...leg, ...arm(-flap) }),
    },
    expressions: at < hopping ? { surprised: 0.8 } : { relaxed: 1 },
    lift: STANDING_LIFT - shortened * (1 - air) + air * HOP,
  };
};
