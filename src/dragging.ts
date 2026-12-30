import type { DesktopWindow } from './bridge';

const LEFT_BUTTON = 0;

/** 滑鼠碰到角色時才接住，其他地方讓滑鼠穿過去。平常可以按著拖走；佔滿螢幕時，點一下就縮回去。 */
export class Dragging {
  /** 佔滿螢幕，沒有地方可以拖。 */
  big = false;
  /** 滑鼠在畫面上的哪裡；不在視窗裡時是 null。 */
  private pointer: { readonly x: number; readonly y: number } | null = null;
  private touching = false;
  private pointed = false;
  private held = false;

  /** surface：畫著角色的地方；onCalm：佔滿螢幕時被點了一下。 */
  constructor(
    private readonly surface: HTMLElement,
    private readonly desktopWindow: Pick<DesktopWindow, 'catchMouse' | 'grab' | 'release'>,
    onCalm: () => void,
  ) {
    const { documentElement } = surface.ownerDocument;
    documentElement.addEventListener('pointermove', ({ clientX, clientY }) => {
      this.pointer = { x: clientX, y: clientY };
      this.pointed = true;
    });
    documentElement.addEventListener('pointerleave', () => {
      this.pointer = null;
      this.pointed = true;
    });
    surface.addEventListener('pointerdown', ({ button, pointerId }) => {
      if (button !== LEFT_BUTTON || !this.touching) return;
      if (this.big) return onCalm();
      surface.setPointerCapture(pointerId); // 拖太快、滑鼠暫時跑出視窗時，也收得到放開
      this.held = true;
      this.showCursor();
      desktopWindow.grab();
    });
    // 放開，或被系統中斷（例如切換使用者），都會失去滑鼠。
    surface.addEventListener('lostpointercapture', () => this.drop());
  }

  /** 上次 update 之後，滑鼠有沒有動過。 */
  get stirred(): boolean {
    return this.pointed;
  }

  /** 每畫完一個畫面呼叫；角色自己會動，所以滑鼠沒動也要重新看。isDrawn：畫面上的這一點有沒有東西。 */
  update(isDrawn: (x: number, y: number) => boolean): void {
    this.pointed = false;
    if (this.held && this.big) this.drop(); // 拖到一半變大了
    if (this.held) return; // 拖到一半不能放掉滑鼠
    this.touch(this.pointer !== null && isDrawn(this.pointer.x, this.pointer.y));
  }

  /** 角色要離開了，不再接住滑鼠。 */
  stop(): void {
    this.drop();
    this.touch(false);
  }

  private touch(on: boolean): void {
    if (on !== this.touching) this.desktopWindow.catchMouse(on);
    this.touching = on;
    this.showCursor();
  }

  private drop(): void {
    if (!this.held) return;
    this.held = false;
    this.showCursor();
    this.desktopWindow.release();
  }

  private showCursor(): void {
    const cursor = this.held ? 'grabbing' : !this.touching ? '' : this.big ? 'pointer' : 'grab';
    if (this.surface.style.cursor !== cursor) this.surface.style.cursor = cursor;
  }
}
