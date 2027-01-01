# VRM 授權提醒

平常桌面上什麼都沒有。有 Claude Code 的 session 等你授權時，角色才會從螢幕下緣探頭出來叫你；太久不理就會一次次縮回去再冒出來，每次都更大、更吵，最後佔滿整個螢幕。好幾個 session 同時在等時，有時候還會湊在一起演。按下允許或拒絕，就自己離開。

![三個角色輪流探頭：第一個跳著喊，第二個跑來跑去，第三個佔滿螢幕、用大木槌敲出裂痕；最後三個同時出現，撞成一團再一起跳舞；每次按下允許後離開](docs/demo.gif)

前面輪流出場、最後一起演的，是附在專案裡的三個模型，依序給 Claude Code、Codex 和 Antigravity 用；目前真的接上的只有 Claude Code，見[模型](#模型)。

## 使用

```powershell
pnpm install
pnpm start
```

套件用 pnpm 管理，還沒有的話先執行 `npm install -g pnpm`。第一次執行會下載 Electron。啟動好了會有一個角色探頭揮揮手，大約 4 秒後縮下去；剛好有 session 在等你授權的話，就直接出來叫你。開著之後圖示在系統匣，停在上面會顯示看得到幾個 session、幾個在等你；右鍵可以叫角色出來探頭（確認還開著）、暫時不要出現、靜音、重新載入或結束。終端機如果出現 `crashpad` 的 `CreateFile` 錯誤，是 Electron 內建的當機回報工具沒有連上，不影響使用。

想先看觸發時會怎樣，用測試模式：

```powershell
pnpm demo
```

一開就假裝有一個 session 在等你授權，不理它就會照平常的時間變大、出聲。在系統匣的圖示按右鍵，可以再觸發一個（`claude`、`codex`、`antigravity` 輪流，用來看 `models.json` 的設定），或模擬允許、拒絕；勾選「移動時都有殘影」會從頭開始，每次跑來跑去和跳舞都帶著殘影；選「三個一起演」會補滿三個，每次出現都一起演；選「直接等到最後」可以跳過前面，看一直不回覆最後會怎樣，再用「模擬允許」和「模擬拒絕」看怎麼離開。平常的程式開著時也可以測試。

想看 `models` 資料夾裡的其他模型，把檔名接在後面，不用改 `models.json`：

```powershell
pnpm demo avatar.vrm
```

想把每個動作排在一起看，不用等它輪到：

```sh
pnpm actions
```

會在瀏覽器打開一個網頁。點一下可以放大，拖時間軸停在任何一格、放慢、聽聲音、加上殘影；右上角可以換模型，也可以選一起演的動作要看兩個人還是三個人的。改了程式會馬上更新，看完在終端機按 `Ctrl+C` 結束。

- 不用安裝 hooks、不會改 Claude Code 的設定，也不用開著 `vrm-agents`。
- **什麼時候出現**：要用工具、計畫等你核准、子代理要授權。Claude 問你問題，或做完了等你說話，都不算。
- **沒有回應時**：
  - 前 10 秒：探頭看你、揮手，不出聲。
  - 之後每 4 秒縮回去一次，再冒出來時比上次大一級。輪流跳著喊、從螢幕外衝進來跑來跑去、左右搖、手舞足蹈、舉著手慌張亂竄、拍螢幕、跳舞、抱頭發瘋，每個動作有自己的聲音，角色越大越大聲。有時候只露出上半身，有時候整個人都出來。
  - 第 30 秒起：每次都佔滿整個螢幕（工作列除外）。
  - 有時候會掄起大木槌敲螢幕三下，敲到的地方會裂開，越敲越大。裂痕只是畫上去的，大約 11 秒後自己消失，滑鼠照樣點得到後面。
- **擋住你要看的東西時**：點角色一下就會縮回去，安靜 1 分鐘。鍵盤一直都在原本的視窗，不用先點它也能回覆。
- **好幾個 session 在等**：平常只有等最久的會變大和出聲，其他的繼續探頭。每次出現有三成的機率抽到一起演，最多三個人：你追我跑、撞成一團、齊舞、波浪舞；在不同螢幕上的，會集合到等最久的那個的螢幕。回覆任何一個，就重新從 10 秒算起。
- **拖曳**：探頭時按住角色，可以沿著螢幕下緣拖走，也可以拖到別的螢幕；每個位子會記得位置。沒有畫到東西的地方，滑鼠會穿到後面的視窗。
- **最多 6 個角色**，再多的會在第一個角色上方寫還有幾個。

## 模型

附在專案裡的有三個角色，每種程式各用一個，都是二頭身：

| Claude Code | Codex | Antigravity |
|:---:|:---:|:---:|
| <img src="docs/claude_chibi.png" width="260" alt="橘色長髮、穿白色和橘色洋裝的 Q 版角色，舉手打招呼"> | <img src="docs/gpt_chibi.png" width="260" alt="白色長髮、有龍角、龍翅膀和龍尾巴、穿白色長裙的 Q 版角色，舉手打招呼"> | <img src="docs/gemini_chibi.png" width="260" alt="藍紫色長髮、有貓耳、戴星星髮飾的 Q 版角色，舉手打招呼"> |
| `claude_chibi.vrm` | `gpt_chibi.vrm` | `gemini_chibi.vrm` |

每個角色另外有三頭身的版本，檔名多了 `_3ht`，例如 `claude_chibi_3ht.vrm`。

要換的話，把 `.vrm` 放進 `models/`，在 `models.json` 寫每種程式各用哪個檔案：

```json
{
  "claude": "claude_chibi.vrm",
  "codex": "gpt_chibi.vrm",
  "antigravity": "gemini_chibi.vrm"
}
```

改完在系統匣的圖示按右鍵選「重新載入」。沒寫到的用 `claude_chibi.vrm`；寫錯的也是，並在終端機說明哪裡錯。模型檔壞掉時用方塊人。

頭髮和裙子會不會飄，是模型自己的設定（VRM 的 Spring Bone），程式只照著算。沒有這個設定的模型，跑步時腿會穿出長裙。

`codex` 和 `antigravity` 可以先寫好，接上之後才會用到。

其他模型通常禁止再散布，所以只有這三個會提交；要多提交一個，得加進 `.gitignore` 的例外。不支援 MMD（`.pmx`）。

這三個模型都由 sieg 製作，採用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.zh-hant)：可以使用、修改和再散布，包括商業用途，但必須標示作者。模型檔裡另外註明不能用在暴力或性的內容。

