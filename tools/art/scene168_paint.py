"""場景 168 程式精繪工具（批次2）：在 3 倍邏輯尺寸上以向量式畫法重繪
模組化立面／室內牆／地面平鋪／招牌。形體乾淨、材質清楚、左上光、
灰綠末日色票；確定性種子，水平平鋪圖以 wrap 繪製保證接縫無縫。
"""
import math
import random

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

INK = (26, 32, 30)


def C(hexstr):
    h = hexstr.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def mix(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def shade(c, t):
    """t>0 提亮、t<0 壓暗（-1..1）。"""
    return mix(c, (255, 255, 255) if t > 0 else (0, 0, 0), abs(t))


def rgba(c, a=255):
    return c + (a,)


class Canvas:
    def __init__(self, w, h, seed=1, bg=None):
        self.W, self.H = w, h
        self.img = Image.new("RGBA", (w, h), rgba(bg) if bg else (0, 0, 0, 0))
        self.d = ImageDraw.Draw(self.img, "RGBA")
        self.rng = random.Random(seed)
        self.wrap_x = False  # 水平平鋪：形狀複製到 ±W 保證接縫

    # ── 基本形 ──
    def _offsets(self):
        return (-self.W, 0, self.W) if self.wrap_x else (0,)

    def rect(self, x, y, w, h, c, a=255):
        for ox in self._offsets():
            self.d.rectangle([x + ox, y, x + ox + w - 1, y + h - 1], fill=rgba(c, a))

    def box(self, x, y, w, h, c, a=255, ow=3, oc=INK):
        """填色＋深描邊＋左上高光邊（左上光）。"""
        self.rect(x, y, w, h, c, a)
        for ox in self._offsets():
            self.d.rectangle([x + ox, y, x + ox + w - 1, y + h - 1], outline=rgba(oc, a), width=ow)
            self.d.line([x + ox + ow, y + ow, x + ox + w - ow - 1, y + ow], fill=rgba(shade(c, 0.22), a), width=max(2, ow - 1))
            self.d.line([x + ox + ow, y + ow, x + ox + ow, y + h - ow - 1], fill=rgba(shade(c, 0.13), a), width=max(2, ow - 1))

    def line(self, x0, y0, x1, y1, c, w=3, a=255):
        for ox in self._offsets():
            self.d.line([x0 + ox, y0, x1 + ox, y1], fill=rgba(c, a), width=w)

    def poly(self, pts, c, a=255, oc=None, ow=3):
        for ox in self._offsets():
            p = [(x + ox, y) for x, y in pts]
            self.d.polygon(p, fill=rgba(c, a))
            if oc:
                self.d.line(p + [p[0]], fill=rgba(oc, a), width=ow, joint="curve")

    def ellipse(self, x, y, w, h, c, a=255, oc=None, ow=3):
        for ox in self._offsets():
            self.d.ellipse([x + ox, y, x + ox + w - 1, y + h - 1], fill=rgba(c, a),
                           outline=rgba(oc, a) if oc else None, width=ow)

    def vgrad(self, x, y, w, h, c1, c2, a=255):
        w, h = int(round(w)), int(round(h))
        top = np.array(c1, dtype=np.float32)
        bot = np.array(c2, dtype=np.float32)
        t = np.linspace(0, 1, max(h, 1), dtype=np.float32)[:, None, None]
        arr = (top[None, None, :] * (1 - t) + bot[None, None, :] * t).astype(np.uint8)
        arr = np.repeat(arr, max(w, 1), axis=1)
        grad = Image.fromarray(arr, "RGB").convert("RGBA")
        if a < 255:
            grad.putalpha(a)
        for ox in self._offsets():
            self.img.alpha_composite(grad, (int(x + ox), int(y)))
        self.d = ImageDraw.Draw(self.img, "RGBA")

    # ── 質感 ──
    def noise(self, alpha=26, cell=46, dark=True, region=None):
        """可平鋪的柔和明暗斑駁（模組運算保證水平無縫）。"""
        x0, y0, w, h = region or (0, 0, self.W, self.H)
        gw, gh = max(2, round(w / cell)), max(2, round(h / cell))
        g = np.random.RandomState(self.rng.randrange(1 << 30)).rand(gh, gw).astype(np.float32)
        ys = np.linspace(0, gh, h, endpoint=False)
        xs = np.linspace(0, gw, w, endpoint=False)
        y0i, x0i = np.floor(ys).astype(int), np.floor(xs).astype(int)
        fy, fx = (ys - y0i)[:, None], (xs - x0i)[None, :]
        def at(dy, dx):
            return g[(y0i[:, None] + dy) % gh, (x0i[None, :] + dx) % gw]
        n = (at(0, 0) * (1 - fx) + at(0, 1) * fx) * (1 - fy) + (at(1, 0) * (1 - fx) + at(1, 1) * fx) * fy
        n = (n - 0.5) * 2  # -1..1
        if cell > 22:
            self.noise(alpha * 0.5, cell / 2.6, dark, region)
        base = np.array(self.img).astype(np.float32)
        sub = base[y0:y0 + h, x0:x0 + w]
        amt = n[:, :, None] * alpha * 0.58 * (sub[:, :, 3:4] / 255.0)
        sub[:, :, :3] = np.clip(sub[:, :, :3] + (amt if dark else np.abs(amt)), 0, 255)
        base[y0:y0 + h, x0:x0 + w] = sub
        self.img = Image.fromarray(base.astype(np.uint8), "RGBA")
        self.d = ImageDraw.Draw(self.img, "RGBA")

    def stains(self, n, c, a=42, rmin=18, rmax=90, region=None):
        x0, y0, w, h = region or (0, 0, self.W, self.H)
        layer = Image.new("RGBA", (self.W, self.H), (0, 0, 0, 0))
        ld = ImageDraw.Draw(layer)
        for _ in range(n):
            cx, cy = x0 + self.rng.uniform(0, w), y0 + self.rng.uniform(0, h)
            rx, ry = self.rng.uniform(rmin, rmax), self.rng.uniform(rmin, rmax) * 0.62
            for ox in self._offsets():
                ld.ellipse([cx - rx + ox, cy - ry, cx + rx + ox, cy + ry], fill=rgba(c, a))
        layer = layer.filter(ImageFilter.GaussianBlur(9))
        self.img.alpha_composite(layer)
        self.d = ImageDraw.Draw(self.img, "RGBA")

    def streaks(self, n, x_range, y0, length, c, a=70):
        for _ in range(n):
            x = self.rng.uniform(*x_range)
            ln = length * self.rng.uniform(0.35, 1.0)
            wdt = self.rng.uniform(2.0, 4.6)
            segs = 5
            for i in range(segs):
                t = i / segs
                self.rect(x + self.rng.uniform(-1.5, 1.5), y0 + ln * t,
                          max(1.4, wdt * (1 - t * 0.55)), ln / segs + 2, c, int(a * (1 - t * 0.62)))

    def crack(self, x, y, length, c=(30, 32, 30), a=170, wdt=2):
        pts = [(x, y)]
        cx, cy, ang = x, y, math.pi / 2 + self.rng.uniform(-0.5, 0.5)
        steps = max(3, int(length / 16))
        for _ in range(steps):
            ang += self.rng.uniform(-0.55, 0.55)
            cx += math.cos(ang) * 16
            cy += math.sin(ang) * 16
            pts.append((cx, cy))
        for ox in self._offsets():
            self.d.line([(px + ox, py) for px, py in pts], fill=rgba(c, a), width=wdt, joint="curve")

    def speckle(self, n, colors, rmin=1.5, rmax=4.5, region=None, a=200):
        x0, y0, w, h = region or (0, 0, self.W, self.H)
        for _ in range(n):
            x, y = x0 + self.rng.uniform(0, w), y0 + self.rng.uniform(0, h)
            r = self.rng.uniform(rmin, rmax)
            self.ellipse(x - r, y - r * 0.7, r * 2, r * 1.4, self.rng.choice(colors), a)

    def bottom_grime(self, y, h, a=110):
        layer = Image.new("RGBA", (self.W, h), (0, 0, 0, 0))
        arr = np.zeros((h, self.W, 4), dtype=np.uint8)
        arr[:, :, :3] = (22, 27, 23)
        arr[:, :, 3] = np.linspace(0, a, h, dtype=np.uint8)[:, None]
        # 只染在已有像素上
        base_a = np.array(self.img)[y:y + h, :, 3]
        arr[:, :, 3] = (arr[:, :, 3].astype(np.float32) * base_a / 255).astype(np.uint8)
        layer = Image.fromarray(arr, "RGBA")
        self.img.alpha_composite(layer, (0, y))
        self.d = ImageDraw.Draw(self.img, "RGBA")

    # ── 建築部件 ──
    def wall(self, x, y, w, h, base, pattern="plaster", cell=30):
        self.vgrad(x, y, w, h, shade(base, 0.07), shade(base, -0.10))
        line_c = shade(base, -0.24)
        if pattern == "tile":
            for gy in range(int(y), int(y + h), cell):
                self.line(x, gy, x + w, gy, line_c, 2, 150)
                off = cell // 2 if (gy // cell) % 2 else 0
                for gx in range(int(x) - cell + off, int(x + w), cell):
                    self.line(gx, gy, gx, min(gy + cell, y + h), line_c, 2, 130)
            for _ in range(int(w * h / 9000)):
                tx = x + self.rng.randrange(max(1, int(w // cell))) * cell
                ty = y + self.rng.randrange(max(1, int(h // cell))) * cell
                self.rect(tx + 2, ty + 2, cell - 4, cell - 4,
                          shade(base, self.rng.uniform(-0.13, 0.13)), 90)
        elif pattern == "brick":
            bh, bw = max(14, cell // 2), cell * 2
            row = 0
            for gy in range(int(y), int(y + h), bh):
                self.line(x, gy, x + w, gy, shade(base, -0.34), 3, 200)
                off = bw // 2 if row % 2 else 0
                for gx in range(int(x) - bw + off, int(x + w), bw):
                    self.line(gx, gy, gx, min(gy + bh, y + h), shade(base, -0.34), 3, 180)
                    if self.rng.random() < 0.24:
                        self.rect(gx + 3, gy + 3, bw - 6, bh - 6,
                                  shade(base, self.rng.uniform(-0.16, 0.16)), 110)
                row += 1
        elif pattern == "concrete":
            for gy in range(int(y) + cell * 3, int(y + h), cell * 3):
                self.line(x, gy, x + w, gy, line_c, 3, 170)
            for gx in range(int(x) + cell * 4, int(x + w), cell * 4):
                self.line(gx, y, gx, y + h, line_c, 3, 150)
            self.speckle(int(w * h / 26000), [shade(base, -0.2), shade(base, 0.16)],
                         1.5, 4, region=(x, y, w, h), a=140)
        elif pattern == "corrugated":
            for gx in range(int(x), int(x + w), 18):
                self.rect(gx, y, 5, h, shade(base, 0.13), 150)
                self.rect(gx + 11, y, 4, h, shade(base, -0.18), 150)
        elif pattern == "block":
            bh, bw = cell, cell * 2
            row = 0
            for gy in range(int(y), int(y + h), bh):
                self.line(x, gy, x + w, gy, line_c, 3, 190)
                off = bw // 2 if row % 2 else 0
                for gx in range(int(x) - bw + off, int(x + w), bw):
                    self.line(gx, gy, gx, min(gy + bh, y + h), line_c, 3, 170)
                row += 1
        self.noise(20, 52, region=(int(x), int(y), int(w), int(h)))

    def window(self, x, y, w, h, kind="dark", frame=(52, 58, 56)):
        self.rect(x - 4, y + h, w + 8, 9, shade(frame, -0.25))  # 窗台影
        self.box(x, y, w, h, frame, ow=4)
        gx, gy, gw, gh = x + 7, y + 7, w - 14, h - 14
        if kind == "lit":
            self.vgrad(gx, gy, gw, gh, C("#e8c890"), C("#a87c48"))
            for sy in np.linspace(gy + gh * 0.34, gy + gh * 0.86, 3):
                self.line(gx + 4, sy, gx + gw - 4, sy, C("#6e5136"), 5, 220)
                bx = gx + 8
                while bx < gx + gw - 22:
                    bw = self.rng.uniform(11, 24)
                    self.rect(bx, sy - self.rng.uniform(17, 30), bw, 30,
                              self.rng.choice([C("#8a5f46"), C("#6e7a52"), C("#a8895e"), C("#5e6e7e")]), 225)
                    bx += bw + 5
            self.ellipse(gx + gw / 2 - 13, gy + 5, 26, 15, C("#f4e2b0"), oc=C("#8a6a3e"), ow=2)
            self.line(gx + gw / 2, gy, gx + gw / 2, gy + 7, INK, 3)
        elif kind == "boarded":
            self.vgrad(gx, gy, gw, gh, C("#20262a"), C("#12181c"))
            for i, fy in enumerate((0.12, 0.42, 0.72)):
                self.poly([(gx - 4, gy + gh * fy), (gx + gw + 4, gy + gh * fy + gh * 0.10),
                           (gx + gw + 4, gy + gh * fy + gh * 0.26), (gx - 4, gy + gh * fy + gh * 0.16)],
                          C("#6e5136") if i % 2 else C("#7d5f40"), oc=INK, ow=3)
        else:
            self.vgrad(gx, gy, gw, gh, C("#3d545e"), C("#18242c"))
            self.poly([(gx + gw * 0.12, gy + gh), (gx + gw * 0.52, gy),
                       (gx + gw * 0.74, gy), (gx + gw * 0.34, gy + gh)], (190, 215, 220), 52)
            if kind == "broken":
                cx, cy = gx + gw * self.rng.uniform(0.35, 0.65), gy + gh * self.rng.uniform(0.3, 0.6)
                pts = []
                for i in range(9):
                    ang = i / 9 * math.tau
                    r = min(gw, gh) * self.rng.uniform(0.16, 0.34)
                    pts.append((cx + math.cos(ang) * r, cy + math.sin(ang) * r))
                self.poly(pts, (10, 13, 14), oc=(150, 175, 180), ow=2)
                for px, py in pts[::2]:
                    self.line(cx, cy, px + (px - cx) * 0.8, py + (py - cy) * 0.8, (150, 175, 180), 2, 160)
            if kind == "blinds":
                for by in range(int(gy + 4), int(gy + gh - 4), 11):
                    self.rect(gx + 3, by, gw - 6, 6, C("#5d6d6e"), 215)
                    self.rect(gx + 3, by + 6, gw - 6, 2, C("#232c2e"), 200)
            if kind in ("bars", "dark", "broken", "lit"):
                self.line(gx + gw / 2, gy, gx + gw / 2, gy + gh, frame, 5)
                self.line(gx, gy + gh / 2, gx + gw, gy + gh / 2, frame, 4)
            if kind == "bars":
                for bx in np.linspace(gx + 9, gx + gw - 9, max(3, int(gw / 17))):
                    self.line(bx, gy - 3, bx, gy + gh + 3, (38, 44, 44), 4)
                for by in (gy + gh * 0.3, gy + gh * 0.7):
                    self.line(gx - 3, by, gx + gw + 3, by, (38, 44, 44), 4)
        self.streaks(2, (x + 6, x + w - 6), y + h + 8, h * 0.16, C("#3a3a30"), 42)

    def shutter(self, x, y, w, h, base, open_frac=0.0, graffiti=None):
        self.box(x, y, w, h, shade(base, -0.3), ow=4)
        ix, iy, iw, ih = x + 8, y + 8, w - 16, h - 16
        shut_h = ih * (1 - open_frac)
        self.vgrad(ix, iy, iw, shut_h, shade(base, 0.10), shade(base, -0.12))
        slat = 15
        for sy in range(int(iy), int(iy + shut_h), slat):
            self.line(ix, sy + slat - 3, ix + iw, sy + slat - 3, shade(base, -0.30), 3, 190)
            self.line(ix, sy + 2, ix + iw, sy + 2, shade(base, 0.20), 2, 130)
        if open_frac > 0:
            self.vgrad(ix, iy + shut_h, iw, ih - shut_h, (16, 20, 20), (6, 8, 9))
            self.rect(ix - 2, iy + shut_h - 7, iw + 4, 13, shade(base, -0.22))
            self.line(ix, iy + shut_h - 7, ix + iw, iy + shut_h - 7, shade(base, 0.18), 3)
        else:
            self.rect(ix - 2, iy + ih - 15, iw + 4, 15, shade(base, -0.20))
            self.rect(ix + iw / 2 - 17, iy + ih - 12, 34, 7, shade(base, -0.42))
        self.streaks(4, (ix + 8, ix + iw - 8), iy + shut_h * 0.3, shut_h * 0.42, C("#6e4a30"), 52)
        if graffiti:
            for _ in range(7):
                gx = ix + self.rng.uniform(0.15, 0.8) * iw
                gy = iy + self.rng.uniform(0.3, 0.85) * shut_h
                self.line(gx, gy, gx + self.rng.uniform(-46, 46), gy + self.rng.uniform(-26, 26),
                          graffiti, 6, 120)

    def door(self, x, y, w, h, base, kind="metal"):
        self.box(x, y, w, h, base, ow=4)
        if kind == "glass":
            self.window(x + 10, y + 12, w - 20, h * 0.52, "dark")
            self.rect(x + 12, y + h * 0.68, w - 24, h * 0.24, shade(base, -0.12))
            self.d.rectangle([x + 12, y + h * 0.68, x + w - 12, y + h * 0.92], outline=rgba(INK), width=3)
        elif kind == "wood":
            for gx in np.linspace(x + 8, x + w - 8, 5):
                self.line(gx, y + 6, gx, y + h - 6, shade(base, -0.26), 3, 170)
            self.rect(x + 8, y + h * 0.16, w - 16, h * 0.2, shade(base, 0.06), 120)
            self.rect(x + 8, y + h * 0.62, w - 16, h * 0.2, shade(base, -0.06), 120)
        else:
            self.rect(x + 11, y + 14, w - 22, h * 0.36, shade(base, -0.10))
            self.d.rectangle([x + 11, y + 14, x + w - 11, y + 14 + h * 0.36], outline=rgba(INK), width=3)
            self.rect(x + 11, y + h * 0.58, w - 22, h * 0.32, shade(base, -0.07))
            self.d.rectangle([x + 11, y + h * 0.58, x + w - 11, y + h * 0.90], outline=rgba(INK), width=3)
        self.ellipse(x + w - 24, y + h * 0.5, 11, 11, C("#2c2f2c"), oc=INK, ow=2)
        self.streaks(2, (x + 8, x + w - 8), y + h * 0.55, h * 0.4, C("#5e4630"), 55)

    def ac_unit(self, x, y, w):
        h = w * 0.78
        self.rect(x + 5, y + h, w - 6, 12, (20, 24, 22), 120)
        self.box(x, y, w, h, C("#b9beb4"), ow=4)
        cx, cy, r = x + w * 0.42, y + h * 0.5, w * 0.30
        self.ellipse(cx - r, cy - r, r * 2, r * 2, C("#3a4142"), oc=INK, ow=3)
        for ang in np.linspace(0, math.tau, 7)[:-1]:
            self.line(cx, cy, cx + math.cos(ang) * r * 0.92, cy + math.sin(ang) * r * 0.92,
                      C("#7e8a86"), 3, 200)
        self.ellipse(cx - 7, cy - 7, 14, 14, C("#9aa39c"), oc=INK, ow=2)
        for vy in np.linspace(y + 10, y + h - 12, 5):
            self.line(x + w * 0.78, vy, x + w - 9, vy, C("#6d7670"), 3, 180)
        self.streaks(2, (x + 8, x + w - 8), y + h + 10, h * 0.8, C("#4a4a3c"), 60)

    def sign_board(self, x, y, w, h, base):
        self.box(x, y, w, h, base, ow=4)
        self.vgrad(x + 7, y + 7, w - 14, h - 14, shade(base, 0.13), shade(base, -0.08))
        self.streaks(3, (x + 12, x + w - 12), y + h - 4, h * 0.5, C("#4c4638"), 50)

    def balcony(self, x, y, w, depth=64, laundry=False, plants=False):
        self.rect(x - 4, y + depth, w + 8, 13, C("#4c524e"))
        self.line(x - 4, y + depth, x + w + 4, y + depth, C("#79827a"), 3)
        rail = C("#333c3c")
        self.line(x, y, x + w, y, rail, 6)
        self.line(x, y + depth * 0.52, x + w, y + depth * 0.52, rail, 4)
        for bx in np.linspace(x + 4, x + w - 4, max(6, int(w / 19))):
            self.line(bx, y, bx, y + depth, rail, 4)
        if laundry:
            cols = [C("#8a7f96"), C("#b8bcc0"), C("#7d8b96"), C("#a89a8a"), C("#96686a")]
            lx = x + 14
            while lx < x + w - 44:
                cw = self.rng.uniform(30, 48)
                ch = self.rng.uniform(34, 58)
                c = self.rng.choice(cols)
                self.poly([(lx, y + 4), (lx + cw, y + 7), (lx + cw - 4, y + ch), (lx + 4, y + ch - 4)],
                          c, oc=shade(c, -0.35), ow=2)
                lx += cw + 12
        if plants:
            for _ in range(9):
                px = x + self.rng.uniform(6, w - 6)
                for _ in range(4):
                    self.line(px, y + depth, px + self.rng.uniform(-24, 24),
                              y + depth - self.rng.uniform(16, 44), C("#4c5e42"), 4, 220)

    def awning_stripes(self, x, y, w, h, c1, c2=None):
        c2 = c2 or C("#d8d2c2")
        self.poly([(x, y), (x + w, y), (x + w - 10, y + h), (x + 10, y + h)], c2, oc=INK, ow=3)
        stripe = max(26, w / 9)
        sx = x + stripe
        while sx < x + w - 12:
            t = (sx - x) / w
            self.poly([(sx, y + 2), (sx + stripe, y + 2),
                       (sx + stripe - 10 * (2 * t - 1) - 4, y + h - 3), (sx - 10 * (2 * t - 1) - 2, y + h - 3)],
                      c1, a=235)
            sx += stripe * 2
        for cx in np.linspace(x + 16, x + w - 16, max(4, int(w / 34))):
            self.ellipse(cx - 15, y + h - 11, 30, 17, c2, oc=INK, ow=2)
        self.vgrad(x, y + h * 0.55, w, h * 0.45, (30, 34, 30), (20, 24, 20), a=52)

    def pipe(self, x, y, h, c=C("#5d6660")):
        self.rect(x, y, 11, h, shade(c, -0.22))
        self.rect(x + 2, y, 4, h, shade(c, 0.16))
        for py in range(int(y) + 46, int(y + h), 92):
            self.rect(x - 2, py, 15, 8, shade(c, -0.34))

    def wire(self, x0, y0, x1, y1, sag=26, c=(24, 28, 27), wdt=3):
        pts = []
        for i in range(21):
            t = i / 20
            pts.append((x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + math.sin(t * math.pi) * sag))
        for ox in self._offsets():
            self.d.line([(px + ox, py) for px, py in pts], fill=rgba(c, 215), width=wdt)

    def rubble(self, x, y, w, h, n=46):
        cols = [C("#5d5a50"), C("#48463f"), C("#6a675c"), C("#3e3c36"), C("#716d60")]
        self.ellipse(x + 6, y + h - 20, w - 12, 26, (16, 20, 17), 90)
        for _ in range(n):
            cx = x + self.rng.uniform(0, w)
            peak = 1 - abs(cx - (x + w / 2)) / (w / 2 + 1)
            cy = y + h - self.rng.uniform(0, h * (0.25 + 0.75 * peak))
            rw, rh = self.rng.uniform(16, 52), self.rng.uniform(9, 26)
            c = self.rng.choice(cols)
            self.poly([(cx - rw / 2, cy), (cx - rw * 0.18, cy - rh), (cx + rw * 0.3, cy - rh * 0.8),
                       (cx + rw / 2, cy)], c, oc=shade(c, -0.4), ow=2)
        self.speckle(n // 2, cols, 2, 5, region=(x, y + h * 0.5, w, h * 0.5))

    def sandbags(self, x, y, w, rows=3):
        cols = [C("#7a7260"), C("#6b6454"), C("#877f6c")]
        bh = 21
        for r in range(rows):
            off = (r % 2) * 30
            bx = x - off
            while bx < x + w:
                c = self.rng.choice(cols)
                self.ellipse(bx, y + r * (bh - 5), 62, bh, c, oc=shade(c, -0.38), ow=2)
                self.line(bx + 9, y + r * (bh - 5) + 5, bx + 42, y + r * (bh - 5) + 4, shade(c, 0.2), 3, 160)
                bx += 57

    def barbed(self, x, y, w, loops=None):
        loops = loops or max(4, int(w / 44))
        for i in range(loops):
            cx = x + (i + 0.5) * w / loops
            r = w / loops * 0.52
            self.d.ellipse([cx - r, y - 17, cx + r, y + 17], outline=rgba((40, 46, 46), 235), width=3)
            self.d.ellipse([cx - r * 0.62, y - 11, cx + r * 0.62, y + 11], outline=rgba((58, 64, 62), 200), width=2)
        self.line(x, y, x + w, y, (34, 40, 40), 3, 220)

    def chainlink(self, x, y, w, h):
        self.rect(x, y, w, h, (30, 36, 34), 46)
        step = 17
        for gx in range(int(x) - int(h), int(x + w), step):
            self.line(gx, y + h, gx + h, y, (112, 122, 118), 2, 150)
            self.line(gx, y, gx + h, y + h, (96, 106, 102), 2, 130)
        self.line(x, y, x + w, y, (52, 58, 56), 6)
        self.line(x, y + h, x + w, y + h, (44, 50, 48), 5)
        for px in np.linspace(x + 3, x + w - 3, max(2, int(w / 190) + 1)):
            self.rect(px - 4, y - 8, 9, h + 8, C("#4c5652"))
            self.rect(px - 4, y - 8, 3, h + 8, C("#7d8a84"))

    def corrugated_fence(self, x, y, w, h, base=C("#5e6e72"), lean=0):
        panels = max(2, int(w / 86))
        pw = w / panels
        for i in range(panels):
            px = x + i * pw
            ph = h * self.rng.uniform(0.82, 1.0)
            tilt = lean * self.rng.uniform(0.4, 1.2)
            c = shade(base, self.rng.uniform(-0.12, 0.12))
            self.poly([(px, y + h), (px + tilt, y + h - ph), (px + pw + tilt, y + h - ph * 0.97),
                       (px + pw, y + h)], c, oc=INK, ow=3)
            for gx in np.linspace(px + 8, px + pw - 8, 5):
                self.line(gx, y + h - 4, gx + tilt, y + h - ph + 6, shade(c, -0.22), 3, 170)
            self.streaks(2, (px + 8, px + pw - 8), y + h - ph + 14, ph * 0.5, C("#6e4a30"), 65)

    def pole(self, x, y_base, h, lean=0.0, cross=True):
        tx = x + lean
        self.line(x, y_base, tx, y_base - h, C("#4a4238"), 13)
        self.line(x - 3, y_base, tx - 3, y_base - h, C("#6e6252"), 4)
        if cross:
            for fy, cw in ((0.97, 92), (0.88, 70)):
                cy = y_base - h * fy
                cx = x + lean * fy
                self.line(cx - cw / 2, cy, cx + cw / 2, cy - lean * 0.06, C("#4a4238"), 9)
                for ix in (-cw / 2 + 8, 0, cw / 2 - 8):
                    self.ellipse(cx + ix - 5, cy - 13, 10, 12, C("#8a9490"), oc=INK, ow=2)
        self.box(x + lean * 0.72 - 17, y_base - h * 0.72, 34, 46, C("#5d6660"), ow=3)

    def grass(self, x, y, w, n=16, c=C("#55663f")):
        for _ in range(n):
            gx = x + self.rng.uniform(0, w)
            for _ in range(4):
                self.line(gx, y, gx + self.rng.uniform(-13, 13), y - self.rng.uniform(13, 34), c, 3, 225)

    def finish(self, grime_y=None):
        if grime_y is not None:
            self.bottom_grime(grime_y, self.H - grime_y)
        return self.img
