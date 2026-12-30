import { Texture } from 'three';
import { fetchPicture } from './fetchPicture';

/**
 * 圖片只上傳到顯示卡一次。模型載入器每建立一個角色都會把貼圖標記成「已更新」，
 * three.js 就會把整張圖重傳；4096 的貼圖每次都會讓畫面明顯卡住。
 */
function uploadOnce(texture: Texture): Texture {
  Object.defineProperty(texture.source, 'needsUpdate', { set: () => {}, configurable: true });
  return texture;
}

/** 同一張圖只下載、解碼一次；每次給出的副本共用圖片，也就共用顯示記憶體。 */
export class SharedTextureLoader {
  private readonly originals = new Map<string, Promise<Texture>>();

  load(
    url: string,
    onLoad?: (texture: Texture) => void,
    _onProgress?: (event: ProgressEvent) => void,
    onError?: (error: unknown) => void,
  ): Texture {
    const original = this.originals.get(url) ?? this.read(url);
    this.originals.set(url, original);
    const texture = new Texture();
    original.then((loaded) => onLoad?.(texture.copy(loaded)), onError);
    return texture;
  }

  private async read(url: string): Promise<Texture> {
    const texture = new Texture(await fetchPicture(url));
    texture.needsUpdate = true;
    return uploadOnce(texture);
  }
}
