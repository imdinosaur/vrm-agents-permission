import { Euler, Quaternion } from 'three';
import type { BoneName } from './rig';

/** 尤拉角（弧度，順序 YXZ），以面向 +Z 的 T-pose 為零點。 */
export type Rotation = readonly [x: number, y: number, z: number];
export type Bones = Partial<Record<BoneName, Rotation>>;

export const toQuaternion = ([x, y, z]: Rotation): Quaternion => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'));

export const toRotation = (turn: Quaternion): Rotation => {
  const { x, y, z } = new Euler().setFromQuaternion(turn, 'YXZ');
  return [x, y, z];
};
