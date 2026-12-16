#!/usr/bin/env python3
"""馬克 168px 專屬素材產生器。

根源修正：馬克過去共用隊員底圖 crew_bases 的 soldier 格（瘦版舊像素圖），
與阿凱／好運姐的 168 細緻版不同世代。本腳本以 168 樣板馬克為母版產出專屬素材：
- mark_base：無手臂身體（192×192，本體 180px、腳底列 186），手臂與武器由 WeaponRig 畫，
  執行期再烘焙走路／受擊／倒地／射擊／近戰影格（CrewArt.ensureMarkTexture）。
- mark_portrait：完整立繪（含步槍，96×192 邏輯 32×64），選角／主選單／劇情用。
- mark_idle／mark_walk：持步槍影格表（192 格），走路下半身接入身體影格表。
同時產 64 版備用 PNG（?hires=0 降級仍是同一形象）。
來源：art/source/mark168/（樣板母版與去臂編輯圖）。
"""
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "art/source/mark168"
CHAR168 = ROOT / "public/assets/sprites/char168"
SPRITES = ROOT / "public/assets/sprites"
FOOT = 186  # 192 格腳底列（同其他 char168 影格表）
BODY_H = 180  # 馬克 L60 × 3


def remove_dark_bg(im: Image.Image) -> Image.Image:
    """深藍底去背：依與底色的距離給 alpha，並清洋紅邊緣。"""
    rgb = np.array(im.convert("RGB")).astype(np.int16)
    bg = np.median(
        np.concatenate([rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1]]), axis=0
    )
    dist = np.sqrt(((rgb - bg) ** 2).sum(axis=2))
    alpha = np.clip((dist - 14) / 26, 0, 1) * 255
    out = np.dstack([rgb, alpha]).astype(np.uint8)
    # 邊緣洋紅 fringe：紅藍同時高於綠很多的半透明像素壓回中性
    r, g, b, a = [out[:, :, i].astype(np.int16) for i in range(4)]
    fringe = (a > 0) & (a < 255) & (r - g > 28) & (b - g > 18)
    out[:, :, 0] = np.where(fringe, np.minimum(r, g + 18), r)
    out[:, :, 2] = np.where(fringe, np.minimum(b, g + 12), b)
    return Image.fromarray(out, "RGBA")


def place_body(body: Image.Image, cell_w: int = 192, cell_h: int = 192) -> Image.Image:
    bbox = body.getbbox()
    body = body.crop(bbox)
    scale = BODY_H / body.height
    body = body.resize(
        (round(body.width * scale), BODY_H), Image.LANCZOS
    )
    canvas = Image.new("RGBA", (cell_w, cell_h), (0, 0, 0, 0))
    canvas.alpha_composite(body, (cell_w // 2 - body.width // 2, FOOT - BODY_H))
    return canvas


def save_webp(im: Image.Image, name: str) -> None:
    CHAR168.mkdir(parents=True, exist_ok=True)
    im.save(CHAR168 / f"{name}.webp", quality=82, method=6)
    print(name, im.size)


def save_fallback(im: Image.Image, name: str, size: tuple[int, int]) -> None:
    im.resize(size, Image.LANCZOS).save(SPRITES / f"{name}.png")
    print(f"{name}.png", size)


def main() -> None:
    # 無手臂身體：去臂編輯圖去背後放到 192 格
    armless = remove_dark_bg(Image.open(SRC / "mark_armless_source.webp"))
    base = place_body(armless)
    save_webp(base, "mark_base")
    save_fallback(base, "mark_base", (64, 64))

    # 完整立繪：樣板 90×180 放進 96×192（邏輯 32×64，腳底同列）
    portrait_src = Image.open(SRC / "mark_portrait.png").convert("RGBA")
    portrait = Image.new("RGBA", (96, 192), (0, 0, 0, 0))
    portrait.alpha_composite(
        portrait_src, (48 - portrait_src.width // 2, FOOT - portrait_src.height)
    )
    save_webp(portrait, "mark_portrait")
    save_fallback(portrait, "mark_portrait", (32, 64))

    # 持步槍影格表：原表已是 192 格、腳底列 186，直接轉 WebP＋64 備用
    for name in ("mark_idle", "mark_walk"):
        sheet = Image.open(SRC / f"{name}.png").convert("RGBA")
        assert sheet.height == 192 and sheet.width % 192 == 0, (name, sheet.size)
        save_webp(sheet, name)
        save_fallback(sheet, name, (sheet.width // 3, 64))


if __name__ == "__main__":
    main()
