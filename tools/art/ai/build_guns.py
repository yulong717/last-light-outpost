"""Firearm sprites in the new style (pixel art, drawn procedurally from material maps).

  python tools/art/ai/build_guns.py        # -> public/assets/sprites/weapons/gun_<id>_<part>.png + gun_<id>.json
                                            #    + docs/screenshots/art-style/19_guns_sheet.png (old vs new)

Why procedural: guns are 15-50 px long and must split into exact parts (slide, magazine, hinge…);
AI downscales smear those 1-2 px parts. Same look as the new melee weapons / Akai:
1 px outline #121110 (4-neighbour), 3-tone shading per part (light from above), grimy wear
(scratches, rust, worn polymer edges, wood grain), muted palette.

Each gun = parts drawn on ONE canvas (same size, coordinates aligned to body); stacking
hinge < mag < body < action gives the complete gun. Letters in the maps:
  material (auto 3-tone): k polymer  g gunmetal  s steel  w wood  o olive  t tan  h rubber
  fixed: x dark detail  y brass  r red  e glint  c string  R rust
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "public/assets/sprites/weapons"
SHEET = ROOT / "docs/screenshots/art-style/19_guns_sheet.png"
OL = (18, 17, 16)

MAT = {  # light, mid, dark
    "k": ((72, 72, 74), (48, 48, 52), (32, 32, 35)),
    "g": ((108, 110, 112), (78, 80, 84), (54, 55, 59)),
    "s": ((152, 152, 146), (118, 118, 114), (84, 85, 84)),
    "w": ((140, 96, 56), (106, 70, 40), (70, 44, 26)),
    "o": ((112, 114, 78), (84, 88, 58), (58, 62, 42)),
    "t": ((156, 138, 100), (124, 108, 78), (90, 80, 58)),
    "h": ((92, 84, 68), (68, 62, 50), (48, 44, 36)),
}
FIXED = {
    "x": (30, 29, 29), "y": (186, 150, 70), "r": (138, 52, 40), "e": (196, 196, 186),
    "c": (176, 160, 124), "R": (120, 64, 34),
}
RUST = ((122, 66, 36), (98, 54, 30))
PARTS = ["hinge", "mag", "body", "action"]  # back-to-front draw order


def P(*rows: str) -> list[str]:
    return [r.replace(".", " ") for r in rows]


# Every part map starts at canvas row 0 / col 0 (dots = empty) so all parts line up.
GUNS: dict[str, dict] = {
    # ── pistols ───────────────────────────────────────────
    "m1911": dict(
        action=P(
            "..s..........s.",
            "sssssssssssssss",
            "sxsxssssxxsssss",
        ),
        body=P(
            "...............",
            "...............",
            "...............",
            "..gggggggggggg.",
            "..wwg.x.g......",
            "..wwwgggg......",
            ".wwww..........",
            ".wwww..........",
            ".www...........",
        ),
        mag=P(
            "", "", "", "",
            "..gg",
            "..gg",
            ".ggg",
            ".ggg",
            ".ggg",
            ".kkk",
        ),
        grip=(3, 5), muzzle=(14, 1), eject=(8, 1), travel=(-3, 0), reach=13, drop=0,
    ),
    "python": dict(
        body=P(
            ".gg............g.",
            "..ggggggggggggggg",
            "..g.....ggggggggg",
            "..g.....ggggggggg",
            "..g.....gggggggg.",
            ".wggggggg........",
            ".www.x.g.........",
            "wwww.ggg.........",
            "www..............",
            "ww...............",
        ),
        mag=P(
            "",
            "",
            "...sxsxs",
            "...sxsxs",
            "...sxsxs",
        ),
        grip=(2, 6), muzzle=(16, 2), eject=(5, 3), reach=13, drop=0, window=True,
    ),
    # ── SMG / rifles ──────────────────────────────────────
    "mp5": dict(
        action=P(
            ".....................ss",
        ),
        body=P(
            "..........kk.............k..",
            "kkkkkkkkkkggggggggggggggggg.",
            "kk........gggggggggggggggggss",
            "kkkkkkkkkkgggggggggggggggggk.",
            "kk.........kkk.x...kkkkkk...",
            "k.........kkk.gg............",
            "..........kkk...............",
            ".........kkk................",
        ),
        mag=P(
            "", "", "", "",
            "...............kk",
            "...............kk",
            "................kk",
            "................kk",
            ".................kk",
            ".................kk",
        ),
        grip=(11, 5), fore=(21, 4), muzzle=(28, 2), eject=(16, 1), travel=(-4, 0), reach=7, drop=1,
    ),
    "m4a1": dict(
        action=P(
            "",
            ".........ss",
        ),
        body=P(
            "...........kxkxkxk..........k.......",
            ".kkkkkk...gggggggggkkkkkkkkkkkk.....",
            "kkkkkkkkkkgggggggggkxkkxkkxkkksssskk",
            "kkkkkkk...gggggggggkkkkkkkkkkk......",
            "kkkkkkk...ggggggggg.................",
            "kkk........kkk.x.g..................",
            "..........kkk..ggg..................",
            "..........kkk.......................",
            "..........kk........................",
        ),
        mag=P(
            "", "", "", "",
            "................ggg",
            ".................ggg",
            ".................ggg",
            ".................ggg",
            "..................ggg",
            "..................ggg",
            "..................ggg",
        ),
        grip=(12, 6), fore=(24, 3), muzzle=(35, 2), eject=(15, 2), travel=(-3, 0), reach=6, drop=1,
    ),
    "ak47": dict(
        action=P(
            "",
            "",
            "...................ss",
        ),
        body=P(
            "....................gg..........g...",
            "ww........ggggggggggggwwwwwwwggggg..",
            "wwwwwwwwwwgggggggggggggwwwwwwwssssgg",
            "wwwwwwwwwwggggggggggggwwwwwwww....g.",
            "wwwwwwww....ww.x.g..................",
            "wwww.......www.gggg.................",
            "...........www......................",
            "..........www.......................",
        ),
        mag=P(
            "", "", "", "",
            ".................ggg",
            ".................ggg",
            "..................ggg",
            "..................ggg",
            "...................ggg",
            "....................ggg",
            ".....................gg",
        ),
        grip=(12, 5), fore=(25, 3), muzzle=(35, 2), eject=(18, 1), travel=(-5, 0), reach=6, drop=1,
    ),
    # ── shotguns ──────────────────────────────────────────
    "coach": dict(
        body=P(
            "...........gg..",
            "ww.........ssss",
            "wwwwwwwwwwwssss",
            "wwwwwwwwwwwssss",
            "ww.....wwwg.x..",
            "........wwwggg.",
        ),
        hinge=P(
            "",
            "...............ssssssssssssssssssss",
            "...............gggggggggggggggggggg",
            "...............wwwwwwwwww..........",
        ),
        grip=(9, 4), fore=(20, 3), muzzle=(34, 2), eject=(14, 2),
        pivot=(15, 3), openDeg=35, reach=6, drop=1,
    ),
    "m1014": dict(
        action=P(
            "",
            "",
            "................ss",
        ),
        body=P(
            "...........kxkxkxk...............k..",
            ".kkkkkk...kkkkkkkkkkkkkkkkkkkkkkkkk.",
            "kkkkkkkkkkkkkkkkkkkkkkkkkkkkksssssss",
            "kkkkkkk...kkkkkkkkkkkkkkkkkkkkgggg..",
            "kkkkkkk...kkkkkkkkk.................",
            "kkk........kkk.x.k..................",
            "..........kkk..kkk..................",
            "..........kkk.......................",
            "..........kk........................",
        ),
        grip=(12, 6), fore=(24, 3), muzzle=(35, 2), eject=(15, 2), travel=(-3, 0), reach=6, drop=1,
    ),
    # ── sniper / LMG ──────────────────────────────────────
    "barrett": dict(
        action=P(
            "", "", "",
            "..........................ss",
        ),
        body=P(
            "............kkkkkkkkkkkkkk........................",
            "...........kkkkkkkkkkkkkkkk.......................",
            "kkkk.........kk.......kk..........................",
            "kkkkkk...ggggggggggggggggggggggggggggggggggggkkkk..",
            "kkkkkkkkkgggggggggggggggggggggggxgxgxggssssssskkkkk",
            "kkkkkkkkkggggggggggggggggggggggggggggggssssssskkkkk",
            "kkkkkk...gggggggggggggg............g.g......kkkk..",
            "kkk.......kkk.x.g...........g......g.g.............",
            "..........kkk..ggg.........g.......................",
            "..........kkk.............g........................",
            "..........kk.......................................",
        ),
        mag=P(
            "", "", "", "", "", "",
            ".................ggggg",
            ".................ggggg",
            ".................ggggg",
            ".................kkkkk",
        ),
        grip=(12, 8), fore=(33, 6), muzzle=(50, 4), eject=(20, 3), travel=(-5, 0), reach=6, drop=2,
    ),
    "m249": dict(
        action=P(
            "", "", "",
            "...................ss",
        ),
        body=P(
            "",
            "kkkkkkkk.................kkkkk...............",
            "kkkkkkkkgggggggggggggggkkkkkkkkk.............",
            "kkkk....ggggggggggggggggkkkkkkkkssssssssssskkk",
            "kk......gggggggggggggggkkkkkkkkggggg.........",
            "..........kkk.x.g...........ggggggggggg......",
            ".........kkk..ggg............................",
            ".........kkk.................................",
            ".........kk..................................",
        ),
        hinge=P(
            ".........gg.....gg...",
            "........ggggggggggggg",
        ),
        mag=P(
            "", "", "", "",
            "................oooooo",
            "................oooooo",
            "................tttttt",
            "................oooooo",
            "................oooooo",
        ),
        grip=(11, 6), fore=(27, 4), muzzle=(45, 3), eject=(17, 4), travel=(-4, 0),
        pivot=(20, 1), openDeg=40, reach=6, drop=2,
    ),
    # ── crossbow: limbs at the front, string pulled back to the nut, bolt on the rail ──
    "crossbow": dict(
        action=P(
            "", "", "",
            "........rrttttttttttttts",
        ),
        body=P(
            ".........................kk",
            "........................kk.",
            "........................k..",
            "ww.....................kk..",
            "wwwwwwwwwkkkkkkkkkkkkkkkkkk",
            "wwwwwwwwwwwwwwwwwwwwwwwkk..",
            ".wwwwwwww.x.k..........k...",
            "........www.gg..........kk.",
            "........www..............kk",
            "........ww.................",
        ),
        lines=[((24, 1), (10, 4), "c"), ((24, 8), (10, 4), "c")],
        grip=(9, 7), fore=(17, 5), muzzle=(26, 4), eject=(12, 3), travel=(3, 0), reach=6, drop=1,
    ),
}


# ───────────────────────── drawing ─────────────────────────

def grid(rows: list[str], w: int, h: int) -> np.ndarray:
    g = np.full((h, w), " ", dtype="<U1")
    for y, r in enumerate(rows):
        for x, ch in enumerate(r):
            if ch != " ":
                g[y, x] = ch
    return g


def line(g: np.ndarray, a, b, ch):
    (x0, y0), (x1, y1) = a, b
    n = max(abs(x1 - x0), abs(y1 - y0))
    for i in range(n + 1):
        x = round(x0 + (x1 - x0) * i / n)
        y = round(y0 + (y1 - y0) * i / n)
        if g[y, x] == " ":
            g[y, x] = ch


def render(g: np.ndarray, seed: int, block: np.ndarray | None = None) -> np.ndarray:
    """Material grid (fill area) -> RGBA with 1 px outline around (output is +2 each side).
    block: fill-area mask of another part showing through a window (revolver cylinder): no outline there."""
    h, w = g.shape
    rng = np.random.default_rng(seed)
    out = np.zeros((h + 2, w + 2, 4), np.uint8)
    filled = g != " "
    for y in range(h):
        for x in range(w):
            ch = g[y, x]
            if ch == " ":
                continue
            if ch in FIXED:
                c = FIXED[ch]
            else:
                lt, md, dk = MAT[ch]
                up = y > 0 and g[y - 1, x] not in (" ", "x")
                dn = y < h - 1 and g[y + 1, x] not in (" ", "x")
                c = lt if not up and dn else dk if up and not dn else md
                r = rng.random()
                if ch in "gs" and c == md and r < 0.04:
                    c = RUST[int(rng.random() < 0.5)]  # rust spot
                elif ch in "gs" and c != dk and r > 0.95:
                    c = tuple(min(255, v + 34) for v in c)  # scratch / bare metal
                elif ch == "k" and not up and r < 0.12:
                    c = (86, 84, 80)  # worn polymer edge
                elif ch == "w" and c == md and r < 0.18:
                    c = MAT["w"][2] if r < 0.09 else (122, 82, 46)  # grain
                elif ch == "o" and r < 0.12:
                    c = (98, 92, 66)  # dirty paint
            out[y + 1, x + 1, :3] = c
            out[y + 1, x + 1, 3] = 255
    # 4-neighbour outline
    a = out[..., 3] > 0
    ring = np.zeros_like(a)
    ring[1:, :] |= a[:-1, :]
    ring[:-1, :] |= a[1:, :]
    ring[:, 1:] |= a[:, :-1]
    ring[:, :-1] |= a[:, 1:]
    ring &= ~a
    if block is not None:
        ring[1:-1, 1:-1] &= ~block
    out[ring, :3] = OL
    out[ring, 3] = 255
    return out


def bbox(rgba: np.ndarray) -> list[int]:
    ys, xs = np.nonzero(rgba[..., 3])
    return [int(xs.min()), int(ys.min()), int(xs.max() - xs.min() + 1), int(ys.max() - ys.min() + 1)]


def build(gid: str, spec: dict) -> dict[str, np.ndarray]:
    parts = {p: spec[p] for p in PARTS if p in spec}
    w = max(len(r) for rows in parts.values() for r in rows)
    h = max(len(rows) for rows in parts.values())
    seed = sum(map(ord, gid))
    out = {}
    block = grid(parts["mag"], w, h) != " " if spec.get("window") else None
    for i, (name, rows) in enumerate(parts.items()):
        g = grid(rows, w, h)
        if name == "body":
            for a, b, ch in spec.get("lines", []):
                line(g, a, b, ch)
        out[name] = render(g, seed * 7 + i, block if name == "body" else None)
    return out


def stack(imgs: dict[str, np.ndarray]) -> Image.Image:
    base = None
    for name in PARTS:
        if name not in imgs:
            continue
        im = Image.fromarray(imgs[name], "RGBA")
        base = im if base is None else Image.alpha_composite(base, im)
    return base


def old_icon(gid: str) -> Image.Image | None:
    """Re-render the old character-map gun (src/art/weaponMaps.ts) for the comparison sheet."""
    src = (ROOT / "src/art/weaponMaps.ts").read_text(encoding="utf8")
    pal = {k: int(v, 16) for k, v in re.findall(r"^\s+(\w): 0x([0-9a-f]{6}),", src, re.M)}
    m = re.search(rf"^  {gid}: \{{(.*?)^  \}},", src, re.M | re.S)
    if not m:
        return None
    blk = m.group(1)

    def rows(txt):
        return re.findall(r"'([^']*)'", txt)

    layers = []
    for name in ["hinge", "mag", "body", "action"]:
        if name == "body":
            mm = re.search(r"body: \[(.*?)\]", blk, re.S)
            if mm:
                layers.append((rows(mm.group(1)), 0, 0))
        else:
            mm = re.search(rf"{name}: \{{\s*map: \[(.*?)\],\s*x: (-?\d+),\s*y: (-?\d+)", blk, re.S)
            if mm:
                layers.append((rows(mm.group(1)), int(mm.group(2)), int(mm.group(3))))
    W = max(x + max(len(r) for r in rs) for rs, x, y in layers) + 2
    H = max(y + len(rs) for rs, x, y in layers) + 2
    img = np.zeros((H, W, 4), np.uint8)
    for rs, ox, oy in layers:
        pts = {(x + ox + 1, y + oy + 1): pal[ch] for y, r in enumerate(rs) for x, ch in enumerate(r) if ch in pal}
        for (x, y) in pts:
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    q = (x + dx, y + dy)
                    if q not in pts:
                        img[q[1], q[0]] = (0x12, 0x13, 0x18, 255)
        for (x, y), c in pts.items():
            img[y, x] = ((c >> 16) & 255, (c >> 8) & 255, c & 255, 255)
    return Image.fromarray(img, "RGBA")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    rows = []
    for gid, spec in GUNS.items():
        imgs = build(gid, spec)
        H, W = imgs["body"].shape[:2]
        meta = {
            "id": gid, "width": W, "height": H, "outline": 1, "facing": "right",
            "note": "coordinates are PNG pixels (outline included); the game subtracts 1",
            "grip": [spec["grip"][0] + 1, spec["grip"][1] + 1],
            "muzzle": [spec["muzzle"][0] + 1, spec["muzzle"][1] + 1],
            "eject": [spec["eject"][0] + 1, spec["eject"][1] + 1],
            "reach": spec["reach"], "drop": spec["drop"], "parts": {},
        }
        if "fore" in spec:
            meta["fore"] = [spec["fore"][0] + 1, spec["fore"][1] + 1]
        for name, a in imgs.items():
            Image.fromarray(a, "RGBA").save(OUT / f"gun_{gid}_{name}.png")
            p = {"box": bbox(a)}
            if name == "action":
                p["travel"] = list(spec["travel"])
            if name == "hinge":
                p["pivot"] = [spec["pivot"][0] + 1, spec["pivot"][1] + 1]
                p["openDeg"] = spec["openDeg"]
            meta["parts"][name] = p
        (OUT / f"gun_{gid}.json").write_text(json.dumps(meta, indent=1), encoding="utf8")
        rows.append((gid, old_icon(gid), stack(imgs), imgs, meta))
        print(gid, W, H, list(imgs))
    sheet(rows)


def opened(imgs: dict[str, np.ndarray], meta: dict) -> Image.Image:
    """The 'working' pose for the sheet: action pulled back by travel, mag dropped 3 px, hinge opened."""
    H, W = imgs["body"].shape[:2]
    pad = 14
    can = Image.new("RGBA", (W + pad * 2, H + pad * 2), (0, 0, 0, 0))
    parts = meta["parts"]
    for name in PARTS:
        if name not in imgs:
            continue
        im = Image.fromarray(imgs[name], "RGBA")
        dx, dy = 0, 0
        if name == "action":
            dx, dy = parts["action"]["travel"]
        if name == "mag":
            dy = 3
        if name == "hinge":
            px, py = parts["hinge"]["pivot"]
            big = Image.new("RGBA", can.size, (0, 0, 0, 0))
            big.alpha_composite(im, (pad, pad))
            # PIL rotates counter-clockwise for positive angles; game openDeg > 0 = clockwise
            im = big.rotate(-parts["hinge"]["openDeg"], resample=Image.NEAREST, center=(px + pad + 0.5, py + pad + 0.5))
            can.alpha_composite(im)
            continue
        can.alpha_composite(im, (pad + dx, pad + dy))
    return can


def sheet(rows) -> None:
    """Old vs new at 6x with anchors, plus the working pose (action back / mag out / hinge open)."""
    from PIL import ImageDraw

    S = 6
    cw = [56 * S, 56 * S, 84 * S]
    rh2 = 120  # px per gun row
    W = sum(cw) + 30
    Hh = len(rows) * rh2 + 40
    img = Image.new("RGBA", (W, Hh), (58, 60, 64, 255))
    d = ImageDraw.Draw(img)
    d.text((10, 8), "old (char map)", fill=(220, 220, 220))
    d.text((10 + cw[0], 8), "new: red grip, cyan fore, yellow muzzle,\ngreen eject, magenta hinge pivot", fill=(220, 220, 220))
    d.text((10 + cw[0] + cw[1], 8), "working pose: action back (travel),\nmag out 3 px, hinge opened", fill=(220, 220, 220))
    for i, (gid, old, new, imgs, meta) in enumerate(rows):
        y = 40 + i * rh2
        d.text((10, y), gid, fill=(255, 230, 150))
        if old:
            img.alpha_composite(old.resize((old.width * S, old.height * S), Image.NEAREST), (10, y + 14))
        x0 = 10 + cw[0]
        img.alpha_composite(new.resize((new.width * S, new.height * S), Image.NEAREST), (x0, y + 14))
        marks = [(k, meta.get(k)) for k in ("grip", "fore", "muzzle", "eject")]
        if "hinge" in meta["parts"]:
            marks.append(("pivot", meta["parts"]["hinge"]["pivot"]))
        cols = {"grip": (255, 60, 60), "fore": (60, 220, 255), "muzzle": (255, 230, 0), "eject": (80, 255, 80), "pivot": (255, 60, 255)}
        for key, pt in marks:
            if pt:
                px, py = pt
                d.rectangle([x0 + px * S + 1, y + 14 + py * S + 1, x0 + px * S + S - 2, y + 14 + py * S + S - 2], outline=cols[key], width=2)
        op = opened(imgs, meta)
        op = op.crop(op.getbbox())
        img.alpha_composite(op.resize((op.width * 4, op.height * 4), Image.NEAREST), (10 + cw[0] + cw[1], y + 14))
    SHEET.parent.mkdir(parents=True, exist_ok=True)
    img.convert("RGB").save(SHEET)
    print("sheet", SHEET)


if __name__ == "__main__":
    sys.exit(main())
