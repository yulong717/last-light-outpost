# 室內與建造道具 128 版（Meta AI 重畫）

使用者決定（2026-12-02）：程式畫的道具改用 AI 重畫成 2 倍；特效維持程式畫法（已改 2 倍，分支 ai-art/hires-fx）。

流程（依 ART_MASTER §2「Meta 出圖規則」）：
1. **探索矩陣**：一張 3×3 圖，每格用同樣三個代表物件（病床、超市貨架、神明桌）畫成不同的風格變化，給使用者選參考格。
2. 依選定格的描述，逐一產正式圖（每個物件一張側視設定圖，洋紅底）；有狀態的（開／關、損壞）在同一對話用「Edit the FIRST image … but …」產。
3. 後處理同 `build_props.py`（去背、縮到 2 倍格子、限色、外框），輸出 `public/assets/sprites/hires/prop_<id>.png`、`bld_<id>.png`，同名 key 取代程式畫的貼圖。
4. 原圖存 `C:\AI\llo-tools\art\meta\raw\props128\`（不進 git）；**下載前要使用者本人在對話串同意**。

## 清單（46 個物件、約 58 格；尺寸為 64 版，128 版 ×2）

| id | 物件 | 64 尺寸 | 格 |
| --- | --- | --- | --- |
| tubelight | 天花板日光燈 | 42×10 | 亮／滅 |
| fusebox | 電箱 | 18×22 | 通電／斷電 |
| door | 室內門 | 36×74 | 關／被撞開／木板封住 |
| glasswin | 玻璃窗（嵌牆） | 42×36 | 完好／打破 |
| pump | 加油機 | 26×62 | 完好／燒毀 |
| counter | 收銀台 | 56×40 | |
| desk | 辦公桌＋螢幕 | 50×42 | |
| filecab | 檔案櫃 | 18×44 | |
| locker | 鐵製置物櫃 | 22×62 | 關／開 |
| gunlocker | 槍械櫃 | 30×62 | 鎖／撬開 |
| shelf | 超市貨架 | 44×64 | |
| shelf_low | 倒地貨架 | 62×22 | |
| cart | 購物車 | 36×34 | |
| fridge | 冷藏櫃 | 30×68 | |
| bed | 病床 | 68×32 | |
| ivstand | 點滴架 | 16×62 | |
| wheelchair | 輪椅 | 30×32 | |
| bench | 長椅 | 52×28 | |
| plant | 盆栽 | 20×28 | |
| sofa | 沙發 | 68×30 | |
| wardrobe | 衣櫃 | 36×66 | 關／開 |
| shrine | 神明桌（紅色神明燈） | 52×56 | |
| tv | 電視櫃 | 34×36 | |
| forklift | 堆高機 | 96×74 | |
| tent | 軍用帳篷 | 136×78 | |
| campfire | 營火 | 22×18 | |
| tarp | 防水布蓋的物資 | 54×30 | |
| tripwire | 絆線＋生鏽手榴彈 | 62×10 | |
| hole | 樓板破洞 | 76×18 | |
| cellbars | 拘留室鐵欄 | 60×82 | |
| watchtower | 瞭望塔 | 56×204 | |
| barricadedoor | 家具堵住的門 | 70×80 | |
| shutter | 半開鐵捲門（牆上） | 104×88 | |
| billboard | 路邊廣告看板 | 120×170 | |
| hoop | 籃球架 | 60×134 | |
| flagpole | 旗桿 | 40×204 | |
| noticeboard | 布告欄（牆上） | 42×32 | |
| radio | 軍用無線電 | 18×24 | |
| redcross | 牆上紅十字標誌 | 22×22 | |
| wounded | 傷者（靠牆坐） | 46×36 | |
| trader | 戴防毒面具的拾荒者 | 34×60 | |
| corpse | 屍體 | 60×12 | |
| bld_sandbag | 建造：沙包牆 | 32×22 | 完好／破損 |
| bld_spikes | 建造：尖刺陷阱 | 32×12 | 完好／破損 |
| bld_lamp | 建造：照明燈 | 16×46 | |
| bld_turret | 建造：自動砲塔 | 30×26 | |

## 探索矩陣提示詞（第 1 步）

> Create an image, 16:9 wide. A 3 by 3 grid of nine style variations for side-scrolling 2D pixel art game props, separated by thin white gutters. Every cell shows the same three objects standing side by side on the same baseline: a metal hospital bed, a tall supermarket shelf full of goods, and a red Taiwanese shrine table with a small red lamp. All cells: strict side view (orthographic, no perspective), light from the upper left, post-apocalyptic, dirty and worn, flat solid magenta background inside each cell. The nine cells differ: top-left thick near-black outline with 3-tone shading; top-middle thin dark outline with 4-tone shading; top-right no outline, painterly pixels; middle-left heavy grime and rust; centre clean and bright colours; middle-right cold blue night palette; bottom-left warm lamp-lit palette; bottom-middle very high detail density with small pixels; bottom-right chunky low-detail big pixels. No text, no letters, no numbers, no watermark.

## 結果（2026-12-02）

- 參考格：**A1**（使用者授權由我決定：粗黑外框、3 階明暗、適度髒舊、中性色，最貼近現有新風格物件）。
- Meta 一張圖放 3～8 個物件的「設定圖」，狀態在同一對話用編輯產生：設定圖 9 張＋狀態圖 5 張（開門／撬開、木板封門、燒毀加油機與斷電電箱、燈滅與破窗、沙包與尖刺損壞），加上探索矩陣共 16 次生成就做完 46 個物件、58 格。
- Meta 拒畫「屍體＋傷者＋手榴彈絆線」同一張；改成「蓋著毯子睡在地上的人」「靠牆休息、腿綁繃帶的倖存者」「兩根釘子間拉一條線、掛一個生鏽鐵罐」就過（絆線的手榴彈改成鐵罐）。使用者確認（2026-12-02）：遊戲不放手榴彈，之後只考慮加燃燒彈，鐵罐版保留。
- 後處理 `tools/art/ai/build_props128.py`：去背（含網格、鐵欄縫裡不和邊框相連的洋紅）、每個物件只取自己的連通塊（相鄰物件不會混進來）、縮到 64 版格子的 2 倍（長寬比差 < 18% 拉伸，否則等比、底部置中）、同一物件的狀態格用第 1 格的縮放、24 色、1 px 外框。
- `BuildingArt` 的建造物件原本會先刪掉同名貼圖再畫，改成已載入 2 倍版就不重畫。2 倍清單由 `tools/hires/gen_manifest.py` 讀 PropArt／BuildingArt 的格子尺寸自動產生。

已知的落差（已修，見下節）：電箱連著一根立柱，縮進 18×22 格子後主體偏小；樓板破洞是俯視角，壓進 76×18 有點扁；瞭望塔、尖刺陷阱的比例和原格子不同，等比縮後比原本窄／小。

截圖：`31_props_64_128.png`（46 個物件，左 64 放大 2 倍、右 128）、`31_props_gas_off/on.png`、`31_props_school_off/on.png`（加油站與學校據點白天）。

## 比例修正（2026-12-03，分支 ai-art/props-fix）

只重做電箱、樓板破洞、瞭望塔、尖刺陷阱 4 個，格子大小和錨點都不變。腳本 `tools/art/ai/build_propsfix.py`，原圖存 `C:\AI\llo-toolsrt\metaaw\propsfix\`（不進 git，使用者 2026-12-03 同意下載）。

- **探索矩陣**（2×2，每格同樣 4 個物件，提示詞直接寫每個物件的長寬比）：選**右上**（生鏽、髒污、木頭偏棕，粗黑外框、3 階明暗）。它最接近 A1 道具的髒舊感；左上太乾淨、太灰，左下太簡化，右下鉚釘和細節太密，縮到 2 倍會糊。
- **正式圖**：一張 21:9 放 4 個物件（電箱亮綠燈、尖刺完好），同一對話再編輯一張（電箱亮紅燈、尖刺折斷）。共 3 次生成。
- 電箱：不再有立柱，箱子本體等比縮進 36×44（2 倍格），高度撐滿。
- 樓板破洞：改成側面剖面（兩塊斷掉的樓板，中間是黑洞），鋼筋只留板面上方一小截，撐滿 152×36。
- 瞭望塔：Meta 畫的塔比 1:3.6 矮。小屋以下的塔身往下拉長（只拉塔身，小屋和屋頂不變形），寬高都撐滿 112×408。
- 尖刺陷阱：兩格（完好／折斷）用同一個縮放，寬度撐滿，樁子稍微壓矮。

截圖：`propsfix_cmp.png`（上排舊、下排新）、`propsfix_int.png`（警局室內：電箱亮／暗、破洞）、`propsfix_ext.png`（檢查站：瞭望塔、尖刺）。
