#!/usr/bin/env python3
"""場景 168 程式精繪（批次2）：地面5＋地板4＋室內牆9＋據點立面36＋
招牌31（橫招15/直招6/圖示1/雨遮9）＋圍困公車1，皆 3 倍邏輯尺寸 WebP。
構圖/模組邊界/透明範圍對齊舊 2 倍圖，顯示大小與座標不變；
平鋪圖水平無縫。輸出 char168/，由 char168Manifest 登記。
"""
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
from scene168_paint import C, Canvas, INK, mix, rgba, shade  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
HIRES = ROOT / "public/assets/sprites/hires"
OUT = ROOT / "public/assets/sprites/char168"


def size_of(key):
    with Image.open(HIRES / f"{key}.png") as im:
        return round(im.width * 1.5), round(im.height * 1.5)


def seed_of(key):
    return sum((i + 7) * b for i, b in enumerate(key.encode())) % 100000


def save(key, img):
    OUT.mkdir(parents=True, exist_ok=True)
    img.save(OUT / f"{key}.webp", quality=86, method=6)
    print(key, img.size, f"{(OUT / f'{key}.webp').stat().st_size // 1024}KB")


def canvas(key, bg=None, wrap=False):
    w, h = size_of(key)
    cv = Canvas(w, h, seed_of(key), bg)
    cv.wrap_x = wrap
    return cv


# ───────────────────────── 地面 / 地板（平鋪） ─────────────────────────

def ground(key, base, kind):
    cv = canvas(key, base, wrap=True)
    W, H = cv.W, cv.H
    cv.vgrad(0, 0, W, H, shade(base, 0.05), shade(base, -0.13))
    if kind in ("street", "asphalt"):
        # 人行道緣石帶（頂部）
        cv.rect(0, 0, W, 44, C("#6a6e68"))
        for gx in range(0, W, 128):
            cv.line(gx, 0, gx, 44, C("#43473f"), 3, 190)
        cv.rect(0, 40, W, 7, C("#8b9084"))
        cv.rect(0, 47, W, 8, C("#22261f"))
        cv.noise(24, 40, region=(0, 0, W, 44))
        if kind == "street":
            for gx in range(24, W, 192):  # 中央虛線（週期整除寬度，接縫無縫）
                cv.rect(gx, H * 0.52, 96, 11, C("#c2a04e"), 215)
                cv.speckle(7, [base], 2, 5, region=(gx, H * 0.52, 96, 11), a=170)
    elif kind == "dirt":
        for i, fy in enumerate((0.16, 0.42, 0.68, 0.9)):
            cv.rect(0, H * fy, W, 15, shade(base, -0.16), 150)
            cv.rect(0, H * fy + 15, W, 5, shade(base, 0.13), 130)
        cv.speckle(150, [C("#7d7260"), C("#57503f"), C("#8f8471")], 2, 6)
        cv.grass(0, H * 0.2, W, 22)
        cv.grass(0, H * 0.72, W, 18)
    elif kind == "concrete":
        for gx in range(0, W + 1, 192):
            cv.line(gx, 0, gx, H, shade(base, -0.3), 5, 210)
        for gy in range(0, H + 1, 154):
            cv.line(0, gy, W, gy, shade(base, -0.3), 5, 210)
        for gx in range(0, W, 192):
            for gy in range(0, H, 154):
                cv.rect(gx + 4, gy + 4, 184, 146, shade(base, cv.rng.uniform(-0.07, 0.07)), 80)
        cv.stains(7, C("#24261f"), 74, 30, 96)
        for gx in range(0, W, 192):
            cv.grass(gx - 14, 154, 28, 6)
            cv.grass(gx - 14, 308, 28, 5)
    elif kind == "court":
        for fy in (0.3, 0.72):
            cv.rect(0, H * fy, W, 10, C("#cfd0c2"), 190)
            cv.speckle(16, [base], 2, 5, region=(0, H * fy, W, 10), a=160)
        cv.stains(6, C("#4c3d2c"), 60, 26, 84)
        for _ in range(26):  # 落葉
            x, y = cv.rng.uniform(0, W), cv.rng.uniform(0, H)
            cv.ellipse(x, y, cv.rng.uniform(13, 24), cv.rng.uniform(7, 12),
                       cv.rng.choice([C("#8a5f36"), C("#77512e"), C("#96703f")]), 225,
                       oc=C("#4c3822"), ow=2)
    cv.noise(26, 30)
    cv.speckle(190, [shade(base, 0.26), shade(base, -0.3)], 1.2, 3.4, a=150)
    for _ in range(6):
        cv.crack(cv.rng.uniform(0, W), cv.rng.uniform(H * 0.15, H * 0.8),
                 cv.rng.uniform(70, 190), a=150)
    cv.speckle(110, [shade(base, 0.22), shade(base, -0.24), C("#8b8d80")], 1.5, 4.5, a=170)
    cv.stains(6, C("#20241e"), 46, 34, 110)
    return cv.img


