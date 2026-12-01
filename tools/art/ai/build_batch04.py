"""Batch 4: remaining vehicles + street background layers (sky, far city, mid street, shopfronts, ground).

  python tools/art/ai/build_batch04.py gen          # H3 Image: scooter/ambulance/truck/bus (+burnt), mid, shopfronts
  python tools/art/ai/build_batch04.py cands        # one contact sheet of every H3 candidate at game size -> look once
  python tools/art/ai/build_batch04.py build        # everything -> art/ai/out/batch04 (+ checks, overview)

Recolour cars (red/blue/green/taxi/police) come from the merged prop_car_white.png (body greys re-tinted, glass, tyres
and rust untouched). Sky / far city / ground come from the Meta seamless sources (art/meta/raw/batch4/seamless):
already periodic, so resizing the whole period keeps them tileable. H3 layers (mid) are made tileable by a best-cut +
crossfade (make_tile). Picks: art/ai/raw/batch04/picks.json {"<fid>": seed}, default the auto score (fewest stray px).
"""
from __future__ import annotations

import colorsys
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).parent))
sys.path.insert(0, str(Path(__file__).parents[1]))
import build_pilot as bp  # noqa: E402
import build_props as pr  # noqa: E402
import build_zombie9 as z9  # noqa: E402

ROOT = z9.ROOT
SRC = ROOT / "art/meta/raw/batch4"
RAW = ROOT / "art/ai/raw/batch04"
OUT = ROOT / "art/ai/out/batch04"
CAR_WHITE = ROOT / "art/ai/out/props/prop_car_white.png"
SEEDS = [1, 2]
OUTLINE = (18, 17, 16)

BURNT = ("completely burnt out: the body blackened and charred, paint burnt off to dark rust brown and black soot, no "
         "glass in any window, no tyres, only bare scorched steel wheel rims touching the bottom")
FACING = "Facing RIGHT: the front of the vehicle is on the right side of the picture. "

VEH = {
    "scooter": {"size": (62, 38), "canvas": (1024, 640), "prompt":
                "Draw ONLY one small Taiwanese motor scooter (step-through moped) seen exactly from its side. " + FACING +
                "Front wheel, handlebars and front leg shield on the right, the seat over the rear wheel on the left, "
                "faded red plastic body panels, black seat, scratches, dirt and rust. "},
    "ambulance": {"size": (204, 90), "canvas": (1408, 640), "prompt":
                  "Draw ONLY one white boxy ambulance van seen exactly from its side. " + FACING +
                  "A short driver cab with a slanted windscreen on the right, a tall square box body behind it on the "
                  "left, a red stripe along the side, a red cross on the box, a red and blue light bar on the roof, two "
                  "wheels, dirty, rusty streaks, abandoned. "},
    "truck": {"size": (238, 104), "canvas": (1408, 640), "prompt":
              "Draw ONLY one olive-green military cargo truck seen exactly from its side. " + FACING +
              "A square cab with a small window on the right, behind it a long cargo bed covered with an olive canvas "
              "tarp over ribs, three large off-road wheels, worn, muddy and rusty. "},
    "bus": {"size": (356, 108), "canvas": (1536, 512), "prompt":
            "Draw ONLY one long green-and-white city bus seen exactly from its side. " + FACING +
            "Flat front with a big windscreen and a folding door on the right, a long row of dark side windows, two "
            "wheels, dirty, rusty, some windows cracked, abandoned. "},
}

MID_PROMPT = ("Pixel art side-scrolling game background layer in exactly the same style as <Picture 1> and <Picture 2>: "
              "chunky hand-placed pixels, muted gritty post-apocalyptic colours. A long row along the bottom edge: dark "
              "silhouettes of wooden utility poles with crossarms and sagging power lines strung between them, two bare "
              "dead trees, and low ruined one- and two-storey buildings with broken rooflines, all standing on the "
              "bottom edge, seen straight from the side. Everything in dark muted blue-grey, almost a silhouette with "
              "only a little detail, at night. Plain solid flat magenta #FF00FF background everywhere above and between "
              "them. No sky, no clouds, no ground, no text, no people.")

SHOP_BASE = ("Pixel art game background in exactly the same style as <Picture 1>: chunky hand-placed pixels, thick dark "
             "outlines, muted gritty post-apocalyptic colours, worn, cracked, dirty and stained. Draw ONLY the flat front "
             "wall of one narrow two-storey Taiwanese street shophouse, seen straight from the front (orthographic, no "
             "perspective), filling the whole picture from the left edge to the right edge and from the top to the "
             "bottom edge. Ground floor: {ground}. Directly above the ground-floor opening a wide plain EMPTY flat "
             "signboard with no text and no letters, then a narrow concrete ledge. Upper floor: a {wall} wall with "
             "{window} and a small air-conditioner unit. Abandoned city at night, dim cold light. No text, no letters, "
             "no people, no street, no sidewalk, no sky.")
