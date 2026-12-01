"""Shop sign modules for the street shopfronts (pixel art, drawn procedurally; no text, the game writes the names).

  python tools/art/ai/build_signs.py            # -> public/assets/sprites/scenery/signs/*.png + overview sheet

Style reference: Meta AI sheets docs/ai-art/ref/signs_*.jpg (light box, iron sheet, faded paint, broken acrylic,
wooden frame, side light boxes, awnings). Same light as the shopfronts: muted, grimy, light from the upper left,
1 px near-black outline #121110.

Horizontal plates  sign_<style>_<w>.png      w = 112 / 140 / 176, cell w x 24
Vertical (side)    vsign_<style>_<w>.png     18 x 64 and 22 x 88
  Sheet = 2 x 2 cells: row 0 = base (frame, rivets, rust, holes; NOT tinted), row 1 = face (grey, tinted in game);
  column 0 = lit / intact, column 1 = unlit / damaged.  The game draws face (tint) first, base on top.
Icons              sign_icons.png            16 x 16 cells, order in ICONS (coloured, not tinted)
Awnings            awning_<style>_<w>.png    w = 136 / 170 / 204, 14 high, one frame (coloured)
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "public/assets/sprites/scenery/signs"
SHEET = ROOT / "docs/screenshots/art-style/17_signs_sheet.png"
OL = (18, 17, 16)

H_STYLES = ["box", "tin", "faded", "cracked", "wood"]
H_WIDTHS = [112, 140, 176]
V_STYLES = ["box", "tin", "cracked"]
V_SIZES = [(18, 64), (22, 88)]
ICONS = ["cross", "wrench", "scissors", "bowl", "cup", "glasses", "coin", "pc", "betel", "rice",
         "hammer", "gourd", "mic", "book", "bed", "clover"]
AWNINGS = ["red", "green", "blue"]
AWN_WIDTHS = [136, 170, 204]

METAL_L, METAL_M, METAL_D, METAL_K = (132, 136, 140), (96, 100, 106), (62, 64, 70), (40, 41, 45)
RUST_L, RUST_M, RUST_D = (160, 94, 46), (122, 64, 32), (80, 44, 26)
WOOD_L, WOOD_M, WOOD_D = (138, 94, 54), (104, 68, 38), (66, 42, 24)
PRIMER = (150, 146, 136)


# ───────────────────────── helpers ─────────────────────────

class Layer:
    def __init__(self, w: int, h: int):
        self.a = np.zeros((h, w, 4), np.uint8)
        self.w, self.h = w, h

    def px(self, x: int, y: int, c):
        if 0 <= x < self.w and 0 <= y < self.h:
            self.a[y, x, :3] = c[:3]
            self.a[y, x, 3] = 255

    def rect(self, x: int, y: int, w: int, h: int, c):
        x0, y0, x1, y1 = max(0, x), max(0, y), min(self.w, x + w), min(self.h, y + h)
        if x1 > x0 and y1 > y0:
            self.a[y0:y1, x0:x1, :3] = c[:3]
            self.a[y0:y1, x0:x1, 3] = 255

    def clear(self, mask):
        self.a[mask] = 0


def bell(n: int) -> np.ndarray:
    t = np.linspace(-1, 1, n)
    return np.exp(-(t ** 2) * 2.2)


def grey(f: np.ndarray, mask: np.ndarray) -> np.ndarray:
    out = np.zeros(f.shape + (4,), np.uint8)
    v = np.clip(f, 0, 255).astype(np.uint8)
    out[..., 0] = out[..., 1] = out[..., 2] = v
    out[..., 3] = np.where(mask, 255, 0)
    return out


def blob(rng, w, h, cx, cy, rx, ry) -> np.ndarray:
    yy, xx = np.mgrid[0:h, 0:w]
    d = ((xx - cx) / max(rx, 0.5)) ** 2 + ((yy - cy) / max(ry, 0.5)) ** 2
    return d + rng.normal(0, 0.25, (h, w)) < 1


def paint(layer: Layer, mask, c):
    layer.a[mask, :3] = c[:3]
    layer.a[mask, 3] = 255


def corner_cut(w, h, corner: str, size: int, rng) -> np.ndarray:
    """jagged triangle mask at a corner (True = removed)"""
    yy, xx = np.mgrid[0:h, 0:w]
    if corner[1] == "r":
        xx = w - 1 - xx
    if corner[0] == "b":
        yy = h - 1 - yy
    jag = rng.integers(-1, 2, (h, w))
    return xx + yy * 1.6 + jag < size


def outline(base: Layer, face: Layer):
    """1 px outline on every opaque pixel that touches transparency or the cell border (on the base layer)."""
    op = (base.a[..., 3] > 0) | (face.a[..., 3] > 0)
    pad = np.pad(op, 1, constant_values=False)
    edge = op & ~(pad[:-2, 1:-1] & pad[2:, 1:-1] & pad[1:-1, :-2] & pad[1:-1, 2:])
    base.a[edge, :3] = OL
    base.a[edge, 3] = 255
    face.a[edge] = 0


def rivet(b: Layer, x, y):
    b.px(x, y, METAL_K)
    b.px(x - 1, y - 1, METAL_L)


def rust_streaks(rng, b: Layer, n, y0, ymax, region=None):
    for _ in range(n):
        x = int(rng.integers(3, b.w - 3)) if region is None else int(rng.integers(*region))
        ln = int(rng.integers(2, 6))
        for k in range(ln):
            if y0 + k < ymax:
                b.px(x, y0 + k, RUST_M if k < ln - 1 else RUST_D)


def dirt(rng, f, mask, amount, bottom_rows=4):
    h, w = f.shape
    n = rng.random((h, w))
    yy = np.mgrid[0:h, 0:w][0]
    low = yy >= h - bottom_rows - 1
    f[mask & (n < amount)] -= 18
    f[mask & low & (n < amount * 3)] -= 22
    # drips from the top edge
    for _ in range(max(1, w // 14)):
        x = int(rng.integers(0, w))
        ln = int(rng.integers(2, max(3, h // 3)))
        col = mask[:, x]
        ys = np.where(col)[0]
        if len(ys):
            f[ys[0]:ys[0] + ln, x] -= 26


# ───────────────────────── sign styles ─────────────────────────
# each returns (base, face) for a w x h cell; lit=False is the unlit / damaged frame

def frame_metal(b: Layer, ring=2):
    w, h = b.w, b.h
    b.rect(1, 1, w - 2, h - 2, METAL_M)
    b.rect(1, 1, w - 2, 1, METAL_L)
    b.rect(1, 1, 1, h - 2, METAL_L)
    b.rect(1, h - 2, w - 2, 1, METAL_D)
    b.rect(w - 2, 1, 1, h - 2, METAL_D)
    if ring >= 2:
        b.rect(2, 2, w - 4, h - 4, METAL_K)    # inner shadow line, face goes inside


def face_mask(w, h, inset):
    m = np.zeros((h, w), bool)
    m[inset:h - inset, inset:w - inset] = True
    return m


def st_box(w, h, lit, rng, vertical=False):
    b, f = Layer(w, h), Layer(w, h)
    frame_metal(b)
    m = face_mask(w, h, 3)
    b.clear(m)
    yy, xx = np.mgrid[0:h, 0:w]
    across = bell(w)[None, :] if vertical else bell(h)[:, None]
    if lit:
        v = 188 + 44 * across + rng.normal(0, 4, (h, w))
        # fluorescent tubes behind the acrylic
        for t in ((w // 3, 2 * w // 3) if vertical else (h // 3, 2 * h // 3)):
            if vertical:
                v[:, t] += 10
            else:
                v[t, :] += 10
    else:
        v = 92 + 14 * across + rng.normal(0, 4, (h, w))
    dirt(rng, v, m, 0.05 if lit else 0.08)
    f.a = grey(v, m)
    for (x, y) in ((2, 2), (w - 3, 2), (2, h - 3), (w - 3, h - 3)):
        b.px(x, y, METAL_L)
    rust_streaks(rng, b, 2 if lit else 4, h - 2, h)
    outline(b, f)
    return b, f


def st_tin(w, h, lit, rng, vertical=False):
    b, f = Layer(w, h), Layer(w, h)
    frame_metal(b, ring=1)
    b.rect(2, 2, w - 4, h - 4, METAL_D)
    m = face_mask(w, h, 3)
    b.clear(m)
    yy, xx = np.mgrid[0:h, 0:w]
    rib = np.array([206, 222, 182, 160])
    v = (rib[(yy if vertical else xx) % 4] + rng.normal(0, 4, (h, w))).astype(float)
    if not lit:
        v *= 0.84
    dirt(rng, v, m, 0.06)
    # dent: a darker oval
    if not lit:
        cx, cy = rng.integers(w // 4, 3 * w // 4), rng.integers(h // 3, 2 * h // 3)
        v[blob(rng, w, h, cx, cy, max(3, w // 8), max(3, h // 5))] -= 40
    f.a = grey(v, m)
    # rivets
    if vertical:
        for y in range(5, h - 3, 9):
            rivet(b, 2, y)
            rivet(b, w - 3, y)
    else:
        for x in range(5, w - 3, 10):
            rivet(b, x, 2)
            rivet(b, x, h - 3)
    # rust patches over the paint (base layer, drawn over the face)
    for _ in range((w * h) // (260 if lit else 140)):
        cx, cy = rng.integers(2, w - 2), rng.integers(2, h - 2)
        mk = blob(rng, w, h, cx, cy, rng.uniform(1.5, 4), rng.uniform(1, 3)) & m
        paint(b, mk, RUST_M)
        paint(b, mk & blob(rng, w, h, cx, cy, 1.2, 1.0), RUST_D)
    rust_streaks(rng, b, 4, h // 2, h - 2)
    if not lit:   # torn hole
        cx, cy = rng.integers(w // 3, 2 * w // 3), rng.integers(h // 3, 2 * h // 3)
        hole = blob(rng, w, h, cx, cy, max(1.6, w / 16), 2.2 if not vertical else 3)
        b.clear(hole)
        f.clear(hole)
    outline(b, f)
    return b, f


def st_faded(w, h, lit, rng, vertical=False):
    b, f = Layer(w, h), Layer(w, h)
    b.rect(1, 1, w - 2, h - 2, (64, 62, 58))
    m = face_mask(w, h, 2)
    b.clear(m)
    xx = np.mgrid[0:h, 0:w][1]
    v = 214 - 26 * (xx / w) + np.random.default_rng(int(rng.integers(1e9))).normal(0, 5, (h, w))
    if not lit:
        v = v * 0.82
    dirt(rng, v, m, 0.07)
    f.a = grey(v, m)
    # peeled paint: primer / rust shows through
    for _ in range((w * h) // (200 if lit else 90)):
        cx, cy = rng.integers(2, w - 2), rng.integers(2, h - 2)
        mk = blob(rng, w, h, cx, cy, rng.uniform(1.5, 5), rng.uniform(1, 2.5)) & m
        paint(b, mk, PRIMER)
        edge = mk & ~np.roll(mk, 1, 0)
        paint(b, edge, (186, 182, 170))
        if rng.random() < 0.4:
            paint(b, mk & blob(rng, w, h, cx, cy, 1.2, 1), RUST_M)
    rust_streaks(rng, b, 3, h - 3, h)
    if not lit:
        cut = corner_cut(w, h, "br", max(6, min(w, h) // 2), rng)
        b.clear(cut)
        f.clear(cut)
    outline(b, f)
    return b, f


def st_cracked(w, h, lit, rng, vertical=False):
    b, f = st_box(w, h, lit, rng, vertical)
    m = f.a[..., 3] > 0
    v = f.a[..., 0].astype(float)
    # cracks: random walks from an impact point
    cx, cy = int(rng.integers(w // 4, 3 * w // 4)), int(rng.integers(h // 4, 3 * h // 4))
    for k in range(5):
        x, y = cx, cy
        ang = k * 1.26 + rng.uniform(-0.3, 0.3)
        for _ in range(int(rng.integers(5, max(7, max(w, h) // 3)))):
            x += np.cos(ang) + rng.uniform(-0.4, 0.4)
            y += np.sin(ang) * (0.6 if not vertical else 1.2) + rng.uniform(-0.3, 0.3)
            ix, iy = int(round(x)), int(round(y))
            if 0 <= ix < w and 0 <= iy < h and m[iy, ix]:
                v[iy, ix] = 70 if lit else 50
                if iy + 1 < h and m[iy + 1, ix] and lit:
                    v[iy + 1, ix] = min(255, v[iy + 1, ix] + 20)
    f.a = grey(v, m)
    # missing corner exposing the tubes inside
    corner = "tr" if not vertical else "bl"
    size = 22 if not vertical else 14
    cut = corner_cut(w, h, corner, size, rng)
    inner = cut & ~corner_cut(w, h, corner, 3, rng)
    f.clear(cut)
    b.clear(cut)
    paint(b, inner, (30, 30, 34))
    tube = (236, 244, 230) if lit else (92, 96, 98)
    yy, xx = np.mgrid[0:h, 0:w]
    lines = (yy % 5 == 2) if not vertical else (xx % 6 == 3)
    paint(b, inner & lines, tube)
    outline(b, f)
    return b, f


def st_wood(w, h, lit, rng, vertical=False):
    b, f = Layer(w, h), Layer(w, h)
    b.rect(1, 1, w - 2, h - 2, WOOD_M)
    yy, xx = np.mgrid[0:h, 0:w]
    grain = rng.random((h, w))
    inside = (xx >= 1) & (xx < w - 1) & (yy >= 1) & (yy < h - 1)
    top = (yy <= 3) | (yy >= h - 4)
    side = ((xx <= 3) | (xx >= w - 4)) & ~top
    paint(b, inside & top & (grain < 0.25), WOOD_D)
    paint(b, inside & side & (grain < 0.25), WOOD_D)
    b.rect(1, 1, w - 2, 1, WOOD_L)
    b.rect(4, 4, w - 8, h - 8, WOOD_D)     # inner groove
    for (x, y) in ((2, 2), (w - 3, 2), (2, h - 3), (w - 3, h - 3)):
        b.px(x, y, METAL_K)    # nails
    m = face_mask(w, h, 5)
    b.clear(m)
    v = 196 + rng.normal(0, 4, (h, w))
    v[(yy % 6 == 0)] -= 14      # painted planks
    if not lit:
        v *= 0.8
    dirt(rng, v, m, 0.06)
    f.a = grey(v, m)
    if not lit:   # one corner of the frame broken off, a crack in the boards
        cut = corner_cut(w, h, "bl", max(6, min(w, h) // 2), rng)
        b.clear(cut)
        f.clear(cut)
        x = int(rng.integers(w // 3, 2 * w // 3))
        for y in range(5, h - 5):
            x += int(rng.integers(-1, 2))
            if 0 <= x < w:
                f.a[y, x, :3] = 60
    outline(b, f)
    return b, f


STYLE_FN = {"box": st_box, "tin": st_tin, "faded": st_faded, "cracked": st_cracked, "wood": st_wood}


def sign_sheet(style: str, w: int, h: int, seed: int, vertical=False) -> Image.Image:
    sheet = np.zeros((2 * h, 2 * w, 4), np.uint8)
    for col, lit in enumerate((True, False)):
        rng = np.random.default_rng(seed + col * 101)
        b, f = STYLE_FN[style](w, h, lit, rng, vertical)
        sheet[0:h, col * w:(col + 1) * w] = b.a
        sheet[h:2 * h, col * w:(col + 1) * w] = f.a
    return Image.fromarray(sheet, "RGBA")


# ───────────────────────── icons (16 x 16) ─────────────────────────

PAL = {
    "W": (236, 232, 220), "w": (176, 172, 162), "K": (44, 42, 40), "G": (84, 200, 100), "g": (40, 128, 60),
    "L": (190, 250, 190), "R": (204, 56, 44), "r": (132, 32, 28), "Y": (230, 186, 64), "y": (150, 108, 36),
    "S": (178, 184, 192), "s": (104, 110, 118), "B": (146, 96, 54), "b": (92, 58, 32), "C": (100, 196, 214),
    "c": (44, 104, 124), "O": (226, 132, 52), "P": (236, 220, 170),
}
ICON_MAPS = {
    "cross": [
        "....GGGGGG....",
        "....GLLLLG....",
        "....GLGGLG....",
        "....GLGGgG....",
        "GGGGGLGGgGGGGG",
        "GLLLLLGGgLLLLG",
        "GLGGGGGGGGGGgG",
        "GLGGGGGGGGGGgG",
        "GggggLGGgggggG",
        "GGGGGLGGgGGGGG",
        "....GLGGgG....",
        "....GLGGgG....",
        "....GggggG....",
        "....GGGGGG....",
    ],
    "wrench": [
        "..........SS..",
        ".........SSs..",
        "........SSs...",
        "....SS..SS..SS",
        "...SSs.SSSSSSs",
        "...Ss.SSSSSSs.",
        "...SsSSsssss..",
        "....SSSs......",
        "...SSSs.......",
        "..SSSs........",
        ".SSSs.........",
        "SSSs..........",
        "SSs...........",
        ".s............",
    ],
    "scissors": [
        "..S.........S.",
        "..SS.......SS.",
        "...SS.....SS..",
        "....SS...SS...",
        ".....SS.SS....",
        "......SSS.....",
        "......SKS.....",
        ".....SSsSS....",
        "....rR...Rr...",
        "...RR.....RR..",
        "..R..R...R..R.",
        "..R..R...R..R.",
        "...RR.....RR..",
        "..............",
    ],
    "bowl": [
        "...W...W...W..",
        "....W...W...W.",
        "...W...W...W..",
        "....W...W...W.",
        "..............",
        "WWWWWWWWWWWWWW",
        "PYYPYYPYYPYYPw",
        "WWWWWWWWWWWWWw",
        ".WRRWWWWWRRWw.",
        ".WWWWWWWWWWWw.",
        "..WWWWWWWWWw..",
        "...wwwwwwww...",
        ".....wwww.....",
        "....wwwwww....",
    ],
    "cup": [
        "....W...W.....",
        ".....W...W....",
        "....W...W.....",
        "..............",
        ".WWWWWWWWWW...",
        ".WbbbbbbbbW...",
        ".WWWWWWWWWWWW.",
        ".WWWWWWWWWW.Ww",
        ".WRRRRRRRWW.Ww",
        ".WWWWWWWWWW.Ww",
        ".WWWWWWWWWWWw.",
        "..wWWWWWWWw...",
        "...wwwwwww....",
        "..............",
    ],
    "glasses": [
        "..............",
        "..............",
        "..............",
        "K............K",
        ".K..........K.",
        ".KKKKKK.KKKKKK",
        "KKCCCCKKKCCCCK",
        ".KCLCcK.KCLCcK",
        ".KCCccK.KCCccK",
        ".KCcccK.KCcccK",
        "..KKKK...KKKK.",
        "..............",
        "..............",
        "..............",
    ],
    "coin": [
        "....YYYYYY....",
        "..YYPPPPPPYY..",
        ".YPPYYYYYYyYY.",
        ".YPYYYYYYYYyY.",
        "YPYYYKKKKYYYyY",
        "YPYYYKyyKYYYyY",
        "YPYYYKyyKYYYyY",
        "YPYYYKKKKYYYyY",
        "YPYYYYYYYYYYyY",
        ".YPYYYYYYYYyY.",
        ".YYyYYYYYYyyY.",
        "..YYyyyyyyYY..",
        "....YYYYYY....",
        "..............",
    ],
    "pc": [
        "SSSSSSSSSSSSSS",
        "SKKKKKKKKKKKKs",
        "SKCCCCCCCCCCKs",
        "SKCLLCCCCCCcKs",
        "SKCLCCCCCCccKs",
        "SKCCCCCCCcccKs",
        "SKCCCCCCccccKs",
        "SKKKKKKKKKKKKs",
        "SSSSSSSSSSSSSs",
        "ssssssSSssssss",
        "......Ss......",
        "......Ss......",
        "...SSSSSSSs...",
        "...sssssssss..",
    ],
    "betel": [
        "..........G...",
        "........GGG...",
        "......GGLGg...",
        ".....GGLGGg...",
        "....GGLGGgg...",
        "...GGLGGgg....",
        "..GGLGGgg.....",
        "..GLGGgg......",
        ".GLGgg..RRr...",
        ".GGgg..RRRRr..",
        ".Gg....RRRRr..",
        "gg......RRr...",
        "g.............",
        "..............",
    ],
    "rice": [
        "..b........b..",
        "...b......b...",
        "....b....b....",
        ".....WWWW.....",
        "...WWWWWWWW...",
        "..WWWWwWWWWW..",
        ".WWwWWWWWwWWW.",
        "RRRRRRRRRRRRRr",
        "RWRRWRRWRRWRRr",
        ".RRRRRRRRRRRr.",
        "..RRRRRRRRRr..",
        "...rrrrrrrr...",
        ".....rrrr.....",
        "....rrrrrr....",
    ],
    "hammer": [
        "..SSSSSSs.....",
        ".SSSSSSSSs....",
        "SSSSSSSSSs....",
        "SSssSSsssSS...",
        "s...BBb..sSS..",
        "....BBb...ss..",
        "....BBb.......",
        "....BBb.......",
        "....BBb.......",
        "....BBb.......",
        "....BBb.......",
        "....bbb.......",
        "....BBb.......",
        "....bbb.......",
    ],
    "gourd": [
        "......b.......",
        "......bG......",
        ".....OOOO.....",
        "....OYOOOO....",
        "....OYOOOr....",
        ".....OOrr.....",
        "......RR......",
        "...OOOOOOOO...",
        "..OYYOOOOOOO..",
        ".OYOOOOOOOOOr.",
        ".OYOOOOOOOOOr.",
        ".OOOOOOOOOOrr.",
        "..OOOOOOOOrr..",
        "....rrrrrr....",
    ],
    "mic": [
        "....SSSSS.....",
        "...SSKSKSs....",
        "...SKSKSKs....",
        "...SSKSKSs....",
        "...SKSKSKs....",
        "....SSSSs.....",
        ".....KKK......",
        ".....KKK......",
        ".....KRK......",
        ".....KKK......",
        ".....KKK......",
        ".....KKK......",
        "......K.......",
        "......K.......",
    ],
    "book": [
        "..............",
        "..WWWWW.WWWWW.",
        ".WWKKKW.WKKKWW",
        ".WWWWWW.WWWWWW",
        ".WWKKKW.WKKKWW",
        ".WWWWWW.WWWWWW",
        ".WWKKKW.WKKKWW",
        ".WWWWWW.WWWWWW",
        ".WWKKWW.WKKWWW",
        ".WWWWWWbWWWWWW",
        "RRRRRRRbRRRRRR",
        "rRRRRRRbRRRRRr",
        ".rrrrrrrrrrrr.",
        "..............",
    ],
    "bed": [
        "..............",
        "..............",
        "B.............",
        "B.............",
        "BWWW..........",
        "BWWWW.........",
        "BWWWRRRRRRRRR.",
        "BRRRRRRRRRRRRr",
        "BRRRRRRRRRRRRr",
        "BBBBBBBBBBBBBB",
        "BbbbbbbbbbbbbB",
        "B............B",
        "b............b",
        "..............",
    ],
    "clover": [
        "..............",
        "...GGG..GGG...",
        "..GLGGGGLGGG..",
        "..GGGGGGGGGg..",
        "...GGGGGGGg...",
        ".GGG.GGGG.GGG.",
        "GLGGGGGGGGLGGg",
        "GGGGGGGGGGGGGg",
        ".GGGGGGGGGGgg.",
        "...ggGGGGgg...",
        "......gG......",
        "......gG......",
        ".....gG.......",
        "..............",
    ],
}


def icon(name: str) -> np.ndarray:
    a = np.zeros((16, 16, 4), np.uint8)
    for y, row in enumerate(ICON_MAPS[name]):
        assert len(row) == 14, (name, y, len(row))
        for x, ch in enumerate(row):
            if ch != ".":
                a[y + 1, x + 1, :3] = PAL[ch]
                a[y + 1, x + 1, 3] = 255
    # 1 px outline outside the shape (8-neighbourhood)
    op = a[..., 3] > 0
    pad = np.pad(op, 1)
    near = np.zeros_like(op)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            near |= pad[1 + dy:17 + dy, 1 + dx:17 + dx]
    ring = near & ~op
    a[ring, :3] = OL
    a[ring, 3] = 255
    return a


# ───────────────────────── awnings ─────────────────────────

AWN_COL = {"red": ((176, 52, 40), (206, 196, 176)), "green": ((52, 120, 70), (206, 196, 176)), "blue": ((52, 86, 138), (68, 102, 152))}


def awning(style: str, w: int, seed: int) -> Image.Image:
    h = 14
    rng = np.random.default_rng(seed)
    a, c2 = AWN_COL[style]
    L = Layer(w, h)
    yy, xx = np.mgrid[0:h, 0:w]
    stripe = (xx // 8) % 2 == 0
    body = yy < 10
    # scallops along the bottom (every 8 px a half disc)
    sc = (yy >= 10) & (((xx % 8) - 3.5) ** 2 / 16 + (yy - 10) ** 2 / 12 < 1)
    shape = body | sc
    col = np.where(stripe[..., None], np.array(a), np.array(c2)).astype(float)
    shade = 0.62 + 0.38 * np.clip(yy / 7, 0, 1)            # top in the shadow of the sign
    shade = shade * (1 - 0.12 * (yy >= 9))
    col = col * shade[..., None] * (1 + rng.normal(0, 0.03, (h, w)))[..., None]
    L.a[..., :3] = np.clip(col, 0, 255).astype(np.uint8)
    L.a[..., 3] = np.where(shape, 255, 0)
    # grime + tears (holes and hanging strips)
    g = rng.random((h, w)) < 0.06
    L.a[g & shape, :3] = (L.a[g & shape, :3] * 0.7).astype(np.uint8)
    for _ in range(w // 40):
        cx, cy = rng.integers(6, w - 6), rng.integers(4, 11)
        hole = blob(rng, w, h, cx, cy, rng.uniform(1.5, 3.5), rng.uniform(1.2, 2.5))
        L.clear(hole)
    for _ in range(w // 60):
        x = int(rng.integers(4, w - 6))
        L.clear((xx >= x) & (xx < x + 3) & (yy >= 9))
    L.a[0, :, :3] = METAL_K      # iron rod at the top
    L.a[0, :, 3] = 255
    pad = np.pad(L.a[..., 3] > 0, 1)
    op = L.a[..., 3] > 0
    edge = op & ~(pad[:-2, 1:-1] & pad[2:, 1:-1] & pad[1:-1, :-2] & pad[1:-1, 2:])
    edge[0, :] = op[0, :]
    L.a[edge, :3] = OL
    return Image.fromarray(L.a, "RGBA")


# ───────────────────────── build + overview ─────────────────────────

TINTS = [(208, 64, 48), (52, 108, 196), (64, 160, 86), (224, 176, 48), (150, 70, 170), (236, 232, 220)]


def composed(sheet: Image.Image, w: int, h: int, col: int, tint) -> Image.Image:
    a = np.array(sheet)
    face = a[h:2 * h, col * w:(col + 1) * w].astype(float)
    face[..., :3] = face[..., :3] * np.array(tint) / 255
    out = Image.fromarray(face.astype(np.uint8), "RGBA")
    out.alpha_composite(Image.fromarray(a[0:h, col * w:(col + 1) * w], "RGBA"))
    return out


def build():
    OUT.mkdir(parents=True, exist_ok=True)
    made = {}
    for si, st in enumerate(H_STYLES):
        for w in H_WIDTHS:
            im = sign_sheet(st, w, 24, 1000 + si * 37 + w)
            im.save(OUT / f"sign_{st}_{w}.png")
            made[("h", st, w)] = im
    for si, st in enumerate(V_STYLES):
        for (w, h) in V_SIZES:
            im = sign_sheet(st, w, h, 2000 + si * 37 + w, vertical=True)
            im.save(OUT / f"vsign_{st}_{w}.png")
            made[("v", st, w)] = im
    icons = np.concatenate([icon(n) for n in ICONS], axis=1)
    Image.fromarray(icons, "RGBA").save(OUT / "sign_icons.png")
    for ai, st in enumerate(AWNINGS):
        for w in AWN_WIDTHS:
            im = awning(st, w, 3000 + ai * 13 + w)
            im.save(OUT / f"awning_{st}_{w}.png")
            made[("a", st, w)] = im
    overview(made, icons)
    print("signs ->", OUT, len(list(OUT.glob("*.png"))), "files; sheet ->", SHEET)


def overview(made, icons, sc=3):
    bg = (58, 60, 66)
    W = 2 * 176 + 3 * 12 + 4 * 30 + 20
    canvas = Image.new("RGBA", (1000, 560), bg + (255,))
    y = 8
    for si, st in enumerate(H_STYLES):
        x = 8
        for wi, w in enumerate(H_WIDTHS):
            im = made[("h", st, w)]
            for col in (0, 1):
                canvas.alpha_composite(composed(im, w, 24, col, TINTS[(si + wi) % len(TINTS)]), (x, y + col * 28))
            x += w + 10
        y += 62
    yv = y + 4
    x = 8
    for si, st in enumerate(V_STYLES):
        for (w, h) in V_SIZES:
            im = made[("v", st, w)]
            for col in (0, 1):
                canvas.alpha_composite(composed(im, w, h, col, TINTS[(si * 2 + w) % len(TINTS)]), (x, yv))
                x += w + 6
            x += 6
    x += 10
    ic = Image.fromarray(icons, "RGBA")
    for i in range(len(ICONS)):
        canvas.alpha_composite(ic.crop((i * 16, 0, i * 16 + 16, 16)), (x + (i % 8) * 20, yv + (i // 8) * 20))
    ya = yv + 96
    x = 8
    for st in AWNINGS:
        for w in AWN_WIDTHS[:2]:
            canvas.alpha_composite(made[("a", st, w)], (x, ya))
            x += w + 8
        if x > 400:
            x = 8
            ya += 20
    canvas = canvas.crop((0, 0, 980, ya + 24))
    canvas.resize((canvas.width * sc, canvas.height * sc), Image.NEAREST).save(SHEET)


if __name__ == "__main__":
    build()
