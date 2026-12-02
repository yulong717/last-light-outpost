# 美術總企劃（方向、管線、素材盤點、追加流程）

> 這份是美術的**總表**：要管理、盤點或追加素材時先看這裡，細節再點進各文件。
> 維護規則：每做完一批素材，就更新 §4 盤點表的狀態與 §6 待做，並在 [`ai-art/LESSONS.md`](ai-art/LESSONS.md) 追加 1～3 行學到的事。
> 開發中：不考慮舊存檔相容，資料結構可以直接改。

## 1. 整體方向

| 項目 | 設定 |
| --- | --- |
| 類型 | 橫向捲軸像素風：守夜（防守）＋白天探索＋進攻 |
| 畫面 | 640×360 邏輯解析度，一律整數倍放大，不做非整數縮放 |
| 時間與色調 | 以夜晚為主：冷色（藍、青灰）陰影＋暖色殘光（路燈、燈箱、營火）。序章是黃昏（橘粉天空、長紫影） |
| 世界 | 霧災後的台灣小城：學校、市區、夜市、住宅、市場、醫院、警局、檢查哨、加油站、據點 |
| 主角阿凱 | 台灣高中男生、黑色短髮、白上衣、深色長褲、黑球鞋；持球棒／刀／開山刀等近戰武器與槍 |
| 霧屍 | 灰綠膚色（明顯比衣服亮、偏綠）、米白破上衣、藍牛仔褲；巨屍比常人寬 1.4 倍 |
| 規格 | 32 px = 1 m；人形 56 px 高、3.5 頭身；左上 45° 光；1 px selout 外框；落地影子由程式加 |
| 插圖 | 保留插畫明暗，縮到邏輯尺寸後限色（24–40 色）；滿版場景不加外框，透明底的插圖加 1 px 外框；QTE 用美式漫畫感（粗墨線、網點、速度線） |

完整規格與量測：[`ART_STYLE_SPEC.md`](ART_STYLE_SPEC.md)；風格樣板：[`ai-art/STYLE_ANCHOR.md`](ai-art/STYLE_ANCHOR.md)。

## 2. 工具與管線（依素材類型）

