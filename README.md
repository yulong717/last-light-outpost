# 殘光據點 Last Light Outpost

像素風橫向生存射擊網頁遊戲：白天探索搜刮、夜晚守住據點、主動進攻霧巢。
技術：Phaser 3 + TypeScript + Vite。電腦優先，同時支援手機觸控與橫向畫面。

## 開始

```bash
npm install
npm run dev      # 開發伺服器 http://localhost:5173（同網路的手機可用電腦 IP 連線測試）
npm run build    # 型別檢查 + 打包到 dist/
```

## 操作

| | 電腦 | 手機 |
| --- | --- | --- |
| 移動（上下左右） | WASD 或方向鍵 | 左下角虛擬搖桿 |
| 瞄準射擊 | 滑鼠瞄準、左鍵射擊 | 點住畫面瞄準射擊（自動瞄準開著時：點一下鎖定最近的霧屍，按住拖曳改手動） |
| 面向 | 跟著滑鼠 | 沒攻擊時跟著搖桿；攻擊中鎖住面向，往反方向推搖桿＝倒退打 |
| 場景互動（封門、斷電…） | F 或點東西 | 靠近時點東西頭上的圖示（或點東西本身） |
| 換彈 | R | 右下「換彈」 |
| 換槍 | 1／2 或 Q | 右下「換槍」 |
| 暫停（完整資訊） | Esc 或 Tab | 右上 ❚❚ |
| 靜音 | M | 暫停畫面 |
| 自動瞄準（手機） | — | 主選單右下或暫停畫面切換，預設關 |

## 目前進度（阿凱篇主線六章 + 好運姐篇序章～第五章 + 馬克篇進攻骨架）

- **開局**：標題畫面選篇章（阿凱篇／好運姐篇／馬克篇，見 [docs/CAMPAIGNS.md](docs/CAMPAIGNS.md)）；有存檔時顯示「繼續遊戲」（依存檔落點回到對應場景）與「開新遊戲」（覆蓋前先確認）。存檔在 localStorage。
- **載入**：資產分包延遲載入（核心包先進標題，章節資產進章前再載，`src/render/assetPacks.ts`）；128 高解析貼圖預設開啟（`?hires=0` 退回 64 版）。
- **難度**：第一夜是手調教學夜；之後整夜威脅預算依天數平滑成長（每天 +20%）、乘隊伍人數倍率與據點倍率抵銷，試算 `node tools/balance/night-curve.mjs`。

- **視覺**：三位主角各有自己的形象（棒球隊阿凱、特種兵馬克、豹紋好運姐）；序章與每章開場有像素插圖；主選單夜景、俯視像素城市地圖、槍械立體陰影與軍械庫展示架、入夜後畫面壓暗偏藍。見 [docs/ART_PIPELINE.md](docs/ART_PIPELINE.md)
- **序章（第一夜）**：開始遊戲直接是阿凱，不選角、不選據點。阿凱在學校頂樓睡過頭，醒來一層一層往下逃：
  頂樓學揮棒 → 4F 學掙脫與衝刺 → 3F 潛行暗殺 → 2F 封門 → 1F 撐到校門打開。逃出去後直接出發探索。見 [docs/PROLOGUE.md](docs/PROLOGUE.md)
- **三位主角**：阿凱篇開局只有阿凱（衝刺、閃身步）；好運姐篇是同一夜在夜市的獨立大關（單人室內潛行，序章～第五章全開放：彩券行、地下賭場、角頭神明廳、百貨大樓、捷運站，結尾與阿凱、馬克三人會合）。馬克篇（進攻模式）已開放骨架版一關三段：帶兩名隊員推進街區、清剿霧巢（G 小隊指令、C 戰術擊倒）；完整章節（霧反撲、天黑撤退、火力支援）未做，見 [docs/TODO.md](docs/TODO.md)。
  霧屍近身會**抓住**主角大幅減速；槍械多了**制動性**（擊退／硬直，和穿透相反）。見 [docs/HEROES.md](docs/HEROES.md)
- **開局與主線**：新遊戲只有主角一人。主線帶你依序找到夥伴（阿哲、林醫師、老周）、
  關鍵槍械與新區域；軍械庫改成完成章節後進貨；單人時夜晚強度自動降低。見 [docs/PROGRESSION.md](docs/PROGRESSION.md)

- 640×360 像素解析度（720p 2 倍、1080p 3 倍），FIT 等比縮放，手機直向時提示轉橫向
- 像素角色（PixelLab）＋程式化動畫與特效，流程與免費工具見 [docs/ART_PIPELINE.md](docs/ART_PIPELINE.md)
- 2.5D 帶狀戰場：主角與霧屍都能前後左右移動，依腳底 y 排序前後；戰場寬 1280，鏡頭跟著主角捲動
- 霧屍會沿著路障散開；主角翻出路障外、靠太近時會被追擊（主角有獨立血量）
- 夜晚防守：近戰連段＋多種槍械、爆頭判定、穿透、擊退；13 種霧屍（平民／慢跑者／狂奔屍／腫脹／職業霧屍／屍犬／屍鴉／屍熊，含體型與變異）；路障與據點耐久；波次依天數 3–6 波、含屍潮
- 音效與音樂全部程式生成（無授權問題）：每把槍不同槍聲、換彈、彈殼、腳步、霧屍、路障、心跳、動態配樂、夜風蟲鳴；左右聲道、音量設定、M 靜音，見 [docs/AUDIO.md](docs/AUDIO.md)
- 輸入抽象層（`src/input/InputManager.ts`），鍵鼠與觸控共用遊戲邏輯
- 數值全部在 `src/data/`
- 手感：開槍鏡頭後頓與 trauma 震動、連射／移動散射（準星會張開）、命中 ✕ 確認、槍口閃光照亮；
  移動有加減速、倒退走較慢、腳步揚塵；受擊閃白轉紅、擊退、無敵閃爍、紅邊與低血量心跳、手機／手把震動。
  數值在 `src/feel/FeelConfig.ts`（全域）與 `src/data/weapons.ts`（每把槍）
