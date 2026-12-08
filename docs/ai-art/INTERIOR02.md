# 室內第 2 批：好運姐篇彩券行（Meta AI，A 畫風）

方向定案見 ART_MASTER §4.3（2026-12-08 使用者選 A）。原圖存專案檔案 `interior-art/batch02/raw/`（不進 git），對話網址在同資料夾 `meta_chats.md`，審圖用 `interior02_batch_contact.jpg`。

## 生成（共 12 張）
- 房間 5 間，各開一個新對話：先出開燈版，再送「Edit this image: exactly the same room, same layout … but the power is out …」得到沒電版，構圖幾乎不動。
- 房間提示詞骨架：`Create an image, wide 16:9: detailed 32-bit pixel art game background, interior of <房間> … strict side-view orthographic, no perspective: the flat back wall fills the frame, a dark ceiling edge at the very top and a thin strip of <地板> at the bottom. Style: thick dark outlines, grimy worn indoor walls with water stains, peeling paint and small cracks, 3-step shading, warm yellow light from <燈> plus cold blue moonlight through one window. <牆上擺設>. Keep the floor … empty, no <會另外畫的互動物件>, no doors, no plants, no people, no text, no letters.`
- 互動物件：一張洋紅底 7 件一排（同一基線），再 Edit 成「打開／通電」狀態。Edit 後物件會挪位、互相碰到，切格改用固定 x 切線（腳本 `OPEN_CUTS`）。

## 下載（Chrome）
Claude in Chrome 的 JS 不能回傳帶 query 的圖網址：改按圖上的「下載」鈕（`[aria-label="下載"]`，每個對話依序是開燈、沒電），存到使用者的下載資料夾，再用資料夾存取把檔案拿進雲端容器。下載前要使用者同意。

## 後處理 `tools/art/ai/build_interior02.py`
- 房間：依牆底線（每張手量）縮到牆高 253px（2 倍 506），切下牆＋14px 地板；畫面寬約 480，房間要 520～600，所以在手挑的素牆段插入「鏡射摺疊」（往回走 n/2 再走回來），亮度與紋理在接點連續、沒有接縫；開燈與沒電用同一張欄位對照表，切換不會跳。限色 64（2 倍）／48（1 倍）。
- 不要讓插入段經過燈、窗、海報：會被複製成兩個。
- 物件：洋紅去背，依 1 倍目標高度縮放（衣櫃 66、櫃檯 40、保險箱 32、電箱 26、收音機 22、月曆 20、開關 9），打開格用同比例、底部置中，限色 32。

## 已知
- 客廳、臥室的插入段是鏡射，近看牆上污漬左右對稱。
- 臥室右側是側牆加窗（輕微透視）。
- 遊戲裡的單軸鏡頭會放大，背景上緣（天花板、吊燈頂）常在畫面外。
