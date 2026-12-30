# VRM 授權提醒

平常桌面上什麼都沒有。有 Claude Code 的 session 等你授權時，角色才會出現在桌面上叫你；按下允許或拒絕，就自己離開。

## 使用

```powershell
npm install
npm start
```

第一次執行會下載 Electron。開著之後圖示在系統匣，停在上面會顯示看得到幾個 session、幾個在等你；右鍵可以暫時不要出現、重新載入或結束。

- 不用安裝 hooks、不會改 Claude Code 的設定，也不用開著 `vrm-agents`。
- **什麼時候出現**：要用工具、計畫等你核准、子代理要授權。Claude 問你問題，或做完了等你說話，都不算。
- **拖曳**：按住角色或桌椅就能拖走，每個位子會記得位置。沒有畫到東西的地方，滑鼠會穿到後面的視窗。
- **最多 6 個角色**，再多的會在第一個角色上方寫還有幾個。

## 模型

把 `.vrm` 放進 `models/`，照名稱輪流使用；沒有的話是方塊人。模型通常禁止再散布，所以不會提交。不支援 MMD（`.pmx`）。

## 怎麼知道誰在等

Claude Code 會把每個 session 的狀態寫在 `~/.claude/sessions/`，等授權時是 `"status": "waiting", "waitingFor": "permission prompt"`。`electron/sessions.ts` 每 0.3 秒讀一次，只讀不寫。

不用 hooks 的原因：按下允許或拒絕的那一刻沒有任何 hook，要等工具跑完才有，拒絕時則完全沒有。

這些檔案沒有正式的說明，是用 2.1.358 版實際測出來的。改版後如果角色不再出現，先看系統匣的數字：session 是 0 個，就是格式變了。WSL、容器和雲端的 session 看不到。

目前只支援 Claude Code。Codex 和 Antigravity 要怎麼接，寫在 [docs/connect-other-agents.md](docs/connect-other-agents.md)。

## 結構

- `electron/`：讀狀態、開視窗、系統匣。`.ts` 由 Electron 直接執行，只能用拿掉型別就能跑的寫法，`test/electronFiles.test.ts` 會檢查。
- `src/`：看不見的網頁，用同一張畫布輪流畫所有角色，再印到各自的視窗。桌面上沒有人時完全不畫。
- `shared/`：兩邊都要知道的事。

```powershell
npm test
npm run typecheck
```
