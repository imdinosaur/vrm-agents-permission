/** 疊在本尊外面的一層：石頭和 FUI 網格。和本尊共用身體的形狀、骨架和表情，本尊完全不用改。 */
import { BufferGeometry, Group, type Material, Mesh, type Object3D, type ShaderMaterial, SkinnedMesh, Vector2, Vector3 } from 'three';
import { inSlices } from '../../pacing';
import { isShown, isSolid } from '../painted';
import { coarseWires } from './coarseWires';
import { CELL, maskMaterial, stoneUniforms, surfaceMaterial, wireMaterial } from './materials';

/** 依序：先擋掉本尊（本尊是 0），再畫石頭；半透明的網格最後。 */
const ORDER = { mask: -1, stone: 1, grid: 2, wires: 3 } as const;

interface Layer {
  readonly source: Mesh;
  readonly mesh: Mesh;
  readonly kind: keyof typeof ORDER;
}

const listOf = (material: Material | Material[]): readonly Material[] => [material].flat();

/** 有形狀的那些三角形，每三個頂點一組。 */
function solidCorners({ geometry, material }: Mesh): readonly number[] {
  const { index, groups, attributes } = geometry;
  const all: readonly number[] = index ? Array.from(index.array) : Array.from({ length: attributes.position!.count }, (_, corner) => corner);
  if (!Array.isArray(material)) return isSolid(material) ? all : [];
  return groups.flatMap(({ start, count, materialIndex = 0 }) => {
    const one = material[materialIndex];
    return one && isSolid(one) ? all.slice(start, start + count) : [];
  });
}

/** 同一個模型的角色共用身體，線只要算一次。 */
const known = new WeakMap<BufferGeometry, readonly number[]>();

/** 線框只多一份連線的順序，頂點和本尊共用。 */
function wireGeometry(source: Mesh, unit: number): BufferGeometry | null {
  const { geometry } = source;
  const { position, normal, uv, skinIndex, skinWeight } = geometry.attributes;
  const order = known.get(geometry) ?? coarseWires(position!, normal!, solidCorners(source), CELL / unit);
  known.set(geometry, order);
  if (order.length === 0) return null;
  const wires = new BufferGeometry();
  for (const [name, attribute] of Object.entries({ position, normal, uv, skinIndex, skinWeight })) {
    if (attribute) wires.setAttribute(name, attribute);
  }
  wires.setIndex([...order]);
  return wires;
}

export class Shell {
  readonly uniforms = stoneUniforms();
  private readonly root = new Group();
  private readonly layers: Layer[] = [];
  private readonly materials = new Set<ShaderMaterial>();
  private readonly wireframes: BufferGeometry[] = [];
  private readonly sources: readonly Mesh[];

  /** place：放這一層的地方，要在場景的原點；character：本尊。 */
  constructor(place: Object3D, character: Object3D) {
    const sources: Mesh[] = [];
    character.traverse((part) => {
      if (part instanceof Mesh && listOf(part.material).some(isShown)) sources.push(part);
    });
    this.sources = sources;
    this.root.visible = false;
    place.add(this.root);
  }

  /** 做好每一層；很花時間，分成小段慢慢做。 */
  async build(): Promise<Object3D> {
    const { uniforms } = this;
    const pause = inSlices();
    for (const source of this.sources) {
      const unit = source.getWorldScale(new Vector3()).y;
      const making = { uniforms, unit };
      this.add(source, 'mask', (original) => (isSolid(original) ? maskMaterial(making, original) : null));
      this.add(source, 'stone', (original) => (isSolid(original) ? surfaceMaterial(making, original, 'outline') : null));
      this.add(source, 'stone', (original) => surfaceMaterial(making, original, 'stone'));
      this.add(source, 'grid', (original) => surfaceMaterial(making, original, 'grid'));
      const wires = wireGeometry(source, unit);
      if (wires) {
        this.wireframes.push(wires);
        this.put(source, 'wires', wires, this.keep(wireMaterial(making)));
      }
      await pause();
    }
    return this.root;
  }

