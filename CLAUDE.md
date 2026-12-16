# CLAUDE.md（給 Claude 的工作守則）

殘光據點：Phaser 3 + TypeScript + Vite 的像素風生存射擊網頁遊戲。玩家說明看 README.md。
仍在開發階段：不考慮舊存檔相容，資料結構可以直接改。

## 開工順序（省 token）

1. 先讀這份檔案，再依下方地圖**只開跟任務有關的檔案**。
2. **大於 30KB 的檔案不要整檔讀**：先 `grep -n` 找到函式或關鍵字，再讀那附近的行數。
3. docs 只讀跟任務對應的那一份，不要一次讀好幾份。
4. 不要把自己產出的截圖或 GIF 再讀回來檢查，除非任務本身就是審圖。

## 專案地圖

| 位置 | 內容 |
|---|---|
| `src/main.ts` | 遊戲設定與所有場景註冊 |
| `src/config.ts` | 畫面尺寸等全域常數 |
| `src/scenes/` | 各畫面：`DefenseScene` 夜晚防守（細節在 `scenes/defense/`：`flow` 流程、`field` 戰場、`update` 每格更新與結算、`view` 畫面回饋）、`UIScene` 戰鬥 HUD、`BuildUIScene` 白天布置、`ExploreMapScene` 大地圖、`ExploreFieldScene` 探索關卡（細節在 `scenes/exploreField/`：`setup` 布置、`stealth` 潛行、`hud`、`update` 每格更新與結算）、`InteriorScene` 好運姐篇室內關卡（房間地圖，房間本身在 `exploreField/room.ts`；第三～五章資料在 `data/interiorChapters.ts`）、`AssaultScene` 馬克篇進攻骨架（段落資料在 `data/assault.ts`）、`ExpeditionScene` 搜刮、`SiegeScene` 圍困救援、`Qte/Lock/WiringScene` 探索小遊戲、`ComicScene` 漫畫演出、`Prologue/HeroSelect/Menu/Armory/Bestiary/GameOver` |
| `src/entities/` | `Player`、`Zombie`（行為在 `zombieAI`、受傷與身體狀態在 `zombieBody`、參數在 `zombieTuning`）、`Companion`、`Barricade`、`Building`、`WeaponRig`（手持武器骨架） |
| `src/systems/` | 戰鬥與流程系統：`MeleeSystem`、`WeaponSystem`、`WaveSpawner`、`ZombieFactory`、`CompanionSystem`、`Tutorial`、`GameEvents`（事件匯流排）… |
| `src/data/` | 純資料表：武器、霧屍、波次、路線 `route`、探索事件 `explore`、劇情、隊員生成 `crew*` |
| `src/state/` | `GameState`（存檔與全域狀態）、操作設定 |
| `src/art/` | 程式繪圖與貼圖組合：`ZombieComposer`、`ZombieGore`、`crewPaint`、`PropArt`、`EventArt`… |
| `src/render/` | 128 高解析度貼圖：`HiResAssets`、`hiresManifest`、`RenderScale` |
| `src/scenery/` | 場景與地形：`SceneryBuilder`（總入口與天空遠景地面；建築正面在 `sceneryFacades`／`facadePainters`、室內在 `sceneryInterior`、共用工具在 `sceneryCommon`）、`PropSystem`、`FacadeModules`、`Terrain` |
| `src/fx/` `src/feel/` | 特效、霧、鏡頭震動、準星、手感參數 |
| `src/audio/` | 程式生成音效與音樂 |
| `src/comic/` | 漫畫分格演出 |
| `src/explore/` | 探索光照 `LightField`、搜刮與補給 |
| `public/assets/sprites/` | 正式貼圖（`hires/` 是 128 版） |
| `tools/` | 美術後處理與高解析度貼圖腳本（Python／Node） |
| `art/` | 美術原始檔與 AI 生成輸出 |

### 大檔（只讀相關段落）

