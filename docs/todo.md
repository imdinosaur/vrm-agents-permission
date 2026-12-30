# 待做清單

## 用 Kimodo 產生「在螢幕前面亂跑」的動作

狀態：還沒開始，要換一台電腦做（2026-12-30 記錄）。

### 要做成什麼樣子

探頭 10 秒沒有回應之後，角色每 4 秒縮回去一次，再冒出來時大一級，第 30 秒起佔滿整個螢幕。在這中間加上到處亂跑的動作：從一邊衝到另一邊、繞圈、跌倒、跳起來揮手。

現在這一段是用程式寫的三個動作（跳著喊、左右搖、拍螢幕），有時候露出上半身，有時候整個人出來，但都待在原地。

### 為什麼不在原本的電腦做

- 顯示卡是 GTX 1060 3GB。[Kimodo](https://github.com/nv-tlabs/kimodo) 全部放在顯示卡上約要 17GB；把文字模型改放到 CPU 時，官方說不到 3GB，還是太勉強。
- 文字模型用的是 `meta-llama/Meta-Llama-3-8B-Instruct`，要先在 Hugging Face 申請、等 Meta 核准，原本的電腦也沒有登入。
- NVIDIA 的[線上版](https://huggingface.co/spaces/nvidia/Kimodo)登入要等一段時間。

### 1. 準備（要由使用者做）

1. 在 Hugging Face 申請 [Llama 3](https://huggingface.co/meta-llama/Meta-Llama-3-8B-Instruct) 的使用權限，等核准。
2. 建立一個只能讀取的 token，在那台電腦執行 `hf auth login`。token 不要寫進專案。
3. 看一次 Kimodo 模型的授權（NVIDIA Open Model License），確認產生的動作可以放進公開的專案。

### 2. 產生動作

安裝方式看 Kimodo 的 `docs/source/getting_started/installation.md`。官方主要在 Linux 上測試，Windows 建議用 Docker。顯示記憶體不到 17GB 時，先設定 `TEXT_ENCODER_DEVICE=cpu`。

```bash
kimodo_gen "A person runs forward fast in a panic, waving both arms in the air." \
    --duration 5 --num_samples 4 --seed 1 --bvh --bvh_standard_tpose --output panic-run
```

每個描述產生幾個版本，再挑最好的。想要的動作：

| 用途 | 描述 |
|---|---|
| 從一邊衝到另一邊 | A person runs forward fast in a panic, waving both arms in the air. |
| 繞圈 | A person runs around in small circles, panicking. |
| 跌倒 | A person running forward trips, stumbles, and regains their balance. |
| 引起注意 | A person jumps up and down, waving both arms above their head to get attention. |
| 偷偷摸摸 | A person sneaks forward on tiptoe, looking around. |

描述用 "A person..." 開頭，一句最多一兩個動作，一段最長 10 秒。

想先做轉檔、不等申請的話，Kimodo 附了一段現成的跑步加跳躍：`kimodo/assets/demo/examples/kimodo-soma-rp/01_single_text_prompt/motion.npz`。

### 3. 轉成這個專案用的格式

Kimodo 的座標和這裡一樣是 Y 朝上、面向 +Z、單位公尺，每秒 30 格。轉成 JSON 放在 `src/avatar/clips/`，只留需要的骨頭：

```json
{
  "fps": 30,
  "root": [0, 0, 0],
  "bones": { "hips": [0, 0, 0, 1] }
}
```

- `root`：骨盆的位移，一格三個數字，以站立時的骨盆高度為 1。Q 版的腿短，照公尺移動的話腳會滑。
- `bones`：以面向 +Z 的 T-pose 為零點的四元數，一格四個數字。
- 骨頭的名稱不同，要對照：`Spine1`、`Spine2`、`Chest` → `spine`、`chest`；`LeftArm`、`LeftForeArm` → `leftUpperArm`、`leftLowerArm`；`LeftLeg`、`LeftShin` → `leftUpperLeg`、`leftLowerLeg`。這裡的脊椎比較少節，合併時旋轉要乘起來。

轉檔的程式放在 `tools/`。同一台電腦有 `vrm-agents` 的話，它的 `src/avatar/clip.ts` 已經有播放片段、在兩格之間補間的寫法。

### 4. 接進來

| 檔案 | 要改什麼 |
|---|---|
| `src/avatar/calling.ts` | `ActName`、`ACTS` 加上新動作。腳步聲的時間點從腳踩到地的那一格算 |
| `src/avatar/rig.ts`、`vrmRig.ts` | `pose` 現在只能上下移動，要能前後左右移動 |
| `src/avatar/avatar.ts` | 跑步時身體朝向旁邊，轉頭看鏡頭的角度要跟著算。現在腿的角度由 `legBones` 算，播放片段時要改用片段裡的 |
| `src/view.ts` | 看全身、腳踩在螢幕下緣已經做好了（`whole`），要能讓角色在畫面上左右移動 |
| `src/patience.ts` | `TURNS` 是每次出現的動作，把亂跑的加進去（`whole: true`）；一次只有 4 秒，跑完一趟可能要久一點 |

`test/avatar.test.ts` 會檢查每個動作用到的骨頭都一樣，換動作時才不會留著上一個的角度；新動作多用到的骨頭，其他動作也要寫。

### 5. 做完要確認

- `claude-chan.vrm`（Q 版）和一般身材的模型都看過：手有沒有穿過頭髮或身體、腳有沒有滑、裙子和頭髮有沒有亂飛。Q 版的手臂比頭的半徑還短，舉高會埋進頭髮裡，可能要把手臂的角度往外推。
- 跑到螢幕外面再回來時，名牌不會留在畫面上。
- 點一下還是會縮回去；佔滿螢幕時還是每秒 30 格。
- 每個 JSON 控制在幾十 KB 以內，Kimodo 的原始輸出不要提交。
