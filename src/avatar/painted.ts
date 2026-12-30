/** 看懂模型原本的材質；另外疊一層身體（殘影、石頭、網格）時，才知道哪裡要畫、是什麼顏色。 */
import { Color, type Material, type Texture } from 'three';

/** 原本材質裡用得到的東西。 */
export interface Painted extends Material {
  readonly map?: Texture | null;
  readonly color?: Color;
  readonly emissiveMap?: Texture | null;
  readonly emissive?: Color;
  readonly isOutline?: boolean;
}

/** 描邊、完全透明的部分（平常藏起來的表情）不用畫。 */
export const isShown = (material: Painted): boolean => material.visible && !material.isOutline && material.opacity > 0.01;
/** 貼在表面上的半透明圖案（眉毛、腮紅）沒有自己的形狀，不用描邊。 */
export const isSolid = (material: Material): boolean => isShown(material) && !material.transparent;

/** 看起來的顏色。有的模型不想受光線影響，底色是黑的，顏色都放在發光的貼圖裡。 */
export function lookOf({ map = null, color, emissiveMap, emissive }: Painted): { readonly picture: Texture | null; readonly tint: Color } {
  if (emissiveMap && color?.getHex() === 0) return { picture: emissiveMap, tint: emissive?.clone() ?? new Color('#fff') };
  return { picture: map, tint: color?.clone() ?? new Color('#fff') };
}

/** 比這個更透明的地方當作沒有東西（0～1）。 */
export const cutoffOf = ({ transparent, alphaTest }: Material): number => (transparent || alphaTest > 0 ? 0.5 : 0);
