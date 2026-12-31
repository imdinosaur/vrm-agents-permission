# 動作片段

## 改自範例動作

`run.json`、`leap.json`、`dance.json` 改自 NVIDIA [Kimodo](https://github.com/nv-tlabs/kimodo) 附的範例動作（`kimodo/assets/demo/examples/kimodo-soma-rp/`），以 [Apache License 2.0](LICENSE) 授權。Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES.

改了什麼：剪出其中一段，換成 VRM 的骨頭，長度改以腿長為單位；`run.json` 另外把頭尾修成接得起來。

| 檔案 | 來源 | 指令（`node tools/kimodo.ts <motion.npz> <輸出>` 後面接的） |
|---|---|---|
| `run.json` | `01_single_text_prompt` | `--from 38 --to 59 --loop` |
| `leap.json` | `01_single_text_prompt` | `--from 59 --to 99` |
| `dance.json` | `06_root_waypoints` | `--from 18 --to 174 --axis x --fps 15` |

## 自己產生的

`frolic.json`、`rage.json`、`hammer.json` 不是範例動作：自己擺好幾個關鍵姿勢，再用 `Kimodo-SOMA-RP-v1.2` 補出中間，不需要文字模型。模型的 NVIDIA Open Model License 寫明 NVIDIA 不主張輸出的權利，所以不受上面的 Apache License 2.0 限制。

| 檔案 | 關鍵姿勢（秒） | 選的版本 | 指令 |
|---|---|---|---|
| `frolic.json` | 0.45 左踢、1.15 開合跳、1.95 右踢、2.45 和 2.9 左右擺 | `112-1-01` | `--from 0 --to 110 --axis x --fps 15` |
| `rage.json` | 0 抱頭、1.2 縮成一團、1.65 仰天大叫、2.1 到 2.9 跺腳 | `112-1-10` | `--from 0 --to 110 --axis x --fps 15` |
| `hammer.json` | 0.88、1.83、2.85 敲下去，中間舉起 | `112-1-04` | `--from 0 --to 110 --axis x` |

`hammer.json` 的右手沒有用到，由 `src/avatar/antics.ts` 依身材另外擺。
