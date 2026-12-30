import type { Upload } from './avatar/gpuTextures';
import { buildPlaceholderVrm } from './avatar/placeholderVrm';
import type { RigFactory } from './avatar/rig';
import { vrmFactory } from './avatar/vrmRig';

const FOLDER = '/models/';

/** 不用任何檔案就有的方塊人，模型壞掉時代替。 */
export const blocks: RigFactory = vrmFactory(buildPlaceholderVrm());

/** models 資料夾裡的每個 .vrm，照檔名排；一個都沒有時用方塊人。 */
export async function loadModels(upload: Upload): Promise<readonly RigFactory[]> {
  const names = (await (await fetch(FOLDER)).json()) as string[];
  if (names.length === 0) return [blocks];
  return Promise.all(
    names.map(async (name) => {
      const file = await fetch(FOLDER + encodeURIComponent(name));
      if (!file.ok) throw new Error(`讀不到模型 ${name}`);
      return vrmFactory(await file.arrayBuffer(), upload);
    }),
  );
}
