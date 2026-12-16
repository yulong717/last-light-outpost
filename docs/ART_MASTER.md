# 美術總企劃（方向、管線、素材盤點、追加流程）

> 這份是美術的**總表**：要管理、盤點或追加素材時先看這裡，細節再點進各文件。
> 維護規則：每做完一批素材，就更新 §4 盤點表的狀態與 §6 待做，並在 [`ai-art/LESSONS.md`](ai-art/LESSONS.md) 追加 1～3 行學到的事。
> 開發中：不考慮舊存檔相容，資料結構可以直接改。

## 1. 整體方向

| 項目 | 設定 |
| --- | --- |
| 類型 | 橫向捲軸像素風：守夜（防守）＋白天探索＋進攻 |
| 畫面 | 邏輯座標 640×360，預設畫布至少 1280×720、桌機 ×4／×6（見 [`ART_STYLE_SPEC.md`](ART_STYLE_SPEC.md) §0），偶數倍放大，不做非整數縮放 |
| 時間與色調 | 以夜晚為主：冷色（藍、青灰）陰影＋暖色殘光（路燈、燈箱、營火）。序章是黃昏（橘粉天空、長紫影） |
| 世界 | 霧災後的台灣小城：學校、市區、夜市、住宅、市場、醫院、警局、檢查哨、加油站、據點 |
| 主角阿凱 | 台灣高中男生、黑色短髮、白上衣、深色長褲、黑球鞋；持球棒／刀／開山刀等近戰武器與槍 |
| 好運姐（2026-12-08 定案 A1） | 約 40 歲夜市彩券行老闆娘：酒紅大波浪長髮（披肩到背）、短版豹紋飛行夾克（黑羅紋領口袖口）、黑色背心、黑色窄管褲＋黑皮帶、白球鞋；金圈耳環、金項鍊、紅唇、自信的笑。配色比 Meta 原圖往阿凱的暗冷色調壓（豹紋與髮色降彩度、陰影偏藍灰）。高約 116 素材 px（阿凱 122）。矩陣與定案圖：專案檔案 `game/lucky-128/`，見 [`ai-art/LUCKY128.md`](ai-art/LUCKY128.md) |
| 霧屍 | 灰綠膚色（明顯比衣服亮、偏綠）、米白破上衣、藍牛仔褲；巨屍比常人寬 1.4 倍 |
| 規格 | **2 倍素材（2026-12-02 決定全面改 128）**：遊戲邏輯仍是 640×360、32 邏輯 px = 1 m；素材以 2 倍像素製作（64 素材 px = 1 m）。人形 112 素材 px 高（邏輯 56）、影格 128×128、腳底第 125 列（持近戰 128×144、腳底 141）；巨屍 144×144；3.5 頭身；左上 45° 光；1 px selout 外框（素材像素）；落地影子由程式加。2 倍素材放 `public/assets/sprites/hires/`、同名 key，載入後顯示尺寸自動減半（見 [`ai-art/HIRES_PILOT.md`](ai-art/HIRES_PILOT.md)） |
| 插圖 | 保留插畫明暗，縮到邏輯尺寸後限色（24–40 色）；滿版場景不加外框，透明底的插圖加 1 px 外框；QTE 用美式漫畫感（粗墨線、網點、速度線） |
| 調色盤 | **48 色灰綠末日主色票＋8 色保留色**（2026-12-16 全素材對色完成）：定義 `tools/art/palette.json`、程式常數 `src/art/palette.ts`、對色＋selout 後處理 `tools/art/unify_art.py`（冪等）、驗收 `tools/art/check_palette.py --strict`；新素材產出後跑 unify 再驗收 |

完整規格與量測：[`ART_STYLE_SPEC.md`](ART_STYLE_SPEC.md)；風格樣板：[`ai-art/STYLE_ANCHOR.md`](ai-art/STYLE_ANCHOR.md)。

## 2. 工具與管線（依素材類型）

