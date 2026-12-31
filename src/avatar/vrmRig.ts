import { type VRM, VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { Box3, BufferGeometry, Mesh, type Object3D, Quaternion, type Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { inSlices, nextTask } from '../pacing';
import { hideBareBones } from './bareBones';
import { moveToGpu, texturesOf, type Upload } from './gpuTextures';
import { ModelPool } from './modelPool';
import { type BoneName, type Expression, fitToScene, type Rig, type RigFactory } from './rig';
import { SharedTextureLoader } from './sharedTextures';
import { SpringAnchor } from './springAnchor';

/** 同一個模型載入多次時共用的貼圖，避免每個角色各解碼、各佔一份顯示記憶體。 */
type ImageCache = Record<number, Promise<Texture>>;

/** 同一個模型的角色共用的東西。 */
interface Shared {
  /** 每個網格的形狀，照模型裡的順序；讀進來的步驟都一樣，所以每個角色的順序、骨頭和表情的編號也都一樣。 */
  readonly shapes: readonly BufferGeometry[];
  dispose(): void;
}

/** upload：有給的話，貼圖傳到顯示卡後就不留在電腦裡。 */
export function vrmFactory(data: ArrayBuffer, upload?: Upload): RigFactory {
  const images: ImageCache = {};
  const pool = new ModelPool<Shared>();
  /** 同一個模型的大小每次都一樣，只量一次。 */
  let bounds: Box3 | null = null;
  const create = async (leave: () => void): Promise<Rig> => {
    const vrm = await loadVrm(data, images);
    try {
      const { shapes } = pool.shared ?? pool.keep(await share(vrm, images, upload));
      // 換掉的那一份還沒傳到顯示卡，直接丟掉就好。骨架和表情的強弱在網格上，還是各動各的。
      meshesIn(vrm.scene).forEach((mesh, index) => (mesh.geometry = shapes[index] ?? mesh.geometry));
      bounds ??= await measure(vrm.scene);
      return new VrmRig(vrm, bounds, leave);
    } catch (error) {
      discard(vrm.scene);
      throw error;
    }
  };
  return () => pool.load(create);
}

/** 同一個模型的角色共用身體的形狀，和顯示卡上的貼圖；表情多的模型，光是形狀每人就要幾十 MB。 */
async function share({ scene }: VRM, images: ImageCache, upload?: Upload): Promise<Shared> {
  const shapes = meshesIn(scene).map(({ geometry }) => geometry);
  const sources = new Set((await Promise.all(Object.values(images))).map(({ source }) => source));
  const uploaded = upload && (await moveToGpu([...texturesOf(scene)].filter(({ source }) => sources.has(source)), upload));
  return {
    shapes,
    dispose() {
      for (const shape of shapes) shape.dispose();
      if (!uploaded) return;
      uploaded.dispose();
      for (const index of Object.keys(images)) delete images[Number(index)]; // 圖已經不在電腦裡了
    },
  };
}

/** 丟掉一個角色；形狀是大家共用的，不能跟著一起丟。 */
function discard(root: Object3D): void {
  for (const mesh of meshesIn(root)) mesh.geometry = new BufferGeometry();
  VRMUtils.deepDispose(root);
}

async function loadVrm(data: ArrayBuffer, images: ImageCache): Promise<VRM> {
  const loader = new GLTFLoader();
  loader.register((parser) => {
    // GLTFLoader 沒有公開的設定方式，只能換掉它內部的東西：存放已解碼圖片的地方、讀圖的工具，
    // 還有建立網格的步驟；頂點多的網格各要好幾毫秒，每個之間讓畫面先走。
    const loadMesh = parser.loadMesh.bind(parser);
    Object.assign(parser, {
      sourceCache: images,
      textureLoader: new SharedTextureLoader(),
      loadMesh: (index: number) => nextTask().then(() => loadMesh(index)),
    });
    return { name: 'shared-images' };
  });
  loader.register((parser) => new VRMLoaderPlugin(parser));
  const gltf = await loader.parseAsync(data, '').catch((cause: unknown) => {
    throw new Error('檔案損壞，或不是 VRM 模型', { cause });
  });
  const vrm = gltf.userData.vrm as VRM | undefined;
  if (!vrm) throw new Error('這個檔案不是 VRM 模型');

  await nextTask();
  const pause = inSlices();
  for (const mesh of meshesIn(gltf.scene)) {
    VRMUtils.removeUnnecessaryVertices(mesh);
    await pause();
  }
  VRMUtils.combineSkeletons(gltf.scene);
  await pause();
  VRMUtils.combineMorphs(vrm);
  await pause();
  VRMUtils.rotateVRM0(vrm);
  vrm.scene.traverse((object) => {
    object.frustumCulled = false;
  });
  return vrm;
}

function meshesIn(root: Object3D): readonly Mesh[] {
  const meshes: Mesh[] = [];
  root.traverse((object) => {
    if (object instanceof Mesh) meshes.push(object);
  });
  return meshes;
}

/** 站立時整個模型的範圍；要看過每個頂點，所以一個網格一個網格慢慢量。 */
async function measure(root: Object3D): Promise<Box3> {
  root.updateMatrixWorld(true);
  const bounds = new Box3();
  const pause = inSlices();
  for (const mesh of meshesIn(root)) {
    bounds.expandByObject(mesh, true);
    await pause();
  }
  return bounds;
}

class VrmRig implements Rig {
  readonly root: Object3D;
  readonly chibi: boolean;
  readonly height: number;
  /** 站立時骨盆的位置，縮放前的單位。 */
  private readonly rest: Vector3;
  /** VRM 0.x 的骨架背對 +Z，旋轉要跟著換軸。 */
  private readonly flipped: boolean;
  private readonly springs: SpringAnchor;

  constructor(
    private readonly vrm: VRM,
    bounds: Box3,
    private readonly leave: () => void,
  ) {
    this.root = vrm.scene;
    hideBareBones(this.root);
    this.flipped = vrm.meta.metaVersion === '0';
    this.root.updateMatrixWorld(true);
    const fitted = fitToScene(this.root, bounds, this.positionOf('hips'), this.positionOf('head'));
    this.chibi = fitted.chibi;
    this.height = fitted.height;
    this.root.updateMatrixWorld(true);
    this.rest = this.node('hips')?.position.clone() ?? new Vector3();
    this.springs = new SpringAnchor(vrm.springBoneManager?.joints ?? [], this.node('hips') ?? this.root);
  }

  has(bone: BoneName): boolean {
    return this.node(bone) !== null;
  }

  positionOf(bone: BoneName): Vector3 {
    return this.vrm.humanoid.getRawBoneNode(bone)?.getWorldPosition(new Vector3()) ?? new Vector3();
  }

  turnOf(bone: BoneName): Quaternion {
    // VRM 0.x 整個模型轉了半圈，扣掉它才是骨頭自己轉的。
    const facing = this.root.getWorldQuaternion(new Quaternion()).invert();
    return this.node(bone)?.getWorldQuaternion(new Quaternion()).multiply(facing) ?? new Quaternion();
  }

  pose(rotations: ReadonlyMap<BoneName, Quaternion>, moved: Vector3): void {
    const shift = moved.clone().divideScalar(this.root.scale.y); // 骨盆的位置是縮放前的單位
    if (this.flipped) shift.set(-shift.x, shift.y, -shift.z);
    this.node('hips')?.position.addVectors(this.rest, shift);
    for (const [bone, rotation] of rotations) {
      const node = this.node(bone);
      node?.quaternion.copy(rotation);
      if (this.flipped) node?.quaternion.set(-rotation.x, rotation.y, -rotation.z, rotation.w);
    }
  }

  express(expression: Expression, weight: number): void {
    const manager = this.vrm.expressionManager;
    // VRM 0.x 沒有標準的驚訝表情，多半是自訂的 Surprised。
    const custom = expression[0]!.toUpperCase() + expression.slice(1);
    manager?.setValue(manager.getExpression(expression) ? expression : custom, weight);
  }

  lookAt(target: Object3D | null): void {
    if (this.vrm.lookAt) this.vrm.lookAt.target = target;
  }

  update(delta: number): void {
    this.springs.follow();
    this.vrm.update(delta);
  }

  dispose(): void {
    this.root.removeFromParent();
    discard(this.root);
    this.leave();
  }

  private node(bone: BoneName): Object3D | null {
    return this.vrm.humanoid.getNormalizedBoneNode(bone);
  }
}
