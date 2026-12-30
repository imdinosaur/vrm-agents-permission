# 動作片段

這裡的 JSON 改自 NVIDIA [Kimodo](https://github.com/nv-tlabs/kimodo) 附的範例動作（`kimodo/assets/demo/examples/kimodo-soma-rp/`），以 [Apache License 2.0](LICENSE) 授權。Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES.

改了什麼：剪出其中一段，換成 VRM 的骨頭，長度改以腿長為單位；`run.json` 另外把頭尾修成接得起來。

| 檔案 | 來源 | 指令（`node tools/kimodo.ts <motion.npz> <輸出>` 後面接的） |
|---|---|---|
| `run.json` | `01_single_text_prompt` | `--from 38 --to 59 --loop` |
| `leap.json` | `01_single_text_prompt` | `--from 59 --to 99` |
| `dance.json` | `06_root_waypoints` | `--from 18 --to 174 --axis x --fps 15` |
