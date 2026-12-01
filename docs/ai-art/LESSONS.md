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
