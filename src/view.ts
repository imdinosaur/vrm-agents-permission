import { Box3, MathUtils, type PerspectiveCamera, Vector3 } from 'three';

/** 頭頂上方留給名牌的空間（公尺）。 */
const TAG_ROOM = 0.5;
/** 畫面邊緣的留白。 */
const MARGIN = 0.88;
/** 從角色看向鏡頭的方向：稍微從側面、從上面看。 */
const DIRECTION = new Vector3(0.34, 0.22, 0.9).normalize();

interface Size {
  readonly width: number;
  readonly height: number;
}

/** 坐在原點的人和桌椅佔用空間的八個角。 */
const corners = (topHeight: number): Vector3[] =>
  [-0.62, 0.62].flatMap((x) => [0, topHeight + TAG_ROOM].flatMap((y) => [-0.35, 0.95].map((z) => new Vector3(x, y, z))));

/** 讓角色和桌椅剛好放滿畫面，桌腳貼齊下緣。topHeight：頭頂最高到哪裡；footprint：桌椅的範圍。 */
export function aimAtSeat(camera: PerspectiveCamera, { width, height }: Size, topHeight: number, { min, max }: Box3): void {
  camera.aspect = width / height;
  const points = corners(topHeight);
  const target = new Box3().setFromPoints(points).getCenter(new Vector3());
  const right = new Vector3(0, 1, 0).cross(DIRECTION).normalize();
  const up = DIRECTION.clone().cross(right);
  const tanY = Math.tan(MathUtils.degToRad(camera.fov) / 2) * MARGIN;
  const tanX = tanY * camera.aspect;
  // 每個角都要在畫面裡：|橫向偏移| ≤ 到鏡頭的深度 × tan。
  const distances = points.map((point) => {
    const offset = point.sub(target);
    return Math.max(Math.abs(offset.dot(right)) / tanX, Math.abs(offset.dot(up)) / tanY) + offset.dot(DIRECTION);
  });
  camera.position.copy(target).addScaledVector(DIRECTION, Math.max(...distances));
  camera.lookAt(target);
  camera.clearViewOffset(); // 會順便更新投影
  camera.updateMatrixWorld();
  // 四周都有留白；把整個畫面往下移，最低的桌腳才會剛好站在工作列上。
  const feet = [min.x, max.x].flatMap((x) => [min.z, max.z].map((z) => new Vector3(x, 0, z).project(camera).y));
  const gap = MathUtils.inverseLerp(-1, 1, Math.min(...feet)) * height;
  camera.setViewOffset(width, height, 0, -gap, width, height);
}
