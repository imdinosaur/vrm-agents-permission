import { MathUtils, type PerspectiveCamera, type Vector3 } from 'three';
import type { Bust } from './avatar/bust';

export interface Size {
  readonly width: number;
  readonly height: number;
}

/** 平常探頭時，頭在畫面上多高（像素）。 */
const HEAD_PIXELS = 170;
/** 佔滿螢幕時，露出來的部分佔畫面高度多少；剩下的留給名牌。看全身時頭比較小，要多留一點，名牌才不會蓋住臉。 */
const FILL = { half: 0.94, whole: 0.84 } as const;
/** 螢幕下緣切在脖子下面多遠，以頭的高度為 1：探頭時剛好露出肩膀，變大時露出更多，才看得到手。 */
const CUT = { peek: 0.2, half: 0.42 } as const;
/** 鏡頭離上半身多遠，以頭的高度為 1；近一點，伸過來的手才會變大。 */
const HALF_DISTANCE = 5.5;
/** 看全身時退遠一點，以身高為 1；太近的話腳會像從頭頂往下看。 */
const WHOLE_DISTANCE = 3;
/** 看全身時腳底下留的空間，以身高為 1；鞋尖比較靠近鏡頭，看起來會低一點。 */
const UNDER_FEET = 0.025;

/** 好幾個人一起演時，每個人縮小成幾倍；第幾個數字就是幾個人。 */
const CROWD = [1, 1, 0.85, 0.72] as const;
/** 排成一排時相隔多遠，以身高為 1。 */
export const SPACING = 0.62;

/** count 個人一起演時，每個人是平常的幾倍大。 */
export const crowdScale = (count: number): number => CROWD[Math.min(count, CROWD.length - 1)]!;

/** 要露出多少：探頭、上半身，或整個人。 */
export type Shot = 'peek' | 'half' | 'whole';

/** 角色在視窗裡多大、在哪裡。 */
export interface Framing {
  /** 一公尺是幾個像素。 */
  readonly scale: number;
  /** 身體中心在視窗的哪裡（像素，從左邊算起）。 */
  readonly x: number;
  /** 視窗下緣切在角色的哪個高度（公尺）。 */
  readonly cut: number;
  /** 鏡頭的高度和距離（公尺）。 */
  readonly eyes: number;
  readonly distance: number;
}

/**
 * home：平常大小時身體中心的位置；growth：0 是平常的大小，1 是佔滿螢幕。
 * count：幾個人一起演；大家都從螢幕中央算起，而且一樣高，才對得上彼此的位置。
 */
export function framingOf({ neck, top, head }: Bust, { width, height }: Size, home: number, shot: Shot, growth: number, count = 1): Framing {
  const whole = shot === 'whole';
  const cut = whole ? -top * UNDER_FEET : neck - head * CUT[shot];
  // 以露出來的部分在畫面上多高來算，上半身和全身輪流出現時，才會每次都比上次大。
  const small = (HEAD_PIXELS / head) * (top - neck + head * CUT[shot === 'peek' ? 'peek' : 'half']);
  const roomy = height * FILL[whole ? 'whole' : 'half'] * crowdScale(count);
  // 直立的螢幕比較窄，要再縮小，左右兩邊的人才站得下。
  const full = Math.max(small, count > 1 ? Math.min(roomy, width / ((count - 1) * SPACING + 1.3)) : roomy);
  return {
    scale: (small * (full / small) ** growth) / (top - cut), // 每一級放大的倍數一樣
    x: count > 1 ? width / 2 : MathUtils.lerp(home, width / 2, MathUtils.smoothstep(growth, 0, 1)),
    cut,
    eyes: whole ? top / 2 : neck + head * 0.4,
    distance: whole ? top * WHOLE_DISTANCE : head * HALF_DISTANCE,
  };
}

/** 角色離開原本的位置多遠會完全看不見（公尺），[往左, 往右]；多留一點，才不會露出飄起來的頭髮和名牌。 */
export function exitsOf({ top }: Bust, { width }: Size, { scale, x }: Framing): readonly [left: number, right: number] {
  const margin = top * 0.55;
  return [-x / scale - margin, (width - x) / scale + margin];
}

/** 世界裡的一個位置，在視窗的哪裡（像素，從左上角算起）。鏡頭要先擺好。 */
export function pixelOf(place: Vector3, camera: PerspectiveCamera, { width, height }: Size): { readonly x: number; readonly y: number } {
  const { x, y } = place.clone().project(camera);
  return { x: ((x + 1) / 2) * width, y: ((1 - y) / 2) * height };
}

/** 完全躲到下緣以下要往下移多少公尺；多一點，才不會露出呆毛或跳起來的頭頂。 */
export const hidingDepth = ({ top, head }: Bust, { cut }: Framing): number => top - cut + head * 0.35;

/**
 * 從正前方平視，螢幕下緣才會像桌子的邊一樣平平地切過身體。
 * along：角色往右移動了多少公尺；鏡頭跟著走，跑到螢幕邊邊時才不會被拉寬。
 */
export function aim(camera: PerspectiveCamera, { width, height }: Size, { scale, x, cut, eyes, distance }: Framing, along: number): void {
  camera.aspect = 1;
  camera.position.set(along, eyes, distance);
  camera.lookAt(along, eyes, 0);
  // 先假設畫面是一個以鏡頭為中心的正方形，再從裡面切出視窗的範圍。
  const full = 2 * distance * Math.tan(MathUtils.degToRad(camera.fov) / 2) * scale;
  const left = full / 2 - (x + along * scale);
  const topEdge = full / 2 + (eyes - cut) * scale - height;
  camera.setViewOffset(full, full, left, topEdge, width, height);
  camera.updateMatrixWorld();
}
