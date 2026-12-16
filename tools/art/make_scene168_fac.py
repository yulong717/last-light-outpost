"""據點立面模組 36（批次2程式精繪）：構圖/透明上界對齊舊 2 倍圖，
3 倍邏輯尺寸、灰綠末日色票、左上光、空白牌面（字由程式疊）。"""
import math

import numpy as np

from scene168_paint import C, INK, shade


def _finish(cv, save, key, grime=True):
    cv.noise(20, 46)
    cv.speckle(70, [(40, 44, 40), (150, 152, 140)], 1.2, 3.2, a=90)
    import numpy as np
    from PIL import Image
    arr = np.array(cv.img).astype(np.float32)
    gray = arr[:, :, :3].mean(axis=2, keepdims=True)
    arr[:, :, :3] = np.clip((gray + (arr[:, :, :3] - gray) * 0.9) * 0.92, 0, 255)
    cv.img = Image.fromarray(arr.astype(np.uint8), "RGBA")
    if grime:
        cv.bottom_grime(cv.H - 90, 90, a=96)
    save(key, cv.img)


def main(save, canvas):
    # ── 巷弄磚牆 ──
    for i in (1, 2, 3):
        key = f"scenery_fac_alley_{i}"
        cv = canvas(key)
        W, H, top = cv.W, cv.H, 90
        cv.wall(0, top, W, H - top, C("#6e4a42"), "brick", cell=34)
        # 破損牆頂
        for gx in range(0, W, 34):
            hh = cv.rng.uniform(0, 26)
            cv.rect(gx, top - hh, 34, hh + 4, shade(C("#6e4a42"), cv.rng.uniform(-0.14, 0.1)))
            cv.line(gx, top - hh, gx + 34, top - hh, INK, 3, 200)
        cv.pipe(W * 0.86, top + 6, H - top - 6)
        if i == 1:
            cv.window(W * 0.10, top + 74, 150, 140, "bars")
            cv.window(W * 0.56, top + 74, 150, 140, "bars")
            cv.box(W * 0.13, top + 238, 96, 62, C("#7d8478"), ow=3)
            for vy in np.linspace(top + 250, top + 288, 4):
                cv.line(W * 0.13 + 10, vy, W * 0.13 + 86, vy, C("#454c44"), 4)
            cv.ac_unit(W * 0.58, top + 240, 104)
        elif i == 2:
            cv.sign_board(W * 0.30, top + 56, W * 0.42, 62, C("#a84a3e"))
            cv.shutter(W * 0.30, top + 140, W * 0.42, H - top - 140, C("#7d6a52"))
            cv.window(W * 0.06, top + 84, 104, 126, "bars")
        else:
            cv.door(W * 0.42, top + 196, 168, H - top - 196, C("#8b8d84"))
            cv.window(W * 0.47, top + 226, 118, 84, "broken")
            cv.pipe(W * 0.14, top + 6, H - top - 6)
        cv.crack(W * 0.24, top + 30, 200)
        cv.stains(6, C("#33261f"), 64, 30, 100)
        cv.grass(0, H - 4, W, 18)
        _finish(cv, save, key)

    # ── 加油站 ──
    key = "scenery_fac_gas_canopy"
    cv = canvas(key); W, H = cv.W, cv.H
    cv.box(10, 26, W - 20, 118, C("#b8bcb2"), ow=5)
    cv.rect(10, 26, W - 20, 34, C("#d2d5ca"))
    cv.rect(10, 96, W - 20, 15, C("#a84a3e"))
    cv.rect(10, 118, W - 20, 26, C("#7d8b96"))
    cv.sign_board(W * 0.34, 6, W * 0.32, 34, C("#e2ded2"))
    for px in (W * 0.16, W * 0.78):
        cv.rect(px, 144, 42, H - 170, C("#8b949a"))
        cv.rect(px, 144, 11, H - 170, C("#c2c8c4"))
        cv.rect(px - 26, H - 30, 94, 30, C("#5d6660"))
        cv.d.rectangle([px, 144, px + 42, H - 26], outline=(26, 32, 30, 255), width=4)
    for lx in np.linspace(W * 0.2, W * 0.8, 4):
        cv.ellipse(lx - 17, 146, 34, 13, C("#e8ddba"), oc=INK, ow=2)
    for px in (W * 0.34, W * 0.58):  # 加油機
        cv.box(px, H - 176, 76, 150, C("#b8bcb2"), ow=4)
        cv.rect(px + 10, H - 162, 56, 52, C("#2c424e"))
        cv.rect(px + 10, H - 162, 56, 20, C("#7db4c4"), 200)
        cv.rect(px + 10, H - 100, 56, 14, C("#a84a3e"))
        cv.wire(px + 76, H - 150, px + 104, H - 60, sag=8, wdt=6)
    cv.rect(0, H - 8, W, 8, C("#4c524e"))
    _finish(cv, save, key)

    key = "scenery_fac_gas_garage"
    cv = canvas(key); W, H, top = cv.W, cv.H, 198
    cv.wall(8, top, W - 16, H - top, C("#7d8b96"), "plaster")
    cv.box(30, top - 6, W - 60, 56, C("#a9b2ae"), ow=4)
    cv.sign_board(58, top + 4, W - 116, 36, C("#e2ded2"))
    cv.shutter(36, top + 104, W * 0.4, H - top - 104, C("#8b949a"))
    cv.shutter(W * 0.54, top + 104, W * 0.4, H - top - 104, C("#828e96"))
    cv.crack(W * 0.5, top + 60, 130)
    _finish(cv, save, key)

    key = "scenery_fac_gas_pole"
    cv = canvas(key); W, H = cv.W, cv.H
    cv.rect(W / 2 - 13, 300, 26, H - 300, C("#5d6a72"))
    cv.rect(W / 2 - 13, 300, 8, H - 300, C("#93a2a8"))
    cv.box(6, 8, W - 12, 296, C("#33505e"), ow=5)
    cv.sign_board(18, 22, W - 36, 62, C("#e8e4d4"))
    for i in range(4):
        y = 102 + i * 50
        cv.rect(18, y, W - 36, 40, C("#22363f"))
        cv.d.rectangle([18, y, W - 18, y + 40], outline=(26, 32, 30, 255), width=3)
        for gx in np.linspace(30, W - 34, 4):
            cv.rect(gx, y + 9, 15, 22, C("#c8d8ce"), 190)
    cv.rect(W / 2 - 34, H - 26, 68, 26, C("#4c5652"))
    _finish(cv, save, key)

    key = "scenery_fac_gas_store"
    cv = canvas(key); W, H, top = cv.W, cv.H, 246
    cv.wall(14, top + 64, W - 28, H - top - 64, C("#c9c6b8"), "plaster")
    cv.box(0, top, W, 72, C("#4e7d5a"), ow=4)
    cv.rect(0, top + 52, W, 13, C("#c46a3e"))
    cv.sign_board(W * 0.24, top + 12, W * 0.52, 36, C("#e8f0e2"))
    cv.window(38, top + 104, W * 0.52, H - top - 190, "lit")
    cv.door(W * 0.66, top + 104, W * 0.24, H - top - 104, C("#7d8b96"), "glass")
    cv.rect(14, H - 62, W - 28, 62, C("#a9a698"))
    _finish(cv, save, key)

    # ── 住宅 ──
    homes = [
        (1, C("#93a3a8"), "tile", "shutter"), (2, C("#7fa08a"), "tile", "laundry"),
        (3, C("#8a6a52"), "tile", "plants"), (4, C("#aeb8b4"), "tile", "balcony")]
    for i, base, pat, kind in homes:
        key = f"scenery_fac_homes_{i}"
        cv = canvas(key); W, H = cv.W, cv.H
        cv.wall(16, 0, W - 32, H, base, pat, cell=19)
        cv.rect(16, 0, 12, H, shade(base, -0.2))
        cv.rect(W - 28, 0, 12, H, shade(base, -0.26))
        cv.rect(8, 196, W - 16, 17, shade(base, -0.3))  # 樓板線
        cv.rect(8, 196, W - 16, 5, shade(base, 0.16))
        if i == 1:
            cv.window(W * 0.2, 34, W * 0.52, 128, "bars")
            cv.balcony(W * 0.14, 236, W * 0.66, depth=76)
            cv.ac_unit(W * 0.72, 252, 86)
            cv.shutter(W * 0.18, 404, W * 0.64, H - 404, C("#5d6a72"), open_frac=0.35)
        elif i == 2:
            cv.window(W * 0.12, 52, 104, 104, "dark")
            cv.window(W * 0.52, 40, 150, 150, "dark")
            cv.balcony(24, 252, W - 88, depth=70, laundry=True)
            cv.sign_board(W - 58, 96, 44, 190, C("#a84a3e"))
            cv.shutter(W * 0.2, 420, W * 0.56, H - 420, C("#4c565e"), open_frac=0.55)
        elif i == 3:
            cv.window(W * 0.3, 36, 190, 150, "broken")
            cv.balcony(W * 0.16, 238, W * 0.62, depth=68, plants=True)
            cv.ac_unit(W * 0.74, 120, 96)
            cv.shutter(W * 0.12, 410, 150, H - 410, C("#46648a"), graffiti=C("#b06ab0"))
            cv.window(W * 0.58, 428, 168, 140, "boarded")
        else:
            cv.window(W * 0.34, 40, 128, 168, "blinds")
            cv.balcony(W * 0.2, 252, W * 0.54, depth=72, plants=True)
            cv.sign_board(W - 60, 84, 46, 200, C("#7a4a96"))
            cv.window(W * 0.16, 428, 150, 142, "blinds")
            cv.door(W * 0.62, 420, 118, H - 420, C("#6d7a76"))
        cv.crack(W * 0.2, 20, 170)
        cv.stains(6, C("#3c4038"), 56, 26, 92)
        cv.grass(0, H - 4, W, 12)
        _finish(cv, save, key)

    # ── 醫院 ──
    key = "scenery_fac_hospital_cross"
    cv = canvas(key); W, H, top = cv.W, cv.H, 21
    cv.wall(0, top + 92, W, H - top - 92, C("#7e8e96"), "plaster")
    cv.box(W * 0.3, top, W * 0.42, 118, C("#dde0d4"), ow=5)
    cx, cy = W * 0.51, top + 59
    cv.rect(cx - 17, cy - 44, 34, 88, C("#b03a32"))
    cv.rect(cx - 44, cy - 17, 88, 34, C("#b03a32"))
    for r in range(2):
        for cix in range(3):
            kind = "broken" if (r + cix) % 3 == 1 else "blinds"
            cv.window(24 + cix * (W - 48) / 3, top + 168 + r * 196, (W - 48) / 3 - 26, 138, kind)
    cv.crack(W * 0.8, top + 120, 230)
    cv.stains(7, C("#3a3e3a"), 66, 30, 100)
    _finish(cv, save, key)

    key = "scenery_fac_hospital_er"
    cv = canvas(key); W, H = cv.W, cv.H
    cv.wall(0, 0, W, H, C("#7e8e96"), "plaster")
    cv.sign_board(W * 0.2, 66, W * 0.6, 52, C("#e6e8de"))
    cv.box(W * 0.1, 140, W * 0.8, 30, C("#eef0e6"), ow=4)
    cv.poly([(W * 0.16, 196), (W * 0.84, 196), (W * 0.8, 238), (W * 0.2, 238)],
            C("#8a4a42"), oc=INK, ow=4)
    for px in (W * 0.2, W * 0.76):
        cv.rect(px, 238, 20, H - 238, C("#6d7a80"))
    cv.box(W * 0.3, 252, W * 0.4, H - 252, C("#39464c"), ow=5)
    for i in range(3):
        cv.window(W * 0.3 + 16 + i * W * 0.128, 272, W * 0.11, H - 316,
                  "broken" if i == 1 else "dark")
    cv.window(30, 60, 104, 126, "blinds")
    cv.window(W - 134, 60, 104, 126, "broken")
    cv.window(30, 300, 104, 150, "dark")
    cv.window(W - 134, 300, 104, 150, "blinds")
    cv.crack(W * 0.88, 30, 260)
    cv.stains(7, C("#3a3e3a"), 62, 30, 104)
    _finish(cv, save, key)

    key = "scenery_fac_hospital_win"
    cv = canvas(key); W, H, top = cv.W, cv.H, 28
    cv.wall(0, top, W, H - top, C("#84949c"), "plaster")
    for r in range(2):
        for cix in range(3):
            kind = ["blinds", "dark", "broken", "dark", "blinds", "broken"][r * 3 + cix]
            cv.window(18 + cix * (W - 36) / 3, top + 52 + r * 252, (W - 36) / 3 - 24, 168, kind)
    cv.crack(W * 0.62, top + 20, 300)
    cv.streaks(8, (20, W - 20), top + 220, 190, C("#3c423c"), 58)
    cv.stains(7, C("#363c38"), 68, 30, 104)
    _finish(cv, save, key)

    # ── 空地 / 便利商店 / 市場 ──
    for side in ("l", "r"):
        key = f"scenery_fac_island_lot_{side}"
        cv = canvas(key); W, H = cv.W, cv.H
        pole_x = W * 0.18 if side == "l" else W * 0.84
        lean = -52 if side == "l" else 58
        cv.pole(pole_x, H - 66, H - 40, lean=lean)
        cv.wire(pole_x + lean, 34, pole_x + (W * 0.5 if side == "l" else -W * 0.5), 120, sag=44)
        cv.corrugated_fence(W * 0.06, H - 250, W * 0.88, 168, lean=14 if side == "l" else -14)
        cv.rubble(0, H - 170, W, 162, n=64)
        cv.grass(0, H - 6, W, 26)
        _finish(cv, save, key, grime=False)

    key = "scenery_fac_island_store"
    cv = canvas(key); W, H, top = cv.W, cv.H, 192
    cv.sign_board(W * 0.3, top - 4, W * 0.44, 74, C("#5d6e7e"))
    cv.line(W * 0.36, top + 70, W * 0.36, top + 118, INK, 7)
    cv.line(W * 0.68, top + 70, W * 0.68, top + 118, INK, 7)
    cv.wall(16, top + 118, W - 32, H - top - 118, C("#7e8a90"), "concrete", cell=38)
    cv.rect(0, top + 104, W, 26, C("#5d6a72"))
    cv.rect(0, top + 104, W, 7, C("#93a2a8"))
    cv.window(W * 0.24, top + 160, W * 0.3, 190, "lit")
    cv.window(W * 0.66, top + 160, W * 0.27, 190, "lit")
    cv.door(W * 0.55, top + 160, 76, 246, C("#6d7a80"), "glass")
    cv.box(34, top + 196, 84, 210, C("#46648a"), ow=4)  # 販賣機
    cv.vgrad(46, top + 212, 60, 130, C("#a8ccd4"), C("#5d7d84"))
    for ry in np.linspace(top + 232, top + 322, 4):
        for bx in np.linspace(52, 92, 3):
            cv.rect(bx, ry, 13, 20, cv.rng.choice([C("#c85a46"), C("#7d9e5e"), C("#d8b04e")]))
    cv.rect(0, H - 44, W, 44, C("#5d6058"))
    cv.speckle(40, [C("#7d7f74"), C("#43463f")], 2, 5, region=(0, H - 44, W, 44))
    _finish(cv, save, key)

    key = "scenery_fac_market_front"
    cv = canvas(key); W, H = cv.W, cv.H
    cv.wall(0, 0, W, 236, C("#8b949a"), "concrete", cell=44)
    cv.box(0, 236, W, 66, C("#4e7d5a"), ow=4)
    cv.rect(0, 288, W, 14, C("#d8a83e"))
    cv.sign_board(W * 0.3, 248, W * 0.4, 42, C("#e8f0e2"))
    cv.box(18, 318, W - 36, H - 318, C("#2c383e"), ow=5)
    for i in range(7):
        x = 34 + i * (W - 68) / 7
        kind = "broken" if i == 3 else "lit"
        cv.window(x, 334, (W - 68) / 7 - 18, H - 368, kind)
    cv.pipe(W - 44, 0, 236)
    cv.crack(W * 0.16, 16, 180)
    _finish(cv, save, key)

    # ── 軍事 ──
    key = "scenery_fac_mil_bunker"
    cv = canvas(key); W, H, top = cv.W, cv.H, 273
    cv.sandbags(-16, top + 6, W + 32, rows=3)
    cv.wall(14, top + 52, W - 28, H - top - 52, C("#767e7a"), "concrete", cell=36)
    cv.box(W * 0.3, top + 116, W * 0.42, H - top - 116, C("#2c2620"), ow=5)
    cv.vgrad(W * 0.3 + 8, top + 124, W * 0.42 - 16, H - top - 132, C("#8a6a4a"), C("#241c14"))
    cv.barbed(W * 0.62, top - 6, W * 0.4)
    cv.rubble(0, H - 96, W * 0.5, 90, n=30)
    _finish(cv, save, key)

    key = "scenery_fac_mil_tower"
    cv = canvas(key); W, H = cv.W, cv.H
    cv.wall(0, H - 190, W * 0.44, 190, C("#5d6e7e"), "concrete", cell=36)
    cv.barbed(0, H - 202, W * 0.5)
    leg_l, leg_r, plat_y = W * 0.34, W * 0.94, 168
    for fx, tx in ((leg_l, W * 0.44), (leg_r, W * 0.84)):
        cv.line(fx, H - 8, tx, plat_y, C("#39464e"), 13)
    for i in range(5):
        t0, t1 = i / 5, (i + 1) / 5
        lx0 = leg_l + (W * 0.44 - leg_l) * t0
        rx0 = leg_r + (W * 0.84 - leg_r) * t0
        lx1 = leg_l + (W * 0.44 - leg_l) * t1
        rx1 = leg_r + (W * 0.84 - leg_r) * t1
        y0, y1 = H - 8 - (H - plat_y) * t0, H - 8 - (H - plat_y) * t1
        cv.line(lx0, y0, rx1, y1, C("#46545e"), 7)
        cv.line(rx0, y0, lx1, y1, C("#46545e"), 7)
        cv.line(lx1, y1, rx1, y1, C("#39464e"), 7)
    cv.rect(W * 0.3, plat_y - 12, W * 0.66, 16, C("#4c5a62"))
    for bx in np.linspace(W * 0.32, W * 0.94, 9):
        cv.line(bx, plat_y - 62, bx, plat_y - 12, C("#39464e"), 5)
    cv.line(W * 0.3, plat_y - 62, W * 0.96, plat_y - 62, C("#39464e"), 6)
    cv.ellipse(W * 0.4, 34, W * 0.44, 92, C("#d8c49a"), oc=INK, ow=5)  # 探照燈
    cv.ellipse(W * 0.47, 48, W * 0.3, 64, C("#f0e2bc"))
    cv.box(W * 0.78, 52, W * 0.18, 62, C("#5d6a72"), ow=4)
    cv.rubble(0, H - 70, W, 64, n=30)
    _finish(cv, save, key, grime=False)

    for name, top, extra in (("a", 219, "rubble"), ("b", 244, "sandbag"), ("c", 280, "rubble")):
        key = f"scenery_fac_mil_wall_{name}"
        cv = canvas(key); W, H = cv.W, cv.H
        cv.wall(0, top, W, H - top, C("#5d6e7e"), "concrete", cell=40)
        for gx in range(0, W, 86):
            cv.rect(gx, top - 8, 20, H - top + 8, C("#6d7f8e"))
            cv.rect(gx, top - 8, 6, H - top + 8, C("#93a5b0"))
            cv.d.rectangle([gx, top - 8, gx + 20, H - 1], outline=(26, 32, 30, 255), width=3)
        for gy in range(top + 118, H, 118):
            cv.line(0, gy, W, gy, C("#39464e"), 4, 190)
        cv.barbed(0, top - 26, W)
        cv.crack(W * 0.4, top + 30, 190)
        cv.streaks(7, (16, W - 16), top + 40, H - top - 90, C("#39464e"), 66)
        if extra == "sandbag":
            cv.sandbags(W * 0.34, H - 62, W * 0.6, rows=3)
        else:
            cv.rubble(0, H - 104, W, 98, n=40)
        _finish(cv, save, key)

    # ── 停車場 / 警局 ──
    for i in (1, 2):
        key = f"scenery_fac_parking_{i}"
        cv = canvas(key); W, H, top = cv.W, cv.H, 168
        cv.wall(0, top, W, H - top - 118, C("#9a9a90"), "concrete", cell=44)
        for r in range(2):
            y = top + 34 + r * 150
            for cix in range(2):
                x = 34 + cix * (W - 68) / 2
                cv.box(x, y, (W - 68) / 2 - 30, 104, C("#333836"), ow=4)
                cv.vgrad(x + 6, y + 6, (W - 68) / 2 - 42, 92, C("#454c4a"), C("#1e2422"))
                for px in np.linspace(x + 46, x + (W - 68) / 2 - 76, 3):
                    cv.rect(px, y + 8, 17, 90, C("#565e5a"), 220)
                cv.rect(x + 14, y + 12, (W - 68) / 2 - 58, 7, C("#d8d2b8"), 130)
                cv.poly([(x + 30, y + 98), (x + 52, y + 72), (x + 130, y + 70),
                         (x + 158, y + 98)], C("#22282a"), a=235)
            cv.rect(0, y + 112, W, 22, C("#7d7f76"))
        if i == 2:
            cv.sign_board(W * 0.42, top + 196, 74, 104, C("#7a4a96"))
        cv.chainlink(0, H - 128, W, 122)
        cv.crack(W * 0.7, top + 20, 190)
        _finish(cv, save, key)

    key = "scenery_fac_police_door"
    cv = canvas(key); W, H = cv.W, cv.H
    cv.wall(0, 0, W, H, C("#93a3ac"), "plaster")
    cv.rect(0, 252, W, 58, C("#33505e"))
    cv.sign_board(W * 0.14, 262, W * 0.72, 40, C("#7a4a96"))
    for cix in range(3):
        cv.window(28 + cix * (W - 56) / 3, 56, (W - 56) / 3 - 30, 140, "bars")
    cv.window(28, 348, 118, 168, "bars")
    cv.window(W - 146, 348, 118, 168, "bars")
    cv.box(W * 0.3, 330, W * 0.4, H - 330, C("#4c626e"), ow=4)
    cv.door(W * 0.38, 396, W * 0.24, H - 396, C("#33505e"), "glass")
    cv.ellipse(W / 2 - 15, 348, 30, 24, C("#c8543e"), oc=INK, ow=3)  # 警燈
    for s in range(3):
        cv.rect(W * 0.24 - s * 16, H - 30 + s * 10, W * 0.52 + s * 32, 11, C("#7d8b92"))
    _finish(cv, save, key)

    key = "scenery_fac_police_win"
    cv = canvas(key); W, H = cv.W, cv.H
    cv.wall(0, 0, W, H, C("#93a3ac"), "plaster")
    cv.rect(0, 252, W, 58, C("#33505e"))
    for r, y in enumerate((56, 348)):
        for cix in range(2):
            cv.window(26 + cix * (W - 52) / 2, y, (W - 52) / 2 - 26, 150 if r == 0 else 190,
                      "bars" if (r + cix) % 2 else "blinds")
    cv.crack(W * 0.5, 20, 210)
    cv.stains(6, C("#3c464c"), 58, 28, 96)
    _finish(cv, save, key)

    # ── 屋頂 ──
    key = "scenery_fac_roof_ac"
    cv = canvas(key); W, H, top = cv.W, cv.H, 372
    cv.wall(0, top + 42, W, 104, C("#6d7f8e"), "concrete", cell=38)
    cv.line(0, top + 94, W, top + 94, C("#46545e"), 4, 190)
    cv.streaks(9, (14, W - 14), top + 48, 92, C("#39464e"), 66)
    cv.stains(5, C("#39464e"), 60, 24, 80, region=(0, top + 42, W, 104))
    cv.barbed(0, top + 26, W)
    cv.rect(0, top + 146, W, H - top - 146, C("#565e62"))
    for gx in range(0, W, 92):
        cv.line(gx, top + 146, gx - 26, H, C("#3c4244"), 4, 180)
    for i in range(3):
        cv.ac_unit(28 + i * (W - 56) / 3, top + 150, (W - 56) / 3 - 34)
    cv.pipe(W * 0.06, top + 150, 66)
    cv.rubble(W * 0.55, H - 52, W * 0.44, 46, n=18)
    _finish(cv, save, key, grime=False)

    key = "scenery_fac_roof_hut"
    cv = canvas(key); W, H, top = cv.W, cv.H, 349
    cv.wall(W * 0.14, top + 30, W * 0.62, 168, C("#7d8b96"), "concrete", cell=38)
    cv.rect(W * 0.1, top + 14, W * 0.7, 24, C("#5d6a72"))
    cv.barbed(W * 0.12, top, W * 0.66)
    cv.door(W * 0.4, top + 78, 104, 120, C("#8a6a44"), "wood")
    cv.vgrad(W * 0.4 + 8, top + 86, 88, 104, C("#e8c890"), C("#8a6a3e"), a=190)
    for s in range(4):
        cv.rect(W * 0.34 - s * 22, top + 198 + s * 17, 150 + s * 44, 17, C("#7d858a"))
    cv.pipe(W * 0.82, top + 120, 110)
    cv.rubble(0, H - 74, W, 68, n=34)
    _finish(cv, save, key, grime=False)

    key = "scenery_fac_roof_rail"
    cv = canvas(key); W, H, top = cv.W, cv.H, 358
    cv.wall(0, top + 52, W, 118, C("#5d6e7e"), "concrete", cell=38)
    cv.barbed(0, top + 34, W)
    cv.pipe(14, top + 20, 150)
    cv.rect(0, top + 170, W, H - top - 170, C("#4c565a"))
    cv.rubble(W * 0.3, H - 92, W * 0.68, 86, n=30)
    cv.crack(W * 0.6, top + 66, 96)
    _finish(cv, save, key, grime=False)

    key = "scenery_fac_roof_tank"
    cv = canvas(key); W, H, top = cv.W, cv.H, 168
    tx, tw, th = W * 0.16, W * 0.68, 196
    cv.d.rounded_rectangle([tx, top + 26, tx + tw, top + 26 + th], 40,
                           fill=C("#5d6e7e") + (255,), outline=(26, 32, 30, 255), width=5)
    cv.ellipse(tx + 8, top, tw - 16, 64, C("#7d8f9c"), oc=INK, ow=4)
    cv.vgrad(tx + 10, top + 40, tw * 0.3, th - 30, C("#93a5b0"), C("#5d6e7e"), a=150)
    for fy in (0.36, 0.66):
        cv.line(tx + 4, top + 26 + th * fy, tx + tw - 4, top + 26 + th * fy, C("#39464e"), 5, 190)
    cv.pipe(tx + tw - 6, top + 60, th + 120)
    cv.pipe(tx - 16, top + 90, th + 60)
    frame_y = top + 26 + th
    for fx in (tx + 8, tx + tw - 24):
        cv.line(fx, frame_y, fx - 16, H - 12, C("#39464e"), 13)
    cv.line(tx - 8, H - 14, tx + tw - 8, frame_y + 16, C("#46545e"), 9)
    cv.line(tx + tw - 8, H - 14, tx - 8, frame_y + 16, C("#46545e"), 9)
    cv.line(tx - 12, (frame_y + H) / 2, tx + tw - 4, (frame_y + H) / 2, C("#39464e"), 8)
    cv.rubble(0, H - 60, W, 54, n=24)
    _finish(cv, save, key, grime=False)

    # ── 學校 ──
    for i in (1, 2):
        key = f"scenery_fac_school_room{i}"
        cv = canvas(key); W, H = cv.W, cv.H
        cv.wall(0, 0, W, H, C("#ddd6c6"), "plaster")
        cv.rect(0, 0, W, 30, C("#a84a42"))
        cv.rect(0, H - 44, W, 44, C("#a84a42"))
        if i == 2:
            cv.sign_board(W * 0.22, 8, W * 0.56, 46, C("#e8d8ae"))
        for floor in range(3):
            y = 58 + floor * 186
            cv.rect(0, y + 150, W, 20, C("#a84a42"))
            for cix in range(4):
                x = 26 + cix * (W - 52) / 4
                if floor == 2 and i == 2 and cix < 3:
                    cv.box(x, y + 16, (W - 52) / 4 - 26, 134, C("#241e1c"), ow=4)
                elif floor == 2:
                    cv.door(x + 18, y + 30, 86, 120, C("#6d7f8e"))
                    cv.window(x + 112, y + 22, 52, 84, "dark")
                else:
                    cv.window(x, y + 8, (W - 52) / 4 - 26, 104,
                              "broken" if (floor + cix + i) % 4 == 2 else "dark")
                    cv.balcony(x - 4, y + 118, (W - 52) / 4 - 18, depth=30)
        cv.stains(6, C("#6e5a4a"), 50, 28, 96)
        _finish(cv, save, key)

    key = "scenery_fac_school_wall"
    cv = canvas(key); W, H, top = cv.W, cv.H, 426
    cv.wrap_x = True  # 水平平鋪（hiResTile）
    cv.wall(0, top + 62, W, H - top - 62, C("#b0a894"), "plaster")
    cv.rect(0, top + 62, W, 17, C("#a84a42"))
    for gx in range(0, W, 204):  # 柱（週期 204 整除 612）
        cv.box(gx + 8, top, 56, H - top, C("#c2bba6"), ow=4)
        cv.rect(gx + 2, top - 4, 68, 18, C("#8b8474"))
    for gx in range(0, W, 204):
        for bx in np.linspace(gx + 82, gx + 196, 7):
            cv.line(bx, top + 16, bx, top + 66, C("#333a38"), 6)
            cv.poly([(bx - 5, top + 18), (bx, top + 2), (bx + 5, top + 18)], C("#333a38"))
        cv.line(gx + 72, top + 30, gx + 204, top + 30, C("#333a38"), 6)
    cv.grass(0, H - 4, W, 20)
    _finish(cv, save, key)

    # ── 工地 ──
    def frame_building(cv, x, y, w, h, floors=3, bays=3):
        col = C("#7d8b96")
        for f in range(floors + 1):
            sy = y + h * f / floors
            cv.rect(x - 8, sy - 9, w + 16, 18, shade(col, -0.08))
            cv.line(x - 8, sy - 9, x + w + 8, sy - 9, shade(col, 0.2), 4)
        for b in range(bays + 1):
            cx = x + w * b / bays
            cv.rect(cx - 11, y - 26, 22, h + 26, col)
            cv.rect(cx - 11, y - 26, 7, h + 26, shade(col, 0.18))
            cv.d.rectangle([cx - 11, y - 26, cx + 11, y + h], outline=(26, 32, 30, 255), width=3)
            for _ in range(3):  # 鋼筋
                rx = cx + cv.rng.uniform(-8, 8)
                cv.line(rx, y - 26, rx + cv.rng.uniform(-7, 7), y - cv.rng.uniform(48, 76),
                        C("#6e4a30"), 4)
        for f in range(floors):
            for b in range(bays):
                cx, cy = x + w * b / bays, y + h * f / floors
                if cv.rng.random() < 0.55:  # 防塵網
                    cv.poly([(cx + 14, cy + 12), (cx + w / bays - 14, cy + 12),
                             (cx + w / bays - 30, cy + h / floors * 0.62),
                             (cx + w / bays / 2, cy + h / floors * 0.44),
                             (cx + 30, cy + h / floors * 0.62)], C("#4e6a54"), a=205,
                            oc=C("#33473a"), ow=2)
                if cv.rng.random() < 0.4:
                    cv.rect(cx + 24, cy + h / floors - 52, 52, 40, C("#c8a24a"), 200)
        # 鷹架
        for gx in np.linspace(x - 26, x + w + 26, bays * 2 + 2):
            cv.line(gx, y - 20, gx, y + h, C("#8a6a44"), 5, 200)
        for f in range(floors + 1):
            cv.line(x - 26, y + h * f / floors - 20, x + w + 26, y + h * f / floors - 20,
                    C("#8a6a44"), 5, 190)

    key = "scenery_fac_site_frame"
    cv = canvas(key); W, H = cv.W, cv.H
    frame_building(cv, 56, 120, W - 112, H - 190, floors=3, bays=4)
    cv.rubble(0, H - 92, W, 86, n=52)
    cv.grass(0, H - 5, W, 16)
    _finish(cv, save, key, grime=False)

    key = "scenery_fac_site_crane"
    cv = canvas(key); W, H = cv.W, cv.H
    frame_building(cv, 16, 300, W * 0.52, H - 372, floors=2, bays=2)
    mx = W * 0.76  # 塔吊
    cv.rect(mx - 34, H - 44, 86, 36, C("#6d6e66"))
    for i in range(9):
        y0 = H - 44 - i * 62
        cv.line(mx - 17, y0, mx - 17, y0 - 62, C("#b08a3e"), 8)
        cv.line(mx + 17, y0, mx + 17, y0 - 62, C("#b08a3e"), 8)
        cv.line(mx - 17, y0, mx + 17, y0 - 62, C("#96742f"), 5)
        cv.line(mx + 17, y0, mx - 17, y0 - 62, C("#96742f"), 5)
    top_y = H - 44 - 9 * 62
    cv.box(mx - 30, top_y - 44, 62, 48, C("#c8a24a"), ow=4)
    cv.window(mx - 20, top_y - 36, 42, 30, "lit")
    cv.line(mx, top_y - 44, mx, top_y - 96, C("#96742f"), 9)
    cv.line(24, top_y - 62, W - 16, top_y - 62, C("#b08a3e"), 9)
    cv.line(24, top_y - 40, W - 16, top_y - 40, C("#96742f"), 6)
    for gx in np.linspace(30, W - 22, 13):
        cv.line(gx, top_y - 62, gx + 22, top_y - 40, C("#96742f"), 4)
    cv.line(mx, top_y - 96, 40, top_y - 62, C("#5d4a26"), 4)
    cv.line(mx, top_y - 96, W - 26, top_y - 62, C("#5d4a26"), 4)
    cv.box(W - 74, top_y - 56, 52, 66, C("#7d7f76"), ow=4)  # 配重
    hook_x = W * 0.3
    cv.line(hook_x, top_y - 52, hook_x, top_y + 150, C("#3c3830"), 4)
    cv.box(hook_x - 15, top_y + 150, 30, 24, C("#5d5650"), ow=3)
    cv.rubble(0, H - 76, W, 70, n=40)
    _finish(cv, save, key, grime=False)
