/**
 * 產生一個方塊人 VRM，讓專案不附任何模型也能跑，並讓測試涵蓋兩種 VRM 版本。
 * 走的是和一般 .vrm 完全相同的載入流程，也和真實模型一樣用蒙皮網格。
 */
type Vec3 = readonly [number, number, number];

interface Part {
  bone: string;
  parent: string | null;
  /** 骨頭在模型空間的位置（公尺，T-pose，面向 +Z，角色左手在 +X）。 */
  at: Vec3;
  /** 方塊相對於骨頭的中心與大小。 */
  center: Vec3;
  size: Vec3;
  color: number;
}

/** accessors 的前五個是網格，後面每個 skin 一個矩陣。 */
const FIRST_SKIN_ACCESSOR = 5;
const MATRIX_BYTES = 64;

const SKIN = 0;
const CLOTH = 1;
const HAIR = 2;

const centerParts: Part[] = [
  { bone: 'hips', parent: null, at: [0, 0.9, 0], center: [0, 0.03, 0], size: [0.26, 0.16, 0.17], color: HAIR },
  { bone: 'spine', parent: 'hips', at: [0, 1.0, 0], center: [0, 0.07, 0], size: [0.23, 0.15, 0.15], color: CLOTH },
  { bone: 'chest', parent: 'spine', at: [0, 1.13, 0], center: [0, 0.1, 0], size: [0.28, 0.2, 0.17], color: CLOTH },
  { bone: 'neck', parent: 'chest', at: [0, 1.36, 0], center: [0, 0.03, 0], size: [0.08, 0.08, 0.08], color: SKIN },
  { bone: 'head', parent: 'neck', at: [0, 1.42, 0], center: [0, 0.12, 0.01], size: [0.21, 0.23, 0.2], color: SKIN },
];

const leftParts: Part[] = [
  { bone: 'UpperArm', parent: 'chest', at: [0.18, 1.3, 0], center: [0.12, 0, 0], size: [0.23, 0.085, 0.085], color: CLOTH },
  { bone: 'LowerArm', parent: 'UpperArm', at: [0.42, 1.3, 0], center: [0.11, 0, 0], size: [0.21, 0.07, 0.07], color: SKIN },
  { bone: 'Hand', parent: 'LowerArm', at: [0.64, 1.3, 0], center: [0.07, 0, 0], size: [0.13, 0.035, 0.08], color: SKIN },
  { bone: 'UpperLeg', parent: 'hips', at: [0.08, 0.86, 0], center: [0, -0.2, 0], size: [0.12, 0.38, 0.13], color: HAIR },
  { bone: 'LowerLeg', parent: 'UpperLeg', at: [0.08, 0.46, 0], center: [0, -0.18, 0], size: [0.1, 0.36, 0.1], color: SKIN },
  { bone: 'Foot', parent: 'LowerLeg', at: [0.08, 0.08, 0], center: [0, -0.04, 0.05], size: [0.1, 0.07, 0.22], color: HAIR },
];

const flipX = ([x, y, z]: Vec3): Vec3 => [-x, y, z];

const onSide = (side: 'left' | 'right', part: Part): Part => ({
  ...part,
  bone: side + part.bone,
  parent: leftParts.some((p) => p.bone === part.parent) ? side + part.parent : part.parent,
  at: side === 'left' ? part.at : flipX(part.at),
  center: side === 'left' ? part.center : flipX(part.center),
});

const parts: Part[] = [
  ...centerParts,
  ...leftParts.map((part) => onSide('left', part)),
  ...leftParts.map((part) => onSide('right', part)),
];

/** 頭髮與眼睛：掛在 head 上，讓人看得出臉朝哪邊。 */
const headExtras = [
  { center: [0, 0.2, -0.02], size: [0.24, 0.12, 0.23], color: HAIR },
  { center: [0, 0.08, -0.09], size: [0.24, 0.26, 0.07], color: HAIR },
  { center: [0.05, 0.1, 0.112], size: [0.03, 0.045, 0.01], color: HAIR },
  { center: [-0.05, 0.1, 0.112], size: [0.03, 0.045, 0.01], color: HAIR },
] satisfies { center: Vec3; size: Vec3; color: number }[];

const CHIBI_BODY = 0.4;
const CHIBI_HEAD = 2.2;
/** 三頭身的頭要放大幾倍；給 headSize 用。 */
export const THREE_HEADS = 1.23;

