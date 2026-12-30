import type { Source } from '../shared/windows';
import type { Upload } from './avatar/gpuTextures';
import { buildPlaceholderVrm } from './avatar/placeholderVrm';
import type { RigFactory } from './avatar/rig';
import { vrmFactory } from './avatar/vrmRig';

/** 這個網址本身是 models.json 整理好的結果，底下是模型檔。 */
const FOLDER = '/models/';

/** 不用任何檔案就有的方塊人，模型壞掉時代替。 */
export const blocks: RigFactory = vrmFactory(buildPlaceholderVrm());

/**
 * 查某種程式用哪個模型。有人等授權時才讀檔，沒用到的模型不佔記憶體；
 * 指定同一個檔案的程式共用同一個工廠，也就共用貼圖和身體。
 */
export function modelPicker(upload: Upload): (source: Source) => Promise<RigFactory> {
  const casting = fetch(FOLDER).then((response) => response.json() as Promise<Record<Source, string>>);
  const factories = new Map<string, Promise<RigFactory>>();
  return async (source) => {
    const name = (await casting)[source];
    const factory = factories.get(name) ?? load(name, upload);
    factories.set(name, factory);
    return factory;
  };
}

/** 讀 models 資料夾裡的一個模型。 */
export async function load(name: string, upload: Upload): Promise<RigFactory> {
  const file = await fetch(FOLDER + encodeURIComponent(name));
  if (!file.ok) throw new Error(`讀不到模型 ${name}`);
  return vrmFactory(await file.arrayBuffer(), upload);
}
