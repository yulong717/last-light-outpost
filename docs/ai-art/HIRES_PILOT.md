# 128 解析度試做（hires-pilot）

> ⚠️ 歷史文件：試做已全面採用，現行規格見 [`../ART_STYLE_SPEC.md`](../ART_STYLE_SPEC.md) §0
> （預設畫布至少 1280×720、2 倍素材預設開、`?hires=0`／`?scale=1` 降級）。
> 下面「預設關閉」等敘述是試做當時的狀態，不要照著做。

目的：評估把人物從 64×64 升到 128×128、其他素材同步 2 倍。這是試做，預設關閉，不影響目前的遊戲。

## 開關與做法

- 開：網址加 `?hires=1`（`?hires=0` 關），或 `localStorage.llo_hires = '1'`。預設關。
- 畫布本來就以 `RENDER_SCALE`（2～4）倍繪製、鏡頭放大回 640×360（`src/render/RenderScale.ts`），
  所以 UI 文字早就是 2 倍以上字級，不用另外改；`GAME_WIDTH/HEIGHT` 不變。
- `src/render/HiResAssets.ts`：
  - `loadHiRes()` 在 BootScene.preload 最前面排入 2 倍 PNG（`public/assets/sprites/hires/<key>.png`），同 key 的 64 版被 Loader 當成重複略過。
  - `applyHiResAssets()` 在 BootScene.create 最前面把 2 倍貼圖每個影格的顯示尺寸減半、UV 不變：
    遊戲程式看到的寬高、座標、腳底線都和 64 版一樣，畫面上 1 個貼圖像素 = 1 個螢幕像素（RENDER_SCALE 2 時）。
  - 握把 json 有 `"scale": 2` 時換算回 64 座標（frameWidth、footRow、hand）。
  - TileSprite 會照影格的 cut 範圍複製來源，縮過的影格只會複製到 1/4：另存 `<key>__full` 原尺寸貼圖給平鋪用，
    `hiResTile()` 回傳它和 tileScale 1/2（`SceneryBuilder.tileLayer` 已改用）。
- 沒有 2 倍版的素材照舊用 64 版（在 2 倍畫布上像素比較粗）。

## 這次做的 2 倍素材（`public/assets/sprites/hires/`）

| 素材 | 來源 | 腳本 |
| --- | --- | --- |
| 阿凱 ready_idle（4 格）、ready_walk（8 格），128×128、腳底第 125 列 | H3 1024 靜態圖縮成 128 關鍵姿勢 → H3 影片（key ×4＝512）重新生成 → 4×4 取眾數縮回 128 | `tools/art/ai/build_hires_akai.py`（llo-tools 執行） |
| 天空、遠景、中景、地面、店面 1～3 | 與第 4 批同一張 Meta／H3 原圖，所有尺寸與列號 ×2 重新縮 | `tools/art/ai/build_hires_street.py` |
| 首頁主視覺、標題底框、序章 7 張 | 同一張 Meta 原圖重新縮成 2 倍 | `build_illus01.py build2 …` |

H3 影片 4 支（2 動作 × 2 seed）每支 30～47 秒，VRAM 峰值約 15.5 GB。選 seed 1。

## 截圖

- `docs/screenshots/art-style/22_hires_off.png`、`22_hires_on.png`：同一個防禦畫面（第 1 夜，阿凱備戰姿勢）
- `22_hires_off_day.png`、`22_hires_on_day.png`：白天同一畫面（看得到背景差異）
- `22_akai_64_128.png`：阿凱 64（放大 4 倍）與 128（放大 2 倍）並排
- `22_menu_hires.png`：首頁 2 倍

## 全面改 128 的估計