## 怎麼知道誰在等

Claude Code 會把每個 session 的狀態寫在 `~/.claude/sessions/`，等授權時是 `"status": "waiting", "waitingFor": "permission prompt"`。`electron/sessions.ts` 每 0.3 秒讀一次，只讀不寫。

是允許還是拒絕，狀態檔看不出來，所以回覆之後 `electron/replies.ts` 會看對話紀錄（`~/.claude/projects/`，包括子代理的）有沒有新增 `"toolDenialKind": "user-rejected"`。只讀等授權之後新增的部分，只看這個欄位，不會存下來或傳出去。大約 0.6 秒內沒有看到，就當作允許。

不用 hooks 的原因：按下允許或拒絕的那一刻沒有任何 hook，要等工具跑完才有，拒絕時則完全沒有。

這些檔案沒有正式的說明，是用 2.1.358 版實際測出來的。改版後如果角色不再出現，先看系統匣的數字：session 是 0 個，就是格式變了。如果拒絕也被當成允許，就是對話紀錄的欄位變了。WSL 和雲端的 session 看不到。

### 容器裡的 Claude Code

Docker 容器裡的也看得到，不用改容器的設定，名牌上會寫 🐳 和容器的名稱。它們的狀態檔在容器裡，所以由 `electron/containers.ts` 請 Docker 讀：

- 每 10 秒找一次有 `claude` 在執行的容器，用 `docker exec` 在裡面留一個小程式，每 0.5 秒看一次狀態檔，只讀不寫。這個程式結束時，容器裡的也會跟著停。沒有 Claude 的容器不會進去。
- 讀的是容器預設使用者的 `~/.claude`（或 `CLAUDE_CONFIG_DIR`），用別的使用者執行的 Claude 看不到。
- 要分得出拒絕，容器的對話紀錄得掛在主機的 `~/.claude/projects/` 底下；沒有掛的話，一律當作允許。
- 沒有安裝 Docker，或 Docker 沒開，就當作沒有容器。