`art/crewPaint.ts` 44KB、`data/explore.ts` 43KB、`scenes/SiegeScene.ts` 43KB、`art/ZombieComposer.ts` 40KB、`art/PropArt.ts`、`art/EventArt.ts`、`systems/MeleeSystem.ts`、`data/scenery.ts`、`data/weapons.ts`、`scenes/UIScene.ts`、`audio/SfxBank.ts`（皆 30KB 以上）

場景類別拆分慣例：類別本體只留欄位、`create` 與小方法，大段邏輯放在同名子資料夾的模組裡，寫成 `function foo(self: XxxScene, ...)`，類別內用 `foo(this, ...)` 呼叫。新增邏輯時沿用這個做法，不要再把單檔養到 60KB 以上。

疊加場景的畫面順序：場景畫在誰上面，取決於 `main.ts` 場景清單的順序，`scene.launch` 不會改變它。從一個場景疊開另一個場景（小遊戲 `Lock`／`Wiring`／`Qte`、`Comic` 等）時，`launch` 後一定要接 `this.scene.bringToTop(key)`，否則清單排在前面的場景會被暫停中的底層場景整個蓋住，只聽得到聲音（好運姐室內撬鎖踩過，PR 108）。新增疊加場景或新的開啟入口時都要檢查這點。

### 文件索引（`docs/`）

| 主題 | 文件 |
|---|---|
| 整體設計 | `GAME_DESIGN.md`、`PROGRESSION.md`、`CAMPAIGNS.md`（三位主角各自的大關）、`TODO.md`（未完成事項集中清單） |
| 路線與大地圖 | `ROUTE.md` |
| 探索 | `EXPLORATION.md`、`INTERIOR.md`（好運姐篇室內關卡） |
| 防守與霧 | `DEFENSE_EVENTS.md`、`DEFENSE_FOG.md`、`SCENERY.md` |
| 霧屍 | `ZOMBIES.md` |
| 武器與近戰手感 | `WEAPONS.md`、`HIT_FEEL.md` |
| 主角、序章、教學 | `HEROES.md`、`PROLOGUE.md`、`TUTORIAL.md` |
| 介面與操作 | `UI_THEME.md`、`TOUCH_CONTROLS.md` |
| 漫畫演出 | `COMIC_CINEMATICS.md` |
| 音效 | `AUDIO.md` |
| 美術 | `ART_MASTER.md`（總企劃，先看這份）、`ART_STYLE_SPEC.md`、`ART_PIPELINE.md`、`AI_ART_PIPELINE.md`、`ai-art/`（各批交接與 `LESSONS.md`） |

## 驗證分級

| 改動類型 | 驗證 |
|---|---|
| 純邏輯、數值、資料、文件 | 只跑 `npm run typecheck`（需要時 `npm run build`） |
| 畫面、介面 | 加上最多 2 張截圖，不做前後對照組圖 |
| 手感、動畫 | 才錄 GIF，一個就好 |
| 美術審圖 | 做一張 contact sheet 給使用者看 |

開發伺服器：`npm run dev`（http://localhost:5173）。開發模式下 `window.__game`、`window.__state` 可用來在瀏覽器直接跳場景或改狀態，不必從頭玩到目標畫面。

## 執行緒與分支規範

- 一條執行緒只做一個可驗收目標、一個 PR，合併後就結束。
- 回覆超過約 10 則或開超過 2 天，就把進度寫成交接摘要（放進對應 docs），換新執行緒接手。
- 同時進行的執行緒不要改同一批檔案；會衝突的工作依序做。
- 開工前先從最新的 `main` 開分支，PR 開出後若 `main` 有更新，優先 rebase 或合併 `main` 再解衝突，不要累積多個 PR 一起合。
- 美術先在短執行緒用探索矩陣把方向定案、寫進 `ART_MASTER.md`，再開量產執行緒；每一批一條執行緒。
