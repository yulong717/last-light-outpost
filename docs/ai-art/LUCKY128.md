# 好運姐 128 造型（第 1 批：造型定案）

## 定案（2026-12-08，使用者選 A1）

![](../../art/lucky/lucky_ref_128.png)

- 約 40 歲夜市彩券行老闆娘：酒紅大波浪長髮、短版豹紋飛行夾克（黑羅紋領口袖口）、黑背心、黑窄管褲＋黑皮帶、白球鞋；金圈耳環、金項鍊、紅唇、自信的笑。
- 配色：Meta 原圖偏亮偏光滑，後處理降彩度 18%、暗部往藍灰拉，才跟阿凱站在一起不突兀。
- 尺寸：128×128 影格、腳底第 126 列、身高約 116 素材 px（阿凱 122）。
- 定案參考圖：`art/lucky/lucky_ref_128.png`（`tools/art/ai/build_lucky_ref.py` 產生）。之後所有動作生成都拿這張當 Picture 1。

## 探索矩陣（Meta AI，2 次生成共 16 款）

素材在專案檔案 `game/lucky-128/`：`lucky_matrix_contact.png`（遊戲大小 ×2，附阿凱對照）、`meta_matrix_A.png`、`meta_matrix_B.png`。

- 生成時把阿凱 128 待機圖放大貼在洋紅底上當附圖（Meta 的 + 上傳），畫風、頭身比會跟著靠近。
- 矩陣 A 提示詞：16:9、4 欄 × 3 列（Meta 只畫了 2 列）。列＝髮型（長大波浪／高髮髻／短捲鮑伯），欄＝穿搭（短版豹紋夾克＋黑褲白鞋／豹紋毛大衣＋黑短洋裝＋短靴／黑皮衣＋豹紋襯衫＋牛仔褲／豹紋運動外套＋內搭褲＋紅拖鞋＋腰包）。
- 矩陣 B：同一對話，要求「grittier and more muted, cool blue-grey shadows, worn and dusty」；第 1 列短捲鮑伯 × 4 套，第 2 列 4 種混搭。B 的明暗較像阿凱，但臉偏年輕、偏憂鬱。

## 動作（第 2 步：Meta 逐格，2026-12-08 使用者選）

| 動作 | 檔案（`art/lucky/`） | 格數 | 來源 |
| --- | --- | --- | --- |
| 待機 | `lucky_idle.png` | 4 | 受擊圖第 1 格站姿＋程式呼吸（上半身抬 0/1/2/1 px） |
| 走路 | `lucky_walk.png` | 4 | Meta 4 個關鍵格（接觸／經過 × 左右腳） |
| 蹲走 | `lucky_crouch_walk.png` | 4 | Meta 4 格 |
| 受擊 | `lucky_hit.png` | 3 | Meta：被打後仰→恢復→站好 |
| 倒下 | `lucky_death.png` | 4 | Meta：踉蹌→後倒（第 2 格 Meta 畫反方向，鏡像修正）→坐地→躺平 |

全部 128×128、腳底第 126 列（索引 125，和新風格阿凱同一基準）。總覽：專案檔案 `game/lucky-128/lucky_actions_contact.png`、`lucky_walk_preview.gif`。

做法：
1. 新對話先附 A1 原圖（在頁面疊一層只露出 A1 的全螢幕圖、截圖後用上傳），之後同一對話都說「Same woman, same outfit with white sneakers」。
2. **每一格分別寫腿、手的位置**（例：「Frame 2 (passing): right foot flat directly under her body, left knee bent and lifted…」），並強調「WHITE SNEAKERS in every frame」；這樣姿勢分得開、鞋子不會亂跳。一次 8 格只寫「walk cycle」就會每格都一樣。
3. 後處理 `tools/art/ai/lucky/frames.py <資料夾> <名稱> [高度]`：4 塊截圖拼回原圖→去洋紅→每個連通塊一格→同一張圖共用縮放（最高那格＝116，蹲走＝84）→降彩度、暗部偏藍灰→共用 40 色→1 px 外框；水平對齊用頭與上身（上 45%）重心。`compose.py` 排成動作表（倒地格改用外框中心、鏡像修正）。

Meta 每張圖的人物大小不一樣，不能沿用上一張的縮放比例，要用每張裡的站姿格當基準。

## 接進遊戲（2026-12-08）

