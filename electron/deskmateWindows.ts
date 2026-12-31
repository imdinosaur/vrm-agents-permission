/** 每個角色一個小視窗。由網頁用 window.open 打開、在上面畫圖；這裡決定放在哪裡、接不接滑鼠。 */
import { type BrowserWindow, type BrowserWindowConstructorOptions, type Point, type Rectangle, screen } from 'electron';
import { slotOf, WINDOW } from '../shared/windows.ts';
import { macLooks, showOverFullScreen } from './mac.ts';
import { freeSpot, settle } from './placement.ts';
import { readSpots, type Spots, writeSpots } from './rememberedSpots.ts';

/** 拖曳時每隔多久跟上滑鼠（毫秒）。 */
const FOLLOW_MS = 1000 / 60;

const LOOKS: BrowserWindowConstructorOptions = {
  ...WINDOW,
  transparent: true,
  frame: false,
  hasShadow: false,
  resizable: false,
  alwaysOnTop: true,
  skipTaskbar: true,
  focusable: false, // 不搶走正在打字的視窗
  show: false,
  ...macLooks(),
};

interface Deskmate {
  readonly window: BrowserWindow;
  readonly slot: number;
  /** 該待的地方；螢幕暫時變小或拔掉時會先移開，恢復之後再回來。 */
  spot: Point;
  /** 佔滿整個螢幕（工作列除外，才點得到系統匣的圖示）。 */
  big: boolean;
  /** 變大時到誰的螢幕上；一起演的人要在同一個螢幕，平常是自己。 */
  host?: Deskmate;
  /** 正跟著滑鼠走。 */
  following?: ReturnType<typeof setInterval>;
}

/** 離這個位置最近的螢幕；用視窗中央判斷，跨在兩個螢幕中間時選佔得比較多的。 */
const areaNear = ({ x, y }: Point): Rectangle =>
  screen.getDisplayNearestPoint({ x: x + Math.round(WINDOW.width / 2), y: y + Math.round(WINDOW.height / 2) }).workArea;

/** 變大時佔滿的範圍。 */
const stageFor = ({ spot, host }: Deskmate): Rectangle => areaNear(host?.spot ?? spot);

const positionOf = (window: BrowserWindow): Point => {
  const [x = 0, y = 0] = window.getPosition();
  return { x, y };
};

export class DeskmateWindows {
  private readonly all = new Map<string, Deskmate>();
  private spots: Spots;
  private shown = true;
  private readonly spotsFile: string;

  /** page：畫出所有角色的網頁；spotsFile：記住位置的檔案。 */
  constructor(page: BrowserWindow, spotsFile: string) {
    this.spotsFile = spotsFile;
    this.spots = readSpots(spotsFile);
    const { webContents } = page;
    webContents.setWindowOpenHandler(({ url, frameName }) =>
      url === 'about:blank' && slotOf(frameName) !== null
        ? { action: 'allow', overrideBrowserWindowOptions: LOOKS }
        : { action: 'deny' },
    );
    webContents.on('did-create-window', (window, { frameName }) => this.welcome(window, frameName));
    // 重新載入後會重新打開，舊的沒有人畫了。
    webContents.on('did-navigate', () => this.closeAll());
    const { ipc } = webContents;
    ipc.on('catch-mouse', (_event, name: unknown, on: unknown) => this.withNamed(name, (mate) => this.catchMouse(mate, on === true)));
    ipc.on('grab', (_event, name: unknown) => this.withNamed(name, (mate) => this.grab(mate)));
    ipc.on('release', (_event, name: unknown) => this.withNamed(name, (mate) => this.release(mate)));
    ipc.handle('expand', (_event, name: unknown, on: unknown, host: unknown) => this.expand(name, on === true, host));
    // 換解析度、移動工作列、接上或拔掉螢幕。
    const rearrange = () => this.all.forEach((mate) => this.goHome(mate));
    screen.on('display-metrics-changed', rearrange);
    screen.on('display-added', rearrange);
    screen.on('display-removed', rearrange);
  }

