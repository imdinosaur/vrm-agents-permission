import type { Reply, Waiting } from '../shared/windows';

/** 由 electron/preload.cjs 提供；name：window.open 時取的名稱。 */
interface Bridge {
  /** 誰在等授權；一開始和每次有變化時都會收到完整的名單。 */
  onWaiting(listen: (waiting: readonly Waiting[]) => void): void;
  /** 有人的回覆確定是允許還是拒絕了；一定在他離開名單之後。 */
  onAnswered(listen: (reply: Reply) => void): void;
  /** 出來打個招呼：程式剛開時（一定在第一份名單之後），或在系統匣的選單按了「出來探頭」。 */
  onGreet(listen: () => void): void;
  catchMouse(name: string, on: boolean): void;
  grab(name: string): void;
  release(name: string): void;
  expand(name: string, on: boolean, host: string): Promise<number>;
}

declare global {
  interface Window {
    readonly bridge: Bridge;
  }
}

/** 對一個角色的視窗能做的事。 */
export interface DesktopWindow {
  /** true = 接住滑鼠；false = 讓滑鼠穿到後面的視窗，但仍然收得到移動。 */
  catchMouse(on: boolean): void;
  /** 開始跟著滑鼠走，直到放開。 */
  grab(): void;
  release(): void;
  /**
   * true = 變成佔滿螢幕；false = 變回平常的大小。回傳平常的位置在新視窗的哪裡（像素，從左邊算起）。
   * host：到哪個視窗所在的螢幕；沒有寫就是自己的。
   */
  expand(on: boolean, host?: string): Promise<number>;
}

/** 指定名稱的那個視窗。 */
export function desktopWindow(name: string): DesktopWindow {
  const { bridge } = window;
  return {
    catchMouse: (on) => bridge.catchMouse(name, on),
    grab: () => bridge.grab(name),
    release: () => bridge.release(name),
    expand: (on, host = name) => bridge.expand(name, on, host),
  };
}
