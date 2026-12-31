/** 等不到回覆，在原地鬧的動作；用擺好關鍵姿勢、再由 Kimodo 補出中間的片段做成。 */
import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import type { Act, Beat, Pose, Sound } from './calling';
import { type Clip, type Moment, momentOf } from './clip';
import frolicClip from './clips/frolic.json';
import hammerClip from './clips/hammer.json';
import rageClip from './clips/rage.json';
import { bonesOf } from './moving';
import { between } from './posing';
import type { BoneName } from './rig';
import { type Bones, type Rotation, toQuaternion, toRotation } from './rotation';

const frolic: Clip = frolicClip;
const rage: Clip = rageClip;
const hammer: Clip = hammerClip;

/** 片段比一次出現的時間長一點，所以只演一次，不用接回開頭。 */
const once = (...beats: readonly (readonly [sound: Sound, at: number])[]) => () => ({
  period: Infinity,
  beats: beats.map(([sound, at]): Beat => ({ sound, at })),
});

const poseOf = (moment: Moment, expressions: Pose['expressions'], turn = 0): Pose => ({
  bones: bonesOf(moment),
  expressions,
  lift: 0,
  step: { along: 0, up: moment.up, turn }, // 片段裡有一點點左右的偏移，拿掉才會真的待在原地
});

/** Q 版的身體小，腰和胸口的動作要放大幾倍才看得出來。 */
const EXAGGERATED = 1.7;
/** Q 版的手臂在胸前往兩旁伸，舉得多高照片段；照抄的話，整隻手都會埋在頭髮裡。 */
function chibiArm(side: 'left' | 'right', { bones }: Moment): Bones {
  const mirror = side === 'left' ? 1 : -1;
  const arm = new Vector3(mirror, 0, 0);
  for (const bone of ['LowerArm', 'UpperArm', 'Shoulder'] as const) arm.applyQuaternion(bones.get(`${side}${bone}`) ?? new Quaternion());
  const raised = arm.y; // -1 = 垂下，1 = 舉到最高
  return { [`${side}Shoulder`]: [0, 0, 0.1 * mirror], [`${side}UpperArm`]: [0, -0.6 * mirror, raised * 0.75 * mirror], [`${side}LowerArm`]: [0, 0, (0.15 + raised * 0.45) * mirror], [`${side}Hand`]: [0, 0, raised * 0.3 * mirror] };
}

/** 左踢右踢、張開手腳跳起來，再左右擺動。 */
export const frolicking: Act = {
  pose(seconds, { chibi }) {
    const moment = momentOf(frolic, seconds);
    const pose = poseOf(moment, { happy: 1 });
    if (!chibi) return pose;
    const torso = Object.fromEntries((['spine', 'chest'] as const).map((bone) => [bone, pose.bones[bone]!.map((angle) => angle * EXAGGERATED) as unknown as Rotation]));
    // 高低以腿長為單位，Q 版的腿很短，要再往上加，才看得出跳起來。
    return { ...pose, bones: { ...pose.bones, ...torso, ...chibiArm('left', moment), ...chibiArm('right', moment) }, lift: Math.max(0, moment.up) * 1.1 };
  },
  noise: once(['bell', 0.45], ['step', 0.8], ['shout', 1.1], ['step', 1.45], ['bell', 1.95], ['step', 2.45], ['step', 2.9]),
};

/** 從第幾秒到第幾秒，邊跺腳邊轉一圈。 */
const SPIN = { from: 1.85, to: 3.1 } as const;
/** 抬起頭大叫是第幾秒，之前都抱著頭縮著。 */
const SCREAM = 1.45;

/** 抱頭亂甩、縮成一團、仰天大叫，再邊轉圈邊跺腳。 */
export const raging: Act = {
  pose(seconds) {
    const turn = MathUtils.smoothstep(seconds, SPIN.from, SPIN.to) * Math.PI * 2;
    return poseOf(momentOf(rage, seconds), seconds < SCREAM ? { angry: 1 } : { surprised: 1 }, turn);
  },
  noise: once(['step', 0.55], ['step', 0.95], ['shout', SCREAM], ['step', 2.25], ['step', 2.65], ['step', 3.05], ['shout', 3.2]),
};

/** 槌子打到螢幕的時候。 */
const HITS = [0.87, 1.8, 2.9] as const;

/** 揮到哪裡：0 = 舉在頭旁邊，1 = 打到螢幕；第三個數字是怎麼過去的，揮下去時越來越快。 */
const steady = (x: number) => x * x * (3 - 2 * x);
const rushing = (x: number) => x ** 2.4;
const SWING: readonly (readonly [at: number, to: number, ease: (x: number) => number])[] = [
  [0, 0.35, steady],
  [0.5, 0, steady],
  [0.68, -0.05, steady],
  [HITS[0], 1, rushing],
  [HITS[0] + 0.1, 0.97, steady],
  [1.42, 0, steady],
  [1.6, -0.05, steady],
  [HITS[1], 1, rushing],
  [HITS[1] + 0.1, 0.97, steady],
  [2.4, -0.1, steady],
  [2.68, -0.22, steady], // 最後一下舉得最高、停最久
  [HITS[2], 1.05, rushing],
  [3.2, 1, steady],
  [3.7, 0.5, steady],
];