目前只支援 Claude Code。Codex 和 Antigravity 要怎麼接，寫在 [docs/connect-other-agents.md](docs/connect-other-agents.md)。

還沒做的事記在 [docs/todo.md](docs/todo.md)。

## 結構

- `electron/`：讀狀態、開視窗、系統匣。`.ts` 由 Electron 直接執行，只能用拿掉型別就能跑的寫法，`test/electronFiles.test.ts` 會檢查。
- `src/`：看不見的網頁，用同一張畫布輪流畫所有角色，再印到各自的視窗。桌面上沒有人時完全不畫。
- `shared/`：兩邊都要知道的事。

改動作時會用到：

- `src/patience.ts`：多久開始吵、多久變到最大、點一下安靜多久、動作的順序。
- `src/avatar/calling.ts`：待在原地的動作，姿勢和發出聲音的時間點。
- `src/avatar/moving.ts`：跑來跑去、慌張亂竄和跳舞；`src/avatar/antics.ts`：手舞足蹈、發瘋和掄槌子。都用 `src/avatar/clips/` 的片段做成，片段來自 NVIDIA Kimodo，來源和授權寫在[那裡的說明](src/avatar/clips/README.md)；用 `tools/kimodo.ts` 轉檔。
- `src/avatar/together.ts`：兩、三個人一起演的動作，每個人依 `Stage` 的 `party` 演自己的角色；距離都以身高為單位，不同身材才對得上。什麼時候抽、最多幾個人在 `src/company.ts`，機率是 `src/main.ts` 的 `TOGETHER_CHANCE`。新增時把名字加進 `calling.ts` 的 `JOINT_ACTS`。
- `src/avatar/posing.ts`：用程式擺姿勢時共用的零件，手、腿和手指怎麼擺。
- `src/avatar/hammer.ts`：大木槌的樣子和怎麼握；哪些動作會拿著是 `Act` 的 `armed`。什麼時候敲到是 `antics.ts` 的 `HITS`。
- `src/cracks.ts`：螢幕的裂痕。發出 `smash` 的聲音時，裂在槌子打到的地方；多大、留多久在最上面的 `RADIUS` 和 `CRACK`。
- `src/avatar/afterimage/`：殘影，和 vrm-agents 的 Sandevistan 一樣，只留在走過的地方，所以待在原地的動作沒有。哪些動作會有是 `Act` 的 `travels`；多久留一個、隔多遠在 `trail.ts` 最上面，顏色在 `materials.ts` 的 `PALETTE`，機率是 `src/main.ts` 的 `TRAIL_CHANCE`。
- `src/avatar/stone/`：一直不回覆，最後會怎樣。第幾次出現時開始是 `src/patience.ts` 的 `STONE_TURN`，每一段幾秒在 `timing.ts`，顏色和網格在 `materials.ts`。
- `src/avatar/painted.ts`：殘影和石頭共用，從模型的材質讀出顏色和透明度。
- `tools/actions/`：動作一覽的網頁，不會放進程式裡。卡片照 `src/patience.ts` 的 `TURNS` 和 `calling.ts` 的 `JOINT_ACTS` 自動產生；新增動作時，要在 `list.ts` 的 `ABOUT` 寫上名稱和說明。
- `src/entrance.ts`：冒出來和縮下去。換動作、改變視窗大小都在縮下去、看不見的時候做。
- `src/greeting.ts`：剛啟動，或在系統匣的選單選「出來探頭」時，出來打招呼；多久縮下去是 `GREETING`，名牌的字在 `src/seat.ts` 的 `greet`。
- `src/view.ts`：角色多大、螢幕下緣切在身體的哪裡。
- `src/noise.ts`：聲音，都是程式合成的，沒有音檔。

```powershell
pnpm test
pnpm typecheck
```
