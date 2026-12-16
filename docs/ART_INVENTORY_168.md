# 美術素材盤點（168 密度全面升級）

> 批次 1/4 產出（2026-12-16，HEAD `e7984c9` 起算）；**批次 4 完成後更新為最終狀態（四批全數交付）**。
> 標準：角色 168px 細緻質感（樣板 `~/workspace/your_files/character-168-sample/`，本體約 168px＝邏輯格 64 的 3 倍）。
> 其餘素材同等密度質感：細緻、形體乾淨、輪廓完整、同一畫風光源色調；禁止零碎噪點、禁止舊圖放大／合成充數。
> 畫面 1280×720、顯示大小不變、玩法數值座標不動。WebP 優先、延遲分包、影格表邊長 ≤4096、降級模式（`?hires=0`）可運作。

## 0. 現況總覽

- 素材檔總數 **892**（`public/assets/sprites/`，24.25 MiB；含 1 倍備用版與 json）。
- 載入 key **427**（`npm run audit:hires`）：全部有 2 倍（hires）版，54 個只有 2 倍版（降級時程式繪製或缺圖）。
- 分層：`char168/`（3 倍 WebP，65 檔 4.23 MiB）＞ `hires/`（2 倍 PNG，423 檔 14.62 MiB）＞ 1 倍 PNG（根目錄與各子目錄，降級備用）。
- 首屏（core 包）hires 模式圖 4.62 MiB＋JS 約 2.10 MiB ≈ **6.74 MiB**；其餘 10 個延遲包進章前載入（`src/render/packPolicy.ts`）。
- **已達新標準（3 倍）**：主角阿凱／好運姐／馬克、隊員底圖 18 人、霧屍 3 種、動物 8 表、本批 NPC 商人／傷者。
- **舊素材（2 倍）**：僅作 `?hires=0` 降級備用；場景（批次 2）、物件／武器（批次 3）、UI／插圖（批次 4）皆已升 3 倍。
- **程式繪製**：UI 圖示／面板／血條、FX、部分道具與建築 fallback、事件圖／插圖／漫畫的 fallback 畫法、地圖。

### 接入方式（後續批次照此辦理）

1. 重繪母版放 `art/source/<類>168/`，產生器放 `tools/art/make_<類>168.py`（去背、對齊錨點、輸出 WebP）。
   範例：`tools/art/make_mark168.py`、`tools/art/make_npc168.py`。
2. 輸出 `public/assets/sprites/char168/<key>.webp`（3 倍邏輯尺寸），在 `src/render/char168Manifest.ts`
   的 `CHAR168_IMAGES`（單圖）或 `CHAR168_SHEETS`（`[key, 邏輯寬, 邏輯高, 有握把json, 格狀列數?]`）登記。
   載入順序已保證 168 版優先、同 key 的 2 倍／1 倍版被略過；`?hires=0` 自動退回舊素材／程式繪製。
   本批 `prop_trader`／`prop_wounded` 即以此方式把「物件類 key」升到 3 倍，物件批次可比照。
3. 影格表邊長 ≤4096：幀多時用格狀 atlas（`cols` 參數，幀序左到右、上到下），如霧屍／熊。
4. 分包不變：`packOfKey` 依 key 前綴分包，新圖沿用原 key 就自動維持延遲載入；不要把延遲包素材搬進 core。
5. 逐張放大檢查（同框新角色比對），不及格重做；完成後 `npm run build`、`npm test`、`npm run audit:hires` 全過，
   1280×720 無頭截圖存 `~/workspace/projects/last-light-outpost-fullart-shots/<類>/`。

## 1. NPC 類（本批完成）

