/** 螢幕被敲裂的樣子：畫在角色前面，像裂在玻璃上。只是畫上去的，滑鼠照樣點得到後面。 */
import type { Size } from './view';

/** 一條裂痕，從中心往外；座標以裂痕的半徑為 1。 */
type Line = readonly (readonly [x: number, y: number])[];

export interface Shatter {
  /** 靠近中心的主要裂痕，和比較細的其他部分。 */
  readonly thick: readonly Line[];
  readonly thin: readonly Line[];
  /** 中心碎掉的小塊，每塊的角和多白（0～1）。 */
  readonly shards: readonly { readonly corners: Line; readonly white: number }[];
}

/** 裂開要多久、留多久、再花多久消失（秒）。不會一直留著，才不會擋住要看的東西。 */
export const CRACK = { spread: 0.14, stay: 10, fade: 1.5 } as const;
/** 第幾下敲出來的裂痕半徑多大，以視窗高度為 1；越敲越大，之後都和最後一個一樣。 */
const RADIUS = [0.2, 0.3, 0.52] as const;
/** 主要的裂痕多粗，以視窗高度為 1；細的是它的幾成。 */
const WIDTH = 0.0032;
const THIN = 0.5;
/** 裂痕在離中心這些地方轉彎；相鄰兩條也在這些地方互相連起來。 */
const BENDS = [0, 0.07, 0.15, 0.25, 0.37, 0.5, 0.65, 0.82, 1] as const;
/** 粗的部分到第幾個彎為止。 */
const THICK = 4;
/** 只有靠近中心的幾圈會碎成小塊。 */
const BROKEN = 3;

const TAU = Math.PI * 2;

/** 每次敲都裂得不一樣；random：0～1 的亂數。 */
export function shatter(random: () => number): Shatter {
  const swerve = (amount: number) => (random() - 0.5) * 2 * amount;
  const count = 9 + Math.floor(random() * 4);
  /** 每條往外的裂痕，從中心排到最外面；長短差很多，轉彎的地方也不在同一圈上，才不會像蜘蛛網。 */
  const spokes = Array.from({ length: count }, (_, index): Line => {
    let angle = ((index + swerve(0.38)) / count) * TAU;
    const bends = 4 + Math.floor(random() ** 1.3 * (BENDS.length - 3));
    return BENDS.slice(0, bends).map((at, bend) => {
      angle += swerve(bend < 2 ? 0 : 0.13);
      const distance = at * (1 + swerve(0.16));
      return [Math.cos(angle) * distance, Math.sin(angle) * distance];
    });
  });
  const branches = spokes.flatMap((spoke) =>
    spoke.slice(2, -1).flatMap(([x, y]): Line[] => {
      if (random() > 0.32) return [];
      const angle = Math.atan2(y, x) + (random() < 0.5 ? -1 : 1) * (0.4 + random() * 0.6);
      const reach = 0.06 + random() * 0.16;
      const [bentX, bentY] = [x + Math.cos(angle) * reach, y + Math.sin(angle) * reach];
      const next = angle + swerve(0.6);
      return [[[x, y], [bentX, bentY], [bentX + Math.cos(next) * reach * 0.6, bentY + Math.sin(next) * reach * 0.6]]];
    }),
  );
  /** 相鄰兩條之間的每一格：靠中心的邊和外側的邊。 */
  const cells = spokes.flatMap((one, index) => {
    const next = spokes[(index + 1) % count]!;
    return Array.from({ length: Math.min(one.length, next.length) - 1 }, (_, ring) => ({ ring: ring + 1, inner: [one[ring]!, next[ring]!] as const, outer: [one[ring + 1]!, next[ring + 1]!] as const }));
  });
  return {
    thick: spokes.map((spoke) => spoke.slice(0, THICK + 1)),
    // 越外圈越少連起來。
    thin: [...spokes.map((spoke) => spoke.slice(THICK)).filter(({ length }) => length > 1), ...branches, ...cells.filter(({ ring }) => random() > ring * 0.24).map(({ outer }) => outer)],
    shards: cells
      .filter(({ ring }) => ring <= BROKEN && random() > 0.35)
      .map(({ inner, outer }) => ({ corners: [inner[0], outer[0], outer[1], inner[1]], white: 0.08 + random() * 0.32 })),
  };
}

