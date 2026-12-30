/** 開啟不到這麼久就中斷，多半是顯示卡真的不夠用，重新載入也一樣。 */
const STABLE_MS = 60_000;

export interface Recovery {
  /** 顯示卡中斷繪圖（通常是記憶體用完），畫面會變成空白。 */
  onLost(): void;
  /** 重新載入頁面。 */
  reload(): void;
}

/**
 * 顯示卡恢復後重新載入頁面：貼圖傳到顯示卡之後就不留在電腦裡，
 * three.js 沒有東西可以重傳，不重新讀的話人和牆面都會是黑的。
 */
export function recoverGraphics(canvas: EventTarget, { onLost, reload }: Recovery): void {
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', () => {
    if (performance.now() >= STABLE_MS) reload();
  });
}
