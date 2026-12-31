# 待做清單

## 在 iMac 上測試

狀態：程式改好了，還沒在 Mac 上跑過（2026-12-30 記錄）。

只在 Mac 上生效的部分都在 `electron/mac.ts`，加上 `electron/main.ts` 的選單列圖示。只在 Windows 上假裝成 Mac 測過：啟動正常，該呼叫的功能都有呼叫，但看不出實際效果。

需要 macOS 13（Ventura）以上，Intel 和 Apple 晶片都可以。先裝好 Node.js 和 pnpm（`npm install -g pnpm`），再把專案 clone 下來；`node_modules` 不能從 Windows 複製過去。

```bash
pnpm install
pnpm demo
```

要確認的：

- [ ] 在終端機打字時點一下角色：角色會縮回去，而且可以繼續打字，不用再點一次終端機。
- [ ] 終端機開全螢幕，按選單列圖示的「再觸發一個」：角色會出現在上面。
- [ ] 選單列的圖示大小正常、清楚，Dock 沒有多出圖示。
- [ ] 角色旁邊空白的地方，點得到後面的視窗；滑鼠移到角色身上時，才會換成點到角色。
- [ ] 探頭的角色貼齊 Dock 上緣，沒有被 Dock 蓋住；佔滿螢幕時沒有蓋住選單列。
- [ ] 用 `pnpm start` 開著，讓 Claude Code 真的等一次授權：角色會出現，回覆後會離開。

都沒問題後，在 README 寫上支援 macOS，並說明圖示在選單列。

## 用 Kimodo 產生更多亂跑的動作

狀態：不用文字的做法已經可以用了，手舞足蹈、發瘋和掄槌子就是這樣做的（2026-12-31 記錄）。下面是用文字描述來產生的做法，還沒開始。

- **擺關鍵姿勢**：擺好幾個姿勢，讓 `Kimodo-SOMA-RP-v1.2` 補中間。不需要文字模型，RTX 3060 Ti 就跑得動。`tools/kimodo.ts` 讀得懂輸出，做法和指令見 `src/avatar/clips/README.md`。
- **用文字描述**：要另外申請文字模型，需要的顯示記憶體也多很多。

### 為什麼原本的電腦不能用文字描述

- 顯示卡是 GTX 1060 3GB。[Kimodo](https://github.com/nv-tlabs/kimodo) 全部放在顯示卡上約要 17GB；把文字模型改放到 CPU 時，官方說不到 3GB，還是太勉強。
- 文字模型用的是 `meta-llama/Meta-Llama-3-8B-Instruct`，要先在 Hugging Face 申請、等 Meta 核准，原本的電腦也沒有登入。
- NVIDIA 的[線上版](https://huggingface.co/spaces/nvidia/Kimodo)登入要等一段時間。

### 1. 準備（要由使用者做）

1. 在 Hugging Face 申請 [Llama 3](https://huggingface.co/meta-llama/Meta-Llama-3-8B-Instruct) 的使用權限，等核准。
2. 建立一個只能讀取的 token，在那台電腦執行 `hf auth login`。token 不要寫進專案。
3. 看一次 Kimodo 模型的授權（NVIDIA Open Model License），確認產生的動作可以放進公開的專案。它和範例動作的 Apache 2.0 不一樣。

### 2. 產生動作

安裝方式看 Kimodo 的 `docs/source/getting_started/installation.md`。官方主要在 Linux 上測試，Windows 建議用 Docker。顯示記憶體不到 17GB 時，先設定 `TEXT_ENCODER_DEVICE=cpu`。

```bash
kimodo_gen "A person runs forward fast in a panic, waving both arms in the air." \
    --duration 5 --num_samples 4 --seed 1 --output panic-run
```

每個描述產生幾個版本，再挑最好的。想要的動作：

| 用途 | 描述 |
|---|---|
| 揮著手衝過去 | A person runs forward fast in a panic, waving both arms in the air. |
| 繞圈 | A person runs around in small circles, panicking. |
| 跌倒 | A person running forward trips, stumbles, and regains their balance. |
| 引起注意 | A person jumps up and down, waving both arms above their head to get attention. |
| 偷偷摸摸 | A person sneaks forward on tiptoe, looking around. |

描述用 "A person..." 開頭，一句最多一兩個動作，一段最長 10 秒。

### 3. 轉檔和接進來

1. `tools/kimodo.ts` 只讀得懂 30 個關節的 SOMA 骨架（範例動作用的）。新版 Kimodo 輸出 77 個關節，要先加上那一種的關節順序，在 Kimodo 的 `kimodo/skeleton/definitions.py`。
2. 剪出要的一段，放在 `src/avatar/clips/`，並在那裡的 `README.md` 寫上來源。Kimodo 的原始輸出不要提交。
3. 在 `src/avatar/moving.ts` 照 `dancing` 的樣子加上新動作。繞圈會轉身，`along` 只記了一個方向的移動，要多記前後和身體的方向。
4. 在 `src/avatar/calling.ts` 的 `ActName`、`ACTS` 和 `src/patience.ts` 的 `TURNS` 加上名字。一次出現只有 4 秒。

### 4. 做完要確認

- `claude_chibi.vrm`（Q 版）和一般身材的模型都看過：手有沒有穿過頭髮或身體、裙子和頭髮有沒有亂飛。
- 佔滿螢幕時臉不會跳出上緣，還是每秒 30 格。