/** 留在畫面上的一個裂痕。 */
interface Crack {
  /** 敲在哪裡、多大（像素）。 */
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly thick: Path2D;
  readonly thin: Path2D;
  readonly shards: readonly { readonly shape: Path2D; readonly white: number }[];
  /** 裂開多久了（秒）。 */
  readonly age: number;
}

const pathOf = (lines: readonly Line[], closed: boolean, radius: number): Path2D => {
  const path = new Path2D();
  for (const line of lines) {
    line.forEach(([x, y], index) => (index === 0 ? path.moveTo(x * radius, y * radius) : path.lineTo(x * radius, y * radius)));
    if (closed) path.closePath();
  }
  return path;
};

/** 一個視窗上的所有裂痕。 */
export class Cracks {
  private cracks: readonly Crack[] = [];

  constructor(private readonly random: () => number = Math.random) {}

  /** 現在有幾個。 */
  get count(): number {
    return this.cracks.length;
  }

  /** 敲在這裡（像素，從視窗的左上角算起）；連續敲會越裂越大。 */
  add(x: number, y: number, { height }: Size): void {
    const recent = this.cracks.filter(({ age }) => age < CRACK.stay / 2).length;
    const radius = height * RADIUS[Math.min(recent, RADIUS.length - 1)]!;
    const { thick, thin, shards } = shatter(this.random);
    const made = shards.map(({ corners, white }) => ({ shape: pathOf([corners], true, radius), white }));
    this.cracks = [...this.cracks, { x, y, radius, thick: pathOf(thick, false, radius), thin: pathOf(thin, false, radius), shards: made, age: 0 }];
  }

  update(delta: number): void {
    if (this.cracks.length === 0) return;
    this.cracks = this.cracks.map((crack) => ({ ...crack, age: crack.age + delta })).filter(({ age }) => age < CRACK.stay + CRACK.fade);
  }

  /** 視窗改變大小，或從頭開始時。 */
  clear(): void {
    this.cracks = [];
  }

  /** 疊在剛畫好的角色上面。size：視窗的大小（像素）。 */
  draw(paper: CanvasRenderingContext2D, { height }: Size): void {
    if (this.cracks.length === 0) return;
    const ratio = paper.canvas.height / height;
    const width = Math.max(1, height * WIDTH);
    paper.save();
    paper.globalCompositeOperation = 'source-over';
    paper.lineJoin = 'bevel';
    for (const { x, y, thick, thin, shards, age } of this.cracks) {
      const spread = 1 - (1 - Math.min(1, (age + 0.03) / CRACK.spread)) ** 3;
      const scale = ratio * spread;
      paper.setTransform(scale, 0, 0, scale, x * ratio, y * ratio);
      paper.globalAlpha = Math.min(1, Math.max(0, (CRACK.stay + CRACK.fade - age) / CRACK.fade));
      for (const { shape, white } of shards) {
        paper.fillStyle = `rgb(255 255 255 / ${white})`;
        paper.fill(shape);
      }
      // 深色的粗線墊在白線底下，後面的視窗是黑是白都看得到。
      for (const [color, more] of [['rgb(18 28 44 / 0.5)', width * 1.3], ['rgb(248 252 255 / 0.95)', 0]] as const) {
        paper.strokeStyle = color;
        paper.lineWidth = width * THIN + more;
        paper.stroke(thin);
        paper.lineWidth = width + more;
        paper.stroke(thick);
      }
    }
    paper.restore();
  }
}