function swingAt(seconds: number): number {
  const next = SWING.findIndex(([at]) => at > seconds);
  if (next <= 0) return SWING.at(next)![1];
  const [[from, start], [to, end, ease]] = [SWING[next - 1]!, SWING[next]!];
  return MathUtils.lerp(start, end, ease((seconds - from) / (to - from)));
}

/** 右手握著柄。 */
const GRIP: Bones = Object.fromEntries(['Index', 'Middle', 'Ring', 'Little'].flatMap((finger) => ['Proximal', 'Intermediate'].map((joint) => [`right${finger}${joint}`, [0, 0, 1.35]])));

/**
 * 右手舉在頭旁邊、往前打到螢幕的樣子。Q 版的手臂比頭的半徑還短，要往旁邊伸，槌子才不會埋進頭髮裡；
 * 一般身材要彎著手肘，只看上半身時鏡頭很近，伸直會跑出畫面。
 */
const RAISED = {
  normal: { rightShoulder: [0, 0, 0], rightUpperArm: [0, 0.3, 1.2], rightLowerArm: [0.82, 0.43, -2.21] },
  chibi: { rightShoulder: [0, 0, -0.2], rightUpperArm: [0, 0.1, -0.5], rightLowerArm: [0, 0, -0.6] },
} satisfies Record<string, Bones>;
const STRUCK = {
  normal: { rightShoulder: [0, 0, 0], rightUpperArm: [0, 0.9, 0.8], rightLowerArm: [0.8, 1.47, -1.07] },
  chibi: { rightShoulder: [0, 0.3, 0], rightUpperArm: [0, 0.55, -0.15], rightLowerArm: [0, 0.1, -0.1] },
  /** 三頭身的槌子比較小，手要抬高一點，才不會敲在螢幕的最下面。 */
  slender: { rightShoulder: [0, 0.3, 0], rightUpperArm: [0, 0.55, -0.45], rightLowerArm: [0, 0.1, -0.2] },
} satisfies Record<string, Bones>;
/** 槌子的柄往前（正）往後倒、往外側倒多少（弧度），0 是直立。 */
const TILT = {
  normal: { raised: { ahead: -0.8, aside: 0.2 }, struck: { ahead: 0.05, aside: 0.05 } },
  chibi: { raised: { ahead: -0.7, aside: 0.85 }, struck: { ahead: 0.3, aside: 0.3 } },
} as const;
/** 只看上半身時，彎腰和蹲下只做幾成，臉和槌子才不會跟著掉出畫面；二頭身的腿短，照做就好。 */
const UPRIGHT = { normal: 0.2, twoHeads: 1, threeHeads: 0.5 } as const;

/** 腰和高低的動作只做 kept（0～1），其他照舊。 */
function straighten(pose: Pose, kept: number): Pose {
  const torso = Object.fromEntries((['hips', 'spine', 'chest'] as const).map((bone) => [bone, (pose.bones[bone] ?? [0, 0, 0]).map((angle) => angle * kept) as unknown as Rotation]));
  return { ...pose, bones: { ...pose.bones, ...torso }, step: { ...pose.step, up: pose.step.up * kept } };
}

const TO_ARM: readonly BoneName[] = ['hips', 'spine', 'chest', 'rightShoulder', 'rightUpperArm', 'rightLowerArm'];

/** 手腕要轉多少，握著的柄才會朝那個方向；手 T-pose 時拇指朝 +Z、手指朝 -X。 */
function wristFor(bones: Bones, ahead: number, aside: number): Rotation {
  const forearm = TO_ARM.reduce((turn, bone) => turn.multiply(toQuaternion(bones[bone] ?? [0, 0, 0])), new Quaternion());
  // 柄從朝 +Z 立起來，槌面從朝 -X 轉到朝前，再往前倒、往角色的右邊倒。
  const upright = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(0, 0, -1), new Vector3(-1, 0, 0), new Vector3(0, 1, 0)));
  const tilted = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), aside).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), ahead)).multiply(upright);
  return toRotation(forearm.invert().multiply(tilted));
}

/** 掄起大木槌敲螢幕三下，最後一下最用力。身體照片段，右手依身材另外擺。 */
export const hammering: Act = {
  armed: true,
  pose(seconds, { chibi, slender = 0, whole }) {
    const acted = poseOf(momentOf(hammer, seconds), { angry: 1 });
    const kept = chibi ? MathUtils.lerp(UPRIGHT.twoHeads, UPRIGHT.threeHeads, slender) : UPRIGHT.normal;
    const pose = whole ? acted : straighten(acted, kept);
    const swing = swingAt(seconds);
    const body = chibi ? 'chibi' : 'normal';
    const struck = chibi ? between(STRUCK.chibi, STRUCK.slender, slender) : STRUCK.normal;
    const arm = between(RAISED[body], struck, swing);
    const bones: Bones = { ...pose.bones, ...arm, ...GRIP };
    const tilt = (way: 'ahead' | 'aside') => MathUtils.lerp(TILT[body].raised[way], TILT[body].struck[way], swing);
    return { ...pose, bones: { ...bones, rightHand: wristFor(bones, tilt('ahead'), tilt('aside')) } };
  },
  noise: once(...HITS.map((at) => ['smash', at] as const)),
};