- 遊戲事件匯流排 `src/systems/GameEvents.ts`：`player:shoot`、`enemy:hit`、`player:hurt`、`player:step` 等，
  音效、NPC 等系統用 `GameEvents.of(scene).on(...)` 訂閱，不必改玩法程式

### 探索：插圖事件卡與單軸街道

- 每個探索事件都有一格像素插圖（上鎖的鐵櫃、公車頂上的人、營火旁的拾荒者…），選項與戰利品改成圖示
- 站與站之間可以「沿街前進」：只能左右移動的橫向捲軸街道，邊打霧屍邊搜刮，走到路牌才翻開事件；也能「抄近路」直接看事件
- 部分事件（近戰清門口、屍潮來襲）也改成單軸。見 [docs/EXPLORATION.md](docs/EXPLORATION.md)

### 職業掉落與拯救倖存者（夜晚）

- 警察、士兵、護理師、工地、消防員、囚犯、慢跑者霧屍倒下時有機率掉出生前的裝備（彈藥、醫療、路障材料、稀有武器），要走過去撿
- 第 2 夜起隨機出現倖存者逃向據點：掩護成功就加入隊伍，被咬死會屍變成對應職業的霧屍。見 [docs/DEFENSE_EVENTS.md](docs/DEFENSE_EVENTS.md)

### 據點布置（白天）

一天的流程：白天布置 → 按「開始夜晚」（或 Enter）→ 夜晚防守 → 撐過就自動回到路線圖開始下一天，建築、路障耐久、廢料都保留。

- 戰場上有 10 個固定槽位：路障後方 2 座高台（砲塔／照明燈），前方三排地面點（沙包牆／尖刺陷阱／照明燈）
- 點槽位跳出面板：空槽位選建築；已蓋的可升級（最高 Lv3）、修理、拆除（退投入的 80%；換據點同比例，路障等級歸零）
- 點主路障可強化（300 → 460 → 660，強化費 25／45）與修理；點左側外牆可修理據點耐久
- 沙包牆擋住同一排的霧屍，牠們會停下來拆；陷阱刺傷＋減速（耐久依刺中隻數扣）；照明燈讓光圈內的霧屍變慢（減速疊加遞減、下限 ×0.30）；砲塔自動射擊前方
- 廢料：開局 80，擊殺掉落同夜遞減（前 30 隻全額、31–60 隻半額、61 隻後四分之一）；守夜獎勵 10＋路障完整度×30；砲塔／照明燈每晚維護費；每天白天固定 +10。試算 `node tools/balance/economy-dominance.mjs`
- 槽位、數值都在 `src/data/buildings.ts`；邏輯在 `src/build/`（Outpost、BuildMode）與 `src/scenes/BuildUIScene.ts`

### 場景與互動道具

六個探索區域各有室內／室外場景，事件寫到的東西會出現在畫面上（停車場、公車、倉庫、鐵櫃…）；
油桶會爆炸連鎖、汽車會響警報引怪、木箱打爛掉物資、燈能射掉、電箱斷電、門能封住、掩體擋路。
守城據點隨路線推進更換（街口、加油站、孤島小店、爛尾樓工地、巷口透天厝等，含雙面／多樓層據點），不是開局選。詳見 [docs/SCENERY.md](docs/SCENERY.md)。

## 資料夾

```
src/
  scenes/    Boot, Menu（選篇章／繼續遊戲）, Defense（細節在 scenes/defense/）, UI(HUD),
             BuildUI（白天布置）, ExploreMap/ExploreField（探索）, Interior（好運姐篇室內）,
             Expedition, Siege, Qte/Lock/Wiring（小遊戲）, Comic, Pause, GameOver…
  build/     Outpost（建築與修理）, BuildMode（槽位點選）
  entities/  Player, Zombie, Companion, WeaponRig（手持武器骨架）, Barricade, Building
  systems/   WeaponSystem, MeleeSystem, WaveSpawner, CompanionSystem, GameEvents（事件匯流排）
  art/       程式繪圖與貼圖合成（ZombieComposer, crewPaint, CrewArt…）
  render/    128 高解析貼圖、資產分包載入
  scenery/   場景與地形、互動道具
  feel/      手感：CameraFeel, Crosshair, ScreenFeedback, Haptics, FeelConfig
  input/     InputManager
  audio/     AudioManager（程式生成音效與音樂）、AudioBridge（事件→聲音）
  state/     GameState（含 localStorage 存檔與繼續遊戲落點）
  data/      weapons, zombies, waves, buildings, route, explore, story, crew*…
public/assets/sprites/  正式貼圖（hires/ 是 128 版）
tools/       美術後處理（art/，含色數檢查 check_palette.py）、平衡試算（balance/）
docs/        設計文件（索引見 CLAUDE.md）；未完成事項集中在 docs/TODO.md
```

## 部署

推到 `main` 後，GitHub Actions 會自動部署到 GitHub Pages。
第一次需要到 repo 的 Settings → Pages，把 Source 設為「GitHub Actions」。
