# AI 像素美術流程（新風格，64×64）— 接手只讀這份

新對話從這裡開始。做完一個動作就在 `docs/ai-art/LESSONS.md` 追加 1～3 行。完整歷史在 `art/ai/out/REPORT.md`，不用讀。

## 1. 規格（固定）

- 畫格 **64×64**、朝右、**腳底第 62 列**、站姿身高約 60。畫面 640×360。
- 洋紅 `#FF00FF` 去背；**1 px 近黑外框** `#121110`（碰到透明的像素一律外框色）。
- 好讀規則（`akai_readable.readable()` 自動做）：
  - 臉每格同一組像素（從第 0 格複製、平移對位）
  - 手是乾淨膚色塊
  - 襯衫、褲子各 2～3 色階，去掉雜點
  - 阿凱全身約 9–13 色
- 輸出：`art/ai/out/<角色>_new/<name>.png`（橫排）、`.json`、`.gif`、`_check_x2.png`、`_overview_x2.png`（4 seed 小總覽）、`_report.json`（分數）。
- json：
  ```
  {"frameWidth":64,"frameHeight":64,"footRow":62,"fps":..,"loop":..,"frames":[...]}
  ```
  - 握法動作：`frames[i] = {"hand":[x,y],"angle":度}`，angle 0＝正右、順時針為正（螢幕 y 向下）
  - 無手臂身體：`frames[i] = {"shoulder":[x,y]}`
- 霧屍類換色分區（ZombieComposer）：
  ```
  outline v<0.11 | shirt s<0.12 & v>0.45 | pants 色相 165–230 & s>0.15 | skin 色相 70–165 & s>=0.12
  ```
  新底圖配色：淺灰綠皮膚、米白上衣、藍牛仔褲、棕鞋（`art/meta/raw/batch3/zombie_main.jpg`、batch4 的 C2／C3）。

## 2. 一個指令跑完一個動作

```
.venv-art/Scripts/python.exe tools/art/ai/run_action.py --spec specs/<角色>/<動作>.json
```

會依序：
1. 關鍵姿勢（H3 Image，4 seed，自動評分挑）
2. H3 影片（4 seed，已存在就跳過）
3. 挑格
4. 縮成 64＋好讀後處理
5. 自動評分挑 seed
6. 輸出成品與報告

`--stage key|video|post` 可以分段跑；`--key-seed`、`--video-seed` 可以手動指定。生成約 2–5 分鐘，**用背景執行，跑完再看結果，不要定時去查**。

**只看終端機最後一行和 `_report.json`**：

| 分數 | 條件 |
| --- | --- |
| `feet` | 全部腳底在 62 |
| `height` | 循環動作身高誤差 ≤4 |
| `stray` | 和第一幀比，膝蓋以上飽和棕色像素 >150 表示 H3 畫出了棍子或物件 |
| `trail` | 最亮一格 / 中位數 >1.6 表示有白色殘影或刀光 |
| `gait` | 8 格循環：第 0、4 格最開，第 2、6 格最窄，兩邊差 ≤3 |
| `closure` | 循環接縫距離 |

- `needs_review: false` → 直接 commit、push，回報分數和路徑。
- `needs_review: true` → 才打開 `_overview_x2.png` 看一次，用 `--video-seed` 指定或改提示詞重跑。

spec 格式見 `specs/README.md`，範例在 `specs/akai/`。新動作複製一個最像的 spec 改提示詞就好。

## 3. 各類動作的固定配方

所有 H3 提示詞都要寫：「Only this one person/zombie, nothing else appears: no weapon, no object, no motion trails, no effects」。

| 類別 | kind | 關鍵姿勢 | 影片 | 注意 |
| --- | --- | --- | --- | --- |
| 待機／呼吸 | loop, 4 格 | 站姿（Meta 主形象縮 64，或 H3 Image） | 首尾＝站姿，「breathes slowly, feet do not move」 | — |
| 走路／跑步 | loop, 8 格 | 「legs widest apart」姿勢（H3 Image） | 首尾同一張，「on a treadmill … legs clearly alternating with equal steps … two full steps … seamless loop」 | 看 `gait` |
| 無手臂身體（拿槍用） | loop + `"extra":"noarms"` | H3 Image：`WITHOUT ARMS: both arms are completely removed at the shoulders, the short shirt sleeves end in clean closed rounded stumps` | 影片也要寫「NO ARMS … no arms appear at any time」 | 輸出每格 shoulder |
| 近戰備戰 | loop + `"extra":"grip"` | 「both EMPTY clenched fists held together in front of the chest, a little to the right」 | 同上，再加「EMPTY fists, no weapon」 | angle 用 spec 的 `manual` 固定約 300° |
| 空手招式（swing／stab／chop） | `tools/art/ai/build_grip.py` | 起手、到底兩張（H3 Image） | 三段影片：站→起手、起手→到底、到底→站 | 見下方「坑」 |
| 受擊 | kind `stills`，A／B／A | H3 Image 兩張：頭往後甩、上身後仰 | 不要用影片 | 影片版每個 seed 都會畫出打人的東西 |
| 死亡／倒地 | oneshot，`"pick_as":"death"` | 站姿＋倒地姿勢（頭在左） | 站→倒地 | 開頭不動的格要剪掉（約 6 格） |

