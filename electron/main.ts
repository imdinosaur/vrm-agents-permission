/** 有 session 等你授權時，桌面上才會出現角色。看不見的網頁負責畫圖，每個角色各有一個透明的小視窗。 */
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { app, BrowserWindow, Menu, net, protocol, Tray } from 'electron';
import { DeskmateWindows } from './deskmateWindows.ts';
import { fileFor, modelsIn } from './pageFiles.ts';
import { SessionReader, SESSIONS_FOLDER } from './sessions.ts';

const NAME = 'VRM 授權提醒';
const PROJECT = path.dirname(import.meta.dirname);
/** 每隔多久看一次 session 的狀態（毫秒）；只是讀幾個小檔案，幾乎不耗電。 */
const LOOK_MS = 300;

/** 沒有人留著的話會被回收，系統匣的圖示就不見了。 */
let tray: Tray | null = null;

/** 網頁和模型都直接從這個資料夾讀，不用另外開伺服器。 */
function servePage(): void {
  protocol.handle('app', async ({ url }) => {
    const { pathname } = new URL(url);
    if (pathname === '/models/') {
      return Response.json(modelsIn(readdirSync(path.join(PROJECT, 'models'))));
    }
    const file = fileFor(pathname, PROJECT);
    const missing = () => new Response('找不到檔案', { status: 404 });
    return file === null ? missing() : net.fetch(pathToFileURL(file).href).catch(missing);
  });
}

function createPage(): BrowserWindow {
  const page = new BrowserWindow({
    show: false,
    // 看不見的網頁平常會被放慢，但所有角色都是它畫的。
    webPreferences: { preload: path.join(import.meta.dirname, 'preload.cjs'), backgroundThrottling: false },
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
    console.error(`畫圖的程式中斷了（${reason}），請重新執行 npm start`);
    app.exit(1);
  });
  return page;
}

function addTray(page: BrowserWindow, deskmates: DeskmateWindows): Tray {
  const icon = new Tray(path.join(import.meta.dirname, 'icon.png'));
  icon.setToolTip(NAME);
  icon.setContextMenu(
    Menu.buildFromTemplate([
      { label: '暫時不要出現', type: 'checkbox', click: ({ checked }) => deskmates.show(!checked) },
      { label: '重新載入', click: () => page.reload() },
      { type: 'separator' },
      { label: '結束', click: () => app.quit() },
    ]),
  );
  return icon;
}

/** 誰在等你有變化時，告訴網頁。 */
function watchSessions(page: BrowserWindow, icon: Tray): void {
  const reader = new SessionReader(SESSIONS_FOLDER);
  let waiting = '';
  let tip = '';
  const look = (always = false) => {
    const sessions = reader.read();
    // 平常桌面上什麼都沒有，從這裡才看得出有沒有在運作。
    const newTip = `${NAME}：${sessions.total} 個 session，${sessions.waiting.length} 個等你授權`;
    if (newTip !== tip) icon.setToolTip((tip = newTip));
    const now = JSON.stringify(sessions.waiting);
    if (now === waiting && !always) return;
    waiting = now;
    page.webContents.send('waiting', sessions.waiting);
  };
  page.webContents.on('did-finish-load', () => {
    look(true);
  });
  setInterval(() => look(), LOOK_MS);
}

async function start(): Promise<void> {
  servePage();
  const page = createPage();
  const deskmates = new DeskmateWindows(page, path.join(app.getPath('userData'), 'positions.json'));
  tray = addTray(page, deskmates);
  app.on('before-quit', () => tray?.destroy()); // 不然圖示會留到滑鼠移過去才消失
  watchSessions(page, tray);
  await page.loadURL('app://page/index.html');
}

// 還沒打包的 Electron 程式預設共用一個資料夾，會被當成別的專案已經開著。
app.setPath('userData', path.join(app.getPath('appData'), 'vrm-agents-permission'));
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
