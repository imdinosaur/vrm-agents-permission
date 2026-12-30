import { type Material, type Mesh, type Object3D, Texture } from 'three';
import { inSlices } from '../pacing';
import { type Picture, withinLimit } from './fetchPicture';

/** 把貼圖傳到顯示卡。 */
export type Upload = (texture: Texture) => void;

/** three 用來放圖片的地方，好幾個貼圖可以共用一個。 */
type Source = Texture['source'];

/**
 * 把貼圖傳到顯示卡，再放掉電腦裡的圖。同一張圖的貼圖要一次全部交過來，之後就沒有圖可以傳了。
 * 回傳的東西丟掉之前，顯示卡會一直留著這些圖，後來的角色直接共用。
 */
export async function moveToGpu(textures: readonly Texture[], upload: Upload): Promise<{ dispose(): void }> {
  const sources = new Set(textures.map(({ source }) => source));
  for (const source of sources) {
    // 會翻轉的是上色用的色階圖，本來就很小，不用縮。
    const flipped = textures.some((texture) => texture.source === source && texture.flipY);
    source.data = flipped ? flippable(source.data as Picture) : await withinLimit(source.data as Picture);
  }
  const keepers = textures.map((texture) => texture.clone());
  const pause = inSlices();
  for (const texture of [...textures, ...keepers]) {
    upload(texture);
    await pause(); // 大張的圖要傳好幾毫秒，一次全部傳完畫面會停住
  }
  for (const source of sources) release(source);
  return { dispose: () => keepers.forEach((keeper) => keeper.dispose()) };
}

/** 角色身上所有的貼圖。 */
export function texturesOf(root: Object3D): ReadonlySet<Texture> {
  const found = new Set<Texture>();
  root.traverse((object) => {
    const { material = [] } = object as Partial<Mesh>;
    for (const one of [material].flat()) for (const texture of texturesIn(one)) found.add(texture);
  });
  return found;
}

/** 動漫風格的材質會把一部分貼圖放在 uniforms 裡。 */
function texturesIn(material: Material): readonly Texture[] {
  const { uniforms } = material as { uniforms?: unknown };
  const held = isRecord(uniforms) ? Object.values(uniforms).filter(isRecord).map(({ value }) => value) : [];
  const values: unknown[] = [...Object.values(material), ...held];
  return values.filter((value) => value instanceof Texture);
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** ImageBitmap 傳到顯示卡時沒辦法上下翻轉，要先畫到畫布上。 */
function flippable(picture: Picture): Picture | HTMLCanvasElement {
  if (!(picture instanceof ImageBitmap)) return picture;
  const { width, height } = picture;
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  canvas.getContext('2d')?.drawImage(picture, 0, 0);
  picture.close();
  return canvas;
}

function release(source: Source): void {
  const picture = source.data as Picture;
  if (picture instanceof ImageBitmap) picture.close();
  // three 會一直警告沒有圖的貼圖，所以留一張最小的。
  source.data = Object.assign(document.createElement('canvas'), { width: 1, height: 1 });
}
