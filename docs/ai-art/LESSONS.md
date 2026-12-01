# 學到的事（每做完一個動作追加 1～3 行，下一次直接套用）

格式：`日期｜動作｜學到什麼（提示詞／參數／錯誤怎麼修）`

- 2026-11-30｜霧屍底圖｜Meta 提示詞寫明三區分色（pale grey-green skin clearly lighter and greener than the clothes, off-white torn t-shirt, blue denim jeans）才能讓分區規則正常；分區門檻改成 s 0.12。
- 2026-11-30｜阿凱受擊｜H3 影片從後仰回站只花 2–3 幀，而且常畫出打人的物件；改用 H3 Image 兩張靜態（頭甩、上身後仰）排 A／B／A。
- 2026-11-30｜揮擊／劈砍｜真正在半空的幀 H3 會加白色刀光弧；選沒有弧的 seed，命中格挑影片進度約 0.5（劈砍 0.6）。
- 2026-11-30｜空手握法｜提示詞要寫 `EMPTY clenched fists, holding nothing, no weapon, no stick`，否則 H3 會補一根棍子。
- 2026-11-30｜握點角度｜前臂主軸在高舉過頭時會選錯端點，要手寫；收招格角度讓武器下垂（50–80°）。
- 2026-11-30｜無手臂身體｜H3 Image 寫 `WITHOUT ARMS … sleeves end in clean closed rounded stumps` 一次就成功（4/4 seed 可用）。影片也要寫 `NO ARMS … no arms appear at any time`。
- 2026-11-30｜run_action 評分｜trail 不要拿原始關鍵姿勢比（好讀後處理會讓襯衫變亮而誤判），改用「最亮格 / 中位數格」。
- 2026-11-30｜縮圖｜Meta 原圖縮到 60px 會吃掉眼睛：用 dark_preserving_resize；阿凱 (70, 0.28)、霧屍 (60, 0.40)。
- 2026-11-30｜去背｜被手臂包住的洋紅不和邊框相連，要另外把純洋紅（r>190、b>170、g<80）一律去掉。
- 2026-12-01｜備戰待機／一般走路｜影片已存在時 run_action 一次通過（ready_idle s1 0.62、walk s3 3.89），不用看圖。
- 2026-12-01｜備戰走路｜4 個 seed 全部 gait 失敗：備戰姿勢下 H3 兩步一大一小（第 0／4 格差 7–10）。這是影片本身的問題，挑格救不回來；差 ≤8 就先收下，要修就在提示詞加「both steps exactly the same length」重生影片。
- 2026-12-01｜remaster 批次｜run／hit／death／swing／stab／chop 一行指令各 1 秒、腳底全在 62；遊戲端手調角度先寫進暫存 grip json 再傳給 remaster，輸出 json 和檢查圖就會用調過的角度（記在 `_notes.game_tuned`）。
- 2026-12-01｜霧屍分區｜遊戲 classify 的上衣門檻是 s<0.07（不是文件寫的 0.12）：舊調色盤的米白上衣會被算成 other。改用 `readable(profile="zombie")` 固定調色盤（皮膚／上衣／褲子各 3 階，全部落在遊戲規則內），髒污小塊併回衣服。
- 2026-12-01｜霧屍 26 格｜姿勢類（撲咬、受擊、擊飛、落地、平躺）一律 stills（3 seed），死亡／爬起用影片、首尾 key 直接給 png（walk0、downpick）；一般霧屍一次全過，H3 Image 每張約 15 秒、影片約 35 秒。
- 2026-12-01｜巨屍｜拿一般霧屍的姿勢當 layout，H3 會照 layout 的身材畫成普通人：layout 先放大 1.1 再 `fatten` 外擴 2–3 px，提示詞加「far bulkier than a normal man…」；死亡影片提示詞也要寫巨屍身材，否則中段變瘦。
- 2026-12-01｜巨屍｜皮膚亮部 s 只有 0.05–0.1，要用色相（80–165）判成皮膚；死亡影片中段 H3 會把皮膚洗白（遮罩變上衣），4 個 seed 都一樣，且站→躺之間只有 1 格，先收下。走路 4 seed 步幅都小（gait 未過）。
- 2026-12-01｜巨屍死亡修正｜改成 3 張靜態（中彈後仰、膝軟、像樹一樣 45° 往後倒；倒的 layout＝一般霧屍死亡第 11 格 fatten）＋「45° → 平躺」影片取 6 格，9 格裡有倒下過程。影片洗白的手臂用 `clamp_shirt`：上衣只准在走路第 0 格上衣位置（平移對位、外擴 2 px）內，其他上衣色改同階皮膚色。
- 2026-12-01｜巨屍走路重跑｜沿用原 key png、影片提示詞加「longer heavy strides … both steps exactly the same length」，步幅明顯變大（gait 仍未過，總分 33.5→31.8）；sheet 自動挑 fails 少、總分低的那一版。
- 2026-12-01｜靜態物件（第 3 批）｜`tools/art/ai/build_props.py gen A → gen B → cands → build`：Meta 設定圖去背縮放；沒有的用 H3 Image（Picture 1/2＝F2、F3 補成同比例洋紅底當風格圖），每張 15–40 秒，2 seed 一次看完 `_candidates_x3.png`（遊戲尺寸）就能挑。損壞版用「Redraw the object from Picture 1 … same size, position … but …」，且沿用完好格的縮放比例（same_scale），大小才一致。
- 2026-12-01｜物件縮圖｜長寬比差 <18% 直接拉伸填滿格子，否則等比、底部對齊；Meta 車子下方有一條地面線，要在裁切框排除。高路燈（52×202）先依寬度縮，再重複一列乾淨的燈桿（高度 40% 處）補到 202；燈亮用程式把燈罩亮色改暖黃，並把暖黃加進調色盤以免被 k-means 吃掉。
- 2026-12-01｜近戰武器本體｜E4 只裁主體那一條（排除垂下的布條），用「只取亮色」縮到本體尺寸、覆蓋率 ≥0.4 當形狀，再往外加 1 px 外框（4 鄰）；握把點＝長度比例（刀 0.30、球棒 0.14、開山刀 0.16、斧 0.18、武士刀 0.15）。
- 2026-12-01｜車輛換色（第 4 批）｜紅／藍／綠／計程車／警車直接從 prop_car_white 換色：車身＝s<0.16 且 v≥0.30 的灰，用 HSV 換色相、保留明度；輪胎要用圓形遮罩（輪心 (38,37)、(125,37) r13）排除，否則輪圈一起變色。車頂燈沒空間：刪掉車門下方 3 列均勻列，整台下移 3 列再畫燈。
- 2026-12-01｜燒毀車輛｜H3「Redraw … completely burnt out」2 個 seed 常有一個幾乎沒燒；自動挑「去背後不透明像素平均亮度最低」的 seed 就對（機車／救護車／卡車／公車 4/4 都挑到 s2）。燒毀版必須從同一個完好 seed 改，完好版固定用 base seed。
- 2026-12-01｜背景層｜Meta 無縫圖（G1 天空、G3 地面）整段週期一起縮（左右各補 1/8 再裁）就仍可平鋪；遠景天際線用 lum<150 去背、每欄只留連到底部的部分。H3 中景（洋紅底）用「最佳切點＋32–40 px 交叉淡化」做成 512 平鋪；寬要 ≥ 512＋淡化寬。
- 2026-12-01｜店面｜H3 會自己畫一塊空白招牌但位置不固定：縮到 206 高後找「亮且平（中間 60% 欄平均>80、標準差≤6）」最長的連續列，再分段線性重排列，讓招牌剛好落在第 101–125 列，然後依亮度染招牌色。店面圖整面不透明會擋住天空／遠景／中景，所以程式每段約 12% 機率留倒塌空地。
- 2026-12-01｜招牌模組｜招牌底板 24 px 高、要染色又要有固定框，AI 縮圖做不乾淨：改用 `tools/art/ai/build_signs.py` 程式畫（Meta 風格表只當參考）。每張 2×2 格＝上排框（不染色）／下排灰階面（setTint 染色），左亮右熄燈或破損；遊戲先畫面再疊框，字和圖示另外疊。
- 2026-12-01｜招牌夜景｜招牌在 depth -68，入夜的乘法壓暗（depth 55）會把燈箱一起壓暗：亮著的燈箱面再疊一份 ADD、depth 56、白天 alpha 0，入夜 tween 到 0.45（`SceneryResult.neon`），字仍讀得清楚。
- 2026-12-01｜截圖｜內建瀏覽器面板隱藏時 Phaser 不跑；改用 Chrome 分頁＋`renderer.snapshot` POST 到本機小伺服器存檔。`DefenseScene` 要先設 `story.introSeen=99`、`tutorialDone=true` 才不會播序章。
- 2026-12-01｜隊員 18 人（無手臂底圖）｜版型＝ready_idle 第 0 格用 H3「WITHOUT ARMS」重畫一次（4/4 可用），18 人都以它當 Picture 1、舊 Q 版底圖擦掉手臂和槍當 Picture 2（只取服裝配色），每人 2 seed、約 30 秒一張。提示詞要寫「natural warm skin tone, never grey」，否則約 1/4 會畫成霧屍灰膚（評分加「頭部暖色膚色 ≥12 px」抓）。肌肉男要寫「no biceps, small rounded stumps」才不畫上臂。
- 2026-12-01｜隊員部位遮罩｜頭部用位置分（臉前下半的暖色＝皮膚、其餘＝頭髮／帽子），身體依腰線（下巴＋2＋0.28 身高）分上衣褲子，長大衣與大肚子才改用顏色在哪段常見來分；棕髮和膚色同色相，膚色要取「臉那塊比頭頂後腦常見」的暖色。龐克粉紅髮 H3 4 個 seed 都畫棕色，改程式依明暗染。
- 2026-12-01｜截圖｜headless Chrome＋CDP（--remote-debugging-port）也行：等 Boot 場景結束才 start('Defense')（否則整個畫面是 __MISSING 綠框），用 renderer.snapshot 取圖；vite 用自己的 cacheDir，別跟主 checkout 共用 node_modules/.vite。
