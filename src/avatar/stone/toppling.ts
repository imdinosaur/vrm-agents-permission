/** 硬邦邦的人往左邊倒下：照外形算出會停在什麼角度，倒的途中也一直碰著地面。 */
import { Box2, MathUtils, Vector2 } from 'three';

/** 倒下多少時，身體在哪裡：繞著 pivot 轉 angle，再往上移 lift。 */
export interface Tilt {
  /** 往左倒了多少（弧度）。 */
  readonly angle: number;
  readonly lift: number;
  /** 最高的地方離地面多高（公尺）。 */
  readonly top: number;
}

const { degToRad } = MathUtils;
/** 從倒了一半開始找停得住的角度，最多找到頭比腳低很多為止。 */
const SEARCH = { from: degToRad(50), to: degToRad(130), step: degToRad(2) } as const;
/** 比前後這麼多度都低才算停得住；頭髮的小突起擋不住整個人。 */
const STEADY = 5;

export class Toppling {
  /**
   * 重心，用外形的正中央：頂點大多集中在頭髮，拿來平均的話會偏向頭，變成頭下腳上。
   * 倒下時重心只會直直往下掉，腳會往另一邊滑開，所以躺好之後還是在畫面中間。
   */
  readonly pivot = new Vector2();
  /** 躺平時的角度。 */
  readonly rest: number;

  /** points：站著時身體表面的點（公尺），從正面看；地面的高度是 0。 */
  constructor(private readonly points: readonly Vector2[]) {
    if (points.length > 0) new Box2().setFromPoints([...points]).getCenter(this.pivot);
    this.rest = this.settle();
  }

  at(angle: number): Tilt {
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    let [lowest, highest] = [Infinity, -Infinity];
    for (const { x, y } of this.points) {
      const height = this.pivot.y + (x - this.pivot.x) * sin + (y - this.pivot.y) * cos;
      lowest = Math.min(lowest, height);
      highest = Math.max(highest, height);
    }
    return Number.isFinite(lowest) ? { angle, lift: -lowest, top: highest - lowest } : { angle, lift: 0, top: 0 };
  }

  /** 重心最低的角度才停得住：例如裙襬和頭一起碰到地。 */
  private settle(): number {
    const count = Math.round((SEARCH.to - SEARCH.from) / SEARCH.step);
    const angles = Array.from({ length: count + 1 }, (_, index) => SEARCH.from + index * SEARCH.step);
    const heights = angles.map((angle) => this.at(angle).lift);
    const steady = heights.findIndex((height, index) => heights.slice(Math.max(0, index - STEADY), index + STEADY + 1).every((other) => other >= height));
    return angles[steady] ?? Math.PI / 2;
  }
}