| 項目 | 數量 | 現況密度 | 檔案 | 狀態 |
|---|---|---|---|---|
| 隊員底圖（倖存者／招募隊員／救援跑者／平民共用換裝系統） | 18 人 | 本體 152–180px（3 倍格 192） | `char168/crew_bases.webp`（3456×192，56KB）＋遮罩 `crew_bases_regions.webp`（11KB，無損） | ✅ 已是新標準，逐人放大檢查乾淨細緻，本批不重繪 |
| 隊員／平民動畫（idle 呼吸 3、walk 12、hurt 4、death 8、shoot 3、melee 8） | 38 格/人，執行期烘焙 | 3 倍 | `src/art/CrewArt.ts` `expandCrewFrames`＋`frameAnim.CREW_FRAMES` | ✅ 幀數時機不變；換色／合成系統保留 |
| 平民垂手（探索保護目標、圍困人質／司機家人） | 執行期繪製 | 原方塊拼貼 → 本批改原生解析度平滑描邊 | `CrewArt.paintHangingArms` | ✅ 本批完成 |
| 商人（防毒面具拾荒者，探索事件場景） | 1 | 原 2 倍粗像素 64×112 → **3 倍 96×168** | `char168/prop_trader.webp`（8.8KB），母版 `art/source/npc168/trader_source.webp` | ✅ 本批圖像生成重繪 |
| 傷者（靠牆坐、腿綁繃帶，探索事件場景） | 1 | 原 2 倍粗像素 86×68 → **3 倍 129×102** | `char168/prop_wounded.webp`（7.3KB），母版 `art/source/npc168/wounded_source.webp` | ✅ 本批圖像生成重繪 |
| 具名倖存者：林醫師（醫院藥局）、阿哲（住宅區敲窗） | 2 | 原隨機平民 → 固定底圖（doctor 白袍／track 運動外套，不換色） | `FieldSpec.npcBase`（`src/data/explore.ts`、`story.ts`） | ✅ 本批完成 |
| 具名倖存者：老周（拘留室） | 1 | 無出場畫面（僅文字＋入隊後隊員形象） | — | 無需素材 |
| 劇情人物（阿凱／馬克／好運姐） | 3 | 3 倍 | `char168/akai_*`、`lucky_*`、`mark_*`（含 `mark_portrait` 立繪 96×192） | ✅ 前批完成 |
| 敵對人類 | 0 | 遊戲無敵對人類（敵人全為霧屍／動物；地下賭場「老闆」是巨屍） | — | 無此類素材 |
| NPC 事件插圖（商人／傷者等） | 見 §4 evart 18 張 | 3 倍 852×258 | `char168/evart_*.webp` | ✅ 批次4（商人兜帽防毒面具大背包、傷者綠帽T繃帶腿，與 NPC 一致） |
| NPC 程式繪製 fallback | 商人／傷者 PropArt 定義、EventArt 人物剪影 | 1 倍邏輯像素（PAINT_K=2 時補細節） | `src/art/PropArt.ts`、`EventArt.ts` | 降級模式用，保留 |

NPC 出現場景：探索事件（trader／wounded 場景 prop）、探索保護目標（平民）、圍困救援（司機＋家人 3 平民）、
夜晚防守救援跑者與隊員（crew 換裝）、據點／探索地圖隊員列表（crew 貼圖）、劇情保護戰（林醫師／阿哲）。
夜市場景無 NPC 人物（攤位為背景圖，好運姐本人為主角）。

## 2. 場景類（批次 2 已完成，2026-12-16）

> 批次 2 結果：120 檔升 3 倍 WebP（`char168/`，登記 `char168Manifest`）。
> 圖像生成拼版重繪：店面 6、遠景 3＋中景 2＋夜空、好運姐房間亮版 10（暗版由新亮版夜色調衍生）、圍困街道/商店
> （母版 `art/source/scene168/gen_*.webp`，切版 `tools/art/make_scene168_gen.py`）。
> 程式精繪（`tools/art/scene168_paint.py`＋`make_scene168_proc.py`＋`make_scene168_fac.py`）：
> 地面 5、地板 4、室內牆 9、據點立面 36、招牌 22 表（橫 15/直 6/圖示 1）＋雨遮 9、圍困公車 1，水平平鋪無縫。
> 探索/大地圖程式繪製升 3 倍密度（`Painter` CanvasOpts.density，MapArt/WorldMapArt）。
> **未完成（批次2當時）**：好運姐房間 5 間×2（kiosk/bath/cctv/cage/back）仍 2 倍——**已於批次4補齊**（見 §4）。
> 載入量：core 4.63→4.63 MiB、全部 16.97→15.71 MiB（WebP 抵銷 3 倍像素；luckyInterior 5.33→4.45）。
> 截圖：`~/workspace/projects/last-light-outpost-fullart-shots/scene/`（主選單/防守晝夜/序章/夜市/神明廳/探索/圍困/降級）。

