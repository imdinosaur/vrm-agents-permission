/** 只有 macOS 才要另外處理的事；在其他系統上什麼都不做。mac 只有測試時才需要指定。 */
import type { App, BrowserWindow, BrowserWindowConstructorOptions } from 'electron';

export const MAC = process.platform === 'darwin';

/** 角色的視窗要多加的設定。 */
export function macLooks(mac = MAC): BrowserWindowConstructorOptions {
  if (!mac) return {};
  return {
    type: 'panel', // 點一般的視窗會切換到這個程式，正在打字的終端機就失去焦點；面板不會
    acceptFirstMouse: true, // 角色永遠沒有焦點，不開的話，點下去只會被當成要切換視窗，角色收不到
  };
}

/** 終端機開全螢幕時會在另一個桌面，要讓角色在每個桌面都看得到。 */
export function showOverFullScreen(window: BrowserWindow, mac = MAC): void {
  // 已經用 hideFromDock 換好程式的類型，不用再換；每換一次，視窗都會閃一下。
  if (mac) window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
}

/** 只留選單列的圖示，不要出現在 Dock。要在打開任何視窗之前。 */
export function hideFromDock(app: App, mac = MAC): void {
  if (mac) app.setActivationPolicy('accessory');
}