def floor(key, kind):
    bases = {"tile": C("#777c76"), "linoleum": C("#6d7a68"),
             "wood": C("#6e5138"), "checker": C("#8d8d84")}
    base = bases[kind]
    cv = canvas(key, base, wrap=True)
    W, H = cv.W, cv.H
    cv.vgrad(0, 0, W, H, shade(base, 0.04), shade(base, -0.14))
    if kind == "tile":
        for gy in range(0, H, 77):
            for gx in range(0, W, 128):
                cv.rect(gx + 3, gy + 3, 122, 71, shade(base, cv.rng.uniform(-0.06, 0.08)), 110)
                cv.line(gx + 3, gy + 3, gx + 125, gy + 3, shade(base, 0.2), 2, 140)
        for gx in range(0, W + 1, 128):
            cv.line(gx, 0, gx, H, C("#3f4440"), 5, 220)
        for gy in range(0, H + 1, 77):
            cv.line(0, gy, W, gy, C("#3f4440"), 5, 220)
        cv.crack(W * 0.3, 0, 210, a=170)
    elif kind == "checker":
        for gy in range(0, H, 77):
            for gx in range(0, W, 96):
                dark = ((gx // 96) + (gy // 77)) % 2
                c = C("#4a443c") if dark else C("#b0aca0")
                cv.rect(gx + 2, gy + 2, 92, 73, shade(c, cv.rng.uniform(-0.05, 0.05)))
                cv.line(gx + 2, gy + 2, gx + 94, gy + 2, shade(c, 0.18), 2, 150)
        for gx in range(0, W + 1, 96):
            cv.line(gx, 0, gx, H, C("#33302a"), 4, 210)
        for gy in range(0, H + 1, 77):
            cv.line(0, gy, W, gy, C("#33302a"), 4, 210)
    elif kind == "wood":
        for gy in range(0, H, 42):
            cv.rect(0, gy, W, 42, shade(base, cv.rng.uniform(-0.08, 0.08)), 120)
            cv.line(0, gy, W, gy, C("#3c2b1c"), 4, 225)
            for _ in range(7):  # 木紋
                wy = gy + cv.rng.uniform(7, 35)
                cv.line(0, wy, W, wy + cv.rng.uniform(-3, 3), shade(base, -0.2), 2, 90)
            joint = (gy // 42 % 3) * 256 + 128
            cv.line(joint, gy, joint, gy + 42, C("#3c2b1c"), 4, 220)
            cv.ellipse(cv.rng.uniform(0, W), gy + 12, 17, 10, shade(base, -0.3), 160)
    else:  # linoleum
        cv.noise(44, 60)
        cv.stains(9, C("#57644f"), 66, 40, 130)
        cv.stains(6, C("#8b9480"), 52, 30, 100)
        for _ in range(12):  # 刮痕
            x, y = cv.rng.uniform(0, W), cv.rng.uniform(0, H)
            cv.line(x, y, x + cv.rng.uniform(-90, 90), y + cv.rng.uniform(-26, 26),
                    C("#3e463c"), 2, 110)
    cv.noise(22, 48)
    cv.speckle(60, [shade(base, -0.26), shade(base, 0.18)], 1.5, 4, a=130)
    cv.stains(5, C("#2c2e26"), 40, 30, 96)
    return cv.img


# ───────────────────────── 室內牆（平鋪） ─────────────────────────

def interior(key, kind):
    cv = canvas(key, C("#6a6e66"), wrap=True)
    W, H = cv.W, cv.H
    if kind == "store":
        cv.wall(0, 0, W, H, C("#7e8478"), "plaster")
        cv.rect(0, 18, W, 12, C("#4c524e"))
        for gx in range(60, W, 144):
            cv.rect(gx, 12, 26, 24, C("#39403c"))
        for i in range(4):  # 冷藏櫃列（週期 288）
            x = i * 288 + 18
            cv.box(x, H * 0.24, 252, H * 0.76, C("#9aa39c"), ow=4)
            cv.vgrad(x + 14, H * 0.30, 224, H * 0.52, C("#5d7d84"), C("#2c4248"))
            for sy in np.linspace(H * 0.38, H * 0.74, 4):
                cv.line(x + 16, sy, x + 236, sy, C("#c8d4d2"), 4, 190)
                for bx in np.linspace(x + 30, x + 214, 7):
                    cv.rect(bx, sy - 26, 17, 26, cv.rng.choice(
                        [C("#a85f46"), C("#7d8b5e"), C("#b8a05e"), C("#6e7f96")]), 235)
            cv.line(x + 126, H * 0.30, x + 126, H * 0.82, C("#39403c"), 6)
            cv.rect(x + 14, H * 0.86, 224, H * 0.10, C("#565e58"))
    elif kind == "ward":
        cv.wall(0, 0, W, H * 0.52, C("#b8b4a4"), "plaster")
        cv.wall(0, H * 0.52, W, H * 0.48, C("#5f7d62"), "tile", cell=36)
        cv.rect(0, H * 0.52 - 6, W, 12, C("#46564a"))
        cv.rect(0, H * 0.60, W, 13, C("#8a6f4e"))  # 扶手
        cv.rect(0, H * 0.60, W, 4, C("#b89468"))
        for gx in (144, 432, 720, 1008):
            cv.box(gx, H * 0.14, 84, 46, C("#cfccc0"), ow=3)
            cv.line(gx + 12, H * 0.14 + 16, gx + 72, H * 0.14 + 16, C("#7d8272"), 4, 180)
            cv.line(gx + 12, H * 0.14 + 30, gx + 56, H * 0.14 + 30, C("#7d8272"), 4, 150)
    elif kind == "precinct":
        cv.wall(0, 0, W, H * 0.56, C("#66727c"), "plaster")
        cv.wall(0, H * 0.56, W, H * 0.44, C("#5a4c3e"), "block", cell=44)
        cv.rect(0, H * 0.56 - 5, W, 10, C("#39424c"))
        for i in range(4):
            cv.window(i * 288 + 44, H * 0.08, 200, H * 0.40, "blinds")
            cv.ellipse(i * 288 + 128, H * 0.66, 32, 32, C("#d8d2b8"), oc=INK, ow=3)
            cv.ellipse(i * 288 + 136, H * 0.66 + 6, 16, 16, C("#f2ecd4"))
    elif kind == "house":
        cv.wall(0, 0, W, H * 0.72, C("#a9b09a"), "plaster")
        for gy in range(26, int(H * 0.72), 52):  # 壁紙菱紋
            for gx in range(26 + (gy // 52 % 2) * 26, W, 52):
                cv.poly([(gx, gy - 13), (gx + 10, gy), (gx, gy + 13), (gx - 10, gy)],
                        C("#8b9678"), a=130)
                cv.ellipse(gx - 3, gy - 3, 6, 6, C("#77845f"), 150)
        cv.wall(0, H * 0.72, W, H * 0.28, C("#5e4a36"), "block", cell=52)
        cv.rect(0, H * 0.72 - 6, W, 12, C("#43331f"))
        wx = W / 2 - 105
        cv.window(wx, H * 0.10, 210, H * 0.56, "dark")
        for side in (-1, 1):  # 紅窗簾
            cx = W / 2 + side * 105
            pts = [(cx, H * 0.06), (cx + side * 62, H * 0.08), (cx + side * 48, H * 0.66),
                   (cx + side * 8, H * 0.70)]
            cv.poly(pts, C("#8a3d38"), oc=C("#4c201e"), ow=3)
            for f in (0.25, 0.55, 0.82):
                cv.line(cx + side * 62 * f, H * 0.08, cx + side * 40 * f, H * 0.66,
                        C("#5e2926"), 5, 190)
        cv.line(wx - 66, H * 0.05, wx + 276, H * 0.05, C("#3c3428"), 7)
    elif kind == "garage":
        cv.wall(0, 0, W, H, C("#6e7470"), "corrugated")
        for i in range(2):
            cv.window(i * 576 + 150, H * 0.07, 276, H * 0.17, "dark")
        bx, by, bw, bh = 130, H * 0.36, 470, H * 0.52  # 工具洞洞板
        cv.box(bx, by, bw, bh, C("#9a968a"), ow=4)
        for gy in np.linspace(by + 16, by + bh - 16, 7):
            for gx in np.linspace(bx + 18, bx + bw - 18, 15):
                cv.ellipse(gx - 3, gy - 3, 6, 6, C("#55534a"))
        # 工具剪影：扳手/榔頭/螺絲起子/鉗子
        cv.line(bx + 70, by + 36, bx + 70, by + bh - 44, C("#3c4148"), 13)
        cv.ellipse(bx + 52, by + 18, 37, 37, C("#3c4148"))
        cv.ellipse(bx + 61, by + 27, 19, 19, C("#9a968a"))
        cv.rect(bx + 150, by + 30, 92, 34, C("#3c4148"))
        cv.line(bx + 196, by + 60, bx + 196, by + bh - 40, C("#7d5f40"), 14)
        for tx in (310, 382):
            cv.line(bx + tx, by + 34, bx + tx, by + bh * 0.55, C("#3c4148"), 9)
            cv.rect(bx + tx - 11, by + bh * 0.55, 22, bh * 0.3, C("#8a4a36"))
        cv.stains(6, C("#2e322c"), 60, 30, 100)
    elif kind == "bunker":
        cv.wall(0, 0, W, H, C("#767a70"), "concrete", cell=40)
        mx, my = W * 0.58, H * 0.12  # 地圖紙
        cv.box(mx, my, 300, H * 0.52, C("#c9c2ae"), ow=3)
        for _ in range(9):
            x0, y0 = mx + cv.rng.uniform(16, 260), my + cv.rng.uniform(12, H * 0.44)
            cv.line(x0, y0, x0 + cv.rng.uniform(-70, 70), y0 + cv.rng.uniform(-34, 34),
                    C("#7d7a6a"), 3, 190)
        cv.ellipse(mx + 196, my + 40, 34, 34, C("#a85f46"), 90, oc=C("#8a4a36"), ow=3)
        for i, (nx, ny) in enumerate(((W * 0.86, H * 0.2), (W * 0.9, H * 0.42), (W * 0.2, H * 0.3))):
            cv.box(nx, ny, 74, 96, C("#d2cdbd"), ow=3)
            for ly in range(16, 84, 17):
                cv.line(nx + 11, ny + ly, nx + 63, ny + ly, C("#8b8878"), 4, 180)
        cv.sandbags(-20, H - 56, W + 40, rows=3)
        cv.stains(7, C("#3c4038"), 66, 30, 104)
    elif kind == "warehouse":
        cv.wall(0, 0, W, H, C("#6a7068"), "corrugated")
        for unit in range(2):  # 貨架（週期 576）
            x = unit * 576 + 56
            frame = C("#4e6e8a") if unit == 0 else C("#b08a3e")
            for px in (x, x + 452):
                cv.rect(px, H * 0.08, 17, H * 0.92, frame)
                cv.rect(px, H * 0.08, 5, H * 0.92, shade(frame, 0.22))
            for level in range(4):
                sy = H * (0.30 + level * 0.225)
                cv.rect(x - 6, sy, 482, 13, shade(frame, -0.16))
                bx = x + 22
                while bx < x + 400:
                    bw = cv.rng.uniform(56, 96)
                    bh = H * cv.rng.uniform(0.13, 0.19)
                    c = cv.rng.choice([C("#9a7a5e"), C("#8a6c52"), C("#a8896a"), C("#7d7264")])
                    cv.box(bx, sy - bh, bw, bh, c, ow=3)
                    cv.line(bx, sy - bh + 13, bx + bw, sy - bh + 13, shade(c, -0.26), 3, 180)
                    bx += bw + 13
    elif kind == "lobby":
        cv.wall(0, 0, W, H, C("#565c5c"), "concrete", cell=44)
        for i in range(2):  # 玻璃帷幕＋柱（週期 576）
            x = i * 576
            cv.vgrad(x + 66, 0, 444, H, C("#2c3c42"), C("#141e24"))
            cv.poly([(x + 130, H), (x + 330, 0), (x + 420, 0), (x + 220, H)], (170, 200, 205), 40)
            cv.poly([(x + 300, H), (x + 470, 0), (x + 510, 0), (x + 340, H)], (170, 200, 205), 30)
            for gx in np.linspace(x + 66, x + 510, 5):
                cv.line(gx, 0, gx, H, C("#22282a"), 9)
            cv.line(x + 66, H * 0.34, x + 510, H * 0.34, C("#22282a"), 7)
            cv.wall(x, 0, 66, H, C("#7d8078"), "concrete", cell=36)
            cv.rect(x + 60, 0, 8, H, C("#333836"))
    elif kind == "classroom":
        cv.wall(0, 0, W, H * 0.62, C("#b5b0a0"), "plaster")
        cv.wall(0, H * 0.62, W, H * 0.38, C("#4e6a54"), "block", cell=48)
        cv.rect(0, H * 0.62 - 6, W, 12, C("#39493e"))
        for i in range(2):  # 門＋窗（週期 576）
            x = i * 576
            cv.door(x + 44, H * 0.24, 118, H * 0.76, C("#7d6a52"), "wood")
            cv.window(x + 216, H * 0.12, 300, H * 0.44, "dark")
            cv.box(x + 70, H * 0.08, 66, 30, C("#cfccc0"), ow=3)
    cv.noise(20, 54)
    cv.stains(6, C("#34382f"), 44, 30, 104)
    cv.bottom_grime(H - 46, 46, a=90)
    return cv.img


# ───────────────────────── 招牌 / 雨遮 / 公車 ─────────────────────────

def sign_sheet(key, style, vertical=False):
    w, h = size_of(key)
    cv = Canvas(w, h, seed_of(key))
    fw, fh = w // 2, h // 2
    faces = {"box": C("#e6e2d4"), "tin": C("#c9cbc2"), "cracked": C("#dcd8ca"),
             "faded": C("#d5cfbc"), "wood": C("#a8845e")}
    face = faces[style]
    for idx in range(4):
        x, y = (idx % 2) * fw, (idx // 2) * fh
        if idx < 2:  # 框（透明中心，疊在面上）
            cv.d.rectangle([x + 2, y + 2, x + fw - 3, y + fh - 3], outline=rgba(INK), width=5)
            cv.d.rectangle([x + 9, y + 9, x + fw - 10, y + fh - 10],
                           outline=rgba((70, 74, 70), 200), width=3)
            for cx, cy in ((x + 14, y + 14), (x + fw - 14, y + 14),
                           (x + 14, y + fh - 14), (x + fw - 14, y + fh - 14)):
                cv.ellipse(cx - 4, cy - 4, 8, 8, C("#3c403c"))
            if idx == 1:  # 破損框：缺口＋裂紋
                cv.d.rectangle([x + fw * 0.62, y, x + fw * 0.8, y + 10], fill=(0, 0, 0, 0))
                cv.crack(x + fw * 0.3, y + 4, fh * 0.5, a=200)
        else:  # 面（亮/暗，程式染色）
            base = face if idx == 2 else shade(face, -0.52)
            cv.vgrad(x + 3, y + 3, fw - 6, fh - 6, shade(base, 0.10), shade(base, -0.12))
            if style == "wood":
                lines = 9 if vertical else 4
                for i in range(1, lines):
                    if vertical:
                        cv.line(x + fw * i / lines, y + 6, x + fw * i / lines, y + fh - 6,
                                shade(base, -0.28), 3, 180)
                    else:
                        cv.line(x + 6, y + fh * i / lines, x + fw - 6, y + fh * i / lines,
                                shade(base, -0.28), 3, 180)
            elif style == "tin":
                for i in range(1, 6):
                    if vertical:
                        cv.line(x + 6, y + fh * i / 6, x + fw - 6, y + fh * i / 6,
                                shade(base, -0.2), 2, 150)
                    else:
                        cv.line(x + fw * i / 6, y + 6, x + fw * i / 6, y + fh - 6,
                                shade(base, -0.2), 2, 130)
            elif style == "cracked":
                cv.crack(x + fw * 0.24, y + 8, fh * 0.72, a=190)
                cv.crack(x + fw * 0.72, y + fh - 8, fh * 0.5, a=170)
                cv.stains(3, C("#6e6a5a"), 60, 12, 40, region=(x, y, fw, fh))
            elif style == "faded":
                cv.stains(5, C("#b0a888"), 80, 16, 56, region=(x, y, fw, fh))
            cv.streaks(4, (x + 14, x + fw - 14), y + fh * 0.3, fh * 0.62, C("#6e6250"), 52)
            cv.noise(16, 34, region=(x + 3, y + 3, fw - 6, fh - 6))
    return cv.img


def sign_icons():
    cv = Canvas(768, 48, 42)
    names = ["cross", "wrench", "scissors", "bowl", "cup", "glasses", "coin", "pc",
             "betel", "rice", "hammer", "gourd", "mic", "book", "bed", "clover"]
    for i, name in enumerate(names):
        x = i * 48
        c = {"cross": C("#3e9e52"), "coin": C("#d8a838"), "betel": C("#4e8a4a"),
             "clover": C("#3e9e52"), "gourd": C("#c89038")}.get(name, C("#4c565e"))
        oc = shade(c, -0.45)
        if name == "cross":
            cv.rect(x + 17, 6, 14, 36, c); cv.rect(x + 6, 17, 36, 14, c)
            cv.d.rectangle([x + 17, 6, x + 30, 41], outline=rgba(oc), width=3)
            cv.d.rectangle([x + 6, 17, x + 41, 30], outline=rgba(oc), width=3)
        elif name == "wrench":
            cv.line(x + 14, 38, x + 32, 18, c, 10)
            cv.ellipse(x + 26, 4, 19, 19, c, oc=oc, ow=3)
            cv.poly([(x + 38, 2), (x + 47, 10), (x + 36, 16)], (0, 0, 0), a=0)
            cv.ellipse(x + 32, 10, 8, 8, (0, 0, 0), a=0)
        elif name == "scissors":
            cv.line(x + 12, 34, x + 38, 8, C("#9aa4a8"), 5)
            cv.line(x + 36, 34, x + 12, 8, C("#9aa4a8"), 5)
            cv.d.ellipse([x + 5, 31, x + 20, 44], outline=rgba(C("#c84a3e")), width=5)
            cv.d.ellipse([x + 28, 31, x + 43, 44], outline=rgba(C("#c84a3e")), width=5)
        elif name in ("bowl", "rice"):
            cv.poly([(x + 5, 22), (x + 43, 22), (x + 36, 40), (x + 12, 40)], C("#8a4a3e"), oc=oc, ow=3)
            cv.ellipse(x + 9, 13, 30, 13, C("#f0ead8"), oc=C("#b8b09a"), ow=2)
            for sx in (16, 24, 32):
                cv.line(x + sx, 10, x + sx + 3, 3, C("#b8c0bc"), 3, 200)
        elif name == "cup":
            cv.box(x + 8, 16, 26, 24, C("#e2ded2"), ow=3)
            cv.d.arc([x + 30, 20, x + 44, 36], -80, 80, fill=rgba(C("#8a8d84")), width=5)
            cv.rect(x + 8, 16, 26, 7, C("#6e4a30"))
            for sx in (15, 23):
                cv.line(x + sx, 12, x + sx + 3, 4, C("#b8c0bc"), 3, 200)
        elif name == "glasses":
            for gx in (5, 27):
                cv.d.rounded_rectangle([x + gx, 16, x + gx + 16, 33], 5,
                                       fill=rgba(C("#9fc4cc"), 190), outline=rgba(INK), width=3)
            cv.line(x + 21, 22, x + 27, 22, INK, 4)
        elif name == "coin":
            cv.ellipse(x + 7, 7, 34, 34, c, oc=oc, ow=3)
            cv.ellipse(x + 14, 14, 20, 20, shade(c, 0.16), oc=oc, ow=2)
            cv.rect(x + 20, 20, 8, 8, shade(c, -0.3))
        elif name == "pc":
            cv.box(x + 5, 8, 38, 27, C("#2c424e"), ow=3)
            cv.rect(x + 10, 13, 28, 17, C("#7db4c4"))
            cv.line(x + 24, 35, x + 24, 41, INK, 5)
            cv.line(x + 13, 42, x + 35, 42, INK, 5)
        elif name == "betel":
            cv.poly([(x + 8, 40), (x + 14, 12), (x + 34, 5), (x + 42, 14), (x + 24, 38)],
                    c, oc=oc, ow=3)
            cv.line(x + 12, 38, x + 36, 10, shade(c, -0.3), 3, 200)
            cv.ellipse(x + 30, 30, 13, 13, C("#a85f46"), oc=C("#6e3c2c"), ow=2)
        elif name == "hammer":
            cv.line(x + 16, 42, x + 30, 20, C("#8a6a44"), 9)
            cv.box(x + 18, 6, 26, 15, C("#6d767e"), ow=3)
        elif name == "gourd":
            cv.ellipse(x + 15, 5, 18, 17, c, oc=oc, ow=3)
            cv.ellipse(x + 9, 19, 30, 24, c, oc=oc, ow=3)
            cv.rect(x + 20, 2, 8, 6, C("#6e4a26"))
        elif name == "mic":
            cv.ellipse(x + 15, 4, 18, 22, C("#3c4148"), oc=INK, ow=3)
            for ly in (10, 16, 22):
                cv.line(x + 17, ly, x + 31, ly, C("#8a949c"), 3)
            cv.line(x + 24, 26, x + 24, 43, C("#5d4a36"), 8)
        elif name == "book":
            cv.poly([(x + 24, 12), (x + 8, 7), (x + 8, 38), (x + 24, 42)], C("#e8e2d2"), oc=INK, ow=3)
            cv.poly([(x + 24, 12), (x + 40, 7), (x + 40, 38), (x + 24, 42)], C("#d8d2c0"), oc=INK, ow=3)
            cv.line(x + 24, 12, x + 24, 42, INK, 3)
            for ly in (16, 23, 30):
                cv.line(x + 12, ly, x + 20, ly + 2, C("#8b8878"), 3)
                cv.line(x + 28, ly + 2, x + 36, ly, C("#8b8878"), 3)
        elif name == "bed":
            cv.box(x + 4, 12, 7, 30, C("#7d5f40"), ow=2)
            cv.box(x + 4, 26, 40, 11, C("#b8bcc0"), ow=3)
            cv.rect(x + 11, 20, 15, 9, C("#e8e4da"))
            cv.rect(x + 26, 24, 18, 13, C("#7d8b96"))
            cv.line(x + 8, 37, x + 8, 43, INK, 4)
            cv.line(x + 40, 37, x + 40, 43, INK, 4)
        elif name == "clover":
            for cx, cy in ((17, 15), (31, 15), (17, 29), (31, 29)):
                cv.ellipse(x + cx - 9, cy - 9, 18, 18, c, oc=oc, ow=2)
            cv.line(x + 24, 30, x + 19, 44, shade(c, -0.3), 5)
    return cv.img


def awning(key, color):
    w, h = size_of(key)
    cv = Canvas(w, h, seed_of(key))
    cv.awning_stripes(2, 1, w - 4, h - 4, color)
    cv.noise(18, 30)
    return cv.img


def siege_bus():
    key = "scenery_siege_bus"
    w, h = size_of(key)
    cv = Canvas(w, h, seed_of(key))
    body = C("#b08d4e")
    x0, y0, bw, bh = 26, 30, w - 52, h - 96
    cv.ellipse(x0 + 30, y0 + bh - 6, bw - 60, 30, (18, 22, 20), 110)  # 地影
    cv.d.rounded_rectangle([x0, y0, x0 + bw, y0 + bh], 34, fill=rgba(body), outline=rgba(INK), width=5)
    cv.vgrad(x0 + 6, y0 + 6, bw - 12, bh * 0.4, shade(body, 0.16), body, a=200)
    cv.vgrad(x0 + 6, y0 + bh * 0.68, bw - 12, bh * 0.3, body, shade(body, -0.2), a=200)
    # 車頂冷氣艙＋目的地牌（空白）
    for px in (x0 + bw * 0.3, x0 + bw * 0.62):
        cv.d.rounded_rectangle([px, y0 - 16, px + 150, y0 + 14], 12,
                               fill=rgba(shade(body, -0.06)), outline=rgba(INK), width=4)
        for vx in np.linspace(px + 16, px + 134, 6):
            cv.line(vx, y0 - 8, vx, y0 + 6, shade(body, -0.34), 4, 200)
    cv.sign_board(x0 + 128, y0 + 10, 190, 30, C("#3c4442"))
    # 車窗列（逐窗框）
    win_y, win_h = y0 + 52, bh * 0.32
    n = 8
    for i in range(n):
        wx = x0 + 136 + i * (bw - 188) / n
        ww = (bw - 188) / n - 14
        cv.box(wx, win_y, ww, win_h, C("#2c383e"), ow=5)
        cv.vgrad(wx + 7, win_y + 7, ww - 14, win_h - 14, C("#4c6068"), C("#1a242a"))
        cv.poly([(wx + 10, win_y + win_h - 9), (wx + 36, win_y + 9), (wx + 52, win_y + 9),
                 (wx + 26, win_y + win_h - 9)], (190, 215, 220), 52)
        if i % 3 == 1:
            cv.line(wx + 8, win_y + win_h * 0.55, wx + ww - 8, win_y + win_h * 0.55, C("#222c30"), 5, 220)
    cv.window(x0 + 30, win_y, 82, win_h, "dark")  # 駕駛窗
    # 車門
    cv.box(x0 + 28, win_y + win_h + 14, 86, bh - win_h - 44, shade(body, -0.08), ow=4)
    cv.line(x0 + 71, win_y + win_h + 14, x0 + 71, y0 + bh - 30, INK, 4)
    cv.window(x0 + 38, win_y + win_h + 24, 66, 62, "dark")
    # 紅條紋＋裙板
    cv.rect(x0 + 6, y0 + bh * 0.62, bw - 12, 17, C("#9e4636"))
    cv.rect(x0 + 6, y0 + bh * 0.62 + 21, bw - 12, 8, C("#9e4636"), 200)
    cv.rect(x0 + 6, y0 + bh - 26, bw - 12, 20, shade(body, -0.24))
    for gx in np.linspace(x0 + 150, x0 + bw - 60, 8):  # 車身分格
        cv.line(gx, y0 + bh * 0.52, gx, y0 + bh - 28, shade(body, -0.3), 3, 150)
    # 燈具/保險桿/後視鏡
    cv.ellipse(x0 + 8, y0 + bh * 0.6, 22, 26, C("#e8ddba"), oc=INK, ow=3)
    cv.ellipse(x0 + bw - 30, y0 + bh * 0.6, 22, 26, C("#b8543e"), oc=INK, ow=3)
    cv.box(x0 - 8, y0 + bh - 34, 44, 24, C("#5d6660"), ow=3)
    cv.box(x0 + bw - 36, y0 + bh - 34, 44, 24, C("#5d6660"), ow=3)
    cv.line(x0 + 26, win_y + 8, x0 + 2, win_y - 16, INK, 6)
    cv.box(x0 - 12, win_y - 34, 26, 34, C("#39403c"), ow=3)
    # 輪子
    for cx in (x0 + 168, x0 + bw - 168):
        cv.ellipse(cx - 58, y0 + bh - 58, 116, 116, C("#1e2222"), oc=INK, ow=4)
        cv.ellipse(cx - 34, y0 + bh - 34, 68, 68, C("#4c524e"), oc=INK, ow=3)
        cv.ellipse(cx - 13, y0 + bh - 13, 26, 26, C("#8b928a"), oc=INK, ow=2)
        for ang in np.linspace(0, math.tau, 6)[:-1]:
            cv.ellipse(cx + math.cos(ang) * 24 - 6, y0 + bh + math.sin(ang) * 24 - 6, 12, 12,
                       C("#2c302e"))
        cv.d.arc([cx - 66, y0 + bh - 66, cx + 66, y0 + bh + 66], 180, 360,
                 fill=rgba(INK), width=7)
    cv.streaks(12, (x0 + 60, x0 + bw - 60), y0 + bh * 0.44, bh * 0.48, C("#6e4a30"), 70)
    cv.stains(8, C("#5e4a30"), 58, 24, 80, region=(x0 + 30, y0 + bh * 0.5, bw - 60, bh * 0.48))
    cv.noise(24, 44, region=(x0, y0, bw, bh))
    cv.speckle(50, [C("#7d5a34"), shade(body, -0.3)], 1.5, 4,
               region=(x0 + 20, y0 + bh * 0.55, bw - 40, bh * 0.42), a=150)
    return cv.img


# ───────────────────────── 主流程（立面在 fac 模組） ─────────────────────────

def main():
    for name, base, kind in [
            ("street", C("#3d4145"), "street"), ("dirt", C("#5d5342"), "dirt"),
            ("concrete", C("#6d6e66"), "concrete"), ("court", C("#65584a"), "court"),
            ("asphalt", C("#3a3e42"), "asphalt")]:
        save(f"scenery_ground_{name}", ground(f"scenery_ground_{name}", base, kind))
    for kind in ("tile", "linoleum", "wood", "checker"):
        save(f"scenery_floor_{kind}", floor(f"scenery_floor_{kind}", kind))
    for kind in ("store", "ward", "precinct", "house", "garage", "bunker",
                 "warehouse", "lobby", "classroom"):
        save(f"scenery_int_{kind}", interior(f"scenery_int_{kind}", kind))
    for style in ("box", "tin", "cracked", "faded", "wood"):
        for wdt in (112, 140, 176):
            save(f"sign_{style}_{wdt}", sign_sheet(f"sign_{style}_{wdt}", style))
    for style in ("box", "tin", "cracked"):
        for wdt in (18, 22):
            save(f"vsign_{style}_{wdt}", sign_sheet(f"vsign_{style}_{wdt}", style, vertical=True))
    save("sign_icons", sign_icons())
    for cname, col in (("red", C("#a84a3e")), ("green", C("#4e7d5a")), ("blue", C("#46648a"))):
        for wdt in (136, 170, 204):
            save(f"awning_{cname}_{wdt}", awning(f"awning_{cname}_{wdt}", col))
    save("scenery_siege_bus", siege_bus())
    import make_scene168_fac as fac
    fac.main(save, canvas)


if __name__ == "__main__":
    main()
