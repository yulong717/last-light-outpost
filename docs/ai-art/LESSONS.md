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