| 類別 | 做法 | 生成量 | GPU／額度 |
| --- | --- | --- | --- |
| 阿凱全部動作（待機、走、跑、受擊、倒地、射擊、換彈、三種武器的備戰待機／走路與各段招式，約 25 組） | 每組先做 128 關鍵姿勢（H3 Image 2～4 seed），再 H3 影片 2 seed | 約 75 張 H3 Image＋50 支影片 | 約 70 分鐘 GPU |
| 霧屍 3 型（一般、跑屍、巨屍，各 26 格） | 姿勢類 stills 3 seed、死亡／爬起影片 | 約 90 張 Image＋24 支影片 | 約 45 分鐘 GPU |
| 隊員 18 人無手臂底圖＋部位遮罩 | H3 Image 2 seed／人 | 36 張 | 約 20 分鐘 GPU |
| 物件、車輛、路障、立面模組、背景 | 原圖多為 1024 以上，重新後處理即可 | 0（少數小原圖重生） | 幾分鐘 |
| 插圖 67 張 | Meta 原圖都在，重新縮 | 0 張 Meta | — |
| 招牌、槍枝（程式畫） | 腳本改 2 倍材質圖／重畫部件 | — | 人工為主 |

合計 H3 約 2～2.5 小時 GPU；挑 seed、修格、對齊握把與遮罩是主要工時，估 10～14 小時。Meta 幾乎不用新額度（只有修正時照探索矩陣規則出圖）。

## 遇到的問題與風險

1. **像素級讀取的系統要改**：`ZombieComposer`、`ZombieGore`、`CrewArt`、`MeleeGrip`、`WeaponArt` 直接讀貼圖像素、在 64 座標合成新貼圖。霧屍、隊員、武器升 128 前，這些合成要改成依貼圖實際倍率工作。這次沒碰（只換了阿凱備戰兩組、背景、插圖）。
2. **`setCrop`** 用在 2 倍貼圖上會以減半後的尺寸裁，位置不對；目前用到 crop 的地方沒有換成 2 倍素材。
3. **手機 3 倍畫布**：2 倍貼圖 ×1.5 不是整數倍，像素會不均勻；要在手機上清楚得做 3 倍素材或把手機鎖 2 倍／4 倍。
4. **記憶體**：2 倍素材 4 倍像素；全面換掉後貼圖記憶體約 ×4（目前 sprites 總共數 MB，仍在可接受範圍）。
5. **截圖環境**：無頭 Chrome 用 swiftshader 時入夜畫面整片 __MISSING 綠框；改用 GPU（`--enable-gpu`）才正常。`applyHiResAssets` 最初改 `realWidth`（getter）會丟錯，讓 Boot 之後的貼圖都沒建，已改成改 `data.sourceSize`。
6. 64 與 128 同時存在時，舊 64 素材在旁邊會顯得更粗；要全面換才看得出一致感。

## 第 1 階段：合成程式依倍率運作（`src/render/HiResPixels.ts`）

ZombieComposer、ZombieGore、CrewArt（crewPaint）、MeleeGrip、WeaponArt、ProceduralArt.registerHeadFrames 改成依貼圖實際倍率 K 運作：

- K = 1（64 素材）：完全走原本的程式。
- K = 2：合成邏輯照舊在 64 座標跑，輸入是 2 倍貼圖每 2×2 取眾數色的複本（部位分類、錨點、遮罩規則都不用改）；
  合成完用 `liftK` 升回 2 倍：沒換色的像素用 2 倍原圖、換過色的保留 2 倍原圖的明暗、新畫的東西（背包、血、斷口）放大成 2×2。
  加寬、旋轉的武器、拆手臂直接在 2 倍像素上做。輸出貼圖的影格顯示尺寸縮回 64 版，呼叫端不用改。

驗證（`tools/hires/`：`compose_textures.js` 合成 16 種霧屍外觀（一般／巨屍、8 種花色、加寬、頭髮、裙子、背包）＋斷手／爬行／碎塊、24 個隊員、5 把近戰武器旋轉、拆手臂，共 66 張貼圖；`dump_textures.mjs` 存檔並比雜湊）：

