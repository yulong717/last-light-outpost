# AI 像素美術流程交接（新風格，64×64）

給接手的 Claude 工作階段（或人）。讀完這份就能做下一個角色或動作，不用翻舊對話。

## 規格（固定）

- 畫格 64×64，朝右，**腳底第 62 列**，身高約 60（站姿）。畫面 640×360 不變。
- 1px 近黑外框（`#121110`），每格的臉要是同一組像素，手是乾淨膚色塊，衣服 2–3 色階。
- 洋紅 `#FF00FF` 底去背。
- 霧屍類要能被 ZombieComposer 換色（分區規則見下）。

## 分工

- **Meta AI**（使用者的帳號，Chrome）：只做主形象站姿和設定圖，一項一張，最多重出 1 次。
  - 提示詞範本：`docs/ai-art/META_PROMPTS.md`；batch4 的實際用法看 `art/meta/raw/batch4/`
  - 武器攻擊姿勢會被拒
- **H3**（本機 ComfyUI，`http://127.0.0.1:8000`，不花 Claude 額度）：所有動作。
  - 關鍵姿勢：H3 Image，`art/ai/workflows/h3_image_edit.json`，1024²，Picture 1＝64px 版面 ×16，Picture 2＝Meta 主形象
  - 中間格：H3 影片，`h3_video_i2v.json`，512²，56 幀（短動作 39 幀），8 步 turbo LoRA，首尾幀＝關鍵姿勢 ×8

## 工具（`tools/art/ai/`）

| 檔案 | 做什麼 |
| --- | --- |
| `build_pilot.py` | 新風格共用：去背 `key()`、保留暗細節縮圖 `dark_preserving_resize()`、16 色量化＋外框 `quantize()`、影片縮圖 `downscale()`、H3 Image 關鍵姿勢 `still_gen/still_post`、影片 `gen/post/pick`、霧屍分區 `classify2()`／`quantize_regions2()` |
| `akai_readable.py` | 「好讀」後處理：分區壓色階、去雜點、臉部同一組像素、手清成色塊、1px 外框。`readable(frames, frames[0])` |
| `build_akai_new.py` | 阿凱整套：`stills`、`stills-post`、`video`、`video-post`、`out NAME SEED FPS [noarms\|grip]`、`remaster SRC NAME FPS loop\|once [GRIP_JSON]` |
| `build_grip.py` | 空手握法招式（swing／stab／chop）：`keys`、`keys-post`、`videos`、`post`、`pick`；每格 hand／angle，自動判斷失敗的格子寫在 `MANUAL` |
| `build_zombie10/12/13.py`、`build_brute.py` | 舊 64px 霧屍流程（步態挑格 `gait_pick`、物件偵測 `stray_object`、去糊 `unblur`、頭部鎖定） |

Python：`.venv-art/Scripts/python.exe`。輸出：
- 阿凱新版：`art/ai/out/akai_new/`
- 握法：`art/ai/out/grip/`
- 試做：`art/ai/out/pilot/`
- 原始檔：`art/ai/raw/pilot/`（不進 git）

## 一個新動作的標準步驟（省 token 版）

1. 關鍵姿勢：`stills NAME`（4 seed）→ `stills-post NAME`。只看一張縮小的對照表挑 seed；看不出差別就選 s3。
2. 影片：`video NAME KEY SEED`（4 seed，背景執行）→ `video-post NAME`。先看終端機印出的數字，必要時才看圖：
   - 走路／跑步：`spread`（第 0、4 格最大、第 2、6 格最小、兩邊差 ≤3）
   - 物件偵測：`stray`，和第一幀比，超過 150 表示有多餘物件
   - 高度：腳底全在 62
3. 輸出：`out NAME SEED FPS`，會自動套 `readable`、出 `_check_x3.png` 和 `.gif`。
4. 每項做完就 commit、push 到 `ai-art/test-01`，回報只寫檔名、seed、數字和不理想的格子。圖讓使用者自己看。

## 已知陷阱

- **被打、擊飛**：H3 影片幾乎每個 seed 都會畫出打人的物件 → 改用 H3 Image 靜態姿勢（A／B／A）。
- **揮擊**：H3 會自己加白色刀光弧 → 挑沒有弧的 seed；命中格常落在快到底的地方。
- **空手握拳**：提示詞一定要寫 `EMPTY clenched fists, holding nothing, no weapon`。
- **無手臂身體**：H3 Image 用 `WITHOUT ARMS ... sleeves end in closed rounded stumps` 可以畫得很乾淨。
- **洋紅殘留**：被手臂包住的洋紅不和邊框相連，`key()` 已改成「純洋紅一律去掉」。
- **Meta 圖是 JPG**：去背容差放寬過了。
- **霧屍分區**：新底圖照 batch3／batch4 的配色（淺灰綠皮膚、米白上衣、藍牛仔褲、棕鞋）。規則：
  ```
  outline v<0.11 | shirt s<0.12 & v>0.45 | pants 色相 165–230 & s>0.15 | skin 色相 70–165 & s>=0.12
  ```
- **尺寸**：維持 64。H3 原始輸出是 8 倍，改尺寸只要改縮放，但細節取決於關鍵姿勢的解析度（見 `art/ai/out/size_test/`）。

## 目前進度（2026-11-30）

- 阿凱整套換新（第 1 批）進行中：
  1. 無手臂身體（待機 4、走路 8＋肩膀）
  2. 備戰（待機 4、走路 8＋握點）
  3. 一般走路 8、跑步 8
  4. 受擊、死亡，以及 swing／stab／chop 重出（套 readable）
  - 關鍵姿勢都在 `art/ai/raw/pilot/still_an_*`，選定：無手臂待機 s3、無手臂走路 s3、備戰 s3、走路姿勢 `still_akai_walk_s3`。
- 下一批：一般霧屍 26 格（新底圖 `art/meta/raw/batch3/zombie_main.jpg`）、跑屍、巨屍、場景縮尺寸。
- 完整歷史：`art/ai/out/REPORT.md`（按輪次）。
