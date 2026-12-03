# 動物 128 版（H3 逐格重描）

對象：`src/art/AnimalArt.ts` 程式畫的動物霧屍。屍犬 48×32、9 格，4 種毛色；屍鴉 32×24、7 格，2 種毛色；屍熊 80×56、9 格，2 種毛色。

做法同霧屍 128（`build_hires_zombie.py` 的 trace 模式），腳本 `tools/art/ai/build_hires_animals.py`：
1. 在 dev server 用 `composeAnimal` 畫出每種毛色的整張舊圖，存到 `C:\AI\llo-tools\art\ai\raw\animals01\old\`（不進 git）。
2. 每一格放上洋紅底、四邊留 4 px，放大 12～32 倍（長邊約 1000 px），交給 H3 Image（本機 ComfyUI）。H3 照原本的姿勢、外框、位置重描並加上細節：毛束、破皮、肋骨、眼睛、牙齒。共 25 格，每格 1 次。
3. 重描結果縮到舊格外接框的 2 倍（位置、腳底列、大小都不變，所以 `ANIMAL_FRAMES` 的錨點照舊），再貼回舊色盤，並加 3 個中間毛色、1 px 外框。
4. 其他毛色從毛色 0 換色產生（舊圖逐像素對照，得到「毛色 0 → 毛色 v」的對應表）。
5. 輸出 `public/assets/sprites/hires/animal_<kind>_<v>.png`。`gen_manifest.py` 依 `animal_` 前綴登記成影格表（64 版格子大小）。`composeAnimal` 發現 2 倍版已經載入時，只補建動畫。64 模式（`?hires=0`）照舊用程式畫。

沒有用 Meta：屍犬、屍鴉、屍熊的形象和舊圖一致，H3 直接重描就夠，不需要先定形象。

已知：H3 會微調姿勢，例如第 0 格的頭稍低。走路循環 4 格的腿型差異比舊圖小一點，屍熊最明顯。

截圖：`animals_64_vs_128.png`（同一場景 64／128 對照）、`animals_frames.png`（每格上排舊圖放大 2 倍、下排新圖）。
