/** 用程式擺姿勢時共用的零件：手、腿和手指怎麼擺。 */
import type { Pose } from './calling';
import type { BoneName } from './rig';
import { type Bones, type Rotation, toQuaternion, toRotation } from './rotation';

export type Side = 'left' | 'right';
type LimbBone = 'Shoulder' | 'UpperArm' | 'LowerArm' | 'Hand' | 'UpperLeg' | 'LowerLeg' | 'Foot';

/** 數值以左側為準；右側自動鏡射。 */
export const limb = (side: Side, bones: Partial<Record<LimbBone, Rotation>>): Bones =>
  Object.fromEntries(Object.entries(bones).map(([bone, [x, y, z]]) => [side + bone, side === 'left' ? [x, y, z] : [x, -y, -z]]));

/**
 * 站在原地的腿。bend：膝蓋彎多少；toes：腳尖往下伸多少（弧度）；hips：骨盆的旋轉。
 * 大腿往前、小腿往後彎一樣多，腳才會留在身體正下方，腳底也是平的。
 */
export function standing(bend: number, toes: number, hips: Rotation): { readonly bones: Bones; readonly step: Pose['step'] } {
  const leg = { UpperLeg: [-bend, 0.08, 0.04], LowerLeg: [bend * 2, 0, 0], Foot: [toes - bend, 0, 0] } as const;
  const bones = { ...limb('left', leg), ...limb('right', leg) };
  // 腿接在骨盆上；把骨盆的歪斜抵銷掉，身體搖晃時腳才會踩在原地。
  const upright = toQuaternion(hips).invert();
  for (const thigh of ['leftUpperLeg', 'rightUpperLeg'] as const) bones[thigh] = toRotation(upright.clone().multiply(toQuaternion(bones[thigh]!)));
  return { bones: { hips, ...bones }, step: { along: 0, up: Math.cos(bend) - 1, turn: 0 } };
}

const TAU = Math.PI * 2;
export const wave = (seconds: number, hz: number, phase = 0) => Math.sin((seconds * hz + phase) * TAU);
/** 從 from 到 to 之間平順地由 0 變成 1。 */
export const ramp = (x: number, from: number, to: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** T-pose 的手指是全直的；curl：0 攤平，1.4 握拳。 */
export const fingers = (side: Side, curl: number): Bones =>
  Object.fromEntries(
    ['Index', 'Middle', 'Ring', 'Little'].flatMap((finger) =>
      ['Proximal', 'Intermediate'].map((joint) => [side + finger + joint, [0, 0, side === 'left' ? -curl : curl]]),
    ),
  );

const mix = (from: number, to: number, amount: number) => from + (to - from) * amount;

/** 手臂舉起來時，手掌轉向你要扭多少（弧度）。 */
export const PALM_OUT = -1.2;

/**
 * 舉起來給你看的手，tilt（-1～1）讓它左右擺。一般身材收在臉旁邊，才不會跑出畫面；
 * Q 版的手臂比頭的半徑還短，舉高會埋進頭髮裡，所以往兩側平舉。
 */
export function raisedArm(side: Side, chibi: boolean, tilt: number): Bones {
  return limb(side, {
    Shoulder: [0, -0.1, 0.12],
    UpperArm: chibi ? [0, -0.6, tilt * 0.3] : [0, -1.1, -0.65 + tilt * 0.15],
    LowerArm: chibi ? [0, 0, 0.1 + tilt * 0.3] : [0, 0, 2.1 + tilt * 0.3],
    Hand: [chibi ? 0 : PALM_OUT, 0, tilt * 0.3],
  });
}

export const loweredArm = (side: Side): Bones =>
  limb(side, { Shoulder: [0, 0, 0], UpperArm: [0, -0.5, -1.2], LowerArm: [0, -0.4, 0], Hand: [0, 0, 0] });

/** 兩個姿勢之間，amount：0～1。 */
export const between = (from: Bones, to: Bones, amount: number): Bones =>
  Object.fromEntries(
    Object.entries(from).map(([name, rotation]) => {
      const target = to[name as BoneName] ?? rotation;
      return [name, rotation.map((angle, axis) => mix(angle, target[axis]!, amount))];
    }),
  );

export const openHands: Bones = { ...fingers('left', 0.1), ...fingers('right', 0.1) };
