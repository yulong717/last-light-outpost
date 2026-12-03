"""Interior batch 1 (Meta AI, top row of the interior matrix = A1 prop style): tileable back walls for the 9 interior
styles and 4 interior floors.

  python tools/art/ai/build_interior01.py   # -> public/assets/sprites/scenery/int_<style>.png, floor_<style>.png (1x)
                                            #    and public/assets/sprites/hires/scenery_int_*.png, scenery_floor_*.png (2x)

Sources: C:/AI/llo-tools/art/meta/raw/interior01/walls1..3.png (three strips each), floors.png (2x2), not in git.
Wall height = the style's ceiling height (SceneryBuilder CEIL_M x 34 px), tile 384 wide (seamless cut + crossfade).
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
sys.path.append("C:/AI/llo-tools/tools/art/ai")
sys.path.append("C:/AI/llo-tools/tools")
import build_bg02 as g  # noqa: E402

b4 = g.b4
RAW = Path("C:/AI/llo-tools/art/meta/raw/interior01")
REPO = Path(__file__).resolve().parents[3]
M = 34
CEIL_M = {"store": 3.4, "ward": 3, "precinct": 3, "house": 2.8, "garage": 4.5, "bunker": 2.6, "warehouse": 5.8,
          "lobby": 4.2, "classroom": 3.2}
WALLS = {"walls1": ["store", "ward", "precinct"], "walls2": ["house", "garage", "bunker"],
         "walls3": ["warehouse", "lobby", "classroom"]}
FLOORS = ["tile", "linoleum", "wood", "checker"]  # 2x2 reading order
TILE_W, FLOOR_W, FLOOR_H = 384, 256, 154
DARK = 0.88


def _unused(mask: np.ndarray, n: int, min_frac: float = 0.1) -> list[tuple[int, int]]:
    segs, s = [], None
    for i, v in enumerate(mask):
        if not v and s is None:
            s = i
        if v and s is not None:
            if i - s > n * min_frac:
                segs.append((s, i))
            s = None
    if s is not None and n - s > n * min_frac:
        segs.append((s, n))
    return segs


def inner(c: Image.Image) -> Image.Image:
    """Inside the near-black frame Meta draws around each panel."""
    a = np.asarray(c.convert("L")).astype(int)
    dark = a < 60
    rows = np.where(dark.mean(1) > 0.7)[0]
    cols = np.where(dark.mean(0) > 0.7)[0]
    h, w = a.shape
    top = max([r for r in rows if r < h * 0.25], default=0) + 3
    bot = min([r for r in rows if r > h * 0.75], default=h) - 3
    left = max([x for x in cols if x < w * 0.1], default=0) + 3
    right = min([x for x in cols if x > w * 0.9], default=w) - 3
    return c.crop((left, top, right, bot))


def cells(name: str):
    im = Image.open(RAW / f"{name}.png").convert("RGB")
    W, H = im.size
    if name == "floors":
        boxes = [(0, 0, W // 2, H // 2), (W // 2, 0, W, H // 2), (0, H // 2, W // 2, H), (W // 2, H // 2, W, H)]
    else:
        boxes = [(0, H * i // 3, W, H * (i + 1) // 3) for i in range(3)]
    return [inner(im.crop(b)) for b in boxes]


def grade(img: Image.Image) -> Image.Image:
    a = np.asarray(img.convert("RGBA")).astype(np.float64)
    a[..., :3] *= DARK
    a[..., 3] = 255
    return Image.fromarray(a.clip(0, 255).astype(np.uint8), "RGBA")


def checker(c: Image.Image, grime: Image.Image, K: int) -> Image.Image:
    """Meta 的棋盤地板是透視斜的，平鋪會看出接縫：取它的深淺兩色重畫成正側視棋盤，
    再疊上亞麻地板那張的髒污（同一張圖的筆觸，風格一致）。"""
    a = np.asarray(c.convert("L")).astype(float)
    rgb = np.asarray(c.convert("RGB")).reshape(-1, 3).astype(float)
    lum = a.reshape(-1)
    lo = np.median(rgb[lum < np.percentile(lum, 30)], 0)
    hi = np.median(rgb[lum > np.percentile(lum, 70)], 0)
    w, h = FLOOR_W * K, FLOOR_H * K
    cw, ch = 32 * K, 22 * K
    y, x = np.mgrid[0:h, 0:w]
    rng = np.random.default_rng(7)
    jit = rng.uniform(0.92, 1.04, (h // ch + 2, w // cw + 2))
    par = ((x // cw) + (y // ch)) % 2
    out = np.where(par[..., None] == 0, lo, hi) * jit[y // ch, x // cw][..., None] * 0.8
    grout = ((x % cw) < K) | ((y % ch) < K)
    out[grout] *= 0.55
    g = np.asarray(grime.convert("L").resize((w + 40 * K, h), Image.BOX)).astype(float)
    g = np.asarray(b4.make_tile(Image.fromarray(g.astype(np.uint8)).convert("RGBA"), w, 32 * K).convert("L")).astype(float)
    d = (g - np.median(g)) / 255.0
    out *= (1 + np.clip(d, -0.5, 0.15) * 1.6)[..., None]
    return Image.fromarray(np.dstack([out.clip(0, 255), np.full((h, w), 255)]).astype(np.uint8), "RGBA")


def build():
    for K, sdir, prefix, k in ((1, REPO / "public/assets/sprites/scenery", "", 28),
                               (2, REPO / "public/assets/sprites/hires", "scenery_", 36)):
        for name, styles in WALLS.items():
            for st, c in zip(styles, cells(name)):
                h = round(CEIL_M[st] * M) * K
                s = h / c.height
                big = c.resize((max(TILE_W * K + 40 * K, round(c.width * s)), h), Image.BOX)
                tile = b4.make_tile(big.convert("RGBA"), TILE_W * K, 32 * K)
                q = b4.quant(grade(tile), b4.pal_k(grade(tile), k))
                q.save(sdir / f"{prefix}int_{st}.png")
                print(prefix + "int_" + st, q.size)
        fl = cells("floors")
        grime = fl[FLOORS.index("linoleum")]
        for st, c in zip(FLOORS, fl):
            c = c.crop((0, 0, c.width, round(c.height * 0.93)))  # Meta 在面板底緣留了一條髒污黑邊
            if st == "checker":
                tile = checker(c, grime, K)
                q = b4.quant(grade(tile), b4.pal_k(grade(tile), k))
                q.save(sdir / f"{prefix}floor_{st}.png")
                print(prefix + "floor_" + st, q.size)
                continue
            h = FLOOR_H * K
            s = h / c.height
            big = c.resize((max(FLOOR_W * K + 40 * K, round(c.width * s)), h), Image.BOX)
            tile = b4.make_tile(big.convert("RGBA"), FLOOR_W * K, 32 * K)
            q = b4.quant(grade(tile), b4.pal_k(grade(tile), k))
            q.save(sdir / f"{prefix}floor_{st}.png")
            print(prefix + "floor_" + st, q.size)


if __name__ == "__main__":
    build()
