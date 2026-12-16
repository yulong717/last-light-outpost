#!/usr/bin/env python3
"""NPC 168px 細緻版素材產生器（批次1：商人／傷者）。

母版：art/source/npc168/{trader,wounded}_source.webp（圖像生成逐角色重繪，
以 168 隊員樣板為畫風參照、舊 prop 圖為姿勢參照；形體乾淨、同一光源色調）。
輸出 public/assets/sprites/char168/prop_{trader,wounded}.webp（3 倍密度：
邏輯格 32×56／43×34 不變，顯示大小與錨點不變），由 char168Manifest 載入；
?hires=0 降級退回 PropArt 程式繪製（同舊行為）。
隊員／倖存者／平民共用 crew_bases（已是 168 標準，見 docs/ART_INVENTORY_168.md）。
"""
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "art/source/npc168"
OUT = ROOT / "public/assets/sprites/char168"


def remove_dark_bg(im: Image.Image) -> Image.Image:
    """深藍底去背：依與底色的距離給 alpha（同 make_mark168.py）。"""
    rgb = np.array(im.convert("RGB")).astype(np.int16)
    bg = np.median(np.concatenate([rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1]]), axis=0)
    dist = np.sqrt(((rgb - bg) ** 2).sum(axis=2))
    alpha = np.clip((dist - 16) / 30, 0, 1) * 255
    out = np.dstack([rgb, alpha]).astype(np.uint8)
    # 邊緣去色偏：半透明像素往不透明鄰居色靠，避免深藍光暈
    a = out[:, :, 3]
    fringe = (a > 0) & (a < 200)
    for c in range(3):
        ch = out[:, :, c].astype(np.int16)
        out[:, :, c] = np.where(fringe, np.clip(ch * 1.12, 0, 255), ch).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def fit(name: str, frame: tuple[int, int], pad_bottom: int = 2) -> None:
    body = remove_dark_bg(Image.open(SRC / f"{name}_source.webp"))
    body = body.crop(body.getbbox())
    fw, fh = frame
    scale = min((fw - 4) / body.width, (fh - pad_bottom - 2) / body.height)
    body = body.resize((round(body.width * scale), round(body.height * scale)), Image.LANCZOS)
    canvas = Image.new("RGBA", frame, (0, 0, 0, 0))
    canvas.alpha_composite(body, ((fw - body.width) // 2, fh - pad_bottom - body.height))
    OUT.mkdir(parents=True, exist_ok=True)
    canvas.save(OUT / f"prop_{name}.webp", quality=86, method=6)
    print(f"prop_{name}.webp", canvas.size, "body", body.size, canvas.getbbox())


if __name__ == "__main__":
    fit("trader", (96, 168))    # 邏輯 32×56 ×3
    fit("wounded", (129, 102))  # 邏輯 43×34 ×3