- 匯出：`python tools/art/ai/lucky/export_game.py` → `public/assets/sprites/hires/lucky_*.png`（128，預設）＋`public/assets/sprites/lucky/lucky_*.png`（64 備用，`?hires=0`）。
- 載入與動畫：`src/art/LuckyArt.ts`（`loadLuckySheets`、`createLuckyAnims`，BootScene 各呼叫一行）；128 版列在 `HiResAssets.ts` 的 `SHEETS`。
- `Player`：好運姐用 `lucky_idle`／`lucky_walk`／`lucky_crouch_walk`／`lucky_hit`／`lucky_death`，origin 63/64，不疊程式顛簸、傾斜、呼吸、體型縮放。
  - **蹲走**：潛入中還沒被發現（`ExploreField` 的 `stealth` 模式、`!alerted`）就蹲，開槍或揮刀時站起來；蹲著不動停在蹲走第 2 格。蹲下和受擊時 `holstered`，WeaponRig 不畫手臂與槍。
- 選角卡、劇情登場格：`ensureHeroTexture('lucky')` 改用待機第 1 格裁成的 `hero_lucky_new`；舊的程式上色版只在素材缺的時候退回。

## 第 3 步：躲櫃、刀背刺、開槍（2026-12-08）

| 動作 | 檔案（`art/lucky/`） | 格數 | 內容 |
| --- | --- | --- | --- |
| 躲進櫃子 | `lucky_hide.png` | 4 | 伸手開門→抬腳跨進去（轉背面）→彎身鑽進去→縮成一團；走出來倒著播 |
| 刀背刺 | `lucky_stab.png` | 4 | 壓低靠近→高舉（反手握刀）→弓步刺下→收刀站好 |
| 開槍 | `lucky_gun.png` | 4 | 瞄準→後座上揚→換彈 ×2（槍口朝上、左手塞子彈） |
| 持槍走 | `lucky_gun_walk.png` | 4 | 手臂伸直不動，只有腿走（接觸／經過 × 左右腳） |

- 出圖：同一個 Meta 對話（上一批的走路對話）接著寫「Same woman, same outfit with WHITE SNEAKERS…」，每格寫手腳位置，3 次生成。原圖在專案檔案 `lucky-128/meta_hide.jpg`、`meta_stab.jpg`、`meta_gun.jpg`，總覽 `lucky_actions2_contact.png`、遊戲內 `lucky_actions2_ingame.png`。
- 取圖：在頁面 fetch 原圖、去洋紅後疊一層全螢幕圖，用 Chrome 擴充的截圖（scale 1、save_to_disk）存回容器，人物約 650 px 高，縮到 116 綽綽有餘。
- 後處理：`tools/art/ai/lucky/frames_full.py <資料夾> <基準格>`（一張完整截圖，不用 4 塊拼；縮放以「站姿格＝116」為準，舉刀、舉手的格可以比較高；同一張兩列大小不同時每列各給基準，例如 `0,4@113`）→ `compose_actions.py <工作資料夾>` 排成動作表，並量槍口位置寫 `art/lucky/lucky_gun.json` → `export_game.py` 匯出。
- 遊戲（`Player` + `LuckyArt`）：
  - **持槍**：站著、手上有槍時一律用持槍格（站著＝瞄準格、走路＝持槍走、剛開槍停後座格 0.12 秒、換彈兩格輪流）。`Player.syncGun(rig, armed)` 每格把 WeaponRig 的後座／換彈狀態交給影格，並設 `rig.framed`＝影格槍口（`LUCKY_MUZZLE`）：WeaponRig 不畫手臂和槍，子彈、火光從影格槍口出來。原本影格裡多出來的垂手、程式畫的手臂和槍都沒了。
  - **刀**：近戰每個階段都用刀背刺的格（起手 0→1、出手 2、收招 2→3；備戰站著＝第 4 格、備戰走路＝一般走路），WeaponRig 不畫刀。潛行暗殺（`takedown`）播一輪刀背刺。
  - **躲櫃**：`room.ts` 的躲藏改呼叫 `player.setHidden()`：好運姐播鑽進去的 4 格，播完停在縮起來那格、變淡；出來倒著播。其他主角只變淡。`holstered` 包含躲著，WeaponRig 不會再被每格的 `setVisible` 叫出來。

## 還沒做

- 換彈格是 Meta 畫的「槍口朝上＋塞子彈」，轉輪沒有真的甩出來；之後要更細可以單獨重出換彈 4 格。
- 蹲著拿槍、躲在櫃子裡往外看（偷看）沒有專屬格。
