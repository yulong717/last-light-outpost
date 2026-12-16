#!/usr/bin/env python3
"""把影格表量化到 N 色（全表共用調色盤），保留造型與描邊。

作法：只看不透明像素的相異色（依出現次數加權）跑 k-means，中心再吸附回
最近的原色，所以調色盤全是原圖顏色、描邊色不變；alpha 逐像素不動，
不抖色（抖色會糊掉像素邊、也讓逐格色數失控）。全表共用一張調色盤，
影格之間不會閃色。

用法：
    python3 tools/art/quantize_palette.py <png> <色數> [--out <png>]
    # 不給 --out 就原地覆寫；量化前先用 check_palette.py 量測、量化後再驗一次
"""
from __future__ import annotations

import argparse
import colorsys
import sys
from pathlib import Path

import numpy as np
from PIL import Image


def _recolor_region(r: int, g: int, b: int) -> bool:
    """ZombieComposer.classify 的換色區（上衣／褲子／皮膚）：量化不能把這些色併掉，
    否則執行期換色會失效（跑屍的褲色只佔 2% 像素，16 色時會被併進灰色）。"""
    h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
    hd = h * 360
    return (s < 0.07 and v > 0.58) or (165 <= hd <= 230 and s > 0.15) or (70 <= hd <= 165 and s >= 0.07 and v >= 0.11)


def quantize(path: Path, colors: int, out: Path, region_weight: float = 1.0) -> None:
    im = Image.open(path).convert("RGBA")
    a = np.array(im)
    mask = a[:, :, 3] > 0
    px = a[:, :, :3][mask]
    uniq, cnt = np.unique(px, axis=0, return_counts=True)
    if len(uniq) <= colors:
        print(f"{path}: 已是 {len(uniq)} 色 ≤ {colors}，不動")
        return
    U = uniq.astype(float)
    w = cnt.astype(float)
    if region_weight != 1.0:
        w = w * np.array([region_weight if _recolor_region(int(r), int(g), int(b)) else 1.0 for r, g, b in uniq])
    # 加權 k-means++ 初始化（固定種子，可重現）
    rng = np.random.default_rng(7)
    centers = [U[int(np.argmax(w))]]
    d2 = ((U - centers[0]) ** 2).sum(1)
    for _ in range(colors - 1):
        p = d2 * w
        p /= p.sum()
        i = int(rng.choice(len(U), p=p))
        centers.append(U[i])
        d2 = np.minimum(d2, ((U - U[i]) ** 2).sum(1))
    C = np.array(centers)
    for _ in range(80):
        lab = ((U[:, None, :] - C[None, :, :]) ** 2).sum(2).argmin(1)
        new = C.copy()
        for k in range(colors):
            sel = lab == k
            if sel.any():
                new[k] = (U[sel] * w[sel, None]).sum(0) / w[sel].sum()
        if np.allclose(new, C):
            break
        C = new
    # 中心吸附回最近的原色：調色盤不發明新色，描邊／高光原色保留
    pal = uniq[((np.clip(np.round(C), 0, 255)[:, None, :] - uniq[None, :, :].astype(int)) ** 2).sum(2).argmin(1)]
    pal = np.unique(pal, axis=0)
    nearest = ((uniq[:, None, :].astype(int) - pal[None, :, :].astype(int)) ** 2).sum(2).argmin(1)
    inv = np.unique(px, axis=0, return_inverse=True)[1]
    mapped = pal[nearest][inv]
    res = np.zeros_like(a)
    res[:, :, :3][mask] = mapped
    res[:, :, 3] = a[:, :, 3]
    Image.fromarray(res).save(out)
    err = np.abs(px.astype(int) - mapped.astype(int))
    print(
        f"{path} -> {out}: {len(uniq)} 色 -> {len(pal)} 色，"
        f"平均色差 {err.mean():.2f}、p95 {int(np.percentile(err, 95))}、alpha 不變"
    )


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("png", type=Path)
    ap.add_argument("colors", type=int)
    ap.add_argument("--out", type=Path, default=None)
    ap.add_argument("--region-weight", type=float, default=1.0,
                    help="霧屍底圖用：換色區（上衣／褲子／皮膚）顏色的權重倍率，保護它們不被併掉")
    args = ap.parse_args()
    quantize(args.png, args.colors, args.out or args.png, args.region_weight)
    return 0


if __name__ == "__main__":
    sys.exit(main())