const times = ([x, y, z]: Vec3, by: number): Vec3 => [x * by, y * by, z * by];
const resize = <T extends { center: Vec3; size: Vec3 }>(box: T, by: number): T => ({
  ...box,
  center: times(box.center, by),
  size: times(box.size, by),
});
const shrinkBody = (part: Part, headSize: number): Part => ({
  ...resize(part, part.bone === 'head' ? headSize : CHIBI_BODY),
  at: times(part.at, CHIBI_BODY),
});

const palette = [
  [1, 0.8, 0.7, 1],
  [0.36, 0.55, 0.95, 1],
  [0.13, 0.14, 0.25, 1],
];

/** 單位方塊：每面四個頂點，法線才會是平的。 */
function unitCube() {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (const axis of [0, 1, 2]) {
    for (const sign of [1, -1]) {
      const base = positions.length / 3;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        const p = [0, 0, 0];
        p[axis] = sign / 2;
        p[(axis + 1) % 3] = a / 2;
        p[(axis + 2) % 3] = (b * sign) / 2;
        positions.push(...p);
        normals.push(...[0, 1, 2].map((i) => (i === axis ? sign : 0)));
      }
      indices.push(...[0, 1, 2, 0, 2, 3].map((i) => base + i));
    }
  }
  return { positions, normals, indices };
}

interface PlaceholderOptions {
  scale?: number;
  /** 整個模型往上移（公尺）；負值代表腳在地板下。 */
  lift?: number;
  /** 頭大身體小的 Q 版比例。 */
  chibi?: boolean;
  /** Q 版的頭放大幾倍；沒有寫就是二頭身。 */
  headSize?: number;
}