SHOPS = {
    "shopfront_1": (170, "a closed corrugated steel rolling shutter, rusty and dented, a little graffiti",
                    "grey tiled", "one aluminium window with iron security bars"),
    "shopfront_2": (136, "a rolling shutter pulled half up, the dark empty shop inside visible below it",
                    "pale green tiled", "one small window with a broken pane"),
    "shopfront_3": (204, "a shop with a wide glass shop window, the glass smashed with jagged holes, dark inside, a "
                    "torn faded fabric rain awning above it", "beige tiled", "two windows, one boarded up with planks"),
    "shopfront_4": (170, "a shop doorway boarded up with nailed wooden planks and a sheet of plywood",
                    "dirty white tiled", "one window with iron security bars and a rusty iron balcony cage"),
    "shopfront_5": (136, "a closed rusty rolling shutter with a small side door next to it",
                    "dark grey concrete", "one window with drawn blinds"),
    "shopfront_6": (204, "a rolling shutter with a big dent and a torn hole at the bottom, a sagging metal rain awning",
                    "brown tiled", "two aluminium windows with iron security bars"),
}
SHOP_CANVAS = {136: (832, 1280), 170: (1024, 1280), 204: (1280, 1280)}
SHOP_H = 208
SIGN_Y = (101, 125)   # B - FLOOR_H + 4 .. +24 (B = 206, FLOOR_H = 109)


