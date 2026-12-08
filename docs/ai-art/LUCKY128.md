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

## 動作（下一批）

需要：待機、走、蹲走、躲進／出櫃子、刀背刺、開槍、受傷、倒下（[`CAMPAIGNS.md`](../CAMPAIGNS.md) §2.8）。

- 試過 Meta 直接出 8 格走路表（同一對話「Use exactly the woman from the FIRST image, row 1 column 1 … one single row of 8 frames of a walk cycle」）：一次給 2 排 16 格，但**每格步幅幾乎一樣、鞋子在白球鞋和短靴之間亂跳、褲色不一**，不能當動畫用（預覽 `game/lucky-128/meta_walk_try1_preview.png`）。
- 建議照阿凱的做法：MiniMax H3（ComfyUI）以 `lucky_ref_128.png` 當參考，姿勢類用靜態圖、連續動作用影片取格（[`AI_ART_PIPELINE.md`](../AI_ART_PIPELINE.md)、`build_akai_new.py`），要在使用者電腦上跑。