| 比對 | 結果 |
| --- | --- |
| main（cb88446）vs 本分支 `?hires=0` | 66 張貼圖 PNG 與影格資料**逐位元相同** |
| 本分支 `?hires=1`＋把來源換成最近鄰 2 倍（`fake_2x_sources.js`），每 2 格取 1 格 vs main | 未加寬的霧屍與其斷肢、隊員 24 人全部相同（隊員只有完全透明像素的 RGB 不同）；加寬 1.1 的霧屍約 12% 像素不同（2 倍畫布上加寬取樣的欄不一樣，不是錯誤）；武器旋轉在 2 倍像素上做，邊緣取樣比較細 |

防禦畫面截圖無法逐像素比：同一版本連跑兩次就有約 5 萬像素不同（招牌、雨、動畫時間），main 與 `?hires=0` 的差異（約 2 萬像素）在這個範圍內。

## 第 2 階段：阿凱全套 128（`tools/art/ai/build_hires_akai2.py`）

新風格阿凱實際用到的 11 張影格表全部有 128 版（`public/assets/sprites/hires/`）：

| 影格表 | 格數 | 來源 |
| --- | --- | --- |
| akai_ready_idle／ready_walk | 4／8 | 試做（第 0 階段） |
| akai_walk | 8 | 1024 靜態（still_akai_walk s3）→ 128 關鍵 → H3 影片 seed 1 |
| akai_run | 8 | 新生 1024 靜態（跑步）→ 128 關鍵 → H3 影片 seed 1 |
| akai_hit | 3 | 1024 靜態 hitA／hitB 直接縮成 128，排 A／B／A |
| akai_death | 6 | 新生 1024 站姿與倒地 → H3 影片「站→倒」取 5 格＋倒地關鍵 |
| akai_ai_idle／akai_ai_walk（拿槍的無手臂身體） | 4／8 | 1024 無手臂靜態 → H3 影片 seed 1 |
| akai_grip_swing／stab／chop（＋json） | 6 | 1024 舉起／收招靜態 → 128 關鍵 → H3 三段影片（起手、出手、收招）；揮擊用 seed 1、出手格取進度 0.7（seed 2 有白色刀光弧），劈砍用 seed 2，刺用 seed 1 |

- 128 關鍵姿勢共 14 張（`art/ai/out/hires/akai128_keys_x2.png`），共用一組 24 色調色盤（akai128_palette.npy）。
- 握把 json：hand 是 128 影格像素、`"scale": 2`，遊戲載入時換算回 64；角度沿用 64 版（含手調的格）。
- H3：新靜態 6 張（每張 15～31 秒）、影片 28 支（23～43 秒），GPU 合計約 17 分鐘。
- 舊的 Q 版持武器影格（akai_ai_melee*、*_bat／knife／machete）在新風格下不使用（新風格用握姿＋WeaponRig），不轉 128。

截圖：`23_akai_64_128.png`（11 張影格表 64 與 128 並排）、`23_akai_game_off.png`／`23_akai_game_on.png`（入夜揮棒的實際畫面）。

## 第 3 階段：霧屍 3 型 128（`tools/art/ai/build_hires_zombie.py`）

- 一般霧屍 26 格（128×128）、巨屍 26 格（144×144）、跑屍 15 格（128×128，舊式紅衣跑屍）。
- 做法：H3 Image 以「目前那一格 ×16」為唯一參考，提示詞要求**完全照描**（姿勢、輪廓、位置、大小、顏色不變，只加細節），
  輸出 1024 縮到舊格外框的 2 倍、原位放回，所以 ZombieComposer 的頭頂錨點、脖子列、倒地頭部框全部不用改。
  （先試過「照 Picture 1 姿勢畫 Picture 2 的霧屍」，H3 會改姿勢，不能用。）
- 顏色吸附到舊圖的調色盤（一般 12 色、巨屍 11 色、跑屍 70 色）：換色分區規則（膚／衣／褲／外框）完全沿用，換裝、花色、頭飾、斷手、爬行、碎塊在 2 倍下都正常。
- H3：67 張，每張約 30 秒，約 35 分鐘（跑屍第一輪被提示詞改成白上衣，改成「保留 Picture 1 顏色」重生 15 張）。