  /** false = 全部藏起來，新來的也先不要出現。 */
  show(on: boolean): void {
    this.shown = on;
    for (const mate of this.all.values()) {
      if (this.shown) mate.window.showInactive();
      else {
        this.release(mate); // 藏起來之後，網頁沒有機會說放開
        mate.window.hide();
      }
    }
  }

  private welcome(window: BrowserWindow, name: string): void {
    const slot = slotOf(name);
    if (slot === null) return window.destroy();
    // 同一個位子的上一個人可能還在淡出，不用讓他。
    const others = [...this.all.values()].filter((mate) => mate.slot !== slot).map(({ spot }) => spot);
    const spot = this.spots.get(slot) ?? freeSpot(screen.getPrimaryDisplay().workArea, others);
    const mate: Deskmate = { window, slot, spot, big: false };
    this.all.set(name, mate);
    window.once('closed', () => {
      clearInterval(mate.following);
      this.all.delete(name);
    });
    // 角色的視窗只用來顯示，不能再開別的網頁。
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', (event) => event.preventDefault());
    showOverFullScreen(window);
    this.catchMouse(mate, false);
    this.goHome(mate);
    if (this.shown) window.showInactive();
  }

  private withNamed(name: unknown, act: (mate: Deskmate) => void): void {
    const mate = typeof name === 'string' ? this.all.get(name) : undefined;
    if (mate) act(mate);
  }

  private catchMouse({ window }: Deskmate, on: boolean): void {
    // forward：滑鼠穿過去時，網頁仍然收得到移動，才知道什麼時候碰到角色。
    window.setIgnoreMouseEvents(!on, { forward: true });
  }

  private grab(mate: Deskmate): void {
    if (mate.big) return;
    this.release(mate);
    const start = screen.getCursorScreenPoint();
    const { x, y } = positionOf(mate.window);
    mate.window.moveTop(); // 拿在手上的在其他角色前面
    mate.following = setInterval(() => {
      const cursor = screen.getCursorScreenPoint();
      const at = { x: x + cursor.x - start.x, y: y + cursor.y - start.y };
      this.move(mate, settle(at, areaNear(at))); // 只沿著螢幕下緣走；滑鼠到了另一個螢幕才跟過去
    }, FOLLOW_MS);
  }

  private release(mate: Deskmate): void {
    if (mate.following === undefined) return;
    clearInterval(mate.following);
    mate.following = undefined;
    mate.spot = positionOf(mate.window);
    this.spots = new Map(this.spots).set(mate.slot, mate.spot);
    writeSpots(this.spotsFile, this.spots);
    this.goHome(mate);
  }

  /** 變大或變回來；回傳平常的位置（身體中心）在新視窗的哪裡，網頁才能從原地開始變大。 */
  private expand(name: unknown, on: boolean, host: unknown): number {
    let center = WINDOW.width / 2;
    this.withNamed(name, (mate) => {
      this.release(mate);
      mate.big = on;
      mate.host = undefined;
      this.withNamed(host, (other) => (mate.host = other));
      this.goHome(mate);
      if (!on) return;
      mate.window.moveTop();
      const area = stageFor(mate);
      center += settle(mate.spot, area).x - area.x;
    });
    return center;
  }

  private goHome(mate: Deskmate): void {
    if (mate.big) mate.window.setBounds(stageFor(mate));
    else this.move(mate, settle(mate.spot, areaNear(mate.spot)));
  }

  /** 大小也一起指定：只移動位置的話，螢幕有縮放時視窗會越拖越大。 */
  private move({ window }: Deskmate, at: Point): void {
    window.setBounds({ ...WINDOW, ...at });
  }

  private closeAll(): void {
    for (const { window } of this.all.values()) window.destroy();
  }
}
