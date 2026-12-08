"""art/lucky/ 的 128 動作表 -> 遊戲素材。

  python tools/art/ai/lucky/export_game.py

- public/assets/sprites/hires/lucky_<動作>.png：128 原圖（HIRES 預設用這份）
- public/assets/sprites/lucky/lucky_<動作>.png：縮成 64 的備用版（?hires=0 除錯用；2×2 取不透明像素平均）
"""
import shutil
from pathlib import Path

import numpy as np
from PIL import Image

REPO = Path(__file__).resolve().parents[4]
SRC = REPO / "art/lucky"
HI = REPO / "public/assets/sprites/hires"
LO = REPO / "public/assets/sprites/lucky"
NAMES = ["idle", "walk", "crouch_walk", "hit", "death", "hide", "stab", "gun", "gun_walk"]

LO.mkdir(parents=True, exist_ok=True)
for n in NAMES:
    src = SRC / f"lucky_{n}.png"
    shutil.copyfile(src, HI / src.name)
    a = np.asarray(Image.open(src).convert("RGBA")).astype(np.float32)
    h, w = a.shape[0] // 2, a.shape[1] // 2
    b = a.reshape(h, 2, w, 2, 4).transpose(0, 2, 1, 3, 4).reshape(h, w, 4, 4)
    op = (b[..., 3] > 0).astype(np.float32)
    cnt = op.sum(-1)
    rgb = (b[..., :3] * op[..., None]).sum(-2) / np.maximum(cnt, 1)[..., None]
    out = np.zeros((h, w, 4), np.uint8)
    out[..., :3] = rgb.round().astype(np.uint8)
    out[..., 3] = np.where(cnt >= 2, 255, 0)
    Image.fromarray(out).save(LO / src.name)
    print(src.name, a.shape[1] // 128, "frames")
