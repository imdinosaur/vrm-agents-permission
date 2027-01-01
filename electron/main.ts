/** 有 session 等你授權時，桌面上才會出現角色。看不見的網頁負責畫圖，每個角色各有一個透明的小視窗。 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { app, BrowserWindow, Menu, type MenuItemConstructorOptions, nativeImage, net, protocol, Tray } from 'electron';
import { readCasting } from './casting.ts';
import { Containers } from './containers.ts';
import { DemoSessions } from './demo.ts';
import { DeskmateWindows } from './deskmateWindows.ts';
import { hideFromDock, MAC } from './mac.ts';
import { fileFor } from './pageFiles.ts';
import { SessionReader, type Sessions, SESSIONS_FOLDER } from './sessions.ts';

/** 用 pnpm demo 開的：假裝有 session 在等你授權。 */
const DEMO = process.argv.includes('--demo');
/** 測試模式後面可以接模型的檔名，不用改 models.json 就能看別的模型。 */
const DEMO_MODEL = DEMO ? process.argv[process.argv.indexOf('--demo') + 1] : undefined;
const NAME = DEMO ? 'VRM 授權提醒（測試模式）' : 'VRM 授權提醒';
const PROJECT = path.dirname(import.meta.dirname);
/** 每隔多久看一次 session 的狀態（毫秒）；只是讀幾個小檔案，幾乎不耗電。 */
const LOOK_MS = 300;
const PAGE = 'app://page/index.html';
/** 選單裡「出來探頭」的代號。 */
const PEEK = 'peek';

/** 沒有人留著的話會被回收，系統匣的圖示就不見了。 */
let tray: Tray | null = null;

/** 網頁和模型都直接從這個資料夾讀，不用另外開伺服器。 */
function servePage(): void {
  protocol.handle('app', async ({ url }) => {
    const { pathname } = new URL(url);
    if (pathname === '/models/') return Response.json(readCasting(PROJECT, DEMO_MODEL));
    const file = fileFor(pathname, PROJECT);
    const missing = () => new Response('找不到檔案', { status: 404 });
    return file === null ? missing() : net.fetch(pathToFileURL(file).href).catch(missing);
  });
}

function createPage(): BrowserWindow {
  const page = new BrowserWindow({
    show: false,
    webPreferences: {
      preload: path.join(import.meta.dirname, 'preload.cjs'),
      backgroundThrottling: false, // 看不見的網頁平常會被放慢，但所有角色都是它畫的
      autoplayPolicy: 'no-user-gesture-required', // 沒有人點過這個網頁，也要能發出聲音
    },
  });
  const { webContents } = page;
  // 只能重新載入自己，不能換成別的網頁。
  webContents.on('will-navigate', (event) => {
    if (event.url !== webContents.getURL()) event.preventDefault();
  });
  // 沒有開發者工具可以看，把問題印在終端機。
  webContents.on('console-message', ({ level, message }) => {
    if (level === 'warning' || level === 'error') console.log(`[網頁] ${message}`);
  });
  webContents.on('render-process-gone', (_event, { reason }) => {
    console.error(`畫圖的程式中斷了（${reason}），請重新執行 pnpm start`);
    app.exit(1);
  });
  return page;
}

/** 出來打個招呼再縮下去；桌面上已經有人時，網頁不會理。 */
const greet = (page: BrowserWindow): void => page.webContents.send('greet');

/** extra：放在選單最上面的項目。 */
function addTray(page: BrowserWindow, deskmates: DeskmateWindows, extra: MenuItemConstructorOptions[]): Tray {
  const picture = path.join(import.meta.dirname, 'icon.png');
  // Mac 的選單列比較矮：當成兩倍精細的圖，看起來就是一半大。
  const icon = new Tray(MAC ? nativeImage.createFromBuffer(readFileSync(picture), { scaleFactor: 2 }) : picture);
  icon.setToolTip(NAME);
  const hide = (on: boolean) => {
    deskmates.show(!on);
    menu.getMenuItemById(PEEK)!.enabled = !on; // 藏起來時按了也看不到
  };
  const menu = Menu.buildFromTemplate([
    ...extra,
    { id: PEEK, label: '出來探頭', click: () => greet(page) },
    { label: '暫時不要出現', type: 'checkbox', click: ({ checked }) => hide(checked) },
    { label: '靜音', type: 'checkbox', click: ({ checked }) => page.webContents.setAudioMuted(checked) },
    { label: '重新載入', click: () => page.reload() },
    { type: 'separator' },
    { label: '結束', click: () => app.quit() },
  ]);
  icon.setContextMenu(menu);
  return icon;
}

