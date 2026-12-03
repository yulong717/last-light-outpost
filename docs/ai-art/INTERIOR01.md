# 室內背景第 1 批（Meta AI）：9 種室內牆＋4 種室內地板

流程同背景第 3 批（ART_MASTER §2「Meta 出圖規則」）：先出探索矩陣，再產正式圖。原圖存 `C:\AI\llo-tools\art\meta\raw\interior01\`（不進 git，使用者 2026-12-03 在對話串同意下載）。

## 探索矩陣
一張 3 列 × 3 欄：同樣三面室內牆（超市、病房、住家）畫成三種風格。
- **選上排**：粗黑外框、3 階明暗、適度髒舊、中性色，和 A1 道具（PROPS128）一致，道具放在牆前不會打架。
- 中排太乾淨、太亮（像白天的新建築）；下排冷色加重污，和道具的暖中性色衝突。

## 正式圖（共 5 次生成：矩陣 1＋牆 3＋地板 1）
| 原圖 | 內容（由上到下／左上起） |
| --- | --- |
| walls1.png | store、ward、precinct |
| walls2.png | house、garage、bunker |
| walls3.png | warehouse、lobby、classroom |
| floors.png（2×2） | tile、linoleum、wood、checker |

## 後處理 `tools/art/ai/build_interior01.py`
- 牆：原圖切成三條，去掉 Meta 畫的黑框，縮到該室內的天花板高度（`CEIL_M × 34`），寬 384 接縫交疊做成可平鋪的條，壓暗 ×0.88，限色 28（1 倍）／36（2 倍）。
- 地板：256×154，底緣 7% 的黑髒邊切掉。棋盤地板 Meta 畫成透視斜格，平鋪會看出接縫：改取它的深淺兩色重畫成正側視棋盤，再疊亞麻地板那張的髒污筆觸。
- 輸出：`public/assets/sprites/scenery/int_<style>.png`、`floor_<style>.png`（1 倍）與 `hires/scenery_int_*.png`、`scenery_floor_*.png`（2 倍）。
- 遊戲：`SceneryBuilder.drawInterior` 有 `scenery_int_<style>` 就畫圖（天花板、踢腳板仍程式畫）；`drawFloor` 有 `scenery_floor_<style>` 就平鋪。`concrete` 地板沒有新圖，維持程式畫。

## 已知
- 牆圖本身畫了門窗（病房的門、住家的窗簾窗），和隨機放的門道具會重複出現。
- 工地、學校主題的室內沒有隨機道具（主題設定如此，不是這批造成）。

截圖：`int_grid.png`（9 種室內＋道具）、`int_ward.png`（病房 2 倍）。