## 4. 已知的坑和解法

- **H3 畫出棍子、刀、打人的物件** → 提示詞寫 `EMPTY clenched fists, holding nothing, no weapon, no stick`；被打類一律改用靜態姿勢；`stray` 分數會抓到。
- **白色刀光弧／殘影**（揮擊、劈砍真正在半空的那幾幀） → 換沒有弧的 seed；`trail` 分數會抓到。所以命中格常會落在接近到底的位置。
- **握點角度自動判斷**：取前臂（臉以外的膚色）主軸、肘→拳方向。
  - 高舉過頭時會把手肘當成拳頭而失敗 → 在 spec 的 `manual` 或 `build_grip.MANUAL` 手寫，並記在 `_notes`。
  - 收招格的武器要往下垂（50～80°），不要一直朝前；遊戲端 swing 第 5 格用 70°（80° 武士刀會插進地面）。
- **洋紅殘留**（被手臂包住的洋紅） → `build_pilot.key()` 已改成純洋紅一律去掉，調色盤也排除洋紅。
- **Meta 2×2 表格子大小不一** → `cut_sheet()` 用跑或走那格約 0.95 倍站姿高換算比例，倒地另外固定身長約 0.95 倍。
- **縮小後五官消失** → `dark_preserving_resize`。阿凱用 (70, 0.28)；霧屍用 (60, 0.40)，太低會整隻變黑。
- **Meta AI**：只做主形象和設定圖（一項一張、最多重出 1 次），不畫武器攻擊姿勢（會被拒），只能下載 JPG。

## 5. 目前進度與待辦（2026-12-01）

阿凱整套已完成，總覽 `art/ai/out/akai_new/akai_all_overview_x2.png`。備戰走路兩步一大一小（gait 未過，先收下）。

阿凱整套換新（`art/ai/out/akai_new/`）：
- [x] 無手臂待機 4、走路 8（`specs/akai/idle_noarms.json`、`walk_noarms.json`）
- [x] 近戰備戰 待機 4、走路 8：`specs/akai/ready_idle.json`、`ready_walk.json`。影片已生成（raw `an_ready_idle_s*`、`an_ready_walk_s*`），直接 `run_action.py` 即可。
- [x] 一般走路 8：`specs/akai/walk.json`，影片已生成（`an_walk_s*`）
- [x] 跑步 8：pilot 已有 `art/ai/out/pilot/akai_run.png`，用 `build_akai_new.py remaster art/ai/out/pilot/akai_run.png akai_run 12 loop` 套好讀後處理
- [x] 受擊 3（A／B／A）、死亡 6：用 `remaster` 處理 `art/ai/out/pilot/akai_hit.png`（once）、`akai_death.png`（once）
- [x] swing／stab／chop 套好讀後處理：
  ```
  remaster art/ai/out/grip/akai_grip_<x>.png akai_grip_<x> 12 once art/ai/out/grip/akai_grip_<x>.json
  ```
  hand／angle 不變

霧屍第 2 批（`art/ai/out/zombie_new/`）：`zombie_basic.png`（64）、`zombie_brute.png`（72×72、腳底 69），26 格＋`_mask.png`，specs 在 `specs/zombie/`，組表用 `tools/art/ai/build_zombie_new.py`（prep → spec → pick-down → spec → sheet）。

之後（1 已完成）：
1. ~~一般霧屍 26 格~~（新底圖，版型同 `zombie_basic_26`：0–3 walk、4–5 attack、6–14 death、15–17 hit、18 rise、19 fall、20 bounce、21 down、22–25 getup），用霧屍分區規則驗證。
2. 跑屍、巨屍。
3. 場景：天空、地面已做成無縫（`art/meta/raw/batch4/seamless/`）；防守物件、路障、近戰武器本體已完成（`art/ai/out/props/`、`art/ai/out/weapons/`，`tools/art/ai/build_props.py`）。店面待做。

## 6. 工作方式

- 一次交代一整批（例如「阿凱剩下所有動作」），批次跑完再一起看結果。
- 回報只寫：每項的 seed、分數、`needs_review`、檔案路徑，附一張小總覽圖。檢查圖預設 2 倍。
- 用量到上限就停，回報做到哪。
- 推 `ai-art/test-01`，不碰 main、不碰帳號設定。