| 素材類型 | 主圖來源 | 後處理腳本 | 原始檔位置（不進 git） | 細節文件 |
| --- | --- | --- | --- | --- |
| 角色動作（阿凱、霧屍、隊員） | MiniMax H3（ComfyUI）：姿勢類用靜態圖、連續動作用影片取格 | `llo-tools/tools/art/ai/build_akai_new.py`、`build_zombie_new.py`、`build_brute.py`、`build_crew.py` | `C:\AI\llo-tools\art\ai\raw\` | [`AI_ART_PIPELINE.md`](AI_ART_PIPELINE.md)、[`ai-art/TEST_SPEC.md`](ai-art/TEST_SPEC.md)、[`ai-art/AKAI_COMBO.md`](ai-art/AKAI_COMBO.md)、[`ai-art/ZOMBIE_REACT.md`](ai-art/ZOMBIE_REACT.md)、[`ai-art/ZOMBIE_GORE.md`](ai-art/ZOMBIE_GORE.md) |
| 防守物件、車輛、路障 | Meta AI 設定圖／H3 Image | `build_props.py`、`build_batch04.py` | `art/meta/raw/batch2～4` | LESSONS「靜態物件」「車輛換色」 |
| 近戰武器 | Meta 設定圖＋握點 json | `build_weapon.py`、`build_grip.py` | `art/meta/raw/` | [`ai-art/MELEE_WEAPONS.md`](ai-art/MELEE_WEAPONS.md) |
| 槍枝 | Meta AI 畫風 2（部件從整把槍切） | `tools/art/ai/build_weapon_inhand.py` | `art/meta/raw/weapons01/` | 本表 §4.2 |
| 街景背景（天空、遠景、中景、地面、立面模組） | Meta AI（無縫圖、長立面再切） | `tools/art/ai/build_bg02.py`、`build_batch04.py` | `art/meta/raw/bg02` | [`SCENERY.md`](SCENERY.md) |
| 招牌、雨遮 | **程式畫**（Meta 只當參考） | `tools/art/ai/build_signs.py` | — | LESSONS「招牌模組」 |
| 靜態插圖（首頁、序章、章節、事件、QTE） | Meta AI | `tools/art/ai/build_illus01.py` | `art/meta/raw/illus01` | [`ai-art/ILLUS_01.md`](ai-art/ILLUS_01.md)、[`COMIC_CINEMATICS.md`](COMIC_CINEMATICS.md) |
| 軍械庫武器展示圖 | Meta AI（4×3 矩陣選畫風，再一張一類量產） | `tools/art/ai/build_weapon_display.py` | `art/meta/raw/weapons01/` | 本表 §4.2 |
| 路線圖各段插圖（STAGE 標題卡、地點面板橫幅） | Meta AI A2 3×3 矩陣 | `tools/art/ai/build_stagemap.py` | 專案檔案 `game/route-v2/meta_stage_matrix_A2.png` | [`ROUTE.md`](ROUTE.md) |

Meta AI 操作：內建瀏覽器開 meta.ai，新對話→送提示詞→等約 25 秒→點縮圖開檢視器取圖網址→curl 抓 webp 轉 png（細節見 LESSONS 2026-12-02）。**每一批從 meta.ai 下載都要使用者先親口同意。**

## 3. 遊戲怎麼接素材（共通原則）

**程式畫的占位圖永遠存在；PNG 預載成同名貼圖 key 就優先用圖**，所以素材可以一張一張換，不用一次做完。

**舊 64 素材與 `?hires=0` 開關先保留**（使用者 2026-12-03 決定）：128 素材全部做完後也不刪，之後有需要再清；新增 128 素材時 64 模式要照舊能用。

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
| 阿凱：待機、走路、跑步、受擊、死亡、備戰待機／走路 | 64×64（128 版 ✅：待機（無手臂）、走路、跑步、受擊、死亡、備戰待機／走路） | ✅ | 備戰走路步幅一大一小，暫收 |
| 阿凱：近戰（球棒、刀、開山刀；揮／刺／劈、連段、衝刺） | 64×72（部分 80）；新風格握姿 揮／刺／劈 128 版 ✅ | ✅ | 握點 json 在 `grip/`；舊 Q 版持武器影格（akai_ai_*_bat/knife/machete）新風格不使用，不轉 128 |
| 阿凱：射擊、換彈 | 64×64 | ✅ | `player_shoot`、`player_reload` |
| 阿凱立繪（選角卡、劇情漫畫登場格） | 128（備戰待機第 1 格＋球棒，執行時合成 `hero_student_new`） | ✅ | `HeroArt.ensureAkaiPortrait`；舊的棒球衣＋球帽版（`hero_student`）只在 128 素材缺時退回。⚠️ 阿凱頭身比仍偏大頭（顯示高已等比縮到 M56，人台重做未做） |
| 馬克立繪（選角卡、主選單、劇情登場格） | 專屬 168 完整立繪 `mark_portrait`（含步槍、本體 180px） | ✅ | 遊戲內身體用專屬 `mark_base` 烘焙 38 格（走路腿取 `mark_walk`），不再共用隊員 soldier 底圖；`tools/art/make_mark168.py` |
| 一般霧屍 26 格 | 64×64（128 版 ✅） | ✅ | |
| 一般霧屍趴姿 10 格（26–35：踉蹌、往前倒、趴地、趴姿爬行 4、趴姿起身 3） | 128（H3，矩陣 C 列「單臂伸抓」），64 版每 2×2 取眾數 | ✅ | `art/ai/out/prone01/`；斷腳爬行改用 29–32 切腿；巨屍、跑屍沒有趴姿格（照舊）。爬行左右手差別小、33 是前臂撐地 |
| 巨屍 26 格 | 72×72（144 版 ✅） | ✅ | 走路步幅仍偏小 |
| 跑屍 | 64×64（128 版 ✅） | ✅ | |
| 隊員 18 人（無手臂底圖＋部位遮罩） | 64×64（128 版 ✅） | ✅ | 128 遮罩＝64 遮罩放大 2 倍 |
| 隊員待機呼吸 | 128 版 3 格（原站姿＋胸口以上抬 1、2 個 2 倍像素） | ✅ | 換色後程式產生（2026-12-16 起併入 `CrewArt.expandCrewFrames`），循環 2.5 秒；手臂跟著抬。見 [`ai-art/CREW_IDLE.md`](ai-art/CREW_IDLE.md) |
| 好運姐：待機、走、蹲走、躲櫃子、刀背刺、開槍、受傷、倒下 | 128 | ✅ | 造型定案 A1；待機 4、走 4、蹲走 4、受擊 3、倒下 4、躲櫃 4、刀背刺 4、開槍 4、持槍走 4，全部接進遊戲（Meta 逐格，`art/lucky/`）。持槍、刀的手和武器畫在影格裡，WeaponRig 只借槍口位置。見 [`ai-art/LUCKY128.md`](ai-art/LUCKY128.md) |
| 逐格補幀（2026-12-16 全專案） | 同各影格表 | ✅ | 光流 warp 補幀附加表尾、原編號不動（`tools/art/expand_frame_animation.py`，可重跑）：阿凱待機 8／走跑 16／受擊 7／死亡 11／揮擊 11；好運姐走 12／受擊 7／倒下 10；霧屍走 12／攻擊 9（含 hold）／死亡 17／受擊 5／趴爬 8，職業霧屍自動繼承；動物走 12／攻擊 5／死亡 7。隊員與馬克執行期烘焙 30 格（站姿＋呼吸 2＋走路 12＋受擊 4＋倒地 8＋開火後座 3）。序列定義集中在 `src/art/frameAnim.ts`；播放總時長與打擊幀維持原 timing |
| 屍犬 9 格（4 毛色）、屍鴉 7 格（2）、屍熊 9 格（2） | 48×32／32×24／80×56（128 版 ✅，H3 逐格重描） | 🔶 | `tools/art/ai/build_hires_animals.py`，見 [`ai-art/ANIMALS128.md`](ai-art/ANIMALS128.md)；毛色變體用換色。2026-12-16：犬本體縮到約 38×27 達規格；⚠️ 熊原生本體 58×44（高約 45）未達 64×48，放大會裁人立格、未硬做 |

### 4.2 物件與路障
| 項目 | 狀態 | 備註 |
| --- | --- | --- |
| 防守物件 17 種（油桶、木箱、彈藥箱、沙包、輪胎、垃圾車…） | ✅ | `NEW_PROPS`；2026-12-16 全部道具（程式版＋PNG 1x/hires）同步 32px/m 新尺寸，見 ART_STYLE_SPEC §3 |
| 車輛（白紅藍綠、計程車、警車、機車、救護車、卡車、公車）＋燒毀版 | ✅ | |
| 路燈（亮／熄） | ✅ | 49×190（32px/m，2026-12-16 PNG 同步縮放） |
| 路障 7 種在地化（垃圾桶、貨架、課桌、輪胎、木箱、鷹架、家具） | ✅ | 28×56 |
| 近戰武器本體 5 把 | ✅ | 2026-12-08 改用 Meta 畫風 2（與軍械庫展示圖同一批），`tools/art/ai/build_weapon_inhand.py` |
| 槍枝 10 把（部件拆件） | ✅ | 2026-12-08 改用 Meta 畫風 2：`tools/art/ai/build_weapon_inhand.py` 從整把槍切出 mag／action／hinge，錨點用比例座標標在腳本裡；寬度沿用舊版、高度照新圖比例。舊程式畫腳本 `build_guns.py` 不再使用 |
| 軍械庫展示圖 15 把（牆上 `wpn_<id>_disp`、詳細頁 `wpn_<id>_big`，2 倍密度） | ✅ | Meta 矩陣選「畫風 2」（厚塗像素、舊化金屬、冷藍輪廓光），`tools/art/ai/build_weapon_display.py`；原圖 `art/meta/raw/weapons01/`（不進 git）；手上武器也用同一批原圖（見上兩列） |

### 4.3 場景
| 項目 | 狀態 | 備註 |
| --- | --- | --- |
| 夜空、遠景（城市、山丘、工業區）、中景（街道、郊區） | ✅ | |
| 地面 5 種、店面 6 種 | ✅ | |
| 立面模組（學校、巷弄、住宅、市場、醫院、警局、停車場、加油站；第 3 批：軍營、頂樓、離島商店、工地） | ✅ | 第 3 批 `tools/art/ai/build_bg03.py`，1 倍＋2 倍 |
| 室內牆（9 種：store／ward／precinct／house／garage／bunker／warehouse／lobby／classroom）與室內地板（tile／linoleum／wood／checker） | ✅ | 室內第 1 批 `tools/art/ai/build_interior01.py`，1 倍＋2 倍，見 `docs/ai-art/INTERIOR01.md` |
| 招牌 5 樣式×3 寬、直招牌、雨遮、招牌圖示 | ✅ | 程式畫 |
| 圍困救援背景（夜街、公車、便利店剖面） | ✅ | Meta 矩陣左欄畫法，`tools/art/ai/build_siege_bg.py`；車窗、玻璃挖空讓後面的司機與屍群看得到；原圖與傍晚版在 `/mnt/project-files/game/siege-bg/raw/` |
| 好運姐篇序章夜市攤棚（彩券攤、小吃攤區、夜市口，開燈／停電） | ✅ | A 畫風髒色調（矩陣見專案檔案 `game/lucky-prologue/market_matrix_contact.png`，使用者選格 4、5/7、9）。整張縮到房間寬度、切掉上緣（不鏡射，攤位和燈串會重複），`tools/art/ai/build_market.py`；原圖與對話網址在 `game/lucky-prologue/raw/` |
| 好運姐篇第二章地下賭場（檳榔攤後間、兌換處、老虎機區、牌桌大廳、老闆辦公室、監控室、後廚，開燈／停電） | ✅ | Meta 矩陣 B「正側視」（矩陣見專案檔案 `game/lucky-casino/casino_matrix_contact.jpg`）；家具、門、樓梯都畫在圖裡。整張縮到牆高、房間寬度跟著圖走，`tools/art/ai/build_casino.py`；原圖與對話網址在 `game/lucky-casino/raw/` |
| **據點**（建築、內部、升級外觀） | ⏸ | 使用者指示先不做 |
| 好運姐篇室內（第 2 批：彩券行店面、後場、客廳、臥室、浴室＋互動物件） | ✅ | A 畫風（粗深色外框、髒舊、冷藍月光＋暖黃燈）。每間房一張「開燈」＋同對話 Edit 的「沒電」，`tools/art/ai/build_interior02.py` 縮到牆高、挑素牆段鏡射拉寬到房間寬度；物件 7 種（衣櫃、櫃檯、保險箱、電箱、收音機、月曆、開關，含打開／通電格）。見 [`ai-art/INTERIOR02.md`](ai-art/INTERIOR02.md)，原圖在專案檔案 `interior-art/batch02/raw/` |

### 4.4 UI
| 項目 | 狀態 | 備註 |
| --- | --- | --- |
| 事件卡／選項圖示 12×12（`evicons`） | ✅ | 2026-12-16 三套圖示統一 12×12＋selout＋左上光（`Painter.renderIcon`） |
| HUD 圖示、掉落圖示 | ✅ | 同上（`theme.ts`／`ZombieDrops` 共用 renderIcon） |

### 4.5 靜態插圖（第 1 批 `ai-art/illus-01`，提示詞見 [`ai-art/ILLUS_01.md`](ai-art/ILLUS_01.md)）
| 項目 | key | 尺寸 | 數量 | 狀態 |
| --- | --- | --- | --- | --- |
| 首頁主視覺 | `illus_menu` | 320×180（顯示 2 倍） | 1 | ✅ |
| 標題底框（字由程式畫） | `illus_logo` | 144×50 透明底（顯示 2 倍） | 1 | ✅ |
| 序章劇情格 | `cine_pro_roof／wake／yard／grab／door／hand`、`cine_missing` | 200×75、100×90、140×85、75×66、157×100、46×28（透明）、80×45 | 7 | ✅ |
| 章節插圖 | `illus_<區域>`（10 區） | 400×120 | 10 | ✅ |
| 探索事件分鏡（各區域共用） | `evart_<事件>`（18 種） | 284×86 | 18 | ✅（walk 補上；trap 重畫成燃燒瓶） |
| QTE 漫畫格（各區域共用） | `comic_<事件>_<s1/s2/great/ok/fail>`（6 事件） | 128×78（2 倍 256×156） | 30 | ✅（ai-art/qte01，5 的畫法＋6 的配色） |
| 閃避 QTE 撲擊霧屍（第一人稱剪影，透明底） | `qte_lunge_side`（右撲用鏡像）、`qte_lunge_high` | 116×91、94×129 | 2 | ✅（Meta 3×3 矩陣選第 3 列「黑色剪影＋藍綠輪廓光＋發光眼」，21:9 一張三姿勢再切；手動加進 `illusAssets.ts`，重跑 build_illus01 時要保留） |

沒有專屬插圖時的對應（2026-12-07 統一新舊圖）：
- 章節插圖：透天厝→`illus_homes`、國小→`illus_school`、後巷→`illus_market`、工地→`illus_downtown`、孤島小店→`illus_gas`（`IllustrationArt.ZONE_ILLUS`）
- 事件卡：保險箱→`evart_locked`、斷電的倉庫門→`evart_door`（`EventArt.ART_ALIAS`）；跑者、野狗用 QTE 漫畫第 1 格置中排成事件卡（`EventArt.comicCard`）
- 之後補上專屬圖（`illus_<區域>`、`evart_<事件>`）就自動優先用，對應表可以刪掉該列

製作順序：首頁 → 序章 → 章節 → 事件 → QTE。

## 5. 追加素材的步驟（每次都照這個）

1. **登記**：在 §4 加一列（key、尺寸、狀態 ⬜），尺寸照 [`ART_STYLE_SPEC.md`](ART_STYLE_SPEC.md)（32 px/m）。
2. **確認覆蓋機制**：找到畫占位圖的 `ensure*` 函式，確認它先檢查 `scene.textures.exists(key)`；沒有就補上。
3. **提示詞**：寫進該批的文件（例如 `ai-art/ILLUS_01.md`），套用共用片段（風格、阿凱、霧屍的描述），一律寫 `no text, no letters`；透明底的素材要洋紅底。
4. **產主圖**：使用者同意下載後，原始檔存 `C:\AI\llo-tools\art\meta\raw\<批次>\<id>.<ext>`（不進 git）；需要裁切就寫 `crops.json`。
5. **後處理**：跑該類型的腳本，輸出到 `public/assets/sprites/...`，預載清單一起更新。
6. **驗收**：`python3 tools/art/unify_art.py`（對色＋selout）→ `python3 tools/art/check_palette.py --strict`；`./node_modules/.bin/tsc --noEmit -p .`；新舊並排總覽圖放 `docs/screenshots/art-style/`；遊戲內實際畫面截圖。
7. **收尾**：§4 狀態改成 ✅，LESSONS 追加學到的事，push 到 `ai-art/<批次>` 分支（不直接進 main）。

## 6. 待做

- **128 全面化剩下的**：程式畫的室內道具約 45 種、建造物件、霧屍頭飾、特效仍是 64（見 [`ai-art/HIRES_PILOT.md`](ai-art/HIRES_PILOT.md) 第 6 階段盤點），要決定用 AI 重畫或改 2 倍畫法；舊 Q 版持武器影格與最早的主角射擊圖先保留（見 §3）。

- **仍是 1 倍（64）的貼圖盤點（2026-12-07，跑遍主選單、選角、夜晚、白天布置、大地圖、搜刮、探索 4 種關卡、圍困、軍械庫、圖鑑實際掃描）**：角色、NPC、霧屍、動物、物件、建造物件都已是 128。探索「保護倖存者」原本用染色的舊主角圖 `player`，已改成隨機新風格平民（`CrewArt.civilianTexture`，和圍困救援的人質同一套；平民不拿武器，手臂照 WeaponRig 的粗細配色直接畫進貼圖、垂在身側）。剩下沒有 2 倍素材的：
  - 大地圖底圖 `world_map`、區域圖示 `zone_icons`（程式畫）
  - 路線 STAGE 標題卡 `stage_<區域>`、地點橫幅 `stagebn_<區域>`（Meta 插圖只輸出 1 倍）
  - 閃避 QTE 撲擊剪影 `qte_lunge_side`／`qte_lunge_high`（只輸出 1 倍）
  - HUD 圖示 `ui_ic_*`（21 個）、事件選項圖示 `evicons`（程式畫，同 §4.4）
  - 場景程式畫補塊：立面之間的空隙 `fac-gap-*`、行走關前景條 `fg-walk-*`、室內天花板／踢腳 `intc-*`／`ints-*`
  - 只在素材缺時才退回的舊圖（正常遊玩不會出現）：`player`／`player_body`／`player_regions`／`player_reload`、舊 Q 版持武器 `akai_ai_*_bat/knife/machete`
- 靜態插圖第 1 批（§4.5）：事件 walk 1 張、QTE 30 格（首頁、底框、序章 7、章節 10、事件 17 已完成）。
- 美術全面統一剩餘未達標（2026-12-16 盤點，細節見 ART_STYLE_SPEC §2.1／§3）：阿凱大頭（人台 S/M/L/XL 重做未做）、屍熊原生高約 45（規格 48，放大裁人立格）、建造沙包與場景沙包 PNG 非同圖（程式版已共用畫法／色票）、lt_* 室內物件未納入 32px/m 縮放。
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

> 設定補充（2026-12-02，使用者）：遊戲中**沒有手榴彈**，之後只考慮加入燃燒彈。生成提示詞、道具、插圖都不要再畫手榴彈。
> 決定（2026-12-02，使用者）：探索事件 trap「可疑的絆線」改成**用線連著燃燒瓶的陷阱**：細線一頭綁著塞了布條的燃燒瓶，拆除＝小心解開線，失敗＝瓶子摔碎起火燒傷。文案已改（src/data/comics.ts、src/data/explore.ts）；事件分鏡 evart_trap 與 QTE trap 的 5 格分鏡，補 QTE 圖時用 Meta 重畫（先出探索矩陣）。
