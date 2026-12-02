"""128 stage 5e: guns and melee weapon bodies at 2x.
Guns: build_guns.py material grids doubled (np.repeat) then rendered with the same automatic 3-step shading, rust /
scratch noise and 4-neighbour outline at 2x (1 px outline = half a logical pixel), padded so every PNG is exactly
2x the 64 version (the game keeps reading gun_<id>.json in logical pixels).
Melee: build_props.weapon at 2x (Meta E4 crop -> 2x cell, 1 px outline).

  python tools/art/ai/build_hires_guns.py   # -> public/assets/sprites/hires/wpn_<gun>_<part>.png, wpn_<melee>_body.png
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
sys.path.append("C:/AI/llo-tools/tools/art/ai")
sys.path.append("C:/AI/llo-tools/tools")
import build_guns as bg  # noqa: E402

K = 2
OUT = bg.ROOT / "public/assets/sprites/hires"


def guns():
    for gid, spec in bg.GUNS.items():
        parts = {p: spec[p] for p in bg.PARTS if p in spec}
        w = max(len(r) for rows in parts.values() for r in rows)
        h = max(len(rows) for rows in parts.values())
        seed = sum(map(ord, gid))
        block = None
        if spec.get("window"):
            block = np.repeat(np.repeat(bg.grid(parts["mag"], w, h) != " ", K, 0), K, 1)
        for i, (name, rows) in enumerate(parts.items()):
            g = bg.grid(rows, w, h)
            if name == "body":
                for a, b, ch in spec.get("lines", []):
                    bg.line(g, a, b, ch)
            gk = np.repeat(np.repeat(g, K, 0), K, 1)
            a = bg.render(gk, seed * 7 + i, block if name == "body" else None)
            a = np.pad(a, ((1, 1), (1, 1), (0, 0)))
            Image.fromarray(a, "RGBA").save(OUT / f"wpn_{gid}_{name}.png")
        print(gid, (w + 2) * K, (h + 2) * K)


def melee():
    import build_props as pr
    bp = pr.bp
    for wid, (box, (w, h), gf) in pr.WEAPONS.items():
        W, H = w * K, h * K
        im, fb = pr.full_box("E4_melee", box)
        o = bp.crop(bp.key(im.crop(fb)))
        small = np.array(bp.dark_preserving_resize(o, (W, H), 60, 1.01))
        cov = np.array(Image.fromarray((np.array(o)[..., 3] > 0).astype(np.float32), "F").resize((W, H), Image.BOX))
        op = cov >= 0.4
        pal = bp.palette_from(Image.fromarray(np.dstack([small[..., :3], op * 255]).astype(np.uint8), "RGBA"), 10)[1:]
        lab = bp.srgb_to_oklab(small[..., :3].reshape(-1, 3))
        q = pal[((lab[:, None] - bp.srgb_to_oklab(pal)[None]) ** 2).sum(-1).argmin(1)].reshape(H, W, 3)
        c = np.zeros((H + 2 * K, W + 2 * K, 4), np.uint8)
        m = np.zeros(c.shape[:2], bool)
        m[K:-K, K:-K] = op
        ring = (np.roll(m, 1, 0) | np.roll(m, -1, 0) | np.roll(m, 1, 1) | np.roll(m, -1, 1)) & ~m
        c[K:-K, K:-K, :3] = q
        c[m, 3] = 255
        c[ring, :3] = pr.OUTLINE
        c[ring, 3] = 255
        Image.fromarray(c, "RGBA").save(OUT / f"wpn_{wid}_body.png")
        print(wid, c.shape[1], c.shape[0])


if __name__ == "__main__":
    guns()
    melee()
