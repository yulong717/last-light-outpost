"""Background batch 2 (Meta AI sources): far hills / industrial, mid suburb, grounds, facade modules for the other
outposts, 7 localised barricades.

  python tools/art/ai/build_bg02.py build          # everything whose Meta source exists -> art/ai/out/bg02
  python tools/art/ai/build_bg02.py build fac      # only facade modules (also: far, mid, ground, barr)

Sources: art/meta/raw/bg02/<id>.jpg (downloaded from meta.ai; one picked image per id). Optional per-id crop box in
art/meta/raw/bg02/crops.json {"<id>": [x0, y0, x1, y1]} (source pixels) when a picture holds more than we want.
Facade modules: magenta key -> trim -> stretch to the module box -> night grade -> band tints -> one palette per outpost
-> 1 px outline where opaque meets transparent -> blank plates painted at fixed rects (text is drawn by the game,
see src/scenery/FacadeModules.ts; the rects here MUST match it).
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).parent))
sys.path.insert(0, str(Path(__file__).parents[1]))
import build_batch04 as b4  # noqa: E402
import build_pilot as bp  # noqa: E402
import build_props as pr  # noqa: E402

ROOT = b4.ROOT
SRC = ROOT / "art/meta/raw/bg02"
OUT = ROOT / "art/ai/out/bg02"
OUTLINE = (18, 17, 16)
H = 208
B = 206
NIGHT = np.array((0.78, 0.82, 0.92))
MAX_MED = 96

# ---------------------------------------------------------------- facade modules
# id: (width, object box (x0, y0, x1, y1) inside the 208-tall module, plates [(x, y, w, h, rgb)], bands [(y0, y1, rgb)])
FULL = (0, 0, None, B)
FAC = {
    "homes_1": (144, FULL, [], []),
    "homes_2": (152, FULL, [(128, 10, 18, 70, (200, 58, 42))], []),
    "homes_3": (160, FULL, [], []),
    "homes_4": (170, FULL, [(146, 10, 18, 70, (42, 106, 200))], []),
    "hospital_win": (144, FULL, [], []),
    "hospital_er": (272, FULL, [(66, 52, 140, 18, (216, 220, 216)), (20, 84, 232, 14, (232, 232, 224))], []),
    "hospital_cross": (144, FULL, [], []),
    "police_win": (128, FULL, [], []),
    "police_door": (160, FULL, [(10, 96, 140, 17, (30, 58, 128))], []),
    "school_room1": (240, FULL, [(32, 139, 30, 9, (232, 228, 216))], []),
    "school_room2": (240, FULL, [(32, 139, 30, 9, (232, 228, 216)), (62, 1, 116, 15, (216, 200, 160))], []),
    "school_wall": (204, (0, 142, None, B), [], []),
    "gas_canopy": (290, (0, 2, None, B), [(64, 4, 162, 16, (240, 236, 224))], []),
    "gas_pole": (48, (0, 0, None, B), [], []),
    "gas_store": (180, (0, 82, None, B), [(16, 83, 148, 13, (42, 138, 74))], []),
    "gas_garage": (176, (0, 66, None, B), [(24, 70, 128, 14, (200, 200, 192))], []),
    "market_front": (456, FULL, [(118, 96, 220, 20, (42, 138, 74))], []),
    "alley_1": (224, (0, 30, None, B), [], []),
    "alley_2": (224, (0, 30, None, B), [(78, 68, 84, 22, (138, 42, 34))], []),
    "alley_3": (132, (0, 30, None, B), [], []),
    "parking_1": (220, (0, 56, None, B), [], []),
    "parking_2": (220, (0, 56, None, B), [(100, 108, 26, 26, (42, 90, 168))], []),
}
TILEABLE = {"school_wall"}          # made seamless left-right (make_tile) instead of stretched
STYLE_OF = lambda fid: fid.rsplit("_", 1)[0] if not fid.startswith("school") else "school"  # noqa: E731
SIDEWALK = (74, 76, 80)


def src_of(fid: str) -> Path | None:
    c = crops().get(fid)
    if isinstance(c, dict):      # module cut out of a shared picture: {"src": "<id>", "box": [x0, y0, x1, y1]}
        fid = c["src"]
    for ext in ("png", "jpg", "jpeg", "webp"):
        p = SRC / f"{fid}.{ext}"
        if p.exists():
            return p
    return None


def crops() -> dict:
    p = SRC / "crops.json"
    return json.loads(p.read_text()) if p.exists() else {}


def keyed(fid: str, min_frac: float = 0.03) -> Image.Image:
    im = Image.open(src_of(fid)).convert("RGB")
    c = crops().get(fid)
    if isinstance(c, dict):
        x0, y0, x1, y1 = c["box"]
        if c.get("vfull"):     # modules of one facade share the facade's vertical extent (rows line up)
            full = bg_key(im.crop((0, y0, im.width, y1)), min_frac)
            _, ty0, _, ty1 = pr.trim_box(full)
            obj = bg_key(im.crop((x0, y0, x1, y1)), min_frac)
            return obj.crop((0, ty0, obj.width, ty1))
        im = im.crop((x0, y0, x1, y1))
    elif c:
        im = im.crop(tuple(c))
    obj = bg_key(im, min_frac)
    return obj.crop(pr.trim_box(obj))


def bg_key(im: Image.Image, min_frac: float) -> Image.Image:
    """Meta's 'magenta' is often a muddy purple (e.g. 183,44,141): key the colour of the picture border (median of
    the border pixels that look magenta-ish) by distance, flood-filled from the border, plus the standard pure
    magenta key; then drop small specks."""
    from scipy import ndimage
    a = np.array(im.convert("RGB")).astype(int)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    border = np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]])
    pinkish = border[(border[:, 0] - border[:, 1] > 60) & (border[:, 2] - border[:, 1] > 40)]
    bg = np.median(pinkish, 0) if len(pinkish) > 20 else np.array([255, 0, 255])
    d = np.sqrt(((a - bg[None, None]) ** 2).sum(-1))
    near = (d < 70) | ((r > 140) & (b > 120) & (g < 100) & (r - g > 70) & (b - g > 50))
    lab, _ = ndimage.label(near)
    edge = set(np.unique(np.r_[lab[0], lab[-1], lab[:, 0], lab[:, -1]])) - {0}
    mask = np.isin(lab, list(edge)) | (d < 30)
    out = np.zeros(a.shape[:2] + (4,), np.uint8)
    out[..., :3] = a
    out[..., 3] = np.where(mask, 0, 255)
    out = np.array(pr.despill(Image.fromarray(out, "RGBA")))
    lab, n = ndimage.label(out[..., 3] > 0, structure=np.ones((3, 3)))
    if n > 1:
        sizes = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
        out[np.isin(lab, np.where(sizes < sizes.max() * min_frac)[0] + 1), 3] = 0
    return Image.fromarray(out, "RGBA")


def tint_rows(a: np.ndarray, y0: int, y1: int, rgb) -> None:
    """Recolour rows y0..y1 to rgb keeping the texture (brightness relative to the band median)."""
    reg = a[y0:y1, :, :3].astype(np.float64)
    op = a[y0:y1, :, 3] > 0
    lum = reg.mean(-1)
    med = max(1.0, float(np.median(lum[op]))) if op.any() else 1.0
    t = np.clip(lum / med, 0.6, 1.35)[..., None] * np.array(rgb, np.float64)[None, None]
    reg[op] = t[op]
    a[y0:y1, :, :3] = reg.clip(0, 255).astype(np.uint8)


def plate(a: np.ndarray, x: int, y: int, w: int, h: int, rgb, rng) -> None:
    """Blank sign plate: outline, flat face, lit top row, dark bottom row, a little grime."""
    c = np.array(rgb, np.float64)
    a[y:y + h, x:x + w, :3] = OUTLINE
    a[y:y + h, x:x + w, 3] = 255
    a[y + 1:y + h - 1, x + 1:x + w - 1, :3] = c
    a[y + 1, x + 1:x + w - 1, :3] = (c * 1.2).clip(0, 255)
    a[y + h - 2, x + 1:x + w - 1, :3] = c * 0.72
    for _ in range(max(2, w * h // 90)):
        gx, gy = rng.integers(x + 1, x + w - 1), rng.integers(y + 2, y + h - 2)
        a[gy, gx, :3] = c * 0.8
    # rust streak under the plate
    for gx in rng.integers(x + 2, x + w - 2, size=max(1, w // 40)):
        for gy in range(y + h, min(a.shape[0] - 3, y + h + rng.integers(2, 5))):
            if a[gy, gx, 3]:
                a[gy, gx, :3] = (a[gy, gx, :3] * 0.6 + np.array((90, 50, 30)) * 0.4).astype(np.uint8)


def fac_raw(fid: str) -> np.ndarray:
    """Keyed, sized, graded module (RGBA, 208 tall) before palette."""
    w, box, _, bands = FAC[fid]
    x0, y0, x1, y1 = box
    x1 = w if x1 is None else x1
    obj = keyed(fid)
    bw, bh = x1 - x0, y1 - y0
    if fid in TILEABLE:
        s = bh / obj.height
        small = bp.dark_preserving_resize(obj, (max(bw + 40, round(obj.width * s)), bh), 60, 0.45)
        small = b4.make_tile(small, bw, 32)
    else:
        small = bp.dark_preserving_resize(obj, (bw, bh), 60, 0.45)
    a = np.zeros((H, w, 4), np.uint8)
    sa = np.array(small)
    sa[..., 3] = np.where(sa[..., 3] > 127, 255, 0)
    a[y0:y1, x0:x1] = sa
    a[..., :3] = (a[..., :3].astype(np.float64) * NIGHT).clip(0, 255).astype(np.uint8)
    op = a[..., 3] > 0
    med = float(np.median(a[op][:, :3].mean(-1))) if op.any() else 0
    if med > MAX_MED:            # Meta's clean bright walls read as daylight: pull the median down
        a[..., :3] = (a[..., :3].astype(np.float64) * (MAX_MED / med)).clip(0, 255).astype(np.uint8)
    for by0, by1, rgb in bands:
        tint_rows(a, by0, by1, rgb)
    # sidewalk edge rows under the whole module
    a[B:H, :, :3] = SIDEWALK
    a[B:H, :, 3] = 255
    return a


def build_fac(rep: dict, only_style: str | None = None) -> dict:
    out = {}
    styles: dict[str, list[str]] = {}
    for fid in FAC:
        if src_of(fid):
            styles.setdefault(STYLE_OF(fid), []).append(fid)
    for st, fids in styles.items():
        if only_style and st != only_style:
            continue
        raws = {f: fac_raw(f) for f in fids}
        strip = Image.fromarray(np.concatenate([raws[f] for f in fids], 1), "RGBA")
        pal = b4.pal_k(strip, 24)
        rng = np.random.default_rng(11)
        for f in fids:
            q = np.array(b4.quant(Image.fromarray(raws[f], "RGBA"), pal, outline_edges=True))
            for x, y, w, h, rgb in FAC[f][2]:
                plate(q, x, y, w, h, rgb, rng)
            out[f"fac_{f}"] = Image.fromarray(q, "RGBA")
            rep[f"fac_{f}"] = {"src": src_of(f).name, "width": FAC[f][0]}
        rep[f"style_{st}"] = {"modules": fids, "colours": int(len(pal))}
    return out


# ---------------------------------------------------------------- far / mid layers

def chain(ims: list[Image.Image], ov: int = 24) -> Image.Image:
    """Join same-height RGBA strips left to right with a crossfade overlap."""
    a = np.array(ims[0]).astype(np.float64)
    for im in ims[1:]:
        b = np.array(im).astype(np.float64)
        w = (np.arange(ov) / ov)[None, :, None]
        mid = a[:, -ov:] * (1 - w) + b[:, :ov] * w
        a = np.concatenate([a[:, :-ov], mid, b[:, ov:]], 1)
    a[..., 3] = np.where(a[..., 3] >= 128, 255, 0)
    return Image.fromarray(a.clip(0, 255).astype(np.uint8), "RGBA")


def silhouette_layer(ids: list[str], height: int, lo, hi, k: int, lights: float = 0.0) -> Image.Image:
    """Keyed Meta silhouettes -> scaled to `height`, chained, 512 seamless tile, recoloured to a cold low-contrast ramp,
    standing on the bottom of a 512x206 canvas."""
    strips = []
    for fid in ids:
        obj = keyed(fid, 0.002)
        s = height / obj.height
        strips.append(bp.dark_preserving_resize(obj, (round(obj.width * s), height), 50, 0.5))
    joined = chain(strips) if len(strips) > 1 else strips[0]
    if joined.width < 512 + 40:   # too short: add its own mirror so the tile has room for a cut
        joined = chain([joined, joined.transpose(Image.FLIP_LEFT_RIGHT)])
    tile = b4.make_tile(joined, 512, 40)
    a = np.array(tile).astype(np.float64)
    op = a[..., 3] > 0
    lum = a[..., :3].mean(-1)
    t = np.clip(lum / 140, 0, 1)
    a[..., :3] = np.array(lo)[None, None] * (1 - t[..., None]) + np.array(hi)[None, None] * t[..., None]
    if lights:
        lit = np.random.default_rng(7).random(lum.shape) < lights
        a[lit & op & (np.arange(height)[:, None] < height - 6)] = (150, 128, 70, 255)
    c = np.zeros((206, 512, 4), np.uint8)
    c[206 - height:] = a.clip(0, 255).astype(np.uint8)
    c[206 - height:, :, 3] = np.where(op, 255, 0)
    im = Image.fromarray(c, "RGBA")
    pal = b4.pal_k(im, k)
    if lights:
        pal = np.concatenate([pal, np.array([[150, 128, 70]], np.uint8)])
    return b4.quant(im, pal)


FAR = {
    "far_hills": (["far_hills_a", "far_hills_b"], 92, (22, 27, 40), (52, 60, 80), 6, 0.0),
    "far_industrial": (["far_industrial_a", "far_industrial_b"], 104, (22, 27, 40), (56, 64, 86), 6, 0.0006),
    "mid_suburb": (["mid_suburb_a", "mid_suburb_b"], 128, (14, 17, 26), (40, 46, 62), 6, 0.0),
}


def build_far(rep: dict) -> dict:
    out = {}
    for name, (ids, h, lo, hi, k, lights) in FAR.items():
        ids = [i for i in ids if src_of(i)]
        if not ids:
            continue
        out[name] = silhouette_layer(ids, h, lo, hi, k, lights)
        rep[name] = {"sources": ids, "height": h}
    return out


# ---------------------------------------------------------------- grounds (256 x 154, seamless)

GROUND = {   # night grade gain for (sidewalk band, rest), cold tint
    "ground_dirt": (0.55, 0.5),
    "ground_concrete": (0.44, 0.4),
    "ground_court": (0.48, 0.42),
}


def build_ground(rep: dict) -> dict:
    out = {}
    for name, (g_walk, g_rest) in GROUND.items():
        fid = name
        if not src_of(fid):
            continue
        im = Image.open(src_of(fid)).convert("RGB")
        c = crops().get(fid)
        if c:
            im = im.crop(tuple(c))
        s = 154 / im.height
        small = im.resize((max(330, round(im.width * s)), 154), Image.BOX).convert("RGBA")
        t = b4.make_tile(small, 256, 32)
        a = np.array(t).astype(np.float64)
        g = np.ones(154)
        g[:20] = g_walk
        g[20:] = g_rest + 0.16 * np.linspace(0, 1, 134)
        a[..., :3] = a[..., :3] * g[:, None, None] * np.array((0.96, 0.98, 1.06))[None, None]
        a[..., 3] = 255
        img = Image.fromarray(a.clip(0, 255).astype(np.uint8), "RGBA")
        out[name] = b4.quant(img, b4.pal_k(img, 18))
        rep[name] = {"src": src_of(fid).name}
    # parking: the merged street ground without its yellow centre dashes
    st = ROOT / "art/ai/out/batch04/scenery/ground_street.png"
    if st.exists():
        a = np.array(Image.open(st).convert("RGBA"))
        rgb = a[..., :3].astype(int)
        yellow = (rgb[..., 0] > 120) & (rgb[..., 0] - rgb[..., 2] > 50)
        for y, x in zip(*np.where(yellow)):
            a[y, x, :3] = a[y - 4, x, :3] if not yellow[y - 4, x] else a[y + 4, x, :3]
        out["ground_asphalt"] = Image.fromarray(a, "RGBA")
        rep["ground_asphalt"] = {"src": "ground_street.png minus lane dashes"}
    return out


# ---------------------------------------------------------------- barricades (28 x 56, 3 frames)

BARR = ["bins", "shelves", "desks", "tires", "crates", "scaffold", "furniture"]


def build_barr(rep: dict) -> dict:
    out = {}
    for st in BARR:
        ids = [f"barricade_{st}_{n}" for n in range(3)]
        if not all(src_of(i) for i in ids):
            continue
        frames, s0 = [], None
        for n, fid in enumerate(ids):
            obj = keyed(fid, 0.03)
            bw, bh = obj.size
            if n == 0:
                sx, sy = 28 / bw, 56 / bh
                s = min(sx, sy)
                s0 = (sx, sy) if max(sx, sy) / s < 1.18 else (s, s)
            tw, th = min(28, max(1, round(bw * s0[0]))), min(56, max(1, round(bh * s0[1])))
            small = bp.dark_preserving_resize(obj, (tw, th), 60, 0.45)
            c = Image.new("RGBA", (28, 56), (0, 0, 0, 0))
            c.alpha_composite(small, ((28 - tw) // 2, 56 - th))
            frames.append(c)
        fr = pr.finish(frames, pr.k_of((28, 56)))
        out[f"barricade_{st}"] = pr.strip_of(fr)
        rep[f"barricade_{st}"] = {"sources": ids, "scale": [round(v, 4) for v in s0]}
    return out


# ---------------------------------------------------------------- build / overview

def build(part: str | None = None):
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "scenery").mkdir(exist_ok=True)
    (OUT / "props").mkdir(exist_ok=True)
    rp = OUT / "report.json"
    rep = json.loads(rp.read_text(encoding="utf-8")) if rp.exists() else {}
    res = {}
    if part in (None, "fac") or (part or "").startswith("fac:"):
        res.update(build_fac(rep, part.split(":", 1)[1] if part and ":" in part else None))
    if part in (None, "far", "mid"):
        res.update(build_far(rep))
    if part in (None, "ground"):
        res.update(build_ground(rep))
    for name, im in res.items():
        im.save(OUT / "scenery" / f"{name}.png")
    if part in (None, "barr"):
        for name, im in build_barr(rep).items():
            im.save(OUT / "props" / f"{name}.png")
    rp.write_text(json.dumps(rep, indent=1, ensure_ascii=False), encoding="utf-8")
    overview()


def overview():
    """Each outpost's modules side by side at x1 on a night backdrop + barricades x4: one sheet to look at."""
    sc = OUT / "scenery"
    rows = []
    styles: dict[str, list[Path]] = {}
    for p in sorted(sc.glob("fac_*.png")):
        styles.setdefault(STYLE_OF(p.stem[4:]), []).append(p)
    for st, ps in styles.items():
        ims = [Image.open(p).convert("RGBA") for p in ps]
        rows.append((st, ims))
    for n in ("far_hills", "far_industrial", "mid_suburb", "ground_dirt", "ground_concrete", "ground_court", "ground_asphalt"):
        if (sc / f"{n}.png").exists():
            rows.append((n, [Image.open(sc / f"{n}.png").convert("RGBA")]))
    if rows:
        W = 100 + max(sum(i.width + 6 for i in ims) for _, ims in rows)
        Ht = sum(max(i.height for i in ims) + 6 for _, ims in rows)
        sheet = Image.new("RGBA", (W, Ht), (40, 46, 62, 255))
        d = ImageDraw.Draw(sheet)
        y = 0
        for nm, ims in rows:
            d.text((2, y + 2), nm, fill=(255, 255, 255))
            x = 100
            for i in ims:
                sheet.alpha_composite(i, (x, y))
                x += i.width + 6
            y += max(i.height for i in ims) + 6
        sheet.convert("RGB").save(OUT / "_overview_x1.png")
    bs = sorted((OUT / "props").glob("barricade_*.png"))
    if bs:
        sheet = Image.new("RGB", (90 + 84 * 4 + 8, len(bs) * (56 * 4 + 6)), (70, 72, 78))
        d = ImageDraw.Draw(sheet)
        for i, p in enumerate(bs):
            d.text((2, i * 230 + 4), p.stem[10:], fill=(255, 255, 255))
            sheet.paste(pr.x4(Image.open(p).convert("RGBA"), 4), (90, i * 230))
        sheet.save(OUT / "_barricades_x4.png")


if __name__ == "__main__":
    if sys.argv[1] == "build":
        build(sys.argv[2] if len(sys.argv) > 2 else None)
    elif sys.argv[1] == "overview":
        overview()
