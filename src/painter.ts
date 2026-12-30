import { type PerspectiveCamera, type Scene, type Texture, WebGLRenderer } from 'three';
import { WINDOW } from '../shared/windows';
import { type Recovery, recoverGraphics } from './scene/recovery';

/** 先畫大一點再縮小印上去；角色很小，直接畫的話，描邊比一個像素還細，會斷斷續續。 */
const OVERSIZE = 2;
/** 螢幕再精細也只畫到這個倍數，看不出差別。 */
const MAX_RATIO = 3;
/** 比這個更透明就當作沒有東西（0～255）；邊緣半透明的地方不容易看準，讓滑鼠穿過去。 */
const SOLID = 96;

/** 所有角色共用一張畫布，輪流畫好再印到各自的視窗，模型和貼圖在顯示卡上才只要一份。 */
export interface Painter {
  /** 馬上把貼圖傳到顯示卡，不等到畫的時候。 */
  upload(texture: Texture): void;
  /** 畫好一個角色，印到他的視窗上。 */
  paint(scene: Scene, camera: PerspectiveCamera, paper: CanvasRenderingContext2D): void;
  /** 剛畫好的這一張，這一點（像素，從左上角算起）有沒有東西。要在 paint 之後馬上問，下一張會蓋掉。 */
  isDrawn(x: number, y: number): boolean;
}

export function createPainter(recovery: Recovery): Painter {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  recoverGraphics(renderer.domElement, recovery);
  renderer.setSize(WINDOW.width, WINDOW.height, false);
  renderer.setClearColor(0x000000, 0);
  const pixel = new Uint8Array(4);

  /** 視窗可能在縮放不同的螢幕上，照最精細的那一個畫。 */
  const fitTo = ({ canvas }: CanvasRenderingContext2D): void => {
    const screenRatio = canvas.ownerDocument.defaultView?.devicePixelRatio ?? 1;
    const wanted = Math.min(screenRatio * OVERSIZE, MAX_RATIO);
    if (wanted > renderer.getPixelRatio()) renderer.setPixelRatio(wanted);
    const [width, height] = [Math.round(WINDOW.width * screenRatio), Math.round(WINDOW.height * screenRatio)];
    if (canvas.width !== width) canvas.width = width; // 設定大小會清空畫布，不變時不要動
    if (canvas.height !== height) canvas.height = height;
  };

  return {
    upload: (texture) => renderer.initTexture(texture),
    paint(scene, camera, paper) {
      fitTo(paper);
      renderer.render(scene, camera);
      paper.globalCompositeOperation = 'copy'; // 連透明的地方一起換掉，不會疊在上一張上面
      paper.drawImage(renderer.domElement, 0, 0, paper.canvas.width, paper.canvas.height);
    },
    isDrawn(x, y) {
      const gl = renderer.getContext();
      const ratio = renderer.getPixelRatio();
      // 顯示卡的座標從左下角算起。
      gl.readPixels(Math.floor(x * ratio), gl.drawingBufferHeight - 1 - Math.floor(y * ratio), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return pixel[3]! >= SOLID;
    },
  };
}
