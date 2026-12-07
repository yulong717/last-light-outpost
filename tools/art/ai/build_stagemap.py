"""路線圖各段插圖（Meta AI A2「32-bit 細緻像素」3×3 矩陣 -> 像素圖）。

  python tools/art/ai/build_stagemap.py <matrix.png>

來源：meta.ai 一次產生的 3×3 矩陣（不進 git，存在專案檔案 game/route-v2/meta_stage_matrix_A2.png）。
自動找出格子間的黑色分隔線切出 9 格，每格輸出兩張：
  public/assets/sprites/stage/stage_<id>.png    300×200  STAGE 標題卡
  public/assets/sprites/stage/stagebn_<id>.png  208×40   地點面板頂端的橫幅
縮圖用 area（LANCZOS）縮小 -> 太亮就壓暗 -> 中位切割調色盤，不加抖色。
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image

REPO = Path(__file__).resolve().parents[3]
OUT = REPO / "public/assets/sprites/stage"
# 矩陣的格子順序（左上 -> 右下）對到探索區 id
IDS = ["school", "homes", "market", "downtown", "nightmarket", "hospital", "police", "gas", "checkpoint"]
MAX_MED = 92


def spans(dark: np.ndarray) -> list[tuple[int, int]]:
    """把「暗的行/列」之間的亮區段找出來（就是格子）"""
    out, start = [], None
    for i, d in enumerate(dark):
        if not d and start is None:
            start = i
        elif d and start is not None:
            if i - start > 40:
                out.append((start, i))
            start = None
    if start is not None and len(dark) - start > 40:
        out.append((start, len(dark)))
    return out


def fit(im: Image.Image, w: int, h: int, anchor: float) -> Image.Image:
    sw, sh = im.size
    if sw / sh > w / h:
        cw = round(sh * w / h)
        x0 = (sw - cw) // 2
        im = im.crop((x0, 0, x0 + cw, sh))
    else:
        ch = round(sw * h / w)
        y0 = round((sh - ch) * anchor)
        im = im.crop((0, y0, sw, y0 + ch))
    return im.resize((w, h), Image.LANCZOS)


def pixelize(im: Image.Image, colors: int) -> Image.Image:
    a = np.asarray(im).astype(float)
    med = np.median(a.mean(2))
    if med > MAX_MED:
        a *= MAX_MED / med
    im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    return im.quantize(colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert("RGB")


def main(src: str) -> None:
    im = Image.open(src).convert("RGB")
    a = np.asarray(im).astype(int).sum(2)
    cols = spans(a.mean(0) < 60)
    rows = spans(a.mean(1) < 60)
    assert len(cols) == 3 and len(rows) == 3, (cols, rows)
    OUT.mkdir(parents=True, exist_ok=True)
    for k, zid in enumerate(IDS):
        x0, x1 = cols[k % 3]
        y0, y1 = rows[k // 3]
        cell = im.crop((x0 + 2, y0 + 2, x1 - 2, y1 - 2))
        pixelize(fit(cell, 300, 200, 0.5), 48).save(OUT / f"stage_{zid}.png")
        pixelize(fit(cell, 208, 40, 0.55), 32).save(OUT / f"stagebn_{zid}.png")
        print(zid, cell.size)


if __name__ == "__main__":
    main(sys.argv[1])
