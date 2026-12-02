"""Background batch 3 (Meta AI, style = left column of the bg03 matrix): facade modules for the last four outposts
(military, rooftop, islandshop, site). One long 21:9 elevation per outpost on magenta -> modules cut at fixed source
x ranges, all modules of an outpost share one scale (content height -> HC logical px, bottom on row 206).

  python tools/art/ai/build_bg03.py      # -> public/assets/sprites/scenery/fac_*.png (1x) and hires/scenery_fac_*.png (2x)

Sources: C:/AI/llo-tools/art/meta/raw/bg03/<outpost>.png (not in git).
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
sys.path.append("C:/AI/llo-tools/tools/art/ai")
sys.path.append("C:/AI/llo-tools/tools")
import build_bg02 as g  # noqa: E402

bp, b4 = g.bp, g.b4
RAW = Path("C:/AI/llo-tools/art/meta/raw/bg03")
REPO = Path(__file__).resolve().parents[3]
H, B = 208, 206

# outpost -> (content height in logical px, {module: (x0, x1) in source px})
OUTPOSTS = {
    "military": (206, {"mil_wall_a": (110, 580), "mil_wall_b": (580, 1035), "mil_bunker": (1035, 1425),
                       "mil_wall_c": (1425, 2030), "mil_tower": (2030, 2300)}),
    "rooftop": (150, {"roof_tank": (40, 540), "roof_rail": (540, 840), "roof_ac": (840, 1530),
                      "roof_hut": (1640, 2330)}),
    "islandshop": (206, {"island_lot_l": (0, 850), "island_store": (850, 1560), "island_lot_r": (1560, 2352)}),
    "site": (206, {"site_frame": (60, 1650), "site_crane": (1650, 2352)}),
}


def keyed(name: str) -> np.ndarray:
    src = Image.open(RAW / f"{name}.png").convert("RGB")
    im = np.array(g.bg_key(src, 0.0005))
    a = np.array(src).astype(int)
    r, gg, b = a[..., 0], a[..., 1], a[..., 2]
    ref = np.median(np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]]), 0)
    near = np.sqrt(((a - ref[None, None]) ** 2).sum(-1)) < 85
    mag = (r > 150) & (b > 130) & (gg < 110) & (r - gg > 80) & (b - gg > 60)
    im[..., 3] = np.where(near | mag, 0, im[..., 3])
    return im


def module(a: np.ndarray, x0: int, x1: int, y0: int, y1: int, s: float, K: int) -> np.ndarray:
    crop = Image.fromarray(a[y0:y1, x0:x1], "RGBA")
    w = max(1, round((x1 - x0) * s)) * K
    h = max(1, round((y1 - y0) * s)) * K
    small = np.array(bp.dark_preserving_resize(crop, (w, h), 60, 0.45))
    small[..., 3] = np.where(small[..., 3] > 127, 255, 0)
    out = np.zeros((H * K, w, 4), np.uint8)
    out[B * K - h:B * K] = small
    out[..., :3] = (out[..., :3].astype(np.float64) * g.NIGHT).clip(0, 255).astype(np.uint8)
    op = out[..., 3] > 0
    med = float(np.median(out[op][:, :3].mean(-1))) if op.any() else 0
    if med > g.MAX_MED:
        out[..., :3] = (out[..., :3].astype(np.float64) * (g.MAX_MED / med)).clip(0, 255).astype(np.uint8)
    out[B * K:, :, :3] = g.SIDEWALK
    out[B * K:, :, 3] = 255
    return out


def main():
    widths = {}
    for name, (hc, mods) in OUTPOSTS.items():
        a = keyed(name)
        op = a[..., 3] > 0
        ys = np.where(op.any(1))[0]
        y0, y1 = int(ys.min()), int(ys.max()) + 1
        s = hc / (y1 - y0)
        for K, out_dir, prefix, k in ((1, REPO / "public/assets/sprites/scenery", "fac_", 24),
                                      (2, REPO / "public/assets/sprites/hires", "scenery_fac_", 32)):
            raws = {m: module(a, x0, x1, y0, y1, s, K) for m, (x0, x1) in mods.items()}
            strip = Image.fromarray(np.concatenate(list(raws.values()), 1), "RGBA")
            pal = b4.pal_k(strip, k)
            for m, r in raws.items():
                q = b4.quant(Image.fromarray(r, "RGBA"), pal, outline_edges=True)
                q.save(out_dir / f"{prefix}{m}.png")
                if K == 1:
                    widths[m] = q.width
    print(widths)


if __name__ == "__main__":
    main()