/** 誰在等你有變化時，告訴網頁。 */
function watchSessions(page: BrowserWindow, icon: Tray, reader: { read(): Sessions }): void {
  let waiting = '';
  let tip = '';
  const look = (always = false) => {
    const sessions = reader.read();
    // 平常桌面上什麼都沒有，從這裡才看得出有沒有在運作。
    const newTip = `${NAME}：${sessions.total} 個 session，${sessions.waiting.length} 個等你授權`;
    if (newTip !== tip) icon.setToolTip((tip = newTip));
    const now = JSON.stringify(sessions.waiting);
    if (now !== waiting || always) page.webContents.send('waiting', sessions.waiting);
    waiting = now;
    // 要在名單之後，網頁才知道是哪個角色在等著離開。
    for (const reply of sessions.answered) page.webContents.send('answered', reply);
  };
  page.webContents.on('did-finish-load', () => {
    look(true);
  });
  setInterval(() => look(), LOOK_MS);
}

/** 一開始就觸發一個，其他的用系統匣的選單控制。 */
function startDemo(page: BrowserWindow): { readonly sessions: DemoSessions; readonly menu: MenuItemConstructorOptions[] } {
  const sessions = new DemoSessions();
  sessions.ask();
  console.log('測試模式：角色會假裝有人在等你授權。在系統匣的圖示按右鍵，可以再觸發一個、模擬回覆或結束。');
  return {
    sessions,
    menu: [
      { label: '再觸發一個', click: () => sessions.ask() },
      { label: '模擬允許（等最久的離開）', click: () => sessions.answer() },
      { label: '模擬拒絕（等最久的離開）', click: () => sessions.answer(true) },
      { label: '移動時都有殘影（從頭開始）', type: 'checkbox', click: ({ checked }) => void page.loadURL(checked ? `${PAGE}?trail` : PAGE) },
      {
        label: '三個一起演（從頭開始）',
        click: () => {
          sessions.gather(3);
          void page.loadURL(`${PAGE}?together`);
        },
      },
      { label: '直接等到最後（從頭開始）', click: () => void page.loadURL(`${PAGE}?stone`) },
      { type: 'separator' },
    ],
  };
}

/** 這台電腦和容器裡的 Claude Code。 */
function realSessions(): SessionReader {
  const containers = new Containers();
  containers.start();
  return new SessionReader(SESSIONS_FOLDER, undefined, () => containers.sessions());
}

async function start(): Promise<void> {
  hideFromDock(app);
  servePage();
  const page = createPage();
  const deskmates = new DeskmateWindows(page, path.join(app.getPath('userData'), 'positions.json'));
  const demo = DEMO ? startDemo(page) : null;
  tray = addTray(page, deskmates, demo?.menu ?? []);
  app.on('before-quit', () => tray?.destroy()); // 不然圖示會留到滑鼠移過去才消失
  watchSessions(page, tray, demo?.sessions ?? realSessions());
  // 只有剛開的這一次，重新載入不算；要在 watchSessions 之後，網頁才會先知道有沒有人在等。
  page.webContents.once('did-finish-load', () => greet(page));
  await page.loadURL(PAGE);
}

// 還沒打包的 Electron 程式預設共用一個資料夾，會被當成別的專案已經開著。
// 測試模式再分開，平常的開著時也能測試，拖曳時也不會改到平常記住的位置。
app.setPath('userData', path.join(app.getPath('appData'), DEMO ? 'vrm-agents-permission-demo' : 'vrm-agents-permission'));
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
if (app.requestSingleInstanceLock()) {
  // 不能在最外層 await：Electron 要等這個檔案執行完才會準備好，會變成互相等。
  app
    .whenReady()
    .then(start)
    .catch((error: unknown) => {
      console.error('啟動失敗', error);
      app.exit(1);
    });
} else {
  console.log('已經開著了，圖示在系統匣');
  app.exit(); // 還沒準備好就用 quit 會當掉
}
