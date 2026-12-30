import { type Object3D, type PerspectiveCamera, type Scene, type Texture, WebGLRenderer } from 'three';
import { type Recovery, recoverGraphics } from './scene/recovery';
import type { Size } from './view';

/** 先畫大一點再縮小印上去；角色很小，直接畫的話，描邊比一個像素還細，會斷斷續續。 */
const OVERSIZE = 2;
/** 螢幕再精細也只畫到這個倍數，看不出差別。 */
const MAX_RATIO = 3;
/** 一張最多畫這麼多像素；佔滿螢幕時角色很大，不用再畫大一點，不然顯示卡會很吃力。 */
const MAX_PIXELS = 2_500_000;
/** 比這個更透明就當作沒有東西（0～255）；邊緣半透明的地方不容易看準，讓滑鼠穿過去。 */
const SOLID = 96;

/** 所有角色共用一張畫布，輪流畫好再印到各自的視窗，模型和貼圖在顯示卡上才只要一份。 */
export interface Painter {
  /** 馬上把貼圖傳到顯示卡，不等到畫的時候。 */
  upload(texture: Texture): void;
  /** 在背景準備好怎麼畫這個東西，第一次出現時畫面才不會停。 */
  prepare(object: Object3D, scene: Scene, camera: PerspectiveCamera): Promise<unknown>;
  /** 畫好一個角色，印到他的視窗上。size：視窗的大小。 */
  paint(scene: Scene, camera: PerspectiveCamera, paper: CanvasRenderingContext2D, size: Size): void;
  /** 剛畫好的這一張，這一點（像素，從左上角算起）有沒有東西。要在 paint 之後馬上問，下一張會蓋掉。 */
  isDrawn(x: number, y: number): boolean;
  /** 桌面上沒有人了，把畫布縮小，不佔著顯示記憶體。 */
  rest(): void;
}

/** 視窗的一個像素要畫成幾個。screenRatio：螢幕的縮放。 */
export function detailOf({ width, height }: Size, screenRatio: number): number {
  return Math.min(screenRatio * OVERSIZE, MAX_RATIO, Math.sqrt(MAX_PIXELS / (width * height)));
}

export function createPainter(recovery: Recovery): Painter {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  const canvas = renderer.domElement;
  recoverGraphics(canvas, recovery);
  renderer.setClearColor(0x000000, 0);
  renderer.setScissorTest(true); // 只清掉和畫到用得到的範圍
  const pixel = new Uint8Array(4);
  /** 剛畫好的這一張：視窗的一個像素畫成幾個、總共多高。 */
  let drawn = { detail: 1, height: 1 };

  const rest = () => renderer.setSize(1, 1, false);
  rest();

  return {
    upload: (texture) => renderer.initTexture(texture),
    prepare: (object, scene, camera) => renderer.compileAsync(object, camera, scene),
    paint(scene, camera, paper, size) {
      const screenRatio = paper.canvas.ownerDocument.defaultView?.devicePixelRatio ?? 1;
      fitPaper(paper.canvas, size, screenRatio);
      const detail = detailOf(size, screenRatio);
      const [width, height] = [Math.round(size.width * detail), Math.round(size.height * detail)];
      // 改變大小很慢，所以只變大；小的視窗用左下角的一部分。
      if (canvas.width < width || canvas.height < height) {
        renderer.setSize(Math.max(canvas.width, width), Math.max(canvas.height, height), false);
      }
      renderer.setViewport(0, 0, width, height);
      renderer.setScissor(0, 0, width, height);
      renderer.render(scene, camera);
      drawn = { detail, height };
      paper.globalCompositeOperation = 'copy'; // 連透明的地方一起換掉，不會疊在上一張上面
      paper.drawImage(canvas, 0, canvas.height - height, width, height, 0, 0, paper.canvas.width, paper.canvas.height);
    },
    isDrawn(x, y) {
      const gl = renderer.getContext();
      // 顯示卡的座標從左下角算起。
      gl.readPixels(Math.floor(x * drawn.detail), drawn.height - 1 - Math.floor(y * drawn.detail), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return pixel[3]! >= SOLID;
    },
    rest,
  };
}

/** 視窗可能在縮放不同的螢幕上，也會變大變小。 */
function fitPaper(canvas: HTMLCanvasElement, size: Size, screenRatio: number): void {
  const [width, height] = [Math.round(size.width * screenRatio), Math.round(size.height * screenRatio)];
  if (canvas.width !== width) canvas.width = width; // 設定大小會清空畫布，不變時不要動
  if (canvas.height !== height) canvas.height = height;
}
