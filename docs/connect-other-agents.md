# 接上 Codex 和 Antigravity

給接手的人（或 Codex）看的。目前只接了 Claude Code；這份文件寫另外兩個要怎麼接、哪些已經確定、哪些要先實測。

查證日期 2026-12-30。Codex 和 Antigravity 的部分**只查過官方文件，沒有實測**，因為當時電腦上沒有安裝。文件可能已經更新，動手前先看一次[資料來源](#資料來源)。

## 目標

和 Claude Code 一樣：session 等使用者授權時角色出現，使用者一回覆就離開。

- 「問使用者問題」和「做完了等使用者說話」不算授權，不要出現。
- 角色寧可晚走一點，也不能在使用者還沒回覆時先走，更不能永遠留在桌面上。
- 只顯示，不替使用者允許或拒絕。

## 結論

| | 開始等 | 已經回覆 | 建議 |
|---|---|---|---|
| Codex CLI | `PermissionRequest` hook | 沒有專門的事件，要從後面的事件推斷 | 先做這個 |
| Codex 桌面版 | 同上，但預設由自動審核處理，可能誤報 | 同上 | CLI 做好再試 |
| Codex IDE 擴充功能 | 文件沒說會不會執行 hooks | 同上 | 不保證 |
| Antigravity CLI | 狀態列 JSON 的 `tool_confirmation_pending` | 同一個欄位消失 | 可以做，訊號最準 |
| Antigravity App／IDE | 文件沒有提供 | 文件沒有提供 | 不做 |

## 現在的程式怎麼運作

`electron/sessions.ts` 每 0.3 秒讀一次 `~/.claude/sessions/*.json`，得到 `{ total, waiting: { id, source, name }[] }`。`electron/main.ts` 的 `watchSessions` 發現名單變了，就送給網頁；網頁照名單決定誰坐哪個位子（`src/seating.ts`）、開關視窗（`src/main.ts`）。

**所以只要把 Codex 和 Antigravity 正在等的 session 併進 `waiting`，其他都不用改。** `source` 填 `codex` 或 `antigravity`（和回報檔的 `source` 一樣），就會用 `models.json` 指定的模型。

動手前要知道的限制：

- `electron/` 和 `shared/` 的 `.ts` 由 Electron 直接執行，只會拿掉型別：不能用 `enum`、建構子的參數屬性，互相 import 要寫 `.ts` 副檔名。`test/electronFiles.test.ts` 會檢查。
- 註解、測試名稱和 README 用繁體中文，註解寫「為什麼」。
- 每次改完跑 `npm run typecheck` 和 `npm test`，再用 `npm start` 實際看。

## 做法：回報檔

Codex 和 Antigravity 不像 Claude Code 會自己寫狀態檔，所以由它們的 hook／狀態列執行一個小程式，把「正在等」寫成檔案，桌面程式用同樣的方式輪詢。不開連接埠，桌面程式沒開時也不會出錯。

```
Codex hook ────────────┐
                       ├─→ ~/.vrm-agents-permission/waiting/*.json ─→ electron/reports.ts ─→ watchSessions
Antigravity 狀態列 ────┘
```

**一個請求一個檔案，檔案存在就是在等，刪掉就是回覆了。** 不要把一個 session 的請求寫在同一個檔案裡：hooks 會同時執行，一起讀寫同一個檔案會互相蓋掉。

檔名用雜湊，外面來的編號不能直接當路徑；先寫到暫存檔再改名，才不會讀到一半：

```json
{
  "source": "codex",
  "session": "thr_123",
  "turn": "turn_456",
  "request": "Bash:npm test",
  "name": "my-project",
  "since": 1767070800000
}
```

要新增或修改的檔案：

| 檔案 | 內容 |
|---|---|
| `shared/windows.ts` | `Waiting.id`、`Reply.id` 從 `number` 改成 `string`，不同來源才不會撞號：`claude:1234`、`codex:thr_123`、`antigravity:…` |
| `electron/sessions.ts`、`test/seating.test.ts`、`test/sessions.test.ts` | 跟著改成字串 |
| `electron/reports.ts`（新） | 讀回報檔，同一個 session 的好幾個請求合成一個角色；壞掉的檔案略過；太舊的刪掉（見[殘留的回報檔](#殘留的回報檔)） |
| `electron/main.ts` 的 `watchSessions` | 合併兩邊的名單；系統匣的數字也要算進去；`answered` 也要合併，分不出拒絕時給 `refused: false` |
| `reporters/codex.mjs`（新） | Codex 的 hooks 執行這個 |
| `reporters/antigravity.mjs`（新） | Antigravity 的狀態列執行這個 |
| `test/reports.test.ts`、`test/reporters.test.ts`（新） | 用假的 stdin 測每一種事件 |
| `README.md` | 怎麼設定、有哪些限制 |

`reporters/*.mjs` 用一般的 JavaScript，只用 Node 內建的模組，啟動才快；任何錯誤都要吞掉並以 0 結束，不能影響使用者的工作。

## Codex

### 設定

使用者的設定在 `%USERPROFILE%\.codex\hooks.json`（有設 `CODEX_HOME` 時在那裡）。格式：

```json
{
  "hooks": {
    "PermissionRequest": [
      { "hooks": [{ "type": "command", "command": "node \"C:/path/to/vrm-agents-permission/reporters/codex.mjs\"", "timeout": 5 }] }
    ]
  }
}
```

下表的每個事件都要登記一樣的內容。省略 `matcher` 就是全部都要。`Interrupt` 和 `SessionEnd` 的 `timeout` 最多 3 秒。Windows 要用不同的指令時，另外寫 `commandWindows`。

- 新增或改過的 hook **不會執行**，要等使用者在 CLI 輸入 `/hooks` 看過並信任。這一步只能由使用者做，不要用 `--dangerously-bypass-hook-trust` 跳過。
- 同一層的 `hooks.json` 和 `config.toml` 都有 hooks 時兩邊都會執行，還會警告，所以要先看使用者原本用哪一種。

### 收到什麼

stdin 是一個 JSON。每個事件都有 `session_id`、`transcript_path`、`cwd`、`hook_event_name`、`model`。名稱用 `cwd` 的資料夾名稱，文件沒有提到標題。

| 事件 | 另外有 | 要做什麼 |
|---|---|---|
| `PermissionRequest` | `turn_id`、`tool_name`、`tool_input`（**沒有** `tool_use_id`） | 寫一個回報檔 |
| `PostToolUse` | `turn_id`、`tool_name`、`tool_use_id`、`tool_input`、`tool_response` | 刪掉同一輪、同一個工具、同樣輸入的那一個 |
| `PreModelRequest` | `turn_id`，有時有 `agent_id` | 刪掉同一輪的全部 |
| `Stop`、`Interrupt` | `turn_id` | 刪掉同一輪的全部 |
| `UserPromptSubmit`、`SessionEnd` | | 刪掉這個 session 的全部 |

- **比對同一個請求**：`Bash` 和 `apply_patch` 只比 `tool_input.command`，因為 `PermissionRequest` 的 `tool_input` 可能多一個 `description`。其他工具比整個 `tool_input`，但去掉 `description`。
- **用 `PreModelRequest` 判斷拒絕**：拒絕之後沒有文件寫明的事件，但結果要送回給模型，應該會有下一次模型請求。這是推論，**一定要實測**。
- **子代理**的 hooks 用的是上層的 `session_id`，所以 `PreModelRequest`、`Stop` 要比對 `turn_id`，不然主代理一動，子代理的請求就被刪掉了。子代理的 `turn_id` 是否和主代理不同，要實測。

### 輸出

**什麼都不要印，以 0 結束。** `PermissionRequest` 的 hook 可以直接允許或拒絕，沒有回答才會照常問使用者；印出 `decision` 等於替使用者決定。

`PermissionRequest` 不要設 `"async": true`：背景執行的 hook 完成順序不固定，「開始等」可能比「已經回覆」晚寫，角色就會一直留著。代價是對話框晚出現一個 Node 啟動的時間。其他事件也先不要設，除非量到明顯變慢。

### 已知的缺點

允許一個要跑很久的指令後，要等它跑完才有 `PostToolUse`，角色會留到那時候。這是 hooks 做不到的，Claude Code 的 hooks 也一樣，所以那邊才改讀狀態檔。無法接受的話，看下一節。

桌面版的 `approvals_reviewer` 預設是 `auto_review`（CLI 是 `user`），由自動審核處理，不會問使用者。文件沒說這時會不會執行 `PermissionRequest`，會的話角色會誤出現。

### 更準的做法：app-server

app-server 有準確的狀態：

```json
{ "method": "thread/status/changed", "params": { "threadId": "thr_123", "status": { "type": "active", "activeFlags": ["waitingOnApproval"] } } }
```

回覆之後另有 `serverRequest/resolved`。使用者要這樣開 Codex，桌面程式再連到同一個位址：

```powershell
codex app-server --listen ws://127.0.0.1:4500
codex --remote ws://127.0.0.1:4500
```

先不要用，原因：

- 文件沒說第二個連線收不收得到別人的 thread 的狀態。
- WebSocket 標明是「experimental and unsupported」。
- 只看得到用 `--remote` 開的 session。

hooks 的缺點真的很困擾時再試。只能讀狀態，收到 `requestApproval` 也**絕對不要回答**。

## Antigravity CLI

### 設定

在 `~/.gemini/antigravity-cli/settings.json`：

```json
{
  "statusLine": {
    "type": "command",
    "command": "node \"C:/path/to/vrm-agents-permission/reporters/antigravity.mjs\"",
    "stack_with_default": true
  }
}
```

- 狀態列**只有一個**。使用者已經有自己的，不能直接蓋掉；要包一層，把 stdin 轉給原本的指令，再把它的輸出印出來。
- `stack_with_default` 會保留內建的狀態列，把我們的放在下面。

### 收到什麼

狀態一改變就執行，最快每 0.3 秒一次，超過 5 秒會被停掉。Windows 用 `cmd /c` 執行。stdin 裡用得到的欄位：

| 欄位 | 用途 |
|---|---|
| `tool_confirmation_pending` | 對話框開著時是 `true`，其他時候**沒有這個欄位** |
| `conversation_id` | session 編號；第一次對話開始前是空的 |
| `conversation_title` | 名稱；還沒有標題時沒有這個欄位，改用 `cwd` 的資料夾名稱 |
| `cwd` | |

每次執行都照現在的值寫入或刪除這個對話的回報檔，一個對話最多一個。stdin 裡還有 email，不要存下來。

### 輸出

印出來的字會顯示在狀態列。文件沒說什麼都不印會不會算失敗，而連續失敗 30 次就不再執行，所以先印一小段字，實測沒問題再考慮不印。

### 不要用它的 hooks

Antigravity 的 hooks 只有 `SessionStart`、`PreToolUse`、`PostToolUse`、`PreInvocation`、`PostInvocation`、`Stop`，沒有一個代表「正在問使用者」。用 `PreToolUse` 猜的話，不需要授權的工具也會讓角色出現。App 和 IDE 只有這些 hooks，所以不做。

## 殘留的回報檔

視窗直接關掉、程式當掉時，不會有人來刪回報檔，角色會永遠留著。Claude Code 的狀態檔有程式編號（pid）可以檢查，這兩個的 stdin 都沒有。

1. 先試：在 reporter 裡從 `process.ppid` 往上找到 `codex`／`agy` 的程式編號，寫進回報檔，用 `electron/sessions.ts` 的 `isRunning` 檢查。中間可能隔著 `cmd.exe`，要實測。
2. 找不到就設期限，超過 30 分鐘刪掉。代價是使用者離開很久時，還在等的角色也會消失；要寫在 README。

## 先實測，再動手寫

不要照上面的推論直接寫完。先登記一個只做紀錄的 hook，看真正的事件順序：

```js
// log.mjs：node log.mjs <紀錄檔>
import { appendFileSync } from 'node:fs';
let text = '';
for await (const chunk of process.stdin) text += chunk;
appendFileSync(process.argv[2], `${JSON.stringify({ at: Date.now(), ppid: process.ppid, ...JSON.parse(text) })}\n`);
```

紀錄裡會有指令和對話的內容，測完就刪掉，不要提交。

每一項都要記下「對話框出現」和「按下去」的時間，和事件的時間比對：

| 情況 | 角色應該 |
|---|---|
| 不需要授權的工具 | 不出現 |
| 允許一個很快的指令 | 對話框出現後 1 秒內出現，跑完就離開 |
| 允許一個跑 30 秒的指令 | Codex：跑完才離開（已知缺點）；Antigravity：馬上離開 |
| 拒絕，模型接著說話 | 離開 |
| 按 Esc 中斷 | 離開 |
| 同時有兩個請求，只回覆一個 | 還留著 |
| 子代理要授權，主代理還在工作 | 留到回覆為止 |
| 問使用者問題、計畫等核准 | 問題不出現；計畫看實測結果，和 Claude Code 一樣出現最好 |
| 兩個 session 同時等 | 兩個角色，各自離開 |
| 等的時候直接關掉終端機 | 會消失，不會永遠留著 |
| 桌面程式沒開 | 對使用者的工作完全沒有影響 |
| Codex 桌面版，自動審核開著 | 不出現；做不到就在 README 寫明不支援 |

也要確認 hook 能不能寫到 `~/.vrm-agents-permission`，文件沒說 hook 會不會被沙箱限制。

## 動到使用者設定時

- 改 `~/.codex` 或 `~/.gemini` 之前，先給使用者看要改什麼，得到同意才寫，並留一份備份。
- 只加自己的部分，原本的 hooks 和狀態列都要留著。
- README 要寫怎麼移除。
- 不要讀登入資料，例如 `~/.codex/auth.json`。

## Claude Code 當初怎麼測的

可以照同樣的方法：用 `node-pty` 開一個真的 session，要它執行需要授權的指令，每 50 毫秒記一次狀態。在 2.1.358 版的結果：

| 時間（秒） | 發生的事 |
|---|---|
| 3.5 | 對話框出現；狀態變成 `waiting`／`permission prompt`；`PermissionRequest` hook |
| 6.1 | 按下允許；狀態馬上變回 `busy`；**沒有任何 hook** |
| 11.7 | 指令跑完；`PostToolUse` hook |

拒絕時狀態也是馬上變回來，但從頭到尾沒有 hook。

要分辨允許和拒絕，看對話紀錄（`electron/replies.ts`）。同一版實際拒絕三次：

| 怎麼拒絕 | 狀態改變（毫秒） | 紀錄出現 `toolDenialKind: "user-rejected"`（毫秒） |
|---|---|---|
| 按 Esc | 74 | 193 |
| 選 No | 18 | 133 |
| 子代理的請求，選 No | 19 | 142，寫在 `<sessionId>/subagents/agent-*.jsonl` |

允許的紀錄要等工具跑完才寫，所以做法是：一小段時間內沒有看到拒絕，就當作允許。

## 資料來源

- Codex：[hooks](https://learn.chatgpt.com/docs/hooks)、[設定](https://learn.chatgpt.com/docs/config-file/config-reference)、[app-server](https://learn.chatgpt.com/docs/app-server)。網址後面加 `.md` 是純文字版。
- Antigravity：[CLI 狀態列](https://antigravity.google/docs/cli/statusline)、[hooks](https://antigravity.google/docs/hooks)
