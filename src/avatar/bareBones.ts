import type { Object3D } from 'three';

const isDrawn = (object: Object3D): boolean => ['isMesh', 'isLine', 'isPoints', 'isSprite', 'isLight'].some((kind) => kind in object);

/**
 * 角色有幾百根骨頭，畫每一次（主畫面、影子）都要從頭找一遍有沒有東西要畫，人多時光是找就很慢。
 * 底下沒有東西要畫的骨頭設成不顯示，就會整串跳過；身體照骨頭的位置變形，不受影響。
 */
export function hideBareBones(root: Object3D): void {
  hasDrawn(root);
}

/** 自己或底下有沒有要畫的東西。 */
function hasDrawn(object: Object3D): boolean {
  const drawn = object.children.map(hasDrawn).includes(true) || isDrawn(object);
  if (!drawn) object.visible = false;
  return drawn;
}