全部為 2 倍 PNG（`hires/scenery_*.png` 99 檔 7.69 MiB＋招牌 31 檔 0.29 MiB），無一達 3 倍密度。
質感為舊世代生成圖，逐張放大檢查後重繪；顯示尺寸與平鋪方式不變（注意 `hiResTile` 平鋪副本）。

| 子類 | 數量 | 尺寸（2 倍） | 大小 | 備註／優先 |
|---|---|---|---|---|
| 街道立面 `scenery_shopfront_1..6` | 6 | 340×416 | 含於下 | P0：防守主畫面常駐 |
| 遠景／中景／天空 `scenery_far_*`、`mid_*`、`sky_night` | 5+ | 1024×412 等 | far/mid/shopfront/siege 合計 15 檔 0.79 MiB | P0 |
| 地面 `scenery_ground_*`（street/dirt/concrete/court/asphalt） | 5 | 512×308 | ground+floor 9 檔 0.23 MiB | P0：平鋪，接縫要對齊 |
| 據點立面模組 `scenery_fac_*`（學校/醫院/警察/住宅/工地/軍事/加油站/屋頂/市場…） | 36 | 高 416，寬 160–448 | 1.13 MiB | P1：outpostArt 延遲包 |
| 室內牆 `scenery_int_*`（store/ward/precinct/house/garage/bunker/warehouse/lobby/classroom） | 9 | 768×176–218 | 0.21 MiB | P1：interiorArt |
| 室內地板 `scenery_floor_*`（tile/linoleum/wood/checker） | 4 | 512×308 | 含上 | P1：平鋪 |
| 好運姐篇房間背景 `scenery_lt_*`（彩券行/夜市攤棚/地下賭場/神明廳/百貨/地下街等，開燈+沒電） | 30 | 約 964–1200×534 | **5.33 MiB（最大包 luckyInterior）** | P1：重繪同時轉 WebP 壓量；注意互動物件位置烘在圖裡，構圖不可移位 |
| 圍困背景 `scenery_siege_*`（street/bus/store） | 3 | — | siegeArt 0.38 MiB | P1 |
| 招牌 `sign_*`／`vsign_*`／`awning_*`／`sign_icons` | 31 | 多尺寸模組 | 0.29 MiB | P2：文字由程式疊，底板重繪即可 |
| 探索地圖／大地圖 | 程式繪製 | — | `src/art/MapArt.ts`、`WorldMapArt.ts`（475 行） | P2：程式畫法升級（PAINT_K 目前 2） |
| 建築 fallback | 程式繪製 | — | `src/art/BuildingArt.ts`、`src/scenery/facadePainters.ts` | 降級用 |

## 3. 物件類（批次 3 已完成，2026-12-16）

> 批次 3 結果：145 檔升 3 倍 WebP（`char168/`，登記 `char168Manifest`：物件影格表 84＋武器單圖 61）。
> 圖像生成拼版重繪 4 張（母版 `art/source/prop168/gen_*.webp`，切版 `tools/art/make_prop168.py`，
> 對齊舊圖 alpha bbox，錨點/幀數/顯示大小不變）：防守（車輛 11＋路障 8 種×3 段損傷＋建造物 6 幀）、
> 家具大物 37 幀、小道具 37 幀、武器展示 15 把。狀態幀：開/關、破損、路障三段獨立繪製；
> 燒毀（車輛/機車/油泵）與熄燈（路燈/燈管）由新完好幀程序衍生。`prop_shelf_low` 生成翻倒，改程序精繪。
> 武器 `_big` 直接切版、`_disp` 由母版縮、部件 body/action/mag/hinge 以母版材質填原 alpha 形狀
> （握把/部件盒/動畫對位不變）。程式繪製密度同步升 3 倍：PropArt 67 定義、BuildingArt、
> ProceduralArt 路障、WeaponArt 字元圖 fallback＋彈殼/火光、ZombieDrops 掉落圖示（renderIcon 3×3 漸層）。
> 載入量：core 4.63→4.83 MiB、全部 15.71→16.00 MiB（armoryDisplay 0.10→0.18，lucky 0.56→0.57）。
> 截圖：`~/workspace/projects/last-light-outpost-fullart-shots/props/`（防守晝夜＋掉落/軍械庫/序章/探索/室內/降級）。
> 小瑕疵：`barricade_desks`/`barricade_shelves` 生成後偏雜物堆/鐵皮門形象，與原課桌椅/鐵架略有漂移。

