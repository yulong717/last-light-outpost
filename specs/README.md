# run_action spec

一個 JSON＝一個動作。執行：

```
.venv-art/Scripts/python.exe tools/art/ai/run_action.py --spec specs/akai/walk.json
```

| 欄位 | 說明 |
| --- | --- |
| `name` | 輸出檔名，例如 `akai_walk` |
| `character` | `akai`／`zombie2`…（調色盤 `art/ai/raw/pilot/<character>_palette.npy`） |
| `frames` | 輸出格數 |
| `kind` | `loop`（待機／走／跑）、`oneshot`（攻擊／死亡，配合 `pick_as`: `attack`／`death`）、`stills`（全部用 H3 Image 靜態姿勢，配合 `stills` 與 `order`） |
| `fps`, `loop` | 寫進輸出 json |
| `extra` | `none`／`noarms`（每格 `shoulder`）／`grip`（每格 `hand`＋`angle`） |
| `manual` | `{"格號": {"hand":[x,y], "angle":度}}`，覆寫自動判斷 |
| `key` | `{"png": 既有 64px 關鍵姿勢}`，或 `{"layout": "stand", "prompt": "...", "seeds": [1,2,3,4]}`（H3 Image，Picture 1＝`<character>_<layout>.png` ×16，Picture 2＝Meta 主形象） |
| `last_key` | oneshot 的尾幀（格式同 `key`），預設＝`key` |
| `video` | `{"prompt": "...", "length": 56, "seeds": [1,2,3,4], "dir_prefix": 選填，沿用已生成的影片}` |
| `stills` | kind=stills 時：`[{"layout":..., "prompt":...}, ...]` |
| `expect_h` | 預期身高（預設 60） |
| `canvas` | `[尺寸, 腳底列, 身高]`，預設 `[64,62,60]`；巨屍 `[72,69,66]` |
| `profile` | 好讀後處理：`akai`（預設）／`zombie`（三區固定調色盤，另出 `_mask.png`、報告附 `region_px`） |
| `face_ref` | 頭部參考 png（整套共用 walk 第 0 格），預設＝本動作第 0 格 |
| `out_dir` | 預設 `art/ai/out/<character>_new` |

提示詞開頭會自動加上「角色與畫面規則」的共用段落，spec 裡只寫動作本身。共用段落：保持外觀、3/4 朝右、固定鏡頭、洋紅底、不要多餘物件、不要殘影。
