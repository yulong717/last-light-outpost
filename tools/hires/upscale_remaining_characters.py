#!/usr/bin/env python3
"""補齊最後 23 個只有 1 倍版的角色 key（阿凱舊武器表、player、QTE 剪影）。

來源是已照統一標準重繪的 64 版；逐格 EPX 邊緣感知放大＋低強度材質細節＋
左上光邊緣，量化回 48+8 主調色盤。player_regions 是部位遮罩，必須最近鄰
精確放大，否則換裝分區會錯位。輸出 public/assets/sprites/hires/，
載入清單在 src/render/HiResAssets.ts 的 SHEETS/IMAGES（手寫區）。
可重跑：來源與輸出分離。
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from upscale_scenery import detail_pass, edge_light_pass, epx, quantize  # noqa: E402

REPO = Path(__file__).resolve().parents[2]
SPRITES = REPO / "public/assets/sprites"
HIRES = SPRITES / "hires"

# key -> (來源相對路徑, 影格寬, 影格高)；影格高 0 = 單張圖
SHEETS = {
    "player": ("player_shoot.png", 64, 64),
    "player_reload": ("player_reload.png", 64, 64),
    **{k: (f"{k}.png", 64, 72) for k in [
        "akai_ai_idle_bat", "akai_ai_idle_knife", "akai_ai_idle_machete",
        "akai_ai_walk_bat", "akai_ai_walk_knife", "akai_ai_walk_machete",
        "akai_ai_melee", "akai_ai_melee2", "akai_ai_melee3",
        "akai_ai_melee_knife_1", "akai_ai_melee_knife_2", "akai_ai_melee_knife_3",
        "akai_ai_melee_knife_4", "akai_ai_melee_knife_dash",
        "akai_ai_melee_machete_1", "akai_ai_melee_machete_2",
        "akai_ai_melee_machete_dash",
    ]},
    "akai_ai_melee_machete_3": ("akai_ai_melee_machete_3.png", 64, 80),
}
IMAGES = {
    "qte_lunge_side": "illus/qte_lunge_side.png",
    "qte_lunge_high": "illus/qte_lunge_high.png",
}


def upscale_frame(frame: np.ndarray, seed: str) -> np.ndarray:
    out = epx(frame)
    out = detail_pass(out, seed, strength=0.45)
    out = edge_light_pass(out)
    return quantize(out)


def main() -> int:
    HIRES.mkdir(parents=True, exist_ok=True)
    done = []
    for key, (rel, fw, fh) in SHEETS.items():
        img = np.array(Image.open(SPRITES / rel).convert("RGBA"))
        h, w = img.shape[:2]
        cols = w // fw
        out = np.zeros((fh * 2, cols * fw * 2, 4), dtype=np.uint8)
        for i in range(cols):
            frame = img[:fh, i * fw:(i + 1) * fw]
            out[:, i * fw * 2:(i + 1) * fw * 2] = upscale_frame(frame, f"{key}:{i}")
        Image.fromarray(out).save(HIRES / f"{key}.png", optimize=True)
        done.append(key)
    for key, rel in IMAGES.items():
        img = np.array(Image.open(SPRITES / rel).convert("RGBA"))
        Image.fromarray(upscale_frame(img, key)).save(HIRES / f"{key}.png", optimize=True)
        done.append(key)
    # 遮罩：最近鄰精確放大
    mask = Image.open(SPRITES / "player_shoot_regions.png").convert("RGBA")
    mask.resize((mask.width * 2, mask.height * 2), Image.NEAREST).save(
        HIRES / "player_regions.png", optimize=True)
    done.append("player_regions")
    print(f"{len(done)} files:", ", ".join(done))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
