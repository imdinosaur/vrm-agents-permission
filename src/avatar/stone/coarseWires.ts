/** 疏一點的線框。取自 vrm-agents 的全像投影。 */
import { Box3, type BufferAttribute, type InterleavedBufferAttribute, Vector3 } from 'three';

type Positions = BufferAttribute | InterleavedBufferAttribute;

/** 位置差不到全長的十三萬分之一，就當作同一點；貼圖接縫兩側的頂點是分開的，但位置相同。 */
const FINE = 2 ** 17 - 1;

/** 每格 size 見方、每個方向 steps 格時，每個頂點在第幾格。 */
function cellsOf(positions: Positions, { min }: Box3, size: number, steps: number): Float64Array {
  const cells = new Float64Array(positions.count);
  for (let vertex = 0; vertex < positions.count; vertex++) {
    const x = Math.floor((positions.getX(vertex) - min.x) / size);
    const y = Math.floor((positions.getY(vertex) - min.y) / size);
    const z = Math.floor((positions.getZ(vertex) - min.z) / size);
    cells[vertex] = x + steps * (y + steps * z);
  }
  return cells;
}

/** 每個頂點屬於哪一塊相連的表面，用那一塊其中一個頂點的編號表示。 */
function piecesOf(positions: Positions, corners: ArrayLike<number>, bounds: Box3, size: number): Uint32Array {
  const parent = Uint32Array.from({ length: positions.count }, (_, vertex) => vertex);
  const rootOf = (vertex: number): number => {
    let root = vertex;
    while (parent[root] !== root) root = parent[root] = parent[parent[root]!]!;
    return root;
  };
  const join = (a: number, b: number) => {
    parent[rootOf(a)] = rootOf(b);
  };
  const first = new Map<number, number>();
  cellsOf(positions, bounds, size / FINE, FINE + 1).forEach((cell, vertex) => {
    const twin = first.get(cell);
    if (twin === undefined) first.set(cell, vertex);
    else join(vertex, twin);
  });
  for (let corner = 0; corner < corners.length; corner += 3) {
    join(corners[corner]!, corners[corner + 1]!);
    join(corners[corner]!, corners[corner + 2]!);
  }
  return parent.map((_, vertex) => rootOf(vertex));
}

/** 表面大致朝哪一邊：前後、左右、上下共六種。 */
function facingOf(normals: Positions, vertex: number): number {
  const direction = [normals.getX(vertex), normals.getY(vertex), normals.getZ(vertex)];
  const sizes = direction.map(Math.abs);
  const axis = sizes.indexOf(Math.max(...sizes));
  return axis * 2 + (direction[axis]! < 0 ? 1 : 0);
}

/**
 * 把細密的網格變成疏一點、大小平均的線框：每 cell 見方只留一個頂點，連起原本相鄰的格子。
 * 直接照原本的三角形畫線，角色在畫面上會密到變成一整片。
 *
 * 留下的都是原本的頂點，所以骨架照樣帶得動。不相連的表面（裙子和腿）分開算，動起來才不會互相拉扯；
 * normals：有給的話，薄薄一片的正面和背面（髮束）也分開算，線才不會從中間穿過去；線會比較多。
 * corners：要畫線的三角形，每三個頂點一組。回傳值每三個是一條線：起點、終點、終點。
 */
export function coarseWires(positions: Positions, normals: Positions | null, corners: ArrayLike<number>, cell: number): number[] {
  const bounds = new Box3().setFromBufferAttribute(positions as BufferAttribute);
  const size = Math.max(...bounds.getSize(new Vector3()).toArray());
  if (!(size > 0)) return [];
  const pieces = piecesOf(positions, corners, bounds, size);
  const steps = Math.ceil(size / cell) + 1;
  const cells = cellsOf(positions, bounds, cell, steps);
  const keeper = new Map<number, number>();
  const kept = (vertex: number): number => {
    const key = (pieces[vertex]! * steps ** 3 + cells[vertex]!) * 6 + (normals ? facingOf(normals, vertex) : 0);
    const known = keeper.get(key);
    if (known !== undefined) return known;
    keeper.set(key, vertex);
    return vertex;
  };
  const drawn = new Set<number>();
  const wires: number[] = [];
  const connect = (a: number, b: number) => {
    const key = Math.min(a, b) * positions.count + Math.max(a, b);
    if (a === b || drawn.has(key)) return;
    drawn.add(key);
    wires.push(a, b, b);
  };
  for (let corner = 0; corner < corners.length; corner += 3) {
    const [a, b, c] = [kept(corners[corner]!), kept(corners[corner + 1]!), kept(corners[corner + 2]!)];
    connect(a, b);
    connect(b, c);
    connect(c, a);
  }
  return wires;
}
