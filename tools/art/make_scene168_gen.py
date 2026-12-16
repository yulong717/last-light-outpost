#!/usr/bin/env python3
"""場景 168 密度重繪（批次2）：圖像生成拼版切版＋調色＋暗版衍生。

母版 art/source/scene168/gen_*.webp（以舊圖拼版為構圖參照逐場景重繪）：
- gen_shopfront_row：街道立面 6（連續街景，依舊模組寬度比例切）
- gen_far_mid_sky：遠景 3＋中景 2（洋紅底去背）＋夜空 1
- gen_lt_a / gen_lt_b_siege：好運姐房間亮版 10＋圍困街道/商店 2
暗版（沒電）由新亮版夜色調衍生：同構圖、壓暗藍綠、去飽和、暗角，
與舊暗版平均亮度對齊。輸出 char168/<key>.webp（3 倍邏輯尺寸），
由 char168Manifest 登記；?hires=0 退回舊 2 倍圖。
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "art/source/scene168"
HIRES = ROOT / "public/assets/sprites/hires"
OUT = ROOT / "public/assets/sprites/char168"


def target(key: str) -> tuple[int, int]:
    """3 倍邏輯尺寸＝舊 2 倍圖尺寸 ×1.5（顯示大小不變）。"""
    with Image.open(HIRES / f"{key}.png") as im:
        return round(im.width * 1.5), round(im.height * 1.5)


def grade(im: Image.Image) -> Image.Image:
    """統一灰綠末日色調：略降飽和、壓藍提綠，與新角色同框協調。"""
    rgb = np.array(im.convert("RGB")).astype(np.float32)
    gray = rgb.mean(axis=2, keepdims=True)
    rgb = gray + (rgb - gray) * 0.92
    rgb[:, :, 0] *= 0.99
    rgb[:, :, 1] *= 1.02
    rgb[:, :, 2] *= 0.96
    out = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8))
    if im.mode == "RGBA":
        out = out.convert("RGBA")
        out.putalpha(im.getchannel("A"))
    return out


def save(key: str, im: Image.Image) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    im.save(OUT / f"{key}.webp", quality=84, method=6)
    print(key, im.size, f"{(OUT / f'{key}.webp').stat().st_size // 1024}KB")


def fit(key: str, im: Image.Image) -> Image.Image:
    return grade(im.resize(target(key), Image.LANCZOS))


def dark_variant(lit: Image.Image) -> Image.Image:
    """沒電暗版：壓暗＋藍綠夜色＋去飽和＋暗角（燈光池變月光感）。"""
    rgb = np.array(lit.convert("RGB")).astype(np.float32)
    gray = rgb.mean(axis=2, keepdims=True)
    rgb = gray + (rgb - gray) * 0.62
    rgb[:, :, 0] *= 0.30
    rgb[:, :, 1] *= 0.40
    rgb[:, :, 2] *= 0.52
    rgb += np.array([2, 5, 9], dtype=np.float32)  # 夜色底光，夜晚可讀
    h, w = rgb.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    dist = np.sqrt(((xx - w / 2) / (w * 0.72)) ** 2 + ((yy - h / 2) / (h * 0.95)) ** 2)
    rgb *= np.clip(1.08 - 0.38 * dist, 0.62, 1.08)[:, :, None]
    return Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8))


def magenta_key(im: Image.Image) -> Image.Image:
    """洋紅底去背＋去色偏（遠景/中景剪影層）。"""
    rgb = np.array(im.convert("RGB")).astype(np.int32)
    dist = np.sqrt((rgb[:, :, 0] - 255) ** 2 + rgb[:, :, 1] ** 2 + (rgb[:, :, 2] - 255) ** 2)
    alpha = np.clip((dist - 125) / 95, 0, 1) * 255
    # 去洋紅溢色：剪影是藍綠系，紅不得高於綠、藍只略高於綠（夜色調下不泛紫）
    rgb[:, :, 0] = np.minimum(rgb[:, :, 0], rgb[:, :, 1] + 6)
    rgb[:, :, 2] = np.minimum(rgb[:, :, 2], rgb[:, :, 1] + 30)
    out = np.dstack([np.clip(rgb, 0, 255), alpha]).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def grid_cells(name: str, cols: int = 2, rows: int = 3, inset: int = 7) -> list[Image.Image]:
    im = Image.open(SRC / name).convert("RGB")
    cw, ch = im.width // cols, im.height // rows
    return [
        im.crop(((i % cols) * cw + inset, (i // cols) * ch + inset,
                 (i % cols + 1) * cw - inset, (i // cols + 1) * ch - inset))
        for i in range(cols * rows)
    ]


def shopfronts() -> None:
    im = Image.open(SRC / "gen_shopfront_row.webp").convert("RGB")
    widths = [340, 272, 408, 340, 272, 408]  # 舊模組 2 倍寬，比例切版
    total = sum(widths)
    x = 0
    for i, w in enumerate(widths, 1):
        x1 = round((x + w) / total * im.width)
        cell = im.crop((round(x / total * im.width), 0, x1, im.height))
        save(f"scenery_shopfront_{i}", fit(f"scenery_shopfront_{i}", cell))
        x += w


def far_mid_sky() -> None:
    keys = ["scenery_far_city", "scenery_far_hills", "scenery_far_industrial",
            "scenery_mid_street", "scenery_mid_suburb", "scenery_sky_night"]
    for key, cell in zip(keys, grid_cells("gen_far_mid_sky.webp")):
        if key == "scenery_sky_night":
            save(key, fit(key, cell))
        else:
            save(key, fit(key, magenta_key(cell)))


def rooms() -> None:
    lt_a = ["stall", "hall", "shop", "food", "gate", "slots"]
    for name, cell in zip(lt_a, grid_cells("gen_lt_a.webp")):
        lit = fit(f"scenery_lt_{name}_lit", cell)
        save(f"scenery_lt_{name}_lit", lit)
        save(f"scenery_lt_{name}_dark", dark_variant(lit))
    cells = grid_cells("gen_lt_b_siege.webp")
    save("scenery_siege_street", fit("scenery_siege_street", cells[0]))
    save("scenery_siege_store", fit("scenery_siege_store", cells[1]))
    for name, cell in zip(["living", "bedroom", "kitchen", "office"], cells[2:]):
        lit = fit(f"scenery_lt_{name}_lit", cell)
        save(f"scenery_lt_{name}_lit", lit)
        save(f"scenery_lt_{name}_dark", dark_variant(lit))


if __name__ == "__main__":
    shopfronts()
    far_mid_sky()
    rooms()