def pad_ref(name: str, cw: int, ch: int) -> Path:
    p = RAW / f"style_{name}_{cw}x{ch}.png"
    if not p.exists():
        im = Image.open(SRC / f"{name}.jpg").convert("RGB")
        if name == "G2_facade":   # key it so the reference sits on magenta like the output should
            im = Image.fromarray(np.array(pr.key_all(im, 0.05).convert("RGBA")))
            bg = Image.new("RGBA", im.size, (255, 0, 255, 255))
            bg.alpha_composite(im)
            im = bg.convert("RGB")
        s = min(cw / im.width, ch / im.height)
        im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
        c = Image.new("RGB", (cw, ch), (255, 0, 255))
        c.paste(im, ((cw - im.width) // 2, (ch - im.height) // 2))
        c.save(p)
    return p


def fdir(fid: str, s: int) -> Path:
    return RAW / f"{fid}_s{s}"


def h3(fid: str, prompt: str, p1: Path, p2: Path, cw: int, ch: int, seeds=SEEDS):
    for s in seeds:
        d = fdir(fid, s)
        if list(d.glob("*.png")):
            continue
        print(fid, s, z9.run([z9.PY, "-I", ROOT / "tools/art/ai/run_comfy.py", ROOT / "art/ai/workflows/h3_image_edit.json",
                              "--image", f"load1={p1}", "--image", f"load2={p2}",
                              "--set", f"scale1.width={cw}", "--set", f"scale1.height={ch}",
                              "--set", f"scale2.width={cw}", "--set", f"scale2.height={ch}",
                              "--set", f"cond.width={cw}", "--set", f"cond.height={ch}",
                              "--set", f"sampler.seed={s}", "--set", f"cond.prompt={prompt}",
                              "--set", f"save.filename_prefix=ai_art/b04_{fid.replace('.', '_')}_s{s}",
                              "--out", d, "--tag", f"b04 {fid} seed {s}"])[:80], flush=True)


def canvas_of(fid: str, s: int | None = None) -> Path:
    s = s if s is not None else picks().get(fid, 1)
    return sorted(fdir(fid, s).glob("*.png"))[0]


def picks() -> dict:
    p = RAW / "picks.json"
    return json.loads(p.read_text()) if p.exists() else {}


def gen(only: str | None = None):
    RAW.mkdir(parents=True, exist_ok=True)
    for vid, v in VEH.items():
        if only and only not in (vid, "veh"):
            continue
        cw, ch = v["canvas"]
        f2, f3 = pad_ref("F2_containers", cw, ch), pad_ref("F3_street", cw, ch)
        h3(f"{vid}.0", pr.STYLE + v["prompt"] + pr.VIEW, f3, f2, cw, ch)
    if not only or only == "mid":
        h3("mid", MID_PROMPT, pad_ref("G1_sky", 1536, 512), pad_ref("F3_street", 1536, 512), 1536, 512)
    for sid, (w, g, wall, win) in SHOPS.items():
        if only and only not in (sid, "shop"):
            continue
        cw, ch = SHOP_CANVAS[w]
        h3(sid, SHOP_BASE.format(ground=g, wall=wall, window=win), pad_ref("G2_facade", cw, ch),
           pad_ref("F3_street", cw, ch), cw, ch)
    # burnt versions edit the picked intact frame (stage 2: run gen again after picking .0)
    for vid, v in VEH.items():
        if only and only not in (vid, "veh"):
            continue
        cw, ch = v["canvas"]
        if list(fdir(f"{vid}.0", picks().get(f"{vid}.0", 1)).glob("*.png")):
            h3(f"{vid}.1", pr.EDIT.format(BURNT), canvas_of(f"{vid}.0"), pad_ref("F2_containers", cw, ch), cw, ch)



# ---------------------------------------------------------------- helpers

from pixelize import srgb_to_oklab  # noqa: E402


def pal_k(img: Image.Image, k: int) -> np.ndarray:
    """k-means palette (oklab) of the opaque pixels, no forced outline colour."""
    from sklearn.cluster import KMeans
    a = np.array(img.convert("RGBA"))
    px = a[a[..., 3] > 0][:, :3]
    if len(px) > 60000:
        px = px[np.random.default_rng(0).choice(len(px), 60000, replace=False)]
    km = KMeans(n_clusters=k, n_init=4, random_state=0).fit(srgb_to_oklab(px))
    return np.array([np.median(px[km.labels_ == c], 0) for c in range(k)]).round().astype(np.uint8)


def quant(img: Image.Image, pal: np.ndarray, outline_edges: bool = False) -> Image.Image:
    """Nearest palette colour; alpha 0/255; optional 1 px outline only where opaque touches transparent INSIDE the
    image (the image border is not an edge, so tiles stay seamless)."""
    a = np.array(img.convert("RGBA"))
    op = a[..., 3] > 127
    lab = srgb_to_oklab(a[..., :3].reshape(-1, 3))
    idx = ((lab[:, None] - srgb_to_oklab(pal)[None]) ** 2).sum(-1).argmin(1)
    out = a.copy()
    out[..., :3] = pal[idx].reshape(a.shape[0], a.shape[1], 3)
    out[..., 3] = np.where(op, 255, 0)
    if outline_edges:
        t = ~op
        nb = np.zeros_like(op)
        nb[1:] |= t[:-1]
        nb[:-1] |= t[1:]
        nb[:, 1:] |= t[:, :-1]
        nb[:, :-1] |= t[:, 1:]
        out[op & nb, :3] = OUTLINE
    return Image.fromarray(out, "RGBA")


def make_tile(img: Image.Image, width: int, ov: int = 32) -> Image.Image:
    """Best cut + crossfade: a width-wide tile whose right edge continues into its left edge."""
    a = np.array(img.convert("RGBA")).astype(np.float64)
    W = a.shape[1]
    ov = min(ov, W - width)
    best, ba = None, 0
    for x0 in range(0, W - width - ov + 1, 2):
        d = np.abs(a[:, x0 + width:x0 + width + ov] - a[:, x0:x0 + ov]).mean()
        if best is None or d < best:
            best, ba = d, x0
    s = a[:, ba:ba + width + ov]
    t = s[:, :width].copy()
    w = (np.arange(ov) / ov)[None, :, None]
    t[:, :ov] = s[:, width:width + ov] * (1 - w) + s[:, :ov] * w
    t[..., 3] = np.where(t[..., 3] >= 128, 255, 0)
    return Image.fromarray(t.clip(0, 255).astype(np.uint8), "RGBA")


def wrap_resize(img: Image.Image, size) -> Image.Image:
    """Resize a horizontally periodic image keeping the wrap (pad with its own ends, resize, crop)."""
    a = np.array(img)
    pad = a.shape[1] // 8
    big = Image.fromarray(np.concatenate([a[:, -pad:], a, a[:, :pad]], 1))
    sx = size[0] / a.shape[1]
    r = big.resize((round(big.width * sx), size[1]), Image.BOX)
    p = round(pad * sx)
    return r.crop((p, 0, p + size[0], size[1]))


def x2(img: Image.Image, sc: int = 2, bg=(70, 72, 78)) -> Image.Image:
    return pr.x4(img, sc, bg)


def tiled(img: Image.Image, n: int = 2) -> Image.Image:
    c = Image.new("RGBA", (img.width * n, img.height))
    for i in range(n):
        c.alpha_composite(img, (i * img.width, 0))
    return c


# ---------------------------------------------------------------- vehicles

def veh_fit(fid_canvas: Path, w: int, h: int, s0=None):
    obj = pr.key_all(Image.open(fid_canvas).convert("RGB"), 0.03)
    box = pr.trim_box(obj)
    bw, bh = box[2] - box[0], box[3] - box[1]
    if s0 is None:
        sx, sy = w / bw, h / bh
        s = min(sx, sy)
        s0 = (sx, sy) if max(sx, sy) / s < 1.18 else (s, s)
    tw, th = min(w, max(1, round(bw * s0[0]))), min(h, max(1, round(bh * s0[1])))
    small = bp.dark_preserving_resize(obj.crop(box), (tw, th), 60, 0.45)
    c = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    c.alpha_composite(small, ((w - tw) // 2, h - th))
    return c, s0


def veh_score(fid: str, s: int) -> float:
    """Lower is better: how much the keyed object does NOT fill its bbox at the target aspect (stray bits, odd
    framing) + aspect mismatch."""
    vid = fid.split(".")[0]
    w, h = VEH[vid]["size"]
    obj = pr.key_all(Image.open(canvas_of(fid, s)).convert("RGB"), 0.03)
    x0, y0, x1, y1 = pr.trim_box(obj)
    asp = (x1 - x0) / (y1 - y0)
    fill = (np.array(obj)[y0:y1, x0:x1, 3] > 0).mean()
    return abs(np.log(asp / (w / h))) + (1 - fill)


def auto_pick(fid: str) -> int:
    pk = picks()
    if fid in pk:
        return pk[fid]
    if fid.endswith(".0"):     # the burnt frames were edited from this seed's canvas: keep them matched
        return 1
    # burnt: H3 often barely changes the picture -> darkest opaque mean wins
    def dark(s):
        a = np.array(pr.key_all(Image.open(canvas_of(fid, s)).convert("RGB"), 0.03))
        return float(a[a[..., 3] > 0][:, :3].mean())
    sc = {s: dark(s) for s in SEEDS if list(fdir(fid, s).glob("*.png"))}
    return min(sc, key=sc.get) if sc else 1


def build_vehicles(rep: dict) -> dict:
    out = {}
    for vid, v in VEH.items():
        w, h = v["size"]
        s0s = auto_pick(f"{vid}.0")
        f0, sc = veh_fit(canvas_of(f"{vid}.0", s0s), w, h)
        s1s = auto_pick(f"{vid}.1")
        f1, _ = veh_fit(canvas_of(f"{vid}.1", s1s), w, h, sc)
        fr = pr.finish([f0, f1], pr.k_of((w, h)))
        out[vid] = pr.strip_of(fr)
        rep[vid] = {"seed_intact": s0s, "seed_burnt": s1s,
                    "score_intact": round(veh_score(f"{vid}.0", s0s), 3)}
    return out


def recolour_cars(rep: dict) -> dict:
    src = np.array(Image.open(CAR_WHITE).convert("RGBA"))
    W = 156
    out = {}
    targets = {   # hue deg, sat, value gain   (upper part for police = white)
        "car_red": (2, 0.62, 1.05), "car_blue": (214, 0.55, 0.95), "car_green": (118, 0.38, 0.95),
        "car_taxi": (44, 0.78, 1.38), "policecar": (224, 0.55, 0.72),
    }
    for cid, (hd, sat, gain) in targets.items():
        a = src.copy()
        rgb = a[..., :3].astype(np.float64) / 255
        mx, mn = rgb.max(-1), rgb.min(-1)
        s = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)
        body = (a[..., 3] > 0) & (s < 0.16) & (mx >= 0.30)
        body[:, W:] = False          # burnt frame keeps its charred colours
        ys, xs = np.mgrid[:a.shape[0], :a.shape[1]]
        for wx in (38, 125):         # tyres / rims stay grey
            body &= ~(((xs - wx) ** 2 + (ys - 37) ** 2 <= 13 ** 2) & (ys >= 25))
        for y, x in zip(*np.where(body)):
            v = mx[y, x]
            if cid == "policecar" and ys[y, x] < 22:      # white upper body / roof
                r, g, b = colorsys.hsv_to_rgb(hd / 360, 0.05, min(1, v * 1.45))
            else:
                r, g, b = colorsys.hsv_to_rgb(hd / 360, sat, min(1, v * gain))
            a[y, x, :3] = (round(r * 255), round(g * 255), round(b * 255))
        if cid in ("car_taxi", "policecar"):
            a = roof_light(a, cid)
        out[cid] = Image.fromarray(a, "RGBA")
        rep[cid] = {"from": "prop_car_white.png", "hue": hd, "sat": sat, "gain": gain}
    return out


def roof_light(a: np.ndarray, cid: str) -> np.ndarray:
    """Make 3 rows of room on the roof (drop 3 uniform lower-door rows), then draw the taxi sign / police bar."""
    W = 156
    drop = [28, 30, 32]
    keep = [y for y in range(a.shape[0]) if y not in drop]
    b = np.zeros_like(a)
    b[3:] = a[keep]
    for f in (0, 1):
        x0 = f * W
        col = b[:, x0:x0 + W]
        # roof top row at the middle of the cabin
        roof_xs = [x for x in range(W) if col[3, x, 3] > 0]
        cx = (min(roof_xs) + max(roof_xs)) // 2 if roof_xs else 66
        burnt = f == 1
        if cid == "car_taxi":
            lw, cols = 14, [(230, 196, 70), (190, 150, 40)] if not burnt else [(40, 34, 30), (26, 22, 20)]
            lx = cx - lw // 2
            col[0:4, lx:lx + lw, :3] = OUTLINE
            col[0:4, lx:lx + lw, 3] = 255
            col[1:3, lx + 1:lx + lw - 1, :3] = cols[0]
            col[2, lx + 1:lx + lw - 1, :3] = cols[1]
        else:
            lw = 20
            lx = cx - lw // 2
            col[0:4, lx:lx + lw, :3] = OUTLINE
            col[0:4, lx:lx + lw, 3] = 255
            if not burnt:
                col[1:3, lx + 1:lx + lw // 2, :3] = (214, 48, 40)
                col[1:3, lx + lw // 2:lx + lw - 1, :3] = (48, 84, 220)
                col[1, lx + 2:lx + 5, :3] = (255, 150, 140)
                col[1, lx + lw // 2 + 1:lx + lw // 2 + 4, :3] = (150, 180, 255)
            else:
                col[1:3, lx + 1:lx + lw - 1, :3] = (34, 30, 28)
        b[:, x0:x0 + W] = col
    return b


# ---------------------------------------------------------------- background layers

def lerp_c(c0, c1, t):
    return tuple(np.array(c0) * (1 - t) + np.array(c1) * t)


def build_sky(rep: dict) -> Image.Image:
    src = Image.open(SRC / "seamless/G1_sky_seamless.png").convert("RGB")
    band = src.crop((0, 0, src.width, 600))
    sm = np.array(wrap_resize(band, (640, 206))).astype(np.float64)
    lum = sm.mean(-1)
    rowm = np.array([np.median(r) for r in lum])
    det = lum - rowm[:, None]                       # clouds: negative = darker cloud body, positive = lit rim
    top, hor = np.array((14, 17, 28)), np.array((58, 64, 84))
    t = (np.arange(206) / 205.0) ** 1.4
    base = top[None] * (1 - t[:, None]) + hor[None] * t[:, None]
    out = base[:, None, :] + (det * 0.55)[..., None] * np.array((0.8, 0.85, 1.0))[None, None]
    out = np.clip(out, 0, 255)
    img = Image.fromarray(out.astype(np.uint8)).convert("RGBA")
    # moon (half hidden by a cloud band) + faint halo
    d = ImageDraw.Draw(img)
    mx, my, r = 500, 42, 12
    for rr, c in ((r + 10, (40, 46, 62)), (r + 5, (52, 58, 76))):
        d.ellipse((mx - rr, my - rr, mx + rr, my + rr), fill=c + (255,))
    d.ellipse((mx - r, my - r, mx + r, my + r), fill=(214, 216, 200, 255))
    d.ellipse((mx - r + 2, my - r + 2, mx + r - 1, my + r - 1), fill=(232, 232, 216, 255))
    for cx, cy, cr in ((-4, -3, 3), (4, 3, 2), (-2, 6, 2), (5, -5, 1)):
        d.ellipse((mx + cx - cr, my + cy - cr, mx + cx + cr, my + cy + cr), fill=(188, 190, 176, 255))
    # a thin dark cloud across the lower moon
    a = np.array(img)
    yy, xx = np.mgrid[:206, :640]
    cloud = (np.abs(yy - (my + 6 + (xx - mx) * 0.04)) < 2.2) & (np.abs(xx - mx) < 34)
    a[cloud, :3] = (a[cloud, :3] * 0.35 + np.array((30, 34, 48)) * 0.65).astype(np.uint8)
    # a few stars in the clear upper part
    rng = np.random.default_rng(4)
    for _ in range(40):
        x, y = rng.integers(0, 640), rng.integers(2, 90)
        if abs(det[y, x]) < 3 and (x - mx) ** 2 + (y - my) ** 2 > 30 ** 2:
            a[y, x, :3] = (150, 156, 176) if rng.random() < 0.7 else (200, 204, 220)
    img = Image.fromarray(a, "RGBA")
    pal = pal_k(img, 14)
    pal = np.concatenate([pal, np.array([[232, 232, 216], [214, 216, 200], [188, 190, 176], [200, 204, 220]], np.uint8)])
    q = quant(img, pal)
    rep["sky_night"] = {"source": "G1_sky_seamless rows 0-600, night recolour", "colours": len(pal)}
    return q


def build_far(rep: dict) -> Image.Image:
    src = Image.open(SRC / "seamless/G1_sky_seamless.png").convert("RGB")
    band = src.crop((0, 560, src.width, 1008))
    sm = np.array(wrap_resize(band, (512, round(448 * 512 / src.width)))).astype(np.float64)
    lum = sm.mean(-1)
    h = sm.shape[0]
    alpha = (lum < 150) | (np.arange(h)[:, None] > h - 12)
    # remove specks: a column's opaque run must reach down to the bottom
    for x in range(alpha.shape[1]):
        col = alpha[:, x]
        top = h - 1
        while top > 0 and col[top - 1]:
            top -= 1
        col[:top] = False
        alpha[:, x] = col
    t = np.clip((lum - 60) / 100, 0, 1)
    lo, hi = np.array((22, 27, 40)), np.array((58, 66, 88))
    rgb = lo[None, None] * (1 - t[..., None]) + hi[None, None] * t[..., None]
    lit = np.random.default_rng(7).random(lum.shape) < 0.004
    rgb[lit & alpha & (np.arange(h)[:, None] < h - 6)] = (150, 128, 70)
    img = np.zeros((206, 512, 4), np.uint8)
    img[206 - h:, :, :3] = rgb.astype(np.uint8)
    img[206 - h:, :, 3] = np.where(alpha, 255, 0)
    im = Image.fromarray(img, "RGBA")
    pal = np.concatenate([pal_k(im, 6), np.array([[150, 128, 70]], np.uint8)])
    rep["far_city"] = {"source": "G1_sky_seamless skyline rows 560-1008, keyed lum<150", "height": h}
    return quant(im, pal)


def build_mid(rep: dict) -> Image.Image:
    s = auto_pick_mid()
    obj = pr.key_all(Image.open(canvas_of("mid", s)).convert("RGB"), 0.002)
    x0, y0, x1, y1 = pr.trim_box(obj)
    obj = obj.crop((0, y0, obj.width, y1))
    th = min(150, round(obj.height * 0.36))
    sc = th / obj.height
    small = bp.dark_preserving_resize(obj, (round(obj.width * sc), th), 50, 0.5)
    tile = make_tile(small, 512, 40)
    a = np.array(tile).astype(np.float64)
    op = a[..., 3] > 0
    lum = a[..., :3].mean(-1)
    t = np.clip(lum / 120, 0, 1)
    lo, hi = np.array((14, 17, 26)), np.array((40, 46, 62))
    a[..., :3] = lo * (1 - t[..., None]) + hi * t[..., None]
    c = np.zeros((206, 512, 4), np.uint8)
    c[206 - a.shape[0]:] = a.clip(0, 255).astype(np.uint8)
    c[206 - a.shape[0]:, :, 3] = np.where(op, 255, 0)
    im = Image.fromarray(c, "RGBA")
    rep["mid_street"] = {"seed": s, "height": int(a.shape[0])}
    return quant(im, pal_k(im, 6))


def auto_pick_mid() -> int:
    pk = picks()
    if "mid" in pk:
        return pk["mid"]
    best, bs = None, 1
    for s in SEEDS:
        if not list(fdir("mid", s).glob("*.png")):
            continue
        a = np.array(pr.key_all(Image.open(canvas_of("mid", s)).convert("RGB"), 0.002))[..., 3] > 0
        cov = a[-40:].mean()          # things must stand on the bottom edge
        sc = abs(a.mean() - 0.3) + (1 - cov)
        if best is None or sc < best:
            best, bs = sc, s
    return bs


SIGN_COLS = [(138, 44, 36), (40, 74, 132), (46, 104, 62), (150, 112, 30), (96, 46, 120), (40, 96, 104)]


def find_board(a: np.ndarray, w: int):
    """H3's own blank signboard: the longest run of bright, flat rows (centre 60 %) in rows 50..125."""
    c = a[:, w // 5:w - w // 5, :3].astype(np.float64).mean(-1)
    m, sd = c.mean(1), c.std(1)
    ok = (m > 80) & (sd <= 6)
    best, run, start = (0, 0), 0, 0
    for y in range(50, 126):
        if ok[y]:
            if run == 0:
                start = y
            run += 1
            if run > best[1] - best[0]:
                best = (start, y + 1)
        else:
            run = 0
    return best if best[1] - best[0] >= 8 else None


def remap_rows(a: np.ndarray, src: tuple[int, int], dst: tuple[int, int], H: int = 206) -> np.ndarray:
    """Piecewise-linear nearest row remap so source band src lands exactly on dst."""
    rows = []
    for y in range(H):
        if y < dst[0]:
            sy = y * src[0] / dst[0]
        elif y < dst[1]:
            sy = src[0] + (y - dst[0]) * (src[1] - src[0]) / (dst[1] - dst[0])
        else:
            sy = src[1] + (y - dst[1]) * (H - src[1]) / (H - dst[1])
        rows.append(min(H - 1, int(sy)))
    return a[rows]


def shop_frame(sid: str, s: int, k: int = 20, info: dict | None = None) -> Image.Image:
    w = SHOPS[sid][0]
    obj = pr.key_all(Image.open(canvas_of(sid, s)).convert("RGB"), 0.03)
    box = pr.trim_box(obj)
    small = bp.dark_preserving_resize(obj.crop(box), (w, 206), 60, 0.45)
    a = np.array(small)
    a[..., 3] = np.where(a[..., 3] > 0, 255, 0)
    board = find_board(a, w)
    if board:   # move H3's board (+1 px frame) onto the game's sign rows 101..125
        a = remap_rows(a, (board[0] - 1, board[1] + 1), SIGN_Y)
    if info is not None:
        info["board_found"] = board
    # night: a bit darker and colder
    a[..., :3] = (a[..., :3].astype(np.float64) * np.array((0.78, 0.82, 0.92))).clip(0, 255).astype(np.uint8)
    c = np.zeros((SHOP_H, w, 4), np.uint8)
    c[:206] = a
    c[206:208, :, :3] = (74, 76, 80)
    c[206:208, :, 3] = 255
    i = int(sid.rsplit("_", 1)[1]) - 1
    sc = np.array(SIGN_COLS[i % len(SIGN_COLS)], np.float64)
    y0, y1 = SIGN_Y
    if board:   # tint the board (keep its texture): brightness x sign colour
        reg = c[y0 + 1:y1 - 1, :, :3].astype(np.float64)
        lum = reg.mean(-1)
        flat = lum > np.median(lum[:, w // 4:w - w // 4]) * 0.75
        tint = (lum / max(1.0, np.median(lum)))[..., None] * sc[None, None]
        reg[flat] = tint[flat]
        c[y0 + 1:y1 - 1, :, :3] = reg.clip(0, 255).astype(np.uint8)
    im = Image.fromarray(c, "RGBA")
    pal = np.concatenate([pal_k(im, k), np.array([sc, sc * 0.75, (sc * 1.25).clip(0, 255)], np.uint8)])
    q = np.array(quant(im, pal, outline_edges=True))
    if not board:   # fallback: draw a plain board
        x0, x1 = 6, w - 6
        q[y0:y1, x0:x1, :3] = OUTLINE
        q[y0 + 1:y1 - 1, x0 + 1:x1 - 1, :3] = sc
        q[y0 + 1, x0 + 1:x1 - 1, :3] = (sc * 1.25).clip(0, 255)
    return Image.fromarray(q, "RGBA")


def shop_score(sid: str, s: int) -> float:
    """Lower is better: the keyed shop should fill its box (flat wall, no magenta holes)."""
    obj = pr.key_all(Image.open(canvas_of(sid, s)).convert("RGB"), 0.03)
    x0, y0, x1, y1 = pr.trim_box(obj)
    a = np.array(obj)[y0:y1, x0:x1, 3] > 0
    W, H = obj.size
    return (1 - a.mean()) + (1 - (x1 - x0) / W) + (1 - (y1 - y0) / H)


def build_shops(rep: dict) -> dict:
    out = {}
    pk = picks()
    for sid in SHOPS:
        sc = {s: shop_score(sid, s) for s in SEEDS if list(fdir(sid, s).glob("*.png"))}
        s = pk.get(sid, min(sc, key=sc.get))
        info = {}
        out[sid] = shop_frame(sid, s, info=info)
        rep[sid] = {"seed": s, "width": SHOPS[sid][0], "board_rows_src": info["board_found"],
                    "scores": {k: round(v, 3) for k, v in sc.items()}}
    return out


def build_ground(rep: dict) -> Image.Image:
    src = Image.open(SRC / "seamless/G3_ground_seamless.png").convert("RGB")
    W4 = src.width // 4                                   # ~4x down, the same scale as the sidewalk props
    walk = wrap_resize(src.crop((0, 0, src.width, 186)), (W4, 14))
    curb = wrap_resize(src.crop((0, 186, src.width, 292)), (W4, 6))
    road = wrap_resize(src.crop((0, 296, src.width, src.height)), (W4, 134))
    full = np.concatenate([np.array(walk), np.array(curb), np.array(road)], 0)
    t = make_tile(Image.fromarray(full).convert("RGBA"), 256, 32)
    a = np.array(t).astype(np.float64)
    H = a.shape[0]
    # night grade: sidewalk ~0.62, curb, road darker and cool, brighter toward the camera
    g = np.ones(H)
    g[:14] = 0.62
    g[14:20] = 0.6
    road_t = np.linspace(0, 1, H - 20)
    g[20:] = 0.46 + 0.16 * road_t
    a[..., :3] = a[..., :3] * g[:, None, None] * np.array((0.96, 0.98, 1.06))[None, None]
    # curb shadow line + lane markings (dashed, worn) at 55% of the road band
    a[19, :, :3] = (26, 28, 32)
    my = 20 + int((H - 20) * 0.55)
    rng = np.random.default_rng(3)
    for x0 in range(0, 256, 64):
        for x in range(x0 + 4, x0 + 40):
            for y in (my, my + 1, my + 2):
                if rng.random() < 0.9:
                    a[y, x, :3] = a[y, x, :3] * 0.2 + np.array((200, 184, 96)) * 0.8
    a[..., 3] = 255
    im = Image.fromarray(a.clip(0, 255).astype(np.uint8), "RGBA")
    pal = np.concatenate([pal_k(im, 18), np.array([[176, 162, 88], [140, 128, 74]], np.uint8)])
    rep["ground_street"] = {"source": "G3_ground_seamless, 4x down, walk 14 + curb 6 + road 134"}
    return quant(im, pal)


# ---------------------------------------------------------------- contact / build

def cands():
    OUT.mkdir(parents=True, exist_ok=True)
    rows = []
    for vid, v in VEH.items():
        w, h = v["size"]
        for n in (0, 1):
            ims = []
            for s in SEEDS:
                if list(fdir(f"{vid}.{n}", s).glob("*.png")):
                    f, _ = veh_fit(canvas_of(f"{vid}.{n}", s), w, h)
                    ims.append(pr.finish([f], pr.k_of((w, h)))[0])
            rows.append((f"{vid}.{n}", ims))
    for sid in SHOPS:
        ims = [shop_frame(sid, s) for s in SEEDS if list(fdir(sid, s).glob("*.png"))]
        rows.append((sid, ims))
    for s in SEEDS:
        if list(fdir("mid", s).glob("*.png")):
            pk = picks()
            pk["mid"] = s
            (RAW / "_tmp").mkdir(exist_ok=True)
    sheet_of(rows, OUT / "_candidates_x2.png", 2)


def sheet_of(rows, path: Path, sc: int = 2):
    rows = [(n, i) for n, i in rows if i]
    W = 90 + max(sum(i.width * sc + 10 for i in ims) for _, ims in rows)
    # pack: shops side by side in one row group
    H = sum(max(i.height for i in ims) * sc + 8 for _, ims in rows) + 10
    sheet = Image.new("RGB", (W, H), (70, 72, 78))
    d = ImageDraw.Draw(sheet)
    y = 5
    for nm, ims in rows:
        d.text((2, y), nm, fill=(255, 255, 255))
        x = 90
        for i in ims:
            sheet.paste(x2(i, sc), (x, y))
            x += i.width * sc + 10
        y += max(i.height for i in ims) * sc + 8
    sheet.save(path)
    print(path, sheet.size)


def build():
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "props").mkdir(exist_ok=True)
    (OUT / "scenery").mkdir(exist_ok=True)
    rep = {}
    props = {}
    props.update({f"prop_{k}": v for k, v in recolour_cars(rep).items()})
    props.update({f"prop_{k}": v for k, v in build_vehicles(rep).items()})
    for name, im in props.items():
        im.save(OUT / "props" / f"{name}.png")
    scen = {"sky_night": build_sky(rep), "far_city": build_far(rep), "mid_street": build_mid(rep),
            "ground_street": build_ground(rep)}
    scen.update(build_shops(rep))
    for name, im in scen.items():
        im.save(OUT / "scenery" / f"{name}.png")
    (OUT / "report.json").write_text(json.dumps(rep, indent=1, ensure_ascii=False), encoding="utf-8")
    overview(props, scen)


def overview(props, scen):
    """One street mock-up (sky, far, mid, shops, ground, cars) at x2 + the vehicle sheets."""
    Wd = 1024
    st = Image.new("RGBA", (Wd, 360), (0, 0, 0, 255))
    st.alpha_composite(scen["sky_night"].crop((0, 0, 640, 206)).resize((Wd, 206), Image.NEAREST) if False else
                       tiled(scen["sky_night"], 2).crop((0, 0, Wd, 206)), (0, 0))
    st.alpha_composite(tiled(scen["far_city"], 2), (0, 0))
    st.alpha_composite(tiled(scen["mid_street"], 2), (0, 0))
    x = 0
    i = 0
    shops = [scen[k] for k in SHOPS]
    while x < Wd:
        s = shops[i % len(shops)]
        st.alpha_composite(s, (x, 0))
        x += s.width
        i += 1
    st.alpha_composite(tiled(scen["ground_street"], 4), (0, 206))
    xs = 20
    for name in ("prop_car_red", "prop_policecar", "prop_bus", "prop_scooter", "prop_ambulance"):
        im = props[name]
        f = im.crop((0, 0, im.width // 2, im.height))
        st.alpha_composite(f, (xs, 300 - f.height))
        xs += f.width + 14
        if xs > Wd - 100:
            break
    st.convert("RGB").resize((Wd * 2, 720), Image.NEAREST).save(OUT / "street_mock_x2.png")
    rows = [(k.replace("prop_", ""), [v]) for k, v in props.items()]
    sheet_of(rows, OUT / "vehicles_x2.png", 2)


if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "gen":
        gen(sys.argv[2] if len(sys.argv) > 2 else None)
    elif cmd == "cands":
        cands()
    elif cmd == "build":
        build()