| 子類 | 數量 | 現況 | 大小 | 備註 |
|---|---|---|---|---|
| 道具／家具 `prop_*`（車輛、貨架/床/沙發/櫃/門/燈/神桌/輪椅…） | 72（＋批次1 trader/wounded） | ✅ 3 倍 WebP | — | 降級退回 2 倍圖／PropArt（67 定義，密度 3） |
| 路障 `barricade*`（7 種在地化＋通用，3 段損傷）＋建造物 `bld_*` | 12 | ✅ 3 倍 WebP | — | 防守常駐 |
| 武器 `wpn_*`（15 把：big/disp 展示＋body/action/mag/hinge 部件） | 61 | ✅ 3 倍 WebP | — | disp/big 維持 armoryDisplay 延遲包；握把 json 不動 |
| 掉落物圖示 | 程式繪製 | ✅ 密度 3 | `src/systems/ZombieDrops.ts` | UI 圖示本體屬批次 4 |
| 武器程式繪製 fallback | 像素圖定義 | ✅ 密度 3 | `src/art/weaponMaps.ts`、`WeaponArt.ts` | 降級用 |

## 4. UI 類（批次 4 已完成，2026-12-16）

> 批次 4 結果：97 檔升 3 倍 WebP（`char168/`，登記 `char168Manifest`）。
> 圖像生成拼版重繪 4 張（母版 `art/source/ui168/gen_*.webp`，切版 `tools/art/make_ui168.py`）：
> evart 事件圖 18、comic 漫畫 30＋cine 序章格 7＋qte 剪影 2（洋紅去背）、stage 章節圖 9、
> 好運姐房間遺留 5 間亮版（kiosk/bath/cctv/cage/back，暗版夜色調衍生）＋主選單主視覺 illus_menu。
> 人物一致：阿凱紅上衣（comic/evart_walk/cine/主選單）、商人兜帽防毒面具大背包、傷者綠帽T＋繃帶腿。
> 衍生（新圖裁切，非舊圖放大）：stagebn 9 與 illus 9 區由新 stage 裁切、illus_outpost 由新主選單圖裁切；
> illus_logo 程式精繪（鉚釘鐵框＋燈籠，透明底）。
> UI 程式繪製升密度：圖示 21 改 3 倍子像素（36×36，`theme.ensureUiTextures`）＋`Painter.renderIcon`
> 材質漸層/緣光/鏡面點；面板/按鈕/血條加漸層、內陰影、光澤、accent 外暈（版面尺寸不動）；
> 載入畫面鏽鐵面板＋漸層分格進度條＋夜色剪影（版面不動）。
> 載入量：core 4.83→4.43 MiB、全部 16.00→14.63 MiB（exploreArt 1.87→1.36、luckyInterior 4.45→3.92；
> stageArt 0.96→1.04 為唯一增加包）。
> 截圖：`~/workspace/projects/last-light-outpost-fullart-shots/ui/`（載入/主選單/選角/圖鑑/序章/防守晝夜/
> 探索/事件卡/好運姐房間/馬克/漫畫/降級）。