export function buildPlaceholderVrm(
  specVersion: '0' | '1' = '1',
  { scale = 1, lift = 0, chibi = false, headSize = CHIBI_HEAD }: PlaceholderOptions = {},
): ArrayBuffer {
  const person = chibi ? parts.map((part) => shrinkBody(part, headSize)) : parts;
  // VRM 0.x 的模型背對 +Z，等於把整個人繞 Y 軸轉 180 度。
  const turn = specVersion === '1' ? scale : -scale;
  const face = ([x, y, z]: Vec3): Vec3 => [x * turn, y * scale, z * turn];

  const nodes: Record<string, unknown>[] = person.map((part) => {
    const parent = person.find((p) => p.bone === part.parent);
    const origin: Vec3 = parent?.at ?? [0, -lift / scale, 0];
    const local: Vec3 = [part.at[0] - origin[0], part.at[1] - origin[1], part.at[2] - origin[2]];
    return { name: part.bone, translation: face(local) };
  });

  const childrenOf = parts.map((part) =>
    parts.flatMap((p, index) => (p.parent === part.bone ? [index] : [])),
  );
  // 每個方塊完全跟著一根骨頭動；單位方塊的大小和位移寫在 inverse bind matrix 裡。
  const skins: { joints: number[]; inverseBindMatrices: number }[] = [];
  const bindMatrices: number[] = [];
  const addBox = (bone: number, box: { center: Vec3; size: Vec3; color: number }) => {
    const [sx, sy, sz] = box.size;
    bindMatrices.push(sx * scale, 0, 0, 0, 0, sy * scale, 0, 0, 0, 0, sz * scale, 0, ...face(box.center), 1);
    nodes.push({ mesh: box.color, skin: skins.length });
    skins.push({ joints: [bone], inverseBindMatrices: FIRST_SKIN_ACCESSOR + skins.length });
  };
  person.forEach((part, bone) => addBox(bone, part));
  headExtras.forEach((extra) => {
    const box = chibi ? resize(extra, headSize) : extra;
    addBox(parts.findIndex((p) => p.bone === 'head'), box);
  });
  childrenOf.forEach((children, bone) => {
    nodes[bone] = { ...nodes[bone], children };
  });

  const cube = unitCube();
  const vertexBytes = cube.positions.length * 4;
  const indexBytes = cube.indices.length * 2;
  const vertexCount = cube.positions.length / 3;
  const matricesAt = vertexBytes * 2 + indexBytes;
  const weightsAt = matricesAt + bindMatrices.length * 4;
  const jointsAt = weightsAt + vertexCount * 16;
  const bin = new ArrayBuffer(jointsAt + vertexCount * 4); // JOINTS_0 全是 0，不用填
  new Float32Array(bin, matricesAt, bindMatrices.length).set(bindMatrices);
  new Float32Array(bin, weightsAt, vertexCount * 4).forEach((_, i, weights) => {
    weights[i] = i % 4 === 0 ? 1 : 0;
  });
  new Float32Array(bin, 0, cube.positions.length).set(cube.positions);
  new Float32Array(bin, vertexBytes, cube.normals.length).set(cube.normals);
  new Uint16Array(bin, vertexBytes * 2, cube.indices.length).set(cube.indices);

  const json = {
    asset: { version: '2.0', generator: 'vrm-agents placeholder' },
    extensionsUsed: [specVersion === '1' ? 'VRMC_vrm' : 'VRM'],
    extensions: specVersion === '1' ? vrm1Extension() : vrm0Extension(),
    scene: 0,
    scenes: [{ nodes: [0, ...skins.map((_, i) => parts.length + i)] }],
    nodes,
    skins,
    meshes: palette.map((_, material) => ({
      primitives: [{ attributes: { POSITION: 0, NORMAL: 1, WEIGHTS_0: 3, JOINTS_0: 4 }, indices: 2, material }],
    })),
    materials: palette.map((baseColorFactor) => ({
      pbrMetallicRoughness: { baseColorFactor, metallicFactor: 0, roughnessFactor: 0.9 },
    })),
    buffers: [{ byteLength: bin.byteLength }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: vertexBytes },
      { buffer: 0, byteOffset: vertexBytes, byteLength: vertexBytes },
      { buffer: 0, byteOffset: vertexBytes * 2, byteLength: indexBytes },
      { buffer: 0, byteOffset: matricesAt, byteLength: bindMatrices.length * 4 },
      { buffer: 0, byteOffset: weightsAt, byteLength: vertexCount * 16 },
      { buffer: 0, byteOffset: jointsAt, byteLength: vertexCount * 4 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 24, type: 'VEC3', min: [-0.5, -0.5, -0.5], max: [0.5, 0.5, 0.5] },
      { bufferView: 1, componentType: 5126, count: 24, type: 'VEC3' },
      { bufferView: 2, componentType: 5123, count: 36, type: 'SCALAR' },
      { bufferView: 4, componentType: 5126, count: vertexCount, type: 'VEC4' },
      { bufferView: 5, componentType: 5121, count: vertexCount, type: 'VEC4' },
      ...skins.map((_, i) => ({
        bufferView: 3,
        byteOffset: i * MATRIX_BYTES,
        componentType: 5126,
        count: 1,
        type: 'MAT4',
      })),
    ],
  };
  return packGlb(JSON.stringify(json), bin);
}

function vrm1Extension() {
  return {
    VRMC_vrm: {
      specVersion: '1.0',
      meta: { name: '方塊人', authors: ['vrm-agents'], licenseUrl: 'https://vrm.dev/licenses/1.0/' },
      humanoid: { humanBones: Object.fromEntries(parts.map((part, node) => [part.bone, { node }])) },
    },
  };
}

function vrm0Extension() {
  return {
    VRM: {
      specVersion: '0.0',
      meta: { title: '方塊人' },
      humanoid: { humanBones: parts.map((part, node) => ({ bone: part.bone, node })) },
      materialProperties: [],
    },
  };
}

function packGlb(json: string, bin: ArrayBuffer): ArrayBuffer {
  const text = new TextEncoder().encode(json);
  const jsonLength = Math.ceil(text.length / 4) * 4;
  const glb = new ArrayBuffer(12 + 8 + jsonLength + 8 + bin.byteLength);
  const view = new DataView(glb);
  const bytes = new Uint8Array(glb);
  const u32 = (offset: number, value: number) => view.setUint32(offset, value, true);
  u32(0, 0x46546c67); // "glTF"
  u32(4, 2);
  u32(8, glb.byteLength);
  u32(12, jsonLength);
  u32(16, 0x4e4f534a); // "JSON"
  bytes.fill(0x20, 20, 20 + jsonLength);
  bytes.set(text, 20);
  u32(20 + jsonLength, bin.byteLength);
  u32(24 + jsonLength, 0x004e4942); // "BIN"
  bytes.set(new Uint8Array(bin), 28 + jsonLength);
  return glb;
}
