/** 握在右手的大木槌。放在場景裡跟著手走，不接在骨頭上，殘影和石頭才不會把它當成身體。 */
import { BackSide, BoxGeometry, type BufferGeometry, Color, CylinderGeometry, Group, MathUtils, Mesh, MeshBasicMaterial, MeshToonMaterial, type Object3D, Vector3 } from 'three';
import type { Avatar } from './avatar';

/** 一般身材的槌子再縮小幾倍：頭小，只看上半身時鏡頭比較近，照身高做會佔滿畫面。 */
const SLIM = 0.45;
/** 三頭身的槌子縮小幾倍：和頭差不多一起變小，舉起來才不會超出畫面。 */
const SLENDER = 0.6;
/** 以身高為 1：柄多長、多粗，槌頭多長、多粗，描邊多粗。 */
const SIZE = { handle: 0.4, grip: 0.017, head: 0.3, radius: 0.105, line: 0.005 } as const;
/** 握在柄的哪裡，0 是最下面。 */
const HELD = 0.16;
/** 柄的中心離手腕多遠，以身高為 1：往手指的方向，和往手心那一側；貼在手心外面，彎起來的手指才包得住。 */
const PALM = { along: 0.045, under: 0.018 } as const;

const WOOD = '#c98a4b';
const DARK_WOOD = '#8a5529';
const BAND = '#d6453d';
const LINE = '#3a2015';

/** 右手 T-pose 時手指朝 -X、拇指朝 +Z：柄從拇指那一側伸出去，槌頭的面朝手指的方向。 */
function build(height: number): Group {
  const { handle, grip, head, radius, line } = SIZE;
  const hammer = new Group();
  const ink = new MeshBasicMaterial({ color: new Color(LINE), side: BackSide });
  const add = (color: string, shape: (more: number) => BufferGeometry, along: number, across = 0) => {
    for (const [geometry, material] of [[shape(0), new MeshToonMaterial({ color: new Color(color) })], [shape(line), ink]] as const) {
      const mesh = new Mesh(geometry, material);
      mesh.position.set(across, 0, along);
      mesh.frustumCulled = false;
      hammer.add(mesh);
    }
  };
  const barrel = (length: number, thick: number) => (more: number) => new CylinderGeometry(thick + more, thick + more, length + more * 2, 28).rotateZ(Math.PI / 2);
  const middle = handle * (0.5 - HELD);
  const top = handle * (1 - HELD);
  add(DARK_WOOD, (more) => new CylinderGeometry(grip + more, grip * 1.25 + more, handle + more * 2, 12).rotateX(Math.PI / 2), middle);
  add(WOOD, barrel(head, radius), top);
  for (const side of [-1, 1]) add(BAND, barrel(head * 0.13, radius * 1.07), top, side * head * 0.36);
  add(DARK_WOOD, (more) => new BoxGeometry(grip * 2.6 + more * 2, grip * 2.6 + more * 2, grip * 2 + more * 2), top + radius);
  hammer.scale.setScalar(height);
  return hammer;
}

export class Hammer {
  readonly object: Object3D;

  constructor(
    private readonly avatar: Avatar,
    place: Object3D,
  ) {
    const { bust, rig } = avatar;
    this.object = build(rig.height * (rig.chibi ? MathUtils.lerp(1, SLENDER, bust.slender) : SLIM));
    this.object.visible = false;
    place.add(this.object);
  }

  /** 要在角色擺好姿勢之後。held：這個動作有沒有拿著槌子。 */
  follow(held: boolean): void {
    this.object.visible = held;
    if (!held) return;
    const { rig } = this.avatar;
    this.object.quaternion.copy(rig.turnOf('rightHand'));
    this.object.position.set(-PALM.along * rig.height, -PALM.under * rig.height, 0).applyQuaternion(this.object.quaternion).add(rig.positionOf('rightHand'));
    this.object.updateMatrixWorld(true);
  }

  /** 槌頭打到東西的那一面，在世界的哪裡。 */
  get face(): Vector3 {
    return this.object.localToWorld(new Vector3(-SIZE.head / 2, 0, SIZE.handle * (1 - HELD)));
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.traverse((part) => {
      if (!(part instanceof Mesh)) return;
      part.geometry.dispose();
      for (const material of [part.material].flat()) material.dispose();
    });
  }
}