已知小問題：斷手版有一兩格會留下一小塊手（2 倍的手比 64 版的前臂遮罩稍微偏一點）。

截圖：`24_zombie_64_128.png`（三型 64／128 並排）、`24_zombie_game_off.png`／`24_zombie_game_on.png`（第 6 夜同一畫面）。

## 第 4 階段：隊員 18 人 128

- `crew_bases`（18 人無手臂底圖）用第 3 階段同一支腳本照描（`build_hires_zombie.py gen crew` / `post crew`），顏色吸附回原圖 228 色，位置與外框不變，所以 `CREW_BASE_ANCHORS` 錨點表不用改。H3 18 張，每張約 30～58 秒。
- 部位遮罩 `crew_bases_regions` 用 64 版最近鄰放大 2 倍：CrewArt 在 2 倍時先把底圖與遮罩縮回 64 判斷部位、換色、加配件，再用 2 倍底圖升回細節（第 1 階段的 `liftK`），所以遮罩不必重畫。
- 驗證：24 組隨機隊員外觀（帽子、背心、護目鏡、啤酒肚、駝背、換色）在 2 倍下都正常合成。

截圖：`25_crew_64_128.png`（上：底圖 64／128；下：換裝後 64／128）。

## 第 5 階段（一）：道具、車輛、路障、背景（分支 ai-art/hires-world）

全部從原本的 Meta／H3 原圖（都在 1024 以上）重新縮成 2 倍，不需要重新生成：

| 類別 | 數量 | 腳本 |
| --- | --- | --- |
| 防守物件 16 種＋路燈＋白車＋木板路障 | 18 | `build_hires_props.py`（build_props 的格子尺寸 ×2，顏色數 ×2，上限 32） |
| 機車、救護車、卡車、公車（含燒毀格）；紅／藍／綠車、計程車、警車換色＋車頂燈 | 9 | `build_hires_world.py`（輪胎遮罩、車頂燈、刪列位置都 ×2） |
| 在地化路障 7 種、立面模組 22 個、遠景山丘／工業、中景郊區、地面 泥土／水泥／球場／柏油 | 36 | `build_hires_bg.py`（build_bg02 的模組寬度、物件框、招牌底板、色帶、平鋪寬度全部 ×2） |
| 店面 4～6 | 3 | `build_hires_street.py` |

- `src/render/hiresManifest.ts` 由 `tools/hires/gen_manifest.py` 掃 `public/assets/sprites/hires/` 自動產生（道具影格尺寸讀 BootScene 的 NEW_PROPS）。
- 修正：`setCrop` 在縮過的影格上改用 K 倍座標算 UV（屍體斷頭裁切、軍械庫與地圖的頭像裁切都會用到）；學校圍牆平鋪改用原尺寸貼圖＋tileScale 1/2。

截圖：`26_world_street_off.png`／`26_world_street_on.png`（白天街道同一畫面）、`26_world_crop_off_on.png`（右半局部並排）。

## 第 5 階段（二）：招牌、槍、近戰武器、插圖

| 類別 | 數量 | 做法 |
| --- | --- | --- |
| 招牌面板（橫 5 樣式×3 寬、直 3 樣式×2 尺寸） | 21 | `build_hires_signs.py`：build_signs 的程式畫法直接以 2 倍尺寸重畫（鉚釘、鏽痕、髒污更細） |
| 招牌圖示 16 個、雨遮 9 張 | 10 | 像素地圖固定，最近鄰 2 倍 |
| 槍 10 把（部件 22 張） | 22 | `build_hires_guns.py`：材質字元圖放大 2 倍後照原規則自動上 3 階明暗、鏽點刮痕、1 px 外框；尺寸補到正好 2 倍，gun_<id>.json 座標不變 |
| 近戰武器本體 5 把 | 5 | 同一張 Meta E4 原圖縮到 2 倍格子、1 px 外框 |
| 插圖（首頁、底框、序章 7、章節 10、事件分鏡 17） | 36 | `build_illus01.py build2`（Meta 原圖重縮） |