| 子類 | 數量 | 現況 | 大小 | 備註 |
|---|---|---|---|---|
| 圖示（資源/職業/狀態） | 21 | ✅ 程式繪製 3 倍子像素（36×36→12×12）＋材質光影 | — | `theme.ts` ICONS＋`Painter.renderIcon` |
| 按鈕／面板／血條／提示 | ✅ 程式繪製材質升級 | `src/ui/theme.ts` 漸層/內陰影/光澤/外暈 | — | 座標尺寸不動 |
| 事件卡插圖 `evart_*` | 18 | ✅ 3 倍 852×258 WebP | — | exploreArt；商人/傷者與 NPC 一致、阿凱紅上衣 |
| QTE 漫畫 `comic_*` | 30 | ✅ 3 倍 384×234 WebP | — | exploreArt；阿凱紅上衣 |
| 章節／選單插圖 `illus_*`（menu/logo/各區） | 12 | ✅ 3 倍 WebP（menu 圖像生成、logo 程式精繪、各區由新 stage 裁切、outpost 由 menu 裁切） | — | illus_menu 首屏 core 包 |
| 大地圖章節圖 `stage_*`＋面板 `stagebn_*` | 18 | ✅ 3 倍 900×600／624×120 WebP（stagebn 由 stage 裁切） | — | stageArt 延遲包 |
| 序章電影格 `cine_pro_*`／`cine_missing` | 7 | ✅ 3 倍 WebP | — | 核心包；阿凱紅上衣 |
| QTE 剪影 `qte_lunge_*` | 2 | ✅ 3 倍 WebP（洋紅去背，透明底） | — | — |
| 載入畫面 | ✅ 程式繪製材質升級 | `src/render/loadingUi.ts` 鏽鐵面板＋漸層條 | — | 版面不動 |
| 插圖/漫畫/事件 fallback | 程式繪製 | `IllustrationArt.ts`、`ComicArt.ts`、`EventArt.ts`、`CinemaArt.ts` | — | 降級用，保留 |
| FX（霧/火光/粒子/彈殼） | 程式繪製 | `src/fx/*`、`FxTextures.ts` | — | 視覺協調檢查即可 |

## 5. 載入量（四批總對照，`npm run audit:hires`）

| 指標 | 起點（批次1前） | 批次2後 | 批次3後 | 批次4後（最終） |
|---|---:|---:|---:|---:|
| core 包下載（hires 模式） | 4.62 MiB | 4.63 | 4.83 | **4.43 MiB** |
| 全部包下載 | 16.96 MiB | 15.71 | 16.00 | **14.63 MiB** |
| 首屏估算（core 圖＋JS） | 6.74 MiB | — | 6.95 | 約 6.55 MiB |

WebP 抵銷 3 倍像素：四批全面升密度後總下載量反而比起點少約 2.33 MiB。
分包最終值：exploreArt 1.36、luckyInterior 3.92、stageArt 1.04、outpostArt 1.04、
akaiWeapons 1.01、lucky 0.57、animal 0.52、siegeArt 0.32、interiorArt 0.25、armoryDisplay 0.18 MiB。
（母版在 `art/source/`，不進遊戲包；`?hires=0` 降級退回 2 倍／1 倍舊素材，1 倍模式下載 5.34 MiB。）

## 6. 未完成／未測彙總（四批）

- 批次2小瑕疵：`barricade_desks`/`barricade_shelves`（批次3）生成後偏雜物堆/鐵皮門形象，與原課桌椅/鐵架略有漂移。
- 批次4衍生密度：illus 9 區與 stagebn 9 為新 stage 圖裁切（來源格約 946px 寬，輸出 1200/624px，
  有效密度約 2.4 倍邏輯尺寸，略低於 3 倍標準）；cine_pro_roof/door 來源格較小，有效密度同樣略低。
  illus 區圖視角由舊版地面視角改為 stage 的俯瞰視角（同地點、構圖帶不同）。
- 批次4小瑕疵：comic_ambush_fail 霧屍也穿紅上衣（與阿凱同色）；qte 剪影偏黑影團塊、細節少；
  bath 房間蹲式馬桶下緣略貼底、水桶變小。
- 未測：真 iPhone 觸控/載入與夜晚可讀性（四批皆然）；影格表邊長皆 ≤4096（audit 僅舊 zombie_basic
  2 倍版 8832 寬為執行期折列打包，既有行為）。
- 驗證（批次4）：`npm run build`、`npm test`（104 測試）全過；`audit:hires` 缺檔 0、孤兒 0；
  1280×720 無頭全場景回歸零 console 錯誤/警告（截圖見 §4）。
