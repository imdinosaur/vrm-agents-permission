import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import type { Proportions } from '../avatar/fit';

/** 每個位子的椅子和杯子顏色不同。 */
const ACCENTS = ['#5a6ea8', '#e8705a', '#3f9c86', '#d9a13b', '#8a66b8', '#c65b8a'];

const material = (color: string, roughness = 0.8) => new MeshStandardMaterial({ color, roughness });

/** 材質大家共用，不用跟著角色丟掉。 */
const wood = material('#b98a62');
const dark = material('#33364a', 0.6);
const accents = ACCENTS.map((color) => material(color));
const bookCovers = [material('#e9e2d3'), material('#7d8bb5')] as const;

type At = readonly [x: number, y: number, z: number];

function box(size: At, at: At, mat: MeshStandardMaterial): Mesh {
  const mesh = new Mesh(new BoxGeometry(...size), mat);
  mesh.position.set(...at);
  return mesh;
}

function cylinder(radius: number, height: number, y: number, mat: MeshStandardMaterial): Mesh {
  const mesh = new Mesh(new CylinderGeometry(radius, radius, height, 24), mat);
  mesh.position.y = y;
  return mesh;
}

const stand = (seatTop: number): Mesh[] => [
  cylinder(0.03, seatTop - 0.06, (seatTop - 0.06) / 2, dark),
  cylinder(0.22, 0.03, 0.015, dark),
];

const chair = (seatTop: number, accent: MeshStandardMaterial): Mesh[] => [
  box([0.44, 0.06, 0.42], [0, seatTop - 0.03, 0.04], accent),
  box([0.34, 0.24, 0.04], [0, seatTop + 0.24, -0.23], accent),
  box([0.05, 0.2, 0.03], [0, seatTop + 0.06, -0.235], dark),
  ...stand(seatTop),
];

/** 矮角色的高腳椅：坐墊還不夠高，再疊幾本書。椅面夠大，站上去也不會踩空。 */
function booster(seatTop: number, accent: MeshStandardMaterial): Mesh[] {
  const book = (index: number, turn: number, mat: MeshStandardMaterial) => {
    const mesh = box([0.26 - index * 0.015, 0.035, 0.22], [0, seatTop - 0.0175 - index * 0.036, 0], mat);
    mesh.rotation.y = turn;
    return mesh;
  };
  const cushion = seatTop - 0.108;
  return [book(0, 0.12, accent), book(1, -0.18, bookCovers[0]), book(2, 0.05, bookCovers[1]), cylinder(0.17, 0.05, cushion - 0.025, dark), ...stand(cushion)];
}

const SEATS = { chair, booster };
const DESK = { width: 1.2, depth: 0.55, thickness: 0.035 } as const;

/** 桌椅、筆電和杯子；角色坐在原點、面向 +Z。筆電背對鏡頭，才不會擋住臉。slot：第幾個位子。 */
export function furnitureFor({ seatTop, seatKind, deskHeight, deskFront, keyboardDistance, laptopScale: size }: Proportions, slot: number): Group {
  const accent = accents[slot % accents.length]!;
  const deskCenter = deskFront + DESK.depth / 2;
  const legHeight = deskHeight - DESK.thickness;
  const laptopZ = keyboardDistance + 0.1 * size;
  const lid = box([0.34 * size, 0.21 * size, 0.01], [0, deskHeight + 0.11 * size, laptopZ + 0.145 * size], dark);
  lid.rotation.x = 0.3;
  return new Group().add(
    ...SEATS[seatKind](seatTop, accent),
    box([DESK.width, DESK.thickness, DESK.depth], [0, deskHeight - DESK.thickness / 2, deskCenter], wood),
    ...[-0.56, 0.56].map((x) => box([0.04, legHeight, DESK.depth - 0.06], [x, legHeight / 2, deskCenter], wood)),
    box([0.34 * size, 0.015, 0.22 * size], [0, deskHeight + 0.0075, laptopZ], dark),
    lid,
    box([0.07, 0.09, 0.07], [0.3, deskHeight + 0.045, deskFront + 0.07], accent),
  );
}

export function disposeFurniture(furniture: Group): void {
  for (const part of furniture.children) if (part instanceof Mesh) part.geometry.dispose();
}
