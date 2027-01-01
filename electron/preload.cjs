// 網頁能做的事只有這幾件；內容要和 src/bridge.ts 一致。
// 沙箱裡的 preload 只能用 CommonJS，也不能寫 TypeScript。
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('bridge', {
  onWaiting: (listen) => ipcRenderer.on('waiting', (_event, waiting) => listen(waiting)),
  onAnswered: (listen) => ipcRenderer.on('answered', (_event, reply) => listen(reply)),
  onGreet: (listen) => ipcRenderer.on('greet', () => listen()),
  catchMouse: (name, on) => ipcRenderer.send('catch-mouse', String(name), on === true),
  grab: (name) => ipcRenderer.send('grab', String(name)),
  release: (name) => ipcRenderer.send('release', String(name)),
  expand: (name, on, host) => ipcRenderer.invoke('expand', String(name), on === true, String(host)),
});
