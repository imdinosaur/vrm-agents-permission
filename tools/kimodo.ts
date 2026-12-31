/**
 * 把 Kimodo 產生的動作（.npz，SOMA 骨架）剪一段，轉成 src/avatar/clips/ 用的 JSON。
 * 範例動作和自己用關鍵姿勢產生的都可以，兩種檔案裡的名稱不同。
 *
 *   node tools/kimodo.ts motion.npz out.json --from 42 --to 62 [--axis z] [--fps 30] [--loop]
 *
 * --axis：往哪個方向移動，z 是往前，x 是往左右。--loop：把頭尾修成接得起來，可以一直重複。
 */
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Clip } from '../src/avatar/clip.ts';
import type { BoneName } from '../src/avatar/rig.ts';
import { readNpz } from './npz.ts';

const SOURCE_FPS = 30;
/** Kimodo 的角色站直時，骨盆離地幾公尺。 */
const STANDING = 1;
/** 30 個關節的 SOMA 骨架的順序。 */
const JOINTS = [
  ...['Hips', 'Spine1', 'Spine2', 'Chest', 'Neck1', 'Neck2', 'Head', 'Jaw', 'LeftEye', 'RightEye'],
  ...['LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'LeftHandThumbEnd', 'LeftHandMiddleEnd'],
  ...['RightShoulder', 'RightArm', 'RightForeArm', 'RightHand', 'RightHandThumbEnd', 'RightHandMiddleEnd'],
  ...['LeftLeg', 'LeftShin', 'LeftFoot', 'LeftToeBase', 'RightLeg', 'RightShin', 'RightFoot', 'RightToeBase'],
];

/** 每根 VRM 骨頭：接在哪一根上面，方向取自哪個關節。VRM 的脊椎和脖子比較少節，取最上面那節，彎的總量才一樣。 */
type Link = readonly [bone: BoneName, parent: BoneName | null, joint: string];
const LINKS: readonly Link[] = [
  ['hips', null, 'Hips'],
  ['spine', 'hips', 'Spine2'],
  ['chest', 'spine', 'Chest'],
  ['neck', 'chest', 'Neck2'],
  ['head', 'neck', 'Head'],
  ...(['left', 'right'] as const).flatMap((side): Link[] => {
    const joint = side === 'left' ? 'Left' : 'Right';
    return [
      [`${side}Shoulder`, 'chest', `${joint}Shoulder`],
      [`${side}UpperArm`, `${side}Shoulder`, `${joint}Arm`],
      [`${side}LowerArm`, `${side}UpperArm`, `${joint}ForeArm`],
      [`${side}Hand`, `${side}LowerArm`, `${joint}Hand`],
      [`${side}UpperLeg`, 'hips', `${joint}Leg`],
      [`${side}LowerLeg`, `${side}UpperLeg`, `${joint}Shin`],
      [`${side}Foot`, `${side}LowerLeg`, `${joint}Foot`],
    ];
  }),
];

const round = (value: number) => Math.round(value * 1e4) / 1e4;

export interface Cut {
  readonly from: number;
  readonly to: number;
  readonly axis: 'x' | 'z';
  readonly fps: number;
  readonly loop: boolean;
}

export function convert(file: string, { from, to, axis, fps, loop }: Cut): Clip {
  const tables = readNpz(file);
  const [positions, rotations] = [tables.get('posed_joints') ?? tables.get('joints'), tables.get('global_rot_mats') ?? tables.get('rots')];
  if (!positions || !rotations) throw new Error('檔案裡沒有關節的位置（posed_joints 或 joints）和方向（global_rot_mats 或 rots）');
  const [frames, joints] = positions.shape as [number, number];
  if (joints !== JOINTS.length) throw new Error(`只支援 ${JOINTS.length} 個關節的 SOMA 骨架，這個檔案有 ${joints} 個`);
  if (!(from >= 0 && from < to && to < frames)) throw new Error(`只有第 0～${frames - 1} 格`);

  const placeOf = (frame: number, joint: string) =>
    new Vector3().fromArray(positions.values, (frame * joints + JOINTS.indexOf(joint)) * 3);
  const facingOf = (frame: number, joint: string) => {
    const m = rotations.values.subarray((frame * joints + JOINTS.indexOf(joint)) * 9);
    return new Quaternion().setFromRotationMatrix(
      new Matrix4().set(m[0]!, m[1]!, m[2]!, 0, m[3]!, m[4]!, m[5]!, 0, m[6]!, m[7]!, m[8]!, 0, 0, 0, 0, 1),
    );
  };
  const leg = placeOf(0, 'LeftLeg').distanceTo(placeOf(0, 'LeftShin')) + placeOf(0, 'LeftShin').distanceTo(placeOf(0, 'LeftFoot'));

  const step = SOURCE_FPS / fps;
  if (!Number.isInteger(step)) throw new Error(`fps 要能整除 ${SOURCE_FPS}`);
  const kept = Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, index) => from + index * step);
  const share = (index: number) => index / (kept.length - 1);
  const up = kept.map((frame) => (placeOf(frame, 'Hips').y - STANDING) / leg);
  const drift = loop ? up.at(-1)! - up[0]! : 0;
  const start = placeOf(from, 'Hips')[axis];

  const bones: Partial<Record<BoneName, number[]>> = {};
  for (const [bone, parent, joint] of LINKS) {
    const above = LINKS.find(([name]) => name === parent)?.[2];
    const turns = kept.map((frame) => (above ? facingOf(frame, above).invert() : new Quaternion()).multiply(facingOf(frame, joint)));
    // 接起來時的落差平均分攤到整段：第一格補滿，變成和最後一格一樣；越後面補越少。
    const gap = turns.at(-1)!.clone().multiply(turns[0]!.clone().invert());
    let before = turns[0]!;
    bones[bone] = turns.flatMap((turn, index) => {
      if (loop) turn.premultiply(gap.clone().slerp(new Quaternion(), share(index)));
      if (turn.dot(before) < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w); // 同一個方向有兩種寫法，用和上一格接近的
      before = turn;
      return turn.toArray().map(round);
    });
  }
  return {
    fps,
    along: kept.map((frame) => round((placeOf(frame, 'Hips')[axis] - start) / leg)),
    up: up.map((height, index) => round(height + drift * (1 - share(index)))),
    bones,
  };
}

if (import.meta.main) {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      from: { type: 'string', default: '0' },
      to: { type: 'string' },
      axis: { type: 'string', default: 'z' },
      fps: { type: 'string', default: '30' },
      loop: { type: 'boolean', default: false },
    },
  });
  const [input, output] = positionals;
  if (!input || !output || !values.to || (values.axis !== 'x' && values.axis !== 'z')) {
    throw new Error('用法：node tools/kimodo.ts motion.npz out.json --from 42 --to 62 [--axis z] [--fps 30] [--loop]');
  }
  const clip = convert(input, { from: Number(values.from), to: Number(values.to), axis: values.axis, fps: Number(values.fps), loop: values.loop });
  writeFileSync(output, `${JSON.stringify(clip)}\n`);
  console.log(`${output}：${clip.up.length} 格，移動 ${clip.along.at(-1)} 個腿長`);
}
