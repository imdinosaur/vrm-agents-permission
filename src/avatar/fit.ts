import { Vector3 } from 'three';
import { armOnDesk, type Calling, HOP, hoppingOnChair, SITTING, STANDING_LIFT, toQuaternion, wavingFromChair } from './calling';
import type { BoneName, Rig } from './rig';

/** 依模型身材算出的尺寸（公尺），讓桌椅、名牌和鏡頭配合角色。 */
export interface Proportions {
  /** 椅面的高度。 */
  readonly seatTop: number;
  /** booster：矮角色的高腳椅，疊了幾本書墊高。 */
  readonly seatKind: 'chair' | 'booster';
  readonly deskHeight: number;
  /** 桌子前緣離身體中心多遠。 */
  readonly deskFront: number;
  readonly keyboardDistance: number;
  readonly laptopScale: number;
  /** 坐著時名牌的高度，剛好在頭頂上方。 */
  readonly labelHeight: number;
  /** 名牌的最高位置，鏡頭要留這麼多空間。 */
  readonly topHeight: number;
}

/** 一種身材怎麼叫你、坐多高、桌椅多大。 */
export interface Fit {
  readonly calling: Calling;
  /** 坐著時骨盆比站在地上低多少；負值代表更高。 */
  readonly seatDrop: number;
  readonly proportions: Proportions;
}

/** 手腕離身體中線的最小距離（公尺），再近手臂會穿過身體。 */
const MIN_WRIST_OFFSET = 0.085;
/** 矮角色也用一般高度的桌子，靠墊高的椅子坐上來。 */
const CHIBI_DESK_HEIGHT = 0.72;
/** 矮角色的手放在桌上時，手臂往下垂的角度（弧度）；椅子高度依它計算。 */
const CHIBI_ARM_DROOP = 0.35;

/** 必須在角色還沒擺姿勢時量。 */
export const fitFor = (rig: Rig): Fit => (rig.chibi ? chibiFit(rig) : standardFit(rig));

function armOf(rig: Rig) {
  const length = (from: BoneName, to: BoneName) => rig.positionOf(from).distanceTo(rig.positionOf(to));
  return {
    shoulder: rig.positionOf('leftUpperArm'),
    upperArm: length('leftUpperArm', 'leftLowerArm'),
    forearm: length('leftLowerArm', 'leftHand'),
  };
}

/** 手放在桌上時，左手腕相對於左肩的位置（T-pose 的手臂朝 +X）。 */
function wristOnDesk(opening: number, upperArm: number, forearm: number): Vector3 {
  const arm = armOnDesk(opening);
  const shoulder = toQuaternion(arm.UpperArm);
  const elbow = shoulder.clone().multiply(toQuaternion(arm.LowerArm));
  return new Vector3(upperArm, 0, 0).applyQuaternion(shoulder).add(new Vector3(forearm, 0, 0).applyQuaternion(elbow));
}

/** 坐下時骨盆比站直時低多少：小腿的角度不變，所以只差在大腿。很多模型的腿本來就有點斜，要算進去。 */
function seatDropOf(rig: Rig): number {
  const hip = rig.positionOf('leftUpperLeg');
  const knee = rig.positionOf('leftLowerLeg');
  const slant = Math.atan2(knee.z - hip.z, hip.y - knee.y);
  return hip.y - knee.y - Math.hypot(knee.y - hip.y, knee.z - hip.z) * Math.cos(SITTING.bend + slant);
}

/** 正常比例：腳踩地，桌子配合手的高度。 */
function standardFit(rig: Rig): Fit {
  const { shoulder, upperArm, forearm } = armOf(rig);
  let opening = 0;
  while (opening < 1 && shoulder.x + wristOnDesk(opening, upperArm, forearm).x < MIN_WRIST_OFFSET) opening += 0.02;
  const seatDrop = seatDropOf(rig);
  const labelHeight = rig.positionOf('head').y - seatDrop + 0.28;
  const keyboardDistance = Math.max(forearm + upperArm * 0.35, shoulder.z + wristOnDesk(opening, upperArm, forearm).z);
  return {
    calling: wavingFromChair(opening),
    seatDrop,
    proportions: {
      seatTop: rig.positionOf('leftUpperLeg').y - seatDrop - 0.075,
      seatKind: 'chair',
      deskHeight: shoulder.y - seatDrop - upperArm - 0.02,
      deskFront: keyboardDistance - 0.12,
      keyboardDistance,
      laptopScale: 1,
      labelHeight,
      topHeight: labelHeight,
    },
  };
}

/** 矮角色：桌子高度固定，把椅子墊高到短短的手臂剛好搆得到桌面。 */
function chibiFit(rig: Rig): Fit {
  const { shoulder, upperArm, forearm } = armOf(rig);
  const arm = upperArm + forearm;
  const hips = rig.positionOf('hips').y;
  const seatDrop = shoulder.y - (CHIBI_DESK_HEIGHT + 0.03 + Math.sin(CHIBI_ARM_DROOP) * arm);
  const labelHeight = rig.height - seatDrop + 0.05;
  const keyboardDistance = shoulder.z + Math.cos(CHIBI_ARM_DROOP) * arm;
  return {
    calling: hoppingOnChair,
    seatDrop,
    proportions: {
      seatTop: hips * STANDING_LIFT - seatDrop, // 站起來時腳底剛好踩在椅面上
      seatKind: 'booster',
      deskHeight: CHIBI_DESK_HEIGHT,
      deskFront: keyboardDistance - 0.05,
      keyboardDistance,
      laptopScale: 0.62,
      labelHeight,
      topHeight: labelHeight + hips * (STANDING_LIFT + HOP),
    },
  };
}
