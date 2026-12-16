#!/usr/bin/env python3
"""UI/插圖 168 密度重繪（批次4）：圖像生成拼版切版＋衍生＋logo 程式精繪。

母版 art/source/ui168/gen_*.webp（以舊圖拼版為構圖參照逐格重繪）：
- gen_evart：事件圖 18（3×6）
- gen_comic_cine：QTE 漫畫 30（6×5）＋底部 cine 7＋qte 剪影 2（洋紅底去背）
- gen_stage：大地圖章節圖 9（3×3）；stagebn 9 與 illus 9 區由新 stage 裁切衍生
- gen_lt_menu：好運姐房間亮版 5（kiosk/bath/cctv/cage/back）＋主選單主視覺；
  暗版由新亮版夜色調衍生；illus_outpost 由主選單圖裁切衍生
- illus_logo：程式精繪（鉚釘鐵框＋燈籠，透明底）
輸出 char168/<key>.webp（3 倍邏輯尺寸＝舊 2 倍圖 ×1.5），char168Manifest 登記；
?hires=0 退回舊 2 倍圖。人物：阿凱紅上衣、商人兜帽防毒面具大背包、傷者綠帽T繃帶腿。
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "art/source/ui168"
HIRES = ROOT / "public/assets/sprites/hires"
OUT = ROOT / "public/assets/sprites/char168"


def target(key: str) -> tuple[int, int]:
    with Image.open(HIRES / f"{key}.png") as im:
        return round(im.width * 1.5), round(im.height * 1.5)


def grade(im: Image.Image) -> Image.Image:
    """統一灰綠末日色調（同批次2）：略降飽和、壓藍提綠。"""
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


def cover(im: Image.Image, w: int, h: int, cy: float = 0.5) -> Image.Image:
    """等比裁切填滿 w×h（cy=垂直裁切中心比例）。"""
    s = max(w / im.width, h / im.height)
    im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    x = (im.width - w) // 2
    y = min(max(round(im.height * cy - h / 2), 0), im.height - h)
    return im.crop((x, y, x + w, y + h))


def fit(key: str, im: Image.Image, cy: float = 0.5) -> Image.Image:
    w, h = target(key)
    return grade(cover(im, w, h, cy))


def cells(name: str, cols: int, rows: int, inset: int = 7) -> list[Image.Image]:
    im = Image.open(SRC / name).convert("RGB")
    cw, ch = im.width // cols, im.height // rows
    return [
        im.crop(((i % cols) * cw + inset, (i // cols) * ch + inset,
                 (i % cols + 1) * cw - inset, (i // cols + 1) * ch - inset))
        for i in range(cols * rows)
    ]


def dark_variant(lit: Image.Image) -> Image.Image:
    """沒電暗版（同批次2公式）：壓暗＋藍綠夜色＋去飽和＋暗角。"""
    rgb = np.array(lit.convert("RGB")).astype(np.float32)
    gray = rgb.mean(axis=2, keepdims=True)
    rgb = gray + (rgb - gray) * 0.62
    rgb[:, :, 0] *= 0.30
    rgb[:, :, 1] *= 0.40
    rgb[:, :, 2] *= 0.52
    rgb += np.array([2, 5, 9], dtype=np.float32)
    h, w = rgb.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    dist = np.sqrt(((xx - w / 2) / (w * 0.72)) ** 2 + ((yy - h / 2) / (h * 0.95)) ** 2)
    rgb *= np.clip(1.08 - 0.38 * dist, 0.62, 1.08)[:, :, None]
    return Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8))


def magenta_key(im: Image.Image) -> Image.Image:
    rgb = np.array(im.convert("RGB")).astype(np.int32)
    dist = np.sqrt((rgb[:, :, 0] - 255) ** 2 + rgb[:, :, 1] ** 2 + (rgb[:, :, 2] - 255) ** 2)
    alpha = np.clip((dist - 110) / 90, 0, 1) * 255
    # 去洋紅溢色：剪影近黑，紅藍不得高於綠太多
    rgb[:, :, 0] = np.minimum(rgb[:, :, 0], rgb[:, :, 1] + 18)
    rgb[:, :, 2] = np.minimum(rgb[:, :, 2], rgb[:, :, 1] + 18)
    out = np.dstack([np.clip(rgb, 0, 255), alpha]).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


EVART = ['ambush', 'armory', 'cache', 'door', 'floor', 'hold', 'horde', 'locked',
         'patrol', 'quiet', 'shelter', 'sleepers', 'stash', 'trader', 'trap',
         'trapped', 'walk', 'wounded']
COMIC = [f'{e}_{s}' for e in ['ambush', 'chase', 'dogs', 'door', 'floor', 'trap']
         for s in ['fail', 'great', 'ok', 's1', 's2']]
CINE_QTE = ['cine_missing', 'cine_pro_door', 'cine_pro_grab', 'cine_pro_hand',
            'cine_pro_roof', 'cine_pro_wake', 'cine_pro_yard',
            'qte_lunge_side', 'qte_lunge_high']
STAGE = ['checkpoint', 'downtown', 'gas', 'homes', 'hospital', 'market',
         'nightmarket', 'police', 'school']
LT = ['kiosk', 'bath', 'cctv', 'cage', 'back']
# illus 裁切垂直中心（避開天空/地面，取建築主體帶）
ILLUS_CY = {'checkpoint': 0.45, 'downtown': 0.5, 'gas': 0.55, 'homes': 0.5,
            'hospital': 0.42, 'market': 0.5, 'nightmarket': 0.5, 'police': 0.55,
            'school': 0.5}


def logo() -> Image.Image:
    """illus_logo 程式精繪：鏽鐵鉚釘框＋頂部燈籠，透明底，4 倍繪製後縮回 432×150。"""
    S = 4
    w, h = 432 * S, 150 * S
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # 底板（深色半透明，標題字疊在上面）
    d.rounded_rectangle([18 * S, 26 * S, w - 18 * S, h - 14 * S], 10 * S,
                        fill=(16, 15, 14, 235))
    # 鐵框三層：外黑、鏽鐵、上亮下暗斜面
    d.rounded_rectangle([14 * S, 22 * S, w - 14 * S, h - 10 * S], 12 * S,
                        outline=(8, 8, 9, 255), width=3 * S)
    d.rounded_rectangle([17 * S, 25 * S, w - 17 * S, h - 13 * S], 10 * S,
                        outline=(74, 64, 56, 255), width=5 * S)
    d.rounded_rectangle([20 * S, 28 * S, w - 20 * S, h - 16 * S], 9 * S,
                        outline=(122, 106, 88, 255), width=2 * S)
    d.rounded_rectangle([23 * S, 31 * S, w - 23 * S, h - 19 * S], 8 * S,
                        outline=(10, 10, 12, 255), width=2 * S)
    # 框面刮痕與鏽斑（大塊、低對比，不做噪點）
    for x, y, ln in [(60, 25, 34), (300, 25, 26), (120, 134, 30), (340, 134, 22)]:
        d.line([x * S, y * S, (x + ln) * S, y * S], fill=(150, 132, 108, 160), width=S)
    for x, y, r in [(30, 60, 7), (402, 96, 8), (210, 136, 6), (96, 26, 5)]:
        d.ellipse([(x - r) * S, (y - r // 2) * S, (x + r) * S, (y + r // 2) * S],
                  fill=(112, 66, 40, 90))
    # 四角＋邊中鉚釘（高光左上、螺絲槽）
    for x, y in [(26, 34), (406, 34), (26, 128), (406, 128), (216, 26), (216, 136),
                 (18, 81), (414, 81)]:
        r = 5 * S
        d.ellipse([x * S - r, y * S - r, x * S + r, y * S + r], fill=(168, 148, 120, 255),
                  outline=(38, 32, 28, 255), width=S)
        d.ellipse([x * S - r // 2, y * S - r // 2, x * S, y * S], fill=(226, 210, 182, 255))
        d.line([(x - 3) * S, y * S, (x + 3) * S, y * S], fill=(58, 48, 40, 255), width=S)
    # 兩側鐵鍊環
    for cx in [14, 418]:
        for cy in [58, 81, 104]:
            d.ellipse([(cx - 7) * S, (cy - 9) * S, (cx + 7) * S, (cy + 9) * S],
                      outline=(96, 84, 70, 255), width=3 * S)
    # 頂部燈籠（光暈＋燈體）
    glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([(216 - 46) * S, -30 * S, (216 + 46) * S, 62 * S], fill=(242, 160, 60, 90))
    im.alpha_composite(glow.filter(ImageFilter.GaussianBlur(10 * S)))
    d = ImageDraw.Draw(im)
    d.line([216 * S, 0, 216 * S, 8 * S], fill=(40, 34, 30, 255), width=2 * S)
    d.polygon([(200 * S, 16 * S), (232 * S, 16 * S), (226 * S, 8 * S), (206 * S, 8 * S)],
              fill=(58, 48, 40, 255))
    d.rounded_rectangle([203 * S, 16 * S, 229 * S, 44 * S], 6 * S,
                        fill=(255, 176, 72, 255), outline=(40, 30, 22, 255), width=2 * S)
    d.ellipse([210 * S, 21 * S, 222 * S, 39 * S], fill=(255, 226, 160, 255))
    for x in [208, 216, 224]:
        d.line([x * S, 17 * S, x * S, 43 * S], fill=(90, 58, 32, 200), width=S)
    d.rectangle([206 * S, 44 * S, 226 * S, 48 * S], fill=(58, 48, 40, 255))
    return im.resize((432, 150), Image.LANCZOS)


def main() -> None:
    for key, cell in zip(EVART, cells("gen_evart.webp", 3, 6)):
        save(f"evart_{key}", fit(f"evart_{key}", cell))

    comic_im = Image.open(SRC / "gen_comic_cine.webp").convert("RGB")
    cw, ch = comic_im.width // 6, 1280 // 5
    for i, key in enumerate(COMIC):
        cell = comic_im.crop(((i % 6) * cw + 7, (i // 6) * ch + 7,
                              (i % 6 + 1) * cw - 7, (i // 6 + 1) * ch - 7))
        save(f"comic_{key}", fit(f"comic_{key}", cell))
    bw = comic_im.width // 9
    for i, key in enumerate(CINE_QTE):
        cell = comic_im.crop((i * bw + 5, 1280 + 5, (i + 1) * bw - 5, 1600 - 5))
        if key.startswith("qte"):
            w, h = target(key)
            save(key, grade(cover(magenta_key(cell), w, h)))
        else:
            save(key, fit(key, cell))

    for key, cell in zip(STAGE, cells("gen_stage.webp", 3, 3)):
        save(f"stage_{key}", fit(f"stage_{key}", cell))
        save(f"stagebn_{key}", fit(f"stagebn_{key}", cell, cy=0.52))
        save(f"illus_{key}", fit(f"illus_{key}", cell, cy=ILLUS_CY[key]))

    lt_cells = cells("gen_lt_menu.webp", 2, 3)
    for key, cell in zip(LT, lt_cells):
        lit = fit(f"scenery_lt_{key}_lit", cell)
        save(f"scenery_lt_{key}_lit", lit)
        save(f"scenery_lt_{key}_dark", dark_variant(lit))
    menu = lt_cells[5]
    save("illus_menu", fit("illus_menu", menu, cy=0.52))
    save("illus_outpost", fit("illus_outpost", menu, cy=0.62))
    save("illus_logo", logo())


if __name__ == "__main__":
    main()