- 軍械庫的武器圖示版面改讀影格的顯示尺寸（原本讀原圖寬高，2 倍時會排成兩倍大）。
- QTE 漫畫 30 格與事件 walk 還沒有 Meta 圖（等額度），目前是程式畫，之後產圖時直接做 2 倍。

截圖：`27_armory_off.png`／`27_armory_on.png`（軍械庫陳列架）。

## 第 6 階段：預設開啟、手機倍率、盤點（分支 ai-art/hires-default）

- `HIRES` 改成**預設開啟**；`?hires=0` 或 `localStorage.llo_hires = '0'` 仍可切回 64 素材除錯（開關先保留，見下方盤點）。
- 畫布倍率只用 2 或 4（`src/render/RenderScale.ts`）：手機固定 2 倍（2 倍素材 1:1，瀏覽器再放大到螢幕），桌機螢幕夠大（> 2.5 倍）用 4 倍、不然 2 倍。以前的 3 倍會讓 2 倍素材放大 1.5 倍、像素不均。
- 平鋪用的原尺寸複本只留給 `scenery_*`（原本每張 2 倍圖都複製一份，浪費記憶體）。
- 近戰武器圖示（`wpn_<id>_icon`）也改用 2 倍本體圖。

### 盤點：開啟後仍是 64 的貼圖

1. **舊素材，新風格不使用**（不轉）：`player`、`player_regions`、`player_reload`（最早的主角射擊圖，只給沒有底圖的極舊存檔換裝用）、`akai_ai_melee*`／`*_bat`／`*_knife`／`*_machete`（舊 Q 版持武器影格，新風格用握姿＋WeaponRig）。開發中不考慮舊存檔，建議之後直接刪掉這些載入和退回路徑。
2. **程式畫的貼圖（PropArt／ProceduralArt／Fx 等，84 張）**：室內道具約 45 種（門、窗、冰箱、病床、櫃子、貨架、帳篷、營火、瞭望台、看板、籃框…）、建造物件（沙包、尖刺、燈、砲塔）、霧屍頭飾 `zgear`、特效（煙、霧、血、光暈、彈殼、槍口火光）、探索事件小圖示等。這些在 2 倍畫布上照舊顯示（像素較粗）。要變細有兩條路：AI 重畫成 2 倍圖（像道具第 3 批那樣），或把畫法改成 2 倍參數。**需要決定**。
3. QTE 漫畫 30 格、事件 walk：等 Meta 額度，產圖時直接做 2 倍。

開關在上面第 2 項決定、處理完之前先保留。

截圖：`28_default_menu.png`、`28_default_night.png`（不加任何參數，預設就是 128）。

## 特效與霧屍頭飾改 2 倍（分支 ai-art/hires-fx）

- `src/fx/FxTextures.ts`：煙、霧（抖色圓）、光暈（同心圓）、暗角（2×2 抖色）、曳光彈在 2 倍像素上畫，抖色與圓更細；彈殼、木屑、影子、血點照比例放大。
- `src/art/WeaponArt.ts`：槍口火光 4 種以 2 倍像素重算形狀（核心、尖刺更細）；彈殼、彈頭、快速裝填器照比例放大。
- `src/art/ZombieComposer.ts` 頭飾 `zgear`（9 種帽子＋變異標記）：像素圖放大 2 倍後外框收成 1 個 2 倍像素（和 128 霧屍線寬一致），輪廓大小不變。
- 全部以 `HIRES` 判斷；64 模式下這 21 張貼圖與 main 逐位元相同（已比對）。

截圖：`29_fx_64_128.png`（左 64 放大、右 2 倍）、`29_fx_game.png`（第 6 夜）。