| 素材類型 | 主圖來源 | 後處理腳本 | 原始檔位置（不進 git） | 細節文件 |
| --- | --- | --- | --- | --- |
| 角色動作（阿凱、霧屍、隊員） | MiniMax H3（ComfyUI）：姿勢類用靜態圖、連續動作用影片取格 | `llo-tools/tools/art/ai/build_akai_new.py`、`build_zombie_new.py`、`build_brute.py`、`build_crew.py` | `C:\AI\llo-tools\art\ai\raw\` | [`AI_ART_PIPELINE.md`](AI_ART_PIPELINE.md)、[`ai-art/TEST_SPEC.md`](ai-art/TEST_SPEC.md)、[`ai-art/AKAI_COMBO.md`](ai-art/AKAI_COMBO.md)、[`ai-art/ZOMBIE_REACT.md`](ai-art/ZOMBIE_REACT.md)、[`ai-art/ZOMBIE_GORE.md`](ai-art/ZOMBIE_GORE.md) |
| 防守物件、車輛、路障 | Meta AI 設定圖／H3 Image | `build_props.py`、`build_batch04.py` | `art/meta/raw/batch2～4` | LESSONS「靜態物件」「車輛換色」 |
| 近戰武器 | Meta 設定圖＋握點 json | `build_weapon.py`、`build_grip.py` | `art/meta/raw/` | [`ai-art/MELEE_WEAPONS.md`](ai-art/MELEE_WEAPONS.md) |
| 槍枝 | **程式畫**（材質字元圖，部件拆件） | `tools/art/ai/build_guns.py` | — | LESSONS「槍枝 10 把」 |
| 街景背景（天空、遠景、中景、地面、立面模組） | Meta AI（無縫圖、長立面再切） | `tools/art/ai/build_bg02.py`、`build_batch04.py` | `art/meta/raw/bg02` | [`SCENERY.md`](SCENERY.md) |
| 招牌、雨遮 | **程式畫**（Meta 只當參考） | `tools/art/ai/build_signs.py` | — | LESSONS「招牌模組」 |
| 靜態插圖（首頁、序章、章節、事件、QTE） | Meta AI | `tools/art/ai/build_illus01.py` | `art/meta/raw/illus01` | [`ai-art/ILLUS_01.md`](ai-art/ILLUS_01.md)、[`COMIC_CINEMATICS.md`](COMIC_CINEMATICS.md) |

Meta AI 操作：內建瀏覽器開 meta.ai，新對話→送提示詞→等約 25 秒→用 JS 取最後一張 `img[src*=scontent]` 的網址→下載轉 png（細節見 LESSONS 2026-12-02）。**每一批從 meta.ai 下載都要使用者先親口同意。** 免費額度一天約 37 張，用完就停下回報。

**Meta 出圖規則：先出探索矩陣，再出正式圖**（2026-12-02 使用者訂，所有 Meta 出圖都照做）
1. 要探索造型、風格或修正時，**不要一張一張試**。先用一次提示詞產出一張「探索矩陣」：同一張圖裡排出不同風格或些微差異的版本，**至少 4 組**；解析度需求不高時可以排 **9～12 組**（例如 3×3、3×4 格）。
2. 從矩陣裡選定一格當參考（記下是第幾格、為什麼選），之後的正式圖都在提示詞裡沿用那一格的描述，或在同一對話裡指明「照第 N 格的風格」。
3. 再逐張產正式圖。這樣省額度和嘗試時間。
4. 例：QTE 漫畫先用矩陣定好漫畫風格（線條粗細、網點、速度線、配色）與分鏡構圖，選定後再逐格產 30 格；單張要修正（例如裁切不好、主體太小）也先出一張 4 格的修正矩陣再挑。

## 3. 遊戲怎麼接素材（共通原則）

**程式畫的占位圖永遠存在；PNG 預載成同名貼圖 key 就優先用圖**，所以素材可以一張一張換，不用一次做完。

| 素材 | 檔案位置 | 預載清單 | 貼圖 key |
| --- | --- | --- | --- |
| 阿凱新動作 | `public/assets/sprites/akai/` | BootScene `AKAI_NEW_SHEETS` | `akai_<動作>` |
| 阿凱近戰 | `public/assets/sprites/akai_ai_*.png` | BootScene `AKAI_WEAPON_SHEETS` | `akai_ai_<動作>_<武器>_<招>` |
| 霧屍 | `public/assets/sprites/zombie_*.png` | BootScene | `zombie_basic`／`zombie_runner`／`zombie_brute` |
| 隊員底圖 | `public/assets/sprites/crew_bases*.png` | BootScene | `crew_bases`（＋部位遮罩） |
| 物件、車輛、路障 | `public/assets/sprites/props/` | BootScene `NEW_PROPS`、`NEW_BARRICADES` | `prop_<id>`、`barricade_<種類>` |
| 槍枝 | `public/assets/sprites/weapons/` | BootScene（依 json 部件） | `wpn_<槍>_<部件>` |
| 街景 | `public/assets/sprites/scenery/` | BootScene `SCENERY_IMAGES`、`SCENERY_IMAGES_2` | `scenery_<名稱>` |
| 招牌 | `public/assets/sprites/scenery/signs/` | BootScene `SIGN_STYLES` | `sign_<樣式>_<寬>`、`vsign_*`、`awning_*` |
| 靜態插圖 | `public/assets/sprites/illus/` | `src/art/illusAssets.ts`（腳本自動改寫） | 見 §4.5 |

## 4. 素材盤點

狀態：✅ 新風格完成並接進遊戲｜🔶 進行中｜⬜ 仍是程式畫的占位圖｜⏸ 暫緩

### 4.1 角色
| 項目 | 尺寸 | 狀態 | 備註 |
| --- | --- | --- | --- |
| 阿凱：待機、走路、跑步、受擊、死亡、備戰待機／走路 | 64×64 | ✅ | 備戰走路步幅一大一小，暫收 |
| 阿凱：近戰（球棒、刀、開山刀；揮／刺／劈、連段、衝刺） | 64×72（部分 80） | ✅ | 握點 json 在 `grip/` |
| 阿凱：射擊、換彈 | 64×64 | ✅ | `player_shoot`、`player_reload` |
| 一般霧屍 26 格 | 64×64 | ✅ | |
| 巨屍 26 格 | 72×72 | ✅ | 走路步幅仍偏小 |
| 跑屍 | 64×64 | ✅ | |
| 隊員 18 人（無手臂底圖＋部位遮罩） | 64×64 | ✅ | |
| 屍犬、屍熊、屍鴉 | 見規格表 | ⬜ | |

### 4.2 物件與路障
| 項目 | 狀態 | 備註 |
| --- | --- | --- |
| 防守物件 17 種（油桶、木箱、彈藥箱、沙包、輪胎、垃圾車…） | ✅ | `NEW_PROPS` |
| 車輛（白紅藍綠、計程車、警車、機車、救護車、卡車、公車）＋燒毀版 | ✅ | |
| 路燈（亮／熄） | ✅ | 52×202 |
| 路障 7 種在地化（垃圾桶、貨架、課桌、輪胎、木箱、鷹架、家具） | ✅ | 28×56 |
| 近戰武器本體 5 把 | ✅ | |
| 槍枝 10 把（部件拆件） | ✅ | 程式畫 |

### 4.3 場景
| 項目 | 狀態 | 備註 |
| --- | --- | --- |
| 夜空、遠景（城市、山丘、工業區）、中景（街道、郊區） | ✅ | |
| 地面 5 種、店面 6 種 | ✅ | |
| 立面模組（學校、巷弄、住宅、市場、醫院、警局、停車場、加油站） | ✅ | |
| 招牌 5 樣式×3 寬、直招牌、雨遮、招牌圖示 | ✅ | 程式畫 |
| **據點**（建築、內部、升級外觀） | ⏸ | 使用者指示先不做 |

### 4.4 UI
| 項目 | 狀態 | 備註 |
| --- | --- | --- |
| 事件卡／選項圖示 12×12（`evicons`） | ⬜ | 規格要統一成 12×12 |
| HUD 圖示、掉落圖示 | ⬜ | |

### 4.5 靜態插圖（第 1 批 `ai-art/illus-01`，提示詞見 [`ai-art/ILLUS_01.md`](ai-art/ILLUS_01.md)）
| 項目 | key | 尺寸 | 數量 | 狀態 |
| --- | --- | --- | --- | --- |
| 首頁主視覺 | `illus_menu` | 320×180（顯示 2 倍） | 1 | ✅ |
| 標題底框（字由程式畫） | `illus_logo` | 144×50 透明底（顯示 2 倍） | 1 | ✅ |
| 序章劇情格 | `cine_pro_roof／wake／yard／grab／door／hand`、`cine_missing` | 200×75、100×90、140×85、75×66、157×100、46×28（透明）、80×45 | 7 | ✅ |
| 章節插圖 | `illus_<區域>`（10 區） | 400×120 | 10 | ✅ |
| 探索事件分鏡（各區域共用） | `evart_<事件>`（18 種） | 284×86 | 18 | 🔶 17/18（walk 未做，仍用程式畫） |
| QTE 漫畫格（各區域共用） | `comic_<事件>_<s1/s2/great/ok/fail>`（6 事件） | 128×78 | 30 | ⬜ 未開始（Meta 當日額度用完） |

製作順序：首頁 → 序章 → 章節 → 事件 → QTE。

## 5. 追加素材的步驟（每次都照這個）

1. **登記**：在 §4 加一列（key、尺寸、狀態 ⬜），尺寸照 [`ART_STYLE_SPEC.md`](ART_STYLE_SPEC.md)（32 px/m）。
2. **確認覆蓋機制**：找到畫占位圖的 `ensure*` 函式，確認它先檢查 `scene.textures.exists(key)`；沒有就補上。
3. **探索矩陣**：新風格、新角色造型或要修正時，先用一次提示詞產出至少 4 組（可到 9～12 組）的矩陣圖，選定一格當參考（見 §2「Meta 出圖規則」）。
4. **提示詞**：寫進該批的文件（例如 `ai-art/ILLUS_01.md`），套用共用片段（風格、阿凱、霧屍的描述），一律寫 `no text, no letters`；透明底的素材要洋紅底。
5. **產主圖**：使用者同意下載後，原始檔存 `C:\AI\llo-tools\art\meta\raw\<批次>\<id>.<ext>`（不進 git）；需要裁切就寫 `crops.json`。
6. **後處理**：跑該類型的腳本，輸出到 `public/assets/sprites/...`，預載清單一起更新。
7. **驗收**：`./node_modules/.bin/tsc --noEmit -p .`；新舊並排總覽圖放 `docs/screenshots/art-style/`；遊戲內實際畫面截圖。
8. **收尾**：§4 狀態改成 ✅，LESSONS 追加學到的事，push 到 `ai-art/<批次>` 分支（不直接進 main）。

## 6. 待做

- 靜態插圖第 1 批（§4.5）：事件 walk 1 張、QTE 30 格（首頁、底框、序章 7、章節 10、事件 17 已完成）。
- 動物霧屍（屍犬、屍熊、屍鴉）新風格。
- UI 圖示統一 12×12。
- 據點：暫緩，等使用者通知。

## 7. 文件索引

| 文件 | 內容 |
| --- | --- |
| [`ART_STYLE_SPEC.md`](ART_STYLE_SPEC.md) | 全遊戲統一規格、尺寸表、調色盤 |
| [`AI_ART_PIPELINE.md`](AI_ART_PIPELINE.md) | 角色 AI 生成整體規劃（H3） |
| [`ART_PIPELINE.md`](ART_PIPELINE.md) | 早期美術流程與免費工具 |
| [`ai-art/`](ai-art/README.md) | 各批次的操作說明、LESSONS |
| [`COMIC_CINEMATICS.md`](COMIC_CINEMATICS.md) | 漫畫分鏡與過場系統 |
| [`SCENERY.md`](SCENERY.md) | 場景組裝 |
| [`UI_THEME.md`](UI_THEME.md) | UI 風格 |