  /** 每個畫面呼叫一次，要在本尊擺好姿勢之後。shown：這一層要不要出現；original：本尊要不要出現。 */
  show(shown: boolean, original: boolean): void {
    this.root.visible = shown;
    // 藏本尊用圖層，不動 visible；骨架照樣會更新。
    for (const source of this.sources) {
      if (original) source.layers.enable(0);
      else source.layers.disable(0);
    }
    if (!shown) return;
    const isGrid = this.uniforms.gridded.value > 0;
    const isWhole = this.uniforms.broken.value < 0;
    const { value: risen } = this.uniforms.risen;
    for (const { source, mesh, kind } of this.layers) {
      // 飛行途中網格會拉得很開，不用擋住後面的線；碎掉之後，碎片已經不在本尊的位置了。
      mesh.visible = kind === 'stone' ? this.uniforms.stony.value > 0 : kind === 'mask' ? isWhole && (risen === 0 || risen === 1) : isGrid;
      mesh.matrix.copy(source.matrixWorld);
      mesh.matrixWorldNeedsUpdate = true;
    }
  }

  /** 本尊表面的一些點，從正面看（公尺）；現在是什麼姿勢就是什麼姿勢。 */
  outline(count: number): Vector2[] {
    const vertices = this.sources.reduce((sum, { geometry }) => sum + geometry.attributes.position!.count, 0);
    const every = Math.max(1, Math.floor(vertices / count));
    const at = new Vector3();
    return this.sources.flatMap((source) => {
      source.updateWorldMatrix(true, false);
      const { count: own } = source.geometry.attributes.position!;
      return Array.from({ length: Math.ceil(own / every) }, (_, index) => {
        source.getVertexPosition(index * every, at).applyMatrix4(source.matrixWorld);
        return new Vector2(at.x, at.y);
      });
    });
  }

  /** 要在本尊丟掉之前。 */
  dispose(): void {
    this.show(false, true);
    this.root.removeFromParent();
    for (const material of this.materials) material.dispose();
    for (const wires of this.wireframes) {
      // three 會把頂點一起從顯示卡清掉，但那些是和本尊共用的。
      for (const name of Object.keys(wires.attributes)) wires.deleteAttribute(name);
      wires.dispose();
    }
  }

  private keep(material: ShaderMaterial): ShaderMaterial {
    this.materials.add(material);
    return material;
  }

  /** make：照原本的材質做一份；不用畫的回傳 null。 */
  private add(source: Mesh, kind: Layer['kind'], make: (original: Material) => ShaderMaterial | null): void {
    const made = listOf(source.material).map((original) => (isShown(original) ? make(original) : null));
    const [first] = made.filter((material) => material !== null);
    if (!first) return;
    const all = made.map((material) => {
      if (material) return this.keep(material);
      return this.keep(Object.assign(first.clone(), { visible: false }));
    });
    this.put(source, kind, source.geometry, Array.isArray(source.material) ? all : all[0]!);
  }

  private put(source: Mesh, kind: Layer['kind'], geometry: BufferGeometry, material: Material | Material[]): void {
    const mesh = source instanceof SkinnedMesh ? new SkinnedMesh(geometry, material) : new Mesh(geometry, material);
    if (source instanceof SkinnedMesh && mesh instanceof SkinnedMesh) {
      mesh.bindMode = source.bindMode;
      mesh.bind(source.skeleton, source.bindMatrix);
    }
    if (source.morphTargetInfluences) mesh.morphTargetInfluences = source.morphTargetInfluences;
    mesh.name = `${source.name}（石頭）`;
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = false;
    // 貼在表面上的圖案（眉毛、腮紅）要晚一點畫，才不會被表面蓋住。
    mesh.renderOrder = ORDER[kind] + (listOf(source.material).some(isSolid) ? 0 : 0.5);
    this.root.add(mesh);
    this.layers.push({ source, mesh, kind });
  }
}
