/** 一個殘影：和本尊共用身體，但有自己的一份骨架，記下某一刻的姿勢後就不再動。 */
import { type Camera, type Material, Matrix4, Mesh, type Object3D, Skeleton, SkinnedMesh } from 'three';
import { type GhostLook, GhostMaterial } from './materials';

/** 本尊的一個網格，和它在殘影裡要用的材質。 */
export interface GhostPart {
  readonly source: Mesh;
  readonly material: Material | Material[];
}

/** 比本尊半透明的部分（瀏海、眉毛）先畫，才不會蓋在它們上面。 */
const ORDER = -1;
/** 一個骨頭的矩陣有幾個數字。 */
const MATRIX_SIZE = 16;

/** 不會跟著骨頭動的骨架；只有 copy 時才換姿勢。 */
class FrozenSkeleton extends Skeleton {
  constructor(private readonly source: Skeleton) {
    super(source.bones, source.boneInverses);
    this.computeBoneTexture();
  }

  copy(): void {
    this.source.update();
    const used = this.source.bones.length * MATRIX_SIZE;
    this.boneMatrices?.set(this.source.boneMatrices!.subarray(0, used));
    if (this.boneTexture) this.boneTexture.needsUpdate = true;
  }

  override update(): void {} // three 每個畫面都會呼叫，不理它才會停在原來的姿勢
}

export class Ghost {
  readonly look: GhostLook = { age: 0, strength: 0, aside: 0, eye: new Matrix4(), lens: new Matrix4() };
  private readonly skeletons = new Map<Skeleton, FrozenSkeleton>();
  private readonly copies: readonly { readonly source: Mesh; readonly mesh: Mesh }[];

  /** place：放殘影的地方；要在場景的原點。 */
  constructor(place: Object3D, parts: readonly GhostPart[]) {
    this.copies = parts.map(({ source, material }) => ({ source, mesh: this.copyOf(source, material) }));
    for (const { mesh } of this.copies) place.add(mesh);
    this.show();
  }

  /** 記下本尊現在的位置、姿勢和表情，還有現在的鏡頭，之後在畫面上就不會動。本尊的矩陣要先算好。 */
  capture(camera: Camera, aside: number): void {
    this.look.eye.copy(camera.matrixWorldInverse);
    this.look.lens.copy(camera.projectionMatrix);
    this.look.aside = aside;
    for (const skeleton of this.skeletons.values()) skeleton.copy();
    for (const { source, mesh } of this.copies) {
      mesh.matrix.copy(source.matrixWorld);
      mesh.matrixWorldNeedsUpdate = true;
      source.morphTargetInfluences?.forEach((weight, index) => {
        mesh.morphTargetInfluences![index] = weight;
      });
    }
  }

  /** 照 look 決定要不要畫。 */
  show(): void {
    for (const { mesh } of this.copies) mesh.visible = this.look.strength > 0;
  }

  dispose(): void {
    for (const { mesh } of this.copies) mesh.removeFromParent();
    for (const skeleton of this.skeletons.values()) skeleton.dispose();
  }

  private copyOf(source: Mesh, material: Material | Material[]): Mesh {
    const mesh = source instanceof SkinnedMesh ? this.skinned(source, material) : new Mesh(source.geometry, material);
    mesh.name = `${source.name}（殘影）`;
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = ORDER;
    if (source.morphTargetInfluences) mesh.morphTargetInfluences = [...source.morphTargetInfluences];
    mesh.onBeforeRender = (_renderer, _scene, _camera, _geometry, drawn) => {
      if (drawn instanceof GhostMaterial) drawn.wear(this.look);
    };
    return mesh;
  }

  private skinned(source: SkinnedMesh, material: Material | Material[]): SkinnedMesh {
    const skeleton = this.skeletons.get(source.skeleton) ?? new FrozenSkeleton(source.skeleton);
    this.skeletons.set(source.skeleton, skeleton);
    const mesh = new SkinnedMesh(source.geometry, material);
    mesh.bindMode = source.bindMode;
    mesh.bind(skeleton, new Matrix4().copy(source.bindMatrix));
    return mesh;
  }
}
