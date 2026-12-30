import type { DesktopWindow } from './bridge';

const LEFT_BUTTON = 0;

/** 滑鼠碰到角色或桌椅時才接住，可以按著拖走；其他地方讓滑鼠穿過去。 */
export class Dragging {
  /** 滑鼠在畫面上的哪裡；不在視窗裡時是 null。 */
  private pointer: { readonly x: number; readonly y: number } | null = null;
  private touching = false;
  private held = false;

  /** surface：畫著角色的地方。 */
  constructor(
    private readonly surface: HTMLElement,
    private readonly desktopWindow: DesktopWindow,
  ) {
    const { documentElement } = surface.ownerDocument;
    documentElement.addEventListener('pointermove', ({ clientX, clientY }) => {
      this.pointer = { x: clientX, y: clientY };
    });
    documentElement.addEventListener('pointerleave', () => {
      this.pointer = null;
    });
    surface.addEventListener('pointerdown', ({ button, pointerId }) => {
      if (button !== LEFT_BUTTON || !this.touching) return;
      surface.setPointerCapture(pointerId); // 拖太快、滑鼠暫時跑出視窗時，也收得到放開
      this.held = true;
      this.showCursor();
      desktopWindow.grab();
    });
    // 放開，或被系統中斷（例如切換使用者），都會失去滑鼠。
    surface.addEventListener('lostpointercapture', () => {
      if (!this.held) return;
      this.held = false;
      this.showCursor();
      desktopWindow.release();
    });
  }

  /** 每畫完一個畫面呼叫；角色自己會動，所以滑鼠沒動也要重新看。isDrawn：畫面上的這一點有沒有東西。 */
  update(isDrawn: (x: number, y: number) => boolean): void {
    if (this.held) return; // 拖到一半不能放掉滑鼠
    const touching = this.pointer !== null && isDrawn(this.pointer.x, this.pointer.y);
    if (touching === this.touching) return;
    this.touching = touching;
    this.showCursor();
    this.desktopWindow.catchMouse(touching);
  }

  private showCursor(): void {
    this.surface.style.cursor = this.held ? 'grabbing' : this.touching ? 'grab' : '';
  }
}
